#!/usr/bin/env node
/**
 * @file probe-discovery.cjs
 * @description
 *   2.1.2 轮只读/结构探针（第一层）：探明 Advanced Installer 19.1 的
 *   编码属性、语言、Permanent 组件、FolderOperations、Shortcut 与 LaunchApp 模板。
 *
 *   所有产物只写入 installer/fix-2.1.2/_probe/（新建目录，append-only）。
 *   不改写任何既有资产；不实机安装；不联网；不调用写入型历史脚本。
 *   纯 Node child_process.execFileSync 直调编译器绝对路径（windowsHide:true）。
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
const AI_ROOT = 'C:\\Program Files (x86)\\Caphyon\\Advanced Installer 19.1';
const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const PROBE_DIR = __dirname;
const SRC_AIP = path.join(PROJECT_ROOT, 'installer', 'fix-1606', 'MOFENG-RDP-2.1.1.aip');
const OUT_JSON = path.join(PROBE_DIR, 'probe-discovery.json');

/** 调用编译器。 @param {string[]} args @returns {{exit:number,out:string}} */
function invoke(args) {
  try {
    const out = execFileSync(AI_COM, args, {
      encoding: 'utf8', timeout: 60000, maxBuffer: 32 * 1024 * 1024, windowsHide: true
    });
    return { exit: 0, out: String(out) };
  } catch (err) {
    return {
      exit: typeof err.status === 'number' ? err.status : -1,
      out: String(err.stdout || '') + String(err.stderr || '')
    };
  }
}

/** 读取 .aip 的关键结构片段。 @param {string} aipPath @returns {object} */
function summarizeAip(aipPath) {
  if (!fs.existsSync(aipPath)) return { exists: false };
  const raw = fs.readFileSync(aipPath);
  const x = raw.toString('utf8');
  return {
    exists: true,
    bytes: raw.length,
    firstBytesHex: raw.subarray(0, 8).toString('hex'),
    hasUtf8Bom: raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf,
    xmlDeclaration: (/<\?xml[^>]*\?>/.exec(x) || [])[0] || '',
    documentHead: (/<DOCUMENT[^>]*>/.exec(x) || [])[0] || '',
    productLanguage: (/<ROW Property="ProductLanguage"[^>]*\/>/.exec(x) || [])[0] || '',
    productCode: (/<ROW Property="ProductCode"[^>]*\/>/.exec(x) || [])[0] || '',
    productName: (/<ROW Property="ProductName"[^>]*\/>/.exec(x) || [])[0] || '',
    productVersion: (/<ROW Property="ProductVersion"[^>]*\/>/.exec(x) || [])[0] || '',
    dictionaryRows: x.match(/<ROW Path="[^"]*"/g) || [],
    buildRow: (/<ROW BuildKey="DefaultBuild"[^>]*\/>/.exec(x) || [])[0] || '',
    createFolderComponent: (/<COMPONENT cid="caphyon\.advinst\.msicomp\.MsiCreateFolderComponent">[\s\S]*?<\/COMPONENT>/.exec(x) || [])[0] || '',
    shortcutRows: x.match(/<ROW Shortcut="[^"]*"[^\/>]*\/>/g) || [],
    folderOperationRows: x.match(/<ROW[^>]*FolderOperation[^>]*\/>/g) || [],
    componentKeepRows: x.match(/<ROW Component="keep[^"]*"[^>]*\/>/g) || [],
    custActLaunchRows: x.match(/<ROW Action="[^"]*"[^>]*(?:Launch|launch|Run|run)[^>]*\/>/g) || []
  };
}

/** 扫描 AI 安装目录下含指定关键词的文件（限制扩展名与大小）。 */
function scanForKeyword(keyword, exts, maxBytes) {
  const hits = [];
  const stack = [AI_ROOT];
  while (stack.length) {
    const dir = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { stack.push(full); continue; }
      if (!e.isFile()) continue;
      const ext = path.extname(e.name).toLowerCase();
      if (exts.length && !exts.includes(ext)) continue;
      let size = 0;
      try { size = fs.statSync(full).size; } catch { continue; }
      if (size > maxBytes || size === 0) continue;
      let buf = null;
      try { buf = fs.readFileSync(full); } catch { continue; }
      const utf16 = buf.toString('utf16le');
      const ascii = buf.toString('latin1');
      const hu = utf16.indexOf(keyword) >= 0;
      const ha = ascii.indexOf(keyword) >= 0;
      if (hu || ha) {
        hits.push({
          file: path.relative(AI_ROOT, full).replace(/\\/g, '/'),
          bytes: size, utf16: hu, ascii: ha,
          utf16Context: hu ? utf16.slice(Math.max(0, utf16.indexOf(keyword) - 220), utf16.indexOf(keyword) + 320).replace(/[\x00-\x1f]/g, ' ') : '',
          asciiContext: ha ? ascii.slice(Math.max(0, ascii.indexOf(keyword) - 220), ascii.indexOf(keyword) + 320).replace(/[\x00-\x1f]/g, ' ') : ''
        });
      }
    }
  }
  return hits;
}

