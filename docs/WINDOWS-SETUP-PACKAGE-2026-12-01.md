# 魔程化解 · Windows Setup 安装包方案（2026-12-01）

> **判定：`WINDOWS_SETUP_PACKAGE_FEASIBLE_DESIGN_ONLY_NO_BUILD`**
> **可以**打包成 `Setup.exe` 安装到其它 Windows 电脑 / Windows Server 上供体验；但这是**设计级可行**，本轮只交付方案与可直接复制的脚本骨架，**未编译出 `setup.exe`、未在真实目标机安装验证**（实测级 ⏸）。
> 发布口径仍为 **「内测 / 演示版」，未达正式生产发布门槛**；总裁决「有条件放行内测 / 演示版」不翻盘。
> 本文档为**只读方案资产**，不含任何实施动作、不含外部传输。

---

## 0. 一句话回答

**可以，但需要新增一层「Windows 安装包」工程**——当前仓库开箱即用的部署资产是 Docker Compose / 裸机 Node + nginx，**没有任何 Setup 打包设施**（无 `.iss` / `.nsi` / `.wxs` / `.bat` / `.ps1`、无 Electron、无 pkg/nexe、无根级或 server 级 package.json 打包脚本）。做成安装包后，装的是**「本地 B/S 服务 + 浏览器访问入口」**，不是双击弹出一个原生桌面窗口；装完浏览器打开 `http://localhost:8080` 即用，目标机**无需预装 Node、nginx、数据库或 JDK**。

| 目标 | 结论 |
|---|---|
| Windows 10/11、Windows Server 2016+ 上通过 `Setup.exe` 向导安装给内网/受控人群体验 | ✅ **可行，推荐** |
| Linux 服务器 | ⏸ **本 Setup.exe 不适用**，走上一轮 `docs/SERVER-EXPERIENCE-DEPLOY-2026-12-01.md` 的 Docker Compose / 裸机方案（可另做 `tar.gz + install.sh` 作为 Linux 版「安装包」） |
| 面向公众的正式生产上线 | ⏸ **未达门槛**（5 项外部依赖全 ⏸，见 §13.1） |
| 一个双击即用的纯单文件 exe | 🟡 **不建议**：前端静态资源必须外置；Node SEA 实验性，Electron 等于换技术栈且触碰源码 |

---

## 1. 只读核查事实底座（12 项，本轮实测）

| # | 事实 | 证据 / 命令 | 判定 |
|---|---|---|---|
| F01 | 仓库无 Setup/安装包设施 | `Glob **/*.{iss,nsi,wxs,bat,ps1,spec}` → `No files found` | ✅ 确认需新增层 |
| F02 | `app/package.json` 仅 dev/build/preview/test/gate 脚本，无打包脚本；`type=module`；`hasElectron=false` | `node -e require('./app/package.json')` | ✅ |
| F03 | 无根 `package.json`、无 `server/package.json`（后端零依赖） | `ls` | ✅ |
| F04 | `server/index.js` **不托管前端静态资源**，纯 API 服务 | Grep `express.static|sendFile|index.html|dist` → `No matches found` | ⚠ 安装包必须自带静态服务器 |
| F05 | 前端 `REST_BASE = import.meta.env.VITE_API_BASE ?? 'http://127.0.0.1:8787'`（`app/src/infra/repo.ts:24`） | Grep | ⚠ 注入形态关键 |
| F06 | **现有 `app/dist` 是「未注入构建」**：bundle 中 `127.0.0.1:8787` 命中 2 处、`/api/` 模板 10 处；`app/` 下无任何 `.env*` | `node` 扫描 `app/dist/assets` | ⚠ **不可复用现成 dist** |
| F07 | `deploy/Dockerfile.web` 已有 `ARG VITE_API_BASE=`（默认**空字符串**）+ 阶段二 `nginx:1.25-alpine` 托管 | Read | ✅ 注入范式已存在，照搬即可 |
| F08 | `deploy/nginx.conf.template`：`root /usr/share/nginx/html`（Linux 路径）、`${DOLLAR}` 转义、`proxy_pass http://mofeng-server:8787`、网关注入 `Authorization: Bearer ${MOFENG_API_TOKEN}` | Read 全文 38 行 | ⚠ Windows 版须**预渲染** |
| F09 | 生产闸门硬拒绝仅 3 条（缺 `MOFENG_API_TOKEN` / Token <32 / 缺 `PRESIGN_SECRET`）；`CORS_ORIGIN` 空与 `HOST=0.0.0.0` 仅告警 | 上一轮已核实结论（本轮该项读取被 Host 安全防护拒绝，见 §13.3） | ✅ |
| F10 | `docs/README.md` `075751a7…`、`docs/DECISION-LIST.md` `922b67eb…` 被两代当前权威采集器 `WATCHED_BASELINE` **全文 sha256 逐字节硬校验** | 前轮 + 本轮 `sha256sum` | ⚠ **零改写** |
| F11 | `docs/*.md` 计数为下界断言 `>= MIN`；新增文件**不得带 `docs/DEPLOY-` 前缀**（`jsonCount=17`） | `deploy/evidence-chain-verdict.cjs` | ✅ 命名约束 |
| F12 | 工作区 `2 M + 8 ??`、`ahead 2`、`HEAD=10dbec7`、`origin/main=df7cc30`；运行态 5178 / 8787 均 200；正式演示数据 sha256 逐字一致 | 本轮 `git status --porcelain` / `sha256sum` / `curl` | ✅ |

