#!/usr/bin/env node
/**
 * MOFENG-RDP · 2.1.2 授权实施轮 append-only 只读判定采集器（第 6 代）
 *
 * 目的：为「用户点单全部 6 项缺陷修复 + 真实重编译 2.1.2 + QA 实机回归
 *       5 项达标 / 1 项已知取舍部分达标 / 全程零污染 / 授权边界未越界」
 *       提供单一权威判定 + 死活空变异自证。
 *
 * 与前代语义差异（重要）：
 *  - 前代（auth-ballot / assessment-gap / setup-exe / setup-bugfix-1606）为「零实施轮」，
 *    硬校验 itemsRepaired=0 / gitAddCommitPush=false。
 *  - 本轮用户已明确点单授权「全部 6 项 + 重编译 2.1.2 + 本地提交 + 单次 push」，
 *    故本采集器改判「授权范围内实施 + 授权边界未越界」，且**不把 git 写状态纳入判定**
 *    （避免本地提交 / push 后产生时点漂移，重演冻结采集器命运）。
 *
 * 设计：
 *  - 纯函数 evaluate(T)：规则只依赖磁盘状态快照 T，便于内存变异自证
 *  - 指标披露 + 任一抽取 0 命中 fail-closed（R00）
 *  - 分类发现显式披露（6 缺陷 + 7 提示 + 3 PENDING + 2 残留 + 1 第三目录决策），不静默 PASS
 *  - 9 个已知违规样本逐一令目标规则翻 FAIL + 1 个阴性对照保持 PASS
 *  - 默认模式只写 installer/evidence/SETUP-212-VERDICT-2026-12-03.json
 *  - --check-only：零写入
 *
 * 守卫边界：排除采集器自身 / 主报告 MD 全文 sha（避免 CRLF 漂移与自指）/
 *           记忆文件 / 本轮判定证据自身；历史 evidence 用白名单校验，新增判定证据不触发失败。
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const ROOT = path.resolve(__dirname, '..')
const CHECK_ONLY = process.argv.includes('--check-only')
const rp = (p) => path.join(ROOT, p)
const shaOf = (p) => crypto.createHash('sha256').update(fs.readFileSync(rp(p))).digest('hex')
const safeSha = (p) => { try { return shaOf(p) } catch { return null } }
const safeRead = (p) => { try { return fs.readFileSync(rp(p), 'utf8') } catch { return null } }

const VERDICT = 'SETUP_212_REAL_INSTALL_VERIFIED_5_OF_6_PASSED'
const ASSET_JSON = 'docs/WINDOWS-SETUP-212-2026-12-03.json'
const ASSET_MD = 'docs/WINDOWS-SETUP-212-2026-12-03.md'

const EXE_212 = {
  path: 'installer/MOFENG-RDP-Setup-2.1.2.exe',
  bytes: 39316216,
  sha: '6a8f06d5ff40fbc492322219797ccc947fa1734b17569bcf63d1a62548c97587'
}
const EXE_211 = {
  path: 'installer/MOFENG-RDP-Setup-2.1.1.exe',
  bytes: 39330643,
  sha: '9d7fd054fbd180d3506900f2cd8b6309fca89c4918fa91b23870fc461efca0ac'
}
const EXE_210 = {
  path: 'installer/MOFENG-RDP-Setup-2.1.0.exe',
  bytes: 39330607,
  sha: 'bcd7505242b27d1018392846e802f3a760a9561aa2f371594c71129e71179462'
}
const GUARD_BASELINE = {
  'server/data/state-T-1001.json': '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f',
  'server/data/audit-T-1001.json': '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5',
  'docs/README.md': '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2',
  'docs/DECISION-LIST.md': '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98',
  'docs/DEPLOYMENT.md': '3be39715ca029fd0a8de600c087437fabab225d78bd9d4c2540c8f4064324336'
}
const CHAIN_BASELINE = {
  'docs/DEPLOY-EVIDENCE-CHAIN-2026-11-27.json': '1ec190427f18a56818892a08508d5a658be163c7bf1f00ac01773bb0e7470544',
  'docs/DEPLOY-GATE-ISOLATED-2026-11-26.json': '7745733dcccc1c2ae99e9826ab0139562294b57621f8abfebf969393a0a15003'
}
const EVIDENCE_BASELINE = {
  'installer/evidence/PAYLOAD-MANIFEST-2026-12-01.json': 'dd71279c1cdc027b661c95b63e44d6622aa8fda3b85307c1cfcbf781e7c0ac44',
  'installer/evidence/PORTABLE-BUILD-2026-12-01.json': '1f84ca6793ee382bd3ddcb99bcc1b5219b11308170dd48f3c89ba0db54f4d150',
  'installer/evidence/SETUP-BUILD-VERDICT-2026-12-01.json': '17c6c1798efd137bbde7deeefe99ce32bd1aca2d7681f74b9cee92830073250d',
  'installer/evidence/SETUP-CONSISTENCY-2026-12-02.json': '2677f771fcb6574ef622f58970014a421115c08cf081293569ba912f317d0417',
  'installer/evidence/SETUP-DRYRUN-2026-12-01.json': 'deae8fb3b8d7551dece99de76ca3dd1b3bba41edd233ac5dd0308ba1e2a91200',
  'installer/evidence/TOOLCHAIN-PROBE-2026-12-01.json': '477d2f44899e8c8d4680c6d5cece0fba0baba668f1335e48327295b62f9c8f6b'
}
const ISS_SHA = '47e3a915f2123aed7991e6531e8a3f83763fcd0027b857794ac21a369440bfcb'
const BAT_SHA = '5c7453818a97f4ae6a6f9e0fef8db2313eef09cb6559121fb38af0f2ff4591c5'

function readExe(p) {
  try {
    const buf = fs.readFileSync(rp(p))
    return {
      bytes: buf.length,
      sha: crypto.createHash('sha256').update(buf).digest('hex'),
      header2Hex: buf.subarray(0, 2).toString('hex')
    }
  } catch {
    return { bytes: 0, sha: null, header2Hex: null }
  }
}

function collect() {
  const guards = {}
  for (const p of Object.keys(GUARD_BASELINE)) guards[p] = safeSha(p)
  const chain = {}
  for (const p of Object.keys(CHAIN_BASELINE)) chain[p] = safeSha(p)
  const evidence = {}
  for (const p of Object.keys(EVIDENCE_BASELINE)) evidence[p] = safeSha(p)

  let depAll = 0, depScan = 0
  try {
    const files = fs.readdirSync(rp('docs')).filter((f) => /^DEPLOY-.*\.json$/.test(f))
    depAll = files.length
    depScan = files.filter((f) => !/^DEPLOY-EVIDENCE-CHAIN-/.test(f)).length
  } catch { /* fail-closed */ }

  const decisionList = safeRead('docs/DECISION-LIST.md') || ''
  const assetRaw = safeRead(ASSET_JSON)
  let asset = null
  try { asset = assetRaw ? JSON.parse(assetRaw) : null } catch { asset = null }
  const reportMd = safeRead(ASSET_MD) || ''

  return {
    exe210: readExe(EXE_210.path),
    exe211: readExe(EXE_211.path),
    exe212: readExe(EXE_212.path),
    guards, chain, evidence,
    iss: safeSha('installer/MOFENG-RDP.iss'),
    bat: safeSha('installer/build-setup.bat'),
    decisionListSha: guards['docs/DECISION-LIST.md'],
    decisionListHas1222: (decisionList.match(/12\.22/g) || []).length,
    jsonCountAll: depAll,
    jsonCountScan: depScan,
    asset, assetRaw, reportMd
  }
}

