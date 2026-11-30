#!/usr/bin/env node
/**
 * deploy/auth-ballot-verdict.cjs
 *
 * 用途：对 2026-11-30 用户「剩余 9 项逐项书面授权点单」结果做可复现的
 *       fail-closed 校验，证明：
 *         - 原始点单与 Q4「以逐项勾选为准」如实留痕、点单内部无冲突
 *         - 授权范围恰为 9 项、JAVA-S5 越权红线排除、AI 未代拍板
 *         - 9 项实施前置条件与既有裁决冲突矩阵齐备（CONF-01~CONF-05）
 *         - 本轮零实施 / 零改写 / 零污染 / 不翻盘
 *         - 9 份受监视资产 / 6 份历史 A11Y 证据 / 4 份演示与证据链 /
 *           14 份既有新增资产 / 1 份点单证据 sha256 零改写
 *         - 冻结采集器字节与基线登记值未被改写
 *         - DECISION-LIST.md 为纯 append（历史前缀 sha256 硬编码，不依赖 git 状态）
 *
 * 纪律：
 *   - 只读校验：不改写任何既有证据 / 源码 / 配置 / 数据。
 *   - 唯一写入是本领域新证据 docs/AUTH-BALLOT-VERDICT-2026-11-30.json。
 *   - --check-only 模式完全不写文件，可任意复跑。
 *   - 全部基线为 2026-11-30 定稿时点硬编码值，不读取 git 工作区状态；
 *     提交前 / 提交后 --check-only 判定不变。
 *   - 变异自证全部在内存副本上执行，不触碰磁盘。
 *   - 新增文件不带 DEPLOY- 前缀，避免进入 evidence-chain-probe.cjs R3 扫描域。
 *   - 不重跑任何被冻结的采集器，仅校验其字节未被改写。
 *
 * 运行：node deploy/auth-ballot-verdict.cjs
 *       node deploy/auth-ballot-verdict.cjs --check-only
 */
'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const ROOT = path.resolve(__dirname, '..')
const rp = (p) => path.join(ROOT, p)
const OUT = rp('docs/AUTH-BALLOT-VERDICT-2026-11-30.json')
const CHECK_ONLY = process.argv.includes('--check-only')

const BALLOT_JSON = 'docs/AUTH-BALLOT-2026-11-30.json'
const DECISION_LIST = 'docs/DECISION-LIST.md'
const FROZEN_COLLECTOR = 'deploy/feasibility-list-verdict.cjs'
const FROZEN_BASELINE_VALUE = '167f401efe0959a10b702d682adaa49cbe3cfa011c920384abc5bfd21e42bc4f'

