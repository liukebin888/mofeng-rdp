# A11Y-R6 + JAVA-S6 逐项授权实施 · 收口主报告（2026-11-29）

> **判定：`S6_R6_IMPLEMENTATION_APPEND_ONLY_VERIFIED`**
> 统一只读采集器 `deploy/s6-r6-implementation-verdict.cjs` R1~R12 **12/12** + 死/活/空变异 **9/9**；9 份受监视资产 / 6 份历史 A11Y 证据 / 4 份演示与证据链基线 / 11 份新增资产 sha256 全部零改写；`DECISION-LIST.md` 纯 append 由「历史前缀 sha256 + 当前全文 sha256」双基线证明；冻结采集器字节与基线登记值均未被改写。
> **性质：非验收判定、非整改、非翻盘、非放行**；发布口径仍「内测 / 演示版」。

---

## 一、续接起点（压缩点后只读核验，不重跑已完成项）

本轮从压缩点「`DECISION-LIST.md §12.20` 已纯 append，正在实测最终时点基线」继续。开工只读核验：

| 项 | 值 |
|---|---|
| HEAD / 同步 | `9bc655b` / `main...origin/main = 0 0` |
| 工作区 | `M docs/DECISION-LIST.md`（仅 §12.20 增量）+ 6 个未跟踪资产 |
| 正式演示数据 | `85af15a8…b4f` / `3727251b…8c5` 一致 |
| 证据链基线 | `1ec19042…0544` / `7745733d…a003` 一致 |
| 6 份历史 A11Y 证据 | sha256 全部一致 |
| `DECISION-LIST.md` | `adf0e9ac…27d3`（与压缩点一致） |
| `jsonCount` / `deploy/*.cjs` | `17` / `27` |
| 团队任务面板 | 2 项均 `completed`，无在途 worker |

核验确认：`A11Y-R6`（隔离取证脚本 + 主证据 + 明细 + md）与 `JAVA-S6`（口径矩阵 JSON + md）**已真实落盘**，缺的是收尾证据链（统一采集器 / 判定证据 / 主报告 / 记忆补记 / 提交推送）。因此本轮**不重跑 104 路由全量取证、不重做 S6 矩阵**，只补齐证据闭环。

## 二、授权链与冲突消解（原始点单如实留痕）

| 项 | 内容 |
|---|---|
| 授权来源 | 用户 2026-11-29 逐项书面点单 + Q4 整体口径「按 AI 建议 (Recommended)」+ 用户「按建议继续」确认推进 |
| 原始点单 | Q1 `A11Y-R1~R4`、Q2 `A11Y-R5/R6 + JAVA-S1/S2`、Q3 `JAVA-S3~S6` —— 逐项共勾 **12 项**；Q4 选「按 AI 建议」（仅授权 2 项 (a) 类） |
| 冲突 | Q1~Q3 全勾包含 `A11Y-R1/R2`（会翻盘达标结论）、`JAVA-S1~S4`（破 fail-closed）、`JAVA-S5`（越权改变生产拓扑），与 Q4 直接冲突 |
| 消解规则 | Q4 问题定义为「逐项勾选与整体选择不一致时以哪项为准」，用户选定**以整体选择为准**；主理人实施前已醒目披露冲突与更正通道，用户以「按建议继续」确认、未提更正 |
| **最终授权范围** | **`A11Y-R6` + `JAVA-S6` 共 2 项**；其余 10 项维持 `needsAuthorization=true / decided=false`、不实施 |
| 越权红线 | `JAVA-S5` 与「Java 纳入生产对外链路」不因全勾进入授权范围，仍受 `BACKEND-SELECTION.md:12/13/15/40/66` 约束 |

原始结果与消解依据在 `docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json → authorization` 逐字段留痕，**不隐藏、不改写、不擅自扩大授权范围**；AI 未代替项目方拍板（`aiDidNotDecide=true`）。

## 三、A11Y-R6 实施结果（另存新证据，零改写）

| 指标 | 值 |
|---|---|
| 隔离 | 注入版 `VITE_API_BASE=8793` 只写系统 TMP；后端 `8793` + `MOFENG_DATA_DIR=<TMP>/data`；preview `4185` + `page.route` abort 所有非 GET |
| 全量取证 | **104/104 路由**（失败 0）/ **20,560 元素** / 对比度 ≥4.5:1 `19,787` / **<4.5:1 `773`** / ratio 域 `[1, 18.42]` |
| 零写入 | `writeAttempts=0` / `nonGetAborted=0` |
| 自证 | R1~R8 **8/8** + 死/活/空变异 **9/9**；`formulaGuard=true`（`domain/accessibility.ts:18-49` 公式关键字断言）+ `sameOrigin=true`（6 组 `DEFAULT_CONTRAST_PAIRS` 与页面 `window.__MOFENG_A11Y__.contrastChecks` 活比对，`pageChannelAvailable=true`） |
| 链路验证 | 先以 3 路由子集预跑 8/8 + 9/9 验证链路，再全量取证，**不冒充一次通过** |
| 明细指纹 | `elementDigest=a61dd930…`；复核算法 `sha256(JSON.stringify(JSON.parse(明细))) = a61dd930…`，元素数 20,560。明细文件**字节** sha256 为 `bc858cfb…`，与 `elementDigest` 不同属序列化口径差，不得误判为失配 |
| 静态基线 | `4867 / 27 / 0 / 4` 仅在新证据中做「另存逐项对照登记」，`A11Y-EVIDENCE.json` 一行未改、不合并抵消、不把违规改成 0 |

