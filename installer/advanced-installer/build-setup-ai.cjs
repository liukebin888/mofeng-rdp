#!/usr/bin/env node
/**
 * @file build-setup-ai.cjs
 * @description
 *   魔程化解 (MOFENG-RDP) 2.1.0 —— 使用本机 Advanced Installer 19.1 命令行编译器
 *   真实产出单文件 EXE 安装包：installer/MOFENG-RDP-Setup-2.1.0.exe
 *
 *   设计约束（团队红线）：
 *   - 只新建 installer/advanced-installer/ 下的中间文件与 installer/ 下的最终 EXE；
 *     不改写任何既有文件（.iss / payload / evidence / docs / server / .workbuddy/memory）。
 *   - 不执行 git 操作、不联网、不调用任何写入型历史脚本、不启动 GUI、不走 .bat 中转。
 *   - 纯 child_process.execFileSync 直接调用 AdvancedInstaller.com 绝对路径。
 *   - 开工/完工各校验一次 5 项守卫文件 sha256，确保零改写。
 *   - 幂等：每次运行 /newproject -overwrite 重建 .aip，覆盖最终 EXE。
 *
 * 用法：node installer/advanced-installer/build-setup-ai.cjs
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

/** 项目根目录：本文件位于 <root>/installer/advanced-installer/。 */
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

/** 本次交付的独立工作目录，所有中间产物只落在这里。 */
const WORK_DIR = __dirname;

const AIP_PATH = path.join(WORK_DIR, 'MOFENG-RDP.aip');
const PAYLOAD_DIR = path.join(PROJECT_ROOT, 'installer', 'payload');
const INSTALLER_DIR = path.join(PROJECT_ROOT, 'installer');
const FINAL_EXE = path.join(INSTALLER_DIR, 'MOFENG-RDP-Setup-2.1.0.exe');
const BUILD_OUTPUT_DIR = path.join(WORK_DIR, 'MOFENG-RDP-SetupFiles');
const REPORT_PATH = path.join(WORK_DIR, 'build-report.json');
const DATA_TEMPLATE_DIR = path.join(WORK_DIR, 'data-template');

const PRODUCT_NAME = '魔程化解';
const PRODUCT_VERSION = '2.1.0';
const MANUFACTURER = 'MOFENG-RDP';
const APPDIR_VALUE = '[ProgramFiles64Folder]MOFENG-RDP';
const BUILD_NAME = 'DefaultBuild';
const COMMON_APPDATA_MOFENG = 'CommonAppDataFolder\\MOFENG-RDP';
const RELEASE_CAVEAT = '内测 / 演示版，未达正式生产发布门槛';
const WATERMARK = '供参考 · 不替代人工放行 / 确认';

/** payload 的一级子目录（逐个 AddFolder，避免多出一层 payload\ 目录）。 */
const PAYLOAD_SUBDIRS = ['conf', 'docs', 'runtime', 'seed', 'server', 'tools', 'web'];
/** payload 根目录的散文件（逐个 AddFile，落在 APPDIR 根）。 */
const PAYLOAD_ROOT_FILES = ['README-PORTABLE.md', 'START-PORTABLE.bat'];
/** 卸载时保留的数据目录（对应 Inno 脚本 [Dirs] uninsneveruninstall）。 */
const DATA_DIRS = ['data', 'log'];

/** 快捷方式：target 均为 APPDIR 下的真实文件（不含 payload\ 层）。 */
const SHORTCUTS = [
  { name: PRODUCT_NAME, dir: 'DesktopFolder', target: 'APPDIR\\START-PORTABLE.bat' },
  { name: PRODUCT_NAME, dir: 'StartMenuFolder', target: 'APPDIR\\START-PORTABLE.bat' },
  { name: '启动服务', dir: 'StartMenuFolder', target: 'APPDIR\\tools\\start.bat' },
  { name: '停止服务', dir: 'StartMenuFolder', target: 'APPDIR\\tools\\stop.bat' },
  { name: '使用指南', dir: 'StartMenuFolder', target: 'APPDIR\\docs\\USER-GUIDE-2026-12-01.md' }
];

