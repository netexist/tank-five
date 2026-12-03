# -*- coding: utf-8 -*-
"""
把「推土机.png」（6 帧横排、浅灰底）切成透明序列帧，输出到 assets/tanks/bulldozer/。
- 去掉浅灰背景与地面阴影（低饱和 + 高亮度视为背景）
- 每帧按前景 bbox 裁切、四周留 4px，统一缩放到高度 100px（游戏内再缩小绘制）
用法：python tools/make_bulldozer_frames.py [源图路径]
"""
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = sys.argv[1] if len(sys.argv) > 1 else r'c:\Users\Administrator\Downloads\推土机.png'
OUT = os.path.join(ROOT, 'assets', 'tanks', 'bulldozer')
TARGET_H = 100

os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert('RGBA')
arr = np.asarray(im).astype(np.float32)
rgb = arr[..., :3]
bg = np.array([235.0, 235.0, 237.0], dtype=np.float32)

dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
mx = rgb.max(axis=2)
mn = rgb.min(axis=2)
sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0)
bright = rgb.mean(axis=2)

# 背景/地面阴影：亮且几乎无彩度
bgish = (bright > 202) & (sat < 0.075) & (dist < 60)
fg = (~bgish) & (dist > 10)
# 切分用的“硬前景”：只认有彩色或很暗的像素（车身黄/座舱蓝/履带黑），避开浅灰投影把 6 帧连成一片
hard = (sat > 0.12) | (bright < 130)

# 6 帧是等距横排：取第一/最后一个硬前景列，等分成 6 格（土堆会把相邻帧连起来，不能靠空隙切）
hcols = np.where(hard.any(axis=0))[0]
x_first, x_last = int(hcols.min()), int(hcols.max())
cell = (x_last - x_first + 1) / 6.0
runs = []
for i in range(6):
    runs.append((int(round(x_first + cell * i)), int(round(x_first + cell * (i + 1))) - 1))
print('按等距切分：', runs)

for i, (cx0, cx1) in enumerate(runs, 1):
    sub_fg = fg[:, cx0:cx1 + 1]
    rows = np.where(sub_fg.any(axis=1))[0]
    if len(rows) == 0:
        continue
    sub_cols = np.where(sub_fg.any(axis=0))[0]
    x0, x1 = cx0 + int(sub_cols.min()), cx0 + int(sub_cols.max())
    y0, y1 = int(rows.min()), int(rows.max())
    pad = 4
    x0p, x1p = max(0, x0 - pad), min(arr.shape[1] - 1, x1 + pad)
    y0p, y1p = max(0, y0 - pad), min(arr.shape[0] - 1, y1 + pad)

    crop = arr[y0p:y1p + 1, x0p:x1p + 1, :].copy()
    cdist = dist[y0p:y1p + 1, x0p:x1p + 1]
    csat = sat[y0p:y1p + 1, x0p:x1p + 1]
    cbright = bright[y0p:y1p + 1, x0p:x1p + 1]
    cbg = (cbright > 202) & (csat < 0.075) & (cdist < 60)

    # 软边 alpha：距离背景 10~28 之间渐变
    alpha = np.clip((cdist - 10.0) / 18.0, 0, 1) * 255.0
    alpha[cbg] = 0
    crop[..., 3] = alpha
    # 背景像素的颜色也一并把边缘提亮，避免白边
    crop[cbg, 0:3] = 0

    img = Image.fromarray(np.clip(crop, 0, 255).astype(np.uint8), 'RGBA')

    # 去掉切分时蹭进来的“邻帧碎屑”：面积小且贴着图像边缘的连通块直接清掉
    a = np.asarray(img)[..., 3] > 0
    h, w = a.shape
    seen = np.zeros_like(a, dtype=bool)
    for sy in range(h):
        for sx in range(w):
            if not a[sy, sx] or seen[sy, sx]:
                continue
            stack = [(sy, sx)]
            seen[sy, sx] = True
            pix = []
            while stack:
                y, x = stack.pop()
                pix.append((y, x))
                for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                    if 0 <= ny < h and 0 <= nx < w and a[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        stack.append((ny, nx))
            ys = [p[0] for p in pix]
            xs = [p[1] for p in pix]
            touch_edge = min(xs) == 0 or max(xs) == w - 1 or min(ys) == 0 or max(ys) == h - 1
            if len(pix) < 400 and touch_edge:
                for y, x in pix:
                    img.putpixel((x, y), (0, 0, 0, 0))

    # 二次裁掉全透明边（软边可能多留）
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)

    w, h = img.size
    nw = max(1, round(w * TARGET_H / h))
    img = img.resize((nw, TARGET_H), Image.LANCZOS)
    path = os.path.join(OUT, 'frame%d.png' % i)
    img.save(path)
    print('  frame%d.png  %dx%d → %dx%d' % (i, w, h, nw, TARGET_H))

print('输出目录：', OUT)
