/**
 * 「借兵还将」战斗构建器与战功追踪器。
 *
 * 将 `BorrowRun` 翻译成标准引擎 `LevelDef` + `GameState`：
 *   · 三席编队：A（甲方）+ B（乙方）同盟 vs C（敌军 AI v3），全部 `cityless`；
 *   · 每名个体单位注册专属变体 `rg:<baseType>@bl_<uid>`，完整携带借来特性（含原生
 *     `split` 迷你分身、`rebirth` 留蛋重生、`burst: 2` 连射、`charge`、`lifesteal` 等）
 *     与借来的高数值加成；
 *   · 零修改 `src/core` 规则层，`baseUnitType()` 与 `artId` 原生识别所有变体立绘与动效。
 */
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { LevelDef } from '../core/level.ts';
import { maxHpOf } from '../core/rules.ts';
import type { Action, GameState, PlayerId, Unit, UnitTypeDef } from '../core/types.ts';
import { TRAIT_CATALOG, baseUnitDef } from './roster.ts';
import { unitDisplayName, unitEffectiveStats } from './engine.ts';
import type {
  BorrowBattleReport,
  BorrowRun,
  LoanUnit,
  StageDef,
  TeamId,
  UnitBattleMetrics,
} from './types.ts';

export interface BorrowBattleBundle {
  state: GameState;
  /** 本场战斗中每个引擎单位 ID 对应的个体 uid（同时可通过 type 后缀 `@bl_<uid>` 兜底匹配重生蛋） */
  unitIdToUid: Map<string, string>;
  /** 处于「借兵」状态的 uid 集合 */
  lentUids: Set<string>;
  /** 借兵映射：uid -> { from, to } */
  loanInfoByUid: Map<string, { from: TeamId; to: TeamId }>;
  /** 敌方首领单位 ID（首个首领，兼容既有接口） */
  bossUnitId: string | null;
  /** 敌方首领/护法单位 ID 列表 */
  bossUnitIds: string[];
}

export interface BattleTracker {
  unitIdToUid: Map<string, string>;
  /** enemyUnitId -> 对其造成过伤害的友方 uid 集合 */
  hittersByEnemy: Map<string, Set<string>>;
  metrics: Map<string, UnitBattleMetrics>;
}

export interface SerializedBattleTracker {
  unitIdToUid: Array<[string, string]>;
  hittersByEnemy: Array<[string, string[]]>;
  metrics: Array<[string, UnitBattleMetrics]>;
}

export function serializeBattleTracker(tracker: BattleTracker): SerializedBattleTracker {
  return {
    unitIdToUid: [...tracker.unitIdToUid.entries()],
    hittersByEnemy: [...tracker.hittersByEnemy.entries()].map(([k, v]) => [k, [...v]]),
    metrics: [...tracker.metrics.entries()],
  };
}

export function deserializeBattleTracker(raw: SerializedBattleTracker): BattleTracker {
  return {
    unitIdToUid: new Map(raw.unitIdToUid),
    hittersByEnemy: new Map(raw.hittersByEnemy.map(([k, v]) => [k, new Set(v)])),
    metrics: new Map(raw.metrics),
  };
}

/** 从变体 typeId `rg:<base>@bl_<uid>` 中提取 uid（重生蛋孵化后新单位 ID 会变，靠此无缝续接追踪） */
export function uidFromVariantType(typeId: string): string | null {
  const m = /@bl_([AB]\d+)$/.exec(typeId);
  return m ? m[1]! : null;
}

