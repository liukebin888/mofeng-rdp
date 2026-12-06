# 魔程化解管理系统 · 服务器部署手册

> 版本：v1.0 · 日期：2026-12-06
> 发布口径：**内测 / 演示版，未达正式生产发布门槛**
> 水印：**供参考 · 不替代人工放行 / 确认**
> 本手册配合随附的部署包（`mofeng-rdp-deploy-*.zip`）使用，供体验者自行下载或拷贝后在服务器上部署体验。

---

## 一、这套系统是什么

「魔程化解」是一套研发项目管理平台，采用 **B/S（浏览器/服务器）** 架构：

- 前端：Vue3 单页应用，构建成纯静态文件，由 nginx 托管；
- 后端：Node.js 零依赖服务（`server/index.js`），按租户分文件存 JSON + append-only 哈希审计链；
- **不需要数据库、不需要 Java、不需要 Redis/ES/Kafka**（那些中间件是本项目「阶段 B」的规划，本部署包不涉及）。

部署后，体验者用浏览器访问 `http://<服务器IP>:8080/` 即可使用。

---

## 二、服务器需要什么（资源需求）

### 2.1 硬件（按 5~15 人内网体验配置）

| 项 | 要求 |
|---|---|
| CPU | 2 核 |
| 内存 | 2 GB（最低 1 GB） |
| 磁盘 | 20 GB 可用（最低 10 GB） |
| 网络 | 首次构建需能访问互联网（拉取 Docker 镜像 + npm 依赖） |

### 2.2 软件

| 项 | 要求 |
|---|---|
| 操作系统 | Linux x86_64（Ubuntu 22.04 LTS / 麒麟 / 统信 UOS 均可） |
| 容器 | Docker Engine ≥ 24 + Docker Compose v2（命令为 `docker compose`，不是旧版 `docker-compose`） |
| 数据库/中间件 | **不需要**（无 MySQL、Redis、ES、Kafka、JDK） |
| 浏览器 | Chromium / Edge / Firefox 当前主流版本 |

> ⚠️ Windows Server 不建议直接跑 Docker，请用 WSL2 + Docker Desktop 或改用 Linux 服务器。

---

## 三、部署步骤（共 4 步）

### 第 0 步：检查 Docker 环境

在服务器上执行：

```bash
docker --version           # 期望 ≥ 24.x
docker compose version     # 期望显示 v2.x
```

若未安装 Docker，先安装（Ubuntu 示例）：

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
```

### 第 1 步：解压部署包

把随附的 `mofeng-rdp-deploy-*.zip` 上传到服务器，解压并进入：

```bash
unzip mofeng-rdp-deploy-*.zip -d mofeng-rdp
cd mofeng-rdp
```

解压后目录结构应包含：

```
mofeng-rdp/
├── docker-compose.yml          # 一键编排（应用栈）
├── .dockerignore               # 构建上下文排除
├── README-部署包.txt            # 快速上手
├── app/                        # 前端源码（构建期使用）
├── server/                     # 后端源码（index.js / security.js / Dockerfile）
├── deploy/                     # 前端 Dockerfile + nginx 模板
└── docs/
    └── SERVER-DEPLOY-MANUAL-2026-12-06.md   # 本手册
```

### 第 2 步：生成安全凭据

在 `mofeng-rdp` 目录下执行，生成两个随机密钥写入 `.env`：

```bash
cat > .env <<'EOF'
NODE_ENV=production
MOFENG_PROD=1
MOFENG_API_TOKEN=__请替换为随机值__
PRESIGN_SECRET=__请替换为随机值__
CORS_ORIGIN=
EOF

# 用随机值替换上面的占位符（推荐这样自动生成）：
sed -i "s/__请替换为随机值__/$(openssl rand -hex 32)/" .env

chmod 600 .env
```

> 说明：
> - `MOFENG_API_TOKEN`：网关与后端之间的 Bearer 凭据，**必须 ≥ 32 字符**；
> - `PRESIGN_SECRET`：对象预签名 HMAC 密钥，**必填**；
> - `CORS_ORIGIN`：同源部署留空即可（留空 = 拒绝跨域）；
> - 这 3 项是「生产安全闸门」，缺任何一项后端都会直接退出（fail-closed），不会降级为无鉴权。
> - `.env` 已被排除在打包与版本控制之外，**绝不入库、绝不外传**。

### 第 3 步：构建并启动

```bash
docker compose up -d --build
```

首次构建会联网拉取 `node:20-alpine`、`nginx:1.25-alpine` 镜像并执行 `npm install` + `vite build`，耗时取决于网速（通常几分钟）。

查看状态：

```bash
docker compose ps                    # 期望两个容器均为 Up
docker compose logs -f --tail=50     # 观察启动日志，Ctrl+C 退出
```

---

## 四、部署后验收（逐项核对）

```bash
# 1) 首页返回 200
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/
# 期望：200

# 2) 首页标题
curl -s http://127.0.0.1:8080/ | grep -o '<title>[^<]*</title>'
# 期望：<title>魔程化解</title>

