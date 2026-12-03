#!/usr/bin/env node
/**
 * @file probe-uac3.cjs
 * @description
 *   UAC 提权最后一轮确认探针（静态 / 结构层，绝不做实机安装）。
 *
 *   probe-uac2 已证明：Build 表 20 个候选提权字段全被 schema 拒绝；
 *   BootstrOpt Options 12 个取值扫描后 EXE manifest 恒为 asInvoker。
 *   且编译器 stub setup-res.dll 内 36 个 manifest 模板全为 asInvoker，
 *   requireAdministrator 出现 0 次。
 *
 *   本探针补足最后两条可能路径：
 *     Phase A  /SetProperty 批量注入候选 MSI 属性（Property 表不校验属性名），
 *              一次 build 后看 EXE manifest 是否变化；若变化再二分定位。
 *     Phase B  InstallationType（Build 表 schema 合法字段）取值 0..7 扫描，
 *              看是否影响 EXE manifest。
 *
 *   并静态取证 EXE bootstrapper 支持的命令行开关字符串（供 QA 静默安装依据）。
 *
 *   所有产物只落在 installer/fix-1606/_probe/ 内；不改写任何既有资产。
 *   纯 child_process.execFileSync 直调 AdvancedInstaller.com 绝对路径。
 *
 * 用法：node installer/fix-1606/probe-uac3.cjs
 * 退出码：0 完成。
 *
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const AI_COM = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1\\bin\\x86\\AdvancedInstaller.com';
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const PROBE_DIR = path.join(__dirname, '_probe');
const AIP = path.join(PROBE_DIR, 'probe3.aip');
const OUT_DIR = path.join(PROBE_DIR, 'probe3-SetupFiles');
const PAYLOAD_SAMPLE = path.join(PROJECT_ROOT, 'installer', 'payload', 'README-PORTABLE.md');

/** MSI 属性名候选（/SetProperty 写入 Property 表，不校验属性名）。 */
const PROPERTY_CANDIDATES = {
  AI_REQUIRE_ADMIN: '1',
  AI_RUNASADMIN: '1',
  AI_BOOTSTRAPPER_RUNASADMIN: '1',
  SETUPEXE_RUNASADMIN: '1',
  MSIUSEREALADMINDETECTION: '1',
  Privileged: '1',
  AdminUser: '1',
  RequireAdministrator: '1'
};
/** InstallationType 取值扫描范围。 */
const INSTALL_TYPES = [0, 1, 2, 3, 5, 6, 7];

/** @param {string} msg */
function log(msg) { console.log('[UAC-PROBE3] ' + msg); }

/** @param {string[]} args @returns {{status:number,out:string}} */
function invoke(args) {
  try {
    const out = execFileSync(AI_COM, args, {
      encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024, windowsHide: true
    });
    return { status: 0, out: String(out) };
  } catch (err) {
    return { status: typeof err.status === 'number' ? err.status : -1, out: String(err.stdout || '') + String(err.stderr || '') };
  }
}

/** @param {string} dir @returns {string[]} */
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

/** @returns {{p:string,size:number}|null} */
function findBuiltExe() {
  const exes = walkFiles(PROBE_DIR)
    .filter((p) => /probe3-SetupFiles/.test(p) && /\.exe$/i.test(p))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 64 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  return exes.length ? exes[0] : null;
}

/** @param {string} exePath @returns {{found:boolean,level:string|null,peHeader2:string}} */
function extractManifest(exePath) {
  const buf = fs.readFileSync(exePath);
  const s = buf.toString('latin1');
  const idx = s.indexOf('requestedExecutionLevel');
  const peHeader2 = buf.subarray(0, 2).toString('hex');
  if (idx < 0) return { found: false, level: null, peHeader2 };
  const m = /level\s*=\s*"([^"]+)"/.exec(s.slice(idx, idx + 400));
  return { found: true, level: m ? m[1] : null, peHeader2 };
}

/** @param {string} xml @returns {string} */
function buildRowOf(xml) {
  return (xml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/) || [])[0] || '';
}

/** build 并静态读 manifest（不重试：本探针只判断确定性结果）。 */
function buildAndRead() {
  try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { /* 忽略 */ }
  const r = invoke(['/build', AIP]);
  const error = r.out.split(/\r?\n/).filter((l) => /error|does not match|Failed/i.test(l)).join(' | ').trim().slice(0, 260);
  if (r.status !== 0) return { exit: r.status, error, level: null, bytes: 0 };
  const exe = findBuiltExe();
  if (!exe) return { exit: r.status, error: '(no exe)', level: null, bytes: 0 };
  const m = extractManifest(exe.p);
  return { exit: r.status, error: '', level: m.level, bytes: exe.size };
}

