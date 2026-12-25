/**
 * 「渡劫者」的能力定义（信息深度 201）与它的几条规则（2026-12-25 R4 E 步 S5）。
 *
 * 规则拆开：
 *   ① 「雷 / 电」来源判定：`isThunderSource(sourceName)` —— 名字里含「雷」或「电」就算，不区分来源是谁。
 *      名字来自 S2 的 `sourceName`（单位名 / 技能名 / 状态名 / 地形名 / 能力名 / 物品名 / 场名）。
 *      无主伤害（没有 sourceName）不算。
 *      「引雷」回合末爆发那一下的来源名就叫「引雷」——它也算雷/电，所以它会伤到自己时触发
 *      渡劫者自己的「降到 1 + 回 10 血 + 清空引雷」（作者 2026-12-25：这个状态叫「引雷」,
 *      就是要自己能清除自己的，不加特例）。
 *   ② 减伤「降到 1」：走扩展钩子 `onBeforeLoseHp`（位置在护盾之后、扣血之前）。
 *      返回「减掉 amount - 1」= 把剩下的压到 1。深度 201。
 *   ③ 回 10 血 + 清引雷：走扩展钩子 `onUnitDamaged`（真的掉了血才调，被护盾全吃掉不调）。
 *   ④ 回合开始 +1 层引雷：能力 `onTurnStart`（TURN_START.self + 31，和勺子错开一格）。
 *   ⑤ 回合结束结算：能力 `onTurnEnd` —— 按引雷层数 n，走核心 `strikeCoverCells` 的覆盖格；
 *      自己吃主伤害 10×n²（物理、吃护甲），覆盖格内**所有单位（不分阵营）**各吃一份。
 */
import type { AbilityApi, TurnEndCtx } from '../../ability-hooks.ts';
import type { AbilityDef } from '../../abilities.ts';
import { TURN_START } from '../../ability-hooks.ts';
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { footprintOf } from '../../query.ts';
import { putStatusFromExtension } from '../../statuses.ts';
import { TRIBULATION_ABILITY, TRIBULATION_DEPTH, TRIBULATION_STATUS } from './data.ts';
import { containmentStrikeCover } from '../common/strike-hook.ts';

/** 「引雷」爆发这一下的来源名（它就是「引雷」这个名字本身——不是特例） */
export const THUNDER_BURST_SOURCE = '引雷';

/**
 * 名字里含「雷」或「电」就算雷/电来源（2026-12-25 作者定）。
 * 不区分外来还是自己：「引雷」爆发那一下来源名就叫「引雷」，同样算。
 * （作者 2026-12-25 晚：这个状态叫「引雷」就是要自己能清除自己的，不要特例。）
 */
export function isThunderSource(name: string | undefined | null): boolean {
  if (!name) return false;
  return name.includes('雷') || name.includes('电');
}

/** 这个单位身上「引雷」的层数（没有 = 0） */
export function thunderStacksOf(u: Unit): number {
  const v = u.status?.[TRIBULATION_STATUS];
  return typeof v === 'number' && v > 0 ? v : 0;
}

/** 给单位叠一层引雷（走统一入口：免疫 / 状态施加前裁决照常；深度 201） */
export function addThunderStack(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  const cur = thunderStacksOf(u);
  return putStatusFromExtension(s, u, TRIBULATION_STATUS, cur + 1, undefined, TRIBULATION_ABILITY);
}

/** 清空身上的引雷（被雷/电来源实际造成伤害后） */
export function clearThunderStacks(u: Unit): void {
  if (!u.status || !(TRIBULATION_STATUS in u.status)) return;
  const next = { ...u.status };
  delete next[TRIBULATION_STATUS];
  u.status = next;
}

/** 这个单位带着渡劫者能力吗 */
export function hasTribulation(u: Unit): boolean {
  return (u.extraAbilities ?? []).includes(TRIBULATION_ABILITY);
}

/**
 * 回合结束那一下：按引雷层数 n 结算。
 *   · 自己吃主伤害 10×n²（物理、吃护甲）—— `api.hurtPhysical` 是「数值是攻击力」那条路：先减护甲。
 *   · 覆盖格 = 核心 `strikeCoverCells`（以自己那格为圆心、半径 n、非直线），**所有单位不分阵营**
 *     各吃一份 10×n²（物理、吃护甲）。
 * 返回给战报用的那一行（没结算返回 null）。
 */
