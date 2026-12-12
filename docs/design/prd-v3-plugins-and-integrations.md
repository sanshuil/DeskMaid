# DeskMaid PRD v3 · 插件体系与外部集成

> 版本 v3.0 · 2026-12-12 · 产品：喵桃
> 前置：v2（Rust + Tauri 重构）已定稿。本文回答三件事：**能不能做插件、音乐怎么接、magpie 怎么接**。

---

## 一、结论先说

| 问题 | 答案 | 说明 |
|---|---|---|
| 支持插件吗 | **能，分三层做** | 声明式组件 → JS 沙箱插件 → 原生 sidecar；M1 只做前两层 |
| 能播放/监听音乐吗 | **能** | macOS 有两条路：MediaRemote（系统级 Now Playing，任意播放器）或 AppleScript（Music/Spotify） |
| 能和 magpie 交互吗 | **能，而且已经有现成接口** | `GET /v1/magpie/quotas`、`GET /v1/magpie/usage`，本机实测可用 |

---

## 二、现状勘察（本机实测，2026-12-12 09:2x）

### 2.1 Magpie

```bash
$ magpie status --json
{"running": true, "url": "http://127.0.0.1:3425", "role": "app", "version": "0.1.6230", ...}

$ curl -s http://127.0.0.1:3425/v1/magpie/quotas
{"data":[
  {"provider":"claude","name":"Claude Code","kind":"subscription","plan":"team",
   "user":"senmiaoliu@trip.com · Qelorynx",
   "windows":[
     {"name":"5 hours","used":0,"remaining":100,"holdsWhy":"low"},
     {"name":"7 days","used":29,"remaining":71,"resetsAt":"2026-12-15T23:00:00+08:00",
      "holds":{"tokens":3048483,"cost":903.65,"used":29,"routed":{"calls":1321,...}}}
   ]}
]}
# 本机共 18 条（claude / kiro / workbuddy / copilot …）

$ curl -s http://127.0.0.1:3425/v1/magpie/usage
{"period":"30d","since":"2026-11-13T00:00:00+08:00","calls":44810,"errors":2810,
 "input":1365479862,"output":28649912,"cache_read":5077434246,"cost":8679.54,...}

$ magpie usage today        # 人读版：tokens / calls / ≈$ / credits，按 agent、model、账号拆分
```

**结论**：配额（谁快用完了、什么时候重置）和用量（今天烧了多少 token / 多少钱）都是结构化数据，直接 HTTP 拿，不用解析日志。只读、无副作用。

### 2.2 音乐 / 系统播放状态

| 方案 | 覆盖范围 | 权限 | 评价 |
|---|---|---|---|
| **MediaRemote**（系统 Now Playing） | Music、Spotify、网易云、QQ 音乐、Safari/Chrome 网页播放器 | 无需逐个 App 授权（私有框架，需签名或关闭 SIP 的场景要评估） | ✅ 首选，一次接全部 |
| **AppleScript** | Music.app、Spotify | 需要「自动化」TCC 授权，首次会弹窗 | 兜底，实现简单 |
| 直接读 App 内部 API | 单一 App | 各不相同 | 不做 |

本机 `Music` 进程在跑（pid 20626），两条路都可行。控制（播放/暂停/下一首）走同一套接口。

---

## 三、插件体系

### 3.1 三层模型（按风险递增，用户可选）

| 层 | 形态 | 能做什么 | 不能做什么 | 何时做 |
|---|---|---|---|---|
| **L1 声明式组件** | `plugin.json` + 数据源声明（HTTP / CLI / 文件） | 拉数据、显示卡片/气泡、按阈值变色提醒 | 执行任意代码 | M1 |
| **L2 JS 沙箱插件** | `plugin.json` + `main.js`（跑在独立 iframe/Worker） | 订阅事件、调用 Host API、渲染自定义卡片 | 直接读写文件、任意网络 | M2 |
| **L3 原生 sidecar** | 可执行文件 + JSON-RPC over stdio | 访问任意原生能力 | 默认禁用，需显式授权 | M3 |

