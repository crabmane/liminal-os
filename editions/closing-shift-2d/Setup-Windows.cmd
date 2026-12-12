@echo off
setlocal
cd /d "%~dp0"
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 first, then reopen this setup file.
  pause
  exit /b 1
)
call npm.cmd ci
if errorlevel 1 (
  echo Setup failed. Check your internet connection and see README.md.
  pause
  exit /b 1
)
node node_modules\electron\install.js
if errorlevel 1 (
  echo The pinned Electron runtime could not be downloaded or verified.
  pause
  exit /b 1
)
call npm.cmd test
if errorlevel 1 (
  echo Tests failed. See the messages above.
  pause
  exit /b 1
)
echo Setup complete. Double-click Start-Closing-Shift.cmd.
pause