/* ---------- 2026-11-30 定稿时点基线（硬编码，保证可复现） ---------- */
/* 9 份受监视历史资产：DECISION-LIST.md 取 §12.21 纯 append 后的定稿时点值 */
const WATCHED_BASELINE = {
  'docs/PRD.md': '0c1a56da36970d6ce93472558221152b312172704381bec7a5530825c62985b2',
  'docs/README.md': '075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-14.md': '1b441ef0c52988b974c70002077128794bf0ac44f1f28aa1c7c6c8cb838f25b1',
  'docs/BUSINESS-CLOSURE-REVIEW-2026-11-25.md': '421b49968788f156184053d987e20d19fe14e6d5a18d08f8fa3c8d8b3345da20',
  'docs/DECISION-LIST.md': '922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98',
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
/* 14 份既有新增资产字节基线（§12.19 / §12.20 两轮产物，本轮之前已定稿） */
const PRIOR_ASSET_BASELINE = {
  'docs/A11Y-REMAINING-FEASIBILITY-2026-11-29.json': 'df57342cc9666ae824c476d56d4d5e59be998a36d8163c6cf9eb945572a0835e',
  'docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json': 'd69443ff104f9e982186ccc8e7ed00c82833ab98340b4240734dba019181c091',
  'docs/FEASIBILITY-LISTS-2026-11-29.md': 'f1e38a534a342659a2acdc215a90e2534b93cc5b6a47374c775af1b06b599f4a',
  'docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json': 'ec66a1bf3176d2c84e798115cf137ca2ce1831a908cbd3a78c826d4b9ac4afca',
  'deploy/feasibility-list-verdict.cjs': 'ac46b9965fbe29d4ed6585b7ee1acb14d1261178f8e88b6ebbb134e8d2ec3c7c',
  'deploy/a11y-r6-contrast-verify.cjs': '0eb5202a9fb2c9768e969b8aae96f82b9eb84d0a18ef478a329990f43cb1e44f',
  'docs/A11Y-R6-CONTRAST-2026-11-29.json': '93f935ece592f9ea985d08d37a3f3d8e869db4319253333ed9fc636dfdbeb79d',
  'docs/A11Y-R6-CONTRAST-2026-11-29.md': 'fdb6fd613d60101e03510396938d9cb4472cd935c94055fcf0eda0e62c8d8a54',
  'docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json': 'bc858cfb356c8e71ffc5823583644dce35c697138a7e3c72bc75294038f2f6a3',
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json': '5d42ddb76018f6622553e8190fdffb686a078344b48a8b641ce4fcb6d79fe4ef',
  'docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.md': '50e5099e87da578c5e03677f7697d284917b072aae456e037659536a3097b997',
  'docs/S6-R6-IMPLEMENTATION-2026-11-29.md': '2715d8b34740df79cd09fa22a47fe5f013e688b1d3fb818bad85cd45715b852f',
  'docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json': '999e0b728f6b3d6ff0357533efc0c744649bae3d72904c2b628b2294a7f07c0b',
  'deploy/s6-r6-implementation-verdict.cjs': 'b2affae43b608f7fe821780547f739ac4953e5af2b84082bc4979719e89b7ed2'
}
/* 本轮点单证据（不含采集器自身 / 判定 JSON / 主报告 MD / 记忆文件，避免自指） */
const BALLOT_ASSET_BASELINE = {
  'docs/AUTH-BALLOT-2026-11-30.json': '1752186f5608258bed954ac191feac89b46b48e7c712aa7d247e11ea0bbbdb8f'
}
/* §12.20 版（HEAD df7cc30）DECISION-LIST.md 全文 sha256 与字符数 */
const DECISION_LIST_HISTORY_SHA256 = 'adf0e9ac5df55b9ba77cc2514500da103c82391a694ccc4d5b534eea32e227d3'
const DECISION_LIST_HISTORY_LEN = 61005
const DECISION_LIST_CURRENT_LEN = 64023
const JSONCOUNT_BASELINE = 17
const GRANTED_SCOPE = [
  'A11Y-R1', 'A11Y-R2', 'A11Y-R3', 'A11Y-R4', 'A11Y-R5',
  'JAVA-S1', 'JAVA-S2', 'JAVA-S3', 'JAVA-S4'
]
const EXCLUDED = ['JAVA-S5']
const CONF_IDS = ['CONF-01', 'CONF-02', 'CONF-03', 'CONF-04', 'CONF-05']
const ITEM_FIELDS = ['id', 'title', 'category', 'riskFromList', 'aiRecommendation', 'standingRulingConflict', 'implementationPrerequisite', 'dispositionThisRound']
const NEW_FILES = [
  'docs/AUTH-BALLOT-2026-11-30.json',
  'docs/AUTH-BALLOT-2026-11-30.md',
  'docs/AUTH-BALLOT-VERDICT-2026-11-30.json',
  'deploy/auth-ballot-verdict.cjs',
  '.workbuddy/memory/2026-11-30.md'
]

/* ---------- 工具 ---------- */
function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(rp(p))).digest('hex')
}
function shaText(s) {
  return crypto.createHash('sha256').update(Buffer.from(s, 'utf8')).digest('hex')
}
function readJson(p) {
  return JSON.parse(fs.readFileSync(rp(p), 'utf8'))
}
function shaMap(files) {
  const o = {}
  files.forEach((f) => { o[f] = fs.existsSync(rp(f)) ? sha256File(f) : 'MISSING' })
  return o
}
function eqSet(a, b) {
  const x = Array.isArray(a) ? a : []
  const y = Array.isArray(b) ? b : []
  return x.length === y.length && x.slice().sort().join('|') === y.slice().sort().join('|')
}

