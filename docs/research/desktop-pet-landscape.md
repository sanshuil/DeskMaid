# 桌面宠物 / Desktop Pet / AI Agent 桌宠调研笔记

> 调研时间：2026-12-12（UTC+8）。数据来源：GitHub Search API（star 数为查询当日实时值）与各仓库 README / kilkakon.com 官网。所有 star 数均为近似值，会随时间变化。
> 结论先说：当前 GitHub 桌宠生态最热的三个方向是 ①键鼠同步型（BongoCat，25k+★）、②「AI Agent 会话监控桌宠」（clawd-on-desk 6.9k★、agentpet 410★、cc-haha 内置桌宠 15.8k★）、③经典 Shimeji 复刻（多在 100~300★ 量级）。经典原版 Shimeji-ee 在 GitHub 上已不可见（404），高星项目几乎都是近年用 Electron/Tauri/Swift 重写的新一代桌宠。

---

## 一、经典桌宠（Shimeji 系）

### 1. Shimeji-ee（Kilkakon 版，经典鼻祖）
- 链接：https://kilkakon.com/shimeji/ （注意：`github.com/kilkakon/shimeji-ee` 现已 404，官方仅通过官网分发 zip 与源码包）
- 来源：kilkakon.com 官网页面（本次实际抓取确认）
- 技术栈：Java，仅支持 Windows
- 谱系：源自 Google Code 上的 shimeji-ee 项目（原作者 Yuki Yamada / Group Finity），Kilkakon 在其基础上维护改进版
- 素材组织（社区通用结构，来自各 fork 的约定）：
  - 每个形象（mascot）一个目录：`conf/`（行为/动作 XML 定义）+ `img/`（帧序列 PNG）
  - 动作 = 帧序列循环 + 每帧持续时间 + 位移/速度参数，全部由 XML 声明式定义，不含代码
  - 「行为」（behavior）由动作序列组合而成，如 Walk、Fall、Climb、SitDown
- 核心交互：窗口吸附（爬窗沿）、重力坠落、拖拽、多只同时活动、随机行为调度
- 可借鉴点：**「素材 + XML 行为声明」完全解耦，换皮不动代码**——这正是我们接入 AI 生成猫咪女仆素材想要的模式

### 2. CluelessCatBurger/wl_shimeji —— ★220
- 链接：https://github.com/CluelessCatBurger/wl_shimeji
- 技术栈：C，Wayland 原生（Linux）
- 亮点：不依赖 X11，用 wlr-layer-shell 实现透明置顶窗口；与官方 Shimeji 素材包兼容
- 可借鉴点：Linux 透明窗口的合规实现方式（Electron 在 Wayland 上做不到的它做得到）

### 3. pixelomer/Shijima-Qt —— ★203
- 链接：https://github.com/pixelomer/Shijima-qt
- 技术栈：C++ / Qt
- 亮点：跨平台 Shimeji runner，可运行官方 Shimeji 素材包；衍生项目 NeurolingsCE-Qt（★57）在其上做了深度改造
- 可借鉴点：直接复用现成的海量 Shimeji 社区素材生态

### 4. 其他 Shimeji 系
- estenv/linux-shimeji ★161（Java）；a1098832322/shimeji ★124（JDK11/Maven，支持 Win/macOS 魔改版）；LavenderSnek/ShimejiEE-cross-platform ★98；nonowarn/shimeji4mac ★63；gil/shimeji-ee ★61（基于 Kilkakon v1.0.13 源码修 Mac 兼容）
- 注：任务书里提到的「Runs-on-Water/shimeji」「dimly」「ByteDance 开源桌宠」在 GitHub 搜索中**均未找到**对应仓库，确认不存在或已删除。

### 5. Adrianotiger/desktopPet —— ★1185
- 链接：https://github.com/Adrianotiger/desktopPet
- 技术栈：C#（WinForms/WPF）
- 亮点：复刻 1995 年的 eSheep（stray sheep），行为用 XML 定义、可在网页端编辑行为
- 可借鉴点：「行为编辑器」思路——让非程序员也能给宠物编排新动作

---

## 二、键鼠同步型桌宠（当前最高星品类）

### 1. ayangweb/BongoCat —— ★25169
- 链接：https://github.com/ayangweb/BongoCat
- 技术栈：Rust + Tauri，支持 macOS / Windows
- 核心交互：宠物趴在屏幕底部，监听全局键鼠事件，按键时猫爪对应按下、鼠标移动时猫爪跟随；支持多套皮肤、置顶透明无边框窗口、开机自启
- 素材组织：分层的按键位精灵图（键盘底图 + 左右爪若干帧），按「键位 → 帧索引」映射
- 可借鉴点：**全局输入事件监听驱动的「同步型」交互，比随机行为型更容易让人上瘾**；Tauri 透明置顶窗口方案可直接抄

