#!/usr/bin/env node
/**
 * @file probe-uac.cjs
 * @description
 *   UAC 提权字段探针（静态 / 结构层验证，绝不做实机安装）。
 *
 *   目的：Advanced Installer 19.1 命令行 `/edit` 无设置 EXE bootstrapper
 *   UAC 执行级别的命令（已由 `/?` 全命令列表确认）。为不凭猜测往正式
 *   `.aip` 里注入字段，本探针在独立新目录 installer/fix-1606/_probe/ 内
 *   用最小项目做「对照 build」：
 *     A) 原始 .aip（不注入） -> 解析生成 EXE 的 PE 资源 manifest 中的
 *        requestedExecutionLevel level=...
 *     B) 注入候选字段后的 .aip -> 同样解析，比较 level 是否变化。
 *
 *   所有产物只落在 installer/fix-1606/_probe/ 内；不改写任何既有资产；
 *   不执行 git、不联网、不调用写入型历史脚本、不走 .bat 中转。
 *   纯 child_process.execFileSync 直调 AdvancedInstaller.com 绝对路径。
 *
 * 用法：node installer/fix-1606/probe-uac.cjs
 * 退出码：0 探针完成（未必命中，命中与否看输出 JSON）；1 探针自身失败。
 *
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/** 本机已安装的 Advanced Installer 19.1 命令行编译器（绝对路径直调）。 */
const AI_COM = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1\\bin\\x86\\AdvancedInstaller.com';
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PROBE_DIR = path.join(__dirname, '_probe');
const AIP = path.join(PROBE_DIR, 'probe.aip');
const OUT_DIR = path.join(PROBE_DIR, 'probe-SetupFiles');
const PAYLOAD_SAMPLE = path.join(PROJECT_ROOT, 'installer', 'payload', 'README-PORTABLE.md');

/** EXE bootstrapper 偶发文件锁的有限重试次数（逐次记录原文，不换路径/命令）。 */
const MAX_BUILD_ATTEMPTS = 3;

/** @param {string} msg */
function log(msg) { console.log('[UAC-PROBE] ' + msg); }
/** @param {string} msg */
function warn(msg) { console.log('[UAC-PROBE][WARN] ' + msg); }

/** 同步等待（编译器偶发错误重试间隔）。 @param {number} ms */
function sleepSync(ms) {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

/**
 * 直接调用 AdvancedInstaller.com。
 * @param {string[]} args
 * @param {string} label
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
 * 递归列出目录下所有普通文件。 @param {string} dir @returns {string[]}
 */
function walkFiles(dir) {
  const acc = [];
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) acc.push(...walkFiles(full));
    else acc.push(full);
  }
  return acc;
}

/**
 * 在工作目录内定位最新产出的 EXE（>64KB）。
 * @returns {{p: string, size: number, mtime: number}|null}
 */
function findBuiltExe() {
  const exes = walkFiles(PROBE_DIR)
    .filter((p) => /\.exe$/i.test(p))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 64 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  return exes.length ? exes[0] : null;
}

/**
 * 从 PE 二进制中静态提取内嵌 RT_MANIFEST 的 requestedExecutionLevel。
 * manifest 资源为 UTF-8 明文 XML，直接做 latin1 字符串检索即可。
 * @param {string} exePath
 * @returns {{found: boolean, level: string|null, uiAccess: string|null, peHeader2: string, context: string}}
 */
function extractManifest(exePath) {
  const buf = fs.readFileSync(exePath);
  const s = buf.toString('latin1');
  const idx = s.indexOf('requestedExecutionLevel');
  const peHeader2 = buf.subarray(0, 2).toString('hex');
  if (idx < 0) {
    return { found: false, level: null, uiAccess: null, peHeader2, context: '(no requestedExecutionLevel string)' };
  }
  const tail = s.slice(idx, idx + 400);
  const levelMatch = /level\s*=\s*"([^"]+)"/.exec(tail);
  const uiMatch = /uiAccess\s*=\s*"([^"]+)"/.exec(tail);
  const context = s.slice(Math.max(0, idx - 180), idx + 260).replace(/[^\x20-\x7e]/g, '.');
  return {
    found: true,
    level: levelMatch ? levelMatch[1] : null,
    uiAccess: uiMatch ? uiMatch[1] : null,
    peHeader2,
    context
  };
}