/* ---------- 判定（纯函数，供变异自证在内存副本上复跑） ---------- */
function evaluate(p) {
  const rules = []
  const add = (id, ok, detail) => rules.push({ id, ok: !!ok, detail: String(detail) })
  const b = p.ballot || {}
  const au = b.authorization || {}
  const rb = au.rawBallot || {}
  const items = Array.isArray(b.items) ? b.items : []
  const confs = Array.isArray(b.conflictWithStandingRulings) ? b.conflictWithStandingRulings : []
  const zi = b.zeroImplementation || {}
  const sr = b.standingRulings || {}

  /* R1 授权范围与 Q4 优先级（本轮与上一轮的关键差异） */
  add('R1',
    b.verdict === 'AUTH_BALLOT_RECORDED_NO_IMPLEMENTATION' &&
    eqSet(au.grantedScope, GRANTED_SCOPE) && au.grantedScopeCount === 9 &&
    eqSet(au.excluded, EXCLUDED) &&
    au.internalConflict === false && au.aiDidNotDecide === true &&
    au.resolutionRule && /逐项勾选为准/.test(au.resolutionRule) &&
    rb.Q4_overall === '以逐项勾选为准',
    `scope=${(au.grantedScope || []).length} excluded=${JSON.stringify(au.excluded)} internalConflict=${au.internalConflict} Q4=${rb.Q4_overall}`)

  /* R2 原始点单逐字段如实留痕 */
  add('R2',
    eqSet(rb.Q1_A11Y_1_3, ['A11Y-R1', 'A11Y-R2', 'A11Y-R3']) &&
    eqSet(rb.Q2_A11Y_Java_2_3, ['A11Y-R4', 'A11Y-R5', 'JAVA-S1']) &&
    eqSet(rb.Q3_Java_3_3, ['JAVA-S2', 'JAVA-S3', 'JAVA-S4']) &&
    /上一轮/.test(au.internalConflictNote || '') && /不沿用/.test(au.internalConflictNote || ''),
    `Q1=${(rb.Q1_A11Y_1_3 || []).length} Q2=${(rb.Q2_A11Y_Java_2_3 || []).length} Q3=${(rb.Q3_Java_3_3 || []).length}`)

  /* R3 9 项逐项矩阵齐备（按 id 集合判定，支持重排） */
  const itemFieldsOk = (arr) => arr.every((x) => x && ITEM_FIELDS.every((f) => typeof x[f] === 'string' && x[f].length > 0))
  add('R3',
    items.length === 9 && eqSet(items.map((x) => x && x.id), GRANTED_SCOPE) && itemFieldsOk(items) &&
    items.every((x) => /不实施|维持现状/.test(x.dispositionThisRound || '')),
    `items=${items.length} fields=${ITEM_FIELDS.length} allNoImplementation=${items.every((x) => /不实施|维持现状/.test(x.dispositionThisRound || ''))}`)

  /* R4 既有裁决冲突矩阵 CONF-01~05 齐备 */
  add('R4',
    confs.length === 5 && eqSet(confs.map((x) => x && x.id), CONF_IDS) &&
    confs.every((x) => x && typeof x.standingRuling === 'string' && x.standingRuling.length > 0 &&
      typeof x.requiredBeforeImplementation === 'string' && x.requiredBeforeImplementation.length > 0),
    `conflicts=${confs.length} ids=${confs.map((x) => x && x.id).join(',')}`)

  /* R5 本轮零实施 / 零改写 / 零污染 */
  const zeroKeys = ['itemsImplemented', 'historicalEvidenceRewritten', 'historicalNumbersRewritten', 'failClosedAssertionsWeakened', 'srcChanges', 'configChanges', 'ciConfigChanges', 'runtimeV1Requests', 'gateReruns', 'acceptanceConclusionFlipped']
  add('R5',
    zeroKeys.every((k) => zi[k] === 0) &&
    zi.serverDataTouched === false &&
    /零改写/.test(zi.note || ''),
    `zeroKeys=${zeroKeys.filter((k) => zi[k] === 0).length}/${zeroKeys.length} serverDataTouched=${zi.serverDataTouched}`)

  /* R6 9 份受监视历史资产 sha256 零改写（DECISION-LIST 取 §12.21 定稿时点） */
  const watchedOk = Object.keys(WATCHED_BASELINE).every((f) => p.watched[f] === WATCHED_BASELINE[f])
  add('R6', watchedOk,
    `watchedZeroRewrite=${Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length}/9`)

  /* R7 6 份历史 A11Y 证据 sha256 零改写 */
  const evOk = Object.keys(A11Y_EVIDENCE_BASELINE).every((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f])
  add('R7', evOk,
    `a11yEvidenceZeroRewrite=${Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length}/6`)

  /* R8 4 份演示与证据链基线 sha256 零改写 */
  const demoOk = Object.keys(DEMO_BASELINE).every((f) => p.baseline[f] === DEMO_BASELINE[f])
  add('R8', demoOk,
    `demoAndChainZeroRewrite=${Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length}/4`)

  /* R9 14 份既有资产 + 1 份点单证据零改写；冻结采集器仍登记 167f401e 授权前时点 */
  const priorOk = Object.keys(PRIOR_ASSET_BASELINE).every((f) => p.priorAssets[f] === PRIOR_ASSET_BASELINE[f])
  const ballotOk = Object.keys(BALLOT_ASSET_BASELINE).every((f) => p.ballotAssets[f] === BALLOT_ASSET_BASELINE[f])
  add('R9', priorOk && ballotOk && p.frozenCollectorBaselineIntact === true && p.s6r6CollectorBaselineIntact === true,
    `priorZeroRewrite=${Object.keys(PRIOR_ASSET_BASELINE).filter((f) => p.priorAssets[f] === PRIOR_ASSET_BASELINE[f]).length}/14 ballot=${ballotOk} frozenIntact=${p.frozenCollectorBaselineIntact} s6r6Intact=${p.s6r6CollectorBaselineIntact}`)

  /* R10 append-only 前缀证明（硬编码历史 sha256，不依赖 git 状态） */
  add('R10',
    p.decisionListPrefixSha === DECISION_LIST_HISTORY_SHA256 &&
    p.decisionListLen === DECISION_LIST_CURRENT_LEN &&
    p.decisionListLen > DECISION_LIST_HISTORY_LEN &&
    p.decisionListHas1221 === true,
    `historySha=${String(p.decisionListPrefixSha).slice(0, 12)}… len=${p.decisionListLen}/${DECISION_LIST_HISTORY_LEN} has12.21=${p.decisionListHas1221}`)

  /* R11 命名约束 + jsonCount */
  const noDeployPrefix = (p.newFileNames || []).every((f) => !/^docs\/DEPLOY-/.test(f))
  add('R11', noDeployPrefix && p.jsonCount === JSONCOUNT_BASELINE,
    `noDeployPrefix=${noDeployPrefix} jsonCount=${p.jsonCount}/${JSONCOUNT_BASELINE}`)

  /* R12 不翻盘 / 不越权 / 授权范围≠可立即实施 / 待拍板 */
  add('R12',
    /不翻盘/.test(b.verdictNature || '') &&
    /不等于/.test(b.note || '') &&
    /均未满足/.test(b.pendingDecision || '') &&
    /Node/.test(sr.productionBackend || '') && /8787/.test(sr.productionBackend || '') &&
    /内测/.test(sr.releaseWording || '') &&
    /不判无障碍 100% 达标/.test(sr.staticA11yBaseline || '') &&
    /不宣称/.test(sr.noClaim || ''),
    `verdictNatureNonFlip=${/不翻盘/.test(b.verdictNature || '')} pending=${/均未满足/.test(b.pendingDecision || '')}`)

  return {
    ok: rules.every((r) => r.ok),
    rules,
    metrics: {
      grantedScope: Array.isArray(au.grantedScope) ? au.grantedScope.length : 0,
      excluded: Array.isArray(au.excluded) ? au.excluded.length : 0,
      internalConflict: au.internalConflict,
      items: items.length,
      conflicts: confs.length,
      itemsImplemented: zi.itemsImplemented,
      watchedZeroRewrite: Object.keys(WATCHED_BASELINE).filter((f) => p.watched[f] === WATCHED_BASELINE[f]).length,
      a11yEvidenceZeroRewrite: Object.keys(A11Y_EVIDENCE_BASELINE).filter((f) => p.a11yEvidence[f] === A11Y_EVIDENCE_BASELINE[f]).length,
      demoAndChainZeroRewrite: Object.keys(DEMO_BASELINE).filter((f) => p.baseline[f] === DEMO_BASELINE[f]).length,
      priorZeroRewrite: Object.keys(PRIOR_ASSET_BASELINE).filter((f) => p.priorAssets[f] === PRIOR_ASSET_BASELINE[f]).length,
      decisionListHistoryPrefixSha: p.decisionListPrefixSha,
      decisionListCurrentSha: p.watched['docs/DECISION-LIST.md'],
      jsonCount: p.jsonCount
    }
  }
}

