# MODULES.md — 模块清单（R10 建立，2026-12-27）

约定：纯逻辑模块走 UMD（浏览器挂 `window.PetApp.*`，Node 可 `require` 进测试）；
宿主模块（pet-engine / sprite-renderer / tools / app）只在浏览器运行。
加载序以 `web/index.html` 为准，`web/app.js` 的 MODULE_SCRIPTS/MODULE_GETTERS
与之同步（缺模块自动缓存击穿重试一次）。性能数值（帧率档/粒子/缓存/tick 预算）
只改 `web/engine/perf-budget.js` 一处，门禁在 `tests/r10-structure-perf.test.js`。

| 文件 | 行数 | 职责 |
|---|---:|---|
| `main.js` | 1946 | Electron 主进程：窗口/置顶/穿透、热更新校验与回退、IPC、托盘、自启、R24 显示器选择+跟随光标所在屏（默认关）、R25 崩溃恢复（render-process-gone/无响应自动重载守卫）+脱敏限量诊断日志+report-health IPC、R44 全局快捷键注册/注销生命周期（隐藏/重载/挂起注销，显示恢复）、R83 信任边界（清单强制+防回滚+多公钥验签分阶段、原生钩子安静/隐藏/锁屏真停+shell-prefs 镜像）、R85 已验证字节内存服务（dango-bundle:// 协议+版本探活 IPC，关 TOCTOU） |
| `hot-update-bundle.js` | 207 | R85 已验证字节包存储+协议 handler：保留最近两版校验字节（版本进 URL 防混版）、精确键服务其余 404、入口页精确信任、index 哈希绑定、整包 16MiB 封顶（需重打包 EXE） |
| `preload.js` | 97 | contextBridge 安全桥（desktopPet API） |
| `shortcut-registry.js` | 236 | R44 壳层全局快捷键注册表（需重打包 EXE）：动作白名单+绑定格式严格校验、globalShortcut 注册/冲突明示/注销只释放自有组合、desired 状态跨隐藏/重载保留；默认只开工具箱/安静/音效，其余逐个 opt-in |
| `web/app.js` | 566 | 启动编排：模块完整性校验+缓存击穿重试（覆盖 index.html 全部脚本，含四工具/内置角色/cursor-follow/health-log）、R25 启动时间线+并行重试/存档初始化重叠+主循环 fatal 横幅、工具箱外壳、拖拽、R26/R27 三语宿主（中/英/德循环、台词整包切换） |
| `web/index.html` | 141 | 入口页：CSP、画布/气泡/工具箱 DOM、经典脚本加载序（见下） |
| `web/engine/i18n.js` | 390 | R26/R27 国际化纯逻辑+DOM 翻译宿主（UMD）：zh/en/de 三语 locale 循环、精确词典+模式规则翻译、chrome 根节点 MutationObserver 翻译层（WeakMap 原文恢复、en↔de 直切回源重译、微任务调度防闪烁、气泡/用户内容不译、data-i18n-skip） |
| `web/engine/a11y-announcer.js` | 247 | R26/R27 屏幕阅读器播报纯逻辑（UMD）：状态快照跃迁判定（心情/精力档位、休息、空间玩法）、polite 节流去重、assertive 仅重要提醒、安静抑制、三语模板+画布 aria-label 摘要 |
| `web/data/i18n-en.js` | 400 | 英文词典数据：346 条精确词条（chrome 渲染内容，R81 语料扫描清死词条 769→346）+26 条模式规则 |
| `web/data/i18n-de.js` | 395 | 德语词典：346 条（键与英文词典全等防漂移，R81 清死词条）+26 条模式规则（与英文等量）；台词走 dialogue-de 核心池 |
| `web/engine/health-log.js` | 377 | R25 崩溃恢复+诊断纯逻辑（UMD，渲染层与主进程共用）：有界环形日志+指纹去重、脱敏（密钥/数据URL/家目录）、帧耗时直方图、启动时间线、自动重载守卫（3次/10分钟）、反馈诊断报告；浏览器侧装 window error/unhandledrejection 记录器 |
| `web/engine/perf-budget.js` | 344 | R10 性能预算单一事实源：帧率档/粒子/tick 与内存预算；R84 纯函数帧档决策 decideFrameIntervalMs（骨骼猫纯 idle 降 calm 66ms、眨眼/耳簧/凝视微动升 slow）+ idle 天花板/载荷/光标轮询下限/脏区跨度预算 + 点击穿透 UI rect 缓存 createInteractiveRectCache（属性 MutationObserver 无 subtree + ResizeObserver + 宿主失效） |
| `web/engine/storage.js` | 346 | 持久化适配（Electron IPC / localStorage）+ R21 snapshot/applyRestore 存档备份接缝 + R81 旧存档死键 init 清理/set 拒绝/remove/配额收缩重试 |
| `web/engine/icon-set.js` | 148 | R17 暖棕 SVG 图标集（UMD 纯数据）：79 图标 currentColor、页签映射，emoji 退出 UI |
| `web/engine/visual-system.js` | 351 | R70 双角色统一视觉律真源（UMD 纯数据+包络纯函数）：色板/外轮廓（团子无贴纸外沿、白边为橘子签名）/阴影/表情语法/占屏尺寸/三档映射；R77 RHYTHM 扩为 §6.2 双角色节奏标尺 + attackEase/landEnvelope/turnEnvelope；R78 §3.3 白边屏宽公式 catBorderPx/catEdgeFor(totalScale) + 细线下限 LINE/lineWidthAt；R80 RHYTHM.typing 双角色打字三档总长/峰值标尺 |
| `web/engine/storybook-finish.js` | 309 | R17 角色绘本化 finish：暖棕描边/水彩洗/纸纹三档（R70 起贴纸档对团子同绘本、无外沿，橘子白边由 visual-system 映射驱动）；R78 inkRadiusAt 锁 1px 墨线下限 |
| `web/engine/release-info.js` | 68 | 版本+更新日志数据（只渲染于 docs 更新日志页，工具箱无日志；R69 反馈构建器删） |
| `web/engine/audio.js` | 228 | R20 程序化像素音效（UMD）：18 声目录/默认关/主增益音量/音量键联动/声部上限 |
| `web/engine/expression.js` | 246 | R20 表情谱纯逻辑（UMD）：眼形/眉/嘴连续参数、情绪锚点、静息脸（心情/精力）、包络混合、分参数平滑 |
| `web/engine/gait.js` | 133 | 内置角色步态分级+速度追踪（2026-12-28 自已删 pseudo-rig.js 拆出，网格变形已删） |
| `web/engine/sprite-renderer.js` | 217 | 绘制：骨骼橘猫 + 程序化小熊猫两条路径（精灵图管线与配件绘制已删）；R77 团子转身压缩包络（45ms 达峰、峰值翻面、折返续接）；R78 catEdgeOpts 传 live totalScale；R79 橘子非追逐态读 visualFacing/turn scales（不再 pet.dir 直绘瞬翻） |
| `web/engine/cursor-follow.js` | 149 | 光标跟随纯逻辑 |
| `web/engine/input-events.js` | 663 | R49/R59 全局输入反应词表纯逻辑（UMD）：脱敏（键只计数无身份）/打字节奏/晃鼠标/爆发过载/防刷预算/场景抑制矩阵/闲置三段时序（45/150/300s）；R74 hidden/挂起 poll-gap 冻结 idle 时钟+typing-stop 新鲜度+恢复宽限+时钟回拨守卫 |
| `web/engine/ground25.js` | 241 | 2.5D 地面纵深纯逻辑：唯一纵深律（depth 0 远/地平线 40%H .. 1 近/底边，scale 0.52→1.16 凸曲线），漫游/追光标纵深、跳高 depth 律 jumpPhysicsAt/normalizeImpact（R75）、跳跃影子分离、食物爪印深度排序 |
| `web/engine/display-layout.js` | 255 | R24 多显示器/DPI 几何纯逻辑（UMD，渲染层与主进程共用）：DPR 上限 3+背板像素预算、切屏比例迁移（边缘/地面锚定、副宠保间距翻边）、面板/菜单/气泡定位、跟随光标所在屏停留判定 |
| `web/engine/secondary-motion.js` | 413 | R2 次级运动弹簧链（耳/尾/帽/围巾） |
| `web/engine/spatial-play.js` | 783 | R1 空间玩法（爬墙/挂顶/坐边/爪印/风滚草）纯逻辑 |
| `web/engine/action-director.js` | 3300 | 动作导演：优先级层、凝视/躲避、idle 变体、打盹、R14 步态积分、R20 表情谱接线+预备/收势审计 |
| `web/engine/condition-dsl.js` | 455 | R3 行为条件 DSL（无 eval） |
| `web/engine/behavior-validator.js` | 807 | R3/R8 行为/台词校验器 |
| `web/engine/behavior-engine.js` | 937 | R3 数据驱动行为引擎（三级冷却/重复惩罚抽选） |
| `web/engine/pet-helpers.js` | 127 | R10 自 pet-engine 拆出：版本比较/日期解析等纯函数 |
| `web/engine/fx-sprites.js` | 106 | R10 自 pet-engine 拆出：食物/粒子像素绘制器（ctx 注入工厂） |
| `web/engine/default-prefs.js` | 90 | R60 默认档位表：默认开（钩子/音量反应）/一键可达（声音/跟随/安静）单一定义处，resolvePrefs 读时解析、存档值优先不迁移 |
| `web/engine/menu-bubble.js` | 321 | R18 自 pet-engine 拆出：右键菜单 DOM（构建/激活/定位/键盘导航/焦点恢复）+ 语音气泡 DOM（say/定位/定时），host live getter 注入，逐字搬移 |
| `web/engine/hot-update.js` | 370 | R32 自 pet-engine 拆出：云端热更新静默轮询+横幅（版本抓取 256KB 封顶/壳过旧守卫/安全自动重载/30 分钟轮询），host live getter 注入；R85 壳 IPC 版本探活（已验证包离源服务，旧壳/网页版相对 fetch 不变） |
| `web/engine/pet-engine.js` | 4557 | 宿主引擎：主循环（R25 单帧异常自愈+帧耗时统计）/物理/渲染编排/各子系统接线（god 文件，持续拆分中）；R77 团子驱动包络；R79 非追逐态 setFacing 喂入；R81 旧角色 id 归一落盘+贴纸开关迁移后删键 |
| `web/data/dialogue-pools.js` | 2437 | 核心台词池（双声线+neutral） |
| `web/data/behaviors-base.js` | 728 | 内置行为表（28 条，R65 删季节/节日/天气 talk） |
| `web/data/dialogue-expansion.js` | 405 | R23 台词扩充包：19 场景×双声线×6 句=245 句，宿主 concat 合并防复读（neutral 不借名角台词） |
| `web/data/dialogue-en.js` | 292 | R26 英文台词子集池：19 核心场景×团子4+橘子4+neutral2=190 句，与中文池同构可整包切换 |
| `web/data/dialogue-de.js` | 295 | R28 德语台词子集池：19 核心场景×团子4+橘子4+neutral2=190 句，与英文池同构可整包切换，neutral 不借名角台词 |
| `web/characters/registry.js` | 37 | 角色注册表（只剩团子+橘子，旧存档未知 id 回退团子） |
| `web/characters/cowboy-panda.js` | 958 | 内置角色：牛仔熊猫（团子） |
| `web/characters/orange-cat.js` | 111 | 内置角色：骨骼橘猫（橘子，id 沿用 pixel-cat 存档零迁移，type:'bone'） |
| `web/engine/bone-cat.js` | 2337 | R65 骨骼橘猫运动系统：贴纸描边/追光标跑跳翻滚拉伸/毛线球/姿态锚点（UMD 纯逻辑+canvas 绘制）；R76 setCeiling 矮窗净空律；R77 包络对表（蹲 80ms/落地 70ms 达峰+回弹叠加层/转身压缩 140ms/步频同表 setDrawScale/拉伸分档）；R78 远景细线下限+自动白边公式（定制宽逐字尊重）；R79 setFacing 单一转身状态机（追逐/非追逐共用包络、首帧同步、preserveTurn 入场、sleep/reduced 瞬翻）；R80 打字三档 tap 表（总长 0.44/0.49/0.54、峰 80/75/70ms、档位幅度/chase 率、pow 释放、共享通道闩锁、reduced 幅度×0.35）；R82 setIdleLieAfter（伙伴内禁用内部 7s lie 时钟） |
| `web/engine/action-system.js` | 128 | R71 统一动作规范真源：反应时机表/双角色演出映射/点击·滚轮·拖拽·闲置开关粒度门控；R82 PARTNER_IDLE_STAGES（45/150/300 同陪伴时机、站位演出） |
| `web/engine/pointer-partner.js` | 286 | R71 指针伙伴模式（默认关）：点击环+偏移爪印不盖点击位/光标旁站位死区/近拍远追几何；R82 边缘翻站（视觉净空）/闲置向外挪步/拖拽悬挂偏移+落点投影环/逐通道 teardown |
| `web/tools/registry.js` | 199 | 工具注册/生命周期（activateTab 深链） |
| `web/engine/first-run.js` | 118 | 首次体验纯逻辑：四工具目录/使用记录清理/首次一分钟披露文案（R83 双版三感知：光标/打字点击滚轮节奏/音量键） |
| `web/engine/save-vault.js` | 668 | R21 产品守成纯逻辑（UMD）：全存档备份格式+CRC32 校验/恢复计划 + 设置搜索目录 + 快捷键目录/校验/匹配（R44）；R81 LEGACY_DEAD_KEYS 死键清理（导出排除/导入丢弃报告/恢复 purgeLegacy 分列）+ 未知键导入 512KB 上限 |
| `web/tools/settings-care.js` | 743 | R21 宿主（非页签）：换装页设置搜索框 + 存档备份/恢复预览二段确认 + 快捷键改绑捕获、全局同步与聚焦回退分发（R44） |
| `web/tools/pomodoro.js` | 566 | 工具：专注番茄钟（高级单列） |
| `web/tools/water.js` | 180 | 工具：喝水提醒（高级单列） |
| `web/tools/todo.js` | 365 | 工具：待办清单（高级单列） |
| `web/tools/wardrobe.js` | 685 | 设置一屏（角色/大小/安静/音效/跟随/语言）+高级导航接线；偏好/设置搜索+存档挂载点在高级折叠内 |
| `web/css/style.css` | 1559 | 设计系统样式（昼夜主题，R65 删游戏层规则+工具箱极简覆盖） |
| `scripts/release-manifest.mjs` | 90 | 发布清单生成/校验（SHA-256；重生成时删除失效旧签名并警告） |
| `scripts/sign-manifest.mjs` | 132 | R39 Ed25519 清单签名/校验：载荷覆盖 version/minShellVersion/indexSha256/逐文件哈希（与 main.js 逐字节一致、黄金向量锁死），私钥只从 CI secret 或仓库外文件读、拒绝仓库内私钥，不生成真实密钥；壳上限 256 文件（旧 64 已小于真实清单 73） |
| `scripts/anim-qa.mjs` | 281 | R33 动效实机前可验证门禁（零依赖只读）：弹簧 dt 矩阵/跨帧率一致、反应包络连续性+needsFullFrame 不变量、步态相位与参数扫频连续、表情连续、确定性姿态回放哈希、导演 tick 预算，`npm run anim` / `--json` |
| `scripts/perf-audit.mjs` | 236 | R25 性能实测审计（零依赖只读）：启动脚本体积/gzip/V8 解析中位数、子系统 tick 对 perf-budget 门禁、10 万混合 tick 长跑堆增长、有界结构清单，`npm run perf` / `--json`；R84 载荷上限/帧档矩阵/光标轮询下限+静止去重/脏区占比确定性门禁、骨骼 idle tick（min-of-batches）、堆门禁仅 --expose-gc 时绑定 |
| `scripts/smoke-check.mjs` | 271 | 全功能走查清单自动化（零依赖只读）：四工具注册/加载序与版本戳/核心流程纯逻辑/README·changelog 一致性/发布红线，逐项 PASS/FAIL，`--json` 机器读，`npm run smoke` |
| `docs/index.html` | 320 | 落地页（Hero 活舞台/陪伴工具/隐私/FAQ，中英德三语） |
| `docs/playground.html` | 98 | 动作墙（13 动作木牌由 stage 注册表生成、倍速/日夜） |
| `docs/privacy.html` | 102 | R11 隐私说明（封蜡信：本地优先+热更新一处联网如实披露） |
| `docs/assets/site.css` | 217 | R11 canonical tokens（对账 §5）+ 落地页/动作墙样式，零外部请求 |
| `docs/assets/stage.js` | 785 | R11 共享活舞台：复用 cowboy 程序化 draw + 骨骼橘猫，13 动作时间线、拖拽抛掷 |
| `docs/assets/site.js` | 247 | R11 站点接线：语言切换、下载/复制链接、动作墙生成、快捷键 |