> 设计原则：**桌宠是常驻进程，插件的第一约束是"不能弄坏它"**。所以默认只允许 L1/L2，L3 必须用户点两次同意。

### 3.2 能力（capability）与权限

插件在 `plugin.json` 里声明，安装时逐条确认，之后可在设置里收回：

```json
{
  "id": "magpie.quota",
  "name": "Magpie 用量",
  "version": "1.0.0",
  "hostApi": 1,
  "permissions": ["ui.bubble", "ui.widget", "net.local"],
  "events": ["quota.change", "tick"],
  "entry": "main.js"
}
```

| 权限 | 含义 | 默认 |
|---|---|---|
| `ui.bubble` / `ui.widget` / `ui.pose` / `ui.sound` | 说话、加卡片、换姿态、出声 | 声明即可 |
| `data.storage` | 命名空间 KV，上限 1 MB | 声明即可 |
| `net.local` | 只能访问 127.0.0.1 / localhost | 声明即可 |
| `net.remote` | 外部域名，需在 `allow` 里列白名单 | 需用户同意 |
| `exec` | 执行命令 / sidecar | 需二次确认 |
| `system.metrics` / `music.control` / `agent.sessions` | 读取对应事件流 | 需用户同意 |
| `notify` | 发系统通知 | 声明即可 |

### 3.3 Host API（版本化契约，`hostApi: 1`）

```js
// 事件
host.on('market.tick', ({ code, price, changePct }) => { ... })
host.on('agent.session', ({ agent, state, tokens, elapsed }) => { ... })
host.on('music.track', ({ title, artist, playing, position, duration }) => { ... })
host.on('quota.change', ({ provider, windows }) => { ... })
host.on('system.metrics', ({ cpu, mem, net }) => { ... })
host.on('pet.click' | 'pet.feed' | 'pet.drag', () => { ... })
host.on('tick', ({ every }) => { ... })        // 最小 30s

// 表现
host.bubble({ text, ms, pose, sticker })
host.pose('happy', 3000)
host.sound('chime', { volume: 0.4 })
host.widget({ id, title, size: 'sm'|'md'|'lg', render(el, data) })

// 数据
await host.storage.get(key) / set(key, value) / remove(key)
await host.fetch({ url, method, headers })     // 受权限与白名单约束
host.log(level, message)
```

**兼容策略**：`hostApi` 主版本不匹配 → 不加载并提示；次版本向后兼容。

### 3.4 事件总线与"不打扰"调度

插件最大的风险是**吵**。核心侧统一仲裁：

| 规则 | 值 |
|---|---|
| 气泡全局频率 | ≤ 6 条/分钟，超出排队或丢弃低优先级 |
| 单插件气泡 | ≤ 2 条/分钟 |
| 姿态抢占 | 高优先级事件（agent 报错 > 行情异动 > 音乐切歌 > 插件提示）可打断低优先级，但同优先级 2s 内不重复 |
| 冷却 | 同一插件同一事件 10s 内只触发一次 |
| 静默时段 | 23:00–08:00 只保留"报错"级 |
| 全屏/演示 | 所有插件表现静音，仅托盘角标 |

**优先级模型**（数值越大越强）：`error 100 > alert 80 > market 60 > agent 50 > music 30 > ambient 10`。

### 3.5 隔离与失败处理

- L2 插件跑在**独立 sandbox iframe**（`sandbox="allow-scripts"`，无 `same-origin`），通过 `postMessage` 与宿主通信，Host API 调用 2s 超时。
- 单插件崩溃 → 气泡提示"XX 已停用"，**10 分钟内崩 3 次自动禁用**，并在插件页标红。
- 插件内存上限：L2 单个 32 MB（用 `performance.memory` 采样，超限卸载）。
- 插件不能阻塞启动：核心先起，插件异步加载，任何插件失败不影响桌宠。

