# JAVA-S6 Java 历史快照口径矩阵（2026-11-29，用户逐项书面授权实施）

> **判定：`JAVA_S6_CALIBER_MATRIX_APPEND_ONLY_NO_REWRITE`**（纯 append-only 只读登记：新增 1 份带 `verdict` 的口径矩阵 + `DECISION-LIST.md §12.20` 索引；**历史报告文字 / 数字 / 断言 / 配置零改写**，非架构实施、非放行结论、不翻盘验收判定）

---

## 一、授权链（如实登记，含冲突消解）

| 项 | 内容 |
|---|---|
| 授权来源 | 用户 2026-11-29 逐项书面点单 + 整体口径「按 AI 建议 (Recommended)」+ 用户「按建议继续」确认推进 |
| Q1 A11Y 1/2 | `A11Y-R1, R2, R3, R4`（全 4 项） |
| Q2 A11Y/Java | `A11Y-R5, R6, JAVA-S1, S2`（全 4 项） |
| Q3 Java 2/2 | `JAVA-S3, S4, S5, S6`（全 4 项） |
| **Q4 整体口径** | **按 AI 建议 (Recommended)** |

**冲突已明示并消解**：Q1~Q3 逐项勾选了全部 12 项（其中含 `A11Y-R1/R2` 会翻盘达标结论、`JAVA-S5` 越权改变生产拓扑、`JAVA-S1~S4` 破坏 fail-closed 断言），Q4 却选「仅授权 2 项 (a) 类」。Q4 的问题定义明确为「与整体选择不一致时以哪项为准」，用户选定以整体选择为准，故：

> **授权范围 = `A11Y-R6` + `JAVA-S6` 2 项；其余 10 项维持 `needsAuthorization=true / decided=false`，不实施。**

主理人在实施前已向用户醒目披露该冲突与更正通道，用户以「按建议继续」确认推进、未提出更正。原始点单结果与消解依据在 `docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json → authorization` 逐字段留痕，不隐藏、不改写、不擅自扩大授权范围。`JAVA-S5` 与「Java 纳入生产对外链路」仍是越权红线，不因全勾而进入授权范围。

## 二、与上一轮的严格区分

| | 资产 | 性质 |
|---|---|---|
| 上一轮 | `docs/JAVA-SNAPSHOT-FEASIBILITY-2026-11-29.json` | 「**出清单**」交付物：12 项候选项 + 风险 + 建议 + 全部 `decided=false` |
| **本轮** | `docs/JAVA-SNAPSHOT-CALIBER-MATRIX-2026-11-29.json` | **`JAVA-S6` 授权实施产物**：授权链登记 + 10 条口径矩阵 + 分类图例 + 零改写声明 |

两者不重复计入；本节 append 索引亦不与上一轮 §12.19 重复。

## 三、口径矩阵（10 条，全部 `rewriteAction=none`）

| id | 主题 | 历史值 | 当前只读观察 | 分类 |
|---|---|---|---|---|
| `CAL-01` | vitest 用例数 | 1796（114 文件） | 1862（117 文件），11-25 实测 | 合法演进 |
| `CAL-02` | audit 链长度 | 3（隔离卷）/ 18（正式后端） | 正式演示数据仍 18 条 `chainOk true` | 合法演进 |
| `CAL-03` | 证据链 `jsonCount` | 14（11-27 时点） | **17**（11-29 实测）；本轮不带 `DEPLOY-` 前缀故不变 | 合法演进 |
| `CAL-04` | `apiV1.ts` 行数 | 549（`split(/\r?\n/).length`） | `wc -l=548`，末尾换行含空串 | 计数口径差 |
| `CAL-05` | `project-status-snapshot.cjs` 守护编号 | §12.16 记「R8 守护 Java」/ §12.18 记「R8 断言 U5」 | **R7** 才是 Java D1~D8；**R8** 守卫 U5+A11Y 8 项；**R10** 守卫 6 份证据 sha256 | 文档标注差异 |
| `CAL-06` | Java 影响面评估证据 | 44 事实 / 11 风险 / 8 pending / 10·10 / 41·41 / 17 端点 | `reproductionNote`：复跑只改时间戳、判定字段不变；F11~F16 锚点零漂移 | 时点快照 |
| `CAL-07` | `JAVA-D-CLOSURE` | 12/12 + 6/6 + `boundary` 全 0 | `userMandate` 未变、结论无变化 | 时点快照 |
| `CAL-08` | 项目状态快照计数 | `pendingDecisions.total=16` / `taskBoard 578` / 8 vs 2 | 冻结为授权前时点基线，不重跑 | 冻结基线 |
| `CAL-09` | 生产后端选型裁决 | `BACKEND-SELECTION.md:12/13/15/40/66` | 口径不变、零改写 | 权威裁决 |
| `CAL-10` | CI 与冻结采集器 | `ci.yml` 零命中 5 类采集器；§12.18 冻结 3 个 | 本轮 `ci.yml` 零改动；S6/R6 新采集器未挂进 CI | 冻结基线 |

