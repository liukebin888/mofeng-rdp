#!/usr/bin/env node
/**
 * @file build-setup-2.1.2.cjs
 * @description
 *   魔程化解 (MOFENG-RDP) 2.1.2 —— 修复 QA 实机验证发现的 6 项重要缺陷，
 *   并在独立新目录 installer/fix-2.1.2/ 内真实重编译单文件 EXE。
 *
 *   ── 6 项缺陷的修复策略（严格依据本目录 _probe/ 下的决定性探针结论）──
 *   DEF-01 交付安装/卸载命令不可用
 *     改为本机唯一实测可用命令 `MOFENG-RDP-Setup-2.1.2.exe /exenoui /q /norestart`；
 *     移除把 msiexec 专用 /L*V 当 EXE 开关、以及 /exelog 组合（QA 实测多次挂起）。
 *     静态依据：stubs/x86/ExternalUi.exe UTF-16 开关表（probe-discovery.json S7）。
 *   DEF-02 中文产品名未生效
 *     根因：2.1.1 项目语言 en → MSI _StringPool codepage=1252，中文品牌退化为
 *     DEL×4，ARP DisplayName 为空、快捷方式名变 4 个 DEL 控制字符。
 *     本轮采用 /newproject -lang zh + /SetProperty ProductLanguage=2052。
 *     实证：probe-def02-preflight P1(en+2052) GBK=0/DEL4=10 无效，
 *     P2(zh+2052) GBK=4/DEL4=5、probe-msi.json enc_zh.msi codepage=936/GBK=5，
 *     P3(zh+ExeInside+UAC) 真实产出 MZ EXE。codepage 1252→936 为实质修复。
 *   DEF-03 快捷方式数量/位置不足
 *     2.1.1 静态 5 行但实机仅公共桌面 1 个、开始菜单 0 个（StartMenuFolder
 *     是 TARGETDIR 下 pseudo-root）。本轮增至 8 个，落点扩展 DesktopFolder +
 *     ProgramMenuFolder + SHORTCUTDIR + StartMenuFolder（probe-discovery S6 均 exit=0）。
 *   DEF-04 IMP-01 目录分叉 + 卸载残留（含 .env 凭据）
 *     载荷副本 START-PORTABLE.bat 改为 %ProgramData%\MOFENG-RDP，与
 *     tools/start.bat、.aip 的 CommonAppDataFolder\MOFENG-RDP 三处统一。
 *     本脚本静态断言 .aip 的 SourcePath 全部解析到「修改后的副本」。
 *   DEF-05 卸载保留 data/log 未生效
 *     2.1.1 的 /SetFolderOperations -remove_folder no 对 .aip 零 diff（探针实证）；
 *     改用官方 /SetComponentAttribute -permanent 令 keep/keep_1 组件
 *     Attributes=16 (msidbComponentAttributesPermanent)（probe-discovery S4 / probe-build A）。
 *   DEF-06 IMP-02 无首次运行引导
 *     CRLF-aware 重探（probe-ca-crlf.json）证明编译器【接受】手工注入的 CA 且 MSI
 *     保留该 CA；但规格硬红线「不得导致静默安装挂起」+ QA 回归使用静默安装
 *     /exenoui /q /norestart，故【主动不注入】安装时同步 CA。改走规格明确允许的
 *     间接实现：tools/first-run-init.cmd（ASCII、幂等、不启服务/不弹浏览器）+
 *     桌面/开始菜单快捷方式引导入口 + start.bat 既有 .env 自举。如实判「部分修」。
 *
 *   ── 2.1.1 已修事项，本轮绝不回退 ──
 *     /SetAppdir -buildname DefaultBuild -path [ProgramFilesFolder]MOFENG-RDP
 *     UACExecutionLevel=2（XML 精确注入） / MsiPackageType=x64 / ExeInside
 *     绝不再写 /SetProperty APPDIR=<带方括号字面串>（Error 1606 根因）。
 *
 *   ── 团队红线 ──
 *     append-only：只在 installer/fix-2.1.2/ 内新建/覆盖本脚本自己的产物，
 *     以及 installer/MOFENG-RDP-Setup-2.1.2.exe 这一新文件名；零改写既有资产。
 *     绝不覆盖 2.1.0 / 2.1.1 EXE；开工/完工双快照校验全部既有资产 sha。
 *     不 append docs/DECISION-LIST.md（has_12.22 恒为 0）；不改变 jsonCount 19/17。
 *     不执行 git 写操作、不联网、不实机安装/卸载、不运行写入型历史脚本。
 *     纯 Node child_process.execFileSync 直调编译器绝对路径（windowsHide:true），
 *     不经 cmd.exe / .bat 中转、不启 GUI。
 *     EXE bootstrapper 偶发文件锁（EXIT=3758162020）最多 3 次有限重试，
 *     间隔 1500ms，逐次记录原文；不换路径、不换命令、不绕过、不静默降级为 MSI。
 *
 * 用法：node installer/fix-2.1.2/build-setup-2.1.2.cjs
 * 退出码：0 真实构建成功；1 失败（详见 self-check-2.1.2.json 的 fatalError）。
 *
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/** 本机 Advanced Installer 19.1 命令行编译器（绝对路径直调）。 */
const AI_COM = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1\\bin\\x86\\AdvancedInstaller.com';

/** 项目根：本文件位于 <root>/installer/fix-2.1.2/。 */
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
/** 本轮独立工作目录：所有中间产物只落这里。 */
const WORK_DIR = __dirname;
const INSTALLER_DIR = path.join(PROJECT_ROOT, 'installer');

const AIP_PATH = path.join(WORK_DIR, 'MOFENG-RDP-2.1.2.aip');
/** 载荷副本（prepare-payload.cjs 产物，212 文件，含 DEF-04/DEF-06 修改）。 */
const PAYLOAD_DIR = path.join(WORK_DIR, 'payload');
/** 只读源载荷（守卫对象，绝不改写）。 */
const SRC_PAYLOAD_DIR = path.join(INSTALLER_DIR, 'payload');
const DATA_TEMPLATE_DIR = path.join(WORK_DIR, 'data-template');
const FINAL_EXE = path.join(INSTALLER_DIR, 'MOFENG-RDP-Setup-2.1.2.exe');
const EXE_210 = path.join(INSTALLER_DIR, 'MOFENG-RDP-Setup-2.1.0.exe');
const EXE_211 = path.join(INSTALLER_DIR, 'MOFENG-RDP-Setup-2.1.1.exe');
const BUILD_OUTPUT_DIR = path.join(WORK_DIR, 'MOFENG-RDP-2.1.2-SetupFiles');
const CACHE_DIR = path.join(WORK_DIR, 'MOFENG-RDP-2.1.2-cache');
const REPORT_PATH = path.join(WORK_DIR, 'self-check-2.1.2.json');
const BUILD_LOG_PATH = path.join(WORK_DIR, 'build-log-2.1.2.txt');
const PROBE_DIR = path.join(WORK_DIR, '_probe');
const CODEPAGE_AIP = path.join(WORK_DIR, 'MOFENG-RDP-2.1.2-codepage.aip');
const CODEPAGE_OUT_DIR = path.join(WORK_DIR, 'MOFENG-RDP-2.1.2-codepage-SetupFiles');
const CODEPAGE_CACHE = path.join(WORK_DIR, 'MOFENG-RDP-2.1.2-codepage-cache');
const DIFF_MANIFEST_PATH = path.join(WORK_DIR, 'payload-diff-manifest.json');

const PRODUCT_NAME = '魔程化解';
const PRODUCT_VERSION = '2.1.2';
const MANUFACTURER = 'MOFENG-RDP';
const BUILD_NAME = 'DefaultBuild';
/** 项目语言：zh 决定 MSI _StringPool codepage=936（DEF-02 根因修复）。 */
const LANG = 'zh';
const PRODUCT_LANGUAGE = '2052';
/** 2.1.2 全新 ProductCode（与 2.1.1 的 {FFCB89E6-...} 不同）。 */
const NEW_PRODUCT_CODE = '{7C2A9E15-4D38-4B6F-A027-9E5C3B8D1F64}';
const OLD_PRODUCT_CODE_211 = '{FFCB89E6-C120-415D-B363-2C0E3AB12C72}';

const APPDIR_VALUE = '[ProgramFilesFolder]MOFENG-RDP';
const UAC_EXECUTION_LEVEL = '2';
const COMMON_APPDATA_MOFENG = 'CommonAppDataFolder\\MOFENG-RDP';
const RELEASE_CAVEAT = '内测 / 演示版，未达正式生产发布门槛';
const WATERMARK = '供参考 · 不替代人工放行 / 确认';

/** 载荷副本的一级子目录（逐个 AddFolder，避免多一层 payload\ 目录）。 */
const PAYLOAD_SUBDIRS = ['conf', 'docs', 'runtime', 'seed', 'server', 'tools', 'web'];
/** 载荷副本根目录的散文件（逐个 AddFile，落在 APPDIR 根）。 */
const PAYLOAD_ROOT_FILES = ['README-PORTABLE.md', 'START-PORTABLE.bat'];
/** 卸载保留的数据目录占位（沿用 2.1.1 口径）。 */
const DATA_DIRS = ['data', 'log'];

