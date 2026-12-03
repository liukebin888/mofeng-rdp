#!/usr/bin/env node
/**
 * @file probe-build.cjs
 * @description
 *   2.1.2 轮决定性探针（第二层）：
 *     A) /SetFolderOperations -remove_folder no 与 /SetComponentAttribute -permanent
 *        对 2.1.1 .aip 的逐行 diff（DEF-05 根因）；
 *     B) 用 -lang en / -lang zh 各新建一个最小项目，设置中文 ProductName +
 *        中文 Shortcut，输出独立 MSI，纯 Node 静态扫描 MSI 内中文的实际字节
 *        编码（UTF-8 / UTF-16LE / GBK / DEL×4 / '?'×4）—— DEF-02 根因；
 *     C) 在 2.1.1 .aip 副本上直接注入 MsiCustActComponent +
 *        MsiInstExSeqComponent 行，输出独立 MSI 并 build，验证 Advanced
 *        Installer 19.1 是否接受自定义 CA（DEF-06 方案可行性）。
 *
 *   所有产物只写入 installer/fix-2.1.2/_probe/（新建目录，append-only）。
 *   绝不改写既有资产；绝不实机安装/卸载；不联网；不调用写入型历史脚本。
 *   纯 Node child_process.execFileSync 直调编译器绝对路径（windowsHide:true）。
 *   对已知偶发 bootstrapper 文件锁做最多 3 次有限重试，逐次记录原文，
 *   不换路径、不换命令、不绕过。
 *
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const AI_COM = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1\\bin\\x86\\AdvancedInstaller.com';
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const PROBE_DIR = __dirname;
const SRC_AIP = path.join(PROJECT_ROOT, 'installer', 'fix-1606', 'MOFENG-RDP-2.1.1.aip');
const OUT_JSON = path.join(PROBE_DIR, 'probe-build.json');
const BRAND = '魔程化解';
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1500;

/** 调用编译器。 @param {string[]} args @returns {{exit:number,out:string}} */
function invoke(args) {
  try {
    const out = execFileSync(AI_COM, args, {
      encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024, windowsHide: true
    });
    return { exit: 0, out: String(out) };
  } catch (err) {
    return {
      exit: typeof err.status === 'number' ? err.status : -1,
      out: String(err.stdout || '') + String(err.stderr || '')
    };
  }
}

/** 同步等待。 @param {number} ms */
function sleepSync(ms) {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

/** 递归列出文件。 @param {string} dir @returns {string[]} */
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

/** 有限重试 build。 @returns {{attempts:object[],ok:boolean,log:string}} */
function buildWithRetry(aipPath) {
  const attempts = [];
  for (let i = 1; i <= MAX_ATTEMPTS; i += 1) {
    const r = invoke(['/build', aipPath]);
    attempts.push({ attempt: i, exit: r.exit, tail: r.out.split(/\r?\n/).slice(-18).join('\n') });
    if (r.exit === 0 && /Build finished successfully/i.test(r.out)) {
      return { attempts, ok: true, log: r.out };
    }
    if (i < MAX_ATTEMPTS) sleepSync(RETRY_DELAY_MS);
  }
  return { attempts, ok: false, log: attempts[attempts.length - 1].tail };
}

/** 逐行 diff（返回仅在 after 出现 / 内容不同的行）。 */
function diffLines(beforePath, afterPath) {
  const before = fs.readFileSync(beforePath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const after = fs.readFileSync(afterPath, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const bset = new Set(before);
  const added = after.filter((l) => !bset.has(l));
  const aset = new Set(after);
  const removed = before.filter((l) => !aset.has(l));
  return { added, removed };
}

/** 扫描 MSI/EXE 二进制内中文品牌的实际字节编码。 @param {string} filePath @returns {object} */
function scanBrandBytes(filePath) {
  const buf = fs.readFileSync(filePath);
  const latin = buf.toString('latin1');
  const encodings = {
    utf8: { buf: Buffer.from(BRAND, 'utf8'), label: 'UTF-8' },
    utf16le: { buf: Buffer.from(BRAND, 'utf16le'), label: 'UTF-16LE' },
    gbk: { buf: Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2]), label: 'GBK(936)' },
    del4: { buf: Buffer.from([0x7f, 0x7f, 0x7f, 0x7f]), label: 'DEL×4' },
    q4: { buf: Buffer.from([0x3f, 0x3f, 0x3f, 0x3f]), label: "'?'×4" },
    sub4: { buf: Buffer.from([0x1a, 0x1a, 0x1a, 0x1a]), label: 'SUB×4' }
  };
  const hits = {};
  for (const [k, v] of Object.entries(encodings)) {
    let n = 0, i = -1;
    while ((i = buf.indexOf(v.buf, i + 1)) >= 0) n += 1;
    hits[k] = { label: v.label, hex: v.buf.toString('hex'), hits: n };
  }
  // 中文品牌作为 XML UTF-8 属性值的命中（.aip 层）
  let xmlUtf8 = 0;
  const xmlNeedle = 'Value="' + BRAND + '"';
  let j = -1;
  while ((j = latin.indexOf(xmlNeedle, j + 1)) >= 0) xmlUtf8 += 1;
  return {
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    encodingHits: hits,
    xmlUtf8BrandAttributeHits: xmlUtf8,
    hasRequestedExecutionLevel: latin.includes('requestedExecutionLevel'),
    manifestLevel: (() => {
      const idx = latin.indexOf('requestedExecutionLevel');
      const m = idx >= 0 ? /level\s*=\s*"([^"]+)"/.exec(latin.slice(idx, idx + 400)) : null;
      return m ? m[1] : null;
    })()
  };
}

