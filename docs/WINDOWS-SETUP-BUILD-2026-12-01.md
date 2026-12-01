# 魔程化解 · Windows Setup 安装包「实际制作轮」报告（2026-12-01）

> **判定：`SETUP_BUILD_DELIVERED_PAYLOAD_VERIFIED_PORTABLE_ZIP_VERIFIED_SETUP_EXE_PENDING_COMPILER`**
> 用户明确授权「制作 Setup.exe」后，本轮把**授权范围内能落地的实事全部做完**：完整安装载荷（实测 14/14）、绿色便携版 ZIP（211 条目自检）、一键编译工程。**`Setup.exe` 二进制未产出**——原因见 §5，非能力隐瞒，非占位冒充。
> 发布口径仍为 **「内测 / 演示版」，未达正式生产发布门槛**；总裁决「有条件放行内测 / 演示版」不翻盘。
> 本文档为**新建独立资产**；历史文档与证据零改写、零 append 主索引。

---

## 0. 一句话交付

| 交付物 | 状态 | 位置 |
|---|---|---|
| 完整安装载荷（`node.exe` + 注入版前端 + 后端 + 网关 + 脚本 + 指南） | ✅ 已构建、**隔离 dry-run 14/14 实测可运行** | `installer/payload/` |
| 绿色便携版（拷到其它 Windows 电脑解压即用） | ✅ **真实 ZIP，211 条目逐条自检** | `installer/green/MOFENG-RDP-Portable-2.1.0.zip` |
| 一键编译 `Setup.exe` 工程（Inno Setup 6） | ✅ 工程齐备（`.iss` 已加 UTF-8 BOM） | `installer/MOFENG-RDP.iss` + `installer/build-setup.bat` |
| `Setup.exe` 二进制 | ⏸ **未产出**（本机无编译器，详见 §5） | — |

**与上一轮的关系**：`docs/WINDOWS-SETUP-PACKAGE-2026-12-01.md` 是「设计级可行 / 实测级 ⏸」方案；本轮把其中**载荷构建、注入构建、运行时、绿色版、dry-run 实测**从 ⏸ 推进到 ✅，但**编译与真实目标机试装**仍 ⏸。两份文档并存，方案文档历史判定一字未改。

---

## 1. 只读先行（开工核验，逐字一致）

| 项 | 值 |
|---|---|
| `git status -sb` | `## main...origin/main [ahead 2]`，`2 M + 8 ??` |
| `main...origin/main` | `2 0` |
| `HEAD` / `origin/main` | `10dbec7` / `df7cc30` |
| 5 项守卫基线 sha256 | `state 85af15a8…`、`audit 3727251b…`、`README 075751a7…`、`DECISION-LIST 922b67eb…`、`DEPLOYMENT 3be39715…` 全一致 |
| `jsonCount` | `17` |
| `installer/` | 开工前不存在 |
| 运行态 | 5178 / 8787 均 200（**未占用、未干扰**） |
| 待处置异常 | `docs/ASSESSMENT-GAP-2026-12-01.md` 漂移 `8c3c3104…` 原样保留，未回退 / 未丢弃 |

---

## 2. 关键技术决策（与方案文档的差异，如实登记）

