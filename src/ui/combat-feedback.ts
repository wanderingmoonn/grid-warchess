import type { PlayerView } from '../core/fog.ts';
import type { Action, ActionResult, BoardUnit, City, CombatAction, CombatDefeats, GameState, PlayerId, Unit } from '../core/types.ts';
import { boardIdOf, boardOf } from '../core/board.ts';
import { bridgeCombatTarget } from '../core/bridges.ts';
import { canSiegeAt, cityName, cityTiles, simulateCombat, unitDisplayName, utype, type ActionTrace } from '../core/rules.ts';
import { returnedFire } from './combat-events.ts';
import { extraHpOf } from '../core/armor.ts';

import { combatTargetOf, distToUnit, footprintOf, isCityUnit } from '../core/query.ts';

export type { CombatAction };

export function isCombatAction(action: Action): action is CombatAction {
  return action.type === 'ATTACK' || action.type === 'SIEGE';
}

export function actionMovePath(action: Action, path: Extract<ActionResult, { ok: true }>['movePath']) {
  return action.type === 'MOVE' && path ? new Map([[action.unitId, path]]) : undefined;
}

/** 新兵、阵亡单位和换型单位的血量比例无法直接比较。 */
export function collectHpDrops(before: GameState, after: GameState, drops = new Map<string, number>()) {
  const previous = new Map<string, Unit>();
  for (const unit of before.units) previous.set(unit.id, unit);
  for (const unit of after.units) {
    const old = previous.get(unit.id);
    if (!old || old.type !== unit.type) continue;
    const oldMax = before.unitTypes[old.type]?.maxHp ?? 0;
    const newMax = after.unitTypes[unit.type]?.maxHp ?? 0;
    if (oldMax <= 0 || newMax <= 0) continue;
    const ratio = old.hp / oldMax;
    if (unit.hp / newMax < ratio - 0.001) drops.set(unit.id, ratio);
  }
  return drops;
}

export function unitImpacts(state: GameState, hpDrops: ReadonlyMap<string, number>, strikerId?: string | null) {
  const impacts = new Map<string, number>();
  for (const id of hpDrops.keys()) impacts.set(id, 1);
  if (strikerId && state.units.some((unit) => unit.id === strikerId)) impacts.set(strikerId, 0.55);
  return impacts;
}

export function isCombatTouchPointer({ pointerType }: PointerEvent): boolean {
  return pointerType === 'touch' || pointerType === 'pen';
}

export function shouldConfirmCombat(action: Action, touchInput: boolean, inspectMode: boolean): action is CombatAction {
  return (touchInput || inspectMode) && isCombatAction(action);
}

const ACTIONS_WITH_FEEDBACK = new Set<Action['type']>(['MOVE', 'ATTACK', 'SIEGE', 'RECRUIT', 'BUILD', 'UPGRADE', 'REBUILD']);

export function hasActionFeedback(action: Action): boolean {
  return ACTIONS_WITH_FEEDBACK.has(action.type);
}

/** 城体和铭牌的命中格只是锚点。直接点城格时保留玩家选的爆心。 */
export function cityAttackAt(
  s: GameState, attacker: Unit, city: City, hit: { x: number; y: number; cityId?: string },
): CombatAction | null {
  const canHit = ({ x, y }: { x: number; y: number }) => canSiegeAt(s, attacker, city, x, y);
  const cell = canHit(hit) ? hit : hit.cityId === city.id
    ? cityTiles(city).sort((a, b) => distToUnit(s, a, attacker) - distToUnit(s, b, attacker)).find(canHit)
    : undefined;
  return cell ? { type: 'ATTACK', unitId: attacker.id, targetId: city.id, x: cell.x, y: cell.y } : null;
}

export interface CombatHealth {
  name: string;
  before: number;
  after: number;
  removed: boolean;
  extraBefore?: number;
  extraAfter?: number;
}

export interface CombatForecast {
  action: CombatAction;
  attacker: CombatHealth;
  target: CombatHealth;
  collateral: number;
  countered?: boolean;
  city: boolean;
  cues: CombatCue[];
}

export interface CombatCue {
  x: number;
  y: number;
  size: number;
  text: string;
  self: boolean;
  below: boolean;
  inset: boolean;
  edge: 'left' | 'right' | '';
  tone: 'loss' | 'gain' | 'neutral';
  emphasis?: 'normal' | 'heavy' | 'kill' | 'siege';
}

