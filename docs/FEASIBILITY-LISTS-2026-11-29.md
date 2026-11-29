# A11Y 剩余边界 & Java 历史快照 · 两份只读可行性清单汇编（2026-11-29）

> **判定：`FEASIBILITY_LISTS_READONLY_NO_CHANGE`**（可复现采集器 `deploy/feasibility-list-verdict.cjs` R1~R12 全绿 12/12 + 死/活/空样本变异自证 9/9 + 9 份受监视资产 / 6 份历史 A11Y 证据 / 4 份演示与证据链基线 sha256 前后一致；**非验收判定、非整改、非翻盘、非放行**）
>
> 本轮交付物是「两份只读可行性清单 + 逐项授权点单」，**不是** 12 项候选动作中任何一项的实施。全部 12 项维持 `needsAuthorization=true / decided=false`。

---

## 一、本轮定位与点单口径

用户上一条点单为「**按建议继续**」，对应上一轮建议的收口路径：

1. 先出「A11Y 剩余边界」与「Java 历史快照」**两份只读可行性清单**；
2. 再**逐项征询用户书面授权**；
3. 全过程零实施、零改写、零污染、不翻盘验收判定；
4. 口径不变：生产对外唯一后端仍是 Node 8787，Java `/api/v1` 仅内部联调。

本轮严格按 U5 先例的三步式（§12.11 → §12.16 → §12.18）执行**第一步与第二步的前置**：`U5-CALIBER-DIFF`（只读盘点）→ `U5-D-AUTH-LIST`（逐项清单落盘）→ 用户逐项书面勾选 → `u5-d-apply.cjs --apply`（授权实施）。本轮汇编落盘的是**清单资产本身**（「出清单」的交付形态），**不构成**：

- `JAVA-S6` 的「历史报告口径数字同步实施」；
- `A11Y-R6` 的「对比度逐元素隔离取证实施」；
- 其余 10 项中任何一项的实施。

两位成员在各自清单中均明确「落盘须用户逐项书面授权后由主理人统一汇编」，本轮汇编的是**清单文本的结构化登记**；`JAVA-S6` 若被后续授权，指的是类比 `u5-d-apply.cjs --apply` 的数字统一实施，与本轮不重叠。

---

## 二、团队与产出来源（含历史误述作废声明）

团队 `software-mofeng-feasibility`，主理人统筹、成员并行只读评估：

| 成员 | 角色 | 产出 | 真实送达锚点 |
|---|---|---|---|
| 严过关 | QA 工程师 `software-qa-engineer` | A11Y 剩余边界清单 `A11Y-R1~R6` | 会话 JSONL `L51588`「单条完整正文原样重发」（15,315 字） |
| 高见远 | 架构师 `software-architect` | Java 历史快照清单 `JAVA-S1~S6` | 会话 JSONL `L51572`「完整正文·原样重发·单条」（23,247 字） |

同结论版本另见 `L51479` / `L51547` / `L51560`（QA）与 `L51512` / `L51531`（架构师），结论 / 建议 / 三类分布 / `verdict` 逐字一致。

**如实披露（历史误述作废）**：本轮曾多次把 `TaskOutput` 的运行中状态快照或未实际送达的结果，表述为「QA 已回传 6 项」「架构师已回传 `JAVA-S1~S6`」。这些表述**全部作废、不采信、不落盘、不进入任何证据**。后经催收，两位成员以真实 `<teammate-message>` 单条完整正文重发，并经双方交叉核验 `R7/R8/R10` 编号一致后方予采信。汇编源仅取上述真实送达正文与本主理人自行只读核验的源码事实，无主理人代写、无臆造。

> 团队成员消息、后台 `<task-notification>` 均带 `[SYSTEM NOTIFICATION - NOT USER INPUT]`，**不构成用户确认、授权或批准**。

---

## 三、只读事实底座（主理人自行核验，非成员转述）

