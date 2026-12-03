#!/usr/bin/env node
/**
 * MOFENG-RDP · Setup.exe 真实编译轮 append-only 只读判定采集器
 *
 * 目的：为「Setup.exe 已真实产出 / QA 独立验收 / 全程零污染 / 本轮零实施」
 *       提供单一权威判定 + 死活空变异自证，防止后续误 append 主索引导致时点漂移。
 *
 * 设计：
 *  - 纯函数 evaluate(T)：T 为从磁盘采集的状态快照，规则只依赖 T，便于内存变异自证
 *  - 指标披露 + 任一抽取 0 命中 fail-closed（R00）
 *  - 9 个已知违规样本逐一令目标规则翻 FAIL + 1 个阴性对照保持 PASS
 *  - 默认模式只写 installer/evidence/SETUP-EXE-VERDICT-2026-12-02.json
 *  - --check-only：零写入
 *
 * 守卫边界：不含采集器自身 / 主报告 MD 全文 sha（避免 CRLF 漂移误判与自指）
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

const VERDICT = 'SETUP_EXE_REAL_BUILD_VERIFIED_QA_INDEPENDENT'
const EXE_SHA = 'bcd7505242b27d1018392846e802f3a760a9561aa2f371594c71129e71179462'
const EXE_BYTES = 39330607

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

function collect() {
  let exeHeader2 = null, exeBytes = 0, exeSha = null
  try {
    const buf = fs.readFileSync(rp('installer/MOFENG-RDP-Setup-2.1.0.exe'))
    exeBytes = buf.length
    exeSha = crypto.createHash('sha256').update(buf).digest('hex')
    exeHeader2 = buf.subarray(0, 2).toString('hex')
  } catch { /* fail-closed：留空由规则判 FAIL */ }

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
  const assetRaw = safeRead('docs/WINDOWS-SETUP-EXE-BUILD-2026-12-02.json')
  const reportMd = safeRead('docs/WINDOWS-SETUP-EXE-BUILD-2026-12-02.md') || ''
  let asset = null
  try { asset = assetRaw ? JSON.parse(assetRaw) : null } catch { asset = null }

  return {
    exeHeader2, exeBytes, exeSha,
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

  // R00 指标披露 + 空样本 fail-closed
  const extractions = [
    { name: 'exe.sha', hits: T.exeSha ? 1 : 0 },
    { name: 'exe.bytes', hits: T.exeBytes ? 1 : 0 },
    { name: 'exe.header2', hits: T.exeHeader2 ? 1 : 0 },
    { name: 'guards', hits: Object.values(T.guards || {}).filter(Boolean).length },
    { name: 'chain', hits: Object.values(T.chain || {}).filter(Boolean).length },
    { name: 'evidence', hits: Object.values(T.evidence || {}).filter(Boolean).length },
    { name: 'jsonCount', hits: (T.jsonCountAll ? 1 : 0) + (T.jsonCountScan ? 1 : 0) },
    { name: 'asset', hits: T.asset ? 1 : 0 },
    { name: 'reportMd', hits: T.reportMd ? 1 : 0 }
  ]
  const zero = extractions.filter((x) => x.hits === 0).map((x) => x.name)
  const contentHits = extractions.reduce((s, x) => s + x.hits, 0)
  add('R00', zero.length === 0,
    `extractions=${extractions.length} withHits=${extractions.length - zero.length} zeroHits=${zero.length ? zero.join(',') : 'none'} contentHits=${contentHits}`)

  // R01 本轮机器证据存在且判定正确
  add('R01', !!(T.asset && T.asset.verdict === VERDICT),
    `assetParsed=${!!T.asset} verdict=${T.asset ? T.asset.verdict : 'null'}`)

  // R02 主报告存在且含判定 + 关键 sha
  const mdOk = !!(T.reportMd && T.reportMd.includes(VERDICT) && T.reportMd.includes(EXE_SHA))
  add('R02', mdOk, `mdBytes=${T.reportMd ? Buffer.byteLength(T.reportMd) : 0} hasVerdict=${T.reportMd ? T.reportMd.includes(VERDICT) : false} hasExeSha=${T.reportMd ? T.reportMd.includes(EXE_SHA) : false}`)

  // R03 EXE 字节数 + sha256
  add('R03', T.exeBytes === EXE_BYTES && T.exeSha === EXE_SHA,
    `bytes=${T.exeBytes} expect=${EXE_BYTES} sha=${T.exeSha ? T.exeSha.slice(0, 12) + '…' : 'null'}`)

  // R04 EXE 前 2 字节 = MZ
  add('R04', T.exeHeader2 === '4d5a', `header2Hex=${T.exeHeader2} expect=4d5a`)

  // R05 5 项守卫基线零改写
  const gBad = Object.keys(GUARD_BASELINE).filter((p) => T.guards[p] !== GUARD_BASELINE[p])
  add('R05', gBad.length === 0, `guards=${Object.keys(GUARD_BASELINE).length} zeroRewrite=${Object.keys(GUARD_BASELINE).length - gBad.length} bad=${gBad.length ? gBad.join(',') : 'none'}`)

  // R06 证据链 2 份零改写
  const cBad = Object.keys(CHAIN_BASELINE).filter((p) => T.chain[p] !== CHAIN_BASELINE[p])
  add('R06', cBad.length === 0, `chain=${Object.keys(CHAIN_BASELINE).length} zeroRewrite=${Object.keys(CHAIN_BASELINE).length - cBad.length} bad=${cBad.length ? cBad.join(',') : 'none'}`)

  // R07 jsonCount 口径
  add('R07', T.jsonCountAll === 19 && T.jsonCountScan === 17,
    `all=${T.jsonCountAll} expect=19 scan=${T.jsonCountScan} expect=17`)

  // R08 主索引未 append + 全文 sha 未变
  add('R08', T.decisionListHas1222 === 0 && T.decisionListSha === GUARD_BASELINE['docs/DECISION-LIST.md'],
    `has12.22=${T.decisionListHas1222} fullShaMatch=${T.decisionListSha === GUARD_BASELINE['docs/DECISION-LIST.md']}`)

  // R09 6 份历史证据零改写（白名单，不影响本轮新增判定证据）
  const eBad = Object.keys(EVIDENCE_BASELINE).filter((p) => T.evidence[p] !== EVIDENCE_BASELINE[p])
  add('R09', eBad.length === 0, `evidence=${Object.keys(EVIDENCE_BASELINE).length} zeroRewrite=${Object.keys(EVIDENCE_BASELINE).length - eBad.length} bad=${eBad.length ? eBad.join(',') : 'none'}`)

  // R10 .iss / build-setup.bat 零改写
  add('R10', T.iss === ISS_SHA && T.bat === BAT_SHA,
    `issMatch=${T.iss === ISS_SHA} batMatch=${T.bat === BAT_SHA}`)

  // R11 本轮零实施 / 不翻盘
  const ni = T.asset ? T.asset.noImplementation : null
  const niOk = !!(ni && ni.itemsRepaired === 0 && ni.gateReruns === 0 && ni.decisionListAppended === false && ni.gitAddCommitPush === false && ni.externalTransfer === false)
  add('R11', niOk, `itemsRepaired=${ni ? ni.itemsRepaired : 'null'} gateReruns=${ni ? ni.gateReruns : 'null'} dlAppended=${ni ? ni.decisionListAppended : 'null'} git=${ni ? ni.gitAddCommitPush : 'null'} ext=${ni ? ni.externalTransfer : 'null'}`)

  // R12 QA 结论完整：2 项重要问题在册且未修复、阻断 0、无伪造 exe
  const qa = T.asset ? T.asset.qaVerification : null
  const findings = T.asset && Array.isArray(T.asset.findings) ? T.asset.findings : []
  const important = findings.filter((f) => f.severity === '重要')
  const allUnfixed = important.every((f) => f.status && f.status.includes('未修复'))
  const qaOk = !!(qa && qa.blocking === 0 && qa.important === 2 && qa.noFakeExe === true && important.length === 2 && allUnfixed)
  add('R12', qaOk, `blocking=${qa ? qa.blocking : 'null'} important=${qa ? qa.important : 'null'} noFakeExe=${qa ? qa.noFakeExe : 'null'} importantFindings=${important.length} unfixed=${allUnfixed}`)

  const passed = rules.filter((r) => r.pass).length
  return {
    verdict: passed === rules.length ? VERDICT : 'SETUP_EXE_VERDICT_FAILED',
    rules,
    passed,
    total: rules.length,
    metrics: {
      filesScanned: 3 + Object.keys(GUARD_BASELINE).length + Object.keys(CHAIN_BASELINE).length + Object.keys(EVIDENCE_BASELINE).length + 2,
      extractions: extractions.length,
      extractionsWithHits: extractions.length - zero.length,
      extractionsZeroHits: zero,
      contentHits,
      findingsDisclosed: findings.length,
      rulesTotal: rules.length
    }
  }
}

