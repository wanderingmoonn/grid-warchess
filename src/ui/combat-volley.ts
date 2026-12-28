import type { Action, BoardId, Unit } from '../core/types.ts';
import { boardIdOf, boardOf } from '../core/board.ts';
import { viewOnBoard, type PlayerView } from '../core/fog.ts';
import type { ActionTrace } from '../core/rules.ts';
import { responseMotion, type CombatMotion } from './combat-motion.ts';
import { injury, type Injury } from './combat-reaction.ts';
import { planMarch, type March } from './march.ts';

export interface VolleyMotion {
  board: BoardId;
  march?: March;
  /** 每条可见火线只画一次连射。多座建筑同时开火，伤亡按目标合并。 */
  shots: Array<{ motion: CombatMotion; startMs: number }>;
  shooters: Set<string>;
  victims: Map<string, { unit: Unit; injury: Injury; sourceX: number; sourceY: number }>;
  impactMs: number;
  durationMs: number;
}

type Paths = Parameters<typeof planMarch>[2];

/** 只从两次可见快照取棋子。不能用省略、失去视野、换图或生命差反推开火者。 */
export function volleyMotion(
  before: PlayerView, after: PlayerView, action: Action, trace: ActionTrace, board: BoardId,
  paths?: Paths, me?: string, budget?: number, aiDelay?: number, primary?: CombatMotion,
): VolleyMotion | undefined {
  if (!trace.volleys?.length || aiDelay === 0 || budget === 0) return;
  const old = new Map(before.state.units.map((u) => [u.id, u]));
  const now = new Map(after.state.units.map((u) => [u.id, u]));
  // 换手也可能切换玩家视野。要求同一张图的两次视图都能看见射击位置。
  const visible = (v: PlayerView) => {
    if (!v.state.fog) return () => true;
    const seen = new Set(v.visibleByBoard[board] ?? []);
    const width = boardOf(v.state, board).w;
    return (x: number, y: number) => seen.has(y * width + x);
  };
  if (!before.visibleByBoard[board] || !after.visibleByBoard[board]) return;
  const wasSeen = visible(before), seen = visible(after);
  const known = (x: number, y: number) => wasSeen(x, y) && seen(x, y);
  const reserved = (id: string) => primary && (id === primary.attacker.id || id === primary.target?.id || primary.splash.has(id));
  const arrivals = new Map<string, Unit>();
  const pace = aiDelay == null ? 245 : Math.max(50, Math.min(165, aiDelay * 0.65));
  const lines = new Map<string, CombatMotion>();
  const wounded = new Map<string, { source: Unit; target: Unit; fatal: boolean }>();
  const sources = new Set<string>();
  for (const hit of trace.volleys) {
    if (hit.board !== board || reserved(hit.sourceId) || reserved(hit.targetId)) continue;
    const source = old.get(hit.sourceId), emitter = now.get(hit.sourceId);
    if (!source || !emitter || source.type !== emitter.type || source.owner !== emitter.owner ||
        boardIdOf(source) !== board || boardIdOf(emitter) !== board ||
        source.x !== emitter.x || source.y !== emitter.y || !known(source.x, source.y)) continue;
    const previous = old.get(hit.targetId), current = now.get(hit.targetId);
    const target = previous ?? current;
    if (!target || (!current && !hit.defeated) || boardIdOf(target) !== board || !known(hit.x, hit.y)) continue;
    if (current && (boardIdOf(current) !== board || current.type !== target.type || current.owner !== target.owner ||
        current.x !== hit.x || current.y !== hit.y)) continue;
    const mover = action.type === 'MOVE' && action.unitId === hit.targetId && action.x === hit.x && action.y === hit.y;
    if (!mover && (target.x !== hit.x || target.y !== hit.y)) continue;
    const at = mover ? { ...target, x: hit.x, y: hit.y } : target;
    if (mover) arrivals.set(at.id, at);
    if (!hit.splash) {
      const key = source.id + '>' + at.id;
      // 大地图的全回合齐射不按建筑数排队，限制同时绘制的弹道。
      if (lines.size < 8 && !lines.has(key)) {
        const shot = responseMotion(before.state, source, at, pace);
        if (shot) {
          lines.set(key, shot);
          sources.add(source.id);
        }
      }
    }
    if (previous && (wounded.size < 16 || wounded.has(at.id))) {
      wounded.set(at.id, { source, target: at, fatal: hit.defeated && !current });
    }
  }
  if (!lines.size) return;
  const mover = action.type === 'MOVE' ? arrivals.get(action.unitId) : undefined;
  const march = mover && paths ? planMarch(viewOnBoard(before, board), viewOnBoard(after, board), paths, me, budget, mover) : undefined;
  const firstHit = Math.max(march?.durationMs ?? 0, ...Array.from(lines.values(), (v) => v.impactMs));
  const shots: VolleyMotion['shots'] = [];
  let durationMs = firstHit;
  for (const motion of lines.values()) {
    const startMs = firstHit - motion.impactMs;
    shots.push({ motion, startMs });
    durationMs = Math.max(durationMs, startMs + motion.durationMs);
  }
  const victims: VolleyMotion['victims'] = new Map();
  for (const { source, target, fatal } of wounded.values()) {
    if (sources.has(target.id)) continue;
    const hit = injury(target, now.get(target.id), fatal, firstHit, pace * 1.35);
    if (!hit) continue;
    victims.set(target.id, { unit: target, injury: hit, sourceX: source.x, sourceY: source.y });
    durationMs = Math.max(durationMs, firstHit + hit.duration);
  }
  // AI 移动和换手时沿用已有的步时。同步缩放弹道、落点和受击，不按炮台数追加等待。
  const cap = aiDelay == null ? undefined : budget ?? aiDelay;
  const rate = cap && durationMs > cap ? cap / durationMs : 1;
  if (rate < 1) {
    if (march) march.durationMs *= rate;
    for (const shot of shots) {
      shot.startMs *= rate;
      shot.motion.msPerSecond *= rate;
      shot.motion.impactMs *= rate;
      shot.motion.durationMs *= rate;
    }
    for (const { injury: hit } of victims.values()) {
      hit.start *= rate;
      hit.duration *= rate;
    }
  }
  return { board, shots, shooters: sources, victims, march, impactMs: firstHit * rate, durationMs: durationMs * rate };
}