/** 六张手工战术地图（12×10 ~ 14×11，视野全亮、短兵相接、地形各有策略点） */
function stageMapRows(style: StageDef['mapStyle']): string[] {
  switch (style) {
    case 'pass':
      return [
        '..h......h..',
        '.ff..pp..ff.',
        '....f..f....',
        '..h......h..',
        '.f...ff...f.',
        '............',
        '..f..hh..f..',
        '............',
        '.f........f.',
        '............',
      ].map((r) => r.replace(/p/g, '.'));
    case 'twin-bridge':
      return [
        '...h....h...',
        '.f........f.',
        '....f..f....',
        '............',
        '~~==~~~~==~~',
        '............',
        '..f..hh..f..',
        '............',
        '.f........f.',
        '............',
      ];
    case 'canyon':
      return [
        '.^..h...h..^.',
        '..ff.....ff..',
        '.f...hhh...f.',
        '....f...f....',
        '.^.........^.',
        '..f..h.h..f..',
        '.............',
        '.f..h...h..f.',
        '.............',
        '..f.......f..',
      ];
    case 'bastion':
      return [
        '.^..h..h..^.',
        '..ff....ff..',
        '...h....h...',
        '.f...hh...f.',
        '............',
        '..f......f..',
        '....h..h....',
        '............',
        '.f........f.',
        '............',
      ];
    case 'citadel':
      return [
        '.^..hh..hh..^.',
        '..f..h..h..f..',
        '....f....f....',
        '..h........h..',
        '~~~==~~~~==~~~',
        '..f...hh...f..',
        '..............',
        '...h......h...',
        '.f....hh....f.',
        '..............',
        '..f........f..',
      ];
    case 'throne':
      return [
        '.^...hhhh...^.',
        '..h..h..h..h..',
        '.f..........f.',
        '...h..hh..h...',
        '..f..~~~~..f..',
        '...==....==...',
        '..............',
        '..f...hh...f..',
        '..............',
        '.f..........f.',
        '..............',
      ];
  }
}

/** 计算我方双队综合战力，用于平滑标定敌军规模 */
function alliedPowerScore(run: BorrowRun): number {
  let total = 0;
  for (const u of [...run.squads.A, ...run.squads.B]) {
    const st = unitEffectiveStats(run, u);
    const traitBonus = u.borrowedTrait ? 16 : 0;
    total += st.atk * 1.4 * st.burst + st.maxHp * 0.45 + st.armor * 3.5 + traitBonus;
  }
  return total;
}

interface EnemySpec {
  typeId: string;
  isBoss?: boolean;
  bossName?: string;
  statScale?: { atkMul: number; hpMul: number; armorPlus?: number; armorCap?: number };
}

/** 按 6 战关卡阶段与我方成长动态编组敌军 */
function buildEnemySpecs(run: BorrowRun, stage: StageDef): EnemySpec[] {
  const power = alliedPowerScore(run);
  const totalAllies = run.squads.A.length + run.squads.B.length;

  if (stage.kind === 'skirmish') {
    // 第一战：轻快破冰，让两队迅速交火体验各自流派
    const base: string[] = ['militia', 'archer', 'swordsman', 'ge', 'knight'];
    if (totalAllies >= 7) base.push('crossbow');
    return base.map((typeId) => ({ typeId }));
  }

  if (stage.kind === 'exchange') {
    // 第二战：易帅共战，特意配足软硬目标方便首次借兵拿到击杀与助攻
    const base: string[] = ['swordsman', 'crossbow', 'knight', 'archer', 'slime', 'musketeer'];
    if (power > 500) base.push('berserker');
    if (power > 680) base.push('elf-archer');
    return base.map((typeId) => ({ typeId }));
  }

  if (stage.kind === 'vanguard') {
    // 第三战：峡谷伏兵，引入时代军备与奇想机动伏兵，检验首批杂交战力
    const base: string[] = ['med_horsearcher', 'anc_legionary', 'berserker', 'elf-archer', 'knight', 'musketeer'];
    if (power > 620) base.push('spider-rider');
    if (power > 780) base.push('gp_dragoon');
    return base.map((typeId) => ({ typeId }));
  }

  if (stage.kind === 'elite') {
    // 第四战：黑曜要塞，含中段小首领「黑曜铁卫·统领」
    const specs: EnemySpec[] = [
      {
        typeId: 'royal-guard',
        isBoss: true,
        bossName: '黑曜铁卫·统领',
        statScale: { atkMul: 0.95, hpMul: 1.28, armorPlus: 1, armorCap: 8 },
      },
      { typeId: 'paladin' },
      { typeId: 'elf-archer' },
      { typeId: 'treant' },
      { typeId: 'berserker' },
      { typeId: 'gp_sharpshooter' },
    ];
    if (power > 740) specs.push({ typeId: 'vampire' });
    if (power > 920) specs.push({ typeId: 'griffin-rider' });
    return specs;
  }

  if (stage.kind === 'siege') {
    // 第五战：断崖铁幕，决战前的现代化+神话混编精锐防线
    const specs: EnemySpec[] = [
      {
        typeId: 'anc_elephant',
        isBoss: true,
        bossName: '破阵战象·前锋',
        statScale: { atkMul: 0.95, hpMul: 1.22, armorCap: 8 },
      },
      { typeId: 'commando' },
      { typeId: 'ind_flamethrower' },
      { typeId: 'vampire' },
      { typeId: 'griffin-rider' },
      { typeId: 'paladin' },
      { typeId: 'rifleman' },
    ];
    if (power > 940) specs.push({ typeId: 'hydra' });
    if (power > 1140) specs.push({ typeId: 'artillery' });
    return specs;
  }

  // 第六战（终局战）：双王王座 —— 「铁幕督军·首领」+「王座护法」（护甲封顶避免非破甲兵卡 1 伤）
  const specs: EnemySpec[] = [
    {
      typeId: 'tank',
      isBoss: true,
      bossName: '铁幕督军·首领',
      statScale: { atkMul: 0.85, hpMul: 1.24, armorCap: 8 },
    },
    {
      typeId: 'hydra',
      isBoss: true,
      bossName: '王座护法·多头蛇',
      statScale: { atkMul: 0.85, hpMul: 1.12, armorCap: 6 },
    },
    { typeId: 'paladin' },
    { typeId: 'elf-archer' },
    { typeId: 'vampire' },
    { typeId: 'griffin-rider' },
  ];
  if (power > 1150) specs.push({ typeId: 'commando' });
  if (power > 1350) specs.push({ typeId: 'royal-cavalry' });
  return specs;
}

