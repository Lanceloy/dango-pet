# 本地电报站接入（Status Hook）

把桌宠变成桌面工作状态指示器：Agent 或构建脚本向本机 `127.0.0.1` 推送状态短讯，宠物通过戴帽、举牌、冒气泡反馈；全程不抢窗口焦点、不弹系统通知。

---

## 1. 30 秒开启与自动发现

1. 打开桌宠右上角 **工具箱 →「📡 电报站」→ 确认开启**（默认关闭，需手动启用）。
2. 开启后，面板会显示**实际监听端口**、**密钥掩码**与**发现文件路径**（支持一键复制密钥或示例命令）。
3. 脚本推荐读取发现文件自动定位端口和密钥，**不要硬编码端口**：

- **典型路径**：`%APPDATA%\dango-desktop-pet\runtime\status-hook.json`（以电报站面板显示的实际路径为准）
- **文件内容**：
  ```json
  { "version": "1", "host": "127.0.0.1", "port": 47821, "token": "<64-hex-token>", "pid": 12345, "startedAt": 1735200000000 }
  ```
- **生命周期**：关闭电报站或退出桌宠后该文件自动删除；脚本读不到文件时直接静默跳过。

---

## 2. 请求规范与路由

- **推送事件**：`POST http://127.0.0.1:<port>/v1/events`
- **必带 Header**：
  - `Authorization: Bearer <token>`（或 `X-Pet-Token: <token>`）
  - `Content-Type: application/json`
- **硬性约束**：请求体 `≤ 4 KB`；**禁止**用 URL query 传 token；带 `Origin` 头的浏览器请求会被直接拒绝（防跨站滥用）。

| 路由 | 认证 | 用途 |
| :--- | :--- | :--- |
| `POST /v1/events` | 必带 token | 推送一条状态事件 |
| `GET /v1/health` | 必带 token | 检查电报站运行状态 |
| `DELETE /v1/agent/:agentId` | 必带 token | 立即清除指定 `agentId` 的持续态（帽子/举牌） |

---

## 3. 事件与字段速查

### 事件类型（`type`）

| `type` | 桌宠表现与默认行为 |
| :--- | :--- |
| `agent.thinking` | 戴观测帽 + 跳动三点，不弹气泡不打扰；持续态心跳保活默认 **10 分钟** |
| `agent.waiting` | 举「批」字牌 + 呼吸 `?` 气泡，等待人工审批；**30 分钟**无更新自动回收 |
| `agent.done` | 戴绿帽 + 亮 `★` 星徽 **15 秒**，并结束该 `agentId` 持续态 |
| `agent.error` | 歪红帽 + 举「卡」字牌 + `?` 气泡，提示任务异常中断 |
| `build.success` | 构建 / 测试通过短气泡与轻反馈动作 |
| `build.fail` | 构建 / 测试失败醒目气泡 |
| `download.done` | 下载或导出完成提示 |
| `focus.start` / `focus.end` | 外部专注时段开始 / 结束信号 |
| `custom` | 自定义短讯（配合 `title`、`body`、`icon` 展示） |

> 多个并行 Agent 使用不同 `agentId` 独立维护状态；同时活跃 ≥ 2 个时，宠物脚边显示数量角标。

### 请求体字段

| 字段 | 必填 | 规范与说明 |
| :--- | :--- | :--- |
| `type` | 是 | 上表 10 种事件类型之一 |
| `title` | 否 | 纯文本，**≤ 60 字符**（自动剔除控制字符与 HTML 标签） |
| `body` | 否 | 纯文本，**≤ 200 字符** |
| `source` | 否 | 来源名，匹配 `^[a-zA-Z0-9._-]{1,32}$`（默认 `external`，用于分源限流） |
| `agentId` | 否 | Agent 实例 ID，匹配 `^[a-zA-Z0-9._-]{1,32}$`（`agent.*` 省略时为 `default`） |
| `ttl` | 否 | 整数毫秒；气泡展示时长钳制 2000–15000，`agent.thinking`/`agent.waiting` 保活钳制 2000–1800000（省略用默认：thinking 10 分钟、waiting 30 分钟） |
| `icon` | 否 | 16 个白名单图标：`star` `badge` `hat` `bell` `coffee` `water` `wrench` `hammer` `check` `cross` `question` `bolt` `wifi` `clock` `cookie` `scroll` |
| `sound` | 否 | `false` / `true` / `chime` / `woodblock` / `spur`（默认不出声；需用户在面板开启提示音且非安静模式） |
| `dedupeKey` | 否 | 字符串（≤ 64 字符），**8 秒**内相同键的事件自动合并去重 |

---

## 4. 响应码与限流

| 状态码 | 含义与处理 |
| :--- | :--- |
| `202` | 已接收。关注响应体 `suppressedReason`：`null` 正常展示；`quiet_mode` 安静模式静默；`focus_deferred` 专注模式延后；`focus_dot_only` 专注模式降级为仅留小点 |
| `401` | 密钥缺失或无效；**连续 10 次错密锁定 30 秒** |
| `403` | 存在 `Origin` 头（拦截网页跨站）或 `Host` 非 `127.0.0.1` |
| `413` | 请求体超过 `4 KB` |
| `415` | `Content-Type` 不是 `application/json` |
| `429` | 触发限流（全局 **10/s、突发 20**；单 `source` **5/s、突发 10**），按响应头 `Retry-After` 退避；错密锁定期同样返回拒绝 |