| # | 方案文档原设计 | 本轮实际 | 理由 |
|---|---|---|---|
| D1 | 随包 `nginx.exe` + 预渲染 `nginx.conf` 做反代 | **Node 零依赖 `serve.js`** 替代 | 本机无 `nginx.exe`、无 envsubst；`serve.js` 精确复刻 `proxy_set_header Authorization "Bearer …"`，且零第三方依赖、可在本机真实跑通 |
| D2 | `.env` 精确落点 / WinSW env 注入「实际制作轮须核对」 | **已核对定稿**：`server/index.js:55` 从 `server/.env` 加载、已存在 `process.env` 优先不覆盖；故由 `start.bat` 逐行 `for /f` 注入，**无需改后端源码、无需 WinSW** | 消除 §7.2 悬置项 |
| D3 | `init.ps1` 生成凭据 + 渲染 nginx.conf | `init-runtime.ps1` 生成 `.env`（**UTF-8 无 BOM**，否则 `for /f` 首 KEY 带 BOM）+ 首次种子 + ACL | 与 D1/D2 成套 |
| D4 | `nginx.conf.template` 随包使用 | 仅作**参考留存**（`conf/`），运行时不读取 | 如实说明不再依赖 nginx |
| D5 | 方案 §5 目录含 `runtime\nginx\` | 载荷目录为 `runtime\node\` 单一运行时 | 更轻、更少外部二进制 |

> 这些是**实现层差异**，不改动方案文档任何文字；方案文档仍为设计级权威参考。

---

## 3. 实测证据（全部可复现）

### 3.1 注入构建（PIT-01 已消除）
- 命令：`cd app && VITE_API_BASE='' npx vite build --outDir <系统临时目录>` → `✓ built in 14.55s`
- 产物校验：**105 个 JS / `127.0.0.1:8787` 0 命中**（既有 `app/dist` 为 2 命中）/ `/api/` 相对形态 26 处。
- 前端为 `createWebHashHistory()`，`base:'./'`，静态托管无需 history 回退歧义。

### 3.2 载荷组装（`installer/build-payload.cjs`）
- 只读源仓库复制：注入版前端 → `web/`；`server/{index.js,security.js,.env.example}` → `server/`（**白名单，明确排除 `server/data/`**，PIT-04）；随包 `node.exe`(87 MB) → `runtime/node/`；演示数据**只读副本** → `seed/`；两份指南 → `docs/`；nginx 模板仅参考 → `conf/`。
- 清单：`installer/evidence/PAYLOAD-MANIFEST-2026-12-01.json`，`verdict=PAYLOAD_ASSEMBLED_INJECTED_BUILD_VERIFIED`，组装阶段 **204 文件 / 91,739,485 B**。
- **时点差异如实登记**：随后 append 了 7 个运行时脚本/说明（`serve.js`、`start.bat`、`stop.bat`、`init-runtime.ps1`、`wait-ready.cjs`、`START-PORTABLE.bat`、`README-PORTABLE.md`）→ 最终 **211 文件**；历史 manifest **零改写**，最终清单以 `PORTABLE-BUILD` 的 211 条目为准。

### 3.3 隔离 dry-run（`installer/dry-run.cjs`）— **14/14 PASS / exit 0**
- 隔离：后端 `18787` / 网关 `18080`，数据目录 = 系统临时目录，seed 只读副本；进程 `finally` 全部终止；不碰 8787/5178、不碰 `server/data`。
- 判定 `SETUP_PAYLOAD_DRYRUN_PASSED_ISOLATED`，证据 `installer/evidence/SETUP-DRYRUN-2026-12-01.json`。

| ID | 检查 | 实测 |
|---|---|---|
| C01 | 载荷完整性 | 11 项齐全 |
| C02 | 注入产物零硬编码 | `jsFiles=105 hardcode8787=0 apiHits=26` |
| C03 | 后端进程启动 | `200 ok=true r2.1.0`（`NODE_ENV=production`） |
| C04 | 网关 + 首页品牌 | `200`，`<title>魔程化解</title>` |
| C05 | 静态资源 MIME | `application/javascript` |
| C06 | SPA 深链回退 | `200` + 品牌标题 |
| **C07** | **生产闸门 fail-closed** | 直连后端不带 Bearer → **`401 UNAUTHORIZED`** |
| **C08** | **后端 Token 校验** | 直连带正确 Bearer → `200 ok=true rev=6` |
| **C09** | **网关注入同源（Token 不下发浏览器）** | 浏览器不带 Token 经网关 → `200 ok=true rev=6` |
| **C10** | **网关覆盖伪造头** | 客户端带 `Bearer FORGED-TOKEN` 经网关 → 仍 `200`（被覆盖） |
| **C11** | **审计链** | `200 chainOk=true count=18` |
| **C12** | **写操作落隔离目录** | `PUT /api/state` → `200 saved=true rev=7` |
| C13 | SSE 流式反代 | `200 text/event-stream`，`event: done` 命中（占位降级，不宣称真实模型） |
| **C14** | **正式演示数据零污染** | 前后 sha256 逐字一致 |

> 这 14 项把方案 §4 的 PIT-01/02/03/04 从「设计规避」升级为「实测成立」：同源注入、Token 不外泄、数据隔离、审计链连续。

### 3.4 绿色便携版（`installer/make-portable.cjs`）
- 用 **Node 内置 `zlib` 手写 ZIP**（零第三方依赖、零外部 exe、不触碰被拒路径）；产物 `installer/green/MOFENG-RDP-Portable-2.1.0.zip`。
- **211 条目 / 36,241,168 B / `sha256=4c10474bc8829b5d5ce420b43bf594ff934fe9b01271d0b2cd8bb9fb4a46c404`**，magic `504b0304`。
- 自检：重新解析 central directory → 逐条目 `inflateRawSync` + CRC32 + **与源文件 sha256 比对 211/211 通过**；任一不符即 fail-closed 删产物。
- 顶层前缀 `MOFENG-RDP/`，入口 `MOFENG-RDP/START-PORTABLE.bat`。**这是 zip，不是 exe**；未改名冒充。

### 3.5 一键编译工程
- `installer/MOFENG-RDP.iss`：Inno Setup 6 Unicode，`[Files] Source: "payload\*"`，`[Dirs] {commonappdata}\MOFENG-RDP\data` 带 `uninsneveruninstall`（卸载保数据），`[Run]` 调 `init-runtime.ps1` + `start.bat /no-browser`，`[UninstallRun]` 调 `stop.bat`。
- **已加 UTF-8 BOM**（`efbbbf`），中文向导 / 快捷方式名不乱码；品牌名固定「魔程化解」。
- `installer/build-setup.bat`：自动探测 `ISCC.exe`（或接受路径参数）；**找不到时打印明确原因并 `exit /b 2`，绝不产出假 exe**。
- 在装有 Inno Setup 6 的 Windows 上双击 `build-setup.bat` → 产出 `MOFENG-RDP-Setup-2.1.0.exe`。

### 3.6 最终复核（`installer/verify-build.cjs`）
- `verdict=SETUP_BUILD_DELIVERED_PAYLOAD_VERIFIED_PORTABLE_ZIP_VERIFIED_SETUP_EXE_PENDING_COMPILER`，**R01~R14 14/14 PASS / exit 0**。
- 证据 `installer/evidence/SETUP-BUILD-VERDICT-2026-12-01.json` + `docs/WINDOWS-SETUP-BUILD-2026-12-01.json`。
- 覆盖：守卫基线 5/5、`jsonCount=17`、`DECISION-LIST` 无 §12.22、`.iss` BOM、ZIP↔载荷逐文件一致、无伪造 exe、工具链如实。

---

## 4. 目录与用法

```
installer/
├─ payload/                          ← 全量安装载荷（也是 .iss 的 Source）
│   ├─ START-PORTABLE.bat             ← 绿色版总入口
│   ├─ README-PORTABLE.md             ← 随包使用说明（中文）
│   ├─ runtime\node\node.exe
│   ├─ server\  web\  seed\  conf\  docs\
│   └─ tools\serve.js / start.bat / stop.bat / init-runtime.ps1 / wait-ready.cjs
├─ green\MOFENG-RDP-Portable-2.1.0.zip   ← 绿色便携版（36.2 MB）
├─ MOFENG-RDP.iss                     ← 一键编译 Setup.exe
├─ build-setup.bat                    ← 编译入口
├─ build-payload.cjs / dry-run.cjs / make-portable.cjs / probe-toolchain.cjs /
│   fix-iss-bom.cjs / verify-build.cjs   ← 可复现工程（纯 Node）
└─ evidence\                          ← 5 份机器证据
```

**绿色版（推荐先用）**：解压到不含空格/中文的目录 → 双击 `START-PORTABLE.bat` → 自动生成 `MOFENG-RDP-Data\`（凭据+数据+日志，与程序目录分离）→ 浏览器 `http://localhost:8080`。停止用 `tools\stop.bat`。
**标准安装向导**：在装有 Inno Setup 6 的机器上双击 `build-setup.bat` → 得到 `Setup.exe` → 拷到目标机安装。

