# 🤠 像素桌宠 · 团子（v1.0 薄壳热更新 + 模块化架构）

专为**长期换形象、加新动作、扩展小工具、以及发给朋友长期使用**设计的 Electron 透明置顶桌宠架构。

## 核心亮点
1. **壳端分离（云端热更新 + 断网本地兜底）**：把 `web/` 托管到 Cloudflare Pages 或 GitHub Pages 后，朋友只需下载一次 `.exe`。以后你改形象、加新宠物或新工具，推送前端代码即可，朋友重启或点「检查更新」秒同步。
2. **统一本地 JSON 存档**：Electron 外壳将数据统一写入系统 `AppData` 下的 `pet-data.json`，在线热更模式与断网本地模式数据完全互通、永不丢失。
3. **双渲染模式角色系统**：内置两位可随时切换的宠物——
   - **牛仔小熊猫 · 团子**（代码像素绘制，支持在「🎨 换装」里开关西部墨镜、丹宁蓝围巾、节日红白帽，并支持掀帽敬礼 & 西部摇摆舞）。
   - **小橘猫 · 橘子**（真实 **PNG 精灵图 Sprite Sheet** 驱动，可直接作为你后续自制/AI生成角色图的模板）。
4. **插件化工具箱**：番茄专注钟（带系统原生弹窗提醒）、喝水打卡、待办清单、换装与缩放（75% ~ 150%）。
5. **已修复 Windows 打包权限报错**：`package.json` 已开启 `"signAndEditExecutable": false`，无需管理员权限即可直接双击打包 `.exe`。

---

## 快速上手

### 第一步：本地试跑
- 双击 `web/index.html` 可直接在浏览器里秒级预览前端效果。
- 双击 `1_run_test.bat` 可在真实 Windows 桌面上以全透明置顶模式运行。

### 第二步：开启云端热更新（发给朋友前强烈建议做一次！）
1. 将本项目推送到 GitHub 仓库。
2. **选择托管平台（二选一）**：
   - **Cloudflare Pages（推荐，国内直连稳定）**：关联你的 GitHub 仓库，Build command 留空，**Build output directory** 填 `web`，部署后会拿到一个 `https://xxx.pages.dev/` 网址。
   - **GitHub Pages**：在仓库 `Settings -> Pages -> Source` 选择 **GitHub Actions**，项目自带的 `.github/workflows/deploy-pages.yml` 会自动发布 `web/` 目录。
3. 打开根目录的 **`shell-config.json`**，把线上网址填进 `"remoteUrl"`：
   ```json
   {
     "shellVersion": "1.0.0",
     "remoteUrl": "https://你的桌宠网址.pages.dev/",
     "fallbackToLocal": true
   }
   ```
4. 双击 **`2_build_exe.bat`** 打出正式版 `dist/DangoPet_v1.0.0.exe`，把这个文件发给朋友即可！

> **之后更新**：只要改 `web/` 里面的内容并 `git push`，**完全不用重新打包 `.exe`**！朋友重新打开桌宠，或者右键托盘点 **「检查热更新 / 重载」** 就会立刻变成最新版。

---

## 扩展指南

### 1. 如何添加一个新的 PNG 精灵图角色？
1. 在 `web/characters/` 下新建文件夹（例如 `my-fox/`），放入你的精灵图 `sheet.png`（透明背景，每行对应一个动作，如第 0 行待机、第 1 行走路、第 2 行开心、第 3 行拖拽、第 4 行睡觉）。
2. 复制 `web/characters/pixel-cat/character.js` 到 `web/characters/my-fox/character.js`，修改 `id`、`name`、`sheetUrl`、`frameWidth`、`frameHeight` 和台词。
3. 在 `web/index.html` 的 `<!-- Characters -->` 注释下加一行：
   ```html
   <script src="characters/my-fox/character.js"></script>
   ```
4. 刷新后，「🎨 换装」面板里就会自动多出你的新角色！

### 2. 如何添加一个新的实用小工具插件？
1. 在 `web/tools/` 下新建一个 JS 文件（参考 `water.js` 或 `todo.js`），调用 `window.PetApp.tools.register({ id, tabLabel, order, mount(container, api) { ... } })`。
2. 在 `web/index.html` 的 `<!-- Tool Plugins -->` 下引入该脚本，工具箱顶部就会自动生成新标签页，并可直接调用 `api.say()`、`api.notify()`、`api.storage` 和 `api.triggerAction()` 与宠物联动。
