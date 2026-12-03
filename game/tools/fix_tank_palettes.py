"""修正坦克图集里「只有两种颜色」的调色板（原版调色板表里存在重复色，
在绿色战场上会显得像缺了一层颜色）。只重绘指定的调色板，其余图集保持不动。

用法：python tools/fix_tank_palettes.py
数据源：坦克素材/chr/chr_bank0.bin（由 坦克素材/tools/extract_tanks.py 生成）
输出：assets/tanks/atlas/<名字>.png、atlas8/<名字>.png，以及我方调色板的 frames 缩略图
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
CHR_PATH = ROOT.parents[1] / "坦克素材" / "chr" / "chr_bank0.bin"
TANK = ROOT / "assets" / "tanks"
SRC_TANK = ROOT.parents[1] / "坦克素材"

# 标准 NES 2C02 调色板（与 坦克素材/tools/extract_tanks.py 一致）
NES_RGB = [
    0x7C7C7C, 0x0000FC, 0x0000BC, 0x4428BC, 0x940084, 0xA80020, 0xA81000, 0x881400,
    0x503000, 0x007800, 0x006800, 0x005800, 0x004058, 0x000000, 0x000000, 0x000000,
    0xBCBCBC, 0x0078F8, 0x0058F8, 0x6844FC, 0xD800CC, 0xE40058, 0xF83800, 0xE45C10,
    0xAC7C00, 0x00B800, 0x00A800, 0x00A844, 0x008888, 0x000000, 0x000000, 0x000000,
    0xF8F8F8, 0x3CBCFC, 0x6888FC, 0x9878F8, 0xF878F8, 0xF85898, 0xF87858, 0xFCA044,
    0xF8B800, 0xB8F818, 0x58D854, 0x58F898, 0x00E8D8, 0x787878, 0x000000, 0x000000,
    0xFCFCFC, 0xA4E4FC, 0xB8B8F8, 0xD8B8F8, 0xF8B8F8, 0xF8A4C0, 0xF0D0B0, 0xFCE0A8,
    0xF8D878, 0xD8F878, 0xB8F8B8, 0xB8F8D8, 0x00FCFC, 0xF8D8F8, 0x000000, 0x000000,
]

# 修正后的调色板：第 1 色=车身，第 2 色=暗部，第 3 色=履带/高光；三色必须互不相同
FIX = {
    "gray_white": (0x0F, 0x00, 0x0F, 0x30),   # 钢灰车体 + 黑暗部 + 白履带
    "gray_dark":  (0x0F, 0x00, 0x0F, 0x10),   # 深灰 + 黑暗部 + 浅灰履带
    "red_white":  (0x0F, 0x16, 0x06, 0x30),   # 红车体 + 暗红 + 白履带
    "red_cyan":   (0x0F, 0x16, 0x06, 0x3C),   # 红车体 + 暗红 + 青履带
    "red_blue":   (0x0F, 0x16, 0x06, 0x12),   # 红车体 + 暗红 + 蓝履带
    "red_gray":   (0x0F, 0x16, 0x06, 0x10),   # 红车体 + 暗红 + 浅灰履带
    "blue":       (0x0F, 0x12, 0x02, 0x10),   # 蓝车体 + 深蓝 + 浅灰履带
    "blue_cyan":  (0x0F, 0x12, 0x02, 0x3C),   # 蓝车体 + 深蓝 + 青履带
    "blue_white": (0x0F, 0x12, 0x02, 0x30),   # 蓝车体 + 深蓝 + 白履带
    "green_cyan": (0x0F, 0x29, 0x09, 0x3C),   # 绿车体 + 暗绿 + 青履带
    "white_red":  (0x0F, 0x30, 0x10, 0x16),   # 白车体 + 浅灰暗部 + 红履带
}

# 我方 6 种调色板需要同步部署区缩略图
ALLY = ["brown", "gray_white", "green", "red_white", "blue", "yellow"]

SHAPES4 = [0x00, 0x20, 0x40, 0x60]
SHAPES8 = [0x80, 0xA0, 0xC0, 0xE0]
DIRS = [0x00, 0x08, 0x10, 0x18]
FRAMES = [0x00, 0x04]


def decode(chr_data, index):
    off = index * 16
    tile = [[0] * 8 for _ in range(8)]
    for y in range(8):
        lo = chr_data[off + y]
        hi = chr_data[off + y + 8]
        for x in range(8):
            bit = 7 - x
            tile[y][x] = ((lo >> bit) & 1) | (((hi >> bit) & 1) << 1)
    return tile


def rgba(index, palette):
    if index == 0:
        return (0, 0, 0, 0)
    rgb = NES_RGB[palette[index] & 0x3F]
    return ((rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF, 255)


def render(chr_data, n, palette):
    img = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
    px = img.load()
    for ti, ox, oy in [(n, 0, 0), (n + 2, 8, 0), (n + 1, 0, 8), (n + 3, 8, 8)]:
        tile = decode(chr_data, ti)
        for y in range(8):
            for x in range(8):
                v = tile[y][x]
                if v:
                    px[ox + x, oy + y] = rgba(v, palette)
    return img


def build_atlas(chr_data, palette, bases):
    atlas = Image.new("RGBA", (128, 16 * len(bases)), (0, 0, 0, 0))
    for row, base in enumerate(bases):
        col = 0
        for doff in DIRS:
            for foff in FRAMES:
                atlas.alpha_composite(render(chr_data, base + doff + foff, palette), (col * 16, row * 16))
                col += 1
    return atlas


def main():
    chr_data = CHR_PATH.read_bytes()
    for name, pal in FIX.items():
        a4 = build_atlas(chr_data, pal, SHAPES4)
        a8 = build_atlas(chr_data, pal, SHAPES8)
        for target in [TANK / "atlas" / (name + ".png"), SRC_TANK / "atlas" / (name + ".png")]:
            target.parent.mkdir(parents=True, exist_ok=True)
            a4.save(target)
        for target in [TANK / "atlas8" / (name + ".png"), SRC_TANK / "atlas8" / (name + ".png")]:
            target.parent.mkdir(parents=True, exist_ok=True)
            a8.save(target)
        # 部署区缩略图（只给我方会用到的调色板）
        if name in ALLY:
            for i, atlas in enumerate([a4, a8]):
                for row in range(4):
                    tank_no = row + 1 + i * 4
                    crop = atlas.crop((6 * 16, row * 16, 7 * 16, row * 16 + 16))
                    crop.save(TANK / "frames" / ("%s_tank%d.png" % (name, tank_no)))
        print("fixed", name)


if __name__ == "__main__":
    main()