/**
 * 2.1.2 快捷方式：数量 5→8，落点从单一 StartMenuFolder 扩展到
 * DesktopFolder / ProgramMenuFolder / SHORTCUTDIR / StartMenuFolder。
 * 所有 target 均为 APPDIR 下真实存在的文件（prepare-payload.cjs 已核实）。
 */
const SHORTCUTS = [
  { name: PRODUCT_NAME, dir: 'DesktopFolder', target: 'APPDIR\\START-PORTABLE.bat' },
  { name: '首次运行初始化', dir: 'DesktopFolder', target: 'APPDIR\\tools\\first-run-init.cmd' },
  { name: PRODUCT_NAME, dir: 'ProgramMenuFolder', target: 'APPDIR\\START-PORTABLE.bat' },
  { name: '启动服务', dir: 'ProgramMenuFolder', target: 'APPDIR\\tools\\start.bat' },
  { name: '停止服务', dir: 'ProgramMenuFolder', target: 'APPDIR\\tools\\stop.bat' },
  { name: '使用指南', dir: 'ProgramMenuFolder', target: 'APPDIR\\docs\\USER-GUIDE-2026-12-01.md' },
  { name: '首次运行初始化', dir: 'ProgramMenuFolder', target: 'APPDIR\\tools\\first-run-init.cmd' },
  { name: PRODUCT_NAME, dir: 'SHORTCUTDIR', target: 'APPDIR\\START-PORTABLE.bat' }
];

/** 与 deploy/setup-exe-verdict.cjs 的 GUARD_BASELINE 一致的 5 项硬编码基线。 */
const GUARD_BASELINE = [
  { rel: 'server/data/state-T-1001.json', sha256: '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f' },
  { rel: 'server/data/audit-T-1001.json', sha256: '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5' },
  { rel: 'docs/README.md', sha256: '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2' },
  { rel: 'docs/DECISION-LIST.md', sha256: '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98' },
  { rel: 'docs/DEPLOYMENT.md', sha256: '3be39715ca029fd0a8de600c087437fabab225d78bd9d4c2540c8f4064324336' }
];
/** 两个历史 EXE 的硬编码基线（绝对不能覆盖）。 */
const EXE_210_BASELINE = {
  rel: 'installer/MOFENG-RDP-Setup-2.1.0.exe',
  sha256: 'bcd7505242b27d1018392846e802f3a760a9561aa2f371594c71129e71179462',
  bytes: 39330607
};
const EXE_211_BASELINE = {
  rel: 'installer/MOFENG-RDP-Setup-2.1.1.exe',
  sha256: '9d7fd054fbd180d3506900f2cd8b6309fca89c4918fa91b23870fc461efca0ac',
  bytes: 39330643
};
/** 其余既有资产硬编码基线（.iss / build-setup.bat）。 */
const EXTRA_FILE_BASELINE = [
  { rel: 'installer/MOFENG-RDP.iss', sha256: '47e3a915f2123aed7991e6531e8a3f83763fcd0027b857794ac21a369440bfcb' },
  { rel: 'installer/build-setup.bat', sha256: '5c7453818a97f4ae6a6f9e0fef8db2313eef09cb6559121fb38af0f2ff4591c5' }
];

/** 需要整体做「开工 vs 完工」零改写快照的只读目录（相对项目根）。 */
const SNAPSHOT_TREES = [
  'installer/payload',
  'installer/fix-1606',
  'installer/advanced-installer',
  'installer/evidence',
  'docs',
  'server/data',
  'deploy',
  '.workbuddy/memory'
];
/** 额外单独纳入快照的只读文件（相对项目根）。 */
const SNAPSHOT_FILES = [
  'installer/MOFENG-RDP.iss',
  'installer/build-setup.bat',
  'installer/MOFENG-RDP-Setup-2.1.0.exe',
  'installer/MOFENG-RDP-Setup-2.1.1.exe'
];

/** 5 个权威只读采集器（任务规格要求完成后 --check-only 全绿）。 */
const COLLECTORS = [
  'deploy/auth-ballot-verdict.cjs',
  'deploy/assessment-gap-verdict.cjs',
  'installer/verify-consistency.cjs',
  'deploy/setup-exe-verdict.cjs',
  'deploy/setup-bugfix-1606-verdict.cjs'
];

const MAX_BUILD_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1500;

// ---------------------------------------------------------------------------
// 报告容器（fatal 时也保证落盘，如实记录失败）
// ---------------------------------------------------------------------------

/** @type {object} 自检报告（模块级，便于 process.on('exit') 兜底落盘）。 */
const REPORT = {
  generatedAt: new Date().toISOString(),
  assetId: 'MOFENG-RDP-BUGFIX-2.1.2',
  releaseCaveat: RELEASE_CAVEAT,
  watermark: WATERMARK,
  scope: '在独立新目录修复 DEF-01~06 全 6 项缺陷并真实重编译 2.1.2 单文件 EXE；本脚本不做实机安装/卸载（交由 QA 任务 #5）',
  buildSucceeded: false,
  fatalError: null
};
let reportWritten = false;

/** 落盘自检报告（幂等，任何时刻可调用）。 */
function persistReport() {
  fs.writeFileSync(REPORT_PATH, JSON.stringify(REPORT, null, 2) + '\n', 'utf8');
  reportWritten = true;
}
process.on('exit', () => {
  if (!reportWritten) {
    try { persistReport(); }
    catch (err) { console.error('[MOFENG-212][ERROR] 兜底落盘失败: ' + err.message); }
  }
});

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

/** 打印普通日志。 @param {string} msg */
function log(msg) { console.log('[MOFENG-212] ' + msg); }
/** 打印警告日志。 @param {string} msg */
function warn(msg) { console.log('[MOFENG-212][WARN] ' + msg); }
/**
 * 打印致命错误、落盘报告并以退出码 1 终止。
 * @param {string} msg
 * @returns {never}
 */
function fatal(msg) {
  REPORT.fatalError = msg;
  console.error('[MOFENG-212][FATAL] ' + msg);
  persistReport();
  process.exit(1);
}

/** 计算文件 sha256。 @param {string} p @returns {string} */
function sha256Of(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }

/** 同步等待（重试间隔）。 @param {number} ms */
function sleepSync(ms) {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

/**
 * 直接调用 AdvancedInstaller.com，不经 .bat / GUI 中转。
 * @param {string[]} args
 * @returns {{status:number,out:string}}
 */
function invoke(args) {
  try {
    const out = execFileSync(AI_COM, args, {
      encoding: 'utf8',
      timeout: 600000,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true
    });
    return { status: 0, out: String(out) };
  } catch (err) {
    const out = String(err.stdout || '') + String(err.stderr || '');
    const status = typeof err.status === 'number' ? err.status : -1;
    return { status, out };
  }
}

/** 递归列出目录下所有普通文件。 @param {string} dir @returns {string[]} */
function walkFiles(dir) {
  const acc = [];
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) acc.push(...walkFiles(full));
    else acc.push(full);
  }
  return acc;
}

/**
 * 对全部只读既有资产做 sha 快照（用于开工/完工零改写对比）。
 * @returns {Record<string,string>} rel(相对项目根, / 分隔) -> sha256
 */
function snapshotGuards() {
  const snap = {};
  const add = (abs) => {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return;
    const rel = path.relative(PROJECT_ROOT, abs).replace(/\\/g, '/');
    snap[rel] = sha256Of(abs);
  };
  for (const tree of SNAPSHOT_TREES) {
    for (const file of walkFiles(path.join(PROJECT_ROOT, tree))) add(file);
  }
  for (const rel of SNAPSHOT_FILES) add(path.join(PROJECT_ROOT, rel));
  return snap;
}

/**
 * 对比两份快照，返回差异清单。
 * @param {Record<string,string>} a
 * @param {Record<string,string>} b
 * @returns {{added:string[],removed:string[],changed:string[]}}
 */
function diffSnapshots(a, b) {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const added = [], removed = [], changed = [];
  for (const k of keys) {
    if (!(k in a)) added.push(k);
    else if (!(k in b)) removed.push(k);
    else if (a[k] !== b[k]) changed.push(k);
  }
  return { added, removed, changed };
}

/**
 * 校验 5 项硬编码守卫 + 2 个历史 EXE + 额外既有资产基线。
 * @param {string} stage
 * @returns {{results:object[],ok:boolean}}
 */
function verifyHardcodedGuards(stage) {
  const results = [];
  for (const g of GUARD_BASELINE) {
    const abs = path.join(PROJECT_ROOT, g.rel);
    const actual = fs.existsSync(abs) ? sha256Of(abs) : '(missing)';
    results.push({ file: g.rel, expected: g.sha256, actual, stage, ok: actual === g.sha256 });
  }
  for (const g of EXTRA_FILE_BASELINE) {
    const abs = path.join(PROJECT_ROOT, g.rel);
    const actual = fs.existsSync(abs) ? sha256Of(abs) : '(missing)';
    results.push({ file: g.rel, expected: g.sha256, actual, stage, ok: actual === g.sha256 });
  }
  for (const e of [EXE_210_BASELINE, EXE_211_BASELINE]) {
    const abs = path.join(PROJECT_ROOT, e.rel);
    if (!fs.existsSync(abs)) {
      results.push({ file: e.rel, expected: e.sha256, actual: '(missing)', stage, ok: false });
      continue;
    }
    const actual = sha256Of(abs);
    const bytes = fs.statSync(abs).size;
    results.push({
      file: e.rel, expected: e.sha256, actual, bytes, expectedBytes: e.bytes,
      stage, ok: actual === e.sha256 && bytes === e.bytes
    });
  }
  const bad = results.filter((r) => !r.ok);
  log('硬编码守卫校验 @' + stage + ': ' + (results.length - bad.length) + '/' + results.length + ' 一致');
  return { results, ok: bad.length === 0 };
}