### 2. qianyiai/KuroCat —— ★3289（另有 chanke17/KuroCat C++/Swift 原生版 ★1135）
- 链接：https://github.com/qianyiai/KuroCat
- 技术栈：Rust/Tauri，Win/Mac/Linux；主打 802KB 超小体积（原生版）
- 亮点：Bongo Cat 替代品 + AI 伴侣（可对话）、OBS overlay
- 可借鉴点：键鼠同步 + AI 对话双模式的产品融合

### 3. Chingyim/Clack-Clack —— ★933
- 链接：https://github.com/Chingyim/Clack-Clack
- 技术栈：桌面应用（macOS 12+ / Win10+），Standard ML（README 未展开框架细节）
- 核心交互：三只猫轮流陪班——换猫时新猫从左侧走入、两只猫顶额头对峙 3 秒并配音，老猫离场；猫交替伸爪敲键，按键上方浮出键名；爪子跟随鼠标
- 素材组织：每只猫一组帧序列 GIF/帧动画（typing/mouse/handover 等场景拆分）
- 可借鉴点：**「换班仪式感」动画**（入场→互动→退场的完整状态机叙事），非常值得女仆精灵换装时借鉴

---

## 三、macOS / Swift 桌宠

### 1. ntd4996/agentpet —— ★410
- 链接：https://github.com/ntd4996/agentpet
- 技术栈：Swift / SwiftUI，macOS 13+、Win10/11、Linux
- 核心交互：菜单栏监控器显示每个 agent 实时状态 + 桌面浮动像素宠物对状态做反应；**电子鸡（tamagotchi）养成**：agent 消耗的 token 和完成的 session 作为「喂食」，宠物获得 XP、升级、解锁成就、进化
- 可借鉴点：**「token 喂食 → 升级进化」把工作量变成养成游戏**，是与 Agent 会话结合的最佳情感化设计之一

### 2. 其他 Swift 形态（小而美，交互参考）
- wil-pe/CATAI ★61：像素猫住在 macOS Dock 上，可与本地 AI 辩论想法——「Dock 宠物」形态
- OnekoMac/OnekoMac ★18：菜单栏像素猫跟随光标，Metal 120Hz 渲染——经典 oneko 的现代复刻
- Eyakub/Rallo ★21：把便签/提醒事项常驻显示，**coding agent 需要你时会挥手提醒**（本地运行）
- Ganzhe2028/SunPet ★32 / FengGe-Desktop-Pet ★7 / ShaolanPet ★4：AppKit 极简桌宠，点击播放一句原声——最小可行桌宠的模板
- 注：任务书提到的 NotchPet / DockPet 两个具体名称未找到同名高星仓库，但 notch 形态项目真实存在（见第五节 efim0v/brow、adxd-og/usage-checker、thomaslorenzini/claude-pet 等）。

### 3. kiyotakali/Miru —— ★215
- 链接：https://github.com/kiyotakali/Miru
- 技术栈：Python，纯本地运行于 Mac
- 亮点：完全本地的 AI 伴侣，桌宠 + 长期记忆 + 主动对话；隐私优先
- 可借鉴点：「本地优先 + 长期记忆」架构

---

## 四、Electron / Tauri / 3D 桌宠

### 1. shinyflvre/Mate-Engine —— ★3990
- 链接：https://github.com/shinyflvre/Mate-Engine
- 技术栈：ShaderLab/Unity 系
- 亮点：Desktop Mate 的开源替代，支持自定义 VRM 3D 模型
- 可借鉴点：VRM 模型加载是 3D 桌宠的通用做法（但 2D 精灵路线无需参考）

### 2. liupig/xiaokeai —— ★578
- 链接：https://github.com/liupig/xiaokeai
- 技术栈：Python；3D AI 伴侣 + 透明桌宠（VRM/MMD/GLB）
- 可借鉴点：透明窗口 + 3D 模型的融合

### 3. JianguSheng/yuns-desktop-pet —— ★141
- 链接：https://github.com/JianguSheng/yuns-desktop-pet
- 技术栈：Electron；多模型对话 + MCP 工具调用 + 视觉分析
- 可借鉴点：Electron 上「桌宠即 AI 助手入口」的完整链路