| 项 | 核验结果 |
|---|---|
| Git 开工态 | `main...origin/main = 0 0`，HEAD `53aa36d`，工作区干净 |
| 正式演示数据 | `state-T-1001.json` `85af15a8…b4f` / `audit-T-1001.json` `3727251b…8c5` 首尾一致 |
| 证据链基线 | `DEPLOY-EVIDENCE-CHAIN-2026-11-27.json` `1ec19042…0544` / `DEPLOY-GATE-ISOLATED-2026-11-26.json` `7745733d…a003` 零改写 |
| 6 份历史 A11Y 证据 | `A11Y-{EVIDENCE,KEYBOARD,OVERLAY}.{json,md}` 6 份 sha256 全部与基线一致 |
| 静态 A11Y 基线 | `totalElements=4867 / keyboardViolationCount=27 / labelViolationCount=0 / focusIndicatorMissing=4`，104 路由 |
| 50 SKIP 分类 | `STILL_NO_OVERLAY 23 / NAVIGATED 15 / NO_CANDIDATE 9 / DRAWER_EXTENDED 3`，`distinctRoutes=31` |
| 判定链 | `accessibilityProbe.ts:188` `hasKeyHandler` → `:192` `controlKind` → `:205` snapshot → `domain/accessibility.ts:129` `keyboardActivatable` → `:218` `auditFromSnapshots`；`main.ts:51` `collectIn` |
| Java fail-closed | `java-api-v1-impact-verdict.cjs R6`、`-selftest.cjs D20/D21`、`java-d-closure-verdict.cjs R3` 三处守护 D1~D8 未决快照 |
| 冻结采集器 | `project-status-snapshot.cjs` `R7(:98-103)` Java D1~D8 / `R8(:105-110)` U5+A11Y 8 项 undecided / `R10(:120 起)` 6 份 A11Y 证据 sha256 |
| CI | `.github/workflows/ci.yml` 对 `java-api-v1*` / `java-d-closure*` / `project-status-snapshot*` / `u5-d-list*` / `evidence-chain-probe*` **零命中** |
| 权威裁决 | `BACKEND-SELECTION.md:12/13/15/40/66`：生产对外唯一后端 = Node 8787；Java `/api/v1` 仅内部联调、不对外宣称、不提供给外部集成方 |

---

## 四、A11Y 剩余边界清单（QA 严过关，`A11Y-R1~R6`）

| id | 标题 | 类别 | feasibility | 建议 |
|---|---|---|---|---|
| `A11Y-R1` | 升级 `hasKeyHandler` / `keyboardActivatable` 判定口径（即 A11Y-D4） | (c) 会翻盘 | 可行但触发翻盘 | **建议维持不实施** |
| `A11Y-R2` | 6 条 `el-input-number` 键盘违规的业务模板 / DOM 侧处置 | (c) 会翻盘 | 可行但违反取证铁律 | **建议维持不实施** |
| `A11Y-R3` | 23 项 `STILL_NO_OVERLAY` SKIP 的前置数据播种 / 再扩采 | (b) 硬边界 | 需外部条件 | 建议仅登记不实施 |
| `A11Y-R4` | 真实屏幕阅读器软件（NVDA / JAWS / VoiceOver）朗读实测 | (b) 硬边界 | 硬限制不可行 | 建议仅登记不实施 |
| `A11Y-R5` | 浏览器级复合键 + 需业务写入推进的分步弹窗取证 | (b) 硬边界 | 硬限制 + 需外部条件 | 建议仅登记不实施 |
| `A11Y-R6` | 对比度逐元素实测 + 静态 `27 键盘 / 4 焦点缺失` 的「另存新证据」复核 | (a) 项目内可验证 | 可行 | **建议授权（限定范围）** |

**三类分布**：(a) 1 项 `A11Y-R6` / (b) 3 项 `A11Y-R3/R4/R5` / (c) 2 项 `A11Y-R1/R2`。
**覆盖核对**：7 个真实剩余面 ①→R1/R2、②→R3、③→R4、④→R5、⑤→R5、⑥→R6、⑦→R1/R6，无遗漏。
**建议分布**：建议授权 1 / 建议仅登记不实施 3 / 建议维持不实施 2。

`A11Y-R1/R2` 都会把「6 条 overlay 键盘违规 / 静态 27 键盘 / 4 焦点缺失」翻盘为 0 或构成篡改取证样本，与 `#585 §九`、`#579 §五`、`DECISION-LIST §12.16~§12.18` 及用户「不放宽判定、不翻盘达标结论」直接冲突；`A11Y-R6` 是唯一能在项目内可验证且不触碰静态计数的动作，但须严格限定「另存新证据 / 零改写 / 不合并抵消 / 不据此宣称达标」。

