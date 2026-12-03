/* 坦克五连 · 纯逻辑层
 * 不依赖 canvas / DOM，方便用 Node 直接跑模拟测试。
 * 征召：5 个部署位，花 5 军费一次补 5 辆随机坦克；两辆相同（同型同级）拖到一起升级。
 * 工程车：拖到砖墙/铁墙/草丛/水面上清出部署位（最多 4 个），清完消耗。
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const cfg = isNode ? require('./config.js') : root.GD5Config;
  const api = factory(cfg);
  if (isNode) module.exports = api;
  else root.GD5Sim = api;
})(typeof self !== 'undefined' ? self : this, function (CONFIG) {
  let nextId = 1;

  // 网格坐标 → 像素坐标（取格子中心）
  function gridToPixel(gx, gy) {
    return {
      x: CONFIG.boardX + (gx + 0.5) * CONFIG.tile,
      y: CONFIG.boardY + (gy + 0.5) * CONFIG.tile
    };
  }

  // 把折线路径拆成带长度的线段，便于按「走了多远」取坐标
  function buildPath(points) {
    const pts = points.map(([gx, gy]) => gridToPixel(gx, gy));
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      segs.push({ a, b, len, start: total });
      total += len;
    }
    return { pts, segs, total };
  }

  function pointAt(path, dist) {
    if (dist <= 0) return { x: path.pts[0].x, y: path.pts[0].y };
    for (const s of path.segs) {
      if (dist <= s.start + s.len) {
        const t = (dist - s.start) / s.len;
        return {
          x: s.a.x + (s.b.x - s.a.x) * t,
          y: s.a.y + (s.b.y - s.a.y) * t
        };
      }
    }
    const last = path.pts[path.pts.length - 1];
    return { x: last.x, y: last.y };
  }

  // 点到线段距离，用来判断某个格子是不是施工通道
  function pointSegmentDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function isPathCell(g, gx, gy) {
    const p = gridToPixel(gx, gy);
    for (const s of g.path.segs) {
      if (pointSegmentDist(p.x, p.y, s.a.x, s.a.y, s.b.x, s.b.y) <= CONFIG.tile * 0.45) return true;
    }
    return false;
  }

  function dugCount(g) {
    let n = 0;
    for (const s of g.slots) if (s.dug) n += 1;
    return n;
  }

  function cellKey(gx, gy) {
    return gx + ',' + gy;
  }

  function obstacleAt(g, gx, gy) {
    return g.obstacles[cellKey(gx, gy)] || null;
  }

  // 工程车能不能在这块地清障：必须有地形、不是通道、不是已有部署位（不限次数）
  function canDig(g, gx, gy) {
    if (!Number.isInteger(gx) || !Number.isInteger(gy)) return false;
    if (gx < 0 || gx >= CONFIG.cols || gy < 0 || gy >= CONFIG.rows) return false;
    if (g.slots.some(s => s.gx === gx && s.gy === gy)) return false;
    if (isPathCell(g, gx, gy)) return false;
    if (!obstacleAt(g, gx, gy)) return false;
    // 指挥基地正上方留空，避免新部署位和基地告示牌/耐久条叠在一起
    const base = g.baseCell || CONFIG.path[CONFIG.path.length - 2];
    if (gx === base[0] && gy === base[1] - 1) return false;
    return true;
  }

  function digSlot(g, gx, gy) {
    const p = gridToPixel(gx, gy);
    const slot = { index: g.slots.length, gx, gy, x: p.x, y: p.y, worker: null, dug: true };
    g.slots.push(slot);
    return slot;
  }

  // 编队：统计场上同型坦克数量，3 辆 +15%，5 辆 +30% 并触发专属效果
  function syncCrew(g) {
    const counts = {};
    for (const id of Object.keys(CONFIG.workers)) counts[id] = 0;
    for (const w of g.workers) {
      if (counts[w.type] !== undefined) counts[w.type] += 1;
    }
    const three = (CONFIG.crew && CONFIG.crew.three) || 3;
    const five = (CONFIG.crew && CONFIG.crew.five) || 5;
    const tier = {};
    let attack = 1;
    for (const id of Object.keys(counts)) {
      const n = counts[id];
      tier[id] = n >= five ? 5 : (n >= three ? 3 : 0);
      if (tier[id] === 5) attack = Math.max(attack, (CONFIG.crew && CONFIG.crew.attack5) || 1.3);
      else if (tier[id] === 3) attack = Math.max(attack, (CONFIG.crew && CONFIG.crew.attack3) || 1.15);
    }
    g.crew = counts;
    g.crewTier = tier;
    g.crewAttack = attack;

    // 主战坦克满编队：基地 +10 耐久；复合装甲补给也在这里一起结算
    const tilerBonus = tier.tiler === 5 ? 10 : 0;
    const newMax = CONFIG.baseHp + tilerBonus + (g.helmetBonus || 0) + (g.baseBonus || 0);
    if (newMax !== g.maxBaseHp) {
      const diff = newMax - g.maxBaseHp;
      g.maxBaseHp = newMax;
      if (diff > 0) g.baseHp = Math.min(newMax, g.baseHp + diff);
      else g.baseHp = Math.max(0, Math.min(g.baseHp, newMax));
      if (g.baseHp <= 0) g.phase = 'lose';
    }
  }

  function unownedPerks(g) {
    return CONFIG.perks.filter(p => !g.perks[p.id]);
  }

  function pickPerkChoices(g) {
    const pool = unownedPerks(g).slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, 3);
  }

  function choosePerk(g, id) {
    if (g.phase !== 'perk') return false;
    const perk = g.perkChoices.find(p => p.id === id);
    if (!perk || g.perks[id]) return false;
    g.perks[id] = true;
    if (id === 'helmet') {
      g.helmetBonus = (g.helmetBonus || 0) + 5;
      syncCrew(g);
    }
    if (id === 'boat') {
      g.baseBonus = (g.baseBonus || 0) + 3;
      syncCrew(g);
    }
    if (id === 'armor') {
      g.baseGuard = Math.min(0.6, (g.baseGuard || 0) + 0.3);
    }
    if (id === 'bomb') {
      g.bombPending = (g.bombPending || 0) + 1;
      addText(g, CONFIG.canvasW / 2, CONFIG.canvasH - 110, '雷：下波开场轰炸', '#FFB347');
    }
    if (id === 'radar') {
      refreshAllStats(g);
    }
    if (id === 'coolant') {
      g.coolantWaves = CONFIG.perkCoolantWaves || 3;
    }
    if (id === 'bigstar') {
      const pool = g.workers.filter(w => !w.noMerge && (w.star || 1) < CONFIG.maxStar);
      if (pool.length) {
        const up = pool[Math.floor(Math.random() * pool.length)];
        up.star += 1;
        applyStarStats(up, g);
        addText(g, up.x, up.y - 42, '大星：' + up.name + ' 升级！', '#FFE08A');
      } else {
        g.money += 3;
        addText(g, CONFIG.canvasW / 2, CONFIG.canvasH - 110, '大星：+3 军费', '#FFD97A');
      }
    }
    g.perkChoices = [];
    g.phase = 'prep';
    addText(
      g,
      CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2,
      CONFIG.boardY + 40,
      '补给：' + perk.name,
      '#FFE08A'
    );
    return true;
  }

  function effectiveInterval(w, g) {
    let iv = w.interval;
    if (!g) return iv;
    if (g.perks && g.perks.rush) iv *= 0.9;                        // 涡轮增压
    if (g.perks && g.perks.coolant && (g.coolantWaves || 0) > 0) {  // 冷却剂（限时）
      iv *= CONFIG.perkCoolantInterval || 0.8;
    }
    if ((g.aceHasteTimer || 0) > 0) {                               // 指挥坦克大招
      iv *= CONFIG.aceHasteInterval || 0.8;
    }
    if ((w.auraHaste || 1) < 1) iv *= w.auraHaste;                  // 满级指挥坦克光环
    return iv;
  }

  // 大招：冷却只算战斗时间。指挥坦克→友军加速；主战坦克→敌方全体减速（v1.15.0）
  function updateUltimates(g, dt) {
    if ((g.aceHasteTimer || 0) > 0) {
      g.aceHasteTimer = Math.max(0, g.aceHasteTimer - dt);
    }
    if ((g.enemySlowTimer || 0) > 0) {
      g.enemySlowTimer = Math.max(0, g.enemySlowTimer - dt);
    }
    for (const w of g.workers) {
      if (!w.ultimate) continue;
      const cd = w.ultimate.cooldown || 60;
      w.ultTimer = (w.ultTimer || 0) + dt;
      if (w.ultTimer < cd) continue;
      w.ultTimer = 0;
      const dur = w.ultimate.duration || 20;
      if (w.ultimate.kind === 'enemySlow') {
        g.enemySlowTimer = dur;
        g.enemySlowFactor = w.ultimate.factor || 0.5;
        const pct = Math.round((1 - (w.ultimate.factor || 0.5)) * 100);
        addText(g, w.x, w.y - 46, w.ultimate.name + '！敌军减速 ' + pct + '%', '#8AD7FF');
      } else {
        g.aceHasteTimer = dur;
        addText(g, w.x, w.y - 46, w.ultimate.name + '！全军加速', '#FFE08A');
      }
      pushSfx(g, 'ult', w.x, w.y);
    }
  }

  // 5 辆满编队专属效果：重装坦克破甲 +50%、速射坦克破损 +50%、电磁坦克链式 +1、喷火坦克燃烧扩散
  function effectiveEffects(w, g) {
    const fx = w.effects || {};
    const out = { ...fx };
    // 重装坦克范围攻击（v1.15.0）：2★ 起 4 格、5★ 起 9 格内的敌车一起受伤
    if ((w.type || w.id) === 'smith') {
      const star = w.star || 1;
      const radius = star >= 5
        ? (CONFIG.smithAoeRadius5 || 0)
        : star >= 2 ? (CONFIG.smithAoeRadius2 || 0) : 0;
      if (radius > 0) {
        out.aoeRadius = radius;
        out.aoeFactor = CONFIG.smithAoeFactor || 1;
      }
    }
    if (!g || !g.crewTier) return out;
    const tier = g.crewTier;
    if (tier.smith >= 5 && fx.armorBreak) {
      out.armorBreak = { ...fx.armorBreak, amount: +(fx.armorBreak.amount * 1.5).toFixed(3) };
    }
    if (tier.carpenter >= 5 && fx.bleed) {
      out.bleed = { ...fx.bleed, dps: fx.bleed.dps * 1.5 };
    }
    if (tier.plumber >= 5 && fx.chain) {
      out.chain = fx.chain + 1;
    }
    if (tier.cook >= 5 && fx.burn) {
      out.burnSpread = 1.5;
    }
    return out;
  }

  // 效果随星级增强：持续伤害按伤害倍率，减速时长、溅射半径、破甲、链式目标也提升
  function scaleEffects(fx, star) {
    const lv = Math.min(star, CONFIG.maxStar) - 1;
    const dotMul = CONFIG.starDamageMul[lv];
    const out = {};
    if (fx.slow) {
      out.slow = { factor: fx.slow.factor, duration: +(fx.slow.duration + 0.2 * lv).toFixed(2) };
    }
    if (fx.armorBreak) {
      out.armorBreak = {
        amount: +(fx.armorBreak.amount * Math.pow(1.4, lv)).toFixed(3),
        duration: fx.armorBreak.duration,
        maxStacks: fx.armorBreak.maxStacks
      };
    }
    if (fx.bleed) {
      out.bleed = {
        dps: +(fx.bleed.dps * dotMul).toFixed(2),
        duration: fx.bleed.duration,
        maxStacks: fx.bleed.maxStacks
      };
    }
    if (fx.burn) {
      out.burn = {
        dps: +(fx.burn.dps * dotMul).toFixed(2),
        duration: fx.burn.duration,
        maxStacks: fx.burn.maxStacks
      };
    }
    if (fx.splash) {
      out.splash = +Math.min(2.5, fx.splash + 0.5 * lv).toFixed(2);
      out.splashFactor = fx.splashFactor;
    }
    if (fx.chain) {
      // 电磁坦克满级（6★）：子弹变成电击串，可连打另外 4 辆敌车，每串一次伤害 -10%
      const maxed = star >= (CONFIG.maxStar || 6);
      out.chain = maxed ? (CONFIG.teslaMaxChain || 5) : fx.chain + (star >= 3 ? 1 : 0) + (star >= 5 ? 1 : 0);
      out.chainFactor = maxed ? (CONFIG.teslaMaxChainFactor || 0.9) : fx.chainFactor;
      out.chainRange = fx.chainRange;
      if (maxed) out.lightning = true;
    }
    return out;
  }

  // 按星级重算攻击、射程、攻速和附加效果（1★~6★）
  // g 可选：拿到「雷达站」补给后射程 +1 格，所有坦克一起加
  function applyStarStats(w, g) {
    const lv = Math.min(w.star, CONFIG.maxStar) - 1;
    w.damage = Math.round(w.baseDamage * CONFIG.starDamageMul[lv]);
    w.interval = Math.max(0.25, +(w.baseInterval * CONFIG.starIntervalMul[lv]).toFixed(3));
    const radar = g && g.perks && g.perks.radar ? (CONFIG.perkRadarRange || 0) : 0;
    w.range = +(w.baseRange * CONFIG.starRangeMul[lv]).toFixed(2) + radar;
    w.effects = scaleEffects(w.baseEffects, w.star);
  }

  // 所有在场/部署区的坦克重算一次（拿射程类补给、或被清障/换图影响后调用）
  function refreshAllStats(g) {
    for (const w of g.workers) applyStarStats(w, g);
    for (const w of g.bench) if (w) applyStarStats(w, g);
    updateAuraHaste(g);
  }

  // 满级指挥坦克光环：以自己为中心 3 格（圆形半径）内的其他友军攻速 +30%；多辆指挥坦克不叠加
  function updateAuraHaste(g) {
    if (!g) return;
    for (const w of g.workers) w.auraHaste = 1;
    for (const w of g.bench) if (w) w.auraHaste = 1;
    const r = CONFIG.aceAuraRange || 3;
    const mul = CONFIG.aceAuraInterval || (1 / 1.3);
    for (const src of g.workers) {
      if (src.type !== 'ace' || (src.star || 1) < CONFIG.maxStar) continue;
      const ss = g.slots[src.slotIndex];
      if (!ss) continue;
      for (const t of g.workers) {
        if (t === src) continue;
        const ts = g.slots[t.slotIndex];
        if (!ts) continue;
        const dx = ts.gx - ss.gx;
        const dy = ts.gy - ss.gy;
        if (dx * dx + dy * dy <= r * r + 1e-9) {
          t.auraHaste = Math.min(t.auraHaste, mul);
        }
      }
    }
  }

  function makeWorker(def, star, g) {
    const w = {
      uid: nextId++,
      type: def.id,
      star: star || 1,
      slotIndex: null,
      x: 0,
      y: 0,
      cooldown: 0,
      facing: 1,          // 1=朝右，-1=朝左（兼容旧逻辑）
      dir: 'right',       // 坦克朝向：up / left / down / right
      aim: 0,             // 瞄准角（弧度），用于 8 方向与炮口
      tilt: 0,            // 斜向时的旋转角（0 或 ±45°）
      animTime: 0,        // 累计时间，渲染层据此播放两帧履带动画
      attackAnim: 0,      // 攻击动作剩余时长，渲染层据此播动作/选帧
      attacks: 0,
      name: def.name,
      element: def.element,
      damageType: def.damageType,
      color: def.color,
      tool: def.tool,
      brief: def.brief,
      visual: def.visual || null,
      baseDamage: def.damage,
      baseInterval: def.interval,
      baseRange: def.range,
      baseEffects: def.effects || {},
      noMerge: !!def.noMerge,
      utility: !!def.utility,
      special: !!def.special,
      ultimate: def.ultimate || null,  // 大招定义（目前只有指挥坦克有）
      ultTimer: 0                       // 大招冷却累计时间
    };
    applyStarStats(w, g);
    return w;
  }

  // 给一辆坦克升 1 星并给出反馈（手动拖拽合成与自动升星共用）
  function upgradeWorker(g, dst) {
    dst.star += 1;
    applyStarStats(dst, g);
    const px = dst.slotIndex == null ? CONFIG.canvasW / 2 : dst.x;
    const py = dst.slotIndex == null ? CONFIG.canvasH - 64 : dst.y;
    addText(g, px, py - 34, '升级 ' + dst.star + ' 级！', '#FFE08A');
    if (dst.type === 'ace' && dst.star >= CONFIG.maxStar) {
      addText(g, px, py - 56, '满级光环：3 格内友军攻速 +30%', '#FFD97A');
    }
    spawnHitParticles(g, px, py, '#E8C36A');
    syncCrew(g);
    updateAuraHaste(g);
  }

  // 自动升星：优先场上两两合成，其次把部署区的坦克喂给场上，最后部署区内部
  function canAutoMerge(a, b) {
    return !!a && !!b && !a.noMerge && !b.noMerge &&
      a.type === b.type && a.star === b.star && a.star < CONFIG.maxStar;
  }

  function autoMergePass(g, limit) {
    const max = limit || 4;
    let merged = 0;
    while (merged < max) {
      let did = false;
      // 1) 场上 × 场上
      for (let i = 0; i < g.slots.length && !did; i++) {
        const a = g.slots[i].worker;
        if (!a) continue;
        for (let j = i + 1; j < g.slots.length; j++) {
          const b = g.slots[j].worker;
          if (!canAutoMerge(a, b)) continue;
          g.slots[i].worker = null;
          removeFromField(g, a);
          upgradeWorker(g, b);
          did = true;
          break;
        }
      }
      // 2) 部署区 → 场上（以场上那辆为主）
      if (!did) {
        for (let i = 0; i < g.bench.length && !did; i++) {
          const a = g.bench[i];
          if (!a) continue;
          for (const slot of g.slots) {
            const b = slot.worker;
            if (!canAutoMerge(a, b)) continue;
            g.bench[i] = null;
            upgradeWorker(g, b);
            did = true;
            break;
          }
        }
      }
      // 3) 部署区 × 部署区
      if (!did) {
        for (let i = 0; i < g.bench.length && !did; i++) {
          const a = g.bench[i];
          if (!a) continue;
          for (let j = i + 1; j < g.bench.length; j++) {
            const b = g.bench[j];
            if (!canAutoMerge(a, b)) continue;
            g.bench[i] = null;
            upgradeWorker(g, b);
            did = true;
            break;
          }
        }
      }
      if (!did) break;
      merged += 1;
    }
    return merged;
  }

  // 地形布局：砖墙营房、铁墙防线成段摆放，水面成塘，其余补草丛
  function buildTerrain(slots, path, layout, baseCell) {
    const obstacles = {};
    const baseAt = baseCell || CONFIG.path[CONFIG.path.length - 2];
    const blocked = (gx, gy) => {
      if (gx < 0 || gx >= CONFIG.cols || gy < 0 || gy >= CONFIG.rows) return true;
      if (slots.some(s => s.gx === gx && s.gy === gy)) return true;
      if (isPathCell({ path }, gx, gy)) return true;
      if (gx === baseAt[0] && gy === baseAt[1] - 1) return true;
      return false;
    };
    const put = (type, gx, gy) => {
      if (blocked(gx, gy)) return;
      obstacles[gx + ',' + gy] = { gx, gy, type };
    };
    const rect = (type, x, y, w, h) => {
      for (let gy = y; gy < y + (h || 1); gy++) {
        for (let gx = x; gx < x + (w || 1); gx++) put(type, gx, gy);
      }
    };

    // 按地图配置铺地形（砖墙营房/水塘/冰面/铁墙）
    (layout || []).forEach(item => rect(item.t, item.x, item.y, item.w, item.h));
    // 其余空地铺草丛，形成连片绿地
    for (let gy = 0; gy < CONFIG.rows; gy++) {
      for (let gx = 0; gx < CONFIG.cols; gx++) {
        if (!obstacles[gx + ',' + gy] && !blocked(gx, gy)) {
          obstacles[gx + ',' + gy] = { gx, gy, type: 'grass' };
        }
      }
    }
    return obstacles;
  }

  function makeSlots(list) {
    return list.map(([gx, gy], index) => {
      const p = gridToPixel(gx, gy);
      return { index, gx, gy, x: p.x, y: p.y, worker: null, dug: false };
    });
  }

  // 切关：整张地图换掉；部队重置——上一关的坦克、星级、清出的部署位都不保留，第二关从零开始
  // （军费、基地耐久、战场补给是整局共享的，照旧保留）
  function applyStageMap(g, stageId) {
    const maps = CONFIG.maps || {};
    const map = maps[stageId] || maps[1];
    if (!map) return;
    g.stage = stageId;
    g.path = buildPath(map.path);
    g.baseCell = map.path[map.path.length - 2];
    g.slots = makeSlots(map.slots);
    g.workers = [];
    g.bench = new Array(CONFIG.benchSize).fill(null);
    g.obstacles = buildTerrain(g.slots, g.path, map.terrain, map.path[map.path.length - 2]);
    syncCrew(g);
  }

  // 当前波次属于哪一关
  function stageOfWave(wave) {
    const stages = CONFIG.stages || [];
    for (const s of stages) if (wave >= s.from && wave <= s.to) return s;
    return stages[stages.length - 1] || { id: 1 };
  }

  function createGame() {
    const map = (CONFIG.maps && CONFIG.maps[1]) || { path: CONFIG.path, slots: CONFIG.slots, terrain: [] };
    const path = buildPath(map.path);
    const slots = makeSlots(map.slots);

    const obstacles = buildTerrain(slots, path, map.terrain, map.path[map.path.length - 2]);

    const g = {
      config: CONFIG,
      phase: 'prep', // prep | battle | perk | win | lose
      stage: 1,
      baseCell: map.path[map.path.length - 2],
      money: CONFIG.startMoney,
      baseHp: CONFIG.baseHp,
      maxBaseHp: CONFIG.baseHp,
      wave: 1,
      totalWaves: CONFIG.waves.length,
      time: 0,
      shake: 0,
      kills: 0,
      waveIncome: 0, // 本波靠击毁赚到的军费，给 HUD 显示
      pendingIncome: 0, // 待入账：战斗收益先记这里，清完这一波才加到 money（v1.15.0）
      lastBonus: null,
      spawnList: [],
      spawnTimer: 0,
      auto: false,
      interTimer: 0,
      workers: [],       // 只放场上坦克；部署区的坦克不在里面
      enemies: [],
      projectiles: [],
      particles: [],
      explosions: [],
      texts: [],
      sfx: [],
      slots,
      path,
      obstacles,
      digFx: [],
      chainFx: [],   // 满级电磁坦克的电弧特效（render 用）
      // 工程车专用位：库存数量 + 拖拽时复用的虚拟工程车（不占部署区）
      shovelStock: CONFIG.shovelStockInit || 10,
      stockShovel: null,
      bench: new Array(CONFIG.benchSize).fill(null),
      autoMerge: false,   // 自动升星：开启后场上/部署区自动合成
      crew: {},
      crewTier: {},
      crewAttack: 1,
      perks: {
        overtime: false,
        veteran: false,
        rush: false,
        helmet: false,
        bonus: false,
        steady: false
      },
      perkChoices: [],
      helmetBonus: 0,
      baseBonus: 0,
      baseGuard: 0,
      bombPending: 0,
      bombTimer: 0,
      aceHasteTimer: 0,   // 指挥坦克大招剩余时间
      enemySlowTimer: 0,  // 主战坦克大招：敌方全体减速剩余时间（v1.15.0）
      enemySlowFactor: (CONFIG.workers && CONFIG.workers.tiler && CONFIG.workers.tiler.ultimate && CONFIG.workers.tiler.ultimate.factor) || 0.5,
      aoeFx: [],          // 重装坦克范围攻击的冲击波特效（render 用）
      coolantWaves: 0,    // 冷却剂剩余生效波数
      jamTimer: 0,        // 电子干扰剩余时间（每波开场重置）
      stageTimer: 0       // 跨关过渡的计时（过关提示 / 第二关介绍）
    };
    syncCrew(g);
    return g;
  }

  function addText(g, x, y, text, color) {
    g.texts.push({ x, y, text, color, life: 0.9, vy: -38 });
  }

  // 音效事件：逻辑层只记账，由 main.js 每帧取出实际播放（Node 测试不受影响）
  function pushSfx(g, kind, x, y, extra) {
    if (!g.sfx) g.sfx = [];
    if (g.sfx.length >= 32) return;
    const evt = { kind, x: x || 0, y: y || 0 };
    if (extra) Object.assign(evt, extra);
    g.sfx.push(evt);
  }

  // 工程车专用位的虚拟车：只在拖拽时用，真正入场靠 shovelStock 计数
  function stockWorker(g) {
    if (!g.stockShovel) g.stockShovel = makeWorker(CONFIG.workers.shovel, 1, g);
    return g.stockShovel;
  }

  function getWorkerAt(g, pos) {
    if (!pos) return null;
    if (pos.zone === 'stock') return (g.shovelStock || 0) > 0 ? stockWorker(g) : null;
    if (pos.zone === 'bench') return g.bench[pos.index] || null;
    if (pos.zone === 'field') {
      const slot = g.slots[pos.index];
      return slot ? slot.worker : null;
    }
    return null;
  }

  // 「购买」工程车：目前免费，点一次 +10 辆（后续改付费）
  function buyShovel(g) {
    const batch = CONFIG.shovelBuyBatch || 10;
    g.shovelStock = (g.shovelStock || 0) + batch;
    addText(g, CONFIG.canvasW * 0.78, CONFIG.canvasH - 54, '推土机 +' + batch, '#FFE08A');
    pushSfx(g, 'move', CONFIG.canvasW * 0.78, CONFIG.canvasH - 54, { side: 'own' });
    return g.shovelStock;
  }

  function removeFromField(g, w) {
    const i = g.workers.indexOf(w);
    if (i >= 0) g.workers.splice(i, 1);
  }

  function takeOut(g, pos) {
    if (pos.zone === 'stock') {
      if ((g.shovelStock || 0) <= 0) return null;
      g.shovelStock -= 1;          // 用掉一辆工程车
      return stockWorker(g);
    }
    if (pos.zone === 'bench') {
      const w = g.bench[pos.index];
      g.bench[pos.index] = null;
      return w;
    }
    const slot = g.slots[pos.index];
    if (!slot) return null;
    const w = slot.worker;
    slot.worker = null;
    if (w) removeFromField(g, w);
    return w;
  }

  function putIn(g, pos, w) {
    if (pos.zone === 'bench') {
      g.bench[pos.index] = w;
      w.slotIndex = null;
      return true;
    }
    const slot = g.slots[pos.index];
    if (!slot) return false;
    slot.worker = w;
    w.slotIndex = pos.index;
    w.x = slot.x;
    w.y = slot.y;
    if (!g.workers.includes(w)) g.workers.push(w);
    // 我方调车开进部署位：播一次履带声
    pushSfx(g, 'move', slot.x, slot.y, { side: 'own' });
    return true;
  }

  // 刷新征召：随时可用，花 5 军费把部署区 5 格整批换新（原有坦克/工程车直接覆盖）
  function recruit(g, ids) {
    if (g.phase === 'win' || g.phase === 'lose') return false;
    if (g.money < CONFIG.recruitCost) {
      addText(g, CONFIG.canvasW / 2, CONFIG.canvasH - 70, '军费不够', '#ff7b7b');
      return false;
    }
    const replaced = g.bench.filter(w => w).length;
    g.money -= CONFIG.recruitCost;
    // 普通随机池不含特殊单位（指挥坦克）与工程车：两者各自按独立概率出现
    const pool = Object.keys(CONFIG.workers)
      .filter(id => !CONFIG.workers[id].special && id !== 'shovel');
    const specialChance = CONFIG.recruitSpecialChance || 0;
    const shovelChance = CONFIG.recruitShovelChance || 0;
    // 指挥坦克最多同时 maxAces 辆（部署区会被本次刷新整批覆盖，所以只数场上的）
    const maxAces = CONFIG.maxAces || 2;
    let aceCount = g.workers.filter(w => w.type === 'ace').length;
    for (let i = 0; i < CONFIG.benchSize; i++) {
      // ids 只给调试/测试用：按给定顺序发牌
      let id;
      if (ids && ids.length) id = ids[i % ids.length];
      else if (aceCount < maxAces && specialChance > 0 && Math.random() < specialChance) {
        id = 'ace';
        aceCount += 1;
      } else if (shovelChance > 0 && Math.random() < shovelChance) {
        id = 'shovel';
      } else id = pool[Math.floor(Math.random() * pool.length)];
      g.bench[i] = makeWorker(CONFIG.workers[id], 1, g);
    }
    if (replaced > 0) {
      addText(g, CONFIG.canvasW / 2, CONFIG.canvasH - 100, '刷新：替换 ' + replaced + ' 辆', '#FFD97A');
    }
    return true;
  }

  function discardBench(g, index) {
    if (!g.bench[index]) return false;
    g.bench[index] = null;
    return true;
  }

  // 判断一次拖拽是否合法：空位、可升级、场上互换、工程车清障
  function canMove(g, from, to) {
    if (!from || !to) return false;
    if (from.zone === 'ground') return false;
    if (from.zone === to.zone && from.index === to.index) return false;
    if (g.phase === 'win' || g.phase === 'lose') return false;
    const src = getWorkerAt(g, from);
    if (!src) return false;

    // 工程车专用位：库存不够不能用；只能拖到地形上清障，不能进场/进部署区
    if (from.zone === 'stock') {
      if ((g.shovelStock || 0) <= 0) return false;
      return to.zone === 'ground' && canDig(g, to.gx, to.gy);
    }

    // 工程车只能拖到地形上清障，或在部署区空位之间挪动
    if (to.zone === 'ground') return src.type === 'shovel' && canDig(g, to.gx, to.gy);
    if (src.type === 'shovel') {
      if (to.zone === 'field') return false;
      return !getWorkerAt(g, to);
    }

    const dst = getWorkerAt(g, to);
    if (!dst) return true;
    const canMerge = !src.noMerge && !dst.noMerge &&
      dst.type === src.type && dst.star === src.star && dst.star < CONFIG.maxStar;
    if (canMerge) return true;
    if (from.zone === 'field' && to.zone === 'field') return true;
    return false;
  }

  // 拖拽落点：清障；空位移动；同型同级升级；场上两辆不同坦克互换
  function moveWorker(g, from, to) {
    if (!canMove(g, from, to)) return { ok: false };
    const src = getWorkerAt(g, from);

    if (to.zone === 'ground') {
      const ob = obstacleAt(g, to.gx, to.gy);
      takeOut(g, from);
      if (ob) delete g.obstacles[cellKey(to.gx, to.gy)];
      const slot = digSlot(g, to.gx, to.gy);
      spawnDigParticles(g, slot.x, slot.y, ob ? ob.type : 'rock');
      g.digFx.push({
        x: slot.x,
        y: slot.y,
        gx: to.gx,
        gy: to.gy,
        type: ob ? ob.type : 'rock',
        // 工程车清障动效：左右来回两趟（render 按 drive 画车，不再画铁锹）
        drive: true,
        emoji: src.tool || '🚜',
        color: src.color || '#6B7A4A',
        timer: 1.1,
        duration: 1.1
      });
      g.shake = 8;
      addText(g, slot.x, slot.y - 30, '清出部署位！', '#FFD97A');
      pushSfx(g, 'dig', slot.x, slot.y);
      syncCrew(g);
      return { ok: true, dug: true, slotIndex: slot.index };
    }

    const dst = getWorkerAt(g, to);

    if (dst) {
      const canMerge = !src.noMerge && !dst.noMerge &&
        dst.type === src.type && dst.star === src.star && dst.star < CONFIG.maxStar;
      if (canMerge) {
        takeOut(g, from);
        upgradeWorker(g, dst);
        return { ok: true, merged: true, star: dst.star };
      }

      // 场上互换位置
      const a = g.slots[from.index];
      const b = g.slots[to.index];
      b.worker = src;
      a.worker = dst;
      src.slotIndex = to.index;
      src.x = b.x;
      src.y = b.y;
      dst.slotIndex = from.index;
      dst.x = a.x;
      dst.y = a.y;
      syncCrew(g);
      return { ok: true, swapped: true };
    }

    takeOut(g, from);
    putIn(g, to, src);
    syncCrew(g);
    return { ok: true, moved: true };
  }

  function startWave(g) {
    if (g.phase !== 'prep') return false;
    const spec = CONFIG.waves[g.wave - 1];
    if (!spec) return false;
    // 换关：整张地图切到新关卡（路线、部署位、地形都换）
    const stage = stageOfWave(g.wave);
    if (stage && stage.id !== g.stage) {
      applyStageMap(g, stage.id);
      addText(
        g,
        CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2,
        CONFIG.boardY + 70,
        stage.name + ' · 敌军增援',
        '#FFB347'
      );
    }
    const list = [];
    Object.keys(spec).forEach(type => {
      for (let i = 0; i < spec[type]; i++) list.push(type);
    });
    // 每波最后一个敌人是 Boss：每 5 波升级成大 Boss
    if (list.length > 0) {
      const big = g.wave % 5 === 0;
      const last = list.pop();
      list.push({ t: big ? 'bastion' : last, boss: big ? 2 : 1 });
    }
    g.spawnList = list;
    g.spawnTimer = 0.25;
    g.phase = 'battle';
    g.waveIncome = 0;
    g.pendingIncome = 0;
    g.lastBonus = null;
    // 电子干扰：每波开场给敌车一段减速
    g.jamTimer = g.perks && g.perks.jammer ? (CONFIG.perkJamSeconds || 0) : 0;
    for (const w of g.workers) w.cooldown = 0;
    return true;
  }

  // 波次属于哪一关
  function stageOf(wave) {
    return stageOfWave(wave);
  }

  // 开始自动波次：立刻来第 1 波，之后清完一波等 20 秒自动来下一波
  function startAuto(g) {
    if (g.phase !== 'prep') return false;
    g.auto = true;
    g.interTimer = 0;
    return startWave(g);
  }

  function restart(g) {
    const fresh = createGame();
    Object.keys(fresh).forEach(k => { g[k] = fresh[k]; });
    return g;
  }

  // 波次血量倍率：前 12 波二次曲线，之后改线性（60 波时约 38 倍）
  function waveHpScale(wave) {
    const q = CONFIG.hpScaleQuadWaves || 12;
    const w = Math.max(1, Math.min(wave, q));
    const quad = 1 + CONFIG.hpScalePerWave * (w - 1) +
      (CONFIG.hpScaleLate || 0) * (w - 1) * (w - 1);
    if (wave <= q) return quad;
    return quad + (CONFIG.hpScaleAfter || 0.4) * (wave - q);
  }

  // Boss 换色序列：小 Boss 2k-1 色、大 Boss 2k 色，最多 7 色
  function bossCycle(g, boss) {
    const k = Math.ceil(g.wave / 5);
    const want = Math.max(1, Math.min(7, boss === 2 ? 2 * k : 2 * k - 1));
    const list = CONFIG.bossPalettes || [];
    const out = [];
    for (let i = 0; i < want; i++) out.push(list[(i + k - 1) % list.length]);
    return out;
  }

  function spawnEnemy(g, item) {
    const type = typeof item === 'string' ? item : (item && item.t);
    const boss = typeof item === 'string' ? 0 : ((item && item.boss) || 0);
    const base = CONFIG.enemies[type];
    if (!base) return;
    // 赏金协议：敌车血量 +8%，换来击毁多 +2 军费
    const bountyHp = g.perks && g.perks.bounty ? (CONFIG.perkBountyHp || 1) : 1;
    const hp = Math.round(base.hp * waveHpScale(g.wave) * bountyHp);
    const p = pointAt(g.path, 0);
    const e = {
      uid: nextId++,
      type,
      boss,
      name: base.name,
      x: p.x,
      y: p.y,
      dist: 0,
      hp,
      maxHp: hp,
      speed: base.speed,
      reward: CONFIG.rewardNormal || 1,   // 普通敌车固定 +1 军费
      leak: base.leak || 1,
      radius: base.radius,
      color: base.color,
      armor: base.armor,
      element: base.element,
      shape: base.shape,
      label: base.label,
      visual: base.visual || null,
      dir: 'right',
      animTime: 0,
      slowTimer: 0,
      slowFactor: 1,
      armorBreak: 0,
      armorBreakTimer: 0,
      burnStacks: 0,
      burnDps: 0,
      burnTimer: 0,
      bleedStacks: 0,
      bleedDps: 0,
      bleedTimer: 0,
      dotTextTimer: 0,
      shieldTimer: 0,    // 防弹护盾剩余秒数（v1.15.0，第二关起部分敌车自带）
      shieldFlash: 0,    // 弹开伤害时的闪光
      dead: false
    };

    // Boss：更厚、更大、配色循环，最后出场
    if (boss) {
      const big = boss === 2;
      const k = Math.ceil(g.wave / 5);
      const cycle = bossCycle(g, boss);
      e.cycle = cycle;
      e.cycleRate = big
        ? (CONFIG.bossCycleRateBig || 0.14)
        : (CONFIG.bossCycleRateSmall || 0.2);
      e.name = (big ? '大 Boss · ' : '小 Boss · ') + base.name;
      e.hp = Math.round(e.hp * (big ? CONFIG.bossHpMulBig : CONFIG.bossHpMulSmall));
      e.maxHp = e.hp;
      // Boss 赏金固定：小 Boss +2、大 Boss +3
      e.reward = big ? CONFIG.rewardBossBig : CONFIG.rewardBossSmall;
      e.leak = big ? 3 : 2;
      e.radius = big ? 26 : 21;
      e.visual = {
        palette: cycle[0],
        tank: big ? CONFIG.bossBigTank : CONFIG.bossTanks[k % CONFIG.bossTanks.length],
        bullet: 'enemy_elite',
        explosion: big ? 'orange' : 'white'
      };
      e.label = big ? 'B' : 'b';
    }

    // 第二关起：普通敌车有概率自带「防弹」护盾，持续期间免疫伤害（原版帽子道具效果）
    const shieldFrom = CONFIG.enemyShieldFromWave || 11;
    if (!boss && g.wave >= shieldFrom) {
      const chance = g.enemyShieldChance != null ? g.enemyShieldChance : (CONFIG.enemyShieldChance || 0);
      if (Math.random() < chance) e.shieldTimer = CONFIG.enemyShieldSeconds || 6;
    }

    g.enemies.push(e);
    // 敌车驶入战场：播一次履带/引擎声
    pushSfx(g, 'move', p.x, p.y, { side: 'enemy' });
  }

  // 优先打「离基地最近」的敌车
  function findTarget(g, w) {
    const rangePx = w.range * CONFIG.tile;
    let best = null;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - w.x, e.y - w.y);
      if (d <= rangePx && (!best || e.dist > best.dist)) best = e;
    }
    return best;
  }

  // 转向用：找最近的敌人（不限制射程），让工人提前面向来敌
  function findNearestEnemy(g, w) {
    let best = null;
    let bestD = Infinity;
    for (const e of g.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - w.x, e.y - w.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  // 五行克制倍率
  function elementMultiplier(atkEl, defEl) {
    if (CONFIG.counter[atkEl] === defEl) return CONFIG.counterBonus;
    if (CONFIG.counter[defEl] === atkEl) return CONFIG.counterPenalty;
    return 1;
  }

  function armorMultiplier(armorKey, damageType) {
    const a = CONFIG.armor[armorKey] || {};
    const m = a[damageType];
    return typeof m === 'number' ? m : 1;
  }

  // 单次伤害：攻击 × 等级/编队/补给 × 克制 × 护体 × 破甲
  function computeDamage(workerDef, enemy, g) {
    const el = elementMultiplier(workerDef.element, enemy.element);
    const ar = armorMultiplier(enemy.armor, workerDef.damageType);
    const broken = 1 + (enemy.armorBreak || 0);
    let amount = workerDef.damage * el * ar * broken;
    if (g) {
      amount *= g.crewAttack || 1;
      if (g.perks && g.perks.veteran && (workerDef.star || 1) >= 2) amount *= 1.1;
      if (g.perks && g.perks.steady && el > 1) amount *= 1.1;
      // 玻璃大炮：输出 +30%，代价见 damageBase（基地多受伤）
      if (g.perks && g.perks.glass) amount *= CONFIG.perkGlassDamage || 1;
    }
    return {
      amount: Math.max(1, Math.round(amount)),
      counter: el > 1,
      weak: el < 1,
      element: el,
      armor: ar
    };
  }

  const PROJECTILE_KIND = {
    tiler: 'brick',
    smith: 'hammer',
    carpenter: 'nail',
    cook: 'fire',
    plumber: 'water'
  };

  // 爆炸：只做表现，不参与伤害计算
  function spawnExplosion(g, x, y, color, size) {
    g.explosions.push({
      x,
      y,
      color: color || 'white',
      size: size || 40,
      duration: 0.34,
      timer: 0.34
    });
  }

  const DIR_AIM = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };
  // 主战坦克 5★ 起改散弹：前方扇形 5 发，每发 60% 伤害
  const SHOTGUN_STAR = 5;
  const SHOTGUN_SPREAD = [-0.36, -0.18, 0, 0.18, 0.36];
  const SHOTGUN_FACTOR = 0.6;

  function fire(g, w, target) {
    const dmg = computeDamage(w, target, g);
    // 从炮口方向出弹，和 8 方向瞄准角一致
    const aim = typeof w.aim === 'number' ? w.aim : (DIR_AIM[w.dir] || 0);
    const sx = w.x + Math.cos(aim) * 12;
    const sy = w.y + Math.sin(aim) * 12 - 2;

    // 开炮：按弹种播不同枪声
    pushSfx(g, 'shoot', sx, sy, { bullet: (w.visual && w.visual.bullet) || 'brick' });

    // 5★ 及以上主战坦克：扇形散弹（固定方向飞行，落点附近结算）
    if (w.type === 'tiler' && (w.star || 1) >= SHOTGUN_STAR) {
      const reach = w.range * CONFIG.tile * 1.02;
      const duration = Math.max(0.24, Math.min(0.65, reach / CONFIG.projectile.speed));
      SHOTGUN_SPREAD.forEach(off => {
        const a = aim + off;
        const ex = sx + Math.cos(a) * reach;
        const ey = sy + Math.sin(a) * reach;
        g.projectiles.push({
          startX: sx,
          startY: sy,
          x: sx,
          y: sy,
          target: null,
          free: true,
          lastX: ex,
          lastY: ey,
          progress: 0,
          duration,
          kind: 'spark',
          bullet: 'spark',   // 白色发光粒子（render 里单独画）
          explosion: (w.visual && w.visual.explosion) || 'white',
          angle: a,
          dir: w.dir || 'right',
          color: w.color,
          damage: Math.max(1, Math.round(dmg.amount * SHOTGUN_FACTOR)),
          counter: dmg.counter,
          damageType: w.damageType,
          element: w.element,
          effects: effectiveEffects(w, g),
          spin: 0,
          trail: [],
          dead: false
        });
      });
      return;
    }

    const dist = Math.hypot(target.x - sx, target.y - sy);
    const duration = Math.max(0.28, Math.min(0.65, dist / CONFIG.projectile.speed));
    const fxEff = effectiveEffects(w, g);

    g.projectiles.push({
      startX: sx,
      startY: sy,
      x: sx,
      y: sy,
      target,
      lastX: target.x,
      lastY: target.y,
      progress: 0,
      duration,
      kind: PROJECTILE_KIND[w.type] || 'brick',
      bullet: (w.visual && w.visual.bullet) || 'brick',
      explosion: (w.visual && w.visual.explosion) || 'white',
      angle: Math.atan2(target.y - sy, target.x - sx),
      dir: w.dir || 'right',
      color: w.color,
      damage: dmg.amount,
      counter: dmg.counter,
      damageType: w.damageType,
      element: w.element,
      effects: fxEff,
      lightning: !!fxEff.lightning,   // 满级电磁坦克：电击串弹道（render 单独画）
      spin: 0,
      trail: [],
      dead: false
    });
  }

  function spawnHitParticles(g, x, y, color) {
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 60;
      const life = 0.35 + Math.random() * 0.2;
      g.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life,
        maxLife: life,
        size: 2 + Math.random() * 2,
        color: i % 3 === 0 ? (color || '#E8C36A') : '#C97B4A'
      });
    }
  }

  function spawnDigParticles(g, x, y, type) {
    const kind = (CONFIG.obstacleKinds && CONFIG.obstacleKinds[type]) || { color: '#B5533A', accent: '#E08A5A' };
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 30 + Math.random() * 70;
      const life = 0.4 + Math.random() * 0.3;
      g.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 50,
        life,
        maxLife: life,
        size: 2 + Math.random() * 3,
        color: i % 3 === 0 ? kind.accent : kind.color
      });
    }
  }

  function tickDigFx(g, dt) {
    for (const d of g.digFx) d.timer -= dt;
    g.digFx = g.digFx.filter(d => d.timer > 0);
    for (const c of g.chainFx) c.timer -= dt;
    g.chainFx = g.chainFx.filter(c => c.timer > 0);
    // 重装坦克范围攻击的冲击波
    if (g.aoeFx) {
      for (const f of g.aoeFx) f.life -= dt;
      g.aoeFx = g.aoeFx.filter(f => f.life > 0);
    }
  }

  function hurt(g, e, amount, color, showText) {
    if (!e || e.dead) return;
    // 防弹护盾：持续期间免疫伤害（原版帽子道具效果，v1.15.0）
    if ((e.shieldTimer || 0) > 0) {
      e.shieldFlash = 0.18;
      if (showText) addText(g, e.x, e.y - 24, '防弹', '#8ad7ff');
      return;
    }
    e.hp -= amount;
    if (showText) {
      addText(g, e.x, e.y - 24, '-' + Math.max(1, Math.round(amount)), color || '#ffffff');
    }
    if (e.hp <= 0) {
      e.dead = true;
      const gain = e.reward +
        (g.perks && g.perks.bonus ? 1 : 0) +
        (g.perks && g.perks.bounty ? (CONFIG.perkBountyMoney || 0) : 0);
      // 战斗收益先记「待入账」，清完这一波才加到军费上（v1.15.0）
      g.pendingIncome = (g.pendingIncome || 0) + gain;
      g.waveIncome += gain;
      g.kills += 1;
      spawnExplosion(g, e.x, e.y, (e.visual && e.visual.explosion) || 'white', (e.radius || 16) + 16);
      // 敌车被摧毁：播原版爆炸音
      pushSfx(g, 'boom', e.x, e.y);
      addText(g, e.x, e.y - 34, '+' + gain + ' 军费 · 下波入账', '#FFD97A');
    }
  }

  function applyDamage(g, e, amount, damageType, counter) {
    if (!e || e.dead) return 0;
    const armor = CONFIG.armor[e.armor] || {};
    if (armor.dodge && Math.random() < armor.dodge) {
      addText(g, e.x, e.y - 24, '规避', '#8ad7ff');
      return 0;
    }
    const color = counter ? '#ff8a6b' : (damageType === 'magic' ? '#c9a2ff' : '#ffffff');
    hurt(g, e, amount, color, true);
    spawnHitParticles(g, e.x, e.y, color);
    return amount;
  }

  function applySlow(e, factor, duration) {
    if (!e || e.dead) return;
    if (e.slowTimer <= 0 || factor < e.slowFactor) e.slowFactor = factor;
    e.slowTimer = Math.max(e.slowTimer, duration);
  }

  function applyArmorBreak(e, amount, duration, maxStacks) {
    if (!e || e.dead) return;
    const cap = amount * (maxStacks || 2);
    e.armorBreak = Math.min(cap, (e.armorBreak || 0) + amount);
    e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, duration);
  }

  function applyBurn(e, dps, duration, maxStacks) {
    if (!e || e.dead) return;
    e.burnDps = dps;
    e.burnStacks = Math.min(maxStacks || 3, (e.burnStacks || 0) + 1);
    e.burnTimer = Math.max(e.burnTimer || 0, duration);
  }

  function applyBleed(e, dps, duration, maxStacks) {
    if (!e || e.dead) return;
    e.bleedDps = dps;
    e.bleedStacks = Math.min(maxStacks || 2, (e.bleedStacks || 0) + 1);
    e.bleedTimer = Math.max(e.bleedTimer || 0, duration);
  }

  function applyEffects(g, p, target) {
    const fx = p.effects || {};
    if (fx.slow) applySlow(target, fx.slow.factor, fx.slow.duration);
    if (fx.armorBreak) {
      applyArmorBreak(target, fx.armorBreak.amount, fx.armorBreak.duration, fx.armorBreak.maxStacks);
    }
    if (fx.bleed) applyBleed(target, fx.bleed.dps, fx.bleed.duration, fx.bleed.maxStacks);
    if (fx.burn) applyBurn(target, fx.burn.dps, fx.burn.duration, fx.burn.maxStacks);

    // 喷火坦克：1 格溅射（一半伤害，同样带燃烧）
    if (fx.splash) {
      const radius = fx.splash * CONFIG.tile;
      for (const o of g.enemies) {
        if (o === target || o.dead) continue;
        if (Math.hypot(o.x - target.x, o.y - target.y) <= radius) {
          const splashDamage = Math.max(1, Math.round(p.damage * (fx.splashFactor || 0.5)));
          applyDamage(g, o, splashDamage, p.damageType, false);
          if (fx.burn) applyBurn(o, fx.burn.dps, fx.burn.duration, fx.burn.maxStacks);
        }
      }
    }

    // 喷火坦克满编队：燃烧扩散到周围 1.5 格
    if (fx.burnSpread && fx.burn) {
      const radius = fx.burnSpread * CONFIG.tile;
      for (const o of g.enemies) {
        if (o === target || o.dead) continue;
        if (Math.hypot(o.x - target.x, o.y - target.y) <= radius) {
          applyBurn(o, fx.burn.dps, fx.burn.duration, fx.burn.maxStacks);
        }
      }
    }

    // 重装坦克范围攻击（v1.15.0）：命中点周围 N 格内的敌车一起受伤 + 冲击波
    if (fx.aoeRadius) {
      const radius = fx.aoeRadius * CONFIG.tile;
      const aoeDamage = Math.max(1, Math.round(p.damage * (fx.aoeFactor || 1)));
      for (const o of g.enemies) {
        if (o === target || o.dead) continue;
        if (Math.hypot(o.x - target.x, o.y - target.y) <= radius) {
          applyDamage(g, o, aoeDamage, p.damageType, false);
          spawnHitParticles(g, o.x, o.y, '#FFD97A');
        }
      }
      g.aoeFx.push({ x: target.x, y: target.y, radius, life: 0.45, maxLife: 0.45 });
      spawnExplosion(g, target.x, target.y, p.explosion || 'gray', 34);
    }

    // 电磁坦克：链式打下一个目标（伤害递减，3 级多链一个）
    if (fx.chain && fx.chain > 1) {
      let from = target;
      const hit = [target];
      for (let i = 1; i < fx.chain; i++) {
        let next = null;
        let bestD = (fx.chainRange || 2.5) * CONFIG.tile;
        for (const o of g.enemies) {
          if (o.dead || hit.includes(o)) continue;
          const d = Math.hypot(o.x - from.x, o.y - from.y);
          if (d <= bestD) {
            bestD = d;
            next = o;
          }
        }
        if (!next) break;
        const amount = Math.max(1, Math.round(p.damage * Math.pow(fx.chainFactor || 0.7, i)));
        applyDamage(g, next, amount, p.damageType, false);
        if (fx.slow) applySlow(next, fx.slow.factor, fx.slow.duration);
        // 满级电磁坦克：每跳一次画一道电弧（从上一辆串到下一辆）
        if (fx.lightning) {
          g.chainFx.push({
            x1: from.x, y1: from.y, x2: next.x, y2: next.y,
            timer: 0.28, duration: 0.28, seed: Math.random() * 100
          });
        }
        hit.push(next);
        from = next;
      }
    }
  }

  function damageBase(g, amount) {
    const guard = Math.max(0, Math.min(0.6, g.baseGuard || 0));
    const glass = g.perks && g.perks.glass ? (CONFIG.perkGlassBaseIncoming || 1) : 1;
    const real = Math.max(1, Math.round(amount * (1 - guard) * glass));
    g.baseHp = Math.max(0, g.baseHp - real);
    g.shake = 10;
    const base = g.path.pts[g.path.pts.length - 2];
    spawnExplosion(g, base.x, base.y - 4, 'orange', 56);
    addText(g, base.x, base.y - 40, '-' + real, '#ff6b6b');
    if (g.baseHp <= 0) g.phase = 'lose';
  }

  function clearWave(g) {
    if (g.wave >= g.totalWaves) {
      g.phase = 'win';
      g.auto = false;
      g.interTimer = 0;
      addText(g, CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2, CONFIG.boardY + 40, '敌军全灭！', '#FFE08A');
      return;
    }
    // 本波击毁赚到的军费在这一刻入账（战斗期间只能花上一波结束时的军费）
    const pending = g.pendingIncome || 0;
    g.pendingIncome = 0;
    const moneyNow = g.money + pending;
    const interestCap = CONFIG.interestCap + (g.perks.overtime ? 2 : 0);
    const interest = Math.min(interestCap, Math.floor(moneyNow / CONFIG.interestPer));
    const magnet = g.perks.magnet ? (CONFIG.perkMagnetMoney || 0) : 0;
    const bonus = CONFIG.waveBonus + interest + magnet;
    const doneWave = g.wave;
    // 冷却剂按波衰减：本波结算后少 1 波
    if ((g.coolantWaves || 0) > 0) g.coolantWaves -= 1;
    g.money = moneyNow + bonus;
    g.wave += 1;
    g.interTimer = g.auto ? CONFIG.interWaveDelay : 0;
    g.lastBonus = { wave: doneWave, waveBonus: CONFIG.waveBonus, interest, pending, total: bonus + pending };
    // 一波结束把还在飞的子弹一起清掉：否则休整阶段子弹会“定格”停在战场上
    g.projectiles.length = 0;

    const doneStage = stageOfWave(doneWave);
    const doneIdx = doneStage ? doneWave - doneStage.from + 1 : doneWave;
    addText(
      g,
      CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2,
      CONFIG.boardY + 40,
      '第 ' + doneIdx + ' 波清完 +' + (bonus + pending) + (pending > 0 ? '（击毁 ' + pending + '）' : ''),
      '#E8C36A'
    );

    // 跨关：先停一下给「过关提示」，玩家确认后再换图（避免画面突然变化）
    const nextStage = stageOfWave(g.wave);
    if (nextStage && nextStage.id !== g.stage) {
      g.phase = 'stageclear';
      g.stageTimer = 0;
      const cur = stageOfWave(g.stage) || {};
      addText(
        g,
        CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2,
        CONFIG.boardY + 70,
        (cur.name || '第一关') + ' · 已通过',
        '#FFE08A'
      );
      return;
    }

    // 清完指定波次后：先选战场补给
    const perkWaves = CONFIG.perkWaves || [2, 5, 8];
    if (perkWaves.indexOf(doneWave) >= 0 && unownedPerks(g).length > 0) {
      g.phase = 'perk';
      g.perkChoices = pickPerkChoices(g);
    } else {
      g.phase = 'prep';
    }
  }

  // 跨关过渡第二步：换到下一关地图并播「第二关 · 敌军增援」介绍，介绍结束后自动回到备战
  function advanceStage(g) {
    if (g.phase !== 'stageclear') return false;
    const next = stageOfWave(g.wave);
    if (next && next.id !== g.stage) applyStageMap(g, next.id);
    g.projectiles.length = 0;
    g.phase = 'stageintro';
    g.stageTimer = 0;
    addText(
      g,
      CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2,
      CONFIG.boardY + 70,
      (next ? next.name : '第二关') + ' · 敌军增援',
      '#FFB347'
    );
    return true;
  }

  function update(g, dt) {
    g.shake = Math.max(0, g.shake - dt * 40);

    // 自动升星：开着就每帧尝试合成（每帧最多 4 次，避免卡顿）
    if (g.autoMerge && g.phase !== 'win' && g.phase !== 'lose') autoMergePass(g, 4);

    // 满级指挥坦克光环（部署位置/星级变化后一帧内生效）
    updateAuraHaste(g);

    for (const t of g.texts) { t.life -= dt; t.y += t.vy * dt; }
    g.texts = g.texts.filter(t => t.life > 0);

    for (const p of g.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt;
    }
    g.particles = g.particles.filter(p => p.life > 0);

    for (const ex of g.explosions) ex.timer -= dt;
    g.explosions = g.explosions.filter(ex => ex.timer > 0);

    // 挖掘动画在准备阶段也要走
    tickDigFx(g, dt);

    // 自动模式：准备阶段倒计时，到点自动开下一波
    if (g.auto && g.phase === 'prep') {
      g.interTimer = Math.max(0, g.interTimer - dt);
      if (g.interTimer <= 0) startWave(g);
    }

    // 跨关过渡：过关提示（等玩家确认 / 自动模式几秒后自动进）→ 第二关介绍 → 备战
    if (g.phase === 'stageclear') {
      g.stageTimer = (g.stageTimer || 0) + dt;
      if (g.auto && g.stageTimer >= (CONFIG.stageClearAutoSeconds || 4)) advanceStage(g);
      return;
    }
    if (g.phase === 'stageintro') {
      g.stageTimer = (g.stageTimer || 0) + dt;
      if (g.stageTimer >= (CONFIG.stageIntroSeconds || 1.8)) {
        g.phase = 'prep';
        g.stageTimer = 0;
        g.interTimer = g.auto ? (CONFIG.stageIntroPrepDelay || 5) : 0;
      }
      return;
    }

    if (g.phase !== 'battle') return;

    // 只统计战斗时间，准备阶段不计入「用时」
    g.time += dt;
    // 电子干扰倒计时 + 指挥坦克大招冷却
    if ((g.jamTimer || 0) > 0) g.jamTimer = Math.max(0, g.jamTimer - dt);
    updateUltimates(g, dt);

    // 出怪
    if (g.spawnList.length > 0) {
      g.spawnTimer -= dt;
      if (g.spawnTimer <= 0) {
        spawnEnemy(g, g.spawnList.shift());
        g.spawnTimer += CONFIG.waveInterval;
      }
    }

    // 雷（全屏轰炸）：下一波开场 3 秒后，对场上所有敌车造成 120 伤害
    if (g.bombPending > 0) {
      g.bombTimer = (g.bombTimer || 0) + dt;
      if (g.bombTimer >= 3) {
        let hit = 0;
        for (const e of g.enemies) {
          if (!e.dead) {
            hurt(g, e, 120, '#FFB347', true);
            hit += 1;
          }
        }
        if (hit > 0) {
          g.bombPending -= 1;
          g.bombTimer = 0;
          addText(g, CONFIG.boardX + CONFIG.cols * CONFIG.tile / 2, CONFIG.boardY + 20, '全屏轰炸！', '#FFB347');
        }
      }
    }

    // 持续伤害与状态计时
    for (const e of g.enemies) {
      if (e.dead) continue;
      e.dotTextTimer = Math.max(0, (e.dotTextTimer || 0) - dt);
      const showDot = e.dotTextTimer <= 0;

      if (e.burnTimer > 0) {
        e.burnTimer -= dt;
        const dmg = (e.burnDps || 0) * (e.burnStacks || 0) * dt;
        if (dmg > 0) hurt(g, e, dmg, '#ff9a3c', false);
        if (showDot && !e.dead) addText(g, e.x, e.y - 30, '燃烧', '#ff9a3c');
        if (e.burnTimer <= 0) { e.burnStacks = 0; e.burnDps = 0; }
      }
      if (e.bleedTimer > 0) {
        e.bleedTimer -= dt;
        const dmg = (e.bleedDps || 0) * (e.bleedStacks || 0) * dt;
        if (dmg > 0) hurt(g, e, dmg, '#ff6b6b', false);
        if (showDot && !e.dead) addText(g, e.x, e.y - 30, '破损', '#ff6b6b');
        if (e.bleedTimer <= 0) { e.bleedStacks = 0; e.bleedDps = 0; }
      }
      if (showDot && (e.burnTimer > 0 || e.bleedTimer > 0)) e.dotTextTimer = 0.5;

      if (e.armorBreakTimer > 0) {
        e.armorBreakTimer -= dt;
        if (e.armorBreakTimer <= 0) e.armorBreak = 0;
      }
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowFactor = 1;
      }
      // 防弹护盾计时（第二关起部分敌车自带）
      if ((e.shieldTimer || 0) > 0) e.shieldTimer = Math.max(0, e.shieldTimer - dt);
      if ((e.shieldFlash || 0) > 0) e.shieldFlash = Math.max(0, e.shieldFlash - dt);
    }

    // 敌人前进 / 漏怪扣血
    for (const e of g.enemies) {
      if (e.dead) continue;
      const slow = e.slowTimer > 0 ? e.slowFactor : 1;
      const jam = (g.jamTimer || 0) > 0 ? (CONFIG.perkJamSpeed || 1) : 1;
      // 主战坦克大招：敌方全体移速 ×0.5
      const ultSlow = (g.enemySlowTimer || 0) > 0 ? (g.enemySlowFactor || 0.5) : 1;
      e.dist += e.speed * CONFIG.tile * dt * slow * jam * ultSlow;
      if (e.dist >= g.path.total) {
        e.dead = true;
        damageBase(g, e.leak);
      } else {
        const p = pointAt(g.path, e.dist);
        const dx = p.x - e.x;
        const dy = p.y - e.y;
        e.x = p.x;
        e.y = p.y;
        // 朝向按位移主轴决定，用来选坦克的上/下/左/右车身
        if (Math.abs(dx) > Math.abs(dy)) {
          if (Math.abs(dx) > 0.01) e.dir = dx > 0 ? 'right' : 'left';
        } else if (Math.abs(dy) > 0.01) {
          e.dir = dy > 0 ? 'down' : 'up';
        }
      }
      e.animTime = (e.animTime || 0) + dt;
    }
    g.enemies = g.enemies.filter(e => !e.dead);
    if (g.phase === 'lose') return;

    // 工人转向 + 索敌开火
    for (const w of g.workers) {
      w.attackAnim = Math.max(0, (w.attackAnim || 0) - dt);
      w.animTime = (w.animTime || 0) + dt;
      w.cooldown -= dt;

      // 有射程内目标就面向目标；否则面向最近的敌人；都没有就保持原朝向
      const target = findTarget(g, w);
      const faceTarget = target || findNearestEnemy(g, w);
      if (faceTarget) {
        const dx = faceTarget.x - w.x;
        const dy = faceTarget.y - w.y;
        w.aim = Math.atan2(dy, dx);
        // 8 方向：0/2/4/6 是正方向，1/3/5/7 用同向车身再旋转 45°
        const sector = ((Math.round(w.aim / (Math.PI / 4)) % 8) + 8) % 8;
        w.dir = ['right', 'down', 'left', 'up'][sector >> 1];
        w.tilt = (sector % 2) ? Math.PI / 4 : 0;
        w.facing = dx < 0 ? -1 : 1;
      }

      if (w.cooldown > 0 || !target) continue;

      fire(g, w, target);
      w.cooldown = effectiveInterval(w, g);
      w.attackAnim = CONFIG.attackAnimDuration;
      w.attacks += 1;
    }

    // 投掷物：progress 驱动直线飞行，命中即结算
    for (const p of g.projectiles) {
      if (p.dead) continue;
      const t = p.target;
      if (t && !t.dead) { p.lastX = t.x; p.lastY = t.y; }

      p.progress = Math.min(1, p.progress + dt / p.duration);
      p.x = p.startX + (p.lastX - p.startX) * p.progress;
      p.y = p.startY + (p.lastY - p.startY) * p.progress;
      p.spin += dt * 14;
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 6) p.trail.shift();

      if (p.progress >= 1) {
        p.dead = true;
        if (t && !t.dead) {
          applyDamage(g, t, p.damage, p.damageType, p.counter);
          applyEffects(g, p, t);
          if (p.bullet === 'fireball' || p.bullet === 'waterjet') {
            spawnExplosion(g, t.x, t.y, p.explosion || 'orange', 26);
          }
        } else if (p.free) {
          // 散弹：落点附近命中最近的敌车
          let best = null;
          let bestD = CONFIG.tile * 0.55;
          for (const e of g.enemies) {
            if (e.dead) continue;
            const d = Math.hypot(e.x - p.lastX, e.y - p.lastY);
            if (d <= bestD) { bestD = d; best = e; }
          }
          if (best) {
            applyDamage(g, best, p.damage, p.damageType, p.counter);
            applyEffects(g, p, best);
            // 白色粒子命中：补一圈小白光
            spawnExplosion(g, best.x, best.y, 'white', 26);
          }
        }
      }
    }
    g.projectiles = g.projectiles.filter(p => !p.dead);
    g.enemies = g.enemies.filter(e => !e.dead);
    if (g.phase === 'lose') return;

    // 本波清完：出完了 & 场上没敌车 → 结算进入下一波
    if (g.spawnList.length === 0 && g.enemies.length === 0) {
      clearWave(g);
    }
  }

  return {
    createGame,
    recruit,
    discardBench,
    buyShovel,
    moveWorker,
    canMove,
    canDig,
    dugCount,
    obstacleAt,
    getWorkerAt,
    startWave,
    startAuto,
    advanceStage,
    restart,
    update,
    syncCrew,
    autoMergePass,
    choosePerk,
    effectiveEffects,
    effectiveInterval,
    updateUltimates,
    refreshAllStats,
    damageBase,
    computeDamage,
    applyDamage,
    applyEffects,
    gridToPixel,
    pointAt,
    buildPath
  };
});
