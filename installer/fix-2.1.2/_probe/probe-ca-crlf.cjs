#!/usr/bin/env node
/**
 * @file probe-ca-crlf.cjs
 * @description
 *   DEF-06 决定性探针（CRLF-aware 重探）：验证 Advanced Installer 19.1 是否接受
 *   在 .aip 的 MsiCustActComponent / MsiInstExSeqComponent 内手工注入的
 *   CustomAction，并在 /build 生成的 MSI 中保留它。
 *
 *   背景（必须纠正的上一轮探针 bug）：
 *     - probe-build.cjs 的 injectCustomAction 用 '\n' 作 marker，而 .aip 实际为
 *       CRLF，且注入位置写在两个 COMPONENT 之间（非法 XML 结构），导致
 *       injected=false/false。该探针 3 次 build 的 EXIT=3758162020 与 CA 无关
 *       （ExeInside bootstrapper 文件锁），因此「编译器是否接受手工 CA」此前
 *       从未被真正验证过。
 *     - 本探针改为：在目标 COMPONENT 块「内部」、其 </COMPONENT> 之前，按文件
 *       实际换行符（CRLF）插入 ROW；并先用官方 /edit 把所有配置做完，最后一步
 *       才手工注入（避免 /edit 重新序列化时丢弃未知行），随后直接 /build。
 *     - 输出改用 MsiOutside（独立 MSI，不经过 EXE bootstrapper），排除文件锁干扰。
 *
 *   判定链：injected=true → /build EXIT=0 且 "Build finished successfully."
 *           → 生成的 MSI 内出现 MOFENG_INIT_RUNTIME 字符串 → 编译器接受手工 CA。
 *
 *   用途：结论写入正式 2.1.2 自检报告。即便编译器接受，出于「不得导致静默
 *   安装挂起」硬红线，正式包也不注入安装时同步执行的 CA，DEF-06 采用
 *   first-run-init.cmd + 快捷方式 + start.bat 自举的间接引导实现。
 *
 *   append-only：仅在 installer/fix-2.1.2/_probe/ 内新建文件；绝不改写既有资产。
 *   不实机安装/卸载、不联网、不调用写入型历史脚本；纯 Node execFileSync 直调。
 *
 * 用法：node installer/fix-2.1.2/_probe/probe-ca-crlf.cjs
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
const SRC_AIP = path.join(PROJECT_ROOT, 'installer', 'fix-1606', 'MOFENG-RDP-2.1.1.aip');
const PROBE_DIR = __dirname;
const AIP = path.join(PROBE_DIR, 'ca_crlf.aip');
const OUT_JSON = path.join(PROBE_DIR, 'probe-ca-crlf.json');
const BUILD_OUT_DIR = path.join(PROBE_DIR, 'ca_crlf-SetupFiles');
const CACHE_DIR = path.join(PROBE_DIR, 'ca_crlf-cache');
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1500;

const CA_NAME = 'MOFENG_INIT_RUNTIME';
const CA_ROW = '<ROW Action="' + CA_NAME + '" Type="34" Source="APPDIR" Target="&quot;[APPDIR]tools\\first-run-init.cmd&quot;"/>';
const SEQ_ROW = '<ROW Action="' + CA_NAME + '" Condition="Not Installed" Sequence="6601" Builds="DefaultBuild"/>';
const CID_CUSTACT = 'caphyon.advinst.msicomp.MsiCustActComponent';
const CID_INSTSEQ = 'caphyon.advinst.msicomp.MsiInstExSeqComponent';

/** 打印日志。 @param {string} msg */
function log(msg) { console.log('[probe-ca-crlf] ' + msg); }

/** 计算 sha256。 @param {string} p @returns {string} */
function sha256Of(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }

/** 同步等待。 @param {number} ms */
function sleepSync(ms) {
  const shared = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(shared, 0, 0, ms);
}

/**
 * 直接调用编译器。
 * @param {string[]} args
 * @returns {{exit:number,out:string}}
 */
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