---

## 5. 可直接复制的接入示例

### Bash / curl（端口示例 `47821`，实际请以面板或发现文件 `port` 为准）

```bash
PORT=47821
TOKEN="<YOUR_TOKEN>"

# 1) 开始思考（持续态，建议长任务每 5~8 分钟重发心跳）
curl -sS -m 1.5 -X POST "http://127.0.0.1:${PORT}/v1/events" \
  -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" \
  -d '{"type":"agent.thinking","source":"claude-code","agentId":"refactor-1","title":"正在排查测试失败"}' || true

# 2) 等待审批（举牌 + 问号气泡）
curl -sS -m 1.5 -X POST "http://127.0.0.1:${PORT}/v1/events" \
  -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" \
  -d '{"type":"agent.waiting","source":"claude-code","agentId":"refactor-1","title":"需要确认执行迁移","icon":"question","sound":"woodblock"}' || true

# 3) 主动清除持续态
curl -sS -m 1.5 -X DELETE "http://127.0.0.1:${PORT}/v1/agent/refactor-1" \
  -H "Authorization: Bearer ${TOKEN}" || true
```

### PowerShell（自动读发现文件上报 `build.fail`）

```powershell
$hookFile = Join-Path $env:APPDATA 'dango-desktop-pet\runtime\status-hook.json'
if (Test-Path $hookFile) {
  try {
    $cfg = Get-Content $hookFile -Raw -Encoding UTF8 | ConvertFrom-Json
    $payload = @{
      type      = 'build.fail'
      source    = 'ps-build'
      title     = '构建失败：退出码 1'
      body      = '请查看终端中的 TypeScript 报错'
      icon      = 'cross'
      dedupeKey = 'build:main'
    } | ConvertTo-Json -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
    Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:$($cfg.port)/v1/events" `
      -Headers @{ Authorization = "Bearer $($cfg.token)" } `
      -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 2 | Out-Null
  } catch { }
}
```

### Node.js 零依赖命令包装器 `pet-notify.mjs`（Node 18+）

用法：`node pet-notify.mjs npm run build`（自动按退出码发 `build.success` / `build.fail`，失败静默，原样透传子进程退出码）。

```js
#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

function readDiscovery() {
  const file = process.env.DANGO_STATUS_HOOK ||
    (process.env.APPDATA ? path.join(process.env.APPDATA, 'dango-desktop-pet', 'runtime', 'status-hook.json') : '');
  if (!file) return null;
  try {
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Number.isInteger(cfg?.port) && typeof cfg?.token === 'string' ? cfg : null;
  } catch { return null; }
}

async function notifyPet(payload) {
  const cfg = readDiscovery();
  if (!cfg) return;
  try {
    await fetch(`http://127.0.0.1:${cfg.port}/v1/events`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(1500)
    });
  } catch { /* 宠物未开或超时一律静默跳过 */ }
}

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) process.exit(2);

const label = [cmd, ...args].join(' ').slice(0, 48);
const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
const exitCode = await new Promise((resolve) => {
  child.on('error', () => resolve(127));
  child.on('close', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
});

await notifyPet({
  type: exitCode === 0 ? 'build.success' : 'build.fail',
  source: 'pet-notify',
  title: (exitCode === 0 ? '构建通过: ' : `构建失败(${exitCode}): `) + label,
  icon: exitCode === 0 ? 'check' : 'cross',
  dedupeKey: `cmd:${label}`
});
process.exit(exitCode);
```

---

## 6. 最佳实践与隐私边界

**接入建议**
- **绝不阻塞主流程**：客户端统一设置 **1.5s 超时**；发现文件不存在或连接失败一律静默吞错。
- **管好持续态生命周期**：长耗时 `agent.thinking` 定期重发心跳（防 10 分钟过期）；任务结束务必发 `agent.done` / `agent.error`，或调用 `DELETE /v1/agent/:agentId`。
- **防刷屏与去重**：高频回调传固定 `dedupeKey`（8 秒合并）与明确 `source`。

**隐私与安全边界**
- **仅限本机回环**：服务只绑定 `127.0.0.1`，不连公网、不向任何外部服务器上传事件内容。
- **不窥屏不采隐私**：桌宠不读取屏幕画面、窗口标题、键盘输入或业务文件，只呈现脚本主动推送的短讯。
- **密钥隔离与重置**：密钥仅存于本机用户目录，不写入前端存储；可在电报站面板**一键重置密钥**，旧密钥立即失效。
- **可控历史与勿扰**：事件历史仅存本机，最多保留 **100 条 / 7 天**且可随时清空；开启**安静模式**全静默仅留角标，**专注模式**按级别降级为延后或仅留小点。
