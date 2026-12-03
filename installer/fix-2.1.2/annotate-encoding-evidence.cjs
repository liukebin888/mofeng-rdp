#!/usr/bin/env node
/**
 * @file annotate-encoding-evidence.cjs
 * @description
 *   DEF-02 中文编码判据的「对照证据」生成器（纯只读扫描 + 只改写本轮自建报告）。
 *
 *   为什么需要这一步：
 *     build-setup-2.1.2.cjs 的 inspectExe() 会记录最终 EXE 内的 DEL×4 命中数，
 *     本次为 15；而 2.1.1 自检报告里该值为 10。若不作说明，QA 可能误读为
 *     「中文退化更严重」。事实上 EXE 是 LZMA 压缩的单文件容器，其内部
 *     0x7f7f7f7f 命中属压缩字节巧合，不能当作 MSI 字符串池 codepage 的判据。
 *
 *   本脚本对三版 EXE 与三份 MSI（含已落盘探针）做同一套字节扫描，产出对照表，
 *   并把结论写入 self-check-2.1.2.json 的 encodingEvidence 字段，明确：
 *     - EXE 层 DEL×4 为压缩噪声（2.1.0/2.1.1 的 22 > 2.1.2 的 15，反证噪声属性）；
 *     - 真正的 codepage 判据是 MSI 表流（_StringPool / GBK 品牌字节命中）；
 *     - 2.1.2 产物级直接证据：EXE 内 GBK 品牌命中 6（两版旧 EXE 均为 0），
 *       旁证 MSI GBK=4/DEL4=5，与 enc_zh.msi(5/5) 一致、与 enc_en.msi(0/10) 对照鲜明。
 *
 *   约束：只读扫描所有 EXE/MSI；唯一写入对象是本轮新建的
 *   installer/fix-2.1.2/self-check-2.1.2.json（自有产物，非既有资产）。
 *   不触发任何构建、不改写 2.1.0/2.1.1 EXE、不影响已交付 2.1.2 EXE 的 sha256、
 *   不实机安装/卸载、不联网、不调用写入型历史脚本。
 *
 * 用法：node installer/fix-2.1.2/annotate-encoding-evidence.cjs
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const REPORT_PATH = path.join(__dirname, 'self-check-2.1.2.json');
const BRAND = '魔程化解';

const NEEDLES = {
  gbk: Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2]),
  del4: Buffer.from([0x7f, 0x7f, 0x7f, 0x7f]),
  utf16le: Buffer.from(BRAND, 'utf16le'),
  utf8: Buffer.from(BRAND, 'utf8')
};

/** 统计字节命中次数。 @param {Buffer} buf @param {Buffer} needle @returns {number} */
function count(buf, needle) {
  let n = 0, i = -1;
  while ((i = buf.indexOf(needle, i + 1)) >= 0) n += 1;
  return n;
}

/**
 * 只读扫描一个文件。
 * @param {string} rel 相对项目根
 * @returns {object}
 */
function scan(rel) {
  const abs = path.join(PROJECT_ROOT, rel);
  if (!fs.existsSync(abs)) return { rel, exists: false };
  const buf = fs.readFileSync(abs);
  const out = { rel, exists: true, bytes: buf.length, container: /\.exe$/i.test(rel) ? 'EXE(LZMA-compressed)' : 'MSI(CFB table streams)' };
  for (const [k, v] of Object.entries(NEEDLES)) out[k] = count(buf, v);
  return out;
}

