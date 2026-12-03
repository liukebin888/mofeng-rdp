#!/usr/bin/env node
/**
 * @file build-setup-2.1.1.cjs
 * @description
 *   魔程化解 (MOFENG-RDP) 2.1.1 —— BugFix 版 EXE 安装包真实重编译脚本。
 *
 *   修复目标（针对 2026-12-03 两次实机安装失败 / MsiInstaller Error 1606）：
 *     1) Error 1606 根因：上一轮构建把 `[ProgramFiles64Folder]MOFENG-RDP`
 *        这一**带方括号的字面串**强制写进 MSI Property 表（/SetProperty APPDIR=），
 *        MSI 运行时不会重新解析 Property 表里的方括号，且 bootstrapper PE 为
 *        i386 时 ProgramFiles64Folder 可能未定义 -> 串被当作网络位置 -> 1606。
 *        本轮：移除 /SetProperty APPDIR=，改用官方
 *        `/SetAppdir -buildname DefaultBuild -path '[ProgramFilesFolder]MOFENG-RDP'`
 *        生成 SET_APPDIR (Type 307) 自定义动作在 CostFinalize 前解析为真实目录；
 *        属性名由 ProgramFiles64Folder 改为 32/64 通用的 ProgramFilesFolder。
 *     2) 提权缺失：EXE bootstrapper manifest 原为 asInvoker，却要写 Program Files。
 *        19.1 命令行 /edit 无设置 UAC 执行级别的命令（/? 全命令列表已确认），
 *        故在**新建的 .aip 副本**上做精确 XML 编辑，注入 Build 表合法字段
 *        `UACExecutionLevel="2"`（实测枚举：0=asInvoker, 1=highestAvailable,
 *        2=requireAdministrator），build 后静态解析 PE manifest 确认。
 *     3) 产品名：保持中文品牌「魔程化解」一字不改，用官方
 *        /SetProperty ProductName 写入 + /GetProperty 回读校验；静态确认
 *        最终 EXE 内 UTF-16LE 品牌名存在。事件日志 `Product:` 为空经分析为
 *        1606 早期失败的连带现象（安装事务在 CostFinalize 前即终止，尚未登记
 *        ARP 产品条目），实机「程序和功能」显示名交由 QA 核验。
 *
 *   设计约束（团队红线）：
 *   - append-only：只在 installer/fix-1606/ 内新建中间文件、以及
 *     installer/MOFENG-RDP-Setup-2.1.1.exe 这一新文件名；零改写任何既有资产。
 *   - 绝对不覆盖 installer/MOFENG-RDP-Setup-2.1.0.exe（权威采集器 R03 硬编码），
 *     开工/完工都校验其 sha256 与字节数。
 *   - 开工/完工各校验 5 项守卫文件 sha256，确保零改写。
 *   - 不执行 git 写操作、不联网、不调用任何写入型历史脚本、不启动 GUI、
 *     不走 .bat 中转；纯 child_process.execFileSync 直调编译器绝对路径。
 *   - 幂等：每次 /newproject -overwrite 重建 .aip，覆盖本脚本自己上一轮的
 *     fix-1606 中间产物与 2.1.1 最终 EXE。
 *   - EXE bootstrapper 偶发文件锁（EXIT=3758162020）做最多 3 次有限重试，
 *     逐次记录原文；不换路径、不换命令、不绕过、不静默降级为 MSI。
 *
 * 用法：node installer/fix-1606/build-setup-2.1.1.cjs
 * 退出码：0 成功；1 失败（详见日志）。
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

/** 本机已安装的 Advanced Installer 19.1 命令行编译器（绝对路径直调）。 */
const AI_COM = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1\\bin\\x86\\AdvancedInstaller.com';

/** 项目根目录：本文件位于 <root>/installer/fix-1606/。 */
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/** 本轮独立工作目录：所有中间产物只落在这里（不碰 advanced-installer/）。 */
const WORK_DIR = __dirname;

const AIP_PATH = path.join(WORK_DIR, 'MOFENG-RDP-2.1.1.aip');
const PAYLOAD_DIR = path.join(PROJECT_ROOT, 'installer', 'payload');
const INSTALLER_DIR = path.join(PROJECT_ROOT, 'installer');
const FINAL_EXE = path.join(INSTALLER_DIR, 'MOFENG-RDP-Setup-2.1.1.exe');
const OLD_EXE = path.join(INSTALLER_DIR, 'MOFENG-RDP-Setup-2.1.0.exe');
const BUILD_OUTPUT_DIR = path.join(WORK_DIR, 'MOFENG-RDP-2.1.1-SetupFiles');
const CACHE_DIR = path.join(WORK_DIR, 'MOFENG-RDP-2.1.1-cache');
const REPORT_PATH = path.join(WORK_DIR, 'self-check-2.1.1.json');
const DATA_TEMPLATE_DIR = path.join(WORK_DIR, 'data-template');

const PRODUCT_NAME = '魔程化解';
const PRODUCT_VERSION = '2.1.1';
const MANUFACTURER = 'MOFENG-RDP';
const BUILD_NAME = 'DefaultBuild';

/**
 * 安装目录：使用 32/64 位 MSI 上下文均定义的标准属性 ProgramFilesFolder，
 * 由 /SetAppdir 生成 SET_APPDIR (Type 307) 自定义动作在运行时格式化解析。
 * 不再使用 ProgramFiles64Folder（bootstrapper PE 为 i386 时可能未定义），
 * 也绝不再写进 MSI Property 表（Property 表方括号串不会被重新解析）。
 */
