# DeskMaid 动画系统设计

> v1.0 · 2026-12-12 · 产品：喵桃
> 问题：现在每个状态只有**一张静态 PNG**，靠"每 3–9 秒换一张图"假装动画——看起来是闪烁，不是动。

---

## 一、先定清楚：什么是"动画"，什么是"换图"

| 概念 | 定义 | 现在的问题 |
|---|---|---|
| **换图（pose switch）** | 从 A 姿态切到 B 姿态，比如从"坐着"变成"睡觉" | 现在拿它当动画用，所以像抽搐 |
| **动画（clip）** | 同一个姿态内部的连续运动：呼吸、眨眼、尾巴摆、弹跳 | **完全缺失** |

正确的关系是：**状态决定播哪个 clip，clip 内部才是连续动画**；换姿态是低频事件（几十秒一次），不是动画。

---

## 二、四种技术路线（含成本）

| 方案 | 素材要求 | 效果 | 体积 | 可行性 |
|---|---|---|---|---|
| **A. 程序动效（rig-lite）** | 现有单张 PNG | 呼吸/浮动/摆动/抖动/弹跳，有生命感 | 0 KB | ✅ 立刻能做 |
| **B. 帧序列** | 每个状态 6–12 帧对齐 PNG | 真正的逐帧动画（眨眼、尾巴） | 每状态 0.5–2 MB | ✅ 管线已就绪，缺素材 |
| **C. 透明视频（WebM/VP9 + alpha）** | 预渲染动画 | 最顺滑，体积小 | 每状态 100–400 KB | ⚠️ WKWebView 对 alpha 支持不稳，需实测 |
| **D. Live2D / Rive** | **分层 PSD + 骨骼绑定** | 最强（视线跟随、物理摆动） | 模型 2–10 MB | ❌ 现有素材是平面插画，没有分层，做不了 |

### 结论

1. **立刻做 A**：用 CSS/Canvas 在单张图上做程序动效，解决"像死图"的问题。
2. **同时把 B 的管线打通**（`<状态>/<帧号>.png` + manifest），有素材就能直接播。
3. **C 作为可选**，先在 WKWebView 实测 alpha 再决定。
4. **D 暂不做**，除非重新出图：需要把猫拆成「头/耳/身体/手臂/尾巴/裙摆」多个图层并绑定骨骼——这是美术工作量，不是代码工作量。用平面图硬套 Live2D 只会更丑。

---

## 三、Clip 规范（状态 → 动画）

| 状态 | 运动 | 参数 | 循环 |
|---|---|---|---|
| `idle` | 呼吸（scaleY 1→1.015）+ 极缓左右摆（rotate ±0.8°） | 2.6s / 6s | ∞ |
| `sleep` | 慢呼吸（1→1.03）+ 身体下沉 2px | 4.2s | ∞ |
| `happy` | 弹跳 translateY 0→-7→0 + 落地压扁 | 0.5s ×2 | 一次 |
| `love` | 轻微上浮 + 爱心飘出 | 0.9s | 一次 |
| `excited` | 快速小幅上下 3 次 | 0.28s ×3 | 一次 |
| `angry` | 左右抖动 ±2px，逐渐衰减 | 0.07s ×8 | 一次 |
| `sad` | 下沉 4px + 前倾 1.5° | 0.8s | 保持 |
| `shy` | 左右轻微扭动 + 缩小 2% | 1.2s | 一次 |
| `curious` | 歪头 rotate 4° + 回正 | 0.9s | 一次 |
| `wave` | 摆动 rotate ±3.5° | 0.55s ×3 | 一次 |
| `play` | 弹跳 + 毛线球左右滚 | 0.7s | ∞ |
| `yawn` | 后仰 + 回正 | 1.1s | 一次 |
| `market_up` | 上浮 6px + 星星上飘 | 0.8s | 一次 |
| `market_down` | 下沉 5px + 抖动 2 次 | 0.9s | 一次 |
| `crouch` / `back` / `box` / `peek` | 呼吸（同 idle，幅度减半） | 3.2s | ∞ |

**换姿态（pose switch）的节奏**：idle ↔ idle_01 每 **40–70 秒**一次，交叉淡入 0.35s。它不是动画，是"换个姿势站着"。

---

## 四、引擎结构

```
anim.js
├── CLIPS          状态 → clip 定义（motion / dur / repeat / easing）
├── apply(state)   切状态时挂对应 CSS animation，并清掉上一个
├── tick()         低频维护：随机眨眼（有帧素材时）、微事件
└── 降级链         帧序列 → 程序动效 → 静态图
```

**优先级**：`帧序列 > 程序动效`。若某状态有 `frames/`，播帧；否则用程序动效。

