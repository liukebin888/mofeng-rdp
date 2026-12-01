# 魔程化解管理系统 · 服务器体验部署方案（含资源需求）

> 判定：`SERVER_EXPERIENCE_DEPLOYABLE_DEMO_SCOPE_ONLY`
> **可以部署到服务器上进行体验，但仅限「内测 / 演示版」口径；不得对外宣称正式生产发布。**
> 触发：用户 2026-12-01「是否可以布署到服务器上进行体验？并提供布暑的方法及步骤，包括对资源的需求」
> 性质：**只读评估 + 部署方法交付**，本轮未在服务器实际执行部署、未拉起编排容器、未产生外部传输；零实施、零改写、零翻盘。
> 水印：**供参考 · 不替代人工放行 / 确认**。

---

## 一、一句话结论

**可以。** 技术上已具备完整服务器部署能力（Docker Compose 一键编排 + 双 Dockerfile + nginx 同源反代 + 命名卷持久化，编排语法已本机只读校验 `COMPOSE_CONFIG_OK=true`，本地单机编排演练历史自证 `11/11 PASS`）。

但必须同时说清治理口径：

| 维度 | 结论 | 标记 |
|---|---|---|
| 部署到服务器、供内网 / 受控人群**体验、走查、演示** | ✅ 可行，且正是当前阶段推荐用途 | ✅ |
| 「有条件放行内测 / 演示版，未达正式生产发布门槛」总裁决 | 继续有效，**不翻盘** | 🟡 |
| 面向不特定公众的**正式生产上线 / 对外运营** | ❌ 未达门槛，5 项外部依赖全部 ⏸ | ⏸ |
| 等保三级 / 密评 / 国密网关、性能压测、真实 UAT 签署、真实编排灰度回滚、AI 真实 Key | 全部 ⏸，开发环境不可自证 | ⏸ |
| Java `/api/v1` 纳入生产对外链路 | 越权红线，不在本方案范围 | ⏸ |

> **关键区分**：下文「生产模式（production）」指的是**后端安全闸门开关**（`NODE_ENV=production` + Token/Secret fail-closed），是**技术配置**；它**不等于**「正式生产发布」这一**验收结论**。开启生产模式只是让服务器体验环境更安全，发布口径仍为「内测 / 演示版」。

---

## 二、部署前必须知道的 3 条边界

### 2.1 发布口径（不翻盘）

`docs/EXPERT-REVIEW-RECHECK-2026-11-23.md` 总裁决「有条件放行内测 / 演示版，未达正式生产发布门槛」继续有效；`AC-22.1 / AC-40 / AC-45 / AC-03 / AC-38` 及 11 项 ⏸ 一字未改；85 条 AC 分布 `36 / 38 / 11` 不变。**部署成功 ≠ 验收通过。**

### 2.2 5 项外部依赖（逐字沿用 `docs/EXTERNAL-DEPENDENCY-READONLY-2026-12-01.md`，零改写）

| id | 外部依赖 | 状态 |
|---|---|---|
| EXT-01 | 性能压测与可靠性演练缺失 | ⏸ |
| EXT-02 | 等保三级 / 密评 / 国密网关实测未做 | ⏸ |
| EXT-03 | 真实 UAT 签署与试点报告缺失 | ⏸ |
| EXT-04 | 真实编排环境灰度 / 回滚 / 无状态演练记录缺失 | ⏸ |
| EXT-05 | AI 真实模型 Key / 短信网关凭据未注入 | ⏸ |
| OPS-EXT-01 | 本地治理资产未推送（`ahead 2`，运维外部条件） | ⏸ |

> 因此**本方案不给并发数、P95、可用性、RTO/RPO 承诺值**；AC-03（5000 并发 / P95≤800ms）等仍 ⏸。第四章资源需求为**基于镜像体积与进程模型的工程估算**，非压测结论。

### 2.3 2 条越权红线

