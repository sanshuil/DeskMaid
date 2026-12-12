#!/usr/bin/env python3
"""切出素材总览图底部的组件（气泡 / 装饰 / 道具 / 头像）以及行情涨跌两只猫。

背景同样是纯黑，沿用 slice_sprites.py 的洪泛判背景 + 1px 腐蚀 + 柔化。

用法:
  python3 Scripts/slice_components.py <sheet.jpg> <out_dir> [--market up.jpg down.jpg]
"""
import sys, json, os
from collections import deque
from PIL import Image, ImageFilter

SHEET = sys.argv[1]
OUT = sys.argv[2]
PAD = 3
BG_THRESH = 16
os.makedirs(OUT, exist_ok=True)

# ---- 组件：名称 → 总览图坐标 ----
COMPONENTS = {
    # 装饰 · 头饰与蝴蝶结
    "headband_white_00": (11, 733, 86, 782),
    "headband_white_01": (95, 731, 179, 783),
    "bow_black_00":      (188, 719, 262, 788),
    "bow_pink_00":       (268, 722, 359, 792),
    "bow_heart_00":      (367, 736, 442, 795),
    "bow_bell_00":       (451, 728, 527, 800),
    "bow_lace_00":       (542, 734, 599, 801),
    "bow_purple_00":     (604, 736, 653, 802),
    "bow_paw_00":        (656, 735, 718, 798),
    "bell_gold":         (235, 803, 289, 849),
    # 装饰 · 猫爪徽章
    "paw_pink_00":       (309, 808, 351, 848),
    "paw_pink_01":       (394, 812, 429, 849),
    "paw_pink_02":       (442, 810, 480, 849),
    "paw_black_00":      (491, 815, 526, 848),
    "paw_pink_big":      (885, 850, 942, 906),
    "paw_button":        (1233, 921, 1320, 992),
    # 道具
    "heart_pink_00":     (1047, 801, 1090, 845),
    "heart_red_big":     (309, 857, 353, 909),
    "coin_gold":         (1102, 802, 1145, 845),
    "gem_blue_00":       (1152, 809, 1192, 846),
    "gift_blue":         (1244, 802, 1293, 848),
    "crystal_wand":      (357, 856, 414, 913),
    "fish_blue":         (416, 855, 478, 900),
    "feather_pink":      (470, 863, 549, 913),
    "crystal_blue":      (577, 862, 624, 911),
    "yarn_red":          (637, 862, 686, 907),
    "gem_gold":          (997, 862, 1057, 897),
    "star_gold":         (230, 929, 276, 977),
    "gem_gold_02":       (576, 933, 631, 990),
    # 气泡贴纸（文字已烘焙在图里）
    "bubble_zhuren":     (734, 730, 868, 783),
    "bubble_lai":        (892, 731, 1014, 781),
    "bubble_play":       (734, 790, 899, 847),
    "bubble_goodnight":  (911, 786, 1032, 838),
    "bubble_heart":      (733, 847, 868, 900),
    # 头像
    "avatar_round":      (1039, 733, 1098, 791),
    "avatar_flower":     (673, 914, 824, 1024),
    # 状态条
    "bar_pink":          (328, 930, 447, 950),
    "bar_blue":          (328, 955, 447, 1000),
}


def background_mask(img):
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


def cut(img, box, name, outdir=OUT):
    x0, y0, x1, y1 = box
    x0 = max(0, x0 - PAD); y0 = max(0, y0 - PAD)
    x1 = min(img.width, x1 + PAD); y1 = min(img.height, y1 + PAD)
    tile = img.crop((x0, y0, x1, y1)).convert("RGB")
    bg = background_mask(tile)
    alpha = Image.new("L", tile.size, 255)
    ap = alpha.load()
    for y in range(tile.height):
        row = y * tile.width
        for x in range(tile.width):
            if bg[row + x]:
                ap[x, y] = 0
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.5))
    out = tile.convert("RGBA")
    out.putalpha(alpha)
    bbox = alpha.point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        out = out.crop((max(0, bbox[0] - 1), max(0, bbox[1] - 1),
                        min(out.width, bbox[2] + 1), min(out.height, bbox[3] + 1)))
    path = os.path.join(outdir, name + ".png")
    out.save(path, optimize=True)
    return path, out.size


sheet = Image.open(SHEET).convert("RGB")
manifest = {}
total = 0
for name, box in COMPONENTS.items():
    p, size = cut(sheet, box, name)
    manifest[name] = dict(box=box, size=size)
    total += os.path.getsize(p)
    print(f"{name:20s} {size[0]:3d}x{size[1]:3d}  {os.path.getsize(p)//1024:3d} KB")

# 行情涨跌两只猫（独立文件）
if "--market" in sys.argv:
    i = sys.argv.index("--market")
    for name, path in (("market_up_00", sys.argv[i + 1]), ("market_down_00", sys.argv[i + 2])):
        im = Image.open(path).convert("RGB")
        p, size = cut(im, (0, 0, im.width, im.height), name)
        manifest[name] = dict(box=(0, 0, im.width, im.height), size=size)
        total += os.path.getsize(p)
        print(f"{name:20s} {size[0]:3d}x{size[1]:3d}  {os.path.getsize(p)//1024:3d} KB")

with open(os.path.join(OUT, "manifest.json"), "w") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
print(f"\n{len(manifest)} components, total {total/1024:.0f} KB -> {OUT}")