function evaluate(T) {
  const rules = []
  const add = (id, pass, detail) => rules.push({ id, pass: !!pass, detail })
  const A = T.asset
  const defects = A && Array.isArray(A.defects) ? A.defects : []
  const summary = A && A.defectSummary ? A.defectSummary : null
  const qa = A && A.qaVerification ? A.qaVerification : null
  const advisories = A && Array.isArray(A.advisories) ? A.advisories : []
  const pending = A && Array.isArray(A.pendingItems) ? A.pendingItems : []
  const residuals = A && A.residuals ? A.residuals : null
  const third = A && A.thirdDirectoryDecision ? A.thirdDirectoryDecision : null
  const b = A && A.boundaries ? A.boundaries : null
  const calibers = A && Array.isArray(A.caliberDifferences) ? A.caliberDifferences : []
  const limits = A && Array.isArray(A.limits) ? A.limits : []

  // R00 指标披露 + 空样本 fail-closed
  const extractions = [
    { name: 'exe210.sha', hits: T.exe210.sha ? 1 : 0 },
    { name: 'exe211.sha', hits: T.exe211.sha ? 1 : 0 },
    { name: 'exe212.sha', hits: T.exe212.sha ? 1 : 0 },
    { name: 'guards', hits: Object.values(T.guards || {}).filter(Boolean).length },
    { name: 'chain', hits: Object.values(T.chain || {}).filter(Boolean).length },
    { name: 'evidence', hits: Object.values(T.evidence || {}).filter(Boolean).length },
    { name: 'jsonCount', hits: (T.jsonCountAll ? 1 : 0) + (T.jsonCountScan ? 1 : 0) },
    { name: 'asset', hits: A ? 1 : 0 },
    { name: 'reportMd', hits: T.reportMd ? 1 : 0 },
    { name: 'defects', hits: defects.length },
    { name: 'advisories', hits: advisories.length },
    { name: 'pending', hits: pending.length },
    { name: 'residuals', hits: residuals && Array.isArray(residuals.items) ? residuals.items.length : 0 }
  ]
  const zero = extractions.filter((x) => x.hits === 0).map((x) => x.name)
  const contentHits = extractions.reduce((s, x) => s + x.hits, 0)
  const filesScanned = 3 + Object.keys(GUARD_BASELINE).length + Object.keys(CHAIN_BASELINE).length +
    Object.keys(EVIDENCE_BASELINE).length + 4
  add('R00', zero.length === 0,
    `filesScanned=${filesScanned} extractions=${extractions.length} withHits=${extractions.length - zero.length} zeroHits=${zero.length ? zero.join(',') : 'none'} contentHits=${contentHits}`)

  // R01 机器证据存在且判定正确 + 主报告含判定、2.1.2 sha、1606
  const assetOk = !!(A && A.verdict === VERDICT && A.releaseCaliber && A.releaseCaliber.includes('内测'))
  const mdOk = !!(T.reportMd && T.reportMd.includes(VERDICT) && T.reportMd.includes(EXE_212.sha) && T.reportMd.includes('2.1.2'))
  add('R01', assetOk && mdOk,
    `assetParsed=${!!A} verdict=${A ? A.verdict : 'null'} mdBytes=${Buffer.byteLength(T.reportMd)} mdHasAll=${mdOk}`)

  // R02 2.1.2 真实 PE（字节 + sha + MZ 头）
  add('R02', T.exe212.bytes === EXE_212.bytes && T.exe212.sha === EXE_212.sha && T.exe212.header2Hex === '4d5a',
    `bytes=${T.exe212.bytes} expect=${EXE_212.bytes} sha=${T.exe212.sha ? T.exe212.sha.slice(0, 12) + '…' : 'null'} header2=${T.exe212.header2Hex}`)

  // R03 旧两版 EXE 零改写（append-only 历史保护）
  const oldOk = T.exe210.bytes === EXE_210.bytes && T.exe210.sha === EXE_210.sha &&
    T.exe211.bytes === EXE_211.bytes && T.exe211.sha === EXE_211.sha
  add('R03', oldOk, `v210=${T.exe210.sha === EXE_210.sha} v211=${T.exe211.sha === EXE_211.sha} zeroRewrite=${oldOk}`)

  // R04 5 项守卫基线零改写
  const gBad = Object.keys(GUARD_BASELINE).filter((p) => T.guards[p] !== GUARD_BASELINE[p])
  add('R04', gBad.length === 0, `guards=${Object.keys(GUARD_BASELINE).length} zeroRewrite=${Object.keys(GUARD_BASELINE).length - gBad.length} bad=${gBad.length ? gBad.join(',') : 'none'}`)

  // R05 证据链 2 份零改写
  const cBad = Object.keys(CHAIN_BASELINE).filter((p) => T.chain[p] !== CHAIN_BASELINE[p])
  add('R05', cBad.length === 0, `chain=${Object.keys(CHAIN_BASELINE).length} zeroRewrite=${Object.keys(CHAIN_BASELINE).length - cBad.length} bad=${cBad.length ? cBad.join(',') : 'none'}`)

  // R06 6 份历史证据白名单零改写（新增判定证据不影响）
  const eBad = Object.keys(EVIDENCE_BASELINE).filter((p) => T.evidence[p] !== EVIDENCE_BASELINE[p])
  add('R06', eBad.length === 0, `evidence=${Object.keys(EVIDENCE_BASELINE).length} zeroRewrite=${Object.keys(EVIDENCE_BASELINE).length - eBad.length} bad=${eBad.length ? eBad.join(',') : 'none'}`)

  // R07 .iss / build-setup.bat 零改写
  add('R07', T.iss === ISS_SHA && T.bat === BAT_SHA, `issMatch=${T.iss === ISS_SHA} batMatch=${T.bat === BAT_SHA}`)

  // R08 主索引未 append + 全文 sha + jsonCount 口径
  add('R08', T.decisionListHas1222 === 0 && T.decisionListSha === GUARD_BASELINE['docs/DECISION-LIST.md'] && T.jsonCountAll === 19 && T.jsonCountScan === 17,
    `has12.22=${T.decisionListHas1222} fullShaMatch=${T.decisionListSha === GUARD_BASELINE['docs/DECISION-LIST.md']} all=${T.jsonCountAll} scan=${T.jsonCountScan}`)

  // R09 QA 实机闭环 4 布尔 + 阻断 0 + 新增 1606/1603/11606 全 0 + 审计链
  const closedLoop = !!(qa && qa.installSuccess === true && qa.startupVerified === true &&
    qa.uninstallSuccess === true && qa.systemResetVerified === true && qa.blocking === 0 && qa.important === 0)
  const errZero = !!(qa && qa.new1606 === 0 && qa.new1603 === 0 && qa.new11606 === 0 &&
    qa.historical11606 === 23 && qa.chainOk === true && qa.auditCount === 18 && qa.uninstallExitCode === 0)
  add('R09', closedLoop && errZero,
    `closedLoop=${closedLoop} errAndChain=${errZero} new1606=${qa ? qa.new1606 : 'null'} chainOk=${qa ? qa.chainOk : 'null'}`)

  // R10 6 项缺陷实机判定：5 达标 + 1 部分达标，且 3 项「优于自评」显式登记（防橡皮图章）
  const passed = defects.filter((d) => d.status === '达标').length
  const partial = defects.filter((d) => d.status === '部分达标').length
  const better = summary && Array.isArray(summary.betterThanSelfAssessment) ? summary.betterThanSelfAssessment.length : 0
  const def06Partial = defects.some((d) => d.id === 'DEF-06' && d.status === '部分达标')
  const sOk = !!(summary && summary.total === 6 && summary.passed === 5 && summary.partial === 1 && summary.failed === 0)
  add('R10', sOk && passed === 5 && partial === 1 && def06Partial && better === 3,
    `defects=${defects.length} passed=${passed} partial=${partial} betterThanSelf=${better} def06Partial=${def06Partial}`)

  // R11 不翻盘：不可宣布完全达标 / 可正式发布 + PENDING / 提示级显式在册
  const notOverturned = !!(b && b.verdictOverturned === false && b.releaseCaliberUnchanged === true &&
    b.brandUnchanged === true && b.decisionListAppended === false)
  const honest = !!(advisories.length >= 7 && pending.length >= 3 && limits.some((l) => l.includes('未达正式生产发布门槛') || l.includes('内测')))
  add('R11', notOverturned && honest,
    `boundaries=${notOverturned} advisories=${advisories.length} pending=${pending.length} limits=${limits.length}`)

  // R12 授权范围：本轮为授权实施轮（6 项已修 + 重编译），团队未关闭（用户未勾）
  const scopeOk = !!(A && A.userBallot && A.userBallot.scope && A.userBallot.scope.includes('全部6项') &&
    b && b.itemsRepaired === 6 && b.exeRebuilt === true && b.gateReruns === 0 && b.teamClosed === false)
  add('R12', scopeOk,
    `ballot=${A && A.userBallot ? A.userBallot.scope : 'null'} itemsRepaired=${b ? b.itemsRepaired : 'null'} exeRebuilt=${b ? b.exeRebuilt : 'null'} teamClosed=${b ? b.teamClosed : 'null'}`)

  // R13 2 处残留授权登记 + 未自动清理 + 第三目录决策项显式披露（不擅自删除）
  const rOk = !!(residuals && residuals.authorizedCleanup === true && residuals.autoCleanup === false &&
    Array.isArray(residuals.items) && residuals.items.length === 2 && residuals.safetyNote)
  const thirdOk = !!(third && third.decided === false && third.containsCredentials === true &&
    b && b.thirdDirectoryUntouched === true)
  add('R13', rOk && thirdOk,
    `residuals=${residuals && residuals.items ? residuals.items.length : 0} autoCleanup=${residuals ? residuals.autoCleanup : 'null'} thirdDecided=${third ? third.decided : 'null'} thirdUntouched=${b ? b.thirdDirectoryUntouched : 'null'}`)

  // R14 分类发现显式披露（防静默零缺陷）+ 口径差异并列登记
  const disclosed = defects.length + advisories.length + pending.length +
    (residuals && residuals.items ? residuals.items.length : 0) + (third ? 1 : 0) + calibers.length
  add('R14', disclosed >= 19 && calibers.length >= 1,
    `defects=${defects.length} advisories=${advisories.length} pending=${pending.length} residuals=${residuals && residuals.items ? residuals.items.length : 0} third=${third ? 1 : 0} calibers=${calibers.length} disclosed=${disclosed}`)

  const passedCount = rules.filter((r) => r.pass).length
  return {
    verdict: passedCount === rules.length ? VERDICT : 'SETUP_212_VERDICT_FAILED',
    rules,
    passed: passedCount,
    total: rules.length,
    metrics: {
      filesScanned,
      extractions: extractions.length,
      extractionsWithHits: extractions.length - zero.length,
      extractionsZeroHits: zero,
      contentHits,
      findingsDisclosed: disclosed,
      rulesTotal: rules.length
    }
  }
}

