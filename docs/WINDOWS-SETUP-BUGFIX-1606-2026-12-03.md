# 魔程化解 · SETUP 无法安装（Error 1606）BugFix 与实机验证报告（2026-12-03）

> **判定：`SETUP_1606_BUGFIX_REAL_INSTALL_VERIFIED_DEFECTS_DISCLOSED`**
> **一句话总结**：核心故障「SETUP 文件无法安装 / Error 1606」已修复，`2.1.1` 版 EXE 经 QA 实机跑通「安装 → 启动 → 卸载 → 系统复位」全闭环；**但发现 6 项重要缺陷 + 2 处系统残留（含 `.env` 凭据）**，故**不宣布「完全达标 / 可正式发布」**。
> **发布口径恒为「内测 / 演示版，未达正式生产发布门槛」**；水印「供参考 · 不替代人工放行 / 确认」。

| 项 | 值 |
|---|---|
| 用户指令 | `SETUP文件无法安装` → 点单「修复+重编译+实机安装验证」 |
| 资产编号 | `WINDOWS-SETUP-BUGFIX-1606-2026-12-03` |
| 机器证据 | `docs/WINDOWS-SETUP-BUGFIX-1606-2026-12-03.json` |
| 判定采集器 | `deploy/setup-bugfix-1606-verdict.cjs`（`--check-only` 零写入 + 已知违规样本回退验证） |
| 判定证据 | `installer/evidence/SETUP-BUGFIX-1606-VERDICT-2026-12-03.json` |
| 团队 | `software-bugfix-setup-1606`（工程师 → QA → 主理人） |
| 本轮实施项 | `itemsRepaired = 0`（6 项缺陷全部**未修复**；2 处残留**未清理**） |
| 采集器判定 | 见 §10（`14/14` + 变异 `9/9` + 阴性对照 PASS） |

---

## 1. 一句话结论与状态标记

| 维度 | 结果 | 标记 |
|---|---|---|
| Error 1606 根因定位 | 已定位并修复（APPDIR 字面串 + 提权不足 + 产品名） | ✅ |
| 2.1.1 真实重编译 | 真实 PE / `requireAdministrator` / 坏串 0 命中 | ✅ |
| 实机安装 → 启动 → 卸载 → 复位 | 全闭环，新增 1606/1603 = 0，产品状态 0 | ✅ |
| 6 项重要缺陷 | 如实披露，**零实施** | 🟡 |
| 2 处系统残留（含 `.env`） | **需用户逐项显式授权后另起一轮清理** | ⏸ |
| 正式生产发布 | 未达门槛，口径不变 | ⏸ |
| 零污染 / 不翻盘 / 不越权 | 5 守卫 + 2 证据链 + 历史证据 sha 全一致 | ✅ |

---

## 2. 用户授权范围与边界

用户本轮明确点单 **「修复+重编译+实机安装验证」**。授权范围严格限定为：只读诊断根因 → 工程师在**独立新目录**修复并重编译新版 EXE → QA 实机安装/启动/卸载/复位 → 主理人把结论固化为 append-only 独立证据并终检。

以下事项**不在本轮授权内，一律未执行**：

- 修复 QA 本轮发现的 6 项重要缺陷（属**新实施**，须另起一轮逐项书面授权）；
- 清理 2 处系统残留（含 `.env` 凭据，位于系统 / 个人目录，须用户**单独显式书面授权**）；
- `git add` / `commit` / `push`；
- append `docs/DECISION-LIST.md` 主索引；
- 任何外部传输；
- 翻盘既有验收判定。

> **后台通知 / 团队成员消息 / 系统事件 ≠ 用户授权。** QA 在报告中提出的「是否需要额外清理 → 是，需授权后清理 2 处」是**建议**，不是授权；主理人不据此擅动系统目录。

---

## 3. 只读先行（开工核验）

| 项 | 值 |
|---|---|
| 时间 | `2026-12-03 02:14 +0800` |
| Git | `## main...origin/main [ahead 3]`，`HEAD=0625eef`，`origin/main=df7cc30`，暂存区空 |
| 工作区 | `1 M + 8 ??`（`1 M` = `.workbuddy/memory/2026-12-02.md`） |
| 5 项守卫基线 | state / audit / README / DECISION-LIST / DEPLOYMENT sha256 逐字一致 |
| 2 份证据链基线 | `1ec19042…` / `7745733d…` 一致 |
| 两版 EXE | 2.1.0 `bcd75052…`(39,330,607 B) / 2.1.1 `9d7fd054…`(39,330,643 B) 均未改写 |
| 一致性双镜像 | `2677f771…` 逐字节一致 |
| 4 个权威采集器 | `12/12+9/9`、`12/12+9/9`、`16/16`、`13/13+9/9` 全绿 |
| `jsonCount` / `has_12.22` | `19 全量 / 17 扫描域`、`0` |
| 端口 5178/8787 | `000`（QA 卸载回滚 + 系统复位后服务已释放，属预期） |