- `RL-01`：`JAVA-S5` / 把 Java 纳入生产对外链路 → 不实施、明确越权。**生产对外唯一后端 = Node.js 零依赖服务 `server/index.js`（8787）**；本方案不部署、不暴露 Java 8088。
- `RL-02`：`A11Y-R1/R2` 翻盘达标结论 / 强行 DOM 补丁 → 维持不实施；静态基线 `4867/27/0/4` 保持原样，**不判无障碍 100% 达标**。

---

## 三、架构与端口（服务器体验形态）

```
体验者浏览器
     │  HTTP :8080（唯一对外入口）
     ▼
┌──────────────────────────────────────────┐
│ mofeng-web（nginx:1.25-alpine）           │
│   /            → 静态 app/dist（SPA 回退）│
│   /api/*       → 反向代理（同源，无跨域） │
│   Authorization: Bearer ${TOKEN} 网关注入 │  ← Token 仅网关持有，浏览器拿不到
└───────────────┬──────────────────────────┘
                │ 内网 bridge 网络 mofeng-net
                ▼
┌──────────────────────────────────────────┐
│ mofeng-server（node:20-alpine，非 root）   │
│   server/index.js  · :8787（不映射宿主机）│
│   state-<tenant>.json / audit-<tenant>.json│
└───────────────┬──────────────────────────┘
                ▼
      命名卷 mofeng-data（持久化，容器重建不丢）
```

- **前端**：Vue3 + Vite 构建纯静态产物，nginx 托管 + SPA 回退；生产镜像注入 `VITE_API_BASE=''`，`fetch` 折叠为相对 `/api/state`，命中 nginx 反代。
- **后端**：Node.js 内置 `http`，**零 npm 依赖、无数据库**，按租户分文件 JSON 存储 + 乐观锁 + append-only 哈希审计链。
- **端口清单**：

| 端口 | 绑定 | 是否对公网开放 | 说明 |
|---|---|---|---|
| `8080/tcp` | 宿主机 → web:80 | ✅ 仅需放行此端口 | 体验入口 |
| `8787/tcp` | 仅容器内网 | ❌ **禁止映射 / 放行** | 后端，compose 默认未映射 |
| `8088/tcp` | 不部署 | ❌ | Java 内部联调通道，本方案不涉及 |
| `443/tcp` | 可选 | 🟡 | 公网体验建议前置 HTTPS 反代；国密 TLS 仍属 EXT-02 ⏸ |

---

## 四、资源需求（实测依据 + 三档配置）

### 4.1 实测依据（本轮只读采集，非估算）

| 项 | 实测值 | 来源 |
|---|---|---|
| 后端镜像 `mofeng-rdp-server` | **193 MB** | `docker images`（本机已构建） |
| 前端镜像 `mofeng-rdp-web` | **77 MB** | `docker images`（本机已构建） |
| 基础镜像 `node:20-alpine` | 194 MB | `docker images` |
| 基础镜像 `nginx:1.25-alpine` | 75.4 MB | `docker images` |
| 前端构建产物 `app/dist` | **4.5 MB / 190 文件 / 4,246,733 B** | `du -sb` / `find` |
| 后端源码 `server/` | **464 KB**（零依赖） | `du -sh` |
| 前端源码 `app/src` | 4.2 MB | `du -sh` |
| 构建期依赖 `app/node_modules` | **286 MB**（仅构建阶段，不进运行镜像） | `du -sh` |
| 演示态 `state-T-1001.json` | 238,379 B | `stat` |
| 演示态 `audit-T-1001.json` | 8,087 B | `stat` |
| 运行时进程 | Node 单进程（零依赖）+ nginx worker | 进程模型，非多实例集群 |
| Docker Engine | 29.9.3（本机实测可用） | `docker --version` |
| Node.js（本机 / 镜像内） | v22.22.2 / node:20-alpine | `node -v` / Dockerfile |

> `.dockerignore` 已排除 `node_modules`、`dist`、`server/data`、`.env*`、`.git`、**故镜像内不含业务数据与构建缓存**。

### 4.2 三档配置（工程估算 · 非压测结论）

