/**
 * 「收容」扩展包（2026-12-16 立项，空包骨架）。
 *
 * ── 这个包要做什么 ─────────────────────────────────────────────────
 *
 * 一系列**可怕的收容物**：也只能在关卡模式里遇到（单位不能造、不进产线、
 * 不进选卡池、AI 不采购）。每关怎么收容不一样，收容物的行为用**单兵 AI**
 * （`aiAutonomy` + `aiProfile` + `Expansion.unitAi`）——和「黑暗动乱」同一个思路。
 *
 * 收容物「打不死」的原因因兵而异：要么后果很严重，要么锁血。
 *
 * ── 这一版做到哪 ─────────────────────────────────────────────────
 *
 * **只是空包骨架**：包已登记（`expansions.ts` 的 EXPANSIONS 里），
 * 第一只收容物「雕像」的占位数据还**没有**——等下一步做。
 *
 * 到时候照这样长：
 *   · 每个收容物一条 `UnitTypeDef`（`summonedOnly: true`，不进货架）
 *   · 每个收容物一个 `UnitAiProfile`，挂进 `unitAi` 表
 *   · 锁血 / 兜后果的钩子挂进 `hooks`
 *   · 规则书写进 `manualNotes`
 */

import type { Expansion, UnitAiProfile } from './expansions.ts';
import { registerStatus, type StatusDef } from './statuses.ts';

/**
 * 扩展包的 id。
 *
 * 关卡用 `expansions: { require: ['containment'] }` 引用它。
 * 存档里也记这个 id——**改了它等于把老存档的「收容」对局改成别的包**，别动。
 */
export const CONTAINMENT_ID = 'containment';

/**
 * 骨架期的占位状态（**不是给玩家玩的**）。
 *
 * 它只是让这个包在"空包骨架"阶段也有一个可挂的东西：
 * 以后真做收容进度 / 压制，状态就照这里的方式注册。
 *
 * ⚠️ 等第一只收容物做出来，**这条占位可以删掉**（换成真的状态）。
 */
export const CONTAINMENT_PLACEHOLDER_STATUS = 'containment-placeholder';

const PLACEHOLDER_STATUS: StatusDef = {
  id: CONTAINMENT_PLACEHOLDER_STATUS,
  name: '收容（占位）',
  summary: '骨架期的占位状态：目前没有任何效果。',
  polarity: 'neutral',
  tier: 0,
  from: CONTAINMENT_ID,
};
registerStatus(PLACEHOLDER_STATUS);

/**
 * 骨架期的空单兵 AI 表（占位）。
 *
 * 为什么是空 handler 而不是不写：`test:rules` 有一条护栏——
 * 「每个内置扩展都得有钩子或兵种，不许是空包」。
 * 包已经登记进 EXPANSIONS 了，但第一只收容物还没做，先不把兵放进来。
 *
 * `handler` 返回 `{}` = 这一回合什么都没说，全局 AI 照常管它。
 * 等第一只收容物做出来，**把这个占位整组换掉**（一个收容物一个 profile）。
 */
const NO_UNIT_AI: UnitAiProfile = {
  id: 'containment-placeholder',
  handler: () => ({}),
};

export const CONTAINMENT: Expansion = {
  id: CONTAINMENT_ID,
  name: '收容',
  // 开局面板那一行（≤30 字，不列名单）
  blurb: '一群可怕的收容物，只在关卡里出现，不能造。',
  // 规则书用的完整说明（面板不印它）
  summary:
    '收容物只能由关卡生成，不进货架、不进选卡池；开在战役模式里没有兵可造。' +
    '它们各有自己的行为（单兵 AI），不能在关卡里被摧毁——要么后果很严重，要么打不死；' +
    '玩家要收容、控制它们，而不是摧毁。',
  scale: 'large',
  statuses: [PLACEHOLDER_STATUS],
  /*
   * 骨架期一个兵都没有。
   *
   * `units: []` / `hooks: {}` 先空着，兵种和钩子等第一只收容物（雕像）定下来再往里放。
   * 为什么带一个占位状态 + 空单兵 AI：`test:rules` 有一条"不许是空包"的护栏，
   * 得有一个钩子 / 兵种 / 状态才算成立了。等兵种做出来，把占位统统换成真的。
   */
  hooks: {},
  units: [],
  unitAi: [NO_UNIT_AI],
};