/**
 * 执行一次 build（含有限重试），返回逐次原文记录。
 * @param {string} tag
 * @returns {{ok: boolean, attempts: object[], exe: string|null}}
 */
function buildOnce(tag) {
  const attempts = [];
  for (let i = 1; i <= MAX_BUILD_ATTEMPTS; i += 1) {
    if (i > 1) {
      try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { warn('清理输出目录失败（忽略）: ' + err.message); }
    }
    const r = invoke(['/build', AIP], tag + ' #' + i);
    const keyLines = r.out.split(/\r?\n/)
      .filter((l) => /Creating EXE file|Build finished|Creating MSI|Creating CAB|error|Failed|localize/i.test(l))
      .map((l) => l.trim());
    attempts.push({ attempt: i, exit: r.status, keyLines, rawTail: r.out.split(/\r?\n/).slice(-15).join('\n') });
    log(tag + ' /build 第 ' + i + ' 次: EXIT=' + r.status + ' | ' + keyLines.join(' || '));
    if (r.status !== 0) log('  失败原文(尾部): ' + JSON.stringify(attempts[i - 1].rawTail));
    if (r.status === 0 && /Build finished successfully/i.test(r.out)) {
      return { ok: true, attempts, exe: null };
    }
    if (i < MAX_BUILD_ATTEMPTS) { log('  等待 1500ms 后重试（不换路径、不换命令、不绕过）'); sleepSync(1500); }
  }
  return { ok: false, attempts, exe: null };
}

/** 从 .aip 文本中抽取 BuildComponent / BootstrOptComponent 的 ROW 原文。 @param {string} xml */
function rowsOf(xml) {
  const build = (xml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/) || [])[0] || '(none)';
  const boot = (xml.match(/<ROW BootstrOptKey="GlobalOptions"[^>]*\/>/) || [])[0] || '(none)';
  return { build, boot };
}

