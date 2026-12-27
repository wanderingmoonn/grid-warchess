/**
 * 肉鸽试玩版的无头冒烟测试。
 *
 * 不开浏览器，直接把"房间图生成 → 逐房推进 → 跨层 → 结局"这条链跑一遍，
 * 再用真实的 AI 打一场，确认战斗适配层造出来的局面能被规则层正常推演。
 *
 *   node --experimental-strip-types scripts/rogue-smoke.ts
 *
 * 它不属于 `npm test`（那套是本体自己的回归），也不改任何既有脚本。
 */
import { AI_MAX_STEPS, aiActionKey, aiNextAction } from '../src/core/ai.ts';
import { UNIT_TYPES } from '../src/core/config.ts';
import { DEFAULT_BUDGET } from '../src/core/ai-meta.ts';
import {
  afterRoom,
  applyDecision,
  applyEffect,
  unlockPack,
  armyCount,
  battleFor,
  bonusOf,
  choiceHint,
  decisionOptions,
  effectiveGold,
  bossFor,
  bossRewards,
  finishBattle,
  nextLayer,
  planLayer,
  restOptions,
  resolveWorld,
  rewardOptions,
  scaleGold,
  shopStock,
  specialRewards,
  startRun,
  themeFor,
  themeOf,
  enemyScale,
  highGainOf,
  isHeroUnit,
  rankOfExp,
  trialActive,
  STEPS_PER_LAYER,
} from '../src/roguelike/run.ts';
import { ALL_UNITS, CULTIVATORS, DECISIONS, DEFENSE_UNIT_DEFS, EVENTS, RELICS, eventById, pickEnemyTypes, unitName, WORLDS } from '../src/roguelike/data.ts';
import { isUtilityUnit, packsForUnit } from '../src/roguelike/packs.ts';
import { applyAction, attackableTargets, maxHpOf, sameTeam, utype } from '../src/core/rules.ts';
import { unitPower } from '../src/core/unit-value.ts';
import { realmAtkFor } from '../src/core/cultivation/stats.ts';
import { expForRank } from '../src/core/cultivation/progression.ts';
import { baseTypeOf, buildBattle, outcomeOf, resultOf, spawnWave, survivorsOf } from '../src/roguelike/battle.ts';
import { makeRng } from '../src/roguelike/rng.ts';
import {
  SAVE_KEY,
  SAVE_VERSION,
  clearSave,
  loadSave,
  sanitizeRun,
  saveRun,
  saveSummary,
} from '../src/roguelike/save.ts';
import type { StorageLike } from '../src/roguelike/save.ts';
import type { LayerId, RoomKind, RunState } from '../src/roguelike/types.ts';

const at = <T,>(list: readonly T[], i: number): T => list[i] as T;

