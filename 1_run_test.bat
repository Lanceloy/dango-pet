@echo off
chcp 65001 >nul
title Dango Pet - Test Run
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [Error] 未检测到 Node.js，请先前往 https://nodejs.org/ 安装 LTS 版本。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/2] 首次运行，正在安装 Electron 依赖...
  call npm install
  if errorlevel 1 (
    echo [Error] 依赖安装失败，请检查网络。
    pause
    exit /b 1
  )
)

echo [2/2] 正在启动像素桌宠...
call npm start