### 4. HoppoChan0721/dsh-desktop-petbox —— ★27
- 链接：https://github.com/HoppoChan0721/dsh-desktop-petbox
- 技术栈：Electron，配置驱动的 Live2D 桌宠外壳：透明置顶窗口、托盘、鼠标点击穿透、尺寸/位置可调
- 可借鉴点：**与我们目标形态几乎一致的 Electron 外壳**（透明置顶 + 点击穿透 + 托盘），直接参考其配置结构

### 5. OpenPetsHQ/openpets —— ★1450
- 链接：https://github.com/OpenPetsHQ/openpets
- 技术栈：TypeScript / Electron，Win/Mac/Linux，全平台安装包
- 核心交互：宠物默认 idle/wander/react；官方插件：专注计时、提醒、心情签到、小游戏、虚拟宠物数值；**Plugin SDK v3**（沙箱化 JS/TS 运行时，权限/配额/存储/定时/面板/事件/音频/通知）
- Agent 集成：Claude Code、OpenCode、Cursor、Devin、Pi、MCP 客户端可驱动宠物反应，且**不在对话气泡里暴露 prompt、代码、路径、日志、密钥**
- 可借鉴点：插件化架构 + 「agent 驱动宠物但不泄密」的隐私边界设计

### 6. YashjitPal/BetterGravity ★258 / gemini-chan（见下）—— IDE 插件形态桌宠
- gemini-chan-antigravity-pet：https://github.com/OrangeOrcaDraws/gemini-chan-antigravity-pet ★232
- 技术栈：JavaScript + Electron（Antigravity 官方插件格式 + 可选置顶桌宠）
- 核心交互：**37 个透明 VP9 WebM 动画状态**（PNG 帧作为回退）；跟随构建、被摸头会脸红、配额低会生气；侧边栏与桌宠共享同一套动画；「Live 模型配额 & CTX 双环」仪表；可只显示环不显示宠物
- 可借鉴点：**WebM 状态动画方案**（每个状态一个透明 WebM，低配退回 PNG 帧）——这是「总览图切帧」之外另一种非常省心的素材管线

---

## 五、AI / Agent 桌宠与 AI 伴侣

### 1. rullerzhou-afk/clawd-on-desk —— ★6905 ⭐️重点对标
- 链接：https://github.com/rullerzhou-afk/clawd-on-desk
- 技术栈：JavaScript/Electron，Win(x64/ARM64)、macOS、Linux + Remote SSH/WSL，UI 7 语言
- 核心交互（来自 README）：
  - 像素桌宠实时盯着 Claude Code / Codex / Cursor 等 20+ agent，每个 session 并排追踪
  - **权限气泡**：工具审批请求弹出浮动卡片，可一键 Allow/Deny、全局热键、或自动批准
  - **Session HUD**：宠物旁的小仪表盘 + 全 session 大盘，一键跳转到对应终端，配额环（quota rings）
  - 远程：Telegram / 飞书批准、Slack 通知、只读手机 PWA
  - 换装：内置 Clawd / Calico / Cloudling 三只 + 官方主题下载 + Codex Pet 导入 + 自定义主题
- 可借鉴点：这是「桌宠 × Agent 会话」**最完整的产品**——权限气泡、HUD、配额环、远程审批四件套，我们的设计应与它对标差异化

### 2. NanmiCoder/cc-haha —— ★15802
- 链接：https://github.com/NanmiCoder/cc-haha
- 技术栈：TypeScript，本地优先跨平台 Claude Code / AI Agent 桌面工作台
- 亮点：多 Agent 协作、Git Worktree、代码 Diff、技能市场、多模型、Computer Use、**内置桌面宠物**；支持微信/飞书/钉钉/H5 远程访问
- 可借鉴点：桌宠是大型 Agent 工作台的一个「情感化窗口」，不必独立成 app

### 3. 专注 Agent 状态的 Live2D 桌宠（中文社区，小星数但方向精准）
- shicheng5589-oss/Agent-desktop-pet ★33：跟随 Codex / Claude Code / Gemini 等 **12 个 agent 实时状态换表情**的 Windows Live2D 桌宠（只读本地、不联网）——「读 agent 状态 → 换 Live2D 表情」
- Rockau/DeepFish-desktop-pet ★24：C#，Live2D 桌宠支持 Claude / DeepSeek Harness 等 MCP Agent
- yw0nam/YUI ★28：把已有 agent（OpenClaw 等）变成桌宠伴侣
- kk43994/kkclaw ★175：桌面龙虾 AI 助手，OpenClaw AI + Edge TTS + 情绪动画

