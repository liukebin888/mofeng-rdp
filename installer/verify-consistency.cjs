#!/usr/bin/env node
/**
 * MOFENG-RDP · Setup 交付物「跨脚本自一致性」探针（2026-12-02）
 *
 * 纯只读扫描：不执行任何 .bat / .ps1、不调 cmd.exe / PowerShell、不改任何既有文件、
 *             不联网、不 git 操作、不产出 Setup.exe、不重跑已完成的构建 / dry-run / ZIP。
 * 默认写出 2 份额外独立证据；--check-only 时零写入；--survey 时打印抽取明细。
 *
 * 防「零缺陷假阳性」三件套（对齐项目探针铁律）：
 *   1) 指标披露：filesScanned / extractions / extractionsWithHits / contentHits /
 *                referencesFound / findingsDisclosed；任一抽取 0 命中即 fail-closed。
 *   2) 分类发现：把「设计差异 / 口径差异」显式列出（不静默 PASS），必须 >0 且逐项有证据。
 *   3) 已知违规样本回退验证：9 个单文件变异逐一令目标规则翻 FAIL + 1 个阴性对照保持 PASS，
 *      证明探针不是「恒 PASS 空壳」。
 */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const ROOT = path.resolve(__dirname, '..')
const CHECK_ONLY = process.argv.includes('--check-only')
const SURVEY = process.argv.includes('--survey')
const P = (rel) => path.join(ROOT, rel)
const PAYLOAD = P('installer/payload')
const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex')

const FILES = {
  iss: 'installer/MOFENG-RDP.iss',
  buildBat: 'installer/build-setup.bat',
  startBat: 'installer/payload/tools/start.bat',
  stopBat: 'installer/payload/tools/stop.bat',
  portableBat: 'installer/payload/START-PORTABLE.bat',
  initPs1: 'installer/payload/tools/init-runtime.ps1',
  serveJs: 'installer/payload/tools/serve.js',
  securityJs: 'installer/payload/server/security.js',
  readme: 'installer/payload/README-PORTABLE.md',
  webIndex: 'installer/payload/web/index.html',
  makeZip: 'installer/make-portable.cjs',
  dryRun: 'installer/dry-run.cjs',
  report: 'docs/WINDOWS-SETUP-BUILD-2026-12-01.md',
  portableEvidence: 'installer/evidence/PORTABLE-BUILD-2026-12-01.json'
}

function readAll() {
  const T = {}
  for (const [k, rel] of Object.entries(FILES)) {
    const abs = P(rel)
    if (!fs.existsSync(abs)) throw new Error('缺少被扫描文件: ' + rel)
    T[k] = fs.readFileSync(abs, 'utf8')
  }
  return T
}

/**
 * 对给定文本集合做一次完整求值。纯函数（仅 fs.existsSync 只读），可复用于变异样本。
 */
