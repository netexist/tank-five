"""生成《坦克五连》P1 黄色指挥坦克的调色板与缩略图。

原版 Battle City 的 P1 玩家坦克是黄色系；现有素材包里没有黄色调色板，
这里把 brown 调色板（128×64 图集）按颜色重新映射成黄/金色，保持原版明暗层次：
    (168,16,0) 深色 → (166,110,0) 暗金
    (228,92,16) 亮色 → (255,214,74) 明黄
    (124,124,124) 履带灰 → 保持不变

输出：
    assets/tanks/atlas/yellow.png        车身后 4 种 × 8 帧（tank1~4）
    assets/tanks/atlas8/yellow.png       精英车身（tank5~8）
    assets/tanks/frames/yellow_tank1~8.png  部署区/拖拽幽灵用的 16×16 缩略图（取图集第 6 列）

用法：python tools/make_ace_assets.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TANK = ROOT / "assets" / "tanks"

# brown 调色板的三档颜色 → 黄色系（灰履带不动）
COLOR_MAP = {
    (168, 16, 0): (166, 110, 0),
    (228, 92, 16): (255, 214, 74),
    (124, 124, 124): (124, 124, 124),
}


def recolor(src: Path, dst: Path) -> None:
    im = Image.open(src).convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            px[x, y] = COLOR_MAP.get((r, g, b), (r, g, b)) + (a,)
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst)


def main() -> None:
    recolor(TANK / "atlas" / "brown.png", TANK / "atlas" / "yellow.png")
    recolor(TANK / "atlas8" / "brown.png", TANK / "atlas8" / "yellow.png")

    # 缩略图：tank1~8 各取图集第 6 列（right1），与现有 frames 保持一致
    atlas = Image.open(TANK / "atlas" / "yellow.png").convert("RGBA")
    atlas8 = Image.open(TANK / "atlas8" / "yellow.png").convert("RGBA")
    for row in range(4):
        atlas.crop((6 * 16, row * 16, 7 * 16, row * 16 + 16)).save(
            TANK / "frames" / ("yellow_tank%d.png" % (row + 1))
        )
        atlas8.crop((6 * 16, row * 16, 7 * 16, row * 16 + 16)).save(
            TANK / "frames" / ("yellow_tank%d.png" % (row + 5))
        )
    print("yellow palette + frames generated")


if __name__ == "__main__":
    main()