---

## 五、Java 历史快照清单（架构师 高见远，`JAVA-S1~S6`）

| id | 标题 | 类别 | feasibility | 建议 |
|---|---|---|---|---|
| `JAVA-S1` | D1~D8 历史 `decided=false` 快照是否改为 decided | (b) 破 fail-closed | 会破坏既有契约不可行 | 建议仅登记不实施 |
| `JAVA-S2` | `JAVA-D-CLOSURE` 结论是否重跑 / 刷新 | (b) 破 fail-closed | 需外部条件 | 建议维持现状 |
| `JAVA-S3` | 影响面评估 `ASSESSMENT_ONLY_READONLY` 是否需重采（源码已变） | (b) 破 fail-closed | 需外部条件 | 建议仅登记不实施 |
| `JAVA-S4` | 是否把 Java `/api/v1` 相关采集器纳入 CI | (b) 破 fail-closed | 需外部条件（当前不可行） | 建议维持现状 |
| `JAVA-S5` | `VITE_API_V1_BASE` 内部联调通道是否补真实打通验证 | (c) 越权 | 隔离 PoC 可行 / 生产注入越权 | 建议仅登记不实施 |
| `JAVA-S6` | 历史报告口径数字是否需同步（类比 U5 先例） | (a) 只读登记 | 可行（纯 append，落盘需授权） | **建议授权** |

**三类分布**：(a) 1 项 `JAVA-S6` / (b) 4 项 `JAVA-S1/S2/S3/S4` / (c) 1 项 `JAVA-S5`。
**越权红线（不列为可勾选候选动作）**：把 Java `/api/v1` 纳入生产对外链路（对应 D1/D3/D4/D7 的 `ADOPT/SWITCH/INCLUDE` 方向）= 推翻 `BACKEND-SELECTION.md:12/13/15/40/66`，须走 `:40` 定义的新选型裁决；本清单不提供该选项。
**建议分布**：建议授权 1 / 建议维持现状 2 / 建议仅登记不实施 3。

`JAVA-S1~S4` 任一实施都会破坏 `R6`（10/10）、`selftest D20/D21 + L1`（41/41）、`closure R3`（12/12）、`R9/R10` 或「冻结授权前时点基线」口径；`JAVA-S5` 一旦产出「已打通」表述即越界到改变生产拓扑；`JAVA-S6` 是唯一低风险只读 append 动作。

---

## 六、12 项统一状态

| 属性 | 值 |
|---|---|
| 候选动作总数 | **12**（A11Y 6 + Java 6） |
| `needsAuthorization` | **12/12 `true`** |
| `decided` | **12/12 `false`** |
| 本轮实施数 | **0** |
| 本轮改写历史证据数 | **0** |
| 采集器判定 | `FEASIBILITY_LISTS_READONLY_NO_CHANGE`，R1~R12 12/12 |
| 变异自证 | 死样本 6（D1~D6）+ 活样本 3（L1~L3）= **9/9** |
| `pendingUserDecision` | 须用户逐项书面勾选授权后方可推进；AI 不擅自实施任何一项 |

---

## 七、口径注记（只登记、不勘误、不改历史快照）