资产：`deploy/a11y-r6-contrast-verify.cjs`、`docs/A11Y-R6-CONTRAST-2026-11-29.json`、`docs/A11Y-R6-CONTRAST-2026-11-29.md`、`docs/A11Y-R6-CONTRAST-ELEMENTS-2026-11-29.json`。

## 四、JAVA-S6 实施结果（纯 append-only 只读登记）

- `docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.{json,md}`：授权链 + `CAL-01~CAL-10` **10 条口径矩阵**（全部 `rewriteAction=none` / `historicalValuePreserved=true`）+ 6 类分类图例（合法演进 / 计数口径差 / 文档标注差异 / 时点快照 / 权威裁决 / 冻结基线）+ 零改写声明（9 项计数全 0）。
- `zeroRewriteDeclaration`：`historicalReportsRewritten=0`、`historicalNumbersRewritten=0`、`historicalEvidenceJsonRewritten=0`、`configChanges=0`、`srcChanges=0`、`composeChanges=0`、`openapiChanges=0`、`gateReruns=0`、`runtimeV1Requests=0`。
- 与上一轮「出清单」资产 `docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json` **严格区分、不重复计入**；本节 §12.20 索引亦不与 §12.19 重复。
- `standingRulings` 口径不变：生产对外唯一后端 Node 8787，Java `/api/v1` 仅内部联调，**不宣称已打通 / 已纳入生产**。

## 五、统一采集器与判定证据（本轮新增）

| 项 | 内容 |
|---|---|
| 采集器 | `deploy/s6-r6-implementation-verdict.cjs`，`--check-only` 完全不写文件，可任意复跑 |
| 判定证据 | `docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json`（`verdict=S6_R6_IMPLEMENTATION_APPEND_ONLY_VERIFIED`） |
| 规则 | **R1~R12 12/12**：授权链 / R6 指标 / 同源双证 + 静态零改写 / 明细指纹 / S6 矩阵 / 9 份受监视资产 / 6 份历史 A11Y 证据 / 4 份演示与证据链 / 11 份新增资产 + 冻结采集器 / append-only 前缀 / 命名约束 / 不翻盘 |
| 变异自证 | **9/9**（6 死：写入红线破、指纹篡改、越权扩范围、历史证据改写、时点漂移、空样本 fail-closed；3 活：原样副本、追加无关字段、矩阵重排按 id 集合判定） |
| 实测顺序 | `--check-only` 预跑 12/12 + 9/9 → 正式生成判定 JSON → `--check-only` 复跑判定不变，**不冒充一次通过** |

**关键设计**：全部基线为硬编码定稿时点值，**不读取 git 工作区状态**，因此提交前 / 提交后 `--check-only` 判定一致；`DECISION-LIST.md` 的 append-only 证明改用「历史前缀 sha256」而非 `git diff --numstat`，抗提交后漂移（见第七节）。

## 六、零改写 / 零污染硬比对

| 组 | 结果 |
|---|---|
| 9 份受监视资产 | `watchedZeroRewrite=9/9`（含 `DECISION-LIST.md` 定稿时点 `adf0e9ac…`） |
| 6 份历史 A11Y 证据 | `a11yEvidenceZeroRewrite=6/6`（R6 取证运行后 `restoreAllMatch=true` 还原兜底） |
| 4 份演示与证据链 | `demoAndChainZeroRewrite=4/4` |
| 11 份新增资产 | `newAssetZeroRewrite=11/11`（上轮 5 份清单资产 + 本轮 6 份 R6/S6 资产；不含采集器自身 / 判定 JSON / 主报告 / 记忆，避免自指） |
| 冻结采集器 | `deploy/feasibility-list-verdict.cjs` sha256 `ac46b996…` 与基线一致，且其 `WATCHED_BASELINE['docs/DECISION-LIST.md']` 仍登记 `167f401e…`（未被偷偷改成当前时点制造「翻盘」） |
| `jsonCount` | `17` 不变（新增文件均不带 `DEPLOY-` 前缀，不进 `evidence-chain-probe.cjs R3` 扫描域） |
| `deploy/*.cjs` | 26 → 27（R6 脚本）→ 28（本采集器）；`evidence-chain-verdict.cjs` 为下界断言，不受影响 |

