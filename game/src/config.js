/* 坦克五连 · 配置
 * 5 类坦克 + 工程车 + 8 种敌军车辆 + 60 波两关 + 征召/军费 + 拖拽二合一。
 * 数值全部集中在这里，改这一份就能调平衡，不要散落硬编码。
 */
(function (root, factory) {
  const cfg = factory();
  if (typeof module === 'object' && module.exports) module.exports = cfg;
  else root.GD5Config = cfg;
})(typeof self !== 'undefined' ? self : this, function () {
  // 克制链：攻击方 → 被克方（克制 +20%，被克 -12%）
  const counter = {
    '穿甲': '电磁',
    '电磁': '燃烧',
    '燃烧': '破甲',
    '破甲': '速射',
    '速射': '穿甲'
  };

  // 第一关 10 波（手调）
  const STAGE1_WAVES = [
    { monkey: 6 },
    { monkey: 8 },
    { monkey: 6, rat: 4 },
    { rust: 1, monkey: 6 },
    { rat: 10 },
    { rust: 2, rotten: 4, monkey: 6 },
    { monkey: 12, rat: 6 },
    { rust: 3, rotten: 4, rat: 10 },
    { monkey: 6, rust: 2, rat: 8 },
    { rust: 4, rotten: 6, rat: 8 }
  ];

  // 第二关 50 波（第 11~60 波）：按阶段换兵种，数量随波次增长
  const STAGE2_POOLS = [
    ['monkey', 'rat'],
    ['monkey', 'rat', 'rotten'],
    ['monkey', 'rat', 'rotten', 'rust'],
    ['rat', 'rotten', 'rust', 'phantom'],
    ['rotten', 'rust', 'phantom', 'raider'],
    ['rust', 'phantom', 'raider', 'cannon'],
    ['phantom', 'raider', 'cannon', 'bastion'],
    ['rust', 'raider', 'cannon', 'bastion']
  ];

  function stage2Wave(wave) {
    const t = wave - 11; // 0 ~ 49
    const total = 8 + Math.round(t * 0.65);
    const pool = STAGE2_POOLS[Math.min(STAGE2_POOLS.length - 1, Math.floor(t / 7))];
    const spec = {};
    for (let i = 0; i < total; i++) {
      const type = pool[(i + t) % pool.length];
      spec[type] = (spec[type] || 0) + 1;
    }
    return spec;
  }

  function buildWaves() {
    const list = STAGE1_WAVES.slice();
    for (let wave = 11; wave <= 60; wave++) list.push(stage2Wave(wave));
    return list;
  }

  return {
    // 画布与网格：整块画布都是战场（16×10 = 1024×640，不再留空边）
    tile: 64,
    cols: 16,
    rows: 10,
    boardX: 0,
    boardY: 0,
    canvasW: 1024,
    canvasH: 640,

    // 经济
    baseHp: 20,
    startMoney: 5,
    waveBonus: 6,
    rewardNormal: 1,      // 击毁普通敌车 +1 军费
    rewardBossSmall: 2,   // 击毁小 Boss +2 军费
    rewardBossBig: 3,     // 击毁大 Boss +3 军费
    interestPer: 10,
    interestCap: 3,
    // 战斗收益（击毁/战利品/赏金）先记在「待入账」，清完这一波才真正加到军费上（v1.15.0 用户要求）
    incomeNextWave: true,

    // 征召：5 个位置，花 5 军费一次补 5 辆随机坦克
    recruitCost: 5,
    benchSize: 5,
    maxStar: 6,
    interWaveDelay: 20,   // 自动模式下，清完一波到下一波的间隔（秒）
    // 跨关过渡：第一关清完后先弹过关提示，玩家确认后再换图并播介绍
    stageClearAutoSeconds: 4,   // 自动模式下，过关提示停留几秒后自动进入第二关
    stageIntroSeconds: 1.8,     // 「第二关 · 敌军增援」介绍横幅持续时间
    stageIntroPrepDelay: 5,     // 自动模式下，介绍结束后隔几秒开第一波（第二关）
    recruitSpecialChance: 0.15, // 每张征召卡出「指挥坦克」的概率（特殊单位，不进普通随机池）
    recruitShovelChance: 0.01,  // 每张征召卡出「工程车」的概率（v1.13.0 起从 1/6 降到 1%）
    maxAces: 3,                 // 场上最多同时存在 3 辆指挥坦克（v1.13.0 用户要求调高）
    // 工程车专用位：默认库存 10 辆，「购买」按钮每点一次 +10（目前免费，后续改付费）
    shovelStockInit: 10,
    shovelBuyBatch: 10,
    aceHasteInterval: 0.8,      // 指挥坦克大招期间全体攻击间隔倍率（0.8 = 攻速 +25%）
    aceAuraRange: 3,            // 满级指挥坦克光环范围（格，圆形半径 3 格）
    aceAuraInterval: 1 / 1.3,   // 满级光环：3 格内友军攻速 +30%（攻击间隔 ×0.769）
    // 满级电磁坦克：子弹变成电击串，可连打另外 4 辆敌车，每串一次伤害 -10%
    teslaMaxChain: 5,           // 含首个目标的链击总数（首个 + 另外 4 辆）
    teslaMaxChainFactor: 0.9,   // 每跳一次伤害 ×0.9

    // 敌方「防弹」护盾（v1.15.0）：第二关起，普通敌车出场有概率自带护盾，持续期间免疫伤害
    enemyShieldFromWave: 11,    // 从第 11 波（第二关）开始
    enemyShieldChance: 0.25,    // 每辆普通敌车（不含 Boss）自带防弹的概率
    enemyShieldSeconds: 6,      // 防弹持续秒数

    // 重装坦克范围攻击（v1.15.0）：2★ 起命中点 4 格内全体受伤，5★ 起 9 格
    smithAoeRadius2: 4,
    smithAoeRadius5: 9,
    smithAoeFactor: 1,          // 范围伤害倍率（1 = 与单发相同）

    // 星级放大的车身像素（v1.15.0 略微收小：原来 32/48/64）
    starSizes: [31, 45, 59, 59, 59, 59],

    // 星级成长表（下标 = 星级 - 1）：2★ 射程 +1/3，3★ +2/3，5★ 大幅提升，6★ 精英形态
    starDamageMul: [1, 1.8, 3.24, 5.2, 8, 11],
    starRangeMul: [1, 4 / 3, 5 / 3, 2, 2.4, 2.8],
    starIntervalMul: [1, 0.92, 0.846, 0.78, 0.66, 0.58],

    // 战斗
    attackAnimDuration: 0.24,
    counterBonus: 1.2,
    counterPenalty: 0.88,
    // 波次血量成长：前 12 波二次曲线，之后线性（60 波时约 38 倍基础血）
    hpScalePerWave: 0.45,
    hpScaleLate: 0.11,
    hpScaleQuadWaves: 12,
    hpScaleAfter: 0.4,

    counter,
    elements: {
      '穿甲': { color: '#A8663A', label: '穿' },
      '破甲': { color: '#D4AF37', label: '破' },
      '速射': { color: '#5E8C4A', label: '速' },
      '燃烧': { color: '#8C3B2A', label: '燃' },
      '电磁': { color: '#2C4A6E', label: '电' }
    },

    // 护体：物理/法术减伤倍率，轻甲额外闪避
    armor: {
      none: { physical: 1, magic: 1 },
      heavy: { physical: 0.7, magic: 1.2 },
      light: { physical: 0.95, magic: 0.95, dodge: 0.1 }
    },

    // 编队：场上同型坦克数量达标后给全队加成
    crew: {
      three: 3,
      five: 5,
      attack3: 1.15,
      attack5: 1.3
    },

    // 不可直接部署的地形：草丛 / 冰面 / 水面 / 砖墙 / 铁墙；工程车清掉后变成部署位
    obstacleKinds: {
      grass: { name: '草丛', label: '', color: '#1B4A1A', accent: '#83D313', wall: false },
      ice: { name: '冰面', label: '', color: '#BCBCBC', accent: '#FFFFFF', wall: false },
      water: { name: '水面', label: '', color: '#233BEF', accent: '#9FFFF3', wall: false },
      brick: { name: '砖墙', label: '', color: '#A70000', accent: '#CB4F0F', wall: true },
      steel: { name: '铁墙', label: '', color: '#757575', accent: '#FFFFFF', wall: true }
    },

    // 战场补给：清完 perkWaves 里的波次后，从随机 3 个里选 1 个
    // 前 10 个图标取自原版 CHR 0x180-0x1A0；后 6 个（雷达站~电子干扰）为自绘图标（tools/make_perk_icons.py）
    perks: [
      { id: 'overtime', name: '后勤补给', desc: '军费收益上限 +2', icon: 'tank_real' },
      { id: 'veteran', name: '王牌车组', desc: '2 级及以上坦克攻击 +10%', icon: 'star_big_b' },
      { id: 'rush', name: '涡轮增压', desc: '全体攻速 +10%', icon: 'boot' },
      { id: 'helmet', name: '复合装甲', desc: '基地 +5 耐久', icon: 'shield' },
      { id: 'bonus', name: '战利品', desc: '击毁 +1 军费', icon: 'bomb_b' },
      { id: 'steady', name: '火控校准', desc: '克制伤害 +10%', icon: 'crosshair' },
      { id: 'bigstar', name: '大星', desc: '随机 1 辆场上坦克立即升 1 级', icon: 'star_big_a' },
      { id: 'boat', name: '生命补给', desc: '基地 +3 耐久', icon: 'boat' },
      { id: 'bomb', name: '全屏轰炸', desc: '下一波开场 3 秒后对全场敌车造成 120 伤害', icon: 'bomb_a' },
      { id: 'armor', name: '帽子', desc: '基地受到的伤害 -30%', icon: 'helmet' },
      { id: 'radar', name: '雷达站', desc: '全体坦克射程 +1 格（已部署与后续征召都生效）', icon: 'radar' },
      { id: 'glass', name: '玻璃大炮', desc: '全体伤害 +30%，但基地受到的伤害 +20%', icon: 'crack' },
      { id: 'bounty', name: '赏金协议', desc: '击毁 +2 军费，但敌车血量 +8%', icon: 'bounty' },
      { id: 'coolant', name: '冷却剂', desc: '接下来 3 波全体攻速 +20%，之后失效', icon: 'coolant' },
      { id: 'magnet', name: '磁力回收', desc: '每波结算额外 +4 军费', icon: 'magnet' },
      { id: 'jammer', name: '电子干扰', desc: '每波开场 8 秒内敌车移速 -30%', icon: 'jammer' }
    ],

    // 补给数值（改平衡只动这里）
    perkRadarRange: 1,
    perkGlassDamage: 1.3,
    perkGlassBaseIncoming: 1.2,
    perkBountyMoney: 2,
    perkBountyHp: 1.08,
    perkCoolantWaves: 3,
    perkCoolantInterval: 0.8,
    perkMagnetMoney: 4,
    perkJamSeconds: 8,
    perkJamSpeed: 0.7,

    workers: {
      tiler: {
        id: 'tiler', name: '主战坦克', element: '穿甲', damageType: 'physical',
        damage: 18, interval: 1.2, range: 2.5,
        color: '#A8663A', tool: '🛡️', brief: '穿甲弹，命中减速 20%',
        visual: { palette: 'brown', forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank5'], bullet: 'brick', explosion: 'white' },
        effects: { slow: { factor: 0.8, duration: 1.0 } },
        // 大招（v1.15.0）：敌方全体移速 -50%，持续 10 秒，冷却 60 秒
        ultimate: {
          name: '战场迟滞',
          desc: '敌方全体移速 -50%，持续 10 秒（冷却 60 秒）',
          cooldown: 60,
          duration: 10,
          kind: 'enemySlow',
          factor: 0.5
        }
      },
      smith: {
        id: 'smith', name: '重装坦克', element: '破甲', damageType: 'physical',
        damage: 16, interval: 1.4, range: 2.6,
        color: '#D4AF37', tool: '🔨', brief: '破甲弹 +10%，叠 2 层',
        visual: { palette: 'gray_white', forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank6'], bullet: 'steelbolt', explosion: 'gray' },
        effects: { armorBreak: { amount: 0.1, duration: 2, maxStacks: 2 } }
      },
      carpenter: {
        id: 'carpenter', name: '速射坦克', element: '速射', damageType: 'physical',
        damage: 8, interval: 0.6, range: 3.5,
        color: '#5E8C4A', tool: '🔫', brief: '机枪点射，破损 2/秒 叠 2 层',
        visual: { palette: 'green', forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank7'], bullet: 'nail', explosion: 'green' },
        effects: { bleed: { dps: 2, duration: 3, maxStacks: 2 } }
      },
      cook: {
        id: 'cook', name: '喷火坦克', element: '燃烧', damageType: 'magic',
        damage: 14, interval: 1.5, range: 3.0,
        color: '#8C3B2A', tool: '🔥', brief: '火焰溅射 + 燃烧',
        visual: { palette: 'red_white', forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank8'], bullet: 'fireball', explosion: 'orange' },
        effects: {
          splash: 1.0, splashFactor: 0.5,
          burn: { dps: 4, duration: 3, maxStacks: 3 }
        }
      },
      plumber: {
        id: 'plumber', name: '电磁坦克', element: '电磁', damageType: 'magic',
        damage: 8, interval: 1.0, range: 3.0,
        color: '#2C4A6E', tool: '⚡', brief: '电磁链 2 个 + 减速',
        visual: { palette: 'blue', forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank5'], bullet: 'waterjet', explosion: 'blue' },
        effects: {
          chain: 2, chainFactor: 0.7, chainRange: 2.5,
          slow: { factor: 0.85, duration: 1.0 }
        }
      },
      // P1 黄色指挥坦克：原版玩家 1 的黄色坦克，特殊单位，出场即 1 级形态，自带大招
      ace: {
        id: 'ace', name: '指挥坦克', element: '穿甲', damageType: 'physical',
        damage: 22, interval: 1.1, range: 2.6,
        color: '#E8C43C', tool: '🎖️', brief: 'P1 黄色指挥车，自带大招「疾风指挥」',
        visual: { palette: 'yellow', forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank5'], bullet: 'brick', explosion: 'white' },
        effects: { slow: { factor: 0.85, duration: 1.0 } },
        special: true,
        noMerge: false,   // 指挥坦克可正常合成升级（2 辆同星合并 +1 星）；6★ 解锁满级光环
        ultimate: {
          name: '疾风指挥',
          desc: '全体友军攻速 +25%，持续 20 秒（冷却 60 秒）',
          cooldown: 60,
          duration: 20
        }
      },
      shovel: {
        id: 'shovel', name: '推土机', element: '工程', damageType: 'physical',
        damage: 6, interval: 2.0, range: 1.5,
        color: '#6B7A4A', tool: '🚜', brief: '拖到砖墙/铁墙/草丛/水面上，清出部署位（不限次数）',
        effects: {}, utility: true, noMerge: true
      }
    },

    enemies: {
      monkey: {
        id: 'monkey', name: '轻型侦察车', element: '穿甲', armor: 'none',
        hp: 100, speed: 1.0, leak: 1,
        radius: 16, color: '#8B8B8B', shape: 'circle', label: '侦',
        visual: { palette: 'gray', tank: 'tank1', bullet: 'enemy', explosion: 'white' }
      },
      rotten: {
        id: 'rotten', name: '重装运兵车', element: '速射', armor: 'none',
        hp: 320, speed: 0.6, leak: 1,
        radius: 19, color: '#8B8A32', shape: 'square', label: '运',
        visual: { palette: 'green_yellow', tank: 'tank2', bullet: 'enemy', explosion: 'green' }
      },
      rust: {
        id: 'rust', name: '重型坦克', element: '破甲', armor: 'heavy',
        hp: 260, speed: 0.8, leak: 1,
        radius: 19, color: '#5A6168', shape: 'triangle', label: '重',
        visual: { palette: 'gray_dark', tank: 'tank4', bullet: 'enemy_elite', explosion: 'gray' }
      },
      rat: {
        id: 'rat', name: '高速突击车', element: '燃烧', armor: 'light',
        hp: 60, speed: 1.6, leak: 1,
        radius: 12, color: '#D9504A', shape: 'circle', label: '突',
        visual: { palette: 'red_cyan', tank: 'tank3', bullet: 'enemy', explosion: 'blue' }
      },
      // —— 第二关新增 4 种（车身用原版 shape5~8，配色用之前闲置的 4 套） ——
      phantom: {
        id: 'phantom', name: '隐袭战车', element: '电磁', armor: 'light',
        hp: 140, speed: 1.35, leak: 1,
        radius: 16, color: '#4C7FA8', shape: 'circle', label: '隐',
        visual: { palette: 'blue_cyan', tank: 'tank5', bullet: 'enemy', explosion: 'blue' }
      },
      cannon: {
        id: 'cannon', name: '攻坚炮车', element: '燃烧', armor: 'heavy',
        hp: 430, speed: 0.55, leak: 1,
        radius: 20, color: '#8C3B2A', shape: 'square', label: '攻',
        visual: { palette: 'red_blue', tank: 'tank6', bullet: 'enemy_elite', explosion: 'orange' }
      },
      raider: {
        id: 'raider', name: '掠袭战车', element: '速射', armor: 'none',
        hp: 190, speed: 1.15, leak: 1,
        radius: 17, color: '#B8503F', shape: 'triangle', label: '掠',
        visual: { palette: 'white_red', tank: 'tank7', bullet: 'enemy', explosion: 'white' }
      },
      bastion: {
        id: 'bastion', name: '要塞战车', element: '穿甲', armor: 'heavy',
        hp: 620, speed: 0.45, leak: 1,
        radius: 22, color: '#5F6B4A', shape: 'square', label: '堡',
        visual: { palette: 'green_dark', tank: 'tank8', bullet: 'enemy_elite', explosion: 'gray' }
      }
    },

    // 60 波两关：1~10 第一关（手调），11~60 第二关（程序生成，见 buildWaves）
    // 键是敌人 id，值是数量；按书写顺序出怪
    waves: buildWaves(),

    // 关卡划分（波次闭区间），HUD 与开波提示用
    stages: [
      { id: 1, name: '第一关', from: 1, to: 10 },
      { id: 2, name: '第二关', from: 11, to: 60 }
    ],

    // 清完这些波后选战场补给（补给池共 16 个，一局 10 次机会）
    perkWaves: [2, 5, 8, 11, 15, 20, 26, 32, 40, 50],

    // Boss：每波最后一个敌人；每 5 波一个大 Boss
    // 小 Boss 颜色数 = 2k-1，大 Boss = 2k（k = 第几个 5 波），最多 7 色循环
    bossPalettes: ['blue_cyan', 'red_blue', 'white_red', 'green_dark', 'green_cyan', 'red_gray', 'blue_white'],
    bossTanks: ['tank5', 'tank6', 'tank7'],
    bossBigTank: 'tank8',
    bossHpMulSmall: 4,
    bossHpMulBig: 10,
    bossCycleRateSmall: 0.2,
    bossCycleRateBig: 0.14,

    waveInterval: 0.9,

    projectile: {
      speed: 720     // 直线飞行速度（像素/秒）
    },

    // 8 个部署位（第一关，网格坐标）：都在通道相邻行，不压在砖墙营房上
    slots: [
      [4, 1], [9, 1],
      [4, 4], [8, 4], [11, 4],
      [7, 7], [8, 7], [14, 7]
    ],

    // S 形施工通道（第一关，网格坐标，首尾越界）：16×10 全场地形
    path: [
      [1, -1], [1, 2], [13, 2], [13, 5], [2, 5], [2, 8], [15, 8], [15, 9], [15, 10]
    ],

    // 两关各自的地图：路线、部署位、地形（第 11 波切到第二关时整张换掉）
    maps: {
      1: {
        // 入口：第一排第二格（第 1 列）从上往下进入；出口：最后一行最后一格（15,9）朝下离开
        path: [
          [1, -1], [1, 2], [13, 2], [13, 5], [2, 5], [2, 8], [15, 8], [15, 9], [15, 10]
        ],
        slots: [
          [4, 1], [9, 1], [4, 4], [8, 4], [11, 4], [7, 7], [8, 7], [14, 7]
        ],
        terrain: [
          { t: 'brick', x: 3, y: 6, w: 4, h: 2 }, { t: 'grass', x: 4, y: 7 },
          { t: 'brick', x: 9, y: 6, w: 4, h: 2 }, { t: 'grass', x: 10, y: 7 },
          { t: 'water', x: 6, y: 3, w: 2, h: 2 },
          { t: 'ice', x: 0, y: 0, w: 1, h: 2 },
          { t: 'ice', x: 5, y: 0, w: 2, h: 1 },
          { t: 'ice', x: 10, y: 0, w: 2, h: 1 },
          { t: 'steel', x: 0, y: 9, w: 3, h: 1 },
          { t: 'steel', x: 12, y: 0, w: 3, h: 1 },
          { t: 'steel', x: 15, y: 3 }, { t: 'steel', x: 15, y: 4 }, { t: 'steel', x: 14, y: 4 }
        ]
      },
      2: {
        // 双 U 蛇形：左侧进入 → 上 → 右 → 下 → 左 → 下 → 右 → 上 → 右下基地
        path: [
          [-1, 4], [4, 4], [4, 1], [9, 1], [9, 7], [2, 7], [2, 9], [14, 9], [14, 5], [16, 5]
        ],
        slots: [
          [1, 3], [6, 2], [10, 3], [10, 5],
          [3, 8], [5, 8], [11, 8], [15, 6]
        ],
        terrain: [
          { t: 'brick', x: 1, y: 0, w: 3, h: 2 }, { t: 'grass', x: 2, y: 1 },
          { t: 'brick', x: 12, y: 0, w: 2, h: 2 }, { t: 'grass', x: 12, y: 1 },
          { t: 'water', x: 6, y: 6, w: 3, h: 2 },
          { t: 'water', x: 0, y: 5, w: 2, h: 2 },
          { t: 'ice', x: 11, y: 2, w: 2, h: 1 },
          { t: 'ice', x: 3, y: 5, w: 2, h: 1 },
          { t: 'steel', x: 7, y: 3, w: 3, h: 1 },
          { t: 'steel', x: 12, y: 7 }, { t: 'steel', x: 12, y: 8 }, { t: 'steel', x: 13, y: 8 }
        ]
      }
    }
  };
});