**分类图例**：合法演进（不同时点真实演进 / 容器差异，§12.9 已定性）· 计数口径差（同源码不同统计方法，非漂移）· 文档标注差异（只注记不勘误）· 时点快照（非待办缺陷）· 权威裁决（口径不变）· 冻结基线（不重跑 / 不以其判定当前状态）。

**关键辨析**：`CAL-05` 只 sharpen 依赖图、**不改变「零改写」结论** —— 真正会因 `decided→true` / `needsAuthorization→false` 立即翻车的是 `java-api-v1-impact-verdict.cjs R6`、`selftest D20/D21 + L1`、`java-d-closure-verdict.cjs R3`；R7 读的是 `pendingCount` 与 `disclosure.noDecision`，并不直读 `decided`。按 append-only 纪律只做口径注记，不勘误历史快照。

## 四、零改写声明（纯 append-only）

| 项 | 值 |
|---|---|
| 历史报告文字 / 数字改写 | **0** |
| 历史证据 JSON 改写 | **0** |
| 配置 / 源码 / compose / OpenAPI 改动 | **0 / 0 / 0 / 0** |
| 门禁重跑 / `/api/v1` 运行时请求 | **0 / 0** |
| 新增资产 | 本矩阵 JSON + 本报告 + `DECISION-LIST.md §12.20` 索引 |

9 份受监视资产 sha256 活比对由 `deploy/s6-r6-implementation-verdict.cjs` 独立证明；`DECISION-LIST.md` 因 §12.20 纯 append 由 `git diff --numstat` 零删除行单独证明（与 U5 §12.18 同口径）。

## 五、口径不变 / 不翻盘

- 生产对外唯一后端 = **Node 8787**；Java `/api/v1` 仅内部联调，不对外宣称、不提供给外部集成方；**不宣称已打通 / 已纳入生产**。
- `JAVA-D-CLOSURE` 的 `DECIDED_MAINTAIN / DECIDED_NOT_APPLICABLE` 是**登记收口**不是纳入实施；D1~D8 历史未决快照 `needsAuthorization=true / decided=false` 零改写。
- `AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38` 与 11 项 ⏸ 一字未改；发布口径继续「内测 / 演示版」；5 项外部依赖仍开放。
- 本矩阵中「当前只读观察」仅为事实登记，**不触发任何历史证据回写**；把「同步数字」误执行为改写历史报告数字（U5 先例 `U5-D1` 判为高风险：时点快照改后等于篡改历史）在本轮被 `rewriteAction=none` 全程阻断。

## 六、待拍板（维持 `decided=false`）

`A11Y-R1~R5`、`JAVA-S1~S5` 共 10 项维持不实施；`A11Y-D4`、`EVM-D4-A/B/C`、Java 历史未决快照、5 项外部依赖、`#121` 均维持原状。AI 未代替项目方决定任何一项，未把 (b)/(c) 类动作包装成可实施项。
