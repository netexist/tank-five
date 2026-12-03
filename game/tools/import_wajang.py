"""把用户提供的两张 1440×2560 瓦匠图处理成游戏可用的 64px 透明 PNG。

问题：原图是 RGBA，但 alpha 全是 255，背景是一张「白色/浅灰棋盘格」被烤进画面里，
直接接进游戏会带棋盘格。这里用「从边缘泛洪填充」去掉背景，保留人物内部的白色衣服。

用法：
    python tools/import_wajang.py
输出：
    assets/tiler_a.png    瓦匠1，裁掉背景后缩到 64px 高
    assets/tiler_b.png    瓦匠2，裁掉背景后缩到 64px 高
    assets/tiler_compare.png 两张并排的 256px 预览（深色底，方便检查边缘）
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT.parent / "素材库"
OUT_DIR = ROOT / "assets"
TARGET_HEIGHT = 64


def remove_checkerboard(src: Path) -> Image.Image:
    """从四边泛洪填充掉棋盘格背景，返回裁好边、带透明通道的 RGBA。

    做法：
    1. 先做一张「背景候选」二值图：RGB 都很亮、且几乎没有饱和度 → 255；
    2. 从四边所有边框点泛洪，把与边框连通的候选区标成 128；
    3. 只有 128 的区域变透明；人物衣服里的白色因为被黑描边包住，不会和边框连通，所以保留。
    """
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    px = im.load()

    bg = Image.new("L", (w, h), 0)
    bp = bg.load()
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            mn = min(r, g, b)
            mx = max(r, g, b)
            if mn > 200 and mx - mn < 22:
                bp[x, y] = 255

    # 从四边所有边框点泛洪（每 64px 一个种子，覆盖多条独立背景区）
    seeds = []
    for x in range(0, w, 64):
        seeds.append((x, 0))
        seeds.append((x, h - 1))
    for y in range(0, h, 64):
        seeds.append((0, y))
        seeds.append((w - 1, y))
    for seed in seeds:
        if bp[seed] == 255:
            ImageDraw.floodfill(bg, seed, 128, thresh=0)

    # 128 → 透明；0/255 → 不透明
    alpha = bg.point(lambda v: 0 if v == 128 else 255)
    alpha = alpha.filter(ImageFilter.MinFilter(3))  # 收 1 像素，去白边

    # 透明像素的 RGB 一起清成 0，避免缩放时白边渗出
    black = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out = Image.composite(im, black, alpha)

    bbox = out.getbbox()
    if bbox:
        out = out.crop(bbox)
    return out


def make_compare(previews: list[Image.Image]) -> None:
    canvas = Image.new("RGBA", (620, 300), (27, 33, 29, 255))
    x = 20
    for im in previews:
        scale = 256 / im.height
        pw = max(1, round(im.width * scale))
        big = im.resize((pw, 256), Image.NEAREST)
        canvas.alpha_composite(big, (x, 22))
        x += pw + 40
    canvas.save(OUT_DIR / "tiler_compare.png")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    names = [("瓦匠1.png", "tiler_a.png"), ("瓦匠2.png", "tiler_b.png")]
    previews = []
    for src_name, out_name in names:
        src = SRC_DIR / src_name
        im = remove_checkerboard(src)
        original = im.size
        new_w = max(1, round(im.width * TARGET_HEIGHT / im.height))
        im = im.resize((new_w, TARGET_HEIGHT), Image.LANCZOS)
        im.save(OUT_DIR / out_name)
        previews.append(im)
        alpha = im.getchannel("A")
        transparent = alpha.histogram()[0]
        print(f"{src_name} -> {out_name}: 原裁切 {original} -> 输出 {im.size}, 透明像素 {transparent}/{new_w * TARGET_HEIGHT}")
    make_compare(previews)
    print("saved compare:", OUT_DIR / "tiler_compare.png")


if __name__ == "__main__":
    main()