### 3.6 安装 / 分发 / 升级

| 阶段 | 方式 |
|---|---|
| M1 | 内置（first-party），跟随 App 发布 |
| M2 | 本地文件夹拖入 + Git URL 安装；`~/Library/Application Support/DeskMaid/plugins/<id>/` |
| M3 | 官方 registry（GitHub 仓库 + `index.json`），ed25519 签名校验，自动更新 |

目录结构：

```
plugins/magpie.quota/
  plugin.json
  main.js
  icon.png
  README.md
```

### 3.7 管理界面（设置 › 插件）

- 列表：图标、名称、版本、作者、**权限徽章**、开关、崩溃计数、删除。
- 详情：权限逐条说明（"读取 Magpie 配额"而不是"网络权限"）、最近 20 条日志、内存占用。
- 安装：拖入 `.deskmaid-plugin`（zip）或粘贴 Git 地址；安装前弹权限确认页。
- 一键"全部停用"（安全阀）。

---

## 四、内置集成（先自己吃狗粮）

### 4.1 音乐 · Now Playing

**能力**
- 桌宠头顶显示当前歌曲（滚动标题 + 歌手），播放时随节奏轻微摇摆；
- 点击桌宠切歌（可配：单击暂停 / 双击下一首）；
- 详细面板新增「正在播放」卡片：封面、进度条、上一首/播放/下一首；
- 事件：`music.track`（切歌）、`music.state`（播放/暂停）。

**数据**
```json
{ "title": "夜に駆ける", "artist": "YOASOBI", "album": "THE BOOK",
  "playing": true, "position": 42.3, "duration": 261.0, "source": "Music" }
```

**实现**
- 后端：优先 MediaRemote（`MRMediaRemoteGetNowPlayingInfo` + `MRMediaRemoteSendCommand`），拿不到再降级 AppleScript。
- 轮询 1s（播放中）/ 5s（暂停），窗口隐藏时降到 15s。
- 权限：首次使用时弹「自动化」授权说明，拒绝则功能整体隐藏，不报错。

### 4.2 Magpie 用量

**能力**
- 桌宠头顶一个**配额环**：显示最紧张的那个窗口（如 Claude 7 天剩余 71%）；
- 剩余 < 20% 变橙 + 一次提醒；< 10% 变红 + 炸毛姿态；
- 点击展开：各订阅的 5h/7d 窗口、重置时间、今日 token / 花费 / credits；
- 事件：`quota.change`（每 60s 拉一次，值变化才推）。

**数据**（真实字段，见 §2.1）
```
GET http://127.0.0.1:3425/v1/magpie/quotas   → data[]: provider, plan, user, windows[{name, used, remaining, resetsAt, holds{tokens,cost}}]
GET http://127.0.0.1:3425/v1/magpie/usage    → period, calls, input, output, cost, errors…
```

**边界**
- Magpie 没运行 → 静默隐藏该组件（不报错、不重试轰炸），托盘菜单显示"Magpie 未运行"；
- 端口从 `magpie status --json` 读，不写死 3425；
- 只读，绝不调用写接口。

### 4.3 Agent 会话（沿用 v1 设计，走同一事件总线）

Claude Code / Codex / Cursor / Alma 的会话状态，作为 `agent.session` 事件进入同一个仲裁器。

---

## 五、性能与功耗预算

| 项 | 目标 |
|---|---|
| 空闲 CPU | < 1%（无动画时） |
| 空闲内存 | < 150 MB |
| 事件轮询 | 行情 5s、配额 60s、音乐 1s/5s、系统指标 3s，窗口隐藏时统一降频 |
| 动画 | 只有宠物本体用 CSS 动画；粒子特效上限 8 个 |
| 电量 | 接电池且未接电源时，帧率减半、轮询 ×2 间隔（可选开关） |

---

## 六、里程碑