const APPDIR_VALUE = '[ProgramFilesFolder]MOFENG-RDP';

/** Build 表 UAC 执行级别：0=asInvoker, 1=highestAvailable, 2=requireAdministrator。 */
const UAC_EXECUTION_LEVEL = '2';

const COMMON_APPDATA_MOFENG = 'CommonAppDataFolder\\MOFENG-RDP';
const RELEASE_CAVEAT = '内测 / 演示版，未达正式生产发布门槛';
const WATERMARK = '供参考 · 不替代人工放行 / 确认';

/** payload 的一级子目录（逐个 AddFolder，避免多出一层 payload\ 目录）。 */
const PAYLOAD_SUBDIRS = ['conf', 'docs', 'runtime', 'seed', 'server', 'tools', 'web'];
/** payload 根目录的散文件（逐个 AddFile，落在 APPDIR 根）。 */
const PAYLOAD_ROOT_FILES = ['README-PORTABLE.md', 'START-PORTABLE.bat'];
/** 卸载时保留的数据目录（沿用上一轮口径，本轮不改动 IMP-01）。 */
const DATA_DIRS = ['data', 'log'];

/** 快捷方式：target 均为 APPDIR 下的真实文件（不含 payload\ 层）。 */
const SHORTCUTS = [
  { name: PRODUCT_NAME, dir: 'DesktopFolder', target: 'APPDIR\\START-PORTABLE.bat' },
  { name: PRODUCT_NAME, dir: 'StartMenuFolder', target: 'APPDIR\\START-PORTABLE.bat' },
  { name: '启动服务', dir: 'StartMenuFolder', target: 'APPDIR\\tools\\start.bat' },
  { name: '停止服务', dir: 'StartMenuFolder', target: 'APPDIR\\tools\\stop.bat' },
  { name: '使用指南', dir: 'StartMenuFolder', target: 'APPDIR\\docs\\USER-GUIDE-2026-12-01.md' }
];

/** 5 项只读守卫基线（与 deploy/setup-exe-verdict.cjs 的 GUARD_BASELINE 一致）。 */
const GUARD_BASELINE = [
  { rel: 'server/data/state-T-1001.json', sha256: '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f' },
  { rel: 'server/data/audit-T-1001.json', sha256: '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5' },
  { rel: 'docs/README.md', sha256: '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2' },
  { rel: 'docs/DECISION-LIST.md', sha256: '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98' },
  { rel: 'docs/DEPLOYMENT.md', sha256: '3be39715ca029fd0a8de600c087437fabab225d78bd9d4c2540c8f4064324336' }
];

/** 旧 2.1.0 EXE 历史证据基线（绝对不能覆盖）。 */
const OLD_EXE_BASELINE = {
  rel: 'installer/MOFENG-RDP-Setup-2.1.0.exe',
  sha256: 'bcd7505242b27d1018392846e802f3a760a9561aa2f371594c71129e71179462',
  bytes: 39330607
};

/** EXE bootstrapper 偶发文件锁的有限重试次数（每次记录原文，不换路径/命令）。 */
const MAX_BUILD_ATTEMPTS = 3;
/** 重试间隔（毫秒）。 */
const RETRY_DELAY_MS = 1500;

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

/** 打印普通日志。 @param {string} msg */
function log(msg) { console.log('[MOFENG-211] ' + msg); }

/** 打印警告日志。 @param {string} msg */
function warn(msg) { console.log('[MOFENG-211][WARN] ' + msg); }

/** 打印致命错误并以退出码 1 终止。 @param {string} msg */
function fatal(msg) {
  console.error('[MOFENG-211][FATAL] ' + msg);
  process.exit(1);
}

/** 计算文件 sha256。 @param {string} filePath @returns {string} */
function sha256Of(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

/** 同步等待（用于编译器偶发错误重试间隔）。 @param {number} ms */
function sleepSync(ms) {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

/**
 * 直接调用 AdvancedInstaller.com，不经过任何 .bat / GUI 中转。
 * @param {string[]} args 命令行参数数组
 * @returns {{status: number, out: string}}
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

/**
 * 递归列出目录下所有普通文件。 @param {string} dir @returns {string[]}
 */
function walkFiles(dir) {
  const acc = [];
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) acc.push(...walkFiles(full));
    else acc.push(full);
  }
  return acc;
}

/** 只读统计 payload 普通文件数。 @returns {number} */
function countPayloadFiles() { return walkFiles(PAYLOAD_DIR).length; }

/**
 * 校验 5 项守卫 + 旧 EXE 基线是否与开工时一致。
 * @param {string} stage 阶段标签
 * @returns {{results: object[], ok: boolean}}
 */
