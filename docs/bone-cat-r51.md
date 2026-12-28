# R51 路线 B：橘猫骨骼路线 — 选型与原型

Lance 原话：「橘猫形象走绝对cat cursor骨骼路线，进行完美复刻」
复刻 = 技术路线与灵动水准（分层部件 + 关节 + 状态机 + 次级弹簧运动），
不复制 Cat Cursor 的角色形象/IP。橘猫保持自有形象：橘色虎斑 + 奶油肚皮/爪子，
西部小镇元素保留为青色领巾 + 警长星徽章。

## 1. 骨骼运行时选型

| 维度 | 自研轻量骨骼（本原型） | Rive | Spine |
|---|---|---|---|
| 体积 | `bone-cat.js` 26.5KB 源码 / gzip 8.8KB，零依赖 | Web WASM 运行时 brotli 222KB（canvas-lite）–648KB（webgl2），另加 .riv 资产 | 运行时 JS 约百 KB 级 + 骨骼 JSON/图集 |
| 授权费用 | 0，自有代码 | 运行时 MIT 免费；编辑器订阅制，免费版导出带 splash，干净导出需付费席位（约 $9/席/月起） | 运行时使用权绑编辑器授权：Professional 约 $379 一次性（2026-12 查，标价 $449），每人一证；营收 ≥$500k 需 Enterprise 年费 |
| 热更新兼容 | 与现有 web/engine 模块完全同路：一个 JS 文件进 manifest 即可热更，CSP `script-src 'self'` 无碍 | WASM + .riv 是二进制资产，热更新要处理 wasm 加载/CSP（需 `wasm-unsafe-eval` 一类放宽）、版本与缓存失效，壳层 CSP 要改 | JSON+图集可热更，但每次改动作都要回编辑器导出，资产与运行时版本需对齐 |
| 学习/维护 | 动作 = 代码里的目标姿势函数，与 secondary-motion/pseudo-rig 同一弹簧语言，现有测试体系（node --test）直接覆盖；改一帧不用开编辑器 | 要学编辑器 + 状态机图 + data binding；资产是二进制，git diff/代码审查/单测都进不去 | 要学编辑器（网格/IK/权重）；导出物同理不可审查；授权合规要长期记账 |
| 能力天花板 | FK 关节 + 程序化姿势 + 弹簧；无网格变形（mesh warp）、无 IK、无时间轴关键帧编辑。正面视角一只猫足够，复杂转身/透视动作会露馅 | 网格、骨骼、状态机、混合全有，设计师驱动时上限最高 | 游戏级：网格、IK、物理、皮肤，动画师驱动时上限最高 |

**推荐：自研轻量骨骼。** 理由要实：我们只有一只猫、约 21 根骨头、动作词表
已经由 R49 input-events 定死（打字拍爪/滚轮歪头/睡觉蜷缩），且没有专职动画师——
Rive/Spine 的上限（网格变形、时间轴编辑）用不上，代价（222–648KB WASM + CSP
改动，或 $379 授权 + 合规记账 + 二进制资产不可测）却要全付。自研版 8.8KB gzip、
零授权、热更新零改造、动作可单测，且弹簧参数与现有 secondary-motion 同族，
灵动感靠的是次级运动调校而不是运行时品牌。若将来要做多角色、转身透视、
或请动画师出关键帧，再评估 Rive（运行时 MIT，退出成本最低）。

## 2. 分层部件与骨骼层级

设计空间 200×200，原点在地面中心，+y 向下，正面视角。部件全部代码矢量形状
（椭圆/胶囊/贝塞尔），零图片素材。枢轴 = 关节在父骨骼空间的静息位置。

```
root (0,0)
└─ hips (0,-46) ── torso (0,-10) ── head (0,-40)
│                    │                ├─ earL (-25,-27) / earR (25,-27)
│                    │                ├─ eyeL (-14,-3)  / eyeR (14,-3)
│                    │                └─ mouth (0,11)
│                    ├─ armL (-27,-20) ─ foreL (0,22)
│                    └─ armR ( 27,-20) ─ foreR (0,22)
├─ legL (-16,10) ─ shinL (0,20)
├─ legR ( 16,10) ─ shinR (0,20)
└─ tail1 (26,6) ─ tail2 (17,-5) ─ tail3 (15,-8) ─ tail4 (12,-10)
```

