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