function verifyGuards(stage) {
  const results = [];
  for (const guard of GUARD_BASELINE) {
    const abs = path.join(PROJECT_ROOT, guard.rel);
    if (!fs.existsSync(abs)) {
      results.push({ file: guard.rel, expected: guard.sha256, actual: '(missing)', stage, ok: false });
      continue;
    }
    const actual = sha256Of(abs);
    results.push({ file: guard.rel, expected: guard.sha256, actual, stage, ok: actual === guard.sha256 });
  }
  const oldAbs = path.join(PROJECT_ROOT, OLD_EXE_BASELINE.rel);
  if (!fs.existsSync(oldAbs)) {
    results.push({ file: OLD_EXE_BASELINE.rel, expected: OLD_EXE_BASELINE.sha256, actual: '(missing)', stage, ok: false });
  } else {
    const actual = sha256Of(oldAbs);
    const bytes = fs.statSync(oldAbs).size;
    results.push({
      file: OLD_EXE_BASELINE.rel,
      expected: OLD_EXE_BASELINE.sha256,
      actual,
      bytes,
      expectedBytes: OLD_EXE_BASELINE.bytes,
      stage,
      ok: actual === OLD_EXE_BASELINE.sha256 && bytes === OLD_EXE_BASELINE.bytes
    });
  }
  const bad = results.filter((r) => !r.ok);
  log('守卫基线校验 @' + stage + ': ' + (results.length - bad.length) + '/' + results.length + ' 一致');
  return { results, ok: bad.length === 0 };
}

/** 确保卸载保留数据目录的占位模板存在（仅在本脚本自己的目录内新建文件）。 */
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
 * 与上一轮的关键差异：
 *   - 删除强制的 `/SetProperty APPDIR=<字面方括号串>`（Error 1606 根因）
 *   - 把非强制的 `/SetAppdir` 提升为 critical，且路径改用 ProgramFilesFolder
 * @returns {{label: string, args: string[], critical: boolean}[]}
 */
function buildEditCommands() {
  const cmds = [];
  const add = (label, args, critical) => cmds.push({ label, args, critical });

  add('产品版本 ' + PRODUCT_VERSION, ['/SetVersion', PRODUCT_VERSION], true);
  add('产品名（中文品牌，原样写入）', ['/SetProperty', 'ProductName=' + PRODUCT_NAME], true);
  add('发行商 ' + MANUFACTURER, ['/SetProperty', 'Manufacturer=' + MANUFACTURER], false);
  add('输出类型 ExeInside（单文件 EXE，MSI 内嵌）', ['/SetOutputType', 'ExeInside'], true);
  add('x64 包类型', ['/SetPackageType', 'x64'], true);
  // 主修复：官方 /SetAppdir 生成 SET_APPDIR (Type 307) 运行时解析动作
  add('安装目录 /SetAppdir = ' + APPDIR_VALUE,
    ['/SetAppdir', '-buildname', BUILD_NAME, '-path', APPDIR_VALUE], true);

  for (const sub of PAYLOAD_SUBDIRS) {
    add('载荷递归子目录 ' + sub, ['/AddFolder', 'APPDIR', path.join(PAYLOAD_DIR, sub)], true);
  }
  for (const file of PAYLOAD_ROOT_FILES) {
    add('载荷根文件 ' + file, ['/AddFile', 'APPDIR', path.join(PAYLOAD_DIR, file)], true);
  }

  for (const name of DATA_DIRS) {
    add('卸载保留数据目录 ' + name,
      ['/AddFolder', COMMON_APPDATA_MOFENG, path.join(DATA_TEMPLATE_DIR, name)], false);
    add('卸载不删除 ' + name,
      ['/SetFolderOperations', COMMON_APPDATA_MOFENG + '\\' + name, '-remove_folder', 'no'], false);
  }

  for (const sc of SHORTCUTS) {
    add('快捷方式 ' + sc.dir + '/' + sc.name,
      ['/NewShortcut', '-name', sc.name, '-dir', sc.dir, '-target', sc.target], false);
  }
  return cmds;
}

/**
 * 在新建的 .aip 副本上做精确 XML 编辑：注入 Build 表 UACExecutionLevel="2"。
 * 命令行 /edit 无对应命令（/? 全命令列表已确认），故直接编辑 XML 行；
 * 字段名与取值均由 installer/fix-1606/_probe/ 下的对照探针实证。
 * @returns {{before: string, after: string, injected: boolean, matches: number}}
 */
function injectUacExecutionLevel() {
  const xml = fs.readFileSync(AIP_PATH, 'utf8');
  const rowRegex = /<ROW BuildKey="DefaultBuild"[^>]*\/>/g;
  const rows = xml.match(rowRegex) || [];
  if (rows.length !== 1) {
    return { before: '(none)', after: '(none)', injected: false, matches: rows.length };
  }
  const before = rows[0];
  // 幂等：若已注入则先剔除旧值
  const cleaned = before.replace(/\s+UACExecutionLevel="[^"]*"/g, '');
  const after = cleaned.replace(/\/>$/, ' UACExecutionLevel="' + UAC_EXECUTION_LEVEL + '"/>');
  if (after === cleaned) {
    return { before, after, injected: false, matches: 1 };
  }
  fs.writeFileSync(AIP_PATH, xml.replace(before, after), 'utf8');
  return { before, after, injected: true, matches: 1 };
}

/**
 * 静态断言新版 .aip 的修复结构（不做实机安装）。
 * @returns {{checks: object[], ok: boolean, appdirRows: string[], productCode: string|null}}
 */