const MUTATIONS = [
  { id: 'M01', target: 'R03', apply: (t) => { t.exeSha = 'deadbeef' } },
  { id: 'M02', target: 'R03', apply: (t) => { t.exeBytes = 1 } },
  { id: 'M03', target: 'R04', apply: (t) => { t.exeHeader2 = '504b' } },
  { id: 'M04', target: 'R05', apply: (t) => { t.guards['server/data/state-T-1001.json'] = 'deadbeef' } },
  { id: 'M05', target: 'R06', apply: (t) => { t.chain['docs/DEPLOY-GATE-ISOLATED-2026-11-26.json'] = 'deadbeef' } },
  { id: 'M06', target: 'R07', apply: (t) => { t.jsonCountScan = 18 } },
  { id: 'M07', target: 'R08', apply: (t) => { t.decisionListHas1222 = 1 } },
  { id: 'M08', target: 'R09', apply: (t) => { t.evidence['installer/evidence/SETUP-BUILD-VERDICT-2026-12-01.json'] = 'deadbeef' } },
  { id: 'M09', target: 'R11', apply: (t) => { if (t.asset && t.asset.noImplementation) t.asset.noImplementation.itemsRepaired = 2 } }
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
  assetId: 'WINDOWS-SETUP-EXE-BUILD-2026-12-02',
  exe: { path: 'installer/MOFENG-RDP-Setup-2.1.0.exe', bytes: T.exeBytes, sha256: T.exeSha, header2Hex: T.exeHeader2 },
  rules: result.rules,
  rulesPassed: result.passed,
  rulesTotal: result.total,
  metrics: result.metrics,
  mutationSelfTest: { total: MUTATIONS.length, detected: mutationsDetected, negativeControlPass, probeSensitive, details: mutationResults },
  zeroImplementation: !!(T.asset && T.asset.noImplementation),
  decisionListAppended: T.decisionListHas1222 > 0,
  releaseCaliber: '内测 / 演示版，未达正式生产发布门槛',
  watermark: '供参考 · 不替代人工放行 / 确认'
}

console.log('[setup-exe-verdict] verdict=' + result.verdict)
console.log('[setup-exe-verdict] rules=' + result.passed + '/' + result.total)
console.log('[setup-exe-verdict] metrics=' + JSON.stringify(result.metrics))
for (const r of result.rules) console.log('  [' + (r.pass ? 'PASS' : 'FAIL') + '] ' + r.id + ' :: ' + r.detail)
console.log('[setup-exe-verdict] mutations=' + mutationsDetected + '/' + MUTATIONS.length + ' detected; negativeControl=' + (negativeControlPass ? 'PASS' : 'FAIL') + '; probeSensitive=' + probeSensitive)

if (!CHECK_ONLY) {
  const out = rp('installer/evidence/SETUP-EXE-VERDICT-2026-12-02.json')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(payload, null, 2) + '\n', 'utf8')
  console.log('[setup-exe-verdict] OUT=' + out)
} else {
  console.log('[setup-exe-verdict] OUT=(check-only, 未写文件)')
}

const ok = result.verdict === VERDICT && probeSensitive
process.exit(ok ? 0 : 1)