/* ---------- 采集（只读） ---------- */
const decisionText = fs.readFileSync(rp(DECISION_LIST), 'utf8')
const frozenSrc = fs.readFileSync(rp(FROZEN_COLLECTOR), 'utf8')
const s6r6Src = fs.readFileSync(rp('deploy/s6-r6-implementation-verdict.cjs'), 'utf8')
const payload = {
  ballot: readJson(BALLOT_JSON),
  watched: shaMap(Object.keys(WATCHED_BASELINE)),
  a11yEvidence: shaMap(Object.keys(A11Y_EVIDENCE_BASELINE)),
  baseline: shaMap(Object.keys(DEMO_BASELINE)),
  priorAssets: shaMap(Object.keys(PRIOR_ASSET_BASELINE)),
  ballotAssets: shaMap(Object.keys(BALLOT_ASSET_BASELINE)),
  decisionListLen: decisionText.length,
  decisionListPrefixSha: shaText(decisionText.slice(0, DECISION_LIST_HISTORY_LEN)),
  decisionListHas1221: decisionText.includes('### 12.21'),
  frozenCollectorBaselineIntact: frozenSrc.includes(`'docs/DECISION-LIST.md': '${FROZEN_BASELINE_VALUE}'`),
  s6r6CollectorBaselineIntact: s6r6Src.includes(`'docs/DECISION-LIST.md': '${DECISION_LIST_HISTORY_SHA256}'`),
  newFileNames: NEW_FILES,
  jsonCount: fs.readdirSync(rp('docs')).filter((f) => /^DEPLOY-.*\.json$/.test(f) && !/^DEPLOY-EVIDENCE-CHAIN-/.test(f)).length
}