const MUTATIONS = [
  { id: 'M01', target: 'R02', apply: (t) => { t.exe212.sha = 'deadbeef' } },
  { id: 'M02', target: 'R03', apply: (t) => { t.exe210.sha = 'deadbeef' } },
  { id: 'M03', target: 'R04', apply: (t) => { t.guards['server/data/state-T-1001.json'] = 'deadbeef' } },
  { id: 'M04', target: 'R05', apply: (t) => { t.chain['docs/DEPLOY-GATE-ISOLATED-2026-11-26.json'] = 'deadbeef' } },
  { id: 'M05', target: 'R06', apply: (t) => { t.evidence['installer/evidence/SETUP-BUILD-VERDICT-2026-12-01.json'] = 'deadbeef' } },
  { id: 'M06', target: 'R08', apply: (t) => { t.decisionListHas1222 = 1 } },
  { id: 'M07', target: 'R09', apply: (t) => { if (t.asset && t.asset.qaVerification) t.asset.qaVerification.new1606 = 3 } },
  { id: 'M08', target: 'R10', apply: (t) => { if (t.asset && t.asset.defects && t.asset.defects[5]) t.asset.defects[5].status = '达标' } },
  { id: 'M09', target: 'R13', apply: (t) => { if (t.asset && t.asset.residuals) t.asset.residuals.autoCleanup = true } }
]