/** 从锚点向外挑可站立格子（避开水、山与已占格） */
function pickDeployCells(
  rows: string[],
  anchor: { x: number; y: number },
  count: number,
  taken: Set<string>,
): Array<{ x: number; y: number }> {
  const h = rows.length;
  const w = rows[0]!.length;
  const out: Array<{ x: number; y: number }> = [];
  for (let r = 0; r <= Math.max(w, h) && out.length < count; r += 1) {
    const ring: Array<{ x: number; y: number }> = [];
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = anchor.x + dx;
        const y = anchor.y + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const ch = rows[y]![x]!;
        if (ch === '~' || ch === '^') continue;
        if (taken.has(`${x},${y}`)) continue;
        ring.push({ x, y });
      }
    }
    ring.sort((a, b) => Math.abs(a.y - anchor.y) - Math.abs(b.y - anchor.y) || Math.abs(a.x - anchor.x) - Math.abs(b.x - anchor.x));
    for (const c of ring) {
      if (out.length >= count) break;
      taken.add(`${c.x},${c.y}`);
      out.push(c);
    }
  }
  return out;
}

/**
 * 为某个个体单位在 `state.unitTypes` 中注册专属变体，返回变体 ID。
 * 原生接入：
 *   · 数值借壳 + 老兵阶级 + 遗物加成；
 *   · 借来特性能力（含 `burst: 2` 连射、`rebirth` 留蛋重生、`split` 迷你分身）。
 */
function registerLoanUnitVariant(
  state: GameState,
  run: BorrowRun,
  unit: LoanUnit,
  isLent: boolean,
): string {
  const baseDef = state.unitTypes[unit.typeId] ?? baseUnitDef(unit.typeId);
  const st = unitEffectiveStats(run, unit, { isLentInBattle: isLent });
  const variantId = `rg:${unit.typeId}@bl_${unit.uid}`;

  // 合并基础能力（去掉 hero 限制避免两只不死鸟或双英雄冲突）+ 借来特性能力
  const abilities = (baseDef.abilities ?? []).filter((id) => id !== 'hero');
  const traitDef = unit.borrowedTrait ? TRAIT_CATALOG[unit.borrowedTrait] : null;
  if (traitDef?.engineAbilityId && !abilities.includes(traitDef.engineAbilityId)) {
    abilities.push(traitDef.engineAbilityId);
  }

  const traits: Record<string, unknown> = { ...(baseDef.traits ?? {}) };

  // 若拥有或借来了「裂殖 (`split`)」，为它派生专属的迷你分身兵种（55% 血、60% 攻、不可再裂殖）
  if (abilities.includes('split')) {
    const miniId = `rg:${unit.typeId}@bl_mini_${unit.uid}`;
    const miniAbilities = abilities.filter((id) => id !== 'split' && id !== 'rebirth' && id !== 'hero');
    const miniDef: UnitTypeDef = {
      ...baseDef,
      id: miniId,
      artId: baseDef.artId ?? unit.typeId,
      name: `${baseDef.name}·分身`,
      maxHp: Math.max(10, Math.round(st.maxHp * 0.55)),
      atk: Math.max(5, Math.round(st.atk * 0.6)),
      armor: Math.max(0, Math.floor(st.armor * 0.7)),
      move: st.move,
      range: st.range,
      burst: 1,
      abilities: miniAbilities,
    };
    state.unitTypes[miniId] = miniDef;
    traits['fantasy-core:splitInto'] = miniId;
  }

  const displayName = `${isLent ? '【借】' : ''}${unitDisplayName(unit)}`;
  const variantDef: UnitTypeDef = {
    ...baseDef,
    id: variantId,
    artId: baseDef.artId ?? unit.typeId,
    name: displayName,
    atk: st.atk,
    armor: st.armor,
    maxHp: st.maxHp,
    move: st.move,
    range: st.range,
    vision: Math.max(baseDef.vision, st.range + 2),
    burst: st.burst,
    layer: abilities.includes('fly-over') ? 'air' : baseDef.layer,
    abilities,
    traits,
  };

  state.unitTypes[variantId] = variantDef;
  return variantId;
}

