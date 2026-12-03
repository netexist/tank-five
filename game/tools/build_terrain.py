#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把原版地形贴图复制到游戏资源，并生成水面第二帧与预览。

源素材：坦克素材/terrain/{grass,ice,water,brick,steel}.png（16×16，来自原游戏截图）
输出：gongdi5/assets/terrain/{grass,ice,water,water2,brick,steel}.png + preview.png
"""
import os

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
ROOT = os.path.dirname(os.path.dirname(GAME))
SRC = os.path.join(ROOT, "坦克素材", "terrain")
OUT = os.path.join(GAME, "assets", "terrain")
NAMES = ["grass", "ice", "water", "brick", "steel"]


def shift_h(im, dx):
    w, h = im.size
    out = Image.new("RGBA", (w, h))
    for y in range(h):
        for x in range(w):
            out.putpixel((x, y), im.getpixel(((x + dx) % w, y)))
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    for name in NAMES:
        im = Image.open(os.path.join(SRC, name + ".png")).convert("RGBA")
        im.save(os.path.join(OUT, name + ".png"))
    water = Image.open(os.path.join(SRC, "water.png")).convert("RGBA")
    shift_h(water, 4).save(os.path.join(OUT, "water2.png"))

    cell = 96
    preview = Image.new("RGBA", (6 * (cell + 12) + 12, cell + 44), (24, 28, 25, 255))
    d = ImageDraw.Draw(preview)
    for i, name in enumerate(NAMES + ["water2"]):
        im = Image.open(os.path.join(OUT, name + ".png")).resize((cell, cell), Image.NEAREST)
        x = 12 + i * (cell + 12)
        preview.alpha_composite(im, (x, 12))
        d.text((x, cell + 18), name, fill=(215, 225, 215, 255))
    preview.save(os.path.join(OUT, "preview.png"))
    print("terrain ->", OUT)


if __name__ == "__main__":
    main()
