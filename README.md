<div align="center">
    <img src="docs/icon.png" width="180" height="180">
    <h1>DeskMaid</h1>
    <p>A cat-maid desktop pet for macOS — it keeps an eye on your stocks, your machine,<br>and every AI agent that is working for you.</p>
    <br>
    <img src="https://img.shields.io/badge/platform-macOS%2013%2B-lightgrey?logo=apple">
    <img src="https://img.shields.io/badge/stage-prototype-orange">
    <img src="https://img.shields.io/badge/sprites-61%20transparent%20PNG-pink">
    <img src="https://img.shields.io/badge/agents-Claude%20Code%20%7C%20Codex%20%7C%20Cursor%20%7C%20Alma-blueviolet">
</div>

---

**[中文说明](README_CN.md)** · **[Live prototype](https://sanshuil.github.io/DeskMaid/)**

## Screenshot

<div align="center">
    <img src="prototype/assets/shots/panel.png" width="420">
    <img src="prototype/assets/shots/detail.png" width="620">
</div>

## What it is

DeskMaid is a desktop pet that sits in the corner of your screen with a transparent,
always-on-top window. It is not just decoration — it is a status surface:

- **Stocks** — holdings P&L and a watchlist. Price up → the pet turns into the bullish
  sticker; price down → the crying one. Mood follows the market.
- **System monitor** — CPU, memory, network, battery as tiny HUD rings and cards.
- **Agent sessions** — what Claude Code / Codex / Cursor / Alma are doing right now:
  running, waiting for approval, done, or failed; with token usage and elapsed time.
- **Interaction** — click to pet, double-click to feed, drag to move, sticker replies,
  head-accessory dressing, and four companion modes.

Two panel widths share the same widgets: a **compact** card for a quick glance, and a
**detail** layout with draggable widgets that you switch to on purpose.

## Features

- Transparent, frameless, always-on-top window with **click-through** everywhere except the pet, bubbles and panels
- **21 cat poses** and **40 UI components**, all cut from a single illustrated sprite sheet into transparent PNGs
- State machine with priority preemption, cooldowns and market-event debouncing
- Menu bar paw icon to show/hide the pet, reload, or quit
- Asset pipeline scripts so the sprite sheet can be re-sliced reproducibly

## Live demo

The whole interaction prototype runs in the browser (no build step):

**https://sanshuil.github.io/DeskMaid/**

- [`prototype/desktop-pet-prototype.html`](prototype/desktop-pet-prototype.html) — the prototype itself
- [`prototype/sprites-preview.html`](prototype/sprites-preview.html) — all 61 assets on a checkerboard

## Run it locally

```bash
# 1) prototype in a browser
open prototype/desktop-pet-prototype.html

# 2) as a real desktop pet (Electron, transparent always-on-top window)
cd app
npm install
node node_modules/electron/install.js   # if npm blocked the postinstall
npm start

# 3) package a double-clickable .app
bash Scripts/build-app.sh               # -> ~/Applications/DeskMaid.app
open ~/Applications/DeskMaid.app
```

## Project layout

```
DeskMaid/
├── app/                     # Electron shell: transparent window, click-through, tray
├── prototype/               # browser prototype + all sliced assets
│   ├── index.html           # GitHub Pages landing page
│   ├── desktop-pet-prototype.html
│   ├── sprites-preview.html
│   └── assets/{sprites,components,shots,source}/
├── Scripts/                 # asset pipeline + packaging
│   ├── detect_sprites.py    # find bounding boxes on the sheet
│   ├── slice_sprites.py     # cut 21 poses with alpha
│   ├── slice_components.py  # cut 40 components + market stickers
│   └── build-app.sh         # package ~/Applications/DeskMaid.app
├── docs/
│   ├── design/              # full product design doc (IA, flows, state machine, roadmap)
│   └── research/            # survey of 40+ desktop-pet / agent-pet projects
└── .github/workflows/       # GitHub Pages deploy
```

## Docs

| Doc | Contents |
|---|---|
| [`docs/design/desktop-pet-app-design.md`](docs/design/desktop-pet-app-design.md) | Positioning, information architecture, core flows, the four modules, pet state machine, asset spec, tech choice, architecture, milestones, open questions |
| [`docs/research/desktop-pet-landscape.md`](docs/research/desktop-pet-landscape.md) | Survey of high-star desktop pet projects (clawd-on-desk, BongoCat, agentpet, gemini-chan…) |

## Status

**Design stage + running prototype.** The Electron shell proves out the windowing and
click-through behaviour; market data, system metrics and agent sessions are still mocked
in the prototype. The design doc recommends a native Swift rewrite for the real product.

## Roadmap

- [x] Sprite sheet sliced into 61 transparent PNGs
- [x] Interactive prototype (compact / detail panels, stickers, feeding, dressing)
- [x] Electron shell with click-through + tray
- [ ] Real market data (Stockbar local API / Longbridge)
- [ ] Real system metrics (IOKit / Mach)
- [ ] Agent session adapters (Claude Code, Codex, Cursor, Alma)
- [ ] Native Swift rewrite
