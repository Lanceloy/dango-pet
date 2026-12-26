# DangoPet 团子 — 全代码审查报告（2026-12-26）

审查范围：仓库全部源码（Electron 壳 main.js/preload.js、web/ 全部 JS/CSS/HTML、构建与发布脚本、CI）。只读审查，未运行代码。三路并行审查：壳与授权 / 引擎与渲染 / 工具与角色。

架构一句话：Electron 薄壳 + Cloudflare Workers 远程热更新（shell-config.json 指向 workers.dev），渲染层是 15 个经典 script 手工排序加载、无模块系统、无测试。总量约 6,400 行 JS，其中 pet-engine.js 1,664 行、sprite-renderer.js 1,347 行为上帝文件。

---

## 「总感觉哪里不对」的根因判断

1. **信任边界全错位**：授权、Pro 门控、角色包校验全在渲染层本地判断，存档就是明文 JSON。改一行 `license.isPro=true` 即解锁 Pro（P0-1）；导入的角色包 JSON 未校验先落盘，可毒化存档导致每次启动崩溃（P0-3）。
2. **热更新通道无完整性保护**：壳加载远程 JS 且与本地共用桌面桥（整库读写/退出/鼠标穿透），导航白名单是字符串前缀匹配可绕过（P0-2）。托管或发布链任一环被攻破 = 向所有用户推任意代码。
3. **常驻性能没算账**：全屏透明置顶窗 + 关闭 GPU 加速 + 60fps 永不停的 rAF + 导入预览 rAF 永不停 + 每帧分配/渐变/全帧染色。一只桌宠常驻吃 CPU/电池，用户会直接卸载。
4. **状态与生命周期缺失**：无 teardown、start() 不幂等、插件无 unmount、监听只加不减、持久化状态不校验。热更新重载、重挂载都会叠加定时器和监听——「越用越卡/行为诡异」多半源于此。
5. **产品细节未收口**：喝水用 UTC 日期（柏林时间凌晨 1/2 点重置）、番茄钟 setInterval 漂移且不持久化、午睡永不醒、更新横幅点「稍后」照样自动重载、拖拽慢速被当点击、抛掷速度与事件率绑定。

---

## P0（必须修）

### P0-1 Pro 授权改存档即可伪造
- `web/engine/license.js:90-101` init 直接合并存档 license 对象，无签名/过期/类型校验。
- `:67-87` 静默复检仅 `isPro && token` 时执行；伪造时不写 token 永不复检。即使有 token，只有服务端明确 `valid===false && revoked===true` 才撤销；无效/过期/断网都保留 Pro。
- 激活成功 token 可为 null（`:151-160`），之后永不复检。deactivate 只清本地不通知服务端解绑。
- deviceId 用 Math.random 12 位十六进制（`:31-34`），删存档即换新，绕过「绑 2 台」；整份存档复制到另一台即可克隆激活。maskKey 对 ≤8 位 key 返回全文（`:61-65`）。
- 修复：服务端签发带过期签名凭证，客户端验签+有效期；无 token 的 Pro 不得持久化；解绑走服务端。纯前端终可改代码绕过，但至少堵住改存档这条零成本路径。

### P0-2 导航白名单前缀绕过，任意页面拿桌面桥
- `main.js:170-175` `url.startsWith(allowedOrigin)`：`https://host.evil.example`、`https://host@evil.example` 都通过；任意 `file://` 放行；未处理 will-redirect。
- 导航后 preload 桥仍注入（`preload.js:3-15`）：整库读写、通知、重载、退出、取消鼠标穿透。
- 修复：`new URL(url).origin === allowedOrigin` 精确比较；本地文件只允许应用目录入口；拦截 redirect；IPC 校验 senderFrame.url。

