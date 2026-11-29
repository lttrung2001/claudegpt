@echo off
setlocal
if /I "%~1"=="--logout" (
  node "%~dp0main.mjs" --logout
  exit /b
)
if not "%~1"=="" (
  if not exist "%~1\NUL" (
    echo Folder not found: %~1
    exit /b 1
  )
  cd /d "%~1" || exit /b 1
)
node "%~dp0main.mjs" --claude
exit /b %errorlevel%
