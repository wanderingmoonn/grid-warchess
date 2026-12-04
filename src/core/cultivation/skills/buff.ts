/**
 * 族 6 · 自身增益（`effect: 'buff'`）：把"我这一阵子更强"写进状态。
 *
 * ── 这一族的决定：数值放哪（2026-12-04 状态并表后重写）─────────────
 *
 * **每门法术一条自己的状态**，加成能用 `StatusDef` 通用钩子表达的走钩子
 * （`modifyVision` / `modifyRange` / `modifyMove` / `modifyAttacks` / `modifySplash`），
 * 表达不了的（倍率 ×3、依赖场况的加成）退回 `Unit.statusData[法术状态 id]`，
 * 由 `CULTIVATION_HOOKS` 去读。
 *
 * 为什么倍率不进 `StatusDef`：它是**每条状态共享的模板**，
 * 同一句"攻击 ×3"对 A 单位是 ×3、对 B 单位不该也是；值只有一条，
 * 就只能塞进 `statusData`（那是"这一条状态在这个单位身上的具体数值"）。
 *
 * ── 以前是什么样（别再照着写）──────────────────────────────────
 *
 * 并表前这里共用一条 `spell-buff` 数回合，数值全塞 `Unit.custom.spellBuff`。
 * 面板上四条法术都显示「术法加持」，玩家看不出是体术还是灵目术；
 * 而 `custom` 是"谁都能往里塞"的口袋，越塞越乱。
 * **`custom.spellBuff` 已经彻底删掉了**，别改回去。
 *
 * ── 四条法术 ──────────────────────────────────────────────────
 *
 *   灵目术      视野 +2、射程 +1（看得到、够得着）
 *   体术        攻击伤害 ×3
 *   天魔解体大法 移动 +2、攻击次数 +1、溅射 +1，代价是当场掉四分之一血
 *   御风术      攻击伤害额外加「本回合移动格数」
 *
 * ⚠️ 红线：本文件不许 import `../units.ts`（见 sky-step.ts 顶部）。
 */
import type { SkillCtx } from '../../skill-hooks.ts';
import { registerSkill } from '../../skill-decl.ts';

import { applySpellState, SPELL_STATE_BY_SPELL } from '../spell-statuses.ts';
import {
  defineSpellSkill,
  registerManaReady,
  paySpellCost,
  registerPreview,
  spellCustom,
  type SpellRow,
} from '../spell-kernel.ts';

// ── 族的参数 ──────────────────────────────────────
/**
 * 族 6 加成用到的字段。
 *
 * 2026-12-04 之前从 `spell-statuses.ts` 借（那个 `SpellBuffs` 是给老的
 * 单槽 `spell-buff` 用的）。单槽删掉之后这组字段只属于这一族，就近定义。
 */
export interface BuffFields {
  /** 攻击伤害倍率（体术 ×3） */
  atkMul?: number;
  move?: number;
  vision?: number;
  range?: number;
  attacks?: number;
  splash?: number;
  /** 伤害额外加上本回合移动格数（御风术） */
  wind?: boolean;
}

export interface BuffParams extends BuffFields, Record<string, unknown> {
  /** 持续几个自己的回合 */
  rounds: number;
  /** 施放代价：按生命上限的这个比例掉血（天魔解体） */
  hpPct?: number;
}

// ── 数据行 ────────────────────────────────────────
export const LING_MU_SHU_COST = 40;
export const LING_MU_SHU_MIN_RANK = 1;
export const LING_MU_SHU_ROUNDS = 2;
export const LING_MU_SHU_VISION = 2;
export const LING_MU_SHU_RANGE = 1;
const LING_MU_SHU: SpellRow = {
  id: 'ling-mu-shu',
  name: '灵目术',
  summary:
    `视野 +${LING_MU_SHU_VISION}、射程 +${LING_MU_SHU_RANGE}，持续 ${LING_MU_SHU_ROUNDS} 回合；耗 ${LING_MU_SHU_COST} 灵力。`,
  effect: 'buff',
  cost: LING_MU_SHU_COST,
  range: 0,
  preview: 'ring',
  targeting: 'none',
  custom: {
    rounds: LING_MU_SHU_ROUNDS,
    vision: LING_MU_SHU_VISION,
    range: LING_MU_SHU_RANGE,
  } satisfies BuffParams,
};

