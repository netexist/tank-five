# 坦克五连 · Tank Five（开源版 v1.15.3）

> 一个用原生 Canvas 写的 H5 塔防自走棋，开源出来给大家**自己休闲解压玩**。
>
> A small HTML5 Canvas tower-defense auto-battler, open-sourced for **casual fun**.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)

---

## 中文

### 这是什么

**《坦克五连》** 是一款纯前端、无联网、无内购的小游戏：
花 5 军费一次性征召 5 辆随机坦克，把坦克拖到战场上布防，同型号同星级的坦克叠在一起可以升星，守住基地、打完所有波次即可通关。玩起来类似塔防 + 自走棋，适合碎片时间随手来一局。

- 纯 Canvas 渲染，单机离线，不需要服务器、不需要账号。
- 肉鸽式玩法：每波结束从三张补给里挑一张，逐渐组合出自己的流派。
- 推土机负责清障，指挥坦克提供全队光环。

### 版本说明（重要）

| 项目 | 说明 |
|---|---|
| 本仓库开源版本 | **v1.15.3**（2026-11-25 的快照，代码与素材均为该版本） |
| 作者实际版本 | 已持续更新到 **2.40 以上**，2.0 之后的版本**完全不开源** |
| 想体验最新版 | 欢迎联系作者（GitHub [@netexist](https://github.com/netexist)，或在本仓库提 Issue 说明来意） |

> ⚠️ **截图说明**：本仓库 `screenshots/` 下的 5 张截图均是 **v2.40 版本的实机画面**，用于给大家看最新版长什么样，**不是本仓库 v1.15.3 的运行画面**（v1.15.3 的界面与美术相对朴素）。

### 截图（v2.40 实机画面）

| | |
|---|---|
| ![v2.40 截图 1](screenshots/g1.jpg) | ![v2.40 截图 2](screenshots/g2.jpg) |
| ![v2.40 截图 3](screenshots/g3.jpg) | ![v2.40 截图 4](screenshots/g4.jpg) |

![v2.40 截图 5](screenshots/g5.jpg)

### 怎么运行

1. **最简单**：直接用 Chrome / Edge 打开 `game/index.html`（双击即可）。
2. 或者起一个本地静态服务（推荐，避免个别浏览器对本地文件的限制）：

```bash
cd game
python -m http.server 8080
# 浏览器访问 http://localhost:8080
```

### 基本操作

- 点击「征召」花 5 军费获得 5 辆随机坦克；
- 把坦克从征召区拖到战场空位布防，也可以在场内拖动调整位置；
- 同型号 + 同星级的坦克叠放在同一格 → 升星（最高 6 星）；
- 每波结束从三张补给中选一张（有倒计时，超时随机选）；
- 推土机可以清掉场上的障碍格，给它留出部署位。

### 目录结构

```
.
├── game/            # 游戏本体（v1.15.3）
│   ├── index.html   # 入口，直接打开即可玩
│   ├── styles.css
│   ├── src/         # 逻辑 / 渲染 / 音频 / 配置
│   ├── assets/      # 贴图、素材
│   ├── test/        # Node 逻辑测试
│   └── tools/       # 素材处理脚本
├── screenshots/     # 5 张 v2.40 实机截图
├── CHANGELOG.md     # v1.15.3 及之前的历史更新记录
└── LICENSE          # AGPL-3.0
```

### 关于开源与许可

本项目使用 **GNU AGPL-3.0** 许可证：

- 你可以自由地学习、修改、分发本项目的代码；
- **如果你修改后把它部署成网络服务供他人使用，也必须以 AGPL-3.0 公开你修改后的完整源码**；
- 请保留原作者署名与许可证声明。

本项目**不包含** v2.0 及之后任何版本的代码、素材与策划文档；这些版本的版权归作者所有。

---

## English

### What is this

**Tank Five** is a tiny browser game (HTML5 Canvas) — a tower-defense auto-battler with **no network, no account, no in-app purchases**:
spend 5 coins to recruit 5 random tanks, drag them onto the battlefield, merge two identical tanks of the same star level to upgrade, and defend your base through all waves. A light roguelike perk draft at the end of every wave lets you build your own combo.

- Pure Canvas rendering; runs fully offline; no server or account required.
- Roguelike perk draft after each wave (pick 1 of 3).
- A bulldozer clears obstacle cells; the command tank provides an army-wide aura.

### Version notice (important)

| Item | Details |
|---|---|
| Open-sourced snapshot | **v1.15.3** (snapshot of 2026-11-25; code and assets of that version only) |
| Author's current version | Has been updated to **2.40+**; **versions after 2.0 are NOT open source** |
| Want to try the latest | Contact the author (GitHub [@netexist](https://github.com/netexist), or open an Issue in this repo) |

> ⚠️ **Screenshot notice**: the 5 screenshots under `screenshots/` are taken from **version 2.40**, just to show what the latest version looks like. They are **not** screenshots of v1.15.3 in this repository (v1.15.3 looks much simpler).

### Screenshots (from v2.40)

| | |
|---|---|
| ![v2.40 screenshot 1](screenshots/g1.jpg) | ![v2.40 screenshot 2](screenshots/g2.jpg) |
| ![v2.40 screenshot 3](screenshots/g3.jpg) | ![v2.40 screenshot 4](screenshots/g4.jpg) |

![v2.40 screenshot 5](screenshots/g5.jpg)

### How to run

1. **Easiest**: open `game/index.html` directly in Chrome / Edge.
2. Or serve it locally (recommended):

```bash
cd game
python -m http.server 8080
# open http://localhost:8080
```

### Controls

- Click **Recruit** to spend 5 coins and get 5 random tanks;
- Drag tanks from the bench onto the battlefield (and drag on the field to reposition);
- Drop an identical tank with the same star level onto another to merge and upgrade (max 6 stars);
- After each wave, pick 1 of 3 perks (a countdown auto-picks for you);
- Use the bulldozer to clear obstacle cells and open up deployment spots.

### Repository layout

```
.
├── game/            # the game itself (v1.15.3)
│   ├── index.html   # entry point, open it and play
│   ├── styles.css
│   ├── src/         # logic / rendering / audio / config
│   ├── assets/      # textures and art assets
│   ├── test/        # Node logic tests
│   └── tools/       # asset-processing scripts
├── screenshots/     # 5 in-game screenshots from v2.40
├── CHANGELOG.md     # changelog up to v1.15.3
└── LICENSE          # AGPL-3.0
```

### License

Released under the **GNU Affero General Public License v3.0 (AGPL-3.0)**:

- You may study, modify and redistribute this project freely;
- **If you modify it and make it available to others as a network service, you must also release your modified source code under AGPL-3.0**;
- Please keep the original author attribution and license notices.

This repository does **not** include any code, assets or design documents from v2.0 or later. Those versions remain copyrighted by the author.
