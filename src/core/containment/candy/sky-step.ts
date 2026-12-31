/**
 * 「踏空」技能：在低空与地面之间切换（甜味空气糖 · 生物力场自带）。
 *
 * 仿修真「御空」`sky-step.ts`（`u.layer = 'air'` / 删除 = 升空 / 落地），但**没有消耗**：
 *   · 不花移动力（`moveSpent` 不加）；
 *   · 不限次数（同一回合想切几次切几次——用完还能动、还能打）；
 *   · 也不要求修士身份（御空要求 `isCultivatorUnit` + 境界 ≥ 2）。
 * 2026-12-30 用户：「为了和修真包的御空能力做区分，踏空改成没有任何消耗，
 * 想站哪站哪，想用多少次就用多少次。」
 *
 * 仍然保留的两条：被「击落」（`grounded` 状态）时飞不起来；同一格里不能挤两个
 * 同一层的单位（空中层已有单位就不能再升到空中那一格，地面同理）。
 * 这两条是「这一格站不站得下」的物理限制，不算消耗。
 *
 * 注册走 `registerSkill`（`skill-decl.ts`）：模块加载时自注册一次。
 * 技能定义（`AIR_CANDY_SKY_STEP_SKILL`）挂到「生物力场」能力的 `skills` 上
 * （由 `skillsOf` 合并进单位的技能表，见 `rules.ts` / `query.ts`）。
 *
 * ⚠️ 这一条不是 `sky-step` 本身（那是修士专属、带境界要求）——同一个效果另发一个 id，
 * 免得把御空的门槛也一起放开了。
 */
import type { SkillDef } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { registerSkill } from '../../skill-decl.ts';
import { AIR_CANDY_SKY_STEP } from './data.ts';

/**
 * 「踏空」的技能定义（放在这份数据里，由能力 `skills` 带出去；`skillsOf` 看 `u.extraSkills` +
 * 兵种的 skills，能力自带的技能由 `rules.skillsOf` 之外的路径并入——见 common/skill-grant）。
 */
export const AIR_CANDY_SKY_STEP_SKILL: SkillDef = {
  id: AIR_CANDY_SKY_STEP,
  name: '踏空',
  summary: '在低空与地面之间切换。不消耗移动力、不占行动，一回合想切多少次切多少次。',
  /* 走自己的结算实现（id）。写 `effect: 'sky-step'` 会借到修真「御空」那段代码
   * （它要求修士身份 + 境界），绕开以后反而被它拒「只有修士才能御空」。 */
  effect: AIR_CANDY_SKY_STEP,
  cooldown: 0,
  multiCast: true,
};

/** 被击落的状态键（与修真/核心同一字符串：设计上核心认它把单位按在地上） */
const GROUNDED_STATUS = 'grounded';

function canSkyStep(s: import('../../types.ts').GameState, u: import('../../types.ts').Unit, api: AbilityApi): string | null {
  if ((u.status?.[GROUNDED_STATUS] ?? 0) > 0) return '被击落，暂时飞不起来';
  /* 2026-12-30 用户：踏空没有任何消耗——不查移动力、不限每回合次数。
   * 只留「同一格不能挤两个同一层单位」这条物理限制（在 run 里查）。 */
  void api; void s;
  return null;
}

// 就绪检查按 skill.id 查（见 skill-decl.ts 的 skillDeclOf(id).ready），不是按 effect 名。
registerSkill({
  id: AIR_CANDY_SKY_STEP,
  run: (c) => {
    const why = canSkyStep(c.state, c.self, c.api);
    if (why) { c.result.ok = false; c.result.reason = why; return; }

    const targetAir = !c.api.isAirborne(c.state, c.self);
    const blockers = c.api
      .unitsAt(c.state, c.board, c.self.x, c.self.y)
      .filter((u) => u.id !== c.self.id && c.api.unitLayer(c.state, u) === (targetAir ? 'air' : 'ground'));
    if (blockers.length > 0) {
      c.result.ok = false;
      c.result.reason = targetAir ? '同一格已有其他空中单位' : '同一格已有其他地面单位';
      return;
    }

    if (targetAir) c.self.layer = 'air';
    else delete c.self.layer;

    /* 不扣移动力（不加 moveSpent）、不记「本回合用过」——想切几次切几次 */
    c.result.log = `${c.api.utype(c.state, c.self.type).name} ${targetAir ? '升空' : '落地'}`;
  },
  ready: (s, u, api) => canSkyStep(s, u, api!) ?? true,
});
