/**
 * 境界升级自动获得能力。
 *
 * 和 `../skills/unlocks.ts` 是一对：那边给技能（extraSkills），这边给能力
 * （extraAbilities），各自注册自己的 onRankUp。分开放是因为两边的机制层
 * （learnSkill / grantAbility）将来会被不同途径复用（读秘籍 vs 得道果），
 * 混在一个文件里早晚会互相踩到。
 */
import type { GameState, Unit } from '../../types.ts';
import { getRank, onRankUp, setAbilityUnlockRanks } from '../progression.ts';
import { SPIRIT_ASCENSION_RANK } from '../identity.ts';
import { DEFIER_ABILITY_ID, DEFIER_MIN_RANK, DEFIER_NAME, WAN_XIE_ABILITY_ID, WAN_XIE_NAME, WAN_XIE_MIN_RANK, onDefierGranted } from './defier.ts';
import { WU_LOU_JIN_SHEN_ID, WU_LOU_JIN_SHEN_NAME, WU_LOU_JIN_SHEN_MIN_RANK } from './wu-lou-jin-shen.ts';
import { ZHOU_TIAN_LIU_ZHUAN_ID, ZHOU_TIAN_LIU_ZHUAN_NAME, ZHOU_TIAN_LIU_ZHUAN_MIN_RANK } from './zhou-tian-liu-zhuan.ts';
import { TIAN_REN_GAN_YING_ID, TIAN_REN_GAN_YING_NAME, TIAN_REN_GAN_YING_MIN_RANK } from './tian-ren-gan-ying.ts';
import { FAN_PU_GUI_ZHEN_ID, FAN_PU_GUI_ZHEN_NAME, FAN_PU_GUI_ZHEN_MIN_RANK } from './fan-pu-gui-zhen.ts';
import { injectAbilityOn } from '../ability-grant-hook.ts';
import { hasAbility } from '../../abilities.ts';

/**
 * 给单位挂上一个能力。已经有的就不动。
 * 返回 true 表示这是一次「新获得」，方便调用方写战报。
 */
export function grantAbility(u: Unit, abilityId: string): boolean {
  u.extraAbilities ??= [];
  if (u.extraAbilities.includes(abilityId)) return false;
  u.extraAbilities.push(abilityId);
  return true;
}

/** 境界达到对应等级时自动获得的能力（导出给规则书用） */
export const CULTIVATOR_ABILITY_UNLOCKS: Array<{ rank: number; abilityId: string; name: string }> = [
  // 逆天者（原「异象」）：1 级就挂上——它是**负面**能力，越早越好，正是给对手的劫杀理由
  { rank: DEFIER_MIN_RANK, abilityId: DEFIER_ABILITY_ID, name: DEFIER_NAME },
  // 无漏金身：3 级（金丹）
  { rank: WU_LOU_JIN_SHEN_MIN_RANK, abilityId: WU_LOU_JIN_SHEN_ID, name: WU_LOU_JIN_SHEN_NAME },
  { rank: SPIRIT_ASCENSION_RANK, abilityId: 'spirit-ascension', name: '灵体道果' },
  // 周天流转：5 级（化神）
  { rank: ZHOU_TIAN_LIU_ZHUAN_MIN_RANK, abilityId: ZHOU_TIAN_LIU_ZHUAN_ID, name: ZHOU_TIAN_LIU_ZHUAN_NAME },
  // 万邪不侵：7 级（合体，2027-01-02 从渡劫下放）——清除并抵抗所有普通负面
  { rank: WAN_XIE_MIN_RANK, abilityId: WAN_XIE_ABILITY_ID, name: WAN_XIE_NAME },
  // 天人感应：8 级（大乘）
  { rank: TIAN_REN_GAN_YING_MIN_RANK, abilityId: TIAN_REN_GAN_YING_ID, name: TIAN_REN_GAN_YING_NAME },
  // 返璞归真：9 级（渡劫）
  { rank: FAN_PU_GUI_ZHEN_MIN_RANK, abilityId: FAN_PU_GUI_ZHEN_ID, name: FAN_PU_GUI_ZHEN_NAME },
];

/**
 * 检查并挂上所有达标的新能力。
 *
 * 注意：能力可能被 `cleanupAfterRankDrop` 移除（灵体重生跌破门槛），
 * 所以这里用 includes 判断而不是"学过就不动"的标记，以便重新挂上。
 */
function checkAbilityUnlocks(u: Unit, s: GameState): void {
  for (const { rank, abilityId, name } of CULTIVATOR_ABILITY_UNLOCKS) {
    if (getRank(u) < rank) continue;
    if (!grantAbility(u, abilityId)) continue;
    s.log.push({
      turn: s.turn,
      player: u.owner,
      text: `${s.unitTypes[u.type]?.name ?? u.type} 感悟「${name}」`,
      open: true,
    });
    /* 逆天者刚挂上 → 立刻贴「天人五衰」初值（层数 = 当前境界寿元）。
     * 放在这里而不是 defier 的 onRankUp 里：0→1 那次突破两个监听谁先跑取决于 import 顺序。 */
    if (abilityId === DEFIER_ABILITY_ID) onDefierGranted(u);
  }
}

onRankUp((u, s) => {
  checkAbilityUnlocks(u, s);
});

/* 降境回收用：把解锁表翻成「能力 id → 门槛境界」注入 progression.ts（避免导入环）。 */
setAbilityUnlockRanks(
  Object.fromEntries(CULTIVATOR_ABILITY_UNLOCKS.map((e) => [e.abilityId, e.rank])),
);


/* 给扣灵力那几处（周天流转）用：这个单位有没有某能力（天赋 + 后天，和 rules 的 hasAbilityOn 同口径）。 */
injectAbilityOn((s, u, id) => {
  const def = s.unitTypes[u.type];
  if (hasAbility(def, id)) return true;
  return (u.extraAbilities ?? []).includes(id);
});
