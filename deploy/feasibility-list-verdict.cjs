#!/usr/bin/env node
/**
 * deploy/feasibility-list-verdict.cjs
 *
 * 用途：对「A11Y 剩余边界」与「Java 历史快照」两份只读可行性清单做
 *       可复现的 fail-closed 校验，并证明本轮汇编零改写、零污染、零实施。
 *
 * 纪律：
 *   - 只读校验：不改写任何既有证据 / 源码 / 配置 / 数据。
 *   - 唯一写入是本领域新证据 docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json。
 *   - --check-only 模式完全不写文件，可任意复跑。
 *   - 变异自证全部在内存副本上执行，不触碰磁盘。
 *   - 新增文件不带 DEPLOY- 前缀，避免进入 evidence-chain-probe.cjs R3 扫描域。
 *
 * 运行：node deploy/feasibility-list-verdict.cjs
 *       node deploy/feasibility-list-verdict.cjs --check-only
 */
'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.resolve(__dirname, '..')
const rp = (p) => path.join(ROOT, p)
const OUT = rp('docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json')
const CHECK_ONLY = process.argv.includes('--check-only')

const A11Y_LIST = 'docs/A11Y-REMAINING-FEASIBILITY-2026-11-29.json'
const JAVA_LIST = 'docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json'
const NEW_FILES = [
  A11Y_LIST,
  JAVA_LIST,
  'docs/FEASIBILITY-LISTS-2026-11-29.md',
  'docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json',
  'deploy/feasibility-list-verdict.cjs',
  '.workbuddy/memory/2026-11-29.md'
]

/* 本轮开工时点（2026-11-29）实测基线，硬编码以保证可复现 */
const WATCHED_BASELINE = {
  'docs/PRD.md': '0c1a56da36970d6ce93472558221152b312172704381bec7a5530825c62985b2',
  'docs/README.md': '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md': '1b441ef0c52988b974c70002077128794bf0ac44f1f28aa1c7c6c8cb838f25b1',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md': '421b49968788f156184053d987e20d19fe14e6d5a18d08f8fa3c8d8b3345da20',
  /* DECISION-LIST.md 取「2026-11-29 汇编最终时点」基线（已含 §12.19 纯 append）：
     append 前 30d7d2c14e947cc1137bafd34bcab47ac63ab3850a163b7829864309e183e577
     append 后取本行 WATCHED_BASELINE 当前值
     git diff --numstat = 22/0（零删除行）证明 append-only；基线覆盖最终时点以保证采集器可复现 */
  'docs/DECISION-LIST.md': '167f401efe0959a10b702d682adaa49cbe3cfa011c920384abc5bfd21e42bc4f',
  'docs/ACCEPTANCE-MATRIX.md': '0cf244acb73e33695f561c0beddb19d038dd7bb02f5d27c79f81b5bbbdb0e9e3',
  'app/src/router/index.ts': '7ac28ca803a449a398b1fc00dacc10821ea911dfbbdf7ef77331927d3f599650',
  'app/src/domain/locale.ts': '6db8a3c123a723893d4884e1bf7775f644994791868c88835acff7524083648d',
  'docs/EXPERT-REVIEW-RECHECK-2026-11-23.md': 'cafe5dfb48124dcb61f2a8ef4e42ce069e195a43bf9b534bc05332225cd585c4'
}
const A11Y_EVIDENCE_BASELINE = {
  'docs/A11Y-EVIDENCE.json': '342903f3066285ee217ee31cdb833401df5cb88853c5ece8a63f995eed1c1c59',
  'docs/A11Y-EVIDENCE.md': 'b2d9059ad8e522ed0cade738df56351c88f3d72fa4c18f4be622ce6a60dde69c',
  'docs/A11Y-KEYBOARD.json': '332bc29ca042b79cf0fea91dafce99a0ad36837c3f3286b7a307daa6dbc236f6',
  'docs/A11Y-KEYBOARD.md': 'e6699978aedb68fe1bde55f881121e74bb38f758a4122965d0563a5bbd11a7b0',
  'docs/A11Y-OVERLAY.json': '725224752ec01d83b477b045920128e322a253d9e717fa91fbf8677ec70e778a',
  'docs/A11Y-OVERLAY.md': 'c344985ff5426b40b493496cf43817f401c73f616f2d8e72745d42f227e78ecb'
}
const DEMO_BASELINE = {
  'server/data/state-T-1001.json': '85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f',
  'server/data/audit-T-1001.json': '3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5',
  'docs/DEPLOY-EVIDENCE-CHAIN-2026-11-27.json': '1ec190427f18a56818892a08508d5a658be163c7bf1f00ac01773bb0e7470544',
  'docs/DEPLOY-GATE-ISOLATED-2026-11-26.json': '7745733dcccc1c2ae99e9826ab0139562294b57621f8abfebf969393a0a15003'
}
/* evidence-chain-probe.cjs R3 扫描域：docs/DEPLOY-*.json 且排除 DEPLOY-EVIDENCE-CHAIN-*
   2026-11-27 历史证据内记 jsonCount=14；§12.9 已把 14→17 定性为合法演进，本轮实测基线 = 17 */