## 拆分进度（REFACTOR-PLAN 对照）
- R10 第一刀：town-catalog（目录数据）、sprite-maps（像素图）、pet-helpers（纯函数）、
  fx-sprites（FX 绘制器）、perf-budget（性能单一事实源）——全部逐字搬移、行为不变。
- R18 第二刀：menu-bubble（右键菜单+语音气泡 DOM 269 行逐字搬移，自由变量改
  host.* live getter、反向替换逐字校验，pet-engine 7299→7070，新天花板 7100）。
- R32 第三刀：hot-update（热更新轮询+横幅 257 行逐字搬移，自由变量改
  host.* live getter、反向替换逐字校验，pet-engine 7100→6870，新天花板 6900）。
- R65 游戏层整删（小镇/双宠/通缉/邮局/电报/仪式/季节连代码）。
- 2026-12-28 付费+自留形象+导入管线整删（license/commerce/importer/pet-pack/pack-host/sprite-anchors/lilith/reborn 连代码），只剩团子+橘子、全部免费；pseudo-rig 步态拆为 gait.js，commerce 非付费部分拆为 release-info.js。
- R69 配件系统整删（sprite-maps.js 连文件删）+ 更新日志/反馈框移出工具箱（只留 docs 页）。
- 仍为 god 文件：pet-engine（宿主接线+物理+渲染编排）、action-director、
  action-director、main.js。
- 单文件目标（REFACTOR-PLAN DoD）：核心 ≤350 行、工具 ≤300 行——远未达成，渐进推进，
  每刀必须测试护航+逐字搬移或等价重构，不大爆炸重写。
