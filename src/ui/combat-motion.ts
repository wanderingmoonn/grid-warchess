import { injury, type Injury } from './combat-reaction.ts';
import { resolveArmorWeapon } from '../core/armor.ts';
import { boardIdOf, boardIds, boardOf } from '../core/board.ts';
import { bridgeCombatTarget } from '../core/bridges.ts';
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
  counter?: Injury;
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

/** 只从玩家可见信息取姿势。失去视野不能当作阵亡，也不沿弹道透露雾内的攻击者。 */
export function combatMotion(
  before: PlayerView,
  after: PlayerView,
  action: CombatAction,
  board: BoardId,
  defeats?: CombatDefeats,
  aiDelay?: number,
): CombatMotion | undefined {
  const s = before.state;
  const attacker = s.units.find((u) => u.id === action.unitId);
  if (!attacker || boardIdOf(attacker) !== board || aiDelay === 0) return;
  // 只给有对应动作的本体播放，雕像等借用外形的单位不借用攻击。
  const baseType = baseUnitType(attacker.type);
  const native = combatModel(baseType);
  const art = unitArtIdOf(attacker.type, s.unitTypes[attacker.type]?.artId, attacker.custom);
  // 矮人王「投斧」状态发起攻击时改为原地远程掷斧，不整个人冲上去近身打
  const throwAxe = baseType === 'dwarf-king' && art === 'dwarf-king' && (attacker.status?.['hero-throw-axe'] ?? 0) > 0;
  // 时代 7/8 装甲素体按实际开火的模块动态挑选武器动画（轨道炮/激光/等离子/喷火/微导弹/链锯/等离子刃/冲撞等）
  let armorWeapon: string | undefined;
  if (s.unitTypes[attacker.type]?.armorFrame) {
    const pick = resolveArmorWeapon(s, attacker, action.weapon, s.turn);
    if (pick.kind === 'weapon') armorWeapon = pick.moduleId;
    else if (pick.kind === 'ram') armorWeapon = 'ram';
    else if (action.weapon) armorWeapon = action.weapon;
  }
  const weaponModelId = armorWeaponModelId(armorWeapon);
  const model = native && combatModel(throwAxe ? 'dwarf-king-throw' : (weaponModelId ?? art));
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
      ![before, after].every((v) => v.visibleByBoard[board]?.includes(old.y * boardOf(v.state, board).w + old.x))
    )
      continue;
    splash.set(old.id, { unit: old, injury: hit });
  }
  if (!model && !wound && !splash.size) return;
  // 反击在首轮命中之后，前后排的弹道仍属于同一次结算。
  const counter = injury(
    attacker,
    after.state.units.find((u) => u.id === attacker.id),
    !!defeats?.attacker,
    impactMs + (interval + 0.25) * msPerSecond,
    msPerSecond,
  );
  return {
    kind,
    ...(armorWeapon ? { weapon: armorWeapon } : {}),
    wound,
    splash,
    counter,
    board,
    attacker,
    target: unit,
    surface:
      s.unitTypes[targetType]?.bridges || targetType === 'anc_palisade'
        ? 'timber'
        : s.unitTypes[targetType]?.domain === 'water'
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
    ),
  };
}
