@echo off
title Dango Pet - Build Portable EXE
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [Error] Node.js not found. Install the LTS version from https://nodejs.org/ first.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [Error] npm not found. Reinstall Node.js LTS.
  pause
  exit /b 1
)

if not exist "node_modules\electron-builder" (
  echo [1/2] Installing or repairing build dependencies...
  if exist "package-lock.json" (
    call npm ci
  ) else (
    call npm install
  )
  if errorlevel 1 (
    echo [Error] Dependency install failed. Check network or delete node_modules and retry.
    pause
    exit /b 1
  )
)

echo [2/2] Building portable .exe (winCodeSign skipped, no admin needed)...
call npm run build
if errorlevel 1 (
  echo [Error] Build failed. See errors above.
  pause
  exit /b 1
)

echo.
echo ==========================================
echo  Build succeeded. EXE is in the dist folder.
echo ==========================================
if exist "dist" explorer "dist"
pause
