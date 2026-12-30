/** Tactical estimates use the same movement and damage rules as the game. */
import {
  attackableTargets, canStrike, computeDamage, distance, effectiveRange, effectiveRangeAgainst, hasStrikeEffect,
  citiesOf, cityAt, cityById, cityGarrison, cityInSightOf, distToCity, isCampaignMode, reachableTiles, siegeTargets,
  underConstruction, unitIncome, unitLayer, utype,
} from './rules.ts';
import { CONFIG } from './config.ts';
import { numUnitStat } from './unit-stats.ts';
import { aiActionKey } from './ai-meta.ts';
import { bridgeAt } from './bridges.ts';
import { magicAtkOfDef } from './magic-fields.ts';
import { boardIdOf, boardOf, EARTH } from './board.ts';
import { idxOn, inBoundsOn, sameTeam, tileAtOn, xyOn } from './query.ts';
import { hasFlag } from './ability-registry.ts';
import type { PlayerView } from './fog.ts';
import type { Action, City, GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';

/** 规则层提供与点选一致的合法落点。迷雾中的飞行单位可占格，不能参与威胁评分。 */
export function chooseEggAction(
  view: GameState, spots: readonly { x: number; y: number }[], rejected: ReadonlySet<string>,
): Extract<Action, { type: 'PLACE_EGG' }> | undefined {
  const me = view.current;
  const foes = view.units.filter(f => !sameTeam(view, me, f.owner) && utype(view, f.type).category === 'combat');
  const own = citiesOf(view, me);
  let best: Extract<Action, { type: 'PLACE_EGG' }> | undefined;
  let bestScore = -Infinity;
  for (const p of spots) {
    const action = { type: 'PLACE_EGG', x: p.x, y: p.y } as const;
    if (rejected.has(aiActionKey(action))) continue;
    let threat = 6;
    for (const f of foes) threat = Math.min(threat, distance(f, p));
    const home = own.length ? Math.min(...own.map(c => distance(c, p))) : 0;
    const score = threat * 10 - home * 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = action;
    }
  }
  return best;
}

/**
 * 补防只奖励净进展。只算入城奖励会让同一名守军靠出城推进拿一次分，
 * 再回到空出的城格拿一次分，哪怕敌情和防守目标完全没变。
 */
export function guardMoveScore(before: number, after: number, step: number, occupy: number): number {
  return (before - after) * step + (Number(after === 0) - Number(before === 0)) * occupy;
}

/** 只记真实决策。城市的 capturedTurn 在城破时会改写，不能同时用它表示上次修城时间。 */
export function noteRebuild(s: GameState, cityId: string): void {
  if (s.config.freeRebuild) return;
  const me = s.current;
  const focus = s.aiFocus?.[me];
  const rebuilds = { ...focus?.rebuilds, [cityId]: { turn: s.turn, round: s.round ?? s.turn } };
  s.aiFocus = { ...s.aiFocus, [me]: { ...focus, rebuilds } };
}

/**
 * 远程火力可能已退回迷雾。刚花钱修好的城随即失守，先让援军争取两轮。
 * 必须确认这次城破晚于修城，单纯下令失败不触发。最后一城和免费重建照常。
 */
export function deferRebuild(s: GameState, me: PlayerId, city: City): boolean {
  if (!city.ruined || city.formerOwner !== me || s.config.freeRebuild) return false;
  const last = s.aiFocus?.[me]?.rebuilds?.[city.id];
  return !!last && city.capturedTurn !== undefined && city.capturedTurn > last.turn &&
    (s.round ?? s.turn) - last.round <= 2 && s.cities.some((c) => c.owner === me && !c.ruined);
}

/** 纯普攻没有伤害或溅射就无需出手。武器模组和出手钩子可能施加状态，仍由原逻辑判断。 */
export function ineffectiveBasicHit(
  s: GameState, def: UnitTypeDef, attacker: Unit, preview: { toDefender: number; toSplash: number },
): boolean {
  return preview.toDefender <= 0 && preview.toSplash <= 0 && !def.armorFrame &&
    !hasStrikeEffect(s, attacker);
}

/** 和高级 AI 的兵力估计使用相同的情报有效期，按 KnownUnit.seenAt 的行动序号计。 */
export const MEMORY_MAX_AGE = 8;