/** 从编译器 stub 二进制静态取证 EXE bootstrapper 命令行开关。 @returns {object} */
function probeCliSwitches() {
  const base = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1\\';
  const files = ['stubs\\res\\setup-res.dll', 'bin\\x86\\advinst.exe', 'stubs\\x86\\ExternalUi.exe'];
  const switches = ['/exebasicui', '/exenoui', '/exelog', '/quiet', '/passive', '/norestart', '/L*V', '/q ', 'TARGETDIR', 'ALLUSERS'];
  const out = {};
  for (const rel of files) {
    let s = '';
    try { s = fs.readFileSync(base + rel).toString('latin1'); } catch (err) { out[rel] = 'READ-ERR'; continue; }
    const hits = {};
    for (const sw of switches) {
      let i = -1, c = 0;
      while ((i = s.indexOf(sw, i + 1)) >= 0) c += 1;
      hits[sw] = c;
    }
    out[rel] = hits;
  }
  return out;
}

function main() {
  log('=== UAC 最后一轮确认探针开始（静态/结构层）===');
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const np = invoke(['/newproject', AIP, '-type', 'professional', '-overwrite']);
  if (np.status !== 0) { log('FATAL newproject ' + np.out); process.exit(1); }
  for (const [cmd, val] of [['/SetVersion', '2.1.1'], ['/SetOutputType', 'ExeInside'], ['/SetPackageType', 'x64']]) {
    const r = invoke(['/edit', AIP, cmd, val]);
    log('  [edit] ' + cmd + ' EXIT=' + r.status);
    if (r.status !== 0) { log('FATAL ' + r.out); process.exit(1); }
  }
  invoke(['/edit', AIP, '/AddFile', 'APPDIR', PAYLOAD_SAMPLE]);

  const baseXml = fs.readFileSync(AIP, 'utf8');
  log('BASE Build ROW: ' + buildRowOf(baseXml));

  // ---- Phase A: /SetProperty 批量候选 ----
  const phaseA = [];
  for (const [name, value] of Object.entries(PROPERTY_CANDIDATES)) {
    const r = invoke(['/edit', AIP, '/SetProperty', name + '=' + value]);
    phaseA.push({ name, value, exit: r.status, out: r.out.trim().slice(0, 160) });
    log('PhaseA SetProperty ' + name + '=' + value + ' EXIT=' + r.status);
  }
  const resA = buildAndRead();
  log('PhaseA 批量注入后 build: EXIT=' + resA.exit + ' level=' + resA.level + (resA.error ? ' err=' + resA.error : ''));

  // ---- Phase B: InstallationType 取值扫描 ----
  const phaseB = [];
  const baseRow = buildRowOf(baseXml);
  for (const it of INSTALL_TYPES) {
    const newRow = baseRow.replace(/InstallationType="\d+"/, 'InstallationType="' + it + '"');
    fs.writeFileSync(AIP, baseXml.replace(baseRow, newRow), 'utf8');
    const res = buildAndRead();
    const rec = { installationType: it, exit: res.exit, error: res.error, level: res.level, bytes: res.bytes };
    phaseB.push(rec);
    log('PhaseB InstallationType=' + it + ' EXIT=' + res.exit + ' level=' + res.level + (res.error ? ' err=' + res.error.slice(0, 100) : ''));
  }

  const cliSwitches = probeCliSwitches();
  const result = {
    generatedAt: new Date().toISOString(),
    baselineLevel: 'asInvoker',
    phaseA: { setProperties: phaseA, build: resA },
    phaseB,
    cliSwitches,
    hit: resA.level === 'requireAdministrator' || resA.level === 'highestAvailable' ||
      phaseB.some((x) => x.level === 'requireAdministrator' || x.level === 'highestAvailable'),
    note: '静态解析 PE 内嵌 manifest；不做实机安装。'
  };
  fs.writeFileSync(path.join(PROBE_DIR, 'probe3-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('[UAC-PROBE3] CONCLUSION=' + JSON.stringify({ hit: result.hit, phaseALevel: resA.level, phaseBLevels: phaseB.map((x) => x.installationType + ':' + x.level) }));
  console.log('[UAC-PROBE3] CLI_SWITCHES=' + JSON.stringify(cliSwitches));
  log('=== 探针完成 ===');
  process.exit(0);
}

main();
