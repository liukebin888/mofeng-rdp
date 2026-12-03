# 魔程化解 · SETUP 2.1.2 授权实施轮报告（2026-12-03）

> **判定：`SETUP_212_REAL_INSTALL_VERIFIED_5_OF_6_PASSED`**
> **一句话总结**：用户点单「更新输出新的 SETUP 文件 + 全部 6 项缺陷 + 重编译 2.1.2」，团队真实编译出 `MOFENG-RDP-Setup-2.1.2.exe`，QA 实机跑通「安装 → 启动 → HTTP 验证 → 卸载 → 系统复位」全闭环，**6 项缺陷 5 项实机完全达标、1 项（DEF-06）为已知红线取舍的部分达标**，无阻断/重要级新缺陷；核心 Error 1606 与上轮 5 项缺陷全部消除。**但不可宣布「完全达标 / 可正式发布」**。
> **发布口径恒为「内测 / 演示版，未达正式生产发布门槛」**；水印「供参考 · 不替代人工放行 / 确认」。

| 项 | 值 |
|---|---|
| 用户指令 | `更新输出新的SETUP文件` |
| 点单 | Q1「全部6项+重编译2.1.2」；Q2「授权清理2处残留 / 本地提交全部资产 / 授权单次 push」（**未勾**关闭团队） |
| 资产编号 | `WINDOWS-SETUP-212-2026-12-03` |
| 机器证据 | `docs/WINDOWS-SETUP-212-2026-12-03.json` |
| 判定采集器 | `deploy/setup-212-verdict.cjs`（第 6 代；`--check-only` 零写入 + 已知违规样本回退验证） |
| 判定证据 | `installer/evidence/SETUP-212-VERDICT-2026-12-03.json` |
| 团队 | `software-bugfix-setup-1606`（#4 工程师 → #5 QA → #6 主理人；复用既有成员上下文） |
| 本轮语义 | **授权实施轮**（非前 4 代「零实施轮」）：`itemsRepaired=6`、`exeRebuilt=true`、QA 1 轮 `NoOne` |
| 采集器判定 | 见 §9（`15/15` + 变异 `9/9` + 阴性对照 PASS） |

---

## 1. 结论总表（✅ / 🟡 / ⏸）

| 维度 | 结果 | 标记 |
|---|---|---|
| 2.1.2 真实 PE 编译 | `39,316,216 B` / `sha256=6a8f06d5ff40fbc492322219797ccc947fa1734b17569bcf63d1a62548c97587` | ✅ |
| 实机安装（不挂起 11.753s，新增 1606/1603/11606 = 0） | 事件 `11707` ×2、`1033 状态 0` ×2 | ✅ |
| 6 项缺陷实机核销 | **5 达标 + 1 部分达标**；其中 DEF-02/03/05 **优于**工程师「部分修」自评 | ✅ / 🟡 |
| 生产闸门 401 / 网关注入 200 / 审计链 `chainOk=true` / 伪造头被覆盖 | C7 全 PASS | ✅ |
| 卸载 + 系统复位 + 零污染 | `EXIT=0`、`Removal status 0`、git 逐字一致 | ✅ |
| DEF-06 安装后不自动初始化（红线取舍） | 已知取舍，引导入口/幂等/服务可起均通过 | 🟡 |
| 7 项提示级 + 3 项 PENDING | 如实披露，不静默 PASS | 🟡 |
| 2 处系统残留清理 | 已授权，但须另起一轮按安全流程执行 | ⏸ |
| 第三目录 `C:\ProgramData\MOFENG-RDP\` 决策 | **新增决策项**，不在授权清理范围，保留待用户裁决 | ⏸ |
| 正式生产发布 | 未达门槛，口径不变 | ⏸ |

---

## 2. 用户授权范围与边界

用户点单 Q1 勾选「全部6项+重编译2.1.2」，Q2 勾选「授权清理2处残留 / 本地提交全部资产 / 授权单次 push」，**未勾**「完成后关闭团队」。授权范围严格限定为：6 项缺陷修复 → 独立新目录真实重编译 2.1.2 → QA 实机回归 → 主理人落盘证据 / 终检 / 本地提交 / 单次 push / 按安全流程清理 2 处残留。

以下事项**不在授权内，一律未执行**：

- 清理第三目录 `C:\ProgramData\MOFENG-RDP\`（DEF-05 设计保留、含本轮 `.env` 凭据，QA 明确「请明确决策，我不擅自删除」）；
- 修复 QA 本轮新增的 7 项提示级 / 3 项 PENDING（属新实施，须另起一轮逐项授权）；
- 把 DEF-06 改成「安装时同步 CustomAction」（会阻塞 `/qn` 静默安装，触发规格红线）；
- append `docs/DECISION-LIST.md` 主索引；改写品牌名「魔程化解」；翻盘既有验收判定；
- 团队关闭（用户未勾）。

> **后台通知 / 团队成员消息 / 系统事件 ≠ 用户授权。** 工程师两次收尾复核确认、QA 的清理建议均为流程信号，不构成新增授权。

---

## 3. 只读先行（开工核验）

| 项 | 值 |
|---|---|
| 时间 | `2026-12-03 04:31 +0800` |
| Git | `## main...origin/main [ahead 3]`，`HEAD=0625eef`，`origin=df7cc30`，暂存区空，工作区 `1 M + 13 ??` |
| 5 守卫 + 2 证据链 | sha256 逐字一致 |
| 两版旧 EXE | 2.1.0 `bcd75052…` / 2.1.1 `9d7fd054…` 未改写 |
| `jsonCount` / `has_12.22` | `19 全量 / 17 扫描域`、`0` |
| 编译器 | Advanced Installer 19.1 `AdvancedInstaller.com`（163808 B）在位 |
| 构建起点 | `installer/fix-1606/` 的 2.1.1 `.aip` / `build-setup-2.1.2.cjs` 复制源齐备 |
| 端口 8080/8787/5178 | 全 `000`（QA 上轮复位后已释放） |