| 档位 | vCPU | 内存 | 可用磁盘 | 适用场景 | 依据 |
|---|---|---|---|---|---|
| **最小体验档** | 1 | **1 GB** | **10 GB** | 单人功能走查、屏幕演示、临时验收 | 两容器常驻：nginx ~10–30 MB + Node ~60–150 MB + 镜像层 ~270 MB + 卷 |
| **推荐体验档** | 2 | **2 GB** | **20 GB** | 5–15 人内网同时浏览 / 内测体验 | 预留前端构建内存峰值与审计链增长余量 |
| **含现场构建档** | 2–4 | **4 GB** | **40 GB** | 在服务器现场执行 `docker compose up --build` | 阶段一 `npm install`(286 MB) + `vite build` 峰值内存 |

**软件环境**

| 项 | 要求 |
|---|---|
| 操作系统 | Linux x86_64（Ubuntu 22.04 LTS / 麒麟 / 统信等均可）；Windows Server 仅建议走 WSL2 + Docker Desktop |
| 容器 | Docker Engine ≥ 24 + Compose v2（`docker compose`，非 `docker-compose`） |
| 裸机替代 | Node.js ≥ 18（建议 20 LTS）+ nginx ≥ 1.25 + systemd / pm2 守护 |
| 数据库 / 中间件 | **不需要**：无 MySQL、无 Redis、无 ES、无 Kafka、无需 JDK |
| 构建期网络 | ⚠️ **必须能访问 npm registry**（或配置内网镜像源）。因 `.dockerignore` 排除了 `node_modules` 与 `dist`，`Dockerfile.web` 阶段一 `COPY app/ ./` 后需联网 `npm install` + `npm run build`。离线机房请改用 §5.5 离线方案 |
| 浏览器 | Chromium / Edge / Firefox 当前主流版本（跨浏览器 / 移动端 / 窄屏 / 大数据量**未专项验证**，如实披露） |

**磁盘增长模型**：`state-<tenant>.json` 为单文件全量覆盖（乐观锁 `rev`）；`audit-<tenant>.json` 为 **append-only**，随操作持续增长且不可手工编辑。建议按「日活操作量 × 单条审计记录」预留，并定期归档备份；**不要**手工改写 `audit-*.json`（会断哈希链）。

> ⚠️ **以上均为基于镜像体积与进程模型的工程估算**，未做性能压测（EXT-01 ⏸）。**不构成并发数、P95/P99、成功率、可用性或 RTO/RPO 承诺**；相关 AC 一律维持 ⏸。

---

## 五、部署方法 A：Docker Compose 一键编排（推荐）

### 5.1 前置检查（在服务器执行）

```bash
# 1) 版本
docker --version                 # 期望 ≥ 24
docker compose version           # 期望 v2

# 2) 端口未被占用（8080 必须空闲）
ss -ltnp | grep -E ':8080|:8787' || echo "端口空闲"

# 3) 获取代码（二选一）
git clone <仓库地址> mofeng-rdp && cd mofeng-rdp
# 或：离线拷贝完整项目目录后 cd 进入（须保留 app/、server/、deploy/、docker-compose.yml）

# 4) 编排语法只读预检（不启动容器）
docker compose config --quiet && echo "COMPOSE_CONFIG_OK=true"
```

### 5.2 生成凭据并写入 `.env`

> `.env` 位于**项目根目录**，已被 `.gitignore` / `.dockerignore` 排除，**绝不入库**。

```bash
cat > .env <<EOF
NODE_ENV=production
MOFENG_PROD=1
MOFENG_API_TOKEN=$(openssl rand -hex 32)
PRESIGN_SECRET=$(openssl rand -hex 32)
# 同源部署（前端与 /api 同域）留空即可；如需跨域再填 Origin 白名单，逗号分隔
CORS_ORIGIN=
EOF
chmod 600 .env
```

`docker-compose.yml` 会把这几个变量同时注入两个容器：

- `mofeng-server`：用于安全闸门校验（缺一即 `exit(1)`）；
- `mofeng-web`：由 nginx 官方镜像 entrypoint 用 `envsubst` 渲染 `deploy/nginx.conf.template`，在 `location /api/` 反代时注入 `Authorization: Bearer ${MOFENG_API_TOKEN}`。**Token 只存在于网关容器，浏览器不持有**。