/** 根据当前 `BorrowRun` 构建可直接开打的 `GameState` 与战功追踪映射 */
export function buildBorrowBattle(run: BorrowRun): BorrowBattleBundle {
  const stage = run.stages[run.stageIdx]!;
  const rows = stageMapRows(stage.mapStyle);
  const h = rows.length;
  const w = rows[0]!.length;

  const loanInfoByUid = new Map<string, { from: TeamId; to: TeamId }>();
  const lentUids = new Set<string>();
  for (const l of run.activeLoans) {
    lentUids.add(l.uid);
    loanInfoByUid.set(l.uid, { from: l.from, to: l.to });
  }

  // 决定每个单位在本战中归属于 A 还是 B 席位（借出去的兵真的由对方席位指挥！）
  const seatUnits: Record<TeamId, LoanUnit[]> = { A: [], B: [] };
  for (const u of [...run.squads.A, ...run.squads.B]) {
    const loan = loanInfoByUid.get(u.uid);
    const battleSeat: TeamId = loan ? loan.to : u.owner;
    seatUnits[battleSeat].push(u);
  }

  // 按射程排前后（近战靠前，远程靠后）
  const sortFrontFirst = (list: LoanUnit[]) =>
    [...list].sort((a, b) => unitEffectiveStats(run, a).range - unitEffectiveStats(run, b).range);
  seatUnits.A = sortFrontFirst(seatUnits.A);
  seatUnits.B = sortFrontFirst(seatUnits.B);

  const taken = new Set<string>();
  const cellsA = pickDeployCells(rows, { x: Math.floor(w * 0.25), y: h - 2 }, seatUnits.A.length, taken);
  const cellsB = pickDeployCells(rows, { x: Math.floor(w * 0.75), y: h - 2 }, seatUnits.B.length, taken);

  const enemies = buildEnemySpecs(run, stage);
  const cellsC = pickDeployCells(rows, { x: Math.floor(w / 2), y: 1 }, enemies.length, taken);

  const deployA: Array<{ type: string; x: number; y: number }> = [];
  const deployB: Array<{ type: string; x: number; y: number }> = [];
  const deployC: Array<{ type: string; x: number; y: number }> = [];
  seatUnits.A.forEach((u, i) => {
    const c = cellsA[i];
    if (c) deployA.push({ type: u.typeId, x: c.x, y: c.y });
  });
  seatUnits.B.forEach((u, i) => {
    const c = cellsB[i];
    if (c) deployB.push({ type: u.typeId, x: c.x, y: c.y });
  });
  enemies.forEach((e, i) => {
    const c = cellsC[i];
    if (c) deployC.push({ type: e.typeId, x: c.x, y: c.y });
  });

  const aiSeats: PlayerId[] = run.controlMode === 'coop-ai' ? ['B', 'C'] : ['C'];
  const levelId = `borrow-stage-${stage.index}-${run.seed}`;
  const level: LevelDef = {
    id: levelId,
    version: 1,
    name: stage.title,
    map: {
      id: `${levelId}:map`,
      name: stage.title,
      w,
      h,
      rows,
      citiesA: [],
      citiesB: [],
    },
    seats: {
      count: 3,
      teams: [['A', 'B'], ['C']],
      ai: aiSeats,
    },
    expansions: { require: ['fantasy', 'era-arms'] },
    deploy: { A: deployA, B: deployB, C: deployC },
    setup: { startEra: 5, firstSide: 'A' },
    ai: { riskAversion: 0.35, cohesion: 0.25, appetite: 2.4, pressure: 2 },
  };

  const state = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: Math.max(w, h),
      startEra: 5,
      playerCount: 3,
      aiOpponent: true,
      aiLevel: 'advanced',
      expansionIds: ['fantasy', 'era-arms'],
      level,
      aiDoctrine: 'rush',
      aiDoctrineSeat: 'C',
      holdWinner: true,
    },
    (run.seed ^ (stage.index * 0x45d9f3b)) >>> 0,
    {},
  );

  state.fog = false;
  state.players.A.name = '甲方小队';
  state.players.B.name = '乙方小队';
  if (state.players.C) state.players.C.name = stage.kind === 'boss' ? '铁幕首领军' : '敌军';
  state.players.A.gold = 0;
  state.players.B.gold = 0;
  if (state.players.C) state.players.C.gold = 0;

  if (run.controlMode === 'coop-ai') {
    state.orderDirectives = {
      ...(state.orderDirectives ?? {}),
      B: { strategy: 'rush', target: { dx: 0, dy: -1 } },
    };
  }

  // 把 A、B 席位部署好的单位替换为个体变体，并建立 unitId -> uid 映射
  const unitIdToUid = new Map<string, string>();
  const assignSeatVariants = (seat: TeamId, list: LoanUnit[], cells: Array<{ x: number; y: number }>) => {
    list.forEach((loanUnit, idx) => {
      const cell = cells[idx];
      if (!cell) return;
      const engineUnit = state.units.find(
        (u) => u.owner === seat && u.x === cell.x && u.y === cell.y && !unitIdToUid.has(u.id),
      );
      if (!engineUnit) return;
      const isLent = lentUids.has(loanUnit.uid);
      const variantId = registerLoanUnitVariant(state, run, loanUnit, isLent);
      engineUnit.type = variantId;
      const fullHp = maxHpOf(state, engineUnit);
      engineUnit.hp = Math.max(1, Math.round(fullHp * Math.max(0.25, Math.min(1, loanUnit.hpRatio))));
      unitIdToUid.set(engineUnit.id, loanUnit.uid);
    });
  };
  assignSeatVariants('A', seatUnits.A, cellsA);
  assignSeatVariants('B', seatUnits.B, cellsB);

  // 首领与护法变体强化
  let bossUnitId: string | null = null;
  const bossUnitIds: string[] = [];
  enemies.forEach((spec, idx) => {
    if (!spec.isBoss || !spec.statScale) return;
    const cell = cellsC[idx];
    if (!cell) return;
    const u = state.units.find((x) => x.owner === 'C' && x.x === cell.x && x.y === cell.y);
    if (!u) return;
    const d = state.unitTypes[u.type];
    if (!d) return;
    const bossTypeId = `rg:${u.type}@bl_boss_${idx}`;
    const bossArmor =
      spec.statScale.armorCap !== undefined
        ? Math.min(d.armor + (spec.statScale.armorPlus ?? 0), spec.statScale.armorCap)
        : d.armor + (spec.statScale.armorPlus ?? 0);
    state.unitTypes[bossTypeId] = {
      ...d,
      id: bossTypeId,
      artId: d.artId ?? u.type,
      name: spec.bossName ?? `${d.name}·首领`,
      atk: Math.round(d.atk * spec.statScale.atkMul),
      maxHp: Math.round(d.maxHp * spec.statScale.hpMul),
      armor: bossArmor,
    };
    u.type = bossTypeId;
    u.hp = state.unitTypes[bossTypeId]!.maxHp;
    if (!bossUnitId) bossUnitId = u.id;
    bossUnitIds.push(u.id);
  });

  state.log.push({
    turn: 1,
    player: 'A',
    text: `借兵还将 · ${stage.title}：${stage.subtitle}`,
  });

  return { state, unitIdToUid, lentUids, loanInfoByUid, bossUnitId, bossUnitIds };
}