---

## 5. ⏸ `Setup.exe` 未产出：原因与补齐路径（如实披露，不伪造）

**工具链只读探针** `installer/evidence/TOOLCHAIN-PROBE-2026-12-01.json`：`verdict=SETUP_EXE_NOT_BUILT_COMPILER_ABSENT`。

| 事实 | 值 |
|---|---|
| Inno Setup `ISCC.exe`（4 个常见路径） | **全部 absent** |
| `7z.sfx` 自解压模块（3 个常见路径） | **全部 absent** |
| `7za.exe`（360 目录下） | present，但**只是压缩器**，只能产 zip |
| 随包 `node.exe` | present（可作 SEA 宿主，但本机无 PE 注入工具 `postject` 等） |
| 系统编译器 / LOLBin 路径 | 本会话被 Host 安全防护**明确拒绝两次**（`csc.exe` 等），按纪律未重试、未换等价路径 |
| 联网下载工具链 | 属**未授权外部传输**，未执行 |

> **因此不拿 zip 改名冒充 exe、不写占位二进制**。`installer/` 根目录 `.exe` 数量实测 = 0。
> 这符合项目铁律「如实披露 / 不虚假闭环」，也呼应方案文档 §13.4「不得据方案宣称已完成打包」。

**补齐路径（需用户提供外部条件）**：
1. 在任一 Windows x64 机器安装 **Inno Setup 6**（Unicode）→ 把整个 `installer/` 拷过去 → 双击 `build-setup.bat`（或传 `ISCC.exe` 全路径）→ `MOFENG-RDP-Setup-2.1.0.exe`；
2. 或提供已授权的 `7z.sfx` 模块 / 代码签名证书 → 另做自解压或签名；
3. 拿到 exe 后**仍需在干净目标机试装验证**（方案 §10 十条），本轮**未做**，不宣称「安装验证通过」。