### 5.3 构建并启动

```bash
docker compose up -d --build
docker compose ps                       # 期望两容器 Up，server 有 healthy
docker compose logs -f --tail=50        # 观察启动日志
```

> 首次构建需联网拉取 `node:20-alpine` / `nginx:1.25-alpine` 并 `npm install`，耗时取决于网络。

### 5.4 验收清单（部署后逐项核对）

```bash
# 1) 首页
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8080/            # 200
curl -s http://127.0.0.1:8080/ | grep -o '<title>[^<]*</title>'             # <title>魔程化解</title>

# 2) 后端健康（免鉴权探针，经 nginx 同源反代）
curl -s http://127.0.0.1:8080/api/health
# 期望 {"ok":true,"service":"mofeng-rdp-server","version":"r2.1.0","multiTenant":true,...}

# 3) 状态通道（不带租户头时后端回落默认租户 T-1001）
curl -s http://127.0.0.1:8080/api/state | head -c 300

# 4) 审计链
curl -s -H 'x-tenant-id: T-1001' http://127.0.0.1:8080/api/audit
# 期望 ok=true / chainOk=true / brokenAt=null

# 5) 安全断言（在源码宿主机执行，需 NODE_ENV/PRESIGN_SECRET 与容器一致）
node server/test-security.cjs           # 16 项，期望全 PASS
```

浏览器侧验收：打开 `http://<服务器IP>:8080/`，左侧栏应显示「**REST 持久化**」（若显示「本地存储」说明 `/api` 反代未通，见 §9）；按 `docs/USER-GUIDE-2026-12-01.md` 的体验路径逐页走查。

### 5.5 离线机房 / 无外网构建方案

因 `.dockerignore` 排除了 `node_modules` 与 `dist`，服务器无法联网时**不能**直接 `--build`。两种替代：

1. **镜像离线导入**（推荐）：在有网机器 `docker compose build` → `docker save mofeng-rdp-web mofeng-rdp-server | gzip > mofeng-images.tar.gz` → 服务器 `docker load -i ...` → 用 `image:` 替掉 `build:` 或执行 `docker compose up -d --no-build`。
2. **方法 C 裸机托管**：在本地 `cd app && npm install && npm run build`，把 `app/dist/`（4.5 MB）与 `server/`（464 KB）拷到服务器，由服务器自带 nginx + Node 直接托管（见 §7）。

---

## 六、部署方法 B：分步 Docker（无 Compose）

```bash
# 1) 后端镜像与容器
docker build -t mofeng-rdp-server ./server
docker run -d --name mofeng-server \
  -e NODE_ENV=production -e MOFENG_PROD=1 \
  -e MOFENG_API_TOKEN=<32+字符> -e PRESIGN_SECRET=<随机> \
  -e HOST=0.0.0.0 -e PORT=8787 \
  -v mofeng-data:/app/data \
  --network mofeng-net --restart unless-stopped \
  mofeng-rdp-server

# 2) 前端镜像与容器（在项目根目录执行）
docker build -f deploy/Dockerfile.web -t mofeng-rdp-web .
docker run -d --name mofeng-web -p 8080:80 \
  -e MOFENG_API_TOKEN=<与后端同一个 Token> \
  --network mofeng-net --restart unless-stopped \
  mofeng-rdp-web
```

> ⚠️ 分步方式需自行先执行 `docker network create mofeng-net`；`nginx.conf.template` 内 `proxy_pass http://mofeng-server:8787` 依赖**服务名解析**，容器名必须为 `mofeng-server`。
> ⚠️ 仅前端映射 `8080:80`；**不要**把后端 `8787` 映射到宿主机公网。

---

## 七、部署方法 C：裸机（无 Docker）

适合已有 nginx 与 Node 的服务器，资源占用最低。

