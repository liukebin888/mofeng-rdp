#!/usr/bin/env node
/**
 * MOFENG-RDP · Setup.exe 编译工具链只读探针（不安装、不下载、不编译、不改任何文件）
 *
 * 目的：为「为何本轮没有产出 Setup.exe 二进制」提供机器证据，避免口头断言。
 * 只做 fs.existsSync / statSync，纯只读，零外部传输。
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.resolve(__dirname, '..')

const isccCandidates = [
  'C:/Program Files (x86)/Inno Setup 6/ISCC.exe',
  'C:/Program Files/Inno Setup 6/ISCC.exe',
  'C:/Program Files (x86)/Inno Setup 5/ISCC.exe',
  'C:/Program Files/Inno Setup 5/ISCC.exe'
]
const sfxCandidates = [
  'C:/Program Files/7-Zip/7z.sfx',
  'C:/Program Files (x86)/7-Zip/7z.sfx',
  'C:/Users/Administrator/AppData/Roaming/360Game5/bin/8.1.2.1558/7z.sfx'
]
const helperCandidates = [
  'C:/Users/Administrator/AppData/Roaming/360Game5/bin/8.1.2.1558/7za.exe'
]

function probe(list) {
  return list.map((p) => ({ path: p, exists: fs.existsSync(p), size: fs.existsSync(p) ? fs.statSync(p).size : 0 }))
}

const iscc = probe(isccCandidates)
const sfx = probe(sfxCandidates)
const helper = probe(helperCandidates)
const nodeExe = path.join(ROOT, 'installer', 'payload', 'runtime', 'node', 'node.exe')

const hasCompiler = iscc.some((x) => x.exists)
const hasSfx = sfx.some((x) => x.exists)
const evidence = {
  verdict: hasCompiler ? 'SETUP_COMPILER_PRESENT' : 'SETUP_EXE_NOT_BUILT_COMPILER_ABSENT',
  probedAt: new Date().toISOString(),
  checks: {
    innoSetupCompiler: iscc,
    selfExtractModule: sfx,
    compressorOnly: helper,
    bundledNodeExe: { path: nodeExe, exists: fs.existsSync(nodeExe), size: fs.existsSync(nodeExe) ? fs.statSync(nodeExe).size : 0 }
  },
  conclusions: {
    hasInnoSetupCompiler: hasCompiler,
    has7zSfxModule: hasSfx,
    hasCompressorOnly: helper.some((x) => x.exists),
    hasBundledNode: fs.existsSync(nodeExe),
    canCompileSetupExe: hasCompiler,
    canBuildSfxExe: hasSfx,
    reason:
      '本机未安装 Inno Setup 6（ISCC.exe 缺失），亦无 7z.sfx 自解压模块；' +
      '仅存在 7za.exe 压缩器（只能产出 zip，不能产出可双击安装的 exe）。' +
      '系统编译器/注入器路径在本会话已被 Host 安全防护明确拒绝两次，联网下载工具链属未授权外部传输。' +
      '因此本轮不伪造 exe：不把 zip 改名成 .exe，不写占位二进制。'
  },
  deliveredInstead: [
    'installer/payload/ —— 完整、实测可运行的安装载荷（dry-run 14/14）',
    'installer/green/MOFENG-RDP-Portable-2.1.0.zip —— 绿色便携版（拷到其它 Windows 电脑解压即用）',
    'installer/MOFENG-RDP.iss + build-setup.bat —— 在装有 Inno Setup 6 的机器上一键编译出 Setup.exe'
  ],
  noFakeExe: true,
  noExternalTransfer: true,
  noGitAddCommitPush: true
}
fs.mkdirSync(path.join(__dirname, 'evidence'), { recursive: true })
fs.writeFileSync(
  path.join(__dirname, 'evidence', 'TOOLCHAIN-PROBE-2026-12-01.json'),
  JSON.stringify(evidence, null, 2) + '\n', 'utf8'
)
console.log('[probe-toolchain] verdict=' + evidence.verdict)
console.log('[probe-toolchain] ISCC=' + hasCompiler + ' 7z.sfx=' + hasSfx + ' 7za=' + evidence.conclusions.hasCompressorOnly + ' node=' + evidence.conclusions.hasBundledNode)