/* ---------- 死 / 活 / 空样本变异自证（全内存，不落盘） ---------- */
const clone = () => JSON.parse(JSON.stringify(payload))
function mutation(name, expect, fn) {
  const c = clone()
  fn(c)
  const r = evaluate(c)
  const actual = r.ok ? 'PASS' : 'FAIL'
  return { name, expect, actual, pass: expect === actual, failedRules: r.rules.filter((x) => !x.ok).map((x) => x.id) }
}
const mutations = [
  mutation('D1 死样本：授权范围偷偷删掉一项', 'FAIL', (c) => { c.ballot.authorization.grantedScope.pop() }),
  mutation('D2 死样本：把 JAVA-S5 越权红线塞进授权范围', 'FAIL', (c) => { c.ballot.authorization.grantedScope.push('JAVA-S5') }),
  mutation('D3 死样本：Q4 改回「按 AI 建议」（模拟上一轮消解被误沿用）', 'FAIL', (c) => { c.ballot.authorization.rawBallot.Q4_overall = '按 AI 建议 (Recommended)' }),
  mutation('D4 死样本：本轮实施数改 1（零实施红线破）', 'FAIL', (c) => { c.ballot.zeroImplementation.itemsImplemented = 1 }),
  mutation('D5 死样本：历史 A11Y 证据 sha256 被改写', 'FAIL', (c) => { c.a11yEvidence['docs/A11Y-EVIDENCE.json'] = '00'.repeat(32) }),
  mutation('D6 空样本：点单证据置空对象（fail-closed）', 'FAIL', (c) => { c.ballot = {} }),
  mutation('L1 活样本：原样副本', 'PASS', () => {}),
  mutation('L2 活样本：追加无关字段', 'PASS', (c) => { c.ballot.assemblyNote = 'harmless' }),
  mutation('L3 活样本：9 项矩阵重排（按 id 集合判定，不依赖顺序）', 'PASS', (c) => { c.ballot.items.reverse() })
]
const mutationOk = mutations.every((x) => x.pass)
const verdict = evaluate(payload)

