@echo off
setlocal
cd /d "%~dp0"
if not exist "node_modules\.bin\electron.cmd" (
  echo Run Setup-Windows.cmd first.
  pause
  exit /b 1
)
if not defined LOCALAPPDATA (
  echo Unable to locate a separate preview folder. No profile opened.
  pause
  exit /b 1
)
set "HR_HOME=%LOCALAPPDATA%\LIMINAL-OS-HR-Preview"
set "LIMINAL_2D_PROFILE=%HR_HOME%\colony"
echo Opening the private HR preview. Its worlds stay in "%LIMINAL_2D_PROFILE%".
call node_modules\.bin\electron.cmd --user-data-dir="%HR_HOME%\desktop" .
if errorlevel 1 (
  echo Could not start the HR preview.
  pause
  exit /b 1
)
