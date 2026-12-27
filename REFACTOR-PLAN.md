# DangoPet 模块化重构计划（REFACTOR-PLAN）

> 状态：**R10 已执行第一刀**（2026-12-27，见 FIX-LOG R10 与 MODULES.md）：town-catalog / sprite-maps / pet-helpers / fx-sprites / perf-budget 五个纯模块逐字抽出，经典脚本+UMD 模式不变（未走 ES Modules/Stage 0 协议路线，热更新兼容优先）。原规划基于 2026-12-26 代码库现状编写，后续刀次按 MODULES.md 候选推进。
> 原则：渐进式拆分、保持热更新兼容、每阶段独立可运行可回滚、不引入重型框架，保留所有个人角色（不移除 IP 角色）。

---

## 1. 当前架构痛点与文件体量

当前渲染层为 `web/index.html` 中 15 个经典 `<script>` 手工排序挂载到全局命名空间 `window.PetApp`，无模块边界、无构建校验、无自动化测试，核心逻辑集中在 5 个超大文件：

| 文件 | 当前行数 | 职责混杂情况 |
|------|----------|--------------|
| `web/engine/pet-engine.js` | ~2,090 行 | 状态机 + 物理 + 粒子 + 食物 + 雷电 FX/音效 + 云端热更轮询/横幅 + 气泡/右键菜单 DOM + Electron 鼠标穿透 + 状态订阅 API |
| `web/engine/sprite-renderer.js` | ~1,580 行 | LRU 图像/边界缓存 + 轮廓/肤色扫描 + 染色画布 + 18 切片果冻变形 + 配件锚点/绘制 + 雷电光环 + 情绪叠层 + 单例程序物理 + 缩略图/调参器 |
| `web/tools/wardrobe.js` | ~934 行 | 角色列表/缩略图缓存 + 删除/撤销 + 好感条 + 雷电开关 + 配件开关 + 交互式对齐微调器 + 动效预设 + 缩放/偏好 + 授权表单 + 更新按钮 |
| `web/tools/importer.js` | ~756 行 | 拖拽/图片解码/白底抠图 + 精灵表网格解析 + 预览循环 + 角色包 JSON 导入导出 + 配额/落盘 |
| `main.js` | ~640 行 | 窗口创建/置顶/穿透 + 远程热更新加载/回退 + 安全校验/IPC + 磁盘原子存档 + 系统托盘 + 自启 |

附加结构债：
- **状态与订阅分散**：角色切换、配件变更、专注模式、宠物状态缺少统一 store，工具面板部分靠 `onShow` 全量重绘。
- **角色 schema 隐式约定**：配件体系（通用 4 件 vs cowboy-panda 专属 3 件）、动作预设标签、台词字段分散在 `registry.js` / `wardrobe.js` / `importer.js` / `sprite-renderer.js` 四处。
- **renderer 单例状态**：`animState` 与共享 `offCanvas` 为模块级单例，无法同时渲染多只宠物且切换角色时需手工清零。
- **无自动化测试**：核心逻辑与 DOM/Electron 强耦合，缺少回归保护。

---

## 2. 目标架构（原生 ES Modules，零打包器起步）

Electron (Chromium) 与现代浏览器均原生支持 `<script type="module">`，无需先引入 Webpack/Vite 即可完成模块化拆分；且与现有 `web/` 静态目录直接部署（Workers / GitHub Pages）完全兼容。

> 兼容约束：Electron 本地回退目前走 `file://`（`loadFile`）时，浏览器对 `file://` 下的 ES Modules 有 CORS 限制。因此 **Stage 0 必须先解决本地加载协议**（方案见 §3 Stage 0）。

### 2.1 目标目录结构

