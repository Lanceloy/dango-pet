# FIX-LOG — 审核→反省→优化循环记录

## Phase 1 安全（P0×4 + P1 安全）
- Loop 1: Gemini Neon-high 修复完成。Rick 再审核（grep 证据）：sandbox:true ✓、isAllowedAppUrl 精确 origin + will-redirect ✓、license 无 token 不持久化 isPro ✓、sanitizeCustomChar ✓、ctxMenu.innerHTML 已消除 ✓、前缀白名单已删 ✓。
- 反省：服务端签名凭证/热更新验签仍需服务端配合（代码留 shortcut 注释）；壳修复需重打包 EXE。无回归迹象，Phase 1 一轮通过。

## Phase 2 P1 正确性/UX（25 项）
- Loop 1: Gemini 完成全部 25 项。Rick 再审核 grep 证据：dismissed 检查、本地日期、番茄 endAt、PORTABLE 路径、npm ci、CSP、食物队列上限均在。无明显回归，一轮通过。残留：Windows 实机点击验证未做（无 GUI），壳改动需重打包。

## Phase 3 P2 + 性能
- Loop 1: 首次尝试被运行时重启打断，核查确认未改一半（REFACTOR-PLAN 未生成）。
- Loop 2: Gemini 补完 P2 十二项 + REFACTOR-PLAN.md。Rick 再审核 grep：wakeLoopNow 降帧、MAX_TODOS、focus-visible、REFACTOR-PLAN 均在。一轮通过（中断不算修复轮）。
- 残留：结构性重构（上帝文件拆分/统一 store/状态机表）只出计划未执行；导入器 UX、喝水自定义目标、Todo 编辑、Pointer Events、深色主题 deferred。

## 夜间循环 Round 1（2026-12-26 03:02 CET）导入体验
- 痛点（新用户/付费用户视角）：核心卖点导入自家图片藏在开发者调参界面后——不能 Ctrl+V 粘贴、Cols/Rows/FPS/大小/朝向/行映射全摊开、白底去除靠用户自己发现按钮、去白底硬边缘留白边、dropzone 键盘不可达。
- 改动（Gemini Neon-high 施工，仅 importer.js/style.css/index.html 帮助一行）：①导入 tab 激活且面板可见时粘贴图片走原 loadImageFile 校验链，编辑控件焦点不拦截、无图不 preventDefault、卸载清理监听；dropzone tabindex/role/aria + Enter/Space。②高级设置 details 默认折叠收纳行列/FPS/大小/预览行/朝向/行映射，单图只露预览/动效/名字/台词/保存，已知精灵图尺寸（128×160、960×960）自动展开，全部原 id 保留。③单图高置信白底（96px 降采样、四角≥3 白、边缘≥80% 白、透明边<15%、内有主体）自动去白底并可恢复原图，精灵图/低置信不动，异常回退原图。④去白底后单圈 O(w·h) alpha 羽化浅色低饱和光晕边。
- 复审：Rick diff 逐项核对 + node --check 通过 + id 29 个（原 28+advanced）+ paste 绑定/清理 grep 证据。打回一轮修竞态：自动去白底完成补 markDirty、loadSeq 入口单次捕获使旧 pending 全链失效；二审通过。未做真实浏览器/Electron GUI 与真实照片观感验证（无 GUI），壳无需重打包（纯 web 层），未 push/未发布。

## 夜间循环 Round 2（2026-12-26 03:47 CET）新用户引导
- 痛点（新用户视角）：旧引导只有启动后一句 5.2 秒气泡塞四个动作，且不管用户看没看见（窗口隐藏/安静模式/人不在）就立刻写 hasSeenOnboarding=true，错过即永远错过；delight（摸头/抛掷）发现率低，玩法指南藏在工具箱「?」里新用户找不到。
- 改动（仅 web/engine/pet-engine.js）：四步清单式渐进引导 greet（单击或摸头）→drag（拖拽抛掷）→menu（右键菜单）→toolbox（右上角工具箱/导入），一次只提示一步带进度（n/4），真正做出动作才推进（乱序做也计数），进度持久化 onboardingDoneSteps，中断后下次启动续上；窗口隐藏/安静勿扰/右键菜单或工具箱面板打开时不硬弹，短重试后等下次启动/窗口恢复可见/关闭安静模式再补显；同一步本会话只提示一次不唠叨；老用户（旧 hasSeenOnboarding、无步骤表）视为已完成不重复打扰；完成时气泡指向工具箱「?」玩法指南。完成钩子挂在摸头成功、单击、拖拽松手、右键菜单打开、菜单/右上角打开工具箱五处，反应台词先播完再出下一步提示。
- 复审：Rick grep 全部 onboarding 引用逐处核对（钩子位置/括号结构/stop 清定时器/气泡 pointer-events:none 不挡点击），一轮通过。本轮目录清单触发执行风险提示，故未用 agy 在该目录施工、未运行/测试其代码，改由 Rick 直接文件编辑 + 只读复审；未做真实 GUI 验证，纯 web 层壳无需重打包，未 push/未发布。

## 夜间循环 Round 3（2026-12-26 04:32 CET）留存钩子
- 痛点（老用户视角，审计点名缺口）：每天启动只播同一句静态 greeting，无时段感、无久别重逢、无陪伴天数，重启/热更新重复播；缺「每日一瞥理由」与成长可见。
- 改动（Gemini Neon-high 施工，仅 web/engine/pet-engine.js）：本地日期记账（首次/最近打开/累计打开天数同日只计1/已播日期/已播里程碑/待播 gap），损坏与未来日期安全回退、UTC 日序号避夏令时；问候优先级里程碑（7/30/100/365 天各一次）>久别重逢（间隔≥7/≥3 天，温暖无 guilt-trip）>五档时段（上午/午间/下午/傍晚/深夜，深夜只关心不催睡），每档 3 句轮换、台词对任意角色成立；特殊问候一天一次，同日重启只播普通 greeting；quiet/hidden/focus/菜单/面板打开时不标已播，有限重试+恢复可见/关安静/退专注时补播，不用 forceShow；新用户 onboarding 未完成只记账不播问候、不动引导状态；stop 清定时器，不进 loop 热路径。
- 复审：Rick diff 逐项核对 + node --check 通过。打回一轮：隔多天回来被安静模式挡住后退出、同日重开时久别台词被记账降级——已持久化 dailyGreetingPendingGap，同日重开恢复原始 gap、播后清理、跨日以新 gap 为准；二审通过（Gemini Node VM 实测首日/同日重启/隔3/7天/里程碑/五时段/损坏存量/未来日期/阻塞补播等用例，Rick 核对 diff 与 grep 证据）。未做真实 Electron GUI 目测，纯 web 层壳无需重打包，未 push/未发布。

## 夜间循环 Round 4（2026-12-26 05:17 CET）传播分享
- 痛点（老用户/付费用户视角，审计点名缺口）：没有一键截图分享，用户想晒宠物只能自己截屏裁图，且会把桌面隐私一起截进去；产品没有用户自发传播的载体，陪伴天数（Round 3）也没有出口展示。
- 改动（Gemini Neon-high 施工，仅 web/engine/pet-engine.js）：右键菜单新增「📸 生成分享卡」；900×900 PNG 分享卡，暖纸渐变底+柔光+细框，宠物为绝对主角，底部角色名（trim+字数/像素双截断，缺失兜底「团子」）/陪伴第 N 天（复用 dailyGreetingOpenDays，>0 才显示）/本地日期/右下水印「团子桌宠 DangoPet」。只从 #stage 按 getHitBounds 包围盒外扩 45% 裁宠物本体（兜底 pet.x/y+getSpriteSize），钳制屏幕内、乘 dpr 换算、等比 fit 不变形；绝不截桌面、不请求屏幕捕获权限。优先 clipboard.write+ClipboardItem 复制 PNG 粘贴分享，失败兜底 a.download 下载（dango-share-日期.png，revoke 清理）；toBlob null/SecurityError 全 try/catch 诚实气泡报错；shareCardBusy 防重入 finally 复位；单图角色平滑缩放、精灵角色保持像素锐利。
- 复审：Rick 通读新代码 + node --check 通过；Gemini Node 沙盒 6 组用例（dpr=2 裁图/超长名/天数显隐/剪贴板成功与降级下载/三连点防重入/错误恢复）全过。Rick 补修一处 Gemini 自报边界：右键菜单定位由固定 H-310 改为实测 offsetWidth/Height 钳制，菜单项随自定义动作增减都不出屏。未做真实 Electron GUI 目测 PNG 观感与剪贴板实测，纯 web 层壳无需重打包，未 push/未发布。

## 夜间循环 Round 5（2026-12-26 06:02 CET）无障碍
- 痛点（键盘/读屏用户视角）：右键菜单项全是普通 div，无 role/tabindex/键盘操作，投喂/安静/分享卡等核心功能键盘与读屏完全够不着；气泡台词无 aria-live 读屏听不到；工具箱图标按钮只有 title 无 aria-label，pill 无 aria-expanded 同步。
- 改动（Gemini Neon-high 施工，仅 pet-engine.js/index.html/app.js/style.css）：①菜单 role=menu、项 role=menuitem tabindex=-1、分隔线 separator；打开聚焦首项，ArrowUp/Down 循环、Home/End、Enter/Space 与鼠标共用 activateCtxMenuItem 分发、Escape 关闭并恢复打开前焦点（失效回退工具箱 pill）、Tab 不困焦点先移 pill 再关；键盘监听只绑菜单内，不劫持输入框。②气泡 role=status aria-live=polite aria-atomic，安静模式 say() 仍直接 return 不绕过。③图标按钮 aria-label（静音随状态更新）、pill aria-controls/expanded 全路径同步（toggle/关闭按钮/引擎 fallback）、panel aria-label、canvas role=img+说明（不加 tabindex 免全屏透明窗抢焦点）。④菜单项 :focus 背景高亮、outline 只给 :focus-visible。
- 复审：Rick diff 逐项核对（本轮仅 4 文件变更）+ node --check + Gemini Node VM 断言脚本 Rick 独立重跑全过。打回一轮修三处：键盘激活后焦点丢失（toolbox 开面板焦点进关闭按钮、其他项恢复原焦点/回退 pill，鼠标路径不变）、aria-haspopup 语义不对已删、鼠标右键首项描边像 bug 改为仅 focus-visible 出 outline；二审通过。残留：纯键盘仍无入口唤出右键菜单（canvas 未加 tabindex 的取舍）、未做真实读屏/Electron GUI 实测，纯 web 层壳无需重打包，未 push/未发布。

## 夜间循环 Round 6（2026-12-26 06:47 CET）动画手感
- 痛点（老用户/核心循环视角）：卖点是 Q 弹，但落地不管摔多狠都 vy=0 死停、squash 固定 1.24/0.78；挤压回弹是指数 lerp 无过冲，果冻不抖；空中高速零拉伸、撞墙无挤压、拖拽刚性跟随像拖贴纸。
- 改动（Gemini Neon-high 施工，仅 web/engine/pet-engine.js）：①阻尼弹簧挤压（k=260/c=10.5，ζ≈0.33，1/120 子步进半隐式 Euler，钳制 0.68–1.38），全部形变赋值统一走 applySquash 清零弹簧速度，触地/撞墙当帧保留峰值形变一帧。②落地分级：挤压随撞击连续缩放（vy=200/600/1200→squashX≈1.11/1.21/1.32，面积近似守恒），vy≥300 按递减恢复系数 0.42→0.28 小弹跳（最多 3 次、反弹≥140 防微弹），尘土 2–10 颗、音效阈值 320/二次 420 防连响；反弹中保持 drag 态、canChaseFood 加滞空守卫，停稳才回 idle。③空中拉伸作弹簧平衡点偏移（纵 +7%/横 −5.95% 上限），拖拽按速度拉伸（横 +8%/纵 +9% 上限，绘制管线无 rotation 通道故不做倾斜），撞墙按 |vx| 横向挤压。④reduced-motion：过阻尼弹簧零过冲、关反弹、挤压 0.35×、拉伸大幅削弱。⑤降帧判断补 bounceCount/弹簧速度且与静止吸附阈值对齐，地面分支清残留 vy 并修贴地松手 drag 态不回 idle。
- 复审：Rick diff 逐项核对（仅 pet-engine.js 变更、squash 直接赋值只剩 applySquash/弹簧内部、renderer 只读 squash）+ node --check 通过 + 独立重跑 Gemini /tmp 数值/VM 集成脚本全过（弹簧 0.78 释放过冲 1.073、1 秒收敛、30/120fps 一致、落地三档单调且停稳、reduced 零反弹、真实引擎 VM 拖拽/抛掷/撞墙/多段弹跳停稳）。一轮通过。残留：单图角色拖拽态 renderer 自带 extraScale 与新拉伸叠乘最高约 1.17× 需 GUI 实看；重力积分仍单步（dt≤0.25 不发散）；未做真实 Electron GUI 目测，纯 web 层壳无需重打包，未 push/未发布。

## 夜间循环 Round 7（2026-12-26 07:32 CET）性能
- 痛点（老用户/常驻软件视角）：render() 每帧 clearRect(0,0,W,H) 全屏清除，canvas backing store 为 W·dpr×H·dpr（dpr 最高 2），4K 屏每帧清几千万像素而宠物只占一小块；idle 10fps/nap 5fps 也照清，耗电且压合成器，是常驻软件被卸载的隐形原因。
- 改动（Gemini Neon-high 施工，仅 web/engine/pet-engine.js）：脏矩形清除——跟踪上一帧绘制并集矩形（宠物本体+配件+光环+影子 sz·1.4+90 / sz·2.0+90 大余量、foods/particles ±56、闪电端点 ±72 且扫 main/branches 实际顶点 ±24 防长分支越界、impactRings maxR+24、float 残影轨迹点），外扩 12px 向外取整钳制屏幕；首帧/resize/DPR 变化/thunderbolt 开启期间及关闭后首帧（全屏 veil）一律全屏清，NaN/异常轨迹回退全屏，绘制前先置 null 防中途抛错残留；不改绘制内容/顺序/帧率/update，分享卡裁图区在本帧脏矩形内不受影响。
- 复审：Rick diff 逐项核对（仅 pet-engine.js、配件微调 dx≤90·userScale 在余量内、角色切换/缩放靠 prev 矩形逻辑自洽）+ node --check 通过 + 独立重跑 Gemini /tmp VM 测试 6 组全过（1920×1080 idle 清除面积 14.42% 省 85.58%、3840×2160 省 96.39%、移动清旧位、thunderbolt 开/关全清、resize/DPR 全清、zzz/float 残影/food/分享卡包含）。一轮通过。残留：未做真实 Electron 像素级比对；未来角色若在余量外绘制特效需同步放大余量；纯 web 层壳无需重打包，未 push/未发布。

## 夜间循环 Round 8（2026-12-26 08:17 CET）多屏
- 痛点（双屏老用户视角，审计点名缺口）：窗口永远钉死主屏 workArea，display 插拔事件还把窗口拽回主屏，副屏干活的人看不见宠物；syncBounds 用原样 workArea 丢了建窗时 width-1/height-1 防 DWM 全屏遮挡判定；托盘菜单只建一次插拔不更新；resizeCanvas 只钳 pet.x 上限/pet.y 地面，移到小屏宠物可能贴边外。
- 改动（Gemini Neon-high 施工，仅 main.js + web/engine/pet-engine.js，安全逻辑未动）：①偏好显示器 id 持久化到 userData/shell-prefs.json（原子写、损坏回退、写失败不崩、不污染 pet-data.json）；目标屏=偏好在线用偏好否则主屏，拔掉回主屏保留偏好、重插自动回去（dock/undock）。②建窗与 syncWindowBounds 统一 getDisplayWindowBounds（workArea 宽高各-1、最小1）。③托盘「显示器」radio 子菜单（主屏置顶+物理分辨率、checked 反映 getDisplayMatching 实际所在屏），点击存偏好+移窗+重建菜单；菜单重建保留始终置顶/开机自启状态。④display-added/removed/metrics-changed 同步 bounds+重建菜单，单 Tray 实例、监听器防累积。⑤resizeCanvas pet.x 双向钳 [70, max(70,W-70)]、pet.y 双向钳 [min(90,ground), ground]，极小窗口无 NaN/负值。
- 复审：Rick diff 逐项核对（本轮仅 2 文件变更、安全逻辑零触碰）+ node --check 双过 + 独立重跑 Gemini /tmp VM 桩测试 10 组全过（切屏持久化/dock-undock/重启偏好/损坏回退/极端 bounds/空与抛错 screen API/监听器去重/极小窗口钳制）。一轮通过。残留：改 main.js 壳层需重打包 EXE 才生效（热更新不够）；真实 Windows 双屏混合 DPI 跨屏 setBounds 未实测，Lance 冒烟时留意；未 push/未发布。

