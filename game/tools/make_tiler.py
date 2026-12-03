"""生成《工地五杰》M1 的 16×16 瓦匠像素图。

用法：
    python tools/make_tiler.py
输出：
    assets/tiler.png         16×16 RGBA，透明背景，游戏里直接用
    assets/tiler_preview.png 128×128 预览图（NEAREST 放大，方便肉眼检查）

注意：
- 游戏贴图必须用 PNG，BMP 会丢透明通道（透明区域变黑）。
- 砖头要贴着手（手在 x=8，砖在 x=9~10），不要悬空。
"""
from pathlib import Path

from PIL import Image

TRANSPARENT = (0, 0, 0, 0)
HELMET_BROWN = (168, 102, 58)   # #A8663A 赭石安全帽 / 衣服
SKIN = (222, 170, 120)          # 手
BRICK_RED = (180, 60, 40)       # 砖头

# 16×16 像素：1=帽子/衣服，0=透明
DATA = [
    [0,0,0,0,1,1,1,1,0,0,0,0,0,0,0,0],
    [0,0,0,1,1,1,1,1,1,0,0,0,0,0,0,0],
    [0,0,1,1,1,1,1,1,1,1,1,0,0,0,0,0],
    [0,0,1,0,1,1,1,1,0,1,0,0,0,0,0,0],
    [0,0,1,1,1,1,1,1,1,1,0,0,0,0,0,0],
    [0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0],
    [0,0,0,1,1,1,1,0,0,0,0,0,0,0,0,0],
    [0,0,0,1,0,0,0,1,0,0,0,0,0,0,0,0],
    [0,0,0,1,0,0,0,1,0,0,0,0,0,0,0,0],
    [0,0,0,1,1,1,1,1,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,1,1,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
]


def main() -> None:
    img = Image.new("RGBA", (16, 16), TRANSPARENT)
    for y, row in enumerate(DATA):
        for x, value in enumerate(row):
            if value == 1:
                img.putpixel((x, y), HELMET_BROWN)

    # 右手：贴着身体右边缘（身体到 x=7）
    img.putpixel((8, 7), SKIN)
    img.putpixel((8, 8), SKIN)
    # 砖头：2×2，紧贴手，不再悬空
    for x in (9, 10):
        for y in (7, 8):
            img.putpixel((x, y), BRICK_RED)

    out_dir = Path(__file__).resolve().parents[1] / "assets"
    out_dir.mkdir(parents=True, exist_ok=True)

    png_path = out_dir / "tiler.png"
    img.save(png_path)

    # 8 倍 NEAREST 预览，方便肉眼检查
    img.resize((128, 128), Image.NEAREST).save(out_dir / "tiler_preview.png")

    print("saved:", png_path)
    print("mode:", img.mode, "size:", img.size)
    print("bbox:", img.getbbox())
    print("transparent(0,0):", img.getpixel((0, 0)))
    print("hand(8,7):", img.getpixel((8, 7)))
    print("brick(9,7):", img.getpixel((9, 7)))


if __name__ == "__main__":
    main()
