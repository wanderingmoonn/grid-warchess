/**
 * 「黑暗动乱」整包测试（2026-11-20 合并版）。
 *
 * ── 为什么只剩一个文件 ──────────────────────────────────────────────
 *
 * 之前拆成十个探针（shadow / shade / blood / bone / odd / servant / court /
 * heir / relic + 这个），四百多条断言，相当一部分在钉"兵种血量是不是 140"这种
 * **配置复述**：改数值它就红、真改错了反而不一定红——它守的是文档，不是行为。
 *
 * 现在只守**机制**：每条 1~3 句，问的是"这个机制还成立吗"，不是"这个数是几"。
 * 数值、面板文案、词条挂载交给规则书和代码审查，不在这里重复一遍。
 *
 * 用法：npm run probe:dark-turmoil
 */

import { abilityApi, applyAction, isHiddenFrom, refreshMemory, visionOf } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { skillDeclOf } from '../src/core/skill-decl.ts';
import type { SkillAiCtx } from '../src/core/skill-hooks.ts';
import { realmArmorBase, realmAtkBase, trueDamageForRank, extraAttacksForRank } from '../src/core/cultivation/stats.ts';
import { totalHpBonusForRank } from '../src/core/cultivation/progression.ts';
import { unitAiProfileOf } from '../src/core/unit-ai.ts';
import type { UnitAiCtx } from '../src/core/expansions.ts';
import {
  BLACK_COCOON,
  BLACK_LOCUST,
  BLOOD_MEDIC,
  BLOOD_CORE,
  BLOOD_POOL,
  BONE_CORPSE,
  BONE_SKELETON,
  BONE_UNNAMED,
  BRONZE_GUARD,
  CLOT_DAMAGE,
  EMPEROR,
  FLESH,
  FUNERARY_URN,
  IMPERIAL_STELE,
  KINDRED,
  MORTAL_IMMORTAL,
  PUPPET_MASTER,
  PUPPET_WRECK,
  SHADE,
  SHADOW_BEAST,
  SHADOW_GUARD,
  HORN_GUARD,
  SHADOW_KEY,
  SHADOW_LORD,
  SLUMBER,
  SOUL_HOOKER,
  UNNAMABLE,
  refreshShadow,
  DARK_TURMOIL,
} from '../src/core/dark-turmoil-packs.ts';
import { LEVELS } from '../src/core/level.ts';
import type { GameState, PlayerId, Unit } from '../src/core/types.ts';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`  ✓ ${name}`);
  else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` —— ${detail}` : ''}`);
  }
}
const section = (name: string): void => console.log(`\n[${name}]`);

const CONFIG = {
  ...DEFAULT_CONFIG,
  size: 24,
  startEra: 6,
  expansionIds: [...DEFAULT_CONFIG.expansionIds, 'cultivation', 'dark-turmoil'],
};

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

interface Arena {
  s: GameState;
  mk: (id: string, type: string, owner: PlayerId, x: number, y: number) => Unit;
}

/** 平地小场：两家各一座城（没城的席位会被判出局），其余全靠 `mk` 摆 */
function arena(): Arena {
  const s = createMatch(CONFIG, 9876);
  s.fog = false;
  s.units = [];
  s.marks = [];
  s.overlays = {};
  s.players.A.gold = 9999;
  s.players.B.gold = 9999;
  s.tiles = s.tiles.map(() => ({ terrain: 'plain' as const, cityId: null }));
  s.cities = [
    { kind: 'city', id: 'ca', owner: 'A', x: 0, y: 0, size: 2, era: 6, hp: 70, maxHp: 70, armor: 4 },
    { kind: 'city', id: 'cb', owner: 'B', x: 21, y: 21, size: 2, era: 6, hp: 70, maxHp: 70, armor: 4 },
  ];
  // 一把用来"一击必杀"的刀，也当高血木桩用
  s.unitTypes['probe-killer'] = {
    ...s.unitTypes['militia']!,
    id: 'probe-killer',
    name: '处刑者',
    atk: 999,
    range: 2,
    move: 2,
    armor: 0,
    maxHp: 400,
    skills: [],
    aiAutonomy: 0,
  };
  const mk = (id: string, type: string, owner: PlayerId, x: number, y: number): Unit => {
    const u: Unit = { id, type, owner, x, y, hp: s.unitTypes[type]!.maxHp, kills: 0, moved: false, acted: false };
    if (s.unitTypes[type]!.layer) u.layer = s.unitTypes[type]!.layer;
    s.units.push(u);
    return u;
  };
  mk('keep-alive', 'militia', 'A', 0, 20);
  /* 双方都得有兵：默认胜负是「清光敌方单位就算赢」，只给 A 摆一个会让第一次 END_TURN 就判完。 */
  mk('keep-b', 'militia', 'B', 21, 20);
  s.current = 'B';
  s.turn = 10;
  return { s, mk };
}

const beginTurnOf = (s: GameState, side: PlayerId): GameState => {
  const other: PlayerId = side === 'A' ? 'B' : 'A';
  if (s.current !== other) s.current = other;
  const e = applyAction(s, { type: 'END_TURN' });
  if (!e.ok) throw new Error(`END_TURN 失败：${e.reason}`);
  return e.state;
};
const endTurnOf = (s: GameState, side: PlayerId): GameState => {
  if (s.current !== side) s.current = side;
  const e = applyAction(s, { type: 'END_TURN' });
  if (!e.ok) throw new Error(`END_TURN 失败：${e.reason}`);
  return e.state;
};
const ctxOf = (s: GameState, u: Unit): UnitAiCtx => ({
  state: s,
  /* 探测脚本关雾，整张图都算"看得见" */
  visible: new Set<number>(),
  unit: u,
  def: s.unitTypes[u.type]!,
  api: abilityApi,
  candidates: [],
  rejected: new Set<string>(),
  foes: s.units.filter((x) => x.owner !== u.owner && x.hp > 0),
  allies: s.units.filter((x) => x.owner === u.owner && x.hp > 0),
});

console.log('「黑暗动乱」整包测试\n');

/* ── 1. 暗影领域：里面的人视野减半 ─────────────────────────────── */
section('1 暗影领域');
{
  const { s, mk } = arena();
  mk('lord', SHADOW_LORD, 'B', 10, 10);
  const inside = mk('in', 'militia', 'A', 10, 13);
  const outside = mk('out', 'militia', 'A', 10, 21);
  refreshShadow(s);
  check('暗影里的视野比外面小', visionOf(s, inside) < visionOf(s, outside), `${visionOf(s, inside)} / ${visionOf(s, outside)}`);
}

/* ── 2. 血系：伤害攒够就长淤血 ─────────────────────────────────── */
section('2 化血');
{
  const { s, mk } = arena();
  const pool = mk('pool', BLOOD_POOL, 'B', 5, 5);
  pool.custom = { blood: CLOT_DAMAGE };
  check('攒够就长出一滩新淤血', beginTurnOf(s, 'B').units.filter((u) => u.type === BLOOD_POOL).length === 2);

  const capped = arena();
  capped.mk('pool', BLOOD_POOL, 'B', 5, 5).custom = { blood: CLOT_DAMAGE * 10 };
  check('一回合最多两滩（不然一发溅射就雪崩）', beginTurnOf(capped.s, 'B').units.filter((u) => u.type === BLOOD_POOL).length === 3);
}

/* ── 3. 骨系：吞下 → 停一拍 → 变形 ────────────────────────────── */
section('3 寻躯');
{
  const { s, mk } = arena();
  mk('bone', BONE_SKELETON, 'B', 5, 5);
  mk('flesh', FLESH, 'B', 5, 6);
  const t1 = endTurnOf(s, 'B');
  check('第一回合末吞掉血肉', !t1.units.some((u) => u.id === 'flesh'));
  check('但当回合不变形（要停一拍）', t1.units.find((u) => u.id === 'bone')!.type === BONE_SKELETON);
  const t2 = endTurnOf(beginTurnOf(t1, 'B'), 'B');
  check('第二回合末变成尸骸', t2.units.find((u) => u.id === 'bone')!.type === BONE_SKELETON.replace('skeleton', 'corpse'));
}

/* ── 3.5 骨系三个走 claim（2026-12-01 作者定）────────────────────
 *
 * 三条都要钉住：
 *   1. 凝结期**锁死**——返回 claim 空动作，不是"没意见"。后者会让总指挥接手，
 *      一被派走变形链就断了（玩家看到"它正在凝聚"，下一秒它却跑了）。
 *   2. 平时也接管——怪异"AI 管不了"，不是"意见权重高"。
 *   3. 不详在没仙帝没暗影时**站着不动**，这是设计（作者确认）。
 */
section('3.5 骨系 claim');
{
  const prof = (id: string) => unitAiProfileOf(id)!;

  /* 骸骨凝结中：锁死 */
  {
    const { s, mk } = arena();
    const bone = mk('bone', BONE_SKELETON, 'B', 5, 5);
    bone.custom = { formTo: BONE_CORPSE };
    mk('flesh', FLESH, 'B', 5, 6);
    mk('foe', 'militia', 'A', 12, 12);
    const r = prof('bone-seek-flesh').handler(ctxOf(s, bone));
    check(
      '骸骨凝结中 → claim 空动作（锁死，总指挥不许碰）',
      r.claim !== undefined && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? 'undefined（没接管，会被 AI 派走）'),
    );
  }

  /* 骸骨平时：也接管，且给出动作 */
  {
    const { s, mk } = arena();
    const bone = mk('bone', BONE_SKELETON, 'B', 5, 5);
    mk('foe', 'militia', 'A', 9, 5);
    const r = prof('bone-seek-flesh').handler(ctxOf(s, bone));
    check(
      '骸骨平时 → 也走 claim（不是加分插话）',
      r.claim !== undefined && r.claim.actions.length > 0,
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 尸骸凝结中：锁死 */
  {
    const { s, mk } = arena();
    const cp = mk('cp', BONE_CORPSE, 'B', 5, 5);
    cp.custom = { formTo: BONE_UNNAMED };
    mk('shade', SHADE, 'B', 5, 6);
    mk('foe', 'militia', 'A', 12, 12);
    const r = prof('corpse-toward-shade').handler(ctxOf(s, cp));
    check(
      '尸骸凝结中 → claim 空动作（锁死）',
      r.claim !== undefined && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 不详：没仙帝、没暗影、敌人在射程外 → 站着不动（设计如此） */
  {
    const { s, mk } = arena();
    const un = mk('un', BONE_UNNAMED, 'B', 5, 5);
    mk('foe', 'militia', 'A', 15, 15); // 远在射程 3 之外
    const r = prof('unnamed-toward-emperor').handler(ctxOf(s, un));
    check(
      '不详没仙帝没暗影 → 接管但一步不动（设计如此，作者确认）',
      r.claim !== undefined && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 不详：仙帝在 8 格外 → 朝仙帝走 */
  {
    const { s, mk } = arena();
    const un = mk('un', BONE_UNNAMED, 'B', 5, 5);
    mk('em', EMPEROR, 'B', 13, 5);
    const r = prof('unnamed-toward-emperor').handler(ctxOf(s, un));
    check(
      '不详仙帝在 8 格外 → 朝仙帝走',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 不详：仙帝在 4 格内 → 停手（不贴上去） */
  {
    const { s, mk } = arena();
    const un = mk('un', BONE_UNNAMED, 'B', 5, 5);
    mk('em', EMPEROR, 'B', 8, 5); // 距离 3
    const r = prof('unnamed-toward-emperor').handler(ctxOf(s, un));
    check(
      '不详仙帝在 4 格内 → 不再靠近（不贴上去）',
      r.claim !== undefined && !r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }
}

/* ── 3.6 影系三个走 claim（2026-12-01 作者定）────────────────────
 *
 * 影系是"怪异"：AI 管不了，所以全部改成 claim。
 * 最要命的一处是影主的"退回暗影深处"原来只有 add 140 分，
 * 总指挥一个攻城就压过去了 —— 它被拱到前线等于把召唤器送到刀口上。
 */
section('3.6 影系 claim');
{
  const prof = (id: string) => unitAiProfileOf(id)!;

  /* 蚀影：够得着的落单目标优先打 */
  {
    const { s, mk } = arena();
    const sb = mk('sb', SHADOW_BEAST, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 6);
    const r = prof('shadow-beast-edge').handler(ctxOf(s, sb));
    check(
      '蚀影够得着落单目标 → claim 里第一件事是打',
      r.claim !== undefined && r.claim.actions[0]?.type === 'ATTACK',
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 暗影：射程内挑血少的补刀 */
  {
    const { s, mk } = arena();
    const sh = mk('sh', SHADE, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 7);
    const r = prof('shade-spread').handler(ctxOf(s, sh));
    check(
      '暗影射程内有敌人 → claim 里第一件事是打',
      r.claim !== undefined && r.claim.actions[0]?.type === 'ATTACK',
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /*
   * 暗影散开：**场上一个敌人都没有时也要能散**。
   *
   * 这一条是改 claim 时抓出来的老 bug：`nearestFoe` 在没敌人时返回 Infinity，
   * `score` 变成 -Infinity，而 `-Infinity > -Infinity` 永远是 false →
   * 一个候选都挑不出来，暗影全挤在一起散不开。
   */
  {
    const { s, mk } = arena();
    const sh = mk('sh', SHADE, 'B', 5, 5);
    mk('sh2', SHADE, 'B', 5, 6);
    const r = prof('shade-spread').handler(ctxOf(s, sh));
    check(
      '暗影同类太近、场上没敌人 → 仍然能给出散开的走位',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 影主：被贴身 → 先退再打，且退完还够得着 */
  {
    const { s, mk } = arena();
    const sl = mk('sl', SHADOW_LORD, 'B', 5, 5);
    const foe = mk('foe', 'militia', 'A', 5, 7); // 距离 2，在贴身线 3 之内
    const r = prof('shadow-lord-kite').handler(ctxOf(s, sl));
    const acts = r.claim?.actions ?? [];
    const moved = acts.find((a) => a.type === 'MOVE');
    const attacked = acts.some((a) => a.type === 'ATTACK');
    check(
      '影主被贴身 → 先退一格再打（顺序是 MOVE 在前）',
      !!moved && attacked && acts[0]?.type === 'MOVE',
      JSON.stringify(acts),
    );
    const stillInRange =
      moved && moved.type === 'MOVE' ? Math.abs(moved.x - foe.x) + Math.abs(moved.y - foe.y) <= 4 : false;
    check(
      '影主退的落点仍在射程 4 内（不能退到打不着）',
      stillInRange,
      moved ? `退到 ${moved.x},${moved.y}，与敌人距离 ${Math.abs((moved as { x: number }).x - foe.x) + Math.abs((moved as { y: number }).y - foe.y)}` : '没退',
    );
  }

  /* 影主：没敌人 → 回暗影深处（接管，不是交给 AI） */
  {
    const { s, mk } = arena();
    const sl = mk('sl', SHADOW_LORD, 'B', 5, 5);
    mk('foe', 'militia', 'A', 18, 18);
    const r = prof('shadow-lord-kite').handler(ctxOf(s, sl));
    check('影主没敌人 → 也走 claim（不是加分插话）', r.claim !== undefined, JSON.stringify(r.claim ?? 'undefined'));
  }
}

/**
 * 带暗影的场地：血核的"回暗影最深处"必须有暗影才验得出来。
 *
 * 在默认 arena 上铺一片 9×9 的暗影（中心大约在 10,10），
 * 血核放在边缘时才有地方可走。
 */
function arenaWithShadow(): Arena {
  const a = arena();
  const cells: number[] = [];
  for (let y = 2; y <= 18; y += 1) for (let x = 2; x <= 18; x += 1) cells.push(y * a.s.w + x);
  a.s.overlays = { [SHADOW_KEY]: cells } as GameState['overlays'];
  return a;
}

/** 只有左上角一小片暗影的场地：用来验"没有沉眠地时沉进暗影" */
function arenaWithShadyCorner(): Arena {
  const a = arena();
  const cells: number[] = [];
  for (let y = 1; y <= 4; y += 1) for (let x = 1; x <= 4; x += 1) cells.push(y * a.s.w + x);
  a.s.overlays = { [SHADOW_KEY]: cells } as GameState['overlays'];
  return a;
}

/* ── 3.7 血系三个走 claim（2026-12-01）────────────────────────── */
section('3.7 血系 claim');
{
  const prof = (id: string) => unitAiProfileOf(id)!;

  /* 淤血：射程内先打，经济单位优先 */
  {
    const { s, mk } = arena();
    const bp = mk('bp', BLOOD_POOL, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 6);
    const r = prof('blood-pool-seek').handler(ctxOf(s, bp));
    check(
      '淤血射程内有敌人 → claim 第一件事是打',
      r.claim !== undefined && r.claim.actions[0]?.type === 'ATTACK',
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 淤血：有血肉在远处就凑过去 */
  {
    const { s, mk } = arena();
    const bp = mk('bp', BLOOD_POOL, 'B', 5, 5);
    mk('flesh', FLESH, 'B', 9, 5);
    mk('foe', 'militia', 'A', 18, 18);
    const r = prof('blood-pool-seek').handler(ctxOf(s, bp));
    check(
      '淤血有血肉在远处 → 朝它走',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 血肉：贴着血核要散开 */
  {
    const { s, mk } = arena();
    const fl = mk('fl', FLESH, 'B', 5, 5);
    mk('core', BLOOD_CORE, 'B', 5, 6);
    const r = prof('flesh-away-core').handler(ctxOf(s, fl));
    check(
      '血肉贴着血核 → 散开（离血核远一点）',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /*
   * 血肉：**孤零零一团、没敌人** 时不乱动。
   *
   * 这一条钉的是 `Math.min(...[])` 那个坑：`kin` 为空时
   * `Math.min(...kin.map(...), 6)` 是 6（有兜底），但如果写成
   * `Math.min(...kin.map(...))` 就会得到 Infinity → 打分全 Infinity → 挑不出落点。
   * 反过来说，"没有同伴也没有血核"时它本来就不该动，所以空动作是对的。
   */
  {
    const { s, mk } = arena();
    const fl = mk('fl', FLESH, 'B', 5, 5);
    const r = prof('flesh-away-core').handler(ctxOf(s, fl));
    check(
      '血肉孤零零一团、没敌人 → 接管但不动（位置合适）',
      r.claim !== undefined && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 血核：被贴身 → **打 + 往前压**，不后退（作者 2026-12-01 定） */
  {
    const { s, mk } = arena();
    const bc = mk('bc', BLOOD_CORE, 'B', 5, 5);
    const foe = mk('foe', 'militia', 'A', 5, 7); // 距离 2，贴身
    const r = prof('blood-core-deep').handler(ctxOf(s, bc));
    const acts = r.claim?.actions ?? [];
    check(
      '血核被贴身 → 先打（ATTACK 在第一位）',
      acts[0]?.type === 'ATTACK',
      JSON.stringify(acts),
    );
    const moved = acts.find((a) => a.type === 'MOVE');
    const closer =
      moved && moved.type === 'MOVE' ? Math.abs(moved.x - foe.x) + Math.abs(moved.y - foe.y) < 2 : false;
    check(
      '血核被贴身 → 往前压，不是后退（作者定：它血厚，不风筝）',
      closer,
      moved ? `挪到 ${moved.x},${moved.y}，与敌人距离 ${Math.abs((moved as { x: number }).x - foe.x) + Math.abs((moved as { y: number }).y - foe.y)}` : '没挪',
    );
  }

  /* 血核：射程外的敌人当看不见（作者定：只在射程内动手） */
  {
    const { s, mk } = arena();
    const bc = mk('bc', BLOOD_CORE, 'B', 5, 5);
    mk('foe', 'militia', 'A', 11, 5); // 距离 6：视野内、射程 3 外
    const r = prof('blood-core-deep').handler(ctxOf(s, bc));
    const acts = r.claim?.actions ?? [];
    check(
      '血核射程外的敌人当看不见：不出现 ATTACK',
      !acts.some((a) => a.type === 'ATTACK'),
      JSON.stringify(acts),
    );
  }

  /* 血核：没敌人 → 也走 claim，往暗影深处去 */
  {
    const { s, mk } = arena();
    const bc = mk('bc', BLOOD_CORE, 'B', 5, 5);
    mk('foe', 'militia', 'A', 18, 18);
    const r = prof('blood-core-deep').handler(ctxOf(s, bc));
    check('血核没敌人 → 也走 claim（不是加分插话）', r.claim !== undefined, JSON.stringify(r.claim ?? 'undefined'));
  }

  /*
   * 血核：两个相邻、没敌人 → 挪开后同类间距 ≥2 格。
   *
   * 注意这一段**必须有暗影**才验得出来：`deepestShadow()` 只在北京有暗影时
   * 才有落点。没有暗影时它返回空动作（"没有暗影可选，停着"），那是另一条路。
   */
  {
    const { s, mk } = arenaWithShadow();
    const bc = mk('bc', BLOOD_CORE, 'B', 5, 5);
    const bc2 = mk('bc2', BLOOD_CORE, 'B', 5, 6);
    mk('foe', 'militia', 'A', 18, 18);
    const r = prof('blood-core-deep').handler(ctxOf(s, bc));
    const moved = (r.claim?.actions ?? []).find((a) => a.type === 'MOVE');
    const apart =
      moved && moved.type === 'MOVE' ? Math.abs(moved.x - bc2.x) + Math.abs(moved.y - bc2.y) >= 2 : false;
    check('血核挪动后与同类距离 ≥2 格', apart, moved ? `挪到 ${moved.x},${moved.y}` : '没挪');
  }
}

/* ── 3.8 虫/诡异三个走 claim（2026-12-01）──────────────────────── */
section('3.8 虫与诡异 claim');
{
  const prof = (id: string) => unitAiProfileOf(id)!;

  /* 黑蝗：咬甲最厚的，也走 claim */
  {
    const { s, mk } = arena();
    const lc = mk('lc', BLACK_LOCUST, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 6);
    const r = prof('locust-swarm').handler(ctxOf(s, lc));
    check(
      '黑蝗射程内有敌人 → claim 里第一件事是打',
      r.claim !== undefined && r.claim.actions[0]?.type === 'ATTACK',
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 黑蝗：没有强敌时也要能挑出走位（`Math.min(...[])` 那个坑） */
  {
    const { s, mk } = arena();
    const lc = mk('lc', BLACK_LOCUST, 'B', 5, 5);
    mk('foe', 'militia', 'A', 18, 18); // atk 不够 30，不算"强敌"
    const r = prof('locust-swarm').handler(ctxOf(s, lc));
    check(
      '黑蝗场上没有"强敌"时 → 仍能挑出走位（不是 Infinity 塌掉）',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 黑茧：射程内有敌人就打；没有就 claim 空动作（别让总指挥处理建筑） */
  {
    const { s, mk } = arena();
    const cc = mk('cc', BLACK_COCOON, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 9);
    const r = prof('cocoon-nearest').handler(ctxOf(s, cc));
    check(
      '黑茧射程内有敌人 → 打最近的',
      r.claim !== undefined && r.claim.actions[0]?.type === 'ATTACK',
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }
  {
    const { s, mk } = arena();
    const cc = mk('cc', BLACK_COCOON, 'B', 5, 5);
    mk('foe', 'militia', 'A', 18, 18);
    const r = prof('cocoon-nearest').handler(ctxOf(s, cc));
    check(
      '黑茧射程内没目标 → claim 空动作（建筑不会动，别交给总指挥空转）',
      r.claim !== undefined && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 诡异：攻击模式打血最少的 */
  {
    const { s, mk } = arena();
    const un = mk('un', UNNAMABLE, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 7);
    const r = prof('unnamable-stalk').handler(ctxOf(s, un));
    check(
      '诡异满血（攻击模式）→ 打',
      r.claim !== undefined && r.claim.actions[0]?.type === 'ATTACK',
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /*
   * 诡异：**半血以下躲藏，而且一次都不出手**。
   *
   * 这一条是这一族最关键的：它带「无形」（`hidden: !acted`），
   * 一出手就现形、还会让被打的人获得「无形凝视」反过来打得中它。
   * 残血时"顺手打一下"是自毁，所以躲藏模式下必须**绝对不许攻击**。
   */
  {
    const { s, mk } = arena();
    const un = mk('un', UNNAMABLE, 'B', 5, 5);
    un.hp = Math.max(1, Math.round(s.unitTypes[UNNAMABLE]!.maxHp * 0.4));
    mk('foe', 'militia', 'A', 5, 7); // 就在射程内，诱惑它出手
    const r = prof('unnamable-stalk').handler(ctxOf(s, un));
    check(
      '诡异半血以下 → 切躲藏，**一条 ATTACK 都没有**（出手就现形）',
      r.claim !== undefined && !r.claim.actions.some((a) => a.type === 'ATTACK'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /*
   * 诡异：两个阈值不重叠（50% 进躲藏、90% 才出来）。
   *
   * 用一个 70% 的血量试两次：一次是"刚躲进去"（phase=hide），
   * 一次是"从没躲过"（phase 为空）。两次结论必须不同——
   * 这就是状态机存在的理由，光看血量分不出来。
   */
  {
    const { s, mk } = arena();
    const un = mk('un', UNNAMABLE, 'B', 5, 5);
    un.hp = Math.max(1, Math.round(s.unitTypes[UNNAMABLE]!.maxHp * 0.7));
    un.custom = { phase: 'hide' };
    mk('foe', 'militia', 'A', 5, 7);
    const r = prof('unnamable-stalk').handler(ctxOf(s, un));
    check(
      '血 70% 但 phase=hide → 继续躲藏（不到 90% 不出来）',
      r.claim !== undefined && !r.claim.actions.some((a) => a.type === 'ATTACK'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }
  {
    const { s, mk } = arena();
    const un = mk('un', UNNAMABLE, 'B', 5, 5);
    un.hp = Math.max(1, Math.round(s.unitTypes[UNNAMABLE]!.maxHp * 0.7));
    mk('foe', 'militia', 'A', 5, 7);
    const r = prof('unnamable-stalk').handler(ctxOf(s, un));
    check(
      '血 70% 且从没躲过 → 攻击模式（同一个血量，结论不同）',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'ATTACK'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }
}

/* ── 3.9 红尘仙走 claim（2026-12-01）───────────────────────────
 *
 * 作者定的关系：不该完全依赖仙帝 —— 和仙帝基本同一套循环，
 * 只是多一条"仙帝出门时自己也出门"；仙帝不出门就按自己的寿元来。
 */
section('3.9 红尘仙 claim');
{
  const prof = unitAiProfileOf('mortal-immortal-harvest')!;
  const MORTAL_MAX = 160; // 红尘仙寿元（和 AGING 表一致）

  /** 搭一个"仙帝在不在家"的场景 */
  const scene = (emperorAtHome: boolean, age: number) => {
    const { s, mk } = arenaWithShadow();
    const em = mk('em', EMPEROR, 'B', emperorAtHome ? 10 : 2, emperorAtHome ? 10 : 2);
    mk('sl', SLUMBER, 'B', 11, 10); // 沉眠地贴着 em
    const m = mk('m', MORTAL_IMMORTAL, 'B', 10, 10);
    m.age = age;
    mk('foe', 'militia', 'A', 10, 13);
    void em;
    return { s, m };
  };

  /* 仙帝在家、寿元充足（60）→ 休息 */
  {
    const { s, m } = scene(true, MORTAL_MAX - 60);
    const r = prof.handler(ctxOf(s, m));
    check(
      '红尘仙：仙帝在家、寿元 60 → 休息（不出战）',
      r.claim !== undefined && !r.claim.actions.some((a) => a.type === 'ATTACK'),
      r.claim?.reason ?? '没接管',
    );
  }

  /* 仙帝出门、寿元充足（60）→ 跟着出山 */
  {
    const { s, m } = scene(false, MORTAL_MAX - 60);
    const r = prof.handler(ctxOf(s, m));
    check(
      '红尘仙：仙帝出门、寿元 60 → 跟着出山（打人）',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'ATTACK'),
      r.claim?.reason ?? '没接管',
    );
  }

  /* 仙帝在家、自己的寿元见底（30 ≤ 32）→ 按自己的来，出山 */
  {
    const { s, m } = scene(true, MORTAL_MAX - 30);
    const r = prof.handler(ctxOf(s, m));
    check(
      '红尘仙：仙帝在家但自己寿元 30（≤32）→ 照样出山（按自己的来）',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'ATTACK'),
      r.claim?.reason ?? '没接管',
    );
  }

  /* 没有仙帝、寿元 30 → 自己出山 */
  {
    const { s, mk } = arenaWithShadow();
    mk('sl', SLUMBER, 'B', 11, 10);
    const m = mk('m', MORTAL_IMMORTAL, 'B', 10, 10);
    m.age = MORTAL_MAX - 30;
    mk('foe', 'militia', 'A', 10, 13);
    const r = prof.handler(ctxOf(s, m));
    check(
      '红尘仙：场上没有仙帝、自己寿元 30 → 出山',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'ATTACK'),
      r.claim?.reason ?? '没接管',
    );
  }

  /*
   * 阈值必须是**比例**不是绝对 40。
   *
   * 红尘仙寿元 160、登场 120（剩 40）。如果直接抄仙帝的"≤40 出山"，
   * 它一登场就永远在出山状态，等于没有"缩着"这一段。
   * 这条钉住"寿元 40 时它仍然在休息"。
   */
  {
    const { s, m } = scene(true, MORTAL_MAX - 40);
    const r = prof.handler(ctxOf(s, m));
    check(
      '红尘仙：寿元 40（仙帝会出山的数）→ 它仍在休息（自己的线是 32）',
      r.claim !== undefined && !r.claim.actions.some((a) => a.type === 'ATTACK'),
      r.claim?.reason ?? '没接管',
    );
  }
}

/* ── 3.10 裔系（2026-12-01）─────────────────────────────────────
 *
 * 裔系是唯一"分时期用两种表达方式"的一族：
 *   平时 → `{}`（交给总指挥，它就是来听指挥的）
 *   撤离期 → `claim`（整回合归我，一定要退）
 */
section('3.10 裔系 claim');
{
  const prof = unitAiProfileOf('heir-order')!;

  /* 平时：不接管 */
  {
    const { s, mk } = arena();
    const k = mk('k', KINDRED, 'B', 5, 5);
    mk('sl', SLUMBER, 'B', 12, 12);
    mk('foe', 'militia', 'A', 7, 7);
    const r = prof.handler(ctxOf(s, k));
    check(
      '裔系平时 → **不接管**（交给总指挥，它本来就是听指挥的）',
      r.claim === undefined,
      JSON.stringify(r.claim ?? '{}'),
    );
  }

  /* 撤离期：接管，往沉眠地退 */
  {
    const { s, mk } = arena();
    const k = mk('k', KINDRED, 'B', 5, 5);
    k.custom = { retreatUntil: s.turn + 20 };
    mk('sl', SLUMBER, 'B', 12, 12);
    mk('foe', 'militia', 'A', 7, 7);
    const r = prof.handler(ctxOf(s, k));
    check(
      '裔系撤离期 → 接管并往沉眠地走',
      r.claim !== undefined && r.claim.actions.some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim ?? '{}'),
    );
  }

  /*
   * 撤离期、没有沉眠地 → 退而求其次沉进暗影。
   *
   * 这一条是必要的兜底：裔系自己只投下 1 格暗影，站在空地上时
   * "最深处"就是脚下，不给兜底它会站着"撤离"，看起来像卡住。
   */
  {
    const a = arenaWithShadyCorner();
    const k = a.mk('k', KINDRED, 'B', 10, 10);
    k.custom = { retreatUntil: a.s.turn + 20 };
    a.mk('foe', 'militia', 'A', 12, 12);
    const r = prof.handler(ctxOf(a.s, k));
    check(
      '裔系撤离期、没有沉眠地 → 沉进暗影',
      r.claim !== undefined && r.claim.actions.some((x) => x.type === 'MOVE'),
      JSON.stringify(r.claim ?? '{}'),
    );
  }

  /*
   * 撤离期、什么都没有 → **接管但站着不动**。
   *
   * 关键：这一支不能返回 `{}`。撤`{}` 是"我没意见"，总指挥会把它推回那座城——
   * 而"别回那座城"正是撤离的全部意义。宁可站着。
   */
  {
    const { s, mk } = arena();
    const k = mk('k', KINDRED, 'B', 5, 5);
    k.custom = { retreatUntil: s.turn + 20 };
    mk('foe', 'militia', 'A', 7, 7);
    const r = prof.handler(ctxOf(s, k));
    check(
      '裔系撤离期、无处可退 → 接管但不动（**不能放手给总指挥**）',
      r.claim !== undefined && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? '{}'),
    );
  }
}

/* ── 3.11 仆系三条 profile 拆开（2026-12-01）───────────────────
 *
 * 傀儡师 / 勾魂使 / 血医 原来共用 `servant-hang-back`，实测行为一模一样
 * （都只是"打最近的敌人"）。但三个角色差得很远：
 *   傀儡师 兵工厂  勾魂使 控场者  血医 奶妈
 * 拆成三条后各管各的，断言按"职责"验，不按"分数"验。
 */
section('3.11 仆系三条');
{
  const pidOf = (t: string) => unitAiProfileOf(arena().s.unitTypes[t]!.aiProfile!)!;

  /* 傀儡师：遇人堆要躲，而且躲的动作排在打前面 */
  {
    const { s, mk } = arena();
    const pm = mk('pm', PUPPET_MASTER, 'B', 5, 5);
    mk('f1', 'militia', 'A', 4, 5);
    mk('f2', 'militia', 'A', 3, 5);
    mk('f3', 'militia', 'A', 4, 6);
    const r = pidOf(PUPPET_MASTER).handler(ctxOf(s, pm));
    const acts = r.claim?.actions ?? [];
    check(
      '傀儡师遇人堆 → 第一条动作是躲（兵工厂先保命）',
      acts[0]?.type === 'MOVE',
      JSON.stringify(acts),
    );
  }

  /* 傀儡师：护主时放弃龟缩 */
  {
    const { s, mk } = arena();
    const pm = mk('pm', PUPPET_MASTER, 'B', 5, 5);
    mk('em', EMPEROR, 'B', 6, 5);
    mk('foe', 'militia', 'A', 7, 5);
    const r = pidOf(PUPPET_MASTER).handler(ctxOf(s, pm));
    check(
      '傀儡师护主（仙帝 3 格内被贴）→ 不躲，先打',
      (r.claim?.actions ?? []).some((a) => a.type === 'ATTACK'),
      JSON.stringify(r.claim ?? 'undefined'),
    );
  }

  /* 勾魂使：先走位再打（站好能隐身的位置比多打一下值钱） */
  {
    const { s, mk } = arena();
    const sh = mk('sh', SOUL_HOOKER, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 7);
    const r = pidOf(SOUL_HOOKER).handler(ctxOf(s, sh));
    const acts = r.claim?.actions ?? [];
    check(
      '勾魂使 → 先走位、后打（MOVE 在 ATTACK 前面）',
      acts[0]?.type === 'MOVE' && acts.some((a) => a.type === 'ATTACK'),
      JSON.stringify(acts),
    );
  }

  /* 勾魂使：往远处的敌人潜（6 格内才拉得动人） */
  {
    const { s, mk } = arena();
    const sh = mk('sh', SOUL_HOOKER, 'B', 2, 5);
    mk('foe', 'militia', 'A', 10, 5);
    const r = pidOf(SOUL_HOOKER).handler(ctxOf(s, sh));
    const moved = (r.claim?.actions ?? []).find((a) => a.type === 'MOVE');
    const closer = moved && moved.type === 'MOVE' ? moved.x > 2 : false;
    check(
      '勾魂使 → 朝远处的敌人潜（离得近才拉得动）',
      closer,
      moved ? `走到 ${moved.x},${moved.y}` : '没走',
    );
  }

  /*
   * 血医：**双向的血**（作者 2026-12-01 定）。
   *
   * 对自己人是续航，对敌人是收割。三条断言分别钉住：
   *   · 敌人多就朝敌人去（收割那一半）
   *   · 自己人快被毒死就躲开（不能主动处决自己人）
   *   · 满血目标不算收益（治不了也毒不了）
   */

  /* 受伤的敌人比受伤的自己人更值钱 → 朝敌人去 */
  {
    const { s, mk } = arena();
    const md = mk('md', BLOOD_MEDIC, 'B', 5, 5);
    for (const x of [9, 10, 11]) {
      const e = mk(`e${x}`, 'militia', 'A', x, 5);
      e.hp = 10; // militia maxHp 30，缺 20
    }
    const own = mk('own', BRONZE_GUARD, 'B', 1, 5);
    own.hp = 40; // 缺 60
    const r = pidOf(BLOOD_MEDIC).handler(ctxOf(s, md));
    const moved = (r.claim?.actions ?? []).find((a) => a.type === 'MOVE');
    check(
      '血医：3 个伤敌 vs 1 个伤己 → 朝敌人那边去（收割那一半）',
      !!moved && moved.type === 'MOVE' && moved.x > 5,
      moved ? `走到 ${moved.x},${moved.y}` : '没走',
    );
  }

  /* 自己人快被毒死 → 必须躲开（不能主动处决自己人） */
  {
    const { s, mk } = arena();
    const md = mk('md', BLOOD_MEDIC, 'B', 5, 5);
    const dying = mk('dying', BRONZE_GUARD, 'B', 6, 5);
    dying.hp = 20;
    /* 影蚀之血已积 45（> 100×0.3=30），再治一下就炸 */
    dying.custom = { shadowBlood: 45 };
    const r = pidOf(BLOOD_MEDIC).handler(ctxOf(s, md));
    const moved = (r.claim?.actions ?? []).find((a) => a.type === 'MOVE');
    check(
      '血医：自己人快被毒死 → 主动挪开（负收益要躲）',
      !!moved,
      JSON.stringify(r.claim?.actions ?? []),
    );
  }

  /*
   * 满血目标不算收益。
   *
   * 光环治的是"已失去血量的一半"——满血的人治不了，也就毒不了。
   * 这一条是踩过的坑：测试里拿 `hp=30` 的 militia 当"伤员"，
   * 但 militia 的 maxHp 就是 30，那是**满血**，收益自然是 0。
   */
  {
    const { s, mk } = arena();
    const md = mk('md', BLOOD_MEDIC, 'B', 5, 5);
    mk('full', BRONZE_GUARD, 'B', 6, 5); // 满血
    const r = pidOf(BLOOD_MEDIC).handler(ctxOf(s, md));
    check(
      '血医：周围都是满血 → 不乱动（满血治不了也毒不了）',
      !(r.claim?.actions ?? []).some((a) => a.type === 'MOVE'),
      JSON.stringify(r.claim?.actions ?? []),
    );
  }

  /*
   * ── 傀儡系三条（2026-12-01 从 servant-advance 拆出来）──────────
   *
   * 青铜卫 肉盾 / 暗影卫 空袭 / 号卫 炮台。傀儡残躯是死物（move 0 / atk 0），
   * 本来就没挂 profile，这里不动它。
   */

  /* 青铜卫：肉盾**不因为人堆后退**（原来那条"不和同类挤"是给脆皮的） */
  {
    const { s, mk } = arena();
    const bg = mk('bg', BRONZE_GUARD, 'B', 5, 5);
    mk('f1', 'militia', 'A', 4, 5);
    mk('f2', 'militia', 'A', 3, 5);
    mk('f3', 'militia', 'A', 4, 6);
    const r = pidOf(BRONZE_GUARD).handler(ctxOf(s, bg));
    const moved = (r.claim?.actions ?? []).find((a) => a.type === 'MOVE');
    const fled = moved && moved.type === 'MOVE' ? moved.x > 5 : false;
    check(
      '青铜卫遇人堆 → **不后退**（肉盾不退）',
      !fled,
      moved ? `走到 ${moved.x},${moved.y}` : '没走',
    );
  }

  /* 暗影卫：往经济兵那边抄（绕后偷袭） */
  {
    const { s, mk } = arena();
    const sg = mk('sg', SHADOW_GUARD, 'B', 5, 5);
    /* 敌人必须在**视野 6 内**（放在 7 格外就看不见，它会"没有目标"） */
    mk('foe', 'militia', 'A', 10, 5);
    const r = pidOf(SHADOW_GUARD).handler(ctxOf(s, sg));
    const moved = (r.claim?.actions ?? []).find((a) => a.type === 'MOVE');
    check(
      '暗影卫 → 朝远处的目标潜（绕后）',
      !!moved && moved.type === 'MOVE' && moved.x > 5,
      moved ? `走到 ${moved.x},${moved.y}` : JSON.stringify(r.claim?.actions ?? []),
    );
  }

  /* 号卫：满血 + 敌人在射程内 → **只轰不撤**（作者定：先轰，挨打才撤） */
  {
    const { s, mk } = arena();
    const hg = mk('hg', HORN_GUARD, 'B', 5, 5);
    mk('foe', 'militia', 'A', 5, 7);
    const r = pidOf(HORN_GUARD).handler(ctxOf(s, hg));
    const acts = r.claim?.actions ?? [];
    check(
      '号卫满血 + 敌人在射程内 → 只轰不撤',
      acts[0]?.type === 'ATTACK' && !acts.some((a) => a.type === 'MOVE'),
      JSON.stringify(acts),
    );
  }

  /* 号卫：挨过打 + 敌人贴近 → 后撤再轰 */
  {
    const { s, mk } = arena();
    const hg = mk('hg', HORN_GUARD, 'B', 5, 5);
    hg.hp = Math.floor(s.unitTypes[HORN_GUARD]!.maxHp / 2);
    mk('foe', 'militia', 'A', 5, 7);
    const r = pidOf(HORN_GUARD).handler(ctxOf(s, hg));
    const acts = r.claim?.actions ?? [];
    check(
      '号卫挨了打 + 敌人贴近 → 先撤再轰',
      acts[0]?.type === 'MOVE' && acts.some((a) => a.type === 'ATTACK'),
      JSON.stringify(acts),
    );
  }

  /* 三条确实是三条不同的 profile（防止哪天又被合回去） */
  {
    const a = arena().s;
    const ids = [BRONZE_GUARD, SHADOW_GUARD, HORN_GUARD].map((t) => a.unitTypes[t]!.aiProfile);
    check(
      '青铜卫 / 暗影卫 / 号卫 各自有独立的 profile',
      new Set(ids).size === 3,
      ids.join(' / '),
    );
  }

  /* 傀儡残躯是死物，不挂 profile（挂了只会白烧 handler） */
  {
    const a = arena().s;
    check(
      '傀儡残躯不挂 aiProfile（move 0 / atk 0 的死物）',
      !a.unitTypes[PUPPET_WRECK]?.aiProfile,
      String(a.unitTypes[PUPPET_WRECK]?.aiProfile),
    );
  }

  /* 三条确实是三条不同的 profile（防止哪天又被合回去） */
  {
    const a = arena().s;
    const ids = [PUPPET_MASTER, SOUL_HOOKER, BLOOD_MEDIC].map((t) => a.unitTypes[t]!.aiProfile);
    check(
      '傀儡师 / 勾魂使 / 血医 各自有独立的 profile',
      new Set(ids).size === 3,
      ids.join(' / '),
    );
  }
}

/* ── 3.12 暗影半径表（2026-12-01 从核心类型挪出来）─────────────────
 *
 * `shadowRadius` 原来住在核心的 `UnitTypeDef` 里，但它只有黑暗动乱会用。
 * 现在它是本包自己的一张表 `SHADOW_RADIUS_OF`。
 *
 * 这组断言钉三件事：
 *   · 表里有的兵，铺出来的菱形面积 = 2r²+2r+1；
 *   · **黑蝗的 r=0 要铺 1 格**（脚下那一格），不能当成"没有暗影"；
 *   · 表里没有的兵，一格都不铺。
 */
section('3.12 暗影半径表');
{
  /** 一个半径 r 的曼哈顿菱形有多少格 */
  const diamond = (r: number): number => 2 * r * r + 2 * r + 1;

  const cases: Array<[string, number]> = [
    ['corpse-emperor', 8],
    ['shade', 2],
    ['unnamable', 6],
    ['funerary-urn', 10],
    ['kindred', 1],
    ['black-locust', 0],
  ];
  for (const [type, r] of cases) {
    const { s } = arena();
    s.units = [
      { id: 'u1', type, owner: 'A', x: 10, y: 10, hp: s.unitTypes[type]!.maxHp, kills: 0, moved: false, acted: false } as Unit,
    ];
    refreshShadow(s);
    const got = (s.overlays?.[SHADOW_KEY] ?? []).length;
    check(
      `${s.unitTypes[type]!.name}（半径 ${r}）铺出 ${diamond(r)} 格`,
      got === diamond(r),
      `实际 ${got}`,
    );
  }

  /* 表里没有的兵：一格都不铺 */
  {
    const { s, mk } = arena();
    s.units = [];
    mk('m', 'militia', 'A', 10, 10);
    refreshShadow(s);
    check(
      '表里没有的兵种（民兵）不铺暗影',
      (s.overlays?.[SHADOW_KEY] ?? []).length === 0,
      `实际 ${(s.overlays?.[SHADOW_KEY] ?? []).length} 格`,
    );
  }
}

/* ── 3.13 traits 袋（2026-12-01：数值从独立表搬进兵种定义）──────────
 *
 * `dark-turmoil:erosion` 和 `dark-turmoil:shadow` 现在写在 `UnitTypeDef.traits` 上。
 * 这组断言钉住**"没有这个 trait" 和 "0" 是两件事**——
 * 尤其是黑蝗的 shadow=0（只投脚下那一格），不能被当成"没有暗影"。
 */
section('3.13 traits 袋');
{
  const a = arena().s;
  const tr = (t: string): Record<string, unknown> => (a.unitTypes[t]?.traits ?? {}) as Record<string, unknown>;

  const shade = tr('shade');
  check(
    '暗影的 traits 里 erosion=4、shadow=2',
    shade['dark-turmoil:erosion'] === 4 && shade['dark-turmoil:shadow'] === 2,
    JSON.stringify(shade),
  );

  /* 黑蝗：shadow 存在且 = 0（不是"没有"） */
  const locust = tr('black-locust');
  check(
    '黑蝗的 shadow trait 存在且 = 0（不能当成"没有暗影"）',
    'dark-turmoil:shadow' in locust && locust['dark-turmoil:shadow'] === 0,
    JSON.stringify(locust),
  );

  /* 没挂 traits 的兵：两个键都不存在 */
  check(
    '民兵没有任何 dark-turmoil trait',
    !('dark-turmoil:erosion' in tr('militia')) && !('dark-turmoil:shadow' in tr('militia')),
    JSON.stringify(tr('militia')),
  );

  /* 暗蚀为 0 的兵（淤血）写了 0，和"没写"效果一样但数据上分得开 */
  check(
    '淤血的 erosion 显式写 0',
    tr('blood-pool')['dark-turmoil:erosion'] === 0,
    JSON.stringify(tr('blood-pool')),
  );
}

/* ── 3.14 知识污染的门槛（2026-12-01 从"6 级修士"换成四条线）───────
 *
 * 原来判 `custom.rank >= 6`，但 `rank` 只有修真单位会写，
 * 非修士永远是 0 —— 等于"只有修士能抗"，别的扩展出了数值怪也白搭。
 *
 * 现在看核心的四个基础属性：血量 / 攻击 / 射程 / 视野（**不看护甲**）。
 * 这组断言钉住三件事：
 *   · 四条线都对得上；
 *   · 全游戏只有仙帝和红尘仙过线（作者明确接受）；
 *   · 判的是**兵种定义**，不是当前血量——残血的坦克该免疫还是免疫。
 */
section('3.14 知识污染门槛');
{
  const a = arena().s;
  const GATE = { hp: 400, atk: 42, range: 2, vision: 5 };
  const defOk = (t: string): boolean => {
    const d = a.unitTypes[t];
    if (!d) return false;
    return d.maxHp >= GATE.hp && d.atk >= GATE.atk && d.range >= GATE.range && d.vision >= GATE.vision;
  };

  check('尸骸仙帝过线', defOk(EMPEROR), '');
  check('红尘仙过线', defOk('mortal-immortal'), '');
  check('影主不过线（220 血 / 40 攻）', !defOk(SHADOW_LORD), '');
  check('坦克不过线（视野只有 4）', !defOk('tank'), '');
  check('民兵不过线', !defOk('militia'), '');

  /* 全量：只有 2 个兵种过线 */
  const pass = Object.keys(a.unitTypes).filter(defOk);
  check(
    '全兵种里只有 2 个过线',
    pass.length === 2,
    `实际 ${pass.length} 个：${pass.map((t) => a.unitTypes[t]!.name).join('、')}`,
  );
}

/* ── 3.15 衰败：真的会掉血（2026-12-01 补）─────────────────────────
 *
 * 【这条是补的疏漏】初版只测了"能力挂上了"，**没测它真的扣血**。
 * 结果 `hurtPhysical(..., { pierce: true })` 的护甲仍然吃一半
 * （`floor(armor/2)`），暗影护甲 16 → 每回合衰减 1 被完全吃掉，
 * 衰败一点效果都没有，而探针全绿。
 *
 * 现在钉三件事：
 *   · 血量确实在掉；
 *   · **护甲挡不住衰败**（高护甲的兵该掉多少还是多少）；
 *   · 会老死。
 */
section('3.15 衰败真的会掉血');
{
  /* 暗影（护甲 16）——如果衰败被护甲吃掉，这里会一直不掉血 */
  const a = arena();
  const u = a.mk('d', SHADE, 'A', 10, 10);
  const hp0 = u.hp;
  let cur = a.s;
  /* 让 A 自己结束回合：能力钩子只对"结束回合的一方"跑 */
  for (let i = 0; i < 3; i += 1) {
    cur.current = 'A';
    const e = applyAction(cur, { type: 'END_TURN' });
    if (!e.ok) break;
    cur = e.state;
    cur.current = 'A';
    const e2 = applyAction(cur, { type: 'END_TURN' });
    if (!e2.ok) break;
    cur = e2.state;
  }
  const after = cur.units.find((x) => x.id === u.id);
  check(
    '暗影（护甲 16）的衰败没有被护甲吃掉',
    !!after && after.hp < hp0,
    after ? `血 ${hp0} → ${after.hp}` : '已经不在了',
  );

  /* 老死：推到够久。B 要留个兵陪跑，否则第一回合就判 A 赢、对局结束。 */
  let c2 = a.s;
  c2.units = [{ ...u, hp: hp0 } as Unit, { id: 'keep-b', type: 'militia', owner: 'B', x: 21, y: 20, hp: a.s.unitTypes['militia']!.maxHp, kills: 0, moved: false, acted: false } as Unit];
  for (let i = 0; i < 40 && c2.units.some((x) => x.id === u.id); i += 1) {
    c2.current = 'A';
    const e = applyAction(c2, { type: 'END_TURN' });
    if (!e.ok) break;
    c2 = e.state;
  }
  check('推够回合之后被衰败熬死', !c2.units.some((x) => x.id === u.id), '');
}

/* ── 3.16 面板只印"有变量"的那几行（2026-12-01）───────────────────
 *
 * 作者反馈：面板上一堆纯名字（化血、勾魂、化影…），把真正该看的数字埋掉了。
 * 能力名和通用说明由核心统一印一次，扩展这边**只该印带数值的**。
 *
 * 钉两件事：
 *   · 面板行数很少（仙帝从 17 行降到 5 行）；
 *   · **衰败必须在面板上出现**——它是新能力，之前忘了登记到
 *     `PACK_ABILITIES`，面板上什么都不显示。
 */
section('3.16 面板只印有变量的');
{
  const a = arena();
  const panel = (type: string): string[] => {
    const def = a.s.unitTypes[type]!;
    const u: Unit = { id: 'p', type, owner: 'C', x: 8, y: 8, hp: def.maxHp, kills: 0, moved: false, acted: false, age: 2 };
    a.s.units = [u];
    return DARK_TURMOIL.hooks.getUnitPanelLines?.({ state: a.s, unit: u }) ?? [];
  };

  const emp = panel(EMPEROR);
  check('仙帝面板不超过 6 行（原 17 行）', emp.length <= 6, `实际 ${emp.length} 行`);
  check(
    '仙帝面板没有纯能力名（每行都带冒号和数值）',
    emp.every((l) => l.includes('：') || l.includes('（')),
    emp.join(' / '),
  );

  /* 衰败必须印出来（这条是防"忘记登记到 PACK_ABILITIES"） */
  const shadeLines = panel(SHADE);
  check(
    '暗影面板上有「衰败」',
    shadeLines.some((l) => l.includes('衰败')),
    shadeLines.join(' / '),
  );

  /* 影主没有衰败：不该出现 */
  check(
    '影主面板上没有「衰败」',
    !panel(SHADOW_LORD).some((l) => l.includes('衰败')),
    '',
  );
}

/* ── 3.17 黑暗动乱 × 浓雾蔽野：暗影会抹掉记忆（2026-12-01）─────────
 *
 * 两个扩展同时开时，暗影格里的"我记得这里是什么"一律作废，
 * 那格退化成"未探明"——和从没去过长得一模一样。
 *
 * 钉三件事：
 *   · 暗影格没有记忆；
 *   · **非暗影格的记忆照常保留**（不能一删了之）；
 *   · 只开黑暗动乱、不开浓雾时，记忆行为完全不变。
 */
section('3.17 暗影抹掉记忆');
{
  /*
   * 【注意】抹记忆发生在 **`refreshMemory`（回合末）**，不是 `playerView`。
   *
   * 第一版写在 `playerView` 里（"暗影格别算进记忆"），有个致命的洞：
   * **暗影一移开，那格又变回可见** —— 玩家立刻能反推出"刚才那里有诡异"。
   * 现在改成回合末**主动删除**，删掉就是"从没探索过"，之后走正常开视野流程。
   */
  const CELL = 10 * 20 + 10; // (10,10)
  const mk = (exps: string[]) => {
    const s = createMatch(
      { ...DEFAULT_CONFIG, size: 20, startEra: 6, aiAlly: false, aiOpponent: false, expansionIds: exps } as never,
      11,
    );
    s.fog = true;
    /* 玩家站在 (10,5)，视野 6 —— 正好看得见 (10,10)，所以正常会记住它 */
    s.units = [
      { id: 'a1', type: SHADE, owner: 'A', x: 10, y: 5, hp: 30, kills: 0, moved: false, acted: false, age: 2 } as Unit,
    ];
    s.current = 'A';
    return s;
  };
  const has = (s: GameState): boolean => CELL in (((s.memory.A as { tiles?: Record<number, unknown> }).tiles) ?? {});
  const BASE = ['dark-turmoil', 'cultivation', 'era-arms', 'naval', 'air'];
  const BOTH = [...BASE, 'blackout'];

  /* 基准：没有暗影时，看得见就该记住 */
  const base = mk(BOTH);
  refreshMemory(base);
  check('基准：看得见就记住', has(base), '');

  /* 暗影盖住 → 记忆被抹掉 */
  const hit = mk(BOTH);
  refreshMemory(hit); // 先记住
  hit.overlays = { shadow: [CELL] };
  refreshMemory(hit);
  check('暗影盖住 → 记忆被抹掉', !has(hit), '');

  /*
   * 暗影移开、**人还站在旁边看着** → 该重新记住。
   * 这是作者要的"走正常的开视野流程"，不是"永久封死"。
   */
  const back = mk(BOTH);
  refreshMemory(back);
  back.overlays = { shadow: [CELL] };
  refreshMemory(back);
  back.overlays = { shadow: [] };
  refreshMemory(back);
  check('暗影移开、人还在旁边 → 重新记住', has(back), '');

  /*
   * **修复的核心**：人走开之后再被暗影抹一次，然后暗影走了、人也没回去
   * → 那格必须**一直黑**。
   *
   * 这就是原来那个洞：只做"暗影在时不写"的话，暗影一移开就会重新写进去，
   * 玩家能直接反推出"刚才那里有诡异"。
   */
  const lost = mk(BOTH);
  refreshMemory(lost);
  /* 人走远（视野罩不到 (10,10)） */
  lost.units[0] = { ...lost.units[0], x: 2, y: 2 } as Unit;
  lost.overlays = { shadow: [CELL] };
  refreshMemory(lost);
  lost.overlays = { shadow: [] };
  refreshMemory(lost);
  check('人走开 + 被抹过 + 暗影走了 → 一直黑（不会凭空恢复）', !has(lost), '');

  /*
   * 只开黑暗动乱、不开浓雾：**根本不做地图记忆**（`terrainHidden` 是 false），
   * 所以这里断言的是"没记忆可抹"，而不是"记住了"。
   */
  const solo = mk(BASE);
  refreshMemory(solo);
  solo.overlays = { shadow: [CELL] };
  refreshMemory(solo);
  check('只开黑暗动乱：根本不记地形（行为不变）', !has(solo), '');
}

/* ── 3.18 帝骸渡：锁浓雾 / 禁血战 / 开局点灯（2026-12-01）────────────
 *
 * 作者要的三件事：
 *   · 这一关**必须开浓雾蔽野**、**不许开血战**；
 *   · 前 5 回合点亮河左岸（发展窗口）；
 *   · 灯灭时打一句"黑暗正在笼罩"。
 *
 * 这组断言钉的是"配好了没有"，不是"渲染出来什么样"——
 * 渲染那条已经由 `3.17`（暗影抹记忆）守着了。
 */
section('3.18 帝骸渡的扩展与开局点灯');
{
  const lvl = LEVELS.find((l) => l.id === 'level:bone-sea');
  check('找得到「帝骸渡」', !!lvl, '');
  check('require 里有 blackout', (lvl?.expansions?.require ?? []).includes('blackout'), '');
  check('forbid 里有 bloodbath', (lvl?.expansions?.forbid ?? []).includes('bloodbath'), '');

  /* 开局点灯那条事件：亮的是**河左岸**（x 0~28，全高 64 行），亮 15 次行动 */
  const light = (lvl?.events ?? []).find((e) => e.id === 'first-light');
  check('有 first-light 事件', !!light, '');
  const reveals = (light?.do ?? []).filter((a) => a.kind === 'reveal') as Array<{
    kind: 'reveal';
    zone: { x0: number; y0: number; x1: number; y1: number };
    turns?: number;
  }>;
  check('first-light 点了一片区域', reveals.length === 1, `实际 ${reveals.length}`);
  /*
   * 亮的是**河左边**：x 0~28（河在 29~44），全高 0~63。
   *
   * 之前按"上下各一半"写，两片加起来正好是整张图 —— 等于开局没雾，
   * 作者 2026-12-01 指出要改成只亮左岸。
   */
  check(
    '亮的是河左岸 x 0~28、全高',
    reveals.every((r) => r.zone.x0 === 0 && r.zone.x1 === 28 && r.zone.y0 === 0 && r.zone.y1 === 63),
    reveals.map((r) => `x${r.zone.x0}~${r.zone.x1} y${r.zone.y0}~${r.zone.y1}`).join(' / '),
  );
  /*
   * 15 = 三家 × 5 回合。写 10 会在第 11 次行动就熄灯（实测只亮了不到 4 回合），
   * 写 1 的话另外两家连轮都轮不到——这条数字是有来处的，别随手改。
   */
  check('亮了 15 次行动（三家 × 5 回合）', reveals.every((r) => r.turns === 15), '');

  /* 氛围战报 */
  const dark = (lvl?.events ?? []).find((e) => e.id === 'dark-closing');
  check('有「黑暗正在笼罩」那条战报', !!dark, '');
  const say = (dark?.do ?? []).find((a) => a.kind === 'log' || a.kind === 'card') as { text?: string } | undefined;
  check('战报文案里有「黑暗正在笼罩」', (say?.text ?? '').includes('黑暗正在笼罩'), say?.text ?? '');
}

/* ── 4. 不成系：黑蝗繁殖 / 无形 / 无形凝视 ─────────────────────── */
section('4 黑蝗与诡异');
{
  const { s, mk } = arena();
  mk('cocoon', BLACK_COCOON, 'B', 10, 10); // 提供暗影
  mk('l1', BLACK_LOCUST, 'B', 11, 10);
  mk('l2', BLACK_LOCUST, 'B', 12, 10);
  refreshShadow(s);
  const before = s.units.filter((u) => u.type === BLACK_LOCUST).length;
  check('条件满足就繁殖', endTurnOf(s, 'B').units.filter((u) => u.type === BLACK_LOCUST).length > before);

  const fog = arena();
  fog.s.fog = true;
  const un = fog.mk('un', UNNAMABLE, 'B', 10, 10);
  check('无形：没出手时对面看不见', isHiddenFrom(fog.s, un, 'A'));
  un.acted = true;
  check('出手之后现形', !isHiddenFrom(fog.s, un, 'A'));

  // 诡异在空中层：地面兵要射程 2 才够得着（处刑者正好是 2）
  const gaze = arena();
  const un2 = gaze.mk('un', UNNAMABLE, 'B', 10, 10);
  gaze.mk('hit', 'probe-killer', 'A', 10, 11);
  gaze.s.current = 'A';
  const hp0 = un2.hp;
  const r = applyAction(gaze.s, { type: 'ATTACK', unitId: 'hit', targetId: 'un' });
  check('没被它打过的人打它：这一下打空', r.ok && r.state.units.find((u) => u.id === 'un')!.hp === hp0, r.ok ? '' : r.reason);
}

/* ── 5. 卫系：残躯复活 / 留食 / 断传承 ────────────────────────── */
section('5 卫系');
{
  const { s, mk } = arena();
  const guard = mk('g', BRONZE_GUARD, 'B', 10, 10);
  guard.hp = 1;
  mk('killer', 'probe-killer', 'A', 10, 11);
  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: 'killer', targetId: 'g' });
  check('机关倒下留一具残躯', r.ok && r.state.units.some((u) => u.type === 'puppet-wreck'), r.ok ? '' : r.reason);
  if (r.ok) {
    r.state.units.push({ id: 'sh', type: SHADE, owner: 'B', x: 11, y: 10, hp: 30, kills: 0, moved: false, acted: false } as Unit);
    const t = beginTurnOf(r.state, 'B');
    check('残躯吸到暗影后半血站回来', t.units.some((u) => u.type === BRONZE_GUARD && u.hp > 0));
  }

  const few = arena();
  few.mk('g', BRONZE_GUARD, 'B', 8, 8);
  for (let i = 0; i < 2; i += 1) few.mk(`eco${i}`, 'lumberjack', 'A', 9 + i, 8);
  few.s.current = 'B';
  const r2 = applyAction(few.s, { type: 'ATTACK', unitId: 'g', targetId: 'eco0' });
  check('视野里只剩 2 个经济单位：不肯下口', !r2.ok && r2.reason.includes('留食'), r2.ok ? '居然打了' : r2.reason);

  const raze = arena();
  // 城在 (0,0) 占 2×2；青铜卫射程 1，站在城外这一格才够得着
  raze.mk('g', BRONZE_GUARD, 'B', 2, 0);
  raze.s.cities.find((c) => c.id === 'ca')!.hp = 1;
  raze.s.current = 'B';
  const r3 = applyAction(raze.s, { type: 'SIEGE', unitId: 'g', cityId: 'ca' });
  check('破城时那座城掉一级', r3.ok && r3.state.cities.find((c) => c.id === 'ca')!.era === 5, r3.ok ? String(r3.state.cities.find((c) => c.id === 'ca')!.era) : r3.reason);
}

/* ── 6. 仆系：傀儡制造 / 勾魂 / 增生光环 ──────────────────────── */
section('6 仆系');
{
  const { s, mk } = arena();
  mk('maker', PUPPET_MASTER, 'B', 10, 10);
  let cur = s;
  for (let i = 0; i < 3; i += 1) cur = beginTurnOf(cur, 'B');
  check('傀儡师第 3 回合造出第一具', cur.units.filter((u) => u.type === BRONZE_GUARD).length === 1);

  const pull = arena();
  const hooker = pull.mk('h', SOUL_HOOKER, 'B', 10, 10);
  refreshShadow(pull.s);
  /* 勾魂把人拉向「暗影最深处」——那是暗影菱形里离边缘最远的那格（就是勾魂使自己脚下）。
   * 被拉的人只有 1 次 MOVE 能走到那儿： 原来摆在 (10,13)、离最深 (10,10) 3 格，militia 移动力 2
   * 够不着 → 拉不动，是测不到而非规则坏。摆在 (10,11) 紧邻最深格即可。 */
  const victim = pull.mk('v', 'militia', 'A', 10, 11);
  const before = dist(victim, hooker);
  /* 勾魂在「被拉的那个单位自己回合开始」时结算（2026-12-22），所以要让 B 结束回合、轮到 A 开始。 */
  check('勾魂：没动过的人被拽过去', dist(endTurnOf(pull.s, 'B').units.find((u) => u.id === 'v')!, hooker) < before);

  const heal = arena();
  heal.mk('medic', BLOOD_MEDIC, 'B', 10, 10);
  heal.mk('tank', 'probe-killer', 'A', 11, 10).hp = 200;
  let h = beginTurnOf(heal.s, 'B');
  const tank = h.units.find((u) => u.id === 'tank')!;
  check('治疗的同时积下影蚀之血', tank.hp > 200 && Number(tank.custom?.shadowBlood ?? 0) > 0, `${tank.hp} / ${String(tank.custom?.shadowBlood)}`);
  let died = false;
  for (let i = 0; i < 30 && !died; i += 1) {
    h = beginTurnOf(h, 'B');
    died = !h.units.some((u) => u.id === 'tank');
  }
  check('污染积满后化成血肉与暗影', died && h.units.some((u) => u.type === FLESH) && h.units.some((u) => u.type === SHADE));
}

/* ── 7. 裔系：避城 / 归附 ─────────────────────────────────────── */
section('7 裔系');
{
  const { s, mk } = arena();
  mk('kid', KINDRED, 'B', 3, 3); // 要站在城的视野内（视野 6），不然它"看不见"
  s.cities.find((c) => c.id === 'ca')!.era = 3;
  const t = beginTurnOf(s, 'B');
  /* 撤离期按「自己的回合数」seatTurn 算（2026-12-18 C7），不是行动序号 turn。 */
  check('看到时代 ≤3 的敌城就进入撤离期', Number(t.units.find((u) => u.id === 'kid')!.custom?.retreatUntil ?? 0) > (t.seatTurn?.B ?? 0));

  const conv = arena();
  conv.mk('kid', KINDRED, 'B', 5, 5);
  let c = beginTurnOf(conv.s, 'B');
  c = beginTurnOf(c, 'B');
  check('场上没有仆系时，眷属两回合归附', c.units.find((u) => u.id === 'kid')!.type !== KINDRED);
}

/* ── 8. 骨灰罐与成帝碑 ───────────────────────────────────────── */
section('8 三件');
{
  const { s, mk } = arena();
  mk('urn', FUNERARY_URN, 'B', 10, 10);
  const em = mk('em', EMPEROR, 'B', 10, 11);
  em.custom = { lifespan: 200, dtInit: 1 };
  em.age = 199;
  abilityApi.killUnit(s, em, undefined, '测试');
  const born = s.units.find((u) => u.type === EMPEROR);
  check('仙帝倒下后从罐子里回来', !!born);
  check('回来时年龄清零、上限减半', (born?.age ?? -1) === 0 && born!.hp < (s.unitTypes[EMPEROR]?.maxHp ?? 0), `${String(born?.age)} 岁 / ${String(born?.hp)} 血`);

  const pol = arena();
  pol.mk('stele', IMPERIAL_STELE, 'B', 10, 10);
  pol.mk('v', 'militia', 'A', 10, 11);
  const t = beginTurnOf(pol.s, 'B');
  check('贴到碑边的兵变成诡异', !t.units.some((u) => u.id === 'v') && t.units.some((u) => u.type === BONE_UNNAMED));

  /*
   * 免疫看的是**兵种定义的四条线**（血量/攻击/射程/视野），不是 `custom.rank`。
   * 所以这里判的是"这个兵种的数值扛不扛得住"，喂的也是真兵种。
   */
  const immune = arena();
  immune.mk('stele', IMPERIAL_STELE, 'B', 10, 10);
  const emperor = immune.mk('emp', EMPEROR, 'A', 10, 11);
  const afterPollute = beginTurnOf(immune.s, 'B');
  check(
    '尸骸仙帝扛得住（四条线都过）',
    afterPollute.units.some((u) => u.id === emperor.id),
  );

  /* 反例：数值不够的兵同一位置就会变 */
  const weak = arena();
  weak.mk('stele', IMPERIAL_STELE, 'B', 10, 10);
  const m = weak.mk('m', 'militia', 'A', 10, 11);
  check(
    '民兵扛不住（同一位置会变）',
    !beginTurnOf(weak.s, 'B').units.some((u) => u.id === m.id),
  );

  const read = arena();
  read.mk('stele', IMPERIAL_STELE, 'B', 10, 10);
  const r0 = read.mk('r', EMPEROR, 'A', 10, 11);
  read.s.current = 'A';
  const r = applyAction(read.s, { type: 'UNIT_ACTION', unitId: r0.id, actionId: 'read-stele' });
  check('读碑：被打上"三回合后必死"', r.ok && typeof r.state.units.find((u) => u.id === r0.id)!.custom?.doomAt === 'number', r.ok ? '' : r.reason);
  if (r.ok) {
    /*
     * 推进到"三回合后"：`doomAt = turn + 3`，而 `beginTurnOf` 是让对手
     * 结束回合（`turn` 要双方各走一次才 +1）——所以 3 个回合 = 6 次。
     * 多推两次无妨，判据是"已经死了"。
     */
    let cur = r.state;
    for (let i = 0; i < 8; i += 1) cur = beginTurnOf(cur, 'A');
    check(
      '三回合后死，原地站起红尘仙',
      !cur.units.some((u) => u.id === r0.id) && cur.units.some((u) => u.type === MORTAL_IMMORTAL),
      `场上：${cur.units.map((u) => u.type).join('、')}`,
    );
  }
}

/* ── 9. 仙帝：对标九级 / 出山返程 / 吞噬黑名单 ────────────────── */
section('9 仙帝');
{
  const { s } = arena();
  const em = s.unitTypes[EMPEROR]!;
  // 九级炼气士的总账：现算，不抄数字（修真包改公式这里会立刻知道）
  const r9 = {
    atk: 10 + realmAtkBase(9),
    armor: realmArmorBase(9),
    hp: 20 + totalHpBonusForRank(9),
    true: trueDamageForRank(9),
    attacks: 1 + extraAttacksForRank(9),
  };
  check(`血 ${em.maxHp} 超过九级修士 ${r9.hp}`, em.maxHp > r9.hp);
  check(`攻 ${em.atk} 超过九级修士 ${r9.atk}`, em.atk > r9.atk);
  check(`甲 ${em.armor} 超过九级修士 ${r9.armor}`, em.armor > r9.armor);
  check(`段数 ${em.burst ?? 1} 不少于九级修士 ${r9.attacks}`, (em.burst ?? 1) >= r9.attacks);

  /*
   * 仙帝的四段循环（作者 2026-12-01 定），靠 `custom.phase` 记模式：
   *   rest --寿元≤40--> out --寿元≥100 或 (≥75 且在外≥20回合)--> back --到家--> rest
   *
   * 判据只看"该在哪个模式"和"接管了没有"，不猜分数。
   */
  const cycle = (age: number, outTurns: number, phase?: 'rest' | 'out' | 'back', atHome = false) => {
    const a = arena();
    const e = a.mk('e', EMPEROR, 'B', 10, 10);
    e.custom = { lifespan: 200, dtInit: 1, outTurns, homeX: atHome ? 10 : 20, homeY: atHome ? 11 : 10 };
    if (phase) e.custom.phase = phase;
    e.age = age;
    a.mk('sl', SLUMBER, 'B', atHome ? 11 : 20, atHome ? 11 : 10);
    a.mk('foe-1', 'militia', 'A', 30, 20);
    return { s: a.s, e };
  };

  /* 休息中、寿元 100 → 不出山，交给总指挥 */
  {
    const { s, e } = cycle(100, 0, 'rest', true);
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('休息中、寿元 100 → 接管但不出去（理由写的是"休息"）',
      !!r.claim && (r.claim.reason ?? '').startsWith('休息'),
      r.claim?.reason ?? '没接管');
  }

  /* 休息中、寿元掉到 40 → 出山 */
  {
    const { s, e } = cycle(160, 0, 'rest', true); // 寿元 40
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('休息中、寿元 40 → 出山（接管）', !!r.claim && (r.claim.reason ?? '').startsWith('出山'),
      r.claim?.reason ?? '没接管');
  }

  /* 出山中、寿元 58 → 继续出山（不是"寿元够就回家"） */
  {
    const { s, e } = cycle(142, 3, 'out');
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('出山中、寿元 58 → 继续出山', !!r.claim && (r.claim.reason ?? '').startsWith('出山'),
      r.claim?.reason ?? '没接管');
  }

  /* 出山中、寿元 75、在外 19 回合 → 还没打够，继续 */
  {
    const { s, e } = cycle(125, 19, 'out');
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('出山中、寿元 75 但只在外 19 回合 → 仍出山', !!r.claim && (r.claim.reason ?? '').startsWith('出山'),
      r.claim?.reason ?? '没接管');
  }

  /* 出山中、寿元 75、在外 20 回合 → 打够了，回城 */
  {
    const { s, e } = cycle(125, 20, 'out');
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('出山中、寿元 75 且满 20 回合 → 回城', !!r.claim && (r.claim.reason ?? '').startsWith('回城'),
      r.claim?.reason ?? '没接管');
  }

  /* 出山中、寿元补到 100 → 立刻回城 */
  {
    const { s, e } = cycle(100, 5, 'out');
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('出山中、寿元补到 100 → 回城', !!r.claim && (r.claim.reason ?? '').startsWith('回城'),
      r.claim?.reason ?? '没接管');
  }

  /* 回城中、到家 → 转休息，放手 */
  {
    const { s, e } = cycle(100, 5, 'back', true);
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(s, e));
    check('回城中、已经到沉眠地 → 转休息且原地不动（0 条动作）',
      !!r.claim && r.claim.actions.length === 0,
      JSON.stringify(r.claim ?? null));
  }

  /* 出山中、寿元 8 → 先吃身边的自己人 */
  {
    const a = arena();
    const e = a.mk('e', EMPEROR, 'B', 10, 10);
    e.custom = { lifespan: 200, dtInit: 1, outTurns: 5, homeX: 20, homeY: 10, phase: 'out' };
    e.age = 192; // 寿元 8
    a.mk('sl', SLUMBER, 'B', 20, 10);
    a.mk('snack', SHADE, 'B', 11, 10); // 贴身的小弟
    a.mk('foe-1', 'militia', 'A', 30, 20);
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(a.s, e));
    const devours = (r.claim?.actions ?? []).filter((x) => x.type === 'HERO_SKILL' && x.skillId === 'devour');
    check('寿元 8 → 第一个动作就是吞噬身边的自己人', devours.length > 0,
      JSON.stringify(r.claim?.actions ?? []));
  }

  /* 出山时视野里只有城、没有兵：不该出现 SIEGE */
  {
    const a = arena();
    const e = a.mk('e', EMPEROR, 'B', 10, 10);
    e.custom = { lifespan: 200, dtInit: 1, outTurns: 3, homeX: 20, homeY: 10 };
    e.age = 165;
    a.mk('sl', SLUMBER, 'B', 20, 10);
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(a.s, e));
    const sieges = (r.claim?.actions ?? []).filter((x) => x.type === 'SIEGE').length;
    check('出山时视野里没有敌人：一个攻城动作都不提', sieges === 0, `提了 ${sieges} 个`);
  }

  /*
   * 视野空了要**沿惯性走一格**（2026-12-01 作者定）。
   *
   * 原来这里什么都不做，而 `out` 阶段是 `claim`（总指挥闭嘴）——
   * 于是"视野里没有敌人"就变成**原地罚站且永不恢复**。
   * 实测撞上过：仙帝走到 (16,25)，最近的敌人在 18 格外、它视野只有 9，
   * 连站 4 个回合一条动作都不发。
   */
  {
    const a = arena();
    /* 从 (12,10) 来，现在站在 (14,10)：惯性方向是 +x */
    const e = a.mk('e', EMPEROR, 'B', 14, 10);
    e.custom = { lifespan: 200, dtInit: 1, outTurns: 3, homeX: 18, homeY: 18, fromX: 12, fromY: 10 };
    e.age = 165;
    a.mk('sl', SLUMBER, 'B', 18, 18);
    /*
     * `arena()` 自带一个 A 方民兵在 (0,20)。**这就是"看得见的敌人"**，
     * 所以这一条测的是"有目标就往目标走"——它会往 -x（民兵那侧）走。
     *
     * 别把它当成惯性测试（第一版就是这么写错的：以为场上没敌人）。
     * 惯性那条在下面，靠把民兵挪走。
     */
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctxOf(a.s, e));
    const moves = (r.claim?.actions ?? []).filter((x) => x.type === 'MOVE') as Array<{ x: number; y: number }>;
    check('有敌人时会走一格（不罚站）', moves.length === 1, `走了 ${moves.length} 步`);
    check('朝敌人（-x 侧）走', (moves[0]?.x ?? 99) < 14, moves[0] ? `走到 (${moves[0].x},${moves[0].y})` : '没有移动');
  }

  /*
   * 视野空了：**朝敌方重心挪一格**（2026-12-01 作者定）。
   *
   * 作者原话："往敌方人单位分布的重心移动，一次移动一格，
   * 意思是『凭借本能缓慢沿着气息寻找活人』。"
   *
   * 这里必须让 `c.foes` 真的为空（视野内一个敌人都没有），才会走到这条分支。
   * 所以先把所有敌人删掉，只留远处的。
   */
  {
    const a = arena();
    a.s.units = a.s.units.filter((u) => u.owner === 'B');
    const e = a.mk('e', EMPEROR, 'B', 14, 10);
    e.custom = { lifespan: 200, dtInit: 1, outTurns: 3, homeX: 18, homeY: 18 };
    e.age = 165;
    a.mk('sl', SLUMBER, 'B', 18, 18);
    /* 三个敌人挤在地图右上角（重心约 (20,20)），都在视野外 */
    a.mk('f1', 'militia', 'A', 20, 20);
    a.mk('f2', 'militia', 'A', 21, 20);
    a.mk('f3', 'militia', 'A', 20, 21);
    /*
     * ⚠️ `ctxOf` 的 `foes` 是**全图敌人**（不是视野内的）。所以这里要手工
     * 把它清空，才能模拟"视野里一个敌人都看不见"——否则走的是
     * "朝最近敌人靠"那条路，一次走满移动力，测不到重心。
     */
    const ctx = { ...ctxOf(a.s, e), foes: [] };
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctx);
    const moves = (r.claim?.actions ?? []).filter((x) => x.type === 'MOVE') as Array<{ x: number; y: number }>;
    check('视野空了会挪一格（不罚站）', moves.length === 1, `走了 ${moves.length} 步`);
    /*
     * 重心在 (20,20)，它在 (14,10) —— 所以该往 +x 或 +y 挪，而且是**一格**。
     * 只断言"离重心更近了 1 格"，不写死具体哪一格：四个方向里
     * 只要满足"曼哈顿距离减 1"就是对的。
     */
    const d0 = Math.abs(14 - 20) + Math.abs(10 - 20);
    const d1 = moves[0] ? Math.abs(moves[0].x - 20) + Math.abs(moves[0].y - 20) : 99;
    check('朝重心方向挪（距离只减 1 格）', d1 === d0 - 1, moves[0] ? `(${moves[0].x},${moves[0].y}) 距离 ${d0}→${d1}` : '没有移动');
  }

  /* 一个敌人都没有：没气息可闻，该交回总指挥（不 claim） */
  {
    const a = arena();
    a.s.units = a.s.units.filter((u) => u.owner === 'B');
    const e = a.mk('e', EMPEROR, 'B', 14, 10);
    e.custom = { lifespan: 200, dtInit: 1, outTurns: 3, homeX: 18, homeY: 18 };
    e.age = 165;
    a.mk('sl', SLUMBER, 'B', 18, 18);
    const ctx = { ...ctxOf(a.s, e), foes: [] };
    const r = unitAiProfileOf('emperor-cycle')!.handler(ctx);
    check('一个敌人都没有 → 不接管（交回总指挥）', !r.claim, r.claim ? '仍然接管了' : '');
  }

  // 吞噬：骨灰罐不是食物
  const banned = arena();
  const be = banned.mk('be', EMPEROR, 'B', 10, 10);
  be.custom = { lifespan: 200, dtInit: 1 };
  be.age = 197;
  const urn = banned.mk('u', FUNERARY_URN, 'B', 11, 10);
  const hint = skillDeclOf('soul-devour')?.ai;
  const ctx = {
    state: banned.s,
    unit: be,
    def: banned.s.unitTypes[EMPEROR]!,
    skill: banned.s.unitTypes[EMPEROR]!.skills!.find((k) => k.effect === 'soul-devour')!,
    api: abilityApi,
    foes: [],
    hpRatio: 1,
    allies: [be, urn],
  } as SkillAiCtx;
  check('饿死也不吞骨灰罐', !!hint && hint(ctx) === null);
}

/* ── 10. 关卡：结构（跑批在 test 的别处） ─────────────────────── */
section('10 关卡');
{
  const lv = LEVELS.find((l) => l.id === 'level:bone-sea');
  check('帝骸渡在关卡表里', !!lv);
  if (lv) {
    const s = createMatch({ ...DEFAULT_CONFIG, level: lv }, 2024);
    check('八座城、两家各四座', s.cities.filter((c) => c.owner === 'A').length === 4 && s.cities.filter((c) => c.owner === 'B').length === 4, String(s.cities.length));
    check('仙帝与沉眠地都在场上', s.units.some((u) => u.type === EMPEROR) && s.units.some((u) => u.type === SLUMBER));
  }
}

console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`);
if (failed > 0) process.exit(1);