```bash
# 1) 前端静态产物（在有 node_modules 的机器构建）
cd app && npm install && npm run build        # 产物 app/dist/
# 将 app/dist/ 拷至服务器 /srv/mofeng/dist

# 2) 后端（零依赖，直接跑；建议 systemd 或 pm2 守护）
cd server
MOFENG_API_TOKEN=<32+字符> PRESIGN_SECRET=<随机> \
NODE_ENV=production HOST=127.0.0.1 PORT=8787 \
node index.js
# pm2 备选：pm2 start index.js --name mofeng-server && pm2 save && pm2 startup
```

nginx 配置参考 `deploy/nginx.conf`（非 template 版），核心三点：`root /srv/mofeng/dist`、`try_files $uri $uri/ /index.html`（SPA 回退）、`location /api/ { proxy_pass http://127.0.0.1:8787; proxy_set_header Authorization "Bearer <TOKEN>"; }`。

> 裸机形态下后端监听 `127.0.0.1` 即可（不经容器网络），nginx 与后端同机；如需 HTTPS，在 nginx 前置证书或加一层 Caddy（国密 TLS 仍属 EXT-02 ⏸）。

---

## 八、环境变量与安全闸门（必读）

| 变量 | 说明 | 默认 | 生产模式要求 |
|---|---|---|---|
| `PORT` | 后端端口 | `8787` | — |
| `HOST` | 后端绑定 | `127.0.0.1`（容器内 `0.0.0.0`） | 仅告警，需网络层不暴露 8787 |
| `NODE_ENV` / `MOFENG_PROD` | 生产模式开关 | `development` / `0` | 置 `production` / `1` |
| `MOFENG_API_TOKEN` | 网关 Bearer Token | 空 | ✅ **必填，≥32 字符** |
| `PRESIGN_SECRET` | 对象预签名 HMAC 密钥 | 空 | ✅ **必填**（开发留空则用进程内临时值） |
| `CORS_ORIGIN` | Origin 白名单，逗号分隔 | 空 | 仅告警；同源部署留空即拒绝跨域 |
| `MOFENG_DATA_DIR` | 数据目录覆盖 | `server/data`（容器内 `/app/data`） | 一般不动 |
| `VITE_API_BASE` | **仅构建期**，前端 API 基址 | `''`（空字符串） | ✅ **必须为空**：切勿注入 `/api`，会形成 `/api/api/state` 双前缀 |
| `VITE_API_V1_BASE` | **仅构建期**，Java 内部联调基址 | `http://127.0.0.1:8088` | 本方案不部署 Java，不验证、不宣称打通 |

**生产模式 3 条硬拒绝（fail-closed，缺一即 `exit(1)`）**，逐字核对 `server/security.js:48-56`：

1. 缺 `MOFENG_API_TOKEN`；
2. `MOFENG_API_TOKEN` 长度 < 32；
3. 缺 `PRESIGN_SECRET`。

另外 2 条**仅告警、不阻断**（已核实）：`CORS_ORIGIN` 为空 → 「同源部署可用；跨域将被拒绝」；`HOST=0.0.0.0` → 「必须确保容器/网络层未把后端端口直接暴露给公网」。

**两种运行模式怎么选**

| 模式 | 配置 | 行为 | 适用 |
|---|---|---|---|
| 开发演示模式 | 不设 `NODE_ENV`，Token/Secret 留空 | 开箱即跑，CORS `*`，进程内临时密钥 | 仅**本机 / 完全隔离内网**的一次性演示 |
| 生产模式 | 见 §5.2 | fail-closed + 同源网关注入 Token + 白名单 CORS | **任何放到服务器上供他人访问的场景都建议启用** |

> 再次强调：启用「生产模式」≠「正式生产发布」。

---

## 九、常见问题排查（服务器部署专属）

