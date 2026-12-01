# 工作区异常改动 · 只读留痕（2026-12-01）

> 判定：`WORKTREE_ANOMALY_RECORDED_NO_ACTION` —— **只登记，不回退、不丢弃、不覆盖、不提交、不推送**
> 触发：用户「同意按建议推进」→ 只读先行核验发现工作区异常改动 → 用户逐项点单 Q1「保留现状·仅登记异常」
> 配套：`docs/WORKTREE-ANOMALY-2026-12-01.json`（机器证据）｜`docs/EXTERNAL-DEPENDENCY-READONLY-2026-12-01.{md,json}`（Q2 只读清单）
> **性质：非验收判定、非整改、非翻盘、非放行、非恢复、非丢弃；本轮零实施。**
> 水印：**供参考 · 不替代人工放行 / 确认**

---

## 一、一句话总结

`docs/ASSESSMENT-GAP-2026-12-01.md` 在已提交定稿版之外出现一笔**来源不明的未提交改动**（Markdown 表格自动格式化 + `D1~D8`→`D1~~D8` 等 1 处语义改写），工作区 sha256 由 `a8fce3be…` 漂移为 `8c3c3104…`。用户点单「保留现状·仅登记异常」，故工作区 `M` 原样保留，本文件只如实留痕；**两个权威采集器仍 12/12 + 9/9，但该结论落在守卫范围外，不得当作零污染证据**。

## 二、点单结果（用户书面授权范围）

| 问题 | 用户选择 | 授权边界 |
|---|---|---|
| Q1 异常处置 | **保留现状·仅登记异常** | 不回退、不丢弃、不覆盖；新增 1 份只读留痕文档；工作区仍保留 `M` |
| Q2 后续推进 | **关闭评估团队** + **外部依赖只读清单** | 未勾「Host 放行后单次 push」→ **本轮零推送**；未勾「仅收尾」→ 按勾选两项执行 |
| 未获授权 | 提交 / 推送 / 恢复 HEAD / 新建采集器 / 实施任何外部依赖 | 一律不做 |

> 纪律留痕：本轮「同意按建议推进」是在异常发现**之前**给出的，其三条建议（外部依赖 / Host 放行后单次 push / 关闭团队）均不含授权回写或丢弃该 `.md`；`git push` 已于 11-30 两轮被 Host 安全防护以「外部传输」拒绝，本轮**不重试、不换路径、不走 API 合并、不伪造 `0 0`**。后台通知 / 团队成员消息 ≠ 用户授权。

## 三、异常事实（全部为只读实测）

| 项 | 值 | 判定 |
|---|---|---|
| `git status -sb` | `## main...origin/main [ahead 2]`，唯一改动 `M docs/ASSESSMENT-GAP-2026-12-01.md`，暂存区空 | 🟡 异常 |
| `main...origin/main` | `2 0` | ✅ 未变 |
| HEAD / origin/main | `10dbec7b911291af220eaf81c5cfbe55f48419a1` / `df7cc307bfb1057a7ba89f202055faefc320677b` | ✅ 未变 |
| 该 `.md` 工作区 sha256 | `8c3c3104fdef78f248bb78cadfd6585991c6f6236e234690dfd60fc610dd9e85` | 🟡 漂移 |
| 该 `.md` HEAD 版 sha256 | `a8fce3be2a5be945ffe8578d6247cf0d1d7d4b255b9d2b6674921de42a45028a` | ✅ 定稿基线 |
| HEAD blob（git 对象） | `ce2c0101034fc647567142c9501460bab8e1e3f8` | ✅ 定稿基线 |
| `git diff --numstat` | `45\t38\tdocs/ASSESSMENT-GAP-2026-12-01.md` | 🟡 |
| 文件大小 / mtime | `17398 bytes` / `2026-12-01 03:48:45.780808900 +0800` | 🟡 |
| `git status --porcelain` | `M docs/ASSESSMENT-GAP-2026-12-01.md` | 🟡 单文件 |

### 3.1 diff 形态（逐类，不美化）

| 类别 | 具体表现 | 是否改写业务结论 |
|---|---|---|
| 表格格式化 | 列宽对齐补齐、`|---|` 分隔线由 `---` 改为 `----`/`------`、表头/单元格空格补齐 | 否（纯排版） |
| 行尾空格 | 多处行尾补 2 个空格（Markdown 硬换行） | 否 |
| 顶部插入空表 | 文件首新增 `|   |   |` + `| - | - |` 两行；引用块内新增 `> |  |  |  |` + `> | --- | --- | --- |` 两行 | 否，但属**无意义内容插入** |
| **语义改写（1 处）** | `D1~D8` → `D1~~D8`、`INT-001~010` → `INT-001~~010`（`~~` 为 Markdown 删除线语法，区间号被吞） | **是**（表述被改坏） |
| 数字 / 结论 / 状态 | 5 项外部依赖、`36/38/11`、`773`、`4867/27/0/4`、`104/104`、⏸ 标记、总裁决措辞 | **零改写** |