export const TI_SHU_COST = 60;
export const TI_SHU_MIN_RANK = 2;
export const TI_SHU_ROUNDS = 2;
export const TI_SHU_ATK_MUL = 3;
const TI_SHU: SpellRow = {
  id: 'ti-shu',
  name: '体术',
  summary: `攻击伤害 ×${TI_SHU_ATK_MUL}，持续 ${TI_SHU_ROUNDS} 回合；耗 ${TI_SHU_COST} 灵力。`,
  effect: 'buff',
  cost: TI_SHU_COST,
  range: 0,
  preview: 'ring',
  targeting: 'none',
  custom: {
    rounds: TI_SHU_ROUNDS,
    atkMul: TI_SHU_ATK_MUL,
  } satisfies BuffParams,
};

export const TIAN_MO_JIE_TI_COST = 70;
export const TIAN_MO_JIE_TI_MIN_RANK = 3;
export const TIAN_MO_JIE_TI_ROUNDS = 2;
export const TIAN_MO_JIE_TI_HP_PCT = 0.25;
const TIAN_MO_JIE_TI: SpellRow = {
  id: 'tian-mo-jie-ti',
  name: '天魔解体大法',
  summary:
    `当场失去四分之一生命上限，换来移动 +2、攻击次数 +1、溅射半径 +1，持续 ${TIAN_MO_JIE_TI_ROUNDS} 回合；` +
    `耗 ${TIAN_MO_JIE_TI_COST} 灵力。`,
  effect: 'buff',
  cost: TIAN_MO_JIE_TI_COST,
  range: 0,
  preview: 'ring',
  targeting: 'none',
  custom: {
    rounds: TIAN_MO_JIE_TI_ROUNDS,
    move: 2,
    attacks: 1,
    splash: 1,
    hpPct: TIAN_MO_JIE_TI_HP_PCT,
  } satisfies BuffParams,
};

export const YU_FENG_SHU_COST = 50;
export const YU_FENG_SHU_MIN_RANK = 2;
export const YU_FENG_SHU_ROUNDS = 3;
const YU_FENG_SHU: SpellRow = {
  id: 'yu-feng-shu',
  name: '御风术',
  summary:
    `攻击伤害额外加上「本回合移动格数」，持续 ${YU_FENG_SHU_ROUNDS} 回合；耗 ${YU_FENG_SHU_COST} 灵力。`,
  effect: 'buff',
  cost: YU_FENG_SHU_COST,
  range: 0,
  preview: 'ring',
  targeting: 'none',
  custom: {
    rounds: YU_FENG_SHU_ROUNDS,
    wind: true,
  } satisfies BuffParams,
};

export const BUFF_ROWS: readonly SpellRow[] = [LING_MU_SHU, TI_SHU, TIAN_MO_JIE_TI, YU_FENG_SHU];

export const LING_MU_SHU_SKILL = defineSpellSkill(LING_MU_SHU);
export const TI_SHU_SKILL = defineSpellSkill(TI_SHU);
export const TIAN_MO_JIE_TI_SKILL = defineSpellSkill(TIAN_MO_JIE_TI);
export const YU_FENG_SHU_SKILL = defineSpellSkill(YU_FENG_SHU);

registerManaReady(BUFF_ROWS);
registerPreview(BUFF_ROWS);

