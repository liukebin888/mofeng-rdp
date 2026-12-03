#!/usr/bin/env node
/**
 * @file probe-final.cjs
 * @description
 *   定案前最后一轮定向验证（静态 / 结构层，绝不做实机安装）：
 *
 *   1) UACExecutionLevel：在编译器 UTF-16 schema 属性名表中发现 Build 表
 *      含 UACExecutionLevel（与 ExeName/MsiPackageType/UseLargeSchema 并列），
 *      且 bin/advinst.iso 自带 level="requireAdministrator" 的完整 bootstrapper
 *      manifest 模板。逐一试值，build 后静态解析 EXE manifest。
 *   2) /SetAppdir：验证官方命令生成的 APPDIR 机制（Property 表行 +
 *      SET_APPDIR 自定义动作 Target/MultiBuildTarget），确认不再出现
 *      [ProgramFiles64Folder] 字面串。
 *   3) ProductName：确认 /SetProperty 后 .aip 中文品牌名写入与回读。
 *
 *   所有产物只落在 installer/fix-1606/_probe/ 内；不改写任何既有资产。
 *   纯 child_process.execFileSync 直调 AdvancedInstaller.com 绝对路径。
 *
 * 用法：node installer/fix-1606/probe-final.cjs
 * 退出码：0 完成（命中与否看输出 JSON 与 _probe/final-hit.json）。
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
const AIP = path.join(PROBE_DIR, 'probe-final.aip');
const OUT_DIR = path.join(PROBE_DIR, 'probe-final-SetupFiles');
const PAYLOAD_SAMPLE = path.join(PROJECT_ROOT, 'installer', 'payload', 'README-PORTABLE.md');
const HIT_PATH = path.join(PROBE_DIR, 'final-hit.json');

/** UACExecutionLevel 候选值（枚举来自编译器：asInvoker|requireAdministrator|highestAvailable）。 */
const UAC_VALUES = ['requireAdministrator', 'highestAvailable', '1', '2', '0', 'asInvoker'];
/** 备选字段名（schema 属性名表附近的 ExecLevel）。 */
const UAC_NAMES = ['UACExecutionLevel', 'ExecLevel'];

/** @param {string} msg */
function log(msg) { console.log('[FINAL-PROBE] ' + msg); }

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
    .filter((p) => /probe-final-SetupFiles/.test(p) && /\.exe$/i.test(p))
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

/** @param {string} xml @returns {string[]} */
function appdirRowsOf(xml) {
  const rows = [];
  for (const line of xml.split(/\r?\n/)) {
    if (/Property="APPDIR"|Action="SET_APPDIR"|Property="ProductName"/.test(line)) rows.push(line.trim());
  }
  return rows;
}

/** build 并静态读 manifest（不重试：确定性结果判定；正式脚本才做 3 次有限重试）。 */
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

function main() {
  log('=== 定案前定向验证探针开始（静态/结构层）===');
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const np = invoke(['/newproject', AIP, '-type', 'professional', '-overwrite']);
  if (np.status !== 0) { log('FATAL newproject ' + np.out); process.exit(1); }
  for (const [cmd, val] of [['/SetVersion', '2.1.1'], ['/SetOutputType', 'ExeInside'], ['/SetPackageType', 'x64']]) {
    const r = invoke(['/edit', AIP, cmd, val]);
    log('  [edit] ' + cmd + ' EXIT=' + r.status);
    if (r.status !== 0) { log('FATAL ' + r.out); process.exit(1); }
  }
  const pn = invoke(['/edit', AIP, '/SetProperty', 'ProductName=魔程化解']);
  const pnRead = invoke(['/edit', AIP, '/GetProperty', 'ProductName']);
  log('  [edit] ProductName=魔程化解 EXIT=' + pn.status + ' 回读=' + JSON.stringify(pnRead.out.trim()));
  invoke(['/edit', AIP, '/AddFile', 'APPDIR', PAYLOAD_SAMPLE]);

  // ---- Part 2: /SetAppdir 验证（先做，不依赖 UAC 结果） ----
  const setAppdir = invoke(['/edit', AIP, '/SetAppdir', '-buildname', 'DefaultBuild', '-path', '[ProgramFilesFolder]MOFENG-RDP']);
  log('/SetAppdir EXIT=' + setAppdir.status + ' out=' + JSON.stringify(setAppdir.out.trim().slice(0, 200)));
  const afterAppdir = fs.readFileSync(AIP, 'utf8');
  const appdirRows = appdirRowsOf(afterAppdir);
  log('APPDIR 相关行:');
  for (const r of appdirRows) log('   ' + r);
  const hasBad64 = /\[ProgramFiles64Folder\]/.test(afterAppdir);
  log('是否仍含 [ProgramFiles64Folder] = ' + hasBad64);

  const baseXml = afterAppdir;
  const baseRow = buildRowOf(baseXml);
  log('BASE Build ROW: ' + baseRow);

  // ---- Part 1: UACExecutionLevel 逐值实测 ----
  const uacResults = [];
  let hit = null;
  for (const name of UAC_NAMES) {
    for (const value of UAC_VALUES) {
      const newRow = baseRow.replace(/\/>$/, ' ' + name + '="' + value + '"/>');
      fs.writeFileSync(AIP, baseXml.replace(baseRow, newRow), 'utf8');
      const res = buildAndRead();
      const rec = { name, value, exit: res.exit, error: res.error, level: res.level, bytes: res.bytes };
      uacResults.push(rec);
      log('UAC ' + name + '=' + value + ' EXIT=' + res.exit + ' level=' + res.level + (res.error ? ' err=' + res.error.slice(0, 110) : ''));
      if (res.exit === 0 && (res.level === 'requireAdministrator' || res.level === 'highestAvailable')) {
        hit = { name, value, level: res.level };
        break;
      }
    }
    if (hit) break;
  }

  const result = {
    generatedAt: new Date().toISOString(),
    baselineLevel: 'asInvoker',
    setAppdir: { exit: setAppdir.status, appdirRows, hasBadProgramFiles64Folder: hasBad64 },
    productNameReadback: pnRead.out.trim(),
    uacResults,
    hit,
    note: '静态解析 PE 内嵌 manifest；不做实机安装。'
  };
  fs.writeFileSync(path.join(PROBE_DIR, 'probe-final-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  if (hit) fs.writeFileSync(HIT_PATH, JSON.stringify(hit, null, 2) + '\n', 'utf8');
  console.log('[FINAL-PROBE] CONCLUSION=' + JSON.stringify({ hit, hasBad64, productName: result.productNameReadback }));
  log('=== 探针完成 ===');
  process.exit(0);
}

main();