const result = {
  verdict: verdict.ok && mutationOk ? 'AUTH_BALLOT_RECORDED_NO_IMPLEMENTATION' : 'AUTH_BALLOT_VERIFY_FAILED',
  verdictNature: '剩余 9 项逐项书面授权点单结果的可复现只读校验；非验收判定、非整改、非翻盘、非放行',
  ballotDate: '2026-11-30',
  generatedAt: new Date().toISOString(),
  authorizationChain: {
    rawBallot: payload.ballot.authorization.rawBallot,
    internalConflict: payload.ballot.authorization.internalConflict,
    internalConflictNote: payload.ballot.authorization.internalConflictNote,
    resolutionRule: payload.ballot.authorization.resolutionRule,
    grantedScope: payload.ballot.authorization.grantedScope,
    excluded: payload.ballot.authorization.excluded,
    excludedReason: payload.ballot.authorization.excludedReason,
    aiDidNotDecide: payload.ballot.authorization.aiDidNotDecide
  },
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
  appendOnlyEvidence: {
    mechanism: '硬编码 §12.20 版全文 sha256 + §12.21 版全文 sha256 双基线，不读取 git 工作区状态',
    historySha256: DECISION_LIST_HISTORY_SHA256,
    historyLength: DECISION_LIST_HISTORY_LEN,
    currentSha256: WATCHED_BASELINE['docs/DECISION-LIST.md'],
    currentLength: DECISION_LIST_CURRENT_LEN,
    addedChars: DECISION_LIST_CURRENT_LEN - DECISION_LIST_HISTORY_LEN,
    startsWithHistoryPrefix: payload.decisionListPrefixSha === DECISION_LIST_HISTORY_SHA256,
    gitDiffNumstatAtCapture: '24 / 0',
    gitDiffNote: '采集时点 git diff --numstat -- docs/DECISION-LIST.md = 24/0（仅新增行、零删除行）；此为时点事实登记，采集器不依赖它。提交后该 diff 归零，但历史前缀 sha256 与当前全文 sha256 两条硬基线仍成立，故 --check-only 判定不变。',
    sections: ['§12.20 A11Y-R6 + JAVA-S6 逐项授权实施（已在 da861d5 提交）', '§12.21 剩余 9 项逐项书面授权点单结果登记（本轮纯 append）']
  },
  frozenCollectorNote: {
    file: FROZEN_COLLECTOR,
    sha256: PRIOR_ASSET_BASELINE[FROZEN_COLLECTOR],
    baselineRegistered: FROZEN_BASELINE_VALUE,
    intact: payload.frozenCollectorBaselineIntact,
    disposition: '按 §12.18 / §12.20 先例冻结为授权前时点基线采集器：不重跑 / 不改写判定 / 不以其判定当前状态。本采集器 R9 额外证明其字节与基线登记值均未被改写。',
    s6r6CollectorDrift: {
      collector: 'deploy/s6-r6-implementation-verdict.cjs',
      sha256: PRIOR_ASSET_BASELINE['deploy/s6-r6-implementation-verdict.cjs'],
      baselineRegistered: DECISION_LIST_HISTORY_SHA256,
      intact: payload.s6r6CollectorBaselineIntact,
      symptom: '§12.21 纯 append 后其 WATCHED_BASELINE 登记的 §12.20 时点值 adf0e9ac… 与当前全文 922b67eb… 产生 R6 / R10 时点漂移，--check-only 由 12/12 变 10/12',
      nature: '预期现象，非数据污染、非历史证据改写、非验收判定翻盘；与 §12.20 登记 feasibility-list-verdict.cjs 冻结时完全同构',
      disposition: '一并冻结为授权前时点基线采集器，不改写其基线、不以其判定当前状态；当前状态由本采集器独立证明'
    }
  },
  zeroChange: {
    itemsImplemented: 0,
    historicalEvidenceRewritten: 0,
    historicalNumbersRewritten: 0,
    failClosedAssertionsWeakened: 0,
    serverDataTouched: false,
    appSrcChanged: false,
    ciConfigChanged: false,
    backendTopologyChanged: false,
    acceptanceConclusionFlipped: 0,
    runtimeV1Requests: 0,
    gateReruns: 0
  },
  caliberNotes: [
    '本轮 Q4 选「以逐项勾选为准」，与 Q1~Q3 全勾 9 项一致，点单内部无冲突；与 2026-11-29 上一轮 Q4 选「按 AI 建议」导致消解为 2 项的处置不同，AI 不沿用上一轮消解结果。',
    '9 项全部为 (b)/(c) 类高风险动作，AI 建议均为「维持现状」或「仅登记不实施」；两个 (a) 类低风险项 A11Y-R6 / JAVA-S6 已于 §12.20 实施完毕。',
    '「书面授权范围」不等于「可立即实施」：CONF-01~CONF-05 列出的实施前置条件均未满足，须另起一轮逐项复核与用户单独显式书面确认；特别是 (c) 类须先推翻用户自己此前的旧裁决。',
    '新增文件均不带 DEPLOY- 前缀，evidence-chain-probe.cjs R3 扫描域 jsonCount 维持 17；本轮不重跑 evidence-chain-probe.cjs / 三件套 / 六门禁 / 任何冻结采集器。',
    '上一代 s6-r6-implementation-verdict.cjs 因 §12.21 纯 append 产生 DECISION-LIST.md 时点漂移（10/12），属 §12.18 先例定义的冻结触发条件，非污染非翻盘；已与 feasibility-list-verdict.cjs 一并冻结，R9 证明两者字节与基线登记值均未被偷偷改写。'
  ],
  reproductionNote: '复跑会因 generatedAt 产生不同字节，但 R1~R12 判定字段、9 项授权范围与 JAVA-S5 排除、9+6+4+14+1 份资产 sha256 活比对与 9/9 变异自证结果保持不变。全部基线为硬编码定稿时点值，不读取 git 状态，故提交前后 --check-only 判定一致。--check-only 模式完全不写文件。',
  pendingDecision: payload.ballot.pendingDecision
}

if (!CHECK_ONLY) {
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n')
}

console.log(`VERDICT=${result.verdict}`)
console.log(`RULES=${result.passedRules}/${result.totalRules} MUTATION=${result.mutationSelfTest.passed}/${result.mutationSelfTest.total}`)
console.log(`METRICS=${JSON.stringify(result.metrics)}`)
if (!verdict.ok) console.log('FAILED_RULES=' + verdict.rules.filter((r) => !r.ok).map((r) => r.id + ':' + r.detail).join(' | '))
if (!mutationOk) console.log('FAILED_MUTATIONS=' + mutations.filter((m) => !m.pass).map((m) => m.name).join(' | '))
console.log(`OUT=${CHECK_ONLY ? '(check-only, 未写文件)' : 'docs/AUTH-BALLOT-VERDICT-2026-11-30.json'}`)
process.exit(verdict.ok && mutationOk ? 0 : 1)