> 结论：改动主体是外部 Markdown 格式化器的自动回写（表格对齐 + 删除线转义），**不是**主理人上一轮的写入（上一轮写入即 `a8fce3be…` 定稿版，正是本次 diff 的基线）。其中 `~`→`~~` 属格式化器误将区间波浪号当作删除线语法处理。

## 四、来源调查（只读，全部实测）

| 线索 | 结果 |
|---|---|
| `git reflog -6` | 末 6 条均为预期提交（`10dbec7`/`660b236`/`df7cc30`/`da861d5`/`93ceb18`/`9bc655b`），**无 checkout / reset / merge / cherry-pick 痕迹** |
| `git stash list` | 空（排除 stash pop 带出） |
| `.git/hooks` 自定义项 | 无（仅 `.sample`） |
| 根目录格式化配置 | 无 `prettier` / `editorconfig` / `markdownlint` 配置 |
| `core.autocrlf` | `true`；git 多次提示 `LF will be replaced by CRLF the next time Git touches it` |
| 全库 `ASSESSMENT-GAP-2026-12-01.md` 引用 | 仅 `deploy/assessment-gap-verdict.cjs:106`（`NEW_FILES` 存在性清单） |
| 全库 `a8fce3be` / `8c3c3104` 硬编码 | 无命中（无外部基线绑定） |
| 结论 | ⏸ **来源未确认**：形态高度符合外部 Markdown 预览器 / 编辑器自动格式化回写，但无法自证是哪个进程、何时、由谁触发；**不归因给用户、不归因给团队成员、不归因给后台通知** |

## 五、零污染核心判据（全部一致 ✅，活比对）

| 资产 | sha256 | 判定 |
|---|---|---|
| `server/data/state-T-1001.json` | `85af15a8c8e8a92fd5985303072116a53cf5f66d99c44d160a689af1759a3b4f` | ✅ |
| `server/data/audit-T-1001.json` | `3727251ba41fa006609f2b9ce6fb3dd5925d84dd0026402dfc39b066b7cb85c5` | ✅ |
| `docs/DEPLOY-EVIDENCE-CHAIN-2026-11-27.json` | `1ec190427f18a56818892a08508d5a658be163c7bf1f00ac01773bb0e7470544` | ✅ |
| `docs/DEPLOY-GATE-ISOLATED-2026-11-26.json` | `7745733dcccc1c2ae99e9826ab0139562294b57621f8abfebf969393a0a15003` | ✅ |
| `docs/DECISION-LIST.md`（全文） | `922b67ebf53bb69a41596e5fe3d2684c81d327c88df04b9e6f7030aef16daf98` | ✅，不含 `### 12.22` |
| `docs/ASSESSMENT-GAP-2026-12-01.json` | `f597583d28a1a72770a4e07f6c44c76fe2dc7ea14b7b51a8dde930d9ff71a948` | ✅ |
| `docs/ASSESSMENT-GAP-VERDICT-2026-12-01.json` | `83e675760840cd654b0db0fcc2c48a34c9d65c525744f1d0560333f4589865e7` | ✅ |
| `docs/AUTH-BALLOT-2026-11-30.json` | `1752186f5608258bed954ac191feac89b46b48e7c712aa7d247e11ea0bbbdb8f` | ✅ |

## 六、⚠ 关键口径：为什么 `12/12 + 9/9` 不能当「没问题」

只读复跑两个权威采集器，仍全绿：

- `deploy/auth-ballot-verdict.cjs --check-only` → `AUTH_BALLOT_RECORDED_NO_IMPLEMENTATION`，`RULES=12/12 MUTATION=9/9`，`jsonCount=17`
- `deploy/assessment-gap-verdict.cjs --check-only` → `ASSESSMENT_GAP_APPEND_ONLY_VERIFIED`，`RULES=12/12 MUTATION=9/9`，`decisionListUnappended=true`、`jsonCount=17`

**但这不是零污染证据，而是采集器的既定边界：**

1. `deploy/assessment-gap-verdict.cjs:91` 注释明确：「不含采集器自身 / 判定 JSON / **主报告 MD** / 记忆文件，避免自指」。
2. `GAP_ASSET_BASELINE`（`:95-97`）**只收 `docs/ASSESSMENT-GAP-2026-12-01.json`** 机器证据；`WATCHED_BASELINE`（`:49-59`）的 9 份是历史资产，`A11Y_EVIDENCE_BASELINE` 6 份、`DEMO_BASELINE` 4 份、`PRIOR_ASSET_BASELINE` 14 份、`BALLOT_ASSET_BASELINE` 1 份，**均不含本轮主报告 MD**。
3. `NEW_FILES`（`:104-110`）仅用于 R11 的 `noDeployPrefix` 前缀检查与清单登记，`:220` 判定只看前缀、不做 sha256 硬比对。
4. `deploy/auth-ballot-verdict.cjs` 同理，`NEW_FILES`（`:105`）亦为硬编码清单。

