# DangoPet 全局审核报告

日期：2026-12-26
对象：`~/workspace/gemini-sandbox/dango-pet-fix/` 工作副本（P0/P1/P2 修复 + 通宵 8 轮 + 灵动动作四批之后）
方式：三路并行只读深审（安全 / 正确性与回归 / 架构·发布·UX）+ PM 逐条核实关键发现（死锁已 node 实证复现）。只审核未施工，未改代码，未 push 未发布。
测试：`node --test tests/*.test.js` **34/34 通过**；全部 JS `node --check` 通过。下列问题均不在现有测试覆盖内。

## 结论先行

动作系统本身质量不错（导演 UMD 可测、pose 量化、危险功能默认关、旧壳守卫），渲染层注入/毒化面已收拾干净。但**当前状态不能直接公开发布，更不能收费发布**：7 个 P0 阻断项，其中 2 个是信任根问题（授权无签名、热更新无签名），3 个是发布工程问题（未提交、通道未对齐、版本号停滞），1 个 IP 资产随包分发，1 个可实证的状态机死锁。

分级定义：P0 = 公开/收费发布前必须解决；P1 = 发布前应修；P2 = 可排期；观察 = 记录在案。

---

## P0 阻断项（7）

### P0-1 状态机死锁：二次 pointerDown 覆盖 gesture，drag 锁永久残留【需热更新】
- 证据：`web/engine/action-director.js:1877` `pointerDown()` 无条件置 `pending`，不结束既有 drag/lifted；`pet-engine.js:2889` mousedown 同样不查。
- PM 实证：node 驱动导演 `down→move(20,0)`（drag）→ 再次 `down→up` → 2 秒后 `gesture=idle` 但 `isSuppressed()=true` 永久，poke 被拒。lifted 版同理，`lift-body` 槽位永驻、全帧常开。
- 触发：拖拽/拎起中 mouseup 丢失（穿透窗拖出释放、pen+mouse 双设备）后用户再点一次——本应自愈的路径反而锁死；blur/右键/换角色的 cancel 也救不回。唯一恢复是再完整拖一次。
- 修法：`pointerDown` 入口若 `gesture!=='idle'` 先 `pointerCancel()`；补回归测试。

### P0-2 未提交 + 发布脚本只提交 web/【发布流程】
- 证据：`git status` 30 个文件 modified/untracked（含 main.js、preload.js、package.json、workflows、tests/、action-director.js）；`3_publish_update.bat:88` 只 `git add web/`；`build-exe.yml` 从仓库 checkout 构建。
- 影响：从 CI 打的 EXE 是旧壳（无音量键/多屏/安全修复）；本地改动有丢失风险。
- 修法：发版前全量提交打 tag，再 CI 构建。

