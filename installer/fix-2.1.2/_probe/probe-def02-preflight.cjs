#!/usr/bin/env node
/**
 * @file probe-def02-preflight.cjs
 * @description
 *   2.1.2 正式构建前的最后一道决定性探针：确定 DEF-02（中文产品名）的
 *   最低风险修复路径，并验证 -lang zh + ExeInside 能否真实产出 EXE。
 *
 *   三个独立实验（全部只在 installer/fix-2.1.2/_probe/ 内新建文件，append-only）：
 *     P1  -lang en + /SetProperty ProductLanguage=2052 + MsiOutside
 *          -> 检验「仅改 ProductLanguage」是否足以把 MSI 字符串池 codepage
 *             从 1252 翻到 936（若是，则 DEF-02 可用一条官方命令在已验证的
 *             en 配置上修复，无需切换整包语言，风险最低）。
 *     P2  -lang zh + /SetProperty ProductLanguage=2052 + MsiOutside
 *          -> 复核第二层探针 enc_zh.msi 的 codepage=936 结论。
 *     P3  -lang zh + ProductLanguage=2052 + ExeInside + UACExecutionLevel=2
 *          -> 检验中文语言 + 单文件 EXE bootstrapper 能否真实 /build 成功
 *             （EXIT=0 且 "Build finished successfully."，产出真实 PE）。
 *
 *   MSI codepage 判定：纯字节扫描中文品牌「魔程化解」的 GBK 字节
 *   c4 a7 b3 cc bb af bd e2 与退化串 DEL×4 (7f 7f 7f 7f)。
 *   第二层探针 probe-msi.cjs 已证明：codepage 936 <-> GBK 命中>0，
 *   codepage 1252 <-> 仅 DEL×4 命中。此处用同一判据做快速决策。
 *
 *   绝不改写既有资产；绝不实机安装/卸载；不联网；不调用写入型历史脚本。
 *   纯 Node child_process.execFileSync 直调编译器绝对路径（windowsHide:true）。
 *   对已知偶发 bootstrapper 文件锁做最多 3 次有限重试，逐次记录原文。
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
const OUT_JSON = path.join(PROBE_DIR, 'probe-def02-preflight.json');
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

/** 有限重试 build（不换路径、不换命令、不绕过）。 @returns {{attempts:object[],ok:boolean,log:string}} */
function buildWithRetry(aipPath) {
  const attempts = [];
  for (let i = 1; i <= MAX_ATTEMPTS; i += 1) {
    const r = invoke(['/build', aipPath]);
    attempts.push({
      attempt: i,
      exit: r.exit,
      hasSuccessPhrase: /Build finished successfully/i.test(r.out),
      tail: r.out.split(/\r?\n/).slice(-14).join('\n')
    });
    if (r.exit === 0 && /Build finished successfully/i.test(r.out)) {
      return { attempts, ok: true, log: r.out };
    }
    if (i < MAX_ATTEMPTS) sleepSync(RETRY_DELAY_MS);
  }
  return { attempts, ok: false, log: attempts[attempts.length - 1].tail };
}

/**
 * 扫描二进制内中文品牌的编码命中。
 * @param {string} filePath
 * @returns {{bytes:number,sha256:string,gbk:number,del4:number,utf8:number,utf16le:number}}
 */
function scanBrand(filePath) {
  const buf = fs.readFileSync(filePath);
  const count = (needle) => {
    let n = 0, i = -1;
    while ((i = buf.indexOf(needle, i + 1)) >= 0) n += 1;
    return n;
  };
  return {
    bytes: buf.length,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    gbk: count(Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2])),
    del4: count(Buffer.from([0x7f, 0x7f, 0x7f, 0x7f])),
    utf8: count(Buffer.from(BRAND, 'utf8')),
    utf16le: count(Buffer.from(BRAND, 'utf16le'))
  };
}