**缺陷落点已读回**：`START-PORTABLE.bat:10` → `%PARENT%\MOFENG-RDP-Data`（Program Files 旁）、`start.bat:11` → `%ProgramData%\MOFENG-RDP`、`.aip` → `CommonAppDataFolder\MOFENG-RDP`，三处分叉正是 DEF-04/05 根因；`start.bat:14-21` 本就具备 `.env` 不存在则自举初始化逻辑，缺的是安装后触发点（DEF-06）。

---

## 4. 工程师 #4：真实重编译 2.1.2

在**独立新目录** `installer/fix-2.1.2/` 完成，`ProductCode` 换新 `{7C2A9E15-4D38-4B6F-A027-9E5C3B8D1F64}`（≠ 2.1.1 的 `{FFCB89E6-…}`，避免 MSI 视为同产品升级冲突）；`ProductVersion=2.1.2`；`/newproject -lang zh` + `ProductLanguage=2052`（DEF-02 根因治理）。

- 编译：`/build` 第 1 次 `EXIT=3758162020`（已知 EXE bootstrapper 文件锁），原命令间隔重试第 2 次 `EXIT=0`，日志含 `Creating MSI database` / `Creating EXE file` / `Build finished successfully.`；未换路径/命令、未降级 MSI。
- 31 条 `/edit` 全 `EXIT=0`；回读 `ProductName=魔程化解`、`ProductVersion=2.1.2`、`ProductLanguage=2052`、`APPDIR=""`（Property 表不再有字面方括号串，1606 修复保持）。
- 三件已修项未回退：`/SetAppdir DefaultBuild -path [ProgramFilesFolder]MOFENG-RDP`（`SET_APPDIR Type=307`）、`UACExecutionLevel=2`、`MsiPackageType=x64`、`ExeInside`；A01~A20 阻断断言 `16/16`、`informationalFailures=0`。
- 静态层零改写：`523 → 523` 全量快照 `added/removed/changed=0`；9 项硬守卫开工/完工双校验一致；`installer/payload/` 源目录 211 文件全程零改写（改动只在副本 212 文件内）。
- 5 个 `--check-only` 采集器双次全绿。

---

## 5. QA #5：实机回归（Round 1 一次跑通，路由 `NoOne`）

### 5.1 安装
- 唯一实测可用命令 `MOFENG-RDP-Setup-2.1.2.exe /exenoui /q /norestart`（**未加**任何日志开关），`11.753s` 退出不挂起，PID 55820。
- 新增 MSI 事件 `RecordId 29531~29537`：`11707 产品: 魔程化解 -- 安装成功完成` ×2、`1033 Product Name: 魔程化解 / Version 2.1.2 / Language 2052 / 状态 0` ×2；**新增 1606/1603/11606 = 0**，全量 11606 仍 23。
- `APPDIR` 落 `C:\Program Files (x86)\MOFENG-RDP`（**212 文件 / 9 目录**，`runtime/node/node.exe` 87,074,816 B 等 13 关键文件全在位）。⚠ 仍为 **32 位落点**：两版 EXE `Machine=0x014C (x86)`，`/SetPackageType x64` 只改 MSI 包类型、bootstrapper 仍 32 位 → `[ProgramFilesFolder]` 解析为 x86（提示级，非回归）。