### P0-3 角色包 JSON 未校验先落盘，毒化存档
- `web/tools/importer.js:507-518` 只查 sheetDataUrl 真值，不查 format/版本/大小/schema；`persistCustomChar` 在 registerCustom 前先写盘 flush（`:420-422`）。
- `web/characters/registry.js:35-57,77-88` 数值只下限不上限/有限性，animations/lines/customActions 原样合并。`customActions:[null]` 即在启动时抛错，且已落盘 → 每次启动崩、后续自定义角色全被堵（`registry.js:176-184` 无逐项 try/catch）。
- sheetDataUrl 协议不查：远程 http URL = 追踪+离线坏图；多 MB data URL = 存档膨胀/配额 DoS（免费限额数个数不数字节，`importer.js:411-418`）。
- 修复：落盘前白名单清洗（数值 clamp、字符串限长、仅 data:image/png|webp|jpeg;base64、大小上限、剥离 hidden/badge/hasThunderbolt/customActions 或白名单化）；loadSavedCustoms 逐项 try/catch 并隔离坏条目。

### P0-4 自定义动作 HTML 注入
- `web/engine/pet-engine.js:1226-1227` a.id/a.label 未转义拼进 ctxMenu.innerHTML。角色/动作数据可来自导入内容 → Electron 渲染进程脚本执行（结合 P0-2/P0-3 链式放大）。

---

## P1（应该修）

### 壳与发布
- 热更新允许 HTTP、无签名/哈希/回滚（`main.js:113-122`）；sandbox:false 不必要（`:149-154`，preload 只用 contextBridge/ipcRenderer 可沙箱运行）。
- IPC 无来源/数据/大小校验（`main.js:271-296`）：storage-save 任意大小可 DoS 并静默损坏存档（数组也过 typeof 检查 `:37-47`）；get-shell-info 暴露含 Windows 用户名的绝对路径；notify 无限流；set-ignore-mouse 可被任意页面关掉导致全屏透明窗吞全部点击且不自动复位。
- 远程加载竞态：Promise.race 超时不取消 loadURL，迟到导航覆盖本地页；远程 404/空白页不回退；`fallbackToLocal` 配置从未被读取（失效配置）；并发重载无 in-flight 保护；remoteTimeoutMs 不校验。
- 存档：保存失败静默吞（`storage.js:11-19`），浏览器版超 5MB 配额用户无感知；120ms 防抖无退出 flush，托盘退出丢最后修改；init 前 set() 竞态可写空缓存；JSON 损坏返回 {} 后下次保存覆盖原件，无备份（tmp+rename 好，但无 fsync）；整库序列化+同步写盘，含图片时频繁保存阻塞主进程。
- portable 版开机自启大概率失效：未指定 path，注册的是临时解压路径，应使用 PORTABLE_EXECUTABLE_FILE（`main.js:248-254`，package.json portable 目标）。
- Electron ^33 已出支持周期且壳无自动更新，Chromium 漏洞热更新修不了；EXE 未签名 + README 教用户点「仍要运行」且无校验和；`web/**/*` 全打入包，误放文件随包发布。
- 发布脚本 `git add .` 一键全推热更新通道（`3_publish_update.bat:60-62`），无分支/diff 确认，推完不验证部署却宣称成功；commit message 拼引号可截断命令。CI 用 npm install 非 npm ci、无 permissions 收敛（build-exe）、actions 未固定 SHA、无测试/lint、tag 不发 Release 不签名；deploy-pages 与 workers.dev 两条发布路径并存以哪个为准不明。
- 全屏透明置顶 + 关 GPU 加速 + 禁遮挡计算（`main.js:136-159,300-301`）整屏 CPU 合成，无测量证据；syncBounds 撤销 -1px 防遮挡处理；只跟随主显示器，多屏无法移副屏。
- 单实例锁结构不完整（第二实例退出前可能建窗/托盘）；托盘消息无就绪握手会丢；置顶级别 floating/screen-saver 前后不一致；无 render-process-gone 处理。

