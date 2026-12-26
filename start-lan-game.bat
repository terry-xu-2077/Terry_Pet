@echo off
setlocal EnableExtensions
title TerryPet 局域网宠物游乐场服务器

cd /d "%~dp0"

set "PORT=%~1"
if "%PORT%"=="" set "PORT=3000"

if not exist "server\lan-server.mjs" (
  echo [错误] 未找到 server\lan-server.mjs，请在项目根目录运行本脚本。
  pause
  exit /b 1
)

set "NODE_BIN="
for /f "delims=" %%I in ('where node 2^>nul') do (
  if not defined NODE_BIN set "NODE_BIN=%%I"
)
if not defined NODE_BIN if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_BIN if exist "%LOCALAPPDATA%\Programs\ORICO AI\resources\cli\node.exe" set "NODE_BIN=%LOCALAPPDATA%\Programs\ORICO AI\resources\cli\node.exe"

if not defined NODE_BIN (
  echo [错误] 未找到 Node.js，请先安装 Node.js ^(v22+^) 后重试。
  echo 下载地址: https://nodejs.org/
  pause
  exit /b 1
)

echo ==================================================
echo   TerryPet 局域网宠物游乐场
echo   端口: %PORT%  ^(按 Ctrl+C 停止服务器^)
echo ==================================================
echo.

REM 约 2 秒后自动用默认浏览器打开本机游乐场页面
start "" /b cmd /c "ping -n 3 127.0.0.1 >nul & start http://localhost:%PORT%"

REM 切到 UTF-8 代码页，保证 Node 输出的中文与图标正常显示
chcp 65001 >nul
"%NODE_BIN%" "server\lan-server.mjs"
if not errorlevel 1 goto :server_done

chcp 936 >nul
echo.
echo [提示] 服务器异常退出，请检查端口 %PORT% 是否被占用。
pause

:server_done
endlocal
