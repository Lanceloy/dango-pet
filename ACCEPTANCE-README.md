# DangoPet v1.1.0 c build - acceptance notes

## Run
Double-click `1_run_test.bat` (installs deps first run), or:
```
npm install
npm start
```
Build EXE yourself with `2_build_exe.bat` or `npm run build` (output in dist/).

## What changed in c build
- Desktop cursor awareness no longer relies on forwarded mousemove through
  the click-through window. Main process polls the OS cursor position
  (adaptive 16/33/100/250ms, paused while hidden) and sends changes via IPC.
- Gaze radius 280 -> 420px, head tilt 1px -> 2px: reactions should be visible.
- NEW Follow Cursor mode (default OFF): right-click pet -> Follow Cursor,
  or Toolbox/Wardrobe -> Follow Cursor toggle. Pet walks to ~150px from the
  cursor and waits there; fast cursor moves make it trot. Quiet mode, drag,
  lift, nap, eating and open panels suppress following.
- Wardrobe has a "cursor self-check" line: click it to see poll state,
  interval, coordinates, gaze and follow status.

## Please verify on Windows
1. Cursor circles slowly around pet within ~10cm: pupils/head follow.
2. Cursor rests beside pet 2s: curious tilt; +2s: two small steps closer.
3. Cursor rushes at pet: side-hop dodge with dust.
4. Enable Follow Cursor: pet walks near cursor, stops ~150px away, does not
   cover the click point; move cursor across screen, pet trots after;
   turn it off, pet returns to autonomous wandering.
5. Dual monitor / mixed DPI: move cursor to other display and back, gaze
   recovers; pet stays on its display.
6. Task Manager: idle CPU near 0; nap CPU near 0; follow mode still low.
7. Regression: poke combo, long-press lift, drag-throw, quiet mode,
   volume-key switch default off, import a pet photo.

## d 版更新（2026-12-26 晚）
- 工具箱「检查更新」与托盘「检查热更新/重载」统一走主进程同一路径；模式标签以实际加载来源为准并实时刷新，不再卡在「本地离线」。
- 启动时核心脚本缺失会自动 cache-bust 重试一次，仍缺失才报错。
- 验收：本地测先把 shell-config.json 的 remoteUrl 改为空字符串，重启后点工具箱检查更新看标签；云端用户需同步发布 web/ 后热更新才拿到修复（main.js/preload.js 壳层改动需重新打包 EXE 才对已安装用户生效）。