/** 在 2.1.1 .aip 副本上注入自定义 CA + InstallExecuteSequence 行。 */
function injectCustomAction(aipPath, mode) {
  let xml = fs.readFileSync(aipPath, 'utf8');
  const caRow = mode === 'type34'
    ? '    <ROW Action="MOFENG_INIT_RUNTIME" Type="34" Source="APPDIR" Target="powershell.exe -NoProfile -ExecutionPolicy Bypass -File &quot;[APPDIR]tools\\init-runtime.ps1&quot; -CfgDir &quot;[CommonAppDataFolder]MOFENG-RDP&quot; -PayloadDir &quot;[APPDIR]&quot; -ImportSeed"/>\n'
    : '    <ROW Action="MOFENG_INIT_RUNTIME" Type="3106" Source="APPDIR" Target="powershell.exe -NoProfile -ExecutionPolicy Bypass -File &quot;[APPDIR]tools\\init-runtime.ps1&quot; -CfgDir &quot;[CommonAppDataFolder]MOFENG-RDP&quot; -PayloadDir &quot;[APPDIR]&quot; -ImportSeed"/>\n';
  const seqRow = '    <ROW Action="MOFENG_INIT_RUNTIME" Condition="Not Installed" Sequence="6601" Builds="DefaultBuild"/>\n';

  const caMarker = '</COMPONENT>\n  <COMPONENT cid="caphyon.advinst.msicomp.MsiFeatCompsComponent">';
  const seqMarker = '</COMPONENT>\n  <COMPONENT cid="caphyon.advinst.msicomp.MsiInstallUISequenceComponent">';
  let caInjected = false, seqInjected = false;
  if (xml.includes(caMarker)) {
    xml = xml.replace(caMarker, caRow + '  ' + caMarker);
    caInjected = true;
  }
  if (xml.includes(seqMarker)) {
    xml = xml.replace(seqMarker, seqRow + '  ' + seqMarker);
    seqInjected = true;
  }
  fs.writeFileSync(aipPath, xml, 'utf8');
  return { caInjected, seqInjected, caRow: caRow.trim(), seqRow: seqRow.trim() };
}