function main() {
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-PROBE-DISCOVERY-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    compiler: AI_COM,
    sourceAip: path.relative(PROJECT_ROOT, SRC_AIP).replace(/\\/g, '/'),
    sourceAipSummary: summarizeAip(SRC_AIP),
    sections: {}
  };
  console.log('[probe-discovery] 开始');

  // --- S1: LaunchApp / LaunchFile 模板线索（编译器 schema + 自带 .aip 模板） ---
  const launchHits = scanForKeyword('AI_LaunchApp', ['.aip', '.xml', '.ail', '.ini', '.txt'], 8 * 1024 * 1024);
  const launchHits2 = scanForKeyword('LaunchFile', ['.aip', '.xml', '.ail', '.ini', '.txt'], 8 * 1024 * 1024);
  report.sections.S1_launchAppTemplates = { aiLaunchAppHits: launchHits, launchFileHits: launchHits2 };
  console.log('[probe-discovery] S1 AI_LaunchApp hits=' + launchHits.length + ' LaunchFile hits=' + launchHits2.length);
  for (const h of launchHits.slice(0, 6)) console.log('   ' + h.file + ' :: ' + h.asciiContext.slice(0, 260));

  // --- S2: /newproject -lang 变体 ---
  const langs = ['en', 'zh', 'zh-CN', '2052', 'Chinese', 'Chinese (Simplified)', 'ja'];
  const langResults = [];
  for (const lang of langs) {
    const tag = lang.replace(/[^A-Za-z0-9]/g, '_');
    const aip = path.join(PROBE_DIR, 'lang_' + tag + '.aip');
    try { fs.unlinkSync(aip); } catch { /* 首次不存在 */ }
    const r = invoke(['/newproject', aip, '-type', 'professional', '-lang', lang, '-overwrite']);
    const s = summarizeAip(aip);
    langResults.push({ lang, exit: r.exit, outTail: r.exit !== 0 ? r.out.slice(-400) : '', summary: s });
    console.log('[probe-discovery] S2 lang=' + JSON.stringify(lang) + ' exit=' + r.exit +
      ' docLang=' + (/Language="([^"]*)"/.exec(s.documentHead || '') || [])[1] +
      ' pLanguage=' + (/Value="([^"]*)"/.exec(s.productLanguage || '') || [])[1] +
      ' buildLangs=' + (/Languages="([^"]*)"/.exec(s.buildRow || '') || [])[1]);
  }
  report.sections.S2_langVariants = langResults;

  // --- S3: 在 en 项目副本上探 AddLanguage / ProductLanguage / SetProductCode ---
  const base = path.join(PROBE_DIR, 'lang_en.aip');
  const c1 = path.join(PROBE_DIR, 'edits_lang.aip');
  fs.copyFileSync(base, c1);
  const s3 = {};
  s3.addLanguage = invoke(['/edit', c1, '/AddLanguage', '2052', '-buildname', 'DefaultBuild']);
  s3.setProductLanguage = invoke(['/edit', c1, '/SetProperty', 'ProductLanguage=2052']);
  s3.setProductCode = invoke(['/edit', c1, '/SetProductCode', '-langid', '2052', '-guid', '{A1B2C3D4-1111-4222-8333-444455556666}']);
  s3.after = summarizeAip(c1);
  for (const k of ['addLanguage', 'setProductLanguage', 'setProductCode']) {
    console.log('[probe-discovery] S3 ' + k + ' exit=' + s3[k].exit + ' out=' + JSON.stringify(s3[k].out.trim().slice(0, 200)));
  }
  console.log('[probe-discovery] S3 after productLanguage=' + s3.after.productLanguage);
  console.log('[probe-discovery] S3 after productCode=' + s3.after.productCode);
  console.log('[probe-discovery] S3 after dicts=' + JSON.stringify(s3.after.dictionaryRows));
  report.sections.S3_languageEdits = s3;

  // --- S4: /SetComponentAttribute -permanent（DEF-05 候选） ---
  const c2 = path.join(PROBE_DIR, 'edits_permanent.aip');
  fs.copyFileSync(SRC_AIP, c2);
  const s4 = {};
  s4.permanentKeep = invoke(['/edit', c2, '/SetComponentAttribute', '-feature_name', 'MainFeature', '-component_name', 'keep', '-permanent']);
  s4.permanentKeep1 = invoke(['/edit', c2, '/SetComponentAttribute', '-feature_name', 'MainFeature', '-component_name', 'keep_1', '-permanent']);
  const x2 = fs.readFileSync(c2, 'utf8');
  s4.keepRowsAfter = x2.match(/<ROW Component="keep[^"]*"[^>]*\/>/g) || [];
  s4.createFolderAfter = (/<COMPONENT cid="caphyon\.advinst\.msicomp\.MsiCreateFolderComponent">[\s\S]*?<\/COMPONENT>/.exec(x2) || [])[0] || '';
  console.log('[probe-discovery] S4 permanent exits=' + s4.permanentKeep.exit + ',' + s4.permanentKeep1.exit);
  console.log('[probe-discovery] S4 keepRows=' + JSON.stringify(s4.keepRowsAfter));
  console.log('[probe-discovery] S4 createFolder=' + s4.createFolderAfter.replace(/\s+/g, ' ').slice(0, 500));
  report.sections.S4_permanent = {
    permanentKeep: { exit: s4.permanentKeep.exit, out: s4.permanentKeep.out.trim().slice(0, 400) },
    permanentKeep1: { exit: s4.permanentKeep1.exit, out: s4.permanentKeep1.out.trim().slice(0, 400) },
    keepRowsAfter: s4.keepRowsAfter,
    createFolderAfter: s4.createFolderAfter
  };

  // --- S5: /SetFolderOperations 变体（DEF-05 根因） ---
  const c3 = path.join(PROBE_DIR, 'edits_folderops.aip');
  fs.copyFileSync(SRC_AIP, c3);
  const s5 = {};
  s5.plainNo = invoke(['/edit', c3, '/SetFolderOperations', 'CommonAppDataFolder\\MOFENG-RDP\\data', '-remove_folder', 'no']);
  s5.withUninstall = invoke(['/edit', c3, '/SetFolderOperations', 'CommonAppDataFolder\\MOFENG-RDP\\data', '-remove_folder', 'no', '-remove_on', 'Uninstall']);
  s5.alwaysNo = invoke(['/edit', c3, '/SetFolderOperations', 'CommonAppDataFolder\\MOFENG-RDP\\data', '-remove_folder', 'no', '-remove_operation', 'Always', '-remove_on', 'InstallAndUninstall']);
  const x3 = fs.readFileSync(c3, 'utf8');
  s5.folderOpRows = x3.match(/<ROW[^>]*FolderOperation[^>]*\/>/g) || [];
  s5.createFolderAfter = (/<COMPONENT cid="caphyon\.advinst\.msicomp\.MsiCreateFolderComponent">[\s\S]*?<\/COMPONENT>/.exec(x3) || [])[0] || '';
  for (const k of ['plainNo', 'withUninstall', 'alwaysNo']) {
    console.log('[probe-discovery] S5 ' + k + ' exit=' + s5[k].exit + ' out=' + JSON.stringify(s5[k].out.trim().slice(0, 160)));
  }
  console.log('[probe-discovery] S5 folderOpRows=' + JSON.stringify(s5.folderOpRows));
  console.log('[probe-discovery] S5 createFolder=' + s5.createFolderAfter.replace(/\s+/g, ' ').slice(0, 600));
  report.sections.S5_folderOperations = {
    plainNo: { exit: s5.plainNo.exit, out: s5.plainNo.out.trim().slice(0, 400) },
    withUninstall: { exit: s5.withUninstall.exit, out: s5.withUninstall.out.trim().slice(0, 400) },
    alwaysNo: { exit: s5.alwaysNo.exit, out: s5.alwaysNo.out.trim().slice(0, 400) },
    folderOpRows: s5.folderOpRows,
    createFolderAfter: s5.createFolderAfter
  };

  // --- S6: /NewShortcut -dir 变体（DEF-03） ---
  const c4 = path.join(PROBE_DIR, 'edits_shortcuts.aip');
  fs.copyFileSync(SRC_AIP, c4);
  const s6 = {};
  s6.programMenu = invoke(['/edit', c4, '/NewShortcut', '-name', 'PROBE-PM', '-dir', 'ProgramMenuFolder', '-target', 'APPDIR\\START-PORTABLE.bat']);
  s6.startMenu = invoke(['/edit', c4, '/NewShortcut', '-name', 'PROBE-SM', '-dir', 'StartMenuFolder', '-target', 'APPDIR\\START-PORTABLE.bat']);
  s6.shortcutDir = invoke(['/edit', c4, '/NewShortcut', '-name', 'PROBE-SD', '-dir', 'SHORTCUTDIR', '-target', 'APPDIR\\START-PORTABLE.bat']);
  s6.withArg = invoke(['/edit', c4, '/NewShortcut', '-name', 'PROBE-ARG', '-dir', 'DesktopFolder', '-target', 'APPDIR\\START-PORTABLE.bat', '-arg', '/first-run']);
  const x4 = fs.readFileSync(c4, 'utf8');
  s6.shortcutRows = x4.match(/<ROW Shortcut="[^"]*"[^\/>]*\/>/g) || [];
  s6.shortcutComponent = (/<COMPONENT cid="caphyon\.advinst\.msicomp\.MsiShortsComponent">[\s\S]*?<\/COMPONENT>/.exec(x4) || [])[0] || '';
  s6.dirRowsNew = x4.split(/\r?\n/).filter((l) => /Directory="(ProgramMenuFolder|SHORTCUTDIR|MOFENG)/.test(l)).map((l) => l.trim());
  for (const k of ['programMenu', 'startMenu', 'shortcutDir', 'withArg']) {
    console.log('[probe-discovery] S6 ' + k + ' exit=' + s6[k].exit + ' out=' + JSON.stringify(s6[k].out.trim().slice(0, 200)));
  }
  console.log('[probe-discovery] S6 shortcutRows=' + s6.shortcutRows.length + ' dirRowsNew=' + JSON.stringify(s6.dirRowsNew));
  report.sections.S6_shortcuts = {
    programMenu: { exit: s6.programMenu.exit, out: s6.programMenu.out.trim().slice(0, 400) },
    startMenu: { exit: s6.startMenu.exit, out: s6.startMenu.out.trim().slice(0, 400) },
    shortcutDir: { exit: s6.shortcutDir.exit, out: s6.shortcutDir.out.trim().slice(0, 400) },
    withArg: { exit: s6.withArg.exit, out: s6.withArg.out.trim().slice(0, 400) },
    shortcutRows: s6.shortcutRows,
    shortcutComponent: s6.shortcutComponent,
    dirRowsNew: s6.dirRowsNew
  };

  // --- S7: ExternalUi.exe 开关清单（DEF-01 静态依据） ---
  const euPath = path.join(AI_ROOT, 'stubs', 'x86', 'ExternalUi.exe');
  const eu = fs.readFileSync(euPath);
  const euUtf16 = eu.toString('utf16le');
  const euAscii = eu.toString('latin1');
  const switches = new Set();
  for (const m of euUtf16.matchAll(/\/ex[a-zA-Z]{2,24}|\/L\*[Vv]|\/l\*[vV]|\/q[nbtf]?|\/norestart|\/passive|\/quiet|\/log\b|\/x\b|\/uninstall|\/extract\b|\/deletelzma|\/forcecleanup|\/instname|\/wintime|\/debugfile/g)) switches.add(m[0]);
  for (const m of euAscii.matchAll(/\/ex[a-zA-Z]{2,24}|\/L\*[Vv]|\/l\*[vV]|\/q[nbtf]?|\/norestart|\/passive|\/quiet|\/log\b|\/x\b|\/uninstall/g)) switches.add(m[0]);
  const s7 = {
    file: path.relative(AI_ROOT, euPath).replace(/\\/g, '/'),
    bytes: eu.length,
    sha256: crypto.createHash('sha256').update(eu).digest('hex'),
    switches: [...switches].sort(),
    exelogUtf16Hits: (euUtf16.match(/\/exelog/g) || []).length,
    exelogAsciiHits: (euAscii.match(/\/exelog/g) || []).length,
    lvUtf16Hits: (euUtf16.match(/\/L\*V/gi) || []).length,
    lvAsciiHits: (euAscii.match(/\/L\*V/gi) || []).length,
    exenouiUtf16Hits: (euUtf16.match(/\/exenoui/g) || []).length,
    msilogHints: ['MsiLogFileLocation', 'LOGFILE', 'MsiEnableLog', 'AI_ENABLE_DEBUG_LOG'].map((k) => ({
      key: k, utf16Hits: (euUtf16.match(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length
    }))
  };
  console.log('[probe-discovery] S7 switches=' + JSON.stringify(s7.switches));
  console.log('[probe-discovery] S7 /exelog=' + s7.exelogUtf16Hits + ' /L*V=' + s7.lvUtf16Hits + '/' + s7.lvAsciiHits);
  report.sections.S7_externalUi = s7;

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[probe-discovery] WROTE ' + OUT_JSON);
  console.log('[probe-discovery] 完成（EXIT=0）');
}

main();