```text
main/
  index.js                 # Electron 入口、单实例锁、app lifecycle
  window.js                # 透明置顶窗、bounds、remote/local 加载与超时回退
  security.js              # URL origin 白名单、redirect 拦截、senderFrame 校验
  ipc.js                   # IPC handler 注册与 payload 校验
  storage-fs.js            # pet-data.json 原子写、损坏备份、同步/异步保存
  tray.js                  # 系统托盘菜单与开机自启（含 PORTABLE 路径）

web/
  index.html               # 仅保留单个 <script type="module" src="./app.js">
  app.js                   # 启动编排、错误横幅、面板拖拽、Electron 桥接
  core/
    store.js               # 统一响应式状态容器（state + subscribe + persist）
    storage.js             # 持久化适配器（Electron IPC / localStorage + flush）
    audio.js               # WebAudio 上下文管理、自动挂起、音效调度
    license.js             # Pro 授权状态机与网络复检
    updater.js             # version.json 轮询、版本比较、横幅与空闲自动刷新
    constants.js           # 单一事实源：状态枚举、动作预设、通用配件表、限制常量
  pet/
    engine.js              # 主循环（自适应 FPS + visibility 暂停）与公共 API 门面
    state-machine.js       # 显式状态枚举与合法转移表（idle/walk/nap/drag/eat/...）
    physics.js             # 位置、重力、拖拽速度衰减、边界碰撞、食物队列
    particles.js           # 粒子池、像素道具绘制、缓存径向贴图
    thunderbolt.js         # 十万伏特瞄准模式、闪电折线/冲击波、电击音效
    ui-overlay.js          # 气泡 transform 定位、右键菜单 DOM 构建与定位
    passthrough.js         # Electron 鼠标穿透命中与事件同步
  renderer/
    index.js               # drawCharacter / getHitBounds / 入口编排
    cache.js               # LRU 图像缓存、内容边界缓存、染色缓存
    scanner.js             # 透明轮廓与肤色人脸聚类扫描
    slicer.js              # 18 切片果冻软体变形绘制
    procedural.js          # 可实例化 Animator（取代模块级 animState 单例）
    accessories.js         # 配件锚点计算与像素绘制
    overlays.js            # 情绪叠层与电击光环
    preview.js             # 缩略图与对齐调参器预览/坐标反算
  characters/
    schema.js              # 角色定义校验与清洗（sanitizeCustomChar + 统一默认值）
    registry.js            # 内置/自定义角色注册表
    cowboy-panda.js
    pixel-cat/character.js
    lilith/character.js
    reborn/character.js    # 个人使用角色保留，不删除
  tools/
    registry.js            # 插件生命周期（mount/unmount/onShow/onHide）
    pomodoro.js
    water.js
    todo.js
    wardrobe/
      index.js             # 换装面板组装与订阅
      char-list.js         # 角色卡片增量渲染、LRU 缩略图、删除撤销
      accessory-tuner.js   # 配件开关与画布/滑块对齐微调器
      settings-panel.js    # 缩放、偏好、授权与热更控件
    importer/
      index.js             # 导入向导 UI 与预览循环
      image-ops.js         # 尺寸限制、去白底、缩放、精灵表识别
      pack-io.js           # 角色包 JSON 校验、导入与导出

tests/
  unit/                    # Node 原生 node:test 单元测试（无外部依赖）
    state-machine.test.js
    schema.test.js
    updater.test.js
    todo-normalize.test.js
    storage.test.js
```

---

## 3. 分阶段迁移路线（每步独立可交付、可回滚）

### Stage 0：本地协议与测试底座（前提条件）
1. **Electron 本地静态协议**：在 `main.js` 注册只读自定义协议（如 `app://local/`，借助 `protocol.handle` + 路径穿越校验限定在 `web/` 内），替代 `loadFile` 的 `file://`；这样本地离线回退与远程 HTTPS 一样原生支持 ES Modules 与严格 CSP，且无 `file://` CORS 问题。
2. **引入 Node 原生测试命令**：在 `package.json` 添加 `"test": "node --test tests/unit/*.test.js"`，先覆盖纯函数逻辑（`sanitizeCustomChar`、`isNewerVersion`、`todo` 规范化、`pomodoro` 时长 clamp）。
3. **验证标准**：`npm test` 全绿；Electron 离线模式与远程模式均正常启动。

### Stage 1：抽离零依赖常量与核心基础层（`web/core/` + `web/characters/schema.js`）
1. 建立 `web/core/constants.js`：统一 `PET_STATES` 枚举、`MOTION_PRESETS`（修复「高频小碎步」vs「高频碎步」漂移）、`UNIVERSAL_ACCESSORIES`。
2. 将 `storage.js`、`audio.js`、`license.js` 转为 ES Module 导出（过渡期保留 `window.PetApp.*` 兼容赋值，避免一次性大改）。
3. 将 `sanitizeCustomChar` 与角色默认结构提取至 `web/characters/schema.js`。
4. **验证标准**：现有工具与引擎无需大改即可运行；schema 单测覆盖坏 JSON、越界数值、非法 URL。