export function settleThunderAtTurnEnd(s: GameState, self: Unit, api: AbilityApi): string | null {
  const n = thunderStacksOf(self);
  if (n <= 0) return null;
  const raw = 10 * n * n;
  const name = s.unitTypes[self.type]?.name ?? self.type;
  // ① 自己吃主伤害（物理、吃护甲）；来源名就是「引雷」自己——它算雷/电，所以这一下也会触发
  //    渡劫者自己的「降到 1 + 回 10 血 + 清空引雷」（作者 2026-12-25：引雷就是要自己能清除自己的）。
  const selfDealt = api.hurtPhysical(s, self, raw, { sourceName: THUNDER_BURST_SOURCE });
  // ② 以自己为中心、半径 n 的覆盖格 → 格内所有单位（不分阵营）各吃一份。
  //    先算覆盖格再结算：伤害钩子里别人的状态可能变，但格子的几何在开打前就该定死。
  const g = boardOf(s, boardIdOf(self));
  const cover = new Set(containmentStrikeCover(g, { x: self.x, y: self.y }, { x: self.x, y: self.y }, n, false));
  const victims: Unit[] = [];
  for (const v of [...s.units]) {
    if (v.id === self.id || v.hp <= 0) continue;
    if (boardIdOf(v) !== boardIdOf(self)) continue;
    const fp = Math.max(1, footprintOf(s, v));
    let inCover = false;
    for (let dy = 0; dy < fp && !inCover; dy += 1) {
      for (let dx = 0; dx < fp; dx += 1) {
        const x = v.x + dx;
        const y = v.y + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        if (cover.has(y * g.w + x)) { inCover = true; break; }
      }
    }
    if (inCover) victims.push(v);
  }
  let hit = 0;
  for (const v of victims) {
    if (v.hp <= 0) continue;
    api.hurtPhysical(s, v, raw, { sourceName: THUNDER_BURST_SOURCE });
    hit += 1;
  }
  return `${name} 引雷爆发（${n} 层）：自己受 ${selfDealt} 点，溅射波及 ${hit} 个单位`;
}

/**
 * 「雷/电来源降到 1」：在护盾之后、扣血之前问（`onBeforeLoseHp`）。
 * 返回要减掉的量（`amount - 1`）；不是雷/电、或者已经 ≤1 → 0（不表态）。
 */
export function thunderReduceCut(victim: Unit, amount: number, sourceName: string | undefined): number {
  if (amount <= 1) return 0;
  if (!hasTribulation(victim)) return 0;
  if (!isThunderSource(sourceName)) return 0;
  return amount - 1;
}

/**
 * 「被雷/电实际伤到」：回 10 血 + 清空引雷（`onUnitDamaged`，只在真的掉血时调）。
 * 回血就是回血：不看兵种能不能被治疗（作者 2026-12-25：不要特例）。回血上限 = `maxHpOf`。
 */
export function thunderAfterDamaged(
  s: GameState,
  victim: Unit,
  api: AbilityApi,
  sourceName: string | undefined,
): void {
  if (!hasTribulation(victim) || victim.hp <= 0) return;
  if (!isThunderSource(sourceName)) return;
  clearThunderStacks(victim);
  const cap = api.maxHpOf(s, victim);
  victim.hp = Math.min(cap, victim.hp + 10);
}

export const TRIBULATION_ABILITY_DEF: AbilityDef = {
  id: TRIBULATION_ABILITY,
  name: '渡劫者',
  summary:
    '受名字里含「雷」或「电」的来源伤害时：护盾之后剩下的降到 1 点，并回复 10 点生命、清空引雷。每回合开始叠 1 层引雷；自己回合结束按层数 n 承受 10×n² 物理伤害并溅射半径 n 内所有单位。',
  group: 'defense',
  infoDepth: TRIBULATION_DEPTH,
  hooks: {
    onTurnStart: [
      {
        stage: TURN_START.self + 31,
        apply: (c) => {
          if (c.self.hp <= 0) return;
          addThunderStack(c.state, c.self);
        },
      },
    ],
    onTurnEnd: [
      {
        stage: 400,
        apply: (c: TurnEndCtx) => {
          const line = settleThunderAtTurnEnd(c.state, c.self, c.api);
          if (line) c.api.pushLog(c.state, c.owner, line, true);
        },
      },
    ],
  },
};