/** 创建战功追踪器 */
export function createBattleTracker(bundle: BorrowBattleBundle, run: BorrowRun): BattleTracker {
  const metrics = new Map<string, UnitBattleMetrics>();
  for (const u of [...run.squads.A, ...run.squads.B]) {
    metrics.set(u.uid, {
      uid: u.uid,
      kills: 0,
      assists: 0,
      damageDealt: 0,
      survived: true,
      endHpRatio: u.hpRatio,
    });
  }
  return {
    unitIdToUid: new Map(bundle.unitIdToUid),
    hittersByEnemy: new Map(),
    metrics,
  };
}

/** 在每一步 `applyAction` 前后比对状态，精确累计每个个体（含借兵与重生体）的伤害、助攻与击杀 */
export function recordBattleStep(
  tracker: BattleTracker,
  before: GameState,
  after: GameState,
  action: Action,
): void {
  // 补登记通过「余烬重生」新孵化的个体
  for (const u of after.units) {
    if (u.owner === 'C' || tracker.unitIdToUid.has(u.id)) continue;
    const uid = uidFromVariantType(u.type);
    if (uid) tracker.unitIdToUid.set(u.id, uid);
  }

  // 解析本次主动出手者（若有）
  let actorUid: string | null = null;
  if ('unitId' in action && typeof action.unitId === 'string') {
    actorUid = tracker.unitIdToUid.get(action.unitId) ?? null;
  }

  const afterById = new Map<string, Unit>();
  for (const u of after.units) afterById.set(u.id, u);

  for (const prevEnemy of before.units) {
    if (prevEnemy.owner !== 'C' || prevEnemy.hp <= 0) continue;
    const nowEnemy = afterById.get(prevEnemy.id);
    const nowHp = nowEnemy && nowEnemy.hp > 0 ? nowEnemy.hp : 0;
    const dmg = Math.max(0, prevEnemy.hp - nowHp);
    if (dmg <= 0) continue;

    // 记伤害与助攻候选
    if (actorUid) {
      const m = tracker.metrics.get(actorUid);
      if (m) m.damageDealt += dmg;
      let set = tracker.hittersByEnemy.get(prevEnemy.id);
      if (!set) {
        set = new Set();
        tracker.hittersByEnemy.set(prevEnemy.id, set);
      }
      set.add(actorUid);
    }

    // 若敌人阵亡，结算击杀与助攻
    if (nowHp <= 0) {
      const hitters = tracker.hittersByEnemy.get(prevEnemy.id);
      if (actorUid) {
        const km = tracker.metrics.get(actorUid);
        if (km) km.kills += 1;
      }
      if (hitters) {
        for (const hUid of hitters) {
          if (hUid === actorUid) continue;
          const am = tracker.metrics.get(hUid);
          if (am) am.assists += 1;
        }
      }
    }
  }
}