### 5.2 HTTP / 生产闸门（含错误路径）
| 检查 | 结果 |
|---|---|
| `8080/` | `200`，`<title>魔程化解</title>`，`HAS_BRAND=true` |
| `8080/api/health`、`8787/api/health` | `200` / `200`（health 鉴权豁免） |
| 直连 `8787/api/state`、`/api/audit` | `401 UNAUTHORIZED`（**生产闸门生效**） |
| `8080/api/audit` | `200`，`count=18`，`chainOk=true`，`brokenAt=null` |
| `8080/api/state` | `200`，LEN 196263 有数据 |
| **伪造** `Authorization: Bearer FAKE_TOKEN_QA_SHOULD_BE_OVERRIDDEN` | 网关覆盖式注入仍 `200` / `chainOk=true` → 伪造头不生效 |

### 5.3 卸载与系统复位
`msiexec /x {7C2A9E15-…} /qn /norestart /L*V …` → `EXIT_CODE=0`（7115ms，日志 328544 B）；事件 `11724 删除成功`、`1034 Removal success or error status: 0`；安装目录删除、ARP 三处 ProductCode 键清除、快捷方式回基线 `22/111/15/50`、端口/进程释放、新增 1603/11606=0。**`C:\ProgramData\MOFENG-RDP` 整目录及 data/log/.env/seed 保留 —— 属 DEF-05 设计行为，不是异常残留**。

### 5.4 零污染
`git status --porcelain` 与安装前逐字一致（`1 M + 16 ??`）；三版 EXE、5 守卫、2 证据链、`installer/evidence/` 8 份零改写；`has_12.22=0`；`jsonCount 19/17`；5 个 `--check-only` 采集器安装前 + 卸载后两轮全绿。所有日志写系统 TEMP，**项目工作区零写入**。

---

## 6. 6 项缺陷逐项实机核销（不橡皮图章）

| 缺陷 | 工程师自评 | QA 实机核销 | 关键证据 |
|---|---|---|---|
| DEF-01 交付命令 | 已修 | ✅ **PASS 达标** | `11.753s` 成功安装；副本 README 第 87~130 行含 3 种替代取日志方式；`/L*V` 是 msiexec 开关（UTF-16/ASCII 均 0 命中） |
| DEF-02 中文产品名 | 部分修 | ✅ **PASS 达标（优于自评）** | ARP `DisplayName=[魔程化解]`（上轮空）、`DisplayVersion=2.1.2`；事件 `Product Name: 魔程化解`（上轮 `.`）；`魔程化解.lnk` HEX `9B54 7A0B 5316 89E3`、公共桌面 `.lnk` 的 DEL(0x7F) 命中 **0**（上轮 `4×7F`） |
| DEF-03 快捷方式 | 部分修 | ✅ **PASS 达标（优于自评）** | 实机 **8 个 = .aip 8 行**（CommonDesktop 2 / CommonPrograms 根 5 / 产品子菜单 1），8 个 Target 全有效，卸载后回基线 |
| DEF-04 目录分叉/残留 | 已修 | ✅ **PASS 达标** | 数据统一落 `%ProgramData%\MOFENG-RDP`；RES-01 全条目 mtime 与基线逐字一致 → **本版零新增**；四份口径统一 |
| DEF-05 卸载保留 | 部分修 | ✅ **PASS 达标（优于自评）** | 卸载后整目录 + `.env` + `data/state` + `data/audit` + `data/log/.keep` 全部保留（上轮整目录被删） |
| DEF-06 首次运行引导 | 部分修 | 🟡 **部分达标（已知取舍）** | 安装后 4 项全否；`first-run-init.cmd` 幂等实证（`.env` sha 前后均 `05f90b22…`、token 不轮换）；首次运行后 `.env`+seed 成功生成、服务可起（C7 全 200） |