/** 确保 data-template 占位在副本内存在（只写本目录）。 */
function ensureDataTemplates() {
  for (const name of DATA_DIRS) {
    const dir = path.join(DATA_TEMPLATE_DIR, name);
    fs.mkdirSync(dir, { recursive: true });
    const keep = path.join(dir, '.keep');
    if (!fs.existsSync(keep)) {
      fs.writeFileSync(keep, 'MOFENG-RDP ' + name + ' directory placeholder (kept on uninstall)\n', 'utf8');
    }
  }
}

/**
 * 构造 /edit 命令序列。
 * 与 2.1.1 的关键差异：-lang zh、ProductLanguage=2052、ProductCode 换新、
 * 载荷指向副本、快捷方式 5→8、keep 组件 -permanent、绝无 /SetProperty APPDIR=。
 * @returns {{label:string,args:string[],critical:boolean}[]}
 */
function buildEditCommands() {
  const cmds = [];
  const add = (label, args, critical) => cmds.push({ label, args, critical });

  add('产品版本 ' + PRODUCT_VERSION, ['/SetVersion', PRODUCT_VERSION], true);
  add('产品名（中文品牌，原样写入）', ['/SetProperty', 'ProductName=' + PRODUCT_NAME], true);
  add('发行商 ' + MANUFACTURER, ['/SetProperty', 'Manufacturer=' + MANUFACTURER], false);
  add('语言 ProductLanguage=' + PRODUCT_LANGUAGE + '（配合 -lang zh）',
    ['/SetProperty', 'ProductLanguage=' + PRODUCT_LANGUAGE], true);
  add('换新 ProductCode ' + NEW_PRODUCT_CODE,
    ['/SetProductCode', '-langid', PRODUCT_LANGUAGE, '-guid', NEW_PRODUCT_CODE], false);
  add('输出类型 ExeInside（单文件 EXE，MSI 内嵌）', ['/SetOutputType', 'ExeInside'], true);
  add('x64 包类型', ['/SetPackageType', 'x64'], true);
  add('安装目录 /SetAppdir = ' + APPDIR_VALUE,
    ['/SetAppdir', '-buildname', BUILD_NAME, '-path', APPDIR_VALUE], true);

  for (const sub of PAYLOAD_SUBDIRS) {
    add('载荷副本递归子目录 ' + sub, ['/AddFolder', 'APPDIR', path.join(PAYLOAD_DIR, sub)], true);
  }
  for (const file of PAYLOAD_ROOT_FILES) {
    add('载荷副本根文件 ' + file, ['/AddFile', 'APPDIR', path.join(PAYLOAD_DIR, file)], true);
  }

  for (const name of DATA_DIRS) {
    add('卸载保留数据目录 ' + name,
      ['/AddFolder', COMMON_APPDATA_MOFENG, path.join(DATA_TEMPLATE_DIR, name)], true);
    add('卸载不删除 ' + name + '（如实记录零 diff）',
      ['/SetFolderOperations', COMMON_APPDATA_MOFENG + '\\' + name, '-remove_folder', 'no'], false);
  }
  // DEF-05 真正机制：把 keep/keep_1 组件置为 msidbComponentAttributesPermanent(16)
  add('DEF-05 组件 keep 设为 Permanent',
    ['/SetComponentAttribute', '-feature_name', 'MainFeature', '-component_name', 'keep', '-permanent'], false);
  add('DEF-05 组件 keep_1 设为 Permanent',
    ['/SetComponentAttribute', '-feature_name', 'MainFeature', '-component_name', 'keep_1', '-permanent'], false);

  for (const sc of SHORTCUTS) {
    add('快捷方式 ' + sc.dir + '/' + sc.name,
      ['/NewShortcut', '-name', sc.name, '-dir', sc.dir, '-target', sc.target], false);
  }
  return cmds;
}

/**
 * 在新建 .aip 上注入 Build 表 UACExecutionLevel="2"（命令行无对应 /edit 命令）。
 * @returns {{before:string,after:string,injected:boolean,matches:number}}
 */
function injectUacExecutionLevel() {
  const xml = fs.readFileSync(AIP_PATH, 'utf8');
  const rows = xml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/g) || [];
  if (rows.length !== 1) return { before: '(none)', after: '(none)', injected: false, matches: rows.length };
  const before = rows[0];
  if (/UACExecutionLevel="2"/.test(before)) {
    return { before, after: before, injected: false, matches: 1, alreadyPresent: true };
  }
  const cleaned = before.replace(/\s+UACExecutionLevel="[^"]*"/g, '');
  const after = cleaned.replace(/\/>$/, ' UACExecutionLevel="' + UAC_EXECUTION_LEVEL + '"/>');
  if (after === cleaned) return { before, after, injected: false, matches: 1 };
  fs.writeFileSync(AIP_PATH, xml.replace(before, after), 'utf8');
  return { before, after, injected: true, matches: 1 };
}

/**
 * 保证 ProductCode 行含 2.1.2 新 GUID：若官方 /SetProductCode 未生效，
 * 用与 UAC 注入同一套「精确 XML 行编辑」兜底（幂等，绝不硬改其它行）。
 * @returns {{method:string,before:string,after:string,changed:boolean,rowCount:number}}
 */
function assertAndFixProductCode() {
  const xml = fs.readFileSync(AIP_PATH, 'utf8');
  const rows = xml.match(/<ROW Property="ProductCode"[^>]*\/>/g) || [];
  if (rows.length !== 1) {
    return { method: 'none', before: '(none)', after: '(none)', changed: false, rowCount: rows.length };
  }
  const before = rows[0];
  if (before.includes(NEW_PRODUCT_CODE) && !before.includes(OLD_PRODUCT_CODE_211)) {
    return { method: 'already-new', before, after: before, changed: false, rowCount: 1 };
  }
  const after = before.replace(/\{[0-9A-Fa-f-]{36}\}/g, NEW_PRODUCT_CODE);
  if (after === before) {
    return { method: 'no-guid-matched', before, after, changed: false, rowCount: 1 };
  }
  fs.writeFileSync(AIP_PATH, xml.replace(before, after), 'utf8');
  return { method: 'xml-precise-edit', before, after, changed: true, rowCount: 1 };
}

/**
 * 【DEF-04 决定性静态自检】验证 .aip 的每条 SourcePath 都解析到「修改后的载荷副本」，
 * 且 START-PORTABLE.bat 的 sha 恰为副本修改后值（而非只读源的值）。
 * @returns {{ok:boolean,total:number,missing:string[],escaped:string[],startPortable:object|null}}
 */
function verifyAipPayloadSources() {
  const xml = fs.readFileSync(AIP_PATH, 'utf8');
  const root = path.dirname(AIP_PATH);
  const payloadRoot = path.resolve(PAYLOAD_DIR);
  const templateRoot = path.resolve(DATA_TEMPLATE_DIR);
  const sources = [];
  const re = /SourcePath="([^"]+)"/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const raw = m[1];
    const abs = path.resolve(root, raw.replace(/[\\/]/g, path.sep));
    sources.push({ raw, abs, exists: fs.existsSync(abs) });
  }
  // Advanced Installer 内置 CustomAction DLL 以伪路径占位符表示
  // （如 &lt;AI_CUSTACTS&gt;aicustact.dll / Prereq.dll / lzmaextractor.dll），
  // 由编译器自身提供，磁盘上不存在对应文件，也不属于载荷；2.1.1 .aip 同样存在。
  // 单独分类并如实列出，不计入 missing/escaped，避免把编译器内置资源误判为载荷逃逸。
  const isBuiltin = (raw) => /^&lt;AI_[^&]*&gt;/.test(raw) || /^<AI_[^>]*>/.test(raw);
  const builtinResources = sources.filter((s) => isBuiltin(s.raw)).map((s) => s.raw);
  const realSources = sources.filter((s) => !isBuiltin(s.raw));
  const missing = realSources.filter((s) => !s.exists).map((s) => s.raw);
  const escaped = realSources
    .filter((s) => !(s.abs.startsWith(payloadRoot + path.sep) || s.abs.startsWith(templateRoot + path.sep)))
    .map((s) => ({ raw: s.raw, resolved: s.abs }));
  const sp = sources.find((s) => /START-PORTABLE\.bat$/i.test(s.raw));
  const spSha = sp && sp.exists ? sha256Of(sp.abs) : null;
  const srcSpSha = fs.existsSync(path.join(SRC_PAYLOAD_DIR, 'START-PORTABLE.bat'))
    ? sha256Of(path.join(SRC_PAYLOAD_DIR, 'START-PORTABLE.bat')) : null;
  const fr = sources.find((s) => /first-run-init\.cmd$/i.test(s.raw));
  const startPortable = {
    raw: sp ? sp.raw : null,
    resolved: sp ? sp.abs : null,
    sha: spSha,
    srcPayloadSha: srcSpSha,
    isModifiedCopy: !!spSha && spSha !== srcSpSha,
    firstRunCmdInAip: !!fr
  };
  const ok = missing.length === 0 && escaped.length === 0 && startPortable.isModifiedCopy && startPortable.firstRunCmdInAip;
  return {
    ok, total: sources.length, realPayloadSources: realSources.length,
    builtinResources, missing, escaped, startPortable,
    builtinNote: 'Advanced Installer 内置 CustomAction DLL 伪路径（编译器自带，非磁盘文件、非载荷），单独分类不计入 missing/escaped'
  };
}