/**
 * 在指定 COMPONENT 块内部、其 </COMPONENT> 之前按文件实际换行符插入一行 ROW。
 * 与上一轮探针不同：不依赖 '\n' marker，且插入点在组件「内部」而非组件之间。
 * @param {string} xml 原始 .aip 文本
 * @param {string} cid 组件 cid
 * @param {string} row 待插入的 ROW（不含缩进与换行）
 * @returns {{ok:boolean,reason:string,newline:string,xml:string}}
 */
function injectRowIntoComponent(xml, cid, row) {
  const open = '<COMPONENT cid="' + cid + '">';
  const start = xml.indexOf(open);
  if (start < 0) return { ok: false, reason: 'component-not-found', newline: '', xml };
  const close = xml.indexOf('</COMPONENT>', start);
  if (close < 0) return { ok: false, reason: 'close-tag-not-found', newline: '', xml };

  const segment = xml.slice(start, close);
  const newline = segment.includes('\r\n') ? '\r\n' : '\n';
  const tailMatch = /(\r?\n)([ \t]*)$/.exec(segment);
  const closeIndent = tailMatch ? tailMatch[2] : '  ';
  // 去掉尾部「换行 + 缩进」，补回「换行」，再插入新 ROW，最后补回 </COMPONENT> 的缩进
  const body = segment.replace(/(\r?\n)[ \t]*$/, '$1');
  const newSegment = body + '    ' + row + newline + closeIndent;
  return {
    ok: true,
    reason: 'injected',
    newline: newline === '\r\n' ? 'CRLF' : 'LF',
    xml: xml.slice(0, start) + newSegment + xml.slice(close)
  };
}

/** 递归列文件。 @param {string} dir @returns {string[]} */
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

/** 统计二进制内 ASCII 字符串出现次数。 @param {string} p @param {string} needle @returns {number} */
function countAscii(p, needle) {
  const buf = fs.readFileSync(p);
  const n = Buffer.from(needle, 'ascii');
  let hits = 0, i = -1;
  while ((i = buf.indexOf(n, i + 1)) >= 0) hits += 1;
  return hits;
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
      tail: r.out.split(/\r?\n/).slice(-16).join('\n')
    });
    if (r.exit === 0 && /Build finished successfully/i.test(r.out)) {
      return { attempts, ok: true, log: r.out };
    }
    if (i < MAX_ATTEMPTS) sleepSync(RETRY_DELAY_MS);
  }
  return { attempts, ok: false, log: attempts[attempts.length - 1].tail };
}

