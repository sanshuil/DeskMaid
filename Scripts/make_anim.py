#!/usr/bin/env python3
"""把 AI 生成的 N 格动画条带处理成桌宠动画：
   切格(黑底/白底抠透明) → 对齐 → 线性插值到 24 帧 → 动画 WebP + PNG 回退帧。

用法:
  python3 Scripts/make_anim.py <strip.png> <cells> <输出状态名> [--bg black|white] [--fps 24]
  输出到 prototype/assets/sprites/frames/<状态>/<状态>.webp 与 <状态>_NNN.png
"""
import json, os, sys, shutil
from collections import deque
from PIL import Image, ImageFilter

STRIP = sys.argv[1]
CELLS = int(sys.argv[2])
STATE = sys.argv[3]
def flag(name, default):
    for i, a in enumerate(sys.argv):
        if a == name:
            return sys.argv[i + 1] if i + 1 < len(sys.argv) else default
        if a.startswith(name + "="):
            return a.split("=", 1)[1]
    return default

BG = flag("--bg", "black")
FPS = int(flag("--fps", "24"))

ROOT = os.path.join(os.path.dirname(__file__), "..", "prototype", "assets", "sprites")
OUT = os.path.join(ROOT, "frames", STATE)


def is_bg(px, x, y, w):
    r, g, b, a = px[x, y]
    if a < 30:
        return True
    return (max(r, g, b) < 20) if BG == "black" else (min(r, g, b) > 235)


def cut(tile):
    w, h = tile.size
    px = tile.load()
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_bg(px, x, y, w) and not seen[y * w + x]:
                seen[y * w + x] = 1; q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg(px, x, y, w) and not seen[y * w + x]:
                seen[y * w + x] = 1; q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and is_bg(px, nx, ny, w):
                seen[ny * w + nx] = 1; q.append((nx, ny))
    alpha = Image.new("L", (w, h), 255)
    ap = alpha.load()
    for y in range(h):
        for x in range(w):
            if seen[y * w + x]:
                ap[x, y] = 0
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    out = tile.copy()
    out.putalpha(alpha)
    bb = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    return out.crop(bb) if bb else out


def main():
    im = Image.open(STRIP).convert("RGBA")
    W, H = im.size
    cw = W // CELLS
    cells = [cut(im.crop((i * cw, 0, (i + 1) * cw, H))) for i in range(CELLS)]
    # 统一画布（居中贴底）
    W2 = max(c.width for c in cells)
    H2 = max(c.height for c in cells)
    canv = []
    for c in cells:
        base = Image.new("RGBA", (W2, H2), (0, 0, 0, 0))
        base.paste(c, ((W2 - c.width) // 2, H2 - c.height))
        canv.append(base)
    # 线性插值到 24 帧（首尾闭合）
    steps = 24 // CELLS
    frames = []
    for k in range(CELLS):
        a, b = canv[k], canv[(k + 1) % CELLS]
        for j in range(steps):
            frames.append(a if j == 0 else Image.blend(a, b, j / steps))
    if len(frames) < 24:
        # 补足 24 帧：每对之间再插
        while len(frames) < 24:
            extra = []
            for i in range(len(frames)):
                extra.append(frames[i])
                if i + 1 < len(frames):
                    extra.append(Image.blend(frames[i], frames[i + 1], 0.5))
            frames = extra
        frames = frames[:24]
    shutil.rmtree(OUT, ignore_errors=True)
    os.makedirs(OUT, exist_ok=True)
    for i, f in enumerate(frames):
        f.save(f"{OUT}/{STATE}_{i:03d}.png", optimize=True)
    frames[0].save(
        f"{OUT}/{STATE}.webp", save_all=True, append_images=frames[1:],
        duration=1000 / FPS, loop=0, lossless=True,
    )
    # 更新 clips.json
    clips_path = os.path.join(ROOT, "clips.json")
    clips = json.load(open(clips_path)) if os.path.exists(clips_path) else {}
    clips[STATE] = {"webp": f"assets/sprites/frames/{STATE}/{STATE}.webp",
                    "count": len(frames), "fps": FPS, "loop": True}
    json.dump(clips, open(clips_path, "w"), ensure_ascii=False, indent=1)
    total = sum(os.path.getsize(f"{OUT}/{STATE}_{i:03d}.png") for i in range(len(frames)))
    print(f"{STATE}: {len(frames)} 帧 @{FPS}fps, PNG {total//1024} KB, "
          f"WebP {os.path.getsize(f'{OUT}/{STATE}.webp')//1024} KB")


if __name__ == "__main__":
    main()