**本轮新增文件名**均不带 `DEPLOY-` 前缀，故 `jsonCount` 维持 `17`；不新建采集器（避免自指造新基线）。

---

## 2. 预期对齐：Setup 装的是什么

这是 **B/S 架构**（Vue3 前端 + Node 零依赖后端），不是原生桌面程序。安装包实际完成：

1. 把 `node.exe`（随包）、`nginx.exe`（随包）、注入版前端 `dist`、后端 `server/` 释放到安装目录；
2. 在 `%ProgramData%\MOFENG-RDP\` 生成**本机唯一**的凭据与数据目录（与安装目录分离）；
3. 启动两个本地进程：后端仅监听 `127.0.0.1:8787`、nginx 监听 `0.0.0.0:8080` 并反代 `/api/`；
4. 创建「魔程化解」桌面/开始菜单快捷方式，指向 `http://localhost:8080`。

> 若想要「像桌面软件」的观感，可选加一个 **kiosk 快捷方式**：`msedge.exe --app=http://localhost:8080 --window-size=1440,900`（无地址栏窗口），但本质仍是浏览器。
> **品牌名固定「魔程化解」**：安装向导标题、快捷方式名、服务显示名、开始菜单组名一律使用「魔程化解」，不得增删改（项目强制规则）。

---

## 3. 三条技术路线对比

| 维度 | **A. Inno Setup `Setup.exe`（推荐）** | B. 绿色便携 zip | C. 单文件 / Electron |
|---|---|---|---|
| 形态 | 标准安装向导，下一步→完成→卸载入口 | 解压 → 双击 `start.bat` | `7z SFX` 自解压 / Node SEA / Electron 包壳 |
| 目标机预装要求 | 无（随包 Node + nginx） | 无（随包 Node + nginx） | 无，但前端静态仍外置 |
| 凭据自动生成 | ✅ 安装时 PowerShell 生成 | 🟡 首次运行脚本生成 | 🟡 需自行实现 |
| 开机自启 / 服务 | ✅ WinSW 注册 | ⏸ 需手工建计划任务 | ✅ 可做 |
| 卸载 / 升级 / 回滚 | ✅ 原生支持（`uninsneveruninstall` 保数据） | 🟡 手工 | 🟡 手工 |
| 改动源码 | **零** | 零 | ⚠ Electron 等于换技术栈 |
| 编译依赖 | Windows x64 + Inno Setup 6 | 无 | 额外工具链 |
| 适用 | **正式交付给他人体验** | 临时拷给同事看 | 不建议 |

**结论：路线 A**；路线 B 作为「不想装、只想看」的兜底；路线 C 不推荐。

---

## 4. ⚠ 四个决定成败的坑（必须避开）

### PIT-01 · 绝不能复用现有 `app/dist`
现有 dist 未注入 `VITE_API_BASE`，`REST_BASE` 回退为 `http://127.0.0.1:8787`。若把它放在 nginx 8080 后，浏览器会**跨域直连 8787**；而生产模式后端启用 CORS 白名单，且 8787 仅 loopback / 防火墙未放行 → 界面大面积接口失败。

> ✅ 正确：`VITE_API_BASE=''`（**空字符串**）重新构建 → `fetch("/api/state")` 相对路径命中同源 nginx 反代。
> ❌ 错误：不设置该变量（回退 8787）；写成 `VITE_API_BASE=/api`（会变成 `/api/api/state`）。
> 这与项目既有裁决一致：生产镜像注入**空字符串** `''`，切勿注入 `/api`。

### PIT-02 · nginx 模板不能原样搬到 Windows
`nginx.conf.template` 是给 Docker 官方镜像 `envsubst` 渲染的：Windows 版 nginx **无 envsubst**、`${DOLLAR}` 转义需还原为 `$`、`root /usr/share/nginx/html` 是 Linux 路径、`proxy_pass http://mofeng-server:8787` 依赖容器服务名、`${MOFENG_API_TOKEN}` 需替换为真实值。
> ✅ 正确：安装时由 `init.ps1` **预渲染成静态 `nginx.conf`**（替换 5 处），Windows 版 nginx 也不支持 `daemon off`，由 WinSW / start.bat 托管前台进程。

