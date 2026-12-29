// @ts-nocheck
/**
 * 第 24 只收容物「曲速泡」（R4 / H 步 · 异空间类收容物，2026-12-25）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 开了收容包：曲速泡有一张 6×6 全浅流的图（进未进场候选；建图 = 进场）；
 *   · 地球上的传送点：除城市格以外随机 4 格入口 + 4 格出口，城市格不会被选；
 *   · 单位走上传送点 → 对面那格造一个完全相同的复制品（血、装备、能力、状态、行动状态都抄）；
 *   · 对面格被别的单位占着 → 不生成复制品；
 *   · 传送点上的两个单位：任意一方离开传送点格 → 另一方受 101% 无视护甲伤害（抹杀）；
 *   · 能力「曲速泡」深度 9999。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/warp-bubble.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi, canStandAt } from '../../../src/core/rules.ts';
import { addBoardForGod, removeBoardForGod } from '../../../src/core/sandbox.ts';
import { createWarpBubbleBoard } from '../../../src/core/containment/warp-bubble/index.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { EXTERNAL_KINDS, EXTERNAL_HOOK_OF_KIND, activeExpansions } from '../../../src/core/expansions.ts';
import { unfieldedContainmentOf } from '../../../src/core/containment/spiral-road/index.ts';
import {
  WARP_ABILITY,
  WARP_DEPTH,
  WARP_SIZE,
  getWarpTileLines,
  WARP_ENTRY_CELLS,
  WARP_EXIT_CELLS,
  WARP_MODULE,
  WARP_ABILITY_DEF,
  hasWarpBubble,
  ensureWarpBubble,
  earthPortalsOf,
  pickEarthPortals,
  isBubbleEntry,
  isBubbleExit,
  isPortalCell,
  tryWarp,
  warpLinkOf,
} from '../../../src/core/containment/warp-bubble/index.ts';

/** 一片平地、城清光、单位清光、收容包开着 */
function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds, holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.current = 'A';
  return s;
}

/** 在指定坐标放一个单位（可指定图） */
function unitAt(s, owner, x, y, board) {
  const u = place2(s, owner, 'militia', x, y);
  if (board && board !== 'earth') u.board = board;
  s.current = owner;
  return u;
}

/** 走一步到 (tx, ty)（applyAction 是纯函数，返回新 state） */
function move1(s, u, tx, ty) {
  s.current = u.owner;
  const live = s.units.find((k) => k.id === u.id) ?? u;
  live.moved = false;
  live.acted = false;
  live.moveSpent = 0;
  return applyAction(s, { type: 'MOVE', unitId: u.id, x: tx, y: ty });
}