绘制顺序（画家算法）：影子 → 尾巴（蜷睡时改到身前绕腹）→ 后腿 → 身体
（梨形椭圆+奶油肚皮+虎斑纹，squash 挤压）→ 领巾 → 前臂 → 双耳 → 头
（脸颊毛+额纹）→ 脸（眼/眉/鼻/ω 嘴/胡须/腮红）→ 星徽章。

## 3. 状态机与叠加层

状态：`idle / walk / tap-left / tap-right / head-tilt / sleep-curl`。
每帧状态只写**目标姿势参数**，参数以指数平滑追赶（头/耳快、身体慢、
curl 最慢约 1.2s 入睡），所有过渡自动交叉淡化，无硬切。
一次性动作（tap 0.30s、tilt 0.95s）结束回之前的 locomotion 状态
（走路中拍爪回走路，不回 idle）；sleep-curl 持续到 wake，期间拒绝 tap/tilt/walk。

叠加层（在状态姿势之上，不进状态）：

- 呼吸：0.42Hz，睡时降到 0.26Hz 且加深；驱动身体起伏+squash+耳微动
- 眨眼：随机间隔 1.8–5s，闭 0.09/停 0.04/开 0.13s；睡时眼闭
- 视线跟随光标：瞳孔先行、头跟随（gaze 平滑，clamp ±1）
- 尾巴弹簧链：4 节 ω=16/12/9/7、ζ=0.42，逐节滞后形成波浪 follow-through
- 耳抖：双耳独立弹簧（右耳 ω×0.82 更懒），自主随机 twitch + 动作冲击

R49 动作词表对齐（`cat.react(id)`）：`type-tap/fast/frantic` → 左右交替拍爪
（节奏即频率），`paw-left/right` → 对应爪，`wheel-down/up` → 歪头（方向相反），
`volume-meow` → 张嘴喵。键盘只计数不读键位，沿用 R49 隐私契约。

## 4. 接入方式（并行可选，默认关）

- `web/engine/bone-cat.js`：UMD 纯核心（无 DOM），`PetApp.boneCat`；
  未加入 `web/index.html`，默认应用零影响，pixel-cat 不动。
- `web/demo-bone-cat.html`：独立演示页（打字/滚轮/点击/视线全接通，
  `?state=&advance=&freeze=1` 定格参数供截图 QA）。
- `characterDef()` 提供 `type:'bone', hidden:true` 的角色定义工厂；
  未直接注册进 registry —— registry 会预加载精灵图、pet-engine 只会画
  spritesheet，骨骼角色需要渲染分支（见残留）。

## 5. 成本与天花板（诚实版）

- 性能：每帧约 21 根骨头 FK + 6 个弹簧 + 约 60 个矢量形状，桌面端可忽略；
  静息弹簧精确 snap 到 0，不产生无谓重绘需求（重绘调度仍归宿主）。
- 美术天花板：代码矢量形状的精致度上限低于手绘精灵图——当前是干净的
  扁平卡通，和像素橘猫是两种味道，Lance 眼验决定去留。正面视角下
  walk 是原地踏步+摆臂（桌面宠物横向移动时靠宿主平移），没有侧面转身。
- sleep-curl 是正面侧躺蜷缩读法，不是真正的团成一圈；尾巴绕腹已做。
- 没有网格变形：头转大角度时脸是刚性跟随，靠幅度克制（tilt 0.42rad）掩盖。

## 6. 残留（接主线前要做的）

1. pet-engine 渲染分支：`type:'bone'` 时走 bone-cat draw + update，
   并把 action-director/behavior 的动作 id 映射到 `react()`/状态；
   角色选择 UI 加「骨骼版」开关（默认关）。
2. 宿主接线：cursor-follow 的光标位置 → `setGaze`；input-events bus →
   `react`；nap 状态 → `sleep()/wake()`；reduced-motion 偏好传入构造器。
3. manifest/version 由主协调者统一打包时把 bone-cat.js + demo 页纳入
   （本轮未动 version.json/manifest）。
4. Lance Windows 眼验：灵动水准、美术味道、walk 读法是否过关。
