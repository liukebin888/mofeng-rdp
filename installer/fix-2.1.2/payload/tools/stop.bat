@echo off
setlocal
REM Stop the two MOFENG-RDP runtime windows. Data under MOFENG_CFG_DIR is kept.
taskkill /FI "WINDOWTITLE eq MOFENG-RDP-API*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq MOFENG-RDP-WEB*" /T /F >nul 2>&1
echo [MOFENG-RDP] stopped. Data directory was NOT deleted.
goto :EOF
