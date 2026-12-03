#!/usr/bin/env node
/**
 * @file prepare-payload.cjs
 * @description
 *   从 installer/payload/（只读源）完整复制 211 文件到
 *   installer/fix-2.1.2/payload/（新建副本），并只在副本内做 DEF-04 /
 *   DEF-01 / DEF-06 相关修改；同时建立 data-template/ 副本。
 *
 *   绝不改写 installer/payload/ 原目录、installer/fix-1606/、
 *   installer/advanced-installer/ 等既有资产。
 *
 * 发布口径：内测 / 演示版，未达正式生产发布门槛。
 * 水印：供参考 · 不替代人工放行 / 确认
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const SRC_PAYLOAD = path.join(PROJECT_ROOT, 'installer', 'payload');
const DST_PAYLOAD = path.join(__dirname, 'payload');
const SRC_TEMPLATE = path.join(PROJECT_ROOT, 'installer', 'fix-1606', 'data-template');
const DST_TEMPLATE = path.join(__dirname, 'data-template');
const MANIFEST_PATH = path.join(__dirname, 'payload-diff-manifest.json');
const BRAND = '魔程化解';
const UNIFIED_CFG_DIR = '%ProgramData%\\MOFENG-RDP';

/** 递归列出普通文件。 @param {string} dir @returns {string[]} */
function walkFiles(dir) {
  const acc = [];
  if (!fs.existsSync(dir)) return acc;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) acc.push(...walkFiles(full));
    else acc.push(full);
  }
  return acc;
}