/** 精确 XML 编辑：注入 UACExecutionLevel="2"（与正式脚本同一机制）。 */
function injectUac(aipPath) {
  const xml = fs.readFileSync(aipPath, 'utf8');
  const rows = xml.match(/<ROW BuildKey="DefaultBuild"[^>]*\/>/g) || [];
  if (rows.length !== 1) return { injected: false, matches: rows.length, before: '', after: '' };
  const before = rows[0];
  const cleaned = before.replace(/\s+UACExecutionLevel="[^"]*"/g, '');
  const after = cleaned.replace(/\/>$/, ' UACExecutionLevel="2"/>');
  if (after === cleaned) return { injected: false, matches: 1, before, after };
  fs.writeFileSync(aipPath, xml.replace(before, after), 'utf8');
  return { injected: true, matches: 1, before, after };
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

/**
 * 构造最小项目并 build。
 * @param {object} cfg {tag, lang, outputType, uac}
 * @returns {object}
 */
function runCase(cfg) {
  const aip = path.join(PROBE_DIR, cfg.tag + '.aip');
  const tiny = path.join(PROBE_DIR, cfg.tag + '_payload.txt');
  fs.writeFileSync(tiny, 'MOFENG-RDP DEF-02 preflight payload (' + cfg.tag + ')\n', 'utf8');

  const cmds = [];
  const np = invoke(['/newproject', aip, '-type', 'professional', '-lang', cfg.lang, '-overwrite']);
  cmds.push({ label: '/newproject -lang ' + cfg.lang, exit: np.exit });

  const edits = [
    { label: 'ProductName', args: ['/SetProperty', 'ProductName=' + BRAND] },
    { label: 'SetVersion 2.1.2', args: ['/SetVersion', '2.1.2'] },
    { label: 'ProductLanguage 2052', args: ['/SetProperty', 'ProductLanguage=2052'] },
    { label: 'AddFile', args: ['/AddFile', 'APPDIR', tiny] },
    { label: 'NewShortcut (中文名)', args: ['/NewShortcut', '-name', BRAND, '-dir', 'DesktopFolder', '-target', 'APPDIR\\' + path.basename(tiny)] },
    { label: 'SetOutputType ' + cfg.outputType, args: ['/SetOutputType', cfg.outputType] },
    { label: 'SetPackageType x64', args: ['/SetPackageType', 'x64'] }
  ];
  for (const e of edits) {
    const r = invoke(['/edit', aip].concat(e.args));
    cmds.push({ label: e.label, args: e.args, exit: r.exit, out: r.out.trim().slice(0, 200) });
  }

  const rbName = invoke(['/edit', aip, '/GetProperty', 'ProductName']);
  const rbLang = invoke(['/edit', aip, '/GetProperty', 'ProductLanguage']);

  let uac = { injected: false, matches: 0, before: '', after: '' };
  if (cfg.uac) uac = injectUac(aip);

  const aipXml = fs.readFileSync(aip, 'utf8');
  const docHead = (/<DOCUMENT[^>]*>/.exec(aipXml) || [])[0] || '';
  const productLanguageRow = (/<ROW Property="ProductLanguage"[^>]*\/>/.exec(aipXml) || [])[0] || '';
  const productCodeRow = (/<ROW Property="ProductCode"[^>]*\/>/.exec(aipXml) || [])[0] || '';
  const buildRow = (/<ROW BuildKey="DefaultBuild"[^>]*\/>/.exec(aipXml) || [])[0] || '';
  const dictionaries = aipXml.match(/<ROW Path="[^"]*"/g) || [];
  const shortcutRows = aipXml.match(/<ROW Shortcut="[^"]*"[^\/>]*\/>/g) || [];
  const aipScan = scanBrand(aip);

  // 清理本 case 自己上一轮的输出目录，保证幂等
  const outDir = path.join(PROBE_DIR, cfg.tag + '-SetupFiles');
  const cacheDir = path.join(PROBE_DIR, cfg.tag + '-cache');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(cacheDir, { recursive: true, force: true });

  const build = buildWithRetry(aip);

  const produced = walkFiles(outDir).map((p) => ({
    file: path.relative(PROBE_DIR, p).replace(/\\/g, '/'),
    bytes: fs.statSync(p).size,
    scan: /\.msi$/i.test(p) ? scanBrand(p) : null,
    peHeader2: /\.exe$/i.test(p) ? fs.readFileSync(p).subarray(0, 2).toString('latin1') : null
  }));

  return {
    tag: cfg.tag,
    lang: cfg.lang,
    outputType: cfg.outputType,
    uacRequested: !!cfg.uac,
    cmds,
    readback: {
      productName: { exit: rbName.exit, value: rbName.out.trim() },
      productLanguage: { exit: rbLang.exit, value: rbLang.out.trim() }
    },
    aip: {
      docHead, productLanguageRow, productCodeRow, buildRow, dictionaries, shortcutRows,
      brandScan: aipScan
    },
    uac,
    build: { ok: build.ok, attempts: build.attempts, keyLines: build.log.split(/\r?\n/).filter((l) => /Creating EXE|Build finished|error|Failed|localize/i.test(l)).map((l) => l.trim()) },
    produced
  };
}

function main() {
  fs.mkdirSync(PROBE_DIR, { recursive: true });
  const report = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-PROBE-DEF02-PREFLIGHT-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    compiler: AI_COM,
    purpose: '确定 DEF-02 最低风险修复路径；验证 -lang zh + ExeInside 真实构建可行性',
    cases: {}
  };

  const cases = [
    { tag: 'pre_p1_en_pl2052', lang: 'en', outputType: 'MsiOutside', uac: false },
    { tag: 'pre_p2_zh_pl2052', lang: 'zh', outputType: 'MsiOutside', uac: false },
    { tag: 'pre_p3_zh_exe', lang: 'zh', outputType: 'ExeInside', uac: true }
  ];

  for (const cfg of cases) {
    const r = runCase(cfg);
    report.cases[cfg.tag] = r;
    const msi = r.produced.find((p) => /\.msi$/i.test(p.file));
    const exe = r.produced.find((p) => /\.exe$/i.test(p.file));
    console.log('[preflight] ' + cfg.tag +
      ' newproject=' + r.cmds[0].exit +
      ' editsFail=' + r.cmds.filter((c) => c.exit !== 0).length +
      ' PL=' + r.readback.productLanguage.value +
      ' buildOk=' + r.build.ok +
      ' attempts=' + r.build.attempts.map((a) => a.exit).join(',') +
      (msi ? ' msiGBK=' + msi.scan.gbk + ' msiDEL4=' + msi.scan.del4 : '') +
      (exe ? ' exe=' + exe.bytes + 'B peHead=' + exe.peHeader2 : ''));
    console.log('   docLang=' + (/Language="([^"]*)"/.exec(r.aip.docHead) || [])[1] +
      ' productLanguageRow=' + r.aip.productLanguageRow +
      ' buildRow=' + r.aip.buildRow.replace(/\s+/g, ' ').slice(0, 240));
    if (!r.build.ok) console.log('   lastTail=' + r.build.attempts[r.build.attempts.length - 1].tail.replace(/\n/g, ' | ').slice(-500));
  }

  // 结论推导（纯逻辑，不夸大）
  const p1 = report.cases.pre_p1_en_pl2052;
  const p2 = report.cases.pre_p2_zh_pl2052;
  const p3 = report.cases.pre_p3_zh_exe;
  const p1Msi = p1.produced.find((p) => /\.msi$/i.test(p.file));
  const p2Msi = p2.produced.find((p) => /\.msi$/i.test(p.file));
  const p3Exe = p3.produced.find((p) => /\.exe$/i.test(p.file));
  report.conclusion = {
    p1EnProductLanguage2052Gives936: !!(p1Msi && p1Msi.scan.gbk > 0),
    p2ZhGives936: !!(p2Msi && p2Msi.scan.gbk > 0),
    p3ZhExeInsideBuildsRealExe: !!(p3.build.ok && p3Exe && p3Exe.peHeader2 === 'MZ'),
    recommendedStrategy: (p1Msi && p1Msi.scan.gbk > 0)
      ? 'A: 保持 -lang en（沿用 2.1.1 已验证配置），仅追加 /SetProperty ProductLanguage=2052 修复 DEF-02 —— 风险最低'
      : (p3.build.ok && p3Exe && p3Exe.peHeader2 === 'MZ')
        ? 'B: 采用 -lang zh + ProductLanguage=2052 全量中文项目（已验证 ExeInside 真实构建成功）'
        : 'C: 两者均不可用，DEF-02 判定为「未修 + 如实原因」，绝不硬改、绝不伪造',
    note: 'codepage 判据为 GBK 品牌字节命中；最终 ARP DisplayName 实机呈现仍须 QA 回归核销'
  };
  console.log('[preflight] conclusion=' + JSON.stringify(report.conclusion));

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log('[preflight] WROTE ' + OUT_JSON);
  console.log('[preflight] 完成（EXIT=0）');
}

main();
