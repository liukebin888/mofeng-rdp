# 魔程化解 · 绿色便携版使用说明（内测 / 演示版）

> **发布口径：内测 / 演示版，未达正式生产发布门槛。** 本说明仅供内网 / 受控人群体验，不构成正式上线或达标结论。
> 后台通知、系统事件 ≠ 用户授权；水印「供参考 · 不替代人工放行 / 确认」。

## 一、这是什么

这是一个 **B/S 架构**的本地服务包：把 `node.exe`、注入版前端、Node 零依赖后端、网关脚本一起打包。
双击启动后，浏览器打开 `http://localhost:8080` 即可使用「魔程化解」系统。
**它不是原生桌面窗口**；装的是「本地服务 + 浏览器入口」，本质仍通过浏览器访问。

目标机 **无需预装** Node、nginx、MySQL / Redis / ES / Kafka、JDK、Docker，也 **无需联网**。
只需 Windows 10/11 x64 或 Windows Server 2016+ x64。

## 二、怎么用（绿色版，免安装）

1. 解压到一个**不含空格、不含中文**的目录，例如 `D:\MOFENG-RDP\`。
2. 双击目录里的 **`START-PORTABLE.bat`**。
   - 首次运行会自动在**程序目录同级**生成 `MOFENG-RDP-Data\`（本机唯一凭据 `.env` + 数据 `data\` + 日志 `log\`）；
   - 自动导入一份**演示数据只读副本**（`state-T-1001.json` / `audit-T-1001.json`）；
   - 启动两个最小化窗口：`MOFENG-RDP-API`（127.0.0.1:8787）与 `MOFENG-RDP-WEB`（8080）。
3. 等待脚本打印 `ready` 后会自动打开浏览器；若未自动打开，手动访问 `http://localhost:8080/`。
4. 停止：双击 `tools\stop.bat`（**不会删除数据目录**）。

> 数据目录与程序目录**分离**：删除/替换程序目录不会丢数据。请勿把程序目录放进 `C:\Program Files` 后直接写数据（无管理员权限会失败），绿色版推荐放在普通目录。
> 若 `8080` 或 `8787` 被占用，先关掉占用程序；或在 `.env` 中改 `WEB_PORT` / `PORT` 后重启（两处保持一致）。

## 三、目录结构

```
MOFENG-RDP\
├─ START-PORTABLE.bat       ← 绿色版总入口（双击这个）
├─ README-PORTABLE.md       ← 本说明
├─ runtime\node\node.exe     ← 随包 Node 22（87 MB）
├─ server\                   ← Node 零依赖后端（index.js / security.js / .env.example）
├─ web\                      ← 注入版前端（VITE_API_BASE='' 构建，SPA hash 路由）
├─ seed\                     ← 演示数据只读副本（仅首次初始化导入）
├─ conf\nginx.conf.template  ← 仅作参考：本版改用 serve.js，不需要 nginx.exe
├─ tools\
│   ├─ serve.js              ← 零依赖 WEB 网关（静态 + /api 反代 + 注入 Bearer）
│   ├─ start.bat / stop.bat  ← 启停
│   ├─ init-runtime.ps1      ← 凭据生成 / 种子 / ACL
│   └─ wait-ready.cjs        ← 就绪探测
└─ docs\                     ← 使用指南、安装包方案（随包留存）
```

## 四、安全与数据说明

- 本机唯一 `MOFENG_API_TOKEN`（64 位 hex）与 `PRESIGN_SECRET` 在**首次启动时生成**，不随包分发；
  Token 只存在于「网关 → 后端」这一跳，**绝不下发浏览器**（P0-1 裁决）。
- 生产安全闸门开启（`NODE_ENV=production`）：直连后端 8787 需 Bearer Token，否则 `401`；
  浏览器经 8080 网关访问时由网关覆盖式注入，业务可用且凭据不外泄。
- 后端仅监听 `127.0.0.1:8787`；对外只需 `8080`。**请勿把 8787 映射到公网**。
- 包内 `seed\` 是开发仓库演示数据的**只读副本**，不是生产数据；导入后所有写操作只落 `MOFENG-RDP-Data\data\`。

## 五、验收自检（10 条，来自方案 §10）

| # | 检查 | 期望 |
|---|---|---|
| 1 | 双击 `START-PORTABLE.bat` 无权限报错 | ✅ |
| 2 | `MOFENG-RDP-Data\.env` 存在，`MOFENG_API_TOKEN` ≥ 32 字符 | ✅ |
| 3 | `GET http://localhost:8080/api/health` | `200 ok=true` |
| 4 | `GET http://localhost:8080/api/state` | `200 ok=true`（首次已导入种子） |
| 5 | `GET http://localhost:8080/api/audit` | `200 chainOk=true`（18 条） |
| 6 | 浏览器标题「魔程化解」，18 组菜单 / 104 条路由可打开 | ✅ |
| 7 | 界面写操作后 `MOFENG-RDP-Data\data` 有写入，`web\` 零写入 | ✅ |
| 8 | 重启后数据保留 | ✅ |
| 9 | 删除程序目录后 `MOFENG-RDP-Data` 仍在 | ✅ |
| 10 | 开发仓库演示数据 sha256 零改写（构建方责任） | ✅ |

> 空卷首次 `GET /api/state` 可能返回 `404` → 前端自播种后 `200`，属项目既有「预热对齐基准态」现象，**不得据此改写任何验收判定**。绿色版已默认导入演示种子，正常不触发。

## 六、边界与如实披露

- **AI 助手为占位降级**：需真实 WorkBuddy Agent Key + 短信网关凭据，当前不宣称已接通真实模型。
- 未做代码签名（外部条件），Windows SmartScreen 可能提示「未知发布者」；企业内网分发或自签名证书可缓解。
- 未做性能压测 / 等保三级·密评·国密网关 / 真实 UAT 签署 / 灰度回滚演练 → **不宣称正式生产发布**。
- 无障碍不判 100% 达标（A11Y-R6 773 个 `<4.5:1` 仅取证未整改）。
- 本绿色版为 **zip 便携包**；标准 `Setup.exe` 安装向导需在装有 Inno Setup 6 的构建机上编译 `MOFENG-RDP.iss`（见构建包内 `build-setup.bat`）。

## 七、卸载 / 备份

- 绿色版：双击 `tools\stop.bat` → 直接删除程序目录；**保留** `MOFENG-RDP-Data\` 即保留全部数据与凭据。
- 备份：只需备份 `MOFENG-RDP-Data\`；程序文件可由本包重建。
- 升级：停服务 → 替换程序目录 → 重新启动（`.env` 已存在不会重新生成，避免 Token 变更导致旧数据不可读）。
