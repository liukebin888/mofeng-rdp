@echo off
setlocal
REM ===========================================================================
REM  MOFENG-RDP green/portable entry point (no install, no admin required).
REM  Double-click this file after unzipping. Data is kept OUTSIDE the program
REM  folder in "..\MOFENG-RDP-Data" so deleting the program folder keeps data.
REM ===========================================================================
set "HERE=%~dp0"
for %%I in ("%HERE%..") do set "PARENT=%%~fI"
set "MOFENG_CFG_DIR=%PARENT%\MOFENG-RDP-Data"
call "%HERE%tools\start.bat" %*
goto :EOF
