// MOFENG-RDP 部署包打包脚本
// 用途：把部署到服务器所需的全部文件打包成一个 zip，供体验者自行下载/拷贝。
// 运行：node deploy/package-deploy-bundle.cjs
// 输出：mofeng-rdp-deploy-YYYYMMDD-HHMMSS.zip（项目根目录）
// 铁律：只读源文件，不修改任何源；只产出 zip + 打包清单 JSON。

'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const STAMP = (() => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
})();
const OUT_ZIP = path.join(ROOT, `mofeng-rdp-deploy-${STAMP}.zip`);
const MANIFEST = path.join(ROOT, `mofeng-rdp-deploy-${STAMP}.manifest.json`);

// —— 明确包含的顶层文件（精确清单，非通配） ——
const TOP_FILES = [
  'docker-compose.yml',
  '.dockerignore',
];

// —— 目录 + 内部递归规则 ——
// includeGlobs：目录内需要打的相对路径（支持通配）；exclude：必须排除的
const DIRS = [
  {
    dir: 'app',
    include: ['package.json', 'package-lock.json', 'index.html', 'vite.config.*', 'tsconfig*.json', 'src/**/*', 'public/**/*', 'scripts/**/*', '*.ts', '*.js', '*.json', '*.md'],
    exclude: ['node_modules', 'dist', '.vite', 'coverage'],
  },
  {
    dir: 'server',
    include: ['Dockerfile', 'index.js', 'security.js', 'test-isolation.cjs'],
    exclude: ['data'],
  },
  {
    dir: 'deploy',
    include: ['Dockerfile.web', 'nginx.conf.template', 'nginx.conf'],
    exclude: [],
  },
  {
    dir: 'docs',
    include: ['SERVER-DEPLOY-MANUAL-2026-12-06.md'],
    exclude: [],
  },
];

function matchesAny(rel, globs) {
  for (const g of globs) {
    // 简单通配：* 匹配任意非分隔符，** 匹配任意
    const re = new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '[[ANY]]').replace(/\*/g, '[^/]*').replace(/\[\[ANY\]\]/g, '.*') + '$');
    if (re.test(rel)) return true;
  }
  return false;
}

function walk(dir, base, list) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return;
  }
  for (const ent of entries) {
    const abs = path.join(dir, ent.name);
    const rel = path.relative(base, abs).replace(/\\/g, '/');
    if (ent.isDirectory()) {
      walk(abs, base, list);
    } else {
      list.push(rel);
    }
  }
}

// 收集最终文件列表（相对 ROOT，用 / 分隔）
const collected = []; // { rel, abs }

for (const f of TOP_FILES) {
  const abs = path.join(ROOT, f);
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
    collected.push({ rel: f.replace(/\\/g, '/'), abs });
  } else {
    console.error(`[WARN] 顶层文件缺失，跳过：${f}`);
  }
}

for (const spec of DIRS) {
  const base = path.join(ROOT, spec.dir);
  if (!fs.existsSync(base)) {
    console.error(`[WARN] 目录缺失，跳过：${spec.dir}`);
    continue;
  }
  const all = [];
  walk(base, base, all);
  for (const rel of all) {
    const clean = rel.replace(/\\/g, '/');
    // 排除检查
    let excluded = false;
    for (const ex of spec.exclude) {
      if (clean === ex || clean.startsWith(ex + '/')) { excluded = true; break; }
    }
    if (excluded) continue;
    // 包含检查
    if (!matchesAny(clean, spec.include)) continue;
    collected.push({ rel: `${spec.dir}/${clean}`, abs: path.join(base, rel) });
  }
}

// 去重 + 排序
const seen = new Map();
for (const c of collected) seen.set(c.rel, c.abs);
const files = [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  .map(([rel, abs]) => ({ rel, abs }));

console.log(`[INFO] 收集到 ${files.length} 个文件，开始打包...`);

// —— 用 zip 打包（Windows 无 zip 时用 PowerShell Compress-Archive） ——
// 这里采用纯 Node 手写 zip（stored，无压缩）以规避系统 zip/PS 差异，
// 但文件较大时用 stored 体积大；改用 PowerShell Compress-Archive 更稳。
// 策略：优先调用系统 zip；失败则回退 PowerShell。

function trySystemZip() {
  try {
    const zipBin = process.env.WINDIR ? 'powershell' : 'zip';
    if (process.platform === 'win32') {
      // PowerShell Compress-Archive：需先生成临时目录软链/复制？直接对多源打包不便，
      // 改为先把文件复制到临时 staging 目录，再 Compress-Archive。
      return null; // 走 staging 方案
    }
    // linux/mac
    const tmpList = path.join(ROOT, `.deploy-list-${STAMP}.txt`);
    fs.writeFileSync(tmpList, files.map((f) => f.rel).join('\n') + '\n', 'utf8');
    execFileSync('zip', ['-r', OUT_ZIP, '-@'], { cwd: ROOT, input: fs.readFileSync(tmpList), stdio: 'pipe' });
    fs.unlinkSync(tmpList);
    return true;
  } catch (e) {
    return false;
  }
}

function stagingAndPowershell() {
  const staging = path.join(ROOT, `.deploy-staging-${STAMP}`);
  fs.mkdirSync(staging, { recursive: true });
  for (const f of files) {
    const dest = path.join(staging, f.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(f.abs, dest);
  }
  // 附加 README 到包内
  const readme = path.join(staging, 'README-部署包.txt');
  fs.writeFileSync(readme, [
    '魔程化解管理系统 · 部署包',
    '==============================',
    '解压后请阅读 docs/SERVER-DEPLOY-MANUAL-2026-12-06.md',
    '核心命令（在解压目录内执行）：',
    '  1) 生成凭据：见手册「第 2 步」',
    '  2) docker compose up -d --build',
    '  3) 浏览器打开 http://<服务器IP>:8080/',
    '口径：内测/演示版，未达正式生产发布门槛。',
    '',
  ].join('\n'), 'utf8');

  const ps = [
    `$src = '${staging.replace(/\\/g, '\\\\')}'`,
    `$dst = '${OUT_ZIP.replace(/\\/g, '\\\\')}'`,
    `if (Test-Path $dst) { Remove-Item $dst -Force }`,
    `Compress-Archive -Path (Join-Path $src '*') -DestinationPath $dst -CompressionLevel Optimal`,
  ].join('; ');
  execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'pipe' });
  // 清理 staging
  fs.rmSync(staging, { recursive: true, force: true });
  return true;
}