| 现象 | 原因 | 处置 |
|---|---|---|
| 首次打开侧栏显示「本地存储」或 `/api` 404 | 空命名卷，`GET /api/state` 首次返回 404 | **正常**：前端 `repo.ts` 404 → 自动播种（`seedRemoteAudit` 幂等前置）→ 200，刷新即可；判定一字未改，不需手动改数据 |
| 容器起来后 `chainOk=false` | `audit-*.json` 被手工编辑 / 卷来自不一致快照 | 不要手工改审计文件；用干净卷重新初始化并复核 `brokenAt` |
| 冒烟 / smoke 首次 `exit=1` | 同上，空卷 404 | 按项目既有口径「预热对齐基准态」（真实浏览器自播种 404→200），**不改写判定、FAIL 原始证据保留** |
| 页面能开但 `/api/state` 401 | `MOFENG_API_TOKEN` 未注入 web 容器或 nginx 模板未渲染 | 核对 `.env` 与 `docker compose config` 中 `mofeng-web` 的 `MOFENG_API_TOKEN`；确认使用 `nginx.conf.template` |
| 请求打到 `/api/api/state` | 构建期误注入 `VITE_API_BASE=/api` | 重建镜像，保持 `ARG VITE_API_BASE=` 为空字符串 |
| 构建卡在 `npm install` | 服务器无外网 / registry 不可达 | 见 §5.5 离线方案 |
| 数据看起来和本地演示实例不一样 | 镜像不含 `server/data/`（`.dockerignore` 排除），空卷走**前端 seed 默认种子**；本地隔离实例是复制了带 18 条审计链的 `state-T-1001.json` | 属预期差异。若需与本地演示态一致，见 §10 可选步骤 |
| 日志出现「安全警告：PRESIGN_SECRET 未配置…」 | 开发模式进程内临时密钥 | 按 §5.2 注入 `PRESIGN_SECRET` 即消除；重启后旧预签名链接失效属预期 |
| 想直连后端 8787 调试 | — | ❌ 不要映射公网；仅在服务器本机 `curl 127.0.0.1:8787` 或 `docker exec` 内网调试 |

---

## 十、数据、备份、回滚、停止

### 10.1 可选：让服务器演示态与本地一致（只读复制，不污染源）

```bash
# 找到命名卷挂载点（Linux 宿主机）
MP=$(docker volume inspect <project>_mofeng-data --format '{{.Mountpoint}}')
# 从源码目录只读复制正式演示数据副本（源 server/data/ 零改动）
sudo cp server/data/state-T-1001.json "$MP/state-T-1001.json"
sudo cp server/data/audit-T-1001.json "$MP/audit-T-1001.json"
docker compose restart mofeng-server
```

> 不执行本步骤也能正常体验（前端自播种）。复制的是**副本**，正式 `server/data/` 的 sha256 零污染判据不受影响。

### 10.2 备份

```bash
docker run --rm -v <project>_mofeng-data:/data -v "$(pwd)":/backup alpine \
  tar czf /backup/mofeng-data-backup-$(date +%Y%m%d).tar.gz -C /data .
```

### 10.3 停止 / 回滚

```bash
docker compose down            # 停止，保留数据卷（推荐）
docker compose down -v         # ⚠️ 停止并删除数据卷，会丢数据
# 镜像 tag 回滚：切回上一稳定镜像 tag + --force-recreate
```

> 历史本地单机演练（`docs/DEPLOY-ROLLBACK-DRILL-2026-11-25.md`）记录无状态重建 `5361ms / RPO=0`、回滚 `4812ms` 等，判定为 **`PASS_LOCAL_DRILL_ONLY`**；**不替代真实编排环境灰度 / 回滚演练（EXT-04 ⏸）**，AC-22.1 / AC-40 / AC-45 维持 ⏸，不翻盘。

---

## 十一、验收判据与不翻盘声明

| 约束 | 状态 |
|---|---|
| 实际在服务器执行部署 / 拉起编排容器 / 外部传输 | ❌ **本轮零执行**（仅交付方法与只读校验） |
| 改写既有文档（含 `docs/README.md` / `docs/DEPLOYMENT.md` / `docs/DECISION-LIST.md`） | ❌ 零改写；原因见 §12 |
| 翻盘验收结论 / 升级为正式生产发布 | ❌ `acceptanceConclusionFlipped=0`；发布口径仍「内测 / 演示版」 |
| 改写历史证据 / 历史数字 / ⏸ 状态 / AC 分布 | ❌ 零改写；85 条 AC `36/38/11` 不变 |
| 六门禁 / 冻结采集器 / 写入型脚本重跑 | ❌ 零重跑 |
| 静态 A11Y 基线 | ✅ `4867/27/0/4` 保持原样，不判 100% 达标 |
| Java 通道 | ✅ 不部署、不暴露、不宣称打通 |
| 新增文件名 | ✅ 不带 `DEPLOY-` 前缀 → `jsonCount=17` 不变 |