/**
 * 在原局只复核己方能否抵达或看见。裁剪视图会移除雾外占格和遮挡物，
 * 在裁剪后的棋盘重算视野，可能高估远程部队能直接攻击的城市。
 */
export function validPosition(s: GameState, action: Action): boolean {
  if (action.type === 'SIEGE') {
    const city = cityById(s, action.cityId);
    return !!city && cityInSightOf(s, s.current, city);
  }
  if (action.type !== 'MOVE') return true;
  const u = s.units.find(x => x.id === action.unitId);
  return !!u && reachableTiles(s, u).has(idxOn(s, boardIdOf(u), action.x, action.y));
}

/** 没有施工任务时，进入施工范围即可待命。留出城门，避免下一轮再被疏散。 */
export function builderStandbyScore(s: GameState, u: Unit, x: number, y: number, map: TacticalMap): number {
  const campaign = isCampaignMode(s);
  const homes = citiesOf(s, u.owner).filter(c => !campaign || c.capturedTurn !== s.turn);
  if (!homes.length) return -999;
  const before = Math.min(...homes.map(c => distToCity(u, c)));
  const after = Math.min(...homes.map(c => distToCity({ x, y }, c)));
  if (campaign && after < CONFIG.buildRange && !map.exposure(u).damage) return -999;
  return (before - after) * 3;
}

/** 只记本方真正下达的普通行军。攻击或其他指令会打断这段路，过轮时丢掉过期记录。 */
export function noteMarch(s: GameState, action: Action): void {
  if (!('unitId' in action) || !action.unitId || s.round === undefined) return;
  const me = s.current, focus = s.aiFocus?.[me], last = focus?.marches;
  const id = action.unitId;
  const u = action.type === 'MOVE' ? s.units.find(v => v.id === id) : undefined;
  const category = u && utype(s, u.type).category;
  const record = u && u.owner === me && !u.acted && !u.moved && boardIdOf(u) === EARTH &&
    (category === 'combat' || category === 'builder') && unitLayer(s, u) === 'ground';
  if (!record && !last?.[id]) return;
  const round = s.round;
  const marches = Object.fromEntries(Object.entries(last ?? {}).filter(([, m]) => m.round >= round - 1));
  if (record && action.type === 'MOVE') {
    marches[id] = { round, hp: u.hp, from: idxOn(s, EARTH, u.x, u.y), to: idxOn(s, EARTH, action.x, action.y) };
  } else delete marches[id];
  s.aiFocus = { ...s.aiFocus, [me]: { ...focus, marches } };
}

/** 只比较同一兵相邻两轮走的同一条边。接敌、救空城、进废墟、增收或脱险都可原路返回。 */
export function emptyReturn(
  s: GameState, u: Unit, x: number, y: number, map: TacticalMap, crossing?: { x: number; y: number } | null,
): boolean {
  const last = s.aiFocus?.[u.owner]?.marches?.[u.id];
  if (!last || last.round + 1 !== s.round || last.hp !== u.hp || u.acted || boardIdOf(u) !== EARTH ||
      last.from !== idxOn(s, EARTH, x, y) || last.to !== idxOn(s, EARTH, u.x, u.y)) return false;
  const city = cityAt(s, x, y);
  // 已受伤但没有新战损，不能仅凭缺血在同一座有守军的城里来回换格。
  if (city && (city.ruined || (city.owner === u.owner && !cityGarrison(s, city).length))) return false;
  // 工程队有赶往工地的任务。普通步兵只有真正要接桥、上桥时才例外，
  // 不能因为隔着半张地图的备选渡口变了就掉头。
  // 从岸上回到桥面可能是继续过河。从一座桥退回另一座桥，仍要看有无接敌、避险或施工收益。
  if (bridgeAt(tileAtOn(s, EARTH, x, y)) && !bridgeAt(tileAtOn(s, EARTH, u.x, u.y))) return false;
  if (crossing) {
    const gap = distance({ x, y }, crossing);
    if (gap <= CONFIG.buildRange || (utype(s, u.type).category === 'builder' && gap < distance(u, crossing))) return false;
  }
  const moved = { ...u, x, y, moved: true };
  if (map.exposure(u).damage > map.exposure(moved).damage || map.soon(u).damage > map.soon(moved).damage ||
      unitIncome(s, moved) > unitIncome(s, u)) return false;
  return !attackableTargets(s, moved).length && !siegeTargets(s, moved).length;
}

