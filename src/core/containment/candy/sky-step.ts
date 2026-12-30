/**
 * 「踏空」技能：在低空与地面之间切换。
 *
 * 仿修真「御空」`sky-step.ts`：`u.layer = 'air'` / 删除 = 升空 / 落地，消耗 1 点移动力，
 * 每回合一次；但不要求修士身份（御空要求 `isCultivatorUnit` + 境界 ≥ 2）。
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

/** 每次切换消耗多少移动力 */
export const SKY_STEP_MOVE_COST = 1;

/**
 * 「踏空」的技能定义（放在这份数据里，由能力 `skills` 带出去；`skillsOf` 看 `u.extraSkills` +
 * 兵种的 skills，能力自带的技能由 `rules.skillsOf` 之外的路径并入——见 common/skill-grant）。
 */
export const AIR_CANDY_SKY_STEP_SKILL: SkillDef = {
  id: AIR_CANDY_SKY_STEP,
  name: '踏空',
  summary: `在低空与地面之间切换。消耗 ${SKY_STEP_MOVE_COST} 点移动力，每回合一次。`,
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
  if (api.movePower(s, u) <= 0) return '剩余移动力不足';
  if ((u.custom?.skyStepTurn as number) === s.turn) return '踏空每回合只能一次';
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

    c.self.moveSpent = (c.self.moveSpent ?? 0) + SKY_STEP_MOVE_COST;
    c.self.custom = { ...(c.self.custom ?? {}), skyStepTurn: c.state.turn };
    c.result.log = `${c.api.utype(c.state, c.self.type).name} ${targetAir ? '升空' : '落地'}`;
  },
  ready: (s, u, api) => canSkyStep(s, u, api!) ?? true,
});
