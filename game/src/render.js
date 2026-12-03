/* 坦克五连 · 渲染层
 * 只负责 draw，不修改游戏状态。
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const cfg = isNode ? require('./config.js') : root.GD5Config;
  const api = factory(cfg);
  if (isNode) module.exports = api;
  else root.GD5Render = api;
})(typeof self !== 'undefined' ? self : this, function (CONFIG) {
  const FONT = '"Microsoft YaHei", "PingFang SC", sans-serif';

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  }

  function drawHazardStripe(ctx, y, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, CONFIG.canvasW, h);
    ctx.clip();
    ctx.fillStyle = '#1F1A12';
    ctx.fillRect(0, y, CONFIG.canvasW, h);
    ctx.strokeStyle = '#D9A62E';
    ctx.lineWidth = 12;
    for (let x = -h; x < CONFIG.canvasW + h; x += 34) {
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + h, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function strokePath(ctx, points, width, color, dash) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    ctx.restore();
  }

  function drawGrid(ctx) {
    ctx.save();
    ctx.strokeStyle = 'rgba(235,245,235,0.07)';
    ctx.lineWidth = 1;
    for (let c = 0; c <= CONFIG.cols; c++) {
      const x = CONFIG.boardX + c * CONFIG.tile;
      ctx.beginPath();
      ctx.moveTo(x, CONFIG.boardY);
      ctx.lineTo(x, CONFIG.boardY + CONFIG.rows * CONFIG.tile);
      ctx.stroke();
    }
    for (let r = 0; r <= CONFIG.rows; r++) {
      const y = CONFIG.boardY + r * CONFIG.tile;
      ctx.beginPath();
      ctx.moveTo(CONFIG.boardX, y);
      ctx.lineTo(CONFIG.boardX + CONFIG.cols * CONFIG.tile, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBase(ctx, g) {
    const p = g.path.pts[g.path.pts.length - 2];
    // 基地在最后一行时（出口朝下的新地图）整体上提，避免柱子被画布底边切掉
    const py = Math.min(p.y, CONFIG.canvasH - 46);
    ctx.save();
    // 柱子
    ctx.fillStyle = '#6B6B6B';
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 3;
    ctx.fillRect(p.x - 24, py - 42, 48, 74);
    ctx.strokeRect(p.x - 24, py - 42, 48, 74);
    // 钢筋纹理
    ctx.strokeStyle = '#8F8F8F';
    ctx.lineWidth = 2;
    for (let i = -16; i <= 16; i += 16) {
      ctx.beginPath();
      ctx.moveTo(p.x + i, py - 36);
      ctx.lineTo(p.x + i, py + 26);
      ctx.stroke();
    }
    // 告示牌
    ctx.fillStyle = '#E8C36A';
    ctx.fillRect(p.x - 26, py - 58, 52, 14);
    ctx.fillStyle = '#2B2B2B';
    ctx.font = 'bold 10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('基地', p.x, py - 51);
    // 血条
    const w = 78, h = 9;
    const x = p.x - w / 2, y = py - 78;
    ctx.fillStyle = '#3A1F1F';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = g.baseHp / g.maxBaseHp > 0.35 ? '#E05A4F' : '#FF3B30';
    ctx.fillRect(x, y, w * Math.max(0, g.baseHp / g.maxBaseHp), h);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px ' + FONT;
    ctx.fillText(g.baseHp + ' / ' + g.maxBaseHp, p.x, y - 8);
    ctx.restore();
  }

  function drawSlot(ctx, slot, hover) {
    const dug = !!slot.dug;
    ctx.save();
    if (dug) {
      ctx.beginPath();
      ctx.ellipse(slot.x, slot.y + 22, 20, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(107,58,29,0.45)';
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, 26, 0, Math.PI * 2);
    ctx.fillStyle = hover
      ? (dug ? 'rgba(201,123,74,0.2)' : 'rgba(232,195,106,0.16)')
      : (dug ? 'rgba(201,123,74,0.08)' : 'rgba(232,195,106,0.05)');
    ctx.fill();
    ctx.strokeStyle = hover
      ? (dug ? '#E8A66A' : '#FFE08A')
      : (dug ? 'rgba(201,123,74,0.75)' : 'rgba(232,195,106,0.55)');
    ctx.lineWidth = hover ? 3 : 2;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (!slot.worker) {
      ctx.fillStyle = dug ? 'rgba(232,166,106,0.9)' : 'rgba(232,195,106,0.8)';
      ctx.font = 'bold 16px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dug ? '新' : '部', slot.x, slot.y + 1);
    }
    ctx.restore();
  }

  function drawStarRow(ctx, x, y, star) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 11px ' + FONT;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.fillStyle = '#FFD97A';
    const txt = '★'.repeat(Math.max(1, star || 1));
    ctx.strokeText(txt, x, y);
    ctx.fillText(txt, x, y);
    ctx.restore();
  }

  const imgOk = img => img && img.complete && img.naturalWidth > 0;

  // 坦克图集：128×64，4 行 × 8 列（up1/up2/left1/left2/down1/down2/right1/right2）
  // tank1~4 在 atlas/，tank5~8 在 atlas8/（原版后 4 种车身）
  const TANK_ROW = { tank1: 0, tank2: 1, tank3: 2, tank4: 3 };
  const TANK_ROW8 = { tank5: 0, tank6: 1, tank7: 2, tank8: 3 };
  const TANK_COL = { up: 0, left: 2, down: 4, right: 6 };
  const DIR_ALIAS = { 1: 'right', '-1': 'left' };

  // 从图集取一格 16×16 坦克，画到 (x,y) 中心；tilt 用于 8 方向斜向旋转
  function drawTankSprite(ctx, assets, palette, tank, dir, frame, x, y, size, tilt) {
    const elite = TANK_ROW8[tank] !== undefined;
    const atlas = elite
      ? (assets && assets.tankAtlas8 && assets.tankAtlas8[palette])
      : (assets && assets.tankAtlas && assets.tankAtlas[palette]);
    if (!imgOk(atlas)) return false;
    const key = DIR_ALIAS[dir] || dir;
    const col = TANK_COL[key] === undefined ? 6 : TANK_COL[key];
    const row = elite ? TANK_ROW8[tank] : (TANK_ROW[tank] || 0);
    const srcX = (col + (frame % 2)) * 16;
    const srcY = row * 16;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // 脚下影子（不随车身斜转）
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.42, size * 0.34, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fill();
    // 不加描边（用户 2026-11-24 明确要求去掉坦克四周黑边），只有车身本体
    if (tilt) {
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.drawImage(atlas, srcX, srcY, 16, 16, -size / 2, -size / 2, size, size);
    } else {
      ctx.drawImage(atlas, srcX, srcY, 16, 16, x - size / 2, y - size / 2, size, size);
    }
    ctx.restore();
    return true;
  }

  // 星徽：1/2/3 颗叠在坦克上方
  function drawStarBadges(ctx, assets, x, y, star, scale) {
    const s = scale || 9;
    const n = Math.max(1, star || 1);
    const total = n * (s + 1) - 1;
    const startX = x - total / 2;
    const img = assets && assets.uiStar;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < n; i++) {
      if (imgOk(img)) {
        ctx.drawImage(img, startX + i * (s + 1), y, s, s);
      } else {
        ctx.fillStyle = '#FFD97A';
        ctx.font = 'bold ' + (s + 2) + 'px ' + FONT;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('★', startX + i * (s + 1), y);
      }
    }
    ctx.restore();
  }

  function drawWorkerToken(ctx, w) {
    const maxAnim = CONFIG.attackAnimDuration || 0.24;
    const attacking = (w.attackAnim || 0) > 0;
    const t = attacking ? 1 - w.attackAnim / maxAnim : 0;
    const lunge = attacking ? Math.sin(t * Math.PI) * 4 * (w.facing || 1) : 0;
    const x = w.x + lunge;
    const elColor = (CONFIG.elements[w.element] || {}).color || '#E8C36A';

    ctx.save();

    // 脚下影子
    ctx.beginPath();
    ctx.ellipse(w.x, w.y + 28, 18, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    // 身体：安全帽色块
    ctx.beginPath();
    ctx.arc(x, w.y, 22, 0, Math.PI * 2);
    ctx.fillStyle = w.color;
    ctx.fill();
    ctx.strokeStyle = '#F2E6D0';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 工具 emoji
    ctx.font = '20px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(w.tool, x, w.y - 1);

    // 五行小徽章
    ctx.beginPath();
    ctx.arc(x + 17, w.y + 15, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#1B211D';
    ctx.fill();
    ctx.strokeStyle = elColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = elColor;
    ctx.font = 'bold 10px ' + FONT;
    ctx.fillText((CONFIG.elements[w.element] || {}).label || w.element, x + 17, w.y + 16);

    ctx.restore();

    drawStarRow(ctx, w.x, w.y - 35, w.star);
  }

  // 星级 → 升级形态素材：优先读 visual.forms（1/2/3 级），没配就退回 tank1/2/3
  function workerForm(w) {
    const forms = w && w.visual && w.visual.forms;
    if (forms && forms.length) {
      const i = Math.min(forms.length - 1, Math.max(0, (w.star || 1) - 1));
      return forms[i];
    }
    return ['tank1', 'tank2', 'tank3'][Math.min(2, Math.max(0, (w.star || 1) - 1))];
  }

  // 4★/5★/6★ 精英泛光：4 星银蓝、5 星金色脉冲；v1.15.0 起不再画任何外圈（用户要求去掉升星外环）
  // 把坦克本色提亮成泛光色（保持色相；深色车身也能发光）
  function glowColor(hex, lighten) {
    const raw = String(hex || '#E8C36A').replace('#', '');
    const full = raw.length === 3 ? raw.split('').map(c => c + c).join('') : raw;
    const n = parseInt(full, 16);
    if (isNaN(n)) return '255,214,102';
    const k = Math.max(0, Math.min(1, lighten == null ? 0.45 : lighten));
    const mix = v => Math.round(v + (255 - v) * k);
    return mix((n >> 16) & 255) + ',' + mix((n >> 8) & 255) + ',' + mix(n & 255);
  }

  // 4★/5★/6★ 精英泛光：颜色跟随坦克本色（提亮），不再所有坦克统一泛黄光
  function drawEliteAura(ctx, x, y, size, star, t, baseColor) {
    const elite6 = star >= 6;
    const elite5 = star >= 5;
    const pulse = elite5 ? 0.5 + 0.5 * Math.sin(t * 5) : 0;
    const r = size * (elite6 ? 0.72 : elite5 ? 0.6 : 0.55) + pulse * 4;
    const rgb = glowColor(baseColor, 0.45);
    const a = ((elite5 ? 0.26 : 0.2) + pulse * 0.22) * (elite6 ? 1.35 : 1);
    ctx.save();
    const grad = ctx.createRadialGradient(x, y, size * 0.28, x, y, r + 8);
    grad.addColorStop(0, 'rgba(' + rgb + ',0)');
    grad.addColorStop(0.72, 'rgba(' + rgb + ',' + a.toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.beginPath();
    ctx.arc(x, y, r + 8, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  function drawWorker(ctx, w, assets, g) {
    const v = w.visual;
    if (!v || !v.palette) { drawWorkerToken(ctx, w); return; }

    const maxAnim = CONFIG.attackAnimDuration || 0.24;
    const attackAnim = w.attackAnim || 0;
    const attacking = attackAnim > 0;
    const t = attacking ? 1 - attackAnim / maxAnim : 0;
    const lunge = attacking ? Math.sin(t * Math.PI) * 3 : 0;
    const dir = DIR_ALIAS[w.dir] || w.dir || 'right';
    const off = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir] || [1, 0];
    const aimOk = typeof w.aim === 'number';
    const x = w.x + (aimOk ? Math.cos(w.aim) : off[0]) * lunge;
    const y = w.y + (aimOk ? Math.sin(w.aim) : off[1]) * lunge;
    const frame = Math.floor((w.animTime || 0) / 0.18) % 2;
    const star = Math.min(CONFIG.maxStar || 6, Math.max(1, w.star || 1));
    // 整数倍缩放保持像素清晰：1★ / 2★ / 3★ 起（v1.15.0 起车身尺寸改由 config.starSizes 控制，整体略收小）
    const size = (CONFIG.starSizes || [32, 48, 64, 64, 64, 64])[star - 1];

    if (star >= 4) drawEliteAura(ctx, x, y, size, star, w.animTime || 0, w.color);

    if (!drawTankSprite(ctx, assets, v.palette, workerForm(w), dir, frame, x, y, size, w.tilt || 0)) {
      drawWorkerToken(ctx, w);
      return;
    }

    drawStarBadges(ctx, assets, x, y - Math.min(size, 48) / 2 - 11, w.star, star >= 4 ? 8 : 9);

    // 五行小徽章
    const elColor = (CONFIG.elements[w.element] || {}).color || '#E8C36A';
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size * 0.34, y + size * 0.30, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#1B211D';
    ctx.fill();
    ctx.strokeStyle = elColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = elColor;
    ctx.font = 'bold 10px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((CONFIG.elements[w.element] || {}).label || w.element, x + size * 0.34, y + size * 0.31);
    ctx.restore();
  }

  // 悬停信息卡：名称 / 星级 / 射程与伤害 / 简介 / 大招状态
  function drawWorkerTooltip(ctx, w) {
    const star = Math.min(CONFIG.maxStar || 6, Math.max(1, w.star || 1));
    const rangeText = (+(w.range || 0).toFixed(1)).toString();
    const lines = [
      { text: w.name + '  ' + '★'.repeat(star), color: '#FFE08A', bold: true },
      { text: '射程 ' + rangeText + ' 格 · ' + (w.element || '') + ' · 单发 ' + w.damage, color: '#cfd8cb' }
    ];
    if (w.brief) lines.push({ text: w.brief, color: '#9aa79b' });
    if (w.ultimate) {
      const cd = w.ultimate.cooldown || 60;
      const left = Math.max(0, cd - (w.ultTimer || 0));
      lines.push({
        text: '大招：' + w.ultimate.name + (left <= 0 ? ' · 可释放' : ' · ' + Math.ceil(left) + ' 秒后释放'),
        color: '#9FE8FF', bold: true
      });
      if (w.ultimate.desc) lines.push({ text: w.ultimate.desc, color: '#7fc7dd' });
    } else {
      lines.push({ text: '大招：暂无（预留）', color: '#8f9c90' });
    }
    if (w.type === 'ace' && star >= (CONFIG.maxStar || 6)) {
      lines.push({ text: '满级光环：3 格内友军攻速 +30%', color: '#FFD97A', bold: true });
    } else if ((w.auraHaste || 1) < 1) {
      lines.push({ text: '指挥光环：攻速 +30%', color: '#FFD97A' });
    }

    const padX = 11;
    const padY = 8;
    const lineH = 17;
    const fonts = lines.map(l => (l.bold ? 'bold 13px ' : '12px ') + FONT);
    ctx.save();
    ctx.textBaseline = 'top';
    let width = 0;
    lines.forEach((l, i) => {
      ctx.font = fonts[i];
      width = Math.max(width, ctx.measureText(l.text).width);
    });
    width = Math.ceil(width) + padX * 2 + 4;
    const height = padY * 2 + lineH * lines.length - 3;

    const size = (CONFIG.starSizes || [32, 48, 64, 64, 64, 64])[star - 1] || 45;
    let x = w.x - width / 2;
    let y = w.y - size / 2 - height - 14;
    if (y < 24) y = w.y + size / 2 + 12;
    x = Math.max(8, Math.min(CONFIG.canvasW - width - 8, x));
    y = Math.max(8, Math.min(CONFIG.canvasH - height - 8, y));

    roundRect(ctx, x, y, width, height, 8);
    ctx.fillStyle = 'rgba(10,14,11,0.93)';
    ctx.fill();
    ctx.strokeStyle = w.ultimate ? 'rgba(255,214,90,0.85)' : 'rgba(232,195,106,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 左侧坦克色条
    ctx.fillStyle = w.color || '#E8C36A';
    ctx.fillRect(x + 3, y + 6, 3, height - 12);

    ctx.textAlign = 'left';
    let ty = y + padY;
    lines.forEach((l, i) => {
      ctx.font = fonts[i];
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, x + padX + 4, ty);
      ty += lineH;
    });
    ctx.restore();
  }

  function enemyShapePath(ctx, e) {
    ctx.beginPath();
    if (e.shape === 'square') {
      roundRect(ctx, e.x - e.radius, e.y - e.radius, e.radius * 2, e.radius * 2, 6);
    } else if (e.shape === 'triangle') {
      const r = e.radius + 3;
      ctx.moveTo(e.x, e.y - r);
      ctx.lineTo(e.x + r, e.y + r * 0.75);
      ctx.lineTo(e.x - r, e.y + r * 0.75);
      ctx.closePath();
    } else {
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    }
  }

  // 重装坦克范围攻击的冲击波（v1.15.0）：从命中点向外扩张的圆环 + 淡金填充
  function drawAoeFx(ctx, g) {
    if (!g.aoeFx) return;
    for (const f of g.aoeFx) {
      const k = 1 - Math.max(0, f.life) / (f.maxLife || 0.45);
      const r = f.radius * (0.25 + k * 0.75);
      const fade = 1 - k;
      ctx.save();
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,200,90,' + (0.18 * fade).toFixed(2) + ')';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(f.x, f.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,210,120,' + (0.85 * fade).toFixed(2) + ')';
      ctx.lineWidth = 4 * fade + 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(f.x, f.y, r * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,240,190,' + (0.55 * fade).toFixed(2) + ')';
      ctx.lineWidth = 2.5 * fade + 0.8;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawEnemy(ctx, e, assets) {
    const v = e.visual;
    const size = (e.radius || 16) * 2 + 12;
    let drawn = false;
    if (v && v.palette) {
      const frame = Math.floor((e.animTime || 0) / 0.16) % 2;
      // Boss 配色循环：按 animTime 在 cycle 里轮换
      let palette = v.palette;
      if (e.cycle && e.cycle.length > 1) {
        const rate = e.cycleRate || 0.2;
        palette = e.cycle[Math.floor((e.animTime || 0) / rate) % e.cycle.length];
      }
      if (e.boss) {
        // Boss 脚下红金脉冲光环
        ctx.save();
        const pulse = 0.5 + 0.5 * Math.sin((e.animTime || 0) * 6);
        ctx.beginPath();
        ctx.arc(e.x, e.y, size * (0.58 + pulse * 0.06), 0, Math.PI * 2);
        ctx.strokeStyle = e.boss === 2
          ? 'rgba(255,196,74,' + (0.55 + pulse * 0.35).toFixed(2) + ')'
          : 'rgba(255,120,90,' + (0.45 + pulse * 0.3).toFixed(2) + ')';
        ctx.lineWidth = e.boss === 2 ? 3 : 2;
        ctx.stroke();
        ctx.restore();
      }
      drawn = drawTankSprite(ctx, assets, palette, v.tank || 'tank1', e.dir || 'right', frame, e.x, e.y, size);
    }
    if (!drawn) {
      ctx.save();
      enemyShapePath(ctx, e);
      ctx.fillStyle = e.color;
      ctx.fill();
      ctx.strokeStyle = '#2B2B2B';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 防弹护盾：敌车周围一圈旋转的防护电网（v1.15.0，第二关起部分敌车自带）
    if ((e.shieldTimer || 0) > 0) {
      const t = e.animTime || 0;
      const rr = size * 0.62;
      const flash = (e.shieldFlash || 0) > 0;
      ctx.save();
      // 柔光罩
      const grd = ctx.createRadialGradient(e.x, e.y, rr * 0.5, e.x, e.y, rr + 2);
      grd.addColorStop(0, 'rgba(120,220,255,0)');
      grd.addColorStop(1, flash ? 'rgba(200,248,255,0.4)' : 'rgba(120,220,255,0.18)');
      ctx.beginPath();
      ctx.arc(e.x, e.y, rr + 2, 0, Math.PI * 2);
      ctx.fillStyle = grd;
      ctx.fill();
      // 电网圆环
      ctx.beginPath();
      ctx.arc(e.x, e.y, rr, 0, Math.PI * 2);
      ctx.strokeStyle = flash ? 'rgba(225,250,255,0.95)' : 'rgba(120,220,255,0.55)';
      ctx.lineWidth = flash ? 3 : 2;
      ctx.stroke();
      // 8 段绕圈旋转的小电弧
      for (let i = 0; i < 8; i++) {
        const a = t * 2.2 + i * (Math.PI / 4);
        const x1 = e.x + Math.cos(a) * rr;
        const y1 = e.y + Math.sin(a) * rr;
        const x2 = e.x + Math.cos(a + 0.18) * (rr + 4);
        const y2 = e.y + Math.sin(a + 0.18) * (rr + 4);
        const x3 = e.x + Math.cos(a + 0.34) * rr;
        const y3 = e.y + Math.sin(a + 0.34) * rr;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x3, y3);
        ctx.strokeStyle = 'rgba(205,250,255,0.85)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
      ctx.restore();
    }

    const top = e.y - size / 2;

    // 敌方标识：车底红色小三角
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(e.x, e.y + size / 2 - 1);
    ctx.lineTo(e.x - 4, e.y + size / 2 + 7);
    ctx.lineTo(e.x + 4, e.y + size / 2 + 7);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,90,79,0.9)';
    ctx.fill();
    ctx.restore();

    // 护体徽章
    if (e.armor === 'heavy' || e.armor === 'light') {
      ctx.save();
      ctx.fillStyle = e.armor === 'heavy' ? '#2B2B2B' : '#8ad7ff';
      ctx.font = 'bold 10px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(e.armor === 'heavy' ? '甲' : '闪', e.x - size / 2 - 2, top + 3);
      ctx.restore();
    }

    // 血条
    const w = Math.max(34, size * 0.9), h = 5;
    const x = e.x - w / 2, y = top - 10;
    ctx.fillStyle = '#3A1F1F';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = e.hp / e.maxHp > 0.35 ? '#E05A4F' : '#FF3B30';
    ctx.fillRect(x, y, w * Math.max(0, e.hp / e.maxHp), h);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);

    // 持续伤害标记：灼烧（橙）/ 流血（红）
    let dotX = e.x - 6;
    if (e.burnTimer > 0) {
      ctx.beginPath();
      ctx.arc(dotX, y - 7, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FF9A3C';
      ctx.fill();
      dotX += 12;
    }
    if (e.bleedTimer > 0) {
      ctx.beginPath();
      ctx.arc(dotX, y - 7, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#FF5C5C';
      ctx.fill();
    }
  }

  const TRAIL_COLOR = {
    brick: '#C97B4A',
    hammer: '#B9B9B9',
    nail: '#D8E2E8',
    fire: '#FF9A3C',
    water: '#5AA9E6',
    spark: '#FFFFFF'
  };

  // 5★ 主战坦克散弹：白色发光粒子（叠加发光，不贴图）
  function drawSparkBullet(ctx, p) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 14);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.32, 'rgba(232,248,255,0.55)');
    glow.addColorStop(1, 'rgba(160,220,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    // 白色弹芯
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();

    // 十字光刺（沿飞行方向略长）
    const a = p.angle || 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-Math.cos(a) * 10, -Math.sin(a) * 10);
    ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
    ctx.moveTo(Math.cos(a + Math.PI / 2) * 6, Math.sin(a + Math.PI / 2) * 6);
    ctx.lineTo(-Math.cos(a + Math.PI / 2) * 6, -Math.sin(a + Math.PI / 2) * 6);
    ctx.stroke();
    ctx.restore();
  }

  // 折线闪电：从 (x1,y1) 连到 (x2,y2)，seed 控制锯齿形态
  function lightningPath(ctx, x1, y1, x2, y2, seed, amp) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const steps = Math.max(2, Math.round(len / 16));
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const off = Math.sin(seed + i * 2.7) * amp * Math.sin(Math.PI * t);
      ctx.lineTo(x1 + (x2 - x1) * t + nx * off, y1 + (y2 - y1) * t + ny * off);
    }
    ctx.lineTo(x2, y2);
  }

  // 满级电磁坦克：子弹画成一串电击（从炮口一路劈到弹头）
  function drawLightningBolt(ctx, p) {
    const seed = Math.floor((p.progress || 0) * 26) * 1.7;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    lightningPath(ctx, p.startX, p.startY, p.x, p.y, seed, 8);
    ctx.strokeStyle = 'rgba(110,215,255,0.45)';
    ctx.lineWidth = 6;
    ctx.stroke();
    lightningPath(ctx, p.startX, p.startY, p.x, p.y, seed + 3, 5);
    ctx.strokeStyle = 'rgba(238,252,255,0.95)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // 弹头亮点
    const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 13);
    glow.addColorStop(0, 'rgba(255,255,255,0.95)');
    glow.addColorStop(0.35, 'rgba(160,235,255,0.6)');
    glow.addColorStop(1, 'rgba(90,190,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 链击电弧：命中后从上一辆串到下一辆（g.chainFx）
  function drawChainFx(ctx, g) {
    if (!g.chainFx || !g.chainFx.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const c of g.chainFx) {
      const k = Math.max(0, Math.min(1, c.timer / c.duration));
      const seed = c.seed + Math.floor((1 - k) * 20) * 0.9;
      ctx.globalAlpha = 0.4 + k * 0.6;
      lightningPath(ctx, c.x1, c.y1, c.x2, c.y2, seed, 10);
      ctx.strokeStyle = 'rgba(110,215,255,0.5)';
      ctx.lineWidth = 5;
      ctx.stroke();
      lightningPath(ctx, c.x1, c.y1, c.x2, c.y2, seed + 5, 6);
      ctx.strokeStyle = 'rgba(240,253,255,0.95)';
      ctx.lineWidth = 1.7;
      ctx.stroke();
    }
    ctx.restore();
  }

  const BULLET_DRAW = {
    brick: { w: 12, h: 12 },
    steelbolt: { w: 8, h: 12 },
    nail: { w: 5, h: 11 },
    fireball: { w: 18, h: 18 },
    waterjet: { w: 8, h: 18 },
    enemy: { w: 10, h: 10 },
    enemy_elite: { w: 10, h: 10 }
  };
  // 钢钉/射钉/水柱原图是竖着的，旋转 90° 才是沿飞行方向
  const BULLET_ROT = { steelbolt: Math.PI / 2, nail: Math.PI / 2, waterjet: Math.PI / 2 };

  function drawProjectile(ctx, p, assets) {
    const kind = p.kind || 'brick';

    // 地面影子（子弹走直线，影子始终在正下方）
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 7, 7, 3, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fill();

    // 拖尾：普通弹是地面小尘点；白色散弹是发光粒子拖尾
    const trail = p.trail || [];
    const trailColor = TRAIL_COLOR[kind] || '#C97B4A';
    const sparky = p.bullet === 'spark';
    if (sparky) ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < trail.length; i++) {
      const q = trail[i];
      ctx.globalAlpha = (i / trail.length) * (sparky ? 0.5 : 0.2);
      ctx.fillStyle = trailColor;
      ctx.beginPath();
      ctx.arc(q.x, sparky ? q.y : q.y + 4, sparky ? 3 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 满级电磁坦克：整段弹道直接画成电击串，不用贴图
    if (p.lightning) {
      drawLightningBolt(ctx, p);
      return;
    }

    ctx.save();
    ctx.translate(p.x, p.y);

    // 优先用坦克包里的子弹贴图；没加载到再退回几何绘制
    const bimg = assets && assets.bullets && p.bullet ? assets.bullets[p.bullet] : null;
    if (p.bullet === 'spark') {
      // 白色发光粒子：不做旋转贴图
      drawSparkBullet(ctx, p);
    } else if (imgOk(bimg)) {
      const spec = BULLET_DRAW[p.bullet] || { w: 12, h: 12 };
      ctx.save();
      ctx.rotate((p.angle || 0) + (BULLET_ROT[p.bullet] || 0));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bimg, -spec.w / 2, -spec.h / 2, spec.w, spec.h);
      ctx.restore();
    } else {
      ctx.rotate(p.spin || 0);
      if (kind === 'hammer') {
        ctx.fillStyle = '#8A8A8A';
        ctx.strokeStyle = '#4A4A4A';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-2, -2, 5, 14);
        ctx.strokeRect(-2, -2, 5, 14);
        ctx.fillStyle = '#B9B9B9';
        ctx.fillRect(-8, -9, 16, 8);
        ctx.strokeRect(-8, -9, 16, 8);
      } else if (kind === 'nail') {
        ctx.fillStyle = '#D8E2E8';
        ctx.strokeStyle = '#8FA3AD';
        ctx.lineWidth = 1;
        ctx.fillRect(-7, -1.5, 14, 3);
        ctx.strokeRect(-7, -1.5, 14, 3);
        ctx.beginPath();
        ctx.moveTo(7, -1.5);
        ctx.lineTo(11, 0);
        ctx.lineTo(7, 1.5);
        ctx.closePath();
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
      } else if (kind === 'fire') {
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#FF9A3C';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#FFE08A';
        ctx.fill();
      } else if (kind === 'water') {
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.quadraticCurveTo(8, 2, 0, 8);
        ctx.quadraticCurveTo(-8, 2, 0, -9);
        ctx.fillStyle = '#5AA9E6';
        ctx.fill();
        ctx.strokeStyle = '#2C6E9E';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        // 砖块
        ctx.fillStyle = '#C97B4A';
        ctx.strokeStyle = '#6B3A1D';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-7, -4, 14, 8);
        ctx.strokeRect(-7, -4, 14, 8);
        ctx.strokeStyle = 'rgba(107,58,29,0.8)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-7, 0);
        ctx.lineTo(7, 0);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // 爆炸 4 帧：按剩余时间选帧
  function drawExplosions(ctx, g, assets) {
    if (!g.explosions || !g.explosions.length) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const ex of g.explosions) {
      const frames = assets && assets.explosions && assets.explosions[ex.color || 'white'];
      if (!frames) continue;
      const p = Math.max(0, Math.min(1, 1 - ex.timer / ex.duration));
      const img = frames[Math.min(3, Math.floor(p * 4))];
      if (!imgOk(img)) continue;
      ctx.globalAlpha = 1 - p * 0.25;
      ctx.drawImage(img, ex.x - ex.size / 2, ex.y - ex.size / 2, ex.size, ex.size);
    }
    ctx.restore();
  }

  function drawParticles(ctx, g) {
    ctx.save();
    for (const p of g.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }

  function drawTexts(ctx, g) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of g.texts) {
      ctx.globalAlpha = Math.max(0, t.life / 0.9);
      ctx.fillStyle = t.color;
      ctx.font = 'bold 15px ' + FONT;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  const WALL_TYPES = { brick: true, steel: true };

  function terrainSame(g, gx, gy, type) {
    const o = g.obstacles && g.obstacles[gx + ',' + gy];
    return !!o && o.type === type;
  }

  // 地形：砖墙 / 铁墙 / 草丛 / 水面（原坦克素材 + 同风格补绘）
  function drawTerrain(ctx, ob, cx, cy, g, assets) {
    const kind = (CONFIG.obstacleKinds && CONFIG.obstacleKinds[ob.type]) || CONFIG.obstacleKinds.brick;
    const terrain = assets && assets.terrain;
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    if (ob.type === 'water') {
      const frame = Math.floor((typeof performance !== 'undefined' ? performance.now() : Date.now()) / 500) % 2;
      const img = terrain && (frame ? terrain.water2 : terrain.water);
      if (imgOk(img)) {
        ctx.drawImage(img, cx - 32, cy - 32, 64, 64);
      } else {
        ctx.fillStyle = kind.color;
        ctx.fillRect(cx - 32, cy - 32, 64, 64);
      }
      ctx.restore();
      return;
    }

    const img = terrain && terrain[ob.type];
    if (imgOk(img)) {
      ctx.globalAlpha = ob.type === 'grass' ? 0.95 : 1;
      ctx.drawImage(img, cx - 32, cy - 32, 64, 64);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = kind.color;
      roundRect(ctx, cx - 28, cy - 28, 56, 56, 6);
      ctx.fill();
    }

    // 墙：相邻同类型不画边，暴露的一侧压暗，让 3 连以上读成整段墙
    if (WALL_TYPES[ob.type]) {
      const t = 3;
      ctx.fillStyle = 'rgba(14,16,14,0.5)';
      if (!terrainSame(g, ob.gx, ob.gy - 1, ob.type)) ctx.fillRect(cx - 32, cy - 32, 64, t);
      if (!terrainSame(g, ob.gx, ob.gy + 1, ob.type)) ctx.fillRect(cx - 32, cy + 32 - t, 64, t);
      if (!terrainSame(g, ob.gx - 1, ob.gy, ob.type)) ctx.fillRect(cx - 32, cy - 32, t, 64);
      if (!terrainSame(g, ob.gx + 1, ob.gy, ob.type)) ctx.fillRect(cx + 32 - t, cy - 32, t, 64);
      // 顶面高光
      if (!terrainSame(g, ob.gx, ob.gy - 1, ob.type)) {
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(cx - 32, cy - 32, 64, 2);
      }
    }

    ctx.restore();
  }

  function drawDigFx(ctx, d, assets) {
    const kind = (CONFIG.obstacleKinds && CONFIG.obstacleKinds[d.type]) || CONFIG.obstacleKinds.brick;
    const p = Math.max(0, Math.min(1, 1 - d.timer / d.duration));

    ctx.save();
    // 尘土圈
    ctx.globalAlpha = 0.55 * (1 - p);
    ctx.beginPath();
    ctx.arc(d.x, d.y + 4, 16 + 22 * p, 0, Math.PI * 2);
    ctx.strokeStyle = kind.accent;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 推土机清障（v1.15.3）：车体在格子内左右来回两趟，配合「推土」序列帧
    ctx.globalAlpha = 1;
    const sway = Math.sin(p * Math.PI * 4) * 20;
    const hop = Math.abs(Math.cos(p * Math.PI * 4)) * 2;
    const cx = d.x + sway;
    const cy = d.y - 2 - hop;
    // 车影
    ctx.beginPath();
    ctx.ellipse(cx, d.y + 16, 16, 5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fill();

    const frames = assets && assets.bulldozer;
    const img = frames && frames.length
      ? frames[Math.min(frames.length - 1, Math.floor(p * frames.length))]
      : null;
    if (img && img.complete && img.naturalWidth > 0) {
      const h = 48;
      const w = h * (img.naturalWidth / img.naturalHeight);
      // 原图朝左推土；往回（向右）那趟水平翻转，车头始终朝行进方向
      const back = Math.cos(p * Math.PI * 4) > 0;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(back ? -1 : 1, 1);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
      ctx.restore();
      return;
    }

    // 贴图没加载出来：退回旧的色块 + 车 emoji
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fillStyle = d.color || '#6B7A4A';
    ctx.fill();
    ctx.strokeStyle = '#F2E6D0';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.font = '18px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.emoji || '🚜', cx, cy - 1);
    ctx.restore();
  }

  function draw(ctx, g, hoverSlot, assets, dragInfo) {
    ctx.save();
    ctx.clearRect(0, 0, CONFIG.canvasW, CONFIG.canvasH);

    // 背景（比之前提亮）
    ctx.fillStyle = '#202822';
    ctx.fillRect(0, 0, CONFIG.canvasW, CONFIG.canvasH);
    ctx.fillStyle = '#2E3A32';
    ctx.fillRect(CONFIG.boardX, CONFIG.boardY, CONFIG.cols * CONFIG.tile, CONFIG.rows * CONFIG.tile);

    // 棋盘格：轻微明暗交替，方便数格子
    for (let gy = 0; gy < CONFIG.rows; gy++) {
      for (let gx = 0; gx < CONFIG.cols; gx++) {
        if ((gx + gy) % 2 !== 0) continue;
        ctx.fillStyle = 'rgba(255,255,255,0.022)';
        ctx.fillRect(
          CONFIG.boardX + gx * CONFIG.tile,
          CONFIG.boardY + gy * CONFIG.tile,
          CONFIG.tile,
          CONFIG.tile
        );
      }
    }

    drawHazardStripe(ctx, 0, 18);
    drawHazardStripe(ctx, CONFIG.canvasH - 18, 18);
    drawGrid(ctx);

    // 通道：柔和的土路，中间的敌军行进虚线用白色
    strokePath(ctx, g.path.pts, 50, '#3F4A41');
    strokePath(ctx, g.path.pts, 42, '#565247');
    strokePath(ctx, g.path.pts, 2.5, 'rgba(255,255,255,0.62)', [9, 16]);

    // 地形：砖墙 / 铁墙 / 草丛 / 水面
    if (g.obstacles) {
      for (const key of Object.keys(g.obstacles)) {
        const ob = g.obstacles[key];
        const cx = CONFIG.boardX + (ob.gx + 0.5) * CONFIG.tile;
        const cy = CONFIG.boardY + (ob.gy + 0.5) * CONFIG.tile;
        drawTerrain(ctx, ob, cx, cy, g, assets);
      }
    }

    // 抖动
    if (g.shake > 0) {
      ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
    }

    drawBase(ctx, g);

    // 铁锹拖拽：在目标格子上画绿/红落点
    if (dragInfo && dragInfo.ground) {
      const gx = dragInfo.ground.gx;
      const gy = dragInfo.ground.gy;
      const x = CONFIG.boardX + gx * CONFIG.tile;
      const y = CONFIG.boardY + gy * CONFIG.tile;
      ctx.save();
      ctx.fillStyle = dragInfo.ok ? 'rgba(111,191,115,0.22)' : 'rgba(224,90,79,0.22)';
      ctx.fillRect(x, y, CONFIG.tile, CONFIG.tile);
      ctx.strokeStyle = dragInfo.ok ? '#6fbf73' : '#ff6b6b';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(x + 2, y + 2, CONFIG.tile - 4, CONFIG.tile - 4);
      ctx.setLineDash([]);
      ctx.fillStyle = dragInfo.ok ? '#b7f0ba' : '#ffb4ae';
      ctx.font = 'bold 18px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(dragInfo.ok ? '挖' : '×', x + CONFIG.tile / 2, y + CONFIG.tile / 2);
      ctx.restore();
    }

    // 拖拽中：落点用绿/红圈提示，不再画射程
    if (dragInfo && hoverSlot >= 0 && g.slots[hoverSlot]) {
      const s = g.slots[hoverSlot];
      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, 30, 0, Math.PI * 2);
      ctx.strokeStyle = dragInfo.ok ? '#6fbf73' : '#ff6b6b';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 4]);
      ctx.stroke();
      ctx.restore();
    }

    // 悬停已部署坦克时显示它的射程；空位不画（射程以坦克为准，位置本身没有射程）
    if (!dragInfo && hoverSlot >= 0 && g.slots[hoverSlot] && g.slots[hoverSlot].worker) {
      const w = g.slots[hoverSlot].worker;
      ctx.save();
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.range * CONFIG.tile, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,195,106,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,195,106,0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 空位才画虚线招工圈；已放人的格子只在悬停时显示圈和射程，避免人物被圈住显得小
    for (const slot of g.slots) {
      if (slot.worker && slot.index !== hoverSlot) continue;
      drawSlot(ctx, slot, slot.index === hoverSlot);
    }

    // 清障动画：推土机在格子里左右来回两趟 + 推土序列帧 + 尘土圈
    if (g.digFx) {
      for (const d of g.digFx) drawDigFx(ctx, d, assets);
    }

    for (const w of g.workers) {
      // 正在拖的场上工人先不画，避免和鼠标上的幽灵重复
      if (dragInfo && dragInfo.zone === 'field' && dragInfo.uid === w.uid) continue;
      drawWorker(ctx, w, assets, g);
    }
    for (const e of g.enemies) drawEnemy(ctx, e, assets);
    drawAoeFx(ctx, g);
    for (const p of g.projectiles) drawProjectile(ctx, p, assets);
    drawChainFx(ctx, g);
    drawExplosions(ctx, g, assets);
    drawParticles(ctx, g);
    drawTexts(ctx, g);

    // 悬停场上的坦克：名称 / 星级 / 射程 / 大招信息卡
    if (!dragInfo && hoverSlot >= 0 && g.slots[hoverSlot] && g.slots[hoverSlot].worker) {
      drawWorkerTooltip(ctx, g.slots[hoverSlot].worker);
    }

    ctx.restore();
  }

  return { draw };
});