/** 只在确定要走的那一步记险，不把推演中的走法写回实局。 */
export function noteRetreat(s: GameState, view: GameState, map: TacticalMap, action: Action): void {
  if (action.type !== 'MOVE' || (!view.fog && view.config.aiVision === false)) return;
  const me = s.current;
  const u = view.units.find((v) => v.id === action.unitId);
  if (!u) return;
  const threats = map.exposure(u).lethalBy;
  if (!threats?.length || map.exposure({ ...u, x: action.x, y: action.y, moved: true }).lethal) return;
  const focus = s.aiFocus?.[me];
  const board = boardIdOf(u);
  const retreats = Object.fromEntries(
    Object.entries(focus?.retreats ?? {}).filter(([, r]) => s.turn - r.turn <= MEMORY_MAX_AGE),
  );
  const origins: Record<string, number> = {};
  for (const enemy of view.units) {
    if (boardIdOf(enemy) === board && threats.includes(enemy.id)) origins[enemy.id] = idxOn(view, board, enemy.x, enemy.y);
  }
  retreats[u.id] = {
    turn: s.turn, board, from: idxOn(view, board, u.x, u.y), to: idxOn(view, board, action.x, action.y),
    threats, origins,
  };
  s.aiFocus = { ...s.aiFocus, [me]: { ...focus, retreats } };
}

/** 撤退会让敌人重新隐入迷雾。情报尚未过期时，不因看不见敌军就沿原路返回。 */
export function riskyReturn(
  view: GameState, u: Unit, x: number, y: number, map: TacticalMap,
  visible: PlayerView['visibleByBoard'],
): boolean {
  const last = view.aiFocus?.[u.owner]?.retreats?.[u.id];
  if (!last || view.turn <= last.turn || view.turn - last.turn > MEMORY_MAX_AGE || boardIdOf(u) !== last.board ||
      idxOn(view, last.board, x, y) !== last.from || idxOn(view, last.board, u.x, u.y) !== last.to) return false;
  // 撤退后友军可能再次看到同一个炮位。只刷新目击时间，不能当作射手已撤走。
  // 射手挪位、旧格重新看清、记忆过期或敌人现在可见时，交回实时战术判断。
  if (map.exposure(u).damage > 0 || !last.threats.some(id => {
    const k = view.memory[u.owner]?.known.find(e => e.id === id);
    if (!k || boardIdOf(k) !== last.board || view.turn - k.seenAt > MEMORY_MAX_AGE ||
        view.units.some(e => e.id === id)) return false;
    const origin = last.origins?.[id];
    if (origin === undefined) return k.seenAt <= last.turn;
    // 原始可见格已包含遮挡物。雾图裁掉挡视野的建筑后，不能在裁剪结果上重算可见格。
    return !visible[last.board]?.includes(origin) && origin === idxOn(view, last.board, k.x, k.y);
  })) return false;
  const moved = { ...u, x, y, moved: true };
  return !attackableTargets(view, moved).length && !siegeTargets(view, moved).length;
}

export function economicYield(def: UnitTypeDef): number {
  return Math.max(def.income ?? 0, ...Object.values(def.incomeByTerrain ?? {}).map(n => n ?? 0), 0)
    + Object.values(def.yield ?? {}).reduce<number>((sum,n) => sum + (n ?? 0), 0);
}

export function unitValue(s: GameState, unit: Unit): number {
  const def = utype(s, unit.type);
  return Math.max(20, def.cost + (hasFlag(def, 'hero') ? numUnitStat(def, 'unlockCost') * 0.4 : 0) + economicYield(def) * 5);
}

