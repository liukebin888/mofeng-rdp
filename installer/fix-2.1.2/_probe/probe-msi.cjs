#!/usr/bin/env node
/**
 * @file probe-msi.cjs
 * @description
 *   纯 Node 只读解析 MSI（OLE2 / Compound File Binary）二进制：
 *     - 读取 CFB 头、FAT / MiniFAT / DIFAT、目录项与流；
 *     - 解码 MSI 压缩流名，定位 _StringPool / Property / Shortcut /
 *       CustomAction / RemoveFolder / Component / InstallExecuteSequence 等表；
 *     - 输出 _StringPool 的 codepage（4 字节）与各表内中文品牌的实际字节编码。
 *
 *   用途：为 DEF-02（ARP DisplayName / Shortcut 名变 4 个 DEL 控制字符）、
 *   DEF-03（Shortcut 表实际行数）、DEF-05（RemoveFolder / Permanent）、
 *   DEF-06（CustomAction 表）提供编译产物层的静态字节证据。
 *
 *   本脚本只做文件读取与内存解析，零写入（除结果 JSON）、零实机安装、
 *   零 COM、零 PowerShell、零联网。不调用任何写入型历史脚本。
 *
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROBE_DIR = __dirname;
const OUT_JSON = path.join(PROBE_DIR, 'probe-msi.json');
const BRAND = '魔程化解';
const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;

/** MSI 压缩流名使用的 64 字符字母表。 */
const MSI_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz._';

/**
 * 解码 MSI 压缩流名。
 * 0x3800..0x47FF 段：每 16 位打包两个 64 字符字母表索引（idx1<<6|idx2）；
 * 0x4800..0x483F 段：单字符；0x4840 为压缩流名前缀标记。
 * @param {string} raw UTF-16LE 目录项名前 64 字节解出的字符串
 * @returns {string}
 */
function decodeMsiStreamName(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw.charCodeAt(i);
    if (c === 0x4840) { out += '[T]'; continue; }
    if (c >= 0x3800 && c <= 0x47ff) {
      const v = c - 0x3800;
      // 实测：低 6 位为前一字符、高 6 位为后一字符（_Columns 编码为 C_lomusn）
      out += MSI_ALPHABET[v & 0x3f] + MSI_ALPHABET[(v >> 6) & 0x3f];
      continue;
    }
    if (c >= 0x4800 && c <= 0x483f) {
      out += MSI_ALPHABET[c - 0x4800];
      continue;
    }
    if (c >= 0x20 && c <= 0x7e) out += raw[i];
    else if (c === 0x0005) out += '_';
    else out += '\\u' + c.toString(16).padStart(4, '0');
  }
  return out;
}

/** 扫描 Buffer 内品牌名的各编码命中。 @param {Buffer} b @returns {object} */
function scanBrand(b) {
  const encodings = {
    utf8: Buffer.from(BRAND, 'utf8'),
    utf16le: Buffer.from(BRAND, 'utf16le'),
    gbk: Buffer.from([0xc4, 0xa7, 0xb3, 0xcc, 0xbb, 0xaf, 0xbd, 0xe2]),
    del4: Buffer.from([0x7f, 0x7f, 0x7f, 0x7f]),
    q4: Buffer.from([0x3f, 0x3f, 0x3f, 0x3f])
  };
  const hits = {};
  for (const [k, v] of Object.entries(encodings)) {
    let n = 0, i = -1;
    while ((i = b.indexOf(v, i + 1)) >= 0) n += 1;
    hits[k] = { hex: v.toString('hex'), hits: n };
  }
  return hits;
}

/**
 * 解析 CFB 文件。 @param {string} filePath @returns {object}
 */