`BACKEND-SELECTION.md` / `ci.yml` / OpenAPI / 任何 fail-closed 断言 / `app/src` / 后端 / 路由 / seed **零改动**。

## 七、append-only 与冻结采集器

| 项 | 值 |
|---|---|
| 历史（§12.19 版，`9bc655b` 提交）全文 sha256 | `167f401efe0959a10b702d682adaa49cbe3cfa011c920384abc5bfd21e42bc4f`（长度 57,787 字符） |
| 当前（含 §12.20）全文 sha256 | `adf0e9ac5df55b9ba77cc2514500da103c82391a694ccc4d5b534eea32e227d3`（长度 61,005 字符） |
| 前缀证明 | 当前文件**前 57,787 字符**的 sha256 = `167f401e…`，与历史版全文逐字一致 → 历史文字与数字零改写 |
| 时点事实 | `git diff --numstat -- docs/DECISION-LIST.md = 22 / 0`（仅新增行、零删除行）；`addedChars=3218`；追加内容为 `\n---\n\n### 12.20 …` |
| 冻结处置 | `deploy/feasibility-list-verdict.cjs` 因 §12.20 纯 append 产生 R9 时点漂移，按 §12.18 先例**冻结为授权前时点基线采集器**：不重跑 / 不改写判定 / 不以其判定当前状态。本轮 R9 额外证明其字节与基线登记值均未被改写 |

提交后 `git diff` 归零，但两条硬基线仍成立，故 `--check-only` 判定不变 —— 这是本采集器相对 `feasibility-list-verdict.cjs` 的可复现性改进。

## 八、系统记忆治理（本轮附加动作，如实披露）

系统注入提示 `.workbuddy/memory/MEMORY.md` 超限被截断，要求清理。阶段 A 已做过一次精简（`fab7644`，74→70 行），但实测仍 70 行 / 14,913 字节。本轮做**二次精简治理**：

- 70 行 / 14,913 字节 → **61 行 / 12,107 字节**（减 19%）；
- 合并重复段落、删除过时流水账与引擎名长清单、把 `jsonCount=14` 更新为 `17`、把 `Git 终态 HEAD 53aa36d` 改为「每轮以只读核验为准」、登记 §12.19/§12.20 与 11-29 点单消解；
- **强制规则、六门禁、演示数据 sha256 判据、品牌与菜单裁决、生产后端裁决、冻结采集器清单、5 项外部依赖零丢失**。

未做破坏性删减：宁可保留略超阈值的完整约束，也不为消除注入告警而丢失项目铁律。

## 九、门禁与不翻盘披露

| 项 | 口径 |
|---|---|
| 六门禁 1/2/3 | 本轮零 `app/src` / 后端 / 路由 / seed 改动，沿用既有同源码基线实测（`TSC_EXIT=0` / vitest 117 文件 1862 用例 / build 独立 `--outDir` 通过）并如实披露，**未重跑、不冒充** |
| 六门禁 4/5/6 | **未重跑**，沿用 `CLOSURE-GATE-456-2026-11-27.json`；R6 自带注入版构建（产物 8793 计数 1 / 8787 计数 0）与隔离取证 |
| 其他 | 本轮不重跑 `evidence-chain-probe.cjs` / 三件套 / 被冻结的 `feasibility-list-verdict.cjs`；新采集器未挂进 CI |
| 不翻盘 | `AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38` 与 11 项 ⏸、静态 `4867/27/0/4`、发布口径「内测 / 演示版」一字未改；**不判无障碍 100% 达标**；D1~D8 历史未决快照零改写；生产对外唯一后端仍 Node 8787 |

## 十、待拍板与提交终态

- **维持 `decided=false` 共 10 项**：`A11Y-R1~R5`、`JAVA-S1~S5`；另有 `A11Y-D4`、`EVM-D4-A/B/C`、Java 历史未决快照、5 项外部依赖、`#121` 均维持原状。AI 未把 (b)/(c) 类动作包装成可实施项。
- 团队 `software-mofeng-feasibility` 两名成员任务均 `completed`；**本轮不主动关闭团队**，保留待命以便后续 10 项逐项授权点单（须用户明确指令后再处置）。
- 本轮交付资产：`docs/S6-R6-IMPLEMENTATION-2026-11-29.md`（本报告）、`docs/S6-R6-IMPLEMENTATION-VERDICT-2026-11-29.json`、`deploy/s6-r6-implementation-verdict.cjs`、`docs/DECISION-LIST.md §12.20`、`.workbuddy/memory/2026-11-29.md` 实施轮补记、`.workbuddy/memory/MEMORY.md` 二次精简；连同上一轮已落盘的 6 份 R6/S6 资产一并精确提交。

> **本报告为只读登记 + 证据闭环，不构成架构实施、不构成放行结论、不翻盘任何验收判定。**