export interface Exposure { damage: number; count: number; lethal: boolean; lethalBy?: string[] }
export interface TacticalMap {
  exposure: (unit: Unit, excludedEnemy?: string) => Exposure;
  /**
   * 两回合威胁：把"**下一回合还够不着、下下回合就够得着**"的敌人也算进来。
   *
   * 为什么需要它：`exposure` 估的是"我站在这儿，下回合能吃多少伤害"。
   * 一个在六格外磨刀的重骑兵对它来说等于不存在，于是 AI 会站着不动、
   * 或者朝那个方向再走一步——两步之后被围住。人对这种局面的判断从来不只看
   * 下一回合，看的是"这波人要扑上来了"。
   *
   * 口径：敌人的射程加上**两回合的移动力**够得着，就算威胁；
   * 伤害按他现在的站位折算再打 `SOON_DAMP` 折——毕竟他还要走过来，
   * 路上可能被拦、可能改主意。地形不参与（纯距离），这一层是**预警**不是账本，
   * 宁可高估。
   */
  soon: (unit: Unit, excludedEnemy?: string) => Exposure;
  /**
   * 走进这一格要付的"入界费"：**只有本次新踏进**那些反应射击建筑的射程才算。
   *
   * 为什么和 `exposure` 不是一回事：那个估的是"我站这儿，挨多少"——站着不动
   * 也照样挨。2026-11-11 起建筑改成"敌人踏进射程就立刻打一发"，于是"走进去"
   * 成了一个**当场结算**的动作，AI 要判断的是"这一步额外花多少"。
   * 两个口径叠在一起才是完整的账：进界收一次，站着每回合再收。
   */
  entryToll: (unit: Unit, x: number, y: number) => number;
}

/**
 * "两回合威胁"的折价：够得着但还没到的人，按这个比例计入。
 *
 * 1.0 会和 `exposure` 重复计算，把 AI 压成不敢往前挪的乌龟；
 * 0.3 以下又等于没有。0.55 是"确实威胁、但还没到眼前"的分寸。
 */
const SOON_DAMP = 0.55;

interface FiringOrigins { stationary?: Unit; nearest?: Unit; stacked?: Unit; margin?: number }