### Stage 2：拆分 `pet-engine.js`（最大收益阶段）
按耦合度从低到高逐块剥离，每次抽离一个模块即提交一次：
1. `web/core/updater.js`：热更新轮询、版本比较、横幅 DOM、安全自动刷新判定。
2. `web/pet/particles.js`：粒子更新/绘制、食物道具绘制、缓存径向贴图。
3. `web/pet/thunderbolt.js`：十万伏特状态、折线生成、冲击波渲染、电击音效（调用 `audio.withContext`）。
4. `web/pet/ui-overlay.js`：气泡 `transform` 定位 + 右键菜单构建与边界防溢出定位。
5. `web/pet/passthrough.js`：Electron 鼠标穿透命中检测与指针/失焦同步。
6. `web/pet/state-machine.js` + `web/pet/physics.js`：显式状态转移表（含食物优先级、专注/安静约束）与运动物理，完全脱离 DOM，可直接单元测试。
7. `web/pet/engine.js`：缩减至 ~250 行，仅负责主循环（自适应 60/10/5 fps + visibility 暂停）、组合子模块并暴露 `api`。

### Stage 3：拆分 `sprite-renderer.js`
1. `web/renderer/cache.js` + `web/renderer/scanner.js`：LRU 缓存管理与轮廓/肤色扫描独立成纯模块。
2. `web/renderer/slicer.js` + `web/renderer/accessories.js` + `web/renderer/overlays.js`：绘制职责分离，消除配件 ID 在多处硬编码。
3. `web/renderer/procedural.js`：将模块级 `animState` 改为 `createProceduralAnimator()` 实例（按宠物实例持有），消除全局单例状态残留。
4. `web/renderer/preview.js`：缩略图与对齐调参器渲染/反算独立，方便 `wardrobe` 按需调用。

### Stage 4：拆分 `wardrobe.js`、`importer.js` 与统一 `store.js`
1. 引入轻量 `web/core/store.js`（约 80 行：`get` / `set` / `subscribe(key, fn)`，内部 `slice()` + `try/catch` 隔离），覆盖 `characterId`、`scale`、`accessories`、`accessoryAdjust`、`focusMode`、`quietMode`、`showShadow`、`autoHotUpdate`、`affection`。
2. 拆 `wardrobe.js` 为 `char-list.js`、`accessory-tuner.js`、`settings-panel.js`、`index.js`；用 `store.subscribe` 替代分散的 6 套 `on*Changed` 回调。
3. 拆 `importer.js` 为 `image-ops.js`、`pack-io.js`、`index.js`，清理预览 rAF 与导入状态耦合。
4. 移除过渡期 `window.PetApp` 全局挂载，`web/index.html` 收敛为单个 `<script type="module" src="./app.js">`。

### Stage 5：拆分 Electron 壳 `main.js`（需配合一次重打包）
1. 按职责拆出 `main/security.js`、`main/storage-fs.js`、`main/window.js`、`main/ipc.js`、`main/tray.js`、`main/index.js`（Electron 主进程原生支持 CommonJS `require` 或 ESM）。
2. 为 `main/security.js` 与 `main/storage-fs.js` 补单元测试（URL 白名单绕过用例、损坏 JSON 自动备份用例）。

---

## 4. 关键风险与约束

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| 热更新新旧壳兼容 | 老版本 EXE 若仍通过 `file://` 加载本地回退，而远端切到 ES Modules | 远端 HTTPS 原生支持 ES Modules；本地回退在 Stage 0 切 `app://` 协议并随下一次 EXE 打包生效。在旧壳淘汰前，如需兼容旧壳本地回退，可保留一份 esbuild 单文件构建产物或要求同步升级壳版本 |
| 拆分引入循环依赖 | `engine` ↔ `thunderbolt` ↔ `particles` 互相引用 | 严格单向依赖：`core/*` ← `renderer/*` & `characters/*` ← `pet/*` ← `tools/*` ← `app.js`；子模块间通过回调/store 通信，禁止反向 import |
| 性能回退 | 抽象层增加每帧临时对象分配 | 保留 Phase 3 已建立的缓存与零分配热路径（缓存贴图、复用 `drawCharOpts`、自适应 10fps/5fps、气泡 `transform`） |
| 个人角色误删 | 清理过程中误伤个人使用的 IP 角色 | `characters/reborn/`、皮卡丘名称检测与十万伏特技能均明确保留，迁移时仅改模块导入方式不删内容 |

---

## 5. 完成定义（DoD）

- 单文件行数上限：核心模块 ≤ 350 行，工具模块 ≤ 300 行。
- `web/index.html` 仅保留 1 个模块入口脚本，无手工排序 `<script>` 列表。
- 无模块级可变单例状态污染多角色切换。
- `npm test` 覆盖状态机、角色 schema 清洗、热更版本比较、存储恢复、Todo/Pomodoro 边界；CI 在打包前执行 `npm test` 与语法检查。