function main() {
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-PROBE-BUILD-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    compiler: AI_COM,
    brand: BRAND,
    sections: {}
  };
  console.log('[probe-build] 开始');

  // ---------- A) FolderOps / Permanent diff ----------
  const a = {
    folderOps: diffLines(SRC_AIP, path.join(PROBE_DIR, 'edits_folderops.aip')),
    permanent: diffLines(SRC_AIP, path.join(PROBE_DIR, 'edits_permanent.aip'))
  };
  console.log('[probe-build] A folderOps added=' + a.folderOps.added.length + ' removed=' + a.folderOps.removed.length);
  for (const l of a.folderOps.added.slice(0, 12)) console.log('   + ' + l.slice(0, 260));
  for (const l of a.folderOps.removed.slice(0, 12)) console.log('   - ' + l.slice(0, 260));
  console.log('[probe-build] A permanent added=' + a.permanent.added.length + ' removed=' + a.permanent.removed.length);
  for (const l of a.permanent.added.slice(0, 12)) console.log('   + ' + l.slice(0, 260));
  for (const l of a.permanent.removed.slice(0, 12)) console.log('   - ' + l.slice(0, 260));
  report.sections.A_diff = a;

  // ---------- B) 编码层：en / zh 最小项目 → 独立 MSI ----------
  const encResults = [];
  for (const lang of ['en', 'zh']) {
    const tag = 'enc_' + lang;
    const aip = path.join(PROBE_DIR, tag + '.aip');
    const tiny = path.join(PROBE_DIR, tag + '_payload.txt');
    fs.writeFileSync(tiny, 'MOFENG-RDP encoding probe payload (' + lang + ')\n', 'utf8');
    const cmds = [];
    const newProject = invoke(['/newproject', aip, '-type', 'professional', '-lang', lang, '-overwrite']);
    cmds.push({ label: '/newproject -lang ' + lang, args: ['/newproject', aip, '-type', 'professional', '-lang', lang, '-overwrite'], exit: newProject.exit });
    const edits = [
      { label: 'ProductName', args: ['/SetProperty', 'ProductName=' + BRAND] },
      { label: 'ProductVersion', args: ['/SetVersion', '2.1.2'] },
      { label: 'AddFile', args: ['/AddFile', 'APPDIR', tiny] },
      { label: 'NewShortcut', args: ['/NewShortcut', '-name', BRAND, '-dir', 'DesktopFolder', '-target', 'APPDIR\\' + path.basename(tiny)] },
      { label: 'SetOutputType MsiOutside', args: ['/SetOutputType', 'MsiOutside'] }
    ];
    if (lang === 'zh') {
      edits.push({ label: 'ProductLanguage 2052', args: ['/SetProperty', 'ProductLanguage=2052'] });
    }
    for (const e of edits) {
      const r = invoke(['/edit', aip].concat(e.args));
      cmds.push({ label: e.label, args: e.args, exit: r.exit, out: r.out.trim().slice(0, 260) });
    }
    const rb = invoke(['/edit', aip, '/GetProperty', 'ProductName']);
    const rbLang = invoke(['/edit', aip, '/GetProperty', 'ProductLanguage']);
    const aipScan = scanBrandBytes(aip);
    const build = buildWithRetry(aip);
    const msis = walkFiles(PROBE_DIR).filter((p) => p.toLowerCase().endsWith('.msi') && p.includes(tag));
    const msiScans = msis.map((p) => ({ file: path.relative(PROBE_DIR, p).replace(/\\/g, '/'), ...scanBrandBytes(p) }));
    const r = {
      lang, cmds,
      productNameReadback: { exit: rb.exit, value: rb.out.trim() },
      productLanguageReadback: { exit: rbLang.exit, value: rbLang.out.trim() },
      aipBrandScan: aipScan,
      aipXmlDeclaration: (/<\?xml[^>]*\?>/.exec(fs.readFileSync(aip, 'utf8')) || [])[0] || '',
      aipDocumentHead: (/<DOCUMENT[^>]*>/.exec(fs.readFileSync(aip, 'utf8')) || [])[0] || '',
      aipShortcutRows: fs.readFileSync(aip, 'utf8').match(/<ROW Shortcut="[^"]*"[^\/>]*\/>/g) || [],
      buildAttempts: build.attempts,
      buildOk: build.ok,
      msiFiles: msiScans
    };
    encResults.push(r);
    console.log('[probe-build] B lang=' + lang + ' newproject=' + newProject.exit +
      ' edits=' + cmds.filter((c) => c.exit !== 0).length + 'fail' +
      ' readback=' + JSON.stringify(rb.out.trim()) + ' PL=' + JSON.stringify(rbLang.out.trim()) +
      ' buildOk=' + build.ok + ' msi=' + msis.length);
    console.log('   aipBrand=' + JSON.stringify(aipScan.encodingHits));
    for (const m of msiScans) {
      console.log('   msi=' + m.file + ' bytes=' + m.bytes + ' brandHits=' + JSON.stringify(m.encodingHits));
    }
    console.log('   shortcutRows=' + JSON.stringify(r.aipShortcutRows));
  }
  report.sections.B_encoding = encResults;

  // ---------- C) 自定义 CA 注入 + build ----------
  const caResults = [];
  for (const mode of ['type34', 'type3106']) {
    const tag = 'ca_' + mode;
    const aip = path.join(PROBE_DIR, tag + '.aip');
    fs.copyFileSync(SRC_AIP, aip);
    const inj = injectCustomAction(aip, mode);
    // 用 ExeOutside 产出独立 MSI（便于静态查表），并限定输出目录名唯一
    const setOut = invoke(['/edit', aip, '/SetOutputType', 'ExeOutside']);
    const schemaProbe = invoke(['/edit', aip, '/GetProperty', 'ProductName']);
    const build = buildWithRetry(aip);
    const msis = walkFiles(PROBE_DIR).filter((p) => p.toLowerCase().endsWith('.msi') && p.includes(tag));
    const r = {
      mode, injection: inj,
      setOutputType: { exit: setOut.exit, out: setOut.out.trim().slice(0, 300) },
      schemaProbe: { exit: schemaProbe.exit, value: schemaProbe.out.trim(), tail: schemaProbe.out.slice(-400) },
      buildAttempts: build.attempts,
      buildOk: build.ok,
      msiFiles: msis.map((p) => path.relative(PROBE_DIR, p).replace(/\\/g, '/')),
      msiScans: msis.map((p) => ({ file: path.relative(PROBE_DIR, p).replace(/\\/g, '/'), ...scanBrandBytes(p) }))
    };
    caResults.push(r);
    console.log('[probe-build] C mode=' + mode + ' injected=' + inj.caInjected + '/' + inj.seqInjected +
      ' setOut=' + setOut.exit + ' schemaProbe=' + schemaProbe.exit +
      ' buildOk=' + build.ok + ' msi=' + msis.length);
    console.log('   schemaProbeValue=' + JSON.stringify(schemaProbe.out.trim().slice(0, 200)));
    if (!build.ok) console.log('   buildTail=' + build.log.slice(-400).replace(/\n/g, ' | '));
  }
  report.sections.C_customAction = caResults;

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[probe-build] WROTE ' + OUT_JSON);
  console.log('[probe-build] 完成（EXIT=0）');
}

main();
