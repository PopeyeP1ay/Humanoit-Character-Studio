@echo off
setlocal
title Humanoit Editor and Companion
pushd "%~dp0" || goto missing
where node.exe >nul 2>&1 || goto missing
if not exist "scripts\start-humanoit.mjs" goto missing
if not defined HUMANOIT_HOME if exist "D:\HumanoitData\PrivateAssets\Companion\" set "HUMANOIT_HOME=D:\HumanoitData"
if not defined HUMANOIT_HOME if exist "%CD%\HumanoitData\PrivateAssets\Companion\" set "HUMANOIT_HOME=%CD%\HumanoitData"
node.exe "scripts\start-humanoit.mjs"
set "result=%errorlevel%"
popd
if not "%result%"=="0" pause
exit /b %result%
:missing
echo Check the Humanoit installation and Node.js on PATH.
pause
exit /b 1