**DEF-02 根因**：2.1.1 为 `en` 项目、MSI `_StringPool` codepage=1252 致中文退化为 DEL×4；改 `zh` + `ProductLanguage=2052` 后 GBK 品牌字节真实进入产物。工程师静态层称 zh MSI 内仍有 DEL×4 残留（P2=5 / enc_zh=5）属字符串池其他条目，**实机 ARP 与快捷方式名均正常**，如实区分、不夸大。「程序和功能」GUI 未目视（如实标注）。

**DEF-06 取舍依据**：CRLF-aware 重探证明编译器接受手工注入的 `MsiCustActComponent` + `MsiInstExSeqComponent`（上一轮「注入被拒」是探针 `\n` vs CRLF 的 bug，非编译器拒绝）；但安装时同步 CA 启动 CMD/PowerShell 会阻塞 `/qn` 静默安装事务，触发规格硬红线「不得导致静默安装挂起」。故采用间接实现（`first-run-init.cmd` 幂等 ASCII + 桌面/开始菜单引导 + `start.bat` 既有 `.env` 自举），A20 `noInstallTimeCA=true`。**如实保留**：安装后不自动生成 `.env`/seed，需首次运行触发。

---

## 7. 新增发现（提示级 7 项 / PENDING 3 项，如实披露）

**提示级**：① README 旧口径残留（L19/L25/L79/L17/L61/L67/L69 与 2.1.2 事实矛盾，DEF-01 新增第八节本身正确但全文口径未同步）；② APPDIR 仍 32 位落点（非回归）；③ ProgramData ACL 冲突未实测；④ 真实双击 `.bat`/`.cmd` 与浏览器自动打开未实测（沙箱禁止 `cmd.exe`）；⑤ `/api/health` 返回 `version r2.1.0`/`hasState:false` 而 `/api/state` 有数据（后端自有口径，非回归）；⑥ EXE 未数字签名，SmartScreen 可能提示；⑦ 安装侧日志不生成（预期，README 已给 3 种替代）。

**PENDING 3 项**：非管理员身份下 ProgramData / `.env` ACL 读取（本次全程 High Integrity）；真实双击 `.bat`/`.cmd` 入口；浏览器自动打开分支。

**口径差异 CAL-01**：历史 MSI `11606` 事件，诊断轮描述 18 条 / QA 两轮安装前基线实测 23 条 —— 两种口径并列记录、零改写、不择一覆盖；本轮新增 1606/1603/11606=0，全量仍 23。

---

## 8. 残留与第三目录决策（⏸ 需用户裁决）

