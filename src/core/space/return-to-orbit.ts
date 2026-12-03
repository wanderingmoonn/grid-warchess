/**
 * 回轨道 —— 8 代「轨道空天军」从地面钻回自己那座空间站。
 *
 * ── 和「轨道空降」是反方向的一对 ────────────────────────
 *
 *   空降：站在轨道上 → 落到底下那颗星球
 *   回轨：站在星球上 → 钻进自己那座站
 *
 * 两者都用 `SkillCtx.targetBoard`（选点在哪张图），所以界面上"切图再点"
 * 那套是现成的。
 *
 * ── 三步走，中间有一个"原地蹲两回合" ───────────────────
 *
 *   1. 点技能 → 进入充能（挂一个 2 层的 `orbital-charge` 状态）
 *   2. 每回合开始自动减 1，到 0 时状态消失、技能就绪
 *   3. 再点一次 → 在**自己那座站**上选一格
 *
 * 充能期间**不能动**（状态把移动力扣成 0），但**被打不清零**——
 * 这是用户 2026-12-03 定的："充能期间被打，清零吗 → 不清零"。
 * 不然对面只要隔着打一下就能无限打断，这条能力等于不存在。
 *
 * ── 为什么用「状态」而不是技能冷却 ─────────────────────
 *
 * 冷却（`cooldown`）只是"过了几个回合又能用"，玩家看不出它在充能；
 * 而且冷却不会挡住走路。这里要的是**一个看得见的过程**：脚下亮着、
 * 走不动、两回合后能回站。状态本来就在面板上显示，正好。
 */

import type { BoardId, GameState, SkillDef, Unit } from '../types.ts';
import { boardIdOf, boardOf } from '../board.ts';
import { tileAtOn } from '../query.ts';
import type { AbilityApi } from '../ability-hooks.ts';
import { registerSkillEffect, registerSkillReadyCheck, registerSkillTargetCells, type SkillCtx } from '../skill-hooks.ts';
import { registerStatus } from '../statuses.ts';
import { peekStarmap } from './starmap.ts';

export const RETURN_TO_ORBIT_EFFECT = 'return-to-orbit';

/**
 * 这个人**自己那座站**（回轨道要回的那一座）。
 *
 * 为什么不复用 `stationOf`：那个函数是按"单位现在在哪张图"找站的——
 * 而回轨道的人**正站在地面上**，他那张图根本没有站。
 * 这里要的是"他属于哪座站"，所以按 `owner` 找。
 *
 * 只找**活着**的站（有核心舱、没变废墟）：站没了就该回不去，
 * 而不是把人塞进一个不存在的地方。
 */
export function homeStationOf(s: GameState, u: Unit) {
  const map = peekStarmap(s);
  if (!map) return undefined;
  const live = map.stations.filter((st) => {
    if (st.owner !== u.owner) return false;
    if (st.ruin && (st.ruin.left ?? 0) > 0) return false;
    const core = (s.units ?? []).find(
      (x) => x.type === 'station-core' && x.hp > 0 && boardIdOf(x) === st.board,
    );
    return Boolean(core);
  });
  // 有多座站时取**站内坐标最近的那座**不行（跨图没距离）——取第一座，
  // 顺序是星图里的登记顺序，玩家自己看得到那个列表
  return live[0];
}

/** 充能状态 id，引擎里也用它（见 `station.ts` / `rules.ts` 的移动力扣减） */
export const CHARGING_STATUS = 'orbital-charge';

/** 充能需要几个自己的回合 */
export const CHARGE_TURNS = 2;

/**
 * 玩家能点哪些格：**自己那座站上的甲板**（空着的）。
 *
 * 为什么不能落虚空：虚空是"还没铺"的地方，人站上去没有落脚点。
 * 用户对空降说的是"按能站的格子来筛"，这里同理——虚空站不住。
 */
function targetCells(
  c: { state: GameState; board: BoardId; self: Unit; skill: unknown },
  api: Pick<AbilityApi, 'canStandAt'>,
): { board?: BoardId; cells: Array<{ x: number; y: number }> } {
  const st = homeStationOf(c.state, c.self);
  if (!st) return { cells: [] };
  const board = st.board;
  const b = boardOf(c.state, board);
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < b.h; y += 1) {
    for (let x = 0; x < b.w; x += 1) {
      const tile = tileAtOn(c.state, board, x, y);
      if (!tile || tile.terrain !== 'deck') continue;
      if (occupiedOn(c.state, board, x, y)) continue;
      if (!api.canStandAt(c.state, board, x, y, c.self.type)) continue;
      out.push({ x, y });
    }
  }
  return { board, cells: out };
}

/** 那一格有没有单位站着（按图判） */
function occupiedOn(s: GameState, board: BoardId, x: number, y: number): boolean {
  return (s.units ?? []).some((u) => boardIdOf(u) === board && u.hp > 0 && u.x === x && u.y === y);
}

