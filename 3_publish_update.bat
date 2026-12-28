@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

echo ==================================================
echo   DangoPet publish tool (full commit + hot-update refresh)
echo ==================================================
echo.
echo [Important] This script does a FULL commit: shell main.js/preload.js, package.json,
echo        workflows, tests/, web/ and all other changes together, not only web/.
echo        Shell changes reach users only after a tag triggers CI to build a new EXE;
echo        web/ changes ship via the single hot-update channel (Workers URL in shell-config.json).
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo [Error] Git not found. Install Git and add it to PATH.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [Error] Node.js not found. Cannot run tests or build the release manifest.
  pause
  exit /b 1
)

where powershell >nul 2>nul
if errorlevel 1 (
  echo [Error] PowerShell not found. Cannot generate version files.
  pause
  exit /b 1
)

if not exist ".git" (
  echo [Error] Not a Git repository. Run this script from the dango-pet root.
  pause
  exit /b 1
)

for /f "delims=" %%b in ('git branch --show-current') do set "CUR_BRANCH=%%b"
echo [Current branch] !CUR_BRANCH!
echo [All changes]
git status -s
echo.

set "HAS_CHANGES="
for /f "delims=" %%i in ('git status --porcelain') do set "HAS_CHANGES=1"

if not defined HAS_CHANGES (
  echo No new file changes detected in the working tree.
  set /p force_pub=Force-refresh the online version to retrigger hot update? (Y to confirm, Enter to cancel):
  if /i not "!force_pub!"=="Y" (
    echo Publish cancelled.
    pause
    exit /b 0
  )
)

echo [1/6] Running unit tests (release gate)...
node --test tests/*.test.js
if errorlevel 1 (
  echo [Error] Tests failed. Publish aborted. Fix failing cases first.
  pause
  exit /b 1
)

echo [2/6] Checking all JS syntax...
node --check main.js || goto :syntax_fail
node --check preload.js || goto :syntax_fail
for /r web %%f in (*.js) do (
  node --check "%%f" || goto :syntax_fail
)
goto :syntax_ok
:syntax_fail
echo [Error] JS syntax check failed. Publish aborted.
pause
exit /b 1
:syntax_ok

set /p msg=Enter update note (shown to users, Enter for default):
if "!msg!"=="" set "msg=Experience and detail improvements"

echo.
echo [3/6] Refreshing web version timestamp (version.json + index.html meta + script ?v=)...
set "DANGO_UPDATE_NOTE=!msg!"
set "COMMIT_MSG_FILE=%TEMP%\dango_commit_msg_%RANDOM%.txt"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ver = Get-Date -Format 'yyyyMMdd-HHmmss';" ^
  "$note = $env:DANGO_UPDATE_NOTE;" ^
  "$idxPath = Join-Path (Get-Location) 'web\index.html';" ^
  "$utf8NoBom = [System.Text.UTF8Encoding]::new($false);" ^
  "if (Test-Path $idxPath) {" ^
  "  $html = [System.IO.File]::ReadAllText($idxPath, $utf8NoBom);" ^
  "  $html = [regex]::Replace($html, '<meta\s+name=\"app-version\"\s+content=\"[^\"]*\"\s*/?>', '<meta name=\"app-version\" content=\"' + $ver + '\" />');" ^
  "  $html = [regex]::Replace($html, '\?v=\d{8}-\d{6}', '?v=' + $ver);" ^
  "  [System.IO.File]::WriteAllText($idxPath, $html, $utf8NoBom);" ^
  "}" ^
  "$verPath = Join-Path (Get-Location) 'web\version.json';" ^
  "$obj = [ordered]@{ version = $ver; note = $note; updatedAt = (Get-Date -Format 'o'); minShellVersion = '1.0.1' };" ^
  "$json = ($obj | ConvertTo-Json -Compress);" ^
  "[System.IO.File]::WriteAllText($verPath, $json + [Environment]::NewLine, $utf8NoBom);" ^
  "[System.IO.File]::WriteAllText($env:COMMIT_MSG_FILE, 'release: ' + $note + [Environment]::NewLine, $utf8NoBom);" ^
  "Write-Host ('  -> Generated version: ' + $ver)"

if errorlevel 1 (
  echo [Error] Failed to write version files.
  if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
  pause
  exit /b 1
)

echo [4/6] Generating release manifest (per-file SHA-256 into version.json)...
node scripts\release-manifest.mjs --root web
if errorlevel 1 (
  echo [Error] Release manifest generation failed.
  if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
  pause
  exit /b 1
)
node scripts\release-manifest.mjs --root web --check
if errorlevel 1 (
  echo [Error] Release manifest self-check failed.
  if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
  pause
  exit /b 1
)