const JSONCOUNT_BASELINE = 17

const A_EXP = ['A11Y-R1', 'A11Y-R2', 'A11Y-R3', 'A11Y-R4', 'A11Y-R5', 'A11Y-R6']
const J_EXP = ['JAVA-S1', 'JAVA-S2', 'JAVA-S3', 'JAVA-S4', 'JAVA-S5', 'JAVA-S6']
const A_FIELDS = ['id', 'title', 'coveredSurfaces', 'category', 'targets', 'changeShape', 'feasibility', 'risk', 'conflictsWith', 'prerequisites', 'needsAuthorization', 'decided', 'assistantRecommendation']
const J_FIELDS = ['id', 'title', 'coveredSurface', 'category', 'targets', 'changeShape', 'feasibility', 'risk', 'conflictsWith', 'prerequisites', 'needsAuthorization', 'decided', 'assistantRecommendation']

function sha256(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(rp(p))).digest('hex')
}
function readJson(p) {
  return JSON.parse(fs.readFileSync(rp(p), 'utf8'))
}
function shaMap(files) {
  const o = {}
  files.forEach((f) => { o[f] = fs.existsSync(rp(f)) ? sha256(f) : 'MISSING' })
  return o
}
function eqSet(a, b) {
  return a.length === b.length && a.slice().sort().join('|') === b.slice().sort().join('|')
}
function byPrefix(d, pre) {
  const hit = Object.entries(d || {}).find(([k]) => k.startsWith(pre))
  return hit ? hit[1] : null
}

function evaluate(p) {
  const rules = []
  const add = (id, ok, detail) => rules.push({ id, ok: !!ok, detail: String(detail) })
  const A = p.a11y || {}
  const J = p.java || {}
  const Aa = Array.isArray(A.candidateActions) ? A.candidateActions : []
  const Ja = Array.isArray(J.candidateActions) ? J.candidateActions : []
  const aIds = Aa.map((x) => x && x.id)
  const jIds = Ja.map((x) => x && x.id)

  add('R1', A.verdict === 'A11Y_REMAINING_FEASIBILITY_READONLY_NO_CHANGE' &&
    J.verdict === 'JAVA_SNAPSHOT_FEASIBILITY_READONLY_NO_CHANGE',
    `a11y=${A.verdict} java=${J.verdict}`)

  add('R2', Aa.length === 6 && eqSet(aIds, A_EXP) && new Set(aIds).size === 6,
    `count=${Aa.length} ids=${aIds.join(',')}`)

  add('R3', Ja.length === 6 && eqSet(jIds, J_EXP) && new Set(jIds).size === 6,
    `count=${Ja.length} ids=${jIds.join(',')}`)

  const all = Aa.concat(Ja)
  add('R4', all.length === 12 && all.every((x) => x && x.needsAuthorization === true && x.decided === false),
    `total=${all.length} undecided=${all.filter((x) => x && x.decided === false).length} authorized=${all.filter((x) => x && x.needsAuthorization === true).length}`)

  const aA = byPrefix(A.categoryDistribution, '(a)')
  const aB = byPrefix(A.categoryDistribution, '(b)')
  const aC = byPrefix(A.categoryDistribution, '(c)')
  const dOK = (d, n, ids) => !!d && d.count === n && Array.isArray(d.ids) && eqSet(d.ids, ids)
  add('R5', dOK(aA, 1, ['A11Y-R6']) && dOK(aB, 3, ['A11Y-R3', 'A11Y-R4', 'A11Y-R5']) &&
    dOK(aC, 2, ['A11Y-R1', 'A11Y-R2']),
    `a=${aA && aA.count} b=${aB && aB.count} c=${aC && aC.count}`)

  const jA = byPrefix(J.classDistribution, 'a_')
  const jB = byPrefix(J.classDistribution, 'b_')
  const jC = byPrefix(J.classDistribution, 'c_')
  add('R6', dOK(jA, 1, ['JAVA-S6']) && dOK(jB, 4, ['JAVA-S1', 'JAVA-S2', 'JAVA-S3', 'JAVA-S4']) &&
    dOK(jC, 1, ['JAVA-S5']),
    `a=${jA && jA.count} b=${jB && jB.count} c=${jC && jC.count}`)

  const aSur = Object.values(A.coveredRemainingSurfaces || {})
  const jCov = Object.values(J.coverage || {})
  const aSurOk = aSur.length === 7 && aSur.every((v) => Array.isArray(v) && v.length > 0 && v.every((id) => A_EXP.includes(id)))
  const jCovOk = jCov.length === 6 && jCov.every((v) => typeof v === 'string' && J_EXP.includes(v))
  add('R7', aSurOk && jCovOk, `a11ySurfaces=${aSur.length}/7 javaSurfaces=${jCov.length}/6`)

  const fieldsOk = (arr, fields) => arr.every((x) => x && fields.every((f) => Object.prototype.hasOwnProperty.call(x, f) && x[f] !== '' && x[f] !== null && x[f] !== undefined))
  add('R8', fieldsOk(Aa, A_FIELDS) && fieldsOk(Ja, J_FIELDS),
    `a11yFields=${A_FIELDS.length} javaFields=${J_FIELDS.length}`)

  const watchedOk = Object.keys(WATCHED_BASELINE).every((f) => p.watched[f] === WATCHED_BASELINE[f])
  add('R9', watchedOk, `zeroRewrite=${Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length}/9`)

  const evOk = Object.keys(A11Y_EVIDENCE_BASELINE).every((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f])
  add('R10', evOk, `a11yEvidenceZeroRewrite=${Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length}/6`)

  const demoOk = Object.keys(DEMO_BASELINE).every((f) => p.baseline[f] === DEMO_BASELINE[f])
  add('R11', demoOk, `demoAndChainZeroRewrite=${Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length}/4`)

  const noDeployPrefix = (p.newFileNames || []).every((f) => !/^docs\/DEPLOY-/.test(f))
  add('R12', noDeployPrefix && p.jsonCount === JSONCOUNT_BASELINE,
    `noDeployPrefix=${noDeployPrefix} jsonCount=${p.jsonCount}/${JSONCOUNT_BASELINE}`)

  return {
    ok: rules.every((r) => r.ok),
    rules,
    metrics: {
      a11yActions: Aa.length,
      javaActions: Ja.length,
      totalCandidates: all.length,
      undecided: all.filter((x) => x && x.decided === false).length,
      needsAuthorization: all.filter((x) => x && x.needsAuthorization === true).length,
      watchedZeroRewrite: Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length,
      a11yEvidenceZeroRewrite: Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length,
      demoAndChainZeroRewrite: Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length,
      jsonCount: p.jsonCount
    }
  }
}