function effect(c: SkillCtx): void {
  const self = c.self;
  const fail = (reason: string): void => {
    c.result.ok = false;
    c.result.reason = reason;
  };

  const st = homeStationOf(c.state, self);
  if (!st) return fail('你没有自己的空间站（或者那座站已经成了废墟）');

  /*
   * 第一下：开始充能。
   *
   * 判据是"身上有没有这个状态"。用技能自己的 `ready` 之外再判一次，
   * 是因为"是否可用"这件事在充能期间应该是**假**的（见 `station.ts` 的
   * `registerSkillReadyCheck`），但万一有人绕过界面直接派发动作，
   * 这里也得挡住，不能靠界面守规矩。
   */
  /*
   * 判据是 `custom.orbitCharged`，**不是**状态还在不在。
   *
   * 状态每回合自动减 1（引擎的 `tickStatuses`），2 层 → 1 → 消失。
   * 消失那一刻就是"充能完成"，但如果拿"状态没了"当判据，
   * 完成之后第二下又会被当成"第一次点"、重新充能——永远回不去。
   * 所以完成时留一个标记，回站那一下才读它。
   */
  const charged = self.custom?.orbitCharged === true;
  if (!charged) {
    self.status = { ...(self.status ?? {}), [CHARGING_STATUS]: CHARGE_TURNS };
    self.custom = { ...(self.custom ?? {}), orbitCharged: true };
    c.result.log =
      `${c.state.unitTypes[self.type]?.name ?? self.type} 开始充能（${CHARGE_TURNS} 回合，原地不动）`;
    return;
  }

  // 第二下：真的回站
  const t = c.target;
  if (!t) return fail('要选站上的一格');
  const board = c.targetBoard ?? st.board;
  if (board !== st.board) return fail('要选自己那座站上的格子');

  const tile = tileAtOn(c.state, board, t.x, t.y);
  if (!tile) return fail('那一格在站外面');
  if (tile.terrain !== 'deck') return fail('只能落在甲板上（虚空站不住）');
  if (occupiedOn(c.state, board, t.x, t.y)) return fail('那一格已经有人了');

  self.board = board;
  self.x = t.x;
  self.y = t.y;
  // 落地当回合不能动也不能打：他是"刚爬上来"，不是"刚落下来"
  self.moved = true;
  self.acted = true;
  // 充能状态到这里通常已经被引擎减没了（2 回合正好走完），所以先判存在
  if (self.status) {
    delete self.status[CHARGING_STATUS];
    if (Object.keys(self.status).length === 0) delete self.status;
  }
  if (self.custom) {
    const rest = { ...self.custom };
    delete rest['orbitCharged'];
    self.custom = Object.keys(rest).length > 0 ? rest : undefined;
  }

  c.result.log = `「${c.state.unitTypes[self.type]?.name ?? self.type}」回到 ${b0(c.state, board)}（${t.x},${t.y}）`;
}

/** 图的名字（战报里用） */
function b0(s: GameState, board: BoardId): string {
  return s.boards?.[board]?.name ?? '空间站';
}

/**
 * 充能状态：把移动力扣成 0，其余什么都不做。
 *
 * **为什么只扣移动、不扣攻击**：用户说的是"原地不动 2 回合充能"。
 * 不能动是重点；能不能还手没提，那就按"能"处理——
 * 一个蹲在原地充能、连还手都不行的兵，面对远程会变成白送的靶子。
 *
 * 层数由引擎每回合自动减 1（见 `rules.ts` 的 `tickStatuses`），
 * 所以这里不需要 `onTurnStart`。
 */
registerStatus({
  id: CHARGING_STATUS,
  name: '回轨充能',
  summary: '正在给回轨道的推进器充能：这期间不能移动。被打不会打断。',
  locksMove: true,
});

/**
 * 把回轨道的选点与效果注册进技能表。
 *
 * 和 `installOrbitalDrop` 同一个理由：本文件 import 了 `station.ts`，
 * 而 `station.ts` 在 `rules → expansions → space-age` 这条链上，
 * 顶层注册会在环没走完时执行。所以由 `rules.ts` 在文件末尾调用。
 */
export function installReturnToOrbit(): void {
  registerSkillTargetCells(RETURN_TO_ORBIT_EFFECT, targetCells);
  registerSkillEffect(RETURN_TO_ORBIT_EFFECT, effect);
  /*
   * 充能期间技能**不可用**。
   *
   * 这是"三步走"里第 2 步的唯一体现：身上有充能状态 = 还没充完。
   * 没有这条的话，玩家可以立刻点第二下直接回站，两回合白省了。
   *
   * 提示语带上剩余回合：玩家等的是"还有几回合"，只说"不可用"等于没说。
   */
  registerSkillReadyCheck(RETURN_TO_ORBIT_EFFECT, (_s, u) => {
    const left = u.status?.[CHARGING_STATUS];
    if (typeof left === 'number' && left > 0) return `还在充能（还剩 ${left} 回合）`;
    return true;
  });
}

/**
 * 回轨道技能定义。
 *
 * **没有 `cooldown`**：这里的节奏由充能状态管，不是冷却。
 * 两个都写会让"什么时候能用"有两个源头，迟早打架。
 */
export const RETURN_TO_ORBIT_SKILL: SkillDef = {
  id: RETURN_TO_ORBIT_EFFECT,
  name: '回轨道',
  summary:
    `原地充能 ${CHARGE_TURNS} 个回合（期间不能移动），之后从地面回到自己那座空间站的一格甲板。` +
    '充能期间被打**不会**打断。',
  effect: RETURN_TO_ORBIT_EFFECT,
  targeting: 'point',
};
