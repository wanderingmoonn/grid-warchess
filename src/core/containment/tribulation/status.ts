/**
 * 「引雷」状态（渡劫者专用，2026-12-25 R4 E 步 S5）。
 *
 *   · `noDecay`：永远不自己减少回合数（和「腐烂」同一档）；层数由渡劫者能力自己加、自己清。
 *   · 信息深度 201（同渡劫者）：比它浅的净化清不掉它；比它深的可以。
 *   · 回合末的结算不写在这里：那一下要「自己 + 半径内所有人（不分阵营）各吃一份物理伤害」，
 *     走的是能力的 `onTurnEnd`（见 `abilities.ts`），状态本身只负责「层数」。
 */
import type { StatusDef } from '../../statuses.ts';
import { registerStatus } from '../../statuses.ts';
import { TRIBULATION_DEPTH, TRIBULATION_STATUS } from './data.ts';

export const TRIBULATION_STATUS_DEF: StatusDef = {
  id: TRIBULATION_STATUS,
  name: '引雷',
  summary: '渡劫者每回合开始叠一层；自己回合结束时按层数 n 承受 10×n² 点物理伤害，并溅射半径 n 内所有单位。被名字含雷/电的来源造成伤害后清空。',
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 650,
  noDecay: true,
  traits: { 'containment:infoDepth': TRIBULATION_DEPTH },
  detail: (val) => `引雷：${val} 层（回合结束受 ${10 * val * val} 点物理伤害，溅射半径 ${val}）`,
};

registerStatus(TRIBULATION_STATUS_DEF);