### 4. AI 陪伴类（对话为主）
- jofizcd/Soul-of-Waifu ★1520（TypeScript）：桌面角色扮演 + AI 伴侣，捏角色、聊天、通话、多角色同台
- DD-MASTERT/AI-Girlfriend-Desktop-Pet ★244（Python）：Live2D 2.0/3.0 + 语音识别 + 屏幕识别自动发送 + GPT-SoVITS/edge-tts
- AlizerUncaged/desktop-waifu ★403 / AlizerUncaged/waifu-desktop ★112：经典 waifu 桌宠（后者 C#，已停更 2024）
- DasterProkio/awesome-ai-companion ★1362：**AI 伴侣/桌宠/长期记忆/主动对话的开源项目大全（awesome list）**，值得整单收藏 https://github.com/DasterProkio/awesome-ai-companion

---

## 六、系统监控的「菜单栏 / 挂件」形态（交互参考）

| 项目 | Star | 形态要点 |
|---|---|---|
| exelban/stats https://github.com/exelban/stats | ★43967 | 菜单栏系统监控事实标准：CPU/内存/磁盘/网络/电池/温度传感器，每项可独立成菜单栏图标 + 下拉图表 |
| gao-sun/eul https://github.com/gao-sun/eul | ★9959 | SwiftUI 菜单栏监控，简洁组合指标 + 风扇控制（已停更 2024） |
| getagentseal/codeburn https://github.com/getagentseal/codeburn | ★12079 | 本地追踪 37 种 AI 工具/agent 的 token 用量与成本——「token 账单」品类的头部 |
| aqua5230/usage https://github.com/aqua5230/usage | ★398 | 把 Claude Code / Codex / Grok CLI 的 5 小时 & 周配额常驻屏幕显示，含重置倒计时 |
| eddmann/ClaudeMeter ★177、dennykim123/claude-codex-battery ★104（电池图标）、MaxHaiCom/VibeGauge ★19、rawsun007/claude-notch ★121、efim0v/brow ★14、adxd-og/usage-checker ★23、thomaslorenzini/claude-pet ★5 | 小星数 | **MacBook 刘海（notch）品类爆发**：刘海里显示配额/审批/像素宠物——「灵动岛化 Mac 菜单栏」是 2026 年的小趋势 |

---

## 七、专题：桌宠 + AI Agent 会话状态显示（已有做法总结）

1. **状态源读取**：三种路线——①扫描本地会话文件/官方索引（如 Claude Code 的 session 文件，只读不联网，见 Agent-desktop-pet）；②hook/事件注入（agent 主动通知宠物，见 openpets 的「agent 驱动宠物反应」）；③读进程/终端输出（clawd-on-desk 对 20+ agent 的并排追踪）。
2. **状态映射到宠物表现**：
   - 「工作中」→ 打字/专注动画；「等待输入/权限审批」→ 挥手/呼唤 + **权限气泡浮动卡片**（clawd-on-desk）；「完成」→ 开心庆祝；「配额低」→ 生气/心疼表情（gemini-chan）
   - 多 agent 并行：每个 session 一个 HUD 行 + 宠物一个总表情（clawd-on-desk、agentpet）
3. **反馈闭环**：一键 Allow/Deny（桌宠上直接审批）、一键跳转对应终端、Telegram/飞书/手机 PWA 远程审批（clawd-on-desk）
4. **配额/token 可视化**：宠物旁配额环（双环：5 小时 + 周配额）、点击环出详情卡（gemini-chan、clawd-on-desk）；刘海/菜单栏电池图标形态（claude-codex-battery）
5. **养成化**：agent 烧的 token 和完成的 session 变成宠物的食物/XP，宠物升级进化（agentpet 的 tamagotchi 设计）——把枯燥监控变成情感投入
6. **隐私边界**：openpets 明确不在气泡中暴露 prompt/代码/路径/密钥——我们接入喵桃时同样应只显示状态与摘要，不回显会话内容

## 八、专题：桌宠 + 行情看盘 & 桌宠 + 电脑监控

