/* 坦克五连 · 入口
 * 部署区在底部：5 个位置，花 5 军费一次补 5 辆随机坦克；
 * 鼠标拖拽：部署区 ↔ 场上、场上 ↔ 场上；两辆同型同级叠一起升级。
 */
(function () {
  const CONFIG = window.GD5Config;
  const sim = window.GD5Sim;
  const render = window.GD5Render;
  const SFX = window.GD5Audio;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const game = sim.createGame();

  // 像素图资源；加载失败会自动退回色块/几何图形
  function loadImage(src) {
    const img = new Image();
    img.src = src;
    img.onerror = () => console.warn('图片加载失败：' + src);
    return img;
  }

  // 坦克素材包：图集 + 子弹 + 爆炸 + 星徽 + 补给道具图标
  const TANK = 'assets/tanks/';
  // yellow = P1 黄色指挥坦克调色板（tools/make_ace_assets.py 生成）
  const TANK_PALETTES = ['brown', 'gray_white', 'green', 'red_white', 'blue', 'gray', 'green_yellow', 'gray_dark', 'red_cyan', 'yellow'];
  // 后 4 种车身（tank5~8）：我方 6★ 精英皮肤 + 第二关新敌车 + Boss 换色
  const TANK_PALETTES8 = ['brown', 'gray_white', 'green', 'red_white', 'blue',
    'gray', 'green_yellow', 'gray_dark', 'red_cyan',
    'blue_cyan', 'red_blue', 'white_red', 'green_dark', 'green_cyan', 'red_gray', 'blue_white',
    'yellow'];
  const BULLET_FILES = {
    brick: 'brick_4x4.png',
    steelbolt: 'steelbolt_4x6.png',
    nail: 'nail_2x4.png',
    fireball: 'fireball_8x8.png',
    waterjet: 'waterjet_4x8.png',
    enemy: 'enemy_4x4.png',
    enemy_elite: 'enemy_elite_4x4.png'
  };
  const EXPLOSION_COLORS = ['white', 'orange', 'blue', 'green', 'gray'];
  const PERK_ICONS = ['tank_real', 'star_big_a', 'star_big_b', 'boot', 'shield', 'bomb_a', 'bomb_b', 'crosshair', 'boat', 'helmet',
    'radar', 'crack', 'bounty', 'coolant', 'magnet', 'jammer'];

  const tankAtlas = {};
  TANK_PALETTES.forEach(p => { tankAtlas[p] = loadImage(TANK + 'atlas/' + p + '.png'); });
  const tankAtlas8 = {};
  TANK_PALETTES8.forEach(p => { tankAtlas8[p] = loadImage(TANK + 'atlas8/' + p + '.png'); });

  const bullets = {};
  Object.keys(BULLET_FILES).forEach(k => { bullets[k] = loadImage(TANK + 'bullets/' + BULLET_FILES[k]); });

  const explosions = {};
  EXPLOSION_COLORS.forEach(c => {
    explosions[c] = [1, 2, 3, 4].map(i => loadImage(TANK + 'explosions/' + c + '_' + i + '.png'));
  });

  const powerups = {};
  PERK_ICONS.forEach(n => { powerups[n] = loadImage(TANK + 'powerups/' + n + '.png'); });

  // 推土机序列帧（v1.15.3）：清障时播放「推土」动画，静态图标用第 1 帧
  const BULLDOZER = TANK + 'bulldozer/';
  const bulldozerFrames = [1, 2, 3, 4, 5, 6].map(i => loadImage(BULLDOZER + 'frame' + i + '.png'));

  const assets = {
    tankAtlas,
    tankAtlas8,
    bullets,
    explosions,
    powerups,
    bulldozer: bulldozerFrames,
    uiStar: loadImage(TANK + 'ui/star.png'),
    terrain: {
      brick: loadImage('assets/terrain/brick.png'),
      steel: loadImage('assets/terrain/steel.png'),
      grass: loadImage('assets/terrain/grass.png'),
      ice: loadImage('assets/terrain/ice.png'),
      water: loadImage('assets/terrain/water.png'),
      water2: loadImage('assets/terrain/water2.png')
    }
  };

  let paused = false;
  let speed = 1;
  let hoverSlot = -1;
  let drag = null;        // { zone, index, worker, ghost }
  let dragTarget = null;  // { zone, index }
  let dragOk = false;
  let lastMoney = game.money;
  let moneyFlashUntil = 0;
  let hintText = '';
  let hintUntil = 0;

  const el = id => document.getElementById(id);
  const moneyEl = el('money');
  const incomeEl = el('income');
  const countdownEl = el('countdown');
  const waveEl = el('wave');
  const baseHpEl = el('baseHp');
  const baseMaxEl = el('baseMax');
  const phaseEl = el('phaseLabel');
  const startBtn = el('startBtn');
  const flowHintEl = el('flowHint');
  const speedBtn = el('speedBtn');
  const soundBtn = el('soundBtn');
  const autoMergeBtn = el('autoMergeBtn');
  const stageEl = el('stageLabel');
  const restartBtn = el('restartBtn');
  const recruitBtn = el('recruitBtn');
  const recruitMetaEl = el('recruitMeta');
  const benchEl = el('bench');
  const benchDugEl = el('benchDug');
  const shovelSlotEl = el('shovelSlot');
  const shovelCountEl = el('shovelCount');
  const shovelBuyEl = el('shovelBuy');
  const waveTitleEl = el('waveTitle');
  const waveCountEl = el('waveCount');
  const wavePreviewEl = el('wavePreview');
  const waveHintEl = el('waveHint');
  const crewEl = el('crew');
  const perkTagsEl = el('perkTags');
  const overlay = el('overlay');
  const overlayTitle = el('overlayTitle');
  const overlayText = el('overlayText');
  const overlayRestart = el('overlayRestart');
  const perkOverlay = el('perkOverlay');
  const perkTitle = el('perkTitle');
  const perkChoicesEl = el('perkChoices');
  const stageOverlay = el('stageOverlay');
  const stageTitleEl = el('stageTitle');
  const stageTextEl = el('stageText');
  const stageBtn = el('stageBtn');
  const debugEl = el('debug');

  baseMaxEl.textContent = game.maxBaseHp;

  function phaseText(phase) {
    if (phase === 'prep') return '备战';
    if (phase === 'battle') return '交战中';
    if (phase === 'perk') return '选补给';
    if (phase === 'stageclear') return '第一关通过';
    if (phase === 'stageintro') return '进入第二关';
    if (phase === 'win') return '敌军全灭';
    if (phase === 'lose') return '基地失守';
    return phase;
  }

  // 音效开关：默认开，关掉后记在 localStorage
  function syncSoundBtn() {
    if (!soundBtn) return;
    const on = !!(SFX && SFX.isEnabled());
    soundBtn.textContent = on ? '音效 开' : '音效 关';
    soundBtn.classList.toggle('muted', !on);
  }

  // 自动升星：默认关，选择记在 localStorage；开着时场上/部署区自动合成
  const AUTO_KEY = 'gd5_automerge';
  function loadAutoPref() {
    try {
      return localStorage.getItem(AUTO_KEY) === '1';
    } catch (e) {
      return false;
    }
  }
  function syncAutoMergeBtn() {
    if (!autoMergeBtn) return;
    const on = !!game.autoMerge;
    autoMergeBtn.textContent = on ? '自动升星 开' : '自动升星 关';
    autoMergeBtn.classList.toggle('muted', !on);
  }
  function toggleAutoMerge() {
    game.autoMerge = !game.autoMerge;
    try { localStorage.setItem(AUTO_KEY, game.autoMerge ? '1' : '0'); } catch (e) { /* 忽略 */ }
    if (game.autoMerge) sim.autoMergePass(game, 8);
    syncAutoMergeBtn();
    benchSig = '';
    updateHud();
  }

  // 按关卡 id 取名字
  function stageNameById(id) {
    const s = (CONFIG.stages || []).find(x => x.id === id);
    return s ? s.name : '';
  }

  // 波次在本关内的序号（第一关 1~10、第二关 1~50），HUD 显示「第 1/10 波」而不是全局 1/60
  function stageInfo(wave) {
    const s = (CONFIG.stages || []).find(x => wave >= x.from && wave <= x.to);
    if (!s) return { idx: wave, total: game.totalWaves, name: '' };
    return { idx: wave - s.from + 1, total: s.to - s.from + 1, name: s.name };
  }

  // 刷新征召：备战时、交战中都能用；部署区被占也直接整批覆盖
  function canRecruit() {
    if (game.phase === 'win' || game.phase === 'lose') return false;
    return game.money >= CONFIG.recruitCost;
  }

  // 部署区缩略图：按等级取 1/2/3 形态
  function benchForm(w) {
    const forms = w.visual && w.visual.forms;
    if (forms && forms.length) {
      return forms[Math.min(forms.length - 1, Math.max(0, (w.star || 1) - 1))];
    }
    return 'tank' + Math.min(3, Math.max(1, w.star || 1));
  }

  // 工程车专用位：显示库存数量，用完置灰
  let shovelStockShown = -1;
  function renderShovelStock() {
    if (!shovelSlotEl) return;
    const n = Math.max(0, game.shovelStock || 0);
    if (n === shovelStockShown) return;
    shovelStockShown = n;
    if (shovelCountEl) shovelCountEl.textContent = '×' + n;
    shovelSlotEl.classList.toggle('empty', n <= 0);
  }

  // 部署区 DOM 只在内容变化时重建
  let benchSig = '';
  function benchSignature() {
    return game.bench.map(w => (w ? w.type + w.star : '-')).join(',') +
      '|' + game.phase + '|' + (canRecruit() ? '1' : '0');
  }

  function renderBench() {
    if (drag) return; // 拖拽期间不重建，避免把正在拖的卡片删掉
    const sig = benchSignature();
    if (sig === benchSig) return;
    benchSig = sig;

    benchEl.innerHTML = '';
    game.bench.forEach((w, i) => {
      const slot = document.createElement('div');
      slot.className = 'bench-slot';
      slot.dataset.benchIndex = String(i);

      if (!w) {
        slot.classList.add('empty');
        slot.innerHTML = '<span class="bench-empty">空位</span>';
        benchEl.appendChild(slot);
        return;
      }

      slot.classList.add('has-worker');
      if (w.star >= 4) slot.classList.add('star-many');
      const tankIcon = w.type === 'shovel'
        ? '<img class="bench-tank bench-bulldozer" src="' + BULLDOZER + 'frame1.png" alt="">'
        : (w.visual && w.visual.palette)
          ? '<img class="bench-tank" src="' + TANK + 'frames/' + w.visual.palette + '_' + benchForm(w) + '.png" alt="">'
          : '<span class="bench-emoji">' + w.tool + '</span>';
      slot.innerHTML =
        '<span class="bench-star">' + '★'.repeat(w.star) + '</span>' +
        '<button class="bench-x" type="button" title="退役这辆坦克">×</button>' +
        tankIcon +
        '<span class="bench-name">' + w.name + '</span>' +
        (w.type === 'shovel' ? '<span class="bench-tag">清障</span>' : '');

      slot.addEventListener('mousedown', ev => {
        if (ev.button !== 0) return;   // 右键不触发拖拽
        if (ev.target && ev.target.classList.contains('bench-x')) return;
        ev.preventDefault();
        startDrag('bench', i, ev);
      });
      slot.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        if (ev.target && ev.target.classList.contains('bench-x')) return;
        autoDeploy(i);
      });

      const xBtn = slot.querySelector('.bench-x');
      xBtn.addEventListener('mousedown', ev => ev.stopPropagation());
      xBtn.addEventListener('click', ev => {
        ev.stopPropagation();
        sim.discardBench(game, i);
        benchSig = '';
        updateHud();
      });

      benchEl.appendChild(slot);
    });
  }

  // 右键征召区的坦克：自动部署到战场上随机一个空位（工程车除外，它只能清障）
  function autoDeploy(index) {
    if (game.phase === 'win' || game.phase === 'lose') return;
    const w = game.bench[index];
    if (!w) return;
    if (w.type === 'shovel') {
      hintText = '推土机不能直接上场：拖到砖墙/铁墙/草丛/水面上清出部署位';
      hintUntil = performance.now() + 2800;
      return;
    }
    const empty = game.slots.filter(s => !s.worker);
    if (!empty.length) {
      hintText = '场上没有空部署位：先用推土机清障，或把两辆相同的叠一起升级';
      hintUntil = performance.now() + 2800;
      return;
    }
    const target = empty[Math.floor(Math.random() * empty.length)];
    const res = sim.moveWorker(game, { zone: 'bench', index }, { zone: 'field', index: target.index });
    if (res && res.ok) {
      benchSig = '';
      hintText = '已自动部署「' + w.name + '」到空位';
      hintUntil = performance.now() + 2000;
      updateHud();
    }
  }

  // 本波情报：敌军组成 + 应对提示 + 剩余数量
  let intelSig = '';
  function waveHintText(spec) {
    const hints = [];
    if (spec.rust) hints.push('重型坦克怕燃烧：上喷火坦克');
    if (spec.rat) hints.push('突击车跑得快：主战坦克减速');
    if (spec.rotten) hints.push('运兵车血厚：重装坦克破甲 + 集火');
    if (spec.phantom) hints.push('隐袭战车轻甲：速射坦克追击');
    if (spec.cannon) hints.push('攻坚炮车重甲：喷火坦克烧');
    if (spec.bastion) hints.push('要塞战车重甲高血：破甲叠满再集火');
    if ((spec.monkey || 0) >= 10) hints.push('侦察车成群：喷火溅射 / 电磁链');
    if (!hints.length) hints.push('先凑 3 辆同型坦克组队，再考虑升级');
    return hints.slice(0, 2).join(' · ');
  }

  function renderIntel() {
    const spec = CONFIG.waves[game.wave - 1] || {};
    const entries = Object.keys(spec).map(id => ({ id, def: CONFIG.enemies[id], count: spec[id] }));
    const total = entries.reduce((n, e) => n + e.count, 0);
    const bigBoss = game.wave % 5 === 0;
    const remaining = game.enemies.reduce((n, e) => n + (e.dead ? 0 : 1), 0) + game.spawnList.length;
    const sig = game.wave + '|' + game.phase + '|' + remaining + '|' + entries.map(e => e.id + e.count).join(',');
    if (sig === intelSig) return;
    intelSig = sig;

    const waveInfo = stageInfo(game.wave);
    waveTitleEl.textContent = game.phase === 'stageclear'
      ? '下一波 · ' + waveInfo.name + ' 第 ' + waveInfo.idx + ' 波'
      : '第 ' + waveInfo.idx + ' 波情报';
    waveCountEl.textContent = '共 ' + total + ' 辆（含 1 Boss）' + (game.phase === 'battle' ? ' · 剩余 ' + remaining : '');
    const chips = entries.map(e => {
      const armor = e.def.armor === 'heavy'
        ? '<i class="tag heavy">重甲</i>'
        : e.def.armor === 'light'
          ? '<i class="tag light">轻甲</i>'
          : '';
      return '<span class="enemy-chip"><span class="ec-dot" style="background:' + e.def.color + '"></span>' +
        e.def.name + ' ×' + e.count + armor + '</span>';
    });
    chips.push('<span class="enemy-chip boss">' + (bigBoss ? '大 Boss ×1' : '小 Boss ×1') + '</span>');
    wavePreviewEl.innerHTML = chips.join('');
    waveHintEl.textContent = waveHintText(spec);
  }

  // 一行/两行放不下时，末尾留一个「+N」胶囊（悬停可见被收起的名字），避免芯片被裁掉一半
  function fitChips(container, nodes, moreClass) {
    const draw = keep => {
      container.innerHTML = '';
      nodes.slice(0, keep).forEach(node => container.appendChild(node));
      if (keep < nodes.length) {
        const more = document.createElement('span');
        more.className = moreClass;
        more.textContent = '+' + (nodes.length - keep);
        more.title = nodes.slice(keep).map(n => (n.textContent || '').trim()).join('、');
        container.appendChild(more);
      }
    };
    draw(nodes.length);
    let keep = nodes.length;
    const overflow = () => {
      const box = container.getBoundingClientRect();
      if (!box.height) return false;
      return [...container.children].some(c => {
        const r = c.getBoundingClientRect();
        return r.bottom > box.bottom + 0.5 || r.right > box.right + 0.5;
      });
    };
    while (keep > 0 && overflow()) {
      keep -= 1;
      draw(keep);
    }
  }

  // 编队条：场上同型坦克 3/5 辆时高亮；指挥坦克在场时额外显示 + 大招加速倒计时
  let crewSig = '';
  function renderCrew() {
    const ids = ['tiler', 'smith', 'carpenter', 'cook', 'plumber'];
    if ((game.crew && game.crew.ace) > 0) ids.push('ace');
    const hasteSec = Math.ceil(game.aceHasteTimer || 0);
    const slowSec = Math.ceil(game.enemySlowTimer || 0);
    const sig = ids.map(id => (game.crew[id] || 0)).join(',') + '|' + game.crewAttack + '|' + hasteSec + '|' + slowSec;
    if (sig === crewSig) return;
    crewSig = sig;

    const nodes = [];
    ids.forEach(id => {
      const def = CONFIG.workers[id];
      const n = game.crew[id] || 0;
      const tier = game.crewTier[id] || 0;
      const chip = document.createElement('span');
      chip.className = 'crew-chip' + (tier === 5 ? ' tier5' : tier === 3 ? ' tier3' : '');
      chip.innerHTML = '<span>' + def.tool + '</span>' + def.name + ' <b>' + n + '</b>';
      chip.title = tier === 5
        ? '满编队：全队攻击 +30%，并触发' + def.name + '专属效果'
        : tier === 3
          ? '组成编队：全队攻击 +15%'
          : '场上凑 3 辆同型坦克组队';
      nodes.push(chip);
    });
    if (game.crewAttack > 1) {
      const buff = document.createElement('span');
      buff.className = 'crew-buff';
      buff.textContent = '全队攻击 +' + Math.round((game.crewAttack - 1) * 100) + '%';
      nodes.push(buff);
    }
    // 指挥坦克大招：全军攻速 +25%，剩余时间实时显示
    if (hasteSec > 0) {
      const aura = document.createElement('span');
      aura.className = 'crew-buff ace-haste';
      aura.textContent = '疾风加速 +25% · ' + hasteSec + 's';
      nodes.push(aura);
    }
    // 主战坦克大招：敌方全体减速（v1.15.0）
    if (slowSec > 0) {
      const chip = document.createElement('span');
      chip.className = 'crew-buff slow';
      const pct = Math.round((1 - (game.enemySlowFactor || 0.5)) * 100);
      chip.textContent = '敌军减速 ' + pct + '% · ' + slowSec + 's';
      nodes.push(chip);
    }
    fitChips(crewEl, nodes, 'crew-chip more');
  }

  // 已拿到的战场补给
  let perkTagSig = '';
  function renderPerkTags() {
    const owned = CONFIG.perks.filter(p => game.perks[p.id]);
    const sig = owned.map(p => p.id).join(',');
    if (sig === perkTagSig) return;
    perkTagSig = sig;
    const nodes = owned.map(p => {
      const tag = document.createElement('span');
      tag.className = 'perk-tag';
      tag.textContent = p.name;
      return tag;
    });
    fitChips(perkTagsEl, nodes, 'perk-tag more');
  }

  // 战场补给三选一弹层
  let perkOverlaySig = '';
  function renderPerkOverlay() {
    const show = game.phase === 'perk';
    perkOverlay.classList.toggle('hidden', !show);
    if (!show) {
      perkOverlaySig = '';
      return;
    }
    const sig = game.wave + '|' + game.perkChoices.map(p => p.id).join(',');
    if (sig === perkOverlaySig) return;
    perkOverlaySig = sig;

    perkTitle.textContent = '战场补给 · 第 ' + game.wave + ' 波开战前';
    perkChoicesEl.innerHTML = '';
    game.perkChoices.forEach(p => {
      const card = document.createElement('button');
      card.className = 'perk-card';
      card.type = 'button';
      card.innerHTML =
        '<img class="perk-icon" src="' + TANK + 'powerups/' + (p.icon || 'tank_real') + '.png" alt="">' +
        '<strong>' + p.name + '</strong><span>' + p.desc + '</span>';
      card.addEventListener('click', () => {
        sim.choosePerk(game, p.id);
        perkOverlaySig = '';
        updateHud();
      });
      perkChoicesEl.appendChild(card);
    });
  }

  // 跨关过渡卡：第一关通过（等玩家确认）→ 第二关介绍（自动计时）
  let stageOverlaySig = '';
  function renderStageOverlay() {
    const show = game.phase === 'stageclear' || game.phase === 'stageintro';
    stageOverlay.classList.toggle('hidden', !show);
    if (!show) { stageOverlaySig = ''; return; }
    const sig = game.phase + '|' + game.baseHp + '|' + game.kills + '|' + Math.round(game.time) + '|' + (game.auto ? 1 : 0);
    if (sig === stageOverlaySig) return;
    stageOverlaySig = sig;
    const cur = stageNameById(game.stage) || '第一关';
    if (game.phase === 'stageclear') {
      stageTitleEl.textContent = cur + ' · 通过！';
      stageTextEl.textContent = '基地还剩 ' + game.baseHp + '/' + game.maxBaseHp + ' 耐久，击毁 ' + game.kills +
        ' 辆敌军，用时 ' + Math.round(game.time) + ' 秒。下一关是全新地图（双 U 蛇形路线），部队重建：上一关的坦克与星级不保留，军费和战场补给继续沿用。';
      stageBtn.textContent = '进入第二关';
      stageBtn.disabled = false;
    } else {
      stageTitleEl.textContent = cur + ' · 敌军增援';
      stageTextEl.textContent = '新战线已展开，基地位置变了；部队从零开始，先花军费重新征召坦克。' +
        (game.auto ? '即将开战…' : '准备好后点「开战」。');
      stageBtn.textContent = '准备中…';
      stageBtn.disabled = true;
    }
  }

  function updateHud() {
    const now = performance.now();
    if (game.money > lastMoney) moneyFlashUntil = now + 400;
    lastMoney = game.money;
    moneyEl.textContent = game.money;
    moneyEl.parentElement.classList.toggle('gain', now < moneyFlashUntil);
    incomeEl.textContent = game.waveIncome;
    // 过关提示期间仍显示刚打完的那一波与当前关，避免“第一关通过”却写着第二关
    const waveShown = game.phase === 'stageclear' ? Math.max(1, game.wave - 1) : game.wave;
    const shownInfo = stageInfo(waveShown);
    waveEl.textContent = shownInfo.idx + '/' + shownInfo.total;
    if (stageEl) stageEl.textContent = stageNameById(game.stage);
    baseHpEl.textContent = game.baseHp;
    baseMaxEl.textContent = game.maxBaseHp;
    phaseEl.textContent = phaseText(game.phase);

    // 主按钮：开战 → 暂停 → 继续；倒计时单独显示在军费下方
    let countdown = '';
    if (game.phase === 'win' || game.phase === 'lose') {
      startBtn.disabled = true;
      startBtn.textContent = '本局结束';
      flowHintEl.textContent = '';
    } else if (game.phase === 'stageclear' || game.phase === 'stageintro') {
      startBtn.disabled = true;
      startBtn.textContent = game.phase === 'stageclear' ? '过关中' : '准备第二关';
      flowHintEl.textContent = game.phase === 'stageclear' ? '第一关已通过，点弹窗进入第二关' : '第二关即将开始';
      if (game.phase === 'stageclear') countdown = '第一关 · 已通过';
    } else if (!game.auto) {
      startBtn.disabled = false;
      startBtn.textContent = '开战';
      flowHintEl.textContent = '点击开战，每 20 秒来一波敌军';
      if (game.phase === 'prep') countdown = '准备中';
    } else if (paused) {
      startBtn.disabled = false;
      startBtn.textContent = '继续';
      flowHintEl.textContent = '已暂停';
      if (game.phase === 'prep') countdown = '暂停 · ' + Math.ceil(game.interTimer) + 's';
    } else {
      startBtn.disabled = false;
      startBtn.textContent = '暂停';
      if (game.phase === 'prep') {
        flowHintEl.textContent = '休整中';
        countdown = '下一波 ' + Math.ceil(game.interTimer) + 's';
      } else if (game.phase === 'battle') flowHintEl.textContent = '交战中';
      else if (game.phase === 'perk') flowHintEl.textContent = '选完补给自动继续';
      else flowHintEl.textContent = '';
    }
    if (countdownEl) countdownEl.textContent = countdown;
    speedBtn.textContent = speed === 2 ? '正常速' : '加速';

    // 部署区信息：已清出的部署位（工程车不限次数）
    const dugNow = game.slots.filter(s => s.dug).length;
    benchDugEl.textContent = String(dugNow);

    const benchCount = game.bench.filter(w => w).length;
    const benchBusy = benchCount > 0;
    recruitBtn.disabled = !canRecruit();
    recruitBtn.textContent = (benchBusy ? '刷新 · ' : '征召 · ') + CONFIG.recruitCost + ' 军费';

    if (drag) {
      if (drag.worker.type === 'shovel') {
        recruitMetaEl.textContent = '推土机：拖到砖墙/铁墙/草丛/水面上清出部署位（专用位库存 ' + (game.shovelStock || 0) + ' 辆）';
      } else {
        recruitMetaEl.textContent = '松开鼠标部署；两辆相同坦克叠一起升级';
      }
    } else if (benchBusy) {
      const hasShovel = game.bench.some(w => w && w.type === 'shovel');
      if (game.money < CONFIG.recruitCost) {
        recruitMetaEl.textContent = '军费不够（本波已赚 ' + game.waveIncome + '）· 现有 ' + benchCount + ' 辆，刷新会覆盖';
      } else if (hasShovel) {
        recruitMetaEl.textContent = '推土机可拖到地形上清障（专用位还有 ' + (game.shovelStock || 0) + ' 辆）· 点「刷新」整批换 5 辆';
      } else {
        recruitMetaEl.textContent = '点「刷新」花 5 军费整批换 5 辆，现有 ' + benchCount + ' 辆会被覆盖';
      }
    } else if (game.money < CONFIG.recruitCost) {
      recruitMetaEl.textContent = '军费不够 · 本波击毁已赚 ' + game.waveIncome + ' 军费';
    } else {
      recruitMetaEl.textContent = '花 5 军费征召 5 辆随机坦克 · 备战时和交战中都能用';
    }
    if (performance.now() < hintUntil) recruitMetaEl.textContent = hintText;

    renderBench();
    renderShovelStock();
    renderIntel();
    renderCrew();
    renderPerkTags();
    renderPerkOverlay();
    renderStageOverlay();

    const finished = game.phase === 'win' || game.phase === 'lose';
    overlay.classList.toggle('hidden', !finished);
    if (finished) {
      if (game.phase === 'win') {
        overlayTitle.textContent = '敌军全灭！';
        overlayText.textContent = game.totalWaves + ' 波攻势全清（两关），基地还剩 ' + game.baseHp + ' 耐久，用时 ' + game.time.toFixed(1) + ' 秒。';
      } else {
        overlayTitle.textContent = '基地失守，重开';
        overlayText.textContent = '撑到第 ' + game.wave + ' 波，击毁 ' + game.kills + ' 辆敌军。';
      }
    }

    const imgOk = img => img.complete && img.naturalWidth > 0;
    const tankLoaded = TANK_PALETTES.filter(p => imgOk(tankAtlas[p])).length;
    const eliteLoaded = TANK_PALETTES8.filter(p => imgOk(tankAtlas8[p])).length;
    const bulletLoaded = Object.keys(bullets).filter(k => imgOk(bullets[k])).length;
    const expLoaded = EXPLOSION_COLORS.filter(c => explosions[c].some(imgOk)).length;
    const spriteState = 'tk' + tankLoaded + '/' + TANK_PALETTES.length +
      ' el' + eliteLoaded + '/' + TANK_PALETTES8.length +
      ' bl' + bulletLoaded + '/' + Object.keys(bullets).length +
      ' ex' + expLoaded + '/' + EXPLOSION_COLORS.length +
      ' st' + (imgOk(assets.uiStar) ? 1 : 0);

    debugEl.textContent = 'wave=' + game.wave + '/' + game.totalWaves +
      ' workers=' + game.workers.length +
      ' enemies=' + game.enemies.length +
      ' base=' + game.baseHp +
      ' money=' + game.money +
      ' phase=' + game.phase +
      ' kills=' + game.kills +
      ' income=' + game.waveIncome +
      ' dug=' + game.slots.filter(s => s.dug).length +
      ' crew=' + game.crewAttack +
      ' auto=' + (game.auto ? 1 : 0) +
      ' inter=' + Math.ceil(game.interTimer) +
      ' dig=' + (game.digFx ? game.digFx.length : 0) +
      ' ob=' + (game.obstacles ? Object.keys(game.obstacles).length : 0) +
      ' perks=' + Object.keys(game.perks).filter(k => game.perks[k]).join('+') +
      ' haste=' + Math.ceil(game.aceHasteTimer || 0) +
      ' cool=' + (game.coolantWaves || 0) +
      ' bench=' + game.bench.map(w => (w ? w.type + w.star : '-')).join(',') +
      ' sprite=' + spriteState +
      ' proj=' + game.projectiles.length +
      (drag ? ' drag=' + drag.zone + drag.index : '');
  }

  // 开战 / 暂停 / 继续：一个按钮控制自动波次
  function toggleFlow() {
    if (game.phase === 'win' || game.phase === 'lose') return;
    if (game.phase === 'stageclear' || game.phase === 'stageintro') return;  // 过关过渡由弹窗按钮推进
    if (!game.auto) {
      if (sim.startAuto(game)) paused = false;
    } else if (paused) {
      paused = false;
    } else {
      paused = true;
    }
    updateHud();
  }

  function restart() {
    cleanupDrag();
    sim.restart(game);
    game.autoMerge = loadAutoPref();
    paused = false;
    speed = 1;
    hoverSlot = -1;
    benchSig = '';
    shovelStockShown = -1;   // 重开后工程车库存回到默认值
    crewSig = '';
    perkTagSig = '';
    perkOverlaySig = '';
    stageOverlaySig = '';
    intelSig = '';
    lastMoney = game.money;
    syncAutoMergeBtn();
    updateHud();
  }

  // ---------- 拖拽 ----------

  function canvasPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function slotAt(x, y) {
    // 已部署的坦克车身更大（最高 64px），判定范围放宽一点，方便看悬停信息；
    // 相邻部署位可能同时命中，取离鼠标最近的那个，避免点 B 却拖走 A
    let best = -1;
    let bestD = Infinity;
    for (const s of game.slots) {
      const r = s.worker ? 38 : 30;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d <= r && d < bestD) {
        bestD = d;
        best = s.index;
      }
    }
    return best;
  }

  // 拖到战场上不必精确对准：落在空位附近（1.6 格内）就吸附到最近的那个空位
  function nearestEmptySlot(x, y) {
    let best = -1;
    let bestD = Infinity;
    for (const s of game.slots) {
      if (s.worker) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestD) {
        bestD = d;
        best = s.index;
      }
    }
    return best >= 0 && bestD <= CONFIG.tile * 1.6 ? best : -1;
  }

  function pickDropTarget(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
      const p = canvasPos(clientX, clientY);
      const from = drag ? { zone: drag.zone, index: drag.index } : null;
      const i = slotAt(p.x, p.y);
      // 命中格子且这步合法（空位 / 同型同级升级 / 场上互换）就按鼠标所指的格子来
      if (i >= 0 && (!from || sim.canMove(game, from, { zone: 'field', index: i }))) {
        return { zone: 'field', index: i };
      }
      // 工程车拖到画布上：按格子算落点，用来清出部署位
      if (drag && drag.worker.type === 'shovel') {
        const gx = Math.floor((p.x - CONFIG.boardX) / CONFIG.tile);
        const gy = Math.floor((p.y - CONFIG.boardY) / CONFIG.tile);
        if (gx >= 0 && gx < CONFIG.cols && gy >= 0 && gy < CONFIG.rows) {
          return { zone: 'ground', gx, gy };
        }
      }
      // 没对准（或所指的格子放不了）：吸附到鼠标附近最近的空位
      if (drag && drag.worker.type !== 'shovel') {
        const near = nearestEmptySlot(p.x, p.y);
        if (near >= 0) return { zone: 'field', index: near };
      }
    }
    const hit = document.elementFromPoint(clientX, clientY);
    const benchSlot = hit && hit.closest ? hit.closest('[data-bench-index]') : null;
    if (benchSlot) return { zone: 'bench', index: Number(benchSlot.dataset.benchIndex) };
    return null;
  }

  function startDrag(zone, index, ev) {
    if (game.phase === 'win' || game.phase === 'lose') return;
    const pos = { zone, index };
    const worker = sim.getWorkerAt(game, pos);
    if (!worker) return;

    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    const ghostIcon = worker.type === 'shovel'
      ? '<img class="dg-tank dg-bulldozer" src="' + BULLDOZER + 'frame1.png" alt="">'
      : (worker.visual && worker.visual.palette)
        ? '<img class="dg-tank" src="' + TANK + 'frames/' + worker.visual.palette + '_' + benchForm(worker) + '.png" alt="">'
        : '<span class="dg-emoji">' + worker.tool + '</span>';
    ghost.innerHTML =
      ghostIcon +
      '<span class="dg-star">' + '★'.repeat(worker.star) + '</span>' +
      '<span class="dg-name">' + worker.name + '</span>';
    document.body.appendChild(ghost);

    drag = { zone, index, worker, ghost };
    dragTarget = null;
    dragOk = false;
    document.body.classList.add('is-dragging');   // 整个页面保持“抓取”手势，直到放下
    canvas.classList.remove('can-grab');
    moveGhost(ev.clientX, ev.clientY);

    if (zone === 'bench') {
      const card = benchEl.querySelector('[data-bench-index="' + index + '"]');
      if (card) card.classList.add('dragging');
    } else if (zone === 'stock' && shovelSlotEl) {
      shovelSlotEl.classList.add('dragging');
    }

    window.addEventListener('mousemove', onDragMove);
    window.addEventListener('mouseup', onDragEnd);
    updateHud();
  }

  function moveGhost(x, y) {
    if (!drag || !drag.ghost) return;
    drag.ghost.style.left = x + 'px';
    drag.ghost.style.top = y + 'px';
  }

  function highlightBench(target) {
    benchEl.querySelectorAll('.bench-slot').forEach(node => {
      node.classList.remove('drop-ok', 'drop-bad');
    });
    if (!target || target.zone !== 'bench') return;
    const node = benchEl.querySelector('[data-bench-index="' + target.index + '"]');
    if (node) node.classList.add(dragOk ? 'drop-ok' : 'drop-bad');
  }

  function onDragMove(ev) {
    if (!drag) return;
    moveGhost(ev.clientX, ev.clientY);
    dragTarget = pickDropTarget(ev.clientX, ev.clientY);
    dragOk = dragTarget
      ? sim.canMove(game, { zone: drag.zone, index: drag.index }, dragTarget)
      : false;
    hoverSlot = dragTarget && dragTarget.zone === 'field' ? dragTarget.index : -1;
    highlightBench(dragTarget);
  }

  function onDragEnd(ev) {
    if (!drag) return;
    const dragged = drag.worker;
    const from = { zone: drag.zone, index: drag.index };
    const to = pickDropTarget(ev.clientX, ev.clientY);
    let result = null;
    if (to) result = sim.moveWorker(game, from, to);

    // 工程车清障失败时给明确提示（通道 / 已有部署位 / 基地上方）
    if (result && !result.ok && dragged && dragged.type === 'shovel' && to && to.zone === 'ground') {
      hintText = '这里不能清障（通道 / 已有部署位 / 基地上方），换一块地形试试';
      hintUntil = performance.now() + 2800;
    }

    cleanupDrag();
    hoverSlot = -1;
    if (result && result.ok) benchSig = '';
    updateHud();
  }

  function cleanupDrag() {
    if (drag && drag.ghost) drag.ghost.remove();
    drag = null;
    dragTarget = null;
    dragOk = false;
    document.body.classList.remove('is-dragging');
    canvas.classList.remove('can-grab');
    benchEl.querySelectorAll('.dragging, .drop-ok, .drop-bad').forEach(node => {
      node.classList.remove('dragging', 'drop-ok', 'drop-bad');
    });
    if (shovelSlotEl) shovelSlotEl.classList.remove('dragging');
    window.removeEventListener('mousemove', onDragMove);
    window.removeEventListener('mouseup', onDragEnd);
  }

  // ---------- 事件 ----------

  startBtn.addEventListener('click', toggleFlow);
  speedBtn.addEventListener('click', () => { speed = speed === 1 ? 2 : 1; updateHud(); });
  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      if (SFX) SFX.toggle();
      syncSoundBtn();
    });
  }
  if (autoMergeBtn) autoMergeBtn.addEventListener('click', toggleAutoMerge);

  // 工程车专用位：有库存就能拖去清障；「购买」目前免费 +10（后续改付费）
  if (shovelSlotEl) {
    shovelSlotEl.addEventListener('mousedown', ev => {
      ev.preventDefault();
      if (game.phase === 'win' || game.phase === 'lose') return;
      if ((game.shovelStock || 0) <= 0) {
        hintText = '推土机用完了，点右边「购买」补充';
        hintUntil = performance.now() + 2600;
        updateHud();
        return;
      }
      startDrag('stock', 0, ev);
    });
  }
  if (shovelBuyEl) {
    shovelBuyEl.addEventListener('click', () => {
      sim.buyShovel(game);
      shovelStockShown = -1;
      renderShovelStock();
      hintText = '已补充推土机 ×' + (CONFIG.shovelBuyBatch || 10) + '（当前 ' + game.shovelStock + '）';
      hintUntil = performance.now() + 2200;
      updateHud();
    });
  }
  restartBtn.addEventListener('click', restart);
  overlayRestart.addEventListener('click', restart);
  stageBtn.addEventListener('click', () => {
    if (sim.advanceStage(game)) {
      benchSig = '';
      updateHud();
    }
  });
  recruitBtn.addEventListener('click', () => {
    if (sim.recruit(game)) {
      benchSig = '';
      updateHud();
    }
  });

  canvas.addEventListener('mousemove', ev => {
    if (drag) return;
    const p = canvasPos(ev.clientX, ev.clientY);
    hoverSlot = slotAt(p.x, p.y);
    const overTank = hoverSlot >= 0 && game.slots[hoverSlot] && game.slots[hoverSlot].worker;
    canvas.classList.toggle('can-grab', !!overTank);
  });
  canvas.addEventListener('mouseleave', () => {
    if (!drag) {
      hoverSlot = -1;
      canvas.classList.remove('can-grab');
    }
  });
  canvas.addEventListener('mousedown', ev => {
    if (ev.button !== 0) return;   // 右键不拖拽
    const p = canvasPos(ev.clientX, ev.clientY);
    const i = slotAt(p.x, p.y);
    if (i < 0) return;
    if (!game.slots[i].worker) return;
    ev.preventDefault();
    startDrag('field', i, ev);
  });

  // 窗口尺寸变化后情报区列宽会变，重新算一次「编队 / 补给」放不放得下
  window.addEventListener('resize', () => {
    crewSig = '';
    perkTagSig = '';
  });

  // 键盘：空格 / P 开战-暂停，F 加速，R 重开，M 音效，Esc 取消拖拽，F1 或 ` 显示调试行
  window.addEventListener('keydown', ev => {
    if (ev.code === 'F1' || ev.code === 'Backquote') {
      ev.preventDefault();
      debugEl.classList.toggle('on');
      return;
    }
    if (ev.code === 'Space') {
      ev.preventDefault();
      toggleFlow();
      return;
    }
    const k = ev.key.toLowerCase();
    if (k === 'p') toggleFlow();
    if (k === 'f') { speed = speed === 1 ? 2 : 1; updateHud(); }
    if (k === 'r') { restart(); }
    if (k === 'm') { if (SFX) SFX.toggle(); syncSoundBtn(); }
    if (k === 'escape' && drag) {
      cleanupDrag();
      updateHud();
    }
  });

  // 浏览器要求先有用户操作才允许出声
  const unlockAudio = () => { if (SFX) SFX.unlock(); };
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  // 窗口失焦时取消拖拽，避免鼠标在窗口外松开后幽灵留在屏幕上
  window.addEventListener('blur', () => {
    if (!drag) return;
    cleanupDrag();
    updateHud();
  });

  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    dt = Math.min(dt, 0.05);

    if (!paused && game.phase !== 'win' && game.phase !== 'lose') {
      sim.update(game, dt * speed);
    }
    // 逻辑层攒的音效事件在这里统一播放
    if (SFX && game.sfx && game.sfx.length) {
      for (const e of game.sfx) SFX.play(e.kind, { bullet: e.bullet, x: e.x, width: CONFIG.canvasW });
      game.sfx.length = 0;
    }
    const dragInfo = drag
      ? {
        zone: drag.zone,
        index: drag.index,
        uid: drag.worker.uid,
        ok: dragOk,
        ground: dragTarget && dragTarget.zone === 'ground' ? { gx: dragTarget.gx, gy: dragTarget.gy } : null
      }
      : null;
    render.draw(ctx, game, hoverSlot, assets, dragInfo);
    updateHud();
    requestAnimationFrame(frame);
  }

  updateHud();
  syncSoundBtn();
  game.autoMerge = loadAutoPref();
  syncAutoMergeBtn();
  requestAnimationFrame(frame);

  // 方便在控制台调试
  window.GD5Game = game;
  window.GD5Assets = assets;
  window.GD5Config = CONFIG;
  window.GD5Actions = {
    start: toggleFlow,
    restart,
    recruit: () => { if (sim.recruit(game)) { benchSig = ''; updateHud(); } },
    discardBench: i => { sim.discardBench(game, i); benchSig = ''; updateHud(); },
    move: (from, to) => { const r = sim.moveWorker(game, from, to); benchSig = ''; updateHud(); return r; },
    choosePerk: id => {
      const r = sim.choosePerk(game, id);
      perkOverlaySig = '';
      updateHud();
      return r;
    },
    pause: () => { paused = !paused; updateHud(); },
    speed: () => { speed = speed === 1 ? 2 : 1; updateHud(); }
  };
})();
