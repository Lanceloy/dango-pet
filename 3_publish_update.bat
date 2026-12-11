@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   DangoPet 云端热更新一键上线工具
echo ==================================================
echo.

if not exist ".git" (
  echo [错误] 当前目录不是 Git 仓库，请把本脚本放在 dango-pet 根目录运行！
  pause
  exit /b 1
)

if not exist "web" (
  echo [错误] 未找到 web 文件夹，请确认脚本位置在 dango-pet 根目录！
  pause
  exit /b 1
)

echo [当前改动文件]
git status -s
echo.

set "HAS_CHANGES="
for /f "delims=" %%i in ('git status --porcelain') do set "HAS_CHANGES=1"

if not defined HAS_CHANGES (
  echo 没有检测到新的文件改动。
  set /p force_pub=是否强制刷新线上版本号重新触发热更新？(输入 Y 确认，直接回车取消): 
  if /i not "!force_pub!"=="Y" (
    echo 已取消发布。
    pause
    exit /b 0
  )
)

set /p msg=输入本次更新说明（会展示给桌宠用户，直接回车使用默认说明）: 
if "!msg!"=="" set "msg=日常体验优化与细节更新"

echo.
echo [1/3] 正在自动写入 web\version.json 新版本号...
set "DANGO_UPDATE_NOTE=!msg!"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ver = Get-Date -Format 'yyyyMMdd-HHmmss';" ^
  "$note = $env:DANGO_UPDATE_NOTE;" ^
  "$obj = [ordered]@{ version = $ver; note = $note; updatedAt = (Get-Date -Format 'o') };" ^
  "$json = ($obj | ConvertTo-Json -Compress);" ^
  "[System.IO.File]::WriteAllText((Join-Path (Get-Location) 'web\version.json'), $json + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false));" ^
  "Write-Host ('  -> 已生成版本号: ' + $ver)"

if errorlevel 1 (
  echo [错误] 写入 web\version.json 失败！
  pause
  exit /b 1
)

echo.
echo [2/3] 正在提交改动到 Git...
git add .
git commit -m "hot-update: !msg!"
if errorlevel 1 (
  echo [错误] git commit 失败，请检查上面的提示信息。
  pause
  exit /b 1
)

echo.
echo [3/3] 正在推送到云端（Cloudflare 将自动部署）...
git push
if errorlevel 1 (
  echo [错误] git push 失败，请检查网络连接或仓库权限。
  pause
  exit /b 1
)

echo.
echo ==================================================
echo   发布成功！Cloudflare 将在 20~30 秒内完成上线
echo   已打开的桌宠将在后台自动检测并同步到最新版！
echo ==================================================
pause
