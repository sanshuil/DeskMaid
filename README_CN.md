<div align="center">
    <img src="docs/icon.png" width="180" height="180">
    <h1>DeskMaid</h1>
    <p>一只住在 Mac 桌面上的猫娘女仆桌宠：替你盯着行情、电脑状态和每一个正在干活的 AI Agent。<br>
       有喜事撒娇报喜，出事炸毛提醒，没事安安静静趴着不打扰。</p>
    <br>
    <img src="https://img.shields.io/badge/platform-macOS%2013%2B-lightgrey?logo=apple">
    <img src="https://img.shields.io/badge/阶段-原型-orange">
    <img src="https://img.shields.io/badge/素材-61%20张透明%20PNG-pink">
</div>

---

**[English](README.md)** · **[在线原型](https://sanshuil.github.io/DeskMaid/)**

## 截图

<div align="center">
    <img src="prototype/assets/shots/panel.png" width="420">
    <img src="prototype/assets/shots/detail.png" width="620">
</div>

## 核心功能

- **桌面宠物**：透明置顶窗口，可拖拽、可切换点击穿透；有待机、睡觉、开心、生气、挥手、撒娇、玩毛线球等状态与动画。
- **行情看盘**：自选股行情与涨跌提醒，宠物情绪随持仓盈亏联动（涨了开心、跌了生气）。
- **电脑监控**：CPU、内存、网络、电量，以宠物身上的小图标或气泡提示。
- **Agent 会话管理**：展示 Claude Code、Codex、Cursor、Alma 等 Agent 的会话状态（运行中、等待审批、完成、报错），完成时提醒并可一键跳转，展示 token 用量。
- **互动与陪伴**：点击、抚摸、拖拽、投喂、聊天气泡、换装，以及工作、学习、游戏、陪伴四种模式。
- **双模式面板**：默认「简洁模式」快速查看；可主动切换到「详细模式」，展示更多 widget 与表格，支持拖拽重排。
- **不打扰**：低占用，一键隐藏，全屏或演示时自动隐藏。

## 文档索引

| 文档 | 说明 |
|---|---|
| [`docs/design/desktop-pet-app-design.md`](docs/design/desktop-pet-app-design.md) | 完整设计方案：产品定位、信息架构、核心流程、功能模块、状态机、素材规范、技术选型、架构、分期计划、风险与待决问题 |
| [`docs/research/desktop-pet-landscape.md`](docs/research/desktop-pet-landscape.md) | 高星桌宠项目调研（对标 clawd-on-desk、BongoCat、agentpet、gemini-chan 等） |
| [`prototype/desktop-pet-prototype.html`](prototype/desktop-pet-prototype.html) | 可交互高保真原型（单页，浏览器直接打开）：桌宠拖拽与状态反应、简洁/详细双模式面板、Agent 会话、系统监控、换装与模式菜单 |
| [`prototype/sprites-preview.html`](prototype/sprites-preview.html) | 素材预览：21 个姿态 + 40 个组件，可切换棋盘格/深色/桌面背景检查边缘 |
| [`prototype/assets/sprites/`](prototype/assets/sprites/) | 21 张猫姿态透明 PNG + `manifest.json` |
| [`prototype/assets/components/`](prototype/assets/components/) | 40 个组件透明 PNG（气泡 / 蝴蝶结 / 猫爪 / 道具 / 头像 / 行情涨跌猫）+ `manifest.json` |
| [`Scripts/`](Scripts/) | 素材流水线：`detect_sprites.py` 探测边界框、`slice_sprites.py` 抠姿态、`slice_components.py` 抠组件与行情贴纸 |

## 运行与安装

**方式一：直接打开原型（浏览器）**

```bash
open prototype/desktop-pet-prototype.html
```

**方式二：作为真正的桌面宠物运行（Electron，透明置顶窗口 + 点击穿透 + 菜单栏图标）**

```bash
cd app && npm install            # 首次
node node_modules/electron/install.js   # 若 npm 拦了 postinstall，手动下载二进制
npm start
```

**方式三：打包成 .app 双击运行**

```bash
bash Scripts/build-app.sh          # 默认装到 ~/Applications/DeskMaid.app
open ~/Applications/DeskMaid.app
```

说明：

- 窗口全屏透明，只有宠物、气泡、面板、菜单区域接收鼠标事件，其余位置点击穿透到桌面。
- 菜单栏有一个爪印图标（模板图标，跟随明暗色），可显示/隐藏桌宠、重新加载、退出。
- `?embed=1` 是嵌入模式开关：隐藏模拟桌面（壁纸/菜单栏/演示面板/Dock），只留桌宠本体。

## 当前状态

**设计阶段 + 可交互原型。** 产品设计方案为 v0.1 草案；交互原型已用真实切图素材跑通（21 个姿态 + 40 个组件、简洁/详细面板、贴纸与投喂互动）。技术选型（推荐 Swift 原生）、行情数据源、Agent 接入方式等关键点尚待确认，尚未开始编码。详见设计方案的第十节「风险与待决问题」。

## 素材

素材总览图（`prototype/assets/source/sprite-sheet.jpg`，纯黑底 1536×1024）切出 **21 个猫姿态**；底部组件区切出 **40 个组件**（对话气泡、蝴蝶结、猫爪徽章、鱼/毛线球/爱心/星星等道具、头像、状态条、菜单图标）；另有两张独立行情贴纸切出 **`market_up_00` / `market_down_00`**：

```bash
# 探测姿态边界框（可选，便于核对）
python3 Scripts/detect_sprites.py prototype/assets/source/sprite-sheet.jpg

# 姿态
python3 Scripts/slice_sprites.py prototype/assets/source/sprite-sheet.jpg prototype/assets/sprites

# 组件 + 行情贴纸
python3 Scripts/slice_components.py prototype/assets/source/sprite-sheet.jpg \
  prototype/assets/components \
  --market path/to/up.jpg path/to/down.jpg
```

命名规则 `<状态>_<两位帧号>.png`；同状态多帧时按帧号递增（目前多为单帧，动效由代码合成）。

## 计划的技术栈

macOS 原生：Swift、SwiftUI + AppKit。
