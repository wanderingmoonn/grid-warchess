/**
 * 「收容」扩展包（id `containment`）的包级常量与占位状态。
 *
 * 这里只放**整个包共用**的东西（包 id、占位状态、跨收容物共用的 custom 键名）。
 * 具体收容物的数值/兵种/能力在各自的文件夹里（`statue/`、以后 `other/`）。
 */

import { registerStatus, type StatusDef } from '../statuses.ts';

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
 * 它只是让这个包在"空包骨架"阶段也有一个可挂的东西：以后真做收容进度 / 压制，
 * 状态就照这里的方式注册。现在「雕像」已经做出来了，占位仍在（后面的收容状态会用到）。
 */
export const CONTAINMENT_PLACEHOLDER_STATUS = 'containment-placeholder';

export const PLACEHOLDER_STATUS: StatusDef = {
  id: CONTAINMENT_PLACEHOLDER_STATUS,
  name: '收容（占位）',
  summary: '骨架期的占位状态：目前没有任何效果。',
  polarity: 'neutral',
  tier: 0,
  from: CONTAINMENT_ID,
};

registerStatus(PLACEHOLDER_STATUS);

/**
 * 单位级 `uncontrolled` 覆写用的 custom 键（P5：粉末雨炸出来的新雕像「不受玩家控制」）。
 *
 * 核心的 `rules.isUnitUncontrolled` 读的就是这个键（也认 `custom.uncontrolled`）。
 * 之所以放在本文件而不是 `statue/`：以后别的收容物也可能用「某个实例不受控」。
 */
export const UNCONTROLLED_CUSTOM_KEY = 'containment:uncontrolled';