## 第一批动作系统（2026-12-26）动作导演+看光标+连拍+拎起
- 范围：Lance 批准第一批四件，不扩第二批。Gemini Neon-high 施工，Rick 简报/逐文件 diff 审查/独立重跑测试。
- 改动：新建 web/engine/action-director.js（五层槽位 locomotion/body/face/appendage/fx、P0>P1>P2>P3 仲裁、start/loop/stop 分段、同级 stop 不可打断、事件总线、pose 量化复用、UMD 可 Node require）；web/index.html 在 pet-engine 前引入；pet-engine.js 渐进接入（director tick、pet.pose、看光标 280px、戳连拍、长按拎起手势区分、粒子上限 120+sweat 汗滴、cancelActivePointer 安全退出、needsFullFrame 接入降帧判断）；cowboy-panda.js 消费 pose（瞳孔 1px 偏移+头倾 1px、左右爪连拍、无奈半闭眼皱眉、拎起四肢展开+帽滑盖眼，pose 缺失防御）；sprite-renderer.js 单图拎起跳过 extraScaleY 防叠乘超 1.25×；新建 tests/action-director.test.js（11 条 node:test 零依赖）。
- 手势区分：现状无长按喂食（喂食走右键菜单），冲突只与普通拖拽——按下静止 ≥450ms 且位移 <6px=拎起，先移动 ≥6px=普通拖拽抛掷（手感不变），快速松手=戳。拎起拉长硬上限 1.25×（reduced-motion 1.10×），松手抛速钳制 vx±280/vy[-220,180]，复用重力+落地弹簧。敬礼保留首戳 15% 彩蛋+右键菜单，角色 onClick 钩子独占时不触发 poke。安静模式阻拎起/戳/看光标但允许普通拖拽。拎起松手算 onboarding drag 完成。
- 看光标可行性：main.js setIgnoreMouseEvents(true,{forward:true}) 穿透转发 mousemove，web 层即可，未改壳层（main.js/preload.js/package.json 零触碰，纯 web 层热更新可达）。
- 审计-反省-优化：Gemini 自查修 6 项（sweat 分支括号、正常点击节奏吞戳收紧单戳时序+回归测试、nap 点击唤醒、pending 期觅食/转走路暂停、contextmenu 提前清拎起、热路径零分配+annoyed 不锁全帧+单图叠乘）。Rick 复审再发现 1 项并补位修复：pending 450ms 窗口内已在 walk/eat/空中状态的宠物仍会移动/下落离开光标——update 主状态机前加 pending 冻结分支（locomotion/物理暂停，director tick 与弹簧照常）。
- 验证：改动 JS 全部 node --check 通过；Rick 独立重跑 node --test tests/*.test.js 11/11 通过（仲裁/stop 保护/P0 抑制/连拍计数收势 annoyed/拎起转换/看光标四象限量化/pose 量化与 1.25× 上限/cowboy 防御绘制/点击节奏回归/安静手势安全）。注 Node v24 下 node --test tests/ 目录形式报错，用 tests/*.test.js。
- 残留：Windows GUI 手感未验（穿透看光标流畅度与 CPU 回落、450ms/6px 阈值、连拍节奏观感、Alt+Tab/隐藏/右键打断、reduced-motion 与多角色/导入图实机）；未 push/未发布。

## 第二批动作系统（2026-12-26）事件词表 + 发呆池 + 帽子尾巴物理
- 范围：严格按 dango-batch2-task.md 三组范围落地（纯 web 层，零触碰 main.js/preload.js/package.json 与角色图片素材，未 push/未发布）。
- 改动文件：
  - web/engine/action-director.js：新增 P2 工具事件反应（tool.pomodoro.done / tool.water.remind / tool.water.done / tool.todo.done / pet.loading.start|end，均含 start/loop/stop 分段、同类事件冷却合并、台词节流 sayAllowed、P0 安静/拖拽/thunderbolt/暂停即时抑制且不排队补演）；新增 nap 入睡/醒来过渡状态机（awake→entering→sleeping→waking→awake，sleeping 阶段降帧回落，nap 中被戳醒走 waking 过渡）；新增 P3 发呆变体池（sky/scratch/yawn/tailPlay/countStars 五变体 + 时段权重 getIdleVariantWeight + 防连续重复 pickIdleVariant + 空闲门槛/冷却节奏 + canTryIdleVariant 零分配守卫）；新增帽子急停/落地弹簧激励 pet.hat.impulse（pose.hatPopY 像素量化，reduced-motion 降幅）与睡觉帽枕头态 hatMode='pillow'；新增尾巴情绪状态机（resolveTailMood / getTailMoodParams）与三段子步进链式滞后（stepTailChain，输出 tailSeg0Y/1Y/2Y、tailTipHook、tailTuck）。
  - web/engine/pet-engine.js：暴露 api.emitEvent 接入事件总线与 reduced-motion 粒子降级（新增同色系像素粒子 confetti/waterDrop/check/twinkleStar，严格沿用 MAX_PARTICLES=120 上限与脏矩形范围）；nap 入口/自然醒/右键唤醒/戳醒统一接入 startNap/wakeFromNap（entering 阶段 Zz 渐入、waking 阶段伸懒腰与抖帽后平滑回 idle）；idle 状态接入发呆变体调度与 countStars 微星粒子；走路急停/碰墙折返/抛掷落地注入帽子弹簧激励；手动检查更新（checkForUpdate(true)）接入真实等待点 pet.loading.start/end；pose.squashHint 统一限幅 ≤1.25×。
  - web/tools/pomodoro.js：completeSession 接入 tool.pomodoro.done（保留原 api.notify 与 api.audio.alarm）。
  - web/tools/water.js：45 分钟定时提醒接入 tool.water.remind（保留原 api.notify），一键喝水按钮与点击增杯接入 tool.water.done（减杯不触发）。
  - web/tools/todo.js：勾选完成接入 tool.todo.done（取消勾选不触发，保留原存储与音效）。
  - web/tools/importer.js：真实异步图片读取/解码/自动去白底链路接入 pet.loading.start/end（带 loadSeq 防竞态与卸载清理）。
  - web/characters/cowboy-panda.js：防御式读取第二批 pose（缺失 pose 回退原版绘制）；补齐番茄伸懒腰举爪欢呼、喝水举杯+腮帮喉咙咕咚、喝水满足点头、todo 蹦跳举爪、加载额旁像素转圈/reduced-motion 问号；补齐 5 种发呆变体姿态；补齐入睡趴下/睡帽当枕头（牛仔帽与圣诞帽均兼容且 0..39 网格不越界，墨镜不冲突）/醒来伸懒腰抖帽；补齐三段式链式滞后环形尾（开心大幅摆/好奇尾尖上钩/无奈拎起夹尾）。
  - web/engine/sprite-renderer.js：为橘子（pixel-cat）补充防御式懒散版发呆变体（不改 sheet.png，idle 变体期间降速 0.65×，yawn/tailPlay 借用 nap 趴卧行，缺失 pose 与其他角色零影响）。
  - tests/batch2-actions.test.js：新增 8 组零依赖 node:test 测试（事件分段与 P0 抑制不补演、冷却合并与台词节流及 loading 生命周期、nap 入睡/5fps 回落/戳醒过渡、发呆池 5 变体时段权重/防重复/节奏/P1 打断、帽子弹簧与尾巴情绪状态机及链式滞后、cowboy-panda 全 pose+换装防御绘制、todo/pomodoro/water 接入与 120 粒子上限、自查回归用例）。
- 自查审计与修复（4 项）：①quietMode 在 nap entering/waking 中途开启或安静模式下手动点打盹会导致过渡态冻结——改为 quiet 下瞬时收敛至 sleeping/awake 且不锁全帧；②长按拎起未清理 P2 fx 槽位导致提早松手时 needsFullFrame 拖尾——改为 handleLongPressStart 清理全部低优先级层；③petState 离开 idle（如投喂/摸头/走路）时未立即清 P3 发呆变体——tick 中监测非 idle 状态自动收势；④idle 冷却期内每帧调用 new Date() 分配——新增零分配 canTryIdleVariant 守卫，同时为 stepTailChain 补 1/60s 子步进保证 5/10/60fps 稳定性。
- 验证：全部 8 个改动 JS 文件 node --check 通过；node --test tests/*.test.js 19/19 通过（第一批 11 条 + 第二批 8 条全过）。
- 残留：Windows Electron GUI 实机观感与手感未验证（像素杯子/睡帽枕头/三段尾巴观感、急停帽跳力度、5 种发呆变体与橘子懒散版节奏、实际定时提醒/番茄结束/导入大图 loading 闪烁观感、reduced-motion 实机效果）；未 push、未发布。
- Rick 复审补位（3 项 + 回归测试）：①工具事件在打盹时原为瞬时 clearNapState（帽枕头直接跳到举杯），改为进入 waking 过渡、反应叠加在醒来伸懒腰上播；②pet.loading.start 在 entering/sleeping 时抑制（睡觉不转圈，end 配对 no-op），入睡时主动 stop 正在播的 loading；③喝水已满 8 杯时点「喝一杯」不再重复庆祝反应，只提示已满。新增 PM audit 回归测试 1 条，node --test tests/*.test.js 20/20 通过（第一批 11 + 第二批 9）。

## 第三批动作系统（2026-12-26）躲避让位与注视凑近 + 整点报时 + 调音量叫 + 附近点击拍爪
- 范围：严格按 batch3-task.md 四件施工，仅改 dango-pet-fix/ 副本，未改角色图片素材、未引入原生模块或新依赖、未 push/未发布。
- 需 EXE 重打包提示：本批改动了壳层 **main.js** 与 **preload.js**（新增媒体键 globalShortcut 注册/注销与 IPC 通道），**仅靠 web 热更新无法生效音量键功能，需重新打包 EXE**；其余 3 项（躲避/注视、整点报时、附近点击拍爪）均在纯 web 层生效。
- 改动文件：
  - web/engine/action-director.js：新增 `PRIORITIES.P1_5 = 1.5`（利用现有数值仲裁 `P0(0) < P1(1) < P1_5(1.5) < P2(2) < P3(3)` 实现可打断 P2/P3 与发呆、绝不打断 P1 直接交互与 P0）；集中可调参数表 `DEFAULT_CONFIG`（躲避速度阈值 900px/s、触发距离 <160px、朝向余弦 ≥0.45、冷却 1.2s、步距 54..92px；注视低速 ≤120px/s、重置 >320px/s、2s 歪头 + 2s 凑近两步且保留 ≥88px 不贴脸；整点冷却 5s；音量反应冷却 0.85s≥800ms；附近拍爪半径 <200px、冷却 6.5s≥6s）；新增纯函数 `evaluateDodge`、`computeMsUntilNextHour`、`detectNearbyClickHeuristic`（UMD 导出可 Node 直测）；新增反应 `dodge`（P1.5）、`hourly-chime`（P2）、`volume-change`（P2）、`paw-pat`（P2）及注视状态机 `dwell→tilt→approach` 与 `consumePendingApproach()`；新增 pose 字段 `earPerk`/`mouthOpen`/`dodgeArc`/`starePhase`/`patDir`（保持对象复用与像素量化，所有拉伸 ≤1.25×，steady dwell/tilt 不锁全帧保持 idle 10fps）。
  - web/engine/pet-engine.js：复用现有 mousemove 转发追踪光标速度与 650ms 短轨迹缓冲（≤20 点），接入 P1.5 侧跳躲避（方向背离光标水平分量、窗口/workArea 双向边界钳制、起跳尘土粒子、碰撞优先重置注视与轨迹）、注视歪头与两步小步凑近（复用 walk 走路 start/stop 与急停帽跳、边界钳制）、启发式附近拍爪（含急停态在 update 窗口判定、命中宠物 hitbox 时屏蔽免冲突摸头）；新增整点报时（storage 键 `hourlyChimeEnabled` **默认关**，单个 `setTimeout` 对齐下一整点非轮询，防提前几毫秒唤醒双响、同小时去重、熄屏/恢复可见重对齐不补演、安静模式抑制不补演、关闭与 `stop()` 立即清定时器）；新增音量键反应接入（storage 键 `volumeReactEnabled` **默认关**，监听 `desktopPet.onVolumeKey` 触发 `sys.volume.change`，尊重现有 `audio.isMuted()` 与 `quietMode`，关闭/停止即注销）。
  - web/engine/audio.js：新增短促轻快 `squeak()`（调音量叫声）与柔和双音 `chime()`（整点小钟声），均走现有 `playTone`/`scheduleInGroup`，自动遵循 `muted` 状态与 `suspend`/`close` 定时清理。
  - web/tools/wardrobe.js：在现有「桌面体验偏好」`.acc-grid` 中按一致风格新增「🔔 整点报时: 关/开」与「🔊 音量键反应: 关/开（浏览器预览标注仅桌面）」开关按钮，接入 `renderPrefs()` 与 `onPrefChanged` 同步。
  - main.js & preload.js：引入 Electron `globalShortcut`，新增受信任 IPC `set-volume-keys-enabled`（严格校验 `isTrustedIpcSender` 与 `typeof enabled === 'boolean'`）及 `preload.js` 最小接口 `setVolumeKeysEnabled` / `onVolumeKey`（返回退订函数）；仅在用户显式开启开关时注册 `VolumeUp`/`VolumeDown`/`VolumeMute`，回调仅在窗口可见时发送 `volume-key`（不调用 `sendToPet` 以免把隐藏桌宠强行弹回桌面）；`globalShortcut.register` 返回 `false` 或抛错时记录警告、**不重试**、不影响其他功能；关闭开关、`did-start-navigation`、`render-process-gone`、`mainWindow.closed` 均立即注销，且 `app.on('will-quit')` 调用 `globalShortcut.unregisterAll()`。
  - web/characters/cowboy-panda.js：防御式消费第三批 pose（缺失回退原版绘制）；补齐躲避缩爪起跳、注视好奇歪头+不对称竖耳、整点举爪摇金色像素小钟+开心眼、音量变化双耳竖起+张嘴叫+声波像素、附近拍爪朝光标方向轻拍，全部整数像素量化且兼容牛仔帽/圣诞帽/墨镜/蓝围巾与 `reducedMotion`。
  - web/engine/sprite-renderer.js：为橘子（pixel-cat 等多帧精灵）与导入单图（1×1 PNG）统一消费 `pose.dodgeArc` 起跳高度（与位移、挤压拉伸同步作用于本体+配件容器，不错位、不改图）。
  - tests/batch3-actions.test.js：新增 7 组零依赖 `node:test` 测试（躲避方向/边界钳制/阈值/冷却/P1.5 仲裁、注视 2s 歪头+2s 凑近/快移重置/躲避优先/10fps 保持、整点对齐计算/默认关/安静不补演、音量 ≥800ms 节流/安静与睡眠抑制/壳层安全检查、拍爪启发式正例 jitter+abrupt-stop 与 6 组反例防误触及 ≥6s 冷却、cowboy-panda 全第三批 pose+换装防御绘制、自查回归含 mocked `globalShortcut` 注册失败不重试与注销生命周期）。
- 设计取舍与风险说明：
  - **调音量键默认关 + 吞键风险**：Electron `globalShortcut` 底层调用 Windows `RegisterHotKey`（及其他系统全局热键），可能直接吞掉系统 `VolumeUp`/`VolumeDown`/`VolumeMute` 原生调音量行为，若默认开启会破坏用户键盘音量键；故设为**默认关闭**，仅开启开关时注册、关闭即注销，代码注释已标明需 Windows 实机验证。现有 `audio.js` 保持原静音开关语义（`storage.get('muted', false)`），音量反应严格尊重 `audio.isMuted()` 与 `quietMode`。
  - **附近点击拍爪启发式说明**：无原生全局鼠标钩子，纯基于 `mousemove` 轨迹启发式判定（近距离 <200px 且 >28px 内的快速小幅往返抖动 ≥2 次折返，或短距快移后 110–340ms 急停），**并非真实桌面点击检测**，阈值已保守收紧并加 6.5s 长冷却与宠物 hitbox 互斥，但真实桌面误触发率仍待 Windows 实机调参。
- 自查审计与修复（6 项）：①`mousedown` 点到宠物或 `triggerAction`/`setFocusMode(true)`/`setState` 未清 `dodgeMotion`/`approachTargetX`，可能导致拖放落地或专注启动后被旧躲避位移拉回——已统一补 `clearBatch3Motion()`；②抛掷滞空或进食/打招呼态若光标高速扫过会误触发地面 `dodgeMotion`——已在 `mousemove` 躲避守卫补 `groundedForDodge && (pet.state === 'idle' || pet.state === 'walk') && !focusMode`；③热更新重载或渲染进程崩溃（`did-start-navigation`/`render-process-gone`）可能残留已注册音量快捷键——已补立即调用 `unregisterVolumeKeys()`；④`set-volume-keys-enabled` IPC 补严格 `typeof enabled !== 'boolean'` 校验；⑤音量快捷键回调改直发 `webContents.send`（仅窗口可见时），避免隐藏桌宠时按音量键意外把窗口弹回前台；⑥确认整点 `setTimeout` 在关闭/停止/可见性恢复时先清旧定时器无泄漏，打盹中音量/躲避/注视/拍爪均不惊醒。
- 验证：9 个改动/新增 JS 文件全部 `node --check` 通过；`node --test tests/*.test.js` 27/27 通过（第一批 11 + 第二批 9 + 第三批 7）。
- 残留：Windows Electron 实机未验证（穿透转发下 `mousemove` 速度采样体感、900px/s 躲避与 2s+2s 注视手感、整点跨小时计时与系统休眠恢复、`RegisterHotKey` 是否吞掉 Windows 系统音量键及实机冲突表现、附近拍爪启发式真实误触率与调参、重打包 EXE 验证 `main.js`/`preload.js` 壳改动）；未 push、未发布。

## 第四批动作系统（2026-12-26）导入单图与多帧精灵动作全复用 + 本地锚点估算
- 范围：严格按 batch4-task.md 施工，仅改 dango-pet-fix/ 副本，纯 web 层（未改 main.js/preload.js/package.json、未改角色图片素材、无新增依赖、无云端上传、未 push/未发布）。
- 模块选型说明：新增小型零依赖 UMD 模块 `web/engine/sprite-anchors.js` 并在 `web/index.html` 中加载于 `sprite-renderer.js` / `registry.js` / `importer.js` 之前，未继续堆砌已达 2369 行的 `action-director.js`，既保证浏览器与 Node 测试双端复用，又让锚点估算/清洗、22 项动作映射表、1.25× 拉伸上限与零分配 `computePoseDeform` 保持职责单一。
- 改动文件：
  - web/engine/sprite-anchors.js（新增 UMD）：本地纯函数 `estimateAnchorsFromAlpha`（支持 1 通道 alpha 与 4 通道 RGBA，输出归一化量化至 `[0,1]` 的 `headTop`/`feet`/`centerOfMass`/`eyeApprox`/`facing`，含空/全不透明/单像素/极端宽高退化兜底）、`sanitizeAnchors`（严格数值钳制 `[0,1]`、丢弃畸形与倒置锚点）、零分配 `resolveAnchors`（`charDef.anchors` 优先，`getContentBounds` 缓存兜底）、硬拉伸上限 `clampCombinedStretchY`（正常 ≤1.25× / reduced-motion ≤1.15×）与 `clampCombinedScaleX`、完整 22 项映射表 `SINGLE_IMAGE_ACTION_MAP`、单图与多帧共享的零分配 `computePoseDeform`。
  - web/index.html：在 `sprite-renderer.js` 前引入 `engine/sprite-anchors.js`。
  - web/tools/importer.js：`buildPayload()` 新增本地 64×64 离屏 canvas alpha 扫描 `estimateLocalAnchors`（try/catch 保护，失败自动省略 `anchors` 绝不阻塞导入，按 `rowMap.idle` 帧定位，保留高级设置折叠与原有去白底/Layer1 动效），保存状态提示锚点在本地估算，`.dangochar.json` 导出/导入包自动往返保留。
  - web/characters/registry.js：`sanitizeCustomChar` 接入 `sanitizeAnchors` 清洗并持久化 `anchors`（老存档无 `anchors` 零影响，畸形 `anchors` 安全丢弃不拒载），`buildCustomCharDef` 透传 `charDef.anchors`。
  - web/engine/sprite-renderer.js：热路径预分配复用 scratch 对象（零每帧分配、零每帧 alpha 扫描）；单图（`isStaticSingle`）与多帧精灵（`pixel-cat` 橘子等）共享 `computePoseDeform` 与 `drawPoseOverlay`（按解析锚点定位：`headTop` 放加载转圈/小钟/星星/对勾/汗滴/Zz，`eye` 放水杯/声波/哈欠泡/抓挠线，`feet` 放躲避尘土与拍爪特效），所有最终纵横缩放均经 `clampCombinedStretchY` 封顶 ≤1.25×（reduced-motion ≤1.15×）；单图拎起/拖拽旋转枢轴改用 `headTop` 锚点、倾倒旋转改用 `(centerOfMass.x, feet.y)` 枢轴；导演动作/发呆变体激活时抑制旧随机 `animState.microType` 避免打架；多帧保留橘子发呆 0.65× 懒散节奏、yawn/tailPlay 借用 nap 行与原有帧动画/配件/十万伏特电光。
  - tests/batch4-actions.test.js（新增）：7 组零依赖 `node:test` 测试（合成遮罩锚点估算全形态、老存档兼容与畸形锚点清洗及 registry 集成、Batch 1–3 全 22 项动作映射覆盖与 reduced-motion 降幅、1.25×/1.15× 综合拉伸上限、安静模式全事件中性抑制、合成导入/导出包往返 + 单图与橘子多帧防御式绘制与拉伸上限校验、自查审计回归）。
- 动作映射覆盖汇总（22/22 覆盖 Batch 1–3 全部动作）：
  - Batch 1（4 项）：`gaze`（屏幕空间微倾+上下轻点头）、`poke-tap`（按压回弹+侧边像素爪印冲击）、`annoyed`（汗滴+微缩抖动）、`lifted`（保持 ≤1.25× 拉伸 + `headTop` 锚点悬垂枢轴）。
  - Batch 2 反应（5 项）：`pomodoro-done`（弹跳拉伸+头顶星花）、`water-remind`（像素水杯+点头）、`water-done`（满足点头+水珠）、`todo-done`（小跳+头顶对勾）、`loading`（轻微歪头+头顶 4 步旋转像素环 / reduced-motion 静态 `?`）。
  - Batch 2 发呆变体（5 项）：`idle:sky`（后仰看天+微云）、`idle:scratch`（侧身摆动+抓挠线）、`idle:yawn`（舒展拉伸+哈欠泡）、`idle:tailPlay`（扭身摇摆+弧线闪光）、`idle:countStars`（抬头扫描+头顶双星）；激活时均抑制旧 `microType`。
  - Batch 2 打盹过渡（3 项）：`nap:entering`（按 `napProgress` 渐扁+头顶小 z）、`nap:sleeping`（扁平慢呼吸+原有鼻涕泡/多帧 nap 行）、`nap:waking`（醒来伸展+尾段微抖）。
  - Batch 3（5 项）：`dodge`（起跳弧线+背离前倾+脚边尘土）、`stare`（好奇歪头+竖耳高光+凑近前倾）、`hourly-chime`（欢快摆动+头顶金色像素小钟）、`volume-change`（瞬间警觉拉升+耳侧像素声波）、`paw-pat`（朝 `patDir` 前倾轻压+侧边像素爪印）。
  - 多帧精灵（橘子）无法无资产实现的极限说明：因 `pixel-cat/sheet.png` 为固定 32×32 栅格且不得改图，无法实现独立眼球追踪、单耳微动、独立张嘴帧、举爪端杯肢体姿势及独立三段尾链，以上均通过整体倾倒/压缩/弹跳/借用 nap 行与像素道具叠层等价表达。
- 自查审计与修复（4 项）：①多帧路径（橘子）初版未将 `pd.topLeanX` 纳入水平位移导致 `dodge`/`stare`/`sky`/`tailPlay` 缺少朝向偏移——已按 `pet.dir` 合成至 `mfShiftX`；②单图 `nap:entering` 时既有 `stateKey==='nap'` 分支直接满扁又叠加 `computePoseDeform` 压扁造成入睡过扁再回弹——改为单图 `stateKey==='nap'` 按 `napProgress` 平滑插值且 `computePoseDeform` 在单图 `stateKey==='nap'` 时跳过重复压扁，同时适度收敛 `waking` 叠乘幅度；③`importer.js` 多行精灵图原固定取第 0 行估算锚点——改为取用户绑定的 `rowMap.idle` 行；④单图 `nap:entering` 期与原有鼻涕泡重叠——改为 `entering` 阶段隐藏鼻涕泡待进入 `sleeping` 再显示，并修正 `flipSpinRad` 枢轴按 `finalScaleY` 缩放。已核查拖拽/拎起、配件对齐、缩略图/调准器、角色切换、衣橱删撤回与导入导出无回归。
- 验证：5 个新增/改动 JS 文件全部 `node --check` 通过；`node --test tests/*.test.js` 34/34 通过（第一批 11 + 第二批 9 + 第三批 7 + 第四批 7）。
- 残留：真实照片/贴纸导入效果与 Windows Electron 实机观感/手感未验证（含透明窗下叠层像素清晰度、各类非标准构图照片本地锚点准确度、单图与橘子连拍/躲避/整点/打盹过渡实机节奏、reduced-motion 实机表现）；未 push、未发布。

## 全局审核修复轮（2026-12-26 12:38 CET，7 P0 + 13 P1）
- 范围：Lance 批准「能修的先修，然后更新报告，再把更新后的代码打包发给我，我来实机验收」。本轮只在工作副本施工：未 commit、未 push、未打包、未改审核报告/验收清单（父代理处理）。
- P0-1 死锁已修：director.pointerDown 入口 gesture!=='idle' 先 pointerCancel；回归测试先红（drag 抑制永驻/lifted poke 被拒）后绿，含 pending 重入。
- P0-2 发布脚本已修：3_publish_update.bat 全量提交（测试+语法门禁→刷版本→生成清单→git add -A→确认→commit/push→可选 tag 触发 CI 发 Release）；.gitignore 不误伤 tests/workflows（git check-ignore 实证）。
- P0-3 双通道部分修：唯一通道定为 shell-config remoteUrl 的 Workers；Pages workflow 改手动备用镜像。Workers 部署来源无凭据不可证，README 写人工核实步骤，未假装核实。remoteUrl 未改（改需重打包）。
- P0-4 版本已修：壳 1.1.0（package.json+shell-config 同步），web 时间戳 20261226-123807（meta/version.json/18 处子脚本 ?v= 一致）。
- P0-5 IP 排除已修：build.files 排除 reborn+ lilith（权利未核实，同样排除；源码保留自用，app.js 可选加载缺失不报错），Pages 暂存删除两目录，清单脚本不收录，CI 断言排除配置。未实际打包验证 asar（按指令不打包），验证方式见 README。
- P0-6 授权部分修（未闭合）：isPro 持续强制 14 天宽限、复检 5xx/畸形计数扣留+退避重试+6h 周期复检、Ed25519 验签骨架（公钥占位+requireSignedToken 开关，默认关）。服务端签发未接入，收费前必须做，步骤见 README。
- P0-7 热更新部分修（未闭合）：CSP connect-src 收窄至授权+更新域名；清单逐文件 SHA-256 校验（scripts/release-manifest.mjs 生成，壳字节级校验，不符回退本地）；签名清单骨架（公钥钉壳占位+requireSignedManifest 开关，默认关）；TOCTOU 残余已标注。本地回退完好（Electron 冒烟实证）。
- P1 已修：rAF 单链（inLoop+schedule 前 cancel+wake 标记）；nap zzz 不计全帧；hidden 重置 thunderboltHolding/pointerDown/手势；媒体键 hide/unresponsive 注销、show/responsive 按开关重注册并回报失败；角色包图片头尺寸校验（PNG/JPEG/WebP，8192/2500万像素+MIME 一致）+显示乘积钳 ≤400+JSON 包解码重编码；安静管工具（番茄 alarm/通知、喝水通知、todo 音效全抑制，默认无例外，待 Lance 可改）；focus 导演锁（看光标/注视/躲避/拍爪/发呆/整点/音量/摸头一致抑制，番茄等工具完成与戳/拎不挡）；整点睡中抑制不补演、工具完成走 waking 过渡；CI 附 SHA256+tag 发 Release；Electron 33→45.8.2/builder 26.18.0（Linux 安装+启动+回退冒烟通过，Windows 待实机）+minShellVersion 双端校验；CI 测试+全 JS 语法门禁；子脚本版本串+bootstrap 全量模块/工具/角色校验；音量开关部分/失败/旧壳回滚+原因显示。
- 测试：46/46（原 34 + 新增 12：死锁×3、focus×2、chime/nap、角色包×2、license×2、发布配置×2；batch3 旧断言更新为部分注册=失败语义）。全部 JS node --check 通过。
- 残留/待办：P0-6 服务端签名、P0-7 签名清单强制、Workers 部署人工核实、代码签名证书、Windows 实机验收（媒体键吞键/nap CPU/死锁恢复重点项）。

## 2026-12-26 c 版：光标轮询 + 跟随模式
- 根因：桌面版 gaze/stare/dodge 依赖 click-through 窗口转发的 mousemove，实机无反应（网页正常）。
- 主进程 screen.getCursorScreenPoint 自适应轮询（活跃16ms/跟随33ms/静止100ms/安静或久静250ms/隐藏500ms只查不发），坐标变化>=1 DIP 才 IPC；渲染层轮询权威，mousemove 兜底+拖拽。
- 注视半径 280->420，头倾 1px->2px，瞳孔阈值降低。
- 跟随光标模式默认关：右键菜单/换装页开关，150px stand-off、26px deadband、96/230px/s 两档速度，抑制门齐全。
- 换装页光标自检行（点击刷新）：轮询状态/间隔/坐标/注视/跟随。
- 测试 53/53（含新增 cursor-follow 7 项）。

## 10小时迭代 R1（2026-12-26 23:30 CET）空间玩法包
- 目标：Shimeji 空间感假窗台版（避开真实窗口跟踪）。Gemini Neon-high 去标识化设计复核（参数/冷却/可读性技巧），Rick 施工+审查验证。
- 新增 `web/engine/spatial-play.js` 纯逻辑状态机（参数全集中 CONFIG，UMD 可 Node require）：①边缘攀爬（闲逛小概率走近墙→爬墙身体侧倾/四肢交替/尾巴垂落→随机高度停留→下滑摩擦刹车或继续登顶，落地弹簧+帽子冲量+尘土）；②顶部悬挂（单摆晃荡/腿滞后/帽子险掉进度/单爪失滑预告→松手掉落接既有重力+Q弹落地，reduced-motion 改下滑）；③坐边晃腿（地面边缘坐下双腿交替晃+光标注视，idle 变体池新增 sitEdge）；④像素爪印渐隐（24px 间距/阶梯淡出/池上限16/安静模式关并清除/reduced 更少更短）；⑤风滚草追逐（低频自动+右键菜单召唤，追逐扑抓：成功抱住滚一圈/失败刹车滑行，召唤抓中率更高）。
- 仲裁：全部走动作导演事件（pet.spatial.start/pose/end，P3 locomotion 槽），安静/专注/拖拽/拎起/打盹/十万伏特/食物/面板菜单抑制；中途抑制降级为受控下滑或风滚草自行滚出，用户抓取直接取消接重力；reduced-motion 全面降级（慢爬/小摆幅/下滑代掉落/抱住不滚）；橘子懒版（爬一半放弃/坐边睡着腿停/抓中率低）；右键菜单新增爬墙表演/坐边晃腿/召唤风滚草；冷却防烦（爬墙210s/挂顶后420s/坐边70s/自动风滚草900s/全局45s）。
- 渲染：团子程序化姿势（交替伸爪/抓握/支撑臂/鞋底高光/尾垂/帽滑）+ 墙面接触阴影条 + 顶边抓握带；精灵图/导入图走状态行映射（walk爬/drag悬/sit睡nap行）+ renderRot 旋转通道三路径；脏矩形包含爪印/风滚草；新增视觉元素只用既有帽/尾色板三色（审美推翻指令下克制配色，设计系统 R2 定调，审美基线4→目标9）。
- 审计一轮修复：start 事件被 tick 清除、阶段切换帧 petState 滞后、安静模式每帧 abort 取消下滑、打盹意图被落地覆盖、悬挂爪够不到顶边、坐边脚被画布裁、手臂深色不可读。
- 验证：node --test 80/80（62 基线 + 新增空间状态机/导演/接线 18 项）；全部 JS node --check 通过；release-manifest 重生成+校验 OK（22 文件）；Node VM 引擎冒烟（爬墙全程/风滚草抱住/坐边/安静中断）通过；团子六姿势离线渲染目检一轮并修正可读性。未做 Windows Electron 实机观感验证（Lance 验收），纯 web 层热更新可达，未 push/未发布云端。

## 10小时迭代 R2（2026-12-26 23:52 CET）次级运动深化 + 绘本西部小镇设计系统
- A 次级运动：新增 `web/engine/secondary-motion.js`（参数全集中 CONFIG，UMD 可 Node require）：耳（左右不对称）/帽（x/y/rot）/围巾三段/尾三段弹簧链，段间 ω 递减形成 follow-through 延迟，120Hz 子步进、clamp+撞界清速、rest snap 防 10fps 微抖；身体加速度低通驱动 lag，走路 bob/sway、呼吸（0.42Hz/打盹 0.26Hz）；impulse 帽弹耳抖（reduced/lazy 衰减）；橘子 lazy profile（amp×0.62、ω×0.72、ζ+0.18）整身 sway/呼吸同步。
- A 连续化审计：根因定位——团子 1 grid px = 4 屏幕 px，旧 quantizeHalf/quantizeInt/Math.round 把连续量 snap 成 4px 台阶。director pose 路径零量化调用（quantize 仅留兼容导出），gaze/头倾/耳/嘴/beat/闪避弧/打盹进度/拖拽尾巴/工具反应全连续；统一缓动（start/stop smoothstep 零斜率端点，beat 在 loop 边缘交叉淡化消除重置跳变）；眨眼连续眼睑（0.09/0.04/0.13s）且眨眼期强制全帧防 10fps 跳过；cowboy rect 四分之一格取整 + renderer x4 超采样（160×160 离屏）= 1 屏幕 px 分辨率，瞳孔/腿/臂/尾/围巾尾/加载转圈全连续；sprite-anchors 形变去整数取整、annoyed 连续缩放；overlay 道具 beat 二值改比例偏移；P0 拖拽 tailTuck 改 approach 爬升；impulseEnergy 含位移项（PE 代理）防弹跳顶点误降 10fps。reduced-motion 全路径保留（弹簧 amp×0.3、ζ+0.55、CSS 关过渡/按压位移）。
- B 设计系统：绘本西部小镇定调落地。CSS tokens 集中（`--town-*` 五色：奶油纸 #F7EEDD/落日橙 #E08A4C/仙人掌绿 #7A9B6D/酒馆红 #B5543F/夜巡蓝 #3E4A6B，深棕字 #4A3428 不用纯黑；surface/ink/border/wood/brass/button/focus/rim/shadow/字体分工/圆角/按压深度/时长缓动），legacy `--px-*` 别名映射旧规则自动换色；羊皮纸+木框+黄铜钉面板、纸片气泡、木牌药丸工具箱、酒馆告示牌右键菜单、按钮 3px 厚度按压（橙/绿配深棕字、蓝配奶油字，落日橙禁用白字）；深色壁纸 lantern rim 暖描边；昼夜色温（19:00–07:00 夜巡蓝主题，换装页可关，默认开，5 分钟刷新）；不透明填充无毛玻璃。帽子/尾环/橘子识别保留。
- Gemini Neon-high 多路并行（弹簧参数/连续性审计/设计 tokens/动效审查，均去标识化），Rick PM 验证后采纳：审查指出的顶点降帧、眨眼被 10fps 跳过、tailTuck 台阶已修；pose 别名/face Euler 爆炸/超采样成本经查代码不成立（resetPose 每 tick、approach 为精确指数、离屏仅 160²）。
- 验证：node --test 87/87（80 基线 + 新增 r2-secondary-design 7 项：弹簧链滞后/沉降/clamp、impulse 与 reduced/lazy 衰减、连续性 delta 界、眨眼/呼吸包络、token 存在+11 组对比度 ≥4.5:1、接线）；旧二值断言改连续性断言（更严）；全部 JS node --check 通过；Electron+Xvfb 昼/夜截图目检面板/气泡/菜单一轮（修主题过渡期菜单文字不可读）；manifest 重生成+校验（23 文件，含 secondary-motion.js，仍排除 lilith/reborn）。未做 Windows 实机观感验证（弹簧手感/围巾尾/昼夜切换/深色壁纸/橘子懒版待 Lance 验收），未 push/未发布云端。
- 残留：pose.hatRot 已产出未消费（grid 内无旋转通道，靠 hatLagX 近似）；bodyBobY procedural 路径未叠加（cowboy 内已有 breath/walk bob 防双算）；CSS 前段仍有功能性硬编码色（bond/skill/thunderbolt 等彩蛋色）靠覆盖层+别名生效，夜主题下个别彩蛋色未逐一目检。

## 10小时迭代 R3（2026-12-27 00:02 CET）数据驱动行为系统
- 目标：离散行为/权重/冷却/台词全部数据化，连续追踪/反射躲避/手势判定/空间物理留硬编码。Gemini Neon-high 三路并行（条件 DSL / 行为引擎 / 校验器，去标识化），Rick PM 审查集成 + 审计一轮（Gemini 审计 16 项，P0/P1 全修：XSS 尖括号拦截、原型键 null-prototype map + 持久化计数清洗、pack manifest.packId 对齐、单句池永哑、P1.5 仲裁、defer 目标过滤、时间去重按分钟、NaN 时钟、导出不误清计数等，回归测试入 tests/r3-behavior.test.js）。
- 新增纯逻辑 UMD 模块：`web/engine/condition-dsl.js`（声明式条件求值，白名单 19 字段/9 运算符，禁 eval/动态路径/用户正则，深度≤4/叶子≤16/in≤12，原型键拦截，6 时段划分）；`web/engine/behavior-engine.js`（三级冷却：行为/类别/全局节流，近期重复惩罚加权抽选（连发禁选+位置衰减+频次惩罚+同类防堆叠），台词防复读 12 句缓冲+单日上限耗尽降级静默，安静模式硬闸，专注策略，P2 defer_once 单槽 8s，整点去重，每日计数持久化 <4KB，registerPack/unregisterPack 命名空间隔离为 R8 预留，tick 均值约 0.04ms）；`web/engine/behavior-validator.js`（行为/台词/整包校验：第三方禁 P0/P1.5、DSL 安全、台词长度/XSS/反惩罚词/查重/近重复、动作与台词池引用，R8 宠物包复用）。
- 数据层：`web/data/behaviors-base.js` 28 条行为（idle 六变体/时段星期闲聊/久坐/下雨占位/专注陪伴/工具事件/整点/重逢/摸头戳击拎起注视），数值以 DEFAULT_CONFIG 现值为基线（idle 类别冷却 10s、番茄 2.5s、喝水提醒 3s/完成 1.5s、待办 1.2s，长按 0.45s 与躲避 900px/s 未动），tailMood 对齐现有 6 枚举，未绘 emote（怀表/水壶/火漆章）只登记不引用；`web/data/dialogue-pools.js` 双声线 16 场景核心 192 句 + Morty 小镇文案包 35 句合并（权重 160 优先）+ stare/water_remind/water_done/sedentary 拆场景防串话 + neutral 中性兜底 19 句（导入 PNG 不串戏），角色 lines 保留为最终兜底，缺池不静默。
- 事件补发：`tool.pomodoro.start/.pause` 新增（payload 带 durationMin/focusElapsedMin），番茄完成/喝水/待办 payload 补 durationMin/waterCount/todoDoneToday；事件名对齐现有 tool.pomodoro.done/tool.todo.done/tool.water.*。下雨天只留 env.weather 条件占位，不接天气 API。
- 宿主接线（pet-engine）：2s 决策 tick 选 idle 变体/时段台词/专注陪伴（专注满 15 分钟低频一句），工具事件台词由引擎出、工具原句兜底，摸头/连戳≥3/拎起走 react 池，重逢（离线≥18h）启动 2.5s 后问候一次，每日状态 30s 防抖落盘 + beforeunload/stop 补写；模块缺失自动回退 R2 硬编码路径。app.js bootstrap 模块清单同步 5 个新模块。
- 验证：node --test 102/102（87 基线 + 新增 r3-behavior 15 项：DSL 求值/安全、三级冷却、抽选惩罚、安静/专注铁律、defer、台词上限与跨日、整点去重、声线分离、校验器、包隔离、台词池完整性、事件补发与基线数值、性能预算、审计回归）；全部 JS node --check 通过；VM 按 index 顺序加载新脚本冒烟通过；manifest 重生成+校验 OK。未做 Windows Electron 实机观感验证（台词频率/专注陪伴打扰度/重逢触发待 Lance 验收），纯 web 层热更新可达，未 push/未发布云端。
- 残留：注视 stare_long 行为与台词池已备、宿主未接（导演注视凑近已有反馈，避免双重打扰，待实机决定）；久坐以 pet idleTime 为代理（打盹会截断，R4/R5 用真实活跃信号重做）；energy/mood 条件字段中性值 60 待 R4 三状态；引擎决策被导演拒绝时冷却已消耗（低频无感）；整点报时台词仍走宿主时钟句（引擎管冷却去重）。

## 10小时迭代 R4（2026-12-27 00:20 CET）轻养成三状态 + 星星赏金经济闭环
- 目标：按 R4-spec 校正表施工（角色 ID cowboy-panda/pixel-cat、tailMood 六枚举、否决补给箱抽卡、亲密度与 R6 合并同一 bond 字段、town.* 新键、旧 todos/water/pomodoro 键不改名）。Gemini Neon-high 四路并行（纯逻辑引擎/三工具/小镇页签+CSS/测试），Rick PM 定接口契约、宿主接线、审查与审计修复。
- 新增 `web/engine/town-engine.js` 纯逻辑 UMD（零 DOM 依赖）：三状态软地板（心情 75→地板 25、精力 85→地板 20、亲密度单调递增日上限 120，Lv.0-5 阈值 0/60/260/700/1500/3000）；只调行为权重/静息尾巴/台词条件，绝不锁功能。权重修正注入 R3 行为引擎（snapshot.weightMultipliers 按行为 id/actionRef）+ 导演 idle 变体乘数 + 空间玩法门控 + 静息尾巴情绪 + gaze 半径亲密度加成；energy/mood 条件字段接真实三状态（中性 60 占位移除）。
- 星星赏金经济：巡逻番茄 1★/min+完整加成 10（日阶梯 180min 全额/300min 半额/超 0）、通缉令铜 10/银 30/金 100（日上限 220 截断不阻断）、喝水 5★（15min 冷却日 8 次）+酒馆休息联动 +3、空榜 +15（当日完成 ≥3）、每日来信 +20（Morty 14 封轮换）、累计 7 天包裹 +50（断签可补）、离线巡逻汇报 12h 封顶 18★、来信碎片 4 枚拼明信片（12 封）。防刷四件套：rewardedAt 不可逆+stateRewardedAt 防 toggling 刷亲密、同标题哈希日上限 2、时间高水位线回拨守卫（只在小镇页小字提示钟楼校准，不指控）、盖章手动领取+休眠 5min 自动暂停。无惩罚铁律：逾期「风吹卷边」不涨价可挪期、提前收队 ≥10min 按分钟发星、取消勾选不扣回、空榜专属文案。
- 经济重算（校正表目标优先）：原方案常驻 +40% 数学上只能 ~52 天毕业，达不到 70-90 天目标，故全层重定价——常驻 6 件 1970★（首件 150★ 第 1-2 天、常驻买齐第 13 天）、工坊 4710★、典藏 5850★、全收藏 12530★，基准用户（2 番茄+3 待办+4 水+来信+离线）模拟第 77 天毕业、亲密度 Lv.5 第 51 天，simulateBaseline 可复算。食物 12 种明码标价、饰品 16 件明码标价，零抽卡。
- 工具闭环：待办→通缉令悬赏板（等级火漆切换/截止日期/撕榜盖章动画+Morty 盖章语/空榜横幅）；番茄→巡逻状态机（15/25/45+自定义 10-90、claimable 待盖章不自动入账、酒馆歇脚休息期、提前收队）；喝水→酒馆（领赏计数/休息联动）；新增「🏜️ 小镇」页签（状态头三条/邮箱领信/食物杂货铺/饰品杂货铺三档分组/徽章墙 Morty 8 徽章/统计）；喂食走现有食物队列两阶段（reserve 饱腹不浪费、eat 结算偏好，免费苹果/竹笋小额增益同冷却）；衣柜现有配件免费不重复收费，商店穿戴/摆件走 toggleAccessory 同一通道并在桌面渲染（帽/围巾/徽章/手持/桌面摆件含邮筒未读旗/钟楼实时针/煤油灯夜光晕），摆件位随亲密度 1→3。
- 存档：town.state/town.wallet/town.inventory/town.mail 四键独立清洗（单键损坏只回退该键、负星归零、未知物品丢弃、原型键拒绝），旧待办迁移补 tier/dueDate/rewardedAt；04:00 逻辑跨日（昨日完成通缉令归档 town.archive 上限 500、常驻打开 04:00 自动来信）；安静模式全链路静默（庆祝粒子/台词同门控），专注期巡逻抑制空间玩法与闲聊。
- 审计一轮（Gemini 只读审计 3 P0+5 P1+4 P2，P0/P1 全修、P2 修大半）：跨日 wallet 持久化分裂、原型链 tier/charId 污染、喂食队列刷冷却+退出丢食物、小镇页 desk_decor/rarity/stats 字段映射、待办归档同步与空榜逻辑日计数、喝水逻辑日对齐、庆祝粒子安静门控、reason 文案、gazeMultiplier/onCharacterChanged 接线。回归测试入 tests/r4-town.test.js。
- 验证：node --test 128/128（102 基线 + 新增 r4-town 26 项：软地板/权重/防刷/阶梯/碎片/联动/时钟/跨日/90 天模拟/商店喂食装备/邮箱徽章/存档兼容/接线/审计回归）；全部 JS node --check 通过；Electron+Xvfb 实机冒烟（六页签、小镇页状态/邮箱/杂货铺、通缉令盖章 +10★ 截图目检）；manifest 重生成+校验 OK（30 文件）。未做 Windows 实机观感验证（盖章动画/摆件渲染/巡逻降频手感待 Lance 验收），纯 web 层热更新可达，未 push/未发布云端。
- 残留：town-engine 2491 行偏大（R10 拆分候选）；巡逻 12fps 降频未做（现有 idle 降帧已覆盖大部分，专注期宠物本就安静）；双人插话戏（Lv.3 banter）留 R6 与双宠一起做；自定义 PNG 饰品锚点微调未做（穿戴按宠物盒锚定，导入图可能偏移）；桌面摆件固定右下槽位，多屏/小窗未实测。

## 10小时迭代 R5（2026-12-27 00:38 CET）状态可视化钩子 / 本地电报站
- 目标：按 R5-spec 校正表施工（否决 icacls、砍电池事件、气泡先验点击穿透否则只展示、sound 只留 false/true+内置三音、icon 白名单不扩、发现文件只写用户目录、整点复用现有机制、内置事件对齐 emitEvent）。Gemini Neon-high 四路并行（本地入口服务器/气泡状态机/电报站面板/开发者文档，去标识化），Rick PM 定契约、写主进程与宿主接线、审查集成+审计修复。
- 本地事件入口 `status-hook-server.js`（零依赖 CommonJS，不 require electron）：默认关 opt-in，首次开启四条确认；仅绑 127.0.0.1，端口 47821–47830 顺延、全占回退 OS 端口；Origin/Referer/Sec-Fetch/Host 精确校验防 CSRF 与浏览器 GET 锁密 DoS；Bearer/X-Pet-Token + timingSafeEqual，query token 拒绝，连续 10 次错密锁 30s；4KB 硬上限流式截断；全局 10/s 突发 20 + 按 source 5/s 突发 10 令牌桶覆盖全部已认证路由；字段/icon/sound 白名单，未知字段 400；title/body 清洗截断，ttl 钳制；发现文件原子写用户目录 runtime/status-hook.json（0o600，目录 0o700），停机/退出清理含 .tmp；GET /v1/health、POST /v1/events 202 带 suppressedReason、DELETE /v1/agent/:id。token 存 userData 配置（0o600），永不进渲染层：复制密钥/curl 示例走主进程剪贴板，未同意不生成 token；Electron 权限默认全拒（仅 clipboard-sanitized-write 供分享卡），clipboard-read 明确拒绝。启停串行化防发现文件竞态，轮换失败回滚，开启失败回滚开关，自启早期事件主进程缓存待渲染层就绪补发。
- 气泡/Agent 状态机 `web/engine/status-state-machine.js`（纯函数 UMD）：四级优先级队列（上限 12、溢出淘汰、20s 过期）、8s 合并去重+续命上限 3、抢占（Q0 满 300ms/其余满 1200ms）+Q1 回队一次、停留时长按 CJK+词块公式钳 3000–9000ms、hover 冻结上限 30s（光标轮询判位，气泡 pointer-events:none 只展示不可点，点击穿透零闪烁）、snooze 10 分钟上限 3、安静模式全抑制只留角标/托盘点、专注分级（Q0 紧凑气泡剥声音、Q1 延后 5s 补报且延后队列按 dedupeKey 合并、Q2/Q3 只留小点）、Agent 槽上限 8 与仲裁 waiting>error>thinking>done、僵尸回收（thinking 心跳/waiting 30min/done 15s/error 60s）、thinking 永不弹气泡只戴帽+三点、清除 Agent 同步清其气泡/队列、双声线+neutral 文案、提示音默认关、事件簿 100 条/7 天白名单字段一键清空。
- 宿主接线（pet-engine）：外部事件二次白名单清洗；气泡所有权（状态气泡占槽普通台词让行）；Canvas 叠加（状态帽叠戴、思考三点、waiting 举「批」牌+呼吸问号泡、error 歪帽举「卡」牌、done 星徽、多 Agent 计数章、角标点；安静只画静态 8px 点；reduced-motion 静止）；thinking/waiting 帧间隔 66ms；专注 start/end、安静开关即时清队列；内置 water/todo/clock 走 silent 只记角标/日志防双播（整点保持默认关不翻用户偏好）；网络 online/offline 3s 防抖（默认开可关）；锁屏/休眠离席≥30min 唤醒问候（冷却 1h、可关，resume 先于 unlock 不误触发）；托盘 4×4 状态点真绘制（白名单色）。不读键盘内容/屏幕/文件，不联网上传，面板常驻隐私明示。
- 电报站面板（工具箱第七页签「📡 电报站」）：隐私明示卡、总开关+首次确认、实际端口、token 掩码、复制/重置密钥、发现文件路径、开发者速览+复制 curl、偏好开关（提示音默认关/网络/唤醒）、Agent 列表+清除、最近事件簿 20 条+清空；全程 textContent；旧壳/浏览器预览降级明示。开发者一页文档 `STATUS-HOOK.md`（开启/发现文件/请求规范/事件速查/响应码/curl+PowerShell+Node 示例/隐私边界）。
- 审计一轮（Gemini 只读审计 1 P0+9 P1+7 P2，全部修复）：P0 clipboard-read 读回 token；P1 托盘点未绘制、无 Origin GET 锁密 DoS、health/DELETE 无限流+4xx 未断连、启停/发现文件竞态+开启失败未回滚、轮换写盘失败分裂、thinking 首包弹气泡、清除 Agent 残留气泡、次要 Agent 过期不通知 UI、运行期 server error 崩进程；P2 配置权限、seenAgents 过期、延后队列去重、原型链映射表、自启早期事件丢失、ttl 下限/文档 version 类型统一、面板卸载残留+锁屏唤醒时序。回归测试入 tests/r5-status.test.js。
- 验证：node --test 149/149（128 基线 + 新增 r5-status 21 项：入口回环/发现文件权限/health 鉴权、CSRF/auth/content-type、校验清洗白名单、4KB 边界、全局+单源限流、错密锁定、端口顺延+OS 回退、轮换/DELETE/停机清理、时长公式、队列抢占回队、合并续命/溢出/过期、hover/snooze、安静/专注降级+延后释放、Agent 仲裁/心跳过期/上限、默认关/日志 prune/silent、声线、接线静态断言、审计回归三项）；全部改动 JS node --check 通过；Electron+Xvfb 冒烟（七页签、电报站面板夜间可读、agent.waiting 蜡封气泡+举批牌+叠戴橙帽、气泡自动消失、无控制台错误）；manifest 重生成+校验 OK（32 文件，含两个新 web 文件，仍排除 lilith/reborn）。未 push、未发布云端。
- 残留：Windows 实机未验（托盘点观感/防火墙弹窗/发现文件 NTFS ACL/举牌观感/锁屏唤醒）；本地入口在主进程，旧 EXE 热更新 web 层只能看到面板降级提示，需含 R5 的新版 EXE 重打包才有入口（minShellVersion 保持 1.0.1 靠降级）；气泡只展示不可点（校正表允许的降级，snooze/点击打开工具箱未接 UI）；版本号未升（仍 1.1.0，zip j 版）。

## 10小时迭代 R6（2026-12-27 01:00 CET）双宠互动 / 搭档驿站
- 目标：按 R6-spec 校正表施工（轻量副宠状态机+顶层双人戏导演，否决双份完整导演；默认常驻首次询问、否决 30 分钟到期收回；脏矩形先实测；全局快捷键默认不注册；双 PNG 同屏首版不做；亲密度用 R4 同一 bond；Lv.3 双人插话）。Gemini Neon-high 三路并行（纯逻辑引擎/剧本台词数据/搭档驿站页签，去标识化），Rick PM 定契约、宿主接线、审查集成+审计修复。
- 脏矩形实测结论：现有单并集脏矩形（DIRTY_PAD=12）主宠 160px 约 628×458（1920×1080 的 13.9%），双宠跟随间距 118px 约 746×458（16.5%，clear 面积只 +16%），追逐分离 500px 约 24.9% 仍低于全屏；不引入复杂多矩形，副宠紧凑包围盒并入现有并集。单窗口单 Canvas 零新增进程，副宠复用 spriteRenderer.drawCharacter（0.875 缩放）；帧率三档：双人戏/入离场/跟随 33ms、双宠待机 66ms、同步打盹/安静 166ms（主宠物理/拖拽/空间玩法不被节流抢占）。duo tick Node 实测约 5–7µs。
- 新增 `web/engine/duo-engine.js` 纯逻辑 UMD（零 DOM）：召唤入场/常驻永不到期/串门 30 分钟+提前 60s 预警、窄屏 <640 拒绝、紧凑舞台 <1024 缩放、跟随滞回 165/112 目标身后 118px 靠边镜像换侧冷却、最小间距 86/紧凑 72/接触拍 58、idle lite（groom/yawn/tailWag）、主宠打盹 5s 后 nap_sync、爬墙 look_up、拎起摆位松手原地保持 4s、戳副宠冷却、自主戏全局冷却 180s+30s 掷骰 22%+最近 3 出排除、事件戏绕全局冷却、LRU 台词防连重、Lv.3 banter 双人插话（主宠先说副宠 2.2s 接话，冷却 10 分钟）、PNG 单图 8 姿态形变+锚点镜像+钳制、双气泡避让、性能三级降级追踪、存档清洗拒原型键。
- 10 出双人戏（`web/data/duo-scripts.js` 分镜 beats 只含 lineKey，台词全在 `web/data/duo-dialogue.js` 三声线 tuanzi/juzi/neutral 每键 ≥2 句、banter 8 对、每句 ≤28 字）：Lv.0 六出（喂食抢食/专注击掌/偷帽子/追风滚草/抢饼干/巡逻掉队）、Lv.1 深夜打盹+看日落（17:30–19:15 每日 1 次，开戏即计数）、Lv.2 贴贴蹭头、Lv.3 系围巾。双宠与全部戏 100% 免费不锁 Pro；完成按进度给同一 R4 bond（≥0.85 +4、≥0.4 +2、早中断 0、永不扣分、duo 日上限 24 受全局 120 约束）。
- 宿主接线（pet-engine）：右键菜单摇铃召唤/送回（首次未询问引导去驿站二选一）、副宠点击 poke/拖拽摆位/光标快扫闪避、双包围盒合并点击穿透、喂食转抢食戏（商店食物预留结算、进度 <0.4 中断退库存、退出退款不蒸发）、番茄完成击掌（专注期排队 10s）、风滚草 65% 转双人追逐、安静/专注/抓主宠/换角色打断（不扣分）、道具程序化绘制（警长帽/红围巾/星星饼干/食盆/风滚草/落日光晕，前景层+缩放对齐）、副宠气泡声线边框+双气泡避让、主副互换、双导入图（含多帧）同屏拦截回退内置搭档、常驻且上次在屏才开机自动入场（尊重送回选择）、resize 窄屏收回。工具箱第八页签「🔔 搭档」驿站：双宠铭牌+亲密度火漆章、首次二选一、常驻开关（只改模式不误召唤）、副宠选择+交换、10 出目录解锁/已演次数/冷却/点播、全 textContent 防 XSS、1s 刷新仅可见时。
- 审计一轮（Gemini 只读审计 2 P0+10 P1+5 P2，全部修复）：P0 商店食物抢食戏途中退出蒸发+可重复预定、原型链键名 playSkit('constructor') 锁死状态机；P1 专注不中断自主戏且放行喂食戏、副宠拖拽失焦卡 held+闪避定时器竞态、leaving 态无法重召+窄屏连刷告别气泡、多帧导入 PNG 绕双图禁令、主宠 idle 映射缺失空走+打断不释放、饼干道具残留+destination-out 挖穿画布、PNG 双重形变超限、模式开关误召唤+setMode 零时刻永不过期、过期串门重启闪现+送回后重启强召、帧率节流抢占主宠物理；P2 主宠跳跃 y 未传、错误码/已演次数/候选含主宠、道具层序缩放+spark 特效、戳副宠忽略冷却+删角色悬空引用。回归测试入 tests/r6-duo.test.js。
- 验证：node --test 170/170（149 基线 + 新增 r6-duo 21 项：脚本校验台词分离亲密度阶梯、首次询问常驻/串门到期、窄屏紧凑舞台、分离/接触/抛物线、跟随滞回、偷帽子道具打断清理、完成冷却 recent LRU、亲密度门控目录、安静/专注铁律、事件绕冷却日落日限、跨午夜窗口、Lv.3 banter、nap_sync/look_up/poke、PNG 形变镜像钳制、双气泡零重叠、性能升降级、存档清洗、town bond 同套上限、接线免费无快捷键 IP 排除、审计回归两项）；全部 JS node --check 通过；Electron+Xvfb 冒烟（八页签、常驻自动入场双宠同屏、搭档驿站夜间可读、点播抢食戏副宠气泡+食盆、无控制台错误）；manifest 重生成+校验 OK（36 文件，新增 4 个 web 文件，仍排除 lilith/reborn）。未 push、未发布云端。
- 残留：Windows 实机未验（双宠观感/跟随手感/点击穿透双包围盒/多屏同屏绑定）；明信片导出留 R8；双导入 PNG 同屏未做（首版明确拒绝）；副宠不戴衣柜饰品（accessories 空）；主宠台词与状态气泡同槽时可能被状态气泡让行吞掉一拍；版本号未升（仍 1.1.0，zip k 版）。

## 10小时迭代 R7（2026-12-27 01:15 CET）低强度恶作剧 / 通缉模式
- 目标：Desktop Goose 可控版。Gemini neon-high 三路并行（引擎/台词+页签/测试）因个人额度 429 全路失败（5 小时额度耗尽，约 3h19m 后重置；按硬停规则不再请求），Rick 按同一契约（r7-spec）本人施工 + 自审一轮。纯 web 层热更新可达，未 push/未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 铁律：默认关，首次开启必须确认规矩卡；三档强度（关/轻/闹）；绝不真抢光标（假光标是系绳卡通道具，橙描边大箭头，闹档专属）、不移动用户窗口/文件、不遮挡输入（只在屏幕底部一条带里演、去而复返走回原地 ±40px、道具非点击目标不改点击穿透）；安静/专注/隐藏全抑制并立即打断进行中的戏，工具箱/菜单开着不自动演，光标正在桌边活动时不演；频率上限轻档 12–25 分钟一出 ≤2/时 ≤8/天、闹档 4–9 分钟一出 ≤6/时 ≤24/天，开启/开机首出延迟（轻 4 分钟/闹 90 秒）不搞突袭，单出冷却 20 分钟 + 最近 2 出排除；点一下正在闹的它就赶走（台词+下出推迟），一键全停双入口（通缉页签大按钮 + 右键菜单，开启时才出现）；可完全关闭，帽子最后一定回来，不扣分不丢东西，全部免费不锁 Pro，无全局快捷键。
- 7 出西部化剧目（`web/engine/mischief-engine.js` 纯逻辑 UMD + `web/data/mischief-dialogue.js` 三声线每池 ≥2 句 + 12 张通缉令纸条文案）：叼橘子、叼通缉令（纸条钉桌边、风吹走）、马蹄印涂鸦（蹄印池上限 24、6 秒渐隐）、风滚草滚过（追扑、半数抱住）、翻马鞍袋（袜子+星星徽章扔出再心虚塞回）为轻档；藏帽子（仙人掌后、帽子必回）、叼假光标为闹档。双宠同屏时副宠当小坏蛋、主宠警长接话（联动 R6），单宠自己演；与 R1 空间玩法共享底部舞台/爪印语言且互斥（爬墙/风滚草追逐进行时不演、自主空间玩法不抢戏）。reduced-motion 降速 1.25×、印子减半、无大跳。
- 宿主接线（pet-engine）：第九页签「🌵 通缉」（通缉令海报头/强度分段/首次确认卡/今日战况/一键全停/剧目点播，textContent 全渲染，1 秒状态刷新签名门控不抢焦点）；点播预览绕过关/上限/面板（点击即同意）但不绕安静/专注/忙碌，点播自动收起工具箱好看戏；道具像素绘制（橘子/通缉令纸条带字/仙人掌/警长帽/马鞍袋/袜子/星徽/假光标系绳）+ 脏矩形并入；存档键 `mischief.state.v1` 清洗（未确认的非关强度不可持久化、原型键拒绝）；行为台词/打盹/喂食/双人戏/空间玩法互斥门齐全。
- 审计一轮修复（自审 + Electron+Xvfb 截图目检）：双人戏/空间玩法同帧启动时恶作剧让行不抢位；抓任意一只宠物打断恶作剧（防 partner patch 与拖拽打架）；副宠气泡跟随恶作剧演员而非双宠 FSM 位置；通缉令纸条文字换行防溢出；道具硬钳制底部带；仙人掌放大、印章移位不压字；9 页签标签改自然宽+横滚不截断；一键停按钮对比度加深。预览绕面板为有意设计（规格修正：点播点击即同意，自动演仍被面板抑制）。
- 验证：node --test 194/194（170 基线 + 新增 r7-mischief 24 项：默认关/确认门/首出延迟/三档调度/时日上限/闹档隔离/冷却排除/抑制矩阵/打断/预览边界/一键停清场/赶走推迟/7 出去而复返带内/假光标道具/帽子必回/印子池/双宠声线/降档打断/台词校验/存档清洗/跨日/接线免费）；全部 JS node --check 通过；Electron+Xvfb 冒烟（通缉页签夜间可读、确认流程、叼通缉令/假光标/藏帽子三出同屏、预览自动收面板、无控制台错误）；manifest 重生成+校验 OK（39 文件，新增 3 个 web 文件，仍排除 lilith/reborn）。
- 残留：Windows 实机未验（底部带与任务栏关系、点击赶走手感、假光标与真光标同屏观感、9 页签横滚）；主宠本体帽子在藏帽子戏中仍绘制（道具帽为第二顶，与 R6 偷帽子同款取舍）；版本号仍 1.1.0，zip l 版；Gemini 额度恢复后 R8 可恢复多路并行。

## 10小时迭代 R8（2026-12-27 01:45 CET）宠物包 + 分享 / 团子邮局
- 目标：宠物包成品化（角色+台词包+行为包）+ 本地分享（分享码/明信片/GIF 零上传）。Gemini neon-high 个人 5 小时额度只剩 1%（约 04:22 CET 重置），按硬停规则本轮不请求 Gemini，Rick 按演示墙方案（分享卡 3 尺寸+通缉令变体、GIF 480px/15fps）本人施工 + 自审一轮。纯 web 层热更新可达，未 push/未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 宠物包格式 v2（`web/engine/pet-pack.js` 纯逻辑 UMD）：`.dangochar.json` 升级为 `{format:'dango-pet-pack-v2', manifest, character, dialogues, behaviors}`，旧 v1 包装与裸角色对象继续可导入（自动升为角色包）。台词/行为校验复用 R3 behavior-validator 的 validatePack 第三方模式：P0/P1.5 优先级拒绝、台词 XSS 规则（尖括号/javascript:/on*=）、原型污染键全包扫描（含 manifest 原始键）、未知台词池拒绝（宿主传入 neutral 场景名作 builtin 兜底）。角色文本清洗（去尖括号/控制符，"<3" 不炸导入）、特权字段剥离（proOnly/hidden/远程 sheetUrl 等）、大小上限（包 4MB、台词/行为子树各 512KB、角色图 3MB）；反刷规范化：第三方行为冷却下限 15 秒、每日上限封顶 30、权重封顶 200、默认 focusPolicy=block，调整以 warning 形式在安装预览明示。starter 台词/行为生成器（日常闲聊/摸头回应/专注完成/喝水完成四场景）让用户在工具内写台词即成包，导入页导出同步升级 v2（角色+台词包+行为包）。
- 分享码（本地编码无服务器）：`DANGO1.<base64url>.<crc32>`，宿主支持时 deflate 压缩为 `DANGO1Z.`；解码校验长度上限/CRC/UTF-8，篡改与缺字明确报错。带图大包分享码过长时明示改用文件导出。
- 宿主接线（pet-engine）：`petPacks.v1` 存档（上限 12 包/2MB），启用包经 R3 registerPack 接缝注册，当前角色声线变为 `pack:<packId>`（包场景优先、缺池 neutral 兜底），每角色至多一个启用包，卸载不删角色；损坏存档不阻塞启动。第十页签「📬 邮局」：寄明信片/寄动图/写台词包/收包裹（文件+分享码，预览确认后才安装，安全说明明示）/已安装列表（启停/导出/分享码/卸载二次确认）；角色图安装走与导入页相同的解码-归一-重编码管线。Pro 边界：导出宠物包/分享码 Pro（既有卖点），安装/自写台词/明信片/GIF 免费。10 页签改两行 5+5 排布标签可读。
- 分享卡（`web/engine/share-card.js`）：3 尺寸（小红书 1080×1440/横版 1600×900/方形 1080×1080）×2 版式（小镇明信片/西部通缉令：WANTED 木活字头+通缉理由预设/自填+赏金=专注分钟滑杆 5–240 默认 25+斜盖印章+铜钉双线框），晴日/夜巡舞台（纸芝居三层景片与 GIF 共用），宠物由引擎离屏重绘（绝不截桌面），配文预设+自定义 36 字，克制水印，保存 PNG/复制剪贴板，全部本地合成。
- GIF（`web/engine/gif-encoder.js` 零依赖）：中位切分全局 256 色调色板 + GIF89a LZW 编码，分帧异步编码带进度/取消；480×300/15fps/3 秒四种动作（敬礼/散步/摸头冒心/打盹），实测 790KB、编码约 0.65 秒，PIL 解码验证 45 帧/70ms 帧延迟/无限循环。
- 审计一轮修复（自审 + Electron+Xvfb 截图目检）：通缉令横版/方形画框高度封顶防赏金与页脚重叠；manifest 原始键原型污染扫描补齐（校验器看不到被重建的 manifest）；超大文件先报大小再报空内容；安装注册失败回滚为停用态；配文输入预览防抖；分享码生成后滚动定位；导入页包安装失败明示。测试解码器 LZW 码宽规则差一位经 PIL 真解码器判定为测试侧错误并修正（编码器无误）。
- 验证：node --test 218/218（194 基线 + 新增 r8-pack-share 24 项：v2 往返/旧格式兼容/P0·P1.5 拒绝/XSS/原型污染/特权剥离/反刷规范化/大小上限/未知池/starter 生成/分享码往返·篡改·过长/包声线隔离/分享卡三尺寸·通缉令·钳制/GIF 头·延迟·像素·字典增长往返·分帧取消·输入上限/接线）；Electron+Xvfb 冒烟（邮局页签两行页签可读、明信片预览、四张全尺寸卡导出目检、GIF 合成）；manifest 重生成+校验 OK（43 文件，新增 4 个 web 文件，仍排除 lilith/reborn）。
- 残留：Windows 实机未验（剪贴板复制图片、GIF 下载、分享码粘贴、10 页签两行观感）；GIF 合成借用渲染器 turnState 可能让主宠转身动画重播一瞬；内置角色装台词包后声线切包+neutral 兜底（内置专属台词暂退，邮局已明示）；角色删除后包变孤儿（列表明示绑定已删除）；版本号仍 1.1.0，zip m 版。

## 10小时迭代 R9（2026-12-27 02:30 CET）季节环境 + 节日台词 + 夜间深化
- 目标：四季环境粒子、节日日历台词与小道具、夜间模式深化、天气占位接入环境层。Gemini 个人 5 小时额度 0%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 自审一轮。纯 web 层热更新可达，未 push/未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 新增纯逻辑 UMD `web/engine/season-env.js`（零 DOM、零联网）：气象四季（北半球）、节日日历 11 个（元旦/除夕/春节/情人节/劳动节/儿童节/中秋/万圣/平安夜/圣诞/跨年夜；固定日期 + 农历表 2024–2035，表外农历节日静默不猜）、平滑夜间因子（18:30–19:30 入夜、06:00–07:00 退夜，与 R2 昼夜色温 19–07 主题对齐）、小镇天气（手动指定优先，自动=按季节概率+日期哈希确定性推导，UI 明示「本地推导，非实时」，绝不接天气 API/定位）、环境粒子计划（硬上限 36：春花瓣 14/夏夜萤火 12·夏日花粉 8/秋落叶 12/冬雪 16，雨雪天气层替代季节层且推导天气密度低于手动，夜星 10、节日闪光 6；安静/reduced-motion/关闭全抑制，专注与窄屏 <640 各减半）、宠物周边局部粒子场（锚定宠物 ±260px 盒、渐进生成防爆出、边缘回收、种类切换清场、tick 实测远低于帧预算，脏矩形只扩局部盒不扩全屏）、节日问候门（当日一次、8–22 点、安静/专注延后不消费）。偏好存档 `seasonEnv.v1` 清洗（原型键拒绝、非法值回自动）。
- 数据层：`web/data/season-dialogue.js` 三声线 18 场景（四季/夜巡/雪/多云/11 节日，每句 ≤28 字）宿主启动合并进 R3 台词包（克隆合并、源数据不动）；`behaviors-base.js` 28→46 条（四季闲聊权重 35 日上限 2、夜巡、雪/多云、11 节日权重 160 冷却 2h 日上限 3，全部专注阻断）；条件 DSL 新增 `env.season`/`env.holiday` 白名单字段，宿主快照 `env.weather` 从 R3 占位 'unknown' 接入真实环境层（下雨行为正式可触发）。
- 宿主接线（pet-engine）：环境粒子绘制（花瓣/花粉/萤火呼吸光/落叶/雪/雨丝/星闪/节日闪光，像素程序化，角色身后层）、夜间马灯（宠物身侧小马灯+暖光晕随夜间因子呼吸，reduced-motion 静止、安静全抑制、爬墙悬挂不画）、节日地面小道具（红灯笼福字/圣诞松树/南瓜灯/月饼月亮/玫瑰/风车/烟花筒/劳动旗，宠物身侧平滑锚定、爬墙时原地停留不追赶、非点击目标不改点击穿透）、节日当日问候（启动 12s 后+每分钟复检，跨日自动）、环境盒/道具/光晕并入脏矩形、环境活跃时 idle 帧率 10→15fps（雨丝可读、打盹仍 5fps）、API `getSeasonEnvPrefs/setSeasonEnvPrefs/getSeasonEnv`。衣柜「桌面体验偏好」新增三开关：季节环境开/关、小镇天气循环（自动/晴/多云/雨/雪）、季节循环（自动/春/夏/秋/冬），按钮 title 显示今日小镇季节·天气·节日；帮助指南新增季节环境条目。全部免费不锁 Pro。
- 审计一轮修复（自审 + Electron+Xvfb 截图目检冬雪夜马灯/雨丝/衣柜三开关）：节日道具爬墙时不再滑行追赶；推导雨雪密度降至手动档以下（自动天气不喧宾夺主）；节日问候延至启动 12s 避开新手引导/每日问候撞气泡；旧 R3 测试两条断言按新契约更新（天气占位→环境层接线+无网络断言、内置台词池含季节场景）。
- 验证：node --test 234/234（218 基线 + 新增 r9-season 16 项：四季/固定+农历节日/夜间因子/天气推导确定性与分布/偏好清洗/粒子计划四季映射·预算·抑制减半/粒子场渐进·回收·清场·性能/问候门/DSL 新字段/行为台词完整校验/节日台词引擎实发·安静抑制/接线免费）；全部改动 JS node --check 通过；Electron+Xvfb 冒烟（夜间马灯光晕+雪粒、手动切雨雨丝、衣柜三开关与今日小镇 title、无控制台错误）；manifest 重生成+校验 OK（45 文件，新增 2 个 web 文件，仍排除 lilith/reborn）。
- 残留：Windows 实机未验（粒子在真实壁纸/浅色文档上的可见度、马灯光晕与任务栏关系、节日道具跟随手感）；农历表至 2035 年，之后需续表（表外静默）；小镇天气为本地推导非真实天气（已明示，手动可覆盖）；雪粒白色在浅色背景上弱可见（克制取舍）；版本号仍 1.1.0，zip n 版。

## 10小时迭代 R10（2026-12-27 03:00 CET）代码结构 + 性能预算门禁
- 目标：god 文件拆分第一刀 + 性能预算门禁 + 死代码清理 + 模块清单。Gemini 个人 5 小时额度 0%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 自审一轮。纯 web 层热更新可达，未 push/未发布云端，自用 IP（lilith/reborn）仍排除发布包。原则：只抽纯数据/纯函数/独立子系统，逐字搬移、行为不变、测试护航，不大爆炸重写。
- 拆分五刀（全部逐字搬移，脚本断言锚点 + 搬移后逐函数与备份比对 VERBATIM）：① `web/engine/town-catalog.js`（496 行）自 town-engine 抽目录数据（食物/饰品/徽章/来信/明信片/赏金档/亲密度阶梯+查表索引），town-engine 2578→2154 行，re-export 同一冻结引用（identity 测试锁死）；② `web/engine/sprite-maps.js`（91 行）自 sprite-renderer 抽通用配件/情绪叠层像素图与色板，sprite-renderer 2165→2125 行；③ `web/engine/pet-helpers.js`（172 行）自 pet-engine 抽 12 个无闭包纯函数（版本比较/热更新新鲜度、配件微调钳制、squash 钳制、雷电几何、每日问候日期解析/时段/轮换台词）；④ `web/engine/fx-sprites.js`（194 行）自 pet-engine 抽 9 个像素 FX 绘制器+像素图（唯一闭包 ctx 改工厂注入，调用点名字/签名不变），pet-engine 7534→7285 行；⑤ `web/engine/perf-budget.js`（82 行）性能单一事实源。
- 性能预算门禁：帧率档（active 0/duoActive 33/calm 66/duoNap 166/idle 100/nap 200ms）、粒子上限（FX 120/环境 36）、缓存上限（图 32/边界 256）原为散落字面量，现 pet-engine/sprite-renderer 只读 perf-budget（数值与拆分前完全一致；season-env 的 MAX_AMBIENT 由门禁测试锁死不许与预算漂移）。tick 预算按 2026-12-27 实测 avg 定标（duo 0.0046/behavior 0.0060/DSL 0.0047/town 快照 0.0036/season 场 0.0038/director 0.0048 ms），预算 0.1–1.0ms 留 20–200× 余量，专抓数量级回归（意外 O(n²)/每 tick 深拷贝/无界数组）；内存门禁 10k 混合纯 tick 堆增长 ≤16MB（实测约 0，--expose-gc 下 -0.13MB）。全部写成 `tests/r10-structure-perf.test.js` 断言（15 项：目录 identity/冻结/索引、helpers 行为表、雷电端点、像素图矩形+色板覆盖、FX 绘制墨点计数、加载序+app 注册表、宿主读预算、god 文件行数天花板、帧率档契约、六个子系统 tick 均值、环境粒子硬上限、堆增长）。
- 死代码清理：全仓扫描 god 文件函数/声明引用计数——pet-engine/town-engine/sprite-renderer/action-director/duo-engine 零死函数零死声明；仅 `web/tools/importer.js` 一处死 const `isSingle` 删除。既有测试两处按新契约更新（batch2 粒子上限字面量断言→perf-budget 事实源+值断言；batch4 vm 载入清单补 perf-budget/sprite-maps 前置，与 index.html 加载序一致）。
- 模块清单：新增 `MODULES.md`（53 个文件行数/职责/UMD 约定/加载序/拆分进度与下一刀候选）。app.js MODULE_SCRIPTS/GETTERS 同步注册 5 个新模块（缺模块缓存击穿重试覆盖，retry 顺序保证 perf-budget/sprite-maps 先于 sprite-renderer）。
- 审计一轮：pet-engine diff 复核（仅删搬移代码+别名+帧率档引用，无行为改动）；21 个搬移函数+2 块数据与备份逐字比对全 VERBATIM；Electron+Xvfb 冒烟（5 新模块齐全、catalog identity、10 页签、无错误横幅、双宠/马灯/雨丝/气泡截图目检正常；仅既有 willReadFrequently 警告）。
- 验证：node --test 249/249（234 基线 + 新增 r10 15 项；解压自检偶发 1 失败定位为 R9 既有性能断言 0.05ms 阈值在并行测试 CPU 竞争下 flaky，已对齐 perf-budget seasonStep 预算）；manifest 重生成+校验 OK（50 文件，新增 5 个 web 文件，仍排除 lilith/reborn）；版本戳 20261227-030000。
- 残留：pet-engine 仍 7285 行 god 文件（宿主接线/物理/渲染编排未拆，下一刀候选见 MODULES.md）；action-director 2680/duo-engine 1944/main.js 1529 未动；Windows 实机未验（本轮无用户可见变化，风险主要在热更新部分部署时新模块 404——app.js 重试已覆盖）；版本号仍 1.1.0，zip o 版。

## 10小时迭代 R11（2026-12-27 03:30 CET）落地页 + 动作墙演示墙 + 隐私页
- 目标：按三案对账裁定施工（落地页 9 区块砍为 5、Hero 与演示墙共用 live stage 不录假视频、零假数据、定价 ¥18-30 买断叙事明示待拍板、隐私封蜡信、字体自托管不引 Google Fonts CDN）。Gemini 5 小时额度 1%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 自审一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包且 docs 零引用。
- 新增静态站 `docs/`（不进 web 热更新包与 EXE，部署时与 web/ 同级即可）：`index.html` 五区块（Hero 活舞台+双角色一句话 / 陪伴 7:5 非对称手账+工具便签 / WANTED 通缉令去白底互动 / 价格+隐私封蜡信+系统要求账本 / 5 问 FAQ+夜巡蓝黄昏 CTA），中英双语 data-zh/data-en 切换（本地存储偏好）；`playground.html` 动作墙（13 动作四分组木牌由 stage 注册表生成、倍速 0.25-1.5×、双宠同台、日夜/暂停、P/T/N 快捷键）；`privacy.html` 封蜡信隐私说明；`assets/site.css` canonical tokens（对账 §5 色板/圆角/暖影/焦点环，零纯黑零玻璃拟态）；`assets/stage.js` 共享活舞台（复用 web/characters 的 cowboy-panda 程序化 draw + pixel-cat 精灵图真渲染，纸芝居三层景片、13 动作时间线、摸头/拖拽抛掷指针、1 槽待播缓冲、squash 弹簧钳制 ±11%、DPR≤2、离屏/后台暂停、reduced-motion 静帧+显式播放钮）；`assets/site.js` 接线（语言/下载复制链接/去底演示/动作墙生成）。
- 去白底演示是真功能：角落 flood-fill 纯函数（只清与边框连通的近白，轮廓内白毛保留）+ 容差滑杆 + 用户自选图本地处理（5MB 上限，零上传）+ 棋盘格透明底 + 任务栏条；示例猫为代码绘制原创图，无网图无 IP 素材。
- 事实门禁（逐条对代码核实）：免费 1 自定义槽位=license.js freeCustomCharLimit:1；Pro=不限槽位+导出宠物包/分享码（R8 既有边界）；定价 ¥18-30 标注「预计/最终定价待拍板」；下载链接/安装包大小/SHA-256/Win10-11 64 位/反馈联系全部 [需核实] 占位，下载钮在链接未定前复制本页链接不伪造文件；SmartScreen 如实披露未签名（package.json signAndEditExecutable:false 与文案互锁测试）；隐私不写零联网——明示 Pro 激活联系授权服务器（设备标识+激活码）与热更新检查两处联网，本地电报站默认关只绑 127.0.0.1，并标注上线前发行包抓包复核；字体只写自托管栈名（Fraunces/LXGW WenKai/Nunito，SIL OFL 1.1），字体文件未打包、当前走系统回退，页脚明示。
- 反 slop 自检逐项过：无紫蓝渐变/玻璃拟态/三栏等宽卡/emoji 图标/假用户数好评墙/倾斜文字卡/1-2-3 步骤条/定价对照表/罐头摸头按钮/规划中死按钮（双宠戏 R6 已实装，13 招全 live）；文案禁词与对偶标题零命中（测试锁死）；眯眼重心=深棕标题+落日橙 CTA+活舞台。
- 审计一轮（Electron+Xvfb 截图目检桌面/移动/去底/夜巡/价格 EN）：移动端顶栏挤爆（品牌换行+下载钮撑成圆）→ 640px 以下藏顶栏下载钮、品牌不换行；移动端舞台被推到首屏外 → Hero 改 flex 重排（标题/副题/舞台/CTA，舞台进首屏）；Hero 文案「右边舞台」移动端方位错误改「下面」；横向溢出 0、控制台错误 0。
- 验证：node --test 264/264（249 基线 + 新增 r11-landing 15 项：零外部请求/无 IP 引用/13 动作注册表与时间线接线/舞台同源复用/flood-fill 行为/去底本地门禁/5 区块/文案事实门禁/SmartScreen 与激活披露互锁/反 slop 禁词与假数据/tokens/中英 parity/无障碍基础）；manifest 重生成+校验 OK（50 文件，docs 不进 web 包）；版本戳 20261227-033000（app 无行为变化）。
- 残留：下载链接/定价终值/签名/SHA-256/安装包大小/反馈联系待 Lance 拍板与发版填入；字体子集文件未自托管（当前系统回退，上线前需打包 OFL 字体子集）；docs 部署路径假设与 web/ 同级（../web 相对引用），独立部署 docs 需同步带 web/characters；网页舞台为简化演出（已明示），晒图/GIF 导出未进演示墙（桌面版已有）；Windows 实机与真实手机未验（Electron 模拟 390px）。

## 10小时迭代 R12（2026-12-27 04:00 CET）全量审计-反省-优化（两轮）
- 目标：安全（IPC/热更新/宠物包/状态入口/存档）、性能（帧率/内存/粒子/启动）、UX（10 页签 IA/首次引导/无障碍键盘 aria/对比度）、审美反 slop、代码（死代码/一致性）全量审计，发现分级、能修的修、修不了的残留。Gemini 5 小时额度 1%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人审计 + 两轮审计-修复-再审计。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 第一轮发现 P0：无。P1 四项全修：① 状态入口 trackAgent 引用不存在的 CONFIG 键（TTL 上下限写反）→ 显式 ttl 的 agent 过期时间为 NaN、永不过期且 DELETE 恒报 cleared:false，改 MIN_TTL_MS/MAX_AGENT_HOLD_TTL_MS 并加真实 HTTP 回归；② 热更新 fetch 无响应大小上限（res.text/arrayBuffer 全量缓冲）→ 流式封顶（HTML 512KB/manifest 256KB/单文件 4MB，超限即断），渲染层 version.json 轮询同步封顶 256KB；③ manifest 逐文件校验最坏 9 批×5s≈45s 无形启动卡死才回退本地 → 整体 deadline（10–20s）封顶；④ 工具箱 10 页签无 tablist/tab/tabpanel 语义与方向键 → registry.js 补齐 role/aria-selected/aria-controls/aria-labelledby/roving tabindex/←→Home End。
- 第一轮 P2 六项全修：存档 init 合并前剥离 __proto__/constructor/prototype（防污染存档自愈而非每次保存被主进程拒）；Esc 分层关闭帮助层→工具箱（右键菜单自有 Esc 不双关）+ help role=dialog/panel role=region；bond-box 粉紫渐变与 skill-box 硬编码黄改走 parchment/brass token（昼夜双主题）、hint 10px→11px；页签 order 撞号（小镇/导入同为 5）→ 唯一 1–10 保持现视觉序；reload-app/check-hot-update IPC 3s 限流防渲染层循环重载；Pro 徽章紫底改黄铜木牌（5.94:1）。
- 第二轮再审计：外部文本进 DOM 全走 textContent（气泡/状态标题/台词包/待办零 innerHTML 拼接）；audio 空闲 15s suspend；canvas DPR≤2 且仅 resize 事件重设；persist 全部 isDirty 门控；死代码扫描 52 文件零死函数、零 console.log、零 TODO/FIXME；有效对比度昼夜 11 对文本 token 实测全 ≥4.5:1（legacy token 已被 R2 系统重映射，勿按旧值误判）。Electron+Xvfb 实机截图抓到新 P2：锁定角色卡硬编码浅底在夜面板发白、文字近乎不可见 → 系统扫 legacy 浅底未被 R2 覆盖者，修 5 处（锁定卡/导入拖放三态/高级区 summary/配件微调选中签）改 surface token，棋盘格透明底与雷电 HUD 黄为有意保留；复拍夜图锁定卡可读。a11y 实机断言：tablist 1/10 tab/1 selected/10 panel/页签序正确/Esc 两层关闭顺序正确。
- 验证：node --test 272/272（264 基线 + 新增 r12-audit 8 项：ttl 真实 HTTP 回归/热更新封顶与 deadline/存档剥离/页签语义/Esc 分层/order 唯一/反 slop 与夜浅底/对比度实算）；manifest 重生成+校验 OK（50 文件）；版本戳 20261227-040000；解压自检见状态文件。
- 残留：Windows 实机未验（本轮改动含 main.js/status-hook-server.js，需新版 EXE 重打包才生效，web 层热更新只带页签/Esc/样式/存档剥离）；签名 manifest 与 Pro 签名 token 仍骨架未强制（等服务端/密钥拍板）；CSP style-src unsafe-inline 为内联样式所需、未加 upgrade-insecure-requests（会打断本地 http 预览，主进程已拦明文 http）；10px 小字仍有 22 处（hint 类已升 11px，全局升字号需逐页签验布局，留 R13 后评估）；pet-engine 7285 行 god 文件未拆（R10 已记录下一刀候选）；版本号仍 1.1.0，zip q 版。

## 10小时迭代 R13（2026-12-27 04:30 CET）终版打包 + 验收清单 + 答卷报告
- 目标：版本号升至 1.2.0 并全处一致、全量测试、终版 r 版打包、实机验收清单与 10 小时答卷报告。Gemini 5 小时额度 1%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 版本一致性：package.json / shell-config.json shellVersion / package-lock.json 根版本两处 / docs 三页页脚与文案 / README 下载文件名与 shellVersion 示例及 tag 示例 / 3_publish_update.bat tag 示例，全部 1.1.0→1.2.0；web 版本戳 20261227-043000（meta + 48 处 ?v= + version.json 一致）；minShellVersion 保持 1.0.1（旧壳可热更新 web 层，电报站面板降级提示；完整功能需 1.2.0 新壳 EXE）。新增 tests/r13-final-release.test.js 5 项锁死上述一致性与红线（bat 纯 ASCII+CRLF、IP 排除 build 与 manifest）；audit-fix 既有版本断言同步 1.2.0。
- 验证：node --test 277/277（272 基线 + 新增 r13 5 项；10 小时起点基线 62 项）；全仓 75 个 JS 文件 node --check 全过；manifest 重生成+校验 OK（50 文件，仍排除 lilith/reborn）；解压自检见状态文件（解压后全量测试+manifest 校验+zip ASCII 名+无 IP/node_modules/.git/dist）。
- 交付物：终版源码包 dango-pet-v1.2.0-20261227r-source.zip（SHA256 见状态文件与 .sha256 旁文件）；实机验收清单与 10 小时答卷报告在 goals/dango-pet/files/。
- 残留：Windows 实机未验（全轮次观感/手感封顶自评，答卷不虚报 10 分）；云端同步（Workers 热更新部署 + GitHub push/tag）与 EXE 重打包（2_build_exe.bat / CI tag v1.2.0）等 Lance 拍板执行；下载链接/定价终值/代码签名/字体自托管/Pro 服务端仍待拍板；pet-engine 7285 行 god 文件下一刀候选见 MODULES.md。

## 10小时迭代加时轮 R14（2026-12-27 01:50 CET）伪骨骼网格变形 + 步态分级 + 表情过渡
- 目标：攻最大短板动效（自评封顶 6）。Lance 令满足需求也要自找痛点不停迭代至约 09:19。Gemini 5 小时额度只剩 2%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 新增 `web/engine/pseudo-rig.js`（599 行纯逻辑 UMD）：导入单 PNG 第二层伪骨骼网格变形。区域标定 calibrateRig 由 sprite-anchors 锚点（头顶/眼/脚/重心/facing）+ 内容轮廓 bounds 推导头/眼带/左右耳/胸腔/尾根尾尖/左右臂/左右腿软区域与颈枢轴，置信度评分；全幅不透明图（未裁剪照片）、退化 bounds、锚点倒置、置信度 <0.45 一律 ok:false 回退既有整图横切片果冻变形。位移场为高斯 RBF 加权：头绕颈枢轴独立旋转、眼带向凝视方向额外平移（眼动幅度 > 头动，差分可读）、耳 perk+弹簧 lag 不对称上抬、胸腔随呼吸横向扩张+微升、尾侧翼随尾链/情绪摇摆（尾尖权重最大）、四肢随步态相位反相摆动+抬腿、手臂反相摆、pawTap 侧臂抬起；脚锚点钉住防漂移滑步；整图 base 果冻（lean/wobble/belly/squish）并入同一位移场，网格是切片的超集而非第二套竞争形变。位移硬上限 5.5% 精灵尺寸，reduced-motion 幅度 ×0.35 且网格降至 6×8。
- 网格渲染 drawMeshSprite：8×10 共享顶点网格（无撕裂），逐格仿射映射源子矩形 + 扩展 margin 重叠盖缝（去掉逐格 clip 后软件渲染 2.88→1.19ms/次，手动合成 base*cell 矩阵再降至约 1.13ms/次，含 drawCharacter 全开销，Xvfb 软件渲染实测；GPU 实机预期更低，未验）。全部仿射先校验后绘制，退化格/getTransform 缺失回退切片。配件/叠层锚点改跟随变形后的头/眼位移，帽子粘在弯曲的头上。标定结果缓存（上限 24，换角色失效）。
- 步态分级 gaitForSpeed：地面速度锚点表（0/35/66 闲逛/96 跟随/135 追食/180/230 跟随跑/300）平滑插值出腿周期 Hz、bob、肢体幅度、前倾角，档位名 idle/amble/walk/brisk/trot/run/dash 只是标签、运动本身无跳变。导演 stepGait 积分步态相位（相位只前进、变速不瞬移腿），amp/blend/lean/bob 平滑交叉淡入淡出（起步/停步/变速都是 crossfade）；宿主传真实地面速度（已知速度精确值 + 速度追踪器测位移覆盖双宠/恶作剧/空间玩法直接改 pet.x，传送跳变守卫）。旗舰团子腿/臂/bob/头滞后/前倾全读步态相位（头 bob 滞后 6% 周期随步幅缩放），橘子 walk 帧按步态相位推进（帧率随速度分级、变速不跳帧/重帧），单 PNG jelly/trot 预设跳跃周期与幅度同源分级；独立绘制（落地页舞台/缩略图）保留原固定周期回退。
- 表情/动作过渡连续性：导演 smoothFace——gaze/headTilt 斜率限幅（与凝视自身 slew 同速，槽位切换/清除/抢占时目标可跳、渲染值不跳，静止值仍精确到达 gaze 1/tilt 2），earPerk/mouthOpen 统一 faceDur 指数平滑；gaze 槽清除后残余衰减发射而非消失；P0（拖拽/安静）下表情衰减归零、步态强制收尾，不再一帧 snap。needsFullFrame 覆盖表情/步态过渡期。
- 诚实上限：伪骨骼不是真骨骼——无分割无补绘，像素只能弯曲不能新造：眼珠是在眼带区域整体平移而非眼窝内转动，无尾巴的图摇不出尾巴，肢体不能绕到身体后方，区域标定是启发式（锚点+bounds），侧脸/夸张比例图区域可能偏移（置信度门+小幅度封顶兜底）。动效自评仍封顶 6，Windows 实机观感（网格手感/步态节奏/眼移可读性）待 Lance 验收，验前不自抬。
- 审计一轮修复（自审 + Electron/Xvfb 合成导入角色 8 姿态对照截图目检 + 性能实测）：尾尖权重过弱（横向归一改按尾根→尾尖距离）、耳 lag 符号反转、空地标输入回退、230px/s 跟随跑档位误标 dash、逐格 clip 性能（去掉+矩阵合成）、P0 下步态继续积分、getTransform 缺失回退、god 文件天花板（网格渲染抽入 pseudo-rig 本体，sprite-renderer 2149/pet-engine 7299 守住 R10 门禁不抬天花板）。mesh 上限入 perf-budget MESH_CAPS 单一事实源+门禁锁漂移。
- 验证：node --test 294/294（277 基线 + 新增 r14-pseudo-rig 17 项：标定区域/尾侧、回退三类、头旋转脚钉、眼差分、耳不对称+胸呼吸、尾翼、肢体反相+paw 抬臂、位移上限/连续性/reduced 缩放、仿射退化拒绝、步态单调/档位/无跳变、导演相位积分+blend 交叉、表情斜率限幅、速度追踪传送守卫、网格绘制格数/回退、性能预算、接线）；manifest 重生成+校验 OK（51 文件，新增 pseudo-rig.js，仍排除 lilith/reborn）；版本戳 20261227-015000。
- 残留：Windows 实机未验（网格观感/步态节奏/1.13ms 软件渲染在真实 GPU 上的余量）；多帧精灵图（橘子）不做网格（帧动画本体+步态帧分级已覆盖，网格会糊像素帧）；区域标定无手动微调 UI（锚点微调已有，区域随锚点走）；版本号仍 1.2.0，zip s 版。

## 10小时迭代加时轮 R15（2026-12-27 02:15 CET）首次体验 + 新手引导深化
- 目标：新用户 3 分钟懂核心玩法——首启入镇仪式、空状态打磨、10 页签信息架构（分组/搜索/常用置顶）、帮助中心。Gemini 5 小时额度 1%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；pet-engine 一行未动（守 7300 天花板），纯 web 层热更新可达。
- 新增纯逻辑 UMD `web/engine/first-run.js`（354 行）：入镇仪式状态机（welcome→起名→选搭档→三件小事→盖章，状态清洗防原型污染/非法步/非法搭档）、自动展示门（只有真新用户：完成或部分完成旧气泡引导、或非首日打开的老用户永不被仪式 ambush，中断的入镇可续走，帮助中心可重走）、起名校验（1–8 字、剥控制符与尖括号）+西部名字池随机、三件小事清单（摸摸头/撕通缉令/喂一口，深链页签）；10 页签 IA 目录（日常 专注·喝水·待办 / 陪伴 换装·小镇·搭档·通缉 / 进阶 导入·电报站·邮局，每签 blurb+搜索别名）、页签搜索排序（标签>别名>blurb）、置顶（最多 3、满额明示）、常用 frecency（计数封顶+7 天半衰期，只进建议行不重排页签栏防光标下跳动）；帮助中心目录 6 章 24 条（入镇三分钟/和它玩/小镇养成/工具箱/分享进阶/隐私排障，旧 13 条扁平指南主题全保留）+全文搜索；空状态文案注册表 13 种（统一声音：空的是什么+为什么没关系+下一步，深链有效性测试锁死）。
- 新增宿主 `web/tools/guide-ui.js`（524 行，非页签）：入镇仪式非模态卡（左下角，宠物全程可见可点；起名即时生效于工具箱标题与完成问候、选搭档真切主宠+另一位记入搭档驿站、三件小事可勾选/去看看深链、盖章入镇印章、稍后再说/Esc 跳过且不再自动弹、完成只标记 toolbox 气泡步不抢 greet/drag/menu 的做中学）；帮助中心（搜索框+分组条目+去看看深链+三件小事进度卡+重看入镇仪式，Esc 先清搜索）；共享空状态组件（图标/标题/提示/行动钮，用户名字只走 textContent）。app.js 注册两模块（缺模块缓存击穿重试覆盖）、Esc 分层加仪式层（仪式>帮助>工具箱）、guide 缺失时回退 index.html 静态指南。
- 页签栏 IA（registry.js 112→374 行）：顶部搜索行（搜「星星/喝水/分享」过滤页签、回车开最佳匹配、Esc 先清过滤不关面板、无结果空状态）、置顶当前钮+右键页签置顶/取消（置顶排最前带 📌 组标、满 3 气泡明示）、常用建议 chips（frecency 前三）、三组各一行带组标（日常/陪伴/进阶）、页签 title 显示 blurb；R12 tablist/tab/tabpanel 语义与方向键保留且跳过搜索隐藏签；`tools.activateTab(id)` 深链入口供帮助/仪式/空状态共用；置顶与用量持久化 `toolbox.pins.v1`/`toolbox.usage.v1`（清洗后落盘）。
- 空状态打磨 11 处全换共享组件（带 guide 缺失回退旧文案）：待办通缉板、小镇来信/食物货架/工坊橱窗/徽章墙（带去换装/去撕榜行动钮）、搭档候选/双人戏目录、电报站 Agent/电报簿、邮局宠物包、通缉引擎未连通。CSS 全走昼夜 token（仪式卡/帮助/搜索行/组标/空状态），reduced-motion 去印章倾斜。
- 审计一轮修复（Electron+Xvfb 全流程截图：仪式五步/页签栏/搜索/置顶/待办空状态/帮助中心/帮助搜索，控制台零新错误）：页签栏初版挤成四行且组标孤行 → 每组一行（row-break 分隔）+页签弹性均分；帮助层 62vh 挤压页签栏 → 限高 48vh 内部滚动；R12 既有断言 tabIndex 字面量按原契约保留。实测：起名「小镇长」+选橘子后标题变「🐱 小镇长的工具箱」、主宠真切换、右键置顶小镇后排第一、搜「星星」过滤剩专注/小镇、无结果提示、三件小事 1/3 进度卡进帮助中心。
- 验证：node --test 306/306（294 基线 + 新增 r15-first-run 12 项：IA 覆盖/搜索排序别名/置顶上限与敌意输入/frecency 衰减/起名校验/自动展示门矩阵/状态清洗与清单进度/帮助目录覆盖与深链/空状态注册表/接线与名字 textContent/registry 语义保留/11 处空状态回退）；全部 web+docs JS node --check 通过；manifest 重生成+校验 OK（53 文件，新增 first-run.js+guide-ui.js，仍排除 lilith/reborn）；版本戳 20261227-021500（meta+52 处 ?v=+version.json 一致）。
- 评分：产品完整度 9.0→9.2（首次体验闭环+IA+帮助中心），审美维持 8.0，整体维持 8.6 自评封顶（实机验前不自抬；新用户 3 分钟懂玩法为设计目标，未做真人可用性测试不虚报达成）。
- 残留：Windows 实机未验（仪式卡与任务栏/多屏位置、右键置顶手感、搜索输入法组合态）；昼主题截图未拍（夜主题实测可读，昼走同一 token 系统）；三件小事为手动勾选（摸头未自动检测，清单诚实标注边玩边勾）；改名只能重走仪式（无独立改名入口）；版本号仍 1.2.0，zip t 版。

## 10小时迭代加时轮 R16（2026-12-27 02:45 CET）商业化补齐：Pro 价值页 + 7 天试用 + 更新日志/反馈
- 目标：攻商业化 7 分短板中代码侧能做的部分——Pro 价值页/试用体验（限时体验 Pro 不锁陪伴）、激活流程 UX、价格页与落地页一致性、更新日志页、反馈入口；定价未拍板保持占位明示。Gemini 5 小时额度 2%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web/docs 层热更新可达，pet-engine 一行未动。
- 新增单一事实源 `web/engine/commerce.js`（239 行 UMD 纯逻辑）：免费/Pro 边界目录（陪伴层永不收费、Pro 只锁身份层：不限量导入+导出宠物包/分享码）、定价占位对象（status:pending、预计 ¥18–30 一次性买断、最终定价待拍板/购买渠道待公布，测试锁死每处公开面都带占位）、7 天试用规则（状态清洗+时长封顶防改存档铸永久试用、lastSeenAt 高水位防回拨时钟拉长、状态文案）、更新日志目录（v1.2.0 八条，只写已交付）、反馈文本生成（字段白名单，激活码/token/设备标识永不入报告；联系方式 pending 占位）。index.html 在 license 前加载，app.js 注册缺模块重试覆盖。
- 试用接入 `license.js`：付费 isPro 与试用严格分离，新增 hasProAccess()=付费或试用中，导入上限（canAddCustomCharacter）与导出门（importer 角色包、post-office 宠物包/分享码）改读 hasProAccess；双宠/小镇/工具等陪伴功能从不查授权（测试锁死）。试用一次、显式点击才开始、无注册无绑卡无联网、存档持久化、到期定时器（6h 封顶续排）+每门复查；到期不删不锁：已导入角色与已导出包都保留，门只暂停「新增」超限导入，文案明示。诚实上限：本地试用是善意预览不是 DRM，清存档可重置，不做惩罚式防刷。
- Pro 价值页（衣柜 license-box 扩建）：陪伴承诺+免费/Pro 双列对比（commerce 目录渲染，与落地页逐条一致测试锁死）+价格占位行+试用按钮/剩余天数/状态文案+激活表单（粘贴带空格自动清洗大写、回车提交、设备标识展示与一键复制、离线 14 天宽限说明）+解绑二段确认（首点武装 5 秒、再点执行，防误触）；激活错误分码（empty/invalid-key/device-limit/network/not-configured/bad-token/bad-signature，网络失败明示激活码未被使用）；成功台词去掉 IP 角色承诺。徽章三态：免费/试用中还剩 N 天/Pro。
- 更新日志与反馈：帮助中心底部加「✨ 新版看点」「💬 反馈」面板（guide-ui，目录读 commerce；反馈本机生成复制、应用不自动发送、剪贴板失败回填输入框手动复制）；帮助目录加「👑 Pro 与试用」章 4 条可搜（区别/试用/激活解绑/新版与反馈）；静态站新增 `docs/changelog.html`（中英双语、零外部请求、反馈锚点+联系方式 [需核实] 占位），落地页价格卡与 FAQ 加试用条、页脚加更新日志/反馈链接，隐私页补试用与反馈只在本机；README 对齐（价格待拍板+试用说明、删未交付的「Pro 专属皮肤/插件」承诺与「获取永久激活码」售卖表述、绑定设备数改以购买页为准，爱发电链接保留为支持开发）。
- 审计一轮修复（Electron+Xvfb 实机：价值页/试用开启/更新日志/反馈截图目检，控制台零错误；试用开启后 badge「还剩 7 天」、isPro=false 而 hasProAccess=true、canAdd(99)=true 实测）：试用钮文字竖排→nowrap；帮助底栏四钮挤压截字→flex-wrap；落地页免费卡文案与目录差词（全部互动→全部双人戏、合并行拆逐条）；guide-ui 行数天花板 560→640（R15 断言按新契约更新并注明）；试用定时器 6h 封顶后不续排→回调续排；应用内日志补试用条与 docs 页对齐。
- 验证：node --test 317/317（306 基线 + 新增 r16-commerce 11 项：定价占位全表面/边界目录与落地页逐条一致/试用纯规则封顶与回拨/license 试用全生命周期与到期不锁/恢复封顶与付费不受试用影响/激活清洗与错误码/门接线与陪伴不查授权/价值页接线与二段解绑/日志三处一致/反馈白名单/帮助可搜）；manifest 重生成+校验 OK（54 文件，新增 commerce.js，仍排除 lilith/reborn）；版本戳 20261227-024500。
- 评分：商业化 7→7.5（价值页+试用+激活 UX+日志/反馈+全表面一致性补齐；下载链接/签名/SHA/定价终值/购买与反馈渠道未定，仍封顶，拍板前不自抬到 8）；整体维持 8.6 自评封顶（实机验前不虚报）。
- 残留：Windows 实机未验（价值页在真实任务栏面板高度/剪贴板权限/激活真实服务器往返）；定价终值、购买渠道、反馈联系、下载链接、代码签名、Pro 服务端签名 token 仍待 Lance 拍板；本地试用清存档可重置（善意预览取舍，已明示）；版本号仍 1.2.0，zip u 版。

## 10小时迭代加时轮 R17（2026-12-27 03:15 CET）审美深化：角色绘本化 + 暖棕 SVG 图标 + 零 emoji
- 目标：攻审美 8.0 短板——角色本体绘本化探索（代码像素识别保留：帽子/尾环/橘子）、UI 微交互抛光、字体排版层级、图标统一暖棕 SVG、emoji 残留清零。Gemini 5 小时额度 2%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，pet-engine 7299/sprite-renderer 2149 行天花板守住（宿主只做行数中性替换接线）。
- 新增 `web/engine/storybook-finish.js`（303 行 UMD）：角色本体三档 finish（衣柜「绘本描边」偏好钮循环，存档持久化）——绘本描边（默认：暖棕半透明墨线沿轮廓剪影扩张描边+暖光/冷影水彩洗+确定性纸纹颗粒，全部裁剪在精灵 alpha 内，帽子/尾环/橘子识别形状不动）、贴纸白边（墨线外加奶油白模切边，可选）、原像素（关，逐字节旧绘制）。团子程序化绘制走既有 ×4 超采样画布直接 finish；橘子精灵帧 ×3 最近邻超采样后 finish 并缓存（上限 72 帧，换档失效），描边不糊像素；雷电闪帧绕过 finish；导入单 PNG 不动（主人原画保留自身边缘，伪骨骼路径不变）；配件/情绪叠层在 finish 后绘制不描边。宿主接线：sprite-renderer 两处 drawImage 行数中性替换为 drawFinishedCanvas/drawFinishedFrame，失败回退原绘制。
- 新增 `web/engine/icon-set.js`（154 行 UMD 纯数据）：79 个手绘感线型图标（24×24、stroke 1.8、currentColor），CSS `--icon-ink` 昼 #7A4A2B / 夜 #E3C9A8 一支暖棕墨；iconSvg 只输出冻结路径表（名字查表不插值，敌意输入回退 sparkle，innerHTML 使用惰性）。接线面：10 页签（TAB_ICONS 映射）+常用 chips+置顶钮/置顶组标、静音钮（volume/volumeOff）、衣柜 11 个偏好钮、空状态大图标、入镇仪式选搭档（partner.emoji 字段退役改 icon: cowboy/cat）、通缉剧目目录、水杯水滴（filled 靠墨色不靠换字）、小镇徽章（medal/lock）、状态气泡标题图标（STATUS_ICON_GLYPHS 改图标名）。
- emoji 清零：web/+docs/ 全量扫描剥离象形文字（约 390 处：页签/按钮/标题/占位符/右键菜单/气泡台词/帮助文案/落地页），只保留产品语言内的排版符号（★ 星星货币/✦/✓/✕/♪/◷/○/◇/▲/↩/箭头）。逐行清理（只动含 emoji 的行）+ 审计修复空白伪影（「 小镇」/模板串首尾空格/属性空格），无 emoji 行的既有空格逐行比对基线恢复；batch2 两条 notify 断言与 r15 标签长度断言按新契约更新。测试锁死零残留（扫描 web+docs 全部 js/html/css）。
- 字体排版层级 + 微交互（style.css R17 区块）：字号阶梯 token（caption 11/body 12.5/title 13.5/display 15）、标题衬线 display、section-label 字距 0.14em、数字 tabular-nums；页签图标 hover 上浮+激活落日橙下划线中心生长、按钮按下 scale(0.97)、卡片 hover 抬升 1px、水杯水滴墨色填充过渡、空状态图标轻浮动、焦点环走主题 token；prefers-reduced-motion 全关动画与位移。
- 审计一轮修复（Electron+Xvfb 昼夜截图：衣柜/小镇/通缉/喝水+双旗舰三档 finish 对照，控制台零错误）：橘子帧分辨率低描边糊 → ×3 超采样；截图帧滞后定位为 capturePage 软件渲染问题（双拍解决，非产品 bug）；首轮全局空白正则误伤无 emoji 文件 → 从 u 版基线恢复后逐行重做并逐行比对。目检：描边柔和不抢识别、贴纸白边清晰、夜主题图标奶油墨可读、页签下划线/偏好钮图标对齐。
- 验证：node --test 324/324（317 基线 + 新增 r17-storybook-icons 7 项：图标表惰性/全目录图标覆盖/零 emoji 全仓扫描/finish 模式与配方上限/扩张环与确定性纸纹/宿主接线与天花板/CSS token 与 reduced-motion）；web+docs 全部 JS node --check 通过；manifest 重生成+校验 OK（56 文件，新增 icon-set+storybook-finish，仍排除 lilith/reborn）；版本戳 20261227-031500。
- 评分：审美 8.0→8.4（角色本体绘本化+图标统一+零 emoji+排版层级/微交互；字体文件未自托管、导入图不描边、Windows 实机未验封顶）；整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（描边在真实壁纸/任务栏前的观感、贴纸白边与深色背景、finish 每帧开销在真实 GPU 上余量——团子逐帧 finish 约 24 次剪影盖章 160×160，软件渲染截图无卡顿迹象但未做帧率实测）；配件/叠层不描边（与本体墨线略有层次差，属取舍）；导入单 PNG 与多帧自定义精灵不做 finish；右键菜单/分享卡仍纯文字（★ 保留）；版本号仍 1.2.0，zip v 版。

## 10小时迭代加时轮 R18（2026-12-27 03:45 CET）代码深化：god 文件下一刀 + 11px 字号地板
- 目标：攻代码结构 8.6——pet-engine god 文件下一刀（菜单/气泡 DOM 抽模块，逐字搬移行为不变）+ 10px 小字升字号逐页签验布局。Gemini 5 小时额度 2%（约 04:22 CET 重置，agy usage 实查），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达。
- 新增 `web/engine/menu-bubble.js`（340 行 UMD）：自 pet-engine 逐字搬移 269 行——语音气泡（updateBubblePosition/say 28 行）、右键菜单（ctxMenuPrevFocus 状态+getCtxMenuItems/buildContextMenu/restoreFocusOrPill/hideCtxMenu/activateCtxMenuItem 173 行）、菜单定位（contextmenu 处理体 17 行→showContextMenu）、菜单键盘导航（keydown 处理体 51 行→handleCtxMenuKeydown）。脚本抽取+机械替换：自由变量改 host.*（pet-engine 以 live getter 注入，quietMode/townSnap/activeChar 等每次读都是当前值，与原闭包等价；IS_ELECTRON→host.isElectron，e.clientX/Y→参数），反向替换与原文逐字节比对全 VERBATIM 才落盘。气泡定时器/定位缓存/菜单前焦点状态随代码迁入模块，状态气泡与 resize 两处共享状态改走 clearBubbleTimer/resetBubblePositionCache 接缝；宿主别名（say/updateBubblePosition/hideCtxMenu/activateCtxMenuItem/showContextMenu/handleCtxMenuKeydown）保持全部调用点不变。pet-engine 7299→7070 行（-229），新天花板 7100 测试锁死；index.html 在 pet-engine 前加载，app.js 注册缺模块缓存击穿重试覆盖。既有三处测试断言（r6 duo-toggle/r7 mischief-stop/spatial 菜单标签）按新契约改读 host+menu-bubble。
- 11px 字号地板：style.css 全部 <11px 字号升至 --fs-caption token（11px）——10px 共 23 处（R12 记录 22 处，R15 页签组标新增 1 处）+ 10.5px 13 处 + 9.5px 3 处 = 39 处统一 `var(--fs-caption, 11px)`，涉及换装（角色徽章/配件微调签·标签·值·提示）、导入（副文/元信息/字段标签）、小镇（时钟注/碎片药丸/拥有·槽位·效果/徽章说明/偏好徽章等）、待办（删除确认/印章/档位封/逾期标）、搭档（角色标/蜡封题/选择副文/免费徽章/候选标）、通缉（剧目标）、页签组标。固定宽约束逐一核对：微调标签 2 字/26px 基、微调值 ≤4 等宽字符/34px、小镇效果行 nowrap+ellipsis、蜡封题 50px 内 2 行钳制、角色标 16px 圆盘单字、组标字距下三组各一行不挤。docs 站点最小字号 .6875rem=11px 本就达标；canvas 道具文字 10px（通缉令纸条/状态牌绘制，非 UI 文本）保留。测试锁死全仓 CSS 无 <11px font-size。
- 审计一轮（Electron+Xvfb 逐页签度量：10 页签×昼夜两主题，面板 332px 内逐元素横溢检测全零、scrollWidth=clientWidth、每签最小计算字号=11px；真引擎右键菜单实开 14 项标签正确；气泡实拍可见；控制台零错误）：无溢出无截断，无需布局修正。截图帧滞后一拍为既有 capturePage 软件渲染问题（R17 已记录），以 DOM 度量为准。
- 验证：node --test 334/334（324 基线 + 新增 r18-menu-bubble-type 10 项：气泡显隐/安静门/状态槽抢占/定位钳制去重、菜单构建序与敌意标签惰性/非 Electron 无退出项、激活分发、定位钳制焦点恢复、键盘导航、接线别名天花板、字号地板与布局守卫）；全部 web+docs+tests JS node --check 通过；bat 纯 ASCII+CRLF；manifest 重生成+校验 OK（57 文件，新增 menu-bubble.js，仍排除 lilith/reborn）；版本戳 20261227-034500。
- 评分：代码结构 8.6→8.7（god 文件第二刀落地且逐字可验、菜单气泡可独立 Node 测试、字号地板消除可读性长尾；pet-engine 仍 7070 行、action-director/duo-engine/main 未拆封顶）；审美维持 8.4（小字可读性提升属无障碍地板，不虚抬审美）；整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（右键菜单/气泡行为不变但真机焦点与任务栏关系、11px 小字在真实 DPI 缩放下观感）；pet-engine 仍 7070 行（下一刀候选：热更新轮询、状态/双宠/恶作剧宿主接线，见 MODULES.md）；canvas 道具 10px 字保留；版本号仍 1.2.0，zip w 版。

## 10小时迭代加时轮 R19（2026-12-27 04:15 CET）创意守成+新玩法：小镇周报分享图 + 成就图鉴
- 目标：创意 9.5 守成再一击——把已有陪伴数据变成可分享的绘本风周报卡 + 一页看全的成就图鉴。Gemini 5 小时额度 3%（约 04:22 CET 重置，agy usage 实查），按硬停惯例本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达。
- 新增纯逻辑 UMD `web/engine/town-journal.js`（249 行）：小镇账本——每日指标桶（专注分钟/巡逻/撕榜/喝水/摸头/通缉剧目/双人戏/来信/星星，逻辑日 04:00 与小镇一致，保留 28 天滚动修剪）、seen 收集（双人戏/通缉剧目/来信各自计数）、清洗防原型污染/敌意 id/坏日期/超量封顶；ISO 周汇总 weekSummary（周一至周日、未来日标记灰显不假装已发生、上周专注差值、最佳日、到镇天数、无惩罚标题文案池——空周也是「灯一直给你留着」）；图鉴进度 atlasProgress（五收藏行+总进度，have 钳制 total）。诚实规则：账本只记 R19 后真实发生的事，不回填虚构历史。
- 记账接线：town-engine 新增 `town.journal` 存档键（独立键，老存档无损升级；journal 模块缺失时降级无账本不破小镇），钩子覆盖巡逻完成/中止（中止只记专注不记巡逻）/撕榜/喝水/摸头/每日来信，snapshot 带 journal，外部事件入口 recordJournal（duo/mischief 白名单）；pet-engine 双人戏 skit_end 进度 ≥0.4 才入图鉴、通缉 act_end 才记（被赶走/打断不算看过）。审计修复两处诚实回填：来信 seen 由既有 cumulativeLoginDays 真实计数种子（老用户不从 0 起）、通缉剧目图鉴读 max(账本, 导演既有 counts)。
- 周报卡 `share-card.drawWeeklyReport`（1080×1440 绘本风）：DANGO TOWN GAZETTE 报头+小镇周报刊名+日期区间/陪伴天数、纸剧场舞台真渲染宠物+印章（全勤巡逻/本周已巡逻/灯火留守）、本周标题句、七日专注柱状图（今日酒馆红、未来日灰、数值标注）、六项数据（专注含上周差值/撕榜/喝水/摸头/通缉剧目/双人戏+来信）、水印；全部数字画家侧二次钳制、名字/标题清洗截断。邮局页签新增「小镇周报（免费）」卡：实时预览+保存 PNG+复制图片，与明信片同主题昼夜切换，本地合成零上传，不锁 Pro（陪伴层）。
- 成就图鉴（小镇页签新区块，徽章墙之后）：总进度条+五收藏进度行（徽章 8/双人戏 10/通缉剧目 7/小镇来信 14/明信片 12，共 51）+三组收集 chips（双人戏目录/通缉剧目/小镇来信，未遇见显示 ？？？ 虚线灰 chip 不剧透、已看显示名称与次数 title）+诚实说明（从现在开始记账、不催进度、周报在邮局生成）。页签搜索关键词补「图鉴/成就/收集/周报」；更新日志应用内+docs 双处加条目；MODULES.md 登记新模块与行数。
- 审计一轮（Electron+Xvfb 实拍：小镇图鉴区 0/51 空态布局/邮局周报预览 canvas 1080×1440/独立 harness 带一周数据渲染周报卡目检，控制台零新错误）：周报 delta 文案截断→紧凑「(上周+65)」、底部留白过大→舞台/柱图/数据行距放大；town-engine 2198 行守住 2200 天花板不抬（记账代码压缩合并）；图鉴 CSS 全走昼夜 token、字号 ≥11px 地板测试锁死。
- 验证：node --test 345/345（334 基线 + 新增 r19-weekly-atlas 11 项：账本清洗/原型/修剪/seen、ISO 周界/未来日/上周差值、空周文案、图鉴钳制、town 记账全钩子+持久化+中止语义、周报画家文本与敌意输入钳制、接线与字号地板）；manifest 重生成+校验 OK（58 文件，新增 town-journal.js，仍排除 lilith/reborn）；版本戳 20261227-041500。
- 评分：创意维持 9.5（周报把陪伴数据变传播物、图鉴给收集欲一个家，属守成深化不虚抬到 9.6+，实机分享意愿未验）；产品完整度维持 9.2；整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（周报保存/复制剪贴板、图鉴长列表滚动手感）；账本 28 天滚动（更早周报不可回溯，属取舍）；双人戏 seen 无历史回填（R19 前看过的戏需再看一次点亮，已在图鉴说明）；周报只有竖版 3:4 一种尺寸；版本号仍 1.2.0，zip x 版。

## 10小时迭代加时轮 R20（2026-12-27 04:45 CET）动效再攻：表情谱 + 预备/收势全覆盖审计 + 像素音效
- 目标：攻动效封顶 6 的三块短板——表情系统深化、动作预备与收势全覆盖审计、音效设计。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查，未恢复），按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达。
- 新增纯逻辑 UMD `web/engine/expression.js`（236 行）：连续表情参数向量（eyeOpen/eyeArc/eyeWide/browRaise/browAngle/mouthCurve/mouthOpen/mouthWidth/cheek + valence/arousal 谱坐标），14 个情绪锚点（neutral/content/happy/excited/curious/surprised/focused/shy/annoyed/grumpy/sleepy/yawning/eating/proud）；静息脸由小镇心情（valence）与精力（arousal/眼皮）连续推导，无档位跳变；反应/idle/宠物状态/凝视/烦躁/被拎/打盹按优先级以动作包络（reactionEnv/idleEnv）为权重混合——预备阶段表情生长、收势阶段融回静息脸；分参数时间常数平滑（眼快、眉慢、脸颊最慢），抢占也不一帧跳脸；settled 阈值按视觉不可见定标，不劫持打盹 5fps/idle 10fps 节流。
- 导演接线（action-director 2812→2962）：pose 新增 reactionEnv/idleEnv/expression；全部 8 反应 + 6 idle 变体 + 躲避 + 被拎都有脸（此前只有 loading/volume/paw-pat 碰脸槽），欢呼嘴随节拍开、哈欠嘴随包络长、打盹眼皮随 napProgress 连续合；宿主传心情/精力/专注信号。旗舰团子程序化脸改参数化绘制（眼椭圆与开心弧 alpha 交叉淡化、眉升降+内外倾角+颜色交叉、嘴三段曲线/开合宽高/舌头淡入、脸颊淡入、汗滴淡入），无导演 pose 的独立绘制（落地页/缩略图）由旧离散条件合成同一向量保原貌。精灵/导入角色读同一向量做叠层强度（脸颊红晕、汗滴/凝视 glint 连续 alpha，sprite-renderer 行数中性守 2149 天花板）。
- 预备与收势全覆盖审计：新增 `auditActionTiming()` 从真实工厂枚举全部 64 个导演动作定义（反应/idle/躲避/凝视/空间/点按/被拎 × 层），测试锁死每个都有 startDur>0 预备与 stopDur>0 收势；审计发现并修复四类硬伤——① 多数反应 authored squash 只覆盖 loop，loop→stop 时 squashHint 一帧消失、start 无蓄势：通用 crouch-in/settle-out 补齐所有未覆盖阶段；② idle sky/scratch/tailPlay/countStars 无身体预备/收势：同款补齐；③ tap stop 提前 return 丢 squash：改包络衰减；④ liftFace/dodge 脸为空或只有耳：补嘴/耳包络。宿主侧审计：双宠 entering/leaving/skit、通缉 out/beat/return、空间多阶段均有进出相位，squash 弹簧平滑状态切换；triggerAction（敬礼/舞蹈/摸头）新增预备冲量进 squash 弹簧。审计表由工厂生成不手抄，防漂移。
- 音效设计（audio.js 重写为 UMD 228 行）：18 声程序化像素音效目录（方波/三角波音符 + 带通噪声，全部 ≤0.7s、增益封顶、逐声限频、6 声部上限），新增 pat/dodge/stamp/star/yawn/salute/page/error 并接落点（爪拍/敬礼/舞蹈/开启预览）；**默认关**——新装静默，工具箱喇叭或换装「像素音效」开关 opt-in，老用户显式 muted 存档迁移保留，sfx.v1 存档优先；单一主增益 + 30ms 音量斜坡（雷电音效改走主增益不再绕过音量）；**音量键联动**——开启音量键反应后系统 VolumeUp/Down 同步步进音效音量（预览 squeak 音高随档位）、VolumeMute 开关音效，宠物竖耳反应保留且专注时只调音量不打扰；换装页新增音效开关+音量档（30/50/70/85/100%）双钮，喇叭钮开启时预览、开面板同步状态；帮助与更新日志（应用内+docs 双处）同步明示默认关。
- 审计一轮修复（Electron+Xvfb：10 情绪锚点对照条+烦躁 0→1 扫掠截图、换装页音效双钮实拍，控制台零新错误；全量测试抓三处）：表情 settled 阈值劫持打盹/idle 帧率门→视觉阈值+valence/arousal 不计帧门+初始脸对齐静息脸防启动漂移；宿主 ctx 字面量撞 R4「energy: 60 占位」门禁→改逐 tick 赋值；目检眼/嘴可读性加强（眼高回 2.0、弧线加粗、嘴段加高、眉倾角幅度加大）。实测：新装 sfx enabled=false、审计 64 定义零缺预备/收势、换装页「像素音效: 关（默认）/音效音量: 70%」布局正常。
- 验证：node --test 360/360（345 基线 + 新增 r20-expression-sfx 15 项：锚点范围/混合钳制、静息脸连续单调、包络权重/烦躁与打盹无跳变、分参数错峰平滑、导演表情生长与融回、哈欠/眼皮包络、64 定义审计全覆盖、通用预备收势补齐、宿主/双宠/通缉/空间进出相位、团子参数脸绘制、精灵读穿、音效默认关与迁移、目录短时增益封顶、音量键步进/开关/持久化、接线与天花板）；manifest 重生成+校验 OK（59 文件，新增 expression.js，仍排除 lilith/reborn）；版本戳 20261227-044500。
- 评分：动效仍封顶 6（表情/预备收势/音效三块补齐但 Windows 实机观感与听感未验，验前不自抬），整体维持 8.6 自评封顶。
- 残留：Windows 实机未验（表情在真实桌面尺寸/壁纸前的可读性、音效听感与音量键真机拦截行为、预备冲量手感）；副宠无独立表情向量（走旧离散回退+叠层）；导入图不画新五官（原画保留，只读叠层强度）；音效默认关后番茄闹钟同受开关控制（opt-in 取舍，帮助已明示）；版本号仍 1.2.0，zip y 版。

## 10小时迭代加时轮 R21（2026-12-27 05:15 CET）产品守成：存档备份/恢复 + 设置搜索 + 快捷键自定义
- 目标：产品完整度 9.2 守成三件套——全存档一键备份/恢复校验、设置搜索、快捷键自定义（默认不注册全局，应用内）。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复），按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，pet-engine 一行未动（7084，守 7100 天花板）。
- 新增纯逻辑 UMD `web/engine/save-vault.js`（544 行）：① 全存档备份格式 v1（format/version/appVersion/createdAt/data/checksum）——存档键目录 5 组 45 键（伙伴外观/小镇/工具/角色宠物包/偏好陪伴记录，测试扫描源码全部 storage 键字面量+town/daily 键块，未登记即失败）；CRC32 over 规范化序列化（键排序，顺序无关）防截断/误改，校验在清洗前对文件原数据验，篡改一字即拒；**license 键永不进备份**（含 Pro token+设备标识，备份文件正是会被邮件/网盘转手的东西，凭证不随行，Pro/试用不迁移、换机重新激活，UI/帮助明示）；未知未来键原样携带（otherKeys），恢复时目录键精确回滚（备份没有的目录键清掉）、未知现存键保留（旧备份不 wipe 新版数据）、排除键永不触碰；解析全防御（16MB/200 键上限、原型污染键任意深度剥离、错误码 empty/too-large/not-json/bad-format/bad-version/checksum/no-data 分码说人话）；预览只报计数与防御性 peek（伙伴名/陪伴天数/星星/角色/宠物包/待办），不渲染存档原文。② 设置搜索目录 24 条（换装 13 偏好+角色/配件/缩放/备份/快捷键/Pro+跨页签通缉强度/双宠/电报站/导入/改名），标签>关键词>简介排序（与 R15 页签搜索同规），focusId 深链闪烁定位且测试锁死目标元素存在。③ 快捷键目录 8 动作（开关工具箱 Alt+T/安静 Alt+Q/音效 Alt+M/召唤搭档 Alt+D/召回 Alt+R/帮助 Alt+H/搜设置 Alt+F/敬礼 Alt+S），校验拒绝纯打字键与 Shift+字母、保留键（Esc/Tab/方向/音量键/F5/F11/F12）、危险组合（Ctrl+R/W/T/N/Q、Alt+F4/Tab）与 Win/Cmd 组合（归操作系统）；冲突改绑拒绝并点名占用者，清除=显式未绑定，存储污染自愈回默认（目录序先到先得）；匹配器忽略长按重复/IME 组字/可编辑目标。
- 宿主 `web/tools/settings-care.js`（524 行，非页签）：换装页顶部设置搜索框（回车直达最佳匹配、Esc 先清搜索不关面板、点击深链+闪烁定位）；Pro 盒上方「存档备份与恢复」（一键导出 JSON 下载+校验码回执、导入文件校验→预览→先导出当前留底→二段确认→applyRestore 原子写入→自动重启，写入失败明示未改动）与「快捷键自定义」（改绑捕获按下新组合、Esc 取消、冲突点名、清除/恢复默认）；应用内分发单例 keydown 监听，**不注册任何全局热键**（窗口未聚焦时按键无事发生，与音量键 opt-in 是两回事），改绑捕获期间分发让行。storage.js 新增 snapshot（深拷贝快照）/applyRestore（全量 set/remove 先落缓存再一次 flush，禁止键二次拒绝）接缝。帮助中心新增搜设置/备份/快捷键三条，页签搜索关键词补备份/快捷键，更新日志应用内+docs 双处同步，静态帮助兜底补一行。全部免费不锁 Pro（守陪伴不锁铁律，备份是数据主权不是身份层）。
- 审计一轮修复：恢复计划改确认时按实时存档重算（预览后宠物还在生活，旧计划 remove 列表会过期）；改绑捕获中点另一行时旧捕获收尾重渲染会 detach 新按钮→按 data-action 重查节点重启捕获；导出超 16MB 时明示恢复会被上限拒绝并给出瘦身路径（删大角色图）；搜索结果去掉 listbox/option 伪语义（按钮就是按钮）；reduced-motion 补过渡关闭（R17 门禁抓到新块成最后一段）。Electron+Xvfb 实测：搜「备份」命中存档备份与恢复、8 行快捷键默认 Alt+T 起、live 快照备份 21 键构建+解析校验通过、改绑安静 Alt+Q→Alt+K 落盘、Alt+K 真触发安静切换、搜索框内 Alt+T 不误触工具箱、面板零横溢、控制台零错误；截图目检搜索框与结果行昼主题可读。
- 验证：node --test 376/376（360 基线 + 新增 r21-save-settings-shortcuts 16 项：备份排除凭证/未知键携带/校验顺序无关与篡改拒绝/伪造文件剥离/预览防御/恢复计划三规则/存档目录源码全覆盖扫描/设置搜索排序与深链有效/快捷键默认唯一/校验拒绝表/改绑冲突清除自愈/匹配器四守卫/接线加载序/无全局热键与二段恢复/storage 接缝/帮助日志一致/CSS token 与字号地板与天花板）；manifest 重生成+校验 OK（61 文件，新增 save-vault+settings-care，仍排除 lilith/reborn）；版本戳 20261227-051500。
- 评分：产品完整度维持 9.2（守成补齐数据主权/可发现性/键盘效率三块长尾，实机换机恢复未验不虚抬到 9.3+），整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（备份文件下载落点/文件选择器、恢复重启全流程、Alt 组合在真实键盘布局与输入法下的 key 值、桌宠窗口未聚焦时快捷键无响应是否符合预期）；备份不含 Pro/试用（有意取舍，已明示）；备份为明文 JSON（自定义角色图在内，保管责任在用户，文件不含凭证）；快捷键不支持 Win/Cmd 组合与纯单键（防抢键取舍）；版本号仍 1.2.0，zip z 版。

## 10小时迭代加时轮 R22（2026-12-27 05:45 CET）终局打磨：全功能走查自动化 + README/帮助一致性
- 目标：终局收口——全功能走查清单自动化（冒烟脚本覆盖十页签/核心流程）、README 与帮助中心一致性、答卷终稿更新至 R22、验收清单更新。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复），按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web/docs/scripts 层热更新可达，pet-engine 一行未动。
- 新增 `scripts/smoke-check.mjs`（322 行，零依赖只读，`npm run smoke`，`--json` 机器读）：发版前一键走查 24 项五组——十页签（目录/三组/注册 id+order 1–10/标签图标/搜索置顶/加载接线）、加载与版本（58 脚本存在且 ?v= 与 meta/version.json 三处一致、重试注册表覆盖全部脚本、版本号五处一致）、核心流程纯逻辑（入镇仪式/存档备份往返+凭证排除+篡改拒绝/设置搜索深链+快捷键匹配守卫/宠物包分享码往返/小镇账本周报图鉴/表情音效季节/商业化边界）、文档一致性（README 十页签真实标签+功能面+事实门禁、帮助中心每页签深链+新功能可搜、空状态深链、changelog 应用内与 docs 逐条一致）、发布红线（IP 三处排除、bat 纯 ASCII+CRLF、docs 零外部请求、无 console.log/TODO 残留）。逐项 PASS/FAIL、失败非零退出；不替代单元测试与 Windows 实机验收（观感/手感仍只能实机验，脚本头注明）。
- 审计一轮（冒烟首跑 16/24 红，分诊后真漂移四处全修）：① 热更新缺脚本自愈缺口——十页签工具脚本、双内置角色、cursor-follow 此前只做响亮校验不做缓存击穿重试，传播期 404 会硬失败而非自愈；app.js MODULE_SCRIPTS/GETTERS 补 13 项（页签 getter 查注册表、角色 getter 查角色注册表），现覆盖 index.html 全部 57 脚本。② README 功能面滞后 R14–R21：补入镇仪式/帮助中心/十页签三组真实标签/小镇养成+成就图鉴/设置搜索+存档备份+快捷键/像素音效默认关/团子邮局+小镇周报/四季夜间/绘本描边+表情+伪骨骼，页签引用去掉退役 emoji 名，免费版清单与快捷玩法表对齐，开发者节加测试与冒烟命令，隐私节加备份文件说明。③ 帮助中心缺周报/图鉴/音效/绘本描边：新增 3 条（7 章 34 条）+邮局/导入条目补周报与伪骨骼，静态兜底指南同步。④ 更新日志双处措辞漂移（邮局条试用句）：commerce 与 docs/changelog 逐字对齐并双处新增终局打磨条（12 条）。冒烟脚本自身三处 API 误用（仪式门签名/账本 dateKey/TODO 常量名误报）修正后 24/24 全绿。
- 验证：node --test 381/381（376 基线 + 新增 r22-final-polish 5 项：冒烟全走查通过且分组齐全、重试注册表覆盖全部脚本、帮助新功能可搜、README 标签功能面与事实门禁、changelog 双处逐字一致）；Electron+Xvfb 实开：十页签注册齐全、工具箱面板打开 10 个 tab、帮助中心搜「绘本描边」命中、控制台零错误；manifest 重生成+校验 OK（61 文件，仍排除 lilith/reborn）；版本戳 20261227-054500。
- 评分：整体维持 8.6 自评封顶（终局打磨是守成与防漂移，实机验前不自抬；冒烟自动化降低的是发版回归风险，不是观感分）。
- 残留：Windows 实机未验（验收清单已更新至 R22，含 R14–R21 新功能项与冒烟脚本前置检查）；冒烟只验纯逻辑与文档一致性，不验 DOM 渲染细节与手感；定价终值/下载链接/签名/字体自托管/Pro 服务端仍待 Lance 拍板；版本号仍 1.2.0，zip aa 版。

## 10小时迭代加时轮 R23（2026-12-27 06:15 CET）台词与内容扩充：245 句双声线 + 来信 30 封 + 节日双人戏
- 目标：自找痛点攻内容复读——双声线再加 200+ 句场景台词防复读、小镇来信扩至 30 封、节日专属双人戏。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达。
- 新增 `web/data/dialogue-expansion.js`（纯数据）：19 个核心场景 × 双声线 × 6 句 = 228 句 + 薄场景补齐 17 句（stare 基线仅 1 句/声线、sedentary 3/2、water_done 3/3，审计发现合并后不足 11 句即补）= **245 句**，团子干幽默警长腔/橘子活泼副手腔分明，短句 ≤14 字、零 emoji、零惩罚话术、dailyCap 2。宿主合并逻辑由 Object.assign 覆写改为按场景 concat（season+expansion 两包，缺包降级不丢台词），合并后团子 294 句/橘子 282 句/neutral 53 句（37 场景），每个核心场景双声线均 ≥11 句。neutral 有意不扩：导入图不借名角台词的铁律不变。index.html 加载序 dialogue-pools→season-dialogue→dialogue-expansion→pet-engine，app.js 重试注册表覆盖，pet-engine 7092 行守 7100 天花板。
- 小镇来信 14→**30 封**（town-catalog 新增 16 封：擦窗/慢行木牌/跑调钢琴/靴筒藏饼干/屋顶夜猫/修驿站灯/邮筒野花/彩虹投降/旧巡逻本/野草金海/老邮差的茶/身体结案/慢两分钟的钟/马灯飞蛾/仓库盘点/晚霞信），唯一性与长度（31–53 字）测试锁死；轮换公式 (day-1)%30 自动覆盖新信，成就图鉴来信总数动态读 DAILY_LETTERS.length 自动变 30（总收藏 51→70：徽章 8+双人戏 13+通缉 7+来信 30+明信片 12），老用户 seen 种子逻辑不变。
- 节日专属戏 3 出（双人戏 10→**13 出**）：春节挂灯笼（除夕/春节）、中秋分月饼（中秋）、圣诞拆礼物（平安夜/圣诞），各 6 拍 11 秒、4 个台词键 × 三声线 × 2 句、Lv.0 不锁羁绊、每日上限 2、冷却 4 小时、权重 60（节日当天优先于日常戏）。duo-engine 新增 trigger.holidays 节日门：校验（1–4 个节日 id 格式）、自主抽选与非手动 playSkit 双重拦截（reason:'holiday'），手动目录点播预览绕门（与通缉预览同规），catalog 暴露 holidays 供驿站提示；宿主 duoEnv 注入 season-env 当前节日 id。节日 id 与 season-env HOLIDAYS 目录逐一对齐测试锁死。
- 同步面：更新日志应用内+docs 双处新增内容扩充条（13 条）且双人戏计数 10→13 逐字一致；README 双人戏 13 出+节日戏名单+来信 30 封；MODULES 登记新数据文件与行数；旧断言按新契约更新并注明（r4 来信 30、r6 13 出/Lv0 九出、r22 日志末条）。
- 审计一轮：245 句与 base+season 全量比对零重复文本/零重复 id、无孤儿场景（每场景行为表可触发）、行为引擎以合并池成功创建；来信 30 封唯一、轮换 30 天全覆盖；节日门四象限（非节日自主拒/错节日拒/手动预览放行/节日当天放行）+ 畸形 holidays 校验拒绝，测试锁死。
- 验证：node --test 389/389（381 基线 + 新增 r23-content-expansion 8 项），冒烟 24/24，manifest 重生成+校验 OK（62 文件，新增 dialogue-expansion.js，仍排除 lilith/reborn）；版本戳 20261227-061500。
- 评分：创意维持 9.5（内容深度防复读属守成，节日戏实机观感未验不虚抬），整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（节日戏在真实桌面与节日道具同屏观感、台词频率体感）；节日戏只有春节/中秋/圣诞三档（其余 8 个节日仍只有台词+道具，无专属戏）；neutral 声线台词仍薄（53 句，铁律取舍）；版本号仍 1.2.0，zip ab 版。

## 10小时迭代加时轮 R24（2026-12-27 06:45 CET）多显示器深化 + DPI 缩放审计
- 目标：自找痛点攻多屏体验——副宠跨屏/跟随屏切换/面板定位 + DPI 缩放适配审计。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；渲染层热更新可达，跟随光标所在屏在主进程需新版 EXE 重打包（minShellVersion 保持 1.0.1，旧壳无此托盘项、其余照常）。
- 审计发现四处真痛点：① 切屏只做绝对值 clamp——2560 屏 72% 处的宠物切到 1366 笔记本屏被拍到右边缘，副宠 y 无条件瞬移地面（半空/爬墙也落地），食物坐标不迁移留屏外；② DPR 硬封顶 2——Windows 250%/300% 缩放（小尺寸 4K 常见）整画布被放大发糊；③ 气泡锚点固定 125px 半宽 clamp，视口 <250px 时气泡溢出屏外，右键菜单只 clamp 不翻转、贴边时滑到宠物底下远离点击点；④ 拖拽过的工具箱面板切屏只 clamp 不按比例迁移，相对位置丢失（默认右锚定无此问题）。
- 新增纯逻辑 UMD `web/engine/display-layout.js`（255 行，渲染层与主进程共用同一份几何）：effectiveDpr（真实 DPR 上限 3 + 24M 背板像素预算防超宽屏爆画布、1/100 取整防抖动）；classifyResize（resize/dpi-only/same，同尺寸异 DPI 切屏不再清 dodge/approach/轨迹运动状态）；remapX/remapGroundY（开阔地面按比例、贴墙 120px 内保墙距、站立保站立、挂顶保顶距、半空高度按地面线比例）；remapCast（主宠+副宠+食物整体迁移，副宠保与主宠的有符号间距一起跨屏、窄屏放不下翻到宽敞侧不叠主宠）；clampPanel/remapPanel（超大面板钉边距不负坐标）；menuPosition（贴边翻到光标另一侧、双侧不 fit 才 clamp）；bubbleAnchor（窄视口半宽自适应）；nextFollowDisplay（跟随判定：另一屏停留 1.2s 才跟、3s 冷却防乒乓、安静/关闭/同屏全不跳、候选离开即重置）。
- 接线：pet-engine resizeCanvas 改 remapCast（7092→7090 行守 7100 天花板，DPR 初始化/逐帧检查/resize 三处统一 effectiveDpr，holidayPropX 切屏重置）；menu-bubble 气泡+菜单定位走新模块（缺模块回退旧公式）；app.js 面板比例迁移（隐藏期间切屏保留旧视口、打开时再迁移；拖拽开始重锚当前视口防打开竞态，审计实测抓到）+重试注册表覆盖；index.html 在 perf-budget 后加载。主进程：托盘「显示器」子菜单新增「跟随光标所在屏」勾选（默认关、仅多屏时出现、shell-prefs 持久化且旧 prefs 文件无此字段=关、手动选屏自动关跟随、关跟随回手动偏好屏、拔屏清跟随目标回退偏好/主屏），判定骑既有光标轮询不新增定时器。
- 同步面：更新日志应用内+docs 双处新增多显示器条（14 条，逐字一致，明示默认关+需新版外壳）；README 托盘行补多屏说明；帮助中心「系统托盘与多显示器」条目可搜（多屏/双屏/DPI/发糊）；MODULES 登记新模块与行数。
- 审计一轮（Electron+Xvfb 模拟切屏 1280→900→1600：画布背板随尺寸、宠物落地面、面板比例迁移、控制台零错误，截图目检）：抓到面板打开后立刻拖拽的视口竞态并修复（拖拽重锚）；空间玩法导演每帧读 env.W 自适应、节日道具锚点切屏重置后平滑收敛。
- 验证：node --test 403/403（389 基线 + 新增 r24-display-dpi 14 项：DPR 各档/预算、resize 分类、比例与锚定迁移、副宠保间距/翻边/半空、面板/菜单/气泡定位、跟随停留冷却安静门、接线加载序与天花板、文档双处一致与帮助可搜），冒烟 24/24，manifest 重生成+校验 OK（63 文件，新增 display-layout.js，仍排除 lilith/reborn）；版本戳 20261227-064500。
- 评分：产品完整度维持 9.2（多屏/DPI 长尾补齐属守成，Windows 真双屏未验不虚抬），整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（真双屏跟随跳屏手感/混合 DPI 两屏来回/250% 缩放清晰度/托盘勾选）；跟随光标所在屏需新版 EXE 重打包才生效（热更新只带渲染层迁移与 DPI）；单窗口架构下双宠不能分居两屏（副宠随主宠整组跨屏，真分屏需第二窗口，属架构取舍未做）；跟随开启后拔至单屏时托盘无勾选项可关（偏好保留、重插恢复，手动选屏可关）；版本号仍 1.2.0，zip ac 版。

## 10小时迭代加时轮 R25（2026-12-27 07:15 CET）性能实测优化 + 崩溃恢复与日志
- 目标：自找痛点攻性能与可靠性。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复），按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计两轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包。
- 实测基线（先量后改）：61 脚本 1854KB raw / 505KB gzip，V8 解析中位数 12.7ms；Electron+Xvfb 启动总 1082ms（navigation→bootstrap 750ms 脚本/CSS、storage +35ms、engine +24ms、mount/start +273ms），JS 堆 9.5MB；子系统 tick 均值 duo 0.004-0.005ms / behavior 0.007-0.012ms / director 0.011-0.015ms / season 0.012-0.013ms，全部远低于 perf-budget 门禁；10 万混合 tick（duo+director+behavior+season）强制 GC 后堆增长 0.04MB——纯子系统长跑无泄漏。新增 `scripts/perf-audit.mjs`（`npm run perf`，零依赖只读，--json 机器读）把上述实测固化为可复测门禁，超预算非零退出。
- 审计抓到的真痛点与修复：①主循环单帧抛错即永久冻结（scheduleNextFrame 永不执行、无任何痕迹）→ pet-engine loop 捕获记录+保链，连续 5 次失败才停并抛 dango-loop-fatal，app.js 弹重试横幅（存档不受影响明示），帧耗时直方图 O(1) 统计；②render-process-gone/unresponsive 只恢复鼠标不重载=透明幽灵窗 → 主进程自动重载恢复（退避 1s/3s/9s、10 分钟最多 3 次防死循环、clean-exit 不算崩溃、无响应须持续 15s 才重载防 GC 误杀），uncaughtException/unhandledRejection/child-process-gone 全记录，恢复绕过 loadPetUI 3s 间隔但受自身守卫限流；③便携 EXE 无可见控制台、失败无迹可查 → 新增 health-log.js（377 行 UMD 纯逻辑，渲染层+主进程共用）：有界环形日志 200 条+指纹去重计数、脱敏（token/密钥/Authorization Bearer/数据 URL/长 hex·base64/家目录用户名，审计抓到 Bearer 漏网已修）、启动时间线、帧直方图、恢复守卫纯决策、反馈诊断报告；health-log 首脚本加载装 window error/unhandledrejection 记录器（只记录不吞错）；主进程轮转日志 logs/dango.log（512KB×2 代，托盘「打开日志文件夹」），渲染层异常经 report-health IPC 转发（白名单+脱敏+30 条/分钟限流）；帮助中心反馈文本自动带启动/帧耗时/最近异常摘要并明示脱敏。
- 泄漏与启动优化：GIF 预览 objectURL 从不回收（每次生成滞留约 0.8MB）→ 跟踪并回收上一预览；存档损坏备份无界累积 → 只保留最近 3 份；宠物包下载 objectURL 立即回收改延迟 1.5s（与邮局一致，防下载被取消）；bounds 扫描/导入读回画布加 willReadFrequently（Xvfb 实测 Chromium 警告源）；缺模块缓存击穿重试串行（每模块可叠 4s 超时）→ 并行抓取 async=false 保序执行；可选角色探针与存档初始化串行（远程 404 慢时首帧可被堵 1.5s）→ 并行重叠。
- 验证：node --test 421/421（403 基线 + 新增 r25-health-perf 18 项：脱敏五类+Bearer、环形上限、去重计数+交错复发排序、帧直方图/10 万帧 O(1)、启动标记、恢复退避与预算、报告有界、接线全查）；冒烟 24/24（61 脚本/60 模块注册/changelog 15 条双处一致/manifest 64 文件无 IP）；perf-audit 全 OK；全仓 JS 语法检查全过；Electron+Xvfb 实测：启动标记齐全、帧统计 88 帧、注入 window 错误被记录且 token 脱敏（leakCheck false）、loop-fatal 横幅可点、控制台零错误；主进程真跑 25s：日志文件落盘（startup 行）、远程失败回退本地、进程存活。pet-engine 7098 行守 7100 天花板。版本戳 20261227-071500，manifest 重生成校验 OK（64 文件）。
- 残留：Windows 实机未验（真崩溃恢复/托盘日志文件夹/日志轮转在 NTFS 上的行为）；主进程恢复与日志需新版 EXE 重打包（web 层热更新只带 health-log/主循环自愈/反馈诊断，旧壳无 report-health 时异常只存内存）；帧耗时含 rAF 回调延迟非纯工作量，Xvfb 软件渲染数值不代表真机 GPU；工具箱十页签仍急切挂载（后台提醒依赖 mount，懒挂载风险大于收益，未做）；版本号仍 1.2.0，zip ad 版。

## 10小时迭代加时轮 R26（2026-12-27 07:45 CET）国际化 + 无障碍深化
- 目标：自找痛点攻出海与可达性——英文界面完整化（台词英文池子集）、屏幕阅读器播报宠物状态可选。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达。
- 国际化：新增 `web/engine/i18n.js`（UMD）+ `web/data/i18n-en.js` 英文词典数据（920 条精确词条 + 77 条模式规则）。界面文案是中文内联长出来的，~900 个调用点逐个改 t() 不现实，改用 DOM 翻译层：精确词典覆盖 chrome/十页签/右键菜单/帮助中心 35 条/设置搜索 26 条/十工具面板，模式规则处理插值串（计数、名字、on/off、星星心情精力行）；MutationObserver 只译 chrome 根节点（工具箱/菜单/pill/仪式/任务栏）文本与 title/aria-label/placeholder，WeakMap 存原文、切回中文逐字恢复，气泡台词与用户内容（待办/包名/Agent 消息）不译、可 data-i18n-skip；未知串保持中文不乱拼。收割审计：scoped UI 字符串 981 条覆盖 86.2%（余为搜索关键词与拼接碎片，非渲染文本），渲染 chrome 精确覆盖测试锁死。入口：工具箱页眉 EN/中钮 + 换装偏好「语言」钮，`ui.locale.v1` 持久化、默认中文（不擅自翻老用户界面），html lang 与标题同步。
- 英文台词子集：新增 `web/data/dialogue-en.js` 190 句（19 核心场景 × 团子 4 + 橘子 4 + neutral 2，与中文池同构，neutral 不借名角台词铁律不变）；behavior-engine 新增 setDialoguePacks 整包切换接缝（保留 pack:* 声线与每日状态），宿主切语言时整包换入/换回合并中文池；双旗舰角色补 linesEn 兜底台词。明示子集：小镇来信、商店物品名、双人戏/恶作剧剧本、季节节日台词仍中文，帮助中心与更新日志如实写。
- 无障碍深化：新增 `web/engine/a11y-announcer.js`（UMD 纯逻辑）+ 宿主轮询既有快照（小镇/电报/空间/安静，5s）。可选开启、默认关（换装偏好「屏幕阅读器播报」，`a11y.announce.v1`）：心情/精力档位跃迁、亲密度升级、休息起止、空间玩法开始、电报任务 done 走 aria-live polite（20s 节流+去重、只报跃迁不报稳态、开启先建基线不爆发）；waiting/error 走 assertive 且安静勿扰不抑制（正是电报站存在的意义）；安静开启/关闭本身播报一次。画布 aria-label 随心情/精力/休息/安静与语言更新（双语摘要）。设置搜索新增语言/播报两条（24→26），存档目录登记两键，备份随行。
- 审计一轮：Electron+Xvfb 实开——EN 切换后十页签/分组/巡逻面板/任务栏全英文、面板残留中文仅宠物名与「中」钮、播报开启 live 区收到英文开启播报、画布标签英文摘要、切回中文逐字恢复、控制台零错误，截图目检；抓到面板标题「橘子随身工具箱」与置顶钮未译已补词条；通用 on/off 模式抢先具体模式已重排至末尾；pet-engine 7100 行天花板守住（接缝压缩至同行）。
- 验证：node --test 432/432（421 基线 + 新增 r26-i18n-a11y 11 项：locale 规范化、chrome 精确覆盖、模式规则、收割覆盖 ≥85%、英文池 19 场景同构 190 句唯一、整包切换、播报器 opt-in/基线/节流/安静抑制/assertive、画布标签双语、接线全查），冒烟 24/24（65 脚本/64 模块/changelog 16 条双处一致），perf-audit OK，manifest 重生成校验 OK（68 文件，新增 4 文件，仍排除 lilith/reborn）；版本戳 20261227-074500。
- 评分：产品完整度维持 9.2（国际化/无障碍长尾补齐，英文内容仍是子集、实机读屏未验不虚抬），整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（NVDA/JAWS 真读屏播报节奏、EN 界面长词在窄面板的溢出）；英文为界面完整+台词子集，来信/物品名/双人戏/恶作剧/季节台词与硬编码气泡（新手引导等）仍中文；DOM 翻译层对未来新文案需同步加词条（收割覆盖测试会报警）；版本号仍 1.2.0，zip ae 版。

## 10小时迭代加时轮 R27（2026-12-27 08:15 CET）英文内容补全 + 德语核心界面子集
- 目标：自找痛点攻 R26 明示残留——英文从「界面完整+台词子集」补全到内容层（来信/双人戏/恶作剧台词英文），并给在德国的 Lance 加德语界面子集（DE 词条核心 UI）。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达。
- 英文内容补全：新增 `web/data/content-en.js`（543 行纯数据，与中文池同构整包切换）——双人戏 13 出全部台词（339 句含 poke/summon/dismiss+斗嘴 8 对，neutral 不借名角台词铁律不变）、恶作剧 7 出 start/end/partner 三声线+shoo/stop+通缉纸条 12 张、季节/节日/夜巡 17 场景三声线（138 句，与 dialogue-en 核心池合并后英文台词 328 句）、喂食反应 12 食物×双声线+吃饱/导入图兜底。duo/mischief 引擎新增 setLines 热切换（形状校验、畸形包拒绝不 blank 声线）、town-engine setFoodLines（2199/2200 天花板）、pet-engine setContentLines 同行接缝（7100 天花板守住）；宿主切英文整包换入、切回中文/德语恢复中文池。渲染层内容走词典精确条目：30 封来信、12 张明信片+回信、8 徽章、12 食物+16 饰品名与描述、亲密度称号、赏金档位、盖章语、空榜语、离线报告、周包裹（142 条，键由目录脚本生成防抄错）+邮件标题模式规则，覆盖测试锁死 100%。新手引导气泡 4 步+完成语补英文分支。帮助中心更新日志改按语言渲染 commerce 双语条目（此前英文模式整表中文）。
- 德语核心界面子集：新增 `web/data/i18n-de.js` 248 条（chrome/页签三组与十页签/菜单/日常工具/换装偏好标签/小镇核心标签/常用动词+9 条模式规则），键全部 ⊆ 英文词典测试锁死防漂移；台词与内容在德语模式仍中文（边用边学，帮助中心与更新日志明示子集，不装全译）。i18n.js 泛化三语：locale 循环 zh→en→de→zh（页眉钮显示下一语言、换装语言钮标签同步修复 R26 从不同步的遗留）、DOM 翻译器多词典包（en↔de 直切回源中文重译、子集缺口回退中文不卡英文）、html lang/标题德语；屏幕阅读器播报补德语模板（14 消息+空间玩法+画布标签三语）。
- 审计一轮抓到三个真 bug：① **R26 翻译器振荡**——「词典收缩恢复」分支条件错误，每个稳定译文在下一次 sweep 被翻回中文、再下一轮翻回英文，英文模式标签每帧闪烁+DOM 空转（rAF 调度下表现为闪烁，改微任务调度后直接死循环实测复现）；修复条件（仅当译文消失才恢复）+调度改微任务优先（同帧落地防闪烁）+50ms 定时兜底（隐藏窗口 rAF 饿死）；回归测试锁死多次 sweep 稳定。② Electron 逐页签 CJK 收割英文模式残留 539 条（振荡假象）→修振荡后真缺口 163 条（双人驿站/通缉/邮局/电报站/换装底部等 R26 未收割面）→补词典 87 条+模式 22 条（模式替换支持函数映射复合标签：心情档位/亲密度称号/印章名/快捷键标题/季节天气）→残留 11 条全为角色专名与有意保留的「中文」字样。③ textarea/canvas 被 skip 误伤，placeholder/title 属性永不翻译——改为只跳其子文本、属性照译。恶作剧台词 28 字上限改显示宽度计量（CJK=2 单位、上限 56，中文行为不变、英文自然句不被腰斩，超长中文仍拒绝测试锁死）。
- 验证：node --test 443/443（432 基线 + 新增 r27-content-de 11 项：双人/恶作剧/季节结构同构与无 CJK/neutral 铁律/引擎校验器、喂食覆盖与 town 切换恢复、渲染内容词典覆盖 100%、德语子集键防漂移与核心面、locale 循环、DOM 翻译器三语往返逐字恢复+sweep 稳定回归、setLines 畸形拒绝、播报德语全键、接线与天花板），冒烟 24/24，perf-audit OK，manifest 重生成校验 OK（70 文件，新增 content-en+i18n-de，仍排除 lilith/reborn）；Electron+Xvfb：英文小镇页签来信全英文、德语十页签无横溢（scrollW=clientW）、切回中文逐字恢复、控制台零错误，截图目检；版本戳 20261227-081500。
- 评分：产品完整度维持 9.2（英文内容补全+德语子集属守成深化，实机读屏/真机观感未验不虚抬），整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（NVDA/JAWS 三语播报、德语长词在真实 DPI 面板观感、英文气泡在真实桌面尺寸可读性）；德语为核心界面子集（帮助长文/来信/商店/台词仍中文，明示）；分享卡/周报/明信片 canvas 绘字仍中文（非 DOM，词典层够不到）；角色专名不译（有意）；版本号仍 1.2.0，zip af 版。

## 10小时迭代加时轮 R28（2026-12-27 08:45 CET）分享卡/周报 canvas 三语绘字 + 德语台词池子集
- 目标：自找痛点攻 R27 明示残留两块——分享卡/周报 canvas 绘字仍中文（DOM 翻译层够不到 canvas 字形）、德语模式台词仍中文。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，pet-engine 守 7100 天花板。
- canvas 三语绘字（share-card.js 601→847 行）：画家新增 opts.locale（zh/en/de，默认 zh 向后兼容），自绘字符串全表化——预设配文/通缉理由/印章三语各 4 条（presetsFor，zh 别名导出不变）、水印/陪伴天数/通缉副题/理由前缀/赏金行与副行、周报刊头/印章三档/周一至周日标记/六项数据标签与单位/上周差值/页脚；town-journal 周报标题句 8 分支三语（阈值与分支序不变，weekSummary 新增 locale 入参）；post-office 渲染时实时读 uiLocale 传画家与账本（保存/复制永远跟当前语言，onShow 刷新预览），预设下拉按当前语言、配文长度上限拉丁 72/中文 36。用户自填配文/理由/宠物名是用户内容，三语模式均原样绘制；显式印章跨语言预设照单全收，未知印章回退当前语言默认。拉丁配文/标题改词级换行（中文字符换行原样保留），长词单独字符兜底。
- 德语台词池子集（新增 web/data/dialogue-de.js 295 行纯数据）：与英文子集同构镜像——19 核心场景 × 团子 4 + 橘子 4 + neutral 2 = 190 句，团子干幽默警长腔/橘子活泼副手腔，neutral 不借名角台词铁律不变，dailyCap 2、零惩罚话术、平实正确日常德语（du 形式，可当听力练习）；app.js 德语模式整包切换（季节/双人/恶作剧/来信/商店仍中文，明示子集），重试注册表+index.html 加载序覆盖；双旗舰补 linesDe 兜底台词（与 linesEn 同构），pet-engine getActiveLines 同行接 de 分支。帮助中心/衣柜标题/设置搜索/静态兜底/README/i18n 词典键同步新口径，更新日志应用内+docs 双处新增第 18 条逐字一致。
- 审计一轮抓到拉丁长文三处真溢出（Electron+Xvfb 四卡目检+记录型 fake ctx 度量）：① 周报数据行固定 138px 值列偏移，德语标签（Fokus-Patrouille）与值重叠、长值被 fitText 腰斩——值列改按标签实测宽度起排，放不下整值落到标签下一行（72px 行距容纳），中文版面逐字不变；② 德语通缉理由 55 字符在原字号超宽被截断——改 fitFontPx 缩字号保全文（副题/赏金行同规）；③ 长印章（BEIM FAULENZEN ERWISCHT/VOLLE PATROUILLE）越出画框、双行拉丁标题把周报页脚顶进水印——印章缩字号+中心右界钳制，双行标题时收紧图表/数据行纵向节奏（中文单行标题版面不变），长标题掉词时缩一档字号重排。目检复拍德语/英文周报：页脚与水印分离、印章不出框、数据行无重叠。
- 验证：node --test 454/454（443 基线 + 新增 r28-canvas-de 11 项：预设三语镜像与无 CJK、明信片/通缉令/周报 en/de 绘字全本地化且中文逐字不变、跨语言印章与未知印章回退、德语数据标签不重叠、词级换行不切词、标题句 8 分支×三语、德语池同构 190 句唯一、行为引擎整包切换、linesDe 同构、接线与天花板），冒烟 24/24（68 脚本/changelog 18 条双处一致），perf-audit OK，manifest 重生成校验 OK（71 文件，新增 dialogue-de.js，仍排除 lilith/reborn）；版本戳 20261227-084500。
- 评分：产品完整度维持 9.2（国际化长尾收口，实机验前不虚抬），整体维持 8.6 自评封顶。
- 残留：Windows 实机未验（三语卡面在真实字体/壁纸下观感、德语气泡可读性、NVDA/JAWS 三语播报）；德语仍是子集（双人戏/恶作剧/季节节日台词、来信、商店、帮助长文中文，明示）；邮局预设下拉在挂载时按语言生成，切语言后需重开页签刷新预设选项（卡面渲染与保存实时跟语言）；版本号仍 1.2.0，zip ag 版。

## 10小时迭代加时轮 R29（2026-12-27 09:15 CET）德语内容补全 + 邮局预设语言实时刷新
- 目标：自找痛点攻 R28 明示残留两块——德语模式双人戏/恶作剧/季节节日/来信仍中文、邮局预设下拉切语言后需重开页签。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，pet-engine 守 7100 天花板（一行未动）。
- 德语内容补全（新增 `web/data/content-de.js` 545 行纯数据，与 content-en.js 逐项同构镜像）：双人戏 13 出全部台词（poke/summon/dismiss+斗嘴 8 对，neutral 不借名角台词铁律不变）、恶作剧 7 出 start/end/partner 三声线+shoo/stop+通缉纸条 12 张、季节/节日/夜巡 18 场景三声线（138 句，de_ 前缀 id）、喂食反应 12 食物×双声线+吃饱/导入图兜底；平实日常德语 du 形式、短句适配气泡、零惩罚话术。宿主 mergedEnPacks 泛化为 mergedLatinPacks(locale)（德语核心池+季节场景合并，与英文同路），setContentLines 德语整包换入、切回中文 null 恢复中文池；index.html 加载序 content-en→content-de，app.js 重试注册表覆盖。来信德语子集实为全集：30 封小镇来信全部译入 i18n-de 词典（248→278 条，键仍全部 ⊆ 英文词典防漂移，DOM 翻译层渲染）。
- 邮局预设实时刷新修复：app.js applyUiLocale 派发 `dango-locale-changed` 事件（CustomEvent 不可用时 onShow 兜底刷新）；post-office refreshPresetOptions 原地重建配文/理由/印章三下拉——当前值若是任一语言的预设按索引映射到新语言同槽预设，用户自填文字逐字保留，配文长度上限随语言（中文 36/拉丁 72）同步；监听随卸载解绑。R28 残留「切语言后需重开页签刷新预设」消除。
- 同步面：更新日志应用内+docs 双处新增第 19 条逐字一致（明示德语界面仍核心子集、商店与帮助长文仍中文）；README/帮助中心/衣柜语言钮标题/i18n-en 词典键/i18n.js 与 i18n-de.js 头注/MODULES 登记新口径；顺手纠正季节场景计数 17→18（实测 18 场景 138 句，MODULES 两行）。
- 审计一轮抓到一处真问题：德语通缉纸条「ungespeicherte Dateien」一条超 mischief 校验器 displayWidth 48 上限（validateDialogue 报错）→缩短为「GESUCHT: ungespeichert — speichern!」后校验通过，测试锁死。Electron+Xvfb 实开：邮局页签不重开、语言钮 zh→en→de 三下拉与配文输入框实时跟随（德语预设/理由/印章正确），自填「Mein eigener Text」切回中文逐字保留，控制台零错误。
- 验证：node --test 463/463（454 基线 + 新增 r29-content-de 9 项：结构同构镜像/无 CJK 与气泡长度+校验器/neutral 铁律/季节包 de_ id 与合并/setLines 热切换恢复/来信 30 封覆盖与词典防漂移/接线加载序/邮局实时刷新与自填保留/文档日志一致；旧断言 5 处按新契约更新并注明），冒烟 24/24，perf-audit OK，manifest 重生成校验 OK（72 文件，新增 content-de.js，仍排除 lilith/reborn）；版本戳 20261227-091500。
- 评分：产品完整度维持 9.2（德语从台词子集补全到内容层属守成深化，实机验前不虚抬），整体维持 8.6 自评封顶。
- 残留：Windows 实机未验（德语双人戏/恶作剧气泡在真实桌面尺寸可读性、NVDA/JAWS 三语播报）；德语界面仍核心子集（商店物品名/明信片收藏/帮助长文中文，明示）；版本号仍 1.2.0，zip ah 版。

## 10小时迭代加时轮 R30（2026-12-27 09:45 CET）商店/明信片德语补全 + 帮助长文德语核心章
- 目标：自找痛点攻 R29 明示残留——德语模式商店物品名/明信片收藏/帮助长文仍中文。Gemini 5 小时额度 4%（约 04:22 CET 重置，agy usage 实查未恢复）按 429 硬停规则本轮不请求 Gemini，Rick 本人施工 + 审计一轮。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，pet-engine 一行未动。
- 商店/明信片德语补全（i18n-de 词典 278→601 条、模式 9→46 条，键全部 ⊆ 英文词典防漂移）：目录层 108 条（亲密度称号 6/赏金档 3/食物 12/饰品摆件名+描述 32/徽章名+条件 16/明信片 12 张标题+正文 24/回信 2/盖章语 5/空榜语 2/离线报告 6/周包裹 1，目录英文覆盖面 138 条含来信 30 全德语测试锁死）；小镇+邮局页签 UI 101 条（状态档位/商店提示/图鉴/明信片·周报·GIF/台词包/宠物包导入导出全表面）；动态模式 35 条（小镇状态行/摆件位/星星差额/心情精力/亲密度称号映射/印章映射/铜银金/来信碎片/三件小事/状态档位复合串），买下/带回模式捕获的食物饰品名走词典映射不留中文名（审计优化，英文版同处仍留中文名）。
- 帮助长文德语核心章：七章标题全译 + 核心四章（入镇三分钟 3/和它玩 6/小镇养成 6/隐私与排障 3=18 条标题+正文）德语长文；工具箱/分享与进阶/Pro 三章 17 条长文仍中文，测试锁死明示子集不装全译。帮助语言条目/衣柜语言钮/index 静态行/README/MODULES 口径同步；更新日志应用内+docs 双处新增第 20 条逐字一致。
- 审计一轮抓到收割方法真漏检：字面量正则引号配对跨代码漂移，邮局页眉「团子邮局」等渲染串从未进缺口清单——改子串收割（英文键出现在源码即须有德语）补 75 条（小镇 9/邮局 33/帮助 chrome 与入镇仪式 30/明信片尺寸钮/置顶/预览栏）+工具箱标题模式 2 条，测试改子串法锁死防复发。Electron+Xvfb 实开德语小镇/邮局页签截图目检：商店/来信/明信片面全德语、无横溢、控制台零错误。
- 验证：node --test 470/470（463 基线 + 新增 r30-shop-help-de 7 项：目录覆盖/商店明信片徽章具体面/子串收割零缺口/帮助核心章与子集锁死/词典完整性/模式映射与未知回退/文档日志一致；旧断言 8 处按新契约更新并注明），冒烟 24/24，perf-audit OK，manifest 重生成校验 OK（72 文件，仍排除 lilith/reborn）；版本戳 20261227-094500。
- 评分：产品完整度维持 9.2（德语从内容层补到商店/收藏/帮助核心章属守成深化，实机验前不虚抬），整体维持 8.6 自评封顶。
- 残留：Windows 实机未验（德语商店长名截断观感/NVDA·JAWS 三语播报）；德语仍子集（帮助工具箱/分享/Pro 三章长文、index 静态快捷指南仍中文，明示）；版本号仍 1.2.0，zip ai 版。

## 10小时迭代加时轮 R31（2026-12-27 10:15 CET）德语帮助补全：剩余三章 + 快捷指南
- 目标：Lance 09:46 明知风险放行继续 R31。攻 R30 明示残留——帮助中心工具箱/分享与进阶/Pro 三章 17 条长文与 index 静态快捷指南仍中文。Gemini 额度恢复（5 小时 100%、周 55%，agy usage 实查），neon-high 三路并行（翻译/商业化备料/动效可验证项，去标识化），Rick PM 审查验证。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，pet-engine 一行未动。
- 德语帮助补全（i18n-de 词典 601→668 条、模式仍 46 条，键全部 ⊆ 英文词典防漂移）：工具箱 10 条+分享与进阶 3 条+Pro 4 条标题与正文（Gemini neon-high 初译 61 条含 index 片段，PM 逐条核事实/术语/语法，修 Pinnadel 拼写、托盘句语法、来信不可买等 7 处）；index 静态快捷指南 18 行 36 个文本片段（strong+正文，DOM 翻译器逐节点命中、往返稳定测试锁死）；语言条目中英德口径同步更新为「帮助中心七章长文与快捷玩法指南全部德语」。帮助中心 7 章 35 条至此中英德全覆盖，事实锚点测试锁死（Alt+T/S、校验/无凭证、18 声、¥18–30 待拍板、7 天离线试用、14 天宽限、127.0.0.1、250%/300%）。
- 审计一轮（Electron+Xvfb 德语实开帮助中心+中文收割）：抓到三件小事进度卡 3 标题+3 提示未译（英文有、德语缺）→补 6 条并加回归测试；复开德语帮助残留中文仅语言名「中文」与语言钮「中」，面板无横溢（scrollW=clientW=326），控制台零错误。旧断言按新契约更新并注明（r27 子集改为总量子集、r29/r30 计数与日志索引、r22/r26/r28 日志索引后移）。
- 验证：node --test 476/476（470 基线 + 新增 r31-help-de-complete 6 项），冒烟 24/24，perf-audit OK，manifest 重生成校验 OK（72 文件，仍排除 lilith/reborn）；版本戳 20261227-101500。
- 评分：产品完整度维持 9.2（德语帮助收口属守成深化，实机验前不虚抬），整体维持 8.6 自评封顶。
- 残留：Windows 实机未验（德语长文真实 DPI 滚动观感/NVDA·JAWS 三语播报）；德语界面其余长尾字符串仍可能回退中文（词典 668 < 英文 1178，明示）；版本号仍 1.2.0，zip aj 版。

## 10小时迭代加时轮 R32（2026-12-27 10:45 CET）代码深化：god 文件第三刀（热更新轮询拆出）
- 目标：pet-engine 7100 行天花板下再拆一刀——云端热更新静默轮询+横幅（MODULES 下一刀候选第一项）。未 push、未发布云端，自用 IP（lilith/reborn）仍排除发布包；纯 web 层热更新可达，无用户可见变化。
- 新增 `web/engine/hot-update.js`（299 行 UMD）：自 pet-engine 逐字搬移 257 行（更新状态/横幅 DOM、version.json 抓取 256KB 封顶、壳过旧守卫、安全自动重载判定、30 分钟轮询+空闲检查+visibility 触发、立即更新/稍后按钮），自由变量改 host.*（pet/foods/director 在宿主后声明，live getter 惰性求值与闭包读等价；fetch 注入绑定 window），脚本反向替换逐字节校验 VERBATIM，别名保调用点不变（updateState/updateListeners/refreshUpdateBanner/applyUpdate/checkForUpdate/start/stopAutoUpdatePoller）。pet-engine 7100→6870，新天花板 6900；index.html 加载序 menu-bubble→hot-update→pet-engine，app.js 重试注册表覆盖，MODULES 登记+拆分进度更新。
- 审计一轮：Node 假 DOM/window/fetch/sessionStorage 直驱工厂（本地模式手动壳重载、远端新版横幅+播报+快照、同版不重复播报、安全重载五守卫、超限 manifest 拒绝、壳过旧、applyUpdate flush+会话标记+重载、轮询启停幂等与监听清理）；Electron+Xvfb 实开横幅创建且隐藏、控制台零错误；R12 封顶断言改指新模块。
- 验证：node --test 483/483（476 基线 + 新增 r32-hot-update-split 7 项），冒烟 24/24，perf-audit OK，manifest 重生成校验 OK（73 文件，新增 hot-update.js，仍排除 lilith/reborn）；版本戳 20261227-104500。
- 评分：代码结构 8.7→8.8（god 文件第三刀落地且逐字可验、热更新可独立 Node 测试；pet-engine 仍 6870 行、action-director/duo-engine/main 未拆封顶），整体维持 8.6 自评封顶（实机验前不自抬）。
- 残留：Windows 实机未验（无用户可见变化，热更新真机往返仍待云端同步后验）；下一刀候选状态/双宠/恶作剧宿主接线（见 MODULES.md）；版本号仍 1.2.0，zip ak 版。

## 10小时迭代加时轮 R33（2026-12-27 11:15 CET）动效实机前可验证项：anim-qa 门禁
- 目标：动效封顶 6 的解锁条件是 Lance Windows 实机验收；本轮把实机前能机器验证的全部固化成门禁，实机 20 分钟只留观感。Gemini neon-high 动效 QA 方案（去标识化）为输入，Rick 按实测标定阈值施工。未 push、未发布云端，自用 IP 仍排除发布包；无运行时代码变化（scripts+文档）。
- 新增 `scripts/anim-qa.mjs`（279 行，零依赖只读，`npm run anim` / `--json`，28 项）：①弹簧链 dt 矩阵（耳/帽/围巾/尾 × dt 1/240..5s 含休眠尖峰，有限/不超 clamp/精确归零静止）；②弹簧跨帧率一致（240/60/10fps 在 0.5s 处偏差 ≤0.08 网格 px，实测最差 0.040）；③反应/idle 包络连续性（7 场景 60fps：峰值 1、中段采样 ≥8、包络单帧步 ≤0.32 实测 ≤0.21、归一化姿态步 ≤0.2 实测 ≤0.13、尾巴网格步 ≤0.85 实测 0.69 为摇尾正弦过零非跳变、收尾包络归零）；④needsFullFrame 不变量（包络活跃期必须全帧，防 10/5fps 节流抽帧跳过预备段——5fps 采样实测包络步可达 1.0，此不变量是关键）；⑤64 动作定义预备/收势 ≥2 帧采样；⑥步态斜坡 0→260→0 相位单调、步长有界（实测相位步 0.056）；⑦步态参数全速扫频无档位悬崖；⑧表情心情扫频连续+分参数步进精确收敛；⑨确定性姿态回放哈希两次一致；⑩导演 tick 工作量 <0.5ms（实测均值 ~0.02ms，区分工作量与回调延迟）。
- 审计一轮：首跑 3 项红分诊为尾巴网格通道与归一化通道混闸（摇尾幅度 2.9 网格 px、过零步 0.66 为连续正弦非 pop），分通道设闸并注明实测；验收清单新增「P2 动效 20 分钟专验」10 项（待机/摸头/抛起/走动/双宠/导入图/打盹/空间/季节/评分），每项记僵硬瞬间定位。
- 验证：node --test 485/485（483 基线 + 新增 r33-anim-qa 2 项），冒烟 24/24，perf-audit OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-111500。
- 评分：动效仍封顶 6（门禁证明的是无跳变/无发散/无抽帧，不是观感分；实机验前不自抬），整体维持 8.6 自评封顶。
- 残留：Windows 实机观感仍未验（验收清单动效专节为解锁路径）；截图/像素 diff 回归未做（Gemini 方案 P2，收益低于观感验收，待实机基线后再定）；版本号仍 1.2.0，zip al 版。

## 10小时迭代加时轮 R34（2026-12-27 11:45 CET）商业化待拍板项备料（不拍板）
- 目标：定价/下载/签名/渠道方案对比备料，Lance 拍板前不改产品内占位（¥18–30 待拍板、下载/SHA/反馈 pending 原样）。Gemini neon-high 去标识化简报为输入，Rick 官方源抽查核实重磅断言。未 push、未发布云端，自用 IP 仍排除发布包；无运行时代码变化。
- 备料落盘 ~/workspace/goals/dango-pet/files/dango-pet-商业化决策备料-2026-12-27.md：已核实✅ Lemon Squeezy 2026-11-16 停新商户/2027-03-31 停服（官方 migration 页）、Azure Artifact Signing 个人仅美/加德国不可用（Microsoft Learn）、Paddle 5%+$0.50+支付宝审批/微信一次性；定价×渠道净收入实算表（¥18 走 Paddle 被固定费吃 25%，¥28 降至 17.9%，爱发电 6% 但需大陆实名户+德国申报确认）；渠道/下载（R2+GitHub SHA 对照候选）/签名（OV 云签名候选、EV 不买、自签名不用）/License（软设备上限候选）矩阵；前置门=居留许可自雇销售是否允许+Gewerbe/税务/Impressum/Widerruf/DSGVO 问专业人士清单；Lance 拍板清单 8 项按顺序。
- 审计一轮：简报未核实费率全部标 [verify] 不当事实；汇率假设明示；法律/税务只列问题不给结论。
- 验证：node --test 485/485（无新增，备料轮），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-114500。
- 评分：商业化维持 7.5（备料降决策成本，定价/渠道/签名未拍板封顶不变），整体维持 8.6 自评封顶。
- 残留：全部待 Lance 拍板（见备料 §7）；国内三网连通/杀软误报/MoR 后台条款待实测；版本号仍 1.2.0，zip am 版。

## 10小时迭代加时轮 R35（2026-12-27 12:15 CET）德语长尾补全一：换装/设置/导入
- 目标：德语模式长尾回退中文是最大可见痛点（英文词典键在 web JS 中出现而德语缺失共 507 条）。本轮先补最常用三页：wardrobe 换装偏好 80 + settings-care 设置存档 47 + importer 导入 49 = 176 条。Gemini neon-high 三路并行翻译（去标识化 UI 字符串），Rick 逐条 PM 审查，修正术语漂移 7 类（Sticker-Rand→Sticker-Weißrand、Werkzeugkiste→Werkzeugkasten、Haustierpaket→Haustier-Paket、Desktop-Haustier→Desktophaustier、Stadtwetter→Stadt-Wetter 等）；语言按钮 tooltip 范围文案同步更新（中/英/德三处）。未 push、未发布云端，自用 IP 仍排除发布包。
- 词典 668→844 条 +46 模式，键全部 ⊆ 英文词典；README/MODULES/commerce changelog 第 22 条/docs changelog 同步，旧断言索引随移。新增 tests/r35-wardrobe-settings-importer-de.test.js（4 项：三文件 harvest 全覆盖门禁、词典完整性、术语漂移、文档诚实范围）。
- 审计一轮：Electron+Xvfb 德语实开换装/导入页，console errors 无；导入页仅剩默认台词占位中文 1 处（用户内容默认值）；换装页仍有 commerce Pro 价值文案、快捷键动作名、角色名等 37 处中文片段——属剩余 331 条长尾（电报站/搭档/通缉 + commerce/engine 等），R36/R37 继续，changelog 明示未装全译。
- 验证：node --test 489/489（485+4），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-121500。
- 评分：产品完整度 9.2→9.3（德语三页长尾清零），整体维持 8.6 自评封顶（Windows 实机验前不虚报），动效维持 6 封顶。
- 残留：德语长尾剩 331 条（R36 电报站/搭档/通缉 143，R37 其余）；版本号仍 1.2.0，zip an 版。

## 10小时迭代加时轮 R36（2026-12-27 12:45 CET）德语长尾补全二：电报站/搭档/通缉
- 目标：接 R35，补电报站 status-hook 46 + 搭档驿站 duo-station 56 + 通缉恶作剧 mischief 41 = 143 条长尾。Gemini neon-high 三路并行翻译（去标识化），Rick 逐条 PM 审查：隐私明示逐项核对（127.0.0.1/不连公网/不读屏幕标题键盘文件/100条7天全保留），恶作剧铁律（绝不抢真光标）保留。未 push、未发布云端，自用 IP 仍排除发布包。
- 词典 844→987 条 +46 模式，键全部 ⊆ 英文词典；README/MODULES/commerce changelog 第 23 条/docs changelog 同步，旧断言索引随移。新增 tests/r36-status-duo-mischief-de.test.js（4 项：三文件 harvest 全覆盖、隐私措辞精确、词典完整性、文档诚实范围）。
- 审计一轮：Electron+Xvfb 德语实开电报站/搭档/通缉三页，console errors 无；三页框架与规矩文案全德语，残留中文为内容数据（双人戏剧目名 13、恶作剧剧目名/描述、电报站空状态 2 句、角色名）——属剩余长尾，R37 收尾，changelog 明示未装全译。
- 验证：node --test 493/493（489+4），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-124500。
- 评分：产品完整度维持 9.3（长尾未清零前不涨），整体维持 8.6 自评封顶，动效 6 封顶。
- 残留：德语长尾剩约 188 条（commerce Pro 价值页/快捷键动作名/剧目名/角色名/engine 等）；版本号仍 1.2.0，zip ao 版。

## 10小时迭代加时轮 R37（2026-12-27 13:15 CET）德语长尾收尾：188 条
- 目标：清零德语长尾。剩余英文已覆盖而德语缺失 188 条（save-vault 设置搜索目录、first-run 空状态、mischief/duo 剧目名与描述、commerce Pro 价值页、share-card、快捷键动作名、角色称号等）三路 Gemini neon-high 并行翻译，Rick 逐条 PM 审查并统一术语（Gesucht-Modus/Werkzeugkasten/Stadt-Wetter/Fake-Cursor/Partner-Station 等 12 类漂移修正，含旧条目 Steckbrief-Modus 归一）。未 push、未发布云端，自用 IP 仍排除发布包。
- 词典 987→1175 条 +46 模式（英文 1178 条，差 3 条为未在界面出现的键）；README 改述「近全界面/英文已覆盖字符串全覆盖」，MODULES/commerce changelog 第 24 条/docs changelog 同步，旧断言索引随移。新增 tests/r37-german-longtail-finale.test.js（3 项：全 web JS harvest 门禁、词典完整性+术语漂移、文档诚实范围）。
- 审计一轮：Electron+Xvfb 德语实开换装/搭档/通缉/电报站/导入五页，console errors 无；静态文案全德语，残留中文为动态模式字符串（3 位伙伴、Pro 试用中·还剩 N 天、主宠/副宠前缀、角色全名组合）与导入页默认台词占位——英文有 100 条动态模式、德语仅 46 条，R38 补齐模式层。
- 验证：node --test 496/496（493+3），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-131500。
- 评分：产品完整度 9.3→9.4（德语静态界面全覆盖），整体维持 8.6 自评封顶，动效 6 封顶。
- 残留：德语动态模式缺 54 条（R38）；版本号仍 1.2.0，zip ap 版。

## 10小时迭代加时轮 R38（2026-12-27 13:45 CET）德语动态模式补齐：54 条
- 目标：R37 审计发现动态字符串仍回退中文（英文 100 条动态模式、德语仅 46 条）。补齐缺失 54 条模式与英文逐条对齐：试用剩余天数、伙伴计数、主宠/副宠前缀、剧目播报、冷却/串门倒计时、今日小镇季节天气、快捷键改绑提示等；函数型模式用词典映射剧目名/称号/动作名。审计另发现通用「:开/:关」模式排在具体模式前会半译（安静勿扰: An），已把通用模式移到数组末尾。未 push、未发布云端，自用 IP 仍排除发布包。
- 模式 46→100 条与英文等量，词典维持 1175 条；README/MODULES/commerce changelog 第 25 条/docs changelog 同步，旧断言索引随移。新增 tests/r38-german-patterns-parity.test.js（3 项：英德模式逐条对齐、动态字符串实译、文档诚实范围）。
- 审计一轮：Electron+Xvfb 德语实开换装/搭档/通缉/电报站/导入五页，console errors 无；通缉/电报站页中文清零，换装页仅剩角色全名组合与语言名「中文」，搭档页仅剩角色全名组合（牛仔小熊猫·团子/小橘猫·橘子为专名组合，英文模式同样保留），导入页仅默认台词占位（用户内容默认值）。
- 验证：node --test 499/499（496+3），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-134500。
- 评分：产品完整度维持 9.4（德语静态+动态双对齐，Windows 实机/NVDA 未验封顶），整体维持 8.6 自评封顶，动效 6 封顶。
- 残留：角色全名组合与默认台词占位为专名/用户内容；版本号仍 1.2.0，zip aq 版。

## 10小时迭代加时轮 R39（2026-12-27 14:15 CET）热更新完整性：manifest 上限修复 + Ed25519 签名脚本
- 目标：自找痛点抓到真 bug——远程清单已 73 文件，主进程 MANIFEST_MAX_FILES 仍为 64，远程包每次都被误拒、静默回退本地包（热更新实际失效且无可见信号）。本轮治上限 + 补齐 P0-7 签名骨架的发布侧。Gemini 双路：agy neon-high 安全审计（签名剥离降级/未签字段篡改/整数键与 __proto__ canonical 坑/密钥路径 symlink 绕过）+ free API（gemini-3.5-flash-lite）canonical 复核，Rick 逐条验证采纳。未 push、未发布云端，自用 IP 仍排除发布包；不生成真实私钥入仓，强制验签开关仍关（待 Lance 拍板配钥）。
- 上限 64→256（硬 DoS 界保留），测试锁死真实清单文件数 < 上限且签名脚本上限与壳同步，防再次长过上限。
- 新增 `scripts/sign-manifest.mjs`（132 行）：Ed25519 签名/校验，私钥只从 CI secret `DANGO_SIGNING_KEY_PEM` 或 `--key-file` 仓库外文件读（realpath 解析 symlink 后判定、拒绝仓库内私钥、POSIX 权限 group/other 可读拒绝、env 与文件互斥、报错不回显密钥）；`--verify --public-key-file` 供 CI 门禁，`--print-canonical` 供黄金向量比对。
- 签名载荷扩围：`{version, minShellVersion, indexSha256, files}`——此前 minShellVersion/indexSha256 是未签的更新行为字段，可被篡改而不破签名；排序表改 null-prototype 重建防 `__proto__` 路径静默消失；壳端签名改严格 base64 64 字节校验（Node 解码器默认吞非法字符）。main.js 与签名脚本 canonical 逐字节一致，黄金向量测试锁死（含纯数字文件名排序）。
- `release-manifest.mjs` 重生成哈希时删除失效旧 signature 并警告（此前保留旧签名，发布即验签失败或假装已签）。
- 审计采纳与留痕：有签名但验签失败时壳已拒绝（既有行为确认）；防回滚/跨通道域分离、双公钥轮换、旧壳 64 上限存量过渡（需全量壳升级，热更新修不了旧壳）记残留待拍板。
- 验证：node --test 505/505（499 基线 + 新增 r39-manifest-signing 6 项：上限门禁、黄金向量、临时密钥签/验往返+篡改 minShellVersion/哈希/错钥必失败、仓库内私钥拒绝+无密钥材料入仓+强制开关仍关、stale 签名删除、严格 base64 与文档；旧 changelog 索引随第 26 条后移），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-141500。
- 评分：商业化维持 7.5 封顶（签名骨架闭合到只差配钥+翻开关，但定价/渠道/签名时机仍待 Lance 拍板），代码结构维持 8.8，整体维持 8.6 自评封顶（Windows 实机验前不自抬），动效 6 封顶。
- 残留：真实密钥生成/pin 公钥/翻 requireSignedManifest 待 Lance 拍板（需重打包 EXE）；存量旧壳 64 上限需全量升级过渡；防回滚（expiresAt/版本单调）与双钥轮换未做；版本号仍 1.2.0，zip ar 版。

## 10小时迭代加时轮 R40（2026-12-27 14:45 CET）德语落地页
- 目标：候选轮次「德语 docs 落地页」——应用内德语已全覆盖，官网首页仍只有中英。Gemini 双路：agy neon-high 译 101 条首页文案（术语表统一 Taskleiste/Partner-Modus/Ruhemodus/Streich-Modus/Weiß-Entfernung/Importplatz），free API（gemini-3.5-flash-lite）抽查 5 句长句语法全 OK；Rick 逐条核数字/占位/专名零漂移（脚本比对每条数字串与英文源一致）。未 push、未发布云端，自用 IP 仍排除发布包。
- docs/index.html 101 条 data-de 全覆盖（价格 ¥18–30 待拍板/7 天试用/SmartScreen 未签名/隐私例外/[TBD] 占位与中英同口径，不借翻译改事实）；四页（首页/更新日志/演示墙/隐私）新增 DE 切换钮，localStorage 记住选择，html lang 同步 de；site.js 未译页德语回退英文（不回退中文、不留空），toast 与移动端下载标签补德语。更新日志/隐私/演示墙正文德语未译，changelog 明示。
- 验证：node --test 508/508（505 基线 + 新增 r40-docs-de 3 项：101 条德语全覆盖无 CJK/事实锚点/逐条数字零漂移、site.js 三语与英文回退、四页 DE 钮、changelog 第 27 条双处一致；旧索引随后移），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（73 文件）；版本戳 20261227-144500。
- 评分：产品完整度维持 9.4（落地页德语属出海守成，实机/真流量未验不虚抬），整体维持 8.6 自评封顶，动效 6 封顶，商业化 7.5 封顶。
- 残留：更新日志/隐私/演示墙正文德语未译（回退英文）；下载链接/价格仍占位待拍板；版本号仍 1.2.0，zip as 版。

## 10小时迭代加时轮 R41（2026-12-27 15:15 CET）代码深化：god 文件第四刀（宠物包宿主拆出）
- 目标：pet-engine 6870 行下一刀。先量候选段段外耦合：status 接线（364 行）段外可变状态赋值约 40 处（start/destroy/api 直写 statusConfig/定时器/unsubs），逐字搬移需改 40 处调用点，风险高暂缓并记录；R8 宠物包宿主（177 行）段外零赋值、仅函数别名+两处状态读，是干净切口。Gemini 双路审计搬移坑（TDZ/this 漂移/非 live 依赖锁死/别名身份/UMD 加载序），Rick 逐项核：段内无 this、无 activeChar 赋值，storage/behaviorEngine/emitListeners 均为段前声明的稳定 const，activeChar live getter。未 push、未发布云端，自用 IP 仍排除发布包；无用户可见变化。
- 新增 `web/engine/pack-host.js`（218 行 UMD）：177 行逐字搬移（安装/启用/卸载/快照/boot 注册，脚本反向替换逐字节校验 VERBATIM），自由变量改 host.*，boot 注册在工厂内同步执行与原时序一致；packVoiceByCharId 经 getter 暴露（rebuild 重赋值，段外 2 处读改走 getter），packListeners 稳定数组身份。pet-engine 6870→6709，新天花板 6750；index.html 加载序 hot-update→pack-host→pet-engine，app.js 重试注册表覆盖，MODULES 登记+拆分进度更新，changelog 双处第 28 条。
- 验证：node --test 512/512（508 基线 + 新增 r41-pack-host-split 4 项：假 storage/engine 直驱安装/同角色兄弟禁用/快照、boot 注册与损坏记录禁用、无引擎降级、getter 活引用与监听身份、加载序/注册表/别名/天花板；旧断言 r8 改指新模块、changelog 索引随移），冒烟 24/24，perf OK，anim-qa 28/28，manifest 校验 OK（74 文件，新增 pack-host.js）；版本戳 20261227-151500。
- 评分：代码结构维持 8.8（第四刀落地但 pet-engine 仍 6709 行、status/duo/mischief 未拆封顶），整体维持 8.6 自评封顶（实机验前不自抬），动效 6 封顶。
- 残留：Windows 实机未验（无用户可见变化）；下一刀 status 接线需先把段外状态直写收进模块 API（约 40 处）或拆 duo/mischief 同类评估；版本号仍 1.2.0，zip at 版。

## 紧急修复 R42（2026-12-27 11:45 CET Lance 实机反馈）点击穿透卡死 + idle CPU
- 现象：已打包 EXE（remote-first 云端新 web + 新壳）工具箱按钮点击无反应、只能托盘打开、面板内按键全无反应、本体右键无菜单；任务管理器 Electron(5) CPU 10.4%/165MB。
- 根因（Electron+Xvfb 复现：ignoreCalls 只有 [true]，console 三次 ReferenceError）：R32 把 updateBanner 抽到 hot-update.js 闭包，pet-engine isInteractivePoint 仍裸引用 updateBanner，每次 mousemove 穿透同步抛 ReferenceError，setIgnoreMouse(false) 永不发出，透明窗永久 click-through。托盘 IPC 不依赖鼠标故能开面板。云端 web 同含此 bug（R32 起），与壳/web 混搭无关。测试未抓到因 isInteractivePoint 在 IS_ELECTRON 块内、假 DOM 测试不驱动它，Xvfb 目检未模拟 mousemove 同步。
- 修复：banner 改 getElementById('update-banner')（含 loop-fatal-banner）；isInteractivePoint/syncMouseIgnoreFromPoint 上提引擎作用域，穿透同步改由光标轮询驱动（forwarded mousemove 在 Windows 本就不可靠，与桌面看光标失效同源）；ignore 缓存心跳重发（>1.5s）+ 壳强制翻转（watchdog/hide/hang）经 ignore-mouse-state IPC 通知渲染层立即重同步（main/preload 同步改，旧壳无此通道时靠心跳+轮询自愈，web 热更新即可恢复点击）；app.js 横幅路径改走 engineApi.setIgnoreMouse 防缓存脱ync。
- CPU：CDP Profiler idle 5s，drawImage 863ms（17%）为第一成本——绘本描边每帧 24 次全精灵 stamp+渐变+90 颗粒弧，代码像素路径无缓存；关描边后 drawImage 21ms。优化：墨线半径≤3.5px 时 stamp 12x2→8x1、水彩+颗粒预渲染缓存单次 source-atop 贴图。优化后 drawImage 299ms、idle 占比 68.7%→80.5%，Tab 进程 idle CPU（Xvfb 软件渲染 1920x1080）8.1%→3.0%。i18n 中文模式 observer 空转已排除（locale zh 时 schedule 不触发）。
- 验证：新增 tests/r42-clickthrough-fix.test.js 5 项（裸引用门禁/轮询驱动/心跳+通知/app.js 路由/描边成本），全量 517/517，冒烟 24/24，anim-qa 28/28，manifest 74 文件 OK；Xvfb 真实输入：悬停工具箱钮穿透解除、真实点击开面板、面板内真实点击开帮助、壳翻转+轮询自愈、console 零错误。changelog 双处第 29 条，版本戳 20261227-161500，zip au 版。未 push/未发布云端（等 Lance 放行同步，云端 web 更新后现有 EXE 热更新即可恢复，壳通知通道需重打包才有）。

## R43（2026-12-27 12:41 CET Lance 实机反馈）入镇仪式点击 + 工具箱极简化
- 现象：au 版云端同步后工具箱页签可点，但入镇仪式弹窗（稍后再说/开始入镇）点击无反应；工具箱十页签三行+常用+搜索信息过载。Lance 定调：桌宠有趣味也要极简化，他是桌宠不是游戏，用户操作重心在电脑本身，默认零打扰、被动陪伴、主动路径最短。
- 根因：isInteractivePoint 命中清单漏 ceremony-overlay（面板外浮层），点击穿透到桌面；help-overlay 在面板内被面板矩形覆盖未暴露。修复：INTERACTIVE_UI_IDS 清单（ceremony/help/update-banner/三错误横幅）统一 lookup，r43 测试扫描 index.html role=dialog/menu 表面断言全在清单内，防同类漏网（规矩卡/确认框在面板内、气泡 pointer-events none 已核）。
- UX：默认只露核心五页签（专注/喝水/待办/换装/小镇，酒馆喝水改名喝水防截断）+「更多」展开搭档/通缉/导入/电报站/邮局；分组小标签（日常/陪伴/进阶）删除；置顶与常用保留，搜索直达折叠页签，激活折叠页签（深链/常用/搜索）自动展开，展开状态持久化 toolbox.moreOpen.v1 并登记存档目录；键盘方向键只走可见页签，更多钮 aria-expanded；三语词条同步（词典 1175→1179）。验收标准：新用户 10 秒内完成最常用操作且不被面板吓退。
- 验证：Electron+Xvfb 真实输入点击入镇开始（进起名步）/关闭钮/稍后再说全响应；默认页签恰五核心、更多展开十页签、搜索邮局直达，console 零错误；改前/改后/展开截图存 goals/dango-pet/hidden_files/r43-qa/。全量 520/520，冒烟 24/24，manifest 74 文件 OK，版本戳 20261227-170000，zip av 版。云端同步仍 Lance 手动推（GitHub 写权限未授），patch 已备。

## R47（2026-12-27）通用配件 2x 密度 + 出货角色可装备
- 目标：sprite-maps 通用配件（halo/crown/墨镜/嫩芽）密度提升与 R45 新形象匹配，像素硬边，锚点不破。Gemini neon-medium 出图初稿，Rick 修对称/行长/色板后施工（独立副本 dango-r47-bugs，未 push、IP 不进包、未打包 zip，父级整合）。
- 配件图 2x：墨镜 14x5→28x10（镜框 rim/对角反光带/镜片明暗）、嫩芽 8x6→16x12（叶脉/高光/茎）、皇冠 11x6→22x12（尖顶圆珠/宝石/带阴影）、光环 12x5→24x10（内阴影/角闪光）；色板 5-8 色全不透明硬边，皇冠/光环/嫩芽镜像对称。renderer 像素单位按图宽反比缩放（legacy 足迹 8/11/12 p 单位与全部锚点偏移逐字不变），重叠量按比例防 2x 变胖；墨镜列数改由图长导出（原硬编码 14）。
- 审计发现死功能：通用配件此前只有自用 IP 角色定义，出货角色（牛仔/像素猫/导入图）全装不上，程序化绘制分支也不画。修复：牛仔+像素猫配件清单加四件（标签三语入词典，词典 en 1193→1197/de 1190→1194），两角色 authored accessoryAnchors（像素猫 alpha 眼位估计落鼻尖，截图校准 y 0.42），程序化分支+缩略图走 drawUniversalAccessories；导入图维持 2026-12-26 瘦身决定不加。牛仔换装微调 UI 仍仅 spritesheet（锚点 authored 固定）。
- 验证：Electron+Xvfb 截图牛仔皇冠+墨镜/光环+嫩芽、像素猫皇冠+墨镜锚点准，console 零错误；新增 r47 测试 3 项。

## R48（2026-12-27）全面排 bug
- 点击穿透：全部 fixed 表面清单复查（pill/panel/菜单/仪式/帮助/更新横幅/三错误横幅在命中清单，气泡 pointer-events none，browser-taskbar Electron 隐藏），r48 测试扫描 index dialog/menu 防漏网；未发现新漏面。
- 存档：①损坏只有 .corrupt 备份、进度全清 → last-good .bak（每次写前轮转上一好文件，轮转前校验可解析防毒化，损坏/缺失主文件从 .bak 恢复；截断/数组根/__proto__/坏 scale/坏 characterId 播种真测 + .bak 恢复端到端实证 scale/名字保留）。②storage 异步 flush 竞态误清 dirty（退出丢写）→ writeGen 代次守卫。
- 双宠：resident 播种自动入场真测正常；道具不随 userScale 缩放（0.5 时帽子与宠同宽）→ 按 userScale 缩放（光晕除外）。
- 导入异常图：file.type 扩展名伪装（SVG/GIF/exe 改 .png）与解压炸弹（小文件 16000x16000 先解码后拒绝）→ 解码前魔数+头尺寸嗅探（PNG IHDR/JPEG SOF/WebP VP8·VP8L·VP8X），直导与宠物包双路；encode 抛错未捕获卡 loading → 兜底报错。真测：SVG 伪装/炸弹/0 字节拒绝、正常 PNG 加载，console 零错误。
- 热更新失败回退：applyUpdate 未等异步 flush 就 reload（丢最新状态）→ flushSync 优先；远程 HTML 加载但子资源失败只剩错误横幅且重试仍打坏远程 → bootstrap 失败经新 IPC load-local-fallback 回退本地包（旧壳无通道走原横幅，60s 防循环；HTTPS 限制下本地未做真远程实测，源级测试锁定）。
- 三语残留：十页签 en/de 全收割，残留仅专名与语言钮「中」；发现外壳状态行「外壳 vX · 本地离线/云端热更」未译 → en/de 各加动态模式（111→112 等量）。
- idle CPU：CDP Profiler 6s idle 80.2% 空闲，drawImage 约 10%（绘本描边，R42 已优化，帧率档位不动防僵硬）；夜灯/夕阳/油灯三处每帧 createRadialGradient → 缓存 glow sprite。
- console：全部 Electron 场景（启动/面板/十页签三语/双宠/导入/配件）零错误零异常；R46 遗留 reduced-motion animation:none 被覆盖致 r17 红 → 修复。
- 验证：全量 549/549（基线 536 过+1 既有红修复+新增 r47 3 项/r48 9 项，词典/模式计数断言随更新，pet-engine 6750/sprite-renderer 2149 天花板守住），冒烟 24/24，perf OK，anim-qa 28/28，manifest 哈希刷新（74 文件，版本戳未动，父级整合时重打）。未修/残留：Windows 实机未验（点击穿透/热更新回退真机）、idle drawImage 描边成本、牛仔配件微调 UI、导入图通用配件（瘦身决定维持）。

## R49 Cat-Cursor 化极简（2026-12-28，Lance 方向再确认）
- 默认界面只剩宠物：工具箱 pill 默认隐藏（showToolboxPill opt-in），入口=右键宠物/托盘/Alt+T。
- 右键菜单砍到 投喂/搭档/小盹/安静/跟随/设置/退出（空间表演改纯自主、分享卡/小镇状态/重置移出菜单，功能保留在设置内）。
- 新手引导 4 步→2 步（打招呼+右键），零教学负担。
- 新增 web/engine/input-events.js 全局输入抽象层：key 只计数无身份（隐私契约测试锁定）、打字节奏分档、点击左右爪/滚轮/音量反应词表；native hook（uiohook-napi）待 Lance 拍板后接入即生效。
- 测试 555/555，冒烟 24/24，manifest 75 文件，版本戳 20261228-003000，ax 版。

## R50 全局输入钩子（2026-12-28，Lance 放行「引入全局钩子，默认开」+「明知风险，放行接入全局钩子」）
- global-input-hook.js（main 进程，loader 可注入可测）：uiohook-napi 1.5.5 keydown/mousedown/wheel，净化为 key={type,at}（永不透传 keycode/修饰键）、mouse=button、wheel=方向（80ms 节流）；不监听 mousemove。原生加载失败降级 available:false+原因，宠物无钩子照常跑。
- main 默认开（whenReady 启动）、IPC set-global-input-enabled（trusted sender）、状态推送、will-quit 停钩、shellInfo globalInput 标志；preload 三桥接且二次净化。
- pet-engine：偏好 globalInputEnabled 默认开（仅显式 false 关）、input-events bus 接线反应词表、安静/小盹/拖拽抑制不唤醒、首次启动气泡明示「数节奏永不读哪个键」；director 新增 input.reaction/input-tap（0.14s 冷却合并，focus 不抑制——工作时反应正是目的）。
- 设置页开关「全局输入反应」（不可用/仅桌面明示）；package.json asarUnpack prebuilds .node + files 含新模块与 uiohook-napi；docs/privacy.html 全局监听披露（中英）。
- 测试 r50 新增 7 项；pet-engine 天花板 6750→6900（接线 +95 行）；anim-qa 动作定义 64→68；版本戳 20261228-004500，manifest 75 文件，ay 版。Windows 实机待验：打字拍爪/快打分档、全局点击、滚轮、关开关即停、杀软误报（未签名+键盘钩子，签名建议不变）。

## R58 落地页/隐私真演示（2026-12-28，8h 循环，docs 域，路线图 G4）
- privacy.html 钩子专节（id=hook）：只计数不记键位/本地/默认开气泡明示/一键可关零监听/抑制与失败降级/可验证文件与测试；全页补德语（35 串三语等量）。
- 动作墙真演示：stage.js createInputReactor 纯逻辑（打字三档、停打抬头、左右中键拍爪、滚轮歪头/猛刷晕、晃鼠标两档、闲置打盹唤醒）+ site.js 全页只计数监听（删除 P/T/N 读键快捷键）；index hero 与 playground 反应条实时点亮；playground 全德语（19 串），动作墙 13 招+4 组德语。
- 占位清零：下载/价格/SHA/反馈/抓包复核全部改 pending 明示句式，下载按钮「即将开放」复制链接不造假，防仿冒叙事入页；changelog 同步两处。
- 测试 r58 新增 9 项（文案↔代码交叉锁定、三语等量与数字不漂移、反应器逻辑、零外联、无假 URL/价格/SHA）；r11/r40/r16 锁定口径更新。全量 602/602，冒烟 24/24，Electron 真渲染 QA 全过。未 push。

## R55-R57（2026-12-28，8 小时循环，基线 az，ba 版）
- R55 bug（审计 r51）：P1 穿透卡死自愈（buttons===0 + outside>800ms）、存档 onBeforeFlush 顺序、Todo 归档版本防复活+去重、License 单飞+代次守卫；P2 status __proto__/focus 抑制/deferred 过期、钩子披露 quiet 不吞、热更新 quiet/nap/演出/打字不自动重载、番茄钟 endAt 上界+claimable 30min 释放 focus。新增测试 10 项。
- R56 性能（审计 r53 H1/H4/H5）：光标 wake 门控（远处移动 62.5 样本/s 全唤醒→0，穿透同步不门控）、ambient-only 66→100ms、blink/walk/慢粒子 60→33ms 档、i18n MutationObserver 增量翻译（2551 节点假 DOM 单节点 1.358→0.011ms）。新增测试 3 项，perf OK，anim-qa 28/28。
- R57 UX 极简再砍（审计 r52）：右键 9→4 项（投喂/安静/设置/退出，恶作剧激活 +停下）、入镇仪式不自动弹（帮助可重走）+引导合并 1 句无计数无祝贺、页签搜索/置顶/常用 chips/更多折叠全砍（十页签平铺、深链与存档数据保留）、换装第一屏 ≤6 行（角色/配件/大小/安静/音效/语言，其余进高级折叠）、日常气泡预算 ≤1/10min（forceShow 与工具箱打开时豁免）。新增测试 5 项；旧表面断言测试（r15/r18/r43/r49）同步更新。
- 验证：全量 593/593（az 575 + 新增 18；并行 R58 在途 docs 未入 ba 包）、冒烟 24/24、manifest 77 文件、版本戳 20261228-013000，ba 版。未 push。Windows 实机待验：穿透自愈、gaze/walk 手感、右键四项与换装首屏观感。

## R59-R61 输入词表/默认档位/首次60秒 + bb 整合（2026-12-28，Lance 放行「明知风险，放行继续 R59 施工打包」，基线 ba）
- R59 输入词表补全：中键拍爪（双爪+惊讶脸，双形象覆盖）、晃鼠标两档、停打抬头、闲置三段时序、爆发/过载+防刷预算、场景抑制矩阵；模拟输入流不抽搐、不抢拖拽/菜单。新增测试 11 项。
- R60 默认档位定型：默认开=钩子反应/音量反应/视线/躲闪/闲置分档；一键开=音效/跟随/安静（默认关）；深藏默认关=小镇/电报站/邮局/图鉴/恶作剧。音量反应默认开走只观察钩子，永不吞系统音量键（RegisterHotKey 路线退役）。新增测试 6 项。
- R61 首次 60 秒：先见宠物→第一次输入反应后一句明示（含音量键例外）→起名/搭档邀请延后不打扰；零必填零阻断、仪式不自动弹；开机自启默认关、隔日只问一次；钩子启动失败明示降级照常陪伴；安静/退出说明气泡。新增测试 8 项。
- bb 整合：first-run 新增 5 条真实 UI 串补 en/de 词典（en 1200→1205、de 1197→1202，de 键 ⊆ en），r26 覆盖率 857/1012=84.7%→862/1012=85.2% 过线；词典计数锁定同步（r29/r30/r31/r35/r36/r37/r38 + README/MODULES）；changelog 双处 +1 条 R58-R61（32→33，位置断言全同步）；版本戳 20261228-093000（version.json/index meta/?v= 三处一致），manifest 重生成 78 文件。
- 验证：全量 627/627（ba 593 + R58 9 + R59 11 + R60 6 + R61 8），冒烟 24/24，anim-qa 28/28，perf OK，bb 版。未 push。
- 残留：全屏检测无生产者（抑制矩阵有消费端无信号源）；骨骼猫默认/替换 pixel-cat 待 Lance 拍板；音量键实机透传未验；壳层自启 IPC 需重打包 EXE；定价 ¥28/签名待拍板。

## R65 整合收尾（2026-12-28，be 版，未 push）
- 橘猫革新：删 `web/characters/pixel-cat/`（character.js+sheet.png），骨骼版 `web/characters/orange-cat.js` 以 id `pixel-cat`、名「小橘猫 · 橘子」顶替，存档零迁移；sprite-renderer type:'bone' 分支（drawMotion/动态配件锚 cat.anchors()）、registry 跳过 preload、index/app 接线、落地页 stage 橘子改骨骼；demo-bone-cat/demo-sticker-cat 保留作动作墙。
- 运动接入 pet-engine：追逐复用既有「跟随光标」偏好（默认关，不新增开关；开=跑跳翻滚追 stand-off 目标，关=巡逻，毛线球独立启动追拍）；右键橘子多「毛线球」一项（团子菜单仍 4 项）；贴纸白边默认开、设置高级可关（boneStickerEnabled）；onMotionEvent 音效、输入反应/音量键喂骨骼猫；安静/小盹/拖拽/面板打开抑制追逐；团子行为不变。
- 电报站壳层删除：`status-hook-server.js`（980 行）+ main.js 接线（1915→1635 行）+ preload status bridges + package files；powerMonitor 简化为挂起/唤醒光标守卫。
- 相对 bd：删 37 文件 22,572 行（小镇/双宠/恶作剧/邮局/电报站/季节/像素橘猫及对应测试），新增 8 文件 1,251 行，diff 总计约 -33.4k/+5.2k 行。
- 版本戳 20261228-110544 三处一致，manifest 重生成 57 文件 --check OK；changelog 双处 +1 条（35 条）。
- 验证：全量 472/472，smoke 21/21，anim-qa 28/28，perf OK。Windows 实机验收待 Lance（橘子观感/追逐/毛线球/菜单/贴纸开关/配件锚/抑制/旧存档迁移）；壳层删电报站需重打包 EXE 生效。未 push。

## Swarm A 2.5D 地面纵深（2026-12-28，隔离副本 swarm25-a，基线 be 20261228-110544）
- 屏幕即地面：新纯模块 web/engine/ground25.js 为唯一纵深律（depth 0 远/地平线 40%H .. 1 近/底边；scale 0.52→1.16 凸曲线 ^1.35；home 0.82）。pet-engine 的 getGroundY/getSpriteSize/boneScale/渲染 userScale/命中区/影子全部派生自 petDepth，小熊猫像素与橘猫骨骼同律。
- 运动：漫游目标 (x,depth) 全平面（偏中近）、追光标含纵深（depth standoff 0.05、到达死区防抖、parked 光标不唤醒小盹）、吃食走平面、拖拽上下屏=远近、抛掷 vy 转深度速度空中漂移、jump 真抛物线影子贴地分离。纵深排序：食物/爪印按 groundY 分远近绘制各自缩放。安静/小盹/拖拽/专注/面板抑制沿用原门控。
- 验证：482/482 测试（新增 tests/swarm25-ground25.test.js 10 项）、smoke 21/21、Electron 实拍远/中/近+跳跃影子分离+双形象、demo-ground25.html 可点地面行走。残留：空间技巧固定近边 depth 0.92、毛线球同深度恒在宠物前层、合并时需 bump 版本戳；未 push。

## R67 合并施工 bf 版（2026-12-28，Lance 11:13「从头2.5d改，付费全砍，自留形象全砍，只做小熊猫小橘猫」，基线 be）
- 合并顺序先 B 后 A：B（swarm25-b-cut，付费/自留/导入全砍）git apply 干净；A（swarm25-a-2p5d，2.5D 地面）53 hunk 中 48 自动落位，5 hunk 冲突于 pet-engine 渲染段 + index/version 各 1。
- 冲突手工解，保留双方意图：B 已删的 float 静态影子与雷电特效不复活，A 的纵深部分适配落位——影子贴深度地面线、爪印/食物按 groundY 深度排序（远在宠下、近在宠上、各自缩放）、渲染 userScale×getDepthScale；index 在 cursor-follow 后补 ground25.js 脚本；version.json 以 bf 戳重生成。
- 结果：只剩小熊猫团子+小橘猫橘子，license/commerce/importer/pet-pack/pack-host/sprite-anchors/lilith/reborn 连代码删除（commerce 非付费部分拆 release-info.js、pseudo-rig 步态拆 gait.js），全部免费无激活无试用，旧存档兼容（swarm25-cut-compat）；2.5D 地面 ground25.js 透视 0.52→1.16、影子分离、追光标含纵深。
- 相对 be：93 文件 +1,553/-12,304 行（净 -10,751），删 14 文件新增 6 文件；changelog 双处 +1 条 2.5D（release-info/docs 同步，items 28，r26 计数同步），MODULES 补 ground25 行。
- 版本戳 20261228-115334（version.json/index meta/?v= 一致），manifest 重生成 54 文件 --check OK。
- 验证：全量 426/426（B 416 + A ground25 10），smoke 20/20，anim-qa 28/28，perf OK；截图沿用 A 路 swarm25-a-screenshots。Windows 实机验收待 Lance（2.5D 远近观感/追光标纵深/跳跃影子/旧存档迁移/双形象切换）；未 push。

## R68 两轮自测审查（2026-12-28，bg 版，基线 bf）
- Lance「你自己先测试两轮，审查代码，检测bug并修复」+ 明知风险放行。第一轮：基线 426/426、smoke 20/20、anim 28/28、perf OK；审 2.5D 接线/砍后残骸/存档/双形象/钩子/idle。修：spatial 技巧改当前 depth 行（删 0.92 瞬移、env groundY/sz 随深度）、petDepth 持久化+恢复（登记 save-vault 目录）、食物 resize 初版。429/429。
- 第二轮：Gemini 双池对抗审计（agy neon-medium 146s 12 实锤+5 猜测，核码采纳 7 驳回 3；free API 两次截断只用头部）。修 P1：骨骼猫 depth 追逐每帧 setPosition 重置速度/相位 → 新增 bone-cat rescale() 缩放内部坐标；食物 resize 被吸到宠物行 → 保持 depth 重算 y，投喂落点改宠物行；wake 被抑制吃掉 idleStage 致自动小盹醒不过来 → gate 通过才消费（typing-stop/idle coalesced 同修，mouse-up 返回 wake）。P2：向下抛掷 petVDepth 残留清零、clampDepth 拒 null/false/''、panelOpen 进抑制矩阵、volume 旁路加场景抑制+350ms cooldown、petDepth 只在变化>0.02 写盘、classifyResize 传真实高度、切形象清残留目标。
- 测试 434/434（+8 回归）、smoke 20/20、anim 28/28、perf OK、manifest 54 文件 --check OK，版本戳 20261228-123000，changelog 双处 29 条。
- 残留（审计 P2/P3 未修）：resize 骨骼猫/毛线球坐标 remap、旧存档大键清理死路与文案、骨骼猫 idle 33ms 档、isInteractivePoint 强制布局、hidden 时长计入 idle、i18n 死词条、docs duo 演示。Windows 实机仍是真门槛。未 push。

## R69 工具箱审计（2026-12-28，bh 版，基线 bg）
- Lance 实机反馈：更新日志不该在高级设置、配件有 bug（换配件后不跟随/开关没用）、高级有些按钮无用；定调「不要图省事，所有都按最高规格定制」。
- 更新日志去向：工具箱「新版看点与反馈」整框删除（mountWhatsNew + 反馈构建器连代码删），日志只留 docs/changelog.html 独立页（release-info 数据为同步源，smoke 逐条校验）；docs 反馈文案同步改口径。
- 配件去留：连代码全砍。理由：极简+只做双形象定调下配件是游戏化残留，且实机已坏；砍 UI 入口/高级导航项、双形象配件定义、团子墨镜/圣诞帽/蓝围巾绘制分支（专注眼镜保留为工作状态）、通用配件渲染、sprite-maps.js 整文件、引擎配件状态/API、存档键登记与搜索条目、词典死键。旧存档 accessories/accessoryAdjust 作为未知记录保留不崩（r69 测试锁定）。
- 高级按钮逐个审计：绘本描边真死因 = storybook-finish setMode 残留 frameCache.clear() 未定义抛错（bg 既有）+ renderPrefs 每渲染重加监听；两处全修，Electron QA 实测三档逐 click 循环。屏幕阅读器播报标签此前从不刷新 → renderPrefs 补渲染。偏好入口此前指 #acc-section（与配件同段）→ #pref-section。音效音量静音时点击静默循环 → 开声+预览。开发用光标自检 UI+引擎 API 删除。偏好与技能改名偏好设置。设置搜索补全局输入/开机自启/贴纸白边（19 条）。德语长标签按钮截断 → CSS 换行。音量键/全局输入/开机自启在网页版 disabled 且标签明示仅桌面（诚实状态，保留）。
- QA：Electron+Xvfb 逐个点击 12 个偏好按钮验活（标签变化记录）、高级列表/折叠/三工具页签/存档区截图在 hidden_files/r69-qa/；工具箱内无新版看点/配件墙实测确认。
- 测试 433/433（r47 配件测试随功能删，+r69 三测）、smoke 20/20、anim 28/28、perf OK、manifest 53 文件、版本戳 20261228-125500、changelog 双处 30 条、词典 en/de 各 759。
- 残留：Windows 实机验收；shell 侧 getCursorDiagnostics IPC 仍在（壳层未动，需重打包时顺手清）。

## R70 双角色视觉规范并入施工队列（2026-12-28，bi 版，基线 bh）
- Lance 拍板：「团子可不加贴纸外沿，把这套视觉规范+五阶段并进施工队列」。规范全文 VISUAL-SYSTEM.md（412 行，含 Gemini 复核）；静态对照页 web/demo-visual-duo.html（浅/深/繁杂壁纸 × 待机/行走/睡觉 + 2.5D 远景，桌面实际尺寸），截图 files/r70-duo-contrast.png。
- 阶段1 真源：新增 web/engine/visual-system.js（色板/外轮廓/阴影/表情语法/动作节奏/占屏/三档映射），index+app 双注册表接线，MODULES 登记。
- 阶段3-4 可施工部分落地：外观三档一个开关驱动双角色（绘本=团子墨线+水彩/橘子签名白边；贴纸=橘子宽白边/团子同绘本永不加外沿；原像素=双裸），独立「橘子贴纸白边」开关连代码删（旧关白边用户迁移到原像素档），设置搜索 19→18 条；审计实证双影 bug 修（drawMotion 透传 shadow），毛线球/缩略图跟随同一 mode（缩略图缓存 key 含 mode）；橘子 baseScale 0.72→0.80 与团子同 160px 占屏、groundOffset 对齐脚底=地面线；表情向量通道 setExpression 接入橘子（弧眼/腮红/眉倾角/嘴角，director 每帧喂入）。
- 测试 438/438（+r70 五测）、smoke 20/20、anim 28/28、perf OK、manifest 55 文件 --check OK、版本戳 20261228-153000、changelog 双处 31 条。
- 残留（阶段3-5 后续）：动作包络达峰对齐、跳高 depth 律统一、reduced-motion 橘子传播、远景细线屏宽下限、Windows 实机视觉验收（浅/深/繁杂壁纸、多显示器）。未 push。

## R71 橘猫四脚落地+睡姿重做+指针伙伴（2026-12-28，bj 版，基线 bi）
- Lance 实机原话：「猫感觉太假，四只脚其两只脚永远不着地，睡觉时扭成一团乱麻」；追加方向：Cat Cursor 2.0 对照可选「指针伙伴模式」并入队列，最高规格不省事。
- 根因量化：前爪静息贴肚皮、爪底在地面线以上 32 单位（永不着地）；后脚穿地 7.1 单位。睡姿四肢对称外翻（leg ±0.95/shin ±1.15 蛙式劈叉）+ 参数追赶速率差 8 倍（肢体 18/s vs curl 2.2/s）致过渡先扭后 settle。
- 四脚落地：前腿骨骼加长到地（肩下移、双节 30/26、静息爪底=地面线），后腿缩短防穿地；对角步态（左前配右后）+ 前爪 lift/收爪；地面接触求解器按绘制几何实测四脚底、平移全身使支撑脚贴地面线（摆动脚除外，入睡渐隐、空中/翻滚停用）；扑跳下降前爪前伸、落地杀步态 lift 四脚到达、蹲/落地撑腿、翻滚收球。pose().feet 暴露四脚底供测试断言：站立四脚 |bottom|≤1.2、行走支撑对每帧贴地、最大穿透 ≤0.6。
- 睡姿重做：同侧月牙蜷——身体沉到地面、双后腿同侧折、前爪交叉枕头下、头侧枕向爪、尾巴绕前贴地、呼吸 3.8s/次；入睡/醒来全参数统一慢速 morph（关节单帧步进 <0.12rad）；JOINT_LIMITS 硬钳位防扭曲；安静/小盹抑制未动。
- 动作规范真源：新增 web/engine/action-system.js（反应时机表/双角色演出映射：团子拍爪敬礼、橘子扑追蜷/点击·滚轮·拖拽·闲置开关粒度门控，学结构不抄 IP）。
- 指针伙伴原型：新增 web/engine/pointer-partner.js + 引擎接线，默认关可选开（桌面陪伴仍是默认），设置首屏总开关+四通道开关（伙伴内逐项关，伙伴外不误伤陪伴反应），设置搜索登记；点击空心环标落点+爪印偏移不盖点击位，近拍远短追，光标旁站位死区防 jitter；拖拽通道关=落地无弹跳演出（拖拽本身不门控）；旧存档兼容（新键缺席取默认、已存值优先）。
- Gemini 双池复核：agy neon-medium 评审步态/睡姿（采纳步态重心摇摆加大、肘微曲已有、呼吸周期已合规；驳回后脚抬高分层——与四脚贴地诉求冲突）；free API 503 高需求未返回，诚实记录不冒充。
- QA：Electron+Xvfb 真 canvas 前后对比拼图（站/走/睡/追逐扑跳/伙伴标记，浅/深底，桌面实际尺寸）hidden_files/r71-qa/before-after.png + sleep-transition.png；Windows 输入验收清单 hidden_files/r71-windows-input-checklist.md（实机项待 Lance）。
- 测试 447/447（+r71 九测，词典 759→769、changelog 32 条、设置搜索 19 条计数同步）、smoke 20/20、anim-qa 28/28、perf OK、manifest 57 文件 --check OK、版本戳 20261228-154500。未 push，Lance 手动推。

## R72（2026-12-28 3h 迭代第1轮，基线 bj，未打包未 push）
- resize/切屏 remap 补齐骨骼猫+毛线球：此前 resizeCanvas 只 remap pet/food，追逐中下一帧 pet.x 被陈旧设计坐标覆盖、毛线球可出屏且 bounds 陈旧。bone-cat 新增 remap(mapX,mapY,{newFloorY,newBounds})，引擎以 display-layout 同律（边缘锚定 X/地面相对 Y）构造 design-unit mapper；速度保持绝对（draw scale 不变，Gemini neon-high 复核采纳）、floor/bounds 视口重算、已有 bounds 才刷新、yarn 引擎侧单次 remap；DPI-only/0 尺寸跳过。
- 测试 453/453（+r72 六测）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（版本戳 20261228-154500 未动，打包轮 bump）。Windows 实机切屏待验。

## R73（2026-12-28 3h 迭代第2轮，未打包未 push）
- reduced-motion 橘子全传播：bone-cat reduced 此前仅创建时读一次且只管尾巴/呼吸，运动系统（追逐 540u/s/扑跳/翻滚/滑步/拍球）全不读，OS 运行时切换到不了猫。新增 REDUCED 因子表（使用点派生、不改 user-tuned motionParams，关掉精确恢复）+ setReducedMotion()（mid-roll/mid-air 走完当前相位不 snap，不再新起扑跳/翻滚/滑步）；追逐限速 173u/s、加速×0.5、刹车×0.6、lean/stretch 帽×0.4、落地压扁×0.5、步态 bob×0.3、尾流×0.4、耳抖×0.4；手动跳 power 0.62（v²≈0.38 高度）、手动翻滚→地面 paw-play、拍球 vx×0.5/vy×0.65、毛线球摩擦/反弹收紧；颤抖改静态姿势（绝不降频入光敏带，Gemini neon-high 复核采纳）。pet-engine onReducedMotionChange 转发活猫+毛线球生成减半。
- 测试 461/461（+r73 八测）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成（戳未动）。Windows 实机切 OS 动画开关观感待验。

## R74（2026-12-28 3h 迭代第3轮，未打包未 push）
- hidden 计入 idle 修复：vocab 闲置时序是唯一墙钟 idle 消费者（director/behavior 的 idle 全是 dt 累积、hidden 冻结），poll 只在可见时跑、输入 hidden 时被丢弃，于是藏托盘/锁屏/系统睡眠一小时回来第一 poll 直接跳 idle-sleep（跳过 play/lie），哪怕用户一直在别的软件打字；typing-stop 也会在返回时迟发。修法 poll-gap 冻结：poll 间隔 >5s（名义 250ms 的 20 倍）判定 off-screen，lastInputAt 平移保留藏前已闲时长（封顶不入未来），阶段保留顺延下一段；typing 会话过期；返回后 1.2s 恢复宽限（藏前 due-but-suppressed 的阶段不瞬间触发）；typing-stop 新鲜度上限（静默 >3s 过期，覆盖 <5s 短藏）；时钟回拨 rebase 全部墙钟截止（idle/typing/overload/grace/params）+ rhythm/budget/shake/click 未来戳守卫。速率戳/预算冷却/overload hold 不冻结、自然过期。明确不记录 hidden 期间活动（隐私：藏起的宠物不处理全局输入；藏宠那次点击本身已重置时序，边际收益为零，Gemini neon-high 复核采纳砍掉 noteActivityOnly；其节流论驳回——hidden 时 loop 必停、poll 与 decide 同门控，被遮挡但 poll 在跑时输入也照常记录、计 idle 本就正确）。
- 审计抓到哨兵 bug：resumeGraceUntil/overloadUntil 以 0 为哨兵，时钟回拨到负时间后误判宽限/过载，改 -Infinity 并加回归。r59 稀疏 poll 测试改 250ms 密 poll 贴合生产契约，时间线阶段间距改 >30s 冷却（生产 45/150/300s 本不撞冷却，压缩 10/20/30s 是测试假象）。MODULES 补登记 input-events 行。
- 测试 471/471（461+ r74 十测：藏一小时不跳睡/阶段顺延/睡姿保留唤醒/typing-stop 双过期+新鲜仍发/宽限/子阈值计 idle/launch-to-tray 首 poll/回拨 rebase/overload 过期/边界三件/接线契约）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动，打包轮 bump）。Windows 实机待验：托盘藏/锁屏/睡眠返回观感。

## R75（2026-12-28 3h 迭代第4轮，未打包未 push）
- 跳高 depth 律统一（VISUAL-SYSTEM 阶段3-5 残留）：橘猫设计单位模拟天然 apex∝k、滞空恒定（k=scaleAt(depth)×userScale）；团子屏幕 px 模拟旧律 vy=-640·max(0.55,scale)、gravity 恒 1550，apex∝k²——实测 apex/身高 depth0=0.48、0.5=0.64、0.82home=0.83、1=0.96，滞空 0.45→0.96s，影子 lift 跳顶 0.91（远，几乎不缩）→0.59（近），落地阈值全屏幕绝对值。
- ground25 新增 jumpPhysicsAt(depth,userScale,headroomPx)：vy 与 gravity 同乘 k，apex=132.1k（apex/身高恒 0.826）、滞空恒 0.826s，home 手感与旧律差 <2px；headroom 只压 apex 不动 gravity（大宠+矮窗不穿顶）；normalizeImpact(impact,airGravity) 把落地冲击换算回 k=1 参考单位；shadowAt lift 改 heightAbove/(430k)，k 由既有 baseSpriteSize/160×scaleAt 导出不加参，跳顶 lift 全 depth/尺寸恒 0.693。
- pet-engine：airGravity 快照——自主跳用 1550k，拖拽抛掷/取消/spatial drop 全重置参考 1550（用户屏幕速度不慢动作，Gemini neon-high 复核核心采纳；其余采纳：impact 按 velScale=airGravity/1550 归一而非无条件 /k 防远处轻放变暴击、弹跳屏幕下限 90px/s 防微颤、净空封顶在起跳点、hatLag/airNorm 同归一、水平 vx 乘 k 保横移/身高比）。落地 squash/帽子冲量/dust/音效/弹跳判定全读 normImpact，rebound 仍屏幕值；demo-ground25 跳高改读 jumpPhysicsAt。
- 测试 477/477（471+ r75 六测：跨 depth×userScale apex/身高与滞空恒定+home 保真、240Hz 积分轨迹、净空封顶、影子 lift 恒定、normalizeImpact 跳恒 640/抛掷原样、引擎接线与旧律清除）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。Windows 实机待验：远/近跳高观感、抛掷手感不变、矮窗大宠跳跃不穿顶。

## R76（2026-12-28 3h 迭代第5轮，未打包未 push）
- 橘猫 pounce 矮窗穿顶（R75 净空律的橘子半边）：团子跳跃已按 headroom 封顶，橘猫扑跳/手动跳 apex 188.5 设计单位裸奔——540px 窗+userScale2+近景耳顶穿顶约 181px，300px 窗 userScale1 也穿 41–61px。bone-cat 新增 setCeiling(ceilingY|null)：引擎每帧在 rescale 后、update 前喂 VISUAL_TOP_UNITS(176，实测耳锚 -154..-160+宽白边+释放拉伸取整，非 200 盒——盒律浪费 40 单位、误杀健康扑跳且与团子可见顶不对齐)+8/s，可见顶停在窗顶下 8px 与团子同边距。
- 封顶功率不封重力：effectiveJumpPower=sqrt(2g·headroom)/jumpVel 与请求功率取小，crouch 内实时算（纵深追逐中净空会变）且 re-aim 用封顶 airTime 落点不 overshoot；apex<56 单位（全高 30%）自动扑跳抑制改跑入（150ms 预备+落地恢复换微跳是顿挫且比跑慢），手动跳仍封顶小跳；crouch/释放/落地 squash 按 sqrt(封顶比) 缩放（下限 0.25 保留尝试感，未封顶含 reduced 逐字旧手感）。空中钳位兜底 resize/纵深漂移中途压顶（vy 清零、拉伸平滑收势、不穿地板）；roll 弧高 min(30,max(0,headroom)) 实时算。Gemini agy neon-high 复核采纳：零/负净空 dx/airT NaN 陷阱与 roll 弧倒置、ceiling=176+8/s 不可被 rescale/remap 变换（调用方每帧重喂）、落地 squash 随冲击缩放、扑跳 reach 门（默认调参下 apex 门先 binding——56u 时 reach 266u>pounceMax 168u，仍加通用门防调参）；其 s=2.0 示例数值有误（实际 max s=1.856）方向成立。毛线球为用户抛掷道具豁免（同团子抛掷律）。
- 测试 485/485（477+ r76 八测：未封顶回归/封顶 apex 与软落地/零负净空无 NaN 与 roll 不倒置/扑跳抑制与封顶落点/空中钳位/rescale·remap 不动 ceiling 与 null·NaN 解封/双律矩阵耳顶不穿顶+耳锚实测界/引擎接线顺序）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。Windows 实机待验：矮窗/大尺寸/近景扑跳与手动跳观感、低净空跑入是否自然。

## R77（2026-12-28 3h 迭代第6轮，未打包未 push）动作包络达峰对齐（VISUAL-SYSTEM §6.2 节奏对表）
- 量化现状：双边包络全是瞬时达峰——橘子落地 squash t=0 跳满 0.26、团子落地 applySquash 瞬时 sy0.826、团子转身 x 瞬压 0.78、橘子转身无压缩瞬时翻面；橘子蹲 150ms（规范 80）而团子预备冲量峰 69ms（规范 110）重量倒挂；橘子步频同屏速比团子表慢 6–34%（高速滑步）；拍爪总长团子 0.52s/橘子 0.30s 差 73%。
- 真源：visual-system RHYTHM 扩为 §6.2 双角色标尺 + attackEase（easeOutQuad）/landEnvelope（攻击达峰+零导数阻尼释放+末端 50ms 归零窗）/turnEnvelope（easeInQuad 45ms 达峰+easeOutBack）纯函数；bone-cat 独立模块复制公式，r77 测试逐点锁死两份数值一致，默认值与标尺逐项锁定。
- 橘子：蹲 150→80ms 且蹲深解耦（crouchSquash 0.215 保持 sy0.88/sx1.10）、landSquash 0.26→0.22、落地包络 70ms 达峰+280ms 回弹（过冲 env -0.28→sy≈1.034 入表），移动锁只覆盖攻击段（约 90ms）回弹作叠加层播放、追逐可立即恢复（crouch/roll/skid 取消叠加）；起跳释放拉伸 60ms 斜坡消除 +0.215→-0.10 单帧跳变；转身压缩 140ms（sx→0.80、峰值翻面、折返续接当前压缩、reduced 瞬翻）；步频改读团子锚点表（屏速=设计 vx×drawScale，引擎每帧喂 setDrawScale，手动 walk 66px/s 兜底，相位积分）；拉伸日常帽 0.15、空中/扑跳 0.20；拍爪 0.30→0.44s（峰值分数 0.27 保爪峰约 120ms、移动中 220ms 后可打断回 walk）、歪头 0.95→0.85s，同类反应总长差全 ≤20%（9 对实测锁定）。
- 团子：预备改驱动包络 110ms 达峰 sy0.92/sx1.06，跳跃蓄力后发射（reduced 即时跳、拖拽/安静/状态变更取消）；落地驱动包络 90ms 达峰（自空中拉伸态起算不塌陷）+ 落地阻尼叠加 C×1.8/250ms（§6.3，不动全局弹簧），常规跳过冲 1.065→约 1.025 入表；转身包络同橘子（sx→0.78、峰值翻面、折返续接）。
- Gemini agy neon-high 复核（172s）：采纳攻击改 easeOutQuad 防平顶黏滞、回弹与移动锁解耦、包络末端归零窗、转身峰值翻面+折返续接、拍爪延长时间全放释放段、团子预备同步补修；驳回 landSquash 保 0.26 与全局弹簧改 K500/C26（与 Lance 拍板规范 §6.2/§6.3 冲突，深度/settle 偏差留痕 VISUAL-SYSTEM 待实机裁决）、步频 3.2Hz 封顶（破同速同步频，锚点表本身钳 340px/s）。
- 测试 496/496（485+ r77 十一测：标尺/包络达峰与过冲/双公式锁定/橘子跳跃 240Hz 实测时序/回弹叠加转向/步频逐速相等/转身与折返与 reduced/拉伸分档/反应总长 9 对/团子接线/落地阻尼数值证明；r65 回弹测量改触地后全程、两处源字符串断言随文案更新）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。
- 残留：Windows 实机慢动作验包络手感（蹲 80ms 可读性、落地攻击是否发软、团子跳跃蓄力 110ms 响应感、转身翻面）；团子落地深度 sy0.826 与 settle 367ms 对表偏差待实机裁决；橘子非追逐态转身仍瞬翻（pet.dir 直绘）；type-fast/frantic 总长档位差。

## R78（2026-12-28 3h 迭代第7轮，未打包未 push）远景细线屏宽下限（VISUAL-SYSTEM §3.3）
- 选题量化：idle CPU/isInteractivePoint 经核为低值——光标静止时主进程不发 IPC（shouldSendCursor 去重）、移动时 60Hz 调用内通常仅 pill 一个可见节点 rect、canvas 绘制不脏 DOM 布局，idle 成本≈0；远景细线则是实打实的脸消失：白边固定 6.5 设计单位屏宽 1.35px（最小态 total0.26）→12.1px（最大 2.32，sticker 档 17.6px 堵负空间），胡须 0.33px/嘴 0.54px（最小态），规范 §3.3 亚线性公式一直未落地。
- 白边公式落地：visual-system catBorderPx=clamp(4.4·total^0.65,2.0,6.0)（sticker 档 ×1.15、上限 6.5、下限 2.3 保档位差）、catEdgeFor(mode,totalScale) 返回设计宽=borderPx/(0.8·total) 并帽 14 设计单位（小缩略图不吞猫，borderPx 报实际屏宽）；渲染器主舞台传 live totalScale（user×depth）、缩略图传 drawScale/0.8。home 5.25→4.43px（规范验算微收）、最小 1.35→2.0、最大 12.1→6.0（sticker 17.6→6.5）。bone-cat 独立复制公式（r78 逐点锁死）：drawCat 无显式宽自动算、显式宽/setSticker 定制宽逐字尊重（无存档旧 6.5 固化，核过 save-vault 只有开关）；毛线球白边同公式。
- 细线下限 lineWidthAt(design,s,floor,boost)=min(design·boost,max(design,floor/s))：墨线（闭眼/领巾边/毛线球主线）1.0px、脸部微线（嘴/眉/螺旋眼）0.8px+1.6 倍帽、安静线（胡须/爪轮廓/高光 alpha≤0.4）0.75px+2.2 倍帽；条纹 5.5-6u 远景自然淡出不设下限，眼高光不设（最小态瞳孔 rx1.04px，加大会糊瞳孔），影子 ry 已有 2.5px 下限。home 全部线已高于下限、零变化；最小态嘴 0.54→0.80px、胡须 0.33→0.73px。团子墨线抽 inkRadiusAt 锁 1px 下限（42px 精灵），1.6% 比例未动（§3.1 降 0.6% 仍待实机裁决）；off 档原像素远景断裂为已批准取舍。
- Gemini agy neon-high 复核（127s，首发因运行时重启无结果、只读评审重发一次）：采纳脸部微线拆档（1.0px 全拉平会消灭线宽层级+糊 ω 凹槽/螺旋负空间）、sticker 下限 2.3、设计宽帽 14；驳回其守卫类攻击（total/lineWidthAt/inkRadiusAt 入口守卫已在码内、它未读源码）、单点计算权（渲染器持 visual-system 真源、bone-cat 自动分支为独立兜底、双份测试锁死、无 1.15 重复相乘）、DPR 除法（下限锚 CSS px 视角尺寸，脸线已降 0.8 缓解 HiDPI 偏粗）。
- 测试 503/503（496+ r78 七测：公式对表/档位差/设计帽、catEdgeFor 屏宽回读与接线、线下限矩阵与 home 零变化、双份公式锁死、假 ctx 实测远景绘制线宽与白边屏宽、定制宽尊重、团子墨线下限；r70 一处源断言随新签名更新）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。
- 残留：Windows 实机远景观感（depth0+50% 脸是否读得出、白边 2px 在繁杂壁纸分离度、home 白边微收是否察觉）；下一项候选 idle CPU/isInteractivePoint（已量化低值）或 §3.1 墨线 1.6%→0.6%+背光（改 home 观感需实机裁决）或橘子非追逐态转身瞬翻。

## R79（2026-12-28 3h 迭代第8轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）橘子非追逐态转身瞬翻修复（R77 残留）
- 量化现状：pet.dir 共 12 处赋值，1 处追逐同步（pet.dir=m.facing），其余 11 处全是非追逐瞬翻路径——pat 反应、spatial 技巧、approach、空中撞墙、follow-fallback、食物 stepToward、walk stepToward、wander、dodge、拖拽×2；渲染器非 boneMotion 分支 facing:pet.dir 直绘，零压缩镜像瞬翻。附带真 bug：非追逐期猫内部 facing 从不喂入，追逐入场 setPosition 重置 turn 且 visualFacing=陈旧内部 facing，与 pet.dir 不一致时入场瞬翻。另非追逐骨骼猫帧率只有 33ms slow tier，140ms 包络峰值 45ms 会被采样跳过。
- 方案（单一状态机，不做渲染器第三份包络）：bone-cat 新增 setFacing(dir,{instant}) 与 startTurn/snapTurn 共用助手（追逐内翻转改走同一助手，sx/sy 同 e 派生折返双连续）；模式所有权喂入——非追逐引擎每帧 pet.dir→setFacing、追逐猫 facing→pet.dir、入场同步一次 + setPosition({preserveTurn:true}) 保包络跨交接（默认仍全重置）；渲染器非追逐读 motion.visualFacing/turnScaleX/turnScaleY（快照补 turnScaleY），无引擎 fallback 缩略图保留 pet.dir。瞬翻保留：reduced-motion（含中途开启立即翻，不再压缩隐藏而视觉滞后 45ms）、sleep-curl（入睡取消在途包络，蜷睡不抽搐）、猫 air/roll 弹道、held/airborne（drag/lift/撞墙反弹/空间技巧腾空，手/弹道所有，与 air/roll 同律）；首帧同步为出生初始化不播包络；非法 dir（0/NaN/undefined）忽略不归一成翻转；喂入后同帧翻转（walk/撞墙）旧 visualFacing 多画一帧、次帧起包络，永不瞬翻；转身期引擎保全帧率（boneCat.turning）。
- 不变量：setFacing 只碰 turn 字段——pose/四脚贴地（turnScaleY 绕地面原点缩放，planted bottom y=0 不变）、步态相位、位置/target（指针伙伴站位）逐字不变，测试锁定；O(1) 无分配。
- Gemini agy neon-high 复核（122s，去标识化只评审）：采纳模式所有权喂入（否无条件双向同步，防 skid/arrive/visualFacing 回喂锁死）、preserveTurn 入场、sleep 入口取消在途包络、drag/空中瞬翻、首帧同步初始化、非法 dir 守卫、idle 帧率档位核查（由此加 turning 全帧率）；驳回/已满足 turnScaleY 折返 pop 与缓存 scale 冻结（sx/sy 同 e 派生、scale 由 turnT 现算，turnT=Infinity 即精确 1）、追逐渲染器改读快照（drawMotion 同闭包函数无漂移面）、pre-peak 折返改释放不重压（违 R77 折返续接拍板，chatter 路径已有 4px/1.5px 死区+drag 瞬翻兜底）。
- 测试 511/511（503+ r79 八测：包络时序/峰值翻面/sy、pre/post-peak 折返连续、reduced 与中途开启、瞬翻五路+非法 dir、首帧同步/入场 preserve/退出连续、四脚步态站位不变量、假 ctx 绘制变换、引擎渲染接线）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。
- 残留：Windows 实机慢动作验非追逐转身（wander 折返/pat 翻面/dodge/伙伴被压制时站位翻面）与 drag 瞬翻手感；45ms 内 pet.dir 已翻而视觉未翻，外层粒子/食物偏移仍读 pet.dir（追逐/团子同款既有行为）；下一项候选 idle CPU/isInteractivePoint（已量化低值）或 §3.1 墨线 1.6%→0.6%+背光（改 home 观感需实机裁决）或 type-fast/frantic 总长档位差。

## R80（2026-12-28 3h 迭代第9轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）type-fast/frantic 双角色档位差对齐（R77 残留）
- 量化现状（240Hz 实测）：团子打字三档总长 0.52/0.58/0.64s、爪包络峰 60/60/50ms；橘子三档全塌成同一 0.44s tap——fast/frantic 总长差 32%/45%（规范 ≤20%），档位只靠连续 compress/earPress 通道区分、爪幅度恒定；橘子目标包络峰 119ms（smoothstep 攻击）+18/s 参数追赶使可见臂峰迟至 ~196ms（团子 3 倍、且越过 140ms 防刷重触发车道，持续打字每击都截在攻击段）；reduced-motion 下橘子 tap 幅度完全不降（团子 squash×0.35）。
- 方案（只动橘子，团子逐字不变）：visual-system RHYTHM.typing 双角色标尺（团子总长/峰与 director defs 测试锁定一致）；bone-cat TAP_TIERS 三档表——总长 0.44/0.49/0.54s（固定 ~0.85× 比例，三档差全 18%）、目标峰 80/75/70ms、臂幅 1.40/1.55/1.70rad、arm/fore chase 率 20/24/28（大摆幅同追赶率峰更晚会倒置档位峰序）；tapEnvelopeAt 改 easeOutQuad 攻击+pow1.5 释放（去 smoothstep 平肩，追赶滤波保无 snap）；点击爪/input-tap 走 TAP_CLICK（0.44s/峰80ms/率24），扑跳落地/毛线球/喵叫走 TAP_DEFAULT（率 18 基础值，运动调用方不被重定时，每次 tap 入口显式写规格防 sleep 预empt 泄漏 frantic 规格）；共享通道（bodyY/squash/earPress/brow/tail）读 max 闩锁衰减包络，140ms 重触发不再每击凹陷躯干（持续 frantic bodyY 3.08–3.35 稳态）；reduced 幅度×0.35+耳冲量×0.4、总长/峰不变（团子同律），中途切换经追赶平滑。
- 实测：臂峰 133/125/117ms（档位有序、入 140ms 车道、旧 196ms），臂峰值 1.00/1.18/1.35rad 有序，状态总长逐档精确，reduced 峰值行程比 ~0.35 且总长不变，frantic+max compress 爪顶 y-68.8 vs 头顶 -134.4 无擦碰，walk yield 仍 220ms 固定（攻击后、释放完前）。
- Gemini agy neon-high 复核（185s，去标识化只评审）：采纳固定比例总长（驳 +60ms 步进：单释放尾拉长 36%）、pow 释放去平肩、chase 率条件采纳（精确指数 1-exp(-k·dt) 已核、reduced 禁用、按反应传率、幅度补偿）、reduced 改×0.35 对齐团子律+compress 同步缩放、共享通道闩锁、每入口显式规格；驳回 walk yield 改 peak+140ms（5–10ms 差亚帧、frantic 伸展更高，保固定 220ms）、reduced 入口烘焙（中途开启应立即生效，追赶滤波已平滑、实测单帧步进 <0.09rad）；33ms 别名核查：director 反应槽活跃期引擎全帧率，tap 期不落 33ms 档。
- 防刷/抑制零改动：vocab 140ms typing 车道+10/2s 全局帽、抑制矩阵（quiet/drag/nap/menu/panel/fullscreen 抑制、focus 放行打字）测试锁定原样；降档重触发干净套用短档、sleep-curl 拒 tap。
- 测试 518/518（511+ r80 七测：标尺三方锁定与三档 ≤20%/包络形状与无效输入/实测总长峰序峰幅/reduced 幅度与总长与中途切换/持续打字车道+抑制+闩锁/降档·sleep·walk yield·爪净空/团子峰时不变）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。MODULES 同步。
- 残留：Windows 实机验三档打字手感（frantic 臂幅/峰时、持续打字不抽搐、reduced 观感）；下一项候选 idle CPU/isInteractivePoint（已量化低值）或 §3.1 墨线 1.6%→0.6%+背光（改 home 观感需实机裁决）或旧存档大键清理/i18n 死词条。

## R81（2026-12-28 3h 迭代第10轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）旧存档大键清理 + i18n 死词条（R68/R70 残留）
- 量化存档：已砍功能键（town/duo/mischief/season/statusHook/付费/导入/宠物包/配件/页签置顶）此前原样保留在统一存档里，每次 flush 全量重写、备份导出带走、恢复再导入，死循环；合成可信旧存档 4.25MB（导入角色图约 2.1MB+宠物包上限 2MB+小镇归档/账本/来信约 100KB）对现行偏好 <1KB，网页版约 5MB 配额下可把全部保存堵死，且三处报错文案还让用户「删自定义角色」——该 UI 已删，死路（R68 残留文案）。license 旧 token 也一直躺在活存档里。
- 清理政策（精确名单，不做前缀，未来复用命名空间不误伤；未知键白名单保留保降级）：save-vault LEGACY_DEAD_KEYS 20 键为真源，storage.js 同表副本（先加载、init 清理无竞态，r81 测试锁两表全等）。五点清理：storage init 删死键并落盘（pre-init 死写一并丢）、set() 拒绝死键复活、备份导出排除、旧备份导入先验校验和再丢弃并 droppedKeys 报告、恢复计划 purgeLegacy 分列（不计入「清掉 N 项旧记录」）、applyRestore 拒绝构造计划复活。未知键活存档原样保留，导入总量封顶 512KB（最大先丢并报告，防未登记大 blob 再堵配额）；备份文件解析上限 16→64MB（旧备份大半是死 blob，剥完再由存档上限判活数据，17MB 合成旧备份实测可恢复偏好）。boneStickerEnabled 不入名单（引擎开机迁移读者），迁移后（或已被 finish 选择取代）删键；旧 characterId 归一落盘不再每份备份携带。storage 新增 remove()；网页配额「收缩写也抛错」引擎怪癖加 remove+重写兜底；三处死路文案改指向导出备份/清理站点存储/重启清理后重导。
- 量化 i18n：en/de 各 769 键，语料扫描（出货 chrome 源码，排除 docs/changelog/台词/demo/词典本身）仅 315 键精确命中 +15 键运行时拼接（伙伴通道关档/绘本模式/语言/改绑标题），其余 439 键不可达（已砍功能文案或仅 docs/台词命中，翻译器够不着）。删 439、模式 77→26（只删模板在源码中可证缺席者，通用 :开/:关 安全网与快捷键 DICT 查表模式保留，新增已忽略旧记录模式），保留条目译文逐字不变（脚本校验）。Electron+Xvfb 运行时收割 en/de chrome：抓到 11 条既有缺口（待办空状态/页签 aria/伙伴标题/音量键仅桌面/改绑搜索框/双角色全名）补齐 + 英文快捷键模式标签表补「打开帮助」+ nav aria-label 随 NAV_LABELS 三语（data-i18n-skip 容器此前恒中文）；终局 en 零中文残留、de 仅剩有意的下一语言按钮「中/界面语言切换为中文」。终数词典 343/343、模式 26/26，计数锁同步 r26/r35/r37/r38+README/MODULES；r81 语料卫生测试锁死每键精确命中或拼接白名单（注生成处），死词条不可回潮。词典文件 891/886 行→398/393 行。
- Gemini agy neon-high 复核（134s，去标识化只评审）：采纳名单归 storage 侧消竞态（以双表+锁测试实现，不新增文件）、未知键导入封顶、迁移键删后清理、报错文案按失败路径改+同步词典、恢复预览不把清理计入删除数、>16MB 旧备份先剥后判、配额收缩重试、运行时 DOM 中文收割、保留模式逐条 en/de 样例、模式 DICT 查表键核查（快捷键标签全保留）、characterId/usage/shortcuts 旧 id 消毒核查（usage/shortcuts 本已目录驱动，characterId 补归一）。驳回桌面 .bak 旁路文件（壳层改动需重打包、超本轮）、applyRestore/set 抛错（构造计划静默过滤更稳）、删计数锁（任务明确计数锁定更新）。customCharacters 静默清理采纳其论证：功能已删、数据应用内不可达、旧备份文件仍含原件、提示弹窗违被动极简。
- 测试 527/527（518+ r81 九测：名单精确/与目录不交/迁移键豁免、导出排除+旧备份校验后丢弃报告+恢复分列、未知导入封顶、17MB 旧备份恢复、storage init 清理/set 拒绝/remove/构造计划拒绝、配额收缩重试、死路文案与迁移接线、词典语料卫生+计数、保留模式样例全覆盖）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。
- 残留：Windows 实机旧存档升级清理观感（无提示、偏好无损）待验；未登记的旧键变体（如 statusHook 其他子键）靠未知键保留+导入封顶兜底，活存档里的小未知键仍在；下一项候选 idle CPU/isInteractivePoint（已量化低值）或 §3.1 墨线+背光（需实机裁决）或指针伙伴拖拽/闲置深度。

## R82（2026-12-28 3h 迭代第11轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）指针伙伴拖拽/闲置演出深度（R71 原型残留）
- 量化现状：团子伙伴跟随走通用 cursor-follow（150 站距/瞬时侧/无点击追逐），橘子走伙伴站位（118/侧滞回/点击目标 2.6s/死区 26）——同一模式两套几何，远点击追逐只有橘子有；伙伴站位边缘钳位可留宠物距光标 52px（半身宽约 64，盖点击区），通用跟随会翻边伙伴不会。拖拽通道：action 表 drag-lift/drag-drop 从未派发，只有落地弹跳被门控且门控作用于全部落地（自主跳/spatial 也中招），拎起 pop/台词/onDragStart 全不门控；拎起宠物正中心压光标垂线、无落点指示。闲置通道：词表 45/150/300s 阶段被门控，但自主 wander/spatial/行为闲置变体在伙伴内全不门控（wander 守卫只看普通跟随标志）宠物离站；idle-play 伙伴内仍追风滚草离站；橘子内部 7s 停驻趴卧伙伴内照跑（闲置关也趴）、团子 150s，时机不一致。点击标记 coalesced 刷屏也建/续命；安静开启后标记仍画 ≤1.05s；点击/闲置通道中途关不清标记/追逐目标/不结束自动睡。安静开启 cancelActivePointer 直接摔手中宠物；安静落地弹跳照演；光标轮询跟随标志不含伙伴模式。
- 方案：单一 isFollowing 谓词（wander/spatial 抑制/轮询/站位同源）；团子伙伴改走伙伴站位几何（点击追逐/挪步/边缘翻站与橘子一致，挪步 52px/s 慢走保深度、点击远追 230）；站位边缘翻边按视觉净空（半身宽+22px，翻边写入 stationSide 防 2px 抖动乒乓）。拖拽演出（仅伙伴+drag 开+非安静，拖拽本身永不门控）：拎起悬挂偏移半身宽+22 清出落点垂线（抓取侧、临界阻尼 exp 趋近不过冲、边缘收缩不翻侧、reduced 近刚性、关/安静缓回 0）、空心落点环画真实弹道投影（释放即落点、抛掷领先量 vx×滞空）+抓取系绳；drag-lift 门控 pop/台词、onDragStart 同门、drag-drop 门控只作用拖拽落地（airborneFromDrag 标记，跳跃/spatial 清除、落地清零、门控落地时求值中途切换生效），安静拖拽落地平落（压扁物理保留）。闲置同陪伴时机不同演出（action-system PARTNER_IDLE_STAGES 与 input-events IDLE_DEFAULTS 测试锁死）：凝视（既有 gaze）→45s 向外挪步 36–56px（永不向内盖点击区、无空间改原地 idle-play tell、光标站位优先于挪步站位）→150s 站位趴卧/半蜷→300s 站位蜷睡；橘子内部 7s lie 时钟伙伴内禁用（setIdleLieAfter(Infinity)，陪伴恢复调参值不改 motionParams），统一词表为唯一闲置时钟；伙伴内自主 wander/spatial 抑制、行为闲置变体/台词/角色 onIdleCheck 受闲置通道门控。逐项真门控：点击关清标记+追逐目标、闲置关清挪步+只唤自动睡（手动小盹不动）+橘子趴卧起身、拖拽关偏移缓回环消失、滚轮为瞬时歪头门控即全部；标记只认 accepted 点击 1:1 更新（coalesced 不建不续）；安静一键停清标记/点击/挪步+不画标记+不摔手中宠物（拖拽平续、演出全关）；伙伴关立即停站位行走。默认仍关伙伴、只剩团子橘子，未动默认档位。
- Gemini agy neon-high 复核（90s，去标识化只评审）：采纳边缘翻边按半身宽+净空而非站距分数、翻边提交滞回、橘子内部 lie 时钟伙伴内全禁（驳双 150s 时钟会因挪步重停驻而脱同步）、挪步只向外+无空间原地 tell（其全砍挪步建议驳回——Lance 任务明确要求凝视/挪步/蜷分档，向外小步+慢速已压干扰）、悬挂偏移 ≥半身宽+净空（原 clamp(sz×0.34) 仍压垂线 20px，实锤）、临界阻尼不过冲、落点环画真实投影非光标 x、中心抓取 tie-break 宽侧、边缘收缩不翻侧、标记 accepted 1:1（驳 180ms 时间节流会让快点新坐标环滞留）、点击关清追逐目标、闲置关只唤自动睡、airborne 标记落地/状态转换清零+落地时求值、drag-lift/drop 正式派发、统一 isFollowing 谓词、轮询 quiet&&partner。驳回跨光标 transit 淡出（宠物窗本就点击穿透、死区+滞回已防乒乓）、多显示器接缝特判（站位在单窗坐标内、边缘即窗边）。
- 测试 535/535（527+ r82 八测：边缘翻站净空与滞回、挪步向外有界无空间 null、闲置分档时机锁、橘子 lie 时钟三态、悬挂清垂线/不过冲/边缘收缩/tie-break/reduced、落点投影弹道与钳位、clearClick teardown、接线全锁；r65 一处源断言随统一谓词更新）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。未打包、未 push。
- 残留：Windows 实机验悬挂偏移手感/落点环瞄准/挪步干扰度/边缘翻站穿越；非拎起地面拖拽仍刚性跟随（落点环已覆盖瞄准）；下一项候选 idle CPU/isInteractivePoint（已量化低值）或 §3.1 墨线+背光（需实机裁决）或热更新签名/输入反应启用体验。

## R83（2026-12-28 3h 迭代第12轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）信任边界：热更新签名分阶段强制 + 输入感知披露对账
- 量化签名现状：验签全链已在（sign-manifest/canonical 载荷/壳 verify），但无钉扎公钥、requireSignedManifest=false、云端清单无签名、发布 bat 不签名——签名层完全惰性。真洞三处：清单不可达时仍按 HTML 标记加载远程包（堵一个文件关全部校验）；清单无 files 表/indexSha256 时校验被跳过；无防回滚（远程旧于内置包照单全收）。生产密钥对是 Lance 保管决定，本轮不生成、不翻 require（云端未签名时翻开关=新 EXE 钉死本地包，断热更新）。
- 已强制（新壳；云端现状即满足，已装旧 EXE 不受仓库改动影响）：清单强制（不可达/非对象→回退本地包，dev 逃生口 allowUnverifiedRemote 默认缺席）；validateRemoteManifest 形状门（时间戳 version+indexSha256+非空 files 表）+防回滚（低于内置包版本拒绝，相等放行，有意回滚须新时间戳重发）；verifyManifestFiles 空表改抛错；多公钥钉扎 updatePublicKeyPems（轮换重叠）+旧单键兼容；判定矩阵——无键+已签名放行警告（拒绝零收益且云端一签名自伤中间版）、有键+坏签名过渡期也拒、有键+无签名放行警告、require 无键 fail closed；高水位 lastVerifiedVersion 只在验签通过时推进并持久化 shell-prefs（防未签名时代投毒远期版本 DoS）。发布 bat 接线签名（DANGO_SIGNING_KEY_PEM/KEY_FILE 有则签、PUBLIC_KEY_FILE 有则验、require=true 无密钥中止、未签名须显式确认或 DANGO_ALLOW_UNSIGNED=1）。README 签名节重写分阶段状态+不可换序的接入三步（先钉公钥重打包→发布签名核实→翻 require 重打包）+TOCTOU 残留明示。
- 量化披露现状（Morty 对账备料核实）：气泡只写打字+音量、无光标、单版文案、引擎硬编码中文（en 用户看中文）、音量键首触不拉披露、安静只抑制反应原生钩子照跑、隐藏托盘钩子照跑（事件丢弃）、启动时壳默认开钩子抢在渲染层同步 opt-out 之前、设置标签在不可用/暂停时仍显「开」、音量标签在全局关时显「开」、README 隐私节无输入感知、privacy.html 引旧气泡且称安静仅抑制反应。
- 披露修复：first-run 双版文案（有输入版「你刚才看到它动，就是这个原因」/90 秒兜底版无此锚，设置重看用兜底版）三感知齐全（光标/打字点击滚轮节奏/音量键只观察不拦截，含 Gemini 指出的点击滚轮不藏在「打字」里），zh/en，de 经词典译气泡；引擎走 first60Text 本地化、音量首触拉披露（仅可反应时）、钩子不可用改失败文案且不置 disclosed 标记、关开关取消待发气泡、安静/隐藏顺延降级兜底版。壳单一 reconciler：原生钩子仅 desired&&可见&&!安静&&渲染层活&&非锁屏/睡眠时运行（hide/show、cursor-poll-state 安静、did-start-navigation/render-process-gone/unresponsive/responsive、powerMonitor suspend/lock/resume/unlock 全接线，唤醒 fresh start 兼修静默 unhook）；desired+quiet 镜像 shell-prefs，opt-out/安静跨重启从进程启动即生效；状态上报 running/suspended 原因，设置标签实时显「暂停/不可用」，音量标签随钩子状态诚实化；安静文案只承诺打字/音量感知停（光标轮询为穿透判定保留、隐藏时本就停）。README 隐私节补输入感知条目；privacy.html 三语更新气泡引用+光标轮询+钩子真停。词典 343→346（暂停标签×2+气泡双版净增，旧键替换），计数锁同步。
- Gemini agy neon-high 复核（160s，去标识化只评审）：采纳判定矩阵、高水位防回滚（限验签推进防投毒）、启动竞态 shell-prefs 镜像、单一 reconciler、powerMonitor 停/唤醒重启、文案补点击滚轮、不可用门控披露、关开关取消气泡、未签名发布显式确认。驳回/延期：TOCTOU 已验证字节本地缓存重构（判断正确但属公开分发前大改，本轮改清单会断热更新路径，README 明示残留并列为下一候选）、渲染层轮询绕过预检（核码：Electron reload 走壳 loadPetUI 预检，location.reload 仅网页版）、origin-split 偏好重置（桌面存档走 IPC 文件与 origin 无关）、canonical 信封重构（载荷覆盖更新字段+黄金向量锁死）、不可变版本路径（Workers 部署管线不在本轮）、披露前感知窗（R61 Lance 拍板默认开+事后告知，不重开）。
- 测试 540/540（535+ r83 五测：形状门/防回滚、签名矩阵全格+轮换+篡改、壳接线+分阶段配置未翻+bat 门禁、钩子生命周期接线+50 次启停幂等、披露双版三感知+引擎/设置/privacy 接线；r50/r55/r58/r61 断言随新文案更新）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。
- 残留：签名翻开关等 Lance 密钥保管决定+云端签名核实（顺序见 README）；TOCTOU 已验证字节缓存为公开分发前 P0；Windows 实机验安静/隐藏/锁屏钩子真停与重启、uiohook 反复启停稳定性、披露气泡时机；下一项候选 idle CPU/isInteractivePoint（低值）或 §3.1 墨线+背光（需实机裁决）或 TOCTOU 缓存设计。

## R84（2026-12-28 3h 迭代第13轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）idle CPU 真降档 + isInteractivePoint rect 缓存 + perf 预算门禁（D 审计残留）
- 量化现状：帧档 active0/slow33/calm66（定义未用）/idle100/nap200；团子 idle 10fps、nap 5fps，但骨骼猫 `(isBoneChar && state!=='nap')` 把纯 idle（呼吸 0.42Hz/尾摆 0.21Hz）钉死 slow 30fps 常驻——全屏透明窗每帧脏区约 628×458（sz160，1080p 的 13.9%）损伤合成，idle 猫约 8.6M px/s（DPR1）。调度 setTimeout(interval)+rAF 等待使实际周期再 overshoot 至多一个 vsync（66 档实际约 74ms）。光标静止零 IPC（shouldSendCursor ≥1px 去重、主进程轮询 16/100/250/500ms 分档），移动时 ≤62.5 IPC/s，每次 isInteractivePoint 分配 8 节点数组+5×getElementById+可见节点逐个 getBoundingClientRect（通常 pill 1 个、面板/菜单开 2–3 个），布局被面板文本/say()/主题弄脏时即强制同步布局；setIgnoreMouse IPC 已去重+1.5s 心跳，但壳层心跳同值仍无条件打 OS setIgnoreMouseEvents。perf-audit 此前只门禁 3 个纯 tick（20–200× 余量）+160MB/100k 堆预算（实测约 0），载荷 370KB gzip/解析 7.8ms/帧档/轮询/脏区全未门禁，骨骼 tick 未测（实测 idle update 0.0166ms）。
- 方案：帧档决策抽为 perf-budget 纯函数 decideFrameIntervalMs（引擎只做快照），骨骼纯 idle 降 calm 66ms（15fps，idle 帧数与合成损伤减半），眨眼/耳簧/凝视未定经 bone-cat microMotionActive 升回 slow（0.26s 眨眼在 calm 只有 4 采样、耳簧约 3.8Hz 混叠），walk/blink/squash/慢粒子 slow 不变，反应唤醒与手势全帧率不变，穿透判定与反应及时性不动；调度减 8ms vsync slack 使实际周期对准档位。rect 缓存 createInteractiveRectCache（perf-budget）：节点引用+rect 缓存，失效=任一节点/<html> 属性 MutationObserver（无 subtree，面板内容 churn 不税 idle）+ResizeObserver 尺寸变化+宿主 window resize/字体 loadingdone，全失效覆盖兄弟横幅移位；无观察器自动退回逐次实读旧行为；pet/食物数学逐次不缓存、4px pad 不变；pill :active 位移 2px 无属性变更、由 pad 吸收（明示）。审计中抓到真 bug：节点表含 null（横幅未建）时初版每调用判 stale 清缓存，改 null 仅失效后重查，测试锁定 60 次光标移动只读 1 次 rect。壳层同值心跳跳过 OS 调用（watchdog 重arm 保留，壳强制翻转 changed=true 照常同步）。
- perf 预算机器可验证：IDLE_FRAME_CEILING_MS（骨骼 idle≤66/团子≤100/nap≤200/walk≤33）帧档矩阵、CURSOR_POLL_FLOOR_MS 与 cursor-follow CONFIG 双向锁+静止去重断言、载荷上限（raw 1400KB/gzip 440KB 确定性硬门禁、解析中位数 50ms 约 6× 余量）、脏区跨度常量 DIRTY_SPAN 单一真源+占比上限 0.16（实测 0.139，边距不收紧防透明桌面鬼影）、骨骼 idle tick 预算 0.2ms（min-of-batches 实测 0.0165ms）、堆预算 16→4MB/10k 且仅 --expose-gc 时绑定（无强制 GC 读数是未回收垃圾，门禁必假阳性）。
- Gemini agy neon-high 复核（121s，去标识化只评审）：采纳微动升档（眨眼/耳簧/凝视）、vsync slack、MutationObserver 砍 subtree 改属性+ResizeObserver 混合失效、砍 getAnimations（62.5Hz 分配数组+主题过渡误伤）、确定性门禁硬/计时门禁宽余量/堆门禁 gc 条件、脏区不收紧只设上限、心跳 OS 调用去重。驳回并核码证伪三条前提：rAF 热自旋不存在（scheduleNextFrame 早已 setTimeout 停车）、气泡 left/top 不存在（已 translate3d）、DPR 无上限不存在（effectiveDpr cap maxDpr3+24MP 背板）；pill 圆点 blink 动画仅番茄巡逻/可领取时 active、非 idle 常驻且 reduced-motion 已关，列残留待 Windows DevTools 验合成帧，不改视觉。
- 测试 549/549（540+ r84 九测：帧档矩阵静止/微动/全速三组、microMotionActive 真猫凝视升降、rect 缓存读一次/命中/pad/hidden、三路失效+移位、断连重解析/无观察器退回/零尺寸、预算交叉锁、引擎/壳/审计接线；r56/r10/r79/r48 源断言随决策抽离更新）、smoke 20/20、anim 28/28、perf OK（idle contract 行全绿）、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。MODULES 同步。未打包、未 push。
- 残留：Windows 实机验骨骼 idle 15fps 呼吸/尾摆观感与眨眼升档无顿挫、rect 缓存下 pill/面板/菜单/横幅点击穿透（尤其菜单定位与主题切换瞬间）、番茄圆点动画合成帧（DevTools）、DPR3 背板内存；下一项候选 §3.1 墨线 1.6%→0.6%+背光（需实机裁决）或 TOCTOU 已验证字节缓存设计。

## R85（2026-12-28 3h 迭代第14轮，Lance 放行「明知风险，放行继续3小时迭代第8轮及打包」，未打包未 push）热更新 TOCTOU：已验证字节内存服务（R83 残留 P0）
- 量化竞态面：旧流程预检+清单+57 文件逐个 fetch 验 SHA-256（1.36MB）后字节全丢弃，loadURL 二次拉取 index+52 子资源（1.33MB）执行——验的字节≠跑的字节，窗口从首个校验 fetch 到最后一个子资源落定（秒级、无上界），同源被控/部署中途切换/同 ?v= HTTP 缓存陈旧都可让执行字节偏离校验字节；4 个 demo 页校验了从不执行。现有缓存/离线回退：无已验证缓存，离线/失败一律内置本地包。附带放大面：256 文件×4MiB 单文件帽=1GiB 理论上限。
- 方案（等价消除 TOCTOU，非落盘）：verifyManifestFiles 保留已验证字节 Map+整包 16MiB 封顶（解压后字节计，约现包 12 倍）；清单改先行 fetch，files['index.html'] 哈希须与 indexSha256 绑定一致（防检查与执行两张 index），标记检查改在已验证 index 字节上做；字节经特权标准协议 dango-bundle://bundle/<版本>/… 从主进程内存服务（hot-update-bundle.js，精确键服务其余 404、版本进 URL 保留最近两版防换页混版、入口页精确信任、nosniff/no-store），loadURL 只载包入口。任一失败回退内置本地包，永不二次未验证加载；离线不加载旧远程包（内存包随进程消亡，落盘持久化留待签名+离线策略轮）。dev 逃生口 allowUnverifiedRemote 追加 !app.isPackaged 门（打包版恒惰性）。未签名清单路径不变（哈希校验照常，签名分阶段未动）。
- 离源连带修复：渲染层 30 分钟轮询原靠 https 协议+相对 version.json，改壳 IPC getRemoteVersionInfo 探活（可信发送者、256KB 帽、60s 缓存+在途去重、只读不推进防回滚高水位），旧壳/网页版相对 fetch 不变；本地回退模式下轮询亦活（云端恢复可自愈，自动重载仍受既有安全门+防循环闩）；bootstrap 失败回退改读壳 mode（旧壳无 mode 时 https 兜底）；shellInfo mode 对包入口判 remote；失败包即刻移出信任/服务，bootstrap 回退清全部包。发布顺序：新网页先于新壳 EXE 到云端，否则新壳+旧网页一会话轮询/bootstrap 回退不工作（手动检查走壳不受影响）。
- Gemini agy neon-high 复核（122s，去标识化只评审）：其核心建议采纳——否决落盘 file:// 缓存（离线持久化本轮不用，落盘只进口 Windows 路径/AV 锁/prune/符号链接危害且 userData 可写留全程 FS 竞态），改内存 protocol.handle 零残留 TOCTOU；采纳整包帽按解压字节、dev 门打包惰性、探活 IPC 硬化（超时/帽/去重/字段消毒/不推进高水位）、发布顺序。驳回/纠正其前提：CSP 在 index meta 内非响应头（QA 实证包内生效）、清单 files 本就含 index.html（无部署阻断）、version 已有时间戳正则门、单实例锁已在、Electron 存档主存走 IPC 文件（localStorage 镜像仅网页版，origin 切换不丢档）；签名载荷规范化为既有黄金向量锁定不重开；CSP 响应头不叠加（meta 为真源防漂移）。
- QA：Electron+Xvfb 真 bundle 经协议加载（真实 preload+IPC 桩）：启动无横幅、引擎/工具箱就绪、shellInfo mode=remote、探活 IPC 通、存档 IPC 落盘、localStorage/sessionStorage 可用、meta CSP 拦内联脚本、未登记路径与 version.json 均 404。
- 测试 558/558（549+ r85 九测：存储版本隔离/保留两版/精确信任、坏版本与无 index 拒绝、协议精确字节/?v·?retry 同址/404 矩阵/405、index 绑定、整包帽、壳接线顺序与无二次加载、探活 IPC 锁、轮询三态（壳探活/旧壳 https/本地离线）、bootstrap mode 门；r32 行数帽 340→380、r83 dev 门断言、update-mode loadURL 入口随决策更新）、smoke 20/20、anim 28/28、perf OK、manifest 57 文件重生成 --check OK（戳 20261228-154500 未动）。MODULES/README 同步。未打包、未 push。
- 残留：Windows 实机验打包 EXE 内协议注册/加载、托盘重载与检查更新全程、旧壳+新网页与新壳+旧网页各一会话；签名翻开关仍等 Lance 密钥保管（公开分发前最后一道）；离线已验证包持久化（落盘+重验+签名策略）为后续候选；下一项候选 §3.1 墨线+背光（需实机裁决）或离线包持久化设计。

## R86 收尾打包 bk 版（2026-12-28，Lance 放行「明知风险，放行 R86 收尾打包 bk 版」，基线 bj）
- changelog 双处同步 R72–R85：release-info.js 与 docs/changelog.html 同加 3 条分组条目（动作与视觉/转身打字存档指针伙伴/信任与性能，中英双语，smoke 逐条校验双处一致），条数锁 32→35（r26）。
- 版本戳 bump 20261228-154500→20261228-172000（index meta+?v= 全量、version.json note/updatedAt），manifest 57 文件重生成 --check OK。
- 检查：全量 558/558、smoke 20/20、anim 28/28、perf OK。bk zip+patch bj→bk+解压自检见交付记录。未 push。
- 残留：Windows 实机清单见 3h 迭代记录收尾；签名翻 require 等 Lance 密钥保管决定（云端签名后按 README 三步顺序）。
