@echo off
setlocal
pushd "%~dp0" || exit /b 1
node scripts/build.mjs
if errorlevel 1 goto failed
node scripts/debug-server.mjs
if errorlevel 1 goto failed
popd
exit /b 0

:failed
echo Failed to start TerryPet debug server.
popd
pause
exit /b 1
