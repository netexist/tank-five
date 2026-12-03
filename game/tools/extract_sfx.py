#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把从 NES 原版 ROM 抓到的两段 APU 波形裁成游戏用音效，写成 src/sfx-data.js。

流程（抓取那一步在 Node 里做，本机一次性）：
  npm i jsnes
  node capture.mjs play 3600            # SOLO=sq1  只录方波1（开炮）
  node capture.mjs play 2400            # SOLO=noise 只录噪声+三角（爆炸）
  —— 开炮取 8.66s 附近；爆炸取 32.78s 附近（玩家坦克被摧毁那一帧）

本脚本只做：自动找起点/终点 → 归一化 → 5ms 淡入 / 40ms 淡出 → 降到 22050Hz →
16bit 单声道 → base64，写进 src/sfx-data.js（游戏启动时用 WebAudio 解码，
不放外部文件，双击 index.html 也能出声）。
"""
import os
import sys
import wave
import base64
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.dirname(HERE)
OUT_JS = os.path.join(GAME, "src", "sfx-data.js")

SHOT_SRC = sys.argv[1] if len(sys.argv) > 1 else r"E:\AI\tmp\nes-audio\out\audio-play-sq1.wav"
BOOM_SRC = sys.argv[2] if len(sys.argv) > 2 else r"E:\AI\tmp\nes-audio\out\audio-play-noise.wav"


def load(path):
    w = wave.open(path)
    sr = w.getframerate()
    data = np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0
    return data, sr


def slice_sec(seg, sr, a, b):
    """按秒取固定窗口（抓取时已经确认过起点，固定窗口比自动裁剪稳）。"""
    return seg[max(0, int(a * sr)):min(len(seg), int(b * sr))]


def prep(seg, sr, target_peak=0.86):
    seg = seg.astype(np.float32)
    seg = seg - float(np.mean(seg[-200:]))          # 去掉尾部直流
    peak = float(np.abs(seg).max())
    if peak > 0:
        seg = seg * (target_peak / peak)
    # 5ms 淡入 / 40ms 淡出，避免爆音
    n_in = max(1, int(0.005 * sr))
    n_out = max(1, int(0.04 * sr))
    seg[:n_in] *= np.linspace(0, 1, n_in, dtype=np.float32)
    seg[-n_out:] *= np.linspace(1, 0, n_out, dtype=np.float32)
    # 44.1k → 22.05k：先 2 点平均做简易抗混叠，再隔点抽取
    seg = (seg[:-1:2] + seg[1::2]) / 2 if sr == 44100 else seg
    return np.clip(seg, -1, 1)


def to_b64(seg):
    return base64.b64encode((seg * 32767).astype("<i2").tobytes()).decode("ascii")


shot_raw, sr1 = load(SHOT_SRC)
boom_raw, sr2 = load(BOOM_SRC)
# 开炮：8.655s 起响，约 0.2s 衰减完；爆炸：32.78s 起响，约 0.5s 收尾
shot = prep(slice_sec(shot_raw, sr1, 8.655, 8.900), sr1)
boom = prep(slice_sec(boom_raw, sr2, 32.740, 33.300), sr2)
print("shot %.3fs (%d samples) / boom %.3fs (%d samples)" % (
    len(shot) / 22050.0, len(shot), len(boom) / 22050.0, len(boom)))

js = """/* 坦克五连 · 原版音效（Battle City NES ROM 的 APU 原始波形）
 * shoot = 开炮（方波下滑音）；boom = 坦克被摧毁（噪声爆炸）
 * 22050Hz / 16bit / 单声道 / base64；由 tools/extract_sfx.py 生成，请勿手改。
 */
window.GD5SfxData = {
  rate: 22050,
  shoot: '%s',
  boom: '%s'
};
""" % (to_b64(shot), to_b64(boom))
os.makedirs(os.path.dirname(OUT_JS), exist_ok=True)
with open(OUT_JS, "w", encoding="utf-8") as f:
    f.write(js)
print("写出", OUT_JS, len(js), "字节")
