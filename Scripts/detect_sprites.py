#!/usr/bin/env python3
"""探测素材总览图里每个精灵的边界框（连通域分析）。

用法: python3 Scripts/detect_sprites.py <source.jpg> [--json out.json]
"""
import sys, json
from collections import deque
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "sprite-sheet.jpg"
THRESH = 14          # 与纯黑背景的区分阈值（最大通道）
SCALE = 4            # 降采样倍数，加速连通域

im = Image.open(SRC).convert("RGB")
W, H = im.size
px = im.load()

# 降采样后的二值图
sw, sh = W // SCALE, H // SCALE
grid = bytearray(sw * sh)
for y in range(sh):
    base = y * SCALE
    for x in range(sw):
        # 取块内最大亮度，避免漏掉细线
        mx = 0
        for dy in range(0, SCALE, 2):
            for dx in range(0, SCALE, 2):
                r, g, b = px[x * SCALE + dx, base + dy]
                m = r if r > g else g
                m = m if m > b else b
                if m > mx:
                    mx = m
                    if mx > THRESH:
                        break
            if mx > THRESH:
                break
        if mx > THRESH:
            grid[y * sw + x] = 1

# 连通域（8 邻域）
labels = [0] * (sw * sh)
comps = []
cur = 0
for sy in range(sh):
    for sx in range(sw):
        i = sy * sw + sx
        if not grid[i] or labels[i]:
            continue
        cur += 1
        q = deque([i])
        labels[i] = cur
        minx = maxx = sx
        miny = maxy = sy
        area = 0
        while q:
            j = q.popleft()
            jy, jx = divmod(j, sw)
            area += 1
            if jx < minx: minx = jx
            if jx > maxx: maxx = jx
            if jy < miny: miny = jy
            if jy > maxy: maxy = jy
            for dy in (-1, 0, 1):
                ny = jy + dy
                if ny < 0 or ny >= sh:
                    continue
                for dx in (-1, 0, 1):
                    nx = jx + dx
                    if nx < 0 or nx >= sw:
                        continue
                    k = ny * sw + nx
                    if grid[k] and not labels[k]:
                        labels[k] = cur
                        q.append(k)
        comps.append(dict(area=area, box=(minx, miny, maxx, maxy)))

# 放大回原图坐标
for c in comps:
    x0, y0, x1, y1 = c["box"]
    c["box"] = (x0 * SCALE, y0 * SCALE, (x1 + 1) * SCALE, (y1 + 1) * SCALE)
    c["w"] = c["box"][2] - c["box"][0]
    c["h"] = c["box"][3] - c["box"][1]
    c["area_px"] = c["area"] * SCALE * SCALE

comps.sort(key=lambda c: (c["box"][1] // 40, c["box"][0]))
big = [c for c in comps if c["area_px"] > 4000]
print(f"image {W}x{H}, components={len(comps)}, big={len(big)}")
for i, c in enumerate(big):
    print(i, c["box"], f'{c["w"]}x{c["h"]}', c["area_px"])

if "--json" in sys.argv:
    out = sys.argv[sys.argv.index("--json") + 1]
    with open(out, "w") as f:
        json.dump(big, f, ensure_ascii=False, indent=1)
    print("written", out)