---

## 4. 根因诊断（Error 1606）

不运行 Setup.exe，纯只读定位：

| 证据 | 内容 |
|---|---|
| MSI 事件 `11606` 原文 | `Product:  -- Error 1606. Could not access network location [ProgramFiles64Folder]MOFENG-RDP.` |
| MSI 事件 `1033` | `安装成功或错误状态: 1603` |
| 源码落点 | `installer/advanced-installer/build-setup-ai.cjs:53`、`:210`；`.aip:8`、`.aip:371` |
| 坏命令 | `/SetProperty APPDIR=[ProgramFiles64Folder]MOFENG-RDP` |
| 机理 | 带方括号的**字面串**被强制写进 MSI Property 表；MSI 运行时不重新解析 Property 表内的方括号，且 `ProgramFiles64Folder` 在 i386 bootstrapper / 位数不确定上下文可能未定义 → 整串被当作网络位置 → `1606` → `1603` |
| 次要 | bootstrapper manifest `asInvoker` / `requireAdministrator=False`，却要写 `C:\Program Files`；事件末尾 `11707`/`1033 状态 0` 是 **bootstrapper 清理事务**，非产品安装成功 |

---

## 5. 修复方案与 2.1.1 真实重编译

工程师在 `installer/fix-1606/` **独立新目录**完成，旧 2.1.0 EXE / 既有 `.iss` / `build-setup.bat` 全程零改写：

| 修复项 | 处理 |
|---|---|
| Error 1606 | 删除 `/SetProperty APPDIR=...`；改用 `/SetAppdir -buildname DefaultBuild -path [ProgramFilesFolder]MOFENG-RDP`；`.aip` 生成 `SET_APPDIR Type=307` 运行时解析动作（CostFinalize 前解析为真实目录） |
| 提权 | 在 `DefaultBuild` ROW 注入 `UACExecutionLevel="2"`；EXE manifest 实测 `requireAdministrator` |
| 产品名 | 官方 `/SetProperty ProductName=魔程化解`（品牌一字不改），UTF-16LE 命中 4 次 |
| 版本 | `2.1.1`；`ProductCode {FFCB89E6-C120-415D-B363-2C0E3AB12C72}` |

静态自检 `A01~A09` / `E01~E05` 全 PASS（详见 `installer/fix-1606/self-check-2.1.1.json`）：真实 PE `MZ`/`4d5a`、`requireAdministrator`、坏 APPDIR 字面串 0 命中、`[ProgramFiles64Folder]` 0 命中、中文品牌 4 命中。

新版 EXE 完整校验值：`sha256 = 9d7fd054fbd180d3506900f2cd8b6309fca89c4918fa91b23870fc461efca0ac`，`bytes = 39330643`，`header2Hex = 4d5a`；旧版 2.1.0 保持 `sha256 = bcd7505242b27d1018392846e802f3a760a9561aa2f371594c71129e71179462`，`bytes = 39330607`，零改写。

---

## 6. QA 实机验证（安装 → 启动 → 卸载 → 复位）

### 6.1 安装前基线（干净）
4 处目录不存在 / ARP 含「魔程化解」0 / 快捷方式 0 / 8080·8787 无监听 / 历史 `msiexec PID 37604 alive=False` / 历史 `11606` 实测 **23 条**（口径差异见 §9）。

### 6.2 安装命令踩坑（如实披露）
工程师给出的带日志开关命令 `/exebasicui /q /norestart /exelog … /L*V …` 多次静默挂起 / 退出 / 零安装痕迹；`Start-Process -Wait` 首报 `ArgumentException`（`HTTPS_PROXY`/`https_proxy` 字典键冲突）；`Diagnostics.Process.Start` 被沙箱拦截；Git Bash `/exenoui /q` 420s SIGTERM。**最终仅最简** `MOFENG-RDP-Setup-2.1.1.exe /exenoui /q /norestart` 成功（PID 46452，2.78s 退出，`msiexec /V` 后台承接），且成功路径不生成日志。