/** Each enemy contributes once per square. Mountains, rivers, flight and range apply. */
export function tacticalMap(s: GameState, owner: PlayerId, front: readonly City[] = []): TacticalMap {
  const grid: Array<Map<string, FiringOrigins>> = Array.from({ length: boardOf(s, EARTH).w * boardOf(s, EARTH).h }, () => new Map());
  /*
   * 射程要不要按"目标站在什么地形上"分开算。
   *
   * 2026-12-03：高差俯射从扩展钩子并进本体之后，这里**永远是 true**——
   * 以前它问的是"有没有扩展挂了 modifyRangeAgainst 钩子"，现在本体自己就有一条：
   * 站台地打谷地 +1、反过来 −1。不问这一句，AI 的威胁图就会按"目标脚下随便什么
   * 地形都一样远"来算，高地上的弓兵被算成打不到。
   */
  const targetedRange = true;
  const terrainTiles = [...new Map(boardOf(s, EARTH).tiles.map(t => [t.terrain,t])).values()];
  /** 能开火的敌人：`soon()` 要用同一批人，别在两处各筛一遍 */
  const shooters: Unit[] = [];
  for (const enemy of s.units) {
    if (sameTeam(s, enemy.owner, owner) || underConstruction(enemy)) continue;
    const def = utype(s, enemy.type);
    if (def.atk + magicAtkOfDef(def) <= 0) continue;
    shooters.push(enemy);
    // 重建前线附近按下一回合的完整移动力估算。远处军团、脚本和其他模式沿用原威胁图。
    const refreshed = { ...enemy, moved: false, acted: false };
    if (enemy.moveSpent && front.some(c => distToCity(enemy, c) <= def.move + effectiveRange(s, enemy) + 1)) {
      refreshed.moveSpent = 0;
    }
    const positions = [idxOn(s, EARTH, enemy.x, enemy.y), ...reachableTiles(s, refreshed).keys()];
    for (const position of positions) {
      const at = xyOn(s, EARTH, position);
      const projected = { ...refreshed, ...at, moved: position !== idxOn(s, EARTH, enemy.x, enemy.y) };
      const ranges = targetedRange ? new Map(terrainTiles.map(t => [t.terrain,effectiveRangeAgainst(s,projected,t)])) : null;
      const range = ranges ? Math.max(...ranges.values()) : effectiveRange(s, projected);
      for (let dy = -range; dy <= range; dy++) {
        for (let dx = -(range-Math.abs(dy)); dx <= range-Math.abs(dy); dx++) {
          const x = at.x+dx, y = at.y+dy;
          if (!inBoundsOn(s, EARTH,x,y)) continue;
          const targetRange = ranges?.get(boardOf(s, EARTH).tiles[idxOn(s, EARTH,x,y)]!.terrain) ?? range;
          if (Math.abs(dx)+Math.abs(dy)>targetRange) continue;
          const cell = grid[idxOn(s, EARTH,x,y)]!;
          const origins = cell.get(enemy.id) ?? {};
          // Ground/air range differs: retain both stationary and closest moving fire.
          // An overlapping origin is legal across layers but illegal within one layer.
          if (!projected.moved) origins.stationary=projected;
          else if (dx===0 && dy===0) origins.stacked=projected;
          else if (!origins.nearest ||
            (origins.margin ?? -Infinity)<targetRange-Math.abs(dx)-Math.abs(dy)) {
            origins.nearest=projected;
            origins.margin=targetRange-Math.abs(dx)-Math.abs(dy);
          }
          cell.set(enemy.id,origins);
        }
      }
    }
  }
  const cache = new Map<string, Exposure>();
  const soonCache = new Map<string, Exposure>();
  const exposure = (unit: Unit, excludedEnemy?: string): Exposure => {
    const key = `${unit.id}:${unit.x}:${unit.y}:${unit.hp}:${unit.moved}:${excludedEnemy ?? ''}`;
    const found = cache.get(key);
    if (found) return found;
    const hits: number[] = [];
    // 只为尚未移动的部队记下真正能打出伤害的射手，路过的候选格无需分配。
    const shooters = unit.moved ? undefined : [] as string[];
    for (const [enemyId,origins] of grid[idxOn(s, EARTH,unit.x,unit.y)] ?? []) {
      if (enemyId === excludedEnemy) continue;
      let hit=0;
      for (const attacker of [origins.stationary,origins.nearest,origins.stacked]) {
        if (!attacker || !canStrike(s,attacker,unit)) continue;
        const def = utype(s,attacker.type);
        hit=Math.max(hit,computeDamage(s,attacker,unit)*Math.max(1,def.burst ?? 1));
      }
      if (hit > 0) {
        hits.push(hit);
        shooters?.push(enemyId);
      }
    }
    hits.sort((a,b) => b-a);
    // The first attackers can focus fire; distant followers may be blocked by them.
    const damage = hits.reduce((n,d,i) => n+d*(i < 2 ? 1 : 0.55),0);
    const result = { damage, count: hits.length, lethal: damage >= unit.hp, lethalBy: damage >= unit.hp ? shooters : undefined };
    cache.set(key,result);
    return result;
  };
  return {
    exposure,
    soon(unit, excludedEnemy) {
      const key = `${unit.id}:${unit.x}:${unit.y}:${unit.hp}:${excludedEnemy ?? ''}`;
      const found = soonCache.get(key);
      if (found) return found;
      const now = exposure(unit, excludedEnemy);
      let damage = now.damage;
      let count = now.count;
      for (const e of shooters) {
        if (e.id === excludedEnemy) continue;
        const ed = utype(s, e.type);
        const rest = { ...e, moved: false, acted: false };
        const reach = effectiveRange(s, rest) + 2 * Math.max(0, ed.move ?? 0);
        if (distance(e, unit) > reach) continue;
        // 已经算在"下回合"那一份里的不重复计
        if (canStrike(s, rest, unit)) continue;
        damage += computeDamage(s, rest, unit) * Math.max(1, ed.burst ?? 1) * SOON_DAMP;
        count += 1;
      }
      const result = { damage, count, lethal: damage >= unit.hp };
      soonCache.set(key, result);
      return result;
    },
    /*
     * 入界费：只算**这一次新进入**的反应射击建筑。
     *
     * `grid` 本来就是"每一格被谁覆盖"，所以这里不用再扫全图：
     * 目标格的覆盖表减去当前格的覆盖表，差集就是"这一步新惹上的炮口"。
     * 建筑不会动（`reachableTiles` 只有它自己那一格），所以覆盖表里
     * 一个建筑最多出现一次，不用按位置去重。
     */
    entryToll(unit, x, y) {
      const here = grid[idxOn(s, EARTH, unit.x, unit.y)];
      const there = grid[idxOn(s, EARTH, x, y)];
      if (!there || there.size === 0) return 0;
      let dmg = 0;
      for (const [enemyId, origins] of there) {
        if (here?.has(enemyId)) continue;
        const e = origins.stationary ?? origins.stacked ?? origins.nearest;
        if (!e) continue;
        // 只有"会自己开火"的建筑收这笔：普通兵是主动过来打的，那是 exposure 的账
        if (!hasFlag(utype(s, e.type), 'reactionShot')) continue;
        dmg += computeDamage(s, e, { ...unit, x, y });
      }
      return dmg;
    },
  };
}
