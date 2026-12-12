@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\electron.cmd" (
  echo Run Setup-Windows.cmd first.
  pause
  exit /b 1
)
call npm.cmd start
if errorlevel 1 pause
