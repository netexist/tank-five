"""生成《坦克五连》新增战场补给的道具图标（16×16 像素，透明背景）。

原版 CHR 里没有这几样道具，这里按同样的像素体量手绘：
    radar    雷达站    —— 绿色雷达圈 + 扫描线
    crack    玻璃大炮  —— 冰蓝晶体 + 白色裂纹
    bounty   赏金协议  —— 金币 + ¥
    coolant  冷却剂    —— 蓝色雪花
    magnet   磁力回收  —— 红色马蹄磁铁
    jammer   电子干扰  —— 紫色干扰天线 + 电波

输出：assets/tanks/powerups/{name}.png
用法：python tools/make_perk_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "tanks" / "powerups"
S = 16


def canvas():
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def radar():
    im, d = canvas()
    d.ellipse((1, 1, 14, 14), outline=(47, 163, 79, 255))
    d.ellipse((5, 5, 10, 10), outline=(124, 255, 155, 255))
    d.line((8, 8, 13, 3), fill=(124, 255, 155, 255))
    d.ellipse((7, 7, 8, 8), fill=(220, 255, 230, 255))
    return im


def crack():
    im, d = canvas()
    d.polygon([(8, 1), (14, 7), (8, 14), (2, 7)],
              fill=(191, 233, 255, 255), outline=(85, 144, 176, 255))
    d.line((8, 2, 8, 13), fill=(255, 255, 255, 255))
    d.line((5, 5, 9, 8), fill=(255, 255, 255, 255))
    d.line((9, 8, 6, 11), fill=(255, 255, 255, 255))
    return im


def bounty():
    im, d = canvas()
    d.ellipse((1, 1, 14, 14), fill=(255, 213, 74, 255), outline=(138, 90, 0, 255))
    d.ellipse((3, 3, 12, 12), outline=(199, 154, 30, 255))
    d.line((8, 4, 8, 12), fill=(120, 78, 0, 255))
    d.line((5, 4, 8, 7), fill=(120, 78, 0, 255))
    d.line((11, 4, 8, 7), fill=(120, 78, 0, 255))
    d.line((5, 8, 11, 8), fill=(120, 78, 0, 255))
    d.line((5, 10, 11, 10), fill=(120, 78, 0, 255))
    return im


def coolant():
    im, d = canvas()
    c = (159, 232, 255, 255)
    d.line((8, 1, 8, 14), fill=c)
    d.line((2, 4, 13, 11), fill=c)
    d.line((2, 11, 13, 4), fill=c)
    d.line((6, 2, 8, 4), fill=c)
    d.line((10, 2, 8, 4), fill=c)
    d.line((6, 13, 8, 11), fill=c)
    d.line((10, 13, 8, 11), fill=c)
    return im


def magnet():
    im, d = canvas()
    red = (224, 90, 79, 255)
    d.arc((3, 3, 12, 14), 180, 360, fill=red, width=4)
    d.line((4, 9, 4, 13), fill=red, width=4)
    d.line((11, 9, 11, 13), fill=red, width=4)
    d.rectangle((2, 12, 5, 14), fill=(240, 240, 240, 255))
    d.rectangle((10, 12, 13, 14), fill=(240, 240, 240, 255))
    return im


def jammer():
    im, d = canvas()
    purple = (175, 130, 255, 255)
    d.line((8, 5, 8, 14), fill=purple)
    d.ellipse((7, 3, 9, 5), fill=(220, 200, 255, 255))
    d.polygon([(5, 14), (11, 14), (8, 11)], fill=purple)
    d.arc((3, 1, 8, 9), 120, 240, fill=(158, 107, 255, 255))
    d.arc((8, 1, 13, 9), 300, 420, fill=(158, 107, 255, 255))
    return im


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in [("radar", radar), ("crack", crack), ("bounty", bounty),
                     ("coolant", coolant), ("magnet", magnet), ("jammer", jammer)]:
        fn().save(OUT / (name + ".png"))
    print("perk icons generated:", ", ".join(["radar", "crack", "bounty", "coolant", "magnet", "jammer"]))


if __name__ == "__main__":
    main()
