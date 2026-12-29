/**
 * 增殖蜡像 · 「蜡像化」。
 *
 * 口径：
 *   · 蜡像「同化」不再当场把人变蜡像，而是给挨了破防的目标贴 1 层负面状态「蜡像化」
 *     （只剩 1 回合）；
 *   · 「蜡像化」倒数到 0（回合开始被引擎删掉之前）→ 给这个单位造成**最大生命值 101%**
 *     的**无视护甲**伤害；
 *   · 如果因此死亡 → 原地变成一只新的增殖蜡像（同主人、满血、用被同化单位的美术）；
 *   · 信息深度：同化能力 99、蜡像化状态 99（「比普通强，但弱于所有其他收容物」——
 *     比雕像状态抗性 100 浅 → 雕像挡得住；比蜡化 103 浅）。
 *
 * 实现：
 *   · 状态 `wax-petrify` 注册在状态表里，`onExpire` 里扣血（`c.hurt` 是内源损耗 =
 *     不吃护甲，符合「无视护甲」）；
 *   · 「死亡 → 原地变蜡像」放在 `onUnitKilled`（扩展钩子）里：看死者身上有没有
 *     蜡像化标记，有就 spawn 一只新蜡像（用原单位美术、认领 `@wax-effigy` 席位由
 *     出场钩子自动做）。
 *   · 施加来源：`putStatusFromExtension(..., WAX_ASSIMILATE)` —— 同化能力的信息深度 99
 *     参与「状态施加前」裁决（雕像状态抗性 100 更深 → 挡得住）。
 */
import type { GameState, Unit } from '../../types.ts';
import { registerStatus, putStatusFromExtension, type StatusDef } from '../../statuses.ts';
import { WAX, WAX_ASSIMILATE, WAX_PETRIFY_STATUS } from './data.ts';
export { WAX_PETRIFY_STATUS } from './data.ts';
import { assignWaxArt } from './art.ts';

/** 蜡像化状态的信息深度（99） */
export const WAX_PETRIFY_DEPTH = 99;

/**
 * 死亡时「要不要原地变蜡像」的标记：在 `onExpire` 里扣完血后要看单位是否因它而死，
 * 所以把「这一下是蜡像化杀的」记在 `custom` 里（`onUnitKilled` 读它）。
 * 记录格式：`{ owner, byArtVictim: true }`——owner 是原主人（生成的新蜡像归属）。
 */
export const WAX_PETRIFY_MARK = 'wax:petrifyMark';

/** 这个单位身上有没有「蜡像化」状态 */
export function hasWaxPetrify(u: Unit): boolean {
  const v = u.status?.[WAX_PETRIFY_STATUS];
  return typeof v === 'number' && v > 0;
}

/**
 * 「蜡像化」状态定义：到 0 时造成最大生命 101% 的无视护甲伤害；若因此死亡 → 原地变蜡像。
 *
 * 状态值 = 剩余回合（1）。`onExpire` 在 `tickStatuses` 里「1 → 0 被删之前」调。
 */
export const WAX_PETRIFY_STATUS_DEF: StatusDef = {
  id: WAX_PETRIFY_STATUS,
  name: '蜡像化',
  summary: '倒数 1 回合；到期时受到最大生命值 101% 的无视护甲伤害，若因此死亡则原地变成一只增殖蜡像。',
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 610,
  traits: { 'containment:infoDepth': WAX_PETRIFY_DEPTH },
  onExpire: (c) => {
    const u = c.unit;
    if (u.hp <= 0) return null;
    /* 到期：最大生命 101% 的无视护甲伤害（`hurt` = 内源损耗，不吃护甲） */
    const before = u.hp;
    c.hurt(Math.ceil(c.maxHpOf(u) * 101 / 100));
    if (u.hp <= 0 && before > 0) {
      /* 真的死了 → 记一笔「因蜡像化而死」，留给 `onUnitKilled` 原地变蜡像 */
      u.custom = { ...(u.custom ?? {}), [WAX_PETRIFY_MARK]: { owner: u.owner } };
    }
    return null;
  },
  detail: (val) => `蜡像化：还剩 ${val} 回合，到期受最大生命 101% 的无视护甲伤害，若因此死亡则变成增殖蜡像`,
};

// 注册蜡像化状态（和别的收容物状态同一个写法：定义时就注册）
registerStatus(WAX_PETRIFY_STATUS_DEF);

/**
 * 给目标贴「蜡像化」（1 回合）。返回是否贴上（被免疫 / 状态抗性挡掉 → false）。
 * 施加来源 = 蜡像 + 同化能力（信息深度 99 参与状态施加前裁决）。
 */
export function applyWaxPetrify(s: GameState, target: Unit, source?: Unit): boolean {
  return putStatusFromExtension(s, target, WAX_PETRIFY_STATUS, 1, source, WAX_ASSIMILATE);
}

/**
 * 死亡时：这个单位是不是因「蜡像化」而死 → 原地变一只新的增殖蜡像。
 *
 * 接在扩展钩子 `onUnitKilled`（`fireKilled` 里，`victim` 已被从 units 摘除、但还带着
 * 死前的 `type/x/y/board/owner/custom`）。
 *   · 只认带 `custom[WAX_PETRIFY_MARK]` 的死者（即蜡像化到期打死的）；
 *   · 原地 spawn 一只满血蜡像（同主人；用被同化单位的美术）；`api.spawn` 会触发
 *     出场钩子 → 自动认领 `@wax-effigy` 席位。
 */
export function petrifyOnKilled(c: {
  state: GameState;
  victim: Unit;
  api: { spawn: (s: GameState, owner: import('../../types.ts').PlayerId, type: string, x: number, y: number, board?: import('../../types.ts').BoardId) => void; pushLog: (s: GameState, p: import('../../types.ts').PlayerId, text: string, open?: boolean) => void };
}): void {
  const { state, victim, api } = c;
  const mark = victim.custom?.[WAX_PETRIFY_MARK] as { owner?: import('../../types.ts').PlayerId } | undefined;
  if (!mark) return;
  const owner = mark.owner ?? victim.owner;
  api.spawn(state, owner, WAX, victim.x, victim.y, victim.board ?? undefined);
  const spawned = state.units[state.units.length - 1];
  if (spawned) assignWaxArt(state, spawned, { mode: 'assimilate', victim });
  api.pushLog(state, owner, '被蜡像化的人形彻底变成了蜡——原地化作一只新的增殖蜡像。', true);
}