> 因此主报告 MD 的字节漂移**落在所有采集器守卫之外**，只能靠 `git status` + `git diff` + sha256 人工如实披露。**本轮不新建采集器把新资产纳入基线**：那会重演自指问题，且与「如实披露采集器边界」的主题相悖。

## 七、影响判定

- ✅ **不污染已提交内容**：`660b236` / `10dbec7` 中存的是定稿版 `a8fce3be…`；将来 push 推上去的也是定稿版，漂移只在工作区。
- 🟡 **污染工作区零污染判据**：`git status` 出现非预期 `M`；若后续任何 `git add -A` / `git commit -a`，会把格式化漂移带入库，破坏 append-only。
- ⏸ **处置待定**：恢复 HEAD 版属「丢弃工作区改动」，需用户单独书面授权；本轮明确不执行。
- 历史评估文档中「`ahead 1` 未推送」为**该时点**事实，一字未改；本文件登记的当前时点是 `ahead 2`（`2 0`），属合法时点差，非改写。

## 八、本轮处置与边界

| 约束 | 状态 |
|---|---|
| 回退 / 丢弃 / 覆盖该 `.md` | ❌ 未执行（用户选「保留现状」） |
| `git add` / `commit` / `push` | ❌ 全未执行 |
| 新增采集器 / 判定证据 / 变异自证 | ❌ 未新建（按「仅登记」口径最小化） |
| 修改既有资产 / append 主索引 | ❌ 零改写；`DECISION-LIST.md` 仍 `922b67eb…`、无 §12.22 |
| 六门禁 / 冻结采集器 / 写入型脚本重跑 | ❌ 零重跑 |
| 新增文件命名 | ✅ 均不带 `DEPLOY-` 前缀 → `jsonCount=17` 不变；`evidence-chain-verdict.cjs` 对 `deployScripts.length` 为 `>=` 下界断言，本轮未新增 `deploy/*.cjs` |
| 发布口径 | ✅ 仍「内测 / 演示版」；总裁决「有条件放行内测 / 演示版，未达正式生产发布门槛」继续有效 |
| 不翻盘 / 不越权 | ✅ 不判无障碍 100% 达标、不宣称 Java 通道打通或纳入生产、不宣称零缺陷 |

## 九、可复现核验命令（只读，任意时点可复跑）

```bash
ROOT="/f/WorkBuddy/2026-10-31-19-11-31"
git -C "$ROOT" status -sb                       # 期望：## main...origin/main [ahead 2] + M docs/ASSESSMENT-GAP-2026-12-01.md
git -C "$ROOT" rev-list --left-right --count main...origin/main   # 期望：2	0
git -C "$ROOT" diff --numstat -- docs/ASSESSMENT-GAP-2026-12-01.md  # 期望：45	38
sha256sum "$ROOT/docs/ASSESSMENT-GAP-2026-12-01.md"   # 期望：8c3c3104…（工作区）
git -C "$ROOT" show HEAD:docs/ASSESSMENT-GAP-2026-12-01.md | sha256sum  # 期望：a8fce3be…（HEAD）
git -C "$ROOT" ls-tree HEAD docs/ASSESSMENT-GAP-2026-12-01.md  # 期望：blob ce2c010…
(cd "$ROOT" && node deploy/auth-ballot-verdict.cjs --check-only)      # 期望：12/12 + 9/9
(cd "$ROOT" && node deploy/assessment-gap-verdict.cjs --check-only)   # 期望：12/12 + 9/9
```

> `--check-only` 模式完全不写文件；复跑会因 `generatedAt` 产生不同字节，但 R1~R12 判定字段与变异自证结果保持不变（基线为硬编码定稿时点值，不读取 git 状态）。

## 十、待用户逐项书面授权

1. 是否授权**恢复** `docs/ASSESSMENT-GAP-2026-12-01.md` 为 HEAD 定稿版 `a8fce3be…`（= 丢弃当前工作区改动，需单独确认）。
2. 是否授权把本轮 4 份登记资产**本地提交**（当前 `ahead 2` → `ahead 3`），或维持未跟踪状态。
3. Host 侧实际放行外部传输后，是否授权发起**一次单独 `git push`**（当前 `ahead 2` = `660b236` + `10dbec7`）；若再次被拒立即停止、不重试。
4. 5 项外部依赖中哪一项先启动（见 `EXTERNAL-DEPENDENCY-READONLY-2026-12-01.md`）；均需真实环境 / 凭据 / 真人签署，AI 不越权代劳。

---

> 水印：**供参考 · 不替代人工放行 / 确认**。本文只登记事实与口径，不构成验收判定、整改、翻盘或放行。