function cue(
  s: GameState,
  piece: BoardUnit,
  text: string,
  self: boolean,
  below: boolean,
  delta: number,
  emphasis: CombatCue['emphasis'] = 'normal',
): CombatCue {
  const { x, y } = piece;
  const size = footprintOf(s, piece);
  const { w, h } = boardOf(s, boardIdOf(piece));
  const inset = below ? y + size >= h : y === 0;
  const edge = x === 0 ? 'left' : x + size >= w ? 'right' : '';
  return { x, y, size, text, self, below, inset, edge, tone: delta < 0 ? 'loss' : delta > 0 ? 'gain' : 'neutral', emphasis };
}

function combatCues(
  s: GameState, attacker: Unit, target: BoardUnit, self: CombatHealth, enemy: CombatHealth, forecast: boolean, bridge: boolean,
  defeats?: CombatDefeats, countered = false,
): CombatCue[] {
  // 额外生命会先吸收伤害，棋盘上的数字计入这部分。
  const change = (item: CombatHealth): number => item.after - item.before + (item.extraAfter ?? 0) - (item.extraBefore ?? 0);
  const signed = (delta: number): string => delta < 0 ? `−${-delta}` : delta > 0 ? `+${delta}` : '0';
  const city = isCityUnit(target);
  const lostSight = enemy.removed && !forecast && !bridge && !city && !defeats?.target;
  const targetDelta = lostSight ? 0 : change(enemy);
  const selfDelta = change(self);
  const targetText = enemy.removed
    ? forecast ? (city ? '预计破城' : '预计击破')
      : bridge ? '桥面坍塌' : city ? '城墙已破' : defeats?.target ? '已击杀' : '离开视野'
    : targetDelta === 0 ? '未减血' : signed(targetDelta);
  const dmg = Math.max(0, -targetDelta);
  const ratio = enemy.before > 0 ? dmg / enemy.before : 0;
  const targetEmphasis: CombatCue['emphasis'] = forecast
    ? 'normal'
    : city && enemy.removed
      ? 'siege'
      : enemy.removed && defeats?.target
        ? 'kill'
        : dmg >= 12 || ratio >= 0.45
          ? 'heavy'
          : 'normal';
  const cues = [cue(s, target, targetText, false, false, targetDelta, targetEmphasis)];
  if (selfDelta || self.removed || countered) {
    const selfEmphasis: CombatCue['emphasis'] = !forecast && self.removed && defeats?.attacker ? 'kill' : 'normal';
    const label = countered ? '反击' : '本方';
    const selfText = self.removed ? (defeats?.attacker ? '本方阵亡' : '本方离场')
      : selfDelta === 0 ? '反击未减血' : `${label} ${signed(selfDelta)}`;
    cues.push(cue(s, attacker, selfText, true, true, selfDelta, selfEmphasis));
  }
  return cues;
}

function combatHealth(
  before: GameState, after: GameState, attacker: Unit, target: BoardUnit, action: CombatAction,
): { attacker: CombatHealth; target: CombatHealth } {
  const city = isCityUnit(target);
  const cityAfter = city ? after.cities.find((entry) => entry.id === target.id) : undefined;
  return {
    attacker: health(before, attacker, after.units.find((entry) => entry.id === attacker.id)),
    target: city ? {
      name: cityName(target), before: target.hp,
      after: Math.max(0, cityAfter?.hp ?? 0), removed: !cityAfter || cityAfter.ruined === true,
    } : health(before, target, bridgeCombatTarget(after, attacker, action)?.target ?? after.units.find((entry) => entry.id === target.id)),
  };
}

function health(s: GameState, before: Unit, after?: Unit): CombatHealth {
  return {
    name: unitDisplayName(s, before),
    before: before.hp,
    after: Math.max(0, after?.hp ?? 0),
    removed: !after,
    extraBefore: extraHpOf(before),
    extraAfter: after ? extraHpOf(after) : 0,
  };
}

export function forecastCombat(view: PlayerView, me: PlayerId, action: CombatAction): CombatForecast | null {
  const s = view.state;
  const attacker = s.units.find((unit) => unit.id === action.unitId);
  if (!attacker || attacker.owner !== me || s.current !== me) return null;
  const target = combatTargetOf(s, action);
  if (!target) return null;
  const trace: ActionTrace = {};
  const result = simulateCombat(s, action, trace);
  if (!result.ok) return null;
  const after = result.state;
  const hp = combatHealth(s, after, attacker, target, action);
  return {
    action,
    ...hp,
    collateral: s.units.filter((unit) => unit.id !== attacker.id && unit.id !== target.id &&
      (after.units.find((entry) => entry.id === unit.id)?.hp ?? 0) < unit.hp).length,
    city: isCityUnit(target),
    countered: !!trace.countered,
    cues: combatCues(s, attacker, target, hp.attacker, hp.target, true, false, undefined, trace.countered),
  };
}