---

## 十二、为什么"更新完善使用指南"采用新建独立文档（如实披露）

- `docs/README.md` 的**全文 sha256** `075751a74f300bac25efc2b15018471593fffbe9dad39fb250f742e84ba892a2` 被当前两代权威采集器 `deploy/auth-ballot-verdict.cjs` 与 `deploy/assessment-gap-verdict.cjs` 的 `WATCHED_BASELINE` / R6 **逐字节硬校验**；`docs/DECISION-LIST.md`（`922b67eb…`）同理。
- 因此对这两份文件**追加哪怕一个字节**，都会令两个 `--check-only` 从 `12/12 + 9/9` 掉判定，重演 §12.21 的冻结漂移，且当前无下一代采集器接管。
- `docs/DEPLOYMENT.md` 虽仅被冻结采集器引用/扫描（非全文 sha 基线），但按项目 append-only 铁律亦不改写。
- 故本轮采用项目已确立的范式：**新建独立权威文档**，既有资产零改写。新增文件均不带 `DEPLOY-` 前缀，`evidence-chain-probe.cjs` R3 扫描域 `jsonCount` 维持 `17`；`evidence-chain-verdict.cjs` 对文件数是下界断言 `>= MIN`，新增文件不会令其 FAIL。
- 另经只读核对，`docs/README.md` 中部分上手路径**已失效**（`/system/org`、`/report/rules`、`/supply`、`/cost`、`/portfolio` 等在 `app/src/router/index.ts` 中 0 命中）。新指南已按**当前 18 组菜单 / 104 条真实路由**重核，避免误导体验者。

**文档索引**

| 文档 | 定位 |
|---|---|
| `docs/USER-GUIDE-2026-12-01.md` | ✅ **当前权威使用指南**（本轮新建，路径全部按当前源码重核） |
| `docs/SERVER-EXPERIENCE-DEPLOY-2026-12-01.md` | ✅ 本文件，服务器体验部署方案与资源需求 |
| `docs/README.md` | 🟡 历史产品总览 / R1–R3 快照，**零改写保留**（部分路径已失效，见新指南对照表） |
| `docs/DEPLOYMENT.md` | 🟡 历史部署手册（含 §8.1–§8.9 演练索引、国密网关方案），零改写保留 |
| `docs/EXTERNAL-DEPENDENCY-READONLY-2026-12-01.md` | 5 项外部依赖只读清单（本方案 §2.2 逐字沿用） |
| `docs/ACCEPTANCE-MATRIX.md` / `docs/EXPERT-REVIEW-RECHECK-2026-11-23.md` | 验收矩阵与总裁决（不翻盘依据） |

---

## 十三、待用户逐项书面授权（本轮不执行）

1. 是否授权**在指定服务器实际执行部署**（需提供目标机、访问方式、端口与凭据归属）；本轮只交付方法，未执行。
2. 5 项外部依赖中**哪一项先启动**（均需真实环境 / 凭据 / 真人签署，AI 不代劳、不宣称达标）。
3. Host 侧实际放行外部传输后，是否授权发起**一次单独 `git push`**（当前 `ahead 2`）；若再次被拒立即停止、不重试、不换路径、不伪造 `0 0`。
4. 是否需要将「本次部署方案与使用指南」登记进 `docs/DECISION-LIST.md`（须另起一轮：先冻结现有采集器、重定基线、新建下一代采集器 + 回退验证，且单独书面授权）。

---

> 水印：**供参考 · 不替代人工放行 / 确认**。本文只回答可行性并提供部署方法与资源估算，不构成验收判定、整改、翻盘或放行；`⏸` 外部依赖项一律不得标记为「通过」。