function parseCfb(filePath) {
  const buf = fs.readFileSync(filePath);
  const header = {
    signature: buf.subarray(0, 8).toString('hex'),
    minorVersion: buf.readUInt16LE(24),
    majorVersion: buf.readUInt16LE(26),
    byteOrder: buf.readUInt16LE(28).toString(16),
    sectorShift: buf.readUInt16LE(30),
    miniSectorShift: buf.readUInt16LE(32),
    numDirSectors: buf.readUInt32LE(40),
    numFatSectors: buf.readUInt32LE(44),
    firstDirSector: buf.readUInt32LE(48),
    miniCutoff: buf.readUInt32LE(56),
    firstMiniFatSector: buf.readUInt32LE(60),
    numMiniFatSectors: buf.readUInt32LE(64),
    firstDifatSector: buf.readUInt32LE(68),
    numDifatSectors: buf.readUInt32LE(72)
  };
  const sectorSize = 1 << header.sectorShift;
  const miniSectorSize = 1 << header.miniSectorShift;
  const sectorOffset = (s) => (s + 1) * sectorSize;

  // DIFAT：头内 109 项 + DIFAT 扇区链
  const difat = [];
  for (let i = 0; i < 109; i += 1) {
    const v = buf.readUInt32LE(76 + i * 4);
    if (v !== FREESECT) difat.push(v);
  }
  let ds = header.firstDifatSector;
  for (let k = 0; k < header.numDifatSectors && ds !== ENDOFCHAIN && ds !== FREESECT; k += 1) {
    const off = sectorOffset(ds);
    for (let i = 0; i < sectorSize / 4 - 1; i += 1) {
      const v = buf.readUInt32LE(off + i * 4);
      if (v !== FREESECT) difat.push(v);
    }
    ds = buf.readUInt32LE(off + sectorSize - 4);
  }

  // FAT
  const fat = [];
  for (const s of difat) {
    const off = sectorOffset(s);
    if (off + sectorSize > buf.length) break;
    for (let i = 0; i < sectorSize / 4; i += 1) fat.push(buf.readUInt32LE(off + i * 4));
  }

  /** 沿 FAT 读取扇区链。 */
  function chain(start) {
    const out = [];
    let s = start;
    let guard = 0;
    while (s !== ENDOFCHAIN && s !== FREESECT && s < fat.length && guard < 100000) {
      out.push(s);
      s = fat[s];
      guard += 1;
    }
    return out;
  }

  /** 读取常规流链。 */
  function readChain(start, size) {
    const parts = chain(start).map((s) => buf.subarray(sectorOffset(s), sectorOffset(s) + sectorSize));
    const all = Buffer.concat(parts);
    return size > 0 ? all.subarray(0, size) : all;
  }

  // 目录项
  const dirChainSectors = chain(header.firstDirSector);
  const dirData = Buffer.concat(dirChainSectors.map((s) => buf.subarray(sectorOffset(s), sectorOffset(s) + sectorSize)));
  const entries = [];
  for (let off = 0; off + 128 <= dirData.length; off += 128) {
    const nameRaw = dirData.subarray(off, off + 64).toString('utf16le');
    const nameLen = dirData.readUInt16LE(off + 64);
    const type = dirData[off + 66];
    const start = dirData.readUInt32LE(off + 116);
    const size = Number(dirData.readBigUInt64LE(off + 120));
    const cleanName = nameRaw.replace(/\u0000.*$/s, '');
    entries.push({
      index: off / 128,
      rawNameCodepoints: [...cleanName].slice(0, 40).map((ch) => ch.charCodeAt(0)),
      decodedName: decodeMsiStreamName(cleanName),
      type, start, size,
      nameBytes: nameLen
    });
  }

  // MiniFAT / Mini stream
  const root = entries.length ? entries[0] : null;
  const miniStream = root && root.size ? readChain(root.start, root.size) : Buffer.alloc(0);
  const miniFat = [];
  if (header.firstMiniFatSector !== ENDOFCHAIN && header.firstMiniFatSector !== FREESECT) {
    const mf = readChain(header.firstMiniFatSector, header.numMiniFatSectors * sectorSize);
    for (let i = 0; i + 4 <= mf.length; i += 4) miniFat.push(mf.readUInt32LE(i));
  }

  /** 读取任意目录项的流内容。 */
  function readStream(e) {
    if (e.type !== 2) return Buffer.alloc(0);
    if (e.size < header.miniCutoff) {
      const parts = [];
      let s = e.start;
      let guard = 0;
      while (s !== ENDOFCHAIN && s !== FREESECT && s < miniFat.length && guard < 100000) {
        const off = s * miniSectorSize;
        parts.push(miniStream.subarray(off, off + miniSectorSize));
        s = miniFat[s];
        guard += 1;
      }
      return Buffer.concat(parts).subarray(0, e.size);
    }
    return readChain(e.start, e.size);
  }

  return { filePath, header, sectorSize, miniSectorSize, entries, readStream, rawBuffer: buf, fatEntries: fat.length };
}

/** 解析 _StringPool：前 4 字节 codepage，随后 (len, refcount) 对 + 字符串数据。 */
function parseStringPool(data) {
  if (data.length < 8) return { present: false, reason: 'too short' };
  const codepage = data.readUInt32LE(0);
  const pairs = [];
  let off = 4;
  let guard = 0;
  while (off + 4 <= data.length && guard < 20000) {
    const len = data.readUInt16LE(off);
    const refs = data.readUInt16LE(off + 2);
    if (len === 0 && refs === 0 && off > 4) break;
    pairs.push({ len, refs });
    off += 4;
    guard += 1;
  }
  return {
    present: true,
    codepage,
    codepageLabel: codepage === 1252 ? 'ANSI Latin-1 (1252)' : (codepage === 936 ? 'GBK / Chinese Simplified (936)' : ('codepage ' + codepage)),
    pairCount: pairs.length,
    stringDataOffset: off,
    stringDataLength: Math.max(0, data.length - off),
    firstPairs: pairs.slice(0, 12),
    brandScanStringArea: scanBrand(data.subarray(off))
  };
}

