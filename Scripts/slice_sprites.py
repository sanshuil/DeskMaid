#!/usr/bin/env python3
"""把素材总览图切分成独立的透明 PNG 精灵。

思路：
1. 背景是纯黑 (0,0,0)。从四边洪泛判定「背景」，这样黑色女仆裙不会被抠掉。
2. 对整张图做一次连通域分析，每个前景连通域（猫本体、Zzz、爱心、星星…）
   按重心归属到唯一一个精灵框，避免相邻精灵的装饰串到别人身上。
3. 每个精灵用自己那组连通域生成 alpha，再 1px 腐蚀 + 轻微模糊做抗锯齿。

用法:
  python3 Scripts/slice_sprites.py <source.jpg> <out_dir>
"""
import sys, json, os
from collections import deque
from PIL import Image, ImageFilter

SRC = sys.argv[1] if len(sys.argv) > 1 else "sprite-sheet.jpg"
OUT = sys.argv[2] if len(sys.argv) > 2 else "prototype/assets/sprites"
BG_THRESH = 16      # 最大通道 <= 该值视为"黑背景候选"
PAD = 4             # 裁切外扩
os.makedirs(OUT, exist_ok=True)

# ---- 名称 → 检测框（由 detect_sprites.py 得到，按视觉人工命名）----
SPRITES = {
    # 第一行：基础姿态
    "idle_00":    (32, 16, 284, 300),     # 端坐，睁眼
    "idle_01":    (312, 20, 536, 304),    # 端坐，微微侧头
    "loaf_00":    (544, 92, 792, 300),    # 趴卧，歪头
    "crouch_00":  (804, 32, 1008, 308),   # 低伏，伸爪
    "back_00":    (1064, 36, 1272, 312),  # 背影
    "wave_00":    (1304, 8, 1516, 308),   # 站立挥手
    # 第二行：带情绪符号
    "sleep_00":   (12, 328, 228, 520),    # 睡觉 + Zzz + 爱心
    "happy_00":   (212, 320, 404, 512),   # 眨眼举爪
    "yawn_00":    (420, 320, 608, 512),   # 打哈欠
    "angry_00":   (628, 332, 796, 532),   # 生气
    "sad_00":     (808, 332, 972, 524),   # 哭哭
    "curious_00": (992, 320, 1168, 520),  # 好奇 + 问号
    "love_00":    (1180, 320, 1344, 508), # 爱心眼
    "shy_00":     (1348, 344, 1520, 512), # 害羞
    # 第三行：玩耍与场景
    "play_00":    (12, 544, 224, 712),    # 玩毛线球
    "relax_00":   (236, 556, 460, 708),   # 翻肚皮
    "sleep_01":   (468, 576, 708, 712),   # 蜷着睡
    "excited_00": (700, 544, 924, 712),   # 星星眼
    "content_00": (936, 576, 1124, 712),  # 眯眼满足
    "peek_00":    (1136, 512, 1284, 716), # 躲着偷看
    "box_00":     (1328, 532, 1524, 720), # 纸箱里
}


def background_mask(img):
    """从四边洪泛，标记与边框连通的近黑像素。"""
    w, h = img.size
    px = img.load()
    seen = bytearray(w * h)
    q = deque()

    def is_bg(x, y):
        r, g, b = px[x, y]
        return max(r, g, b) <= BG_THRESH

    for x in range(w):
        for y in (0, h - 1):
            i = y * w + x
            if not seen[i] and is_bg(x, y):
                seen[i] = 1; q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            i = y * w + x
            if not seen[i] and is_bg(x, y):
                seen[i] = 1; q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                i = ny * w + nx
                if not seen[i] and is_bg(nx, ny):
                    seen[i] = 1; q.append((nx, ny))
    return seen


def label_foreground(img, bg):
    """全图连通域（8 邻域），返回 [(pixels, bbox, centroid)]。"""
    w, h = img.size
    lab = [0] * (w * h)
    comps = []
    cid = 0
    for sy in range(h):
        base = sy * w
        for sx in range(w):
            i = base + sx
            if bg[i] or lab[i]:
                continue
            cid += 1
            q = deque([i]); lab[i] = cid
            pts = []
            minx = maxx = sx; miny = maxy = sy
            sx_sum = sy_sum = 0
            while q:
                j = q.popleft()
                jy, jx = divmod(j, w)
                pts.append(j)
                sx_sum += jx; sy_sum += jy
                if jx < minx: minx = jx
                if jx > maxx: maxx = jx
                if jy < miny: miny = jy
                if jy > maxy: maxy = jy
                for dy in (-1, 0, 1):
                    ny = jy + dy
                    if ny < 0 or ny >= h: continue
                    nbase = ny * w
                    for dx in (-1, 0, 1):
                        nx = jx + dx
                        if nx < 0 or nx >= w: continue
                        k = nbase + nx
                        if not bg[k] and not lab[k]:
                            lab[k] = cid; q.append(k)
            n = len(pts)
            comps.append(dict(pts=pts, box=(minx, miny, maxx, maxy),
                              cx=sx_sum / n, cy=sy_sum / n, area=n))
    return comps


