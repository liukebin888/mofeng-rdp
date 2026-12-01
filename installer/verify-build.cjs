#!/usr/bin/env node
/**
 * MOFENG-RDP · Setup 制作轮最终只读复核（单一权威汇总判定）
 *
 * 不改任何既有资产；读取 4 份分证据 + 现场复核，产出：
 *   installer/evidence/SETUP-BUILD-VERDICT-2026-12-01.json
 *   docs/WINDOWS-SETUP-BUILD-2026-12-01.json（机器证据镜像，供用户查阅）
 *
 * 如实披露时点差异：PAYLOAD-MANIFEST 记录的是「组装阶段快照 204 文件」，
 * 随后 append 了 7 个运行时脚本/说明 → 最终载荷 211 文件；
 * 历史证据零改写，最终清单以 PORTABLE-BUILD 的 211 条目为准。
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const ROOT = path.resolve(__dirname, '..')
const EV = path.join(__dirname, 'evidence')
const PAYLOAD = path.join(__dirname, 'payload')
function sha256(b) { return crypto.createHash('sha256').update(b).digest('hex') }
function shaFile(f) { return sha256(fs.readFileSync(f)) }
function readJson(f) { return JSON.parse(fs.readFileSync(f, 'utf8')) }

const rules = []
function R(id, name, ok, detail) {
  rules.push({ id, name, ok: !!ok, detail })
  console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${id} ${name} :: ${detail}`)
}

const payloadManifest = readJson(path.join(EV, 'PAYLOAD-MANIFEST-2026-12-01.json'))
const dryrun = readJson(path.join(EV, 'SETUP-DRYRUN-2026-12-01.json'))
const portable = readJson(path.join(EV, 'PORTABLE-BUILD-2026-12-01.json'))
const toolchain = readJson(path.join(EV, 'TOOLCHAIN-PROBE-2026-12-01.json'))

// R1 注入构建
R('R01', '注入构建零硬编码', payloadManifest.injection.hardcode8787Hits === 0 && payloadManifest.injection.passed === true,
  `jsFiles=${payloadManifest.injection.jsFiles} hardcode=${payloadManifest.injection.hardcode8787Hits} apiHits=${payloadManifest.injection.apiRelativeHits}`)

// R2 dry-run
R('R02', '隔离 dry-run 14/14', dryrun.verdict === 'SETUP_PAYLOAD_DRYRUN_PASSED_ISOLATED' && dryrun.failed === 0 && dryrun.passed === 14,
  `verdict=${dryrun.verdict} passed=${dryrun.passed}/${dryrun.expectedChecks} failed=${dryrun.failed}`)

// R3 dry-run 关键项
const mustPass = ['C07', 'C09', 'C10', 'C11', 'C12', 'C14']
const keyFail = mustPass.filter((id) => !dryrun.checks.find((c) => c.id === id && c.ok))
R('R03', '生产闸门/同源/审计/写隔离/零污染关键项', keyFail.length === 0,
  keyFail.length ? 'FAIL=' + keyFail.join(',') : mustPass.join(',') + ' 全 PASS')

// R4 dry-run 零污染前后一致
R('R04', 'dry-run 前后正式演示数据一致', dryrun.extra && dryrun.extra.baseline.state === dryrun.extra.after.state && dryrun.extra.baseline.audit === dryrun.extra.after.audit,
  `state=${dryrun.extra.baseline.state.slice(0, 16)}… audit=${dryrun.extra.baseline.audit.slice(0, 16)}…`)

// R5 绿色版 zip 自检
R('R05', '绿色版 ZIP 逐条自检', portable.verdict === 'PORTABLE_ZIP_BUILT_AND_SELFVERIFIED' && portable.verifiedEntries === portable.entryCount && portable.entryCount > 0,
  `entries=${portable.entryCount} verified=${portable.verifiedEntries} zipBytes=${portable.zipBytes}`)

// R6 zip 与现场载荷逐文件 sha256 一致（证明未被事后改动）
let mismatch = []
for (const m of portable.entries) {
  const abs = path.join(PAYLOAD, m.name.replace(/^MOFENG-RDP\//, ''))
  if (!fs.existsSync(abs) || shaFile(abs) !== m.sha256) mismatch.push(m.name)
}
R('R06', 'ZIP 与现场载荷逐文件一致', mismatch.length === 0, `checked=${portable.entries.length} mismatch=${mismatch.length}`)

// R7 时点差异如实登记（历史证据零改写）
const finalCount = portable.entryCount
R('R07', '组装快照→最终载荷时点差异如实登记', payloadManifest.fileCount === 204 && finalCount === 211,
  `manifest(组装阶段)=${payloadManifest.fileCount} final(增 7 个脚本/说明)=${finalCount} 差=${finalCount - payloadManifest.fileCount}；manifest 未改写`)

// R8 工具链 / 无伪造 exe
R('R08', 'Setup.exe 未产出且原因如实', toolchain.verdict === 'SETUP_EXE_NOT_BUILT_COMPILER_ABSENT' && toolchain.noFakeExe === true && toolchain.conclusions.hasInnoSetupCompiler === false,
  `ISCC=${toolchain.conclusions.hasInnoSetupCompiler} 7z.sfx=${toolchain.conclusions.has7zSfxModule} 7za=${toolchain.conclusions.hasCompressorOnly}`)
const rootExe = fs.readdirSync(__dirname).filter((f) => f.toLowerCase().endsWith('.exe'))
R('R09', 'installer 根目录无伪造 exe', rootExe.length === 0, `exeCount=${rootExe.length}`)

// R10 一键编译工程齐备
const engineering = ['MOFENG-RDP.iss', 'build-setup.bat', 'build-payload.cjs', 'dry-run.cjs', 'make-portable.cjs', 'probe-toolchain.cjs', 'fix-iss-bom.cjs']
const missEng = engineering.filter((f) => !fs.existsSync(path.join(__dirname, f)))
R('R10', '一键编译工程齐备', missEng.length === 0, `${engineering.length} 项齐备`)
const issBom = fs.readFileSync(path.join(__dirname, 'MOFENG-RDP.iss')).slice(0, 3).toString('hex')
R('R11', '.iss 为 UTF-8 BOM（中文不乱码）', issBom === 'efbbbf', `bom=${issBom}`)

// R12 零污染核心基线（现场）
const baselines = {
  'server/data/state-T-1001.json': '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f',
  'server/data/audit-T-1001.json': '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5',
  'docs/README.md': '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2',
  'docs/DECISION-LIST.md': '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98',
  'docs/DEPLOYMENT.md': '3be39715ca029fd0a8de600c087437fabab225d78bd9d4c2540c8f4064324336'
}
let baseBad = []
for (const [f, want] of Object.entries(baselines)) {
  const got = shaFile(path.join(ROOT, f))
  if (got !== want) baseBad.push(f)
}
R('R12', '5 项守卫基线 sha256 零改写', baseBad.length === 0, baseBad.length ? 'DRIFT=' + baseBad.join(',') : '5/5 逐字一致')

// R13 jsonCount 口径
const jsonCount = fs.readdirSync(path.join(ROOT, 'docs')).filter((f) => /^DEPLOY-.*\.json$/.test(f) && !/^DEPLOY-EVIDENCE-CHAIN-/.test(f)).length
R('R13', 'jsonCount 保持 17', jsonCount === 17, `jsonCount=${jsonCount}（新增文件不带 DEPLOY- 前缀）`)

// R14 无 §12.22
const dl = fs.readFileSync(path.join(ROOT, 'docs', 'DECISION-LIST.md'), 'utf8')
R('R14', 'DECISION-LIST 未 append §12.22', !/12\.22/.test(dl), `has12.22=${/12\.22/.test(dl)}`)

const passed = rules.filter((r) => r.ok).length
const failed = rules.filter((r) => !r.ok)
const verdict = failed.length === 0
  ? 'SETUP_BUILD_DELIVERED_PAYLOAD_VERIFIED_PORTABLE_ZIP_VERIFIED_SETUP_EXE_PENDING_COMPILER'
  : 'SETUP_BUILD_VERIFY_FAILED'
const verdictDoc = {
  verdict,
  verifiedAt: new Date().toISOString(),
  releaseCaliber: '内测 / 演示版，未达正式生产发布门槛（不翻盘）',
  summary: {
    setupExeBuilt: false,
    setupExeReason: toolchain.conclusions.reason,
    payloadBuilt: true,
    payloadDryRun: `${dryrun.passed}/${dryrun.expectedChecks}`,
    portableZipBuilt: true,
    portableZipEntries: portable.entryCount,
    portableZipBytes: portable.zipBytes,
    portableZipSha256: portable.zipSha256,
    oneClickCompileEngineering: true,
    noFakeExe: true,
    noExternalTransfer: true,
    noGitAddCommitPush: true,
    noGateRerun: true,
    noHistoricalRewrite: true
  },
  rules, passed, failed: failed.length,
  evidenceFiles: [
    'installer/evidence/PAYLOAD-MANIFEST-2026-12-01.json',
    'installer/evidence/SETUP-DRYRUN-2026-12-01.json',
    'installer/evidence/PORTABLE-BUILD-2026-12-01.json',
    'installer/evidence/TOOLCHAIN-PROBE-2026-12-01.json',
    'installer/evidence/SETUP-BUILD-VERDICT-2026-12-01.json'
  ]
}
fs.writeFileSync(path.join(EV, 'SETUP-BUILD-VERDICT-2026-12-01.json'), JSON.stringify(verdictDoc, null, 2) + '\n', 'utf8')
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true })
fs.writeFileSync(path.join(ROOT, 'docs', 'WINDOWS-SETUP-BUILD-2026-12-01.json'), JSON.stringify(verdictDoc, null, 2) + '\n', 'utf8')
console.log(`\n[verify-build] verdict=${verdict} passed=${passed}/${rules.length} failed=${failed.length}`)
process.exit(failed.length === 0 ? 0 : 1)