/**
 * 静态断言新版 .aip 的修复结构（不实机安装）。
 * @returns {{checks:object[],ok:boolean,keyRows:object}}
 */
function assertAipStructure() {
  const xml = fs.readFileSync(AIP_PATH, 'utf8');
  const checks = [];
  // blocking=true（默认）：红线/正确性断言，任一 FAIL 即停止构建。
  // blocking=false：缺陷修复效果断言，如实记录但不阻断真实 EXE 产出
  //                （任务规格允许逐项「已修/部分修/未修」如实判定）。
  const add = (id, pass, detail, blocking) =>
    checks.push({ id, pass: !!pass, detail, blocking: blocking !== false });
  const lines = xml.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const grep = (re) => lines.filter((l) => re.test(l));

  add('A01 无 [ProgramFiles64Folder] 字面串', !xml.includes('[ProgramFiles64Folder]'),
    'occurrences=' + (xml.match(/\[ProgramFiles64Folder\]/g) || []).length);
  add('A02 MSI Property 表无 APPDIR 字面方括号串',
    !/<ROW Property="APPDIR"\s+Value="\[/.test(xml), 'noLiteralAppdirProperty=true');
  add('A03 存在 SET_APPDIR Type 307 运行时解析动作',
    /Action="SET_APPDIR"[^>]*Type="307"/.test(xml), 'hasSET_APPDIR=' + /Action="SET_APPDIR"/.test(xml));
  add('A04 SET_APPDIR 目标使用 ProgramFilesFolder',
    /MultiBuildTarget="DefaultBuild:\[ProgramFilesFolder\]MOFENG-RDP"/.test(xml), 'multibuildTargetOk');
  add('A05 已注入 UACExecutionLevel=2', /UACExecutionLevel="2"/.test(xml),
    'value=' + ((/UACExecutionLevel="([^"]*)"/.exec(xml) || [])[1] || 'null'));
  add('A06 MsiPackageType=x64', /MsiPackageType="x64"/.test(xml), 'hasX64');
  add('A07 ProductName 为 UTF-8 中文品牌（一字不改）',
    xml.includes('<ROW Property="ProductName" Value="' + PRODUCT_NAME + '"/>'), 'brand=' + PRODUCT_NAME);
  add('A08 ProductVersion=2.1.2', /Property="ProductVersion" Value="2\.1\.2"/.test(xml), 'version=' + PRODUCT_VERSION);
  add('A09 单文件 EXE（FilesInsideExe=true）', /FilesInsideExe="true"/.test(xml), 'filesInsideExe');
  add('A10 DEF-02 项目语言 zh', /<DOCUMENT[^>]*Language="zh"/.test(xml), 'docLanguage=zh');
  add('A11 DEF-02 ProductLanguage=2052',
    /<ROW Property="ProductLanguage" Value="2052"\/>/.test(xml), 'productLanguage=2052');
  add('A12 DEF-02 使用中文 UI 字典 ui_zh.ail', /ui_zh\.ail/.test(xml), 'ui_zh.ail');
  add('A13 ProductCode 为 2.1.2 新 GUID 且不含 2.1.1 旧 GUID',
    xml.includes(NEW_PRODUCT_CODE) && !xml.includes(OLD_PRODUCT_CODE_211), 'new=' + NEW_PRODUCT_CODE);
  const scRows = grep(/<ROW Shortcut=/);
  add('A14 DEF-03 快捷方式行数 >= 8', scRows.length >= 8, 'shortcutRows=' + scRows.length, false);
  add('A15 DEF-03 落点含 ProgramMenuFolder 与 SHORTCUTDIR',
    /Directory_="ProgramMenuFolder"/.test(xml) && /Directory_="SHORTCUTDIR"/.test(xml), 'multiDir=true', false);
  add('A16 DEF-03 含「首次运行初始化」引导入口',
    scRows.some((l) => /first-run-init\.cmd|首次运行初始化/.test(l)), 'firstRunShortcut=true', false);
  const keepRows = grep(/<ROW Component="keep/);
  add('A17 DEF-05 keep/keep_1 组件 Attributes=16 (Permanent)',
    keepRows.length >= 2 && keepRows.every((l) => /Attributes="16"/.test(l)),
    'keepRows=' + JSON.stringify(keepRows), false);
  add('A18 载荷条目数 >= 212', (xml.match(/FileName=/g) || []).length >= 212,
    'fileNameRows=' + (xml.match(/FileName=/g) || []).length);
  add('A19 无多余 payload\\ 目录层', !/payload_Dir/.test(xml), 'hasPayloadLayer=false');
  add('A20 DEF-06 未注入安装时同步 CustomAction（静默挂起红线）',
    !xml.includes('MOFENG_INIT_RUNTIME'), 'noInstallTimeCA=true');

  const keyRows = {
    productCode: grep(/Property="ProductCode"/),
    productVersion: grep(/Property="ProductVersion"/),
    productName: grep(/Property="ProductName"/),
    productLanguage: grep(/Property="ProductLanguage"/),
    allUsers: grep(/Property="ALLUSERS"/),
    arp: grep(/Property="ARP|ARPNOREPAIR|ARPCOMMENTS/),
    documentHead: grep(/<DOCUMENT /),
    dictionaries: grep(/<ROW Path="&lt;AI_DICTS&gt;/),
    build: grep(/<ROW BuildKey="DefaultBuild"/),
    setAppdir: grep(/Action="SET_APPDIR"/),
    setShortcutdir: grep(/Action="SET_SHORTCUTDIR"/),
    shortcuts: scRows,
    customActions: grep(/<ROW Action="/).filter((l) => /MsiCustAct|Type="34"|Type="3106"|MOFENG_INIT/.test(l)),
    installExecuteSequenceTail: grep(/<ROW Action="AI_DeleteLzma"[^>]*Sequence="6599"/),
    componentsKeep: keepRows,
    createFolder: grep(/ManualDelete="true"/),
    directoryRows: grep(/<ROW Directory="(DesktopFolder|ProgramMenuFolder|SHORTCUTDIR|StartMenuFolder|CommonAppDataFolder|MOFENGRDP_Dir)"/)
  };
  const blocking = checks.filter((c) => c.blocking);
  const informational = checks.filter((c) => !c.blocking);
  return {
    checks,
    ok: blocking.every((c) => c.pass),
    blockingPassed: blocking.filter((c) => c.pass).length,
    blockingTotal: blocking.length,
    informationalFailures: informational.filter((c) => !c.pass).map((c) => c.id + ': ' + c.detail),
    keyRows
  };
}

/**
 * 静态解析最终 EXE：PE 头 / manifest / 中文品牌字节 / 坏 APPDIR 字面串。
 * @param {string} exePath
 * @returns {object}
 */
function inspectExe(exePath) {
  const buf = fs.readFileSync(exePath);
  const s = buf.toString('latin1');
  const peHead = buf.subarray(0, 2).toString('latin1');
  const count = (needle) => {
    let n = 0, i = -1;
    while ((i = buf.indexOf(needle, i + 1)) >= 0) n += 1;
    return n;
  };
  const idx = s.indexOf('requestedExecutionLevel');
  let manifestLevel = null, manifestUiAccess = null;
  if (idx >= 0) {
    const tail = s.slice(idx, idx + 400);
    const mm = /level\s*=\s*"([^"]+)"/.exec(tail);
    const uu = /uiAccess\s*=\s*"([^"]+)"/.exec(tail);
    manifestLevel = mm ? mm[1] : null;
    manifestUiAccess = uu ? uu[1] : null;
  }
  return {
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    peHeader2: peHead,
    peHeaderHex: buf.subarray(0, 2).toString('hex'),
    isRealPe: peHead === 'MZ',
    manifestLevel,
    manifestUiAccess,
    brandUtf16Hits: count(Buffer.from(PRODUCT_NAME, 'utf16le')),
    brandUtf8Hits: count(Buffer.from(PRODUCT_NAME, 'utf8')),
    brandGbkHits: count(Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2])),
    del4Hits: count(Buffer.from([0x7f, 0x7f, 0x7f, 0x7f])),
    badLiteralHits: (s.match(/\[ProgramFiles64Folder\]MOFENG-RDP/g) || []).length
  };
}

/**
 * 对 EXE 交付构建做有限重试（逐次记录原文，不换路径/命令/不绕过）。
 * @returns {{attempts:object[],ok:boolean,log:string}}
 */