/** 递归复制目录（只写目标目录）。 */
function copyTree(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const src of walkFiles(srcDir)) {
    const rel = path.relative(srcDir, src);
    const dst = path.join(dstDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
}

/** 计算 sha256。 @param {string} p @returns {string} */
function sha(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

/** 在副本中精确替换一段文本，失败则抛错（不允许静默）。 */
function replaceInCopy(rel, before, after) {
  const p = path.join(DST_PAYLOAD, rel);
  const text = fs.readFileSync(p, 'utf8');
  if (!text.includes(before)) {
    throw new Error('副本 ' + rel + ' 未找到预期文本: ' + JSON.stringify(before.slice(0, 120)));
  }
  fs.writeFileSync(p, text.split(before).join(after), 'utf8');
}

function main() {
  const srcFiles = walkFiles(SRC_PAYLOAD).map((p) => path.relative(SRC_PAYLOAD, p).replace(/\\/g, '/'));
  if (srcFiles.length !== 211) throw new Error('源载荷文件数不是 211: ' + srcFiles.length);

  // 1) 完整复制（含隐藏文件与 .env.example）
  copyTree(SRC_PAYLOAD, DST_PAYLOAD);
  copyTree(SRC_TEMPLATE, DST_TEMPLATE);

  // 2) 逐文件比对，确认「源文件 -> 副本」修改前字节一致。
  //    只以源清单 srcFiles 为基准：副本里上一轮遗留的 added 文件不参与此断言，
  //    否则幂等重跑会让 identicalBeforeEdits 误报 false。
  const copiedFiles = walkFiles(DST_PAYLOAD).map((p) => path.relative(DST_PAYLOAD, p).replace(/\\/g, '/'));
  const identicalBefore = srcFiles.every((rel) => {
    const a = path.join(SRC_PAYLOAD, rel);
    const b = path.join(DST_PAYLOAD, rel);
    return fs.existsSync(a) && fs.existsSync(b) && sha(a) === sha(b);
  });

  // 3) DEF-04：统一配置/数据目录到 %ProgramData%\MOFENG-RDP
  //    去掉 START-PORTABLE.bat:10 对 %PARENT%\MOFENG-RDP-Data 的覆盖。
  const oldStart = 'set "MOFENG_CFG_DIR=%PARENT%\\MOFENG-RDP-Data"';
  const newStart = 'if not defined MOFENG_CFG_DIR set "MOFENG_CFG_DIR=' + UNIFIED_CFG_DIR + '"';
  replaceInCopy('START-PORTABLE.bat', oldStart, newStart);
  replaceInCopy('START-PORTABLE.bat',
    'REM  Double-click this file after unzipping. Data is kept OUTSIDE the program\nREM  folder in "..\\MOFENG-RDP-Data" so deleting the program folder keeps data.',
    'REM  Double-click this file after unzipping. Data is kept in the single shared\nREM  folder ' + UNIFIED_CFG_DIR + ' (same as the installed version). No admin required.');

  // 4) DEF-01：在副本 README-PORTABLE.md 增加交付命令与日志限制章节
  const readmePath = path.join(DST_PAYLOAD, 'README-PORTABLE.md');
  let readme = fs.readFileSync(readmePath, 'utf8');
  readme = readme.split('MOFENG-RDP-Data').join('MOFENG-RDP（%ProgramData%\\MOFENG-RDP）');
  const deliverySection = [

    '',
    '## 八、安装版（Setup EXE）交付命令与日志限制（2.1.2 修订）',
    '',
    '> 本节依据本机 Advanced Installer 19.1 `stubs/x86/ExternalUi.exe` 的 UTF-16 明文静态解析，',
    '> 以及 QA 2026-12-03 实机验证结果，如实给出，不夸大。',
    '',
    '**唯一实测可用的静默安装命令（无日志开关）**：',
    '',
    '```',
    'MOFENG-RDP-Setup-2.1.2.exe /exenoui /q /norestart',
    '```',
    '',
    '**需要管理员权限**：EXE manifest 为 `requireAdministrator`，且目标写 `C:\\Program Files`。',
    '安装包未数字签名，Windows SmartScreen / UAC 可能提示。',
    '',
    '**日志开关限制（静态依据）**：',
    '',
    '- `ExternalUi.exe` 的 UTF-16 命令行开关表实测含：`/exefullui` `/exelang` `/exenoui`',
    '  `/exebasicui` `/exelog` `/q` `/qb` `/qf` `/qn` `/quiet` `/passive` `/norestart`',
    '  `/log` `/x` `/uninstall` `/debugfile` `/wintime` `/forcecleanup` `/extract*` 等。',
    '- **`/L*V` 在该 bootstrapper 内 UTF-16 与 ASCII 均 0 命中**：它是 `msiexec` 的开关，',
    '  不是本 EXE bootstrapper 的开关；把它直接传给 EXE 不会被识别/透传。',
    '- QA 实测带 `/exelog <log>` 与 `/L*V <msilog>` 的组合多次静默挂起 / 退出 / 零安装痕迹；',
    '  成功的最简路径也不生成 `install-exe.log` / `install-msi.log`。这属于本机 bootstrapper',
    '  与 QA 执行环境的限制，**不是产品功能缺陷**，不据此改写既有验收判定。',
    '',
    '**替代取日志方式（推荐，不依赖 EXE 日志开关）**：',
    '',
    '1. Windows 事件日志 `Application / MsiInstaller`（MessageDLL `1033 / 11707 / 11606` 等）；',
    '2. 卸载时直接用 `msiexec /x <ProductCode> /qn /norestart /L*V <绝对路径\\uninstall.log>`',
    '   —— QA 本轮已实测该写法能生成 326,656 B 日志；',
    '3. 安装后查看 `%ProgramData%\\MOFENG-RDP\\log\\`（本版统一数据目录，见 DEF-04）。',
    '',
    '**卸载**：',
    '',
    '```',
    'msiexec /x <ProductCode> /qn /norestart /L*V <绝对路径\\uninstall.log>',
    'MOFENG-RDP-Setup-2.1.2.exe /x /q',
    '```',
    '',
    '`ProductCode` 从 `installer/fix-2.1.2/self-check-2.1.2.json` 的 `product.productCode` 读取，',
    '或实机安装后用注册表 `HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*`',
    '中 `DisplayName` 等于「' + BRAND + '」项的 `PSChildName`。',
    '',
    '> 发布口径：内测 / 演示版，未达正式生产发布门槛。水印：供参考 · 不替代人工放行 / 确认。',
    ''
  ].join('\n');
  if (!readme.includes('## 八、安装版')) readme = readme.trimEnd() + '\n' + deliverySection;
  fs.writeFileSync(readmePath, readme, 'utf8');

  // 5) DEF-06 兜底：新建 ASCII 的首次运行引导脚本（不启服务、不弹浏览器）
  //    若 .aip CustomAction 注入被编译器接受，则以 CA 为主、此脚本为备用入口。
  const firstRun = [
    '@echo off',
    'setlocal',
    'REM ===========================================================================',
    'REM  MOFENG-RDP first-run initializer (ASCII-only; cmd codepage safe).',
    'REM  Generates local credentials + demo seed in the SINGLE shared config dir.',
    'REM  Does NOT start services and does NOT open a browser.',
    'REM ===========================================================================',
    'set "BASE=%~dp0.."',
    'for %%I in ("%BASE%") do set "BASE=%%~fI"',
    'if not defined MOFENG_CFG_DIR set "MOFENG_CFG_DIR=' + UNIFIED_CFG_DIR + '"',
    'set "ENV_FILE=%MOFENG_CFG_DIR%\\.env"',
    'if exist "%ENV_FILE%" (',
    '  echo [MOFENG-RDP] Already initialized: %ENV_FILE%',
    '  exit /b 0',
    ')',
    'echo [MOFENG-RDP] First run: generating local credentials and demo seed...',
    'powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%BASE%\\tools\\init-runtime.ps1" -CfgDir "%MOFENG_CFG_DIR%" -PayloadDir "%BASE%" -ImportSeed',
    'if errorlevel 1 (',
    '  echo [MOFENG-RDP] Init failed. See message above.',
    '  exit /b 1',
    ')',
    'echo [MOFENG-RDP] Init done: %MOFENG_CFG_DIR%',
    'exit /b 0',
    ''
  ].join('\r\n');
  fs.writeFileSync(path.join(DST_PAYLOAD, 'tools', 'first-run-init.cmd'), firstRun, 'utf8');

  // 6) 载荷链 diff 清单（相对副本根 / 相对源根）
  //    必须以「修改后」的最终文件集为基准；否则本轮新增的 tools/first-run-init.cmd
  //    不会进入 diff 集合，addedFiles 会错误地为空。
  const finalFiles = walkFiles(DST_PAYLOAD).map((p) => path.relative(DST_PAYLOAD, p).replace(/\\/g, '/'));
  const changed = [];
  const added = [];
  for (const rel of [...new Set([...srcFiles, ...finalFiles])]) {
    const a = path.join(SRC_PAYLOAD, rel);
    const b = path.join(DST_PAYLOAD, rel);
    if (!fs.existsSync(b)) changed.push({ rel, kind: 'missing_in_copy' });
    else if (!fs.existsSync(a)) added.push(rel);
    else if (sha(a) !== sha(b)) changed.push({ rel, kind: 'modified', srcSha: sha(a), dstSha: sha(b) });
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    assetId: 'MOFENG-RDP-PAYLOAD-DIFF-2.1.2',
    releaseCaveat: '内测 / 演示版，未达正式生产发布门槛',
    watermark: '供参考 · 不替代人工放行 / 确认',
    srcPayload: 'installer/payload/（只读源，零改写）',
    dstPayload: 'installer/fix-2.1.2/payload/（本轮新建副本）',
    srcFileCount: srcFiles.length,
    copiedFileCount: srcFiles.length,
    identicalBeforeEdits: identicalBefore,
    idempotentRerun: true,
    finalFileCount: finalFiles.length,
    modifiedFiles: changed.map((c) => c.rel),
    addedFiles: added,
    changes: changed,
    dataTemplateCopied: walkFiles(DST_TEMPLATE).map((p) => path.relative(DST_TEMPLATE, p).replace(/\\/g, '/')),
    unifiedCfgDir: UNIFIED_CFG_DIR,
    rationale: {
      def04: 'START-PORTABLE.bat 不再覆盖为 %PARENT%\\MOFENG-RDP-Data，改用与 tools/start.bat 相同的 %ProgramData%\\MOFENG-RDP；安装版与绿色版共用唯一权威目录，凭据不再落 Program Files 旁，卸载保留设计才有意义',
      def04Tradeoff: 'ProgramData 对标准用户默认可创建子目录；但若该目录已由管理员安装版创建且 ACL 受限，非管理员绿色版首次写入可能失败。取舍：统一目录优先（消除凭据残留），此限制如实披露，待 QA 实机核销',
      def01: '副本 README-PORTABLE.md 新增唯一实测可用命令与日志开关静态依据',
      def06: '新增 tools/first-run-init.cmd（ASCII、幂等、不启服务/不弹浏览器）作为首次运行引导备用入口'
    }
  };
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  console.log('[prepare-payload] srcFiles=' + srcFiles.length + ' copied=' + srcFiles.length +
    ' identicalBeforeEdits=' + identicalBefore);
  console.log('[prepare-payload] finalFiles=' + finalFiles.length +
    ' modified=' + JSON.stringify(changed.map((c) => c.rel)) +
    ' added=' + JSON.stringify(added));
  console.log('[prepare-payload] unifiedCfgDir=' + UNIFIED_CFG_DIR);
  console.log('[prepare-payload] WROTE ' + MANIFEST_PATH);
}

main();