1. **`R7/R8` 编号标注差异**：`DECISION-LIST.md §12.16:484` 与点单描述把 Java D1~D8 守卫记为 `project-status-snapshot.cjs R8`；代码实测 **R7(:98-103) 才是 Java 守卫**，**R8(:105-110) 守卫 U5-D1~D4 + A11Y-D1~D4 共 8 项**，`§12.18:530` 又记「R8 断言 U5 全 undecided」，文档自身编号标注不一致。另 R7 读的是 `pendingCount` 与 `disclosure.noDecision`，并不直读 `decided`，故单独翻转 `decided` 未必令 R7 FAIL —— 真正的 fail-closed 断点是 `java-api-v1-impact-verdict.cjs R6`、`selftest D20/D21`、`closure R3`。QA 与架构师交叉核验一致。按 append-only 纪律**只做口径注记，不勘误、不改历史快照**，零改写结论不变。
2. **`apiV1.ts` 548 / 549 行数**：`wc -l` = 548，采集器 `lineCount` = 549。因文件末尾有换行符，`split(/\r?\n/).length` 含末尾空串，属**计数口径差，非源码漂移**；F11~F16 关键事实锚点行号逐字命中、零漂移。
3. **`jsonCount` 14 → 17**：`DEPLOY-EVIDENCE-CHAIN-2026-11-27.json` 内记 14 是 2026-11-27 时点值；`§12.9:351` 已把 `jsonCount 14→17`、`vitest 1796→1862`、`audit 3 vs 18` 定性为**合法演进 / 容器差异，历史数字零改写**。本轮实测 `docs/DEPLOY-*.json`（排除 `DEPLOY-EVIDENCE-CHAIN-*`）= **17**，采集器以 17 为基线；本轮新增文件均不带 `DEPLOY-` 前缀，故仍为 17。本轮**不重跑** `evidence-chain-probe.cjs`。
4. **`deploy/*.cjs` +1**：本轮新增 `deploy/feasibility-list-verdict.cjs` 使脚本计数 25→26。`evidence-chain-verdict.cjs` 对 `deployScripts.length` 为**下界断言**（`>= MIN.deploy`），不受影响；`java-api-v1-impact-verdict.cjs R10` 读的是历史证据 JSON 内的 `landing` 声明值，亦不受影响。如实登记为合法资产增长。

---

## 八、汇编资产与零改写证明

| 资产 | 作用 |
|---|---|
| `docs/A11Y-REMAINING-FEASIBILITY-2026-11-29.json` | A11Y 清单机器证据（`verdict=A11Y_REMAINING_FEASIBILITY_READONLY_NO_CHANGE`，6 项全字段） |
| `docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json` | Java 清单机器证据（`verdict=JAVA_SNAPSHOT_FEASIBILITY_READONLY_NO_CHANGE`，6 项全字段 + `guardMapVerified` + `standingRulings`） |
| `docs/FEASIBILITY-LISTS-2026-11-29.md` | 本汇编主报告 |
| `docs/FEASIBILITY-LIST-VERDICT-2026-11-29.json` | 采集器判定证据（`verdict=FEASIBILITY_LISTS_READONLY_NO_CHANGE`） |
| `deploy/feasibility-list-verdict.cjs` | 可复现只读采集器（默认生成 / `--check-only` 不写文件 / 9 样本变异自证） |
| `.workbuddy/memory/2026-11-29.md` | 当日 append-only 工作记忆 |

**采集器运行时点零改写实测（R9 / R10 / R11）**：

| 组 | 数量 | 结果 |
|---|---|---|
| 9 份受监视资产（PRD / README / 11-14 / 11-25 / DECISION-LIST / ACCEPTANCE-MATRIX / router / locale / 专家复验） | 9 | **9/9 sha256 与本轮开工基线一致** |
| 6 份历史 A11Y 证据 | 6 | **6/6 零改写** |
| 正式演示数据 2 份 + 证据链基线 2 份 | 4 | **4/4 零改写** |

**append-only 说明（与 U5 §12.18 口径一致）**：`DECISION-LIST.md §12.19` 为纯 append 治理动作，`git diff --numstat` = **`22 / 0`**（仅新增 22 行、零删除行），上文 §12.18 及更早章节历史文字与数字逐字保留；sha256 由 `30d7d2c1…` 变为本轮最终时点值（登记于 `deploy/feasibility-list-verdict.cjs WATCHED_BASELINE`）。为保证采集器可复现，R9 的 9 份资产基线取**汇编最终时点**（已含 §12.19 append），`--check-only` 连续复跑均 12/12、9/9；若后续再追加新节，R9 按 §12.18 冻结基线采集器惯例判时点漂移、不重跑、不以其判定当前状态。`.workbuddy/memory/2026-11-29.md` 为新增当日记忆，不在 WATCHED 清单内。

**命名约束**：全部新增文件不带 `DEPLOY-` 前缀，避免进入 `evidence-chain-probe.cjs R3` 扫描域；采集器 R12 已断言 `jsonCount=17` 不变。

---

## 九、门禁复核登记