function assertAipStructure() {
  const xml = fs.readFileSync(AIP_PATH, 'utf8');
  const checks = [];
  const add = (id, pass, detail) => checks.push({ id, pass: !!pass, detail });

  add('A01 无 [ProgramFiles64Folder] 字面串', !xml.includes('[ProgramFiles64Folder]'),
    'occurrences=' + (xml.match(/\[ProgramFiles64Folder\]/g) || []).length);
  add('A02 MSI Property 表无 APPDIR 字面串行',
    !/<ROW Property="APPDIR"\s+Value="\[/.test(xml),
    'appdirPropertyWithBracket=' + /<ROW Property="APPDIR"\s+Value="\[/.test(xml));
  add('A03 存在 SET_APPDIR Type 307 运行时解析动作',
    /Action="SET_APPDIR"[^>]*Type="307"/.test(xml),
    'hasSET_APPDIR=' + /Action="SET_APPDIR"/.test(xml));
  add('A04 SET_APPDIR 目标使用 ProgramFilesFolder',
    /Action="SET_APPDIR"[^>]*Target="\[ProgramFilesFolder\]/.test(xml),
    'targetUsesProgramFilesFolder=' + /Action="SET_APPDIR"[^>]*Target="\[ProgramFilesFolder\]/.test(xml));
  add('A05 已注入 UACExecutionLevel=2',
    /UACExecutionLevel="2"/.test(xml), 'value=' + ((/UACExecutionLevel="([^"]*)"/.exec(xml) || [])[1] || 'null'));
  add('A06 MsiPackageType=x64', /MsiPackageType="x64"/.test(xml), 'hasX64=' + /MsiPackageType="x64"/.test(xml));
  add('A07 ProductName 为 UTF-8 中文品牌（一字不改）',
    xml.includes('<ROW Property="ProductName" Value="' + PRODUCT_NAME + '"/>'),
    'brand=' + PRODUCT_NAME);
  add('A08 ProductVersion=2.1.1', /Property="ProductVersion" Value="2\.1\.1"/.test(xml), 'version=' + PRODUCT_VERSION);
  add('A09 输出为单文件 EXE（FilesInsideExe=true）',
    /FilesInsideExe="true"/.test(xml), 'filesInsideExe=' + /FilesInsideExe="true"/.test(xml));

  const appdirRows = xml.split(/\r?\n/)
    .filter((l) => /Property="APPDIR"|Action="SET_APPDIR"/.test(l))
    .map((l) => l.trim());
  const pc = /<ROW Property="ProductCode" Value="1033:(\{[^}]+\})/.exec(xml);
  const productCode = pc ? pc[1] : null;
  const ok = checks.every((c) => c.pass);
  return { checks, ok, appdirRows, productCode };
}

/**
 * 静态解析 PE 二进制：PE 头、内嵌 manifest 的 requestedExecutionLevel、
 * UTF-16LE 中文品牌名。不做任何安装/执行。
 * @param {string} exePath
 */
function inspectExe(exePath) {
  const buf = fs.readFileSync(exePath);
  const s = buf.toString('latin1');
  const peHead = buf.subarray(0, 2).toString('latin1');
  const peHeaderHex = buf.subarray(0, 2).toString('hex');
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  const idx = s.indexOf('requestedExecutionLevel');
  let manifestLevel = null;
  let manifestUiAccess = null;
  let manifestContext = null;
  if (idx >= 0) {
    const tail = s.slice(idx, idx + 400);
    const m = /level\s*=\s*"([^"]+)"/.exec(tail);
    const u = /uiAccess\s*=\s*"([^"]+)"/.exec(tail);
    manifestLevel = m ? m[1] : null;
    manifestUiAccess = u ? u[1] : null;
    manifestContext = s.slice(Math.max(0, idx - 140), idx + 220).replace(/[^\x20-\x7e]/g, '.');
  }

  const brandUtf16 = Buffer.from(PRODUCT_NAME, 'utf16le');
  const brandUtf8 = Buffer.from(PRODUCT_NAME, 'utf8');
  let brandUtf16Hits = 0, brandUtf8Hits = 0, i = -1;
  while ((i = buf.indexOf(brandUtf16, i + 1)) >= 0) brandUtf16Hits += 1;
  i = -1;
  while ((i = buf.indexOf(brandUtf8, i + 1)) >= 0) brandUtf8Hits += 1;

  const badLiteral = '[ProgramFiles64Folder]MOFENG-RDP';
  const badLiteralHits = (s.match(/\[ProgramFiles64Folder\]MOFENG-RDP/g) || []).length;

  return {
    bytes: buf.length,
    sha256,
    peHeader2: peHead,
    peHeaderHex,
    isRealPe: peHead === 'MZ',
    manifestLevel,
    manifestUiAccess,
    manifestContext,
    brandUtf16Hits,
    brandUtf8Hits,
    badLiteralHits
  };
}