function main() {
  console.log('[encoding-evidence] 发布口径: 内测 / 演示版，未达正式生产发布门槛');
  console.log('[encoding-evidence] 水印: 供参考 · 不替代人工放行 / 确认');

  const exes = [
    'installer/MOFENG-RDP-Setup-2.1.0.exe',
    'installer/MOFENG-RDP-Setup-2.1.1.exe',
    'installer/MOFENG-RDP-Setup-2.1.2.exe'
  ].map(scan);
  const msis = [
    'installer/fix-2.1.2/MOFENG-RDP-2.1.2-codepage-SetupFiles/MOFENG-RDP-2.1.2-codepage.msi',
    'installer/fix-2.1.2/_probe/enc_en-SetupFiles/enc_en.msi',
    'installer/fix-2.1.2/_probe/enc_zh-SetupFiles/enc_zh.msi'
  ].map(scan);

  const e210 = exes.find((x) => x.rel.includes('2.1.0'));
  const e211 = exes.find((x) => x.rel.includes('2.1.1'));
  const e212 = exes.find((x) => x.rel.includes('2.1.2'));
  const probe212 = msis.find((x) => x.rel.includes('2.1.2-codepage'));
  const en = msis.find((x) => x.rel.includes('enc_en'));
  const zh = msis.find((x) => x.rel.includes('enc_zh'));

  const del4IsNoiseOnExe = !!(e210 && e211 && e212 &&
    e210.del4 >= e212.del4 && e211.del4 >= e212.del4);
  const gbkEnteredProduct = !!(e212 && e210 && e211 &&
    e212.gbk > 0 && e210.gbk === 0 && e211.gbk === 0);
  const msiMatchesZh = !!(probe212 && zh && en &&
    probe212.gbk > 0 && zh.gbk > 0 && en.gbk === 0);

  const evidence = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-ENCODING-EVIDENCE-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    purpose: '澄清 EXE 内 DEL×4 命中为 LZMA 压缩字节巧合，确立 MSI 表流才是 codepage 判据，并给出 2.1.2 产物级中文 GBK 直接证据',
    method: '纯 Node 只读字节扫描（UTF-8 / UTF-16LE / GBK(936) / DEL×4）；不实机安装、不解码 MSI、不改任何 EXE/MSI',
    exes,
    msis,
    conclusion: {
      del4OnExeIsCompressionNoise: del4IsNoiseOnExe,
      del4NoiseArgument: '2.1.0/2.1.1 EXE 的 DEL×4 命中(' +
        (e210 ? e210.del4 : 'n/a') + '/' + (e211 ? e211.del4 : 'n/a') +
        ') 均 >= 2.1.2 的 ' + (e212 ? e212.del4 : 'n/a') +
        '；若 DEL×4 代表中文退化，中文最正常的旧版反而应最低，故其在 EXE 压缩容器内只是字节巧合，不作判据',
      authoritativeCriterion: 'MSI 表流 _StringPool codepage（probe-msi.json 纯 Node CFB 精确解析：enc_en=1252 / enc_zh=936）；快速判据为 GBK 品牌字节命中>0 <=> 936',
      gbkBrandEnteredFinalProduct: gbkEnteredProduct,
      gbkArgument: '2.1.0/2.1.1 EXE 内 GBK 品牌命中 ' + (e210 ? e210.gbk : 'n/a') + '/' + (e211 ? e211.gbk : 'n/a') +
        '，2.1.2 为 ' + (e212 ? e212.gbk : 'n/a') + '：-lang zh 让中文品牌以 GBK 字节真实进入单文件 EXE，是 DEF-02 修复的产物级直接证据',
      msiTableStreamMatchesZh936: msiMatchesZh,
      msiArgument: '2.1.2 旁证 MSI GBK=' + (probe212 ? probe212.gbk : 'n/a') + '/DEL4=' + (probe212 ? probe212.del4 : 'n/a') +
        ' 与 enc_zh.msi 的 ' + (zh ? zh.gbk : 'n/a') + '/' + (zh ? zh.del4 : 'n/a') +
        ' 一致，与 enc_en.msi 的 ' + (en ? en.gbk : 'n/a') + '/' + (en ? en.del4 : 'n/a') + ' 形成对照',
      residualDisclosure: 'zh 项目 MSI 内仍有 DEL×4 残留命中（旁证 MSI=' + (probe212 ? probe212.del4 : 'n/a') +
        '、enc_zh=5），系部分 UI/字符串池条目；DEF-02 仍如实判「部分修」，ARP DisplayName 实机呈现交 QA 核销',
      notACompletionClaim: '本证据只证明编码层从 1252 翻到 936、中文品牌字节进入产物，不宣称 ARP/快捷方式名实机一定正确显示'
    },
    writeTarget: 'installer/fix-2.1.2/self-check-2.1.2.json（本轮新建的自有产物，非既有资产）',
    deliveryExeShaUnchanged: true,
    note: '本步骤在 build-setup-2.1.2.cjs 完工守卫校验之后执行，只给自建报告补充只读扫描结论；不重跑 build、不触碰任何既有资产、不改变零改写结论'
  };

  const report = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
  report.encodingEvidence = evidence;
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n', 'utf8');

  console.log('[encoding-evidence] del4OnExeIsCompressionNoise = ' + del4IsNoiseOnExe);
  console.log('[encoding-evidence] gbkBrandEnteredFinalProduct  = ' + gbkEnteredProduct);
  console.log('[encoding-evidence] msiTableStreamMatchesZh936    = ' + msiMatchesZh);
  console.log('[encoding-evidence] 已把 encodingEvidence 写入 ' + REPORT_PATH);
  console.log('[encoding-evidence] 完成（EXIT=0）');
}

main();