| 项 | 状态 | 处置 |
|---|---|---|
| RES-01 `C:\Program Files (x86)\MOFENG-RDP-Data\` | 仍在，5 条目（`.env` 302B 含凭据 + 2 份 seed + data/log 空目录），mtime 全为 2.1.1 时点，**本版零新增** | 用户已授权清理；须另起一轮按 §8.1 安全流程执行，QA 仅只读列目录 |
| RES-02 `%AppData%\MOFENG-RDP\魔程化解 2.1.1\install\` | 仍在，空壳（0 文件），本版零新增 | 同上 |
| **`C:\ProgramData\MOFENG-RDP\`** | **新增决策项**：本轮 DEF-05 设计保留目录，卸载后 5 文件（含本轮生成的 `.env` 289B 本机唯一凭据 + seed） | **不在**用户点单授权的清理范围内；QA 明确「请明确决策，我不擅自删除」。本轮一律保留、不扫描删除、不移动、不改写，列为需用户单独决策项 |

### 8.1 清理安全流程（personal-files-safety，本轮未执行）
按铁律，破坏性动作须另起一轮：**⚠️ 加粗警告 → 逐路径列举 → 确认 → 备份 → 回收站 → 小批量（≤10）→ 逐批复核**；不 `rm` / 不 `del /F`、不碰用户进程、不扫描删除系统/个人目录。已完成的只读 Scan 结果：RES-01 的 2 份 seed sha 与正式演示基线 `85af15a8…` / `3727251b…` 逐字一致，属只读演示副本、可再生；`.env` 为本机生成凭据。

---

## 9. 判定采集器与回退验证（第 6 代）

`deploy/setup-212-verdict.cjs` 沿用既有五代范式，但**语义改为「授权实施轮」**：前四代硬校验 `itemsRepaired=0` / `gitAddCommitPush=false`；本轮用户已授权 6 项修复 + 提交 + push，故改判「授权范围内实施 + 授权边界未越界」，且**不把 git 写状态纳入判定**（避免本地提交/push 后时点漂移，重演两代冻结采集器命运）。

- **纯函数** `evaluate(T)`；**R00** 指标披露 + 空样本 fail-closed；分类发现显式披露（6 缺陷 + 7 提示 + 3 PENDING + 2 残留 + 1 第三目录 + 1 口径差异 = 20 项）不静默 PASS；
- **已知违规样本回退验证 9/9 + 阴性对照**：9 个单变异逐一令目标规则翻 FAIL、零变更样本保持 PASS、`probeSensitive=true`；
- `--check-only` 零写入；默认模式仅写独立判定证据；
- 守卫边界：硬校验 5 守卫 + 2 证据链 + 6 白名单 evidence + 三版 EXE + `.iss`/`.bat` sha + 主索引 `has_12.22`/全文 sha + `jsonCount 19/17`；**排除**采集器自身、主报告 MD 全文 sha、记忆文件、本轮判定证据自身。新增资产不带 `DEPLOY-` 前缀，不触发既有采集器扫描域漂移。

**终检实测**：`15/15` PASS + 变异 `9/9` detected + `negativeControl=PASS` + `probeSensitive=true`；`filesScanned=20`、`extractions=13/13`、`contentHits=38`、`zeroHits=none`、`findingsDisclosed=20`、`rulesTotal=15`。判定证据 `installer/evidence/SETUP-212-VERDICT-2026-12-03.json`（`sha256=8d3295f9b18e0ca1734570a1501e1bea7f2d39ea0fd78c3f81a812e72d577e2b`，`4998 B`）。

---

## 10. 授权边界执行与零污染复核

| 项 | 结论 |
|---|---|
| 5 守卫 + 2 证据链 + 6 白名单一 + `.iss`/`.bat` | sha256 逐字一致 |
| 三版 EXE | 2.1.0 / 2.1.1 零改写，2.1.2 新增真实 PE |
| 主索引 `DECISION-LIST.md` | 未 append，`has_12.22=0`，全文 sha 一致 |
| 品牌名「魔程化解」 | 一字不改 |
| 既有验收判定 | 未翻盘；发布口径仍「内测 / 演示版」 |
| 第三目录 / 2 处残留 | 未擅自删除（第三目录待决策；2 处须另起一轮按安全流程） |
| 团队 | 用户未勾关闭 → 保留 |
| git / 外部传输 | 按点单执行本地提交 + 单次 push（push 失败即停、不重试、不切直连、不伪造同步） |

---

## 11. 是否可以宣布「完全达标 / 可正式发布」— **否**

理由：① 发布口径恒为「内测 / 演示版，未达正式生产发布门槛」，水印「供参考 · 不替代人工放行 / 确认」；② DEF-06 仍为「安装后不自动初始化」的已知取舍；③ 非管理员 ACL、真实双击 `.bat`/`.cmd`、浏览器自动打开为 PENDING 未实测；④ README 存在过时/矛盾口径、EXE 未代码签名、APPDIR 仍 32 位落点；⑤ 5 项外部依赖（性能压测 / 等保三级·密评·国密网关 / 真实 UAT 签署 / 灰度回滚演练 / AI 真实 Key）仍 ⏸。

**但就用户点单的「更新输出新的 SETUP 文件 + 全部 6 项 + 重编译 2.1.2」而言：实机闭环跑通、5 项达标 1 项已知取舍、核心 Error 1606 与 5 项上轮缺陷均消除 —— 核心目标达成。** 放行仍需人工确认。

---

## 12. 下一步（均需新授权或用户决策）

1. **第三目录 `C:\ProgramData\MOFENG-RDP\`** 明确决策：保留供后续使用 / 一并清理（含本轮 `.env` 凭据）；
2. **2 处残留**（RES-01/RES-02）按 §8.1 另起一轮执行安全清理；
3. **7 项提示级 + 3 项 PENDING** 逐项书面点单后修复/补测（含 README 全文口径同步）；
4. **DEF-06 安装时同步 CA** 如用户书面授权「允许安装后自动初始化且接受非静默安装」，可另起一轮实施（技术上已实证可行）；
5. `ahead` 本地提交的 push 结果以 Host 实际放行为准；5 项外部依赖仍 ⏸。

> 本文件为**独立新建资产**，未改写任何历史文档文字 / 数字；历史证据 sha256 零改写。水印「供参考 · 不替代人工放行 / 确认」。
