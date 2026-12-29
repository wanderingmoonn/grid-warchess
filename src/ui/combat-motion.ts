import type { ActionTrace } from '../core/rules.ts';
import { isNaval } from '../core/naval.ts';
import { returnedFire } from './combat-events.ts';
import { injury, type Injury } from './combat-reaction.ts';
import { resolveArmorWeapon } from '../core/armor.ts';
import { boardIdOf, boardIds, boardOf } from '../core/board.ts';
import { bridgeCombatTarget, isBridgeDef } from '../core/bridges.ts';
import type { PlayerView } from '../core/fog.ts';
import { combatTargetOf, footprintOf, isCityUnit } from '../core/query.ts';
import type { BoardId, CombatAction, CombatDefeats, Unit } from '../core/types.ts';
import { baseUnitType } from '../core/unit-variant.ts';

import { unitArtIdOf } from './unit-art-bridge.ts';
import { combatModel } from './combat-art.ts';
import { armorWeaponModelId } from './combat-expansions-extra.ts';

export interface CombatMotion {
  kind: number;
  /** 时代 7/8 装甲素体实际开火的武器模块 ID（无武器冲撞为 `'ram'`） */
  weapon?: string;
  splash: Map<string, { unit: Unit; injury: Injury }>;
  wound?: Injury;
  /** 进攻方的实际受击（也可能源于反伤）。 */
  counter?: Injury;
  /** 仅在对方确实出手时存在，时间相对这次交锋的起点。 */
  reply?: { motion: CombatMotion; startMs: number };
  board: BoardId;
  attacker: Unit;
  target?: Unit;
  x: number;
  y: number;
  size: number;
  msPerSecond: number;
  impactMs: number;
  surface?: 'water' | 'timber' | 'earth';
  durationMs: number;
}

/** 复用棋子原画。投斧和装甲武器只替换这一下的招式，借用外观的雕像与蜡像保留本体动作。 */
function modelFor(s: PlayerView['state'], attacker: Unit, weapon?: string, active = false) {
  const base = baseUnitType(attacker.type);
  const native = combatModel(base);
  if (!native || base === 'statue' || base === 'wax-effigy') return native;
  const art = unitArtIdOf(attacker.type, s.unitTypes[attacker.type]?.artId, attacker.custom);
  const axe = active && base === 'dwarf-king' && art === base && (attacker.status?.['hero-throw-axe'] ?? 0) > 0;
  return combatModel(axe ? 'dwarf-king-throw' : (armorWeaponModelId(weapon) ?? art));
}

/** 只画一次已确认的射击。这里不模拟命中，也不消费武器或反击次数。 */
export function responseMotion(
  s: PlayerView['state'], source: Unit, target: Unit, pace: number,
): CombatMotion | undefined {
  const model = modelFor(s, source);
  if (!model || boardIdOf(source) !== boardIdOf(target)) return;
  return {
    kind: model.kind,
    board: boardIdOf(source),
    attacker: source,
    target,
    x: target.x,
    y: target.y,
    size: footprintOf(s, target),
    splash: new Map(),
    msPerSecond: pace,
    impactMs: model.hit * pace,
    durationMs: model.end * pace,
  };
}