### PIT-03 · 凭据必须安装时生成，且 nginx 与后端同源
生产闸门硬拒绝 3 条（F09）。`nginx.conf.template:35` 由网关注入 `Authorization: Bearer ${MOFENG_API_TOKEN}`，后端校验同一个 Token —— **两处必须一致**，且 Token **不下发浏览器**（P0-1 裁决）。
> ✅ 正确：安装时用密码学 RNG 生成 32 字节 hex（64 字符）的 `MOFENG_API_TOKEN` 与 `PRESIGN_SECRET`，写入受 ACL 保护的 `.env`，并把 Token 渲染进 nginx.conf。
> ❌ 错误：硬编码同一个 Token 随包分发（所有装机共用密钥，等于无认证）。

### PIT-04 · 数据目录必须与安装目录分离，且不打包正式演示数据
`server/data/state-T-1001.json` / `audit-T-1001.json` 是**开发仓库的正式演示数据，零污染唯一判据是 sha256**（`85af15a8…` / `3727251b…`）。若打包进去并被安装后的写逻辑改写，会外溢污染判据。
> ✅ 正确：包内**不含** `server/data/*`；数据落 `%ProgramData%\MOFENG-RDP\data`（`MOFENG_DATA_DIR` 指向它），首次启动空卷 → 前端自播种；卸载**不删**该目录。
> 🟡 可选「导入演示种子」：把两个 JSON 作为**只读副本**复制到目标机 data 目录（源仓库零改写），并在向导中明示「演示数据，非生产数据」。

---

## 5. 推荐方案 A · 打包目录结构

```
MOFENG-RDP-Setup-<ver>.exe            ← Inno Setup 产物（唯一对外交付物）
└─ 安装后 {app} = C:\Program Files\魔程化解\
   ├─ runtime\
   │   ├─ node\node.exe               ← Node 22 LTS Windows x64 官方二进制（随包）
   │   └─ nginx\                      ← nginx Windows 官方 zip 解包（随包）
   │       ├─ nginx.exe
   │       └─ conf\nginx.conf        ← init.ps1 预渲染生成
   ├─ server\                        ← server/index.js + security.js + .env.example（零依赖）
   ├─ web\                           ← VITE_API_BASE='' 注入构建产物（dist/*）
   ├─ conf\nginx.conf.template       ← 源模板（deploy/nginx.conf.template 原样拷贝）
   ├─ tools\
   │   ├─ init.ps1                   ← 凭据生成 / conf 渲染 / 种子导入 / ACL
   │   ├─ start.bat / stop.bat
   │   ├─ winsw\mofeng-server.exe + .xml
   │   └─ winsw\mofeng-nginx.exe  + .xml
   └─ docs\USER-GUIDE-2026-12-01.md  ← 随包使用指南（上一轮交付）
└─ 数据/配置（与安装目录分离，卸载保留）
   %ProgramData%\MOFENG-RDP\
      ├─ .env                        ← 本机唯一凭据（ACL: Administrators + SYSTEM）
      ├─ data\                       ← MOFENG_DATA_DIR，业务 state / audit
      └─ log\
```

---

## 6. 构建机准备与构建步骤（在构建机执行，非目标机）

**构建机前置**：Windows x64、Inno Setup 6.x、Node 22 LTS、`app/node_modules` 就绪、nginx Windows 稳定版 zip、Node Windows x64 zip、WinSW（可选）。全部依赖**离线可携**，目标机无需联网。

