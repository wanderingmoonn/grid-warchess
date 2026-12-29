/**
 * 「身后事」状态（永恒负面 · 信息深度 66）。
 *
 * 作者 2026-12-24 晚定的效果：
 *   · 永恒：`noDecay`（不会自然到期）；清负面走「状态移除前裁决」（`statusRemoveGate`）——
 *     比 66 浅的清不掉；
 *   · **每个单位自己的回合开始**（`StatusDef.onTurnStart`；`tickStatuses` 只处理属于当前轮到
 *     这一方的单位）：n（死后时间，起始 0）+ 1、疯癫度 += 10 × n²；
 *   · 视野增益：`modifyVision` 返回 视野 + ⌈疯癫度^(1/10)⌉；
 *   · 疯癫度 > 最大生命 → 陷入疯狂、转换阵营（转「死者」`@afterlife`，**过心灵坚壁**、
 *     转换后还继续积累）。
 *
 * 阵营转换放在 `DEATH_END_RULE.hooks.onTurnStart` 的 `settleAfterlifeMadness` 里做（那里有
 * `api`，能调 `convert` 走心灵坚壁）；状态自己的 `onTurnStart` 只负责记 n 与疯癫度、写战报。
 */
import type { StatusDef } from '../../statuses.ts';
import { registerStatus } from '../../statuses.ts';
import {
  AFTERLIFE_STATUS,
  AFTERLIFE_DEPTH,
  AFTERLIFE_MADNESS_BASE,
  AFTERLIFE_VISION_ROOT,
  AFTERLIFE_CUSTOM_N,
  AFTERLIFE_CUSTOM_MADNESS,
} from './data.ts';

/** 疯癫度 → 视野增益：⌈疯癫度^(1/10)⌉（10 次方根向上取整）。疯癫度 ≤ 0 → 0 */
export function afterlifeVisionBonus(madness: number): number {
  if (!(madness > 0)) return 0;
  return Math.ceil(Math.pow(madness, 1 / AFTERLIFE_VISION_ROOT));
}

/** 这个单位此刻的疯癫度（没有 = 0） */
export function afterlifeMadnessOf(u: { custom?: Record<string, unknown> }): number {
  const v = u.custom?.[AFTERLIFE_CUSTOM_MADNESS];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** 这个单位此刻的「死后时间」n（没有 = 0） */
export function afterlifeNOf(u: { custom?: Record<string, unknown> }): number {
  const v = u.custom?.[AFTERLIFE_CUSTOM_N];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

export const AFTERLIFE_STATUS_DEF: StatusDef = {
  id: AFTERLIFE_STATUS,
  name: '身后事',
  summary:
    '死亡终结：不会死去，每回合积累疯癫度（10×n²，n 为死后时间），视野随疯癫度增长（⌈疯癫度^(1/10)⌉）；' +
    '疯癫度超过最大生命时陷入疯狂、转入「死者」阵营。',
  polarity: 'debuff',
  tier: 3,
  from: 'containment',
  order: 660,
  noDecay: true,
  traits: { 'containment:infoDepth': AFTERLIFE_DEPTH },
  label: (val) => `身后事（第 ${val} 回合）`,
  onTurnStart: (c) => {
    const u = c.unit;
    /* n 起始 0 → 第一次结算 n=1 → 疯癫度 +10；之后 n=2 → +40、n=3 → +90… */
    const n = afterlifeNOf(u) + 1;
    const madness = afterlifeMadnessOf(u) + AFTERLIFE_MADNESS_BASE * n * n;
    u.custom = { ...(u.custom ?? {}), [AFTERLIFE_CUSTOM_N]: n, [AFTERLIFE_CUSTOM_MADNESS]: madness };
    return `身后事：${c.utypeOf(u.type).name} 已死 ${n} 回合，疯癫度 ${madness}`;
  },
  modifyVision: (_s, u, _val, vision) => vision + afterlifeVisionBonus(afterlifeMadnessOf(u)),
};

registerStatus(AFTERLIFE_STATUS_DEF);
