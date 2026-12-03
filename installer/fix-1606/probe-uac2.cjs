#!/usr/bin/env node
/**
 * @file probe-uac2.cjs
 * @description
 *   UAC 提权字段精确定位探针（静态 / 结构层，绝不做实机安装）。
 *
 *   背景：probe-uac.cjs 证明 AIP 的 ROW 属性受严格 schema 校验，且错误只报
 *   第一个不合法字段名（"does not match the Build table schema"）。本探针利用
 *   这一点做「剥洋葱」枚举：
 *     Phase 1  快速字段名枚举：注入全部候选字段名，反复用
 *              `/edit <aip> /GetProperty ProductName`（只加载+校验，不 build）
 *              剔除报错字段，得到 Build 表全部合法字段名。
 *     Phase 2  对合法字段名逐个填入值，做最小 build，静态解析 EXE 内嵌
 *              RT_MANIFEST 的 requestedExecutionLevel level=... 是否变化。
 *     Phase 3  扫描 BootstrOptComponent.GlobalOptions 的 Options 位掩码候选值，
 *              同样以 build 后 EXE manifest 为准。
 *
 *   所有产物只落在 installer/fix-1606/_probe/ 内；不改写任何既有资产；
 *   不执行 git、不联网、不调用写入型历史脚本、不走 .bat 中转。
 *   纯 child_process.execFileSync 直调 AdvancedInstaller.com 绝对路径。
 *
 * 用法：node installer/fix-1606/probe-uac2.cjs
 * 退出码：0 探针完成（是否命中看输出 JSON 与 _probe/uac-hit.json）。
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
const AIP = path.join(PROBE_DIR, 'probe2.aip');
const OUT_DIR = path.join(PROBE_DIR, 'probe2-SetupFiles');
const PAYLOAD_SAMPLE = path.join(PROJECT_ROOT, 'installer', 'payload', 'README-PORTABLE.md');
const HIT_PATH = path.join(PROBE_DIR, 'uac-hit.json');

/** Build 表候选属性名（依据：编译器 COM 接口 + 常见 AIP 序列化命名）。 */
const CANDIDATE_NAMES = [
  'BootstrapperRunAsAdmin', 'RunAsAdmin', 'ExecutionLevel', 'RequireAdministrator',
  'AdminRequired', 'RunAsAdministrator', 'UseBootstrapper', 'ManifestLevel',
  'UACLevel', 'Privileges', 'AdminPrivileges', 'Elevate', 'Elevated',
  'RequestExecutionLevel', 'ExeExecutionLevel', 'BootstrapperExecLevel',
  'InstallAsAdmin', 'RequireElevation', 'RunElevated', 'SetupElevation'
];
/** 每个合法字段名要试的值。 */
const CANDIDATE_VALUES = ['true', 'requireAdministrator', '1'];
/** BootstrOpt.GlobalOptions.Options 位掩码候选（原值 2）。 */
const OPTIONS_CANDIDATES = [0, 1, 3, 6, 10, 18, 34, 66, 130, 258, 514, 1026];

/** @param {string} msg */
function log(msg) { console.log('[UAC-PROBE2] ' + msg); }

/**
 * 直接调用 AdvancedInstaller.com。
 * @param {string[]} args @returns {{status: number, out: string}}
 */
function invoke(args) {
  try {
    const out = execFileSync(AI_COM, args, {
      encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024, windowsHide: true
    });
    return { status: 0, out: String(out) };
  } catch (err) {
    return {
      status: typeof err.status === 'number' ? err.status : -1,
      out: String(err.stdout || '') + String(err.stderr || '')
    };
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

/** @returns {{p: string, size: number, mtime: number}|null} */
function findBuiltExe() {
  const exes = walkFiles(PROBE_DIR)
    .filter((p) => /\.exe$/i.test(p) && !/baseline|injected|A-|B-/.test(path.basename(p)))
    .map((p) => ({ p, size: fs.statSync(p).size, mtime: fs.statSync(p).mtimeMs }))
    .filter((x) => x.size > 64 * 1024)
    .sort((a, b) => b.mtime - a.mtime);
  return exes.length ? exes[0] : null;
}

/**
 * 静态解析 PE 内嵌 manifest 的 requestedExecutionLevel。
 * @param {string} exePath @returns {{found:boolean, level:string|null, uiAccess:string|null, peHeader2:string}}
 */
function extractManifest(exePath) {
  const buf = fs.readFileSync(exePath);
  const s = buf.toString('latin1');
  const idx = s.indexOf('requestedExecutionLevel');
  const peHeader2 = buf.subarray(0, 2).toString('hex');
  if (idx < 0) return { found: false, level: null, uiAccess: null, peHeader2 };
  const tail = s.slice(idx, idx + 400);
  const levelMatch = /level\s*=\s*"([^"]+)"/.exec(tail);
  const uiMatch = /uiAccess\s*=\s*"([^"]+)"/.exec(tail);
  return {
    found: true,
    level: levelMatch ? levelMatch[1] : null,
    uiAccess: uiMatch ? uiMatch[1] : null,
    peHeader2
  };
}