/** 只从玩家可见信息取姿势。失去视野不能当作阵亡，也不沿弹道透露雾内的攻击者。 */
export function combatMotion(
  before: PlayerView,
  after: PlayerView,
  action: CombatAction,
  board: BoardId,
  defeats?: CombatDefeats,
  aiDelay?: number,
  trace?: ActionTrace,
): CombatMotion | undefined {
  const s = before.state;
  const attacker = s.units.find((u) => u.id === action.unitId);
  if (!attacker || boardIdOf(attacker) !== board || aiDelay === 0) return;
  let armorWeapon = trace?.weapon;
  if (!armorWeapon && s.unitTypes[attacker.type]?.armorFrame) {
    const pick = resolveArmorWeapon(s, attacker, action.weapon, s.turn);
    if (pick.kind === 'weapon') armorWeapon = pick.moduleId;
    else if (pick.kind === 'ram') armorWeapon = 'ram';
    else if (action.weapon) armorWeapon = action.weapon;
  }
  const model = modelFor(s, attacker, armorWeapon, true);
  // 其他时代的攻击者没有对应出招时，仍可播放可见目标本身的受击。
  const { kind, hit, end, interval } = model ?? { kind: -1, hit: 0, end: 0, interval: 0 };
  const target = combatTargetOf(s, action) ?? bridgeCombatTarget(s, attacker, action)?.target;
  if (!target || boardIdOf(target) !== board) return;
  const city = isCityUnit(target);
  const targetType = city ? '' : target.type;
  const unit = city ? undefined : s.units.find((u) => u.id === target.id);
  const x = unit ? unit.x : (action.x ?? target.x),
    y = unit ? unit.y : (action.y ?? target.y);
  if (!defeats?.attacker && !after.state.units.some((u) => u.id === attacker.id)) return;
  if (unit && !defeats?.target && !after.state.units.some((u) => u.id === unit.id)) return;
  for (const view of [before, after]) {
    // 关雾后仍会计算战术视野，不能据此把全图可见的射手或阵亡动画滤掉。
    // 隐匿单位仍须通过上面的两份玩家视图校验。
    if (!view.state.fog) continue;
    const visible = view.visibleByBoard[board];
    const { w } = boardOf(view.state, board);
    if (!visible?.includes(attacker.y * w + attacker.x) || !visible.includes(y * w + x)) return;
  }
  const msPerSecond = aiDelay === undefined ? (kind === 1 ? 650 : 485) : aiDelay >= 150 ? 235 : 150;
  const impactMs = hit * msPerSecond;
  const wound = injury(
    unit,
    unit && after.state.units.find((u) => u.id === unit.id),
    !!defeats?.target,
    impactMs,
    msPerSecond,
  );
  // 溅射会波及多名单位。阵亡簿没有地图字段，多图时不借它推断死亡。
  const splash: CombatMotion['splash'] = new Map();
  const survivors = new Map(after.state.units.map((u) => [u.id, u]));
  const turn = s.round ?? 1;
  const newFallen =
    boardIds(s).length === 1
      ? after.state.fallen?.filter((f) => f.turn === turn).slice(s.fallen?.filter((f) => f.turn === turn).length ?? 0)
      : undefined;
  for (const old of s.units) {
    if (old.id === unit?.id || old.id === attacker.id || boardIdOf(old) !== board) continue;
    const current = survivors.get(old.id);
    if (current && (boardIdOf(current) !== board || current.x !== old.x || current.y !== old.y)) continue;
    const lost =
      !current &&
      newFallen?.some((f) => f.type === old.type && f.owner === old.owner && f.x === old.x && f.y === old.y);
    const hit = injury(old, current, !!lost, impactMs, msPerSecond);
    if (
      !hit ||
      ![before, after].every((v) => !v.state.fog || v.visibleByBoard[board]?.includes(old.y * boardOf(v.state, board).w + old.x))
    )
      continue;
    splash.set(old.id, { unit: old, injury: hit });
  }
  if (!model && !wound && !splash.size) return;
  // 还手发生在主攻命中与击退结算之间。只复用本体招式，不把震伤、反伤当还手。
  const defender = unit && survivors.get(unit.id);
  const responded = unit && defender && defender.type === unit.type && defender.owner === unit.owner &&
    boardIdOf(defender) === board && unit.x === defender.x && unit.y === defender.y &&
    returnedFire(s, unit, defender, trace);
  const response = responded
    ? responseMotion(s, unit, attacker, aiDelay === undefined ? 310 : msPerSecond * 0.62)
    : undefined;
  const startMs = impactMs + (interval + 0.24) * msPerSecond;
  const reply = response ? { motion: response, startMs } : undefined;
  const counter = injury(
    attacker, survivors.get(attacker.id), !!defeats?.attacker,
    response ? startMs + response.impactMs : impactMs,
    msPerSecond,
  );
  const motion: CombatMotion = {
    kind,
    ...(armorWeapon ? { weapon: armorWeapon } : {}),
    wound,
    splash,
    counter,
    reply,
    board,
    attacker,
    target: unit,
    surface:
      isBridgeDef(s.unitTypes[targetType]) || targetType === 'anc_palisade'
        ? 'timber'
        : isNaval(s.unitTypes[targetType])
          ? 'water'
          : targetType === 'anc_rammed_wall' || targetType === 'med_wall'
            ? 'earth'
            : undefined,
    x,
    y,
    size: unit ? footprintOf(s, unit) : 1,
    msPerSecond,
    impactMs,
    durationMs: Math.max(
      end * msPerSecond,
      ...Array.from(splash.values(), (s) => s.injury.start + s.injury.duration),
      wound ? wound.start + wound.duration : 0,
      counter ? counter.start + counter.duration : 0,
      reply ? reply.startMs + reply.motion.durationMs : 0,
    ),
  };
  if (aiDelay !== undefined && reply) {
    // 同一个时间窗内播完，不让每次还手都延长 AI 一轮的等待。
    const limit = Math.max(
      end * msPerSecond, wound ? wound.start + wound.duration : 0,
      ...Array.from(splash.values(), (v) => v.injury.start + v.injury.duration),
      counter ? impactMs + (interval + 0.25) * msPerSecond + counter.duration : 0,
    );
    if (limit > 0 && motion.durationMs > limit) {
      const rate = limit / motion.durationMs;
      for (const m of [motion, reply.motion]) {
        m.msPerSecond *= rate;
        m.impactMs *= rate;
        m.durationMs *= rate;
      }
      reply.startMs *= rate;
      for (const h of [wound, counter, ...Array.from(splash.values(), (v) => v.injury)]) {
        if (h) { h.start *= rate; h.duration *= rate; }
      }
    }
  }
  return motion;
}
