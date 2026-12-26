# 🤠 DangoPet 团子 · 轻量像素桌面宠物
<img width="207" height="183" alt="屏幕截图 2026-12-09 224109" src="https://github.com/user-attachments/assets/cfe3891b-d6fb-42eb-adf6-43c7bb56a314" />

![GitHub Downloads](https://img.shields.io/github/downloads/Lanceloy/dango-pet/total)

一款轻量、极简、支持**云端热更新**与**零代码自定义角色导入**的 Windows 像素风桌面宠物与效率陪伴工具，由独立开发者 **Lance（Lanceloy / Lancito_Marco）** 原创设计与开发。

> ⚡ **爱发电官方主页（创作者认证 & 支持开发）**：https://afdian.com/a/lanceloy
> 本项目已正式入驻爱发电，欢迎前往支持持续更新，或在商品页获取 Pro 永久激活码。

---

## ✨ 核心特性

### 1. 原创像素角色 & 双渲染引擎
内置两位 100% 原创桌面伙伴，可在右上角 **「工具箱 → 🎨 换装」** 中带头像缩略图一键切换：
* **牛仔小熊猫 · 团子**：纯代码像素绘制，支持自由开关西部墨镜、丹宁蓝围巾、节日红白帽，拥有掀帽敬礼、西部摇摆舞等互动动作。
* **小橘猫 · 橘子**：基于 PNG 精灵图（Sprite Sheet）驱动，支持多状态流畅切换。

### 2. 零代码自定义角色导入器（`➕ 导入`）
无需写任何代码，拖入你喜欢的 OC、自家宠物照片或网格精灵图即可上桌：
* **单图 & 精灵图双支持**：支持 `1×1` 单张贴纸（自动附加走路弹跳、待机呼吸、拖拽摇晃动效）与多行多列精灵图。
* **实用内置工具**：支持动画实时预览、**一键边缘去白底**、行走默认朝向校准（左/右）以及待机/走路/开心/拖拽/睡觉各状态行号自由绑定。
* **自定义台词 & 角色包分享**：支持填写角色名与随机闲聊台词，并支持 `.dangochar.json` 格式角色包一键导入/导出。

### 3. 轻量效率工具箱 & 桌面友好体验
* **随身小工具**：内置番茄专注钟（带系统弹窗提醒与专注陪伴模式）、每日喝水打卡、轻待办清单与 75%–150% 缩放调节。
* **不打扰的桌面细节**：支持智能鼠标穿透、柔和椭圆形脚底阴影（可开关）、**「🤫 安静勿扰模式」**（原地安静陪伴、不乱跑不主动弹窗），以及标题栏内置 **`?` 快捷玩法指南**。

### 4. 薄壳热更新 + 本地离线兜底
* **免重复安装**：采用 Electron 透明置顶薄壳 + 云端静态前端架构，**唯一热更新通道**是 `shell-config.json` 中 `remoteUrl` 指向的 Cloudflare Workers 地址（GitHub Pages 仅为手动备用镜像，桌面壳不会拉取它）。日常新增原创形象或小工具时，重启软件或右键系统托盘点击 **「检查热更新 / 重载」** 即可自动同步。
* **断网可用 & 存档互通**：无网络时自动回退至本地内置前端；待办、喝水记录、自定义角色与偏好设置均持久化保存于系统 `AppData` 下的 `pet-data.json`，在线与离线模式数据完全互通。

---

## 🎮 快捷玩法

| 操作 | 互动效果 |
| :--- | :--- |
| **单击宠物** | 打招呼与随机台词互动 |
| **头顶来回搓** | 摸头互动，冒出像素小爱心 |
| **左键拖拽抛起** | 体验物理重力与 Q 弹落地 |
| **右键宠物** | 投喂苹果/竹笋、触发角色专属动作、打盹或开关安静勿扰 |
| **右上角「工具箱」** | 番茄钟、喝水打卡、待办清单、换装与自定义导入 |
| **系统托盘右键** | 切换置顶、缩放比例、开机自启、重置位置与检查热更新 |

---

## 🆓 免费版与 👑 Pro 版说明

* **免费版**：完整开放牛仔小熊猫「团子」、小橘猫「橘子」、全部效率小工具（番茄钟/喝水/待办/安静模式），以及 **1 个**自定义角色导入体验位。
* **Pro 版（一次性买断，支持绑定 2 台电脑，离线可用）**：
  * 解锁**无限量**自定义角色导入
  * 解锁一键导出 `.dangochar.json` 角色包分享给朋友
  * 持续同步后续新增的 Pro 专属原创皮肤与桌面插件

> 前往我的爱发电主页支持项目或获取 Pro 激活码：https://afdian.com/a/lanceloy

---

## 📦 下载与运行

### 普通用户
前往本仓库右侧的 **[Releases](https://github.com/Lanceloy/dango-pet/releases)** 页面下载最新版 `DangoPet_v1.1.0.exe`（同目录附 `DangoPet_v1.1.0.exe.sha256` 校验和，下载后请核对：PowerShell `Get-FileHash .\DangoPet_v1.1.0.exe` 与 .sha256 文件内容一致再运行），双击即可免安装直接运行。  
*(注：个人独立软件未购买商业签名证书，若首次打开出现 Windows Defender 提示，请先核对发布页文件来源与版本号后再选择「更多信息 → 仍要运行」。)*

### 开发者本地调试与打包
1. **浏览器快速预览前端**：直接双击 `web/index.html` 即可秒级预览界面与动画。
2. **Electron 桌面测试**：安装依赖（`npm ci`）后，双击 `1_run_test.bat` 在 Windows 桌面以透明置顶模式运行。
3. **配置云端热更新**：将 `web/` 目录部署至 Cloudflare Workers / Pages 或 GitHub Pages 后，在根目录 `shell-config.json` 中填入线上 HTTPS 地址（末尾需保留 `/`）：
   ```json
   {
     "shellVersion": "1.1.0",
     "remoteUrl": "https://你的桌宠线上网址/",
     "fallbackToLocal": true,
     "remoteTimeoutMs": 6000
   }
   ```

---

## 🔒 网络与隐私说明

* **启动远程加载（云端热更新）**：桌面端启动时会优先通过 HTTPS 请求 `shell-config.json` 中配置的 `remoteUrl` 静态前端及 `version.json`；若网络不可用或超时，则自动回退加载安装包内置的 `web/` 本地前端。如需纯离线运行，可将 `shell-config.json` 中的 `remoteUrl` 置空。
* **Pro 激活与复检上报字段**：仅当你主动输入激活码或已激活 Pro 时，客户端会向授权服务通过 HTTPS 发送激活码 / 授权凭证 `token` 及本地随机生成的设备标识 `deviceId`（`DP-XXXX-XXXX-XXXX`），不采集系统用户名、硬件序列号或任何其他个人数据。
* **本地存档与凭证位置**：
  * **Windows 桌面版**：所有设置、待办、喝水记录、自定义角色图片及 Pro 凭证保存在 `%APPDATA%\dango-desktop-pet\pet-data.json`（若检测到损坏会自动生成 `pet-data.json.corrupt.<时间戳>` 备份）。
  * **浏览器预览版**：保存在当前来源的 `localStorage` 键 `dango_pet_unified_store_v1`。
* **删除本地数据**：完全退出桌宠后删除上述 `pet-data.json`（或在浏览器清除对应 `localStorage` 键）即可清空全部本地存档与授权信息。

---

## 🚀 发布流程（维护者）

1. **全量提交**：运行 `3_publish_update.bat`——它会先跑全部单元测试 + JS 语法检查（门禁），刷新 web 版本时间戳（`web/version.json` + `index.html` meta + 全部子脚本 `?v=` 保持一致），生成逐文件 SHA-256 发布清单写入 `version.json`，然后 `git add -A` **全量提交**（壳层、workflows、tests 一起，不再只提交 `web/`）并推送。
2. **壳层发版打 tag**：脚本最后可输入 tag（如 `v1.1.0`），推送 tag 触发 CI（`.github/workflows/build-exe.yml`）：跑测试与全量语法检查 → 构建 EXE → 生成 `*.exe.sha256` → 发布 GitHub Release（EXE + 校验和）。纯 web 热更新不打 tag。
3. **确认热更新通道已部署**：推送后人工核实 Workers 通道（见下），并打开线上 `version.json` 确认版本号已更新。客户端轮询比对版本号自动升级；`version.json` 的 `minShellVersion` 高于运行中壳版本时，客户端不会热更进新包，而是提示下载新版 EXE，壳层加载时也会拦截并回退本地包。

### 唯一热更新通道与人工核实（P0-3，未自动核实）

- 桌面壳只拉 `shell-config.json` 的 `remoteUrl`（当前为 Cloudflare Workers）。仓库内的 GitHub Pages workflow 已改为**手动触发的备用镜像**，不再随 push 自动部署，避免双通道漂移。
- ⚠️ **Workers 的实际部署来源无法从仓库内证实**（无 Cloudflare 凭据）：发版后请人工到 Cloudflare 控制台核实——① 该 Worker 的路由/自定义域确实指向 `remoteUrl`；② 最近一次部署的时间与来源（Git 集成 / wrangler 手动上传）与本次提交一致；③ 线上 `version.json`、`index.html` 与仓库本次版本一致。若 Workers 是手动上传部署，每次发版需同步上传 `web/`（排除 `characters/reborn/`、`characters/lilith/`，并包含生成的 `version.json` 清单）。
- 改 `remoteUrl` 必须**重新打包 EXE** 才会对已安装用户生效。

### 自用角色与发布包区分（P0-5）

- `web/characters/reborn/`（第三方 IP 形象）与 `web/characters/lilith/`（权利来源未核实）是**自用资产**：源码保留、本地运行可用（莉莉丝由 `app.js` 可选加载，缺失不报错），但**发布包与部署必须排除**——`package.json` 的 `build.files` 已加 `!web/characters/reborn/**`、`!web/characters/lilith/**`，Pages 镜像 workflow 暂存时删除两目录，发布清单脚本也不收录它们。CI 构建前会断言排除配置存在。
- 验证排除是否生效：解包 EXE（或查 electron-builder 的 `app.asar` 文件列表）确认无 `web/characters/reborn/`、`web/characters/lilith/`；部署后访问线上 `characters/reborn/sheet.png` 应 404。

### 校验和与代码签名（P1-9）

- CI 为每个 EXE 生成同名 `.sha256` 并随 Release 发布；用户可用 `Get-FileHash` / `sha256sum -c` 核对下载完整性。
- EXE 目前**未做代码签名**（`signAndEditExecutable: false`），SmartScreen 可能拦截。排期：购买 OV/EV 代码签名证书后，在 CI 中以 secrets 注入证书并开启签名，再移除本说明；在此之前不要声称已签名。

### Electron 版本（P1-10）

- 壳已从 Electron 33 升至 **45.8.2**（electron-builder 26.18.0），Linux 环境验证：依赖安装、二进制运行、应用启动与远程失败回退本地均正常。Windows 实机（透明窗/穿透/托盘/媒体键）仍需按验收清单冒烟后再发版。Electron 只支持最近三个大版本，建议每 2–3 个大版本跟进一次并跑全量测试。

---

## 🔐 签名接入待办（服务端/发布侧，客户端骨架已就绪）

以下两项是收费/公开热更新前的信任根，**目前未闭合**：客户端已留好验签骨架与开关，服务端/发布侧接入后翻开关即强制。

### Pro 授权签名（P0-6）

现状缓解（已上线）：`isPro()` 持续强制 14 天离线宽限（长开不重启也会过期）、静默复检对服务端持续 5xx/畸形响应计数并扣留 Pro、6 小时周期复检、伪造 `isPro` 无 token 启动清除。残余风险：无签名 token 仍可三字段伪造 + 屏蔽授权域名续命——**收费发布前必须完成下面接入**。

服务端（license Worker）接入步骤：
1. 生成 Ed25519 密钥对，私钥只存 Worker secret，公钥 JWK 交给客户端。
2. `/api/activate` 与 `/api/verify` 成功时签发 token：`base64url(header).base64url(payload).base64url(signature)`，header 如 `{"alg":"EdDSA","typ":"DANGO"}`，payload 含 `deviceId`、`iat`、`expiresAt`、`keyMask`；签名对象为 `header.payload` 的 ASCII 字节。
3. 客户端把公钥 JWK 填入 `web/engine/license.js` 的 `CONFIG.signedTokenPublicKeyJwk`，并将 `requireSignedToken` 改为 `true` 后热更新。届时无签名/签名无效/设备不符/过期 token 一律不授 Pro（激活、启动恢复、静默复检三处都验）。
4. 过渡期：先双发（旧 token 仍可复检换新签 token）一个宽限周期，再翻开关，避免存量正版用户被锁。

### 热更新签名（P0-7）

现状缓解（已上线）：CSP `connect-src` 收窄到授权域名 + 更新通道；壳加载远程包前校验 `version.json` 清单中的 `indexSha256` 与逐文件 SHA-256（发布脚本/CI 生成），不一致回退本地包；`minShellVersion` 拦截过旧壳。残余风险：清单与文件同源，属防事故完整性而非信任根；预检 fetch 与 `loadURL` 两次请求存在 TOCTOU。**公开发布前应完成签名清单**，过渡期请确保 Cloudflare 账号强 2FA、发布 token 最小权限。

发布侧接入步骤：
1. 生成 Ed25519 密钥对，私钥只存发布环境 secret；公钥 PEM 填入 `shell-config.json` 的 `updatePublicKeyPem`（需重打包 EXE 下发）。
2. 发布脚本生成清单后，对规范化载荷 `JSON.stringify({version, files: 按路径排序的哈希表})` 签名，base64 写入 `version.json` 的 `signature` 字段（规范化函数见 `main.js` 的 `canonicalManifestPayload`，签名脚本须与之逐字一致）。
3. 确认线上清单带签名后，把 `shell-config.json` 的 `requireSignedManifest` 改为 `true` 并重打包。此后无签名/验签失败/清单不可达一律回退本地包。