/** 分析单个 MSI 文件。 @param {string} p @returns {object} */
function analyzeMsi(p) {
  const cfb = parseCfb(p);
  const streams = cfb.entries.filter((e) => e.type === 2);
  const summary = {
    file: path.relative(PROBE_DIR, p).replace(/\\/g, '/'),
    bytes: cfb.rawBuffer.length,
    sha256: crypto.createHash('sha256').update(cfb.rawBuffer).digest('hex'),
    header: cfb.header,
    fatEntries: cfb.fatEntries,
    directoryEntryCount: cfb.entries.length,
    streamCount: streams.length,
    streamNames: streams.map((e) => e.decodedName).sort(),
    wholeFileBrandScan: scanBrand(cfb.rawBuffer),
    tables: {}
  };
  const wanted = ['StringPool', 'Property', 'Shortcut', 'CustomAction', 'InstallExecuteSequence',
    'RemoveFolder', 'Component', 'CreateFolder', 'Directory', 'Registry', 'Tables', 'Columns'];
  for (const e of streams) {
    const decoded = e.decodedName.replace(/^\[T\]/, '');
    const match = wanted.find((w) => decoded === w || decoded === w.replace(/^_/, '') || decoded.includes(w));
    if (!match) continue;
    const data = cfb.readStream(e);
    const key = e.decodedName;
    summary.tables[key] = {
      decodedName: e.decodedName,
      size: e.size,
      brandScan: scanBrand(data),
      asciiPreview: data.subarray(0, 220).toString('latin1').replace(/[^\x20-\x7e]/g, '.'),
      hexHead: data.subarray(0, 48).toString('hex')
    };
    if (decoded.endsWith('StringPool') || decoded === 'StringPool') {
      summary.tables[key].stringPool = parseStringPool(data);
    }
  }
  // 全局 DEF 关键词命中（在所有流中）
  const keywords = ['ProductName', 'DisplayName', 'MOFENG', 'MOFENG_INIT_RUNTIME', 'init-runtime.ps1',
    'ARPPRODUCTICON', 'ARPCOMMENTS', 'AllUsers', 'ProgramMenuFolder', 'StartMenuFolder'];
  summary.keywordHits = {};
  for (const k of keywords) {
    let n = 0;
    for (const e of streams) {
      const d = cfb.readStream(e);
      let i = -1;
      while ((i = d.indexOf(Buffer.from(k, 'latin1'), i + 1)) >= 0) n += 1;
    }
    summary.keywordHits[k] = n;
  }
  return summary;
}

function main() {
  const targets = [
    path.join(PROBE_DIR, 'enc_en-SetupFiles', 'enc_en.msi'),
    path.join(PROBE_DIR, 'enc_zh-SetupFiles', 'enc_zh.msi')
  ];
  const results = [];
  for (const p of targets) {
    if (!fs.existsSync(p)) {
      console.log('[probe-msi] MISSING ' + p);
      results.push({ file: p, missing: true });
      continue;
    }
    try {
      const r = analyzeMsi(p);
      results.push(r);
      console.log('[probe-msi] ' + r.file + ' bytes=' + r.bytes + ' streams=' + r.streamCount);
      console.log('   streamNames=' + JSON.stringify(r.streamNames.slice(0, 40)));
      console.log('   wholeBrand=' + JSON.stringify(r.wholeFileBrandScan));
      for (const [k, v] of Object.entries(r.tables)) {
        console.log('   TABLE ' + k + ' size=' + v.size + ' brand=' + JSON.stringify(v.brandScan) +
          (v.stringPool ? ' codepage=' + v.stringPool.codepage + '(' + v.stringPool.codepageLabel + ')' : ''));
        console.log('      ascii=' + v.asciiPreview.slice(0, 160));
      }
      console.log('   keywordHits=' + JSON.stringify(r.keywordHits));
    } catch (err) {
      console.log('[probe-msi] PARSE_ERR ' + p + ' :: ' + err.message);
      results.push({ file: path.relative(PROBE_DIR, p).replace(/\\/g, '/'), parseError: err.message });
    }
  }
  fs.writeFileSync(OUT_JSON, JSON.stringify({
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-PROBE-MSI-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    brand: BRAND,
    note: '纯 Node CFB 静态解析；COM / PowerShell 路线已被安全策略拦截并放弃，未重试、未绕行',
    results
  }, null, 2) + '\n', 'utf8');
  console.log('[probe-msi] WROTE ' + OUT_JSON);
}

main();