/** 只读守卫基线（开工前实测 sha256；脚本前后各校验一次）。 */
const GUARD_BASELINE = [
  { rel: 'server/data/state-T-1001.json', sha256: '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f' },
  { rel: 'server/data/audit-T-1001.json', sha256: '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5' },
  { rel: 'docs/README.md', sha256: '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2' },
  { rel: 'docs/DECISION-LIST.md', sha256: '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98' },
  { rel: 'docs/DEPLOYMENT.md', sha256: '3be39715ca029fd0a8de600c087437fabab225d78bd9d4c2540c8f4064324336' }
];

/** EXE bootstrapper 偶发文件锁的有限重试次数（每次记录原文，不换路径/命令）。 */
const MAX_BUILD_ATTEMPTS = 3;

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

/** 打印普通日志。 @param {string} msg */
function log(msg) {
  console.log('[MOFENG-AI] ' + msg);
}

/** 打印警告日志。 @param {string} msg */
function warn(msg) {
  console.log('[MOFENG-AI][WARN] ' + msg);
}

/** 打印致命错误并以退出码 1 终止。 @param {string} msg */
function fatal(msg) {
  console.error('[MOFENG-AI][FATAL] ' + msg);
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
 * @param {string} label 日志标签
 * @returns {{status: number, out: string}}
 */
function invoke(args, label) {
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
 * 递归列出目录下所有普通文件。
 * @param {string} dir
 * @returns {string[]}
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
function countPayloadFiles() {
  return walkFiles(PAYLOAD_DIR).length;
}

/**
 * 校验 5 项守卫文件 sha256 是否与基线一致。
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
 * 构造 /edit 命令序列（顺序与已实测通过的配置一致）。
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
  add('安装目录 APPDIR = ' + APPDIR_VALUE, ['/SetProperty', 'APPDIR=' + APPDIR_VALUE], true);
  add('安装目录（build 级冗余设置）', ['/SetAppdir', '-buildname', BUILD_NAME, '-path', APPDIR_VALUE], false);

  // 精确复刻 Inno: Source: "payload\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs
  for (const sub of PAYLOAD_SUBDIRS) {
    add('载荷递归子目录 ' + sub, ['/AddFolder', 'APPDIR', path.join(PAYLOAD_DIR, sub)], true);
  }
  for (const file of PAYLOAD_ROOT_FILES) {
    add('载荷根文件 ' + file, ['/AddFile', 'APPDIR', path.join(PAYLOAD_DIR, file)], true);
  }

  // 卸载保留数据目录：创建于 CommonAppDataFolder\MOFENG-RDP 下，卸载时不删除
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

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

function main() {
  log('=== 魔程化解 MOFENG-RDP ' + PRODUCT_VERSION + ' Setup 构建开始 ===');
  log('发布口径: ' + RELEASE_CAVEAT);
  log('水印: ' + WATERMARK);
  log('编译器: ' + AI_COM);
  log('工作目录: ' + WORK_DIR);

  if (!fs.existsSync(AI_COM)) fatal('未找到 AdvancedInstaller.com: ' + AI_COM);
  if (!fs.existsSync(PAYLOAD_DIR)) fatal('未找到 payload 目录: ' + PAYLOAD_DIR);

  const guardStart = verifyGuards('开工前');
  if (!guardStart.ok) fatal('开工前守卫基线不一致，停止构建（只读基线被改动）');

  const payloadCount = countPayloadFiles();
  log('payload 普通文件数（只读统计）= ' + payloadCount);

  ensureDataTemplates();

  // 幂等：清理本脚本自己上一次的构建输出目录（仅限固定名字的子目录）
  fs.rmSync(BUILD_OUTPUT_DIR, { recursive: true, force: true });

  // 1) newproject
  const newProject = invoke(['/newproject', AIP_PATH, '-type', 'professional', '-overwrite'], 'newproject');
  if (newProject.status !== 0) {
    fatal('/newproject 失败 EXIT=' + newProject.status + '\n' + newProject.out);
  }
  if (!fs.existsSync(AIP_PATH)) fatal('.aip 未生成');
  log('/newproject OK, .aip bytes=' + fs.statSync(AIP_PATH).size);

  // 2) edit 序列
  const editCommands = buildEditCommands();
  const editResults = [];
  for (const cmd of editCommands) {
    const r = invoke(['/edit', AIP_PATH].concat(cmd.args), cmd.label);
    const ok = r.status === 0;
    editResults.push({
      label: cmd.label,
      args: cmd.args,
      exit: r.status,
      ok,
      critical: cmd.critical,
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

  // 3) 属性回读校验（重点验证中文品牌名与版本）
  const readbacks = {};
  for (const prop of ['ProductName', 'ProductVersion', 'APPDIR']) {
    const r = invoke(['/edit', AIP_PATH, '/GetProperty', prop], 'GetProperty ' + prop);
    readbacks[prop] = { exit: r.status, value: r.out.trim() };
    log('回读 ' + prop + ' = ' + JSON.stringify(r.out.trim()) + ' (EXIT=' + r.status + ')');
  }
  if (readbacks.ProductName.value !== PRODUCT_NAME) fatal('产品名回读不一致（中文编码异常）');
  if (readbacks.ProductVersion.value !== PRODUCT_VERSION) fatal('版本回读不一致');
  if (readbacks.APPDIR.value !== APPDIR_VALUE) warn('APPDIR 回读值不同（非致命）: ' + readbacks.APPDIR.value);

  // 4) 校验 .aip 载荷层级
  const aipXml = fs.readFileSync(AIP_PATH, 'utf8');
  const aipEntryCount = (aipXml.match(/FileName=/g) || []).length;
  const hasPayloadLayer = /payload_Dir/.test(aipXml);
  log('.aip FileName 条目数 = ' + aipEntryCount + '（其中数据目录占位 ' + DATA_DIRS.length + ' 个）');
  log('.aip 是否存在多余 payload\\ 层 = ' + hasPayloadLayer);
  if (hasPayloadLayer) fatal('载荷层级错误：.aip 出现 payload_Dir');
  if (aipEntryCount < payloadCount) fatal('.aip 载荷条目数少于 payload 文件数');

  // 5) build（对编译器偶发 bootstrapper 文件锁做有限重试，逐次记录原文）
  const attempts = [];
  let buildOk = false;
  let buildLog = '';
  for (let i = 1; i <= MAX_BUILD_ATTEMPTS; i += 1) {
    if (i > 1) {
      try {
        fs.rmSync(BUILD_OUTPUT_DIR, { recursive: true, force: true });
      } catch (err) {
        warn('重试前清理输出目录失败（忽略）: ' + err.message);
      }
    }
    const r = invoke(['/build', AIP_PATH], 'build #' + i);
    const keyLines = r.out.split(/\r?\n/)
      .filter((l) => /Creating EXE file|Build finished|error|Failed|localize/i.test(l))
      .map((l) => l.trim());
    attempts.push({
      attempt: i,
      exit: r.status,
      keyLines,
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
      log('  等待 1500ms 后重试（不换路径、不换命令、不绕过）');
      sleepSync(1500);
    }
  }
  if (!buildOk) {
    fatal('build 连续 ' + MAX_BUILD_ATTEMPTS + ' 次失败，未产出 EXE。最后一次日志尾部：\n' +
      attempts[attempts.length - 1].rawTail);
  }

  const buildKeyLines = buildLog.split(/\r?\n/)
    .filter((l) => /Creating EXE file|Build finished|Creating MSI|Creating CAB|error|warning/i.test(l))
    .map((l) => l.trim());

  // 6) 定位编译产物并复制到交付路径
  const exes = walkFiles(WORK_DIR)
    .filter((p) => /\.exe$/i.test(p))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 1024 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  if (exes.length === 0) fatal('build 成功但未在工作目录找到 EXE 产物');
  const sourceExe = exes[0].p;
  log('编译原始产物: ' + sourceExe + ' (' + exes[0].size + ' bytes)');
  fs.copyFileSync(sourceExe, FINAL_EXE);

  const finalBuf = fs.readFileSync(FINAL_EXE);
  const peHead = finalBuf.slice(0, 2).toString('latin1');
  const finalSha256 = crypto.createHash('sha256').update(finalBuf).digest('hex');
  if (peHead !== 'MZ') {
    fatal('最终 EXE 的 PE 头不是 MZ，实际=' + JSON.stringify(peHead));
  }
  log('最终 EXE: ' + FINAL_EXE);
  log('字节数: ' + finalBuf.length + ' | sha256: ' + finalSha256 + ' | PE 头 2 字节: ' + peHead);

  // 7) 完工守卫复核
  const guardEnd = verifyGuards('完工后');
  if (!guardEnd.ok) fatal('完工后守卫基线不一致（出现改写）');

  // 8) 只读检查主索引（严禁 append，仅统计）
  let decisionHas1222 = null;
  const decisionPath = path.join(PROJECT_ROOT, 'docs', 'DECISION-LIST.md');
  if (fs.existsSync(decisionPath)) {
    decisionHas1222 = (fs.readFileSync(decisionPath, 'utf8').match(/12\.22/g) || []).length;
  }
  log('docs/DECISION-LIST.md 中 "12.22" 出现次数（只读，不 append）= ' + decisionHas1222);

  // 9) 新增文件完整清单（相对项目根）
  const createdFiles = walkFiles(WORK_DIR)
    .map((p) => path.relative(PROJECT_ROOT, p).replace(/\\/g, '/'));
  if (fs.existsSync(FINAL_EXE)) {
    createdFiles.push(path.relative(PROJECT_ROOT, FINAL_EXE).replace(/\\/g, '/'));
  }

  // 10) 落盘自检报告
  const report = {
    generatedAt: new Date().toISOString(),
    product: {
      name: PRODUCT_NAME,
      version: PRODUCT_VERSION,
      manufacturer: MANUFACTURER,
      appDir: APPDIR_VALUE,
      outputType: 'ExeInside',
      packageType: 'x64',
      projectType: 'professional'
    },
    releaseCaveat: RELEASE_CAVEAT,
    watermark: WATERMARK,
    compiler: {
      executable: AI_COM,
      invokedVia: 'Node child_process.execFileSync (无 .bat 中转、无 GUI)',
      aip: path.relative(PROJECT_ROOT, AIP_PATH).replace(/\\/g, '/'),
      aipBytes: fs.statSync(AIP_PATH).size
    },
    editCommands: editResults,
    propertyReadback: readbacks,
    payload: {
      diskFileCount: payloadCount,
      aipEntryCount: aipEntryCount,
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
      keyLogLines: buildKeyLines,
      sourceExe: path.relative(PROJECT_ROOT, sourceExe).replace(/\\/g, '/'),
      sourceExeBytes: exes[0].size
    },
    finalExe: {
      absolutePath: FINAL_EXE,
      bytes: finalBuf.length,
      sha256: finalSha256,
      peHeader2Bytes: peHead,
      peHeaderHex: finalBuf.slice(0, 2).toString('hex'),
      isRealPe: peHead === 'MZ'
    },
    exePayloadListing: {
      status: '未核验',
      reason: '本机无 7za.exe / 未对 EXE 内嵌 MSI+CAB 解包；未编造载荷文件数',
      indirectEvidence: '.aip 项目配置包含 ' + (aipEntryCount - DATA_DIRS.length) +
        ' 条载荷文件条目，build 日志含 Creating CAB file(s) / Creating MSI database / Creating EXE file 且 EXIT=0'
    },
    guards: {
      start: guardStart.results,
      end: guardEnd.results,
      zeroRewrite: guardStart.ok && guardEnd.ok
    },
    decisionListHas1222: decisionHas1222,
    createdFiles,
    limits: [
      'Advanced Installer 19.1 的 EXE bootstrapper 偶发文件锁（Failed to localize one or more elements）已通过有限重试应对，重试逐次记录原文',
      '历史 Inno Setup 脚本 installer/MOFENG-RDP.iss 仅作只读语义参考，未改写、未编译',
      '未执行任何 git 操作、未联网、未运行任何写入型历史脚本'
    ]
  };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
  log('自检报告已写入: ' + REPORT_PATH);
  log('=== 构建完成（EXIT=0）===');
}

main();
