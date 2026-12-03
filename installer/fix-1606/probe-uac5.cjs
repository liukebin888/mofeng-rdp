#!/usr/bin/env node
/**
 * @file probe-uac5.cjs
 * @description
 *   UAC 提权「整数枚举值 + 有限重试」最终确认（静态/结构层，不实机安装）。
 *
 *   probe-final 显示 UACExecutionLevel 是 Build 表合法字段名：
 *     - 值 "requireAdministrator" -> build EXIT=0，但 EXE manifest 仍 asInvoker
 *     - 其余值 -> EXIT=3758162020（与主理人描述的 bootstrapper 偶发文件锁一致）
 *   为区分「值非法」与「偶发文件锁」，本探针按正式脚本口径对每个候选值
 *   做最多 3 次有限重试，逐次记录原文，并对成功产物扫描 EXE 内所有
 *   requestedExecutionLevel / requireAdministrator 出现位置（排除漏检）。
 *
 *   所有产物只落在 installer/fix-1606/_probe/ 内；不改写任何既有资产。
 *   纯 child_process.execFileSync 直调 AdvancedInstaller.com 绝对路径。
 *
 * 用法：node installer/fix-1606/probe-uac5.cjs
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
const AIP = path.join(PROBE_DIR, 'probe-uac5.aip');
const OUT_DIR = path.join(PROBE_DIR, 'probe-uac5-SetupFiles');
const PAYLOAD_SAMPLE = path.join(PROJECT_ROOT, 'installer', 'payload', 'README-PORTABLE.md');

/** UACExecutionLevel 候选值（含整数枚举与字符串枚举）。 */
const VALUES = ['1', '2', '3', '4', 'requireAdministrator', 'highestAvailable', 'true'];
const MAX_ATTEMPTS = 3;

/** @param {string} msg */
function log(msg) { console.log('[UAC5] ' + msg); }

/** @param {number} ms */
function sleepSync(ms) { const sh = new Int32Array(new SharedArrayBuffer(4)); Atomics.wait(sh, 0, 0, ms); }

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
    .filter((p) => /probe-uac5-SetupFiles/.test(p) && /\.exe$/i.test(p))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 64 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  return exes.length ? exes[0] : null;
}

/**
 * 全量扫描 EXE 内所有 requestedExecutionLevel 及提权级别字符串。
 * @param {string} exePath
 */
function scanManifestStrings(exePath) {
  const buf = fs.readFileSync(exePath);
  const s = buf.toString('latin1');
  const levels = [];
  let i = -1;
  while ((i = s.indexOf('requestedExecutionLevel', i + 1)) >= 0) {
    const m = /level\s*=\s*"([^"]+)"/.exec(s.slice(i, i + 400));
    levels.push({ at: i, level: m ? m[1] : null });
  }
  let rc = 0, j = -1;
  while ((j = s.indexOf('requireAdministrator', j + 1)) >= 0) rc += 1;
  let ha = 0, k = -1;
  while ((k = s.indexOf('highestAvailable', k + 1)) >= 0) ha += 1;
  return { peHeader2: buf.subarray(0, 2).toString('hex'), bytes: buf.length, levels, requireAdministratorCount: rc, highestAvailableCount: ha };
}

/** @param {string} xml @returns {string} */
function buildRowOf(xml) { return (xml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/) || [])[0] || ''; }

function main() {
  log('=== UAC 整数值 + 有限重试 最终确认（静态/结构层）===');
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const np = invoke(['/newproject', AIP, '-type', 'professional', '-overwrite']);
  if (np.status !== 0) { log('FATAL newproject ' + np.out); process.exit(1); }
  for (const [cmd, val] of [['/SetVersion', '2.1.1'], ['/SetOutputType', 'ExeInside'], ['/SetPackageType', 'x64']]) {
    const r = invoke(['/edit', AIP, cmd, val]);
    if (r.status !== 0) { log('FATAL ' + cmd + ' ' + r.out); process.exit(1); }
  }
  invoke(['/edit', AIP, '/AddFile', 'APPDIR', PAYLOAD_SAMPLE]);

  const baseXml = fs.readFileSync(AIP, 'utf8');
  const baseRow = buildRowOf(baseXml);
  const results = [];
  let hit = null;

  for (const value of VALUES) {
    const newRow = baseRow.replace(/\/>$/, ' UACExecutionLevel="' + value + '"/>');
    fs.writeFileSync(AIP, baseXml.replace(baseRow, newRow), 'utf8');
    const attempts = [];
    let scan = null;
    for (let i = 1; i <= MAX_ATTEMPTS; i += 1) {
      try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { /* 忽略 */ }
      const r = invoke(['/build', AIP]);
      const keyLines = r.out.split(/\r?\n/).filter((l) => /Creating EXE|Build finished|Failed|error/i.test(l)).map((l) => l.trim());
      attempts.push({ attempt: i, exit: r.status, keyLines, rawTail: r.out.split(/\r?\n/).slice(-8).join('\n') });
      log('值=' + value + ' 第' + i + '次 EXIT=' + r.status + ' | ' + keyLines.join(' || '));
      if (r.status === 0 && /Build finished successfully/i.test(r.out)) {
        const exe = findBuiltExe();
        if (exe) scan = scanManifestStrings(exe.p);
        break;
      }
      if (i < MAX_ATTEMPTS) sleepSync(1500);
    }
    const rec = { value, attempts, scan };
    results.push(rec);
    if (scan) log('  值=' + value + ' 产物扫描: ' + JSON.stringify(scan));
    if (scan && scan.levels.some((x) => x.level === 'requireAdministrator' || x.level === 'highestAvailable')) {
      hit = { value, level: scan.levels.map((x) => x.level) };
      break;
    }
  }

  const result = {
    generatedAt: new Date().toISOString(),
    baselineLevel: 'asInvoker',
    values: VALUES,
    results,
    hit,
    note: '静态扫描 PE 内嵌 manifest；不做实机安装。'
  };
  fs.writeFileSync(path.join(PROBE_DIR, 'probe-uac5-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('[UAC5] CONCLUSION=' + JSON.stringify({ hit, perValue: results.map((r) => r.value + ':exit=' + r.attempts[r.attempts.length - 1].exit + ':levels=' + (r.scan ? JSON.stringify(r.scan.levels.map((x) => x.level)) : 'null')) }));
  log('=== 探针完成 ===');
  process.exit(0);
}

main();