function buildWithRetry() {
  const attempts = [];
  for (let i = 1; i <= MAX_BUILD_ATTEMPTS; i += 1) {
    if (i > 1) {
      try { fs.rmSync(BUILD_OUTPUT_DIR, { recursive: true, force: true }); }
      catch (err) { warn('重试前清理输出目录失败（忽略）: ' + err.message); }
    }
    const r = invoke(['/build', AIP_PATH]);
    const keyLines = r.out.split(/\r?\n/)
      .filter((l) => /Creating EXE file|Creating MSI|Creating CAB|Build finished|error|Failed|localize|missing/i.test(l))
      .map((l) => l.trim());
    attempts.push({
      attempt: i, exit: r.status, keyLines,
      hasSuccessPhrase: /Build finished successfully/i.test(r.out),
      rawTail: r.out.split(/\r?\n/).slice(-16).join('\n')
    });
    log('/build 第 ' + i + ' 次: EXIT=' + r.status + ' | ' + keyLines.join(' || '));
    if (r.status !== 0) log('  失败原文(尾部): ' + JSON.stringify(attempts[i - 1].rawTail));
    if (r.status === 0 && /Build finished successfully/i.test(r.out)) {
      return { attempts, ok: true, log: r.out };
    }
    if (i < MAX_BUILD_ATTEMPTS) {
      log('  等待 ' + RETRY_DELAY_MS + 'ms 后重试（不换路径、不换命令、不绕过）');
      sleepSync(RETRY_DELAY_MS);
    }
  }
  return { attempts, ok: false, log: attempts[attempts.length - 1].rawTail };
}

/**
 * 【DEF-02 旁证，尽力而为、失败不影响主交付】用主 .aip 的副本额外构建一个
 * MsiOutside 独立 MSI，纯 Node 字节扫描中文品牌 GBK / DEL×4 命中。
 * 判据与已验证探针一致：codepage 936 <-> GBK>0；codepage 1252 <-> 仅 DEL×4。
 * 该 MSI 不交付、不改变交付物类型，仅用于静态取证。
 * @returns {object}
 */
function buildCodepageProbe() {
  const out = { attempted: true, ok: false, reason: null };
  try {
    fs.copyFileSync(AIP_PATH, CODEPAGE_AIP);
    const setOut = invoke(['/edit', CODEPAGE_AIP, '/SetOutputType', 'MsiOutside']);
    if (setOut.status !== 0) { out.reason = '/SetOutputType MsiOutside EXIT=' + setOut.status; return out; }
    fs.rmSync(CODEPAGE_OUT_DIR, { recursive: true, force: true });
    fs.rmSync(CODEPAGE_CACHE, { recursive: true, force: true });
    let build = null;
    for (let i = 1; i <= MAX_BUILD_ATTEMPTS; i += 1) {
      const r = invoke(['/build', CODEPAGE_AIP]);
      if (r.status === 0 && /Build finished successfully/i.test(r.out)) { build = { exit: 0, attempt: i, out: r.out }; break; }
      build = { exit: r.status, attempt: i, out: r.out };
      if (i < MAX_BUILD_ATTEMPTS) sleepSync(RETRY_DELAY_MS);
    }
    if (!build || build.exit !== 0) { out.reason = '旁证 MSI build 失败 EXIT=' + (build ? build.exit : 'null'); return out; }
    const msi = walkFiles(CODEPAGE_OUT_DIR).find((p) => /\.msi$/i.test(p));
    if (!msi) { out.reason = '未找到旁证 MSI'; return out; }
    const buf = fs.readFileSync(msi);
    const count = (needle) => { let n = 0, i = -1; while ((i = buf.indexOf(needle, i + 1)) >= 0) n += 1; return n; };
    out.ok = true;
    out.msi = path.relative(PROJECT_ROOT, msi).replace(/\\/g, '/');
    out.msiBytes = buf.length;
    out.buildAttempt = build.attempt;
    out.brandGbkHits = count(Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2]));
    out.del4Hits = count(Buffer.from([0x7f, 0x7f, 0x7f, 0x7f]));
    out.brandUtf8Hits = count(Buffer.from(PRODUCT_NAME, 'utf8'));
    out.inferredCodepage = out.brandGbkHits > 0 ? 936 : (out.del4Hits > 0 ? 1252 : 'unknown');
    out.criterion = 'GBK 品牌字节命中>0 <=> codepage 936（probe-msi.json 的 _StringPool 精确解析已验证该判据）';
  } catch (err) {
    out.reason = 'exception: ' + err.message;
  }
  return out;
}

/** 只读采集 git status --porcelain。 @returns {{exit:number,text:string}} */
function gitStatusPorcelain() {
  try {
    const out = execFileSync('git', ['-C', PROJECT_ROOT, 'status', '--porcelain'], {
      encoding: 'utf8', windowsHide: true, timeout: 60000, maxBuffer: 8 * 1024 * 1024
    });
    return { exit: 0, text: String(out) };
  } catch (err) {
    return { exit: typeof err.status === 'number' ? err.status : -1, text: String(err.stdout || '') + String(err.stderr || '') };
  }
}

/** 运行 5 个 --check-only 只读采集器（不运行任何写入型历史脚本）。 @returns {object[]} */
function runCollectors() {
  return COLLECTORS.map((rel) => {
    const abs = path.join(PROJECT_ROOT, rel);
    try {
      const out = execFileSync(process.execPath, [abs, '--check-only'], {
        encoding: 'utf8', cwd: PROJECT_ROOT, windowsHide: true,
        timeout: 180000, maxBuffer: 16 * 1024 * 1024
      });
      return { rel, exit: 0, tail: String(out).trim().split(/\r?\n/).slice(-10).join('\n') };
    } catch (err) {
      return {
        rel, exit: typeof err.status === 'number' ? err.status : -1,
        tail: (String(err.stdout || '') + String(err.stderr || '')).trim().split(/\r?\n/).slice(-10).join('\n')
      };
    }
  });
}

