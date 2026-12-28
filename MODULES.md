# MODULES.md — 模块清单（R10 建立，2026-12-27）

约定：纯逻辑模块走 UMD（浏览器挂 `window.PetApp.*`，Node 可 `require` 进测试）；
宿主模块（pet-engine / sprite-renderer / tools / app）只在浏览器运行。
加载序以 `web/index.html` 为准，`web/app.js` 的 MODULE_SCRIPTS/MODULE_GETTERS
与之同步（缺模块自动缓存击穿重试一次）。性能数值（帧率档/粒子/缓存/tick 预算）
只改 `web/engine/perf-budget.js` 一处，门禁在 `tests/r10-structure-perf.test.js`。

| 文件 | 行数 | 职责 |
|---|---:|---|
| `main.js` | 1890 | Electron 主进程：窗口/置顶/穿透、热更新校验与回退、IPC、托盘、自启、R24 显示器选择+跟随光标所在屏（默认关）、R25 崩溃恢复（render-process-gone/无响应自动重载守卫）+脱敏限量诊断日志+report-health IPC、R44 全局快捷键注册/注销生命周期（隐藏/重载/挂起注销，显示恢复） |
| `preload.js` | 97 | contextBridge 安全桥（desktopPet API） |
| `status-hook-server.js` | 976 | R5 本地状态入口服务器（127.0.0.1、token、限流） |
| `shortcut-registry.js` | 236 | R44 壳层全局快捷键注册表（需重打包 EXE）：动作白名单+绑定格式严格校验、globalShortcut 注册/冲突明示/注销只释放自有组合、desired 状态跨隐藏/重载保留；默认只开工具箱/安静/音效，其余逐个 opt-in |
| `web/app.js` | 668 | 启动编排：模块完整性校验+缓存击穿重试（覆盖 index.html 全部 60 脚本，含十页签/内置角色/cursor-follow/health-log）、R25 启动时间线+并行重试/可选角色探针与存档初始化重叠+主循环 fatal 横幅、工具箱外壳、拖拽、R26/R27 三语宿主（中/英/德循环、内容整包切换） |
| `web/index.html` | 159 | 入口页：CSP、画布/气泡/工具箱 DOM、经典脚本加载序（见下） |
| `web/engine/i18n.js` | 348 | R26/R27 国际化纯逻辑+DOM 翻译宿主（UMD）：zh/en/de 三语 locale 循环、精确词典+模式规则翻译、chrome 根节点 MutationObserver 翻译层（WeakMap 原文恢复、en↔de 直切回源重译、微任务调度防闪烁、气泡/用户内容不译、data-i18n-skip） |
| `web/engine/a11y-announcer.js` | 247 | R26/R27 屏幕阅读器播报纯逻辑（UMD）：状态快照跃迁判定（心情/精力档位、亲密度升级、休息、空间玩法、电报 waiting/error/done）、polite 节流去重、assertive 仅重要提醒、安静抑制、三语模板+画布 aria-label 摘要 |
| `web/data/i18n-en.js` | 1172 | R26/R27 英文词典数据：1205 条精确词条（chrome/十页签/菜单/帮助中心/设置搜索+R27 来信/明信片/徽章/商店目录等渲染内容）+模式规则（计数/名字/on-off/邮件标题） |
| `web/data/i18n-de.js` | 1318 | R27 德语词典：1202 条（chrome/页签/菜单/日常工具/偏好标签+R29 全部 30 封小镇来信+R30 商店目录/明信片收藏/徽章称号/小镇与邮局页签+R31 帮助七章长文与 index 快捷指南+R35 换装偏好/设置存档/导入页长尾+R36 电报站/搭档驿站/通缉恶作剧长尾+R37 剩余长尾收尾（英文已覆盖全覆盖），键全部 ⊆ 英文词典防漂移）+112 条模式规则（R38 与英文等量，R44 +11）；台词走 dialogue-de 核心池+content-de 内容包、分享卡绘字三语 |
| `web/engine/health-log.js` | 377 | R25 崩溃恢复+诊断纯逻辑（UMD，渲染层与主进程共用）：有界环形日志+指纹去重、脱敏（密钥/数据URL/家目录）、帧耗时直方图、启动时间线、自动重载守卫（3次/10分钟）、反馈诊断报告；浏览器侧装 window error/unhandledrejection 记录器 |
| `web/engine/perf-budget.js` | 94 | R10 性能预算单一事实源：帧率档/粒子/缓存/mesh 上限/tick 与内存预算 |
| `web/engine/storage.js` | 255 | 持久化适配（Electron IPC / localStorage）+ R21 snapshot/applyRestore 存档备份接缝 |
| `web/engine/icon-set.js` | 154 | R17 暖棕 SVG 图标集（UMD 纯数据）：79 图标 currentColor、页签映射，emoji 退出 UI |
| `web/engine/storybook-finish.js` | 303 | R17 角色绘本化 finish：暖棕描边/水彩洗/纸纹/贴纸白边三档，精灵帧超采样缓存 |
| `web/engine/commerce.js` | 262 | R16 商业化单一事实源（UMD 纯逻辑）：免费/Pro 边界、定价占位（待拍板）、7 天试用规则、更新日志、反馈文本生成 |
| `web/engine/license.js` | 691 | Pro 授权状态机与复检 + R16 本地试用（hasProAccess=付费或试用，isPro 仍付费专属） |
| `web/engine/audio.js` | 228 | R20 程序化像素音效（UMD）：18 声目录/默认关/主增益音量/音量键联动/声部上限 |
| `web/engine/expression.js` | 236 | R20 表情谱纯逻辑（UMD）：眼形/眉/嘴连续参数、情绪锚点、静息脸（心情/精力）、包络混合、分参数平滑 |
| `web/engine/sprite-anchors.js` | 760 | 锚点估计/姿态形变纯逻辑 |
| `web/engine/pseudo-rig.js` | 599 | R14 伪骨骼网格变形（区域标定/RBF 位移场/网格绘制）+步态分级+速度追踪 |
| `web/engine/sprite-maps.js` | 135 | R10 自 sprite-renderer 拆出：通用配件/情绪叠层像素图与色板（纯数据）；R47 通用配件 2x 密度重绘（墨镜 28x10/嫩芽 16x12/皇冠 22x12/光环 24x10，足迹锚点不变） |
| `web/engine/sprite-renderer.js` | 2149 | 精灵绘制：LRU 缓存、轮廓扫描、伪骨骼网格/切片果冻变形、配件/叠层绘制 |
| `web/engine/cursor-follow.js` | 149 | 光标跟随纯逻辑 |
| `web/engine/display-layout.js` | 255 | R24 多显示器/DPI 几何纯逻辑（UMD，渲染层与主进程共用）：DPR 上限 3+背板像素预算、切屏比例迁移（边缘/地面锚定、副宠保间距翻边）、面板/菜单/气泡定位、跟随光标所在屏停留判定 |
| `web/engine/secondary-motion.js` | 413 | R2 次级运动弹簧链（耳/尾/帽/围巾） |
| `web/engine/spatial-play.js` | 783 | R1 空间玩法（爬墙/挂顶/坐边/爪印/风滚草）纯逻辑 |
| `web/engine/action-director.js` | 2962 | 动作导演：优先级层、凝视/躲避、idle 变体、打盹、R14 步态积分、R20 表情谱接线+预备/收势审计 |
| `web/engine/condition-dsl.js` | 455 | R3 行为条件 DSL（无 eval） |
| `web/engine/behavior-validator.js` | 807 | R3/R8 行为/台词包校验器（含第三方反刷规范化） |
| `web/engine/behavior-engine.js` | 925 | R3 数据驱动行为引擎（三级冷却/重复惩罚抽选） |
| `web/engine/town-catalog.js` | 496 | R10 自 town-engine 拆出：食物/饰品/徽章/来信/明信片目录与索引（纯数据） |
| `web/engine/town-engine.js` | 2198 | R4 轻养成三状态+星星赏金经济纯逻辑（R19 接 journal 记账钩子） |
| `web/engine/town-journal.js` | 288 | R19 小镇账本纯逻辑：每日指标桶（28 天）/双人戏·通缉·来信 seen/ISO 周汇总/成就图鉴进度；R28 周报标题句三语 |
| `web/engine/status-state-machine.js` | 1138 | R5 状态气泡优先级队列+Agent 状态机 |
| `web/engine/duo-engine.js` | 1944 | R6 副宠 FSM+双人戏导演纯逻辑 |
| `web/engine/season-env.js` | 354 | R9 四季/节日/夜间/小镇天气+环境粒子场纯逻辑 |
| `web/engine/mischief-engine.js` | 821 | R7 通缉模式恶作剧导演纯逻辑 |
| `web/engine/pet-pack.js` | 717 | R8 宠物包 v2 格式/校验/分享码编解码 |
| `web/engine/share-card.js` | 875 | R8 明信片/通缉令分享卡 + R19 小镇周报绘本卡合成；R28 画布绘字三语（locale 入参/预设印章周报标签全表/词级换行/长标签防重叠） |
| `web/engine/gif-encoder.js` | 321 | R8 零依赖 GIF89a 编码器 |
| `web/engine/pet-helpers.js` | 172 | R10 自 pet-engine 拆出：版本比较/日期解析/雷电几何等纯函数 |
| `web/engine/fx-sprites.js` | 194 | R10 自 pet-engine 拆出：食物/粒子像素绘制器（ctx 注入工厂） |
| `web/engine/default-prefs.js` | 100 | R60 默认档位表：默认开（钩子/音量反应）/一键可达（声音/跟随/安静）/深藏（小镇/电报站/邮局/图鉴/恶作剧）单一定义处，resolvePrefs 读时解析、存档值优先不迁移 |
| `web/engine/menu-bubble.js` | 352 | R18 自 pet-engine 拆出：右键菜单 DOM（构建/激活/定位/键盘导航/焦点恢复）+ 语音气泡 DOM（say/定位/定时），host live getter 注入，逐字搬移 |
| `web/engine/hot-update.js` | 303 | R32 自 pet-engine 拆出：云端热更新静默轮询+横幅（版本抓取 256KB 封顶/壳过旧守卫/安全自动重载/30 分钟轮询），host live getter 注入，逐字搬移 |
| `web/engine/pack-host.js` | 218 | R41 自 pet-engine 拆出：R8 宠物包宿主接线（安装/启用/卸载/快照/boot 注册 177 行逐字搬移），host live getter 注入，packVoiceByCharId 经 getter 暴露 |
| `web/engine/pet-engine.js` | 6709 | 宿主引擎：主循环（R25 单帧异常自愈+帧耗时统计）/物理/渲染编排/各子系统接线（god 文件，持续拆分中） |
| `web/data/dialogue-pools.js` | 2437 | 核心台词池（双声线+neutral） |
| `web/data/behaviors-base.js` | 1179 | R3/R9 内置行为表（46 条） |
| `web/data/duo-scripts.js` | 965 | R6 双人戏分镜（13 出，含 R23 三出节日戏 trigger.holidays） |
| `web/data/duo-dialogue.js` | 827 | R6 双人戏台词（三声线） |
| `web/data/season-dialogue.js` | 128 | R9 季节/节日台词（三声线） |
| `web/data/dialogue-expansion.js` | 381 | R23 台词扩充包：19 场景×双声线×6 句=245 句，宿主 concat 合并防复读（neutral 不借名角台词） |
| `web/data/dialogue-en.js` | 292 | R26 英文台词子集池：19 核心场景×团子4+橘子4+neutral2=190 句，与中文池同构可整包切换 |
| `web/data/dialogue-de.js` | 295 | R28 德语台词子集池：19 核心场景×团子4+橘子4+neutral2=190 句，与英文池同构可整包切换，neutral 不借名角台词 |
| `web/data/content-en.js` | 543 | R27 英文内容补全（纯数据）：双人戏 13 出+poke/summon/dismiss+斗嘴 8 对、恶作剧 7 出+shoo/stop/通缉纸条、季节/节日 18 场景三声线、喂食反应 12 食物×双声线，与中文池同构整包切换（duo/mischief/town setLines） |
| `web/data/content-de.js` | 545 | R29 德语内容补全（纯数据）：与 content-en 同构镜像——双人戏 13 出+poke/summon/dismiss+斗嘴 8 对、恶作剧 7 出+shoo/stop/通缉纸条、季节/节日 18 场景三声线、喂食反应 12 食物×双声线，德语模式整包切换（duo/mischief/town setLines） |
| `web/data/mischief-dialogue.js` | 147 | R7 恶作剧台词+通缉令纸条 |
| `web/characters/registry.js` | 491 | 角色注册表（含自定义角色清洗） |
| `web/characters/cowboy-panda.js` | 865 | 内置角色：牛仔熊猫（团子） |
| `web/characters/pixel-cat/character.js` | 59 | 内置角色：像素橘猫（橘子） |
| `web/tools/registry.js` | 382 | 工具箱页签注册/生命周期 + R15 IA（分组/搜索/置顶/常用） |
| `web/engine/first-run.js` | 367 | R15 首次体验纯逻辑：入镇仪式状态机/页签 IA 目录/帮助中心目录/空状态文案 |
| `web/engine/save-vault.js` | 620 | R21 产品守成纯逻辑（UMD）：全存档备份格式+CRC32 校验/恢复计划（license 凭证排除）+ 设置搜索目录 + 快捷键目录/校验/匹配 + 逐个开关与零打扰默认（R44 全局注册在壳层） |
| `web/tools/settings-care.js` | 747 | R21 宿主（非页签）：换装页设置搜索框 + 存档备份/恢复预览二段确认 + 快捷键改绑捕获、全局同步与聚焦回退分发（R44） |
| `web/tools/guide-ui.js` | 615 | R15 入镇仪式卡+帮助中心+空状态组件（非页签宿主）；R16 帮助中心加更新日志/反馈面板 |
| `web/tools/pomodoro.js` | 627 | 页签：巡逻番茄钟 |
| `web/tools/water.js` | 270 | 页签：酒馆喝水 |
| `web/tools/todo.js` | 507 | 页签：通缉令待办 |
| `web/tools/wardrobe.js` | 1248 | 页签：衣柜（角色/配件/偏好/授权/更新）；R16 Pro 价值页；R21 设置搜索+存档备份/快捷键挂载点 |
| `web/tools/town.js` | 1090 | 页签：西部小镇（商店/来信/徽章） |
| `web/tools/status-hook.js` | 884 | 页签：电报站（R5 状态入口面板） |
| `web/tools/duo-station.js` | 736 | 页签：搭档驿站（R6） |
| `web/tools/mischief.js` | 343 | 页签：通缉模式（R7） |
| `web/tools/post-office.js` | 1193 | 页签：团子邮局（R8 明信片/GIF/宠物包） |
| `web/tools/importer.js` | 1251 | 页签：导入（图片/精灵表/宠物包） |
| `web/css/style.css` | 4376 | 绘本西部小镇设计系统样式（昼夜主题） |
| `scripts/release-manifest.mjs` | 95 | 发布清单生成/校验（SHA-256，排除自用 IP；重生成时删除失效旧签名并警告） |
| `scripts/sign-manifest.mjs` | 132 | R39 Ed25519 清单签名/校验：载荷覆盖 version/minShellVersion/indexSha256/逐文件哈希（与 main.js 逐字节一致、黄金向量锁死），私钥只从 CI secret 或仓库外文件读、拒绝仓库内私钥，不生成真实密钥；壳上限 256 文件（旧 64 已小于真实清单 73） |
| `scripts/anim-qa.mjs` | 279 | R33 动效实机前可验证门禁（零依赖只读）：弹簧 dt 矩阵/跨帧率一致、反应包络连续性+needsFullFrame 不变量、步态相位与参数扫频连续、表情连续、确定性姿态回放哈希、导演 tick 预算，`npm run anim` / `--json` |
| `scripts/perf-audit.mjs` | 203 | R25 性能实测审计（零依赖只读）：启动脚本体积/gzip/V8 解析中位数、子系统 tick 对 perf-budget 门禁、10 万混合 tick 长跑堆增长、有界结构清单，`npm run perf` / `--json` |
| `scripts/smoke-check.mjs` | 322 | R22 全功能走查清单自动化（零依赖只读）：十页签注册/加载序与版本戳/核心流程纯逻辑/README·帮助·changelog 一致性/发布红线，逐项 PASS/FAIL，`--json` 机器读，`npm run smoke` |
| `docs/index.html` | 285 | R11 落地页（5 区块：Hero 活舞台/陪伴工具/通缉令去底/价格隐私账本/FAQ+黄昏 CTA，中英双语） |
| `docs/playground.html` | 85 | R11 动作墙（13 动作木牌由 stage 注册表生成、倍速/双宠/日夜） |
| `docs/privacy.html` | 80 | R11 隐私说明（封蜡信：本地优先+Pro 激活/热更新两处联网如实披露） |
| `docs/assets/site.css` | 226 | R11 canonical tokens（对账 §5）+ 落地页/动作墙样式，零外部请求 |
| `docs/assets/stage.js` | 626 | R11 共享活舞台：复用 cowboy 程序化 draw + 橘猫精灵图，13 动作时间线、拖拽抛掷、flood-fill 去白底纯函数（Node 可测） |
| `docs/assets/site.js` | 258 | R11 站点接线：中英切换、下载/复制链接、去底演示、动作墙生成、快捷键 |