| 阶段 | 内容 | 验收 |
|---|---|---|
| **M1**（本次） | Tauri 核心 + 缩放/透明度/声音 + P0 打磨；**Magpie 配额**与**音乐 Now Playing** 作为内置集成（不开放第三方加载） | 桌宠头顶能看到配额环和正在播放；断掉 magpie / 关掉音乐不报错 |
| **M2** | L2 JS 插件加载 + 插件管理页 + 权限模型 | 手写一个 hello 插件能装上、能弹气泡、能停用 |
| **M3** | L3 sidecar + registry + 签名 + 自动更新 | 第三方插件可从 URL 安装并校验签名 |

---

## 七、决策记录（2026-12-12 主人拍板）

| 议题 | 决策 | 落地影响 |
|---|---|---|
| 插件能否上外网 | **可以** | `net.remote` 权限保留，但必须：① `plugin.json` 里列域名白名单；② 只允许 https；③ 安装时明示"该插件会访问 xxx.com"；④ 每 30 天复述一次权限。`net.local` 仍为默认。 |
| 音乐是否接管全局媒体键 | **不接管**（见下方分析），改为"代理" | 不做 `MPNowPlayingInfoCenter` 注册、不装 CGEventTap；只读取系统 Now Playing 并转发 `play/pause/next`。可另配**非冲突**的全局快捷键（默认关）。 |
| Magpie 配额低 | **只提醒，不自动切换** | 只发气泡/变色/托盘角标；任何写操作（切 provider、切账号）一律不做，M3 也不做，除非未来单独授权。 |

### 为什么"接管全局媒体键"不划算

macOS 的媒体键（F7/F8/F9、键盘上的 ⏯）不是普通按键，系统把它交给**当前 Now Playing 的那个 App**：

1. **接管 = 抢走别人的控制权。** 一旦 DeskMaid 注册成 Now Playing 应用，系统会把媒体键指向它。此时用户按播放键，响应的是桌宠，而不是正在放歌的 Music / Spotify —— 除非我们 100% 正确地代理转发，否则就是"按了没反应"。
2. **系统 UI 会被顶掉。** 控制中心、锁屏、菜单栏的"正在播放"会显示成 DeskMaid（或空白），用户会以为播放器崩了。
3. **权限与稳定性代价高。** 另一种做法是 `CGEventTap` 全局拦截按键：需要"辅助功能"授权，且一旦我们的 tap 卡住，**整个系统的键盘输入都会卡**；这类 bug 在桌宠这种常驻进程里是灾难。
4. **收益很小。** 用户真正想要的是"在桌宠上点一下就能控制音乐"，这用 MediaRemote 的 `sendCommand` 代理就能做到，**不需要**成为 Now Playing 宿主。

**结论**：做"代理"（读状态 + 转发命令），不做"接管"（注册 Now Playing / 劫持按键）。若主人想要键盘控制，给一个不冲突的组合键（如 `⌃⌥Space` 播放/暂停，默认关闭），走 Tauri 的 global-shortcut，不碰系统媒体键。

---

## 八、风险与开放问题

1. **MediaRemote 是私有 API**：App Store 上架不可行；自签名分发可行。若走 AppleScript 兜底，体验会有 1–2s 延迟。
2. **插件安全**：L2 沙箱能防住大部分，但 `host.fetch` 仍是 SSRF 面；白名单 + 仅 https。
3. **Magpie 接口稳定性**：`/v1/magpie/*` 属于 v1 契约，需在 `plugin.json` 里声明 `requires: "magpie>=0.1.6230"`，不匹配则降级。
4. **已定**（见第七节）：插件可上外网（白名单 + https + 明示）；音乐只代理不接管；Magpie 只提醒不切换。
5. **仍未定**
   - 是否要一个全局快捷键控制音乐（`⌃⌥Space`，默认关闭）？
   - 插件签名在 M3 是否强制（不签名一律不允许安装）？