let failures = 0;
function check(ok: boolean, label: string, extra = ''): void {
  if (ok) {
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${label} ${extra}`);
  }
}

// ---------------------------------------------------------------- 0. 扩展包接入
console.log('\n[0] 扩展包接入');
{
  const { EXPANSIONS } = await import('../src/core/expansions.ts');
  const { PACK_PLANS, defaultExtraPacks, ruleChoices, supportChoices, unavailablePacks } = await import('../src/roguelike/packs.ts');
  const missing = EXPANSIONS.filter((e) => !PACK_PLANS[e.id]).map((e) => e.id);
  check(missing.length === 0, '每个扩展都在 PACK_PLANS 里有定性', missing.join(', '));
  const noReason = Object.entries(PACK_PLANS)
    .filter(([, p]) => !p.reason)
    .map(([id]) => id);
  check(noReason.length === 0, '每条定性都写了理由（给玩家/接手的人看）', noReason.join(', '));
  check(defaultExtraPacks().length === 0, '开局所有可选包默认关闭（等道中事件解锁）');
  // +4 = 3 个剧情包 + 固定开启的信息化（support 但 choosable:false）
  check(ruleChoices().length + supportChoices().length + unavailablePacks().length + 4 === EXPANSIONS.length,
    '可选 / 不接 / 剧情三类加起来等于全量',
    `${ruleChoices().length}+${supportChoices().length}+${unavailablePacks().length}+4 vs ${EXPANSIONS.length}`);

  // 道中解锁扩展：事件选项写 { pack: id } 即可（事件本身还没做）
  const r = startRun(424242, 'frontier');
  check(r.packs.length === 0, '开局不预开任何可选扩展（默认全关）');
  const notes = applyEffect(r, { pack: 'trench' }, makeRng(9));
  check(r.packs.includes('trench'), '事件可以把「堑壕战」解锁进本局', r.packs.join(','));
  check(notes.some((n) => n.includes('解锁扩展')), '解锁会写进结算文案', notes.join(' / '));
  const b = battleFor(r, { kind: 'battle', title: '', sub: '' }, 9);
  check(b.expansions.includes('trench'), '解锁后下一场战斗会带上它', b.expansions.join(','));
  const dup = unlockPack(r, 'trench');
  check(dup.ok && dup.added.length === 0, '重复解锁不重复加，也不报错', dup.message);
  const naval = unlockPack(r, 'naval');
  check(!naval.ok, '系统包不能在道中解锁（会说明原因）', naval.message);
  const story = unlockPack(r, 'fantasy');
  check(!story.ok, '剧情兵种包不能在道中解锁', story.message);

  // 每一支史、每一层都必须能算出兵池（空池会在开局直接崩）
  for (const world of ['base', 'arms', 'fantasy', 'cultivation'] as const) {
    for (const layer of [1, 2, 3] as const) {
      const t = themeFor(world, layer, []);
      check(t.pool.length > 0 && t.poolHigh.length > 0, `${world} L${layer} 低/高代兵池非空`, `${t.pool.length}/${t.poolHigh.length}`);
    }
  }
}

// ---------------------------------------------------------------- 0b. 功能性单位与战利品多样性
console.log('\n[0b] 功能性单位不进常规池 / 战利品换着发');
{
  /*
   * 2026-11-28 用户反馈两件事：
   *   1. 时代军备 L3 把**扫雷兵**当本层兵发（敌人编成里也一排扫雷兵）；
   *   2. L2 反复发**长管炮**——不是运气，是抽奖函数取了唯一极值。
   */
  check(isUtilityUnit('mine-sweeper'), '扫雷兵被判成功能性单位');
  check(isUtilityUnit('combat-engineer'), '工兵被判成功能性单位');
  check(isUtilityUnit('minelayer-truck'), '布雷车被判成功能性单位');
  check(!isUtilityUnit('gp_lineinfantry'), '线列步兵是战列兵，不是工程兵');
  check(!isUtilityUnit('sword-cultivator'), '修士不吃"战力低于中位数"这条判据（强度在境界上）');

  const arms3 = themeFor('arms', 3, []);
  check(!arms3.pool.includes('mine-sweeper') && !arms3.poolHigh.includes('mine-sweeper'), '军械库 L3 的常规池里没有扫雷兵');
  check(arms3.utility.includes('mine-sweeper'), '扫雷兵退到「功能兵」池（商店还能买到）');
  const arms2 = themeFor('arms', 2, []);
  check(![...arms2.pool, ...arms2.poolHigh, ...arms2.prevPool].some((id) => isUtilityUnit(id)), '军械库 L2 三个常规池一个功能性单位都没有');

  /*
   * L3 入门兵：不能是工程兵，也不能是"原版最便宜的那个"。
   * 军械库给伞兵、奇想给恶魔（`WORLD_STARTERS`），修真末法之世才退回原版。
   */
  const starterRun = startRun(501, 'frontier');
  starterRun.world = 'arms';
  starterRun.layer = 2;
  const armsNotes = bossRewards(starterRun, makeRng(11));
  check(armsNotes.some((n) => n.includes('伞兵')), '军械库 L2 末送的下一层兵是伞兵（不是扫雷兵）', armsNotes.join(' / '));

  /*
   * 战利品多样性：同一层连打 12 场，发出来的兵种至少 4 种。
   * 上一版是"取唯一极值"，这个数字会是 1~2。
   */
  const lootRun = startRun(502, 'frontier');
  lootRun.world = 'arms';
  lootRun.layer = 2;
  const drops = new Set<string>();
  for (let i = 0; i < 12; i += 1) {
    lootRun.clock = i % STEPS_PER_LAYER;
    const first = rewardOptions(lootRun, 'battle', makeRng(900 + i * 17))[0];
    drops.add((first?.title ?? '').replace(/ ×\d+$/, ''));
  }
  check(drops.size >= 4, '同一层 12 场战利品至少有 4 种兵', `${drops.size} 种：${[...drops].join('、')}`);
  check(![...drops].some((n) => n === unitName('mine-sweeper')), '战利品从不发扫雷兵', [...drops].join('、'));
  check(lootRun.lastLoot.length > 0 && lootRun.lastLoot.length <= 3, '记着最近 3 个战利品兵种', lootRun.lastLoot.join(','));

  // 商店的「工程兵」位：多刷几次总能见到一个，且价格正常
  let sawSpecialist = false;
  for (let i = 0; i < 20 && !sawSpecialist; i += 1) {
    const shopRun = startRun(600 + i, 'frontier');
    shopRun.world = 'arms';
    shopRun.layer = 3;
    sawSpecialist = shopStock(shopRun, makeRng(i)).some((it) => it.sub.includes('功能兵'));
  }
  check(sawSpecialist, '商店会摆出「功能兵」（只能主动买，不进战利品）');
}

// ---------------------------------------------------------------- 1. 房间图
console.log('\n[1] 房间图生成（200 层）');
{
  const counts = new Map<RoomKind, number>();
  let bad = 0;
  for (let i = 0; i < 200; i += 1) {
    const layer = ((i % 3) + 1) as LayerId;
    const plan = planLayer(layer, makeRng(i * 7919 + layer));
    if (plan.steps.length !== STEPS_PER_LAYER) bad += 1;
    for (const doors of plan.steps) if (doors.length !== 2) bad += 1;
    const kinds = plan.steps.flat().map((r) => r.kind);
    if (kinds.length !== 20) bad += 1;
    if (plan.steps[0]?.some((d) => d.kind !== 'battle')) bad += 1;
    if (!kinds.includes('shop') || !kinds.includes('rest')) bad += 1;
    if (i === 0) for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  check(bad === 0, '每层 10 步 × 2 门、第 1 步必战、至少各有一个商店与营地', `异常 ${bad}`);
  const battle = (counts.get('battle') ?? 0);
  const elite = counts.get('elite') ?? 0;
  const siege = counts.get('siege') ?? 0;
  const special = counts.get('special') ?? 0;
  console.log(
    `    一层比例：战斗 ${battle} / 精英 ${elite} / 攻坚 ${siege} / 守城 ${special} / 事件 ${counts.get('event') ?? 0} / 商店 ${
      counts.get('shop') ?? 0
    } / 营地 ${counts.get('rest') ?? 0}`,
  );
  check(battle + elite + siege + special === 10, '战斗房共 10 个（6 普通 + 2 精英 + 1 攻坚 + 1 守城）');
  let specials = 0;
  for (let i = 0; i < 60; i += 1) {
    const plan = planLayer(((i % 3) + 1) as LayerId, makeRng(i * 31 + 5));
    specials += plan.steps.flat().filter((r) => r.kind === 'special').length;
    if (plan.steps.flat().filter((r) => r.kind === 'special').length !== 1) bad += 1;
  }
  check(specials === 60, '每层正好一场守城战', `实际 ${specials}/60`);
}

// ---------------------------------------------------------------- 2. 走完三层
console.log('\n[2] 流程推进（60 局，全部走完三层）');
{
  let ended = 0;
  let survived = 0;
  for (let i = 0; i < 60; i += 1) {
    const rng = makeRng(i * 104729 + 7);
    const run: RunState = startRun(i + 1, ['frontier', 'skirmish', 'horse'][i % 3] as string);
    let guard = 0;
    while (!run.over && guard < 200) {
      guard += 1;
      if (run.step >= STEPS_PER_LAYER) {
        // 层末 boss：用"惨胜"代替真打，只验证流程
        const { init } = bossFor(run, run.seed + guard);
        finishBattle(run, {
          win: true,
          survivors: run.army.map((a) => ({ ...a })),
          gold: init.playerGold + 100,
          turns: 20,
        });
        bossRewards(run, rng);
        if (run.layer >= 3) {
          run.over = { win: true, title: '常规结局 · 破钟', body: '' };
        } else {
          nextLayer(run, run.seed);
        }
        continue;
      }
      const doors = run.plan.steps[run.step] as RunState['plan']['steps'][number];
      const node = at(doors, rng.int(doors.length));
      if (node.kind === 'battle' || node.kind === 'elite' || node.kind === 'siege' || node.kind === 'special') {
        const init = battleFor(run, node, run.seed + guard);
        // 简化：赢，损失一个兵（兵被扣完就让流程自然结束）
        const survivors = run.army.map((a) => ({ ...a }));
        const first = survivors.find((a) => a.count > 0);
        if (first) first.count -= 1;
        finishBattle(run, {
          win: true,
          survivors: survivors.filter((a) => a.count > 0),
          gold: init.playerGold + 50,
          turns: 15,
        });
        if (armyCount(run.army) === 0) {
          run.over = { win: false, title: '全灭', body: '' };
          break;
        }
        if (node.kind === 'special') {
          specialRewards(run, node, rng);
        } else {
          const rewards = rewardOptions(run, node.kind, rng);
          applyEffect(run, at(rewards, 0).effect, rng);
        }
        afterRoom(run);
      } else if (node.kind === 'shop') {
        const stock = shopStock(run, rng);
        const affordable = stock.find((s) => s.price <= run.gold);
        if (affordable) {
          run.gold -= affordable.price;
          applyEffect(run, affordable.effect, rng);
        }
        afterRoom(run);
      } else if (node.kind === 'rest') {
        const opts = restOptions(run, rng);
        applyEffect(run, at(opts, rng.int(opts.length)).effect, rng);
        afterRoom(run);
      } else {
        afterRoom(run);
      }
    }
    if (run.over) {
      ended += 1;
      if (run.over.win) survived += 1;
    }
  }
  check(ended === 60, '60 局都在 200 步内到达结局');
  console.log(`    通关 ${survived} 局（用简化战斗，只验证流程不会卡死）`);
}

// ---------------------------------------------------------------- 3. 真打一场
console.log('\n[3] 真实对局：L1 遭遇战，双方 AI 打到分出胜负');
{
  const run = startRun(4242, 'frontier');
  const node = { kind: 'battle' as const, title: '遭遇战', sub: '冒烟测试' };
  const init = battleFor(run, node, 999);
  const s = buildBattle(init);
  check(s.units.filter((u) => u.owner === 'A').length > 0, '我军已布阵');
  check(s.units.filter((u) => u.owner === 'B').length > 0, '敌军已布阵');
  check(s.cities.length === 0, '遭遇战：双方都没有城', `实际 ${s.cities.length} 座`);
  check(s.w === 8, '遭遇战地图 8×8', `实际 ${s.w}`);
  const water = s.tiles.filter((t) => t.terrain === 'water' || t.terrain === 'deep' || t.terrain === 'mountain').length;
  const plain = s.tiles.filter((t) => t.terrain === 'plain').length;
  check(water === 0, '地图没有水/山（不用绕路）', `实际 ${water} 格`);
  check(plain / s.tiles.length > 0.7, '平原占七成以上', `实际 ${Math.round((plain / s.tiles.length) * 100)}%`);
  check(s.fog === true, '战斗恢复迷雾（2026-11-29 按反馈改回来）');
  check(s.players.A.gold === init.playerGold, '金币按 run 的值带进战斗');

  let state = s;
  const rejected = new Set<string>();
  let actions = 0;
  let guard = 0;
  const overLimit = (): boolean => Math.ceil(state.turn / 2) > init.roundLimit;
  while (!outcomeOf(state) && !overLimit() && guard < 4000) {
    guard += 1;
    const budget = { ...DEFAULT_BUDGET };
    const action = aiNextAction(state, budget, rejected);
    if (!action) {
      const end = applyAction(state, { type: 'END_TURN' });
      if (!end.ok) break;
      state = end.state;
      rejected.clear();
      continue;
    }
    const r = applyAction(state, action);
    if (!r.ok) {
      rejected.add(aiActionKey(action));
      if (rejected.size > AI_MAX_STEPS * 4) break;
      continue;
    }
    rejected.clear();
    state = r.state;
    actions += 1;
  }
  const outcome = outcomeOf(state);
  console.log(
    `    ${actions} 个动作、${Math.ceil(state.turn / 2)} 轮（上限 ${init.roundLimit}）后：${
      outcome ?? (overLimit() ? '超时判负' : '未分出胜负')
    }`,
  );
  check(outcome !== null || overLimit(), '对局在回合上限内结束（不会卡死）');
  check(typeof state.turn === 'number' && state.turn > 1, '回合在推进');
  const surv = survivorsOf(state);
  check(Array.isArray(surv), '幸存者能翻译回军队');
  const res = resultOf(state, outcome === 'win');
  check(res.gold >= 0, '结算里的金币是合法数值');
}

// ---------------------------------------------------------------- 4. 攻坚/层末的城数
console.log('\n[4] 关卡规格');
{
  const run = startRun(777, 'skirmish');
  const siege = buildBattle(battleFor(run, { kind: 'siege', title: '攻坚战', sub: '' }, 5));
  check(siege.cities.filter((c) => c.owner === 'B').length === 1, '攻坚战敌方 1 座城');
  check(siege.cities.filter((c) => c.owner === 'A').length === 0, '攻坚战玩家仍然没有城');
  const { init } = bossFor(run, 6);
  const boss = buildBattle(init);
  check(boss.cities.filter((c) => c.owner === 'B').length === 1, 'L1 层末：敌方 1 座城');
  check(boss.units.filter((u) => u.owner === 'B').length >= 3, '层末会战敌军有编成');
  const run3 = startRun(888, 'frontier');
  run3.layer = 3;
  run3.clock = 8;
  const boss3 = buildBattle(bossFor(run3, 9).init);
  check(boss3.cities.filter((c) => c.owner === 'B').length === 2, 'L3 钟楼：敌方 2 座城');
  /*
   * 2026-12-18 第 3.5 步：`isEliminated` 不再判「无城无兵=出局」——关卡/肉鸽走各自胜利目标。
   * 这里「我军兵打光 = 输」的胜负改验 `outcomeOf`（肉鸽自己的胜负函数：`people('A')===0 → lose`）。
   */
  const wipe = { ...boss, units: boss.units.filter((u) => u.owner !== 'A') };
  check(outcomeOf(wipe, undefined) === 'lose', '无城席位：兵打光＝输（肉鸽 outcomeOf）');
  check(outcomeOf(boss, undefined) !== 'lose', '还有兵时不算输');
}

// ---------------------------------------------------------------- 5. 阵型
console.log('\n[5] 阵型：射程越远越靠后，快兵在两翼');
{
  const run = startRun(31415, 'skirmish');
  const s = buildBattle(battleFor(run, { kind: 'battle', title: '遭遇战', sub: '' }, 2718));
  const line = (owner: 'A' | 'B') => {
    const us = s.units.filter((u) => u.owner === owner);
    const melee = us.filter((u) => (utype(s, u.type).range ?? 1) <= 1);
    const ranged = us.filter((u) => (utype(s, u.type).range ?? 1) >= 3);
    const avg = (l: typeof us): number => (l.length ? l.reduce((n, u) => n + u.y, 0) / l.length : NaN);
    return { melee: avg(melee), ranged: avg(ranged), meleeN: melee.length, rangedN: ranged.length };
  };
  const a = line('A');
  check(a.meleeN > 0 && a.rangedN > 0, '我军近战与远程都在场');
  check(a.ranged > a.melee, '我军远程站在近战后面', `近战 y=${a.melee.toFixed(1)} 远程 y=${a.ranged.toFixed(1)}`);

  const scout = s.units.find((u) => u.owner === 'A' && utype(s, u.type).id === 'scout');
  const militia = s.units.find((u) => u.owner === 'A' && utype(s, u.type).id === 'militia');
  if (scout && militia) {
    const cx = s.units.filter((u) => u.owner === 'A').reduce((n, u) => n + u.x, 0) / 7;
    check(
      Math.abs(scout.x - cx) >= Math.abs(militia.x - cx),
      '快兵（斥候 move 4）站得比民兵靠边',
      `斥候 ${scout.x} / 民兵 ${militia.x} / 中线 ${cx.toFixed(1)}`,
    );
  }
}

// ---------------------------------------------------------------- 6. 成长与奖励
console.log('\n[6] 成长与奖励');
{
  // 跨层不换装
  const run = startRun(4242, 'frontier');
  const before = run.army.map((a) => a.type).join(',');
  run.step = STEPS_PER_LAYER;
  nextLayer(run, run.seed);
  check(run.army.map((a) => a.type).join(',') === before, '跨层不自动换装（队伍原样带走）');

  // 开局三房用上一代兵池
  const run2 = startRun(515, 'frontier');
  run2.layer = 2;
  run2.clock = 0;
  const init2 = battleFor(run2, { kind: 'battle', title: '', sub: '' }, 6);
  const prev = new Set(['spearman', 'longbow', 'crossbow', 'knight']);
  check(
    init2.enemyTypes.every((t) => prev.has(t)),
    'L2 开局（钟 0）敌人全是上一代（e2）',
    init2.enemyTypes.join(','),
  );
  check(init2.era === 2, 'L2 开局（钟 0）敌人代次是 e2', String(init2.era));
  run2.clock = 4;
  const init2b = battleFor(run2, { kind: 'battle', title: '', sub: '' }, 6);
  /*
   * 2026-11-28：原来断言「钟 4 的编成里至少出现一个 e3 兵」，太依赖价格——
   * `pickEnemyTypes` 是按价格降序买最贵的：一旦上一代变便宜（长弓手 90→60）、
   * 本代最便宜的戟兵又降到骑士之下（100→90），整队会全是上一代。
   * 池子和代次都对，但断言会红。改成直接读 `init.era`——那才是「钟决定代次」。
   */
  check(init2b.era === 3, 'L2 中段（钟 4）敌人换成本代（e3）', String(init2b.era));

  // 普通战：钱 ≈ 1.15 个兵价
  const rng = makeRng(9);
  const run3 = startRun(99, 'frontier');
  const opts = rewardOptions(run3, 'battle', rng);
  const unitOpt = opts.find((o) => o.id === 'unit');
  const goldOpt = opts.find((o) => o.id === 'gold');
  check(!!unitOpt && !!goldOpt, '普通战奖励里有「兵」和「钱」两项');
  if (unitOpt && goldOpt) {
    check((unitOpt.effect.add?.count ?? 0) === 1, '普通战给 1 个兵');
    const gold = goldOpt.effect.gold ?? 0;
    check(gold > 25 && gold < 260, '普通战的钱在一个兵的价位上', `${gold} 金`);
  }

  // 精英：3 个兵 / 3 兵价的钱 / 1 兵 + 藏品
  const elite = rewardOptions(run3, 'elite', makeRng(11));
  check(elite.length === 3, '精英战给三个选项');
  check(elite.some((o) => (o.effect.add?.count ?? 0) === 3), '精英战有「三个兵」');
  check(elite.some((o) => (o.effect.add?.count ?? 0) === 1 && !!o.effect.relic), '精英战有「一兵 + 一藏品」');

  // 层末：1 藏 + 1 本层高级兵 + 1 下层初级兵 + 高级兵价钱
  const run4 = startRun(1234, 'frontier');
  const relicsBefore = run4.relics.length;
  const goldBefore = run4.gold;
  const armyBefore = armyCount(run4.army);
  const notes = bossRewards(run4, makeRng(21));
  check(run4.relics.length === relicsBefore + 1, '层末必给 1 件藏品');
  check(armyCount(run4.army) === armyBefore + 2, '层末给 2 个兵（本层高级 + 下层初级）');
  check(run4.gold > goldBefore, '层末给一笔钱');
  check(notes.some((n) => n.includes('下一层的兵')), '层末战利品里点明"下一层的兵"', notes.join(' / '));
}

// ---------------------------------------------------------------- 7. 第二层的四种世界
console.log('\n[7] 第二层的四种世界（正史 / 军备 / 奇想 / 修真）');
{
  const ids = ['base', 'arms', 'fantasy', 'cultivation'] as const;
  for (const id of ids) {
    const t = themeFor(id, 2);
    check(t.pool.length > 0 && t.poolHigh.length > 0, `「${WORLDS[id].name}」有低代与高代兵池`);
    check(t.name.includes('第二层'), `「${WORLDS[id].name}」有自己的层名`, t.name);
  }
  check(themeFor('fantasy', 2).expansions.includes('fantasy'), '奇想层要开 fantasy 扩展');
  check(themeFor('cultivation', 2).expansions.includes('cultivation'), '修真层要开 cultivation 扩展');

  // 选完路之后，第二层的名字与兵池都换了
  const run = startRun(31, 'frontier');
  run.step = STEPS_PER_LAYER;
  run.world = 'fantasy';
  nextLayer(run, run.seed);
  check(run.layer === 2 && themeOf(run).name.includes('异境'), '选奇想后第二层变成「异境」', themeOf(run).name);

  const init = battleFor(run, { kind: 'battle', title: '', sub: '' }, 77);
  check(init.expansions.includes('fantasy'), '第二层战斗里带着 fantasy 扩展');
  const s = buildBattle(init);
  const known = new Set(Object.keys(s.unitTypes));
  const missing = themeFor('fantasy', 2).pool.filter((t) => !known.has(t));
  check(missing.length === 0, '奇想的兵都能进本局兵种表', missing.join(','));

  // 修真：修士按境界加攻血（demo 用固定加成代替修炼循环）
  const r2 = startRun(32, 'frontier');
  r2.layer = 2;
  r2.clock = 6;
  r2.world = 'cultivation';
  const init2 = battleFor(r2, { kind: 'battle', title: '', sub: '' }, 78);
  // 固定一个修士上场，专门看境界加成（随机编成不一定抽到人）
  init2.enemyTypes = ['qi-cultivator'];
  const s2 = buildBattle(init2);
  // 修士现在会套"境界变体"（rg:qi-cultivator@…），按基础 id 找
  const qi = s2.units.find((u) => baseTypeOf(u.type) === 'qi-cultivator');
  if (qi) {
    /*
     * 境界不再写进"变体兵种"：DLC 的 `stats.ts` 在伤害结算时按 rank 现算
     * 攻/甲/射/移，生命走 `maxHpOf`（基础 + `maxHpBonus`）。所以断言要查
     * **实际生效值**，不是 `utype().atk`——那个只是兵种基础。
     */
    const def = utype(s2, qi.type);
    check(realmAtkFor(qi) > 0, '修真修士吃到境界加成（攻击）', `境界+${realmAtkFor(qi)}`);
    check(maxHpOf(s2, qi) > def.maxHp, '修真修士的血也涨了', `${def.maxHp} → ${maxHpOf(s2, qi)}`);
  } else {
    check(false, '修真层派出了修士', '场上没有 qi-cultivator');
  }

  /*
   * 回归：修真线只有修士吃境界。
   *
   * 2026-11-28 用户报"进了修真线以后所有部队开局都掉一截血"。根因是玩家侧
   * 的境界循环漏了身份判断：`init.rank > 0` 时连戈兵也被灌了修为、拿到
   * `maxHpBonus`；随后套加成变体又把 `hp` 按兵种基础血写回去。这里同时守住
   * 两件事：非修士不带境界、所有单位开局满血（`wounds` 传空）。
   */
  const r4 = startRun(34, 'frontier');
  r4.layer = 2;
  r4.clock = 6;
  r4.world = 'cultivation';
  r4.army = [
    { type: 'sword-cultivator', count: 2 },
    { type: 'ge', count: 2 },
  ];
  const init4 = battleFor(r4, { kind: 'battle', title: '', sub: '' }, 79);
  init4.wounds = {};
  const s4 = buildBattle(init4);
  const mine4 = s4.units.filter((u) => u.owner === 'A');
  const ge4 = mine4.find((u) => baseTypeOf(u.type) === 'ge');
  check(!!ge4 && (ge4.maxHpBonus ?? 0) === 0, '修真线里非修士不吃境界（不带 maxHpBonus）', String(ge4?.maxHpBonus ?? 'n/a'));
  check(mine4.every((u) => u.hp === maxHpOf(s4, u)), '修真线开局所有部队满血（没带伤时）',
    mine4.map((u) => `${baseTypeOf(u.type)}:${u.hp}/${maxHpOf(s4, u)}`).join(', '));

  // 层末战利品里的"下一层兵"要跟着世界走
  const r3 = startRun(33, 'frontier');
  r3.world = 'cultivation';
  const notes3 = bossRewards(r3, makeRng(5));
  check(notes3.some((n) => n.includes('炼气士')), '选修真后，第一层末给的是修真的兵', notes3.join(' / '));

  // 第三层的溢出与末法之世
  check(themeFor('fantasy', 3).pool.includes('archmage'), '奇想的 e5 兵溢到第三层');
  /*
   * L3 奇想不再出 e6 英雄（邪龙王/圣剑勇者）：它们是 L4 规格，
   * 而奇想没有修真那种己方成长，玩家在 L3 撞上必死。
   */
  check(!themeFor('fantasy', 3).poolHigh.includes('evil-dragon-king'), 'L3 奇想高代池不再有邪龙王');
  check(!themeFor('fantasy', 3).pool.includes('sword-saint'), 'L3 奇想低代池不再有圣剑勇者');
  const fStarter = startRun(35, 'frontier');
  fStarter.world = 'fantasy';
  fStarter.layer = 2;
  const fNotes = bossRewards(fStarter, makeRng(5));
  check(fNotes.some((n) => n.includes('恶魔')), '奇想 L2 末送的下一层兵是奇想自己的兵（恶魔）', fNotes.join(' / '));
  check(themeFor('cultivation', 3).subtitle.includes('末法'), '修真没有 e5 兵，第三层是「末法之世」');
}

// ---------------------------------------------------------------- 8. 精英 / 层末 / 守城的场地
console.log('\n[8] 精英战有塔、层末有城有塔、守城战有城守得住');
{
  const run = startRun(2024, 'frontier');
  const elite = buildBattle(battleFor(run, { kind: 'elite', title: '精英战', sub: '' }, 3));
  const eliteTowers = elite.units.filter((u) => u.owner === 'B' && elite.unitTypes[u.type]?.category === 'building');
  check(elite.cities.length === 0, '精英战：双方都没有城', `实际 ${elite.cities.length} 座`);
  check(eliteTowers.length >= 1, '精英战：敌军有一座防御塔', `实际 ${eliteTowers.length} 处工事`);

  const siege = buildBattle(battleFor(run, { kind: 'siege', title: '攻坚战', sub: '' }, 4));
  check(siege.cities.filter((c) => c.owner === 'B').length === 1, '攻坚：敌方 1 座城');
  check(
    siege.units.filter((u) => u.owner === 'B' && siege.unitTypes[u.type]?.category === 'building').length >= 1,
    '攻坚：城边有工事',
  );

  const { init: bossInit } = bossFor(run, 5);
  const boss = buildBattle(bossInit);
  const bossWorks = boss.units.filter((u) => u.owner === 'B' && boss.unitTypes[u.type]?.category === 'building');
  check(boss.cities.filter((c) => c.owner === 'B').length >= 1, '层末：有城');
  check(bossWorks.length >= 1, '层末：城边有工事（不是光一座城挨打）', `实际 ${bossWorks.length}`);

  const spInit = battleFor(run, { kind: 'special', title: '守城战', sub: '', special: { faction: 0, name: '守墙人', unit: 'knight' } }, 6);
  const sp = buildBattle(spInit);
  check(sp.cities.filter((c) => c.owner === 'B').length === 1, '守城战：城在友军 B 手里');
  const allyCity = sp.cities.find((c) => c.owner === 'B');
  check(!!allyCity && allyCity.maxHp > 45, '守城战：友军的城被加固过', `maxHp=${allyCity?.maxHp}`);
  check(
    sp.units.filter((u) => u.owner === 'B' && sp.unitTypes[u.type]?.category === 'building').length >= 1,
    '守城战：友军城边有工事',
  );
  check(spInit.holdRounds > 0 && spInit.waves.length >= 3, '守城战：有回合目标与至少三波援军');
  check(spInit.holdRounds === 6 + run.layer, '守城轮数按层给（L1 七轮）', String(spInit.holdRounds));
  check(spInit.enemyDoctrine === 'rush', '守城战的敌人是来攻城的（rush）');

  // 波次真的能上场（第三席 C = 攻方）
  const before = sp.units.filter((u) => u.owner === 'C').length;
  const wave = spawnWave(sp, spInit.waves[0]!.types, 77, 'C');
  check(wave.length > 0 && sp.units.filter((u) => u.owner === 'C').length > before, '波次能把新兵摆到场上');
  check(wave.every((u) => u.y <= 3), '波次从地图上沿进场', wave.map((u) => `${u.x},${u.y}`).join(' '));

  /*
   * 守满 N 轮：把回合拨到"第 N 轮结束"，再让双方各走一次。
   * 判的是"已经打完的轮数"（floor(turn/2)），所以拨到 2N-1 起手正好。
   */
  // 三席：一轮 = 三次行动。拨到"第 N 轮最后一次行动"之前，走完就满 N 轮
  sp.turn = spInit.holdRounds * 3 - 1;
  sp.current = 'A';
  const e1 = applyAction(sp, { type: 'END_TURN' });
  check(
    e1.ok && outcomeOf(e1.state, spInit) === 'win',
    '守到 N 轮之后判玩家赢',
    `turn=${e1.ok ? e1.state.turn : '-'} outcome=${e1.ok ? outcomeOf(e1.state, spInit) : '-'}`,
  );

  // 城被砸平：哪怕人还在，也算没守住
  const razed = buildBattle(spInit);
  const ownCity = razed.cities.find((c) => c.owner === 'B');
  if (ownCity) ownCity.ruined = true;
  check(outcomeOf(razed, spInit) === 'lose', '城被砸平就算输（哪怕人还在）');
}

// ---------------------------------------------------------------- 9. 事件与决议不同质
console.log('\n[9] 事件池 / 休整 / 临战决议各管一摊');
{
  check(EVENTS.length >= 15, '事件池至少 15 条', `实际 ${EVENTS.length}`);
  const buffEvents = EVENTS.filter((e) => e.choices.some((c) => c.effect.nextAtk || c.effect.nextArmor || c.effect.nextHp));
  check(buffEvents.length === 0, '事件里不再有"下一战 +攻/+甲/+血"（那是决议的活）', buffEvents.map((e) => e.title).join(','));
  const risky = EVENTS.filter((e) => e.choices.some((c) => c.effect.risk));
  const removers = EVENTS.filter((e) => e.choices.some((c) => c.effect.remove));
  const promoters = EVENTS.filter((e) => e.choices.some((c) => c.effect.promote));
  check(risky.length >= 4, '有"赌一把"的事件', `实际 ${risky.length}`);
  check(removers.length >= 4, '有要拿兵去换的事件', `实际 ${removers.length}`);
  check(promoters.length >= 2, '有"整编"的事件', `实际 ${promoters.length}`);
  const choiceCounts = new Set(EVENTS.map((e) => e.choices.length));
  check(choiceCounts.size >= 2, '事件选项数量不都是一个模子', [...choiceCounts].join('/'));

  check(DECISIONS.length >= 6, '临战决议至少 6 个', `实际 ${DECISIONS.length}`);
  check(
    DECISIONS.every(
      (d) => d.atk || d.hp || d.armor || d.move || d.enemyCut || d.cityDamage || d.defenseDamage || d.enemyHp || d.tempUnits,
    ),
    '决议全是这一场的战术修正（没有金币/兵/藏品的收益）',
  );
  // 2026-11-29：夜袭/强攻/迂回/掘壕的代价被删掉了，改成"每一条都有明确收益"
  check(
    DECISIONS.every((d) => (d.atk ?? 0) || (d.hp ?? 0) || (d.armor ?? 0) || (d.move ?? 0) || (d.enemyCut ?? 0) || (d.cityDamage ?? 0) || (d.enemyHp ?? 0) || (d.tempUnits ?? 0)),
    '每条决议都有至少一项收益',
  );

  const rest = restOptions(startRun(11, 'frontier'), makeRng(12));
  check(
    rest.every((r) => !r.effect.nextAtk && !r.effect.nextArmor && !r.effect.nextHp),
    '休整只管人/钱/编制，不再和决议抢战斗加成',
    rest.map((r) => r.title).join(','),
  );

  // 效果本身能用：整编 / 减兵 / 赌博
  const r2 = startRun(13, 'frontier');
  const lowType = r2.army[0]!.type;
  const beforeGold = r2.gold;
  const notes = applyEffect(r2, { promote: 1 }, makeRng(1));
  check(notes.some((n) => n.includes('整编')), '整编有效果', notes.join('/'));
  const r3 = startRun(14, 'frontier');
  const n0 = armyCount(r3.army);
  applyEffect(r3, { remove: { type: 'layer-low', count: 1 } }, makeRng(1));
  check(armyCount(r3.army) < n0, '减兵有效果');
  const r4 = startRun(15, 'frontier');
  const g0 = r4.gold;
  const riskNotes = applyEffect(r4, { gold: -50, risk: { chance: 1, win: { gold: 200 }, winText: '赢', loseText: '输' } }, makeRng(2));
  check(r4.gold === g0 + 150 && riskNotes.includes('赢'), '赌博：先扣钱，再按概率结算', `${g0}→${r4.gold}`);
  void lowType;
  void beforeGold;
}

// ---------------------------------------------------------------- 10. 守城报酬 / 编成人数
console.log('\n[10] 守城报酬与编成人数');
{
  const run = startRun(16, 'frontier');
  const node = { kind: 'special' as const, title: '守城战', sub: '', special: { faction: 1, name: '持秤者', unit: 'knight' } };
  const relics = run.relics.length;
  const army = armyCount(run.army);
  const notes = specialRewards(run, node, makeRng(3));
  check(run.relics.length === relics + 1, '守城成功给 1 件藏品');
  check(armyCount(run.army) === army + 1, '守城成功给东家的兵');
  check(notes.some((n) => n.includes('持秤者')), '报酬里点明是谁给的', notes.join(' / '));

  // 人数：说几个人就上几个人（钱够的前提下）
  const pool = ['militia', 'archer', 'scout', 'ge'];
  const cost = (id: string): number => ({ militia: 25, archer: 40, scout: 45, ge: 35 } as Record<string, number>)[id] ?? 0;
  const want = 4;
  const budget = 4 * 32;
  const picked = pickEnemyTypes(pool, budget, cost, want);
  check(picked.length === want, '编成按人头给足（不再"算 4 个来 3 个"）', picked.join(','));
  check(new Set(picked).size >= 2, '编成不会连着四个一样的', picked.join(','));
}

// ---------------------------------------------------------------- 11. 工事 / 英雄 / 价格
console.log('\n[11] 工事、英雄与按层价格（2026-11-25 修）');
{
  /*
   * 工事**不能动**：以前"骑军 +1 移动 / 急行靴 +1 移动"会套到土墙和塔上，
   * 建筑在本体里是 move 0，到了肉鸽却能走一格。
   */
  const run = startRun(21, 'horse');
  run.layer = 2;
  run.world = 'fantasy';
  run.army = [{ type: 'berserker', count: 3 }];
  const node = { kind: 'special' as const, title: '守城战', sub: '', special: { faction: 0, name: '守墙人', unit: 'berserker' } };
  const s = buildBattle(battleFor(run, node, 3011));
  const buildings = s.units.filter((u) => s.unitTypes[u.type]?.category === 'building');
  check(buildings.length > 0, '守城战有工事');
  check(
    buildings.every((u) => utype(s, u.type).move === 0),
    '工事移动力为 0（不吃方略/藏品的 +移动）',
    buildings.map((u) => `${utype(s, u.type).name}:${utype(s, u.type).move}`).join(','),
  );
  check(
    buildings.every((u) => !utype(s, u.type).produce),
    '工事不是产兵建筑（不再拿军营当墙）',
    buildings.map((u) => utype(s, u.type).name).join(','),
  );
  const allWallsOk = Object.values(DEFENSE_UNIT_DEFS).every(
    (d) => d.category === 'building' && d.move === 0 && (d as unknown as { produce?: boolean }).produce !== true,
  );
  check(allWallsOk, '关卡自带的工事兵种都是不可移动、不产兵的建筑');

  /*
   * 波次 + 召唤：**id 不能重复**。
   *
   * 上一次的"国王闪现到哥布林营地旁边然后消失"就是两个 u10：波次按
   * "当前最大 id + 1"发号，没推进 `nextUnitSeq`，下一回合战营召唤的小兵
   * 又拿到同一个号，渲染层按 id 认节点，两张牌共用一个 DOM。
   */
  const waveRun = startRun(22, 'frontier');
  waveRun.layer = 2;
  waveRun.world = 'fantasy';
  waveRun.army = [{ type: 'berserker', count: 3 }];
  const ws = buildBattle(battleFor(waveRun, node, 4012));
  spawnWave(ws, ['elf-archer', 'elf-archer'], 1);
  let wsState = ws;
  const e1 = applyAction(wsState, { type: 'END_TURN' });
  if (e1.ok) wsState = e1.state;
  const e2 = applyAction(wsState, { type: 'END_TURN' });
  if (e2.ok) wsState = e2.state;
  const ids = wsState.units.map((u) => u.id);
  check(new Set(ids).size === ids.length, '波次与召唤之后没有重复的单位 id', `${ids.length} 个单位`);

  /*
   * 英雄：**同种只能一只，不同种可以共存**（2026-11-30 用户纠正口径）；
   * 解锁费算进自身费用。
   */
  const heroRun = startRun(23, 'frontier');
  heroRun.layer = 3;
  heroRun.world = 'fantasy';
  heroRun.army = [{ type: 'berserker', count: 2 }];
  applyEffect(heroRun, { add: { type: 'elf-queen', count: 1 } }, makeRng(1));
  applyEffect(heroRun, { add: { type: 'archmage', count: 1 } }, makeRng(1));
  const heroes = heroRun.army.filter((a) => a.type === 'elf-queen' || a.type === 'archmage');
  check(heroes.length === 2, '不同种英雄可以共存（精灵女王 + 至尊法师）', JSON.stringify(heroes));
  applyEffect(heroRun, { add: { type: 'elf-queen', count: 1 } }, makeRng(1));
  const queen = heroRun.army.find((a) => a.type === 'elf-queen');
  check((queen?.count ?? 0) === 1, '同种英雄第二次发不出来（不会叠成两只）', JSON.stringify(queen));

  const bossHeroRun = startRun(24, 'frontier');
  bossHeroRun.layer = 2;
  bossHeroRun.world = 'fantasy';
  bossHeroRun.army = [{ type: 'berserker', count: 6 }];
  const bossInit = bossFor(bossHeroRun, 77).init;
  // 只数**数据里标了 `hero: true`** 的：国王（royal-king）在本体里不是 hero 标记，
  // 它可以被重复招募；这条断言只钉引擎定义下的"英雄唯一"。
  const bossHeroes = bossInit.enemyTypes.filter((t) => ['holy-knight-lord', 'elf-queen', 'archmage'].includes(t));
  check(bossHeroes.length <= 1, '敌方编成最多一个英雄', bossHeroes.join(','));

  const stock = shopStock(bossHeroRun, makeRng(2));
  const heroItem = stock.find((it) => it.effect.add && ['holy-knight-lord', 'royal-king'].includes(it.effect.add.type));
  check(!heroItem || heroItem.price > (heroItem.effect.add ? 470 : 0), '英雄的标价含解锁费', heroItem ? `${heroItem.title} ${heroItem.price}` : '本批没上架');

  /*
   * 「用钱换藏品」也要有上限（2026-11-29）。
   *
   * 以前只给"换兵"夹上限，藏品价格不随层涨、选项的钱却按 ×9 涨：
   * 商队"−120 金得一件藏品"到第三层是 −1080，而藏品本身只值 160~345。
   * 现在按"0.9 × 藏品基准价"封顶（全量藏品均价 205 → 180）。
   */
  const relicDeal = { gold: -120, relic: 'random' };
  const l1r = startRun(71, 'frontier');
  const l3r = startRun(72, 'frontier');
  l3r.layer = 3;
  check(effectiveGold(relicDeal, l1r) === -120, '第一层：换藏品照原价扣（未触顶）', String(effectiveGold(relicDeal, l1r)));
  const relicAvg = RELICS.reduce((n, r) => n + (r.price ?? 200), 0) / RELICS.length;
  const relicCap = Math.round((relicAvg * 0.9) / 10) * 10;
  check(effectiveGold(relicDeal, l3r) === -relicCap, '第三层：换藏品被 0.9×藏品均价封顶', `${effectiveGold(relicDeal, l3r)} vs -${relicCap}`);
  check(effectiveGold(relicDeal, l3r) > -1080, '不再出现"花 1080 买一件 218 的藏品"');

  // 提示文案里的钱必须是实际扣的（含赌博的赢面）
  const gambleEvent = EVENTS.find((e) => e.id === 'gamble');
  const bigBet = gambleEvent?.choices[0];
  check(!!bigBet, '赌局还在');
  if (bigBet) {
    const hint1 = choiceHint(bigBet, l1r);
    const hint3 = choiceHint(bigBet, l3r);
    check(hint1.includes('−100 金') && hint1.includes('+320 金'), '第一层赌局提示保持原样', hint1);
    check(hint3.includes('−900 金') && hint3.includes('+2880 金'), '第三层赌局提示按层换算（−900 / +2880）', hint3);
  }

  /*
   * 决议「买通」的花费走 1:2:4 而不是钱的水位 1:4:9。
   * 它买的是"敌人少 2 个兵"，这件事不随层涨价。
   */
  for (const [layer, cost] of [[1, 120], [2, 240], [3, 480]] as const) {
    const r = startRun(80 + layer, 'frontier');
    r.layer = layer;
    let hit: { cost?: number } | undefined;
    for (let i = 0; i < 12 && !hit; i += 1) {
      hit = decisionOptions(r, makeRng(i)).find((o) => o.id === 'bribe');
    }
    check(hit?.cost === cost, `买通第${layer}层花 ${cost} 金`, String(hit?.cost));
  }

  /*
   * 价格水位：第一层的 30 金，到第三层应该是 270 金（×9），而不是还是 30。
   */
  const p1 = startRun(25, 'frontier');
  const p3 = startRun(26, 'frontier');
  p3.layer = 3;
  check(scaleGold(-30, p1) === -30 && scaleGold(-30, p3) === -270, '花销按层换算（L1 −30 / L3 −270）');
  const g3 = p3.gold;
  applyEffect(p3, { gold: -30 }, makeRng(1), { scaleGold: true });
  check(p3.gold === Math.max(0, g3 - 270), '事件扣钱走的是换算后的数', `${g3}→${p3.gold}`);
  /*
   * 藏品价格不随层涨：L3 一件 200 的藏品也不该变成 800+。
   * 玩家带着上一层的钱进下一层，藏品如果按兵价水位乘 9，商店的藏品栏就废了。
   */
  const relicL3 = shopStock(p3, makeRng(77)).filter((it) => it.group === 'relic');
  check(relicL3.length > 0 && relicL3.every((it) => it.price < 620), 'L3 藏品价格不按层翻倍（最高 575 = 500×1.15）', relicL3.map((it) => `${it.title}:${it.price}`).join(','));

  /*
   * 「下一战 +攻/+甲/+血」现在是**比例**（2026-11-29）：0.1 = +10%，
   * 而且**不按层放大**——比例在任何一层都是同一个强度。
   */
  const buff1 = startRun(26, 'frontier');
  const buff3 = startRun(27, 'frontier');
  buff3.layer = 3;
  for (const r of [buff1, buff3]) applyEffect(r, { nextAtk: 0.1, nextArmor: 0.1, nextHp: 0.2 }, makeRng(1));
  check(buff1.buffs.atk === 0.1 && buff1.buffs.armor === 0.1 && buff1.buffs.hp === 0.2, '下一战加成按比例记（10% / 10% / 20%）', `${buff1.buffs.atk}/${buff1.buffs.armor}/${buff1.buffs.hp}`);
  check(buff3.buffs.atk === 0.1 && buff3.buffs.hp === 0.2, '比例不按层放大（L3 还是 10% / 20%）', `${buff3.buffs.atk}/${buff3.buffs.hp}`);

  // 临战决议：攻/甲/血也是比例，移动仍是 0/1 的节奏值
  const dec1 = startRun(28, 'frontier');
  const dec3 = startRun(29, 'frontier');
  dec3.layer = 3;
  for (const r of [dec1, dec3]) applyDecision(r, { id: 't', label: 't', hint: '', atk: 0.2, armor: -0.1, hp: 0.2, move: -1 });
  check(dec1.buffs.atk === 0.2 && dec3.buffs.atk === 0.2, '决议攻击是比例且不随层变（20%）', `${dec1.buffs.atk}/${dec3.buffs.atk}`);
  check(dec1.buffs.armor === -0.1 && dec3.buffs.armor === -0.1, '决议护甲惩罚也是比例', `${dec1.buffs.armor}/${dec3.buffs.armor}`);
  check(dec1.buffs.hp === 0.2 && dec3.buffs.hp === 0.2, '决议生命是比例（20%）', `${dec1.buffs.hp}/${dec3.buffs.hp}`);
  check(dec1.buffs.move === -1 && dec3.buffs.move === -1, '移动不参与放大（它是节奏收益）', `${dec1.buffs.move}/${dec3.buffs.move}`);


  /*
   * 四种世界 × 三层：守城战的工事都必须是"真墙 / 真塔"。
   *
   * 这条是给第 2 条兜底的：只要哪个世界又拿军营当墙（`produce: true`），
   * 这里就会红，不用等人玩到那一层才发现"给我一座产兵建筑我又不能产兵"。
   */
  let workBad = '';
  for (const w of ['base', 'arms', 'fantasy', 'cultivation'] as const) {
    for (const layer of [1, 2, 3] as const) {
      const rr = startRun(31 + layer, 'frontier');
      rr.layer = layer;
      rr.world = w;
      rr.army = [{ type: 'ge', count: 3 }];
      const st = buildBattle(battleFor(rr, node, 700 + layer));
      for (const u of st.units.filter((x) => st.unitTypes[x.type]?.category === 'building')) {
        const d = st.unitTypes[u.type] as { name: string; move: number; produce?: unknown };
        if (d.move !== 0 || d.produce) workBad += `${w}L${layer}:${d.name};`;
      }
    }
  }
  check(workBad === '', '四种世界各层的工事都 move 0、不产兵', workBad);

  /*
   * 两座城：工事与兵都要分开，不能一座满一座空。
   */
  const twoRun = startRun(27, 'frontier');
  twoRun.layer = 3;
  twoRun.army = [{ type: 'hmg', count: 4 }, { type: 'tank', count: 3 }];
  const twoInit = bossFor(twoRun, 991).init;
  check(twoInit.enemyCityCount === 2, 'L3 层末有两座城');
  const twoState = buildBattle(twoInit);
  const enemyCities = twoState.cities.filter((c) => c.owner === 'B');
  const structs = twoState.units.filter((u) => u.owner === 'B' && twoState.unitTypes[u.type]?.category === 'building');
  const combat = twoState.units.filter((u) => u.owner === 'B' && twoState.unitTypes[u.type]?.category === 'combat');
  /*
   * 工事在城**正前方几格**（2026-11-28 改成推到半场），所以"属于这座城"看的是
   * 横向近不近，不再是"贴着城"。
   */
  const nearOf = (list: typeof structs, c: (typeof enemyCities)[number]): number =>
    list.filter((u) => Math.abs(u.x - c.x) <= 3 && u.y > c.y).length;
  check(structs.length >= 4, 'L3 层末至少四件工事', `${structs.length} 件`);
  check(enemyCities.every((c) => nearOf(structs, c) >= 1), '两座城都有工事', enemyCities.map((c) => nearOf(structs, c)).join('/'));
  /*
   * 工事要站到半路上，不能贴着城——贴城的话两支军队在中线打完，塔一次都没开火。
   * 这里量两件事：塔离城 ≥3 格；墙比塔更靠前（先撞墙，再打塔）。
   */
  const towers = structs.filter((u) => !/wall|palisade|earthwork|formation/.test(u.type));
  const walls = structs.filter((u) => /wall|palisade|earthwork|formation/.test(u.type));
  const gap = towers.map((u) => u.y - Math.min(...enemyCities.map((c) => c.y)));
  check(towers.length > 0 && gap.every((g) => g >= 3), '塔摆在城前 ≥3 格（不再贴着城）', gap.join('/'));
  check(
    walls.length === 0 || Math.max(...walls.map((u) => u.y)) > Math.min(...towers.map((u) => u.y)),
    '墙比塔更靠前：攻方先撞墙', 
    `墙${walls.map((u) => u.y).join(',')} 塔${towers.map((u) => u.y).join(',')}`,
  );
  check(enemyCities.every((c) => nearOf(combat, c) >= 1), '两座城都有守军', enemyCities.map((c) => nearOf(combat, c)).join('/'));

  /*
   * 守城战的 AI：无城的一方必须往前压（引擎的 `level.ai.pressure`）。
   */
  const lvl = twoState.config.level;
  const specRun = startRun(28, 'frontier');
  specRun.layer = 2;
  specRun.world = 'fantasy';
  const specState = buildBattle(battleFor(specRun, node, 5013));
  const pressure = specState.config.level?.ai?.pressure ?? 0;
  check(pressure > 0, '守城战的攻方带"僵局压力"（不会聚在出兵点不动）', `pressure=${pressure}`);
  void lvl;
}

// ---------------------------------------------------------------- 12. 藏品与成本曲线
console.log('\n[12] 藏品按层成长、医官额度、移动加成只给慢兵');
{
  // 用骑军测：它的被动是 +1 移动，不会污染护甲的读数
  const withRelics = (layer: LayerId): ReturnType<typeof startRun> => {
    const r = startRun(41, 'horse');
    r.layer = layer;
    r.relics = ['forge', 'armorplate', 'rampart', 'boots'];
    return r;
  };
  const b1 = bonusOf(withRelics(1));
  const b3 = bonusOf(withRelics(3));
  // 2026-11-29：攻/甲/血改成比例，三层同一个数（+10% / +10% / +10%）
  check(Math.abs(b1.atk - 0.1) < 1e-9 && Math.abs(b3.atk - 0.1) < 1e-9, '铁匠铺是 +10% 攻击，不随层', `${b1.atk}/${b3.atk}`);
  check(Math.abs(b1.armor - 0.1) < 1e-9 && Math.abs(b3.armor - 0.1) < 1e-9, '铁甲是 +10% 护甲，不随层', `${b1.armor}/${b3.armor}`);
  check(Math.abs(b1.hp - 0.1) < 1e-9 && Math.abs(b3.hp - 0.1) < 1e-9, '壁垒图是 +10% 生命，不随层', `${b1.hp}/${b3.hp}`);
  check(b1.moveSlow === 1 && b3.moveSlow === 1, '急行靴的移动不随层涨（它靠的是节奏）', `${b1.moveSlow}/${b3.moveSlow}`);
  check(b1.move === 1 && b3.move === 1, '方略的 +移动仍是全军生效', `${b1.move}/${b3.move}`);

  // 文案要和实际值一致
  const { relicDesc } = await import('../src/roguelike/run.ts');
  check(relicDesc('forge', 3).includes('+10%'), '铁匠铺文案是 +10%（三层一致）', relicDesc('forge', 3));
  check(relicDesc('rampart', 2).includes('+10%'), '壁垒图文案是 +10%', relicDesc('rampart', 2));

  /*
   * 医官（2026-11-29 改）：不再"每层救 2 人"，而是**战后把伤回满**。
   * 所以断言换成：带着伤打完一场，wounds 被清空。
   */
  const medic = startRun(42, 'frontier');
  medic.relics = ['medic'];
  medic.wounds = { ge: 0.6, archer: 0.4 };
  medic.army = [{ type: 'ge', count: 6 }];
  const dead = { win: true, survivors: [{ type: 'ge', count: 3 }], gold: 100, turns: 10, wounds: { ge: 0.6 } };
  const notes1 = finishBattle(medic, dead);
  check(notes1.some((t) => t.includes('随军医官')) && Object.keys(medic.wounds).length === 0, '随军医官战后把伤回满', `${notes1.join('/')} wounds=${JSON.stringify(medic.wounds)}`);
  // 医官不再有"额度"：它是"战后伤全回"，换层本来就会清伤（`nextLayer` 里 wounds = {}）
  medic.army = [{ type: 'ge', count: 3 }];
  nextLayer(medic, 1);
  check(Object.keys(medic.wounds).length === 0, '换层之后伤也是空的（医官没有额度可重置）');

  // 移动加成只给基础移速 ≤3 的兵（骑兵 4/5 不吃）
  // 用边军（无移动被动）+ 急行靴：只看"慢兵是否 +1、骑兵是否不吃"
  const mv = startRun(43, 'frontier');
  mv.layer = 2;
  mv.relics = ['boots'];
  mv.army = [{ type: 'scout', count: 1 }, { type: 'ge', count: 1 }];
  const st = buildBattle(battleFor(mv, { kind: 'battle', title: 't', sub: '' }, 808));
  const scout = st.units.find((u) => u.owner === 'A' && st.unitTypes[u.type]?.name === '斥候');
  const ge = st.units.find((u) => u.owner === 'A' && st.unitTypes[u.type]?.name === '戈兵');
  check(!!scout && utype(st, scout.type).move === 4, '骑兵不额外吃 +1 移动', scout ? String(utype(st, scout.type).move) : 'missing');
  check(!!ge && utype(st, ge.type).move === 3, '步兵吃 +1 移动（2→3）', ge ? String(utype(st, ge.type).move) : 'missing');
}

// ---------------------------------------------------------------- 13. 钱也是兵力 / 工事换编制
console.log('\n[13] 我方金币计入敌方编成、工事换成守军编制');
{
  const mk = (gold: number, layer: LayerId = 1) => {
    const r = startRun(51, 'frontier');
    r.layer = layer;
    r.clock = 4;
    r.army = [{ type: layer === 1 ? 'ge' : 'hmg', count: 5 }];
    r.gold = gold;
    return battleFor(r, { kind: 'battle', title: 't', sub: '' }, 606);
  };
  /*
   * 2026-11-29 线性化之后：**敌人人数只跟层走**，不看我方人数、也不看我方钱。
   * 这条测试从"屯钱会变难"翻过来，锁住"屯钱 / 带兵都不再喂强对面"。
   */
  const poor = mk(0);
  const rich = mk(800);
  check(
    rich.enemyTypes.length === poor.enemyTypes.length,
    '屯 800 金不会让敌人变多（人数只看层）',
    `${poor.enemyTypes.length} → ${rich.enemyTypes.length}`,
  );
  check(mk(200).enemyTypes.length === poor.enemyTypes.length, '带着两百金也是同一批人', `${poor.enemyTypes.length} → ${mk(200).enemyTypes.length}`);

  // 工事换编制：层末比同层遭遇战多（L3 四件工事 = +2 人）
  const bossRun = startRun(52, 'frontier');
  bossRun.layer = 3;
  bossRun.world = 'base';
  bossRun.clock = 5;
  bossRun.gold = 0;
  bossRun.army = [{ type: 'hmg', count: 6 }];
  const boss = bossFor(bossRun, 77).init;
  const structs = boss.enemyDefense.reduce((n, d) => n + d.count, 0);
  check(structs === 4, 'L3 层末有四件工事', String(structs));
  check(boss.enemyTypes.length >= 6, '工事不倒扣兵，反而多给编制（6 兵 + 4 工事 → ≥6 守军）', String(boss.enemyTypes.length));

  // 守城战不该吃这条（攻方没有工事）
  const sp = startRun(53, 'frontier');
  sp.layer = 2;
  sp.world = 'fantasy';
  sp.gold = 500;
  sp.army = [{ type: 'berserker', count: 5 }];
  const spInit = battleFor(sp, { kind: 'special', title: 't', sub: '' }, 11);
  check(spInit.enemyDefense.length === 0, '守城战的攻方没有工事编制');
}

// ---------------------------------------------------------------- 14. 三席守城
console.log('\n[14] 守城战：三席、城在友军手里、攻方加波');
{
  const r = startRun(61, 'frontier');
  r.layer = 2;
  r.world = 'fantasy';
  r.army = [{ type: 'berserker', count: 3 }, { type: 'elf-archer', count: 3 }];
  const init = battleFor(r, { kind: 'special', title: '守城战', sub: 't' }, 4242);
  check(init.allyCity === true && init.playerCity === false, '守城战：城在友军 B 手里，玩家无城');
  check(init.allyArmy.length > 0 && init.allyDefense.length > 0, '友军自带守军与工事', `${init.allyArmy.length}/${init.allyDefense.length}`);
  check(init.waves.length === 3 && init.waves[0]?.atRound === 2, '攻方四波（开场 + 2/4/6 轮）', JSON.stringify(init.waves.map((w) => w.atRound)));

  const s = buildBattle(init);
  check(s.config.playerCount === 3, '三席', String(s.config.playerCount));
  check(s.cities.some((c) => c.owner === 'B' && !c.ruined), '城归友军 B');
  check(JSON.stringify(s.config.level?.seats?.teams) === JSON.stringify([['A', 'B'], ['C']]), 'A/B 同盟、C 单列');
  check(s.units.some((u) => u.owner === 'C'), '攻方 C 在场上');
  check(s.config.holdWinner === true, '守城战自己判胜负（不让引擎按全灭收场）');
  check(
    s.units.filter((u) => u.owner === 'B' && s.unitTypes[u.type]?.category === 'combat').length > 0,
    '友军有兵（不是光一座城）',
  );
}

// ---------------------------------------------------------------- 15. 中立单位
console.log('\n[15] 中立单位：不主动、AI 不打、被打会还手、不参与胜负');
{
  const r = startRun(91, 'frontier');
  r.layer = 1;
  r.world = 'base';
  r.gold = 0;
  r.army = [{ type: 'ge', count: 4 }, { type: 'archer', count: 2 }];
  const init = battleFor(r, { kind: 'battle', title: 't', sub: '' }, 20);
  check((init.neutral?.length ?? 0) > 0, '这一关有中立单位', JSON.stringify(init.neutral));
  const s = buildBattle(init);
  const allC = s.units.filter((u) => u.owner === 'C');
  check(allC.length === 2, '中立单位有两个（一左一右）', String(allC.length));
  check(
    allC.some((u) => u.x <= 2) && allC.some((u) => u.x >= s.w - 3),
    '一个贴左边、一个贴右边，不挡中间的道',
    allC.map((u) => `${u.x},${u.y}`).join(' '),
  );
  const n = allC[0];
  check(sameTeam(s, 'B', 'C') && !sameTeam(s, 'A', 'C'), 'AI 视它为友军，玩家与它不同队');
  if (n) {
    const a = s.units.find((u) => u.owner === 'A' && s.unitTypes[u.type]?.category === 'combat');
    const b = s.units.find((u) => u.owner === 'B' && s.unitTypes[u.type]?.category === 'combat');
    if (a) {
      a.x = n.x;
      a.y = n.y + 1;
      check(attackableTargets(s, a).some((t) => t.id === n.id), '玩家能把它列为目标');
    }
    if (b) {
      b.x = n.x;
      b.y = n.y - 1;
      check(!attackableTargets(s, b).some((t) => t.id === n.id), 'AI 不会把它列为目标');
    }
    // 打它一下：它要还手
    if (a) {
      const beforeHp = a.hp;
      const hit = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: n.id, x: n.x, y: n.y });
      check(hit.ok && (hit.state.units.find((u) => u.id === a.id)?.hp ?? 0) < beforeHp, '攻击中立单位会遭到反击');
    }
    check(s.config.level?.seats?.state?.C === 'passive', '中立单位坐在"不占回合的席位"上（state: passive）');
  }

  // 胜负不把中立算进去：打光 B，A 仍然赢
  const win = buildBattle(init);
  for (const u of win.units) if (u.owner === 'B') u.hp = 0;
  win.units = win.units.filter((u) => u.hp > 0);
  const end = applyAction(win, { type: 'END_TURN' });
  check(end.ok && end.state.winner === 'A' && end.state.units.some((u) => u.owner === 'C'), '中立单位不挡胜利');
}

// ---------------------------------------------------------------- 16. 试验型方略
console.log('\n[16] 试验型方略：成长型英雄 / 成长型坦克');
{
  const v = startRun(81, 'vanguard');
  check(v.gold === 150, '试验队开局 150 金', String(v.gold));
  const vs = buildBattle(battleFor(v, { kind: 'battle', title: 't', sub: '' }, 7));
  check(
    vs.units.some((u) => u.owner === 'A' && vs.unitTypes[u.type]?.name === '坦克'),
    '试验队能带出高两代的兵（坦克）',
  );

  const h = startRun(82, 'champion');
  check(h.gold === 220, '英雄队开局 220 金（一个人要花钱添人）', String(h.gold));
  check(h.army.length === 1 && h.army[0]?.count === 1, '英雄开局只有一个人', JSON.stringify(h.army));
  const hs = buildBattle(battleFor(h, { kind: 'battle', title: 't', sub: '' }, 7));
  check(
    hs.units.filter((u) => u.owner === 'A').length === 1 &&
      hs.units.some((u) => u.owner === 'A' && hs.unitTypes[u.type]?.hero === true),
    '英雄队能带出英雄（且兵种包已开）',
  );

  /*
   * 成长：同一个兵，层数越高越强，到它自己的时代是 1（完全体）。
   * 用 battleFor 的三个层去量，不看公式看结果。
   */
  const heroAt = (layer: LayerId) => {
    const r = startRun(83, 'champion');
    r.layer = layer;
    const st = buildBattle(battleFor(r, { kind: 'battle', title: 't', sub: '' }, 9));
    const u = st.units.find((x) => x.owner === 'A');
    return u ? utype(st, u.type) : null;
  };
  const h1 = heroAt(1);
  const h2 = heroAt(2);
  const h3 = heroAt(3);
  check(!!h1 && !!h2 && h1.atk < h2.atk && h1.maxHp < h2.maxHp, '英雄第 1 层是半成品', `${h1?.atk}/${h2?.atk}`);
  check(!!h2 && !!h3 && h2.atk === h3.atk && h2.maxHp === h3.maxHp, '英雄在第 2 层（e4 的时代）就长满了', `${h2?.atk}/${h3?.atk}`);
  check(!!h2 && h2.atk === 36 && h2.maxHp === 170, '完全体就是它自己的数值（36/170）', `${h2?.atk}/${h2?.maxHp}`);

  const tankAt = (layer: LayerId) => {
    const r = startRun(84, 'vanguard');
    r.layer = layer;
    const st = buildBattle(battleFor(r, { kind: 'battle', title: 't', sub: '' }, 9));
    const u = st.units.find((x) => x.owner === 'A' && st.unitTypes[x.type]?.name === '坦克');
    return u ? utype(st, u.type) : null;
  };
  const t1 = tankAt(1);
  const t3 = tankAt(3);
  // 2026-11-28：不再写死 56——完全体就该等于兵种表里的坦克攻击力，
  // 免得以后每次调数值都要回来改这行。
  check(
    !!t1 && !!t3 && t1.atk < t3.atk && t3.atk === UNIT_TYPES.tank!.atk,
    '坦克第 1 层是半成品、第 3 层就是兵种表原值',
    `${t1?.atk}/${t3?.atk}，表值 ${UNIT_TYPES.tank!.atk}`,
  );
  check((t1?.armor ?? 0) < (t3?.armor ?? 0), '护甲也一起长（减法公式里它最要紧）', `${t1?.armor}/${t3?.armor}`);

  // 进层时要在行记里说一声"它长大了"
  const gr = startRun(85, 'champion');
  gr.layer = 1;
  nextLayer(gr, 7);
  check(gr.log.some((l) => l.includes('完全体')), '进第 2 层时提示英雄长成完全体', gr.log.slice(-3).join(' / '));
}

console.log('\n[17] 史线：军备靠事件、奇想/修真靠试炼，什么都不做就是正史');
{
  /* ---- 一层房间图：试炼 + 史线事件都排在最前面 ---- */
  const r = startRun(91, 'frontier');
  // 2026-11-29：史线事件前置到第 2 步，试炼后置到第 8 步
  const trialRoom = r.plan.steps[7]?.[0];
  check(trialRoom?.kind === 'trial', '第 8 步左门是一场史线试炼', trialRoom?.kind ?? '');
  check(r.plan.steps[1]?.some((d) => d.kind === 'event'), '第 2 步先给出史线事件', r.plan.steps[1]?.map((d) => d.kind).join('/') ?? '');
  check(!!trialRoom?.trial, '试炼带着目标世界与写死的敌人');
  check(
    trialRoom?.trial?.world === 'fantasy' || trialRoom?.trial?.world === 'cultivation',
    '试炼来自奇想或修真',
    trialRoom?.trial?.world ?? '',
  );
  const firstEvent = r.plan.steps.flat().find((n) => n.kind === 'event');
  check(eventById(firstEvent?.eventId ?? '').story === 'arms', '第一个事件房是军备史线事件', firstEvent?.eventId ?? '');
  check(r.worldLock === null && r.worldBan.length === 0, '开局没有锁任何史线');

  /* ---- 军备事件：四个选项各走一遍 ---- */
  const story = eventById('story-arms');
  const pay = story.choices[0];
  const cheer = story.choices[1];
  const idle = story.choices[2];
  const reject = story.choices[3];
  check(!!pay && !!cheer && !!idle && !!reject, '军备事件有四个选项');

  // 支持：−300 金 + 一个兵 + 锁军备（钟满 → 一定高代）
  const payRun = startRun(92, 'frontier');
  payRun.clock = STEPS_PER_LAYER;
  const payGold = payRun.gold;
  const payBefore = new Set(payRun.army.map((a) => a.type));
  const payNotes = applyEffect(payRun, pay!.effect, makeRng(3), { scaleGold: true });
  const added = payRun.army.find((a) => !payBefore.has(a.type));
  check(payRun.gold === Math.max(0, payGold - 300), '「支持」扣 300 金（不够就夹到 0）', String(payRun.gold));
  check(!!added && WORLDS.arms.theme.poolHigh.includes(added.type), '钟满时「支持」给的是 e4 兵', added?.type ?? '无');
  check(payRun.worldLock === 'arms', '「支持」把第二层锁定到军备');
  check(payNotes.some((n) => n.includes('时代军备')), '结算文案写明路已定', payNotes.join('，'));

  // 钟 0：给低代
  const earlyRun = startRun(93, 'frontier');
  const earlyBefore = new Set(earlyRun.army.map((a) => a.type));
  applyEffect(earlyRun, pay!.effect, makeRng(4), { scaleGold: true });
  const earlyAdded = earlyRun.army.find((a) => !earlyBefore.has(a.type));
  check(
    !!earlyAdded && WORLDS.arms.theme.pool.includes(earlyAdded.type),
    '钟 0 时「支持」给的是 e3 兵',
    earlyAdded?.type ?? '无',
  );

  // 表态：白拿锁定（不给兵、不动钱）
  const cheerRun = startRun(94, 'frontier');
  const cheerGold = cheerRun.gold;
  const cheerArmy = armyCount(cheerRun.army);
  applyEffect(cheerRun, cheer!.effect, makeRng(1), { scaleGold: true });
  check(
    cheerRun.worldLock === 'arms' && cheerRun.gold === cheerGold && armyCount(cheerRun.army) === cheerArmy,
    '「这是好事啊」白拿锁定，不扣钱不给兵',
  );

  // 观望：什么都不发生
  const idleRun = startRun(95, 'frontier');
  const idleNotes = applyEffect(idleRun, idle!.effect, makeRng(1), { scaleGold: true });
  check(
    idleRun.worldLock === null && idleRun.worldBan.length === 0 && idleNotes.length === 0,
    '「观望」什么都不发生',
  );

  // 排斥：ban 军备
  const rejectRun = startRun(96, 'frontier');
  const rejectNotes = applyEffect(rejectRun, reject!.effect, makeRng(1), { scaleGold: true });
  check(rejectRun.worldBan.includes('arms'), '「武器不是好东西」把军备划掉');
  check(rejectNotes.some((n) => n.includes('不再进入')), '结算文案写明军备被排斥', rejectNotes.join('，'));

  // 锁优先于 ban
  const firm = startRun(97, 'frontier');
  applyEffect(firm, cheer!.effect, makeRng(1), { scaleGold: true });
  applyEffect(firm, reject!.effect, makeRng(1), { scaleGold: true });
  check(firm.worldLock === 'arms' && !firm.worldBan.includes('arms'), '已经锁定的路不能被一句 ban 改掉');

  /* ---- 一层末：lock → 那支史；没锁 → 正史 ---- */
  const toArms = startRun(98, 'frontier');
  applyEffect(toArms, cheer!.effect, makeRng(1), { scaleGold: true });
  check(
    resolveWorld(toArms) === 'arms' && WORLDS[toArms.world].theme.name.includes('军械库'),
    '第一层末按 lock 进入军械库',
    WORLDS[toArms.world].theme.name,
  );

  const toBase = startRun(99, 'frontier');
  check(resolveWorld(toBase) === 'base', '什么都没做 → 正史');

  const onlyBan = startRun(100, 'frontier');
  applyEffect(onlyBan, reject!.effect, makeRng(1), { scaleGold: true });
  check(resolveWorld(onlyBan) === 'base', '只 ban 过、没锁 → 仍是正史');

  /* ---- 试炼战斗：写死的少量 e3、无城、不补员 ---- */
  const tr = startRun(101, 'frontier');
  const trRoom = tr.plan.steps[7]?.[0];
  const init = battleFor(tr, trRoom!, 11);
  const want = trRoom?.trial?.enemy ?? [];
  check(init.kind === 'trial', '战斗类型是 trial');
  check(init.enemyTypes.length === want.length, '试炼敌人数量写死（不按预算）', `${init.enemyTypes.length}/${want.length}`);
  check(init.enemyTypes.every((t) => want.includes(t)), '试炼敌人就是写死的那几个', init.enemyTypes.join('、'));
  check(init.era === 3, '试炼敌人固定 e3', String(init.era));
  check(init.enemyCityCount === 0 && init.enemyRecruit === 0, '试炼无城、不补员');
  check(
    WORLDS[trRoom!.trial!.world].theme.expansions.every((e) => init.expansions.includes(e)),
    '试炼当场开了目标世界的包',
    init.expansions.join('、'),
  );
  check(init.size === 10, '试炼用固定小图（10×10）', String(init.size));

  // 路定了以后，试炼退回普通战斗
  const afterLock = startRun(102, 'frontier');
  applyEffect(afterLock, cheer!.effect, makeRng(1), { scaleGold: true });
  check(!trialActive(afterLock, trRoom!), '路已定后试炼失效');
  check(
    battleFor(afterLock, { ...trRoom!, kind: 'battle' as const }, 11).kind === 'battle',
    '失效的试炼按普通战斗打',
  );

  // 被 ban 的史线也失效
  const banned = startRun(103, 'frontier');
  applyEffect(banned, { world: { ban: trRoom!.trial!.world } }, makeRng(1), { scaleGold: true });
  check(!trialActive(banned, trRoom!), '被 ban 的史线试炼失效');
}

// ---------------------------------------------------------------- 9. 线性化 / 新藏品 / 房间图遮蔽
console.log('\n[9] 敌人线性化、17 件藏品、比例护甲、房间图前后位置');
{
  /*
   * 敌人人数**只跟层走**（2026-11-29 线性化）。
   * 以前是"我方 ×0.7 + 钱折人头"，多带一个兵对面就多 0.7 个人，成长被自己吃掉。
   */
  const countWith = (n: number): number => {
    const r = startRun(777, 'frontier');
    r.layer = 2;
    r.clock = 0;
    r.army = [{ type: 'musketeer', count: n }];
    return battleFor(r, { kind: 'battle', title: '', sub: '' }, 777).enemyTypes.length;
  };
  check(countWith(2) === countWith(10), '敌人人数不随我方人数变（2 个和 10 个对面一样多）', `${countWith(2)} vs ${countWith(10)}`);
  check(countWith(4) === 6, '第二层常规战固定 6 个敌人', String(countWith(4)));

  // 17 件藏品：攻/甲/血是比例
  check(RELICS.length === 17, '藏品共 17 件', String(RELICS.length));
  const pct = RELICS.filter((r) => (r.effect.atk ?? 0) > 0 || (r.effect.armor ?? 0) > 0 || (r.effect.hp ?? 0) > 0);
  check(pct.length === 3, '三件数值藏品（铁匠铺/铁甲/壁垒图）走比例', String(pct.length));
  check(pct.every((r) => (r.effect.atk ?? 0) <= 1 && (r.effect.armor ?? 0) <= 1 && (r.effect.hp ?? 0) <= 1), '比例是 0~1 的小数（0.1 = 10%）');

  /*
   * 护甲只有 0~10，`round(2 × 0.1) = 0`——铁甲在 e1 会变成摆设。
   * 战斗层有一条兜底：基础值不为 0 时至少 ±1。
   */
  const ironRun = startRun(778, 'frontier');
  ironRun.layer = 1;
  ironRun.relics = ['armorplate'];
  ironRun.army = [{ type: 'ge', count: 3 }, { type: 'spearman', count: 3 }];
  const ironS = buildBattle(battleFor(ironRun, { kind: 'battle', title: '', sub: '' }, 778));
  const armored = ironS.units.filter((u) => u.owner === 'A' && ironS.unitTypes[u.type].category === 'combat');
  check(
    armored.some((u) => (ironS.unitTypes[u.type].armor ?? 0) > (ALL_UNITS[baseTypeOf(u.type)]?.armor ?? 0)),
    '铁甲在低甲兵身上至少 +1（不会因四舍五入变成 0）',
    armored.map((u) => `${unitName(baseTypeOf(u.type))}:${ALL_UNITS[baseTypeOf(u.type)]?.armor}→${ironS.unitTypes[u.type].armor}`).join(' '),
  );

  // 房间图：史线事件在第 2 步，试炼后置到第 8 步
  const storyRun = startRun(779, 'frontier');
  check(storyRun.plan.steps[1]?.some((d) => d.kind === 'event'), '第 2 步是史线事件（决定 L2 走向的第一件事）');
  check(storyRun.plan.steps[7]?.[0]?.kind === 'trial', '第 8 步才是试炼（打不打这一仗，层末再决定）');

  /*
   * 守城战钉在第 7~9 步（2026-11-29）。
   *
   * 它要守 6+层数轮、敌人三波，却在 200 个种子里有 24 个落在第 2~3 步——
   * 那时只有开局的 4~6 个兵。现在用 200 个种子扫一遍：既不许落在前 6 步，
   * 也不许跑出 7~9 步，而且每个种子都必须正好有一场（不能换位换丢了）。
   */
  let earlySpecial = 0;
  let missingSpecial = 0;
  let outsideWindow = 0;
  const specialAt: number[] = [];
  for (let seed = 1; seed <= 200; seed += 1) {
    const plan = startRun(seed, 'frontier').plan;
    const step = plan.steps.findIndex((doors) => doors.some((d) => d.kind === 'special'));
    if (step < 0) missingSpecial += 1;
    else {
      specialAt.push(step + 1);
      if (step + 1 <= 6) earlySpecial += 1;
      if (step + 1 < 7 || step + 1 > 9) outsideWindow += 1;
    }
  }
  check(earlySpecial === 0, '守城战不再落在前 6 步（200 个种子）', `${earlySpecial} 局`);
  check(outsideWindow === 0, '守城战只在第 7~9 步（200 个种子）', `越界 ${outsideWindow} 局`);
  check(missingSpecial === 0, '每个种子都有且只有一场守城战', `缺 ${missingSpecial} 局`);
  check(
    specialAt.every((n) => [7, 8, 9].includes(n)),
    '守城战落点分布',
    `7:${specialAt.filter((n) => n === 7).length} 8:${specialAt.filter((n) => n === 8).length} 9:${specialAt.filter((n) => n === 9).length}`,
  );
}

// ---------------------------------------------------------------- 平衡（2026-11-30）
console.log('\n[平衡] 三档发放 / 难度旋钮 / 末法修为');
{
  const pw = (id: string): number => {
    const def = ALL_UNITS[id];
    return def ? unitPower(def) : 0;
  };
  /** 走游戏里同一条路，看这一档实际发给谁 */
  const tierOf = (world: 'base' | 'arms' | 'fantasy' | 'cultivation', layer: LayerId, tier: string): string => {
    const r = startRun(5, 'frontier');
    r.world = world;
    r.layer = layer;
    r.army = [];
    applyEffect(r, { add: { type: tier, count: 1 } }, makeRng(1));
    return r.army[0]?.type ?? '';
  };

  /*
   * ① 末法之世：L3 的修为只记一半「增量」。
   * 砍的是增量不是总量——已经修到的境界不能倒退，否则等于改存档。
   */
  const mkCult = (layer: 2 | 3, saved: number, got: number) => {
    const r = startRun(11, 'frontier');
    r.world = 'cultivation';
    r.layer = layer;
    r.cultivation = { 'sword-cultivator': saved };
    finishBattle(r, {
      win: true,
      survivors: [{ type: 'sword-cultivator', count: 2 }],
      gold: 100,
      turns: 5,
      wounds: {},
      cultivation: { 'sword-cultivator': got },
    });
    return r.cultivation['sword-cultivator'] ?? 0;
  };
  check(mkCult(2, 100, 300) === 300, 'L2 修为照常记（100 + 200 = 300）', String(mkCult(2, 100, 300)));
  check(mkCult(3, 100, 300) === 200, 'L3 修为只记一半（100 + 200×0.5 = 200）', String(mkCult(3, 100, 300)));
  check(mkCult(3, 400, 350) === 400, 'L3 修为只涨不落（打输了也不倒退）', String(mkCult(3, 400, 350)));
  check(mkCult(3, 0, 0) === 0, '没涨修为就还是 0');

  /*
   * ② 发兵档位：原版 / 奇想上移一档。
   * 用「同档位的战力」比，不用具体 id——本体调数值时这条断言不该跟着改。
   */
  const baseLow2 = tierOf('base', 2, 'layer-low');
  const baseRawCheapest = 'halberdier'; // 原版 L2 池里最便宜的（戟兵）
  check(baseLow2 !== baseRawCheapest, '原版 L2 的基础兵不再是"最便宜那个"', baseLow2);
  check(pw(baseLow2) > pw(baseRawCheapest), '原版 L2 基础兵更强', `${pw(baseLow2).toFixed(0)} vs ${pw(baseRawCheapest).toFixed(0)}`);

  const baseMid2 = tierOf('base', 2, 'layer-mid');
  check(baseMid2 !== 'halberdier' && pw(baseMid2) >= 90, '原版 L2 中档兵上移', `${unitName(baseMid2)} ${pw(baseMid2).toFixed(0)}`);

  const fanLow2 = tierOf('fantasy', 2, 'layer-low');
  check(pw(fanLow2) > 46, '奇想 L2 基础兵不再是幽灵那一档（战力 >46）', `${unitName(fanLow2)} ${pw(fanLow2).toFixed(0)}`);

  // 奇想 L3：发给"奇想自己的兵"，不再是突击队/重机枪
  const fanLow3 = tierOf('fantasy', 3, 'layer-low');
  const fanPacks = packsForUnit(fanLow3);
  check(fanPacks.includes('fantasy'), '奇想 L3 的基础兵来自奇想包', `${unitName(fanLow3)} [${fanPacks.join('|')}]`);

  // 修真 L3 是末法之世：仍然发原版的机器（池子里没有修士）
  const cultLow3 = tierOf('cultivation', 3, 'layer-low');
  check(!CULTIVATORS.has(cultLow3), '修真 L3 的基础兵不是修士（末法之世）', unitName(cultLow3));

  // 军备/修真不动档位：仍是"最便宜的那一档"
  check(tierOf('arms', 2, 'layer-low') !== tierOf('base', 2, 'layer-low'), '军备的基础兵仍按自己的池子走');

  /*
   * ③ 难度旋钮：`enemyK` 乘整份预算。
   *
   * 这条特别重要：`power` 只乘"升级"那一段，动 0.05 实际只差 0.3%——
   * 那是"兵更贵"的折算，不是难度。`enemyK` 才是玩家说的"k 值"。
   */
  check(WORLDS.arms.enemyK === 1.05, '军备难度 +5%', String(WORLDS.arms.enemyK));
  check(WORLDS.cultivation.enemyK === 1.05, '修真难度 +5%', String(WORLDS.cultivation.enemyK));
  check(!WORLDS.fantasy.enemyK && !WORLDS.base.enemyK, '奇想/原版不加难度（它们靠发兵档位补）');

  /*
   * ④ 奇想的高级兵位 = **英雄**（2026-11-30 用户定）。
   * 规则：同种英雄只能有一只，不同种可以共存；本层英雄收齐后改发 2 个中档兵。
   */
  const fr = startRun(31, 'frontier');
  fr.world = 'fantasy';
  fr.layer = 2;
  fr.army = [{ type: 'ge', count: 1 }];
  for (let i = 0; i < 6; i += 1) {
    applyEffect(fr, { add: { type: 'layer-high', count: 1 } }, makeRng(i + 1));
  }
  const gotHeroes = fr.army.filter((a) => isHeroUnit(a.type));
  check(gotHeroes.length === 6, '奇想 L2 连领 6 次高级兵，收齐 6 个英雄', `${gotHeroes.length} 只`);
  check(new Set(gotHeroes.map((a) => a.type)).size === 6, '六个英雄各不相同（不重复）');

  const nonHeroBefore = fr.army.filter((a) => !isHeroUnit(a.type)).reduce((n, a) => n + a.count, 0);
  const after = applyEffect(fr, { add: { type: 'layer-high', count: 1 } }, makeRng(99));
  const nonHeroAfter = fr.army.filter((a) => !isHeroUnit(a.type)).reduce((n, a) => n + a.count, 0);
  check(nonHeroAfter === nonHeroBefore + 2, '英雄收齐后，高级兵位改成 2 个中档兵', after.join('，'));

  // 同种英雄第二次：拦下，不叠成两只
  const dup = applyEffect(fr, { add: { type: gotHeroes[0]!.type, count: 1 } }, makeRng(1));
  check(
    (fr.army.find((a) => a.type === gotHeroes[0]!.type)?.count ?? 0) === 1,
    '同种英雄只能有一只（第二次被拦下）',
    dup.join('，'),
  );
  check(dup.some((t) => t.includes('已经有')), '拦下时会给一句说明，不静默吞掉');

  // 不同英雄可以共存：上面 6 只就是证据（再确认一次语义）
  check(gotHeroes.length > 1, '不同种英雄可以同时在队里');

  // 其它三支史不吃这条：高级兵仍是"最强单位"，不是英雄
  const br = startRun(32, 'frontier');
  br.world = 'base';
  br.layer = 3;
  br.army = [{ type: 'ge', count: 1 }];
  const bg = highGainOf(themeOf(br), 'base', br, makeRng(1));
  check(!bg.hero && !isHeroUnit(bg.type), '原版的高级兵不是英雄', unitName(bg.type));
  check(unitName(bg.type) === '中型坦克', '原版 L3 高级兵严格取最强（中型坦克）', unitName(bg.type));

  /*
   * ⑤ 探索期（L1）修士最多筑基（2026-11-30 用户反馈）。
   *
   * 之前 L1 的修士会被时代钟的下限顶到金丹，再靠战斗修为越过元婴线，
   * 进 L2 的第一场就带出一个元婴、单人平推。现在两道闸：
   *   · 出战时玩家侧境界地板用 `playerRank`（L1 压到 2）；
   *   · 战后修为合并后按层压上限（L1 压到 2），换层进 L2 再兜一次。
   */
  const cultRankAt = (layer: 1 | 2 | 3, clock: number): { rank: number; playerRank: number; realm: number } => {
    const r = startRun(3, 'frontier');
    r.world = 'cultivation';
    r.layer = layer;
    r.clock = clock;
    r.cultivation = {};
    r.army = [{ type: 'sword-cultivator', count: 2 }];
    const init = battleFor(r, { kind: 'battle', title: '', sub: '' }, 3);
    const s2 = buildBattle(init);
    const monk = s2.units.find((u) => u.owner === 'A' && baseTypeOf(u.type) === 'sword-cultivator');
    return { rank: init.rank, playerRank: init.playerRank ?? 0, realm: rankOfExp((monk?.custom?.exp as number) ?? 0) };
  };
  const l1late = cultRankAt(1, 6);
  check(l1late.rank === 3, 'L1 钟 6 的敌方境界仍是金丹（敌人不削）', String(l1late.rank));
  check(l1late.playerRank === 2, 'L1 玩家侧境界下限压到筑基', String(l1late.playerRank));
  check(l1late.realm === 2, 'L1 场上修士实际是筑基', String(l1late.realm));
  const l2late = cultRankAt(2, 6);
  check(l2late.rank === 3 && l2late.playerRank === 3 && l2late.realm === 3, 'L2 钟 6 仍是金丹（这一层不动）', `${l2late.rank}/${l2late.playerRank}/${l2late.realm}`);

  // L1 一场大胜：修为压在筑基（expForRank(2) - 1）
  const bigWin = (layer: 1 | 2 | 3, target: number): number => {
    const r = startRun(3, 'frontier');
    r.world = 'cultivation';
    r.layer = layer;
    r.cultivation = { 'sword-cultivator': 100 };
    finishBattle(r, {
      win: true,
      survivors: [{ type: 'sword-cultivator', count: 2 }],
      gold: 100,
      turns: 5,
      wounds: {},
      cultivation: { 'sword-cultivator': target },
    });
    return r.cultivation['sword-cultivator'] ?? 0;
  };
  check(bigWin(1, expForRank(5)) === expForRank(2) - 1, 'L1 大胜后修为压在筑基线', String(bigWin(1, expForRank(5))));
  check(bigWin(2, expForRank(4)) === expForRank(4), 'L2 不设上限（该涨还是涨）', String(bigWin(2, expForRank(4))));

  // 旧存档/边界：带着元婴修为进 L2 会被兜回筑基
  const carry = startRun(3, 'frontier');
  carry.world = 'cultivation';
  carry.layer = 1;
  carry.cultivation = { 'sword-cultivator': expForRank(5) };
  nextLayer(carry, 1);
  const carryLayer: number = carry.layer;
  check(
    carryLayer === 2 && (carry.cultivation['sword-cultivator'] ?? 0) === expForRank(2) - 1,
    '进 L2 时把 L1 留下的超额修为兜回筑基',
    `L${carryLayer} / ${carry.cultivation['sword-cultivator']}`,
  );

  const pool2 = themeFor('base', 2, []).pool;
  const b1 = enemyScale(2, 'battle', 6, pool2, 0, 1, 1).budget;
  const b2 = enemyScale(2, 'battle', 6, pool2, 0, 1, 1.05).budget;
  check(Math.abs(b2 / b1 - 1.05) < 0.01, 'enemyK 1.05 = 整份预算 +5%', `${b1} → ${b2}`);
  check(b2 > b1, '难度确实上去了');
}

// ---------------------------------------------------------------- 存档
console.log('\n[存档] 写、读、坏档、版本、旧兵种');
{
  const mem = new Map<string, string>();
  const st: StorageLike = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };

  const r = startRun(4321, 'frontier');
  const rr = makeRng(77);
  check(saveRun(r, rr.state(), st), '写档成功');
  check(mem.has(SAVE_KEY), '落在约定的 localStorage key 上');

  const sum = saveSummary(st);
  check(!!sum && sum.layer === 1 && sum.step === 0, '摘要：第一层、还没进门', `${sum?.layer}-${sum?.step}`);
  check(!!sum && sum.units === 6, '摘要的兵数对得上', String(sum?.units));
  check(!!sum && sum.strategyName.length > 0, '摘要带方略名', sum?.strategyName ?? '');

  /*
   * 深度相等要按**键排序**比：`sanitizeRun` 是重建对象，字段顺序和原对象不同，
   * 直接 JSON.stringify 比会假报"不一致"。
   */
  const canon = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    if (v && typeof v === 'object') {
      const obj = v as Record<string, unknown>;
      return `{${Object.keys(obj)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canon(obj[k])}`)
        .join(',')}}`;
    }
    return JSON.stringify(v);
  };
  const file = loadSave(st);
  check(!!file && canon(file.run) === canon(r), '读回来的一局与存档前完全一致');
  check(!!file && file.rng === rr.state(), '随机流状态一起存了', `${file?.rng} vs ${rr.state()}`);

  // 续档之后必须接得上原来那条随机流（否则"读档后每次进货都一样"这类怪事会冒出来）
  const after = [rr.next(), rr.next(), rr.next()];
  const reborn = makeRng(file!.rng);
  check(
    JSON.stringify([reborn.next(), reborn.next(), reborn.next()]) === JSON.stringify(after),
    '用存下的 state 重建随机流，后续三颗骰子完全一致',
  );

  // 坏 JSON
  mem.set(SAVE_KEY, '{oops');
  check(loadSave(st) === null, '坏 JSON 读不出来');
  check(!mem.has(SAVE_KEY), '坏档被顺手删掉（不会每次进开局页都报同一个错）');

  // 版本
  mem.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION + 1, savedAt: Date.now(), rng: 1, run: r }));
  check(loadSave(st) === null, '版本对不上读不出来');
  check(!mem.has(SAVE_KEY), '旧版本档被清掉');

  // 兵种被 DLC 删掉：能剔就剔，剔空了整份作废
  const allGhost = JSON.parse(JSON.stringify(r)) as RunState;
  allGhost.army = [{ type: 'no-such-unit', count: 3 }];
  check(sanitizeRun(allGhost) === null, '兵全是不存在的兵种 → 整份作废');

  const mixed = JSON.parse(JSON.stringify(r)) as RunState;
  mixed.army.push({ type: 'no-such-unit', count: 5 }, { type: 'ge', count: 2 });
  const fixed = sanitizeRun(mixed);
  check(!!fixed && fixed.army.every((a) => a.type !== 'no-such-unit'), '不存在的兵种被剔掉');
  check(!!fixed && (fixed.army.find((a) => a.type === 'ge')?.count ?? 0) === 5, '同兵种会被合并（3+2=5）', String(fixed?.army.find((a) => a.type === 'ge')?.count));

  // 结束的一局不写
  const done = startRun(1, 'frontier');
  done.over = { win: true, title: 't', body: '' };
  check(!saveRun(done, 1, st), '结束的一局不写档');

  // 旧档里如果带着 over，读回来当作没结束
  const withOver = JSON.parse(JSON.stringify(r)) as RunState;
  withOver.over = { win: false, title: 'x', body: '' };
  check(sanitizeRun(withOver)?.over === null, '带 over 的档读回来当成没结束');

  // 越界的 step 夹住
  const big = JSON.parse(JSON.stringify(r)) as RunState;
  big.step = 99;
  big.clock = -3;
  const clamped = sanitizeRun(big);
  check(clamped?.step === STEPS_PER_LAYER && clamped?.clock === 0, 'step / clock 越界会被夹回 0~10', `${clamped?.step}/${clamped?.clock}`);

  // 藏品 id 不认识就剔掉
  const badRelic = JSON.parse(JSON.stringify(r)) as RunState;
  badRelic.relics = ['forge', 'no-such-relic'];
  check(JSON.stringify(sanitizeRun(badRelic)?.relics) === JSON.stringify(['forge']), '不存在的藏品被剔掉');

  // clearSave
  saveRun(r, rr.state(), st);
  clearSave(st);
  check(loadSave(st) === null && !mem.has(SAVE_KEY), 'clearSave 之后读不到');
}

console.log(
  failures === 0 ? '\n全部通过。' : `\n有 ${failures} 项没通过。`,
);
if (failures > 0) process.exitCode = 1;