/** 只读采集 git status --porcelain。 @returns {{exit:number, text:string}} */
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

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function main() {
  log('=== 魔程化解 MOFENG-RDP ' + PRODUCT_VERSION + ' BugFix 重编译开始 ===');
  log('发布口径: ' + RELEASE_CAVEAT);
  log('水印: ' + WATERMARK);
  log('编译器: ' + AI_COM);
  log('独立工作目录: ' + WORK_DIR);

  if (!fs.existsSync(AI_COM)) fatal('未找到 AdvancedInstaller.com: ' + AI_COM);
  if (!fs.existsSync(PAYLOAD_DIR)) fatal('未找到 payload 目录: ' + PAYLOAD_DIR);

  const guardStart = verifyGuards('开工前');
  if (!guardStart.ok) fatal('开工前守卫基线不一致，停止构建（只读基线被改动）');

  const payloadCount = countPayloadFiles();
  log('payload 普通文件数（只读统计）= ' + payloadCount);

  ensureDataTemplates();

  // 幂等：清理本脚本自己上一次的构建输出目录（仅限固定名字的子目录）
  fs.rmSync(BUILD_OUTPUT_DIR, { recursive: true, force: true });
  fs.rmSync(CACHE_DIR, { recursive: true, force: true });

  // 1) newproject
  const newProject = invoke(['/newproject', AIP_PATH, '-type', 'professional', '-overwrite']);
  if (newProject.status !== 0) fatal('/newproject 失败 EXIT=' + newProject.status + '\n' + newProject.out);
  if (!fs.existsSync(AIP_PATH)) fatal('.aip 未生成');
  log('/newproject OK, .aip bytes=' + fs.statSync(AIP_PATH).size);

  // 2) edit 序列（无 /SetProperty APPDIR=）
  const editCommands = buildEditCommands();
  const editResults = [];
  for (const cmd of editCommands) {
    const r = invoke(['/edit', AIP_PATH].concat(cmd.args));
    const ok = r.status === 0;
    editResults.push({
      label: cmd.label, args: cmd.args, exit: r.status, ok, critical: cmd.critical,
      out: r.out.trim().slice(0, 400)
    });
    if (ok) {
      log('  [OK]   ' + cmd.label);
    } else if (cmd.critical) {
      fatal('关键 /edit 失败: ' + cmd.label + ' EXIT=' + r.status + '\n' + r.out);
    } else {
      warn('非关键 /edit 失败（如实记录并继续）: ' + cmd.label +
        ' EXIT=' + r.status + ' out=' + JSON.stringify(r.out.trim().slice(0, 200)));
    }
  }

  // 3) 属性回读校验（中文品牌名 / 版本 / APPDIR）
  const readbacks = {};
  for (const prop of ['ProductName', 'ProductVersion', 'APPDIR']) {
    const r = invoke(['/edit', AIP_PATH, '/GetProperty', prop]);
    readbacks[prop] = { exit: r.status, value: r.out.trim() };
    log('回读 ' + prop + ' = ' + JSON.stringify(r.out.trim()) + ' (EXIT=' + r.status + ')');
  }
  if (readbacks.ProductName.value !== PRODUCT_NAME) fatal('产品名回读不一致（中文编码异常）');
  if (readbacks.ProductVersion.value !== PRODUCT_VERSION) fatal('版本回读不一致');
  // APPDIR 修复后 Property 表不再有字面串；回读为空或非方括号串均视为预期，如实记录
  log('APPDIR 回读（修复后 Property 表不再含字面方括号串）= ' + JSON.stringify(readbacks.APPDIR.value));

  // 4) 精确 XML 编辑：注入 UACExecutionLevel="2"（命令行无对应 /edit 命令）
  const uacInject = injectUacExecutionLevel();
  log('UAC XML 注入: injected=' + uacInject.injected + ' matches=' + uacInject.matches);
  log('  before: ' + uacInject.before);
  log('  after : ' + uacInject.after);
  if (!uacInject.injected) fatal('UACExecutionLevel 注入失败（BuildComponent ROW 未匹配）');

  // 5) 静态断言 .aip 结构
  const aipAssert = assertAipStructure();
  for (const c of aipAssert.checks) log('  [' + (c.pass ? 'PASS' : 'FAIL') + '] ' + c.id + ' :: ' + c.detail);
  if (!aipAssert.ok) fatal('.aip 结构静态断言未通过，停止构建');
  log('APPDIR 机制相关行:');
  for (const row of aipAssert.appdirRows) log('   ' + row);
  log('ProductCode（供 QA 卸载）= ' + aipAssert.productCode);

  // 6) 校验 .aip 载荷层级
  const aipXml = fs.readFileSync(AIP_PATH, 'utf8');
  const aipEntryCount = (aipXml.match(/FileName=/g) || []).length;
  const hasPayloadLayer = /payload_Dir/.test(aipXml);
  log('.aip FileName 条目数 = ' + aipEntryCount + '（其中数据目录占位 ' + DATA_DIRS.length + ' 个）');
  log('.aip 是否存在多余 payload\\ 层 = ' + hasPayloadLayer);
  if (hasPayloadLayer) fatal('载荷层级错误：.aip 出现 payload_Dir');
  if (aipEntryCount < payloadCount) fatal('.aip 载荷条目数少于 payload 文件数');

  // 7) build（对编译器偶发 bootstrapper 文件锁做有限重试，逐次记录原文）
  const attempts = [];
  let buildOk = false;
  let buildLog = '';
  for (let i = 1; i <= MAX_BUILD_ATTEMPTS; i += 1) {
    if (i > 1) {
      try { fs.rmSync(BUILD_OUTPUT_DIR, { recursive: true, force: true }); }
      catch (err) { warn('重试前清理输出目录失败（忽略）: ' + err.message); }
    }
    const r = invoke(['/build', AIP_PATH]);
    const keyLines = r.out.split(/\r?\n/)
      .filter((l) => /Creating EXE file|Creating MSI|Creating CAB|Build finished|error|Failed|localize/i.test(l))
      .map((l) => l.trim());
    attempts.push({
      attempt: i, exit: r.status, keyLines,
      rawTail: r.out.split(/\r?\n/).slice(-15).join('\n')
    });
    log('/build 第 ' + i + ' 次: EXIT=' + r.status + ' | ' + keyLines.join(' || '));
    if (r.status !== 0) log('  失败原文(尾部): ' + JSON.stringify(attempts[i - 1].rawTail));
    if (r.status === 0 && /Build finished successfully/i.test(r.out)) {
      buildOk = true;
      buildLog = r.out;
      break;
    }
    if (i < MAX_BUILD_ATTEMPTS) {
      log('  等待 ' + RETRY_DELAY_MS + 'ms 后重试（不换路径、不换命令、不绕过）');
      sleepSync(RETRY_DELAY_MS);
    }
  }
  if (!buildOk) {
    fatal('build 连续 ' + MAX_BUILD_ATTEMPTS + ' 次失败，未产出 EXE。最后一次日志尾部：\n' +
      attempts[attempts.length - 1].rawTail);
  }

  const buildKeyLines = buildLog.split(/\r?\n/)
    .filter((l) => /Creating EXE file|Build finished|Creating MSI|Creating CAB|error|warning/i.test(l))
    .map((l) => l.trim());

  // 8) 定位编译原始产物并复制到交付路径（绝不动 2.1.0）
  // 只在本次 build 的输出目录内查找，避免误取 _probe/ 下的探针 EXE（保证幂等可复现）
  const exes = walkFiles(BUILD_OUTPUT_DIR)
    .filter((p) => /\.exe$/i.test(p))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 1024 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  if (exes.length === 0) fatal('build 成功但未在工作目录找到 EXE 产物');
  const sourceExe = exes[0].p;
  log('编译原始产物: ' + sourceExe + ' (' + exes[0].size + ' bytes)');
  fs.copyFileSync(sourceExe, FINAL_EXE);

  // 9) 静态自检最终 EXE
  const exeInfo = inspectExe(FINAL_EXE);
  log('最终 EXE: ' + FINAL_EXE);
  log('字节数: ' + exeInfo.bytes + ' | sha256: ' + exeInfo.sha256 +
    ' | PE 头 2 字节: ' + JSON.stringify(exeInfo.peHeader2) + ' (hex ' + exeInfo.peHeaderHex + ')');
  log('manifest requestedExecutionLevel = ' + JSON.stringify(exeInfo.manifestLevel) +
    ' | uiAccess = ' + JSON.stringify(exeInfo.manifestUiAccess));
  log('EXE 内 UTF-16LE「' + PRODUCT_NAME + '」命中 = ' + exeInfo.brandUtf16Hits +
    ' | 坏字面串 [ProgramFiles64Folder]MOFENG-RDP 命中 = ' + exeInfo.badLiteralHits);

  const exeChecks = [
    { id: 'E01 真实 PE（MZ 头）', pass: exeInfo.isRealPe, detail: 'header2=' + exeInfo.peHeaderHex },
    { id: 'E02 EXE 请求管理员权限', pass: exeInfo.manifestLevel === 'requireAdministrator', detail: 'level=' + exeInfo.manifestLevel },
    { id: 'E03 中文品牌进入产物', pass: exeInfo.brandUtf16Hits > 0, detail: 'utf16Hits=' + exeInfo.brandUtf16Hits },
    { id: 'E04 产物不含坏 APPDIR 字面串', pass: exeInfo.badLiteralHits === 0, detail: 'hits=' + exeInfo.badLiteralHits },
    { id: 'E05 单文件 EXE 体积合理（>10MB）', pass: exeInfo.bytes > 10 * 1024 * 1024, detail: 'bytes=' + exeInfo.bytes }
  ];
  for (const c of exeChecks) log('  [' + (c.pass ? 'PASS' : 'FAIL') + '] ' + c.id + ' :: ' + c.detail);
  if (!exeChecks.every((c) => c.pass)) fatal('最终 EXE 静态自检未通过');

  // 10) 完工守卫复核
  const guardEnd = verifyGuards('完工后');
  if (!guardEnd.ok) fatal('完工后守卫基线不一致（出现改写）');

  // 11) 只读检查主索引（严禁 append，仅统计）
  let decisionHas1222 = null;
  const decisionPath = path.join(PROJECT_ROOT, 'docs', 'DECISION-LIST.md');
  if (fs.existsSync(decisionPath)) {
    decisionHas1222 = (fs.readFileSync(decisionPath, 'utf8').match(/12\.22/g) || []).length;
  }
  log('docs/DECISION-LIST.md 中 "12.22" 出现次数（只读，不 append）= ' + decisionHas1222);

  // 12) git status --porcelain（只读）
  const gitStatus = gitStatusPorcelain();
  log('git status --porcelain EXIT=' + gitStatus.exit + ' 行数=' + gitStatus.text.trim().split(/\r?\n/).filter(Boolean).length);

  // 13) 新增文件完整清单（相对项目根）
  const createdFiles = walkFiles(WORK_DIR)
    .map((p) => path.relative(PROJECT_ROOT, p).replace(/\\/g, '/'));
  if (fs.existsSync(FINAL_EXE)) {
    createdFiles.push(path.relative(PROJECT_ROOT, FINAL_EXE).replace(/\\/g, '/'));
  }

  // 14) 落盘自检报告
  const report = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-BUGFIX-1606-2.1.1',
    releaseCaveat: RELEASE_CAVEAT,
    watermark: WATERMARK,
    scope: '修复 Error 1606 / 提权 / 产品名，并在独立新目录真实重编译新版 EXE；本脚本不做实机安装（交由 QA）',
    product: {
      name: PRODUCT_NAME,
      version: PRODUCT_VERSION,
      manufacturer: MANUFACTURER,
      outputType: 'ExeInside（单文件 EXE，MSI 内嵌）',
      packageType: 'x64 (MsiPackageType=x64)',
      projectType: 'professional',
      buildName: BUILD_NAME,
      productCode: aipAssert.productCode
    },
    fixes: {
      error1606: {
        rootCause: '上一轮 /SetProperty APPDIR=[ProgramFiles64Folder]MOFENG-RDP 把带方括号的字面串强制写进 MSI Property 表；MSI 运行时不重新解析 Property 表内的方括号，且 ProgramFiles64Folder 在 i386 bootstrapper / 非 x64 MSI 上下文可能未定义，串被当作网络位置 -> Error 1606 -> 1603',
        removedCommand: '/SetProperty APPDIR=' + '[ProgramFiles64Folder]MOFENG-RDP' + '（critical=true，已删除）',
        adoptedMechanism: '/SetAppdir -buildname ' + BUILD_NAME + ' -path ' + APPDIR_VALUE + '（critical=true）',
        generatedCustomAction: 'SET_APPDIR Type=307（Set Property with formatted text，在 CostFinalize 前把 APPDIR 解析为真实目录）',
        propertyNameRationale: 'ProgramFilesFolder 为 32/64 位 MSI 上下文均定义的标准属性；替换 ProgramFiles64Folder 以规避 bootstrapper PE(i386)+MsiPackageType=x64 的位数不确定组合',
        packageTypeRationale: '保留 /SetPackageType x64（MsiPackageType=x64），同时安装目录属性改用通用 ProgramFilesFolder，双重保险',
        appdirRowsInNewAip: aipAssert.appdirRows,
        aipHasProgramFiles64Folder: false,
        note: '新版 .aip 的 MSI Property 表内不再存在任何会被当字面网络位置的 APPDIR 方括号串行'
      },
      uacElevation: {
        problem: '上一轮 EXE bootstrapper manifest 静态串 asInvoker / requireAdministrator=False，却要写 C:\\Program Files',
        constraint: 'Advanced Installer 19.1 命令行 /edit 无设置 UAC 执行级别的命令（/? 全命令列表已核对）；/help 全命令亦无',
        adopted: '在新目录新建的 .aip 副本上直接编辑 BuildComponent 的 DefaultBuild ROW，注入合法字段 UACExecutionLevel="2"',
        fieldEvidence: [
          '编译器 bin/x86/advinst.exe 的 UTF-16 schema 属性名表中，Build 表含 UACExecutionLevel（与 ExeName / MsiPackageType / UseLargeSchema 并列）',
          'bin/advinst.iso 自带 level="requireAdministrator" 的完整 bootstrapper manifest 模板（含 <!-- Set UAC level --> 注释）',
          'installer/fix-1606/_probe/ 下 probe-uac*.cjs / probe-final.cjs 对照实验实证：0=asInvoker, 1=highestAvailable, 2=requireAdministrator'
        ],
        staticConfirmation: 'build 后纯 Node 解析 PE 二进制内嵌 RT_MANIFEST 的 requestedExecutionLevel',
        manifestLevelObserved: exeInfo.manifestLevel,
        manifestUiAccessObserved: exeInfo.manifestUiAccess,
        xmlBefore: uacInject.before,
        xmlAfter: uacInject.after,
        rejectedApproaches: [
          'Build 表 20 个候选字段名（BootstrapperRunAsAdmin / RunAsAdmin / ExecutionLevel 等）全部被 schema 拒绝（probe-uac2 剥洋葱实证）',
          'BootstrOptComponent.GlobalOptions.Options 12 个位掩码取值扫描后 manifest 恒为 asInvoker（probe-uac2）',
          '/SetProperty 批量注入 8 个候选 MSI 属性、InstallationType 0..7 扫描后 manifest 恒为 asInvoker（probe-uac3）',
          '手动注入 ProjectSummaryComponent 会导致编译器 ACCESS_VIOLATION (0xc0000005)，已排除（probe-productname）'
        ]
      },
      productName: {
        problem: 'MSI 事件日志 Product: / 产品名称: 为空，而 ASCII 的 Manufacturer / Version / Language 均正常',
        adopted: '官方 /SetProperty ProductName=' + PRODUCT_NAME + '（critical）+ /GetProperty 回读一致；UTF-8 .aip，品牌一字不改',
        readback: readbacks.ProductName.value,
        utf16BrandHitsInFinalExe: exeInfo.brandUtf16Hits,
        analysis: '中文品牌在 MSI 字符串池内以 UTF-16LE 存在（旧 2.1.0 EXE 命中 4 次，新版亦命中）；事件日志产品名为空经分析为 Error 1606 在 CostFinalize 前即终止安装事务的连带现象（尚未登记 ARP 产品条目），并非 ProductName 缺失',
        notDone: '未手动注入 ProjectSummaryComponent（实测会使编译器崩溃）；未改 ProductLanguage（本机虽存在 ui_zh.ail，但改语言会牵动 UI 字典与 ProductCode 语言前缀，超出本轮点单范围）',
        qaVerification: '「程序和功能」显示名是否为「魔程化解」由 QA 实机核验'
      }
    },
    compiler: {
      executable: AI_COM,
      invokedVia: 'Node child_process.execFileSync（windowsHide:true，无 .bat 中转、无 GUI、无联网）',
      aip: path.relative(PROJECT_ROOT, AIP_PATH).replace(/\\/g, '/'),
      aipBytes: fs.statSync(AIP_PATH).size
    },
    editCommands: editResults,
    propertyReadback: readbacks,
    aipStructureChecks: aipAssert.checks,
    exeChecks,
    payload: {
      diskFileCount: payloadCount,
      aipEntryCount,
      aipPayloadFileCount: aipEntryCount - DATA_DIRS.length,
      hasExtraPayloadLayer: hasPayloadLayer,
      subdirs: PAYLOAD_SUBDIRS,
      rootFiles: PAYLOAD_ROOT_FILES,
      keptDataDirs: DATA_DIRS.map((d) => COMMON_APPDATA_MOFENG + '\\' + d)
    },
    shortcuts: SHORTCUTS,
    build: {
      attempts,
      succeeded: buildOk,
      retryCount: attempts.length - 1,
      keyLogLines: buildKeyLines,
      sourceExe: path.relative(PROJECT_ROOT, sourceExe).replace(/\\/g, '/'),
      sourceExeBytes: exes[0].size
    },
    finalExe: {
      absolutePath: FINAL_EXE,
      bytes: exeInfo.bytes,
      sha256: exeInfo.sha256,
      peHeader2Bytes: exeInfo.peHeader2,
      peHeaderHex: exeInfo.peHeaderHex,
      isRealPe: exeInfo.isRealPe,
      manifestLevel: exeInfo.manifestLevel,
      brandUtf16Hits: exeInfo.brandUtf16Hits
    },
    guards: {
      start: guardStart.results,
      end: guardEnd.results,
      zeroRewrite: guardStart.ok && guardEnd.ok,
      oldExeProtected: true
    },
    decisionListHas1222: decisionHas1222,
    gitStatusPorcelain: { exit: gitStatus.exit, text: gitStatus.text },
    createdFiles,
    qaGuidance: {
      note: 'QA 独立做实机安装 / 卸载回滚；以下为本轮静态层给出的命令与依据，非最终判定',
      requiresAdministrator: true,
      requiresAdministratorReason: 'EXE manifest 现为 requireAdministrator，且目标目录 C:\\Program Files 需要管理员权限；未数字签名，UAC / SmartScreen 可能提示',
      silentInstall: 'MOFENG-RDP-Setup-2.1.1.exe /exebasicui /q /norestart /exelog <绝对路径\\install-exe.log>',
      silentInstallFull: 'MOFENG-RDP-Setup-2.1.1.exe /exenoui /q /norestart',
      msiVerboseLog: '在静默安装命令后追加 /L*V <绝对路径\\install-msi.log>（由 bootstrapper 透传给 msiexec）',
      uninstallByProductCode: 'msiexec /x <ProductCode> /qn /norestart /L*V <绝对路径\\uninstall.log>',
      uninstallByExe: 'MOFENG-RDP-Setup-2.1.1.exe /x /q',
      productCodeFromThisBuild: aipAssert.productCode,
      productCodeLookup: [
        '本自检报告 product.productCode 字段（从新版 .aip 的 <ROW Property="ProductCode" .../> 读出）',
        'PowerShell: Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*","HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*" | Where-Object { $_.DisplayName -eq "' + PRODUCT_NAME + '" } | Select-Object PSChildName,DisplayName,DisplayVersion',
        'PowerShell: Get-CimInstance Win32_Product -Filter "Name=\'' + PRODUCT_NAME + '\'" | Select-Object IdentifyingNumber（注意 Win32_Product 会触发 MSI 修复扫描，优先用注册表）'
      ],
      switchEvidence: '本机 Advanced Installer 19.1 stubs/x86/ExternalUi.exe（EXE bootstrapper）UTF-16 明文实证含 /exebasicui /exenoui /exelog /quiet /passive /norestart /qn /qb /log /x /uninstall /msiexec；/help /SetOutputType 确认 ExeInside 为单文件 EXE（MSI 内嵌）'
    },
    knownIssuesStillPresent: {
      imp01: '仍存在：配置目录三处分叉（START-PORTABLE.bat 写 %PARENT%\\MOFENG-RDP-Data、start.bat 写 %ProgramData%\\MOFENG-RDP、.aip 卸载保留 CommonAppDataFolder\\MOFENG-RDP）。本轮沿用上一轮载荷与目录口径，未修（用户点单范围为「让安装包能装成功」）',
      imp02: '仍存在：无 [Run] 等价 CustomAction，安装后不自动初始化/启动。本轮未加 CustomAction，未修',
      note: '两项均如实保留，供 QA 实机核验'
    },
    limits: [
      'EXE bootstrapper 偶发文件锁（Failed to localize one or more elements，EXIT=3758162020）已通过最多 3 次有限重试应对，逐次记录原文；不换路径、不换命令、不绕过、不静默降级为 MSI',
      '未对 EXE 内嵌 MSI+CAB 解包（本机无 7za.exe）；载荷层级以 .aip FileName 条目数与 build 日志 Creating CAB/MSI/EXE file 且 EXIT=0 为间接证据',
      '未执行任何 git 写操作、未联网、未运行任何写入型历史脚本、未实机安装',
      '实机安装成功与否由 QA（任务 #2）独立判定；本脚本仅做静态/结构层自检'
    ]
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');
  log('自检报告已写入: ' + REPORT_PATH);
  log('=== 构建完成（EXIT=0）===');
}

main();
