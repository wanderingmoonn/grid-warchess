/**
 * 增殖蜡像 · 「同化」（S3，2026-12-17）：被蜡像**造成伤害并破防**的单位，立刻变为
 * 一只新的增殖蜡像。
 *
 * 口径（作者 2026-12-17 10:58 / 11:02 定）：
 *   · 「破防」= **实际扣了血**（`hp` 下降）——挂在 `ExpansionHooks.onUnitDamaged`
 *     上（`amount` 是实际写进 hp 的数，`toHp`；0 不来 / 被甲吃光不算）；
 *   · **对城市 / 建筑不生效**（`category === 'building'` 跳过）；
 *   · 来源必须是**蜡像**（`source.type === WAX`）——不是被别的单位打；
 *   · 目标不能是蜡像自己（`type === WAX` 不触发，免得自己打自己复制）；
 *   · 被同化的单位**原地**变成蜡像（同主人、满血）——把死者摘掉，`api.spawn`。
 *     原单位若没死（还活着）也会被替换成蜡像（"立刻变为"）。
 *
 * 和 P5（粉末雨打死的人变雕像）同一个做法：`api.spawn` + 摘掉原单位。
 * 注意：`onUnitDamaged` 在 `recordDamage` 之前；被同化者已经 `hp` 降过，这里
 * 只是把"它"换成一只新的蜡像——击杀归属等照旧由调用方处理（原单位已被摘掉）。
 */
import type { GameState, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { WAX } from './data.ts';
import { assignWaxArt } from './art.ts';

/** 这个单位算不算"建筑/城市"（不同化）。 */
function isBuilding(s: GameState, u: Unit): boolean {
  return s.unitTypes[u.type]?.category === 'building';
}

/**
 * S3 同化钩子（`CONTAINMENT.hooks.onUnitDamaged`）：
 * 蜡像打出了实际伤害 → 目标（非建筑、非蜡像）原地变一只新的蜡像。
 */
export function assimilateOnWaxDamage(c: {
  state: GameState;
  unit: Unit;
  amount: number;
  source?: Unit;
  api: AbilityApi;
}): void {
  const { state, unit, amount, source, api } = c;
  if (!source || source.type !== WAX) return;   // 只有蜡像打出来的才同化
  if (amount <= 0) return;                       // 没实际掉血（被甲吃光 / 0 伤）→ 不算破防
  if (unit.type === WAX) return;                 // 蜡像打蜡像不触发（同类不互相同化）
  if (unit.hp <= 0 && unit.type === WAX) return; // 冗余保护
  if (isBuilding(state, unit)) return;           // 城市 / 建筑不被同化
  // 已经不在场上了（奇异情况）就别动
  const idx = state.units.findIndex((u) => u.id === unit.id);
  if (idx < 0) return;

  // 原地换成一只新的蜡像（同主人、满血）
  const owner = unit.owner;
  const x = unit.x;
  const y = unit.y;
  const board = unit.board;
  /*
   * 2026-12-17 用户：同化**绕过了死亡钩子**——很多“死亡时触发”的东西没跑。
   * 修：先走**完整死亡流程**（`api.killUnit`：摘掉、写阵亡、损失统计、`onDeath` 亡语、
   * `onUnitKilled` 钩子…），再 spawn 新蜡像。
   * （killUnit 会触发 `onUnitKilled` → 比如粉末雨等；victim 已不在 units 里后 spawn 才放得下。）
   */
  api.killUnit(state, unit, source, '被蜡像击伤的人形被蜡封住了。');
  api.spawn(state, owner, WAX, x, y, board);
  const spawned = state.units[state.units.length - 1];
  // 同化：新蜡像用**被同化的单位**的美术贴图（2026-12-17）
  if (spawned) assignWaxArt(state, spawned, { mode: 'assimilate', victim: unit });
  api.pushLog(state, owner, '被蜡像击伤的人形被蜡封住了——原地变成一只新的增殖蜡像。', true);
}