rem R83 staged signing: sign when a key is provided via environment
rem (DANGO_SIGNING_KEY_PEM secret or DANGO_SIGNING_KEY_FILE outside the
rem repo). If shell-config already requires signed manifests, an
rem unsigned publish would pin every enforcing EXE to its local
rem bundle, so abort instead. Otherwise unsigned publish needs an
rem explicit acknowledgement (or DANGO_ALLOW_UNSIGNED=1).
set "SIGN_DONE="
if defined DANGO_SIGNING_KEY_FILE (
  node scripts\sign-manifest.mjs --root web --key-file "!DANGO_SIGNING_KEY_FILE!"
  if errorlevel 1 goto :sign_fail
  set "SIGN_DONE=1"
) else if defined DANGO_SIGNING_KEY_PEM (
  node scripts\sign-manifest.mjs --root web
  if errorlevel 1 goto :sign_fail
  set "SIGN_DONE=1"
)
if defined SIGN_DONE (
  if defined DANGO_SIGNING_PUBLIC_KEY_FILE (
    node scripts\sign-manifest.mjs --root web --verify --public-key-file "!DANGO_SIGNING_PUBLIC_KEY_FILE!"
    if errorlevel 1 goto :sign_fail
  )
  echo [Signing] Manifest signed.
) else (
  findstr /C:"\"requireSignedManifest\": true" shell-config.json >nul 2>&1
  if not errorlevel 1 (
    echo [Error] shell-config requires signed manifests but no signing key is set.
    echo         Set DANGO_SIGNING_KEY_PEM or DANGO_SIGNING_KEY_FILE, then re-run.
    if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
    pause
    exit /b 1
  )
  echo [Warning] Publishing UNSIGNED manifest ^(signing not yet enforced^).
  if not "!DANGO_ALLOW_UNSIGNED!"=="1" (
    set /p unsigned_ok=Type Y to publish unsigned, anything else cancels:
    if /i not "!unsigned_ok!"=="Y" (
      echo Publish cancelled.
      if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
      pause
      exit /b 0
    )
  )
)
goto :sign_ok
:sign_fail
echo [Error] Manifest signing/verification failed. Publish aborted.
if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
pause
exit /b 1
:sign_ok

echo.
echo [5/6] Staging everything (git add -A) and previewing changes...
git add -A
if errorlevel 1 (
  echo [Error] git add -A failed.
  if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
  pause
  exit /b 1
)

echo.
echo [Files to commit (branch: !CUR_BRANCH!)]
git diff --cached --stat
echo.
set /p confirm_pub=Commit all changes above and push? (Y to confirm, any other key cancels):
if /i not "!confirm_pub!"=="Y" (
  git reset HEAD >nul 2>&1
  if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
  echo Publish cancelled (unstaged, local files kept).
  pause
  exit /b 0
)

echo.
echo [6/6] Committing and pushing...
git commit -F "!COMMIT_MSG_FILE!"
set "COMMIT_ERR=%ERRORLEVEL%"
if exist "!COMMIT_MSG_FILE!" del /q "!COMMIT_MSG_FILE!" >nul 2>&1
if not "!COMMIT_ERR!"=="0" (
  echo [Error] git commit failed. See messages above.
  pause
  exit /b 1
)

git push
if errorlevel 1 (
  echo [Error] git push failed. Check network or repo permissions.
  pause
  exit /b 1
)

echo.
echo [Optional] Shell release tag: entering a tag (e.g. v1.2.0) triggers CI to build EXE and publish
echo        a GitHub Release with SHA256. Press Enter to skip for web-only hot update.
set /p tag_name=Enter tag name (Enter to skip):
if not "!tag_name!"=="" (
  git tag "!tag_name!"
  if errorlevel 1 (
    echo [Error] git tag failed (tag may already exist).
    pause
    exit /b 1
  )
  git push origin "!tag_name!"
  if errorlevel 1 (
    echo [Error] Tag push failed.
    pause
    exit /b 1
  )
  echo Tag !tag_name! pushed. CI will build EXE and publish the Release.
)

echo.
echo ==================================================
echo   Pushed to remote branch !CUR_BRANCH! (full commit)
echo   Hot update: confirm the Workers channel deployed this web/ (see README manual check),
echo   and check the online version.json is updated.
echo ==================================================
pause
