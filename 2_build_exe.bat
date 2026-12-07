@echo off
chcp 65001 >nul
title Dango Pet - Build Portable EXE
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [Error] 未检测到 Node.js，请先前往 https://nodejs.org/ 安装 LTS 版本。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] 正在安装依赖...
  call npm install
  if errorlevel 1 (
    echo [Error] 依赖安装失败，请检查网络。
    pause
    exit /b 1
  )
)

echo [2/2] 正在打包免安装绿色版 .exe（已跳过 winCodeSign，无需管理员权限）...
call npm run build
if errorlevel 1 (
  echo [Error] 打包失败，请查看上方报错信息。
  pause
  exit /b 1
)

echo.
echo ==========================================
echo  打包成功！EXE 位于 dist 文件夹内
echo ==========================================
if exist "dist" explorer "dist"
pause
