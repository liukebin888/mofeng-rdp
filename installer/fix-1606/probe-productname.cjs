#!/usr/bin/env node
/**
 * @file probe-productname.cjs
 * @description
 *   产品名专项探针（静态 / 结构层，绝不做实机安装）。
 *
 *   背景：旧 2.1.0 EXE 内 UTF-16LE「魔程化解」命中 4 次（中文已进入 MSI
 *   字符串池），但事件日志 `Product:` / `产品名称:` 为空，而 ASCII 的
 *   Manufacturer=MOFENG-RDP、ProductVersion=2.1.0、ProductLanguage=1033 均正常。
 *   推断：ProductName 属性在 MSI Property 表内存在，但 MSI 摘要信息
 *   (Summary Information) 的 Title 未随 ProductName 同步，导致事件日志与
 *   「程序和功能」显示名为空。
 *
 *   本探针：
 *     1) 用 ExeOutside 输出类型让 build 同时产出独立 .msi（便于纯 Node 二进制
 *        只读取证，不调用任何 MSI API、不安装、不改系统状态）。
 *     2) 纯 Node 扫描 MSI 二进制中的 UTF-8 / UTF-16LE / GBK 编码品牌名，
 *        以及 MSI 摘要信息流中的 Title 字段。
 *     3) 用「剥洋葱」schema 校验验证 ProjectSummaryComponent ROW 的合法属性名，
 *        确定能否在 .aip 里显式写入 Title/Subject = 魔程化解。
 *     4) 顺带验证最终组合配置（UACExecutionLevel=2 + /SetAppdir 正确路径）
 *        能否一次 build 成功。
 *
 *   所有产物只落在 installer/fix-1606/_probe/ 内；不改写任何既有资产。
 *   纯 child_process.execFileSync 直调 AdvancedInstaller.com 绝对路径。
 *
 * 用法：node installer/fix-1606/probe-productname.cjs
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
const AIP = path.join(PROBE_DIR, 'probe-pn.aip');
const OUT_DIR = path.join(PROBE_DIR, 'probe-pn-SetupFiles');
const PAYLOAD_SAMPLE = path.join(PROJECT_ROOT, 'installer', 'payload', 'README-PORTABLE.md');
const BRAND = '魔程化解';

/** ProjectSummaryComponent ROW 候选属性名（依据 MSI Summary Information PID 名）。 */
const SUMMARY_CANDIDATES = ['Title', 'Subject', 'Author', 'Keywords', 'Comments', 'Template', 'LastAuthor', 'RevisionNumber', 'PageCount', 'WordCount', 'CharCount', 'CreatingApp', 'LastSavedBy'];

/** @param {string} msg */
function log(msg) { console.log('[PN-PROBE] ' + msg); }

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

/**
 * 纯 Node 扫描二进制内品牌名的多种编码命中。
 * @param {Buffer} buf
 */
function scanBrand(buf) {
  const encodings = {
    utf8: Buffer.from(BRAND, 'utf8'),
    utf16le: Buffer.from(BRAND, 'utf16le'),
    gbk: Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2]) // 「魔程化解」GBK
  };
  const hits = {};
  for (const [name, needle] of Object.entries(encodings)) {
    let i = -1, c = 0;
    while ((i = buf.indexOf(needle, i + 1)) >= 0) c += 1;
    hits[name] = c;
  }
  const s = buf.toString('latin1');
  const sumIdx = s.indexOf('\u0005SummaryInformation');
  let summaryCtx = null;
  if (sumIdx >= 0) {
    // 摘要信息流中 PID_TITLE(2) 的值通常是 UTF-16LE 或 ANSI 明文
    const region = buf.subarray(sumIdx, Math.min(buf.length, sumIdx + 4096));
    const hasUtf16Title = region.indexOf(Buffer.from(BRAND, 'utf16le')) >= 0;
    const hasAnsiTitle = region.indexOf(Buffer.from(BRAND, 'utf8')) >= 0;
    summaryCtx = { streamOffset: sumIdx, hasUtf16Title, hasAnsiTitle };
  }
  return { bytes: buf.length, hits, summaryCtx };
}