# 3) 后端健康探针
curl -s http://127.0.0.1:8080/api/health
# 期望：{"ok":true,"service":"mofeng-rdp-server",...}

# 4) 审计链
curl -s -H 'x-tenant-id: T-1001' http://127.0.0.1:8080/api/audit
# 期望：ok=true / chainOk=true / brokenAt=null
```

浏览器验收：打开 `http://<服务器IP>:8080/`，左侧栏应显示「**REST 持久化**」。
若显示「本地存储」，说明 `/api` 反向代理未通，见「常见问题」。

---

## 五、关键约束（必须遵守）

1. **只开放 `8080` 一个端口**到防火墙/安全组。后端 `8787` 在容器内网，**严禁映射到公网**。
2. **数据持久化**在命名卷 `mofeng-data`，容器重建/升级不丢数据。
3. **`audit-*.json` 是追加式哈希审计链，禁止手工编辑**，否则会断链（`chainOk=false`）。
4. **不要手工改 `state-*.json` / `audit-*.json`**；一切通过界面操作。

---

## 六、数据备份、停止、回滚

### 6.1 备份

```bash
docker run --rm -v mofeng-rdp_mofeng-data:/data -v "$(pwd)":/backup alpine \
  tar czf /backup/mofeng-data-backup-$(date +%Y%m%d).tar.gz -C /data .
```

> 卷名是 `<目录名>_mofeng-data`，例如目录叫 `mofeng-rdp` 则卷名 `mofeng-rdp_mofeng-data`。
> 用 `docker volume ls | grep mofeng` 确认实际卷名。

### 6.2 停止 / 重启

```bash
docker compose down          # 停止并移除容器，保留数据卷（推荐）
docker compose up -d         # 再次启动（数据还在）
```

### 6.3 彻底清除（会丢数据，慎用）

```bash
docker compose down -v       # 停止并删除数据卷，⚠️ 数据不可恢复
```

---

## 七、离线机房 / 无外网部署

如果服务器**无法访问互联网**，不能直接 `docker compose up --build`（因为要拉镜像和 npm 依赖）。改用镜像离线导入：

**在有网的机器上：**
```bash
docker compose build
docker save mofeng-rdp-web mofeng-rdp-server | gzip > mofeng-images.tar.gz
```

**在离线服务器上：**
```bash
docker load -i mofeng-images.tar.gz
docker compose up -d --no-build     # 直接用已导入镜像，跳过构建
```

> 注意：`--no-build` 要求镜像 tag 与 compose 里引用的名字一致；若不一致，用 `docker tag` 对齐。

---

## 八、常见问题排查

| 现象 | 原因 | 处置 |
|---|---|---|
| 侧栏显示「本地存储」或 `/api` 404 | 空数据卷首次 `GET /api/state` 返回 404，前端会自动播种 | 正常，刷新页面即可，无需手动改数据 |
| `/api/state` 返回 401 | `MOFENG_API_TOKEN` 未注入前端容器 | 核对 `.env` 与 `docker compose config`；确认使用 `nginx.conf.template` |
| 请求变成 `/api/api/state`（双前缀） | 构建期误注入 `VITE_API_BASE=/api` | 保持该变量为空字符串，重建镜像 |
| 构建卡在 `npm install` | 服务器无外网 | 见「第七节 离线部署」 |
| `chainOk=false` | 审计文件被手工编辑 | 用干净卷重新初始化，别手工改审计文件 |
| 后端容器反复退出 | 缺 `MOFENG_API_TOKEN`/`PRESIGN_SECRET` 或 Token < 32 字符 | 按「第 2 步」补全 `.env` 后 `docker compose up -d` |

---

## 九、发布口径（重要，如实告知）

- 本部署包与手册用于**内测 / 演示 / 走查**，**不是正式生产发布**。
- 等保三级 / 密评 / 国密网关、性能压测、真实 UAT 签署、灰度回滚演练、AI 真实 Key 这 **5 项外部依赖仍未完成**。
- **部署成功 ≠ 验收通过**，请勿据此对外宣称「正式上线」。

---

## 附：完整文件清单（部署包内）

| 文件/目录 | 用途 |
|---|---|
| `docker-compose.yml` | 一键编排（nginx + Node 两个容器） |
| `.dockerignore` | 构建上下文排除（排除 node_modules/dist/.git/.env 等） |
| `app/` | 前端源码（构建期使用） |
| `server/Dockerfile` | 后端镜像构建定义 |
| `server/index.js` | 后端服务入口（零依赖） |
| `server/security.js` | 安全闸门（fail-closed） |
| `server/test-isolation.cjs` | 隔离测试脚本 |
| `deploy/Dockerfile.web` | 前端镜像构建定义（多阶段） |
| `deploy/nginx.conf.template` | 网关反向代理模板 |
| `docs/SERVER-DEPLOY-MANUAL-2026-12-06.md` | 本手册 |

> 水印：**供参考 · 不替代人工放行 / 确认**。
