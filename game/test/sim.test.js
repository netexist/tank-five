/* 坦克五连 · 逻辑测试（征召 + 拖拽升级 + 地形）
 * 旧文案里的「招工/工钱/工种」等仅作为测试描述保留，内部 id 不变。
 * 运行：node test/sim.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const CONFIG = require('../src/config.js');
const sim = require('../src/sim.js');

function run(g, seconds, dt = 1 / 60) {
  let t = 0;
  while (t < seconds && g.phase !== 'win' && g.phase !== 'lose') {
    sim.update(g, dt);
    t += dt;
  }
}

const benchEmpty = g => g.bench.every(w => !w);

// 1. 初始状态
let g = sim.createGame();
assert.strictEqual(g.money, CONFIG.startMoney, '开局工钱应为配置值');
assert.strictEqual(g.baseHp, 20, '承重柱应为 20 血');
assert.strictEqual(g.wave, 1, '应从第 1 拨开始');
assert.strictEqual(g.totalWaves, 60, '两关共 60 波（第一关 10 + 第二关 50）');
assert.strictEqual(g.bench.length, 5, '招工区应有 5 个位置');
assert.strictEqual(g.autoMerge, false, '自动升星默认关闭');
assert.ok(benchEmpty(g), '开局招工区应为空');
console.log('init test:', 'money=' + g.money, 'bench=' + g.bench.length);

// 1.5 地形布局：砖墙/铁墙/草丛/水面齐全，墙至少 3 连
const typeCount = t => Object.values(g.obstacles).filter(o => o.type === t).length;
assert.ok(typeCount('brick') >= 8, '砖墙应成片（营房）');
assert.ok(typeCount('steel') >= 6, '铁墙应成段');
assert.ok(typeCount('water') >= 4, '水面应成塘');
assert.ok(typeCount('ice') >= 4, '冰面应成片');
assert.ok(typeCount('grass') > 10, '其余空地应铺草丛');
assert.strictEqual(g.obstacles['3,6'].type, 'brick', '左下营房应是砖墙');
assert.strictEqual(g.obstacles['0,9'].type, 'steel', '左下铁墙防线起点');
assert.strictEqual(g.obstacles['6,3'].type, 'water', '中间水塘起点');
function runLen(gx, gy, dx, dy, type) {
  let n = 0;
  let x = gx;
  let y = gy;
  while (g.obstacles[x + ',' + y] && g.obstacles[x + ',' + y].type === type) {
    n += 1;
    x += dx;
    y += dy;
  }
  return n;
}
assert.ok(runLen(3, 6, 1, 0, 'brick') >= 3, '砖墙横向至少 3 连');
assert.ok(runLen(0, 9, 1, 0, 'steel') >= 3, '铁墙横向至少 3 连');
assert.strictEqual(CONFIG.cols, 16, '整块画布都是战场：16 列');
assert.strictEqual(CONFIG.rows, 10, '整块画布都是战场：10 行');
assert.strictEqual(CONFIG.boardX, 0, '战场从画布左上角开始');
assert.strictEqual(CONFIG.boardY, 0, '战场从画布左上角开始');
console.log('terrain test:', 'brick=' + typeCount('brick'), 'steel=' + typeCount('steel'),
  'water=' + typeCount('water'), 'ice=' + typeCount('ice'), 'grass=' + typeCount('grass'));

// 2. 招工：5 工钱一次补满 5 个；招工区不空时不能再招
g = sim.createGame();
g.money = 10;
assert.strictEqual(sim.recruit(g), true, '空招工区应能招工');
assert.strictEqual(g.money, 5, '招工应扣 5 工钱');
assert.strictEqual(g.bench.filter(Boolean).length, 5, '一次应招满 5 个工人');
assert.ok(g.bench.every(w => w.star === 1), '招来的都是 1 星');
const firstBatch = g.bench.slice();
assert.strictEqual(sim.recruit(g), true, '部署区有坦克时也能刷新征召');
assert.strictEqual(g.money, 0, '刷新应扣 5 军费');
assert.strictEqual(g.bench.filter(Boolean).length, 5, '刷新后仍是 5 辆');
assert.ok(g.bench.every(w => w.star === 1), '刷新后都是 1 级');
assert.ok(g.bench.every(w => !firstBatch.includes(w)), '刷新应覆盖原有坦克');
assert.strictEqual(sim.recruit(g), false, '钱不够时不能刷新');
for (let i = 0; i < 5; i++) sim.discardBench(g, i);
assert.ok(benchEmpty(g), '退掉后部署区应清空');
g.money = 5;
assert.strictEqual(sim.recruit(g), true, '清空后应能再征召');

// 3. 招工区 → 场上
g = sim.createGame();
sim.recruit(g, ['tiler', 'smith', 'cook', 'plumber', 'carpenter']);
const benchTiler = g.bench[0];
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 }).ok, true, '应能把工人拖到场上');
assert.strictEqual(g.bench[0], null, '招工区原位置应空出来');
assert.strictEqual(g.slots[0].worker, benchTiler, '场上应有该工人');
assert.strictEqual(g.workers.length, 1, '场上工人数应为 1');
assert.strictEqual(benchTiler.star, 1, '放下后仍是 1 星');
assert.strictEqual(benchTiler.damage, CONFIG.workers.tiler.damage, '1 星伤害等于基础值');

// 铁锹：拖到障碍上挖出新招工位，然后其他工人可以站上去
g = sim.createGame();
assert.ok(Object.keys(g.obstacles).length > 30, '非招工位格子应铺满障碍');
assert.ok(g.obstacles['0,0'], '0,0 应有矿山/石堆等障碍');
sim.recruit(g, ['shovel', 'tiler', 'cook', 'plumber', 'carpenter']);
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 }).ok, false, '铁锹不能直接上场');
const slotCountBefore = g.slots.length;
const digResult = sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'ground', gx: 0, gy: 0 });
assert.strictEqual(digResult.dug, true, '铁锹应能挖开障碍');
assert.strictEqual(g.slots.length, slotCountBefore + 1, '应新增 1 个招工位');
assert.strictEqual(g.obstacles['0,0'], undefined, '挖完障碍应消失');
assert.strictEqual(g.digFx.length, 1, '挖开时应产生挖掘动画');
assert.strictEqual(g.bench[0], null, '铁锹挖完应消耗掉');
const newSlot = g.slots[g.slots.length - 1];
assert.strictEqual(newSlot.dug, true, '新位置标记为挖出来的');
assert.strictEqual(newSlot.worker, null, '新坑位一开始没人');
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'field', index: newSlot.index }).moved, true, '其他工人应能站到新坑位');
assert.strictEqual(newSlot.worker.type, 'tiler', '站上去的应是瓦匠');
sim.update(g, 1.2);
assert.strictEqual(g.digFx.length, 0, '挖掘动画应在一秒多内结束');
console.log('shovel test:', 'slots=' + g.slots.length, 'dug=' + sim.dugCount(g), 'obstacles=' + Object.keys(g.obstacles).length);

// 铁锹不能挖通道 / 已有招工位 / 出界
g = sim.createGame();
sim.recruit(g, ['shovel', 'tiler', 'cook', 'plumber', 'carpenter']);
const shovelFrom = { zone: 'bench', index: 0 };
assert.strictEqual(sim.canMove(g, shovelFrom, { zone: 'ground', gx: 5, gy: 2 }), false, '不能挖施工通道');
assert.strictEqual(sim.canMove(g, shovelFrom, { zone: 'ground', gx: 4, gy: 1 }), false, '不能挖已有招工位');
assert.strictEqual(sim.canMove(g, shovelFrom, { zone: 'ground', gx: -1, gy: 0 }), false, '不能挖出界');
assert.strictEqual(sim.canMove(g, shovelFrom, { zone: 'ground', gx: 15, gy: 8 }), false, '不能挖基地正上方');
assert.strictEqual(sim.canMove(g, shovelFrom, { zone: 'ground', gx: 0, gy: 0 }), true, '角落空地能挖');

// 铁锹不限次数：连续清出 7 个部署位仍然有效
g = sim.createGame();
g.money = 100;
const digSpots = [[0, 0], [2, 0], [3, 0], [4, 0], [0, 3], [1, 3], [0, 4]];
for (let i = 0; i < digSpots.length; i++) {
  for (let b = 0; b < 5; b++) sim.discardBench(g, b);
  sim.recruit(g, ['shovel', 'shovel', 'shovel', 'shovel', 'shovel']);
  const r = sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'ground', gx: digSpots[i][0], gy: digSpots[i][1] });
  assert.strictEqual(r.dug, true, '第 ' + (i + 1) + ' 个部署位应能清出（不限次数）');
}
assert.strictEqual(sim.dugCount(g), digSpots.length, '工程车清障不限次数');
assert.strictEqual(CONFIG.maxDugSlots, undefined, '不再有清障次数上限配置');

// 铁锹不参与合成
g = sim.createGame();
sim.recruit(g, ['shovel', 'shovel', 'tiler', 'tiler', 'smith']);
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 }).ok, false, '两个铁锹不能合成');

// 3.9 工程车专用位：默认库存 10、能直接拖去清障、用完失效、「购买」+10
g = sim.createGame();
assert.strictEqual(g.shovelStock, 10, '工程车专用位默认 ×10');
assert.ok(sim.getWorkerAt(g, { zone: 'stock' }), '有库存时应能取到工程车');
assert.strictEqual(sim.canMove(g, { zone: 'stock' }, { zone: 'field', index: 0 }), false, '工程车专用位不能直接上车');
assert.strictEqual(sim.canMove(g, { zone: 'stock' }, { zone: 'ground', gx: 0, gy: 0 }), true, '工程车专用位可拖去清障');
const stockDig = sim.moveWorker(g, { zone: 'stock' }, { zone: 'ground', gx: 0, gy: 0 });
assert.strictEqual(stockDig.dug, true, '专用位工程车应能清出部署位');
assert.strictEqual(g.shovelStock, 9, '清一次消耗 1 辆');
assert.strictEqual(sim.buyShovel(g), 19, '「购买」一次 +10（当前免费）');
g.shovelStock = 0;
assert.strictEqual(sim.getWorkerAt(g, { zone: 'stock' }), null, '库存为 0 时取不到工程车');
assert.strictEqual(sim.canMove(g, { zone: 'stock' }, { zone: 'ground', gx: 1, gy: 0 }), false, '库存为 0 时不能再清障');
assert.strictEqual(sim.buyShovel(g), 10, '再点「购买」恢复到 10');
// 征召概率配置：工程车 1%、指挥坦克 15%、场上最多 3 辆
assert.strictEqual(CONFIG.recruitShovelChance, 0.01, '工程车征召概率应为 1%');
assert.strictEqual(CONFIG.recruitSpecialChance, 0.15, '指挥坦克概率应提高到 15%');
assert.strictEqual(CONFIG.maxAces, 3, '场上指挥坦克上限应提高到 3 辆');
console.log('shovel stock test:', 'init=10 buy=+10 dug-ok');

// 4. 两个相同 1 星 → 2 星；两个 2 星 → 3 星
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 }).merged, true, '两个 1 星瓦匠应能合成');
let twoStar = g.bench[1];
assert.strictEqual(twoStar.star, 2, '合成后应为 2 星');
assert.deepStrictEqual(twoStar.visual.forms,
  ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank5'], '升级后应保留 1~6 级形态素材');
assert.strictEqual(twoStar.visual.forms[twoStar.star - 1], 'tank2', '2 星应取 tank2 形态');
assert.strictEqual(g.bench[0], null, '被吃掉的位置应空出来');
assert.strictEqual(twoStar.damage, 32, '2 星伤害 18 × 1.8 = 32.4 → 32');
assert.strictEqual(twoStar.range, 3.33, '2 星射程 2.5 × 4/3（扩大三分之一）');
assert.strictEqual(twoStar.interval, 1.104, '2 星间隔 1.2 × 0.92');
assert.strictEqual(twoStar.effects.slow.duration, 1.2, '2 星减速 1.0 + 0.2 秒');

assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 2 }, { zone: 'bench', index: 3 }).merged, true, '第二个 2 星应能合成');
assert.strictEqual(g.bench[3].star, 2, '第二个也应是 2 星');
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'bench', index: 3 }).merged, true, '两个 2 星应能合成 3 星');
const threeStar = g.bench[3];
assert.strictEqual(threeStar.star, 3, '合成后应为 3 星');
assert.strictEqual(threeStar.visual.forms[2], 'tank3', '3 星应取 tank3 形态');
assert.strictEqual(threeStar.damage, 58, '3 星伤害 18 × 3.24 = 58.32 → 58');
assert.strictEqual(threeStar.range, 4.17, '3 星射程 2.5 × 5/3（扩大三分之二）');
assert.strictEqual(threeStar.interval, 1.015, '3 星间隔 1.2 × 0.846 = 1.0152 → 1.015');

// 3★ → 4★ → 5★ 满级，5 星封顶
g.bench[0] = { ...threeStar, uid: 9001 };
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 3 }, { zone: 'bench', index: 0 }).merged, true, '两个 3 星应合成 4 星');
const fourStar = g.bench[0];
assert.strictEqual(fourStar.star, 4, '合成后应为 4 星');
assert.strictEqual(fourStar.visual.forms[3], 'tank4', '4 星应取 tank4 形态');
assert.strictEqual(fourStar.damage, 94, '4 星伤害 18 × 5.2 = 93.6 → 94');
assert.strictEqual(fourStar.range, 5, '4 星射程 2.5 × 2');
assert.strictEqual(fourStar.interval, 0.936, '4 星间隔 1.2 × 0.78');

g.bench[1] = { ...fourStar, uid: 9101 };
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 }).merged, true, '两个 4 星应合成 5 星');
const fiveStar = g.bench[1];
assert.strictEqual(fiveStar.star, 5, '合成后应为 5 星满级');
assert.strictEqual(fiveStar.visual.forms[4], 'tank4', '5 星仍是重装车身 + 金色光环');
assert.strictEqual(fiveStar.damage, 144, '5 星伤害 18 × 8 = 144（大幅提升）');
assert.strictEqual(fiveStar.range, 6, '5 星射程 2.5 × 2.4');
assert.strictEqual(fiveStar.interval, 0.792, '5 星间隔 1.2 × 0.66');
g.bench[2] = { ...fiveStar, uid: 9201 };
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'bench', index: 2 }).merged, true, '两个 5 星应合成 6 星精英');
const sixStar = g.bench[2];
assert.strictEqual(sixStar.star, 6, '合成后应为 6 星满级');
assert.strictEqual(sixStar.visual.forms[5], 'tank5', '6 星换成 shape5 精英车身');
assert.strictEqual(sixStar.damage, 198, '6 星伤害 18 × 11 = 198');
assert.strictEqual(sixStar.range, 7, '6 星射程 2.5 × 2.8 = 7');
assert.strictEqual(sixStar.interval, 0.696, '6 星间隔 1.2 × 0.58');
g.bench[0] = { ...sixStar, uid: 9301 };
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 2 }, { zone: 'bench', index: 0 }).ok, false, '6 星已满级，不能再合成');
g.bench[0] = null;
g.bench[2] = null;

// 5. 场上合成：两个 2 星拖到同一个场上格 → 3 星
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 });
sim.moveWorker(g, { zone: 'bench', index: 2 }, { zone: 'bench', index: 3 });
sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'field', index: 0 });
assert.strictEqual(g.slots[0].worker.star, 2, '场上应是 2 星');
const fieldMerged = sim.moveWorker(g, { zone: 'bench', index: 3 }, { zone: 'field', index: 0 });
assert.strictEqual(fieldMerged.merged, true, '场上应能合成');
assert.strictEqual(g.slots[0].worker.star, 3, '场上应变成 3 星');
assert.strictEqual(g.bench[3], null, '招工区被吃掉的工人应消失');
assert.strictEqual(g.workers.length, 1, '场上仍只有 1 个工人');

// 6. 场上互换位置
g = sim.createGame();
sim.recruit(g, ['tiler', 'smith', 'cook', 'plumber', 'carpenter']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'field', index: 1 });
assert.strictEqual(sim.moveWorker(g, { zone: 'field', index: 0 }, { zone: 'field', index: 1 }).swapped, true, '场上两个不同工人应能互换');
assert.strictEqual(g.slots[0].worker.type, 'smith', '1 号位应变成铁匠');
assert.strictEqual(g.slots[1].worker.type, 'tiler', '2 号位应变成瓦匠');

// 7. 不同工种不能合成
g = sim.createGame();
sim.recruit(g, ['tiler', 'smith', 'cook', 'plumber', 'carpenter']);
assert.strictEqual(sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 }).ok, false, '瓦匠和铁匠不能合成');

// 8. 施工中也能招工（方便中途合成）
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'cook', 'plumber', 'carpenter']);
for (let i = 0; i < 5; i++) sim.discardBench(g, i);
g.money = 10;
sim.startWave(g);
assert.strictEqual(g.phase, 'battle', '应进入施工阶段');
assert.strictEqual(sim.recruit(g), true, '施工中也能招工');
assert.strictEqual(g.bench.filter(Boolean).length, 5, '施工中应招满 5 个');

// 9. 星级会增强附加效果（厨师灼烧 / 水暖工链式）
g = sim.createGame();
sim.recruit(g, ['cook', 'cook', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 });
assert.strictEqual(g.bench[1].star, 2);
assert.strictEqual(g.bench[1].effects.burn.dps, 7.2, '2 星厨师灼烧 4 × 1.8');
assert.strictEqual(g.bench[1].effects.splash, 1.5, '2 星厨师溅射 1 + 0.5 格');

g = sim.createGame();
sim.recruit(g, ['plumber', 'plumber', 'plumber', 'plumber', 'cook']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 });
sim.moveWorker(g, { zone: 'bench', index: 2 }, { zone: 'bench', index: 3 });
sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'bench', index: 3 });
assert.strictEqual(g.bench[3].star, 3, '水暖工应升到 3 星');
assert.strictEqual(g.bench[3].effects.chain, 3, '3 星水暖工链式 +1');

// 10. 克制 / 护体公式
const tiler = CONFIG.workers.tiler;
const carpenter = CONFIG.workers.carpenter;
const smith = CONFIG.workers.smith;
const cook = CONFIG.workers.cook;
const monkey = CONFIG.enemies.monkey;
const rust = CONFIG.enemies.rust;
const rotten = CONFIG.enemies.rotten;

assert.strictEqual(sim.computeDamage(tiler, { ...monkey, armorBreak: 0 }).amount, 18, '瓦匠打灰猴子：18');
assert.strictEqual(sim.computeDamage(carpenter, { ...monkey, armorBreak: 0 }).amount, 10, '木工克土：8 × 1.2 → 10');
assert.strictEqual(sim.computeDamage(tiler, { ...rust, armorBreak: 0 }).amount, 13, '瓦匠打重甲：18 × 0.7 → 13');
assert.strictEqual(sim.computeDamage(cook, { ...rust, armorBreak: 0 }).amount, 20, '厨师克金 + 法术破重甲：14 × 1.2 × 1.2 → 20');
assert.strictEqual(sim.computeDamage(smith, { ...rotten, armorBreak: 0 }).amount, 19, '铁匠克木：16 × 1.2 → 19');
assert.strictEqual(sim.computeDamage(tiler, { ...rust, armorBreak: 0.2 }).amount, 15, '两层破甲 +20%：18 × 0.7 × 1.2 → 15');

// 11. 两个瓦匠清第 1 拨（1 星也能打）
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'bench', index: 1 });
sim.moveWorker(g, { zone: 'bench', index: 2 }, { zone: 'bench', index: 3 });
sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'field', index: 3 });
sim.moveWorker(g, { zone: 'bench', index: 3 }, { zone: 'field', index: 4 });
assert.strictEqual(sim.startWave(g), true, '准备阶段应能开工');
run(g, 120);
console.log('wave1 test:', g.phase, 'wave=' + g.wave, 'base=' + g.baseHp, 'money=' + g.money, 'time=' + g.time.toFixed(1));
assert.strictEqual(g.phase, 'prep', '清完第 1 拨应回到准备');
assert.strictEqual(g.wave, 2, '应进入第 2 拨');

// 12. 击杀会给工钱，并计入本拨收入
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
sim.startWave(g);
let killGuard = 0;
while (g.kills === 0 && killGuard < 6000) {
  sim.update(g, 1 / 60);
  killGuard++;
}
console.log('kill money test:', 'kills=' + g.kills, 'money=' + g.money, 'income=' + g.waveIncome, 'pending=' + g.pendingIncome);
assert.ok(g.kills > 0, '应至少击杀 1 个敌人');
assert.strictEqual(g.money, 0, '战斗收益不当场进账（要清完这一波才入账）');
assert.strictEqual(g.pendingIncome, g.kills * CONFIG.rewardNormal, '击毁收益先记「待入账」');
assert.strictEqual(g.waveIncome, g.kills * CONFIG.rewardNormal, '普通敌车每个 +1 军费');

// 12b. 清完这一波：待入账的军费这时才加到手
{
  const pendingNow = g.pendingIncome;
  const before = g.money;
  g.spawnList = [];
  g.enemies = [];
  sim.update(g, 0.016);   // 触发 clearWave
  assert.strictEqual(g.pendingIncome, 0, '清波后待入账清零');
  assert.ok(g.money >= before + pendingNow + CONFIG.waveBonus, '清波时把击毁收益一起入账（另加波次奖金）');
  console.log('pending income test:', 'banked=' + pendingNow, 'money=' + g.money);
}

// 13. 利息结算
g = sim.createGame();
g.money = 30;
g.phase = 'battle';
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.money, 39, '30 + 6 奖金 + 3 利息 = 39');
assert.deepStrictEqual(g.lastBonus, { wave: 1, waveBonus: 6, interest: 3, pending: 0, total: 9 });

// 14. 班组：3 人搭班 +15%，5 人满班 +30% 并给承重柱 +10
g = sim.createGame();
g.money = 100;
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'tiler']);
for (let i = 0; i < 5; i++) sim.moveWorker(g, { zone: 'bench', index: i }, { zone: 'field', index: i });
assert.strictEqual(g.crew.tiler, 5, '场上 5 个瓦匠');
assert.strictEqual(g.crewTier.tiler, 5, '应触发满班组');
assert.strictEqual(g.crewAttack, 1.3, '满班组全队 +30%');
assert.strictEqual(g.maxBaseHp, 30, '瓦匠满班承重柱 +10');
assert.strictEqual(g.baseHp, 30, '承重柱应同时补到 30');
assert.strictEqual(sim.computeDamage(CONFIG.workers.tiler, { ...CONFIG.enemies.monkey, armorBreak: 0 }, g).amount, 23, '18 × 1.3 = 23');
sim.moveWorker(g, { zone: 'field', index: 4 }, { zone: 'bench', index: 4 });
assert.strictEqual(g.crew.tiler, 4, '撤掉一个变 4 人');
assert.strictEqual(g.crewTier.tiler, 3, '4 人回到搭班档');
assert.strictEqual(g.maxBaseHp, 20, '承重柱加成应撤回');
assert.strictEqual(g.baseHp, 20, '承重柱上限也回到 20');
console.log('crew test:', 'attack=' + g.crewAttack, 'tiler=' + g.crew.tiler);

// 15. 5 人班组专属效果
function fiveCrew(type) {
  const gg = sim.createGame();
  gg.money = 100;
  sim.recruit(gg, [type, type, type, type, type]);
  for (let i = 0; i < 5; i++) sim.moveWorker(gg, { zone: 'bench', index: i }, { zone: 'field', index: i });
  return gg;
}
assert.strictEqual(sim.effectiveEffects(CONFIG.workers.smith, fiveCrew('smith')).armorBreak.amount, 0.15, '铁匠满班破甲 10% × 1.5');
assert.strictEqual(sim.effectiveEffects(CONFIG.workers.carpenter, fiveCrew('carpenter')).bleed.dps, 3, '木工满班流血 2 × 1.5');
assert.strictEqual(sim.effectiveEffects(CONFIG.workers.plumber, fiveCrew('plumber')).chain, 3, '水暖工满班链式 +1');
assert.strictEqual(sim.effectiveEffects(CONFIG.workers.cook, fiveCrew('cook')).burnSpread, 1.5, '厨师满班灼烧扩散 1.5 格');

// 16. 第 2 拨清完进入工地福利三选一
g = sim.createGame();
g.wave = 2;
g.phase = 'battle';
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.phase, 'perk', '第 3 拨前应先选福利');
assert.strictEqual(g.wave, 3, '应已进入第 3 拨');
assert.strictEqual(g.perkChoices.length, 3, '应给 3 个福利');
assert.strictEqual(new Set(g.perkChoices.map(p => p.id)).size, 3, '3 个福利不重复');
const chosenPerk = g.perkChoices[0].id;
assert.strictEqual(sim.choosePerk(g, chosenPerk), true, '应能选一个福利');
assert.strictEqual(g.phase, 'prep', '选完回到准备');
assert.strictEqual(g.perks[chosenPerk], true, '福利应记录');
console.log('perk test:', 'picked=' + chosenPerk);

// 17. 各福利效果
// 安全帽
g = sim.createGame();
g.phase = 'perk';
g.perkChoices = [{ id: 'helmet', name: '戴好安全帽', desc: '' }];
assert.strictEqual(sim.choosePerk(g, 'helmet'), true);
assert.strictEqual(g.maxBaseHp, 25, '安全帽承重柱 +5');
assert.strictEqual(g.baseHp, 25, '安全帽应同时回血');

// 加班钱
g = sim.createGame();
g.perks.overtime = true;
g.money = 60;
g.phase = 'battle';
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.lastBonus.interest, 5, '加班钱利息上限 3 + 2 = 5');
assert.strictEqual(g.money, 71, '60 + 6 + 5 = 71');

// 完工红包
g = sim.createGame();
g.perks.bonus = true;
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
sim.startWave(g);
let bonusGuard = 0;
while (g.kills === 0 && bonusGuard < 6000) {
  sim.update(g, 1 / 60);
  bonusGuard++;
}
assert.ok(g.kills > 0, '红包测试应至少击杀 1 个');
assert.strictEqual(g.money, 0, '击毁收益不当场进账');
assert.strictEqual(g.pendingIncome, 2, '普通敌车 1 + 战利品 1 = 2（待入账）');
assert.strictEqual(g.waveIncome, 2, '本拨收入也应按 2 计');

// 老师傅带一手
g = sim.createGame();
const twoStarDef = { ...CONFIG.workers.tiler, star: 2, damage: 32 };
assert.strictEqual(sim.computeDamage(twoStarDef, { ...CONFIG.enemies.monkey, armorBreak: 0 }).amount, 32, '2 星基础 32');
g.perks.veteran = true;
assert.strictEqual(sim.computeDamage(twoStarDef, { ...CONFIG.enemies.monkey, armorBreak: 0 }, g).amount, 35, '2 星 +10% → 35');

// 手把稳
g = sim.createGame();
g.perks.steady = true;
assert.strictEqual(sim.computeDamage(CONFIG.workers.carpenter, { ...CONFIG.enemies.monkey, armorBreak: 0 }, g).amount, 11, '8 × 1.2 × 1.1 → 11');

// 抢工期
g = sim.createGame();
g.perks.rush = true;
assert.ok(Math.abs(sim.effectiveInterval({ interval: 1.2 }, g) - 1.08) < 1e-9, '攻速 1.2 → 1.08');
console.log('perk effects: helmet/overtime/bonus/veteran/steady/rush ok');

// 17.5 原版道具补给：大星 / 船 / 雷 / 帽子
g = sim.createGame();
assert.strictEqual(CONFIG.perks.length, 16, '应有 16 个战场补给（10 原版 + 6 新增）');
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 3 });
const perkW = g.slots[3].worker;
g.phase = 'perk';
g.perkChoices = CONFIG.perks.filter(p => p.id === 'bigstar');
assert.strictEqual(sim.choosePerk(g, 'bigstar'), true, '大星应可选');
assert.strictEqual(perkW.star, 2, '大星应让场上坦克升 1 级');

g.phase = 'perk';
g.perkChoices = CONFIG.perks.filter(p => p.id === 'boat');
const maxHp0 = g.maxBaseHp;
assert.strictEqual(sim.choosePerk(g, 'boat'), true, '生命补给应可选');
assert.strictEqual(g.maxBaseHp, maxHp0 + 3, '船应给基地 +3 耐久');

g.phase = 'perk';
g.perkChoices = CONFIG.perks.filter(p => p.id === 'armor');
assert.strictEqual(sim.choosePerk(g, 'armor'), true, '帽子应可选');
assert.ok(g.baseGuard > 0, '帽子应提供基地减伤');

g.phase = 'perk';
g.perkChoices = CONFIG.perks.filter(p => p.id === 'bomb');
assert.strictEqual(sim.choosePerk(g, 'bomb'), true, '全屏轰炸应可选');
assert.strictEqual(g.bombPending, 1, '雷应记为下一次开场引爆');
g.workers = [];
g.slots.forEach(s => { s.worker = null; });
const kills0 = g.kills;
sim.startWave(g);
for (let i = 0; i < 60 * 4; i++) sim.update(g, 1 / 60);
assert.strictEqual(g.bombPending, 0, '雷应在下一波开场引爆');
assert.ok(g.kills > kills0, '雷应击毁敌车');
console.log('item perks: bigstar/boat/armor/bomb ok');

// 18. 自动波次：开始后清完一波等 20 秒自动来下一波
g = sim.createGame();
assert.strictEqual(g.auto, false, '默认不是自动模式');
assert.strictEqual(sim.startAuto(g), true, '开始后应立刻开第 1 拨');
assert.strictEqual(g.auto, true, '应进入自动模式');
assert.strictEqual(g.phase, 'battle');
assert.strictEqual(g.wave, 1);
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.phase, 'prep', '清完应进入准备');
assert.strictEqual(g.interTimer, CONFIG.interWaveDelay, '应开始 20 秒倒计时');
assert.strictEqual(g.wave, 2, '下一拨应是第 2 拨');
sim.update(g, 19);
assert.strictEqual(g.phase, 'prep', '19 秒时还没开下一波');
assert.ok(g.interTimer > 0, '倒计时应还剩一点');
sim.update(g, 1.1);
assert.strictEqual(g.phase, 'battle', '20 秒后应自动开下一波');
assert.strictEqual(g.wave, 2);
console.log('auto wave test:', 'delay=' + CONFIG.interWaveDelay, 'wave=' + g.wave);

// 19. 坦克换皮字段：工种视觉、朝向、子弹、爆炸
g = sim.createGame();
sim.recruit(g, ['tiler', 'smith', 'cook', 'plumber', 'carpenter']);
const tilerW = g.bench.find(w => w.type === 'tiler');
assert.deepStrictEqual(tilerW.visual, {
  palette: 'brown',
  forms: ['tank1', 'tank2', 'tank3', 'tank4', 'tank4', 'tank5'],
  bullet: 'brick',
  explosion: 'white'
}, '主战坦克应带 brown 图集 + 1~6 级形态 + 砖块 + 白爆炸');
assert.ok(Object.keys(CONFIG.workers).filter(id => id !== 'shovel').every(id => {
  const v = CONFIG.workers[id].visual;
  return v && v.forms && v.forms.length === CONFIG.maxStar;
}), '5 个战斗工种都应配置 1~5 级形态素材');
sim.moveWorker(g, { zone: 'bench', index: g.bench.indexOf(tilerW) }, { zone: 'field', index: 4 });
assert.ok(['up', 'left', 'down', 'right'].includes(g.slots[4].worker.dir), '工人应有合法坦克朝向');
assert.ok(CONFIG.perks.every(p => p.icon), '每个福利都应有道具图标');
assert.strictEqual(CONFIG.enemies.rotten.visual.palette, 'green_yellow', '烂木头改用橄榄绿');
assert.strictEqual(CONFIG.enemies.rat.visual.palette, 'red_cyan', '电耗子改用红青高对比');

// 20. 敌人坦克：车身/调色板/朝向/动画时间
sim.startWave(g);
let eguard = 0;
while (g.enemies.length === 0 && eguard < 300) { sim.update(g, 1 / 60); eguard++; }
const firstEnemy = g.enemies[0];
assert.strictEqual(firstEnemy.reward, 1, '普通敌车击毁 +1 军费');
assert.ok(firstEnemy.visual && firstEnemy.visual.tank === 'tank1', '灰猴子应用 tank1 车身');
assert.strictEqual(firstEnemy.visual.palette, 'gray', '灰猴子用灰色调色板');
assert.ok(['up', 'left', 'down', 'right'].includes(firstEnemy.dir), '敌人应有合法朝向');
assert.ok(g.sfx.some(e => e.kind === 'move' && e.side === 'enemy'), '敌车入场应产生履带移动音效事件');
const animT0 = firstEnemy.animTime;
sim.update(g, 0.2);
assert.ok(!g.enemies[0] || g.enemies[0].animTime > animT0, '敌人动画时间应累加');

// 21. 己方坦克朝向随目标敌人变化（优先横向，敌人在正上/下才转纵向）
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 3 });
const dirW = g.slots[3].worker;
sim.startWave(g);
const seenDirs = new Set();
const seenTilts = new Set();
for (let i = 0; i < 60 * 30; i++) {
  sim.update(g, 1 / 60);
  seenDirs.add(dirW.dir);
  seenTilts.add(dirW.tilt);
  if (g.phase !== 'battle') break;
}
assert.ok(seenDirs.size >= 2, '己方坦克应随目标敌人切换朝向');
assert.ok(seenDirs.has('left') || seenDirs.has('right'), '至少出现左/右朝向');
assert.ok(seenTilts.has(0) && seenTilts.has(Math.PI / 4), '斜向目标应出现 45° 旋转（8 方向）');
assert.ok(Number.isFinite(dirW.aim), '坦克应记录瞄准角');
console.log('worker facing test:', [...seenDirs].join('/'), 'tilts=' + [...seenTilts].map(v => v.toFixed(2)).join('/'));

// 22. 子弹带贴图名与角度；击杀产生爆炸
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
sim.startWave(g);
let pguard = 0;
while (g.projectiles.length === 0 && pguard < 4000) { sim.update(g, 1 / 60); pguard++; }
assert.ok(g.projectiles.length > 0, '应发出投掷物');
assert.strictEqual(g.projectiles[0].bullet, 'brick', '瓦匠子弹应为砖块');
assert.ok(g.sfx.some(e => e.kind === 'shoot' && e.bullet === 'brick'), '开炮应产生射击音效事件');
assert.ok(typeof g.projectiles[0].angle === 'number', '子弹应有飞行角度');
assert.strictEqual(g.projectiles[0].arcHeight, undefined, '子弹应走直线，不再设置弧高');
let kguard = 0;
while (g.kills === 0 && kguard < 6000) { sim.update(g, 1 / 60); kguard++; }
assert.ok(g.kills > 0, '应至少击杀 1 个');
assert.ok(g.explosions.length > 0, '击杀应产生爆炸动画');
assert.ok(g.sfx.some(e => e.kind === 'boom'), '敌车被摧毁应产生爆炸音效事件');
const exT0 = g.explosions[0].timer;
sim.update(g, 0.1);
assert.ok(g.explosions.length === 0 || g.explosions[0].timer < exT0, '爆炸应随时间消失');
console.log('tank visual test:', 'dir=' + firstEnemy.dir, 'bullet=' + 'brick', 'explosion ok');

// 23. 两关 60 波：第 10 波清完进入第二关，第 60 波清完才胜利
assert.strictEqual(CONFIG.waves.length, 60, '配置应有 60 波');
assert.strictEqual(CONFIG.stages.length, 2, '应有两关');
assert.deepStrictEqual(CONFIG.stages[0], { id: 1, name: '第一关', from: 1, to: 10 }, '第一关 1~10 波');
assert.deepStrictEqual(CONFIG.stages[1], { id: 2, name: '第二关', from: 11, to: 60 }, '第二关 11~60 波');
assert.strictEqual(Object.keys(CONFIG.enemies).length, 8, '共 8 种敌车');
assert.ok(CONFIG.perkWaves.indexOf(15) >= 0 && CONFIG.perkWaves.indexOf(50) >= 0, '第二关也要有补给');

g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
const stage1Money = 20;
g.money = stage1Money;
g.wave = 10;
g.phase = 'battle';
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.phase, 'stageclear', '清完第 10 波应先弹过关提示，不是直接换图');
assert.strictEqual(g.wave, 11, '应进入第 11 波（第二关）');
assert.strictEqual(g.stage, 1, '玩家确认前仍停留在第一关地图');
assert.strictEqual(g.workers.length, 1, '确认前第一关的坦克还在');
const stage1BaseCell = g.baseCell.slice();
const moneyAfterClear = g.money;
assert.strictEqual(sim.advanceStage(g), true, '「进入第二关」应推进过渡');
assert.strictEqual(g.phase, 'stageintro', '换图后播第二关介绍');
assert.strictEqual(g.stage, 2, '已切到第二关');
assert.notDeepStrictEqual(g.baseCell, stage1BaseCell, '第二关基地位置应变化');
assert.strictEqual(g.workers.length, 0, '第二关不保留上一关的坦克部署');
assert.ok(g.bench.every(w => !w), '第二关征召区也清空，从头开始');
assert.strictEqual(g.slots.filter(s => s.worker).length, 0, '新地图部署位全部空着');
assert.strictEqual(g.money, moneyAfterClear, '军费仍然保留');
g.auto = true;
sim.update(g, 1.9);
assert.strictEqual(g.phase, 'prep', '介绍播完回到备战');
assert.strictEqual(g.interTimer, CONFIG.stageIntroPrepDelay, '自动模式下介绍后隔几秒开战');
console.log('stage test:', 'wave=' + g.wave, 'phase=' + g.phase, 'stage=' + g.stage);

// 23.05 清波瞬间：飞行中的子弹要一起清掉，避免休整阶段“定格”
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
sim.startWave(g);
let bulletGuard = 0;
while (g.projectiles.length === 0 && bulletGuard < 6000) { sim.update(g, 1 / 60); bulletGuard++; }
assert.ok(g.projectiles.length > 0, '战斗时应存在飞行中的子弹');
g.spawnList = [];
g.enemies.forEach(e => { e.dead = true; });
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.projectiles.length, 0, '清波时应把飞行中的子弹一起清掉');

// 23.06 自动模式下，过关提示停留数秒后自动进入第二关
g = sim.createGame();
g.wave = 11;
g.phase = 'stageclear';
g.auto = true;
g.stageTimer = 0;
sim.update(g, CONFIG.stageClearAutoSeconds + 0.1);
assert.strictEqual(g.phase, 'stageintro', '自动模式应自动进入第二关介绍');
assert.strictEqual(g.stage, 2, '自动过渡也应换图');

g = sim.createGame();
g.wave = 60;
g.phase = 'battle';
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.phase, 'win', '清完第 60 波才胜利');

// 23.5 Boss：每波最后一个是 Boss，每 5 波一个大的，配色循环数量按规则
g = sim.createGame();
sim.startWave(g);
let lastItem = g.spawnList[g.spawnList.length - 1];
assert.strictEqual(typeof lastItem, 'object', '最后一个出怪应是 Boss 配置');
assert.strictEqual(lastItem.boss, 1, '第 1 波是小 Boss');
let guardB = 0;
while (g.enemies.length === 0 && guardB < 600) { sim.update(g, 1 / 60); guardB++; }
// 先把普通怪打完，等 Boss 出场
let boss = null;
guardB = 0;
while (!boss && guardB < 60 * 90) {
  sim.update(g, 1 / 60);
  boss = g.enemies.find(e => e.boss);
  guardB++;
}
assert.ok(boss, 'Boss 应出场');
assert.strictEqual(boss.boss, 1, '第 1 波是小 Boss');
assert.strictEqual(boss.cycle.length, 1, '第 1 波小 Boss 单色');
assert.ok(boss.hp > CONFIG.enemies[boss.type].hp * 3, 'Boss 血量应显著提高');

function bossOfWave(wave) {
  const gg = sim.createGame();
  gg.wave = wave;
  gg.phase = 'prep';
  sim.startWave(gg);
  gg.enemies = [];
  const rig = gg.spawnList[gg.spawnList.length - 1];
  // 直接触发 Boss 出生：其余先清空，只留 Boss
  gg.spawnList = [rig];
  sim.update(gg, 0.5);
  return gg.enemies.find(e => e.boss);
}
const b5 = bossOfWave(5);
assert.strictEqual(b5.boss, 2, '第 5 波是大 Boss');
assert.strictEqual(b5.reward, 3, '大 Boss 击毁 +3 军费');
assert.strictEqual(b5.cycle.length, 2, '第 5 波大 Boss 2 色循环');
const b6 = bossOfWave(6);
assert.strictEqual(b6.boss, 1, '第 6 波是小 Boss');
assert.strictEqual(b6.reward, 2, '小 Boss 击毁 +2 军费');
assert.strictEqual(b6.cycle.length, 3, '第 6 波小 Boss 3 色循环');
const b10 = bossOfWave(10);
assert.strictEqual(b10.boss, 2, '第 10 波是大 Boss');
assert.strictEqual(b10.cycle.length, 4, '第 10 波大 Boss 4 色循环');
const b20 = bossOfWave(20);
assert.ok(b20.cycle.length <= 7, 'Boss 配色最多 7 色');
console.log('boss test:', 'w1=' + boss.cycle.length + '色 w5=' + b5.cycle.length + '色 w6=' + b6.cycle.length + '色 w10=' + b10.cycle.length + '色');

// 23.6 第二关换图：路线/部署位/地形都不同；部队清零，从头开始
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
const stage1Base = g.baseCell.slice();
const stage1Slots = g.slots.slice(0, 8).map(s => [s.gx, s.gy]);
g.wave = 11;
g.phase = 'prep';
assert.strictEqual(sim.startWave(g), true, '第 11 波应能开');
assert.notDeepStrictEqual(g.baseCell, stage1Base, '第二关基地位置应与第一关不同');
assert.deepStrictEqual(g.slots.slice(0, 8).map(s => [s.gx, s.gy]), CONFIG.maps[2].slots, '第二关部署位应换成新地图');
assert.notDeepStrictEqual(stage1Slots, CONFIG.maps[2].slots, '两关部署位不能一样');
assert.strictEqual(g.workers.length, 0, '第二关不保留上一关坦克');
assert.ok(g.slots.every(s => !s.worker), '全部部署位从空开始');
assert.ok(g.bench.every(w => !w), '征召区也从零开始');
assert.ok(g.obstacles['3,6'] === undefined || g.obstacles['3,6'].type !== 'brick', '第二关地形不应沿用第一关营房');
console.log('stage map test:', 'base=' + g.baseCell.join(','), 'slots=' + g.slots.length);

// 23.7 主战坦克 5★ 起改扇形散弹（一次 5 发）
g = sim.createGame();
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
const shotgunTank = g.slots[4].worker;
for (let i = 0; i < 4; i++) {
  g.phase = 'perk';
  g.perks.bigstar = false;
  g.perkChoices = CONFIG.perks.filter(p => p.id === 'bigstar');
  assert.strictEqual(sim.choosePerk(g, 'bigstar'), true, '大星应能升 1 星');
}
assert.strictEqual(shotgunTank.star, 5, '主战坦克应升到 5 星');
sim.startWave(g);
let fanMax = 0;
for (let i = 0; i < 60 * 20; i++) {
  sim.update(g, 1 / 60);
  const n = g.projectiles.filter(p => p.free).length;
  if (n > fanMax) fanMax = n;
  if (fanMax >= 5) break;
}
assert.strictEqual(fanMax, 5, '5 星主战坦克一次应打出 5 发扇形弹');
// 散弹改成白色发光粒子：自由飞行的子弹标记为 spark
const sparkProj = g.projectiles.find(p => p.free);
assert.ok(sparkProj, '应存在散弹弹丸');
assert.strictEqual(sparkProj.bullet, 'spark', '散弹应使用白色发光粒子');
assert.strictEqual(sparkProj.kind, 'spark');
console.log('shotgun test:', 'fan=' + fanMax, 'bullet=' + sparkProj.bullet);

// 23.7b 满级电磁坦克：弹道变电击串，链击另外 4 辆敌车、每跳 -10%
g = sim.createGame();
sim.recruit(g, ['plumber', 'tiler', 'tiler', 'tiler', 'tiler']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
const tesla = g.slots[4].worker;
tesla.star = CONFIG.maxStar;
sim.refreshAllStats(g);
assert.strictEqual(tesla.effects.chain, CONFIG.teslaMaxChain, '满级电磁坦克链击总数应为 5（首个 + 另外 4 辆）');
assert.strictEqual(tesla.effects.chainFactor, CONFIG.teslaMaxChainFactor, '每跳伤害系数应为 0.9');
assert.strictEqual(tesla.effects.lightning, true, '满级电磁坦克应标记电击串弹道');
sim.startWave(g);
let boltProj = null;
for (let i = 0; i < 60 * 20 && !boltProj; i++) {
  sim.update(g, 1 / 60);
  boltProj = g.projectiles.find(p => p.lightning) || null;
}
assert.ok(boltProj, '满级电磁坦克的子弹应带 lightning 标记');
assert.strictEqual(boltProj.effects.chain, 5, '弹丸应带 5 段链击');
// 造 4 辆紧邻的敌车，确认链击会打出电弧特效
const seedEnemy = g.enemies[0];
assert.ok(seedEnemy, '应有敌车');
for (let i = 1; i <= 4; i++) {
  g.enemies.push(Object.assign({}, seedEnemy, {
    x: seedEnemy.x + i * 18,
    y: seedEnemy.y,
    hp: 99999,
    maxHp: 99999,
    dead: false
  }));
}
for (let i = 0; i < 60 * 4 && g.chainFx.length === 0; i++) sim.update(g, 1 / 60);
assert.ok(g.chainFx.length > 0, '满级电磁坦克链击时应有电弧特效');
console.log('tesla lightning test:', 'chain=' + boltProj.effects.chain, 'factor=' + boltProj.effects.chainFactor, 'arcs=' + g.chainFx.length);

// 23.8 指挥坦克（P1 黄色特殊单位）+ 大招
g = sim.createGame();
const aceDef = CONFIG.workers.ace;
assert.ok(aceDef && aceDef.special, '指挥坦克应是特殊单位');
assert.strictEqual(aceDef.visual.palette, 'yellow', '指挥坦克用 P1 黄色调色板');
assert.strictEqual(aceDef.ultimate.cooldown, 60, '大招冷却 60 秒');
assert.strictEqual(aceDef.ultimate.duration, 20, '大招持续 20 秒');
assert.strictEqual(aceDef.noMerge, false, '指挥坦克可以合成升级');
sim.recruit(g, ['ace', 'tiler', 'smith', 'cook', 'plumber']);
const aceW = g.bench[0];
assert.strictEqual(aceW.type, 'ace');
assert.strictEqual(aceW.star, 1, '指挥坦克出场即 1 级形态');
assert.strictEqual(aceW.ultimate.name, '疾风指挥');
assert.strictEqual(aceW.ultTimer, 0);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
// 冷却只按战斗时间累计，直接驱动大招函数验证时序
for (let i = 0; i < 59; i++) sim.updateUltimates(g, 1);
assert.strictEqual(g.aceHasteTimer, 0, '59 秒时还没放大招');
sim.updateUltimates(g, 1.01);
assert.ok(g.aceHasteTimer > 19, '60 秒后触发大招，全军加速约 20 秒');
assert.strictEqual(aceW.ultTimer, 0, '放完后冷却重置');
assert.ok(Math.abs(sim.effectiveInterval({ interval: 1.2 }, g) - 0.96) < 1e-9, '大招期间攻击间隔 ×0.8（攻速 +25%）');
assert.ok(g.sfx.some(e => e.kind === 'ult'), '放大招应有音效事件');

// 征召概率：特殊单位不进普通池，按概率单独出现
const randBak = Math.random;
g = sim.createGame();
g.money = 10;
Math.random = () => 0.01;
sim.recruit(g);
assert.strictEqual(g.bench.filter(w => w && w.type === 'ace').length, CONFIG.maxAces, '特殊单位最多同时 ' + CONFIG.maxAces + ' 辆');
assert.ok(g.bench.some(w => w && w.type !== 'ace'), '其余征召位应是普通坦克');
const aceA = g.bench.findIndex(w => w && w.type === 'ace');
const aceB = g.bench.findIndex((w, i) => w && w.type === 'ace' && i !== aceA);
const aceMerge = sim.moveWorker(g, { zone: 'bench', index: aceA }, { zone: 'bench', index: aceB });
assert.strictEqual(aceMerge.ok, true, '指挥坦克可以合成');
assert.strictEqual(aceMerge.merged, true, '两辆同星指挥坦克合成升星');
assert.strictEqual(g.bench[aceB].star, 2, '合成后指挥坦克升到 2 级');
Math.random = () => 0.99;
g.money = 10;
sim.recruit(g);
assert.ok(g.bench.every(w => w.type !== 'ace'), '普通随机池不应包含指挥坦克');
Math.random = randBak;
console.log('ace test:', 'star=' + aceW.star, 'cd=' + aceDef.ultimate.cooldown, 'haste=+25%');

// 23.85 指挥坦克满级光环：3 格内友军攻速 +30%，自身不吃、远处不吃
g = sim.createGame();
sim.recruit(g, ['ace', 'tiler', 'smith', 'cook', 'plumber']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });  // ace   (4,1)
sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'field', index: 2 });  // tiler (4,4) 距离 3
sim.moveWorker(g, { zone: 'bench', index: 2 }, { zone: 'field', index: 1 });  // smith (9,1) 距离 5
const auraAce = g.slots[0].worker;
const nearW = g.slots[2].worker;
const farW = g.slots[1].worker;
auraAce.star = CONFIG.maxStar - 1;
sim.refreshAllStats(g);
assert.strictEqual(nearW.auraHaste, 1, '未满级时没有光环');
auraAce.star = CONFIG.maxStar;
sim.refreshAllStats(g);
assert.ok(Math.abs(nearW.auraHaste - CONFIG.aceAuraInterval) < 1e-9, '3 格内友军吃到 +30% 攻速');
assert.strictEqual(farW.auraHaste, 1, '3 格外的友军吃不到光环');
assert.strictEqual(auraAce.auraHaste, 1, '指挥坦克自身不吃自己的光环');
assert.ok(Math.abs(sim.effectiveInterval(nearW, g) - nearW.interval * CONFIG.aceAuraInterval) < 1e-9, '光环按攻击间隔倍率生效');
sim.update(g, 0.016);
assert.ok(Math.abs(nearW.auraHaste - CONFIG.aceAuraInterval) < 1e-9, '每帧更新后光环仍生效');
console.log('ace aura test:', 'near=' + nearW.auraHaste.toFixed(3), 'far=' + farW.auraHaste);

// 23.9 新增 6 个战场补给：雷达站 / 玻璃大炮 / 赏金协议 / 冷却剂 / 磁力回收 / 电子干扰
CONFIG.perks.forEach(p => {
  const file = path.join(__dirname, '..', 'assets', 'tanks', 'powerups', p.icon + '.png');
  assert.ok(fs.existsSync(file), '补给图标文件应存在：' + p.icon + '.png');
});

// 雷达站：全体射程 +1（已部署 + 部署区一起加）
g = sim.createGame();
sim.recruit(g, ['tiler', 'smith', 'tiler', 'cook', 'plumber']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
const rangeBefore = g.slots[0].worker.range;
const benchRangeBefore = g.bench[2].range;
g.phase = 'perk';
g.perkChoices = CONFIG.perks.filter(p => p.id === 'radar');
assert.strictEqual(sim.choosePerk(g, 'radar'), true, '雷达站应可选');
assert.strictEqual(g.slots[0].worker.range, rangeBefore + 1, '场上坦克射程 +1');
assert.strictEqual(g.bench[2].range, benchRangeBefore + 1, '部署区坦克射程也 +1');

// 玻璃大炮：伤害 +30%，基地多受 20%
g = sim.createGame();
g.perks.glass = true;
assert.strictEqual(sim.computeDamage(CONFIG.workers.tiler, { ...CONFIG.enemies.monkey, armorBreak: 0 }, g).amount, 23, '18 × 1.3 = 23.4 → 23');
g.baseHp = 20;
sim.damageBase(g, 5);
assert.strictEqual(g.baseHp, 14, '基地受伤 5 × 1.2 = 6');

// 赏金协议：敌车血量 +8%，击毁多 +2 军费
g = sim.createGame();
g.perks.bounty = true;
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'smith']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 4 });
g.money = 0;
sim.startWave(g);
let bg = 0;
while (g.enemies.length === 0 && bg < 600) { sim.update(g, 1 / 60); bg++; }
assert.strictEqual(g.enemies[0].maxHp, 108, '第 1 波敌车血量 100 × 1.08 = 108');
while (g.kills === 0 && bg < 6000) { sim.update(g, 1 / 60); bg++; }
assert.strictEqual(g.money, 0, '赏金也是战斗收益，不当场进账');
assert.strictEqual(g.pendingIncome, 3, '普通敌车 1 + 赏金 2 = 3（待入账）');

// 冷却剂：3 波内攻速 +20%，之后失效
g = sim.createGame();
g.phase = 'perk';
g.perkChoices = CONFIG.perks.filter(p => p.id === 'coolant');
assert.strictEqual(sim.choosePerk(g, 'coolant'), true, '冷却剂应可选');
assert.strictEqual(g.coolantWaves, 3, '冷却剂生效 3 波');
assert.ok(Math.abs(sim.effectiveInterval({ interval: 1.2 }, g) - 0.96) < 1e-9, '攻速 +20%');
for (let i = 0; i < 3; i++) {
  g.wave = 3 + i;
  g.phase = 'battle';
  g.spawnList = [];
  g.enemies = [];
  sim.update(g, 0.016);
}
assert.strictEqual(g.coolantWaves, 0, '3 波后冷却剂失效');
assert.ok(Math.abs(sim.effectiveInterval({ interval: 1.2 }, g) - 1.2) < 1e-9, '失效后攻速恢复');

// 磁力回收：每波结算额外 +4 军费
g = sim.createGame();
g.perks.magnet = true;
g.wave = 3;
g.money = 5;
g.phase = 'battle';
g.spawnList = [];
g.enemies = [];
sim.update(g, 0.016);
assert.strictEqual(g.money, 15, '5 + 6 奖金 + 0 利息 + 4 磁力 = 15');
assert.strictEqual(g.lastBonus.total, 10, '结算总额应含磁力回收');

// 电子干扰：每波开场 8 秒敌车 -30% 移速
g = sim.createGame();
g.perks.jammer = true;
sim.startWave(g);
assert.strictEqual(g.jamTimer, 8, '每波开场 8 秒干扰');
let jg = 0;
while (g.enemies.length === 0 && jg < 600) { sim.update(g, 1 / 60); jg++; }
const jamEnemy = g.enemies[0];
const jamD0 = jamEnemy.dist;
for (let i = 0; i < 10; i++) sim.update(g, 0.1);
assert.ok(Math.abs((jamEnemy.dist - jamD0) - jamEnemy.speed * CONFIG.tile * 0.7) < 3, '干扰期间敌车移速 ×0.7');
console.log('new perks test:', 'radar/glass/bounty/coolant/magnet/jammer ok');

// 24. 自动升星：场上优先、部署区喂给场上、工程车不合成
g = sim.createGame();
g.money = 100;
g.autoMerge = true;
sim.recruit(g, ['tiler', 'tiler', 'shovel', 'shovel', 'shovel']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
assert.strictEqual(g.bench[1].type, 'tiler', '部署区应有一辆待合成的坦克');
sim.update(g, 1 / 60);
assert.strictEqual(g.slots[0].worker.star, 2, '部署区的坦克应自动喂给场上升级');
assert.strictEqual(g.bench[1], null, '喂掉的部署区坦克应消失');
assert.strictEqual(g.slots[0].worker.type, 'tiler', '场上保留的应是场上那辆');

// 场上两两优先
g = sim.createGame();
g.money = 100;
g.autoMerge = true;
sim.recruit(g, ['cook', 'cook', 'cook', 'cook', 'shovel']);
sim.moveWorker(g, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
sim.moveWorker(g, { zone: 'bench', index: 1 }, { zone: 'field', index: 1 });
sim.update(g, 1 / 60);
assert.strictEqual(g.workers.length, 1, '场上两辆同型应合成一辆');
assert.strictEqual(g.slots[1].worker.star, 3, '连锁合成后会一路升到 3 星');
assert.strictEqual(g.slots[0].worker, null, '被吃掉的场上位应空出来');
assert.ok(g.bench.every(w => !w || w.type !== 'cook'), '部署区的同类坦克应被自动喂掉');

// 部署区内部合成；工程车不参与
g = sim.createGame();
g.money = 100;
g.autoMerge = true;
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'shovel']);
sim.update(g, 1 / 60);
assert.strictEqual(g.bench[3].star, 3, '部署区 4 辆 1 星应连锁合成 1 辆 3 星');
assert.strictEqual(g.bench.filter(Boolean).length, 2, '只剩 3 星坦克 + 工程车');
assert.ok(g.bench[4] && g.bench[4].type === 'shovel', '工程车应原样保留');

// 关闭时不自动合成
g = sim.createGame();
g.money = 100;
g.autoMerge = false;
sim.recruit(g, ['tiler', 'tiler', 'tiler', 'tiler', 'shovel']);
sim.update(g, 1 / 60);
assert.strictEqual(g.bench.filter(Boolean).length, 5, '关闭自动升星时不应合成');
assert.ok(g.bench.every(w => !w || w.star === 1), '关闭时保持 1 星');
console.log('auto merge test:', 'on/off ok');

// ---------- v1.15.0 新机制 ----------
// 敌方防弹护盾：护盾期间免疫伤害，结束后正常受伤
{
  const gg = sim.createGame();
  const e = {
    uid: 9001, type: 'monkey', name: '护盾车', x: 100, y: 100,
    hp: 100, maxHp: 100, armor: 'none', dead: false, speed: 1, reward: 1,
    leak: 1, radius: 10, slowTimer: 0, slowFactor: 1, shieldTimer: 6
  };
  gg.enemies = [e];
  sim.applyDamage(gg, e, 30, 'physical', false);
  assert.strictEqual(e.hp, 100, '防弹期间不掉血');
  gg.enemies = [];
  e.shieldTimer = 0;
  sim.applyDamage(gg, e, 30, 'physical', false);
  assert.strictEqual(e.hp, 70, '护盾结束后正常受伤');
  // 第二关敌车出场自带护盾（把概率设成 100% 验证）
  const g2 = sim.createGame();
  g2.wave = 12;
  g2.enemyShieldChance = 1;
  sim.startWave(g2);
  let guard2 = 0;
  while (!g2.enemies.length && guard2 < 600) { sim.update(g2, 1 / 60); guard2++; }
  assert.ok(g2.enemies[0] && g2.enemies[0].shieldTimer > 0, '第二关出场的敌车应带防弹护盾');
  console.log('enemy shield test:', 'hp0=' + 100, 'shield=' + g2.enemies[0].shieldTimer.toFixed(1) + 's');
}

// 重装坦克范围攻击：2★ 4 格、5★ 9 格，命中点内同伴一起掉血
{
  const gg = sim.createGame();
  const mk = (uid, x) => ({
    uid, type: 'monkey', x, y: 300, hp: 100, maxHp: 100, armor: 'none',
    dead: false, speed: 1, reward: 1, leak: 1, radius: 10, slowTimer: 0, slowFactor: 1
  });
  const a = mk(1, 300);
  const b = mk(2, 380);          // 80px = 1.25 格
  const c = mk(3, 300 + 400);    // 400px = 6.25 格
  gg.enemies = [a, b, c];
  const fx2 = sim.effectiveEffects({ ...CONFIG.workers.smith, star: 2 }, gg);
  assert.strictEqual(fx2.aoeRadius, CONFIG.smithAoeRadius2, '2★ 重装：4 格范围');
  const fx5 = sim.effectiveEffects({ ...CONFIG.workers.smith, star: 5 }, gg);
  assert.strictEqual(fx5.aoeRadius, CONFIG.smithAoeRadius5, '5★ 重装：9 格范围');
  assert.ok(!sim.effectiveEffects({ ...CONFIG.workers.smith, star: 1 }, gg).aoeRadius, '1★ 没有范围攻击');
  sim.applyEffects(gg, { damage: 20, damageType: 'physical', explosion: 'gray', effects: fx2 }, b);
  assert.strictEqual(b.hp, 100, '范围伤害不改主目标（主目标的伤害由 applyDamage 结算）');
  assert.strictEqual(a.hp, 80, '距命中点 80px（4 格内）的敌车一起吃 20 伤害');
  assert.strictEqual(c.hp, 100, '距命中点 400px（4 格外）的敌车不受影响');
  console.log('smith aoe test:', 'r2=' + fx2.aoeRadius, 'r5=' + fx5.aoeRadius, 'near=' + a.hp, 'far=' + c.hp);
}

// 主战坦克大招：敌方全体减速 50%，持续 10 秒，冷却 60 秒
{
  const gg = sim.createGame();
  sim.recruit(gg, ['tiler', 'tiler', 'tiler', 'tiler', 'tiler']);
  sim.moveWorker(gg, { zone: 'bench', index: 0 }, { zone: 'field', index: 0 });
  const w = gg.slots[0].worker;
  assert.ok(w.ultimate && w.ultimate.kind === 'enemySlow', '主战坦克应带减速大招');
  assert.strictEqual(w.ultimate.cooldown, 60, '大招冷却 60 秒');
  assert.strictEqual(w.ultimate.duration, 10, '大招持续 10 秒');
  sim.updateUltimates(gg, 59);
  assert.strictEqual(gg.enemySlowTimer, 0, '59 秒时还没放');
  sim.updateUltimates(gg, 1.1);
  assert.ok(gg.enemySlowTimer > 9, '60 秒后敌方全体减速约 10 秒');
  assert.ok(Math.abs(gg.enemySlowFactor - 0.5) < 1e-9, '减速 50%');
  // 实际移速：1 格/秒 × 0.1 秒 × 0.5 = 3.2px
  const e = {
    uid: 9002, type: 'monkey', x: gg.path.pts[0].x, y: gg.path.pts[0].y,
    dist: 0, hp: 100, maxHp: 100, speed: 1, reward: 1, leak: 1, armor: 'none',
    dead: false, radius: 10, slowTimer: 0, slowFactor: 1, animTime: 0
  };
  gg.enemies = [e];
  gg.spawnList = [];
  gg.phase = 'battle';
  sim.update(gg, 0.1);
  assert.ok(Math.abs(e.dist - CONFIG.tile * 0.1 * 0.5) < 0.01, '减速期间敌车移速 ×0.5');
  console.log('tiler ult test:', 'slow=' + (1 - gg.enemySlowFactor) * 100 + '%', 'dist=' + e.dist.toFixed(2));
}

// ---------- 自动玩家：验证 20 波能打通 ----------
function firstEmptyField(g) {
  for (let i = 0; i < g.slots.length; i++) if (!g.slots[i].worker) return i;
  return -1;
}

function mergeAll(g) {
  let any = false;
  // 招工区内部两两合成
  for (let i = 0; i < g.bench.length; i++) {
    for (let j = i + 1; j < g.bench.length; j++) {
      const a = g.bench[i], b = g.bench[j];
      if (!a || !b) continue;
      if (a.type === b.type && a.star === b.star && a.star < CONFIG.maxStar) {
        if (sim.moveWorker(g, { zone: 'bench', index: i }, { zone: 'bench', index: j }).merged) any = true;
      }
    }
  }
  // 招工区 → 场上合成
  for (let i = 0; i < g.bench.length; i++) {
    const a = g.bench[i];
    if (!a) continue;
    for (let s = 0; s < g.slots.length; s++) {
      const b = g.slots[s].worker;
      if (!b) continue;
      if (a.type === b.type && a.star === b.star && a.star < CONFIG.maxStar) {
        if (sim.moveWorker(g, { zone: 'bench', index: i }, { zone: 'field', index: s }).merged) {
          any = true;
          break;
        }
      }
    }
  }
  // 场上两两合成
  for (let s1 = 0; s1 < g.slots.length; s1++) {
    for (let s2 = s1 + 1; s2 < g.slots.length; s2++) {
      const a = g.slots[s1].worker, b = g.slots[s2].worker;
      if (!a || !b) continue;
      if (a.type === b.type && a.star === b.star && a.star < CONFIG.maxStar) {
        if (sim.moveWorker(g, { zone: 'field', index: s1 }, { zone: 'field', index: s2 }).merged) any = true;
      }
    }
  }
  return any;
}

function deployAll(g) {
  let any = false;
  for (let i = 0; i < g.bench.length; i++) {
    if (!g.bench[i]) continue;
    const s = firstEmptyField(g);
    if (s < 0) break;
    if (sim.moveWorker(g, { zone: 'bench', index: i }, { zone: 'field', index: s }).moved) any = true;
  }
  return any;
}

// 自动玩家：优先用「工程车专用位」清障（默认 ×10，用完就免费购买），部署区刷出工程车时也顺手挖
function digOne(g) {
  const spots = [[0, 0], [2, 0], [3, 0], [4, 0], [0, 3], [1, 3], [0, 4], [2, 4], [6, 1], [7, 1], [13, 1], [0, 6], [2, 6], [15, 0], [14, 1], [0, 1]];
  if ((g.shovelStock || 0) <= 0) sim.buyShovel(g);
  for (const [gx, gy] of spots) {
    if (sim.moveWorker(g, { zone: 'stock' }, { zone: 'ground', gx, gy }).dug) return true;
  }
  for (let i = 0; i < g.bench.length; i++) {
    const w = g.bench[i];
    if (!w || w.type !== 'shovel') continue;
    for (const [gx, gy] of spots) {
      if (sim.moveWorker(g, { zone: 'bench', index: i }, { zone: 'ground', gx, gy }).dug) return true;
    }
  }
  return false;
}

function prepActions(g) {
  for (let round = 0; round < 40; round++) {
    let did = digOne(g);
    if (mergeAll(g)) did = true;
    if (deployAll(g)) did = true;
    if (benchEmpty(g) && g.money >= CONFIG.recruitCost && g.phase === 'prep') {
      if (sim.recruit(g)) did = true;
    }
    if (!did) {
      // 场上满了、招工区还有货：丢掉一个，腾出招工区继续招
      let dropped = false;
      for (let i = 0; i < g.bench.length; i++) {
        if (g.bench[i]) { sim.discardBench(g, i); dropped = true; break; }
      }
      if (!dropped) break;
    }
  }
}

// 固定随机种子，保证自动测试可复现
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const origRandom = Math.random;
Math.random = mulberry32(20261122);

g = sim.createGame();
const waveLog = [];
let guard = 0;
while (g.phase !== 'win' && g.phase !== 'lose' && guard < 1200) {
  if (g.phase === 'stageclear') {
    assert.strictEqual(sim.advanceStage(g), true, '自动玩家应能通过第一关过渡');
    guard++;
    continue;
  }
  if (g.phase === 'stageintro') {
    run(g, 2);
    guard++;
    continue;
  }
  if (g.phase === 'perk') {
    assert.ok(g.perkChoices.length > 0, '福利阶段应有选项');
    sim.choosePerk(g, g.perkChoices[0].id);
    guard++;
    continue;
  }
  if (g.phase === 'prep') {
    prepActions(g);
    waveLog.push('w' + g.wave + ':' + g.baseHp + '/' + g.maxBaseHp + '·' + g.workers.length + '人');
    sim.startWave(g);
  }
  run(g, 5);
  guard++;
}
Math.random = origRandom;

console.log('full run:', g.phase, 'wave=' + g.wave, 'base=' + g.baseHp, 'kills=' + g.kills, 'time=' + g.time.toFixed(1), 'workers=' + g.workers.length);
console.log('final lineup:', g.workers.map(w => w.type + w.star).join(','));
console.log('wave log:', waveLog.join(' '));
assert.strictEqual(g.phase, 'win', '自动玩家应能封顶');
assert.ok(g.baseHp > 0, '封顶时承重柱应该还有血');

console.log('all tests passed');