// ── 实现 ──────────────────────────────────────────
registerSkill({
  id: 'buff',
  run: (c: SkillCtx) => {
    const p = spellCustom<BuffParams>(c);
    const s = c.state;
    const self = c.self;
    const cost = Number(p.spellCost);
    const skillName = (c.skill as { name?: string } | undefined)?.name ?? '法术';
    const name = c.api.utype(s, self.type).name;

    if (!paySpellCost(c, cost)) {
      c.result.ok = false;
      c.result.reason = `灵力不足（需要 ${cost} 点）`;
      return;
    }

    /*
     * 血量代价：按**生命上限**的比例扣，且**不会把自己扣死**。
     *
     * 为什么保底 1 点：天魔解体大法是"拼命"，不是"自杀"。让它可以把自己打死，
     * 玩家会以为这是个 bug（点了技能自己没了），而且它和"被反噬"的观感不一样。
     *
     * 走 `api.hurt(..., { attrition: true })` 而不是 `self.hp -=`：
     * 自伤也是扣血，该经过统一出口（那里还管致死清场与战报）；
     * `attrition` 表明它是内生损耗——不该被守御阵接走，也不该触发挨打钩子。
     */
    let paid = 0;
    if (p.hpPct && p.hpPct > 0) {
      const want = Math.round(c.api.maxHpOf(s, self) * p.hpPct);
      const actual = Math.max(0, Math.min(want, self.hp - 1));
      if (actual > 0) {
        c.api.hurt(s, self, actual, {
          attrition: true,
          logText: `${name}以 ${actual} 点生命为代价运转${skillName}`,
        });
        paid = actual;
      }
    }

    // 只把"数"传进去，`rounds` / `hpPct` 是这一族的参数，不属于加成本身
    const buffs: BuffFields = {
      atkMul: p.atkMul,
      move: p.move,
      vision: p.vision,
      range: p.range,
      attacks: p.attacks,
      splash: p.splash,
      wind: p.wind,
    };
    /*
     * 2026-12-04 第 6 步：改成"每门法术挂自己那条状态"。
     *
     * 以前只有一条 `spell-buff`，面板上全是「术法加持」——
     * 玩家看不出这是体术还是灵目术。现在按法术 id 挂对应状态，
     * 状态名就是法术名，面板直接显示「体术 2 回合」。
     *
     * 数值仍放 `statusData`：倍率（×3）和依赖场况的加成本来就表达不了，
     * 由 `CULTIVATION_HOOKS` 里的 damage / modifyAttacks 去读。
     * **核心不知道这些法术叫什么**，它只认 `StatusDef` 的通用钩子。
     */
    const rounds = Number(p.rounds ?? 1);
    const spellId = (c.skill as { id?: string } | undefined)?.id ?? '';
    const stateId = SPELL_STATE_BY_SPELL[spellId];
    /*
     * 没登记就**当场抛错**，不做兜底。
     *
     * 2026-12-04 用户定：「老的 spell-buff 直接删掉清理干净，不然以后的开发者
     * 过来或许会沿着这个兜底重新把以前的乱象搞出来，而静默失效是能排查出来的问题。」
     *
     * 兜底的坏处不是"多一段代码"，而是它给了后来人一条"不用登记也能跑"的路——
     * 那条路走通了，就会出现第二套加成来源，然后有人给它加字段、加特例……
     * 而报错只是一次启动失败，五秒钟就能改好。
     */
    if (!stateId) {
      throw new Error(`法术「${spellId}」没有登记状态：在 SPELL_STATE_BY_SPELL 里加一行`);
    }
    applySpellState(s, self, stateId, rounds, {
      ...(buffs.atkMul !== undefined ? { atkMul: buffs.atkMul } : {}),
      ...(buffs.vision !== undefined ? { vision: buffs.vision } : {}),
      ...(buffs.range !== undefined ? { range: buffs.range } : {}),
      ...(buffs.move !== undefined ? { move: buffs.move } : {}),
      ...(buffs.attacks !== undefined ? { attacks: buffs.attacks } : {}),
      ...(buffs.splash !== undefined ? { splash: buffs.splash } : {}),
      ...(buffs.wind ? { wind: 1 } : {}),
    });

    const parts: string[] = [];
    if (buffs.atkMul) parts.push(`攻击 ×${buffs.atkMul}`);
    if (buffs.move) parts.push(`移动 +${buffs.move}`);
    if (buffs.attacks) parts.push(`攻击次数 +${buffs.attacks}`);
    if (buffs.splash) parts.push(`溅射 +${buffs.splash}`);
    if (buffs.vision) parts.push(`视野 +${buffs.vision}`);
    if (buffs.range) parts.push(`射程 +${buffs.range}`);
    if (buffs.wind) parts.push('攻击附带移动格数');
    c.result.log =
      `${name}施放${skillName}：${parts.join('、')}，持续 ${p.rounds} 回合` +
      (paid > 0 ? `，以 ${paid} 点生命为代价` : '') +
      `（耗 ${cost} 灵力）`;
  },
});