# 手工修正：某些装饰在视觉上属于邻居（或只是碎片），用矩形强制改归属 / 丢弃
OVERRIDES = [
    # (x0, y0, x1, y1, owner 或 None)
    (208, 352, 246, 396, "sleep_00"),   # 睡觉猫头边的爱心，被误判给 happy_00
]
MIN_AREA = 120                          # 小于此面积的连通域视为碎片，丢弃

def assign(comps, boxes):
    """每个连通域独占归属：取与该连通域 bbox 重叠面积最大的精灵框。"""
    owner = {}
    for ci, c in enumerate(comps):
        bx0, by0, bx1, by1 = c["box"]
        best, best_score = None, -1
        for name, (x0, y0, x1, y1) in boxes.items():
            ox = min(bx1 + 1, x1) - max(bx0, x0)
            oy = min(by1 + 1, y1) - max(by0, y0)
            if ox <= 0 or oy <= 0:
                continue
            score = ox * oy
            if score > best_score:
                best, best_score = name, score
        if best:
            owner[ci] = best
    # 手工修正
    for ci, c in enumerate(comps):
        for (x0, y0, x1, y1, name) in OVERRIDES:
            if x0 <= c["cx"] <= x1 and y0 <= c["cy"] <= y1:
                if name is None:
                    owner.pop(ci, None)
                else:
                    owner[ci] = name
    return owner


def build(img, bg, comps, box, name):
    own = [c for i, c in enumerate(comps)
           if OWNER.get(i) == name and c["area"] >= MIN_AREA]
    if not own:
        return None
    # 取并集 bbox
    ax0 = min(c["box"][0] for c in own); ay0 = min(c["box"][1] for c in own)
    ax1 = max(c["box"][2] for c in own) + 1; ay1 = max(c["box"][3] for c in own) + 1
    ax0 = max(0, ax0 - PAD); ay0 = max(0, ay0 - PAD)
    ax1 = min(img.width, ax1 + PAD); ay1 = min(img.height, ay1 + PAD)

    cw, ch = ax1 - ax0, ay1 - ay0
    alpha = Image.new("L", (cw, ch), 0)
    ap = alpha.load()
    W = img.width
    for c in own:
        for p in c["pts"]:
            py, pxx = divmod(p, W)
            x, y = pxx - ax0, py - ay0
            if 0 <= x < cw and 0 <= y < ch:
                ap[x, y] = 255

    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    out = img.crop((ax0, ay0, ax1, ay1)).convert("RGBA")
    out.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        bx0 = max(0, bbox[0] - 2); by0 = max(0, bbox[1] - 2)
        bx1 = min(out.width, bbox[2] + 2); by1 = min(out.height, bbox[3] + 2)
        out = out.crop((bx0, by0, bx1, by1))
    path = os.path.join(OUT, name + ".png")
    out.save(path, optimize=True)
    return path, out.size


img = Image.open(SRC).convert("RGB")
print("background flood fill…")
bg = background_mask(img)
print("labelling components…")
comps = label_foreground(img, bg)
print(f"{len(comps)} foreground components")
OWNER = assign(comps, SPRITES)
print(f"assigned {len(OWNER)} components to {len(set(OWNER.values()))} sprites")

manifest = {}
total = 0
for name, box in SPRITES.items():
    r = build(img, bg, comps, box, name)
    if not r:
        print(f"{name}: NO COMPONENT"); continue
    path, size = r
    manifest[name] = dict(box=box, size=size, file=os.path.basename(path))
    total += os.path.getsize(path)
    print(f"{name:11s} {size[0]:4d}x{size[1]:4d}  {os.path.getsize(path)//1024:4d} KB")

with open(os.path.join(OUT, "manifest.json"), "w") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
print(f"\n{len(manifest)} sprites, total {total/1024:.0f} KB -> {OUT}")