function main() {
  log('=== 产品名专项探针开始（静态/结构层，不实机安装）===');
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const np = invoke(['/newproject', AIP, '-type', 'professional', '-overwrite']);
  if (np.status !== 0) { log('FATAL newproject ' + np.out); process.exit(1); }

  const edits = [
    { label: 'SetVersion 2.1.1', args: ['/SetVersion', '2.1.1'] },
    { label: 'ProductName=魔程化解', args: ['/SetProperty', 'ProductName=' + BRAND] },
    { label: 'Manufacturer', args: ['/SetProperty', 'Manufacturer=MOFENG-RDP'] },
    { label: 'SetOutputType ExeOutside', args: ['/SetOutputType', 'ExeOutside'] },
    { label: 'SetPackageType x64', args: ['/SetPackageType', 'x64'] },
    { label: 'SetAppdir', args: ['/SetAppdir', '-buildname', 'DefaultBuild', '-path', '[ProgramFilesFolder]MOFENG-RDP'] },
    { label: 'AddFile', args: ['/AddFile', 'APPDIR', PAYLOAD_SAMPLE] }
  ];
  for (const e of edits) {
    const r = invoke(['/edit', AIP].concat(e.args));
    log('  [edit] ' + e.label + ' EXIT=' + r.status + (r.status ? ' out=' + JSON.stringify(r.out.slice(0, 200)) : ''));
  }
  const readback = invoke(['/edit', AIP, '/GetProperty', 'ProductName']);
  log('ProductName 回读 = ' + JSON.stringify(readback.out.trim()));

  const baseXml = fs.readFileSync(AIP, 'utf8');
  const buildRow = (baseXml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/) || [])[0] || '';
  log('BASE Build ROW: ' + buildRow);
  const hasProjSummary = /ProjectSummaryComponent/.test(baseXml);
  log('BASE .aip 是否已含 ProjectSummaryComponent = ' + hasProjSummary);

  // ---- 先 build 一份基线（带最终 UACExecutionLevel=2），产出独立 MSI ----
  const finalRow = buildRow.replace(/\/>$/, ' UACExecutionLevel="2"/>');
  fs.writeFileSync(AIP, baseXml.replace(buildRow, finalRow), 'utf8');
  try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { /* 忽略 */ }
  const b = invoke(['/build', AIP]);
  log('/build(最终配置) EXIT=' + b.status + ' | ' +
    b.out.split(/\r?\n/).filter((l) => /Creating (MSI|EXE|CAB)|Build finished|error|Failed/i.test(l)).map((l) => l.trim()).join(' || '));

  const builtFiles = walkFiles(OUT_DIR);
  const msiFiles = builtFiles.filter((p) => /\.msi$/i.test(p));
  const exeFiles = builtFiles.filter((p) => /\.exe$/i.test(p));
  log('build 产物: ' + JSON.stringify(builtFiles.map((p) => path.basename(p) + ':' + fs.statSync(p).size)));
  const msiScan = [];
  for (const m of msiFiles) msiScan.push({ file: path.basename(m), scan: scanBrand(fs.readFileSync(m)) });
  const exeScan = [];
  for (const e of exeFiles) exeScan.push({ file: path.basename(e), scan: scanBrand(fs.readFileSync(e)) });
  for (const x of msiScan) log('MSI 品牌扫描 ' + x.file + ': ' + JSON.stringify(x.scan));
  for (const x of exeScan) log('EXE 品牌扫描 ' + x.file + ': ' + JSON.stringify(x.scan));

  // ---- 剥洋葱：验证 ProjectSummaryComponent ROW 合法属性名 ----
  // 注入一个组件 + 带全部候选属性的 ROW，用 /GetProperty 触发 schema 校验，
  // 逐个剔除报错属性名，得到合法集合。
  const compOpen = '  <COMPONENT cid="caphyon.advinst.msicomp.ProjectSummaryComponent">';
  const compClose = '  </COMPONENT>';
  let remaining = SUMMARY_CANDIDATES.slice();
  const rejected = [];
  const schemaTrace = [];
  for (let pass = 0; pass < SUMMARY_CANDIDATES.length + 2; pass += 1) {
    const attrs = remaining.map((n) => ' ' + n + '="' + BRAND + '"').join('');
    const block = compOpen + '\n    <ROW' + attrs + '/>\n' + compClose;
    // 插到最后一个 </COMPONENT> 之后、</DOCUMENT> 之前
    const lastClose = baseXml.lastIndexOf(compClose);
    const xml = baseXml.slice(0, lastClose + compClose.length) + '\n' + block +
      baseXml.slice(lastClose + compClose.length);
    fs.writeFileSync(AIP, xml, 'utf8');
    const r = invoke(['/edit', AIP, '/GetProperty', 'ProductName']);
    const bad = /attribute name '([^']+)'/i.exec(r.out);
    const badName = bad ? bad[1] : null;
    schemaTrace.push({ pass, exit: r.status, badName, remaining: remaining.length });
    log('Summary schema pass#' + pass + ' EXIT=' + r.status + ' bad=' + (badName || 'none') + ' remaining=' + remaining.length);
    if (!badName) break;
    if (!remaining.includes(badName)) { log('WARN badName 不在候选集，停止'); break; }
    remaining = remaining.filter((n) => n !== badName);
    rejected.push(badName);
  }
  const legalSummaryAttrs = remaining.slice();
  log('ProjectSummary 合法候选属性 = ' + JSON.stringify(legalSummaryAttrs) + ' 被拒 = ' + JSON.stringify(rejected));

  // ---- 若 Title 合法：显式写 Title=魔程化解 后再 build，验证 MSI 摘要流 ----
  let titledMsiScan = null;
  if (legalSummaryAttrs.includes('Title')) {
    const titleBlock = compOpen + '\n    <ROW Title="' + BRAND + '" Subject="' + BRAND + '"/>\n' + compClose;
    const lastClose = baseXml.lastIndexOf(compClose);
    const xml2 = (baseXml.slice(0, lastClose + compClose.length) + '\n' + titleBlock + baseXml.slice(lastClose + compClose.length))
      .replace(buildRow, finalRow);
    fs.writeFileSync(AIP, xml2, 'utf8');
    const vr = invoke(['/edit', AIP, '/GetProperty', 'ProductName']);
    log('写入 Title 后 schema 校验 EXIT=' + vr.status + ' out=' + JSON.stringify(vr.out.trim().slice(0, 200)));
    if (vr.status === 0) {
      try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch (err) { /* 忽略 */ }
      const b2 = invoke(['/build', AIP]);
      log('/build(带 Title) EXIT=' + b2.status);
      const m2 = walkFiles(OUT_DIR).filter((p) => /\.msi$/i.test(p));
      if (m2.length) titledMsiScan = { file: path.basename(m2[0]), scan: scanBrand(fs.readFileSync(m2[0])) };
      if (titledMsiScan) log('带 Title 的 MSI 品牌扫描: ' + JSON.stringify(titledMsiScan));
    }
  }

  const result = {
    generatedAt: new Date().toISOString(),
    brand: BRAND,
    productNameReadback: readback.out.trim(),
    baseHasProjectSummaryComponent: hasProjSummary,
    finalConfigBuildExit: b.status,
    builtFiles: builtFiles.map((p) => ({ file: path.basename(p), bytes: fs.statSync(p).size })),
    msiScan,
    exeScan,
    summarySchemaRejected: rejected,
    summarySchemaLegal: legalSummaryAttrs,
    schemaTrace,
    titledMsiScan,
    note: '纯 Node 二进制只读扫描；不调用 MSI API、不安装、不改系统状态。'
  };
  fs.writeFileSync(path.join(PROBE_DIR, 'probe-productname-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log('[PN-PROBE] CONCLUSION=' + JSON.stringify({
    readback: result.productNameReadback,
    buildExit: result.finalConfigBuildExit,
    msiFiles: msiFiles.length,
    legalSummaryAttrs,
    titledMsiScan
  }));
  log('=== 探针完成 ===');
  process.exit(0);
}

main();
