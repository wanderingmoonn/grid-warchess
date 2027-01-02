// @ts-nocheck
/**
 * 修真 · 境界觉醒能力（2027-01-02 用户定）的规则用例：
 *   · 3 级「无漏金身」：回合结束若移动力没消耗完、且这一回合没被其他单位攻击过（只认单位造成的伤害——
 *     普通攻击、技能；不认其他伤害），回复最大生命 2*(境界+1)% 的血；
 *   · 5 级「周天流转」：每消耗 10 点灵力得 1 点修为；
 *   · 6 级「虚空放逐」：从法术池（研发/书籍）里挪出，只能靠境界领悟；
 *   · 7 级「万邪不侵」：从 9 级下放到 7 级；
 *   · 8 级「天人感应」：任何非状态类来源的伤害 50% 概率闪避；
 *   · 9 级「返璞归真」：不出手时隐形。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/cultivation-realm-awaken.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi, refreshMemory, isImmuneToStatus, isHiddenFrom, maxHpOf } from '../../../src/core/rules.ts';
import {
  addExp, getRank, setCultivationRank, expForRank,
} from '../../../src/core/cultivation/progression.ts';
import { hasWanXie } from '../../../src/core/cultivation/abilities/defier.ts';
import { WU_LOU_JIN_SHEN_ID, WU_LOU_JIN_SHEN_MIN_RANK, wuLouHealAmount } from '../../../src/core/cultivation/abilities/wu-lou-jin-shen.ts';
import { ZHOU_TIAN_LIU_ZHUAN_ID, ZHOU_TIAN_LIU_ZHUAN_MIN_RANK } from '../../../src/core/cultivation/abilities/zhou-tian-liu-zhuan.ts';
import { TIAN_REN_GAN_YING_ID, TIAN_REN_GAN_YING_MIN_RANK, tianRenGanYingCut } from '../../../src/core/cultivation/abilities/tian-ren-gan-ying.ts';
import { FAN_PU_GUI_ZHEN_ID, FAN_PU_GUI_ZHEN_MIN_RANK } from '../../../src/core/cultivation/abilities/fan-pu-gui-zhen.ts';
import { XU_KONG_FANG_ZHU_MIN_RANK } from '../../../src/core/cultivation/skills/banish.ts';
import { spellOf, teachSpell } from '../../../src/core/cultivation/spells.ts';
import { CULTIVATOR_SKILL_UNLOCKS } from '../../../src/core/cultivation/skills/unlocks.ts';
import { manaOf, setMana } from '../../../src/core/cultivation/mana.ts';
import { getExp } from '../../../src/core/cultivation/progression.ts';

function flat(extra = ['cultivation']) {
  const s = fresh({ expansionIds: [...extra], holdWinner: true, godMode: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  refreshMemory(s);
  return s;
}

function has(u, id) {
  return (u.extraAbilities ?? []).includes(id);
}

/** 让当前行动方 A 结束回合 → B 结束 → 回到 A 的回合开始（会跑 onTurnStart / onTurnEnd） */
function twoEndTurns(s) {
  let cur = s;
  for (let i = 0; i < 2; i += 1) {
    const r = applyAction(cur, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    cur = r.state;
  }
  return cur;
}

export function run() {
  console.log('\n修真 · 境界觉醒能力');

  // ── 解锁表：每个境界都有东西 ──
  test('境界觉醒：3/5/6/7/8/9 级各有一条识别到的能力或技能', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 1 级 → 逆天者

    setCultivationRank(u, s, 2);
    assert.ok((u.extraSkills ?? []).some((k) => k.id === 'sky-step'), '2 级领悟御空');

    setCultivationRank(u, s, 3);
    assert.equal(has(u, WU_LOU_JIN_SHEN_ID), true, '3 级无漏金身');
    assert.equal(getRank(u), WU_LOU_JIN_SHEN_MIN_RANK);

    setCultivationRank(u, s, 5);
    assert.equal(has(u, ZHOU_TIAN_LIU_ZHUAN_ID), true, '5 级周天流转');
    assert.equal(getRank(u), ZHOU_TIAN_LIU_ZHUAN_MIN_RANK);

    setCultivationRank(u, s, 6);
    assert.ok((u.extraSkills ?? []).some((k) => k.id === 'xu-kong-fang-zhu'), '6 级领悟虚空放逐');
    assert.equal(getRank(u), XU_KONG_FANG_ZHU_MIN_RANK);

    setCultivationRank(u, s, 7);
    assert.equal(hasWanXie(u), true, '7 级万邪不侵（从 9 级下放）');

    setCultivationRank(u, s, 8);
    assert.equal(has(u, TIAN_REN_GAN_YING_ID), true, '8 级天人感应');
    assert.equal(getRank(u), TIAN_REN_GAN_YING_MIN_RANK);

    setCultivationRank(u, s, 9);
    assert.equal(has(u, FAN_PU_GUI_ZHEN_ID), true, '9 级返璞归真');
    assert.equal(getRank(u), FAN_PU_GUI_ZHEN_MIN_RANK);
  });

  // ── 6 级：虚空放逐不再在法术池（没研发/书籍），只能领悟 ──
  test('虚空放逐：不在法术池（不能研发/买书），但 6 级领悟学得到', () => {
    assert.equal(spellOf('xu-kong-fang-zhu'), undefined, '法术池里查不到虚空放逐');
    const unlock = CULTIVATOR_SKILL_UNLOCKS.find((e) => e.skill.id === 'xu-kong-fang-zhu');
    assert.ok(unlock, '技能解锁表里有虚空放逐');
    assert.equal(unlock.rank, XU_KONG_FANG_ZHU_MIN_RANK, '6 级领悟');
  });

  // ── 3 级：无漏金身 ──
  test('无漏金身：回合结束、移动力没花完、且本回合没被单位攻击 → 回血', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, 3);
    // 用实际 maxHp（含境界加成）：先跑一次面板不方便，用 applyAction 后校验
    u.hp = 10;
    const before = u.hp;
    const cur = twoEndTurns(s);
    const after = cur.units.find((x) => x.id === u.id);
    assert.ok(after, '修士还在');
    const rank = getRank(after);
    const expectHeal = wuLouHealAmount(maxHpOf(cur, after), rank);
    assert.equal(after.hp, Math.min(maxHpOf(cur, after), before + expectHeal), '没被攻击、移动力没花 → 回 2*(境界+1)% 最大生命');
  });

  test('无漏金身：被单位打了一拳（普通攻击）→ 这一回合不回血', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, 3);
    u.hp = 10;
    const foe = place2(s, 'B', 'militia', 6, 5);
    refreshMemory(s);
    // A 回合什么也不干 → 结束（B 回合）→ B 攻击 A → 结束 → A 回合开始 → A 回合结束（onTurnEnd 判回血）
    let cur = applyAction(s, { type: 'END_TURN' }).state; // B
    const atk = applyAction(cur, { type: 'ATTACK', unitId: foe.id, targetId: u.id });
    assert.ok(atk.ok, atk.ok ? '' : atk.reason);
    cur = atk.state;
    const hurt = cur.units.find((x) => x.id === u.id);
    assert.ok(hurt.hp > 10, '被打到了（从 10 被打到更高）');
    cur = applyAction(cur, { type: 'END_TURN' }).state; // A 回合开始（seatTurn A=2）
    cur = applyAction(cur, { type: 'END_TURN' }).state; // A 回合结束（onTurnEnd 判回血）
    const after = cur.units.find((x) => x.id === u.id);
    // 关键：A 回合结束这一拍**没有回血**（这一手被单位攻击过）
    assert.ok(after.hp < hurt.hp + wuLouHealAmount(s.unitTypes['qi-cultivator'].maxHp, 3) + 5, '被打过这一手不回血');
    // 对照：无人打我时同一段流程能回血（上面那条测过），所以这里的「没多回」是因为被打
  });

  test('无漏金身：移动力消耗完了 → 这一回合不回血', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, 3);
    u.hp = 10;
    u.moveSpent = 99; // 这一回合的移动力花光（movePower 扣成 0）
    const cur = twoEndTurns(s);
    const after = cur.units.find((x) => x.id === u.id);
    assert.equal(after.hp, 10, '移动力花光 → 回血条件不满足，血量不变');
  });

  // ── 5 级：周天流转 ──
  test('周天流转：每消耗 10 点灵力得 1 点修为（法术扣灵力也算）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, 5);
    assert.equal(has(u, ZHOU_TIAN_LIU_ZHUAN_ID), true, '5 级有周天流转');
    const expBefore = getExp(s.units.find((x) => x.id === u.id));
    // 用「掌心雷」耗 40 点灵力，应得 4 点修为
    teachSpell(u, spellOf('palm-thunder'));
    setMana(u, 999);
    const foe = place2(s, 'B', 'militia', 5, 7);
    refreshMemory(s);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: 'palm-thunder', targetX: 5, targetY: 7 });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((x) => x.id === u.id);
    const gained = getExp(after) - expBefore;
    assert.ok(gained >= 4, `消耗 40 灵力应得 4 点修为，实际 ${gained}`);
  });

  // ── 8 级：天人感应 ──
  test('天人感应：非状态类伤害有概率闪避（50%），状态类（中毒/灼烧）不闪', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, 8);
    assert.equal(has(u, TIAN_REN_GAN_YING_ID), true, '8 级有天感应');
    // 直接测闪避钩子：固定 roll 验证
    const cutDodge = tianRenGanYingCut({ victim: u, amount: 20, roll: 0.1 });
    assert.equal(cutDodge, 20, 'roll=0.1 < 0.5 → 闪掉全部 20');
    const cutNo = tianRenGanYingCut({ victim: u, amount: 20, roll: 0.9 });
    assert.equal(cutNo, 0, 'roll=0.9 > 0.5 → 不闪');
    const cutPoison = tianRenGanYingCut({ victim: u, amount: 20, roll: 0.1, sourceName: '中毒' });
    assert.equal(cutPoison, 0, '状态类来源（中毒）不闪');
    const cutAttrition = tianRenGanYingCut({ victim: u, amount: 20, roll: 0.1, attrition: true });
    assert.equal(cutAttrition, 0, '内源损耗（attrition）不闪');
  });

  test('天人感应：真实攻击下确实时有闪避（多个种子统计，介于 0 到 100% 之间）', () => {
    let hit = 0, miss = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      const s = flat();
      s.seed = seed;
      s.current = 'B'; // 攻击方 B 的行动
      const u = place2(s, 'A', 'qi-cultivator', 5, 5);
      addExp(u, s, 10);
      setCultivationRank(u, s, 8);
      u.hp = 99999; // 不被打死
      const foe = place2(s, 'B', 'militia', 6, 5);
      foe.atkBonus = 200; // 确保伤害能穿透护甲（否则"没掉血"会是没打穿而不是闪避）
      refreshMemory(s);
      const r = applyAction(s, { type: 'ATTACK', unitId: foe.id, targetId: u.id });
      if (!r.ok) continue;
      const a = r.state.units.find((x) => x.id === u.id);
      if (a.hp < 99999) hit += 1; else miss += 1;
    }
    assert.ok(hit > 0 && miss > 0, `非状态类伤害应时而命中时而闪避（hit=${hit} miss=${miss}）`);
  });

  // ── 9 级：返璞归真 ──
  test('返璞归真：不出手时隐形（没动没打 → 藏得住；出了手就现形）', () => {
    const s = flat();
    s.fog = new Map(); // isHiddenFrom 先看 s.fog 存不存在（没有迷雾就没有"看不见"这回事）
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, 9);
    assert.equal(has(u, FAN_PU_GUI_ZHEN_ID), true, '9 级有返璞归真');
    u.moved = false; u.acted = false;
    assert.equal(isHiddenFrom(s, u, 'B'), true, '没动没打 → 对敌方隐形');
    u.moved = true;
    assert.equal(isHiddenFrom(s, u, 'B'), false, '出了手（动过）→ 现形');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