**性能**：所有动效用 `transform` / `opacity`（GPU 合成），不碰 `width/height/top/left`；同时运行的动画 ≤ 2 个。

---

## 五、素材管线（有素材就能用）

### GIF（最快）

把 `<状态>.gif` 放进 `assets/gifs/`，在 `assets/sprites/clips.json` 里写一行：

```json
{ "idle": { "gif": "assets/gifs/idle.gif" } }
```

引擎会直接用动图替换静态帧，不做程序动效。注意 GIF 只有 1-bit 透明，边缘会有白边/锯齿，适合快速验证，不适合最终品质。

### 帧序列（推荐）

```
assets/
  sprites/
    idle_00.png            # 单帧（现状，程序动效）
    frames/
      idle/
        idle_000.png … idle_007.png   # 8 帧 @ 10fps
      happy/
        happy_000.png … happy_005.png
    clips.json             # { "idle": { "fps": 10, "loop": true, "anchor": "bottom" } }
```

生成建议（给美术/AI 出图）：
- 每个状态单独出一张**横向条带**（8 帧 × 256px），提示词强调 `sprite strip, 8 frames, aligned, identical pose, transparent background`
- 逐帧检查脚底对齐，锚点统一在画布底部中心
- 表情差异大的状态分开出图，避免风格漂移

---

## 六、Live2D 的现实

要做 Live2D 需要：
1. 分层 PSD（头、耳、眼、嘴、身体、手臂、尾巴各一层，且被遮挡部分要补全）
2. Cubism 里绑定骨骼、画网格、做物理（尾巴/裙摆摆动）
3. 导出的 `.moc3` + 纹理，前端接 Cubism SDK（免费额度有限制）

**现有素材是平面合成图，没有分层，也没有被遮挡区域的补全**，硬做会露馅。所以路线是：先 A，再 B；如果主人愿意重新出分层素材，再上 D。

---

## 七、验收标准

1. 静置 10 秒，宠物**一直在轻微呼吸**（scaleY 变化可见，但不是换图）。
2. 点击后播放对应 clip（弹跳/抖动），结束后回到 idle 呼吸，**全程不换姿态**。
3. 40–70 秒才换一次站姿，切换有 0.35s 淡入。
4. 任意时刻同时运行的动画 ≤ 2 个，CPU 占用 < 3%。
5. 有 `frames/` 素材时自动播帧，无素材时降级到程序动效，不报错。

---

## 八、平滑动画管线（2026-12-12 落地）

**目标**：像真实小猫一样流畅，参考高星项目（gemini-chan 的 WebM 状态动画、clawd 的逐帧 GIF）。

**做法**：
1. 把 8 帧烘焙呼吸 **插值到 24 帧 @ 24fps**（相邻帧线性融合，首尾闭合）。
2. 用 Pillow 合成**动画 WebP**（带透明、24fps、3.4MB），引擎优先播 WebP（像 GIF 一样用 `<img>`），PNG 帧序列作回退。
3. 效果：待机呼吸从"10fps 跳帧"变成"24fps 顺滑"。

**素材新增**：
- `assets/sprites/frames/idle/idle.webp`（主猫，24fps）
- `assets/sprites/anime_maid/anime_idle.webp`（动漫皮肤，24fps）
- `clips.json` 支持 `webp` 字段

**包体**：Release .app = 28 MiB（Electron 版 258 MiB）；构建后 `cargo clean` 清 target。

---

## 九、切换到 Live2D（2026-12-12）

**为什么换**：平面 PNG 只能换图 + 插值，做不出连贯的呼吸、视线和物理摆动。最高星的 BongoCat（Rust + Tauri）本身就带 `bongocat-live2d-playback`，说明 Tauri 框架没问题，问题在素材格式。

**现状**：
- 渲染：PixiJS 6 + pixi-live2d-display（Cubism 4），透明 WebGL 画布叠在原宠物位置；PNG 精灵作为回退。
- 视线：Rust 每 50ms 广播全局光标 → 内置 `focusController`（头、身体、眼睛联动并自带平滑），400px 满偏。
- 动作：点击 Body 命中区播放 `TapBody`；`happy/love/cheer/market_up` 等状态映射到动作组，`shy/love` 叠加脸红参数。
- 设置：`settings.live2d` 选模型，托盘「切换 Live2D / 图片」一键切换。
- 实测：真机 WKWebView 报 `live2dReady: true`；视线左上 (−0.99, 0.99)、右下 (0.99, −0.99)；TapBody 正常播放。

**还差**：一只 Live2D 猫娘女仆模型。需要分层原画（头/耳/眼/嘴/身体/手/尾巴/裙摆各一层，被挡部分补全）+ Cubism Editor 绑骨骼和物理。这是美术工作，代码侧已就绪，模型放进 `vendor/live2d/models/` 即可。