### P0-3 热更新双通道未对齐【发布流程】
- 证据：`shell-config.json:3` 壳指向 `dango-pet.hongtaoyu94.workers.dev`；仓库只有 GitHub Pages 部署 workflow，无 wrangler 配置。
- 影响：push web/** 只更新 Pages，壳实际拉的 Workers 是否同步仓库内不可证。
- 修法：二选一为唯一通道，人工核实 Workers 部署来源并写进 README。改 remoteUrl 需重打包，修 Workers 部署不需。

### P0-4 版本号全面停滞【需重打包（壳版号）+ 热更新时间戳】
- 证据：`package.json:3` 与 `shell-config.json:2` 仍 1.0.1（壳已大改）；`web/version.json` 与 `web/index.html:6` meta 仍 `20261211-164000`。
- 影响：运行中客户端轮询比不出新版；新旧 EXE 同名 `DangoPet_v1.0.1.exe` 不可区分。
- 修法：壳升版（如 1.1.0）+ 发布时刷 web 时间戳，缺一不可。

### P0-5 Reborn IP 资产随包分发（未加载不豁免）【需重打包清包 / 远程删文件热更】
- 证据：`web/index.html:67` 注释 "Official Original Characters Only"，未引入 reborn 脚本；但 `web/characters/reborn/`（character.js + 520KB sheet.png）仍在 web/ 内，`package.json` `web/**/*` 全打包、Pages 全上传。
- 影响：商业分发即分发 IP 资产。Lance 已定 IP 形象自用保留——自用没问题，**发布包必须排除**。
- 修法：自用版与发布版分目录，或构建/部署排除 reborn（及 lilith 需同样确认权利状态）。

### P0-6 Pro 授权可三字段伪造（收费发布时阻断，免费 beta 可降 P1）【web + 服务端】
- 已修部分：只改 `isPro:true` 无效（无 token 启动清除，`license.js:228-231`），演示码已关（`license.js:16`）。
- 未闭合：`isValidToken` 只验长度 8–2048 无签名（`license.js:49-51`，注释自认 `:22`）；`isPro:true` + 任意 token + `verifiedAt` 在 14 天宽限内即授 Pro（`:218-220`）；静默复检仅明确 401/403 才撤销，断网/5xx 保留（`:148-183`）；`isPro()` 不查宽限期，长开不重启永不过期（`:245-256`）。
- 攻击：编辑 pet-data.json 三字段 + 屏蔽 license 域名，14 天到期改时间戳续命。
- 修法：Worker 签发 Ed25519/JWT（载荷含 deviceId/expiresAt），客户端内置公钥验签；无签名 token 不授 Pro。

### P0-7 热更新无签名，远程代码 = 全量桌面桥（公开发布时阻断）【需重打包】
- 证据：`shell-config.json` 无 `integritySha256`、`web/version.json` 无 `indexSha256`，`main.js:555-580` 两条哈希分支实际都不验；即使补 version.json 哈希也是同源自证；预检 fetch 与 loadURL 两次请求有 TOCTOU（`main.js:546,585`）；注释自认 `:531`。
- 影响：远程层共用 preload 桥，可读整库存档含 license token、整库覆写、注册媒体键、取消穿透（`preload.js:3-22`）；CSP 允许 `connect-src https:` 任意外发（`web/index.html:7`）；自动热更新默认开、30 分钟轮询（`pet-engine.js:23,242`）。Cloudflare 账号/发布链被攻破 = 向所有用户推任意代码。
- 修法：签名发布清单（Ed25519 公钥钉壳内，清单含逐文件 SHA-256，验签后加载）；做不到先关远程纯本地发布。过渡期 Cloudflare 强 2FA + 发布 token 最小权限。

---

## P1 发布前应修（13）

正确性：
1. **rAF 双链**：`loop()` 先 `rafId=null`（`pet-engine.js:2738`），update 内 `wakeLoopNow()` 排一帧，尾部 `scheduleNextFrame()` 再排一帧并覆盖句柄（`:2692-2705` 已核实无 cancel），孤儿链长期双倍 CPU。修：inLoop 标志或 schedule 前先 cancel。【热更】
2. **nap 5fps 失效**：zzz 每 1.35s 生成、寿命 1.8s（`:1832,1029`），粒子永不归零，而 `particles.length>0` 即全帧（`:2663`）→ 整个 nap 60fps。修：zzz 不计入全帧条件。【热更】
3. **hidden 残留**：隐藏时不 reset `thunderboltHolding` 与穿透 `pointerDown`（`:2718` 对比 blur 路径 `:3249`）→ 重新显示后自动扫射 / 窗口不穿透挡桌面。【热更】
4. **媒体键隐藏不注销**：`main.js:685` hide 只恢复穿透，注释承诺释放但没做；托盘隐藏后系统音量键被吞且无提示。修：hide/unresponsive 注销，show 按开关重注册。【重打包】
5. **角色包残余毒化**：JSON 包图片不解码校验（`registry.js:35,87-89` 只正则+长度）→ 解压炸弹毒化循环；`frameWidth*baseScale` 乘积不钳（1280×8×2=20480px）→ 巨型精灵吞桌面点击。修：与图片导入共用解码重编码管线 + 乘积钳制 ≤~400。【热更】

UX 一致性：
6. **安静勿扰管不住工具**：导演反应被抑制，但番茄 alarm+通知（`pomodoro.js:122,132`）、喝水通知（`water.js:75-131`）、todo 音效照响，与开关文案"不主动弹窗"矛盾。统一走 api 查 quiet。【热更】
7. **专注抑制不一致**：躲避/拍爪/发呆挡了 focus，看光标/注视/整点/音量/摸头没挡（`pet-engine.js:1525-1531,868,899`）。修：focus 升为导演 P0 锁。【热更】（此项与 Lance 待定取舍相关，见下）
8. **整点报时唤醒午睡**：chime 把 nap 直接切 idle（`:1083-1086`），与音量"睡中抑制"、工具事件 waking 过渡三种策略并存。统一唤醒策略。【热更】

发布就绪：
9. **未签名+无校验和+无 Release**：`signAndEditExecutable:false`（`package.json:28`），CI 只 upload-artifact。至少附 SHA256 发 Release，签名证书排期。【重打包】
10. **Electron 33 已老 + 壳无自动更新**：Chromium 漏洞只能靠用户手动下载。升 Electron + version.json 加 minShellVersion 校验。【重打包】
11. **CI 不跑测试**：build-exe 只 check main/preload，34 条测试不在门禁。加 test + 全 web check 为打包前置。【CI 配置】
12. **脚本缓存错位**：index 加 `?t=` 但 18 个子脚本无版本参数；bootstrap 只校验部分模块。部分部署时静默降级或晚崩。子资源版本串 + 全量校验。【热更】
13. **音量键开关失败不回滚**：注册失败/旧壳时开关仍显示"开"（`pet-engine.js:3762-3772`），部分注册也算成功。失败回滚并标注原因。【热更，壳已改需重打包生效】

## P2 可排期（归组）

- 架构债：god file 不降反升（pet-engine 4012、action-director 2369、sprite-renderer 2096）；18 个经典 script 手工排序；pet.state 与 director 状态双轨手工同步；REFACTOR-PLAN 基本未落地（正向进展是两个 UMD 模块+34 测试）；重复 clamp 三处、动效预设标签三份漂移；三套自主行为并行（microType+发呆池+随机走路）应收敛；renderer 单例未改。
- 导演仲裁反例（均实证）：工具反应非原子部分接受仍消费冷却；poke 不清 dodge locomotion；P2 stop 误标 coalesced 丢事件；gaze stop 期 re-near 丢弃；P0 抑制下 gesture 残留；pending 在 quiet 中冻结时序漂移。
- 手势/清理：mouseup 不查 button（中键释放触发 poke）；stop()/unmount 清理不完整；整点睡眠后补演迟到 chime；注视 mousemove wake 绕过降帧；热路径每帧分配多处；lightningBolts/impactRings 无 cap、floatTrail 超长触发全屏 clear。
- 安全收紧：CSP connect-src 收窄到 license 域名、壳层强制注入；IPC 存档写限流、权限 deny-all、下载管控、openExternal 仅 https；保留字 id 黑名单；自定义角色数上限；fetch 响应体上限。
- UX：台词无全局节流同秒互相覆盖；慢拖被判拎起、快速摸头可能触发躲避、面板打开时躲避无守卫；设置埋在换装 tab 底部、新动作未进玩法指南发现率低；空闲自动热更默认开且提示穿透安静，与默认不打扰取向不一致；打包无 icon 用默认 Electron 图标。

## 已核实闭合（不用再担心）

- 导航白名单前缀绕过：origin 精确相等 + file 路径全等（`main.js:294-313`），will-navigate/redirect/openHandler 全拦，contextIsolation+sandbox 在位。
- innerHTML 注入：12 处全为静态模板或清空，动态文本全 textContent，CSP script-src 'self' 兜底。
- 角色包先写后验：校验顺序已反转，白名单清洗、id 重生成、防冒充 Pro（残余见 P1-5）。
- 锚点清洗严格（`sprite-anchors.js:364-390`）；导演事件白名单；图片导入管线完整（MIME/大小/尺寸/重编码）；IPC sender+参数校验主体齐全；粒子上限 120 全路径生效；脏矩形仍在。

## 待 Lance 定的取舍

1. 专注模式是否抑制工具反应与看光标/注视（P1-7）——"不打扰"还是"不主动"。
2. 安静模式下番茄结束通知是否保留为例外（P1-6）。
3. 发布形态：先免费 beta（P0-6 降 P1）还是直接收费（签名授权必须先做）；热更新先关纯本地还是做签名清单（P0-7）。
4. IP 资产发布排除方式：分目录还是构建排除（P0-5，自用保留不受影响）。

## 发版顺序建议

修 P0-1 死锁 + P1 正确性四项 → 全量提交打 tag → 确认唯一热更新通道 → 升壳版号+刷 web 时间戳 → 排除 IP 资产出发布包 → CI 加测试门禁构建 → Windows 实机验收（见验收清单）→ 附 SHA256 发 Release。收费前补授权签名与更新签名。

---

## 修订（2026-12-26 修复后，Lance 批准「能修的先修」）

施工：工作副本内修复，未 commit、未 push、未公开发布。测试 **46/46 通过**（原 34 + 新增审核修复回归 12，含死锁先红后绿），全部改动 JS `node --check` 通过，workflow YAML 与发布清单 `--check` 通过。壳升版 **1.1.0**，web 时间戳 `20261226-123807`，Electron 33→45.8.2、electron-builder 26.18.0（Linux 启动+本地回退冒烟通过，Windows 未验）。

### P0 状态表
| 项 | 状态 | 说明 |
|---|---|---|
| P0-1 死锁 | ✅ 已修 | pointerDown 入口先 pointerCancel，drag/lifted/pending 三回归测试 |
| P0-2 发布脚本 | ✅ 已修 | 3_publish_update.bat 全量暂存+测试门禁+可选 tag；未替 Lance commit/push |
| P0-3 双通道 | ⚠️ 部分修 | 唯一通道定 Workers，Pages 降手动备用；Workers 部署来源无凭据未核实，README 有人工核实步骤 |
| P0-4 版本停滞 | ✅ 已修 | 壳 1.1.0 + web 时间戳 + 18 子脚本版本串一致 |
| P0-5 IP 随包 | ✅ 已修（待打包验 asar） | build.files 与部署排除 reborn/lilith，源码保留自用；莉莉丝改可选加载缺失回退 |
| P0-6 Pro 伪造 | ⚠️ 部分修，未闭合 | 宽限持续强制、复检收紧、Ed25519 验签骨架已接线默认关；服务端签发未接入，收费前仍阻断 |
| P0-7 热更新无签名 | ⚠️ 部分修，未闭合 | CSP 收窄、逐文件 SHA-256 清单字节校验+回退本地、签名骨架占位；同源清单非信任根、TOCTOU 未消除，公开前应做签名清单 |

### P1 状态：13/13 已修
rAF 双链、nap 5fps、hidden 残留、媒体键隐藏注销+失败回滚开关、角色包解码校验+显示乘积钳制、安静管工具通知（默认全抑制无番茄例外，待 Lance 确认）、专注抑制统一（完成庆祝与主动互动保留，待 Lance 确认）、整点睡中抑制不补演、CI 附 SHA256+测试门禁、Electron 升级+minShellVersion、子脚本版本串+bootstrap 全量校验。

### 发布判断更新
- **免费 beta / 本人实机验收：可进**（先过验收清单 ⛔ 项，尤其音量键、死锁恢复、nap CPU、Electron 45 透明窗）。
- **公开发布：仍差**热更新签名清单（或先关远程纯本地）、Workers 通道人工核实、打包验 asar 无 IP、全量提交打 tag v1.1.0。
- **收费发布：仍差**license 服务端 Ed25519 签发并翻 requireSignedToken；签名证书排期。