| Step | 操作 | 命令 / 说明 |
|---|---|---|
| 1 | 只读复核开发仓库零污染基线 | `sha256sum server/data/state-T-1001.json server/data/audit-T-1001.json`，与 §1 F12 比对；**打包过程不得改写这两个文件** |
| 2 | 建立 `staging\` 暂存目录 | `staging/{node,nginx,server,web,conf,tools,docs}` |
| 3 | **注入构建前端（PIT-01）** | `cd app && VITE_API_BASE='' npx vite build`；产物复制到 `staging/web/`。<br>沙箱内若 `emptyDir` 被拦截，按项目先例用 `npx vite build --outDir "$(mktemp -d)/dist"` 绕行后再拷贝 |
| 4 | 验证注入生效 | 在 `staging/web/assets/*.js` 中检索 `127.0.0.1:8787` 应 **0 命中**，且存在 `"/api/state"` 形态；否则回退 Step 3 |
| 5 | 拷贝后端与模板 | `server/index.js`、`server/security.js` 等 → `staging/server/`（**排除 `server/data/`**）；`deploy/nginx.conf.template` → `staging/conf/` |
| 6 | 放置随包运行时 | Node zip 解出 `node.exe` → `staging/node/`；nginx zip 解包 → `staging/nginx/` |
| 7 | 放置脚本骨架 | 按 §7 写入 `init.ps1` / `start.bat` / `stop.bat` / WinSW XML；`docs/USER-GUIDE-2026-12-01.md` → `staging/docs/` |
| 8 | 编译安装包 | Inno Setup Compiler 打开 `MOFENG-RDP.iss` → Compile，产出 `MOFENG-RDP-Setup-<ver>.exe` |
| 9 | 构建机自验（**设计级**，非目标机验收） | 在构建机或一台干净 Windows 上试装，跑 §10 验收清单；未做前不得宣称「已打包完成」 |

> ⚠️ **代码签名**：未签名 exe 会触发 Windows SmartScreen「未知发布者」警告。企业内可走内网分发或自签名证书；**代码签名证书属外部条件**，本方案不代劳、不宣称已签名。

---

## 7. 可直接复制的脚本骨架

> 以下骨架为**方案级参考实现**，本轮未编译、未实测；实际制作安装包前须由实施者逐行核对并在干净 Windows 上验证。

### 7.1 `MOFENG-RDP.iss`（Inno Setup 6）

```iss
; 魔程化解 · 内测/演示版安装脚本（本轮仅方案，未编译）
#define AppName "魔程化解"
#define AppVersion "2.1.0"
#define DefaultPort "8080"

[Setup]
AppId={{A6F3C1D2-7B4E-4C90-9D2F-3E5A1B8C6D40}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppName}
DefaultDirName={autopf}\MOFENG-RDP
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
OutputBaseFilename=MOFENG-RDP-Setup-{#AppVersion}
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
WizardStyle=modern
UninstallFilesDir={app}\_uninstall
; 中文语言包：若编译器未自带 ChineseSimplified.isl，
; 请放入 Inno Setup 的 Languages 目录，或临时改用 compiler:Default.isl

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon";    Description: "创建桌面快捷方式";                GroupDescription: "附加任务:"
Name: "importDemoSeed"; Description: "导入演示数据种子（只读副本）";      GroupDescription: "初始数据:"; Flags: unchecked
Name: "autostart";      Description: "注册为 Windows 服务并开机自启";    GroupDescription: "启动方式:"

[Files]
Source: "staging\node\*";   DestDir: "{app}\runtime\node";  Flags: ignoreversion recursesubdirs
Source: "staging\nginx\*";  DestDir: "{app}\runtime\nginx"; Flags: ignoreversion recursesubdirs
Source: "staging\server\*"; DestDir: "{app}\server";        Flags: ignoreversion recursesubdirs
Source: "staging\web\*";    DestDir: "{app}\web";           Flags: ignoreversion recursesubdirs
Source: "staging\conf\*";   DestDir: "{app}\conf";          Flags: ignoreversion recursesubdirs
Source: "staging\tools\*";  DestDir: "{app}\tools";         Flags: ignoreversion recursesubdirs
Source: "staging\docs\*";   DestDir: "{app}\docs";          Flags: ignoreversion recursesubdirs
; 注意：若勾选演示种子，源文件由实施者另放到 staging\seed\，此处不打包 server/data/

[Dirs]
Name: "{commonappdata}\MOFENG-RDP\data"; Flags: uninsneveruninstall
Name: "{commonappdata}\MOFENG-RDP\log";  Flags: uninsneveruninstall

[Icons]
Name: "{group}\魔程化解";           Filename: "http://localhost:{#DefaultPort}/"
Name: "{group}\使用指南";           Filename: "{app}\docs\USER-GUIDE-2026-12-01.md"
Name: "{group}\启动服务";           Filename: "{app}\tools\start.bat"
Name: "{group}\停止服务";           Filename: "{app}\tools\stop.bat"
Name: "{autodesktop}\魔程化解";     Filename: "http://localhost:{#DefaultPort}/"; Tasks: desktopicon

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\init.ps1"" -InstallDir ""{app}"" -CfgDir ""{commonappdata}\MOFENG-RDP"" -Port {#DefaultPort}"; \
  Flags: runhidden; StatusMsg: "正在生成本机凭据并初始化配置..."
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\init.ps1"" -InstallDir ""{app}"" -CfgDir ""{commonappdata}\MOFENG-RDP"" -Port {#DefaultPort} -ImportSeed"; \
  Flags: runhidden; Tasks: importDemoSeed; StatusMsg: "正在导入演示数据种子（只读副本）..."
Filename: "{app}\tools\start.bat"; Parameters: "/service"; \
  Flags: runhidden; Tasks: autostart; StatusMsg: "正在注册并启动服务..."
Filename: "http://localhost:{#DefaultPort}/"; \
  Flags: shellexec runasoriginaluser postinstall; Description: "打开魔程化解"

[UninstallRun]
Filename: "{app}\tools\stop.bat"; Flags: runhidden; RunOnceId: "StopMofeng"
```

> `UninstallFilesDir` + `[Dirs] uninsneveruninstall` 保证**卸载只删程序文件，保留 `%ProgramData%\MOFENG-RDP\`（数据 + 凭据）**。

### 7.2 `tools/init.ps1`（凭据生成 / conf 渲染 / 种子 / ACL）

```powershell
param(
  [Parameter(Mandatory=$true)][string]$InstallDir,
  [Parameter(Mandatory=$true)][string]$CfgDir,
  [int]$Port = 8080,
  [switch]$ImportSeed
)
$ErrorActionPreference = 'Stop'
$DataDir = Join-Path $CfgDir 'data'
New-Item -ItemType Directory -Force -Path $CfgDir,$DataDir,(Join-Path $CfgDir 'log') | Out-Null

# --- 1) 本机唯一凭据（密码学 RNG；PowerShell 5.1 兼容） ---
$envFile = Join-Path $CfgDir '.env'
if (-not (Test-Path $envFile)) {
  $rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
  function New-HexKey([int]$bytes) {
    $buf = New-Object byte[] $bytes
    $rng.GetBytes($buf)
    return (-join ($buf | ForEach-Object { $_.ToString('x2') }))
  }
  $token   = New-HexKey 32     # 64 hex 字符，满足 >=32 闸门
  $presign = New-HexKey 32
  @(
    'NODE_ENV=production',
    "MOFENG_API_TOKEN=$token",
    "PRESIGN_SECRET=$presign",
    "MOFENG_DATA_DIR=$DataDir",
    'HOST=127.0.0.1',
    'PORT=8787',
    "CORS_ORIGIN=http://localhost:$Port"
  ) | Set-Content -Path $envFile -Encoding UTF8

  # ACL：仅 Administrators(S-1-5-32-544) 与 SYSTEM(S-1-5-18) 可读
  $acl = Get-Acl $envFile
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($sid in 'S-1-5-32-544','S-1-5-18') {
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
      (New-Object System.Security.Principal.SecurityIdentifier($sid)),
      'FullControl','Allow')
    $acl.SetAccessRule($rule)
  }
  Set-Acl -Path $envFile -AclObject $acl
}

# --- 2) 预渲染 nginx.conf（PIT-02：还原 ${DOLLAR}、改 Windows root、换 upstream、注入 Token、改端口） ---
$lines = Get-Content $envFile
$token = ($lines | Where-Object { $_ -like 'MOFENG_API_TOKEN=*' } | Select-Object -First 1) -replace '^MOFENG_API_TOKEN=',''
$tpl   = [IO.File]::ReadAllText((Join-Path $InstallDir 'conf\nginx.conf.template'))
$webRoot = (Join-Path $InstallDir 'web').Replace('\','/')
$conf = $tpl.Replace('${DOLLAR}','$')
$conf = $conf.Replace('http://mofeng-server:8787','http://127.0.0.1:8787')
$conf = $conf.Replace('root /usr/share/nginx/html;', "root `"$webRoot`";")
$conf = $conf.Replace('listen 80;', "listen $Port;")
$conf = $conf.Replace('${MOFENG_API_TOKEN}', $token)
[IO.File]::WriteAllText(
  (Join-Path $InstallDir 'runtime\nginx\conf\nginx.conf'),
  $conf,
  (New-Object System.Text.UTF8Encoding($false)))

# --- 3) 可选：演示种子只读副本（PIT-04；源仓库文件零改写） ---
if ($ImportSeed) {
  $seed = Join-Path $InstallDir 'seed'
  if (Test-Path $seed) {
    Copy-Item -Path (Join-Path $seed 'state-T-1001.json')  -Destination (Join-Path $DataDir 'state-T-1001.json')  -Force
    Copy-Item -Path (Join-Path $seed 'audit-T-1001.json') -Destination (Join-Path $DataDir 'audit-T-1001.json') -Force
  }
}
```

> ⚠️ 服务化（`-ImportSeed` 之外的 `/service` 分支）若采用 WinSW 且后端不直接读取 `%ProgramData%` 下的 `.env`，需在 `start.bat` / WinSW XML 中把 `.env` 逐行注入环境变量；**该落点差异须在实际制作轮核对 `server/.env.example` 与后端加载逻辑后定稿**（本轮未读取，见 §13.3）。

### 7.3 `tools/start.bat` / `stop.bat`

```bat
@echo off
setlocal
set "BASE=%~dp0.."
set "CFG=%ProgramData%\MOFENG-RDP"
for /f "usebackq tokens=1,* delims==" %%A in ("%CFG%\.env") do set "%%A=%%B"

if /I "%~1"=="/service" goto SERVICE
REM --- 简单模式：两个最小化窗口，关掉即停（适合临时体验） ---
start "魔程化解 API" /min "%BASE%\runtime\node\node.exe" "%BASE%\server\index.js"
start "魔程化解 WEB" /min "%BASE%\runtime\nginx\nginx.exe" -p "%BASE%\runtime\nginx" -c conf\nginx.conf
goto :EOF

:SERVICE
REM --- 服务模式：WinSW 注册两个服务（init.ps1 需已渲染含 env 的 XML） ---
"%BASE%\tools\winsw\mofeng-server.exe" install
"%BASE%\tools\winsw\mofeng-nginx.exe"  install
net start mofeng-rdp-server
net start mofeng-rdp-nginx
goto :EOF
```

```bat
@echo off
setlocal
set "BASE=%~dp0.."
net stop mofeng-rdp-nginx  >nul 2>&1
net stop mofeng-rdp-server >nul 2>&1
"%BASE%\tools\winsw\mofeng-nginx.exe"  uninstall >nul 2>&1
"%BASE%\tools\winsw\mofeng-server.exe" uninstall >nul 2>&1
taskkill /FI "WINDOWTITLE eq 魔程化解 *" /T /F >nul 2>&1
"%BASE%\runtime\nginx\nginx.exe" -p "%BASE%\runtime\nginx" -s quit >nul 2>&1
goto :EOF
```

### 7.4 WinSW 服务示例（`mofeng-server.xml`）

```xml
<service>
  <id>mofeng-rdp-server</id>
  <name>魔程化解 · API 服务</name>
  <description>MOFENG-RDP Node 零依赖后端，仅监听 127.0.0.1:8787</description>
  <executable>%BASE%\runtime\node\node.exe</executable>
  <arguments>%BASE%\server\index.js</arguments>
  <!-- 由 init.ps1 按 .env 生成：NODE_ENV / MOFENG_API_TOKEN / PRESIGN_SECRET /
       MOFENG_DATA_DIR / HOST / PORT / CORS_ORIGIN，明文受安装目录 ACL 保护 -->
  <env name="NODE_ENV" value="production" />
  <workingdirectory>%BASE%\server</workingdirectory>
  <logpath>%ProgramData%\MOFENG-RDP\log</logpath>
  <onfailure action="restart" delay="5 sec" />
</service>
```

> WinSW 停止信号是否可靠传播到 `nginx.exe` / `node.exe` 子进程、以及 `%BASE%` 变量展开，**须在实测轮验证**；本轮不宣称服务模式已验证。

### 7.5 可选 kiosk 快捷方式（观感接近桌面软件）

```text
"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" ^
  --app=http://localhost:8080/ --window-size=1440,900 --no-first-run
```

---

## 8. 安装向导流程（体验者视角）

| Step | 界面 | 说明 |
|---|---|---|
| 1 | 欢迎页 | 显示「魔程化解 · 内测/演示版」及口径提示 |
| 2 | 安装目录 | 默认 `C:\Program Files\MOFENG-RDP`，可改 |
| 3 | 附加任务 | 桌面快捷方式 / 导入演示种子（默认不勾）/ 注册服务开机自启 |
| 4 | 端口 | 默认 `8080`（若 `.iss` 扩展了自定义页，可改；否则固定 8080 并重渲染 conf） |
| 5 | 安装中 | 后台执行 `init.ps1`：生成凭据 → 渲染 nginx.conf → 可选导入种子 → ACL |
| 6 | 完成 | 打开浏览器 `http://localhost:8080`；开始菜单含「启动/停止/使用指南」 |

> **防火墙**：仅 `8080` 入站需要放行；`8787` 保持 loopback，**不得映射公网**。安装包**不自动修改防火墙规则**（安全考虑），若同机其他电脑访问不通，需管理员手工放行 TCP 8080。

---

## 9. 目标机资源需求

| 档位 | CPU | 内存 | 磁盘 | 适用 |
|---|---|---|---|---|
| 最小（单人走查） | 2 vCPU | **4 GB** | 10 GB | Windows 自身约 2 GB，两个本地进程合计 < 200 MB 量级 |
| **推荐（5–15 人内测）** | **4 vCPU** | **8 GB** | **20 GB** | 含数据、日志、备份与升级余量 |
| 构建机（不在目标机现场构建） | 4 vCPU | 8 GB | 40 GB | 需 Node/npm/Vite 构建链，仅打包时用 |

**实测依据**（上一轮 + 本轮只读实测）：`app/dist 4.5 MB`（assets 1.8 MB 主包 + 664 KB Logo + 420 KB xlsx）、后端零依赖 `464 KB`、Docker 镜像 `server 193 MB` / `web 77 MB`；随包 `node.exe` Windows x64 约 80–110 MB（官方 zip 约 30 MB 压缩）、nginx Windows zip 约 1.5 MB。

**目标机软件要求**：Windows 10/11 x64 或 Windows Server 2016+ x64；**无需**预装 Node、nginx、MySQL、Redis、ES、Kafka、JDK、Docker；**无需**外网（AI 助手为占位降级，见 §13.1）；仅需 TCP 8080 入站可达。

> ⚠️ **容量/内存为工程估算，非压测结论**：EXT-01「性能压测 / 可靠性演练」仍 ⏸，本方案**不给并发数、P95、SLA 承诺**；`docs/ACCEPTANCE-MATRIX.md` 中 ⏸ 项一律不得标为「通过」。

---

## 10. 验收清单（安装后逐项实测，10 条）

| # | 检查项 | 期望 |
|---|---|---|
| 1 | 向导以管理员完成，无权限报错 | ✅ |
| 2 | `%ProgramData%\MOFENG-RDP\.env` 存在，`MOFENG_API_TOKEN` ≥ 32 字符，ACL 仅 Admins/SYSTEM | ✅ |
| 3 | `GET http://localhost:8080/api/health` | `200` |
| 4 | `GET http://localhost:8080/api/state` | `ok=true`（空卷首次自播种） |
| 5 | `GET http://localhost:8080/api/audit` | `chainOk=true`（非空链时） |
| 6 | 浏览器标题「魔程化解」，18 组菜单 / 104 条路由可打开 | ✅ |
| 7 | 任一次界面写操作后，`%ProgramData%\MOFENG-RDP\data` 有写入，`{app}\web\` 零写入 | ✅ |
| 8 | 重启服务/重启机器后数据保留 | ✅ |
| 9 | 卸载后 `data/` 与 `.env` 保留、程序文件删除 | ✅ |
| 10 | **开发仓库** `server/data/state-T-1001.json` / `audit-T-1001.json` sha256 与打包前逐字一致 | ✅ 零污染 |

> 第 4 条注意：空数据卷首次 `GET /api/state` 可能返回 404 → 前端自播种后 200，属项目既有「预热对齐基准态」现象，**不得据此改写任何验收判定**。

---

## 11. 卸载 / 升级 / 回滚 / 备份

| 场景 | 做法 |
|---|---|
| 卸载 | 控制面板卸载 → `stop.bat` 停服务 → 删程序文件；`data/`、`.env`、`log/` **保留** |
| 升级 | 先备份 `%ProgramData%\MOFENG-RDP\data` → 直接覆盖安装（同 `AppId`，凭据文件已存在则**不重新生成**，避免 Token 变更导致旧数据不可读） → 跑 §10 |
| 回滚 | 卸载新版 → 安装旧版 `Setup.exe` → 还原 data 备份 → 跑 §10 |
| 备份 | 只需备份 `%ProgramData%\MOFENG-RDP\`（state / audit / `.env`）；程序文件可由安装包重建 |
| 数据迁移 | 把整个 `%ProgramData%\MOFENG-RDP\` 拷到新机同名目录即可（注意 `.env` 内 `MOFENG_DATA_DIR` 绝对路径需同步修正） |

---

## 12. FAQ（9 条）

| Q | A |
|---|---|
| 目标机没装 Node / nginx 能跑吗？ | ✅ 能，两项随包携带，安装无需联网下载 |
| 双击 Setup.exe 被 SmartScreen 拦？ | 未做代码签名（外部条件），点「更多信息 → 仍要运行」或企业内网分发 |
| 8080 被占用？ | 安装时改端口并重渲染 `nginx.conf` 的 `listen` 与 `.env` 的 `CORS_ORIGIN`；或停止占用进程 |
| 为什么不能用现成的 `app/dist`？ | 见 PIT-01：硬编码 8787 会在生产 CORS 白名单下失败，必须 `VITE_API_BASE=''` 重构建 |
| Linux 服务器能用这个 exe 吗？ | ⏸ 不能，走 `docs/SERVER-EXPERIENCE-DEPLOY-2026-12-01.md` 的 Compose / 裸机方案 |
| 能放到公网给多人用吗？ | ⏸ 仅限内网/受控体验；等保三级 / 密评 / 国密网关（EXT-02）未实测 |
| AI 助手能用吗？ | ⏸ 占位降级，需真实 Key + 短信网关凭据（EXT-05），不宣称已接通 |
| 卸载会丢数据吗？ | ✅ 不会，`uninsneveruninstall` 保留 data 与凭据 |
| 能打成「一个 exe」吗？ | 🟡 前端静态必须外置；Node SEA 实验性、Electron 换栈，均不推荐 |

---

## 13. 边界与如实披露

### 13.1 发布口径 / 外部依赖（不翻盘）
- 总裁决仍为 **「有条件放行内测 / 演示版，未达正式生产发布门槛」**；`AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38` 及 11 项 ⏸ **一字未改**。
- 5 项外部依赖全 ⏸：EXT-01 性能压测 / EXT-02 等保三级·密评·国密网关 / EXT-03 真实 UAT 签署 / EXT-04 灰度·回滚·无状态演练 / EXT-05 AI 真实 Key + 短信网关凭据；另有运维外部条件 `ahead 2` 未推送。
- `NODE_ENV=production` 只是**后端安全闸门技术开关**，≠ 正式生产发布；Java `/api/v1`（8088）为内部联调契约，**不含在安装包内、不对外宣称**。
- 无障碍不判 100% 达标（A11Y-R6 773 个 `<4.5:1` 仅取证未整改）。

### 13.2 守卫约束（本方案为何是「新建独立文档」）
- `docs/README.md`（`075751a7…`）、`docs/DECISION-LIST.md`（`922b67eb…`）全文 sha256 被 `deploy/auth-ballot-verdict.cjs` 与 `deploy/assessment-gap-verdict.cjs` **两代当前权威采集器**逐字节硬校验；追加一个字节都会令 `--check-only` 从 `12/12 + 9/9` 掉判定，且无下一代采集器接管。
- 因此**不改任何既有文档**，全部新建独立资产；新增文件名不带 `DEPLOY-` 前缀 → `jsonCount=17` 不变；新增 `deploy/*.cjs` 为下界断言亦不影响，但本轮**未新增任何采集器/脚本文件**（脚本骨架仅内嵌于本文档）。
- 工作区原有 `2 M + 8 ??` 原样保留，含那笔待处置的 `docs/ASSESSMENT-GAP-2026-12-01.md` 异常漂移（`8c3c3104…`）——**未回退、未丢弃、未覆盖**。

### 13.3 本轮一次 Host 安全防护拒绝（如实登记）
只读核查中，一条组合命令因包含「`cat server/.env.example` + 检索 `security.js` 中 token/secret 相关行」被 Host 安全防护以「可能暴露凭据内容」拒绝。按项目纪律：**未重试、未换等价路径、未绕过**。因此：
- 生产闸门三条硬拒绝 / `CORS_ORIGIN`、`HOST` 仅告警 → 沿用**上一轮已核实**结论（F09）；
- `.env` 文件精确落点、后端加载逻辑、WinSW env 注入差异 → 在 §7.2 与 §7.4 明确标注为**实际制作轮须核对项**，本轮不臆断。

### 13.4 本轮未实施清单
- ❌ 未编译 `Setup.exe`；❌ 未下载/放置 Node、nginx、WinSW 二进制；❌ 未执行注入构建；❌ 未在真实目标机试装；
- ❌ 未连接任何外部机器、无外部传输；❌ 未 `git add` / commit / push；❌ 未重跑门禁或冻结采集器；
- ❌ 未改写任何既有文档与正式演示数据；❌ 未回退/丢弃待处置异常改动。
- **可行性判定 = 设计级可行；实测级 ⏸**。不得据本文档宣称「已完成打包」。

---

## 14. 待您逐项书面授权（本轮均未执行）

1. 是否授权**实际制作 `Setup.exe`**（需：Windows 构建机、Inno Setup 6、Node/nginx Windows 二进制来源、是否代码签名）；
2. 是否授权**在指定目标机试装验证**（需目标机/访问方式/凭据归属，AI 不代劳、不宣称达标）；
3. 是否授权把「Linux 版安装包（`tar.gz + install.sh`）」一并纳入；
4. 沿用上一轮待办：5 项外部依赖哪项先启动 / Host 放行后一次单独 `git push` / 是否把新资产登记进 `DECISION-LIST.md`（须另起一轮冻结 + 重定基线 + 新采集器）。

---

> **水印：供参考 · 不替代人工放行 / 确认。**
> 后台通知、团队成员消息、系统事件 ≠ 用户授权；发布口径仍为「内测 / 演示版」，⏸ 项一律不得标为「通过」。
