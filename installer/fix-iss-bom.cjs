#!/usr/bin/env node
/**
 * Inno Setup 6 Unicode 要求含中文的 .iss 为 UTF-8 with BOM，否则向导中文乱码。
 * 本脚本幂等：已有 BOM 不动；无 BOM 则在文件头补 EF BB BF。
 * 用法：node installer/fix-iss-bom.cjs [path/to/MOFENG-RDP.iss]
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const target = process.argv[2] || path.join(__dirname, 'MOFENG-RDP.iss')
const buf = fs.readFileSync(target)
if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
  console.log('[fix-iss-bom] already UTF-8 BOM, untouched')
  process.exit(0)
}
fs.writeFileSync(target, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), buf]))
console.log('[fix-iss-bom] UTF-8 BOM prepended: ' + target)
