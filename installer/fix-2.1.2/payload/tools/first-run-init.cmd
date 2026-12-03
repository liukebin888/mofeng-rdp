@echo off
setlocal
REM ===========================================================================
REM  MOFENG-RDP first-run initializer (ASCII-only; cmd codepage safe).
REM  Generates local credentials + demo seed in the SINGLE shared config dir.
REM  Does NOT start services and does NOT open a browser.
REM ===========================================================================
set "BASE=%~dp0.."
for %%I in ("%BASE%") do set "BASE=%%~fI"
if not defined MOFENG_CFG_DIR set "MOFENG_CFG_DIR=%ProgramData%\MOFENG-RDP"
set "ENV_FILE=%MOFENG_CFG_DIR%\.env"
if exist "%ENV_FILE%" (
  echo [MOFENG-RDP] Already initialized: %ENV_FILE%
  exit /b 0
)
echo [MOFENG-RDP] First run: generating local credentials and demo seed...
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%BASE%\tools\init-runtime.ps1" -CfgDir "%MOFENG_CFG_DIR%" -PayloadDir "%BASE%" -ImportSeed
if errorlevel 1 (
  echo [MOFENG-RDP] Init failed. See message above.
  exit /b 1
)
echo [MOFENG-RDP] Init done: %MOFENG_CFG_DIR%
exit /b 0