/** @param {string} xml @returns {{build:string, boot:string}} */
function rowsOf(xml) {
  const build = (xml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/) || [])[0] || '';
  const boot = (xml.match(/<ROW BootstrOptKey="GlobalOptions"[^>]*\/>/) || [])[0] || '';
  return { build, boot };
}

/**
 * 用候选属性重写 BuildComponent ROW。
 * @param {string} baseXml 基础 .aip 文本
 * @param {{name:string,value:string}|null} attr 单个候选属性（null = 不注入）
 * @param {number|null} options Options 位掩码覆盖（null = 不改）
 * @returns {string}
 */
function makeXml(baseXml, attr, options) {
  const rows = rowsOf(baseXml);
  let buildRow = rows.build.replace(/\s+(BootstrapperRunAsAdmin|RunAsAdmin|ExecutionLevel|RequireAdministrator|AdminRequired|RunAsAdministrator|UseBootstrapper|ManifestLevel|UACLevel|Privileges|AdminPrivileges|Elevate|Elevated|RequestExecutionLevel|ExeExecutionLevel|BootstrapperExecLevel|InstallAsAdmin|RequireElevation|RunElevated|SetupElevation)="[^"]*"/g, '');
  if (attr) buildRow = buildRow.replace(/\/>$/, ' ' + attr.name + '="' + attr.value + '"/>');
  let xml = baseXml.replace(rows.build, buildRow);
  if (options !== null) {
    const bootRow = rowsOf(xml).boot;
    const newBoot = bootRow.replace(/Options="\d+"/, 'Options="' + options + '"');
    xml = xml.replace(bootRow, newBoot);
  }
  return xml;
}

/**
 * 一次 build（不重试：本探针只判断确定性 schema / manifest 结果；
 * 正式构建脚本才实现 3 次偶发文件锁有限重试）。
 * @returns {{status:number, out:string}}
 */
function build() {
  try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { /* 忽略 */ }
  return invoke(['/build', AIP]);
}

/**
 * build 并静态解析 manifest。
 * @returns {{exit:number, error:string, level:string|null, peHeader2:string|null, bytes:number}}
 */
function buildAndRead() {
  const r = build();
  const error = r.out.split(/\r?\n/).filter((l) => /error|does not match|Failed/i.test(l)).join(' | ').trim();
  if (r.status !== 0) return { exit: r.status, error: error.slice(0, 300), level: null, peHeader2: null, bytes: 0 };
  const exe = findBuiltExe();
  if (!exe) return { exit: r.status, error: '(no exe found)', level: null, peHeader2: null, bytes: 0 };
  const m = extractManifest(exe.p);
  return { exit: r.status, error: '', level: m.level, peHeader2: m.peHeader2, bytes: exe.size };
}

