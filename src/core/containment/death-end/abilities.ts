/**
 * 「死亡终结」· 能力定义。
 *
 * 这是一条**世界规则自带的机制能力**（不被任何单位带着）——和「破晓之光」等同一形式：
 * 挂在子条目 `DEATH_END_RULE.abilities` 上，名字和深度写进规则书词条。
 *
 * 深度的两个用处：
 *   ① 拦截死亡（`interceptDeath`）时，它和「现实稳定光环」（初始 90）比：66 < 90 → 被无效化
 *      → 走正常死亡；
 *   ② 给 hp=0 的单位施加「身后事」时，它是 `sourceAbility`（状态施加前裁决里同样比 66）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { DEATH_END_ABILITY, DEATH_END_DEPTH } from './data.ts';

export const DEATH_END_ABILITY_DEF: AbilityDef = {
  id: DEATH_END_ABILITY,
  name: '死亡终结',
  summary:
    '死亡不再发生：单位生命值变成 0 时不会死去（建筑和城市不受影响、不算击杀），' +
    '而是被施加「身后事」；此后每回合积累疯癫度，超过最大生命时陷入疯狂、转为「死者」阵营。' +
    '这个拦截本身也参与信息深度裁决——被现实稳定光环覆盖的地方会失效、照常死亡。',
  group: 'defense',
  infoDepth: DEATH_END_DEPTH,
};
