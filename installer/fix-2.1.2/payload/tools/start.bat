@echo off
setlocal
REM ===========================================================================
REM  MOFENG-RDP runtime launcher (ASCII-only; cmd codepage safe)
REM  Starts: backend API on 127.0.0.1:PORT  +  WEB gateway on 0.0.0.0:WEB_PORT
REM  All values overridable via env (used by the isolated dry-run).
REM ===========================================================================
set "BASE=%~dp0.."
for %%I in ("%BASE%") do set "BASE=%%~fI"

if not defined MOFENG_CFG_DIR set "MOFENG_CFG_DIR=%ProgramData%\MOFENG-RDP"
set "ENV_FILE=%MOFENG_CFG_DIR%\.env"

if not exist "%ENV_FILE%" (
  echo [MOFENG-RDP] First run: generating local credentials...
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%BASE%\tools\init-runtime.ps1" -CfgDir "%MOFENG_CFG_DIR%" -PayloadDir "%BASE%" -ImportSeed
  if errorlevel 1 (
    echo [MOFENG-RDP] Init failed. See message above.
    exit /b 1
  )
)

REM Load .env into this process. server/index.js loadDotEnv() never overrides
REM already-set process.env vars, so these injected values win.
for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%ENV_FILE%") do set "%%A=%%B"

if not defined PORT set "PORT=8787"
if not defined WEB_PORT set "WEB_PORT=8080"
if not defined HOST set "HOST=127.0.0.1"
if not defined NODE_ENV set "NODE_ENV=production"
if not defined API_HOST set "API_HOST=127.0.0.1"
if not defined API_PORT set "API_PORT=%PORT%"

set "NODE_EXE=%BASE%\runtime\node\node.exe"
if not exist "%NODE_EXE%" (
  echo [MOFENG-RDP] Missing runtime\node\node.exe
  exit /b 1
)

echo [MOFENG-RDP] Starting API  http://%HOST%:%PORT%
start "MOFENG-RDP-API" /min "%NODE_EXE%" "%BASE%\server\index.js"
echo [MOFENG-RDP] Starting WEB  port %WEB_PORT%
start "MOFENG-RDP-WEB" /min "%NODE_EXE%" "%BASE%\tools\serve.js"

"%NODE_EXE%" "%BASE%\tools\wait-ready.cjs"
if errorlevel 1 (
  echo [MOFENG-RDP] Not ready. Check %MOFENG_CFG_DIR%\log and the two minimized windows.
  exit /b 1
)

if /I "%~1"=="/no-browser" goto :EOF
start "" "http://localhost:%WEB_PORT%/"
echo [MOFENG-RDP] Ready: http://localhost:%WEB_PORT%/
goto :EOF