/** 判断当前战斗胜负（`null` 表示仍在战斗中） */
export function battleOutcome(state: GameState): 'win' | 'lose' | null {
  const foesAlive = state.units.filter((u) => u.owner === 'C' && u.hp > 0).length;
  if (foesAlive === 0) return 'win';

  const alliesAlive = state.units.filter((u) => (u.owner === 'A' || u.owner === 'B') && u.hp > 0).length;
  const allyEgg =
    state.pendingEgg && (state.pendingEgg.owner === 'A' || state.pendingEgg.owner === 'B');
  if (alliesAlive === 0 && !allyEgg) return 'lose';
  return null;
}

/** 生成战斗结束战报，交回给 `engine.settleBattle` */
export function finalizeBattleReport(
  tracker: BattleTracker,
  state: GameState,
  won: boolean,
): BorrowBattleReport {
  const aliveByUid = new Map<string, Unit>();
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner === 'C') continue;
    const uid = tracker.unitIdToUid.get(u.id) ?? uidFromVariantType(u.type);
    if (uid) aliveByUid.set(uid, u);
  }

  const out: Record<string, UnitBattleMetrics> = {};
  for (const [uid, m] of tracker.metrics.entries()) {
    const alive = aliveByUid.get(uid);
    const maxHp = alive ? Math.max(1, maxHpOf(state, alive)) : 1;
    out[uid] = {
      ...m,
      survived: Boolean(alive),
      endHpRatio: alive ? Math.max(0.15, Math.min(1, alive.hp / maxHp)) : 0,
    };
  }

  const enemiesLeft = state.units.filter((u) => u.owner === 'C' && u.hp > 0).length;
  const rounds = Math.max(1, Math.ceil(state.turn / 3));
  return { won, rounds, metrics: out, enemiesLeft };
}