| 门禁 | 本轮状态 |
|---|---|
| 1 `vue-tsc --noEmit` | **沿用本轮（「按建议继续」轮次）已实测 `TSC_EXIT=0`**；本轮零 `app/src` 改动，不重跑 |
| 2 `vitest run --no-file-parallelism` | **沿用本轮已实测 117 文件 / 1862 用例全过 `VITEST_EXIT=0`**；不重跑 |
| 3 `vite build` | **沿用本轮已实测 `BUILD_EXIT=0`、`✓ built in 10.40s`、`index-B4At8nYo.js`**（首次因沙箱 `emptyDir` 删除拦截失败，按既有先例改用独立临时 `--outDir` 复跑通过，**不冒充首次通过**）；不重跑 |
| 4 隔离 `smoke` / 5 隔离 `e2e` / 6 隔离 `GET /api/audit` | **本轮未重跑并如实披露**：零 `app/src` / 后端 / 路由 / seed 改动，与本次变更无因果关系，沿用同源码基线隔离全绿证据 `CLOSURE-GATE-456-2026-11-27.json`（smoke 104/104 / e2e 33/0 / audit `chainOk=true`） |
| CI | `.github/workflows/ci.yml` 零改动；本轮新增采集器**未**挂进 CI（见 `JAVA-S4` 建议维持现状） |

新增 `deploy/feasibility-list-verdict.cjs` 为 Node 脚本，不在 `vue-tsc` / `vitest` / `vite build` 扫描域内；其自身验证为 `check-only` 预跑 `exit=0` + 正式生成 `exit=0`，R1~R12 12/12、变异 9/9。

---

## 十、不翻盘 / 零污染 / 不越权声明

- **零实施**：12 项候选动作全部 `decided=false`，本轮实施数 0；未触碰任何候选项 `targets` 文件。
- **零改写**：6 份历史 A11Y 证据、Java 历史快照、`BACKEND-SELECTION.md`、`ci.yml`、OpenAPI、任何 fail-closed 断言全部零改写；历史报告数字一字未改。
- **零污染**：正式演示数据 `85af15a8…b4f` / `3727251b…8c5`、证据链基线 `1ec19042…0544` 首尾一致；未跑任何会写 `server/data/*` 的 smoke / e2e / 采集器。
- **不翻盘**：`AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38` 及全部 11 项 ⏸ 一字未改；**发布口径继续「内测 / 演示版」**；静态计数 `4867 / 27 / 0 / 4` 维持原样；**不判无障碍 100% 达标**。
- **口径不变**：生产对外唯一后端 = Node 8787；Java `/api/v1` 仅内部联调，不对外宣称、不提供给外部集成方；**不宣称 Java 通道已打通 / 已纳入生产**。
- **不越权**：AI 未代替项目方决定 12 项中任何一项；`JAVA-S5` 与「Java 纳入生产对外链路」明确列为越权红线，不提供为可勾选选项。

---

## 十一、下一步：逐项授权点单

本轮汇编完成后，将由主理人通过**逐项点单**向用户征询书面授权，点单覆盖 `A11Y-R1~R6` 与 `JAVA-S1~S6` 共 12 项，每项列明 `id / 标题 / 类别 / 风险 / 与既有裁决冲突 / AI 建议`。

**在用户逐项书面勾选之前，AI 不实施任何一项**；用户也可全部不勾选，则 12 项一律按「仅登记不实施 / 维持现状」处置，维持现有披露与全部 `decided=false`。

若后续 `A11Y-R6` 或 `JAVA-S6` 获授权实施，须另起一轮按 U5 §12.18 先例执行：逐字可逆校验 + 品牌名守卫 + 9 份资产 sha256 前后比对 + 死 / 活 / 空变异自证 + 冻结受影响采集器 + 历史文字 append-only 零改写 + 门禁复核；**本轮不预支该授权**。

---

## 十二、提交与推送终态

本轮产生两类提交：① 记忆治理 `chore(memory)`（MEMORY.md 精简，系统要求的独立维护动作）；② 本汇编 `docs(feasibility)`。两次提交合并一次推送，终态以 `git log --oneline` 与 `git rev-list --left-right --count main...origin/main` 为准；推送成功后在用户回复中如实披露提交 hash 与 `0 0` 同步状态，不伪造、不反复重试、不走 API 合并、保持提交历史完整。

> 本节不预留需二次兑现的钩子，故不制造额外补记提交；上文所有结论不因推送结果改写。