### 桌宠 + 行情看盘
- **搜索结论：GitHub 上没有找到「桌宠 × A 股行情」的高星项目**（多轮关键词搜索均无直接命中），是一片空白区，反而说明差异化机会大。
- 可行形态（结合已有交互参考）：
  - **形态 A｜宠物情绪 = 行情情绪**：持仓涨时开心/跳跃，跌时趴着/炸毛，收盘时做总结动作（复用 agent 状态映射的同一套状态机，只是数据源换成行情接口）——与用户现有的 Stockbar Studio 菜单栏应用（菜单栏只显示简称+涨跌幅）互补
  - **形态 B｜宠物旁迷你行情 HUD**：仿 clawd-on-desk 的 session HUD / gemini-chan 的配额环，做成「自选股环 + 涨跌色」，点击展开详情
  - **形态 C｜刘海/菜单栏行情 + 桌面宠物联动**：参考 notch 品类与 exelban/stats 的「每项一个菜单栏图标」组织方式
  - 交互注意：行情数据敏感度低（不需要审批闭环），但刷新频率/免打扰时段（收盘后切回 idle）要设计

### 桌宠 + 电脑监控（CPU/内存/网络）
- 已有做法成熟：exelban/stats（菜单栏多图标 + 下拉实时图表）、eul（SwiftUI 组合指标）
- 桌宠化形态参考：
  - **宠物状态 = 负载状态**：CPU 高温→宠物冒汗扇扇子；内存吃紧→宠物搬东西；网络断→宠物哭泣（同一状态机多数据源接入）
  - **宠物旁迷你仪表环**：CPU/内存双环，hover/点击展开历史曲线（抄 gemini-chan 双环交互）
  - MiaoWu：CATAI 证明「Dock 上住一只猫」可行，也可放 Dock 角落当负载指示

## 九、素材组织建议：AI 生成猫咪女仆精灵总览图 → 接入 Electron 桌宠

1. **切图与命名规范**（透明 PNG，推荐目录结构）：
   ```
   assets/maid/
     idle/  idle_0.png ... idle_7.png      # 8 帧待机呼吸
     sleep/ happy/ angry/ wave/
     typing/ walking/ celebrate/ confused/
   ```
   - 文件名：`<state>_<frame_index>.png`，全小写下划线；每个状态一个目录，便于状态机逐目录加载
   - 同一状态的帧数固定（如全部 8 帧），帧率统一（8~12fps），方便代码里循环
2. **尺寸与倍率**：基准画布 256×256（含动作余量，角色实际占 60~70%），导出 @1x/@2x 两套；Electron 里用 CSS `image-rendering: pixelated`（像素风）或高清插值（高清立绘风）
3. **状态机建议**（最小集 → 扩展集）：
   - 最小集：`idle`（默认循环）→ `sleep`（长时间无操作）→ `happy`（任务完成/被摸头）→ `wave`（需要主人注意/审批请求）
   - 扩展集：`typing`（agent 工作中）、`angry`（出错/配额低）、`walking`（漫游）、`celebrate`（构建成功）
   - 状态优先级：wave/angry > happy > typing > idle > sleep；每个状态定义 `loop: bool` 与 `next`（如 happy 播完回 idle）
4. **总览图切分技巧**：让 AI 生成时**按网格排列（如 4×4，每格 256px）且各帧角色位置对齐**（提示词中强调 sprite sheet、aligned、transparent background），切分后逐帧校验透明度通道；表情差异大的状态单独生成一张总览图，避免一张图塞太多状态导致风格漂移
5. **工程接入**：透明置顶窗口 + 鼠标点击穿透（未点击区域），参考 dsh-desktop-petbox（Electron + Live2D 的配置驱动外壳）与 BongoCat（Tauri，但窗口方案同构）；动画加载用预加载全部帧 + `requestAnimationFrame`/定时器换帧，WebM 方案（gemini-chan：每状态一个透明 VP9 WebM，PNG 帧回退）可作为视频化备选管线
6. **换装**：仿 Shimeji-ee「素材目录 + 声明文件（JSON 定义每个状态的帧序列/帧率/锚点）」，衣服/配饰做成叠加图层或独立皮肤包目录，换皮不动代码

---

## 十、未找到 / 存疑项（如实说明）
- Runs-on-Water/shimeji、dimly、ByteDance 开源桌宠：GitHub 搜索未找到
- 原版 kilkakon/shimeji-ee GitHub 仓库：已 404，仅官网分发（kilkakon.com/shimeji）
- MenubarX：为闭源商业 App，非开源仓库，未纳入
- 「桌宠 + 行情」品类：未检索到任何直接命中项目
- kilkakon/shimeji-ee、NanmiCoder/cc-haha 的 star 数因 API 限流个别查询失败，已在重试/其他搜索结果中交叉确认（cc-haha ★15802 来自搜索结果页）