function main() {
  log('=== UAC 提权字段探针开始（静态/结构层，不实机安装）===');
  log('编译器: ' + AI_COM);
  log('探针目录: ' + PROBE_DIR);
  if (!fs.existsSync(AI_COM)) { log('FATAL 未找到编译器'); process.exit(1); }

  fs.mkdirSync(PROBE_DIR, { recursive: true });
  // 幂等：清理上一次探针产物（仅限本探针自己的固定名字输出目录）
  try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { warn('初始清理失败（忽略）: ' + err.message); }

  const newProject = invoke(['/newproject', AIP, '-type', 'professional', '-overwrite'], 'newproject');
  log('/newproject EXIT=' + newProject.status);
  if (newProject.status !== 0) { log('FATAL newproject: ' + newProject.out); process.exit(1); }

  const editCommands = [
    { label: 'SetVersion', args: ['/SetVersion', '2.1.1'], critical: true },
    { label: 'SetOutputType ExeInside', args: ['/SetOutputType', 'ExeInside'], critical: true },
    { label: 'SetPackageType x64', args: ['/SetPackageType', 'x64'], critical: true },
    { label: 'AddFile 样例载荷', args: ['/AddFile', 'APPDIR', PAYLOAD_SAMPLE], critical: false }
  ];
  for (const cmd of editCommands) {
    const r = invoke(['/edit', AIP].concat(cmd.args), cmd.label);
    log('  [edit] ' + cmd.label + ' EXIT=' + r.status + (r.status ? ' out=' + JSON.stringify(r.out.slice(0, 300)) : ''));
    if (r.status !== 0 && cmd.critical) { log('FATAL 关键 edit 失败: ' + cmd.label); process.exit(1); }
  }

  const baseXml = fs.readFileSync(AIP, 'utf8');
  const baseRows = rowsOf(baseXml);
  log('BASE BuildComponent ROW: ' + baseRows.build);
  log('BASE BootstrOpt ROW    : ' + baseRows.boot);

  // ---- A) 对照组：原始 .aip，不注入 ----
  const buildA = buildOnce('A/原始');
  if (!buildA.ok) { log('FATAL 对照组 build 连续失败'); process.exit(1); }
  const exeA = findBuiltExe();
  if (!exeA) { log('FATAL 对照组 build 成功但未找到 EXE'); process.exit(1); }
  const manifestA = extractManifest(exeA.p);
  fs.copyFileSync(exeA.p, path.join(PROBE_DIR, 'A-baseline.exe'));
  log('对照组 EXE: ' + path.relative(PROJECT_ROOT, exeA.p).replace(/\\/g, '/') + ' bytes=' + exeA.size);
  log('对照组 manifest: ' + JSON.stringify(manifestA));

  // ---- B) 注入组：往 BuildComponent ROW 注入候选字段 ----
  // 候选依据：编译器 COM 接口 IBuildDetails.BootstrapperRunAsAdmin（本地二进制实证），
  // 以及 AIP 常见序列化属性名 RunAsAdmin / ExecutionLevel。多个候选同时注入，
  // 反序列化按名匹配，未知属性应被忽略；命中与否以 build 后 EXE manifest 为准。
  const CANDIDATE_ATTRS = ' BootstrapperRunAsAdmin="true" RunAsAdmin="true" ExecutionLevel="requireAdministrator"';
  const injectedBuildRow = baseRows.build.replace(/\/>$/, CANDIDATE_ATTRS + '/>');
  if (injectedBuildRow === baseRows.build) { log('FATAL 未能注入候选字段（BuildComponent ROW 未匹配）'); process.exit(1); }
  const injectedXml = baseXml.replace(baseRows.build, injectedBuildRow);
  fs.writeFileSync(AIP, injectedXml, 'utf8');
  log('已注入候选字段后的 BuildComponent ROW: ' + rowsOf(injectedXml).build);

  try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { warn('注入组前清理失败（忽略）: ' + err.message); }
  const buildB = buildOnce('B/注入');
  if (!buildB.ok) { log('FATAL 注入组 build 连续失败（候选字段可能导致 AIP 无法加载）'); process.exit(1); }
  const exeB = findBuiltExe();
  if (!exeB) { log('FATAL 注入组 build 成功但未找到 EXE'); process.exit(1); }
  const manifestB = extractManifest(exeB.p);
  fs.copyFileSync(exeB.p, path.join(PROBE_DIR, 'B-injected.exe'));
  log('注入组 EXE: ' + path.relative(PROJECT_ROOT, exeB.p).replace(/\\/g, '/') + ' bytes=' + exeB.size);
  log('注入组 manifest: ' + JSON.stringify(manifestB));

  const hit = manifestA.level !== manifestB.level &&
    (manifestB.level === 'requireAdministrator' || manifestB.level === 'highestAvailable');
  const conclusion = {
    generatedAt: new Date().toISOString(),
    compiler: AI_COM,
    baseline: { level: manifestA.level, uiAccess: manifestA.uiAccess, peHeader2: manifestA.peHeader2, bytes: exeA.size },
    injected: { level: manifestB.level, uiAccess: manifestB.uiAccess, peHeader2: manifestB.peHeader2, bytes: exeB.size },
    candidateAttrs: CANDIDATE_ATTRS.trim(),
    hit,
    baselineBuildAttempts: buildA.attempts,
    injectedBuildAttempts: buildB.attempts,
    note: '静态解析 PE 内嵌 manifest 的 requestedExecutionLevel；不做实机安装。'
  };
  console.log('[UAC-PROBE] CONCLUSION=' + JSON.stringify(conclusion));
  fs.writeFileSync(path.join(PROBE_DIR, 'probe-result.json'), JSON.stringify(conclusion, null, 2) + '\n', 'utf8');
  log('=== 探针完成：命中=' + hit + '  baseline=' + manifestA.level + '  injected=' + manifestB.level + ' ===');
  process.exit(0);
}

main();