### 引擎与渲染
- 更新横幅「稍后」不阻止自动重载：dismissed 从未被 isSafeForAutoReload 检查（`pet-engine.js:151-163,245-270`）。
- 更新基线不是已加载版本：首次拉到的远程版本当基线，加载后 4 秒内发布的更新永不被发现；任意版本差异（含回滚）都触发重载（`:196-200`）。fetch 无超时，挂起后 checking 永久 true，后续检查全 busy（`:166-191`）。
- 鼠标穿透可卡死 blocking：mousedown 关穿透，mouseup 只在雷电模式恢复，否则等下一次 mousemove——点完不动，桌面点击全被吞（`:1462-1500`）；初始 ignoring 状态未发送。
- 拖拽判定：单事件位移 >3px 才算拖，慢速拖被当点击触发敬礼；抛掷速度 vx=dx*22 与事件率绑定且不衰减，松手前停顿照样飞（`:1289-1298`）。
- 食物抢占一切状态且队列无上限，菜单刷食物可无限排队并阻塞自动更新；eatTimer 只在初次进入时重置，后续食物可能瞬间吃完（`:625-628,939-1007`）。
- 自主午睡永不醒（`:1025-1045`，26 秒 idle 进入后只能靠交互）；setFocusMode 只设标志，不打断已有 walk/nap。
- 无生命周期：start() 不幂等，二次调用叠加 rAF/监听/更新定时器；on*Changed 只加不减（`:1555-1647`）。
- 启动无失败路径：app.js async IIFE 无 catch，storage/engine/tools 任一抛错 = 空白透明窗；15 个同步 script 手工排序、无 CSP/noscript，一个失败全崩（`web/index.html:54-75`）。
- 全屏 60fps 永不停、无 DPR（125–150% Windows 缩放下像素画被合成器拉糊）、无脏检查/帧率上限/遮挡暂停（`pet-engine.js:563-568,1140,1205-1210`）。
- 图片/边界缓存无上限不淘汰；bounds key 不含 sheet URL/尺寸，同 id 重新导入不同图复用旧锚点；图片无 error 处理，坏图 = 永久隐形；getImageData 瞬时失败永久缓存 fallback（`sprite-renderer.js:4-58,260-264,819-1014`）。
- 调整器/缩略图预览对 left 朝向角色镜像错误：facingFlip 算了没用（`sprite-renderer.js:819-827` vs `:1009`）。
- 雷电模式 ~22Hz 频闪无 reduced-motion/光敏防护；canvas/菜单无键盘可达性，Esc 只退雷电不关菜单/面板。