function main() {
  log('=== UAC 提权字段精确定位探针开始（静态/结构层）===');
  if (!fs.existsSync(AI_COM)) { log('FATAL 未找到编译器'); process.exit(1); }
  fs.mkdirSync(PROBE_DIR, { recursive: true });

  const np = invoke(['/newproject', AIP, '-type', 'professional', '-overwrite']);
  log('/newproject EXIT=' + np.status);
  if (np.status !== 0) { log('FATAL ' + np.out); process.exit(1); }
  const edits = [
    ['/SetVersion', '2.1.1'],
    ['/SetOutputType', 'ExeInside'],
    ['/SetPackageType', 'x64']
  ];
  for (const [cmd, val] of edits) {
    const r = invoke(['/edit', AIP, cmd, val]);
    log('  [edit] ' + cmd + ' ' + val + ' EXIT=' + r.status);
    if (r.status !== 0) { log('FATAL ' + r.out); process.exit(1); }
  }
  const addFile = invoke(['/edit', AIP, '/AddFile', 'APPDIR', PAYLOAD_SAMPLE]);
  log('  [edit] AddFile EXIT=' + addFile.status);

  const baseXml = fs.readFileSync(AIP, 'utf8');
  fs.writeFileSync(path.join(PROBE_DIR, 'probe2-base.aip'), baseXml, 'utf8');
  const rows = rowsOf(baseXml);
  log('BASE Build ROW: ' + rows.build);
  log('BASE Boot  ROW: ' + rows.boot);

  // ---------------- Phase 1：剥洋葱，快速枚举合法字段名 ----------------
  // 先用一个候选值把全部字段名写进 ROW，反复用 /GetProperty 加载校验，
  // 每次剔除错误信息里点名的不合法字段名，直到加载成功。
  let remaining = CANDIDATE_NAMES.slice();
  const rejected = [];
  const schemaTrace = [];
  for (let pass = 0; pass < CANDIDATE_NAMES.length + 2; pass += 1) {
    let buildRow = rows.build.replace(/\/>$/,
      remaining.map((n) => ' ' + n + '="true"').join('') + '/>');
    fs.writeFileSync(AIP, baseXml.replace(rows.build, buildRow), 'utf8');
    const r = invoke(['/edit', AIP, '/GetProperty', 'ProductName']);
    const bad = /attribute name '([^']+)'[^']*does not match/i.exec(r.out) ||
      /attribute name '([^']+)'/i.exec(r.out);
    const badName = bad ? bad[1] : null;
    schemaTrace.push({ pass, exit: r.status, badName, remainingCount: remaining.length, out: r.out.trim().slice(0, 220) });
    log('Phase1 pass#' + pass + ' EXIT=' + r.status + ' bad=' + (badName || 'none') + ' remaining=' + remaining.length);
    if (!badName) break;
    if (!remaining.includes(badName)) { log('WARN 错误字段名不在候选集中，停止剥离: ' + badName); break; }
    remaining = remaining.filter((n) => n !== badName);
    rejected.push(badName);
  }
  // 若全部被剔除，remaining 为空；否则 remaining 即 schema 允许的属性名
  const legalNames = remaining.slice();
  log('Phase1 结论: 被拒=' + JSON.stringify(rejected) + ' 合法候选=' + JSON.stringify(legalNames));

  // ---------------- Phase 2：合法字段名逐个试值 + build ----------------
  const phase2 = [];
  let hit = null;
  for (const name of legalNames) {
    for (const value of CANDIDATE_VALUES) {
      fs.writeFileSync(AIP, makeXml(baseXml, { name, value }, null), 'utf8');
      const res = buildAndRead();
      const rec = { kind: 'BuildAttr', name, value, exit: res.exit, error: res.error, level: res.level, bytes: res.bytes };
      phase2.push(rec);
      log('Phase2 ' + name + '=' + value + ' EXIT=' + res.exit + ' level=' + res.level + (res.error ? ' err=' + res.error.slice(0, 120) : ''));
      if (res.exit === 0 && (res.level === 'requireAdministrator' || res.level === 'highestAvailable')) {
        hit = { kind: 'BuildAttr', name, value, level: res.level };
        break;
      }
      // 只要该字段名 build 成功一次（说明 schema 接受），值不同不影响 schema，继续试值
    }
    if (hit) break;
  }

  // ---------------- Phase 3：BootstrOpt Options 位掩码扫描 ----------------
  const phase3 = [];
  if (!hit) {
    for (const opt of OPTIONS_CANDIDATES) {
      fs.writeFileSync(AIP, makeXml(baseXml, null, opt), 'utf8');
      const res = buildAndRead();
      const rec = { kind: 'BootstrOptions', options: opt, exit: res.exit, error: res.error, level: res.level, bytes: res.bytes };
      phase3.push(rec);
      log('Phase3 Options=' + opt + ' EXIT=' + res.exit + ' level=' + res.level + (res.error ? ' err=' + res.error.slice(0, 120) : ''));
      if (res.exit === 0 && (res.level === 'requireAdministrator' || res.level === 'highestAvailable')) {
        hit = { kind: 'BootstrOptions', options: opt, level: res.level };
        break;
      }
    }
  }

  const result = {
    generatedAt: new Date().toISOString(),
    compiler: AI_COM,
    baselineLevel: 'asInvoker',
    schemaRejectedNames: rejected,
    schemaLegalCandidateNames: legalNames,
    schemaTrace,
    phase2,
    phase3,
    hit,
    note: '静态解析 PE 内嵌 manifest；不做实机安装。空 hit 表示 19.1 命令行/静态 AIP 层无法改变 EXE 执行级别。'
  };
  fs.writeFileSync(path.join(PROBE_DIR, 'probe2-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  if (hit) {
    fs.writeFileSync(HIT_PATH, JSON.stringify(hit, null, 2) + '\n', 'utf8');
    log('命中！写入 ' + HIT_PATH + ' -> ' + JSON.stringify(hit));
  } else {
    log('未命中：19.1 命令行 + 静态 AIP 层未找到可改变 EXE 执行级别的字段（如实记录）');
  }
  console.log('[UAC-PROBE2] CONCLUSION=' + JSON.stringify({ rejected: rejected.length, legal: legalNames, hit }));
  log('=== 探针完成 ===');
  process.exit(0);
}

main();