function main() {
  log('=== DEF-06 CRLF-aware CustomAction 决定性探针开始 ===');
  log('发布口径: 内测 / 演示版，未达正式生产发布门槛');
  log('水印: 供参考 · 不替代人工放行 / 确认');

  if (!fs.existsSync(AI_COM)) throw new Error('未找到 AdvancedInstaller.com: ' + AI_COM);
  if (!fs.existsSync(SRC_AIP)) throw new Error('未找到源 .aip: ' + SRC_AIP);

  const report = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-PROBE-CA-CRLF-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    compiler: AI_COM,
    sourceAip: 'installer/fix-1606/MOFENG-RDP-2.1.1.aip',
    purpose: 'CRLF-aware 重探：编译器是否接受手工注入的 CustomAction 并在 MSI 中保留',
    correctionOfPriorProbe: {
      priorBug1: 'probe-build.cjs 用 \'\\n\' 作 marker，但 .aip 为 CRLF → xml.includes(marker) 恒 false',
      priorBug2: '注入位置写在两个 COMPONENT 之间（非法 XML 结构），即使匹配成功也不合法',
      priorMisattribution: '该探针 3 次 EXIT=3758162020 是 ExeInside bootstrapper 文件锁，与 CA 无关；CA 从未真正注入',
      thisProbe: '在目标 COMPONENT 内部按实际换行符插入；所有官方 /edit 先做完，最后注入后直接 /build；输出 MsiOutside 排除文件锁'
    },
    caRow: CA_ROW,
    seqRow: SEQ_ROW
  };

  // 1) 复制源 .aip 到探针专用文件（append-only 的新文件）
  fs.copyFileSync(SRC_AIP, AIP);
  report.sourceAipSha256 = sha256Of(SRC_AIP);
  report.sourceAipNewline = fs.readFileSync(SRC_AIP, 'utf8').includes('\r\n') ? 'CRLF' : 'LF';

  // 1b) 源 .aip 内 data-template/*.keep 是相对 .aip 目录的路径（SourcePath），
  //     复制到 _probe/ 后需在 _probe/data-template/ 下补齐这两个占位文件，
  //     否则 /build 报「Resources referred by the project are missing」（EXIT=3758162020），
  //     这与 CA 无关。此处只在 _probe 内新建文件，append-only，不碰原 data-template。
  const srcTemplate = path.join(PROJECT_ROOT, 'installer', 'fix-1606', 'data-template');
  const dstTemplate = path.join(PROBE_DIR, 'data-template');
  for (const name of ['data', 'log']) {
    const d = path.join(dstTemplate, name);
    fs.mkdirSync(d, { recursive: true });
    const srcKeep = path.join(srcTemplate, name, '.keep');
    const dstKeep = path.join(d, '.keep');
    const content = fs.existsSync(srcKeep)
      ? fs.readFileSync(srcKeep)
      : Buffer.from('MOFENG-RDP ' + name + ' directory placeholder (kept on uninstall)\n', 'utf8');
    fs.writeFileSync(dstKeep, content);
  }
  report.resourceShim = {
    reason: '源 .aip 的 SourcePath 为相对路径；复制到 _probe/ 后需补齐 data-template/*.keep，排除资源缺失对 CA 判定的干扰',
    files: ['_probe/data-template/data/.keep', '_probe/data-template/log/.keep'],
    note: '上一轮 probe-ca-crlf 首跑的 EXIT=3758162020 原文即「Resources referred by the project are missing: ...\\_probe\\data-template\\...\\.keep」，证实与 CA 无关'
  };

  // 2) 先把官方 /edit 全部做完（MsiOutside + 版本），再手工注入
  const edits = [
    { label: '/SetVersion 2.1.2', args: ['/SetVersion', '2.1.2'] },
    { label: '/SetOutputType MsiOutside', args: ['/SetOutputType', 'MsiOutside'] },
    { label: '/SetPackageType x64', args: ['/SetPackageType', 'x64'] }
  ];
  report.edits = [];
  for (const e of edits) {
    const r = invoke(['/edit', AIP].concat(e.args));
    report.edits.push({ label: e.label, args: e.args, exit: r.exit, out: r.out.trim().slice(0, 300) });
    log('  [edit] ' + e.label + ' EXIT=' + r.exit);
  }

  // 3) CRLF-aware 注入 CA 定义 + InstallExecuteSequence
  let xml = fs.readFileSync(AIP, 'utf8');
  const injCa = injectRowIntoComponent(xml, CID_CUSTACT, CA_ROW);
  xml = injCa.xml;
  const injSeq = injectRowIntoComponent(xml, CID_INSTSEQ, SEQ_ROW);
  xml = injSeq.xml;
  fs.writeFileSync(AIP, xml, 'utf8');
  report.injection = {
    ca: { ok: injCa.ok, reason: injCa.reason, newline: injCa.newline },
    seq: { ok: injSeq.ok, reason: injSeq.reason, newline: injSeq.newline },
    aipContainsCaAfterInjection: xml.includes(CA_NAME),
    caRowHitAfterInjection: (xml.match(new RegExp(CA_NAME, 'g')) || []).length
  };
  log('注入: ca=' + injCa.ok + '(' + injCa.newline + ') seq=' + injSeq.ok +
    '(' + injSeq.newline + ') aipCaHits=' + report.injection.caRowHitAfterInjection);

  // 记录注入后的组件片段（供人工核验结构合法性）
  const caBlock = /<COMPONENT cid="caphyon\.advinst\.msicomp\.MsiCustActComponent">[\s\S]*?<\/COMPONENT>/.exec(xml);
  const seqBlock = /<COMPONENT cid="caphyon\.advinst\.msicomp\.MsiInstExSeqComponent">[\s\S]*?<\/COMPONENT>/.exec(xml);
  report.injection.caBlockTail = caBlock ? caBlock[0].split(/\r?\n/).slice(-4).join('\n') : '(none)';
  report.injection.seqBlockTail = seqBlock ? seqBlock[0].split(/\r?\n/).slice(-4).join('\n') : '(none)';

  // 4) 幂等清理本探针自己的输出目录，然后 /build
  fs.rmSync(BUILD_OUT_DIR, { recursive: true, force: true });
  fs.rmSync(CACHE_DIR, { recursive: true, force: true });
  const build = buildWithRetry(AIP);
  report.build = {
    ok: build.ok,
    attempts: build.attempts,
    keyLines: build.log.split(/\r?\n/)
      .filter((l) => /Creating MSI|Creating CAB|Build finished|error|Failed|localize|CustomAction/i.test(l))
      .map((l) => l.trim())
  };
  log('/build ok=' + build.ok + ' attempts=' + build.attempts.map((a) => a.exit).join(','));

  // 5) 检查生成的 MSI 内是否真的保留了 CA 名（_StringPool 内为 codepage ANSI 字节，ASCII 可搜）
  const msiFiles = walkFiles(BUILD_OUT_DIR).filter((p) => /\.msi$/i.test(p));
  report.producedMsi = msiFiles.map((p) => ({
    file: path.relative(PROBE_DIR, p).replace(/\\/g, '/'),
    bytes: fs.statSync(p).size,
    sha256: sha256Of(p),
    caNameHits: countAscii(p, CA_NAME),
    firstRunCmdHits: countAscii(p, 'first-run-init.cmd')
  }));
  for (const m of report.producedMsi) {
    log('MSI ' + m.file + ' bytes=' + m.bytes + ' caNameHits=' + m.caNameHits +
      ' firstRunCmdHits=' + m.firstRunCmdHits);
  }

  // 6) build 之后 .aip 里 CA 是否还在（编译器是否重新序列化时丢弃）
  const xmlAfter = fs.readFileSync(AIP, 'utf8');
  report.injection.aipContainsCaAfterBuild = xmlAfter.includes(CA_NAME);
  report.injection.caRowHitAfterBuild = (xmlAfter.match(new RegExp(CA_NAME, 'g')) || []).length;

  // 7) 结论推导（纯逻辑，不夸大）
  const acceptedByCompiler = !!(report.injection.ca.ok && report.injection.seq.ok &&
    build.ok && report.producedMsi.some((m) => m.caNameHits > 0));
  const droppedOnLoad = !!(report.injection.ca.ok && build.ok &&
    !report.injection.aipContainsCaAfterBuild);
  report.conclusion = {
    injectedSuccessfully: report.injection.ca.ok && report.injection.seq.ok,
    buildSucceeded: build.ok,
    caNamePresentInMsi: report.producedMsi.some((m) => m.caNameHits > 0),
    acceptedByCompiler,
    droppedOnLoad,
    verdict: acceptedByCompiler
      ? 'ACCEPTED: Advanced Installer 19.1 接受在 .aip 内手工注入的 CustomAction，且 /build 生成的 MSI 保留该 CA'
      : (droppedOnLoad
        ? 'DROPPED: 编译器加载 .aip 时丢弃了未知 CA 行（未进入 MSI）'
        : 'REJECTED_OR_BUILD_FAILED: 手工 CA 注入未被接受或 /build 失败，详见 attempts'),
    decisionForRealBuild: '无论本探针结论如何，正式 2.1.2 不注入安装时同步执行的 CustomAction —— 依据「不得导致静默安装挂起」硬红线（同步 CA 运行外部 PowerShell/CMD 会在 msiexec /qn 上下文中阻塞安装，且本轮不做实机安装无法验证）；DEF-06 采用 first-run-init.cmd + 快捷方式 + start.bat 自举的间接引导，实机行为交 QA 回归核销',
    note: '本探针仅验证编译器对 CA schema 的接受度，不代表该 CA 在实机静默安装中不会挂起；两者是不同层面的判断'
  };
  log('CONCLUSION ' + report.conclusion.verdict);

  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2) + '\n', 'utf8');
  log('WROTE ' + OUT_JSON);
  log('=== 探针完成（EXIT=0）===');
}

main();