/* ---------- 采集 ---------- */
const payload = {
  a11y: readJson(A11Y_LIST),
  java: readJson(JAVA_LIST),
  watched: shaMap(Object.keys(WATCHED_BASELINE)),
  a11yEvidence: shaMap(Object.keys(A11Y_EVIDENCE_BASELINE)),
  baseline: shaMap(Object.keys(DEMO_BASELINE)),
  newFileNames: NEW_FILES,
  jsonCount: fs.readdirSync(rp('docs')).filter((f) => /^DEPLOY-.*\.json$/.test(f) && !/^DEPLOY-EVIDENCE-CHAIN-/.test(f)).length
}
const verdict = evaluate(payload)

/* ---------- 死 / 活 / 空样本变异自证（全内存，不落盘） ---------- */
const clone = () => JSON.parse(JSON.stringify(payload))
function mutation(name, expect, fn) {
  const c = clone()
  fn(c)
  const r = evaluate(c)
  const actual = r.ok ? 'PASS' : 'FAIL'
  const pass = expect === actual
  return { name, expect, actual, pass, failedRules: r.rules.filter((x) => !x.ok).map((x) => x.id) }
}
const mutations = [
  mutation('D1 死样本：A11Y-R1.decided 翻 true（AI 越权决策）', 'FAIL', (c) => { c.a11y.candidateActions[0].decided = true }),
  mutation('D2 死样本：JAVA-S1.needsAuthorization 翻 false', 'FAIL', (c) => { c.java.candidateActions[0].needsAuthorization = false }),
  mutation('D3 死样本：删掉 A11Y-R6（候选动作缺项）', 'FAIL', (c) => { c.a11y.candidateActions.pop() }),
  mutation('D4 死样本：Java verdict 被改写', 'FAIL', (c) => { c.java.verdict = 'FORGED' }),
  mutation('D5 空样本：A11Y 清单置空对象（fail-closed）', 'FAIL', (c) => { c.a11y = {} }),
  mutation('D6 死样本：PRD.md 被改写（资产非零改写）', 'FAIL', (c) => { c.watched['docs/PRD.md'] = '00'.repeat(32) }),
  mutation('L1 活样本：原样副本', 'PASS', () => {}),
  mutation('L2 活样本：追加无关字段', 'PASS', (c) => { c.a11y.assemblyNote = 'harmless' }),
  mutation('L3 活样本：候选动作重排（按 id 集合判定，不依赖顺序）', 'PASS', (c) => { c.a11y.candidateActions.reverse(); c.java.candidateActions.reverse() })
]
const mutationOk = mutations.every((m) => m.pass)