export function combatResultCues(
  before: PlayerView, after: PlayerView, action: CombatAction, defeats?: CombatDefeats, trace?: ActionTrace,
): CombatCue[] {
  const attacker = before.state.units.find((unit) => unit.id === action.unitId);
  if (!attacker) return [];
  const bridge = bridgeCombatTarget(before.state, attacker, action);
  const target = bridge?.target ?? combatTargetOf(before.state, action);
  if (!target) return [];
  const hp = combatHealth(before.state, after.state, attacker, target, action);
  const countered = !isCityUnit(target) &&
    returnedFire(before.state, target, after.state.units.find((v) => v.id === target.id), trace);
  return combatCues(before.state, attacker, target, hp.attacker, hp.target, false, !!bridge, defeats, countered);
}

export function combatCuesHtml(cues: readonly CombatCue[]): string {
  return cues.map(({ x, y, size, text, self, below, inset, edge, tone, emphasis }) =>
    `<span class="combat-cue ${tone}" data-side="${self ? 'self' : 'target'}" data-below="${below}" data-edge="${edge}"${emphasis && emphasis !== 'normal' ? ` data-emphasis="${emphasis}"` : ''} ${inset ? 'data-inset' : ''} style="grid-area:${y + 1}/${x + 1}/span ${size}/span ${size}"><b>${escapeHtml(text)}</b></span>`,
  ).join('');
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function healthHtml(label: string, item: CombatHealth, city = false): string {
  const delta = item.after - item.before;
  const maxRef = Math.max(1, item.before);
  const remainPct = Math.max(0, Math.min(100, Math.round((item.after / maxRef) * 100)));
  return `<div class="combat-health">
    <div class="combat-health-head"><span>${label}</span><b>${escapeHtml(item.name)}</b></div>
    <div class="combat-health-nums"><b>${item.before} → ${item.after}</b><strong class="${delta < 0 ? 'loss' : delta > 0 ? 'gain' : 'neutral'}">${delta > 0 ? '+' : ''}${delta}</strong></div>
    <div class="combat-hp-track"><i style="width:${remainPct}%" class="${item.removed ? 'is-dead' : ''}"></i></div>
    ${(item.extraBefore ?? 0) > 0 || (item.extraAfter ?? 0) > 0 ? `<small>额外生命 ${item.extraBefore ?? 0} → ${item.extraAfter ?? 0}</small>` : ''}
    ${item.removed ? `<small class="combat-ko">${city ? '城破后需派兵接管' : '预计离场'}</small>` : ''}
  </div>`;
}

export function combatForecastHtml(forecast: CombatForecast, pinned: boolean, compact = false): string {
  const response = forecast.city ? '' : forecast.countered ? '会反击' : '无反击';
  if (compact) {
    const currentHealth = (label: string, item: CombatHealth): string =>
      `<div><span>${label} · ${escapeHtml(item.name)}</span><b>${item.before} → ${item.after}</b>${
        (item.extraBefore ?? 0) > 0 || (item.extraAfter ?? 0) > 0
          ? `<small>额外生命 ${item.extraBefore ?? 0} → ${item.extraAfter ?? 0}</small>` : ''
      }</div>`;
    return `<div class="combat-summary" aria-label="${forecast.city ? '攻城预估' : '攻击预估'}">
      ${currentHealth('本方', forecast.attacker)}
      ${currentHealth(forecast.city ? '城墙' : `目标 · ${response}`, forecast.target)}
    </div>
    ${forecast.collateral ? `<small class="combat-collateral">预计波及 ${forecast.collateral} 个可见单位</small>` : ''}
    <div class="combat-buttons">
      <button class="btn" data-combat="cancel">取消</button>
      <button class="btn btn-primary" data-combat="confirm">确认${forecast.city ? '攻城' : '攻击'}</button>
    </div>`;
  }
  return `<div class="combat-preview-head"><b>${forecast.city ? '攻城预览' : '交锋预览'}</b>
    <button class="btn btn-sm" data-combat="cancel" aria-label="关闭攻击预览">关闭</button></div>
    <div class="combat-clash-grid">
      ${healthHtml('本方生命', forecast.attacker)}
      ${healthHtml(forecast.city ? '目标耐久' : '目标生命', forecast.target, forecast.city)}
    </div>
    <p class="combat-preview-note">${forecast.collateral > 0 ? `波及 ${forecast.collateral} 个可见单位。` : ''}${response ? '目标' + response + '。' : ''}伏兵与事件可能影响结果。</p>
    <button class="btn btn-primary btn-block" data-combat="confirm">${pinned ? '确认' : '执行'}${forecast.city ? '攻城' : '攻击'}</button>`;
}

export function actionFeedback(
  before: PlayerView, after: PlayerView, action: Action, defeats?: CombatDefeats, trace?: ActionTrace,
): string | null {
  const unit = 'unitId' in action ? before.state.units.find((entry) => entry.id === action.unitId) : undefined;
  const name = unit ? unitDisplayName(before.state, unit) : '单位';
  if (action.type === 'MOVE') {
    const tile = `${String.fromCharCode(65 + action.x)}${action.y + 1}`;
    const now = after.state.units.find((u) => u.id === action.unitId);
    const hits = trace?.volleys?.filter((t) => t.targetId === unit?.id);
    const ambush = hits?.length ? '，遭建筑射击' : '';
    if (!now) return `${name} 移向 ${tile}${ambush}，${hits?.some((h) => h.defeated) ? '已阵亡' : '已离场'}`;
    const loss = unit ? unit.hp + extraHpOf(unit) - now.hp - extraHpOf(now) : 0;
    const change = loss > 0 ? `，生命减少 ${loss}` : ambush ? '，未减血' : '';
    return `${name} 已移动到 ${tile}${ambush}${change}`;
  }
  if (action.type === 'ATTACK' || action.type === 'SIEGE') {
    const bridge = unit && bridgeCombatTarget(before.state, unit, action);
    if (unit && bridge) {
      const remaining = bridgeCombatTarget(after.state, unit, action)?.bridge;
      const bridgeName = utype(before.state, bridge.bridge.type).name;
      return remaining ? `${bridgeName}耐久 ${bridge.bridge.hp} → ${remaining.hp}` : `${bridgeName}耐久归零，桥面坍塌`;
    }
    const target = combatTargetOf(before.state, action);
    if (!target) return '攻击已结算';
    const remaining = combatTargetOf(after.state, action);
    const city = isCityUnit(target);
    const defeated = !remaining && !city && defeats?.target === true;
    const targetName = city ? cityName(target) : unitDisplayName(before.state, target);
    const current = remaining ? Math.max(0, remaining.hp) : defeated ? 0 : '当前不可见';
    const self = unit ? after.state.units.find((entry) => entry.id === unit.id) : undefined;
    const selfLoss = unit && (self || defeats?.attacker)
      ? Math.max(0, unit.hp + extraHpOf(unit) - (self?.hp ?? 0) - (self ? extraHpOf(self) : 0)) : 0;
    const countered = !city && returnedFire(before.state, target, after.state.units.find((v) => v.id === target.id), trace);
    const extraBefore = city ? 0 : extraHpOf(target);
    const extraAfter = remaining && !isCityUnit(remaining) ? extraHpOf(remaining) : defeated ? 0 : extraBefore;
    const status = defeated ? '；已击杀' : !remaining ? '；目标已离开当前视图'
      : isCityUnit(remaining) && remaining.ruined ? '；城墙已破，派兵接管' : '';
    return `${name} → ${targetName}：${target.hp} → ${current}${extraBefore !== extraAfter ? `；额外生命 ${extraBefore} → ${extraAfter}` : ''}${countered ? '，遭到反击' : ''}${selfLoss > 0 ? `，本方损失 ${selfLoss} 生命` : ''}${status}`;
  }
  if (action.type === 'RECRUIT') return `${before.state.unitTypes[action.unitType]?.name ?? '新兵'} 已生产，本回合不能行动`;
  if (action.type === 'BUILD') return `${before.state.unitTypes[action.unitType]?.name ?? '建筑'} 已下达建造指令`;
  if (action.type === 'UPGRADE') return '城市时代已升级，可在生产列表查看新兵种';
  if (action.type === 'REBUILD') return '城市已重建';
  return null;
}