/** 只读统计 docs/DEPLOY-*.json 数量与 DECISION-LIST 的 12.22 命中数。 @returns {object} */
function collectRepoCaliber() {
  const docs = path.join(PROJECT_ROOT, 'docs');
  const deps = fs.readdirSync(docs).filter((f) => /^DEPLOY-.*\.json$/.test(f));
  const depAll = deps.length;
  const depScan = deps.filter((f) => !/^DEPLOY-EVIDENCE-CHAIN-/.test(f)).length;
  const decision = path.join(docs, 'DECISION-LIST.md');
  const has1222 = fs.existsSync(decision) ? (fs.readFileSync(decision, 'utf8').match(/12\.22/g) || []).length : null;
  return { jsonCountAll: depAll, jsonCountScan: depScan, decisionListHas1222: has1222 };
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function main() {
  log('=== 魔程化解 MOFENG-RDP ' + PRODUCT_VERSION + ' 六缺陷修复重编译开始 ===');
  log('发布口径: ' + RELEASE_CAVEAT);
  log('水印: ' + WATERMARK);
  log('编译器: ' + AI_COM);
  log('独立工作目录: ' + WORK_DIR);

  if (!fs.existsSync(AI_COM)) fatal('未找到 AdvancedInstaller.com: ' + AI_COM);
  if (!fs.existsSync(PAYLOAD_DIR)) fatal('未找到载荷副本: ' + PAYLOAD_DIR);
  if (!fs.existsSync(DIFF_MANIFEST_PATH)) fatal('未找到载荷 diff 清单: ' + DIFF_MANIFEST_PATH);

  // ── 开工守卫（硬编码基线 + 全量快照）──
  const guardStart = verifyHardcodedGuards('开工前');
  if (!guardStart.ok) fatal('开工前硬编码守卫基线不一致，停止构建');
  const snapStart = snapshotGuards();
  REPORT.guards = { startHardcoded: guardStart.results, startSnapshotCount: Object.keys(snapStart).length };
  log('开工前只读资产快照文件数 = ' + Object.keys(snapStart).length);

  const payloadCount = walkFiles(PAYLOAD_DIR).length;
  const srcPayloadCount = walkFiles(SRC_PAYLOAD_DIR).length;
  log('载荷副本文件数 = ' + payloadCount + ' | 只读源 = ' + srcPayloadCount);
  if (payloadCount !== 212) warn('载荷副本文件数不是预期 212（如实记录）: ' + payloadCount);
  if (srcPayloadCount !== 211) warn('只读源文件数不是预期 211（如实记录）: ' + srcPayloadCount);

  ensureDataTemplates();

  // ── 幂等：只清理本脚本自己上一轮的固定名字产物 ──
  fs.rmSync(BUILD_OUTPUT_DIR, { recursive: true, force: true });
  fs.rmSync(CACHE_DIR, { recursive: true, force: true });

  // ── 1) newproject（DEF-02：-lang zh 决定 codepage 936）──
  const newProject = invoke(['/newproject', AIP_PATH, '-type', 'professional', '-lang', LANG, '-overwrite']);
  if (newProject.status !== 0) fatal('/newproject 失败 EXIT=' + newProject.status + '\n' + newProject.out);
  if (!fs.existsSync(AIP_PATH)) fatal('.aip 未生成');
  log('/newproject -lang ' + LANG + ' OK, .aip bytes=' + fs.statSync(AIP_PATH).size);
  REPORT.newProject = { args: ['/newproject', AIP_PATH, '-type', 'professional', '-lang', LANG, '-overwrite'], exit: 0 };

  // ── 2) edit 序列（无 /SetProperty APPDIR=）──
  const editCommands = buildEditCommands();
  const editResults = [];
  for (const cmd of editCommands) {
    const r = invoke(['/edit', AIP_PATH].concat(cmd.args));
    const ok = r.status === 0;
    editResults.push({
      label: cmd.label, args: cmd.args, exit: r.status, ok, critical: cmd.critical,
      out: r.out.trim().slice(0, 400)
    });
    if (ok) log('  [OK]   ' + cmd.label);
    else if (cmd.critical) fatal('关键 /edit 失败: ' + cmd.label + ' EXIT=' + r.status + '\n' + r.out);
    else warn('非关键 /edit 失败（如实记录并继续）: ' + cmd.label + ' EXIT=' + r.status + ' out=' + JSON.stringify(r.out.trim().slice(0, 200)));
  }
  REPORT.editCommands = editResults;

  // ── 3) 属性回读校验 ──
  const readbacks = {};
  for (const prop of ['ProductName', 'ProductVersion', 'ProductLanguage', 'APPDIR']) {
    const r = invoke(['/edit', AIP_PATH, '/GetProperty', prop]);
    readbacks[prop] = { exit: r.status, value: r.out.trim() };
    log('回读 ' + prop + ' = ' + JSON.stringify(r.out.trim()) + ' (EXIT=' + r.status + ')');
  }
  REPORT.propertyReadback = readbacks;
  if (readbacks.ProductName.value !== PRODUCT_NAME) fatal('产品名回读不一致（中文编码异常）');
  if (readbacks.ProductVersion.value !== PRODUCT_VERSION) fatal('版本回读不一致');
  if (readbacks.ProductLanguage.value !== PRODUCT_LANGUAGE) fatal('ProductLanguage 回读不为 2052');

  // ── 4) 精确 XML 编辑：UACExecutionLevel=2 + ProductCode 换新兜底 ──
  const uacInject = injectUacExecutionLevel();
  log('UAC XML 注入: injected=' + uacInject.injected + ' alreadyPresent=' + !!uacInject.alreadyPresent + ' matches=' + uacInject.matches);
  REPORT.uacInjection = uacInject;
  if (!uacInject.injected && !uacInject.alreadyPresent) fatal('UACExecutionLevel 注入失败');
  const pcFix = assertAndFixProductCode();
  log('ProductCode 校正: method=' + pcFix.method + ' changed=' + pcFix.changed);
  REPORT.productCodeFix = pcFix;

  // ── 5) 静态断言 .aip 结构 + 提取关键行 ──
  const aipAssert = assertAipStructure();
  for (const c of aipAssert.checks) {
    log('  [' + (c.pass ? 'PASS' : 'FAIL') + ']' + (c.blocking ? '[红线]  ' : '[信息]  ') + c.id + ' :: ' + c.detail);
  }
  REPORT.aipStructureChecks = aipAssert.checks;
  REPORT.aipStructureBlocking = {
    passed: aipAssert.blockingPassed, total: aipAssert.blockingTotal, ok: aipAssert.ok
  };
  REPORT.aipStructureInformationalFailures = aipAssert.informationalFailures;
  REPORT.aipKeyRows = aipAssert.keyRows;
  if (aipAssert.informationalFailures.length > 0) {
    warn('缺陷效果断言（非红线，不阻断）未全过，如实记录: ' + JSON.stringify(aipAssert.informationalFailures));
  }
  if (!aipAssert.ok) fatal('.aip 红线结构静态断言未通过，停止构建');
  REPORT.product = {
    name: PRODUCT_NAME, version: PRODUCT_VERSION, manufacturer: MANUFACTURER,
    projectLanguage: LANG, productLanguage: PRODUCT_LANGUAGE,
    productCode: NEW_PRODUCT_CODE, previousProductCode211: OLD_PRODUCT_CODE_211,
    outputType: 'ExeInside（单文件 EXE，MSI 内嵌）', packageType: 'x64 (MsiPackageType=x64)',
    buildName: BUILD_NAME, aip: path.relative(PROJECT_ROOT, AIP_PATH).replace(/\\/g, '/'),
    aipBytes: fs.statSync(AIP_PATH).size
  };

  // ── 6) DEF-04 决定性：载荷来源必须全部是「修改后的副本」──
  const payloadSrc = verifyAipPayloadSources();
  REPORT.payloadChain = {
    srcPayloadDir: 'installer/payload/（只读源，零改写）',
    copyPayloadDir: 'installer/fix-2.1.2/payload/（本轮新建副本）',
    srcFileCount: srcPayloadCount,
    copyFileCount: payloadCount,
    aipFileNameRows: (fs.readFileSync(AIP_PATH, 'utf8').match(/FileName=/g) || []).length,
    sourceVerification: payloadSrc,
    diffManifest: JSON.parse(fs.readFileSync(DIFF_MANIFEST_PATH, 'utf8'))
  };
  log('载荷来源校验: total=' + payloadSrc.total + ' real=' + payloadSrc.realPayloadSources +
    ' builtin=' + payloadSrc.builtinResources.length + ' missing=' + payloadSrc.missing.length +
    ' escaped=' + payloadSrc.escaped.length + ' startPortableIsModifiedCopy=' + payloadSrc.startPortable.isModifiedCopy +
    ' firstRunCmdInAip=' + payloadSrc.startPortable.firstRunCmdInAip);
  if (!payloadSrc.ok) fatal('.aip 载荷来源校验未通过（可能误引用只读源而非修改后副本），停止构建');

  // ── 7) build（对偶发 bootstrapper 文件锁做有限重试）──
  const build = buildWithRetry();
  REPORT.build = {
    attempts: build.attempts, succeeded: build.ok, retryCount: build.attempts.length - 1,
    keyLogLines: build.ok ? build.log.split(/\r?\n/)
      .filter((l) => /Creating EXE file|Build finished|Creating MSI|Creating CAB|error|warning/i.test(l))
      .map((l) => l.trim()) : []
  };
  const buildLogText = build.attempts
    .map((a) => '===== ATTEMPT ' + a.attempt + ' EXIT=' + a.exit + ' =====\n' + a.rawTail)
    .join('\n\n');
  fs.writeFileSync(BUILD_LOG_PATH, buildLogText + '\n', 'utf8');
  if (!build.ok) fatal('build 连续 ' + MAX_BUILD_ATTEMPTS + ' 次失败，未产出 EXE。最后一次日志尾部：\n' + build.attempts[build.attempts.length - 1].rawTail);

  // ── 8) 定位编译原始产物并复制到交付路径（绝不动 2.1.0 / 2.1.1）──
  const exes = walkFiles(BUILD_OUTPUT_DIR)
    .filter((p) => /\.exe$/i.test(p))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 1024 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  if (exes.length === 0) fatal('build 成功但未在输出目录找到 EXE 产物');
  const sourceExe = exes[0].p;
  fs.copyFileSync(sourceExe, FINAL_EXE);
  REPORT.build.sourceExe = path.relative(PROJECT_ROOT, sourceExe).replace(/\\/g, '/');
  REPORT.build.sourceExeBytes = exes[0].size;
  log('编译原始产物: ' + REPORT.build.sourceExe + ' (' + exes[0].size + ' bytes)');

  // ── 9) 静态自检最终 EXE（真实 PE）──
  const exeInfo = inspectExe(FINAL_EXE);
  REPORT.finalExe = Object.assign({ absolutePath: FINAL_EXE }, exeInfo);
  log('最终 EXE: ' + FINAL_EXE);
  log('字节数: ' + exeInfo.bytes + ' | sha256: ' + exeInfo.sha256 +
    ' | PE 头: ' + JSON.stringify(exeInfo.peHeader2) + ' (hex ' + exeInfo.peHeaderHex + ')');
  log('manifest level=' + exeInfo.manifestLevel + ' | UTF-16LE 品牌=' + exeInfo.brandUtf16Hits +
    ' | UTF-8 品牌=' + exeInfo.brandUtf8Hits + ' | GBK 品牌=' + exeInfo.brandGbkHits +
    ' | DEL×4=' + exeInfo.del4Hits + ' | 坏 APPDIR 字面串=' + exeInfo.badLiteralHits);
  const exeChecks = [
    { id: 'E01 真实 PE（MZ 头）', pass: exeInfo.isRealPe, detail: 'header2=' + exeInfo.peHeaderHex },
    { id: 'E02 EXE 请求管理员权限', pass: exeInfo.manifestLevel === 'requireAdministrator', detail: 'level=' + exeInfo.manifestLevel },
    { id: 'E03 中文品牌进入产物（UTF-16LE 或 UTF-8）', pass: exeInfo.brandUtf16Hits > 0 || exeInfo.brandUtf8Hits > 0,
      detail: 'utf16=' + exeInfo.brandUtf16Hits + ' utf8=' + exeInfo.brandUtf8Hits },
    { id: 'E04 产物不含坏 APPDIR 字面串', pass: exeInfo.badLiteralHits === 0, detail: 'hits=' + exeInfo.badLiteralHits },
    { id: 'E05 单文件 EXE 体积合理（>10MB）', pass: exeInfo.bytes > 10 * 1024 * 1024, detail: 'bytes=' + exeInfo.bytes }
  ];
  for (const c of exeChecks) log('  [' + (c.pass ? 'PASS' : 'FAIL') + '] ' + c.id + ' :: ' + c.detail);
  REPORT.exeChecks = exeChecks;
  if (!exeChecks.every((c) => c.pass)) fatal('最终 EXE 静态自检未通过');

  // ── 10) DEF-02 旁证 MSI（尽力而为，失败如实记录，不影响主交付）──
  const codepageProbe = buildCodepageProbe();
  REPORT.codepageProbe = codepageProbe;
  log('DEF-02 旁证 MSI: ok=' + codepageProbe.ok + ' inferredCodepage=' + (codepageProbe.inferredCodepage || 'n/a') +
    ' gbk=' + (codepageProbe.brandGbkHits || 0) + ' del4=' + (codepageProbe.del4Hits || 0) +
    (codepageProbe.reason ? ' reason=' + codepageProbe.reason : ''));

  // ── 11) 完工守卫复核（硬编码 + 全量快照零改写）──
  const guardEnd = verifyHardcodedGuards('完工后');
  const snapEnd = snapshotGuards();
  const snapDiff = diffSnapshots(snapStart, snapEnd);
  REPORT.guards.endHardcoded = guardEnd.results;
  REPORT.guards.endSnapshotCount = Object.keys(snapEnd).length;
  REPORT.guards.snapshotDiff = snapDiff;
  REPORT.guards.zeroRewrite = guardStart.ok && guardEnd.ok &&
    snapDiff.added.length === 0 && snapDiff.removed.length === 0 && snapDiff.changed.length === 0;
  REPORT.guards.oldExesProtected = true;
  log('完工零改写: hardcodeStart=' + guardStart.ok + ' hardcodeEnd=' + guardEnd.ok +
    ' snapAdded=' + snapDiff.added.length + ' snapRemoved=' + snapDiff.removed.length +
    ' snapChanged=' + snapDiff.changed.length + ' => zeroRewrite=' + REPORT.guards.zeroRewrite);
  if (!REPORT.guards.zeroRewrite) fatal('完工后出现既有资产改写，违反零污染红线');

  // ── 12) 只读采集仓库口径与 git status ──
  const caliber = collectRepoCaliber();
  const gitStatus = gitStatusPorcelain();
  REPORT.decisionListHas1222 = caliber.decisionListHas1222;
  REPORT.jsonCountAll = caliber.jsonCountAll;
  REPORT.jsonCountScan = caliber.jsonCountScan;
  REPORT.gitStatusPorcelain = { exit: gitStatus.exit, text: gitStatus.text };
  log('docs/DECISION-LIST.md "12.22" 命中（只读，不 append）= ' + caliber.decisionListHas1222 +
    ' | jsonCount ' + caliber.jsonCountAll + '/' + caliber.jsonCountScan);
  log('git status --porcelain EXIT=' + gitStatus.exit + ' 行数=' + gitStatus.text.trim().split(/\r?\n/).filter(Boolean).length);

  // ── 13) 5 个 --check-only 只读采集器 ──
  const collectors = runCollectors();
  REPORT.collectors = collectors;
  REPORT.collectorsAllGreen = collectors.every((c) => c.exit === 0);
  for (const c of collectors) log('  [collector] ' + c.rel + ' EXIT=' + c.exit);
  log('5 个 --check-only 采集器全绿 = ' + REPORT.collectorsAllGreen);

  // ── 14) 6 项缺陷逐项如实判定 ──
  /** 便于报告动态引用某条断言的真实结果（不写死 PASS）。 */
  const ck = (id) => {
    const c = aipAssert.checks.find((x) => x.id.indexOf(id) === 0);
    return c ? { pass: c.pass, detail: c.detail } : { pass: null, detail: '(not-found)' };
  };
  REPORT.defects = {
    'DEF-01': {
      title: '交付安装/卸载命令在本机不可用', status: '已修',
      evidence: 'QA 2026-12-03 实机：带 /exelog /L*V 组合多次静默挂起/退出/零安装痕迹；唯一可用为 /exenoui /q /norestart（2.78s，EXIT 成功）',
      fix: '2.1.1 自检 qaGuidance 误把 msiexec 专用 /L*V 当 EXE 开关、并把 /exebasicui /exelog 列为首选。2.1.2 交付命令统一改为唯一实测可用的最简形式；副本 README-PORTABLE.md 新增「安装版交付命令与日志限制」章节，给出事件日志 / 卸载 msiexec /L*V / 统一 log 目录三种替代取日志方式',
      staticVerification: 'stubs/x86/ExternalUi.exe UTF-16 明文开关表（probe-discovery.json S7）：含 /exenoui /q /norestart /x /exelog；/L*V 在 UTF-16 与 ASCII 均 0 命中（属 msiexec 开关）',
      qaHandoff: 'QA 实机回归用 MOFENG-RDP-Setup-2.1.2.exe /exenoui /q /norestart；成功路径不生成 install-exe.log / install-msi.log 属预期'
    },
    'DEF-02': {
      title: '中文产品名未生效', status: '部分修',
      evidence: '2.1.1 为 -lang en 项目，MSI _StringPool codepage=1252；probe-msi.json 显示 enc_en.msi 品牌 UTF-8/UTF-16LE/GBK 全 0 命中、DEL×4 命中 10 次（正是 QA 观察到的「4 个 DEL 控制字符 + .lnk」与 ARP DisplayName 为空）',
      fix: '/newproject -lang zh + /SetProperty ProductLanguage=2052（probe-def02-preflight 决定性结论策略 B）。-lang en 仅加 ProductLanguage=2052 的 P1 无效（GBK=0/DEL4=10）；-lang zh 的 P2 有效（GBK=4/DEL4=5），P3 证明 zh + ExeInside + UAC 能真实产出 MZ EXE',
      staticVerification: {
        aipDocumentLanguage: LANG, productLanguage: PRODUCT_LANGUAGE,
        uiDictionary: 'ui_zh.ail；断言 A10=' + JSON.stringify(ck('A10')) +
          ' A11=' + JSON.stringify(ck('A11')) + ' A12=' + JSON.stringify(ck('A12')),
        productNameReadback: readbacks.ProductName.value,
        probeMsiCodepage: 'probe-msi.json enc_zh.msi _StringPool codepage=936 / GBK=5 / DEL4=5；enc_en.msi codepage=1252 / GBK=0 / DEL4=10',
        thisBuildCodepageProbe: codepageProbe
      },
      residual: 'zh 项目 MSI 内仍有 DEL×4 残留命中（P2=5、enc_zh=5），系部分 UI/字符串池条目；不夸大。未手动注入 ProjectSummaryComponent（已知会致编译器 ACCESS_VIOLATION 0xc0000005，属红线）',
      qaHandoff: 'ARP「程序和功能」DisplayName 是否为「魔程化解」、快捷方式名是否仍含 DEL 控制字符，必须由 QA 实机回归核销'
    },
    'DEF-03': {
      title: '快捷方式数量/位置不足', status: '部分修',
      evidence: 'QA 实机：仅公共桌面 1 个、开始菜单 0 个；2.1.1 .aip 静态虽有 5 行 Shortcut，但 StartMenuFolder 是 TARGETDIR 下 pseudo-root，实机未落开始菜单',
      fix: '快捷方式 5→8；落点由单一 StartMenuFolder 扩展为 DesktopFolder + ProgramMenuFolder + SHORTCUTDIR + StartMenuFolder（probe-discovery S6 四种 -dir 均 exit=0）；新增 2 个「首次运行初始化」引导入口',
      staticVerification: 'Shortcut 行数 ' + aipAssert.keyRows.shortcuts.length +
        '；断言 A14=' + JSON.stringify(ck('A14')) + ' A15=' + JSON.stringify(ck('A15')) +
        ' A16=' + JSON.stringify(ck('A16')) + '；全部 target 在载荷副本内存在（prepare-payload.cjs 已逐个核实）',
      residual: '2.1.1 已证明「.aip 静态行数 ≠ 实机落点数」，故 MSI 静态层不能替代实机；per-machine(ALLUSERS=1) / per-user 差异与快捷方式目录策略未做实机验证',
      qaHandoff: 'QA 实机清点公共桌面/所有用户开始菜单/产品子菜单的快捷方式数量与位置'
    },
    'DEF-04': {
      title: 'IMP-01 目录分叉 + 卸载残留（含 .env 凭据）', status: '已修（载荷层，静态实证）',
      evidence: 'QA 实机：START-PORTABLE.bat 写 %PARENT%\\MOFENG-RDP-Data，导致 .env(302B)/state/audit 落在 C:\\Program Files (x86)\\MOFENG-RDP-Data\\ 并在卸载后残留；C:\\ProgramData\\MOFENG-RDP 始终仅 2 个 .keep',
      fix: '载荷副本 START-PORTABLE.bat 改为 if not defined MOFENG_CFG_DIR set "MOFENG_CFG_DIR=%ProgramData%\\MOFENG-RDP"，与 tools/start.bat(:11)、.aip 的 CommonAppDataFolder\\MOFENG-RDP 三处统一；README-PORTABLE.md 同步修订口径',
      staticVerification: {
        sourceVerification: payloadSrc,
        note: '本脚本 verifyAipPayloadSources() 逐条解析 .aip 的 SourcePath，断言全部落在修改后的载荷副本内、无一条逃逸到只读源 installer/payload/；START-PORTABLE.bat 源 sha=' +
          payloadSrc.startPortable.sha + '（副本修改后）≠ 源目录 sha=' + payloadSrc.startPortable.srcPayloadSha + '；first-run-init.cmd 亦已进入 .aip',
        diff: REPORT.payloadChain.diffManifest.addedFiles
      },
      residual: '绿色版「no admin required」与 ProgramData ACL 潜在冲突：若管理员安装版已创建并加固该目录，非管理员绿色版首次写入可能失败。取舍为统一目录优先（消除凭据残留），此限制如实披露',
      qaHandoff: 'QA 实机启动一次后确认 .env/state/audit 落在 %ProgramData%\\MOFENG-RDP，且 C:\\Program Files (x86)\\MOFENG-RDP-Data 不再产生'
    },
    'DEF-05': {
      title: '卸载保留 data/log 设计未生效', status: '部分修',
      evidence: 'QA 实机：C:\\ProgramData\\MOFENG-RDP 整目录在卸载后被删除（keepDataDesignFailed=true）；2.1.1 依赖 /SetFolderOperations -remove_folder no，但 probe-discovery S5 / probe-build A_diff 实证对 .aip 零 diff',
      fix: '改用官方 /SetComponentAttribute -feature_name MainFeature -component_name keep|keep_1 -permanent，令 keep/keep_1 组件 Attributes=16 (msidbComponentAttributesPermanent)；/SetFolderOperations 保留为如实记录（预期零 diff）',
      staticVerification: '断言 A17=' + JSON.stringify(ck('A17')) +
        '；keep/keep_1 实际行：' + JSON.stringify(aipAssert.keyRows.componentsKeep),
      residual: 'Permanent 组件仅保证组件资源不被卸载删除，不能静态保证整个 ProgramData 目录被保留；QA 2.1.1 观察到的是整目录删除，其实机效果无法由本脚本（不实机卸载）验证',
      qaHandoff: 'QA 实机安装→启动→卸载后，确认 %ProgramData%\\MOFENG-RDP 及 data/log/.env 是否保留'
    },
    'DEF-06': {
      title: 'IMP-02 无首次运行引导', status: '部分修',
      evidence: 'QA 实机：安装后 4 项全否（无 .env / 无 seed / 未启动服务 / 浏览器窗口 0）；命令行 /? 全表无 /NewCustomAction，AI_LaunchApp 仅存在于 9 个主题 ExitDialog UI 控制事件，静默安装不触发',
      crlfAwareReprobe: {
        finding: 'installer/fix-2.1.2/_probe/probe-ca-crlf.json：修正上一轮 marker(\\n vs CRLF) 与注入位置 bug 后，编译器【接受】手工注入的 MsiCustActComponent + MsiInstExSeqComponent，/build EXIT=0，产出 MSI 内 MOFENG_INIT_RUNTIME 命中 1 次、first-run-init.cmd 命中 1 次',
        correction: '上一轮 probe-build.cjs 的 injected=false/false 系探针实现 bug，并非编译器拒绝；其 3 次 EXIT=3758162020 首跑原文为「Resources referred by the project are missing: _probe\\data-template\\*.keep」，与 CA 无关',
        decision: '虽技术可行，仍【主动不注入】安装时同步 CustomAction'
      },
      decisionRationale: '规格硬红线「不得导致静默安装挂起」；QA 回归命令 /exenoui /q /norestart 走 msiexec /qn，安装时同步 CA 会启动 CMD/PowerShell 子进程并阻塞安装事务；本轮不做实机安装，无法验证其不挂起。按「不硬改、不伪造、触发红线如实说明」纪律，采用规格明确允许的间接实现',
      fix: '新增 tools/first-run-init.cmd（ASCII、幂等、.env 已存在即跳过、不启服务、不弹浏览器，调 init-runtime.ps1 -CfgDir %ProgramData%\\MOFENG-RDP -ImportSeed）+ 桌面/开始菜单「首次运行初始化」快捷方式 + tools/start.bat 既有 .env 不存在即自举逻辑（QA 已实机验证该自举能生成 .env + seed）+ README 引导章节',
      staticVerification: '断言 A16=' + JSON.stringify(ck('A16')) + ' A20=' + JSON.stringify(ck('A20')) +
        '；.aip 含 first-run-init.cmd 快捷方式且不含 MOFENG_INIT_RUNTIME（确认无安装时同步 CA）；载荷副本内该脚本内容已核实为 ASCII + 幂等 + 不启服务/浏览器',
      residual: '安装后不自动生成 .env/seed，需首次运行任一启动入口或点击「首次运行初始化」；这与「安装后自动引导」仍有差距，如实判部分修',
      qaHandoff: 'QA 实机点击「首次运行初始化」或直接启动一次，确认 %ProgramData%\\MOFENG-RDP\\.env + seed 生成，且安装过程零挂起'
    }
  };

  // ── 15) 交付命令与静态依据（DEF-01 落地）──
  REPORT.qaGuidance = {
    note: 'QA 任务 #5 独立做实机安装/启动/卸载回归；以下为本轮静态层给出的命令与依据，非最终判定',
    requiresAdministrator: true,
    requiresAdministratorReason: 'EXE manifest = requireAdministrator，且目标写 C:\\Program Files；未数字签名，UAC / SmartScreen 可能提示',
    silentInstall: 'MOFENG-RDP-Setup-2.1.2.exe /exenoui /q /norestart',
    silentInstallRationale: '本机唯一实测可用（QA 2026-12-03，pid 46452，2.78s）；禁止再加 /exelog 或 /L*V（前者组合曾多次挂起，后者是 msiexec 开关而非 EXE bootstrapper 开关）',
    uninstallByProductCode: 'msiexec /x ' + NEW_PRODUCT_CODE + ' /qn /norestart /L*V <绝对路径\\uninstall.log>',
    uninstallByExe: 'MOFENG-RDP-Setup-2.1.2.exe /x /q',
    productCodeFromThisBuild: NEW_PRODUCT_CODE,
    productCodeLookup: [
      '本自检报告 product.productCode 字段（从新版 .aip 的 <ROW Property="ProductCode" .../> 读出）',
      '实机安装后注册表 HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* 中 DisplayName 等于「' + PRODUCT_NAME + '」项的 PSChildName'
    ],
    logAlternatives: [
      'Windows 事件日志 Application / MsiInstaller',
      '卸载时 msiexec /x <ProductCode> /qn /norestart /L*V <log>（QA 上轮实测生成 326,656 B 日志）',
      '安装后查看 %ProgramData%\\MOFENG-RDP\\log\\（本版统一数据目录，见 DEF-04）'
    ],
    switchEvidence: 'stubs/x86/ExternalUi.exe UTF-16 开关表（probe-discovery.json S7）；成功路径不生成 install-exe.log / install-msi.log 属预期',
    importantNote: '2.1.2 使用全新 ProductCode，与 2.1.1 是不同 MSI 产品，不会自动升级替换；QA 回归前须确认 2.1.1 已卸载复位'
  };

  // ── 16) limits / known issues / created files ──
  REPORT.limits = [
    'EXE bootstrapper 偶发文件锁（EXIT=3758162020）以最多 3 次有限重试应对，逐次记录原文；不换路径、不换命令、不绕过、不静默降级为 MSI',
    '未对 EXE 内嵌 MSI+CAB 解包（本机无 7za.exe）；DEF-02 的 codepage 证据来自同配置独立 MSI 探针（probe-msi.json _StringPool 精确解析）与本轮旁证 MSI 字节扫描',
    'DEF-06 主动不注入安装时同步 CustomAction（静默挂起红线），采间接引导；详见 defects.DEF-06.crlfAwareReprobe',
    'DEF-03/DEF-05/DEF-06 的实机落点/卸载保留/首次运行效果均须 QA 任务 #5 核销；本脚本仅做静态/结构层自检，不夸大',
    '未实机安装/卸载、未清理任何系统或个人目录残留、未运行任何写入型历史脚本、未执行 git 写操作、未联网、未 append docs/DECISION-LIST.md',
    '未新增任何 docs/ 资产，jsonCount 全量/扫描域保持 19/17，DECISION-LIST.md 的 12.22 命中保持 0',
    '发布口径恒为「内测 / 演示版，未达正式生产发布门槛」；水印「供参考 · 不替代人工放行 / 确认」'
  ];
  REPORT.knownIssuesStillPresent = {
    def02Del4Residual: 'zh 项目 MSI 内仍有 DEL×4 残留命中（探针 P2=5 / enc_zh=5），如实披露，ARP 呈现交 QA 核销',
    def03StaticVsReal: 'MSI 静态 Shortcut 行数不等于实机落点数（2.1.1 已证明），实机清点交 QA',
    def05DirectoryRetention: 'Permanent 组件不静态等价于整目录保留，实机卸载保留交 QA',
    def06NoInstallTimeAutomation: '安装后无自动初始化，需首次运行触发（红线取舍）',
    programDataAcl: '绿色版非管理员写入 ProgramData 的潜在 ACL 冲突（DEF-04 取舍），如实披露'
  };

  const created = [];
  for (const p of walkFiles(WORK_DIR)) {
    const rel = path.relative(PROJECT_ROOT, p).replace(/\\/g, '/');
    created.push(rel);
  }
  if (fs.existsSync(FINAL_EXE)) created.push(path.relative(PROJECT_ROOT, FINAL_EXE).replace(/\\/g, '/'));
  REPORT.createdFiles = created;
  REPORT.createdFilesUnderProbe = created.filter((f) => f.includes('/_probe/')).length;
  REPORT.createdFilesUnderPayloadCopy = created.filter((f) => f.includes('/fix-2.1.2/payload/')).length;

  REPORT.buildSucceeded = true;
  persistReport();
  log('自检报告已写入: ' + REPORT_PATH);
  log('=== 构建完成（EXIT=0）===');
}

main();