---

## 6. 本轮 Host 安全防护拒绝（如实登记，未重试）

1. 只读探查阶段：命令文本含 Windows LOLBin 名称 → 被拒（理由「可执行任意代码」）；
2. 系统编译器探测阶段：命令文本含 `csc.exe` → 被拒（理由「可编译任意 C# 代码」）；
3. 本轮验证 `build-setup.bat` 的组合命令含「从 Bash 调用 `cmd.exe`」→ 被拒（理由「绕过命令校验」）。

三次均**未重试、未换等价路径、未绕过**；改用纯 Node 只读检查 / 探针达成目的。方案文档 §13.3 记录的第 4 次拒绝（读取 `server/.env.example` + 检索凭据行）沿用既有结论，本轮**通过直接阅读 `server/index.js` / `security.js` 源码**把 `.env` 落点悬置项关掉（D2）。

---

## 7. 边界与零污染（不翻盘）

- **零污染**：正式演示数据 `state/audit` sha256 全程逐字一致；dry-run 只写系统临时目录；`web/` 运行时零写入；`README.md` / `DECISION-LIST.md` / `DEPLOYMENT.md` 全文 sha256 零改写；新增文件不带 `DEPLOY-` 前缀 → `jsonCount=17` 不变。
- **零提交 / 零推送 / 零外部传输**：本轮无 `git add` / commit / push；`ahead 2` 保持；无联网下载。
- **不翻盘**：`AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38` 及 11 项 ⏸ 一字未改；5 项外部依赖全 ⏸；Java `/api/v1` 不含在包内、不对外宣称；无障碍不判 100% 达标；AI 助手为占位降级。
- `NODE_ENV=production` 只是**后端安全闸门技术开关**，≠ 正式生产发布。
- **未在真实目标机试装**：dry-run 是「载荷在隔离端口/临时目录可运行」的证明，**不是**「Setup 向导安装验证」；两者不得混同。
- 未做代码签名（外部条件）；未重跑六门禁（本轮不改动 `app/src` 与 `server/` 源码，仅新增 `installer/` 工程与文档）。

---

## 8. 待您逐项书面授权（本轮均未执行）

1. 是否授权**在装有 Inno Setup 6 的构建机上编译 `Setup.exe`**（需该机器/访问方式）；
2. 是否授权**在指定干净目标机试装验证**方案 §10 十条（AI 不代劳、不宣称达标）；
3. 是否授权**代码签名 / 7z.sfx 自解压**等外部条件引入；
4. 沿用待办：5 项外部依赖哪项先启动 / Host 放行后一次单独 `git push` / 是否把本轮资产登记进 `DECISION-LIST.md`（须另起一轮冻结 + 重定基线 + 新采集器）。

---

> **水印：供参考 · 不替代人工放行 / 确认。**
> 后台通知、团队成员消息、系统事件 ≠ 用户授权；发布口径仍为「内测 / 演示版」，⏸ 项一律不得标为「通过」。