// 说明：Windows 下 PowerShell Compress-Archive 会把路径写成反斜杠，导致 Linux 解压时
// 目录结构错乱（把 "app\src\x.vue" 当成单个文件名）。因此统一改用 Node 手写 zip，
// 路径一律用正斜杠 "/"，跨平台一致。stored（无压缩）体积略大但绝对可靠。

// 附加包内 README（内存内联，不落盘，避免污染项目根目录）
const README_INLINE = [
  '魔程化解管理系统 · 部署包',
  '==============================',
  '',
  '解压后请阅读：docs/SERVER-DEPLOY-MANUAL-2026-12-06.md',
  '',
  '核心命令（在解压目录内执行）：',
  '  1) 生成安全凭据（详见手册「第 2 步」）：',
  '     cat > .env <<EOF',
  '     NODE_ENV=production',
  '     MOFENG_PROD=1',
  '     MOFENG_API_TOKEN=$(openssl rand -hex 32)',
  '     PRESIGN_SECRET=$(openssl rand -hex 32)',
  '     CORS_ORIGIN=',
  '     EOF',
  '     chmod 600 .env',
  '  2) 构建并启动：',
  '     docker compose up -d --build',
  '  3) 浏览器打开：http://<服务器IP>:8080/',
  '',
  '口径：内测/演示版，未达正式生产发布门槛。',
  '',
].join('\n');

// 把 README 作为内联文件注入 files 列表（放在最前）
const inlineFiles = files.map((f) => ({ rel: f.rel, abs: f.abs }));
inlineFiles.unshift({ rel: 'README-部署包.txt', data: Buffer.from(README_INLINE, 'utf8') });

let ok = nodeZipStored(OUT_ZIP, inlineFiles);
if (!ok || !fs.existsSync(OUT_ZIP)) {
  console.error('[FAIL] Node 手写 zip 失败');
  process.exit(1);
}

function nodeZipStored(outPath, fileList) {
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const chunks = [];
  const central = [];
  let offset = 0;
  const enc = new TextEncoder();
  for (const f of fileList) {
    const data = f.data ? f.data : fs.readFileSync(f.abs);
    const nameBuf = enc.encode(f.rel);
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 flag
    local.writeUInt16LE(0, 8);      // stored
    local.writeUInt16LE(0, 10);     // time
    local.writeUInt16LE(0x21, 12);  // date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, data);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);   // central file header signature
    cd.writeUInt16LE(20, 4);           // version made by
    cd.writeUInt16LE(20, 6);           // version needed
    cd.writeUInt16LE(0x0800, 8);       // flags (UTF-8)
    cd.writeUInt16LE(0, 10);           // compression (stored)
    cd.writeUInt16LE(0, 12);           // mod time
    cd.writeUInt16LE(0x21, 14);        // mod date
    cd.writeUInt32LE(crc, 16);         // crc32
    cd.writeUInt32LE(data.length, 20); // compressed size
    cd.writeUInt32LE(data.length, 24); // uncompressed size
    cd.writeUInt16LE(nameBuf.length, 28); // filename length
    cd.writeUInt16LE(0, 30);           // extra field length
    cd.writeUInt16LE(0, 32);           // comment length
    cd.writeUInt16LE(0, 34);           // disk number start
    cd.writeUInt16LE(0, 36);           // internal attrs
    cd.writeUInt32LE(0, 38);           // external attrs
    cd.writeUInt32LE(offset, 42);      // local header offset
    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }
  const cdSize = central.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(fileList.length, 8);
  eocd.writeUInt16LE(fileList.length, 10);
  eocd.writeUInt32LE(cdSize, 12);
  eocd.writeUInt32LE(offset, 16);
  const out = Buffer.concat([...chunks, ...central, eocd]);
  fs.writeFileSync(outPath, out);
  return true;
}

// —— 校验产出 ——
const stat = fs.statSync(OUT_ZIP);
const manifest = {
  generatedAt: new Date().toISOString(),
  outZip: path.basename(OUT_ZIP),
  bytes: stat.size,
  fileCount: inlineFiles.length,
  files: inlineFiles.map((f) => f.rel),
};

fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2), 'utf8');

console.log(`\n[SUCCESS] 打包完成：`);
console.log(`  文件：${OUT_ZIP}`);
console.log(`  大小：${(stat.size / 1024 / 1024).toFixed(2)} MB`);
console.log(`  含文件数：${inlineFiles.length}`);
console.log(`  清单：${MANIFEST}`);