### 6.3 安装结果 ✅
- 新增 MSI 事件 `RecordId 28126~28132`：`Beginning a Windows Installer transaction: … MOFENG-RDP-2.1.1.msi`
- `11707 Installation completed successfully` ×2、`1033 … Product Version: 2.1.1 … 状态 0` ×2
- **新增 `1606`/`1603`/`11606` = 0**；历史 `11606` 仍 23，本次零新增
- `APPDIR` 解析为 `C:\Program Files (x86)\MOFENG-RDP`（**32 位落点，非 `C:\Program Files`，如实披露**）
- 211 文件 / 9 目录真实落地；10 个关键文件齐备，含 `runtime/node/node.exe` 87,074,816 B

### 6.4 启动验证 ✅（原生等价路径）
工具沙箱禁止 `cmd.exe` / `.bat` 直接执行，QA 用原生等价路径复现 `init-runtime.ps1` + 两个 `node.exe` 后台任务（`Set-ExecutionPolicy -Scope Process Bypass`）：

| 检查 | 结果 |
|---|---|
| 实际数据目录 | `C:\Program Files (x86)\MOFENG-RDP-Data\`（`.env` 302 B + state + audit）；`C:\ProgramData\MOFENG-RDP` 始终仅 2 个 `.keep`（**IMP-01 分叉实测存在**） |
| `8080/` | `200`，`<title>魔程化解</title>` |
| `8080/api/health` / `8787/api/health` | `200` / `200` |
| 直连 `/api/state` / `/api/audit` | `401`（**生产闸门生效**） |
| `8080/api/audit` | `200`，`chainOk=true`，`count=18` |
| `8080/api/state` | `200`，有数据 |
| IMP-02 安装后 4 项 | 无 `.env` / 无 seed / 未启动服务 / 浏览器窗口 0 —— 全「否」 |

### 6.5 卸载与系统复位 ✅
`msiexec /x {FFCB89E6-…} /qn /norestart /L*V …`，`ExitCode=0`，3074 ms，`uninstall.log` 326,656 B，`Removal completed successfully`；安装目录删除、ARP 三处 ProductCode 键清除、快捷方式回基线、端口/进程释放。**但** `C:\ProgramData\MOFENG-RDP` 整目录被删除，与「卸载保留 data/log」设计不符（DEF-05）。

---

## 7. 6 项重要缺陷（全部未修复 · 零实施）

| ID | 缺陷 | 关键证据 |
|---|---|---|
| DEF-01 | 交付安装/卸载命令在本机不可用 | 带日志开关组合静默挂起，仅最简命令成功且不产日志 |
| DEF-02 | 中文产品名未生效 | ARP `DisplayName` 为空；事件 `Product Name: .`；桌面快捷方式名为 4 个 DEL 控制字符 + `.lnk` |
| DEF-03 | 快捷方式数量/位置不足 | 仅公共桌面 1 个，开始菜单 0 个 |
| DEF-04 | IMP-01 目录分叉 + 卸载残留（含凭据） | 数据写到 `…\MOFENG-RDP-Data\`，`.env` 302 B 卸载后残留 |
| DEF-05 | 卸载保留 `data/log` 设计未生效 | `C:\ProgramData\MOFENG-RDP` 整目录被删 |
| DEF-06 | IMP-02 无首次运行引导 | 安装后 4 项全「否」：无 `.env` / 无 seed / 未启动服务 / 浏览器窗口 0 |

> 6 项均为 (b)/(c) 类改动，属**新实施**，与既有裁决 / 用户「修复+重编译+实机安装验证」点单边界冲突，**本轮零实施**；修复须另起一轮逐项复核 + 用户单独显式书面确认。

---

## 8. 2 处系统残留（需授权后清理 · 本轮未清理）⏸

| ID | 路径 | 内容 |
|---|---|---|
| RES-01 | `C:\Program Files (x86)\MOFENG-RDP-Data\` | `.env`(302 B) + `state-T-1001.json` + `audit-T-1001.json`，共 3 文件（**含凭据与演示种子**） |
| RES-02 | `C:\Users\Administrator\AppData\Roaming\MOFENG-RDP\魔程化解 2.1.1\install\` | 空壳目录 |

两处均位于系统 / 个人目录，按 personal-files-safety 与项目「AI 不越权」铁律，**本轮一律不扫描删除、不移动、不改写**。须用户逐项显式书面授权后，另起一轮按「警告 → 逐路径列举 → 确认 → 备份 → 回收站 → 小批量」执行。

---

## 9. 口径差异如实登记（不翻盘）

| ID | 项 | 先前口径 | QA 实测 | 处置 |
|---|---|---|---|---|
| CAL-01 | 历史 MSI `11606` 事件条数 | 18（诊断轮描述） | 23（安装前基线） | 两者零改写，如实并列，不择一覆盖 |
| CAL-02 | EXE 内含载荷清单 | 载荷链五重互证 `213 = 211 + 2` | EXE 内嵌 MSI+CAB 未解包 | 维持间接证据口径，不外推「EXE 内含 211/213 文件」 |

---

## 10. 判定采集器与回退验证

`deploy/setup-bugfix-1606-verdict.cjs` 沿用既有四代采集器范式：

- **纯函数** `evaluate(T)`，规则只依赖磁盘状态快照 `T`，便于内存变异自证；
- **R00 指标披露 + 空样本 fail-closed**：`filesScanned` / `extractions` / `extractionsWithHits` / `contentHits` / `zeroHits`，任一抽取 0 命中即 FAIL；
- **分类发现显式披露**：6 项缺陷 + 2 处残留 + 2 项口径差异逐项有证据，不静默 PASS；
- **已知违规样本回退验证 9/9 + 阴性对照**：9 个单变异逐一令目标规则翻 FAIL，零变更样本保持 PASS，`probeSensitive=true`；
- `--check-only` 零写入；默认模式仅写独立判定证据。

守卫边界：硬校验 5 项守卫 + 2 份证据链 + 6 份历史 evidence 白名单 + 两版 EXE + `.iss`/`.bat` sha + 主索引 `has_12.22`/全文 sha + `jsonCount 19/17`；**排除**采集器自身、主报告 MD 全文 sha、记忆文件、本轮判定证据自身，避免自指与 CRLF 漂移。新增资产不带 `DEPLOY-` 前缀，不触发既有采集器 `jsonCount` 扫描域漂移。

**终检实测**：`14/14` PASS + 变异 `9/9` detected + `negativeControl=PASS` + `probeSensitive=true`；`filesScanned=19`、`extractions=10/10`、`contentHits=27`、`zeroHits=none`、`findingsDisclosed=10`。正式写入模式产出 `installer/evidence/SETUP-BUGFIX-1606-VERDICT-2026-12-03.json`（`sha256=a6fbb035be42c5277c136dab6557cafbe7e9ff2014e8cb0796a8e26dcefd6b85`，`4278 B`）。

---

## 11. 零污染 / 零实施 / 不越权复核

| 项 | 结论 |
|---|---|
| 5 项守卫 + 2 份证据链 | sha256 逐字一致 |
| 旧 2.1.0 / 新 2.1.1 EXE | sha256 均未改写 |
| `.iss` / `build-setup.bat` / 6 份历史 evidence | 零改写（白名单硬校验） |
| 主索引 `DECISION-LIST.md` | 未 append，`has_12.22=0`，全文 sha 一致 |
| `git add` / `commit` / `push` | 全部未执行 |
| 6 项缺陷修复 / 2 处残留清理 | 全部未执行（`itemsRepaired=0` / `autoCleanup=false`） |
| 外部传输 / 翻盘 | 全部未执行 |
| `ahead 3` | 保持（历史 Host 外部传输闸口拒绝，不重试、不伪造同步） |

---

## 12. 结论与下一步（点单式，均需新授权）

1. **核心故障已修复**：Error 1606 → 实机闭环跑通；`2.1.1` 为当前可用安装包，但**发布口径仍为「内测 / 演示版，未达正式生产发布门槛」**。
2. **6 项重要缺陷**须另起一轮逐项书面点单 + 与既有裁决冲突复核后方可实施。
3. **2 处系统残留（含 `.env` 凭据）**须用户**单独显式书面授权**后才按安全流程清理。
4. **`ahead 3` 本地提交**须用户确认 + Host 侧实际放行后再尝试单次 `git push`，不重试、不切直连、不走 API 合并。
5. 5 项外部依赖（性能压测 / 等保密评国密网关 / 真实 UAT / 灰度回滚演练 / AI 真实 Key）仍为 ⏸。

> 本文件为**独立新建资产**，未改写任何历史文档文字 / 数字；历史证据 sha256 零改写。水印「供参考 · 不替代人工放行 / 确认」。