function evaluate(T) {
  const rules = []
  const extractions = []
  let contentHits = 0
  let referencesFound = 0

  function ext(label, key, re) {
    const s = T[key] || ''
    const m = [...s.matchAll(re)]
    const vals = m.map((x) => (x[1] === undefined ? x[0] : x[1]))
    extractions.push({ label, key, hits: m.length, values: vals })
    contentHits += m.length
    return vals
  }
  function refs(key, re) {
    const out = [...(T[key] || '').matchAll(re)].map((m) => m[1].replace(/\\/g, '/'))
    extractions.push({ label: key + '.refs', key, hits: out.length, values: out })
    contentHits += out.length
    referencesFound += out.length
    return out
  }
  function R(id, name, ok, detail) { rules.push({ id, name, ok: !!ok, detail }) }

  // —— R01 版本号同源 ——
  const vIss = ext('iss.AppVersion', 'iss', /#define AppVersion "([^"]+)"/g)
  const vBat = ext('buildBat.SetupVer', 'buildBat', /MOFENG-RDP-Setup-(\d+\.\d+\.\d+)\.exe/g)
  const vZip = ext('makeZip.PortableVer', 'makeZip', /MOFENG-RDP-Portable-(\d+\.\d+\.\d+)\.zip/g)
  const vRepS = ext('report.SetupVer', 'report', /MOFENG-RDP-Setup-(\d+\.\d+\.\d+)\.exe/g)
  const vRepP = ext('report.PortableVer', 'report', /MOFENG-RDP-Portable-(\d+\.\d+\.\d+)\.zip/g)
  const vAll = [...vIss, ...vBat, ...vZip, ...vRepS, ...vRepP]
  R('R01', '版本号 2.1.0 跨 5 文件同源',
    vAll.length >= 5 && new Set(vAll).size === 1 && vAll[0] === '2.1.0',
    `hits=${vAll.length} distinct=${[...new Set(vAll)].join(',') || '-'}`)

  // —— R02 WEB_PORT 8080 同源 ——
  const pIss = ext('iss.DefaultPort', 'iss', /#define DefaultPort "(\d+)"/g)
  const pStart = ext('startBat.WEB_PORT', 'startBat', /set "WEB_PORT=(\d+)"/g)
  const pServe = ext('serveJs.WEB_PORT', 'serveJs', /process\.env\.WEB_PORT \|\| (\d+)/g)
  const pInit = ext('initPs1.WEB_PORT', 'initPs1', /'WEB_PORT=(\d+)'/g)
  const pReadme = ext('readme.WEB_PORT', 'readme', /localhost:(\d+)\//g)
  const pAll = [...pIss, ...pStart, ...pServe, ...pInit, ...pReadme]
  const rep8080 = T.report.includes('8080')
  R('R02', 'WEB_PORT 8080 跨 5 文件同源 + 主报告在册',
    pAll.length >= 5 && new Set(pAll).size === 1 && pAll[0] === '8080' && rep8080,
    `hits=${pAll.length} distinct=${[...new Set(pAll)].join(',') || '-'} report8080=${rep8080}`)

  // —— R03 API PORT 8787 同源 ——
  const aStart = ext('startBat.PORT', 'startBat', /set "PORT=(\d+)"/g)
  const aServe = ext('serveJs.API_PORT', 'serveJs', /process\.env\.API_PORT \|\| (\d+)/g)
  const aInit = ext('initPs1.PORT', 'initPs1', /'PORT=(\d+)'/g)
  const aReadme = ext('readme.API_PORT', 'readme', /127\.0\.0\.1:(\d+)/g)
  const aAll = [...aStart, ...aServe, ...aInit, ...aReadme]
  const rep8787 = T.report.includes('8787')
  R('R03', 'API PORT 8787 跨 4 文件同源 + 主报告在册',
    aAll.length >= 4 && new Set(aAll).size === 1 && aAll[0] === '8787' && rep8787,
    `hits=${aAll.length} distinct=${[...new Set(aAll)].join(',') || '-'} report8787=${rep8787}`)

  // —— R04 Setup 输出文件名 .iss ↔ build-setup.bat ——
  const issBase = ext('iss.OutputBaseFilename', 'iss', /OutputBaseFilename=(MOFENG-RDP-Setup-\{#AppVersion\})/g)
  const derivedIss = issBase.length && vIss[0] ? 'MOFENG-RDP-Setup-' + vIss[0] + '.exe' : ''
  const batNames = vBat.map((v) => 'MOFENG-RDP-Setup-' + v + '.exe')
  R('R04', 'Setup 输出文件名 .iss ↔ build-setup.bat 同源',
    !!derivedIss && batNames.length >= 2 && batNames.every((n) => n === derivedIss),
    `issDerived=${derivedIss || '-'} batNames=${[...new Set(batNames)].join(',') || '-'}`)

  // —— R05 绿色版 ZIP 文件名跨 3 处在册 + 实物存在 ——
  let pe = {}
  try { pe = JSON.parse(T.portableEvidence) } catch { /* fail-closed 由下方规则处理 */ }
  const zipMake = ext('makeZip.ZipPath', 'makeZip', /MOFENG-RDP-Portable-(\d+\.\d+\.\d+\.zip)/g).map((v) => 'MOFENG-RDP-Portable-' + v)
  const zipRep = ext('report.ZipPath', 'report', /MOFENG-RDP-Portable-(\d+\.\d+\.\d+\.zip)/g).map((v) => 'MOFENG-RDP-Portable-' + v)
  const zipEvidence = pe.zipPath ? path.basename(pe.zipPath) : ''
  const zipReal = !!zipEvidence && fs.existsSync(P('installer/green/' + zipEvidence))
  const zipNames = [...zipMake, ...zipRep, zipEvidence].filter(Boolean)
  const entryOk = pe.entryPoint === 'MOFENG-RDP/START-PORTABLE.bat' &&
    fs.existsSync(path.join(PAYLOAD, 'START-PORTABLE.bat'))
  R('R05', '绿色版 ZIP 文件名跨 3 处在册 + 实物存在 + 入口在册',
    zipNames.length >= 3 && new Set(zipNames).size === 1 && zipReal && entryOk,
    `names=${[...new Set(zipNames)].join(',') || '-'} realExists=${zipReal} entryPoint=${pe.entryPoint || '-'}`)

  // —— R06 品牌固定（禁止增删改）——
  const brandIss = ext('iss.AppName', 'iss', /#define AppName "([^"]+)"/g)
  const brand = {
    iss: brandIss[0] === '魔程化解',
    readme: T.readme.includes('魔程化解'),
    webIndex: T.webIndex.includes('魔程化解'),
    report: T.report.includes('魔程化解')
  }
  R('R06', '品牌「魔程化解」四处同源（禁止改写）',
    Object.values(brand).every(Boolean), JSON.stringify(brand))

  // —— R07 脚本引用的载荷文件全部存在（引用完整性）——
  const rStart = refs('startBat', /%BASE%\\([^"\r\n%]+\.(?:js|cjs|bat|ps1|exe))/g)
  const rPortable = refs('portableBat', /%HERE%([^"\r\n%]+\.bat)/g)
  const rIss = refs('iss', /\{app\}\\([^"\r\n;]+\.(?:bat|ps1|md))/g)
  const rBuild = refs('buildBat', /%HERE%payload\\([^"\r\n]+\.html)/g)
  const allRefs = [...rStart, ...rPortable, ...rIss, ...rBuild]
  const missing = allRefs.filter((rel) => !fs.existsSync(path.join(PAYLOAD, rel)))
  const issExists = fs.existsSync(P('installer/MOFENG-RDP.iss'))
  R('R07', '脚本引用的载荷文件全部存在（引用完整性）',
    allRefs.length >= 8 && missing.length === 0 && issExists,
    `refs=${allRefs.length} missing=${missing.length}${missing.length ? ':' + missing.join(',') : ''} issExists=${issExists}`)

  // —— R08 [Files]/[Dirs] ↔ payload 实物 ↔ init-runtime ——
  const r08 = {
    sourcePayload: T.iss.includes('Source: "payload\\*"') && fs.existsSync(PAYLOAD),
    dirsDataLog: T.iss.includes('{commonappdata}\\MOFENG-RDP\\data') && T.iss.includes('{commonappdata}\\MOFENG-RDP\\log'),
    initDataLog: T.initPs1.includes("'data'") && T.initPs1.includes("'log'"),
    uninstallKeepsData: T.iss.includes('uninsneveruninstall') && T.stopBat.includes('NOT deleted')
  }
  R('R08', '[Files]/[Dirs] ↔ payload 实物 ↔ init-runtime 数据目录同源',
    Object.values(r08).every(Boolean), JSON.stringify(r08))

  // —— R09 凭据键名与网关注入跨 4 文件同源（PIT-03）——
  const r09 = {
    'initPs1:MOFENG_API_TOKEN': T.initPs1.includes('MOFENG_API_TOKEN'),
    'initPs1:PRESIGN_SECRET': T.initPs1.includes('PRESIGN_SECRET'),
    'initPs1:MOFENG_DATA_DIR': T.initPs1.includes('MOFENG_DATA_DIR'),
    'serveJs:MOFENG_API_TOKEN': T.serveJs.includes('MOFENG_API_TOKEN'),
    'securityJs:MOFENG_API_TOKEN': T.securityJs.includes('MOFENG_API_TOKEN'),
    'securityJs:PRESIGN_SECRET': T.securityJs.includes('PRESIGN_SECRET'),
    'startBat:NODE_ENV': T.startBat.includes('NODE_ENV'),
    'initPs1:NODE_ENV': T.initPs1.includes('NODE_ENV'),
    'serveJs:overrideBearer': T.serveJs.includes('delete headers.authorization') && T.serveJs.includes("headers.authorization = 'Bearer '")
  }
  R('R09', '凭据键名与网关注入跨 4 文件同源（PIT-03）',
    Object.values(r09).every(Boolean), JSON.stringify(r09))

  // —— R10 安装版/绿色版数据目录命名各自在册（差异另列 F-01）——
  const r10 = {
    issCommonAppData: T.iss.includes('{commonappdata}\\MOFENG-RDP'),
    startProgramData: T.startBat.includes('%ProgramData%\\MOFENG-RDP'),
    portableSibling: T.portableBat.includes('MOFENG-RDP-Data'),
    readmeSibling: T.readme.includes('MOFENG-RDP-Data')
  }
  R('R10', '安装版/绿色版数据目录命名各自在册（差异另列 F-01）',
    Object.values(r10).every(Boolean), JSON.stringify(r10))

  // —— R11 dry-run 隔离端口 ——
  const iso = T.dryRun.includes('18787') && T.dryRun.includes('18080')
  R('R11', 'dry-run 使用隔离端口 18787/18080（不与生产端口混同）', iso,
    `18787=${T.dryRun.includes('18787')} 18080=${T.dryRun.includes('18080')}`)

  // —— R12/R13/R14 build-setup.bat 降级分支「静态」验证（动态执行仍 PENDING）——
  const r12 = {
    isccProbes: (T.buildBat.match(/ISCC\.exe/g) || []).length >= 3,
    hasBranch: T.buildBat.includes('if not defined ISCC'),
    hasReason: T.buildBat.includes('ISCC.exe NOT FOUND'),
    hasExit2: T.buildBat.includes('exit /b 2')
  }
  R('R12', 'build-setup.bat 无编译器降级分支静态齐备',
    Object.values(r12).every(Boolean), JSON.stringify(r12))

  const noFake = T.buildBat.includes('does NOT') && T.buildBat.includes('fake exe') &&
    !/copy\s+[^\r\n]*\.exe|ren\s+[^\r\n]*\.exe/i.test(T.buildBat)
  R('R13', '降级分支不产出伪造 exe（无 copy/ren 到 .exe）', noFake,
    `proseGuard=${T.buildBat.includes('does NOT') && T.buildBat.includes('fake exe')} copyRenExe=${/copy\s+[^\r\n]*\.exe|ren\s+[^\r\n]*\.exe/i.test(T.buildBat)}`)

  const r14 = {
    payloadGuard: T.buildBat.includes('payload\\web\\index.html'),
    errorlevelGuard: T.buildBat.includes('if errorlevel 1'),
    doneEcho: T.buildBat.includes('DONE:') && T.buildBat.includes('.exe')
  }
  R('R14', '成功路径三道护栏齐备（载荷检查/编译失败/完成回显）',
    Object.values(r14).every(Boolean), JSON.stringify(r14))

  // —— 分类发现（显式披露，不静默 PASS）——
  const issSeed = ext('iss.ImportSeedRefs', 'iss', /-ImportSeed/g)
  const startSeed = ext('startBat.ImportSeedRefs', 'startBat', /-ImportSeed/g)
  const findings = [
    {
      id: 'F-01', kind: '设计差异（刻意）',
      title: '数据目录：安装版 vs 绿色版',
      detail: '安装版 .iss/start.bat 用 {commonappdata}\\MOFENG-RDP（=%ProgramData%\\MOFENG-RDP）；绿色版 START-PORTABLE.bat 用程序目录同级 MOFENG-RDP-Data。两者都把数据放在程序目录之外，属刻意设计，非不一致。',
      detected: r10.issCommonAppData && r10.startProgramData && r10.portableSibling && r10.readmeSibling
    },
    {
      id: 'F-02', kind: '口径差异（需如实披露）',
      title: '演示种子首次导入：安装版默认不导入',
      detail: '绿色版由 start.bat 首启（.env 不存在时）无条件 -ImportSeed；安装版 .iss 的 importDemoSeed 任务 Flags: unchecked，且首个 [Run] 已先生成 .env，使 start.bat 跳过 -ImportSeed 分支 → 安装版默认首次运行不导入演示种子，/api/state 首次 404 → 前端自播种 200（项目既有「预热对齐基准态」现象）。README-PORTABLE 只描述绿色版。如实披露，不改写任何验收判定，本轮不自动改脚本。',
      detected: issSeed.length === 1 && startSeed.length === 1 && T.iss.includes('Flags: unchecked') && T.initPs1.includes('[switch]$ImportSeed'),
      evidence: { issImportSeedHits: issSeed.length, startBatImportSeedHits: startSeed.length, taskUnchecked: T.iss.includes('Flags: unchecked'), ps1HasSwitch: T.initPs1.includes('[switch]$ImportSeed') }
    },
    {
      id: 'F-03', kind: '隔离口径',
      title: 'dry-run 隔离端口 ≠ 生产端口',
      detail: 'dry-run.cjs 用 18787/18080 隔离覆盖；生产为 8787/8080。两者正确区分，不得混同。',
      detected: iso
    },
    {
      id: 'F-04', kind: '发布口径',
      title: '内测 / 演示版 + NODE_ENV 仅为安全闸门开关',
      detail: '随包说明与主报告一致标注「内测 / 演示版，未达正式生产发布门槛」；NODE_ENV=production 只是后端安全闸门技术开关，不等于正式生产发布。',
      detected: T.readme.includes('内测 / 演示版') && T.report.includes('内测 / 演示版') && T.report.includes('NODE_ENV=production')
    }
  ]
  R('R15', '分类发现 ≥4 项且逐项有证据（防静默零缺陷）',
    findings.length >= 4 && findings.every((f) => f.detected),
    `findings=${findings.length} detected=${findings.filter((f) => f.detected).length}`)

  // —— R00：0 命中即 fail-closed（放在最后计算、插到最前）——
  const zeroHits = extractions.filter((e) => e.hits === 0).map((e) => e.label)
  const metrics = {
    filesScanned: Object.keys(FILES).length,
    extractions: extractions.length,
    extractionsWithHits: extractions.filter((e) => e.hits > 0).length,
    extractionsZeroHits: zeroHits,
    contentHits,
    referencesFound,
    rulesTotal: rules.length + 1,
    findingsDisclosed: findings.length
  }
  rules.unshift({
    id: 'R00', name: '全部抽取命中 total>0（0 命中即 fail-closed）',
    ok: zeroHits.length === 0 && extractions.length > 0,
    detail: `extractions=${extractions.length} withHits=${metrics.extractionsWithHits} zeroHits=${zeroHits.length ? zeroHits.join(',') : 'none'}`
  })

  return { rules, findings, metrics, extractions }
}

// —— 已知违规样本回退验证（证明探针不是恒 PASS 空壳）——
const MUTATIONS = [
  { id: 'M1', key: 'iss', rule: 'R02', from: '#define DefaultPort "8080"', to: '#define DefaultPort "9999"' },
  { id: 'M2', key: 'startBat', rule: 'R03', from: 'set "PORT=8787"', to: 'set "PORT=9999"' },
  { id: 'M3', key: 'iss', rule: 'R01', from: '#define AppVersion "2.1.0"', to: '#define AppVersion "3.0.0"' },
  { id: 'M4', key: 'buildBat', rule: 'R04', from: 'DONE: %HERE%MOFENG-RDP-Setup-2.1.0.exe', to: 'DONE: %HERE%MOFENG-RDP-Setup-9.9.9.exe' },
  { id: 'M5', key: 'makeZip', rule: 'R05', from: 'MOFENG-RDP-Portable-2.1.0.zip', to: 'MOFENG-RDP-Portable-9.9.9.zip' },
  { id: 'M6', key: 'serveJs', rule: 'R09', from: 'MOFENG_API_TOKEN', to: 'MISNAMED_TOKEN' },
  { id: 'M7', key: 'startBat', rule: 'R07', from: 'runtime\\node\\node.exe', to: 'runtime\\node\\MISSING.exe' },
  { id: 'M8', key: 'buildBat', rule: 'R12', from: 'exit /b 2', to: 'rem degraded-exit-removed' },
  { id: 'M9', key: 'iss', rule: 'R08', from: 'Source: "payload\\*"', to: 'Source: "payloadX\\*"' }
]

function main() {
  const T = readAll()
  const base = evaluate(T)
  const failed = base.rules.filter((r) => !r.ok)

  const mutationResults = []
  for (const m of MUTATIONS) {
    const T2 = Object.assign({}, T)
    const tokenPresent = T2[m.key].includes(m.from)
    T2[m.key] = T2[m.key].split(m.from).join(m.to)
    const textChanged = T2[m.key] !== T[m.key]
    const ev = evaluate(T2)
    const rule = ev.rules.find((r) => r.id === m.rule)
    mutationResults.push({
      id: m.id, key: m.key, rule: m.rule,
      tokenPresent, textChanged,
      targetedRuleOk: rule ? rule.ok : null,
      detected: tokenPresent && textChanged && !!rule && rule.ok === false
    })
  }
  // 阴性对照：零变更样本必须让 R02 保持 PASS
  const evNeg = evaluate(Object.assign({}, T))
  const negativeControl = {
    id: 'M0', type: 'negative-control', textChanged: false,
    r02Ok: evNeg.rules.find((r) => r.id === 'R02').ok,
    passed: evNeg.rules.find((r) => r.id === 'R02').ok === true
  }

  const mutationsDetected = mutationResults.filter((m) => m.detected).length
  const probeSensitive = mutationsDetected === MUTATIONS.length && negativeControl.passed && failed.length === 0
  const verdict = failed.length === 0
    ? (probeSensitive
      ? 'SETUP_DELIVERABLES_CROSS_SCRIPT_CONSISTENCY_VERIFIED_PROBE_SENSITIVE'
      : 'SETUP_CONSISTENCY_PROBE_NOT_SENSITIVE')
    : 'SETUP_CONSISTENCY_FAILED'

  const baselines = {}
  for (const f of [
    'server/data/state-T-1001.json', 'server/data/audit-T-1001.json',
    'docs/README.md', 'docs/DECISION-LIST.md', 'docs/DEPLOYMENT.md'
  ]) baselines[f] = sha256(fs.readFileSync(P(f)))

  const doc = {
    verdict,
    verifiedAt: new Date().toISOString(),
    releaseCaliber: '内测 / 演示版，未达正式生产发布门槛（不翻盘）',
    scope: '只读扫描 installer/ 交付脚本 + 随包说明 + 主报告 + 机器证据；不执行任何脚本、不改既有文件',
    metrics: base.metrics,
    rules: base.rules,
    findings: base.findings,
    mutations: mutationResults,
    mutationsRun: MUTATIONS.length,
    mutationsDetected,
    negativeControl,
    probeSensitive,
    baselinesLiveSha256: baselines,
    disclosures: {
      setupExeBuilt: false,
      setupExeReason: '本机无 Inno Setup ISCC.exe / 7z.sfx / PE 注入工具；联网下载属未授权外部传输；不伪造 exe',
      buildSetupBatDynamicExecution: 'PENDING_HOST_BLOCKED',
      buildSetupBatDynamicNote: '上一轮「cmd.exe /c build-setup.bat」被 Host 安全防护拒绝；本轮只做纯 Node 静态解析，未重试、未换等价路径、未绕过',
      targetMachineInstallVerified: false,
      codeSigned: false,
      gateRerun: false,
      historicalRewrite: false,
      externalTransfer: false,
      gitAddCommitPush: false,
      dryRunRerun: false,
      portableZipRebuilt: false
    },
    filesScanned: FILES
  }

  if (!CHECK_ONLY) {
    fs.writeFileSync(P('installer/evidence/SETUP-CONSISTENCY-2026-12-02.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8')
    fs.writeFileSync(P('docs/WINDOWS-SETUP-CONSISTENCY-2026-12-02.json'), JSON.stringify(doc, null, 2) + '\n', 'utf8')
  }

  // —— 控制台输出（披露指标）——
  console.log('[verify-consistency] verdict=' + verdict)
  console.log('[verify-consistency] metrics=' + JSON.stringify(base.metrics))
  for (const r of base.rules) console.log(`  [${r.ok ? 'PASS' : 'FAIL'}] ${r.id} ${r.name} :: ${r.detail}`)
  console.log('[verify-consistency] findings=' + base.findings.map((f) => f.id + '(' + f.kind + ',detected=' + f.detected + ')').join(' '))
  console.log(`[verify-consistency] mutations=${mutationsDetected}/${MUTATIONS.length} detected; negativeControl=${negativeControl.passed ? 'PASS' : 'FAIL'}`)
  if (SURVEY) {
    console.log('--- extractions survey ---')
    for (const e of base.extractions) {
      console.log(`  ${e.label} hits=${e.hits} values=${JSON.stringify([...new Set(e.values)]).slice(0, 200)}`)
    }
  }
  console.log(`[verify-consistency] passed=${base.rules.filter((r) => r.ok).length}/${base.rules.length} failed=${failed.length} writeMode=${CHECK_ONLY ? 'check-only(zero-write)' : 'evidence'}`)

  process.exit(failed.length === 0 && probeSensitive ? 0 : 1)
}

main()
