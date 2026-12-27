@echo off
setlocal
cd /d "%~dp0"
where pwsh >nul 2>nul && (set "PS=pwsh") || (set "PS=powershell")
%PS% -NoProfile -ExecutionPolicy Bypass -File "%~dp0build.ps1" %*
set "CODE=%ERRORLEVEL%"
if not "%CODE%"=="0" echo Build failed with code %CODE%.
pause
exit /b %CODE%