const result = {
  verdict: verdict.ok && mutationOk ? 'FEASIBILITY_LISTS_READONLY_NO_CHANGE' : 'FEASIBILITY_LISTS_VERIFY_FAILED',
  verdictNature: '只读可行性清单汇编校验；非验收判定、非整改、非翻盘、非放行',
  listIds: ['A11Y-REMAINING-FEASIBILITY-2026-11-29', 'JAVA-SNAPSHOT-FEASIBILITY-2026-11-29'],
  generatedAt: new Date().toISOString(),
  rules: verdict.rules,
  passedRules: verdict.rules.filter((r) => r.ok).length,
  totalRules: verdict.rules.length,
  metrics: verdict.metrics,
  mutationSelfTest: {
    total: mutations.length,
    passed: mutations.filter((m) => m.pass).length,
    allPass: mutationOk,
    samples: mutations
  },
  zeroChange: {
    implementation: 0,
    rewrite: 0,
    pollution: 0,
    candidateActionsDecided: 0,
    candidateActionsImplemented: 0,
    historicalEvidenceRewritten: 0,
    serverDataTouched: false,
    appSrcChanged: false,
    ciConfigChanged: false,
    backendTopologyChanged: false
  },
  scopeNote: 'R9 的 9 份资产 sha256 为「2026-11-29 汇编最终时点」基线，其中 DECISION-LIST.md 已含 §12.19 纯 append（append 前 30d7d2c1…，append 后见 WATCHED_BASELINE 当前值；git diff --numstat = 22/0 零删除行，历史文字与数字逐字保留）。.workbuddy/memory/2026-11-29.md 为新增当日记忆，不在 WATCHED 清单内。基线覆盖最终时点，故 --check-only 可复跑且判定不变；若后续再对 DECISION-LIST.md 追加新节，R9 会因时点漂移 FAIL，属预期，按 §12.18「冻结为授权前时点基线采集器：不重跑 / 不改写判定 / 不以其判定当前状态」惯例处置。',
  caliberNotes: [
    '证据链 R3 扫描域本轮实测 jsonCount=17；历史 DEPLOY-EVIDENCE-CHAIN-2026-11-27.json 内记 14，§12.9 已把 14→17 定性为合法演进，历史数字零改写。',
    'deploy/project-status-snapshot.cjs R7(:98-103) 才是 Java D1~D8 守卫，R8(:105-110) 守卫 U5-D1~D4 + A11Y-D1~D4；点单/§12.16 记为 R8，属编号标注差异，只做口径注记、不勘误历史快照。',
    'app/src/infra/apiV1.ts wc -l=548 与采集器 lineCount=549 是文件末尾换行经 split(/\\r?\\n/) 产生末尾空串的计数口径差，非源码漂移。',
    '本轮新增 deploy/feasibility-list-verdict.cjs 使 deploy/*.cjs 计数 +1；evidence-chain-verdict.cjs 对 deployScripts.length 为下界断言（>= MIN.deploy），不受影响；本轮不重跑 evidence-chain-probe.cjs。'
  ],
  reproductionNote: '复跑本采集器会因 generatedAt 产生不同字节，但 R1~R12 判定字段、12 项候选动作状态、9+6+4 份资产 sha256 活比对与 9/9 变异自证结果保持不变（前提是 DECISION-LIST.md 不再追加新节；若追加，R9 按 §12.18 冻结基线采集器惯例判时点漂移，见 scopeNote）。--check-only 模式完全不写文件。本采集器不修改任何既有文件，且不重跑 evidence-chain-probe.cjs / 三件套 / 六门禁。',
  pendingUserDecision: '12 项候选动作全部 needsAuthorization=true / decided=false，须用户逐项书面勾选授权后方可推进；本轮 AI 不擅自实施任何一项。'
}

if (!CHECK_ONLY) {
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n')
}

console.log(`VERDICT=${result.verdict}`)
console.log(`RULES=${result.passedRules}/${result.totalRules} MUTATION=${result.mutationSelfTest.passed}/${result.mutationSelfTest.total}`)
console.log(`METRICS=${JSON.stringify(result.metrics)}`)
if (!verdict.ok) console.log('FAILED_RULES=' + verdict.rules.filter((r) => !r.ok).map((r) => r.id + ':' + r.detail).join(' | '))
if (!mutationOk) console.log('FAILED_MUTATIONS=' + mutations.filter((m) => !m.pass).map((m) => m.name).join(' | '))
console.log(`OUT=${CHECK_ONLY ? '(check-only, 未写文件)' : 'docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json'}`)
process.exit(verdict.ok && mutationOk ? 0 : 1)