## 拆分进度（REFACTOR-PLAN 对照）
- R10 第一刀：town-catalog（目录数据）、sprite-maps（像素图）、pet-helpers（纯函数）、
  fx-sprites（FX 绘制器）、perf-budget（性能单一事实源）——全部逐字搬移、行为不变。
- R18 第二刀：menu-bubble（右键菜单+语音气泡 DOM 269 行逐字搬移，自由变量改
  host.* live getter、反向替换逐字校验，pet-engine 7299→7070，新天花板 7100）。
- R32 第三刀：hot-update（热更新轮询+横幅 257 行逐字搬移，自由变量改
  host.* live getter、反向替换逐字校验，pet-engine 7100→6870，新天花板 6900）。
- R41 第四刀：pack-host（R8 宠物包宿主接线 177 行逐字搬移，自由变量改
  host.*、activeChar live getter、反向替换逐字校验，pet-engine
  6870→6709，新天花板 6750）。status/duo/mischief 接线因段外可变状态
  赋值多（status 约 40 处）暂缓，先拆零赋值段。
- 仍为 god 文件：pet-engine（宿主接线+物理+渲染编排）、action-director、duo-engine、
  sprite-renderer、main.js。下一刀候选：pet-engine 的
  状态/双宠/恶作剧宿主接线分别成模块；sprite-renderer 的扫描/切片/配件绘制分离。
- 单文件目标（REFACTOR-PLAN DoD）：核心 ≤350 行、工具 ≤300 行——远未达成，渐进推进，
  每刀必须测试护航+逐字搬移或等价重构，不大爆炸重写。
