@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
title TerryPet 局域网宠物游乐场服务器

cd /d "%~dp0"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=3000"

set "NODE_BIN="
for /f "delims=" %%I in ('where node 2^>nul') do (
  if not defined NODE_BIN set "NODE_BIN=%%I"
)
if not defined NODE_BIN if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_BIN if exist "%LOCALAPPDATA%\Programs\ORICO AI\resources\cli\node.exe" set "NODE_BIN=%LOCALAPPDATA%\Programs\ORICO AI\resources\cli\node.exe"

if not defined NODE_BIN (
  echo [错误] 未找到 Node.js，请先安装 Node.js (v18+) 后重试。
  echo 下载地址: https://nodejs.org/
  pause
  exit /b 1
)

echo ==================================================
echo   TerryPet 局域网宠物游乐场
echo   端口: %PORT%  (按 Ctrl+C 停止服务器)
echo ==================================================
echo.

REM 延迟 1 秒自动在默认浏览器打开本机游乐场
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:%PORT%"

"%NODE_BIN%" "server\lan-server.mjs"
if errorlevel 1 (
  echo.
  echo [提示] 服务器异常退出，请检查端口 %PORT% 是否被占用。
  pause
)
endlocal