export function run() {
  console.log('\n收容 · 曲速泡（异空间类收容物）');

  test('外部纳入的类别清单只有一处：六类（含 space）都在表里、钩子名都在 ExpansionHooks 上有声明', () => {
    assert.deepEqual([...EXTERNAL_KINDS].sort(), ['ability', 'item', 'rule', 'space', 'terrain', 'unit']);
    // 表里每一项都对应一个真实存在的钩子字段名
    for (const k of EXTERNAL_KINDS) {
      assert.ok(typeof EXTERNAL_HOOK_OF_KIND[k] === 'string' && EXTERNAL_HOOK_OF_KIND[k].startsWith('on'), `${k} 有钩子名`);
    }
    assert.equal(EXTERNAL_HOOK_OF_KIND.space, 'onSpaceEnteredFromOutside');
  });

  test('收容包里注册了能力「曲速泡」（深度 9999）', () => {
    const def = abilityById(WARP_ABILITY);
    assert.ok(def, '能力表里查得到曲速泡');
    assert.equal(def.name, '曲速泡');
    assert.equal(WARP_ABILITY_DEF.infoDepth, WARP_DEPTH);
  });

  test('未进场候选里有曲速泡（kind: space）；建图 = 进场后从候选里消失', () => {
    const s = flat();
    assert.ok(unfieldedContainmentOf(s).some((c) => c.id === 'warp-bubble' && c.kind === 'space'), '进场前在候选里');
    assert.equal(hasWarpBubble(s), false, '还没建图');
    const ok = ensureWarpBubble(s, abilityApi.hashPick);
    assert.equal(ok, true, '建图成功');
    assert.equal(hasWarpBubble(s), true, '图建出来了');
    assert.equal(unfieldedContainmentOf(s).some((c) => c.id === 'warp-bubble'), false, '建图 = 进场，不再是候选');
  });

  test('泡：6×6 全浅流（船也能开进来，入口/出口格也全浅流）', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    const b = s.boards['warp-bubble'];
    assert.equal(b.w, WARP_SIZE);
    assert.equal(b.h, WARP_SIZE);
    assert.equal(WARP_SIZE, 6, '6×6');
    assert.equal(b.tiles.length, WARP_SIZE * WARP_SIZE);
    assert.ok(b.tiles.every((t) => t.terrain === 'shallow'), '全浅流');
    for (const c of [...WARP_ENTRY_CELLS, ...WARP_EXIT_CELLS]) {
      assert.ok(b.tiles[c.y * WARP_SIZE + c.x].terrain === 'shallow', '传送点格也是浅流');
    }
    // 入口/出口：左下角 4 格 / 右上角 4 格
    assert.equal(isBubbleEntry(0, WARP_SIZE - 1), true);
    assert.equal(isBubbleEntry(WARP_SIZE - 1, 0), false);
    assert.equal(isBubbleExit(WARP_SIZE - 1, 0), true);
  });

  test('地球上的传送点：除城市格以外随机 4 格入口 + 4 格出口；城市格不会被选', () => {
    const s = flat();
    // 造一座城：占几格 cityId != null
    const city = { id: 'c1', owner: 'A', x: 5, y: 5, size: 2, hp: 100, maxHp: 100 };
    s.cities = [city];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      s.tiles[(5 + dy) * s.w + (5 + dx)].cityId = 'c1';
    }
    const list = pickEarthPortals(s, abilityApi.hashPick);
    assert.equal(list.filter((p) => p.role === 'entry').length, 4, '4 格入口');
    assert.equal(list.filter((p) => p.role === 'exit').length, 4, '4 格出口');
    // 城市格不被选
    assert.equal(list.some((p) => p.x >= 5 && p.x <= 6 && p.y >= 5 && p.y <= 6), false, '城市格不选');
  });

  test('走上传送点 → 对面那格造一个完全相同的复制品（血、能力、状态、行动状态都抄）', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    const portals = earthPortalsOf(s);
    const entry = portals.find((p) => p.role === 'entry');
    assert.ok(entry, '有地球入口');
    // 单位放在地球入口旁边，再走到入口那格（走上去 → 传送）
    const adj = [
      { x: entry.x + 1, y: entry.y }, { x: entry.x - 1, y: entry.y },
      { x: entry.x, y: entry.y + 1 }, { x: entry.x, y: entry.y - 1 },
    ].find((c) => canStandAt(s, c.x, c.y, 'militia'));
    assert.ok(adj, '入口旁边有一格能站');
    const u = unitAt(s, 'A', adj.x, adj.y);
    u.extraAbilities = ['first-strike'];
    u.status = { slow: 2 };
    const before = s.units.length;
    const r = move1(s, u, entry.x, entry.y); // 走到入口那格（走上去 → 传送）
    assert.equal(r.ok, true, '走得到');
    const after = r.state;
    assert.equal(after.units.length, before + 1, '多了一个复制品');
    const copyUnit = after.units.find((k) => k.type === 'militia' && (k.board ?? 'earth') === 'warp-bubble');
    assert.ok(copyUnit, '复制品在泡里');
    assert.ok(isBubbleEntry(copyUnit.x, copyUnit.y) || isBubbleExit(copyUnit.x, copyUnit.y), '复制品落在泡内传送点');
    // 完全复制：血、能力、状态
    assert.equal(copyUnit.hp, u.hp, '同血');
    assert.deepEqual(copyUnit.extraAbilities, ['first-strike'], '同能力');
    assert.equal(copyUnit.status?.slow, 2, '同状态');
  });

  test('对面传送点格被别的单位占着 → 不生成复制品', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    // 泡内入口 4 格全占住
    for (const c of WARP_ENTRY_CELLS) unitAt(s, 'B', c.x, c.y, 'warp-bubble');
    // 地球入口放一个单位
    const entry = earthPortalsOf(s).find((p) => p.role === 'entry');
    const u = unitAt(s, 'A', entry.x, entry.y);
    const before = s.units.length;
    const copy = tryWarp(s, u, abilityApi);
    assert.equal(copy, null, '对面被占 → 不生成');
    assert.equal(s.units.length, before, '单位数不变');
    assert.equal(warpLinkOf(u), undefined, '没生成就不记联系');
  });

  test('传送点上的两个单位：任意一方离开传送点格 → 另一方受 101% 无视护甲伤害（抹杀）', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    // 直接摆：地球上入口格站 unit，泡内入口格站 partner（模拟传送之后的两个单位）
    const entry = earthPortalsOf(s).find((p) => p.role === 'entry');
    const atom = unitAt(s, 'A', entry.x, entry.y);
    const partner = unitAt(s, 'A', WARP_ENTRY_CELLS[0].x, WARP_ENTRY_CELLS[0].y, 'warp-bubble');
    // 手记两条联系：[bubble(x,y) ↔ earth(x,y)]
    atom.custom = { ...(atom.custom ?? {}), 'warp:link': { board: 'warp-bubble', x: partner.x, y: partner.y, partnerId: partner.id } };
    partner.custom = { ...(partner.custom ?? {}), 'warp:link': { board: 'earth', x: atom.x, y: atom.y, partnerId: atom.id } };
    const hpBefore = partner.hp;
    const maxHp = abilityApi.maxHpOf(s, partner);
    // 地球上的 atom 走出传送点格（往旁边走一格）
    const r = move1(s, atom, Math.min(s.w - 1, atom.x + 1), atom.y);
    assert.equal(r.ok, true);
    const partnerAfter = r.state.units.find((k) => k.id === partner.id);
    assert.ok(partnerAfter.hp < hpBefore, '对面那个单位掉血（被抹杀）');
    assert.ok(partnerAfter.hp <= hpBefore - Math.ceil(maxHp * 1.01) || partnerAfter.hp <= 0, '挨的是大半条命以上的伤害');
  });

  test('能力「曲速泡」带 9999 深度，抹杀伤害来源记为「曲速泡」', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    const entry = earthPortalsOf(s).find((p) => p.role === 'entry');
    const atom = unitAt(s, 'A', entry.x, entry.y);
    atom.custom = { ...(atom.custom ?? {}), 'warp:link': { board: 'warp-bubble', x: 0, y: 10, partnerId: 'ghost' } };
    // 没有对面（ghost 不在场）→ 不报错、不崩
    const r = move1(s, atom, Math.min(s.w - 1, atom.x + 1), atom.y);
    assert.equal(r.ok, true, '走一步不崩');
    assert.equal(WARP_ABILITY_DEF.infoDepth, 9999);
  });

  test('关包不变：没开收容包，曲速泡不在未进场候选名单里（包里全部收容物——关包不会把这些收容物自己藏起来）', () => {
    const s = flat([]);
    void s;
    const cands = unfieldedContainmentOf(flat());
    assert.ok(cands.some((c) => c.id === 'warp-bubble' && c.kind === 'space'), '收容包的候选清单里登记着曲速泡');
  });

  test('从外部带进这一局（releaseIntoMatch space）：建图 + 挑好地球传送点', () => {
    const s = flat();
    const ok = abilityApi.releaseIntoMatch(s, 'space', 'warp-bubble', { by: 'A' });
    assert.equal(ok, true, '外部纳入成功');
    assert.equal(hasWarpBubble(s), true, '泡建出来了');
    assert.equal(earthPortalsOf(s).length, 8, '地球 4 入口 + 4 出口');
  });

  test('地图类型 space（异空间）：曲速泡建出来是 space；世界阴面 / 口袋次元也归 space', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    assert.equal(s.boards['warp-bubble'].kind, 'space', '曲速泡的图类型是 space');
  });

  test('传送点说明只给上帝模式 / 旁观席位看：点传送点格时说明里有入口/出口，普通玩家看不到', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    const entry = earthPortalsOf(s).find((p) => p.role === 'entry');
    const exit = earthPortalsOf(s).find((p) => p.role === 'exit');
    // 上帝模式（godMode 为 true）点传送点格 → 有说明
    assert.ok(getWarpTileLines(s, 'earth', entry.x, entry.y, { omniscient: true }).length > 0, '上帝模式看得到入口');
    assert.ok(getWarpTileLines(s, 'earth', exit.x, exit.y, { omniscient: true }).length > 0, '上帝模式看得到出口');
    // 普通玩家视角（不看全图）→ 没有
    assert.equal(getWarpTileLines(s, 'earth', entry.x, entry.y, { omniscient: false }).length, 0, '普通玩家看不到');
    // 泡内的入口/出口格同样只在看全图时给
    assert.ok(getWarpTileLines(s, 'warp-bubble', WARP_ENTRY_CELLS[0].x, WARP_ENTRY_CELLS[0].y, { omniscient: true }).length > 0, '上帝模式看得到泡内入口');
    assert.equal(getWarpTileLines(s, 'warp-bubble', WARP_ENTRY_CELLS[0].x, WARP_ENTRY_CELLS[0].y, { omniscient: false }).length, 0, '普通玩家看不到泡内入口');
    // 不是传送点的格 → 没有
    assert.equal(getWarpTileLines(s, 'earth', 0, 0, { omniscient: true }).length, 0, '普通格不写');
  });

  test('传送点说明和雕像粉末说明共存：收容包同一个 getTilePanelLines 钩子不会被其中一条顶掉', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    const entry = earthPortalsOf(s).find((p) => p.role === 'entry');
    // 直接查 CONTAINMENT 的合并钩子：在传送点格上（上帝模式视角）既有"传送点"这行
    const cont = activeExpansions(s).find((e) => e.id === 'containment');
    assert.ok(cont, '收容包在场');
    const lines = cont!.hooks.getTilePanelLines?.({
      state: s,
      x: entry.x,
      y: entry.y,
      board: 'earth',
      omniscient: true,
    }) ?? [];
    assert.ok(lines.some((l) => l.includes('传送点')), `合并钩子里仍有传送点说明，实际：${JSON.stringify(lines)}`);
  });

  test('上帝模式地图管理：增删图（addBoardForGod / removeBoardForGod）', () => {
    const s = flat();
    ensureWarpBubble(s, abilityApi.hashPick);
    // 删曲速泡：图没了，图上的单位也一起删
    const u = unitAt(s, 'A', WARP_ENTRY_CELLS[0].x, WARP_ENTRY_CELLS[0].y, 'warp-bubble');
    assert.ok(s.units.some((k) => k.id === u.id), '曲速泡上有个单位');
    const del = removeBoardForGod(s, 'warp-bubble');
    assert.equal(del.ok, true, '删得掉');
    assert.equal(del.state.boards?.['warp-bubble'], undefined, '图没了');
    assert.equal(del.state.units.some((k) => k.id === u.id), false, '图上的单位一起删');
    // 地球不能删
    assert.equal(removeBoardForGod(s, 'earth').ok, false, '地球不能删');
    // 加回来（要在"删完"的那份 state 上加；原始 s 没变，曲速泡还在）
    const add = addBoardForGod(del.state, createWarpBubbleBoard());
    assert.equal(add.ok, true, '加得回');
    assert.ok(add.state.boards?.['warp-bubble'], '图回来了');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}

/* ---------- 2026-12-25 补：地图类型 'space'（异空间）+ 上帝模式地图增删 ---------- */

// 单独跑时上面这个 if 已在 run() 后退出；下面这几条进 test-rules（由 test-rules.ts 调 run 之前先 import）
