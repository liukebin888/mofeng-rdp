@echo off
setlocal
REM ===========================================================================
REM  MOFENG-RDP green/portable entry point (no install, no admin required).
REM  Double-click this file after unzipping. Data is kept in the single shared
REM  folder %ProgramData%\MOFENG-RDP (same as the installed version). No admin required.
REM ===========================================================================
set "HERE=%~dp0"
for %%I in ("%HERE%..") do set "PARENT=%%~fI"
if not defined MOFENG_CFG_DIR set "MOFENG_CFG_DIR=%ProgramData%\MOFENG-RDP"
call "%HERE%tools\start.bat" %*
goto :EOF