### 工具与角色
- 导入包可伪造身份/权限：name 含皮卡丘或 hasThunderbolt:true 即得雷电技能，badge 可冒充「Pro 旗舰」，hidden:true 导入后自动切换但衣橱里看不见删不掉（`registry.js:75,109-115`）。客户端 Pro 门控只是 UX 不是安全边界，别当保护卖。
- 图片导入无大小/尺寸/类型强制：拖放接受任意 image/*（SVG/GIF/HEIC），无 file.size 上限，解压炸弹先解码后缩放；reader/image 无 onerror，坏文件静默失败（`importer.js:333-360`）。
- 数值输入不 clamp：cols>宽 → fw=0 → Infinity/NaN，drawImage 在 rAF 里抛错杀预览循环；rows=100000 建 10 万 option ×6 冻结；台词无长度上限（`importer.js:34-86,267-381`）。
- 导入预览 rAF 永不停，面板关了也每帧读 5 个 DOM 输入重绘（`importer.js:258-331`）。
- 喝水 UTC 日期 + mount 时捕获 todayKey 不跨天：柏林凌晨 1/2 点重置，常驻跨午夜写错天且重载丢失；cups 不校验可显示 99/8（`water.js:21-26`）。
- 番茄钟 setInterval 递减漂移（后台节流/睡眠拉长 25 分钟），状态不持久化，热更新重载丢计时；暂停按钮文案变「开始专注」非「继续」（`pomodoro.js:34,55-70`）。
- 插件无生命周期：mountAll 只清 DOM 不 unmount，番茄/喝水定时器、导入 rAF、衣橱 window 监听、api 订阅重挂载全叠加；重复 id 允许；一个插件 mount 抛错拖死后续全部（`tools/registry.js:17-41`）。
- 衣橱每次事件全量重渲染所有卡片+缩略图无缓存；调参拖动每 mousemove 写存储+重绘无节流；registry 启动预载全部自定义角色图片，unregister 不释放（`wardrobe.js:231-250,437-460`，`registry.js:141-174`）。
- registry 静默劫持：同 id 注册直接替换内置角色，删自定义连带注销内置；get() 未知 id 返回第一个可见角色掩盖失败（`registry.js:135-191`）。
- IP 风险：内置「里包恩·Reborn」、导入示例伊布/皮卡丘、雷电技能皮卡丘品牌化——商业化 Pro 产品里是法律/产品风险（`reborn/character.js:4-8` 等）。
- 删除无确认无 undo 且留孤儿状态（配件/好感度）；导入编辑器保存后不锁定，连点保存生成重复角色吃免费名额，Date.now() id 同毫秒碰撞。

---

## P2（体验与维护）

- 每帧分配/GC：accessories/adjust 对象、像素 map/调色板在 60fps draw 里重建；径向渐变每帧重建；染色全帧重绘（午睡每帧、雷电隔帧）不缓存；静态精灵恒走 18 切片 drawImage（`pet-engine.js:659-670,1168-1169`，`sprite-renderer.js:268-318,489-506`）。cowboy-panda 每帧 ~150 rect 逐个 set fillStyle。
- 热路径布局写：气泡 left/top 每帧写（应 transform）；mousemove 每事件写 cursor；穿透检查每 25ms 对 5 节点 getBoundingClientRect。
- 持久化状态不校验：userScale 加载不 clamp（setScale 才 clamp），存档损坏可巨型/隐形宠物；accessoriesMap 为 null 时崩；stale 角色 id、lines 缺失未守卫。
- 状态管理不完整：角色/配件/专注/宠物状态无监听，工具只能轮询；setState 接受任意字符串无转移校验；scaleListeners 无 try/catch 一个抛错断全部。
- 命中测试用全矩形不用精灵内容边界，透明角也抓宠物挡穿透；getDisplaySize 用 max(W,H) 与绘制 W/H 分离，非方形精灵几何错误；非整数 scale 破像素网格。
- renderer 模块级单例状态：只能画一只宠物，角色切换残留 animState 可误触发刹车/敬礼逻辑；共享 offCanvas 非重入。
- 菜单/面板定位用固定尺寸假设不实测，多动作溢出、小窗负坐标；面板拖拽无 pointer capture，窗外松手粘光标。
- 纯鼠标输入无 Pointer Events/触摸；摸头分按事件衰减不按秒。
- 上帝文件与硬编码：createEngine 一闭包塞更新轮询/雷电音频FX/物理状态机/食物粒子/ DOM 菜单/穿透/API；renderer 混缓存/扫描/染色/切片/配件/光环/程序物理/缩略图/调参；角色专属逻辑漏进引擎（lilith 粒子、皮卡丘台词、苹果竹子台词对所有角色）；配件 id 在 renderer 四处硬编码；状态名裸字符串无枚举/转移表。
- 导入 UX：改 rows 即重置行映射丢手动设置；精灵表自动识别只认 128×160/960×960；无裁剪/边距/逐状态 fps/翻转预览；去白底硬阈值无羽化出白边且同步阻塞 UI；照片转 1280px PNG 存档膨胀；缩放平滑糊像素画；无粘贴导入、无包导入预览确认、无编辑已存自定义、导出只能从编辑器。
- 衣橱 bug 群：好感条宽度忽略 max；activeChar 部分守卫部分裸用；selector 拼 id 含引号即抛；激活无 try/finally 失败按钮永久「验证中」；解绑无确认；更新检查无 catch；5 连点隐藏角色开关不可发现。
- Todo：null 项崩渲染、缺 text 显示 undefined、无 id 索引删除、无上限全量重建、勾选重渲染丢焦点、无编辑/截止/清空/undo。
- 喝水：固定 8 杯无 ml/自定义目标，点已满非末杯反而减数，满杯仍庆祝写盘，提醒固定 45 分不持久化。
- 番茄产品缺口：只有 25/5/10 秒 demo 预设（demo 上了生产 UI），无自定义时长/长休/自动流转/统计；render 每秒调 setFocusMode+setPillBadge。
- Lilith 好感可刷：连点 +1/摸 +4 无冷却日上限，约 25 摸满级；chat 台词恒 stage-1 不反映阶段/夜晚；存档损坏好感归 0 非默认 15；夜晚 idle 检查无安静/专注/午睡守卫。
- 角色定义不一致无 schema：配件体系三套（空/通用/cowboy 专属 id）、facing/sequence/anchors/hooks 各角色子集，typo 只在 renderer 爆。
- 重复定义：动作预设三处（标签已漂移「高频小碎步」vs「高频碎步」）、配件表多份、棋盘格背景两份、状态色硬编码 vs CSS 变量、flush 纪律各工具不一。
- CSS/a11y：无 focus-visible 且输入框 outline:none 键盘焦点不可见；全局 user-select:none；无 reduced-motion；面板固定 332px 无 max-height 小窗/150–200% 缩放溢出；HUD/banner nowrap 无 max-width；tabs nowrap 第 6 个工具挤爆；重复规则靠级联顺序；无 disabled 样式；10–11px 弱文本、极小点击目标；无深色主题；角色列表无搜索/限高。
- README 与版本不一致：下载名仍 v1.0.0（包已 1.0.1），版本号三处手工维护；README JSON 代码块截断未闭合；未披露启动加载远程页、激活上报字段、存档/token 位置与删除方式。
- audio：AudioContext 不 suspend/close，resume 未处理，无手势时可能无声；音效 setTimeout 序列不可取消快速触发叠加。
- bat 脚本：仅 node_modules 不存在时装依赖，升级/损坏不修复；不查 npm/errorlevel，报错窗口直接关。

## 做得对的地方
- contextIsolation:true + nodeIntegration:false，preload 只暴露具名方法。
- 存档 tmp+rename 原子写；demo 激活码默认禁用。
- deploy-pages.yml 权限收敛+并发组；setWindowOpenHandler 一律 deny 并只把 http(s) 交系统浏览器。
- todo/衣橱/导入状态文本走 textContent（范围内无直接 XSS sink，风险在未校验导入数据流向引擎菜单）。

---

## 优化路线图

### 快赢（1–2 天内，热更新可达大半）
1. 导航白名单精确 origin + redirect 拦截 + IPC 来源校验 + sandbox:true（壳需重打包一次）。
2. license：无 token 的 Pro 不持久化、复检失败策略收紧、maskKey 修、fetch 加超时；服务端签名凭证排期。
3. 角色包导入白名单清洗 + 大小/协议限制 + loadSavedCustoms 逐项隔离；菜单 innerHTML 转义。
4. 更新横幅 dismissed 生效、fetch 超时、基线用已加载版本。
5. 穿透 mouseup 恢复、拖拽累计位移判定、抛掷速度按时间衰减。
6. 喝水本地日期+跨天滚动；番茄钟改 end-timestamp+持久化；午睡加醒来条件；食物队列上限+状态优先级表。
7. 导入预览 rAF 按可见性启停；数值 clamp；图片大小/类型/onerror。
8. 存档失败可见提示、损坏备份隔离、退出 flush、init 竞态守卫。
9. 发布脚本 git add web/ + diff 确认 + 部署验证；CI npm ci + permissions；README 版本/披露修正。
10. portable 自启路径修复；Electron 升级排期。

### 大改（结构性）
1. 渲染层模块化（ES modules 或打包器）拆上帝文件：engine 按更新/物理/菜单/穿透分文件，renderer 按缓存/绘制/配件分文件；状态机枚举+转移表；统一 store+订阅（含角色/配件/专注）。
2. 生命周期体系：engine start/stop 幂等、插件 mount/unmount、监听可退订。
3. 性能预算：DPR 适配、脏检查/降帧（idle 10fps、nap 5fps）、染色/渐变/配件缓存、衣橱增量渲染+缩略图缓存、大图拆文件存不进 JSON。
4. 授权体系：服务端签名凭证+设备绑定真校验+解绑接口；Pro 门控定位为 UX。
5. 热更新完整性：强制 HTTPS、发布包签名壳内验签、受保护分支+部署冒烟+回滚；壳自动更新。
6. 角色 schema 单一事实源（配件/预设/台词结构统一校验），导入编辑器补裁剪/边距/预览确认/编辑已存。
7. 测试与 CI：至少 smoke test（启动、导入坏包、存档损坏、更新流程）+ lint，进发布门禁。
8. IP 清理：Reborn/宝可梦元素替换为原创，雷电技能去品牌化。