function clone(T) { return JSON.parse(JSON.stringify(T)) }

const T = collect()
const result = evaluate(T)
const mutationResults = MUTATIONS.map((m) => {
  const t2 = clone(T)
  m.apply(t2)
  const r = evaluate(t2)
  const rule = r.rules.find((x) => x.id === m.target)
  return { id: m.id, target: m.target, detected: rule ? rule.pass === false : false, verdict: r.verdict }
})
const mutationsDetected = mutationResults.filter((x) => x.detected).length
const nc = evaluate(clone(T))
const negativeControlPass = nc.verdict === VERDICT && nc.passed === nc.total
const probeSensitive = mutationsDetected === MUTATIONS.length && negativeControlPass

const payload = {
  verdict: result.verdict,
  collectedAt: new Date().toISOString(),
  checkOnly: CHECK_ONLY,
  assetId: 'WINDOWS-SETUP-212-2026-12-03',
  generation: 6,
  semantics: '授权实施轮（非「零实施轮」）：硬校验授权范围内实施 + 授权边界未越界；不把 git 写状态纳入判定',
  exe: {
    v210: { path: EXE_210.path, bytes: T.exe210.bytes, sha256: T.exe210.sha, header2Hex: T.exe210.header2Hex },
    v211: { path: EXE_211.path, bytes: T.exe211.bytes, sha256: T.exe211.sha, header2Hex: T.exe211.header2Hex },
    v212: { path: EXE_212.path, bytes: T.exe212.bytes, sha256: T.exe212.sha, header2Hex: T.exe212.header2Hex }
  },
  rules: result.rules,
  rulesPassed: result.passed,
  rulesTotal: result.total,
  metrics: result.metrics,
  mutationSelfTest: { total: MUTATIONS.length, detected: mutationsDetected, negativeControlPass, probeSensitive, details: mutationResults },
  defectSummary: T.asset && T.asset.defectSummary ? T.asset.defectSummary : null,
  residualsNeedSeparateAuthorization: !!(T.asset && T.asset.residuals && T.asset.residuals.authorizedCleanup && !T.asset.residuals.autoCleanup),
  thirdDirectoryDecisionPending: !!(T.asset && T.asset.thirdDirectoryDecision && !T.asset.thirdDirectoryDecision.decided),
  decisionListAppended: T.decisionListHas1222 > 0,
  releaseCaliber: '内测 / 演示版，未达正式生产发布门槛',
  watermark: '供参考 · 不替代人工放行 / 确认'
}

console.log('[setup-212-verdict] verdict=' + result.verdict)
console.log('[setup-212-verdict] rules=' + result.passed + '/' + result.total)
console.log('[setup-212-verdict] metrics=' + JSON.stringify(result.metrics))
for (const r of result.rules) console.log('  [' + (r.pass ? 'PASS' : 'FAIL') + '] ' + r.id + ' :: ' + r.detail)
console.log('[setup-212-verdict] mutations=' + mutationsDetected + '/' + MUTATIONS.length + ' detected; negativeControl=' + (negativeControlPass ? 'PASS' : 'FAIL') + '; probeSensitive=' + probeSensitive)

if (!CHECK_ONLY) {
  const out = rp('installer/evidence/SETUP-212-VERDICT-2026-12-03.json')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log('[setup-212-verdict] OUT=' + out)
} else {
  console.log('[setup-212-verdict] OUT=(check-only, 未写文件)')
}

const ok = result.verdict === VERDICT && probeSensitive
process.exit(ok ? 0 : 1)
