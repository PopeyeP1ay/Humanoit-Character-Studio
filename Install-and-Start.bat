@echo off
setlocal
node "%~dp0install.cjs"
if errorlevel 1 (
  pause
  exit /b 1
)
call "D:\humanoit-main\humanoit.bat"
