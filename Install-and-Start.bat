@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1 || goto missing
where npm.cmd >nul 2>&1 || goto missing
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22||major===22&&minor>=12?0:1)" || goto missing
rem Install again when an update changed the dependency list.
if not exist "node_modules\vite\bin\vite.js" goto install
fc /b package-lock.json "node_modules\.humanoit-lock.json" >nul 2>&1 && goto ready
:install
echo Installing dependencies from package-lock.json. Internet access is required.
call npm.cmd ci --no-audit --no-fund
if errorlevel 1 goto failed
copy /y package-lock.json "node_modules\.humanoit-lock.json" >nul
:ready
call "%~dp0humanoit.bat"
exit /b %errorlevel%
:missing
echo Install Node.js 24 LTS with npm from https://nodejs.org/ and run this file again.
:failed
pause
exit /b 1
