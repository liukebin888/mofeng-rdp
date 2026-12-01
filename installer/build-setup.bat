@echo off
setlocal
REM ===========================================================================
REM  MOFENG-RDP one-click Setup.exe compiler.
REM  Requires Inno Setup 6 (Unicode). Output: MOFENG-RDP-Setup-2.1.0.exe
REM  If ISCC.exe is absent, this script prints the exact reason and does NOT
REM  produce a fake exe (no zip renamed to .exe).
REM  Usage: build-setup.bat [full\path\to\ISCC.exe]
REM ===========================================================================
set "HERE=%~dp0"
set "ISCC="
if not "%~1"=="" set "ISCC=%~1"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 5\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 5\ISCC.exe"
if not defined ISCC (
  echo [MOFENG-RDP] ISCC.exe NOT FOUND - no Setup.exe produced.
  echo   Install Inno Setup 6, then re-run, or pass its path:
  echo   build-setup.bat "C:\Program Files (x86)\Inno Setup 6\ISCC.exe"
  echo   The portable ZIP is fully runnable without compiling.
  exit /b 2
)
echo [MOFENG-RDP] ISCC = %ISCC%
if not exist "%HERE%payload\web\index.html" (
  echo [MOFENG-RDP] payload\web missing. Run build-payload.cjs first.
  exit /b 1
)
"%ISCC%" "%HERE%MOFENG-RDP.iss"
if errorlevel 1 (
  echo [MOFENG-RDP] Compile FAILED. No Setup.exe produced.
  exit /b 1
)
echo [MOFENG-RDP] DONE: %HERE%MOFENG-RDP-Setup-2.1.0.exe
goto :EOF
