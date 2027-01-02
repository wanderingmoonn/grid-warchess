// @ts-nocheck
import { pathToFileURL } from 'node:url';
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, effectiveStats, movePower, maxHpOf, computeDamage, activeSkillsOf, unitYield, idx, abilityApi, produceAt, citiesOf, reachableTiles, recruitResCost, airLayer, canStandAt, canStrike, strikeDistance, visionOf, attacksPerTurn, effectiveRange, unitLayer, isAirborne } from '../../../src/core/rules.ts';
import { distBetweenUnits } from '../../../src/core/query.ts';
import { cultivationRank, getAgingYears, setCultivationExp } from '../../../src/core/cultivation-packs.ts';
import { SPIRIT_STONE } from '../../../src/core/cultivation/resources.ts';
import { enterMemoScope, exitMemoScope } from '../../../src/core/memo.ts';
import { nextUpgradeCost } from '../../../src/core/config.ts';
// GameState 只在 nextTurn/unitOf 的签名里当类型用；@ts-nocheck 关掉了检查，
// 但漏了真 import 的话，将来取消 nocheck 会一次冒出十几个报错。
import type { GameState, Unit } from '../../../src/core/types.ts';
import { skillsOf } from '../../../src/core/query.ts';
import {
  getExp,
  addExp,
  expForRank,
  hpGainForRank,
  totalHpBonusForRank,
  maxHpDeltaBetween,
  getRank,
} from '../../../src/core/cultivation/progression.ts';
import { playerView } from '../../../src/core/fog.ts';
import { spiritAuraBonusOf, SPIRIT_AURA_LABEL, SPIRIT_AURA_EXP } from '../../../src/core/cultivation/abilities/spirit-aura.ts';
import { TOWER_BURST_CHARGES, TOWER_CHARGE_COST } from '../../../src/core/cultivation/skills/spirit-tower-shot.ts';
import { XU_KONG_FANG_ZHU_SKILL } from '../../../src/core/cultivation/skills/banish.ts';
import { CULTIVATION_HOOKS } from '../../../src/core/cultivation/hooks.ts';
import { addItem, itemDefOf, itemsOf, groundItemsAt } from '../../../src/core/items.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { placeItem } from '../../../src/core/sandbox.ts';
import { migrateToLatest } from '../../../src/core/save-migrate.ts';
import {
  DRILL_PER_DAMAGE,
  DRILL_DIGEST_BASE,
  DRILL_DIGEST_PER_RANK,
  DRILL_CONV_SWORD,
  DRILL_CONV_BLOOD,
  drillDigestCap,
  drillStockCap,
  drillConvOf,
  getDrill,
  addDrill,
  digestDrill,
  trueDamageForRank,
  trueDamageOf,
} from '../../../src/core/cultivation/stats.ts';
import { bodyWardPct, BODY_WARD_TIERS } from '../../../src/core/cultivation/abilities/body-ward.ts';
import { baseLifespanOf, getExpGrowth, getLifespan } from '../../../src/core/cultivation/progression.ts';
import { trueDamageWithMods, realmAtkBase, realmArmorBase, realmRangeBase, realmVisionBase, realmAtkFor } from '../../../src/core/cultivation/stats.ts';
import { warmNourishHeal, WARM_NOURISH_RADIUS } from '../../../src/core/cultivation/artifacts.ts';
import { SWORD_QI_ATK_PCT, SWORD_QI_RADIUS } from '../../../src/core/cultivation/abilities/artifact-auras.ts';
import { EXP_GROWTH_BLOOD } from '../../../src/core/cultivation/progression.ts';
import {
  bloodRiteRadiusForRank,
  bloodRiteExpMul,
  BLOOD_RITE_ALLY_EXP_MUL,
  BLOOD_RITE_LIFESPAN_COST,
} from '../../../src/core/cultivation/skills/blood-rite.ts';
import { getCultivationPanelLines } from '../../../src/core/cultivation/panel.ts';
import { detailCardHtml } from '../../../src/ui/panel.ts';
import { registerStatus, STATUS_REGISTRY } from '../../../src/core/statuses.ts';
import {
  QI_BUILDING_SOURCE,
  QI_MAX,
  QI_TERRAIN_SOURCE,
  QI_VIEW_TIERS,
  exchangeMana,
  previewExchange,
  qiAt,
  qiOverlayCells,
  qiSourceLabel,
  qiTierOf,
  stepQiField,
} from '../../../src/core/cultivation/qi-field.ts';
import { CULTIVATION_PACK } from '../../../src/core/cultivation-packs.ts';
import { UNIT_IDS } from '../../../src/core/cultivation/identity.ts';
import { isCultivatorUnit } from '../../../src/core/cultivation/identity.ts';
import { SKY_STEP_SKILL } from '../../../src/core/cultivation/skills/sky-step.ts';
import { PALM_THUNDER_SKILL } from '../../../src/core/cultivation/skills/bolt.ts';
import { CULTIVATION_ABILITIES } from '../../../src/core/cultivation/abilities/index.ts';
import { CORE_ABILITIES, hasAbility } from '../../../src/core/abilities.ts';
import { CULTIVATOR_SKILL_UNLOCKS } from '../../../src/core/cultivation/skills/unlocks.ts';
import { CULTIVATOR_ABILITY_UNLOCKS } from '../../../src/core/cultivation/abilities/unlocks.ts';
import { effectHandlerOf, implOf, skillDeclOf } from '../../../src/core/skill-decl.ts';
import { TELEPORT_COST, TELEPORT_RIFT_LOG } from '../../../src/core/cultivation/skills/teleport-swap.ts';
import { SPRING_HP_PER_STONE, SPRING_FLOOR_HEAL, SPRING_HEAL_RATIO } from '../../../src/core/cultivation/skills/spirit-spring.ts';
import { sectLegacyMul, sectRecruitStone } from '../../../src/core/cultivation/sect.ts';
import {
  HEAL_PILL,
  PILL_CARRY_BASE,
  PILLS,
  SPIRIT_PILL,
  WARD_PILL,
  WARD_PILL_TURNS,
  addPill,
  furnaceNextTo,
  pillBrewProblem,
  pillCarryCap,
  pillCountOf,
  pillOf,
  pillsOf,
  pillUseProblem,
  PILL_ITEMS,
  pillAbilityIdOf,
} from '../../../src/core/cultivation/pills.ts';
import {
  CULTIVATOR_BOOK_CAP,
  activeLibrariesOf,
  availableSpellsFor,
  forgetProblem,
  knownSpells,
  libraryIsActive,
  pavilionIsActive,
  researchCostOf,
  researchProblem,
  silentPavilionNextTo,
  spellLearnProblem,
  spellOf,
  spellSlotsOf,
  teachSpell,
} from '../../../src/core/cultivation/spells.ts';
import { MANA_REGEN, manaLimitForRank, manaOf, maxManaOf, setMana } from '../../../src/core/cultivation/mana.ts';
import { PALM_THUNDER_COST, palmThunderDamage } from '../../../src/core/cultivation/skills/bolt.ts';
import {
  MIE_SHEN_QIANG_COST,
  WU_LEI_ZHENG_FA_COST,
  YUAN_CI_SHEN_GUANG_COST,
  boltDamage,
} from '../../../src/core/cultivation/skills/bolt.ts';
import { isStunned, isRooted, stunFor, rootFor } from '../../../src/core/cultivation/spell-statuses.ts';
import { shieldOf } from '../../../src/core/cultivation/skills/shield.ts';
import { marksOf, marksAt } from '../../../src/core/marks.ts';
import { footprintOf, coversTile } from '../../../src/core/query.ts';
import {
  SPIRIT_BREATH_COST,
  SPIRIT_BREATH_EXP_FLOOR,
  SPIRIT_BREATH_EXP_PER_RANK,
  SPIRIT_BREATH_MIN_QI,
  SPIRIT_BREATH_QI_PER_EXP,
  spiritBreathCap,
  spiritBreathExp,
} from '../../../src/core/cultivation/skills/spirit-breath.ts';
import {
  GANG_WIND_COST,
  GANG_WIND_MIN_RANK,
  GANG_WIND_RADIUS,
  gangWindDamage,
} from '../../../src/core/cultivation/skills/blast.ts';

export function run() {
  console.log('\n修真扩展');

  test('修士：超龄不再有惩罚也不老死（2026-12-22 寿元改天人五衰倒计时，旧衰老机制删除）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    qi.custom = { exp: 600 }; 
    assert.equal(cultivationRank(qi), 6, 'exp=600应该是 6 级');
    qi.age = 35;
    const baseAtk = effectiveStats(s, qi).atk;
    const baseArmor = effectiveStats(s, qi).armor;
    // 超龄很多：属性和年轻时一样（不再扣衰老），也不会因为超龄死
    qi.age = 999;
    assert.equal(effectiveStats(s, qi).atk, baseAtk, '超龄不减攻击');
    assert.equal(effectiveStats(s, qi).armor, baseArmor, '超龄不减护甲');
    const r1 = applyAction({ ...s, current: 'A', units: [qi] }, { type: 'END_TURN' });
    assert.ok(r1.ok);
    const r2 = applyAction(r1.state, { type: 'END_TURN' });
    assert.ok(r2.ok);
    const still = r2.state.units.find(u => u.id === qi.id);
    assert.ok(still, '超龄不会老死（寿元由天人五衰倒计时管）');
    assert.ok((still.hp ?? 0) > 0, '还活着');
  });

  test('修士：满级（9 级）永远不会老死', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    qi.custom = { exp: 20000 }; // 9 级
    qi.age = 9999; // 活了快一万岁

    const r = applyAction({ ...s, current: 'A', units: [qi] }, { type: 'END_TURN' });
    assert.ok(r.ok);
    const r2 = applyAction(r.state, { type: 'END_TURN' });
    assert.ok(r2.ok);

    // 依然活着
    assert.ok(r2.state.units.some(u => u.id === qi.id), '满级修士不应该老死');
    // 也不应该有油尽灯枯的减益
    assert.equal(getAgingYears(r2.state.units.find(u => u.id === qi.id)!), 0, '满级修士不减益');
  });

  test('修士：溅射半径随境界成长（x/4）', () => {
    // 用一个工厂函数清理地图并摆好阵列，避免重复代码
    const setup = () => {
      const s = fresh({ expansionIds: ['cultivation'], godMode: true });
      // 清空一块平地
      for (let y = 3; y <= 7; y++) {
        for (let x = 4; x <= 10; x++) {
          s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
        }
      }
      s.unitTypes['target'] = { ...s.unitTypes.militia, id: 'target', armor: 0, maxHp: 1000, abilities: [] };
      
      // 靶子阵列：主目标 (5,5)，副目标1 (6,5) 距离 1，副目标2 (7,5) 距离 2
      const main = place2(s, 'B', 'target', 5, 5); main.hp = 1000;
      const near = place2(s, 'B', 'target', 6, 5); near.hp = 1000;
      const far  = place2(s, 'B', 'target', 7, 5); far.hp = 1000;
      
      // 修士在 (5,4)，距离主目标 1 格
      const qi = place2(s, 'A', 'qi-cultivator', 5, 4);
      qi.custom = { lifespan: 100 };
      
      return { s, qi, main, near, far };
    };

    {
      const { s, qi, main, near, far } = setup();
      qi.custom.exp = expForRank(2); // 3 级：floor(3/4) = 0
      const r = applyAction({ ...s, current: 'A', units: [qi, main, near, far] }, { type: 'ATTACK', unitId: qi.id, targetId: main.id });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      assert.equal(r.state.units.find(u => u.id === near.id)!.hp, 1000, 'x=3 没有溅射');
    }

    {
      const { s, qi, main, near, far } = setup();
      qi.custom.exp = expForRank(3); // 4 级：floor(4/4) = 1
      const r = applyAction({ ...s, current: 'A', units: [qi, main, near, far] }, { type: 'ATTACK', unitId: qi.id, targetId: main.id });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      assert.ok(r.state.units.find(u => u.id === near.id)!.hp < 1000, 'x=4 应该波及距离 1 的敌人');
      assert.equal(r.state.units.find(u => u.id === far.id)!.hp, 1000, 'x=4 够不到距离 2 的敌人');
    }

    // 3. x=8，半径 2：near 和 far 全波及
    {
      const { s, qi, main, near, far } = setup();
      qi.custom.exp = expForRank(7); // 8 级：floor(8/4) = 2
      const r = applyAction({ ...s, current: 'A', units: [qi, main, near, far] }, { type: 'ATTACK', unitId: qi.id, targetId: main.id });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      assert.ok(r.state.units.find(u => u.id === near.id)!.hp < 1000, 'x=8 波及距离 1');
      assert.ok(r.state.units.find(u => u.id === far.id)!.hp < 1000, 'x=8 波及距离 2');
    }
  });

  test('修士：移动力随境界提升（2 + x）', () => {
    // 10-30 修真分支重排了经验曲线之后重算过这张表：
    // 从 r 级升到 r+1 级的门槛是 floor(10 + 10r(r+1) + 0.05·4^r)，
    // 也就是 0→10→30→70→133→222→361→634→1389→4006 这九道坎。
    // 曲线一改，旧阈值（0/4/8/32/64/256/512）就全部错位了——这正是当初这条用例被删掉的原因，
    // 但"移动力随境界涨"这件事本身没变，覆盖率不该跟着一起没。
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });

    for (let y = 3; y <= 7; y++) {
      for (let x = 4; x <= 10; x++) {
        s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
      }
    }

    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    qi.custom = { lifespan: 100 };

    const table: Array<[rank: number, expectedMove: number]> = [
      [0, 2], // 移动力 = 基础 2 + 境界
      [2, 4],
      [3, 5],
      [5, 7],
      [6, 8],
      [8, 10],
      [9, 11],
    ];

    // 门槛一律问 expForRank，不写死数字：曲线已经加过一次"6 级以上翻倍"的墙，
    // 手写的 1389 当场从 8 级掉成 7 级，用例却只报"移动力不对"，很难查。
    for (const [rank, expectedMove] of table) {
      const exp = rank === 0 ? 0 : expForRank(rank - 1);
      setCultivationExp(qi, exp);
      assert.equal(cultivationRank(qi), rank, `exp=${exp} 应该为 ${rank} 级`);
      assert.equal(movePower(s, qi), expectedMove, `x=${rank} 时移动力应为 ${expectedMove}`);
    }
  });

  test('生命上限：跳级与逐级相加完全一致', () => {
    // 老写法是 floor(F(to) − F(from))，而累计值走的是 Σ floor(单级)，取整点不同。
    // 实测 2→4 / 3→5 / 4→6 / 5→7 / 6→8 / 7→9 六档会差 1 点：
    // 同样多的经验，一次跳两级比连升两次少 1 点血（剑气纵横一次给几百经验，会命中）。
    // 现在统一成"逐级增量求和"，跳级必须等于分几次升。
    for (let from = 0; from < 8; from++) {
      const jump = maxHpDeltaBetween(from, from + 2);
      const steps =
        maxHpDeltaBetween(from, from + 1) + maxHpDeltaBetween(from + 1, from + 2);
      assert.equal(jump, steps, `${from}→${from + 2} 一次跳级应该等于连升两次`);
    }

    // 累计值也必须等于逐级增量之和：灵体重生就是用累计值重置 maxHpBonus 的
    let sum = 0;
    for (let r = 1; r <= 9; r++) {
      sum += hpGainForRank(r);
      assert.equal(totalHpBonusForRank(r), sum, `rank ${r} 的累计值应等于逐级增量之和`);
    }

    /*
     * 2026-12-14 删掉了一句 `deepEqual([8, 10, 17])`（"逐级增量仍是 8/10/17"）。
     *
     * 那是**重构时用来证明"曲线没被改"的一次性核对**——注释原文就写着
     * "没被这次重构改动"。重构已经结束，它留下来就变成绊脚石：
     * 想把血曲线调一调（完全正常的平衡操作）会被它拦下，
     * 而它守的规则（跳级=连升两次）已经由上面的循环守住了。
     *
     * 教训写进 AGENTS.md「二·二」：这类"证明数值没变"的断言在重构结束时就该退场。
     */
  });

  test('修士：神识（视野）随境界提升（超龄不再减神识，2026-12-22）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });

    for (let y = 3; y <= 7; y++) {
      for (let x = 4; x <= 10; x++) {
        s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
      }
    }

    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);

    // 0 级：基础视野 3
    qi.custom = { exp: 0 };
    assert.equal(effectiveStats(s, qi).vision, 3, 'x=0 视野应为 3');

    // 9 级：基础 3 + 境界 9 = 12
    setCultivationExp(qi, expForRank(8)); // 8→9 的门槛，也就是刚好 9 级
    assert.equal(effectiveStats(s, qi).vision, 12, 'x=9 神识全开，视野 12');

    // 8 级
    setCultivationExp(qi, expForRank(7));
    assert.equal(effectiveStats(s, qi).vision, 11, 'x=8，视野 11（3+8）');

    // 超龄也不减神识（衰老惩罚已删）
    qi.age = 999;
    assert.equal(effectiveStats(s, qi).vision, 11, '超龄 2 岁不减视野');
  });

  test('修仙：纯挂机曲线——炼气士靠打坐能撑到几级', () => {
    // 设计意图正常挂机应该在 5 级前坐化，
    // 逼玩家靠别的方法续命（例如击杀 +10 经验）。
    // 这条测试把"寿元 / 经验曲线"的效果量化下来：改动参数之后，
    // 一眼就能看出"到第几级，用了几岁"，红了就知道设计意图被破坏了。
    //
    // 判定完全走真实规则：每轮走两次 END_TURN 等价于"我的回合开始一次"，
    // turnStartSkills 会让 age +1、经验 +2（getExpGrowth 在当前等级的基础上）。
    // 不调私有函数，只问"还在不在、hp 归没归零、rank 是几"。
    const s = fresh({ expansionIds: ['cultivation'], holdWinner: true }, 6201);
    s.units = []; // 场上只留一个修士，两座城都留着（丢城会判负，测不到曲线）
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);

    const milestones: Array<{ rank: number; age: number; exp: number }> = [
      { rank: cultivationRank(qi), age: qi.age ?? 0, exp: 0 },
    ];
    let lastAlive = { ...milestones[0]! };
    let died = false;
    const MAX_ROUNDS = 200;

    let cur = s;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      // 一轮 = A 结束 → B 开始 → B 结束 → A 开始（A 的单位吃到"回合开始"）
      const r1 = applyAction(cur, { type: 'END_TURN' });
      assert.ok(r1.ok, r1.ok ? '' : r1.reason);
      const r2 = applyAction(r1.state, { type: 'END_TURN' });
      assert.ok(r2.ok, r2.ok ? '' : r2.reason);
      cur = r2.state;

      const still = cur.units.find((u) => u.id === qi.id);
      if (!still) {
        died = true; // 已经被 sweepDead 清掉，用上一步留下的 lastAlive 作为终点
        break;
      }
      const rank = cultivationRank(still);
      const age = still.age ?? 0;
      const exp = (still.custom?.exp as number) ?? 0;
      if (rank !== lastAlive.rank) milestones.push({ rank, age, exp });
      lastAlive = { rank, age, exp };
      if (still.hp <= 0) {
        died = true; // 回光返照：hp 归零，下一步会被清场
        break;
      }
    }

    console.log('    ── 纯挂机里程碑 ──');
    for (const m of milestones) {
      console.log(`    rank ${m.rank}（年龄 ${m.age}，累计经验 ${m.exp}）`);
    }
    console.log(`    终点：rank ${lastAlive.rank}，年龄 ${lastAlive.age}`);

    // 硬约束：得能坐化。挂 200 轮不死，说明寿元公式被改成了 Infinity 之类的东西。
    assert.ok(
      died,
      `200 回合挂机没有坐化（当前 rank ${lastAlive.rank}、年龄 ${lastAlive.age}）——` +
        `寿元公式里出现了 Infinity 或上限太高`,
    );

    // 设计意图：正常挂机在 5 级前坐化。这条红了说明"打坐变强"已经强到不需要战斗，
    // 玩家的最优解会退化成"开局造个修士然后挂机"，那是这个包最不想要的样子。
    assert.ok(
      lastAlive.rank <= 5,
      `纯挂机坐化于第 ${lastAlive.rank} 级（年龄 ${lastAlive.age}）——` +
        `设计意图是 5 级前必须靠战斗续命，请调寿元或经验增长`,
    );
  });

  test('剑修：剑气纵横消耗攻击次数，伤害高于普攻', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    // 造一个剑修和靶子
    const sword = place2(s, 'A', 'sword-cultivator', 5, 5);
    const target = place2(s, 'B', 'militia', 5, 6);
    
    // 新增：给剑修15点经验，让他到达1级境界，让境界加成生效（atkModifier 从 0 变成 5）
    setCultivationExp(sword, 15); 
    
    s.current = 'A';

    const baseDmg = computeDamage(s, sword, target); // 普攻伤害
    const hpBefore = target.hp;

    // 放技能（指向正下方）
    const r = applyAction(s, { 
      type: 'HERO_SKILL', 
      unitId: sword.id, 
      skillId: 'sword-sweep',
      targetX: 5,
      targetY: 8 // 指向正下方，命中 5,6 的靶子
    });
    
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state;
    const swordAfter = after.units.find(u => u.id === sword.id)!;
    const targetAfter = after.units.find(u => u.id === target.id)!;

    // 1. 扣了次数：剑修 burst 1，放完还剩 0
    assert.equal(swordAfter.attacksLeft, 0, '剑气应该消耗一次攻击次数');

    // 2. 伤害更高：剑气伤害应该比普攻高（1级境界下，技能基础数值是 1.2倍，普攻是 0.8倍）
    const skillDmg = hpBefore - targetAfter.hp;
    assert.ok(skillDmg > baseDmg, `剑气伤害(${skillDmg}) 应该高于普攻(${baseDmg})`);

    // 3. 经验增加：初始 15（我们手动设的），放技能命中基础 +5 + 落空/施法的基础 1 = 21
    assert.equal(swordAfter.custom?.exp, 21, '施法并命中应该获得修为经验');
  });

  test('修士：死亡化作灵体，可主动重生', () => {
    // 1. 初始化沙盒环境
    let s = fresh({ expansionIds: ['cultivation'], godMode: true });
    
    // 2. 造一个 5 级修士，并强行给他 100 点额外血量
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    /*
     * ⚠️ **别写死经验值**（2026-12-14 改曲线时踩的）。
     *
     * 这里原来是 `setCultivationExp(qi, 222)`，注释写着"222 经验 = 5 级"——
     * 222 是**旧曲线**的 4→5 门槛。系数从 0.05 改成 0.1 之后 4→5 变成 235，
     * 于是 222 只到 4 级，重生降一级就成了 3 级，用例红在"5 级降为 4 级"。
     *
     * 用 `expForRank(4)` 现取：它永远等于"4 级升 5 级的门槛"，
     * 也就是"刚好站在 5 级上"的那个经验值。曲线怎么调都不会再过期。
     */
    setCultivationExp(qi, expForRank(4));
    assert.equal(cultivationRank(qi), 5, '前置：这个修士应该是 5 级');
    qi.maxHpBonus = 100;
    qi.hp = 120;
    qi.custom = { ...qi.custom, lifespan: 100 };
    qi.extraAbilities = ['spirit-ascension']; // 手动挂载能力

    // 3. 造一个一刀秒杀敌人的杀手（B方）
    const killer = place2(s, 'B', 'militia', 6, 5);
    killer.atkBonus = 1000; 
    s.current = 'B'; // 轮到 B 行动
    
    // 4. B 攻击 A 的修士（触发死亡）
    let res = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: qi.id });
    assert.ok(res.ok);
    if (!res.ok) return; // TS 类型收窄
    s = res.state;       // ★ 必须接收新的 state

    // 5. 验证是否变成了灵体
    const spirit = s.units.find(u => u.custom?.spiritForm === true);
    assert.ok(spirit, '修士应该化作灵体存活');
    assert.equal(spirit.type, 'cultivator-spirit');
    assert.equal(spirit.custom?.originType, 'qi-cultivator');
    assert.equal(spirit.maxHpBonus, 30, '100 额外生命 × 0.3 应得 30');
    assert.equal(spirit.hp, 31, '基础生命 1 + 额外 30 = 31');
    assert.equal(spirit.extraAbilities?.includes('spirit-ascension'), false, '灵体不该有灵体道果');
    assert.ok(skillsOf(s, spirit).some(k => k.id === 'spirit-rebirth'), '灵体应该有重生技能');

    // 6. 轮到 A 行动，释放重生技能
    s.current = 'A';
    res = applyAction(s, { type: 'HERO_SKILL', unitId: spirit.id, skillId: 'spirit-rebirth' });
    assert.ok(res.ok, '重生技能释放失败: ' + (res as any).reason);
    if (!res.ok) return;
    s = res.state;       // ★ 必须接收新的 state

    // 7. 验证重生后的状态
    const rebornQi = s.units.find(u => u.id === spirit.id);
    assert.ok(rebornQi);
    assert.equal(rebornQi.type, 'qi-cultivator', '恢复为原修士形态');
    assert.equal(cultivationRank(rebornQi), 4, '5 级降为 4 级');
    /*
     * ── 经验减半，等级不受影响（2026-12-14 用户定）──────────────
     *
     * 这条断言守的是**解耦**：重生后经验只剩一半，而那一半很可能低于
     * 4 级的门槛（`expForRank(3) = 136`）——但等级必须还是 4 级。
     *
     * 用户原话：「经验和等级是解耦的，经验减少了并不会使等级减少，
     *           如果这种事情发生了才是问题。」
     *
     * 所以这里**故意**断言两件事同时成立：
     *   · 经验 = 原来的一半（235 → 117）；
     *   · 等级 = 4（哪怕 117 < 136）。
     * 以前那种"用门槛把经验垫进某一级区间"的写法在这里会露馅：
     * 它会让经验变成 185，等级对但语义错了（等级又被经验绑住）。
     */
    assert.equal(rebornQi.custom?.exp, Math.floor(expForRank(4) / 2), '修为减半');
    assert.ok(
      (rebornQi.custom?.exp ?? 0) < expForRank(3),
      '前置：减半后的经验确实低于 4 级门槛——这正是这条用例要证明的场景',
    );
    assert.equal(
      cultivationRank(rebornQi), 4,
      '经验低于门槛但等级不掉：等级是显式字段，不由经验反推',
    );
    assert.equal(rebornQi.moved, true, '重生后本回合不能再移动');
    assert.equal(rebornQi.acted, true, '重生后本回合不能再攻击');
    
    const max = maxHpOf(s, rebornQi);
    assert.equal(rebornQi.hp, Math.max(1, Math.ceil(max * 0.1)), '恢复 10% 生命');
  });

  test('散灵台：0攻基础、耗灵石开火、反应射击联动', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.fog = false; 
    s.tiles[5 * s.w + 6] = { terrain: 'plain', cityId: null };

    s.units.push({
      id: 't-tower', type: 'cultivation-spirit-tower', owner: 'A' as const,
      x: 5, y: 5, hp: 28, kills: 0, moved: true, acted: false,
    });
    /*
     * 靶子先站在散灵台的射程（4 格）外，等 B 的回合自己走进来：
     * 2026-11-11 起防空建筑不再"回合末补一炮"，只有落位才触发反应射击。
     */
    for (let x = 6; x <= 10; x++) s.tiles[5 * s.w + x] = { terrain: 'plain', cityId: null };
    /* 初始兵力落点由地图决定，先把靶子要走的两格腾空，别让自家兵挡路 */
    s.units = s.units.filter((u) => !(u.y === 5 && (u.x === 9 || u.x === 10)));
    s.units.push({
      id: 't-target', type: 'militia', owner: 'B' as const,
      x: 10, y: 5, hp: 100, kills: 0, moved: true, acted: true,
    });

    s.players.A.res = { [SPIRIT_STONE]: TOWER_CHARGE_COST * 2 };

    const skillRes = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: 't-tower',
      skillId: 'tower-charge',
    });
    assert.ok(skillRes.ok, '应该能成功释放技能');
    assert.equal(
      skillRes.state.players.A.res![SPIRIT_STONE],
      TOWER_CHARGE_COST,
      `应该扣除 ${TOWER_CHARGE_COST} 灵石`,
    );
    // 👇 关键打印 1：看看放完技能后，塔的 custom 里到底存了什么
    const towerAfterSkill = skillRes.state.units.find(u => u.id === 't-tower')!;
    assert.equal(
      towerAfterSkill.custom?.burstCharges,
      TOWER_BURST_CHARGES,
      `一次充能给 ${TOWER_BURST_CHARGES} 次开火机会`,
    );
    console.log('放完技能后的 custom：', towerAfterSkill.custom);

    const endTurn = applyAction(skillRes.state, { type: 'END_TURN' });
    assert.ok(endTurn.ok);

    // B 的回合：把靶子挪进射程（10,5 → 9,5，距离 4）
    const r = applyAction(endTurn.state, { type: 'MOVE', unitId: 't-target', x: 9, y: 5 });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    console.log('战斗日志：', r.state.log.map(l => l.text));

    const target = r.state.units.find(u => u.id === 't-target')!;
    assert.ok(target.hp <= 70, '塔应该开火并造成至少 30 点伤害');
  });

  // ── 回归（2026-11-06）────────────────────────────────

  // 灵矿的"每相邻一座高山 +2 灵石"曾经直接算 (y+dy)*w+(x+dx)，
  // 漏了 x 边界：站在最左列的灵矿，会把**上一行最右格**的山算成邻居。
  // 这条用例就是把"棋盘几何"和"内存索引"这两件事分开钉住。
  test('灵矿：相邻高山的加成不做跨行串格（左边缘）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    for (const t of s.tiles) t.terrain = 'plain';

    // (w-1, 4) 是 (0,6) 的"左上"在索引上相邻、棋盘上隔着一整行的格子
    s.tiles[4 * s.w + (s.w - 1)] = { terrain: 'mountain', cityId: null };
    const mine = place2(s, 'A', 'cultivation-spirit-mine', 0, 6);
    assert.equal(
      unitYield(s, mine)[SPIRIT_STONE], 1,
      '左边缘不该白拿上一行最右格的 2 灵石',
    );

    // 真正的相邻格要照算，否则就是把 bug 改成"加成失效"
    s.tiles[6 * s.w + 1] = { terrain: 'mountain', cityId: null };
    assert.equal(unitYield(s, mine)[SPIRIT_STONE], 3, '右边真相邻是山时 +2 仍生效');
  });

  // 散灵台的就绪检查一度注册在 effect 名 'spirit-tower-shot' 上，
  // 而引擎是按 skill.id（'tower-charge'）查表的，于是这个检查从来没跑过——
  // 表现为"0 灵石时按钮照样是亮的，点下去才报错"。
  test('散灵台：灵石不足时「释放灵气」应提前显示为不可用', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.fog = false;
    s.units.push({
      id: 't-tower', type: 'cultivation-spirit-tower', owner: 'A' as const,
      x: 5, y: 5, hp: 28, kills: 0, moved: true, acted: false,
    });
    const tower = s.units.find((u) => u.id === 't-tower')!;
    const skillOf = () => activeSkillsOf(s, tower).find((k) => k.def.id === 'tower-charge')!;

    s.players.A.res = { [SPIRIT_STONE]: 0 };
    assert.equal(skillOf().ready, false, '0 灵石时不该显示为可放');
    assert.ok(skillOf().notReadyReason?.includes('灵石'), '应给出"灵石不足"的具体理由');

    s.players.A.res = { [SPIRIT_STONE]: TOWER_CHARGE_COST };
    assert.equal(skillOf().ready, true, `攒够 ${TOWER_CHARGE_COST} 灵石就该亮起来`);
  });

  /*
   * 面板那行「境界加成」的语义是"修到这一层本身给了多少"：
   * 不乘流派系数、不扣衰老。它一度硬编码了旧公式（漏了 /(rank+1)^0.2），
   * 9 级时印 "+407" 而实际只有 +257。
   *
   * ── 2026-12-14 改写 ──────────────────────────────────────────
   *
   * 原来是把 257 / 119 / 4 / 9 四个数字直接写进断言的（`includes('攻击 +257')`）。
   * 那等于把 `realm*Base` 的输出抄了一份：调境界曲线、甚至只改这行的措辞
   * （"攻击"改成"攻"）都会红——而它真正要守的"印的是裸值不是系数值"没坏。
   *
   * 现在**拿函数对拍**：面板印的数必须等于 `realmAtkBase(rank)` 等函数的返回值。
   * 这样曲线怎么调都不会红，但"面板偷懒印了乘过系数的 `realmAtkFor`"会立刻红。
   * 顺带守住了措辞里的 `+` 号还在（那是"这是加成不是绝对值"的信号）。
   */
  test('面板「境界加成」印的是纯境界值（不乘系数、不扣衰老）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationExp(qi, expForRank(8));         // 9 级
    qi.custom = { ...qi.custom, lifespan: 999 };  // 钉死寿元，排除衰老干扰

    const rank = getRank(qi);
    const line = getCultivationPanelLines(s, qi).find((l) => l.includes('境界加成'))!;
    assert.ok(line, '9 级应该有「境界加成」这一行');

    // ① 印的是 realm*Base 的返回值（曲线怎么调都跟得上）
    assert.ok(
      line.includes(`攻击 +${realmAtkBase(rank)}`),
      `攻击该印 realmAtkBase(${rank}) = ${realmAtkBase(rank)}：${line}`,
    );
    assert.ok(
      line.includes(`护甲 +${realmArmorBase(rank)}`),
      `护甲该印 realmArmorBase(${rank}) = ${realmArmorBase(rank)}：${line}`,
    );
    assert.ok(
      line.includes(`射程 +${realmRangeBase(rank)}`),
      `射程该印 realmRangeBase(${rank})：${line}`,
    );
    assert.ok(
      line.includes(`神识 +${realmVisionBase(rank)}`),
      `神识该印 realmVisionBase(${rank})：${line}`,
    );

    /*
     * ② 反面对拍：**换个体修**（境界攻击 ×1.1）来验。
     *
     * 不能用炼气士——它的流派系数正好是 1，`realmAtkFor === realmAtkBase`，
     * 那样这条断言是空的（我第一次就是这么写错的，测试自己报了"前提不成立"）。
     *
     * 体修才是能区分"裸值"和"系数值"的样本：如果面板偷懒印 `realmAtkFor`，
     * 这里就能抓出来。
     */
    const body = place2(s, 'A', 'body-cultivator', 7, 5);
    setCultivationExp(body, expForRank(8));
    body.custom = { ...body.custom, lifespan: 999 };
    const bodyRank = getRank(body);
    assert.notEqual(
      realmAtkFor(body, s.unitTypes[body.type]),
      realmAtkBase(bodyRank),
      '前提：体修的系数该 ≠ 1，否则区分不了裸值和系数值',
    );
    const bodyLine = getCultivationPanelLines(s, body).find((l) => l.includes('境界加成'))!;
    assert.ok(
      bodyLine.includes(`攻击 +${realmAtkBase(bodyRank)}`),
      `体修面板也要印裸值 ${realmAtkBase(bodyRank)}：${bodyLine}`,
    );
    assert.ok(
      !bodyLine.includes(`攻击 +${realmAtkFor(body, s.unitTypes[body.type])}`),
      `印成 realmAtkFor(${realmAtkFor(body, s.unitTypes[body.type])}) 就说明乘了系数：${bodyLine}`,
    );
  });

  // ── 守卫：把"漏登记"这一类 bug 变成红灯 ────────────────
  //
  // 这个包反复踩同一个形状：某个东西在 A 处定义了、B 处没登记，于是它安静地
  // 永远不生效——灵矿造不出来（执事没进包）、散灵台灰显失效（键名对不上）都是。
  // 下面这几条断言不测玩法，只测"表和表之间对得上"。
  test('守卫：兵种 id / builds / 技能实现 / 能力 id 全部对得上', () => {
    const pack = CULTIVATION_PACK;
    const ids = new Set(Object.values(UNIT_IDS));
    const inPack = new Set((pack.units ?? []).map((u) => u.id));
    const abilityIds = new Set([
      ...(pack.abilities ?? []).map((a) => a.id),
      // 本体那批公共词汇（fly / heal / first-strike…）扩展当然可以用：
      // 守卫要拦的是"谁都没定义过的 id"，不是"不是我家定义的 id"。
      ...CORE_ABILITIES.map((a) => a.id),
    ]);

    for (const u of pack.units ?? []) {
      assert.ok(ids.has(u.id), `${u.name} 的 id「${u.id}」没登记进 UNIT_IDS`);

      for (const b of u.builds ?? []) {
        assert.ok(inPack.has(b), `${u.name} 要建的「${b}」不在包里——就是灵矿那个 bug 的形状`);
      }
      for (const sk of u.skills ?? []) {
        assert.ok(
          effectHandlerOf(implOf(sk)),
          `${u.name} 的技能「${sk.name}」指向的 effect「${sk.effect}」没有实现`,
        );
      }
      for (const id of u.abilities ?? []) {
        assert.ok(abilityIds.has(id), `${u.name} 的能力「${id}」不在 CULTIVATION_ABILITIES 里`);
      }
    }

    // 反向：登记了 id 却没进包 = 这东西在游戏里永远出不来（执事当初就是这样）
    for (const id of ids) {
      assert.ok(inPack.has(id), `UNIT_IDS 里的「${id}」没进 CULTIVATION_PACK.units，造不出来`);
    }

    // 升级自动领悟的技能也要有实现
    for (const { skill } of CULTIVATOR_SKILL_UNLOCKS) {
      assert.ok(effectHandlerOf(implOf(skill)), `升级领悟的「${skill.name}」没有实现`);
    }

    // 升级自动获得的能力：id 必须真的注册进 CULTIVATION_ABILITIES，
    // 否则它会挂到单位身上、然后什么也不发生（最难查的一种"漏登记"）。
    for (const { abilityId, name } of CULTIVATOR_ABILITY_UNLOCKS) {
      assert.ok(abilityIds.has(abilityId), `解锁表里的能力「${name}」不在 CULTIVATION_ABILITIES 里`);
    }
  });

  // ── 异象（2026-11-06）────────────────────────────────
  //
  // 修士突破时天象外泄：下一个敌方回合，突破时那一格被塞进敌方可见集。
  // 引擎里"被看见"只有一条通路（fog.ts 会把视野外的敌方单位整个裁掉），
  // 所以这里测的就是"那一格进没进 visibleSet、单位有没有被下发"。
  const anomalySetup = () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.fog = true;
    s.units = [];
    // 摆在自己半场：离 B 的两座城很远，B 本来绝对看不见
    const qi = place2(s, 'A', 'qi-cultivator', 8, 9);
    s.current = 'A';
    return { s, qi };
  };

  test('异象：1 级挂上，0→1 那次不点亮，1→2 才记下位置', () => {
    const { s, qi } = anomalySetup();

    addExp(qi, s, 10); // 0 → 1
    assert.equal(cultivationRank(qi), 1);
    assert.ok((qi.extraAbilities ?? []).includes('defier-of-heaven'), '1 级应该自动挂上「逆天者」（原异象）');
    assert.equal(qi.custom?.anomaly, undefined, '刚获得逆天者的那次突破不该点亮');
    assert.equal(qi.status?.['heavenly-decay'], 19, '同时贴上「天人五衰」初值（1 级寿元 19）');

    addExp(qi, s, 20); // 1 → 2
    assert.equal(cultivationRank(qi), 2);
    assert.deepEqual(qi.custom?.anomaly, { x: 8, y: 9 }, '记的是突破时所在格');
  });

  test('异象：只在敌方自己的回合点亮，我方回合里看不到', () => {
    const { s, qi } = anomalySetup();
    addExp(qi, s, 10);
    addExp(qi, s, 20); // → 2 级，异象记在 (8,9)

    // 先确认这个位置本来在 B 的视野之外——否则这条用例什么都没测到
    const mine = playerView(s, 'B'); // s.current 还是 A
    assert.ok(!mine.visible.includes(idx(s, 8, 9)), '这一格本来不该在 B 的视野里');

    s.current = 'B';
    const enemy = playerView(s, 'B');
    assert.ok(enemy.visible.includes(idx(s, 8, 9)), 'B 的回合里那一格应该被点亮');
    assert.ok(
      enemy.state.units.some((u) => u.id === qi.id),
      '画出来了就该看得见人：单位要一起下发',
    );
  });

  test('异象：敌方回合结束就熄灭', () => {
    const { s, qi } = anomalySetup();
    addExp(qi, s, 10);
    addExp(qi, s, 20);
    s.current = 'B';

    const r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi.id)!;
    assert.equal(after.custom?.anomaly, undefined, 'B 的回合结束，灯该灭了');
  });

  test('异象：带着异象的突破战报公开，没有的只给自己看', () => {
    const { s, qi } = anomalySetup();

    addExp(qi, s, 10); // 0→1：异象是这次突破才发给它的，战报仍私有
    const first = [...s.log].reverse().find((l) => l.text.includes('突破至'))!;
    assert.ok(!first.open, '还没有异象的时候，突破只有自己知道');

    addExp(qi, s, 20); // 1→2：身上有异象了，战报公开
    const second = [...s.log].reverse().find((l) => l.text.includes('突破至'))!;
    assert.equal(second.open, true, '有异象时突破是公开战报');
  });

  // ── 战斗历练（2026-12-14 全部重写）─────────────────────────
  //
  // 旧版的"三张表"（境界系数 / atk 门槛 / 每回合封顶）已经删干净了，
  // 现在的机制是：
  //   ① 造成伤害 → 攒历练（仓库，有上限）
  //   ② 每回合 → 消化一部分成修为（消化有上限）
  // 这一段钉的是**这个机制本身**，不是某组具体数字。

  test('历练：伤害换历练，仓库满了就不再入账', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationExp(qi, 0);
    assert.equal(getDrill(qi), 0, '开局仓库是空的');

    // 10 点伤害 → 1 点历练（系数 0.1）
    assert.equal(addDrill(qi, 10), 1, `10 点伤害应该换 ${10 * DRILL_PER_DAMAGE} 点历练`);
    assert.equal(getDrill(qi), 1);
    // 打 0 点血不产生历练（穿不透护甲那种）
    assert.equal(addDrill(qi, 0), 0, '0 伤害不该有历练');

    // 灌满：仓库上限由 `drillStockCap` 定
    const cap = drillStockCap(0);
    addDrill(qi, cap * 100);
    assert.equal(getDrill(qi), cap, '仓库不能超过上限');
    assert.equal(addDrill(qi, 100), 0, '满了之后再打，一点都进不来（溢出）');
  });

  test('历练：每回合只消化上限那么多，剩下的留到下回合', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationExp(qi, 0);
    // 0 级消化上限是 DRILL_DIGEST_BASE
    const cap = drillDigestCap(0);
    assert.equal(cap, DRILL_DIGEST_BASE, '0 级消化上限就是基数');

    addDrill(qi, (cap + 10) * 10); // 攒够 cap+10 点
    const before = getDrill(qi);
    const d = digestDrill(qi, s.unitTypes[qi.type]);
    assert.equal(d.digest, cap, '这一回合只消化上限那么多');
    assert.equal(d.gain, Math.floor(cap * drillConvOf(qi, s.unitTypes[qi.type])), '普通修士 1:1 转成修为');
    assert.equal(getDrill(qi), before - cap, '剩下的留在仓库里');
  });

  test('历练：仓库满了本回合消化上限 ×3（满仓奖励），没满照旧', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const cap = drillDigestCap(0);
    const stock = drillStockCap(0);
    // 满仓：消化上限 ×3
    const full = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationExp(full, 0);
    addDrill(full, stock * 10); // 灌满
    assert.equal(getDrill(full), stock, '仓库应是满的');
    const dFull = digestDrill(full, s.unitTypes[full.type]);
    assert.equal(dFull.digest, Math.min(stock, cap * 3), '满仓时本回合消化上限 ×3');
    assert.equal(dFull.full, true, '要标出这是满仓奖励');
    // 没满：按原上限消化
    const half = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(half, 0);
    addDrill(half, cap * 3 * 10); // 只到 3 倍上限（未满）
    const dHalf = digestDrill(half, s.unitTypes[half.type]);
    assert.equal(dHalf.digest, cap, '没满时按原上限消化');
    assert.equal(dHalf.full, false);
  });

  test('历练：转化效率分流派——剑修 2 倍、魔修 0.5 倍', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    const sword = place2(s, 'A', 'sword-cultivator', 6, 5);
    const blood = place2(s, 'A', 'blood-cultivator', 7, 5);

    assert.equal(drillConvOf(qi, s.unitTypes[qi.type]), 1, '普通修士 1 历练 = 1 修为');
    assert.equal(drillConvOf(sword, s.unitTypes[sword.type]), DRILL_CONV_SWORD, '剑修 1 历练 = 2 修为');
    assert.equal(drillConvOf(blood, s.unitTypes[blood.type]), DRILL_CONV_BLOOD, '魔修 1 历练 = 0.5 修为');

    /*
     * 关键是：**仓库和消化上限对三者完全一样**，差别只在换算。
     * 这正是"用转化效率调流派"的意思——它不会和上限互相抵消。
     */
    for (const u of [qi, sword, blood]) setCultivationExp(u, 0);
    for (const u of [qi, sword, blood]) addDrill(u, 100);
    const dq = digestDrill(qi, s.unitTypes[qi.type]), ds = digestDrill(sword, s.unitTypes[sword.type]), db = digestDrill(blood, s.unitTypes[blood.type]);
    assert.equal(dq.digest, ds.digest, '三种流派消化掉同样多的历练');
    assert.equal(dq.digest, db.digest, '三种流派消化掉同样多的历练');
    assert.equal(ds.gain, dq.gain * 2, '剑修换出双倍修为');
    assert.equal(db.gain, Math.floor(dq.digest * 0.5), '魔修只换出一半');
  });

  test('历练：清杂兵刷不出更多——伤害低就是历练少', () => {
    /*
     * 这条是新机制替换旧版"atk 门槛表"的地方。
     *
     * 旧版靠一张手写的「值得一战的最低攻击」表挡住杂兵，杂兵一律 0 收益。
     * 现在不需要了：杂兵血少 → 伤害低 → 历练少，**伤害天然就是质量指标**。
     * 打不死的高血量单位反而更值钱（你确实费了那么大劲）。
     */
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const weak = place2(s, 'A', 'qi-cultivator', 5, 5);
    const strong = place2(s, 'A', 'qi-cultivator', 8, 5);
    setCultivationExp(weak, 0);
    setCultivationExp(strong, 0);

    // 各打 100 点血：**境界不影响收获**（旧的系数表在这一步就把它打折了）
    assert.equal(addDrill(weak, 100), addDrill(strong, 100), '同样 100 点伤害，境界高的不少拿');
    // 但杂兵的 5 点血就是只值 0 点（0.5 向下取整）
    assert.equal(addDrill(weak, 5), 0, '打杂兵 5 点伤害换不出历练——不用门槛表也挡得住');
  });

  test('历练：真打出来的伤害才攒——溅射算，反击不算', () => {
    /*
     * 这条守的是"挂在伤害上、不挂在击杀上"的语义。
     * 直接驱动 `onDealDamage` 钩子，验的是 hooks 里那段接线。
     */
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationExp(qi, 0);
    const foe = place2(s, 'B', 'militia', 6, 5);

    // 主命中：攒
    CULTIVATION_HOOKS.onDealDamage!({ state: s, attacker: qi, defender: foe, damage: 50, splash: false });
    assert.equal(getDrill(qi), 5, '主命中 50 点伤害 → 5 点历练');
    // 溅射：同样攒（不给打工的余波白打）
    CULTIVATION_HOOKS.onDealDamage!({ state: s, attacker: qi, defender: foe, damage: 20, splash: true });
    assert.equal(getDrill(qi), 7, '溅射的 20 点也算');
    // 0 伤害（穿不透护甲）：不攒
    CULTIVATION_HOOKS.onDealDamage!({ state: s, attacker: qi, defender: foe, damage: 0, splash: false });
    assert.equal(getDrill(qi), 7, '打不动就不该有历练');
  });

  test('历练：分身打的伤害归本体', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationExp(qi, 0);
    // 一个"分身"：不是修士兵种，但记着本体 id
    const clone = place2(s, 'A', 'militia', 7, 5);
    clone.custom = { ...(clone.custom ?? {}), cloneOf: qi.id };
    const foe = place2(s, 'B', 'militia', 6, 5);

    CULTIVATION_HOOKS.onDealDamage!({ state: s, attacker: clone, defender: foe, damage: 60, splash: false });
    assert.equal(getDrill(qi), 6, '分身打的 60 点伤害，历练算在修士本体身上');
    assert.equal(getDrill(clone), 0, '分身自己不留（它不是修士）');
  });

  test('设计预算：一定战斗到 7 级，战斗足够到 8 级', () => {
    /*
     * 纯按导出的常量推演，不跑引擎、不跑 AI。
     * 每回合：打坐 + 4 块灵田 + 攒历练（受仓库上限）→ 再消化（受消化上限）。
     *
     * 参照"每回合杀几个杂兵"——杂兵血 30，是三代常规兵的量级。
     * 用户 2026-12-14 定的两档：
     *   · 经过一定战斗 → 7 级
     *   · 战斗足够     → 8 级
     */
    const FIELD_BONUS = 4;
    const FOE_HP = 30;

    /* 返回「封顶境界、第一次到 8 级是第几年」（到 8 级多久也是"难不难"的读数，而不只是封顶） */
    const run = (type: string, killsPerTurn: number) => {
      const u = { type, custom: { exp: 0, rank: 0, drillStock: 0 } } as any;
      const def = CULTIVATION_PACK.units?.find((d) => d.id === type);
      let peak = 0;
      let age8 = 0;
      for (let age = 1; age <= 400; age++) {
        const rank = u.custom.rank as number;
        // ① 这一回合打出来的伤害 → 历练（受仓库上限）
        const dealt = killsPerTurn * FOE_HP;
        addDrill(u, dealt);
        // ② 打坐 + 消化
        const digest = digestDrill(u, def);
        u.custom.exp += getExpGrowth(u, def) + FIELD_BONUS + digest.gain;
        while (u.custom.rank < 9 && u.custom.exp >= expForRank(u.custom.rank)) u.custom.rank++;
        if (u.custom.rank >= 8 && age8 === 0) age8 = age;
        peak = Math.max(peak, u.custom.rank);
        // 寿元耗尽：超龄 3 年坐化（和 progression.ts 的 AGING_DEATH_AGE 一致）
        if (Number.isFinite(baseLifespanOf(u.custom.rank)) && age - baseLifespanOf(u.custom.rank) >= 3) {
          return { peak, age8 };
        }
      }
      return { peak, age8 };
    };

    // 躺平（不打仗）：只靠打坐 + 灵田，封顶 6 级
    assert.ok(run('qi-cultivator', 0).peak <= 6, '不打仗不该到 7 级——战斗必须是有意义的');
    // 一定战斗：每回合 3 个，能到 7
    assert.ok(run('qi-cultivator', 3).peak >= 7, '每回合 3 杀应该能到 7 级');
    // 战斗足够：每回合 6 个，能到 8
    assert.ok(run('qi-cultivator', 6).peak >= 8, '每回合 6 杀应该能摸到 8 级');
    /*
     * 剑修：转化 2 倍，但**打坐只有一半**（`getExpGrowth`）。
     * 两者互相抵消掉一部分，所以他要 4 杀才到 8 级——比炼气士的 6 杀快，但不是 3 杀。
     * （这个 4 是实测出来的，不要凭"2 倍效率"就以为会更快。）
     */
    assert.ok(run('sword-cultivator', 4).peak >= 8, '剑修转化 2 倍，4 杀就能到 8 级');
    assert.ok(run('sword-cultivator', 3).peak < 8, '剑修 3 杀还差一点（打坐减半抵掉了一部分优势）');
    /*
     * 魔修转化 0.5：单纯靠打仗**更难**到 8——2027-01-01 起满仓会 ×3 消化，
     * 把仓库打满时偶尔能摸到 8（这正是"满仓奖励"的意义）。
     * 所以这里只守两条关系：魔修靠打仗 24 杀能摸到 8（满仓奖励给了这条路）；
     * 而且要摸到 8 比炼气士多花时间（转化只有一半，同样的杀数到 8 更晚）。
     */
    assert.ok(run('blood-cultivator', 24).peak >= 8, '魔修把仓库打满能摸到 8 级（满仓奖励）');
    assert.ok(
      run('blood-cultivator', 24).age8 > run('qi-cultivator', 6).age8,
      '魔修转化 0.5：同样的"战斗足够"，到 8 级比炼气士晚',
    );
    /*
     * 清杂兵刷不出更多：6 杀和 24 杀封顶一样。
     * 这是新机制要挡的东西——旧的"每回合封顶"靠一张表，现在靠消化上限自然挡。
     */
    assert.equal(
      run('qi-cultivator', 6).peak,
      run('qi-cultivator', 24).peak,
      '杀 24 个和杀 6 个封顶一样——高阶清杂兵刷不出额外收益',
    );
  });

  // ── 阵法（2026-11-06）──────────────────────────────────
  //
  // 杀伐阵是引擎里第一个**按比例**加攻击的光环（以前只有加法 +2）；
  // 封印阵是第一个能把移动力压到 0 的光环。两者都要求"面板和实际同一个数"。

  test('杀伐阵：半径 2 内友军攻击 +10%，面板与实际同源', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    place2(s, 'A', 'cultivation-kill-formation', 5, 5);
    const mate = place2(s, 'A', 'militia', 7, 5); // 距离 2：在半径内
    const far = place2(s, 'A', 'militia', 8, 5); // 距离 3：半径外

    const st = effectiveStats(s, mate);
    assert.equal(st.atk, Math.round(13 * 1.1), '13 × 1.1 = 14.3 → 四舍五入 14');
    assert.ok(
      st.atkItems.some((i) => i.label === '杀伐阵'),
      '面板要写清这几点攻击是谁加的',
    );
    assert.equal(effectiveStats(s, far).atk, 13, '半径外不该吃加成');
  });

  test('杀伐阵：有修士守阵时半径扩到 4，加成按守阵者的境界算', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    place2(s, 'A', 'cultivation-kill-formation', 5, 5);
    const mate = place2(s, 'A', 'militia', 8, 5); // 距离 3

    // 没人守阵：半径 2，够不到距离 3
    assert.equal(effectiveStats(s, mate).atk, 13, '没有修士时只有半径 2');

    // 贴一个 3 级修士：半径变 4，加成 1 + (3+1)/10 = 1.4
    const qi = place2(s, 'A', 'qi-cultivator', 5, 6);
    setCultivationExp(qi, expForRank(2));
    assert.equal(cultivationRank(qi), 3, '前置：这个修士应该是 3 级');
    assert.equal(
      effectiveStats(s, mate).atk,
      Math.round(13 * 1.4),
      '守阵修士的境界决定加成，不是人数',
    );
  });

  test('杀伐阵：两个重叠不叠乘，取最强的一条', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    place2(s, 'A', 'cultivation-kill-formation', 5, 5);
    place2(s, 'A', 'cultivation-kill-formation', 5, 6);
    const mate = place2(s, 'A', 'militia', 7, 5);

    assert.equal(
      effectiveStats(s, mate).atk,
      Math.round(13 * 1.1),
      '两个 +10% 仍然是 +10%——叠乘会让"多摆一座"变成乘法收益',
    );
  });

  test('批量寻路只复用减速来源，同兵不同落点、拆阵后的新局面都单独判距离', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const seal = place2(s, 'A', 'cultivation-seal-formation', 5, 5);
    const foe = place2(s, 'B', 'militia', 7, 5);
    const dismantled = { ...s, units: s.units.filter(u => u.id !== seal.id) };
    enterMemoScope();
    try {
      assert.equal(movePower(s, foe), 1);
      assert.equal(movePower(s, { ...foe, x: 9 }), 2);
      assert.equal(movePower(dismantled, foe), 2);
      assert.equal(movePower(s, foe), 1);
    } finally {
      exitMemoScope();
    }
    s.units = dismantled.units;
    assert.equal(movePower(s, foe), 2);
  });

  test('封印阵：半径 3 内移动力减半向下取整，只剩 1 格会被完全封住', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    place2(s, 'A', 'cultivation-seal-formation', 5, 5);
    const foe = place2(s, 'B', 'militia', 7, 5); // 距离 2：在半径 3 内
    const far = place2(s, 'B', 'militia', 9, 5); // 距离 4：半径外

    assert.equal(movePower(s, foe), 1, '移动力 2 → floor(1) = 1');
    assert.equal(movePower(s, far), 2, '半径外不受影响');

    // 移动力只有 1 的单位：floor(0.5) = 0，真的走不动。
    // 这条是"保底 1 必须排在光环之前"的直接证据——排错了会永远封不住。
    s.unitTypes.militia.move = 1;
    assert.equal(movePower(s, foe), 0, '1 → 0，封住');
    assert.equal(movePower(s, far), 1, '半径外仍然是 1');

    // 面板要给出同一笔账
    const items = effectiveStats(s, foe).moveItems;
    assert.ok(items.some((i) => i.label === '封印阵'), '面板要写清是封印阵压的');
  });

  test('阵师：三个时代的建造白名单递增，而且都要花灵石', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const b1 = s.unitTypes['cultivation-formation-master'];
    const b2 = s.unitTypes['cultivation-formation-master-2'];
    const b3 = s.unitTypes['cultivation-formation-master-3'];

    assert.deepEqual(b1.builds, ['cultivation-kill-formation'], '三代阵师只会杀伐阵');
    assert.ok(b2.builds?.includes('cultivation-seal-formation'), '四代才会封印阵');
    assert.ok(b3.builds?.includes('cultivation-seal-formation'), '五代同样会');

    for (const b of [b1, b2, b3]) {
      assert.ok((b.costRes?.[SPIRIT_STONE] ?? 0) > 0, `${b.name} 要花灵石`);
    }
  });

  // ── 完全封印 + 传送阵（2026-11-06 第二期）──────────────

  test('封印阵：守阵修士的境界越高，压得越狠；0 级等于没加成', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    place2(s, 'A', 'cultivation-seal-formation', 5, 5);
    const foe = place2(s, 'B', 'militia', 7, 5); // 距离 2，在半径 3 内

    assert.equal(movePower(s, foe), 1, '没人守阵：2 × 0.5 = 1');

    const qi = place2(s, 'A', 'qi-cultivator', 5, 6); // 相邻守阵
    assert.equal(cultivationRank(qi), 0);
    assert.equal(movePower(s, foe), 1, '0 级修士守着等于没加成（他就是个凡人）');

    setCultivationExp(qi, expForRank(0)); // 升到 1 级
    assert.equal(cultivationRank(qi), 1);
    assert.equal(movePower(s, foe), 0, '1 级修士守阵：1 − 1 = 0，封住');
  });

  test('封印阵：被压到 0 的单位不能攻击，也不能放技能', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    place2(s, 'A', 'cultivation-seal-formation', 5, 5);
    const foe = place2(s, 'B', 'militia', 7, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 5, 6);
    setCultivationExp(qi, expForRank(0));

    s.current = 'B';
    const atk = applyAction(s, { type: 'ATTACK', unitId: foe.id, targetId: qi.id });
    assert.equal(atk.ok, false, '被封印的单位不该能攻击');
    assert.ok(
      atk.ok ? '' : /封印/.test(atk.reason),
      `拒绝理由要说清是被封印：${atk.ok ? '' : atk.reason}`,
    );

    // 移动本来就走不了（移动力 0），这里只确认它不是"能走但没走"
    assert.equal(movePower(s, foe), 0);
  });

  test('传送阵：按矢量整体对调两侧的单位', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    const arr = place2(s, 'A', 'cultivation-teleport-formation', 5, 5);
    const mate = place2(s, 'A', 'militia', 6, 5); // 源侧
    const foe = place2(s, 'B', 'militia', 10, 5); // 落点侧（落点 9,5 的距离 1）

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: arr.id,
      skillId: 'teleport-swap',
      targetX: 9,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    /*
     * 2026-12-14 改写：原来是把三组坐标的字面量写死
     * （`[9,5]` / `[10,5]` / `[6,5]`）。
     *
     * 那是**摆位 + 落点的算术结果**，不是规则。想让测试里的单位站位挪一格
     * （或者改落点）就得跟着改这三个数组，而规则压根没变。
     *
     * 现在直接算矢量、验"谁该往哪挪多少"——这才是"按矢量整体对调"这句话。
     */
    const dx = 9 - arr.x;
    const dy = 5 - arr.y;
    const moved = (u: { x: number; y: number }, bx: number, by: number) =>
      u.x === bx + dx && u.y === by + dy;
    assert.ok(moved(at(arr.id), arr.x, arr.y), '阵自己跟着挪到落点');
    assert.ok(moved(at(mate.id), mate.x, mate.y), '源侧整体 +矢量');
    // 对侧是 −矢量，所以从它的原位置再走一遍 −(dx,dy)
    assert.ok(
      at(foe.id).x === foe.x - dx && at(foe.id).y === foe.y - dy,
      '落点侧整体 −矢量',
    );
    assert.equal(
      r.state.players.A.res![SPIRIT_STONE],
      100 - TELEPORT_COST,
      `扣 ${TELEPORT_COST} 灵石`,
    );
    // 传送一旦放出去就收不回来了：界面靠这个字段清空撤回栈
    assert.equal(r.irreversible, true, '成功的传送也要封死撤回');
    assert.ok(
      r.state.log.some((e) => e.text.includes(TELEPORT_RIFT_LOG)),
      '成败都该在战报里留一句「撼动了时空结构」',
    );
  });

  test('传送阵：失败也照扣灵石，而且这一回合不能再传', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    const arr = place2(s, 'A', 'cultivation-teleport-formation', 5, 5);

    // 落点出界 → 过载
    const bad = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: arr.id,
      skillId: 'teleport-swap',
      targetX: -1,
      targetY: 5,
    });
    assert.ok(bad.ok, '失败仍然算作一次施放（否则灵石白扣还不用付代价）');
    assert.equal(bad.state.players.A.res![SPIRIT_STONE], 90, '失败照扣灵石');
    assert.equal(bad.irreversible, true, '失败的传送同样撤不回来，否则惩罚等于不存在');
    assert.ok(
      bad.state.log.some((e) => e.text.includes(TELEPORT_RIFT_LOG)),
      '失败时战报也要留一句「撼动了时空结构」',
    );

    const again = applyAction(bad.state, {
      type: 'HERO_SKILL',
      unitId: arr.id,
      skillId: 'teleport-swap',
      targetX: 9,
      targetY: 5,
    });
    assert.equal(again.ok, false, '同一回合不能再传');
    assert.ok(
      again.ok ? '' : /已经放过技能/.test(again.reason),
      `拒绝理由要说清是本回合用过了：${again.ok ? '' : again.reason}`,
    );
  });

  test('传送阵：灵石不足根本没放成，不扣钱也不封撤回', () => {
    // "撤不回来"只对**真的放出去**的那一次成立。钱不够时技能被拒在门口，
    // 什么都没发生——这时候还把撤回栈清掉就是白白惩罚手滑。
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.players.A.res = { [SPIRIT_STONE]: TELEPORT_COST - 1 };
    const arr = place2(s, 'A', 'cultivation-teleport-formation', 5, 5);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: arr.id,
      skillId: 'teleport-swap',
      targetX: 9,
      targetY: 5,
    });
    assert.equal(r.ok, false, '灵石不够就该拒绝');
    assert.equal(s.players.A.res![SPIRIT_STONE], TELEPORT_COST - 1, '没放成就不该扣钱');
    assert.ok(
      !s.log.some((e) => e.text.includes(TELEPORT_RIFT_LOG)),
      '没放成不该留「撼动了时空结构」的痕',
    );
  });

  test('传送阵：2×2 大单位不参与；它挡在落点上就整体过载', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    s.unitTypes['test-big'] = {
      ...s.unitTypes.militia,
      id: 'test-big',
      name: '巨兵',
      footprint: 2,
    };
    const arr = place2(s, 'A', 'cultivation-teleport-formation', 5, 5);
    const big = place2(s, 'B', 'test-big', 9, 5); // 正压在落点上

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: arr.id,
      skillId: 'teleport-swap',
      targetX: 9,
      targetY: 5,
    });
    assert.ok(r.ok, '过载也是施放成功的一种结果');
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    /*
     * 2026-12-14：坐标字面量换成"和原位置比"。
     * 要守的是"**谁都没动**"，不是"阵恰好在 (5,5)"——
     * 上面挪一下摆位，这条就该继续绿。
     */
    const unmoved = (u: { x: number; y: number }, bx: number, by: number) =>
      u.x === bx && u.y === by;
    assert.ok(unmoved(at(arr.id), arr.x, arr.y), '过载时阵不该动');
    assert.ok(unmoved(at(big.id), big.x, big.y), '大单位原地不动（它不参与对调）');
  });

  // ── 守御阵（第三期）──────────────────────────────────
  //
  // 核心是"只转伤害、不转命中"：原目标不掉血，但反击、状态、击退全留在他身上。
  // 下面的用例按这个分界线一条条验，顺带把"阵靠修士的血硬撑"的三个数钉住。

  /** 摆一个最标准的场面：A 的守御阵护着 A 的兵，B 的兵贴脸打 */
  const guardScene = () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const mate = place2(s, 'A', 'militia', 6, 5);
    const foe = place2(s, 'B', 'militia', 6, 6);
    s.current = 'B';
    return { s, arr, mate, foe };
  };

  test('守御阵：伤害转到阵上，原目标不掉血也照常反击', () => {
    const { s, arr, mate, foe } = guardScene();
    const dmg = computeDamage(s, foe, mate);
    const before = { arr: arr.hp, mate: mate.hp, foe: foe.hp };

    const r = applyAction(s, { type: 'ATTACK', unitId: foe.id, targetId: mate.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    assert.equal(at(arr.id).hp, before.arr - dmg, '阵替友军吃了这一下');
    assert.equal(at(mate.id).hp, before.mate, '原目标一滴血没掉');
    assert.ok(at(foe.id).hp < before.foe, '原目标血没掉 → 照常反击（反击是保留的）');
    assert.ok(
      r.state.log.some((l) => l.text.includes('承受了')),
      '战报要写明"谁替谁承受"，否则两边都以为显示坏了',
    );
  });

  test('守御阵：连「焦土」砸过来的也能接——它已经不再是绕过一切的裸扣血', () => {
    // 2026-11-13 之前，焦土是 `near.hp -= blast`：守御阵接不住、也不算"挨打"。
    // 现在它走 hurtPhysical，和地雷、自爆同一条路，所以这条该绿。
    const s = fresh({ expansionIds: ['cultivation', 'scorched-earth'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const mate = place2(s, 'A', 'militia', 6, 5); // 紧挨着要倒下的那个，会被焦土波及
    const bomb = place2(s, 'B', 'militia', 7, 5);
    bomb.hp = 1; // 一碰就倒
    const killer = place2(s, 'A', 'archer', 7, 6);
    s.current = 'A';

    const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: bomb.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    assert.equal(at(mate.id).hp, mate.hp, '原目标一滴血没掉（这一下被阵接走了）');
    assert.ok(at(arr.id).hp < arr.hp, '阵替友军吃了焦土');
  });

  test('守御阵：友军建筑受击也转；半径外的友军不转', () => {
    const { s } = guardScene();
    s.units = [];
    const arr2 = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const building = place2(s, 'A', UNIT_IDS.KILL_FORMATION, 6, 5); // 也是建筑
    const far = place2(s, 'A', 'militia', 9, 5);                      // 距离 4，半径外
    const foe = place2(s, 'B', 'militia', 6, 6);
    const enemy2 = place2(s, 'B', 'militia', 9, 6);
    s.current = 'B';

    const d1 = computeDamage(s, foe, building);
    const r1 = applyAction(s, { type: 'ATTACK', unitId: foe.id, targetId: building.id });
    assert.ok(r1.ok, r1.ok ? '' : r1.reason);
    const at1 = (id: string) => r1.state.units.find((u) => u.id === id)!;
    assert.equal(at1(building.id).hp, s.unitTypes[UNIT_IDS.KILL_FORMATION].maxHp, '友军建筑也不掉血');
    assert.equal(at1(arr2.id).hp, arr2.hp - d1, '这一下由守御阵接走');

    const d2 = computeDamage(r1.state, enemy2, far);
    const r2 = applyAction(r1.state, { type: 'ATTACK', unitId: enemy2.id, targetId: far.id });
    assert.ok(r2.ok, r2.ok ? '' : r2.reason);
    assert.equal(
      r2.state.units.find((u) => u.id === far.id)!.hp,
      far.hp - d2,
      '半径外只能自己挨',
    );
  });

  test('守御阵：中毒/灼烧这类状态伤害不转，血仍从原目标身上掉', () => {
    const { s, arr, mate } = guardScene(); // s.current === 'B'
    const before = { arr: arr.hp, mate: mate.hp };
    const dmg = Math.ceil(maxHpOf(s, mate) * 0.06);

    // 走真实路径：结束 B 的回合 → A 的回合开始结算中毒。
    // 2026-11-13 起状态扣血也走 hurtUnit（internal），所以这条同时验两件事：
    // 掉的血对得上，而且守御阵不会替全军吃状态。
    mate.status = { poison: 1 };
    const r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;

    assert.equal(at(mate.id).hp, before.mate - dmg, '中毒扣的是中毒者自己的血');
    assert.equal(at(arr.id).hp, before.arr, '阵不该替全军吃状态');
  });

  test('守御阵：自己挨打就吸守阵修士的血，每回合额度=境界', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 5, 6); // 相邻守阵
    setCultivationExp(qi, expForRank(2));
    assert.equal(cultivationRank(qi), 3, '前置：3 级修士');
    const qiHp = qi.hp;

    // 挨 20 点：缺口 20，需要 ceil(20/3)=7 点修士血，但本回合额度只有 3
    abilityApi.hurt(s, arr, 20);
    assert.equal(qi.hp, qiHp - 3, '修士掉 3 点（额度）');
    assert.equal(arr.hp, 80 - 20 + 9, '阵回 3 × 3 = 9 点，补不满 → 持续磨损');
    assert.equal(arr.custom.guardDrainUsed, 3, '额度记在阵身上，随存档走');
    assert.ok(s.log.some((l) => l.text.includes('吸取')), '要写明是谁的血被抽了');

    // 同一回合再挨一下：额度已空，不再吸
    abilityApi.hurt(s, arr, 10);
    assert.equal(arr.hp, 69 - 10, '额度用光就只是一座普通建筑');
    assert.equal(qi.hp, qiHp - 3, '修士不再掉血');

    // 跨回合额度刷新
    s.turn += 1;
    abilityApi.hurt(s, arr, 10);
    assert.ok(qi.hp < qiHp - 3, '新一回合重新有额度');
  });

  test('守御阵：不会把修士吸死，0 级修士当不了血包', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 5, 6);
    assert.equal(cultivationRank(qi), 0);

    abilityApi.hurt(s, arr, 20);
    assert.equal(qi.hp, s.unitTypes['qi-cultivator'].maxHp, '0 级修士一滴血都不掉');
    assert.equal(arr.hp, 60, '没有血包，阵就是普通地挨打');

    setCultivationExp(qi, expForRank(2)); // 升到 3 级
    qi.hp = 2;
    abilityApi.hurt(s, arr, 20);
    assert.equal(qi.hp, 1, '只剩 2 血时最多抽 1 点，永远留 1');
    assert.equal(arr.hp, 60 - 20 + 3, '上一发剩 60，再挨 20 → 40，抽 1 点换 3 点');
  });

  test('守御阵：多座取最近且只问一次；阵倒下后不再转移', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const near = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5); // 距离 1
    const far = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 7, 5);  // 距离 1（同距，按 id 定）
    const mate = place2(s, 'A', 'militia', 6, 5);
    const foe = place2(s, 'B', 'militia', 6, 6);
    s.current = 'B';
    const dmg = computeDamage(s, foe, mate);

    const r = applyAction(s, { type: 'ATTACK', unitId: foe.id, targetId: mate.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    const taker = near.id < far.id ? near : far;
    const other = near.id < far.id ? far : near;
    assert.equal(at(taker.id).hp, taker.hp - dmg, '同距按 id 字典序，联机才不会算出两种结果');
    assert.equal(at(other.id).hp, other.hp, '只问一次：接替者不会再被转一次');
    assert.equal(at(mate.id).hp, mate.hp, '原目标照样不掉血');

    // 阵倒下：不能继续替人挡刀。直接走伤害出口，避开"同一攻击者本回合已打过"
    // 这种和本用例无关的干扰。
    at(taker.id).hp = 0;
    at(other.id).hp = 0;
    const beforeMate = at(mate.id).hp;
    abilityApi.hurt(r.state, at(mate.id), 7);
    assert.equal(at(mate.id).hp, beforeMate - 7, '两座阵都没了，伤害落回原目标');
    assert.equal(at(taker.id).hp, 0, '倒下的阵不会被拉起来当血包');
  });

  test('守御阵：剑气纵横这类扩展技能直伤也走同一个出口', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const mate = place2(s, 'A', 'militia', 6, 5);
    const sword = place2(s, 'B', 'sword-cultivator', 6, 4);
    s.current = 'B';
    const before = { arr: arr.hp, mate: mate.hp };

    // 从 (6,4) 往下挥：剑气扫过 (6,5) 的友军
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: sword.id,
      skillId: 'sword-sweep',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    assert.equal(at(mate.id).hp, before.mate, '剑气也不能绕过守御阵');
    assert.ok(at(arr.id).hp < before.arr, '这一道被阵接下了');
  });

  test('守御阵：敌方修士站旁边不算守阵，更不会被抽血', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', UNIT_IDS.GUARD_FORMATION, 5, 5);
    const enemyQi = place2(s, 'B', 'qi-cultivator', 5, 6);
    setCultivationExp(enemyQi, expForRank(2));
    assert.equal(cultivationRank(enemyQi), 3);
    const hp = enemyQi.hp;

    abilityApi.hurt(s, arr, 20);
    assert.equal(enemyQi.hp, hp, '敌人的血一滴都不能动');
    assert.equal(arr.hp, 60, '没自家修士守阵，就是普通地挨打');
  });

  test('守御阵：阵法与兵种都登记进包里，阵师白名单含守御阵', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const def = s.unitTypes[UNIT_IDS.GUARD_FORMATION];
    assert.ok(def, '兵种要在包里登记，否则根本造不出来');
    assert.equal(def.maxHp, 80);
    assert.equal(def.armor, 6);
    assert.equal(def.costRes?.[SPIRIT_STONE], 14);
    assert.ok(s.unitTypes[UNIT_IDS.FORMATION_MASTER_2].builds?.includes(UNIT_IDS.GUARD_FORMATION));
    assert.ok(s.unitTypes[UNIT_IDS.FORMATION_MASTER_3].builds?.includes(UNIT_IDS.GUARD_FORMATION));
    assert.ok(
      CULTIVATION_ABILITIES.some((a) => a.id === 'formation-guardian'),
      '能力要注册，否则 onDamaged 静默失效',
    );
    assert.ok(CULTIVATION_HOOKS.redirectDamage, '转移钩子要接进扩展');
  });

  test('传送阵：落点预览标出「谁会挪到哪」，落点是自己时为空', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    const arr = place2(s, 'A', 'cultivation-teleport-formation', 5, 5);
    place2(s, 'A', 'militia', 6, 5); // 源侧
    place2(s, 'B', 'militia', 10, 5); // 落点侧（落点 9,5）

    const previewer = skillDeclOf('teleport-swap')!.preview!;
    assert.ok(previewer, '传送阵要注册落点预览，否则瞄准时什么都看不到');
    const set = new Set(previewer!({ state: s, view: s, self: arr, target: { x: 9, y: 5 } }));
    // 矢量 (4,0)：阵和源侧单位 +4，落点侧单位 −4
    assert.ok(set.has(idx(s, 9, 5)), '阵自己的新位置');
    assert.ok(set.has(idx(s, 10, 5)), '源侧单位的新位置');
    assert.ok(set.has(idx(s, 6, 5)), '落点侧单位的新位置');

    const selfTarget = previewer!({ state: s, self: arr, target: { x: 5, y: 5 } });
    assert.equal(selfTarget.length, 0, '落在自己身上等于没传，不给预览');
  });

  // ── 炼器（2026-11-08）──────────────────────────────

  test('炼器：白名单 + campOnly + 产地条件，一条链判完', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    s.players.A.res = { [SPIRIT_STONE]: 200 };
    s.players.A.gold = 900;

    // 铺一块平地，只在 (5,5) 留一格森林
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    s.tiles[5 * s.w + 5] = { terrain: 'forest', cityId: null };

    const forge = place2(s, 'A', 'cultivation-forge-1', 5, 4); // 挨着森林
    const bare = place2(s, 'A', 'cultivation-forge-1', 8, 8); // 什么都不挨着
    const city = citiesOf(s, 'A')[0]!;
    city.era = 4;

    const v = (src: any, id: string) => produceAt(s, src, s.unitTypes[id]);

    // 白名单：炉子不造普通兵
    assert.equal(v({ kind: 'camp', camp: bare }, 'militia').ok, false, '炼器炉不该造民兵');
    // 产地：同一座炉子，有森林能出、没有就出不了
    assert.equal(v({ kind: 'camp', camp: forge }, 'cultivation-artifact-wood').ok, true, '挨着森林该能出青木剑');
    const noForest = v({ kind: 'camp', camp: bare }, 'cultivation-artifact-wood');
    assert.equal(noForest.ok, false, '没有森林出不了青木剑');
    assert.ok(noForest.ok ? '' : /森林/.test(noForest.reason), '理由要写清缺森林');
    // 城市不产法器（campOnly）
    const fromCity = v({ kind: 'city', city }, 'cultivation-artifact-wood');
    assert.equal(fromCity.ok, false, '城市产线不供法器');
    assert.ok(fromCity.ok ? '' : /产兵建筑/.test(fromCity.reason), '理由要说明只能由产兵建筑造');
    // 白名单按时代递增：一代炉子没有寒水镜
    assert.equal(v({ kind: 'camp', camp: forge }, 'cultivation-artifact-water').ok, false, '一代炉不认三代法器');
  });

  // ── 灵泉（2026-11-08）──────────────────────────────
  //
  // 加它的直接原因是"地图不一定生成水"：寒水镜原本只认水面/浅滩，
  // 一张没有河湖的图上这条产品线整条作废。灵泉既是备用产地，也是一座支援建筑。

  test('灵泉：四代建筑，只有管事会盖', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const spring = s.unitTypes['cultivation-spirit-spring'];
    assert.ok(spring, '灵泉应该在对局兵种表里');
    assert.equal(spring.era, 4, '灵泉是四代建筑');
    assert.equal(spring.category, 'building', '它是建筑，不是兵');

    const builds = (id: string) => s.unitTypes[id].builds ?? [];
    assert.ok(!builds('cultivation-servant').includes('cultivation-spirit-spring'), '仆役不会开泉');
    assert.ok(!builds('cultivation-deacon').includes('cultivation-spirit-spring'), '执事也不会');
    assert.ok(builds('cultivation-steward').includes('cultivation-spirit-spring'), '管事会开泉');

    // 真盖一次：管事投 24 点、灵泉要 30 点 → 当回合只是工地
    const t = fresh({ expansionIds: ['cultivation'], godMode: true });
    t.units = [];
    t.current = 'A';
    t.players.A.gold = 900;
    t.players.A.res = { [SPIRIT_STONE]: 100 };
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) t.tiles[y * t.w + x] = { terrain: 'plain', cityId: null };
    }
    const steward = place2(t, 'A', 'cultivation-steward', 5, 5);
    const built = applyAction(t, {
      type: 'BUILD',
      unitId: steward.id,
      unitType: 'cultivation-spirit-spring',
      x: 6,
      y: 5,
    });
    assert.ok(built.ok, built.ok ? '' : built.reason);
    const site = built.state.units.find((u) => u.type === 'cultivation-spirit-spring');
    assert.ok(site, '应该落下一个工地');
    assert.ok(
      (site!.buildDone ?? 0) < (site!.buildNeed ?? 0),
      '管事一次投 24 点、灵泉要 30 点，当回合立不起来',
    );
  });

  test('寒水镜：没有水的地图上，灵泉旁边一样炼得出来', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    s.players.A.res = { [SPIRIT_STONE]: 200 };
    s.players.A.gold = 900;
    // 铺一块干地：整片平原，没有水
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    const forge = place2(s, 'A', 'cultivation-forge-2', 5, 5);
    const v = (camp: any) => produceAt(s, { kind: 'camp', camp }, s.unitTypes['cultivation-artifact-water']);

    const dry = v(forge);
    assert.equal(dry.ok, false, '四邻没水也没灵泉时炼不出寒水镜');
    assert.ok(
      dry.ok ? '' : dry.reason.includes('灵泉'),
      `拒绝理由要写明有另一条路：${dry.ok ? '' : dry.reason}`,
    );

    place2(s, 'A', 'cultivation-spirit-spring', 6, 5);
    assert.equal(v(forge).ok, true, '灵泉就挨着炉子，应该能炼');
  });

  test('泉涌：四邻友军各回 10%，按实际回血量收灵石，每回合一次', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const spring = place2(s, 'A', 'cultivation-spirit-spring', 5, 5);
    const left = place2(s, 'A', 'qi-cultivator', 4, 5);
    const down = place2(s, 'A', 'qi-cultivator', 5, 6);
    const foe = place2(s, 'B', 'qi-cultivator', 6, 5); // 敌人的伤员：不该被治
    const far = place2(s, 'A', 'qi-cultivator', 7, 5); // 四邻之外
    for (const u of [left, down, foe, far]) u.hp = 5;
    s.players.A.res = { [SPIRIT_STONE]: 100 };

    const maxHp = maxHpOf(s, left);
    const heal = Math.max(1, Math.round(maxHp * 0.1));
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: spring.id, skillId: 'spring-surge' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;

    assert.equal(at(left.id).hp, 5 + heal, `回 ${heal} 点（${maxHp} 上限的 10%）`);
    assert.equal(at(down.id).hp, 5 + heal, '第二个相邻友军同样回');
    assert.equal(at(foe.id).hp, 5, '泉水不替敌人疗伤');
    assert.equal(at(far.id).hp, 5, '四邻之外不治（不含两格外）');

    // 总回血量 = 2 × heal；每 5 点 1 块，至少 1 块
    const cost = Math.max(1, Math.ceil((heal * 2) / SPRING_HP_PER_STONE));
    assert.equal(r.state.players.A.res![SPIRIT_STONE], 100 - cost, `应该扣 ${cost} 块灵石`);

    // 没有冷却，但 multiCast: false → 同一回合一放完就灰
    const again = applyAction(r.state, { type: 'HERO_SKILL', unitId: spring.id, skillId: 'spring-surge' });
    assert.equal(again.ok, false, '一回合只能泉涌一次');
  });

  test('泉涌：灵石不够时每个单位只回 1 点，最低价照扣', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const spring = place2(s, 'A', 'cultivation-spirit-spring', 5, 5);
    const mud = [
      place2(s, 'A', 'body-cultivator', 4, 5),
      place2(s, 'A', 'body-cultivator', 5, 6),
      place2(s, 'A', 'body-cultivator', 6, 5),
    ];
    for (const u of mud) u.hp = 5;
    // 三个体修（30 血）各回 3 点 = 9 点 → 满额要 2 块；只给 1 块
    s.players.A.res = { [SPIRIT_STONE]: 1 };

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: spring.id, skillId: 'spring-surge' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;
    /*
     * 2026-12-14 改写：原来写死 `hp === 6`（5 + 1 点）。
     * 那个 1 是 `SPRING_FLOOR_HEAL`，调它就会红。
     * 现在断言"回的是**保底**那么多，而不是满额的 10%"——这才是降级的语义。
     */
    for (const u of mud) {
      assert.equal(
        at(u.id).hp,
        5 + SPRING_FLOOR_HEAL,
        `降级后每人只回保底 ${SPRING_FLOOR_HEAL} 点`,
      );
      assert.ok(
        at(u.id).hp - 5 < Math.ceil(s.unitTypes['body-cultivator'].maxHp * SPRING_HEAL_RATIO),
        '降级回血必须少于满额（10%），否则"灵石不足会打折扣"没生效',
      );
    }
    assert.equal(r.state.players.A.res![SPIRIT_STONE], 0, '最低价 1 块照扣，不能白刷');
    assert.ok(
      r.state.log.some((l) => l.text.includes('灵石不足')),
      '战报要说清这次是降级',
    );
  });

  test('泉涌：没灵石 / 旁边没伤员时都放不出来', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const spring = place2(s, 'A', 'cultivation-spirit-spring', 5, 5);
    const whole = place2(s, 'A', 'qi-cultivator', 4, 5); // 满血
    const skillOf = () => activeSkillsOf(s, spring).find((k) => k.def.id === 'spring-surge')!;

    s.players.A.res = { [SPIRIT_STONE]: 0 };
    assert.equal(skillOf().ready, false, '一块灵石都没有时按钮该是灰的');
    assert.ok(skillOf().notReadyReason?.includes('灵石'), '理由要说"灵石不足"');

    s.players.A.res = { [SPIRIT_STONE]: 10 };
    assert.equal(skillOf().ready, false, '四邻只有满血友军时也不该亮');
    assert.ok(
      /救治|伤员/.test(skillOf().notReadyReason ?? ''),
      `理由要说清没人可治：${skillOf().notReadyReason}`,
    );

    whole.hp = 1;
    assert.equal(skillOf().ready, true, '有人受伤就该亮');
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: spring.id, skillId: 'spring-surge' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.ok(
      (r.state.units.find((u) => u.id === whole.id)!.hp) <= maxHpOf(s, whole),
      '回血不会超过上限',
    );
  });

  // ── 法器：器灵 / 温养 / 剑气环 / 产地（2026-11-08）──────

  test('法器：每件都带 artifact 标记与两条公共能力', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const arts = Object.values(s.unitTypes).filter((d) => hasAbility(d, 'artifact'));
    assert.equal(arts.length, 4, '应该正好四件法器');
    for (const d of arts) {
      assert.equal(d.campOnly, true, `${d.name} 只能由产兵建筑造`);
      assert.ok(d.abilities?.includes('artifact-spirit'), `${d.name} 缺「器灵」`);
      assert.ok(d.abilities?.includes('warm-nourish'), `${d.name} 缺「温养」`);
    }
  });

  // ── R3 物品层 · F 步（2026-12-20）：藏书物品 + 法器收放进识海 ──────────

  test('法器：贴着修士可以拾取进识海（sea 槽），放出来又变回单位', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 6);
    /* 同一个「脚下物品」清单里能看到这件法器 */
    assert.ok(
      groundItemsAt(s, qi, distBetweenUnits).some((g) => g.kind === 'unit' && g.unitId === sword.id),
      '贴着修士的法器出现在地上物品清单里',
    );
    const pick = applyAction(s, { type: 'UNIT_ACTION', unitId: qi.id, actionId: `unit-pickup:${sword.id}` });
    assert.ok(pick.ok, pick.ok ? '' : pick.reason);
    const q1 = pick.state.units.find((u) => u.id === qi.id)!;
    assert.equal(pick.state.units.some((u) => u.id === sword.id), false, '收进去：场上那个单位没了');
    const inst = (q1.items ?? []).find((it) => it.id === 'artifact-wood');
    assert.ok(inst && inst.slot === 'sea', '青木剑以物品形式住进识海（sea 槽）');

    /* 放出来：旁边多出那个单位、背包里没了 */
    const rel = applyAction(pick.state, { type: 'UNIT_ACTION', unitId: qi.id, actionId: `release:${inst!.uid}` });
    assert.ok(rel.ok, rel.ok ? '' : rel.reason);
    assert.equal(itemsOf(rel.state.units.find((u) => u.id === qi.id)!).length, 0, '背包里少了这件');
    const back = rel.state.units.find((u) => u.type === 'cultivation-artifact-wood');
    assert.ok(back, '放出来：场上又有青木剑了');
    assert.ok(Math.abs(back!.x - qi.x) + Math.abs(back!.y - qi.y) <= 1, '放出来的单位贴着修士');
  });

  test('藏书是物品：修士研发出的书进自己的背包（book 槽）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    s.players.A.res = { [SPIRIT_STONE]: 500 };
    const sect = place2(s, 'A', 'cultivation-sect', 4, 4);
    const qi = place2(s, 'A', 'qi-cultivator', 4, 6); // 贴着宗门大殿外圈
    setCultivationExp(qi, expForRank(3));
    const r = applyAction(s, { type: 'UNIT_ACTION', unitId: qi.id, actionId: 'research:palm-thunder' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const qiNow = r.state.units.find((u) => u.id === qi.id)!;
    assert.ok(itemsOf(qiNow).some((it) => it.id === 'book:palm-thunder' && it.slot === 'book'), '书进了研发它的修士背包');
    assert.ok(sect, '宗门大殿还在');
  });

  test('藏经阁收书/静心阁销毁/藏经阁放下书：书在建筑旁边按规则走', () => {
    const scene = () => {
      const s = fresh({ expansionIds: ['cultivation'], godMode: true });
      s.units = [];
      s.current = 'A';
      for (let y = 3; y <= 9; y++) for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
      s.players.A.res = { [SPIRIT_STONE]: 500 };
      return s;
    };
    // ① 修士把书放（丢）在藏经阁旁边 → 收进藏经阁背包
    {
      const s = scene();
      const qi = place2(s, 'A', 'qi-cultivator', 4, 6);
      setCultivationExp(qi, expForRank(3));
      const lib = place2(s, 'A', 'cultivation-scripture-pavilion', 5, 6);
      addItem(s, qi, 'book:palm-thunder', { slot: 'book' });
      const inst = itemsOf(qi).find((it) => it.id === 'book:palm-thunder')!;
      const r = applyAction(s, { type: 'UNIT_ACTION', unitId: qi.id, actionId: `drop:${inst.uid}` });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      const libNow = r.state.units.find((u) => u.id === lib.id)!;
      assert.ok(itemsOf(libNow).some((it) => it.id === 'book:palm-thunder'), '书被旁边的藏经阁收走');
      assert.ok(!(r.state.drops ?? []).some((d) => d.fromType === 'item:book:palm-thunder'), '地上不留');
    }
    // ② 修士把书丢在静心阁旁边 → 直接销毁、不写战报
    {
      const s = scene();
      const qi = place2(s, 'A', 'qi-cultivator', 4, 6);
      setCultivationExp(qi, expForRank(3));
      place2(s, 'A', 'cultivation-silent-pavilion', 5, 6);
      addItem(s, qi, 'book:palm-thunder', { slot: 'book' });
      const inst = itemsOf(qi).find((it) => it.id === 'book:palm-thunder')!;
      const before = s.log.length;
      const r = applyAction(s, { type: 'UNIT_ACTION', unitId: qi.id, actionId: `drop:${inst.uid}` });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      assert.ok(!(r.state.drops ?? []).some((d) => d.fromType === 'item:book:palm-thunder'), '静心阁旁的书被销毁');
      assert.equal(r.state.log.length, before, '销毁不写战报');
    }
    // ③ 藏经阁「放下」书 → 附近修士背包有空位的接走（不会自己收自己）
    {
      const s = scene();
      const qi = place2(s, 'A', 'qi-cultivator', 4, 6);
      setCultivationExp(qi, expForRank(3));
      const lib = place2(s, 'A', 'cultivation-scripture-pavilion', 5, 6);
      addItem(s, lib, 'book:palm-thunder', { slot: 'book' });
      const inst = itemsOf(lib).find((it) => it.id === 'book:palm-thunder')!;
      const r = applyAction(s, { type: 'UNIT_ACTION', unitId: lib.id, actionId: `drop:${inst.uid}` });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      const qiNow = r.state.units.find((u) => u.id === qi.id)!;
      assert.ok(itemsOf(qiNow).some((it) => it.id === 'book:palm-thunder'), '旁边的修士背包有空位就接走');
      const libNow = r.state.units.find((u) => u.id === lib.id)!;
      assert.ok(!itemsOf(libNow).some((it) => it.id === 'book:palm-thunder'), '藏经阁自己不再收回来');
    }
  });

  test('学法术：背包里带着书就能学；没书就学不了', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    s.players.A.res = { [SPIRIT_STONE]: 500 };
    place2(s, 'A', 'cultivation-sect', 4, 4);
    const qi = place2(s, 'A', 'qi-cultivator', 4, 6);
    setCultivationExp(qi, expForRank(3));
    const r = applyAction(s, { type: 'UNIT_ACTION', unitId: qi.id, actionId: 'research:palm-thunder' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const learn = applyAction(r.state, { type: 'UNIT_ACTION', unitId: qi.id, actionId: 'learn:palm-thunder' });
    assert.ok(learn.ok, learn.ok ? '' : learn.reason);
    assert.equal(knownSpells(learn.state.units.find((u) => u.id === qi.id)!).length, 1, '学会了');

    // 另一名修士没书 → 学不了
    const qi2 = place2(learn.state, 'A', 'qi-cultivator', 6, 6);
    setCultivationExp(qi2, expForRank(3));
    const learn2 = applyAction(learn.state, { type: 'UNIT_ACTION', unitId: qi2.id, actionId: 'learn:palm-thunder' });
    assert.equal(learn2.ok, false, '够不着的书学不了');
  });

  test('器灵：出了修士神识移动力减半，修士死了也不算', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    // 青木剑 4 移；场上没有修士 → 减半
    assert.equal(movePower(s, sword), 2, '没有修士看着，飞剑只能拖着走');

    const qi = place2(s, 'A', 'qi-cultivator', 6, 5);
    assert.equal(movePower(s, sword), 4, '修士在神识内 → 全额');

    // 走远到神识之外
    qi.x = s.w - 1;
    qi.y = s.h - 1;
    assert.equal(movePower(s, sword), 2, '出了神识又掉回减半');

    // 死在旁边：死人不看路
    qi.x = 6;
    qi.y = 5;
    qi.hp = 0;
    assert.equal(movePower(s, sword), 2, '死掉的修士不再护持');
  });

  test('器灵：神识内加甲，取范围内护甲最高的修士的一半', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    const base = s.unitTypes['cultivation-artifact-wood'].armor;
    assert.equal(effectiveStats(s, sword).armor, base, '没修士就只有本体的甲');

    const qi = place2(s, 'A', 'qi-cultivator', 6, 5);
    const qiArmor = effectiveStats(s, qi).armor;
    assert.equal(
      effectiveStats(s, sword).armor,
      base + Math.floor(qiArmor / 2),
      '神识内加半个修士甲',
    );

    // 再来一个甲更高的体修：**取最高**，不是相加
    const body = place2(s, 'A', 'body-cultivator', 5, 6);
    addExp(body, s, expForRank(4)); // rank 5
    const bodyArmor = effectiveStats(s, body).armor;
    assert.ok(bodyArmor > qiArmor, `体修的甲(${bodyArmor})该高于炼气士(${qiArmor})`);
    assert.equal(
      effectiveStats(s, sword).armor,
      base + Math.floor(bodyArmor / 2),
      '两个修士只按最高的那位算，不叠乘',
    );

    // 敌方修士不管用
    const foe = place2(s, 'B', 'qi-cultivator', 4, 5);
    assert.ok(foe);
  });

  test('器灵：敌方修士不给加持', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    place2(s, 'B', 'qi-cultivator', 6, 5);
    const base = s.unitTypes['cultivation-artifact-wood'].armor;
    assert.equal(effectiveStats(s, sword).armor, base, '敌人的神识不会替你御剑');
    assert.equal(movePower(s, sword), 2, '也不会让你的飞剑走得快');
  });

  test('温养：半径内己方修士才回血，按最高境界算', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    assert.equal(warmNourishHeal(s, sword), 0, '没修士就没得养');

    const qi = place2(s, 'A', 'qi-cultivator', 6, 5);
    assert.equal(warmNourishHeal(s, sword), 1, '0 级修士回 1 点');

    addExp(qi, s, expForRank(4)); // rank 5
    assert.equal(warmNourishHeal(s, sword), 3, '5 级修士回 1 + ⌊5/2⌋ = 3 点');

    // 出了温养半径（2 格）就断粮——注意它和"神识"是两个半径
    qi.x = 5 + (WARM_NOURISH_RADIUS + 1);
    assert.equal(warmNourishHeal(s, sword), 0, '离远了就不养了');
  });

  test('温养：回合开始真的回血，敌方修士不算', () => {
    let s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 6, 5);
    addExp(qi, s, expForRank(4)); // rank 5 → 每回合 3 点
    place2(s, 'B', 'militia', 1, 1); // 留个对手，免得结束回合直接判胜
    sword.hp = 10;

    let r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    r = applyAction(r.state, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const back = r.state.units.find((u) => u.id === sword.id);
    assert.ok(back, '青木剑还该在场上');
    assert.equal(back!.hp, 13, '一个完整回合后该被养回 3 点');

    // 敌方修士不该养
    const s2 = fresh({ expansionIds: ['cultivation'], godMode: true });
    s2.units = [];
    s2.current = 'A';
    const mine = place2(s2, 'A', 'cultivation-artifact-wood', 5, 5);
    place2(s2, 'B', 'qi-cultivator', 6, 5);
    assert.equal(warmNourishHeal(s2, mine), 0, '别人的修士不会替你养剑');
  });

  test('剑气环：半径 2 内友军攻击 +15%', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    const mate = place2(s, 'A', 'spearman', 6, 5);

    // 先量基准：把剑挪到半径**之外**（距离按"剑到兵的格数"算，不是从原位置算）
    sword.x = mate.x + SWORD_QI_RADIUS + 1;
    const plain = effectiveStats(s, mate).atk;
    assert.equal(plain, s.unitTypes['spearman'].atk, '出了半径就只剩本体攻击');

    // 挪回半径内
    sword.x = mate.x - 1;
    const buffed = effectiveStats(s, mate).atk;
    assert.equal(
      buffed,
      Math.round(plain * (1 + SWORD_QI_ATK_PCT)),
      `半径内该 +${Math.round(SWORD_QI_ATK_PCT * 100)}%`,
    );
    assert.ok(buffed > plain, '加成果然生效了');
  });

  // ── 后三件法器：护甲光环 / 迟缓 / 熔甲 / 真元光环（2026-11-08）──

  test('法器：四件都真的飞在空中层（id 是 fly-over，名字叫「飞行」）', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const arts = Object.values(s.unitTypes).filter((d) => hasAbility(d, 'artifact'));
    assert.equal(arts.length, 4, '应该正好四件法器');
    for (const d of arts) {
      // 2026-11-08：法器的"飞"从「掠空」（只掠水）换成「飞行」（空中层）。
      // 名字和 id 是反的：fly-over 叫飞行，fly 叫掠空——见 abilities.ts 顶部注释。
      assert.ok(d.abilities?.includes('fly-over'), `${d.name} 应该是真飞行（fly-over）`);
      assert.ok(!d.abilities?.includes('fly'), `${d.name} 不该再挂掠空`);
      assert.equal(airLayer(d), true, `${d.name} 要在空中层`);
    }
  });

  test('磐石：半径 2 内友军护甲按比例加成，不足 1 点按 1 点', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const seal = place2(s, 'A', 'cultivation-artifact-stone', 5, 5);
    const mate = place2(s, 'A', 'spearman', 6, 5);

    // 先把印挪到半径外量基准
    seal.x = mate.x + 3;
    const plain = effectiveStats(s, mate).armor;
    assert.ok(plain > 0);

    seal.x = mate.x - 1;
    const buffed = effectiveStats(s, mate).armor;
    // 长枪兵 3 甲，10% 取整是 0，但规则层有 +1 保底
    assert.equal(buffed, plain + Math.max(1, Math.round(plain * 0.1)), '护甲光环要带 +1 保底');
    assert.ok(buffed > plain, '加成果然生效');
  });

  test('迟缓：移动力减半，至少留 1 格', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const u = place2(s, 'A', 'spearman', 5, 5);
    assert.equal(movePower(s, u), 2, '长枪兵 2 移');
    u.status = { chill: 2 };
    assert.equal(movePower(s, u), 1, '2 移减半 = 1');
    // 剩 1 移的单位再减半仍然是 1：这是"追不上"，不是定身
    const seal = place2(s, 'A', 'cultivation-artifact-stone', 8, 8);
    seal.status = { chill: 2 };
    assert.equal(movePower(s, seal), 1, '2 移的玄石印被冻慢后仍是 1，不会归零');
  });

  test('熔甲：护甲减半，按当前护甲算', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const seal = place2(s, 'A', 'cultivation-artifact-stone', 5, 5);
    const before = effectiveStats(s, seal).armor;
    seal.status = { sunder: 2 };
    assert.equal(effectiveStats(s, seal).armor, Math.floor(before / 2), '熔甲把护甲打成一半');
  });

  test('寒水镜：主目标和被波及的都吃迟缓，射程外的没事', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    const mirror = place2(s, 'A', 'cultivation-artifact-water', 4, 5);
    const main = place2(s, 'B', 'militia', 8, 5);
    const near = place2(s, 'B', 'militia', 8, 6);
    const far = place2(s, 'B', 'militia', 8, 9);
    main.hp = near.hp = far.hp = 500;

    const r = applyAction(s, { type: 'ATTACK', unitId: mirror.id, targetId: main.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id);
    assert.equal(at(main.id)?.status?.chill, 2, '主目标要迟缓');
    assert.equal(at(near.id)?.status?.chill, 2, '溅射波及的也要迟缓');
    assert.equal(at(far.id)?.status?.chill, undefined, '射程外不该被冻');
    assert.ok((at(near.id)?.hp ?? 0) < 500, '波及的要掉血');
  });

  test('赤炎珠：溅射挂熔甲；真元光环让修士真元 +10%（保底 +1）', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    const bead = place2(s, 'A', 'cultivation-artifact-fire', 4, 5);
    const main = place2(s, 'B', 'militia', 7, 5);
    const near = place2(s, 'B', 'militia', 7, 6);
    main.hp = near.hp = 500;

    const r = applyAction(s, { type: 'ATTACK', unitId: bead.id, targetId: main.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id);
    assert.equal(at(main.id)?.status?.sunder, 2, '主目标要熔甲');
    assert.equal(at(near.id)?.status?.sunder, 2, '波及的也要熔甲');

    // 真元光环：裸值 → 含光环
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(qi, s, expForRank(2)); // rank 3
    const base = trueDamageOf(qi, s.unitTypes[qi.type]);
    const withAura = trueDamageWithMods(base, 0.1);
    assert.equal(withAura, base + Math.max(1, Math.round(base * 0.1)), '真元光环带 +1 保底');
    assert.ok(withAura > base);
  });

  test('飞行：法器悬在空中层——能跨水、能停在水上、地面近战够不着', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    // 铺一条竖着的水带在 x=6，其余平地
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) {
        s.tiles[y * s.w + x] = { terrain: x === 6 ? 'water' : 'plain', cityId: null };
      }
    }
    const sword = place2(s, 'A', 'cultivation-artifact-wood', 5, 5);
    const reach = reachableTiles(s, sword);
    // 没有修士在旁边 → 器灵减半，移 4 只剩 2 格。
    // 直线跨水到 (7,5) 正好 2 步；绕陆地走要 4 步，所以这一条就能证明它会飞。
    assert.equal(movePower(s, sword), 2, '器灵减半后是 2 格');
    assert.ok(reach.has(idx(s, 7, 5)), '飞剑应该能飞到水对岸');
    // `fly` 是"掠水"，水上**可以停**（见 rules.tileStandsOk 的注释）。
    assert.ok(reach.has(idx(s, 6, 5)), '悬在空中层，水面照样能停');

    // 空中层的两个连带效果：地形一概不挡、地面射程 1 够不着相邻格上空
    const mountain = s.tiles[idx(s, 8, 5)];
    (mountain as { terrain: string }).terrain = 'mountain';
    assert.equal(canStandAt(s, 8, 5, 'cultivation-artifact-wood'), true, '高山也能停');
    const grunt = place2(s, 'B', 'militia', 4, 5); // 和飞剑相邻（真实距离 1）
    assert.equal(distBetweenUnits(s, grunt, sword), 1, '前提：真的是隔壁那格');
    assert.equal(strikeDistance(s, grunt, sword), 2, '打空中的目标要按 +1 距离算');
    assert.equal(canStrike(s, grunt, sword), false, '射程 1 的地面兵够不着相邻格的飞剑');
  });

  test('青木剑产地：相邻森林 或 2 块己方灵田', () => {
    const mk = () => {
      const s = fresh({ expansionIds: ['cultivation'], godMode: true });
      s.units = [];
      s.current = 'A';
      s.players.A.res = { [SPIRIT_STONE]: 300 };
      // 把炉子附近摊平，免得默认地形里正好有林子
      for (let y = 3; y <= 7; y++) {
        for (let x = 3; x <= 7; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
      }
      return s;
    };
    const v = (s: GameState, forge: { id: string }) =>
      produceAt(s, { kind: 'camp', camp: s.units.find((u) => u.id === forge.id)! }, s.unitTypes['cultivation-artifact-wood']);

    // 1) 空地：两个条件都不满足
    {
      const s = mk();
      const forge = place2(s, 'A', 'cultivation-forge-1', 5, 5);
      const r = v(s, forge);
      assert.equal(r.ok, false, '什么都没有就不该造得出来');
      assert.ok(r.ok ? '' : /森林/.test(r.reason), '理由里要提森林');
    }
    // 2) 挨着森林：满足
    {
      const s = mk();
      s.tiles[4 * s.w + 5] = { terrain: 'forest', cityId: null };
      const forge = place2(s, 'A', 'cultivation-forge-1', 5, 5);
      assert.equal(v(s, forge).ok, true, '挨着森林就该能造');
    }
    // 3) 只有一块灵田：不够
    {
      const s = mk();
      place2(s, 'A', 'cultivation-spirit-field', 4, 5);
      const forge = place2(s, 'A', 'cultivation-forge-1', 5, 5);
      assert.equal(v(s, forge).ok, false, '一块灵田不够');
    }
    // 4) 两块灵田：够
    {
      const s = mk();
      place2(s, 'A', 'cultivation-spirit-field', 4, 5);
      place2(s, 'A', 'cultivation-spirit-field', 6, 5);
      const forge = place2(s, 'A', 'cultivation-forge-1', 5, 5);
      assert.equal(v(s, forge).ok, true, '两块灵田也够');
    }
    // 5) 一块是自己的、一块是敌人的：敌田不算
    {
      const s = mk();
      place2(s, 'A', 'cultivation-spirit-field', 4, 5);
      place2(s, 'B', 'cultivation-spirit-field', 6, 5);
      const forge = place2(s, 'A', 'cultivation-forge-1', 5, 5);
      assert.equal(v(s, forge).ok, false, '敌方灵田不该给你的炉子供灵');
    }
  });

  test('法器只认点名要造它的产兵建筑：军营连灰都不该列', () => {
    // 军营的白名单是空的（= 不设限），所以它能认一整张兵种表。
    // 但"不设限"不该盖过 campOnly：法器只能出自炼器炉，
    // 否则军营里会平白多出一排灰色的"还造不出来"。
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const camp = place2(s, 'A', 'camp', 5, 5);
    const r = produceAt(s, { kind: 'camp', camp }, s.unitTypes['cultivation-artifact-wood']);
    assert.equal(r.ok, false, '军营不该认法器');
    assert.ok(r.ok ? '' : /产不了/.test(r.reason), `理由要说清是产不了：${r.ok ? '' : r.reason}`);

    // 反过来：炉子的白名单点了名，它就认
    const forge = place2(s, 'A', 'cultivation-forge-1', 8, 8);
    assert.equal(
      produceAt(s, { kind: 'camp', camp: forge }, s.unitTypes['cultivation-artifact-wood']).ok,
      false,
      '炉子挨不到森林时仍然造不出（条件不满足）',
    );
  });

  test('炼器：真能从林中炉造出青木剑，空地炉被规则层拒', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    s.players.A.res = { [SPIRIT_STONE]: 200 };
    s.players.A.gold = 900;
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    s.tiles[5 * s.w + 5] = { terrain: 'forest', cityId: null };
    const forge = place2(s, 'A', 'cultivation-forge-1', 5, 4);
    const bare = place2(s, 'A', 'cultivation-forge-1', 8, 8);

    const ok = applyAction(s, {
      type: 'RECRUIT',
      unitId: forge.id,
      unitType: 'cultivation-artifact-wood',
    });
    assert.ok(ok.ok, ok.ok ? '' : `林中炉该能造青木剑：${ok.reason}`);
    assert.ok(
      ok.state.units.some((u) => u.type === 'cultivation-artifact-wood'),
      '棋盘上应该多一柄青木剑',
    );

    const denied = applyAction(s, {
      type: 'RECRUIT',
      unitId: bare.id,
      unitType: 'cultivation-artifact-wood',
    });
    assert.equal(denied.ok, false, '空地炉造不出青木剑');
    assert.ok(denied.ok ? '' : /森林/.test(denied.reason), `理由要写清缺森林：${denied.ok ? '' : denied.reason}`);
  });

  // ── 灵气滋养 ──────────────────────────────────────────

  const nextTurn = (s: GameState) => {
    const r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, `END_TURN 失败: ${r.reason}`);
    return r.state;
  };
  const unitOf = (s: GameState, type: string, owner: string) =>
    s.units.find((u) => u.type === type && u.owner === owner)!;

  /*
   * 纯查询：不走回合，直接测 spiritAuraBonusOf，最稳。
   *
   * 2026-12-14 改写：原来说 `=== 1` / `=== 2`——把 `SPIRIT_AURA_EXP` 的
   * 具体值抄进了断言，调这个常量（正常的平衡操作）就会红。
   * 现在断言的是"**一块给一份、两块给两份**"这个叠加规则，数值问常量。
   */
  test('灵气滋养：半径内每块灵田给一份，可叠加', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    const mon = place2(s, 'A', 'qi-cultivator', 5, 6);
    const one = spiritAuraBonusOf(s, mon);
    assert.equal(one, SPIRIT_AURA_EXP, '一块灵田给一份 SPIRIT_AURA_EXP');

    place2(s, 'A', 'cultivation-spirit-field', 5, 7);
    assert.equal(
      spiritAuraBonusOf(s, mon),
      one * 2,
      '两块灵田该是两倍——这就是"可叠加"',
    );
  });

  test('灵气滋养：半径2不生效', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    const mon = place2(s, 'A', 'qi-cultivator', 5, 7);
    assert.equal(spiritAuraBonusOf(s, mon), 0);
  });

  test('灵气滋养：资敌——不计阵营', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    const foe = place2(s, 'B', 'qi-cultivator', 5, 6);
    assert.equal(spiritAuraBonusOf(s, foe), 1);
  });

  test('灵气滋养：非修士不吃光环，面板也不显示', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    const servant = place2(s, 'A', 'cultivation-servant', 5, 6);
    assert.equal(spiritAuraBonusOf(s, servant), 0);
    assert.ok(!getCultivationPanelLines(s, servant).some((l) => l.includes(SPIRIT_AURA_LABEL)));
  });

  test('灵气滋养：灵田被摧毁后不再提供', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    const field = place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    const mon = place2(s, 'A', 'qi-cultivator', 5, 6);
    s.units = s.units.filter((u) => u.id !== field.id);
    assert.equal(spiritAuraBonusOf(s, mon), 0);
  });

  test('灵气滋养：面板与查询一致，无灵田时不显示', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    const mon = place2(s, 'A', 'qi-cultivator', 5, 5);
    assert.ok(!getCultivationPanelLines(s, mon).some((l) => l.includes(SPIRIT_AURA_LABEL)));

    place2(s, 'A', 'cultivation-spirit-field', 5, 6);
    const lines = getCultivationPanelLines(s, mon);
    assert.ok(lines.some((l) => l.includes(SPIRIT_AURA_LABEL) && l.includes('+1')));
  });

  // 回合触发：只测战报存在性和私有性，不测精确经验增量（打坐会污染）
  test('灵气滋养：灵田所属方回合开始写战报，且仅自己可见', () => {
    let s = fresh({ expansionIds: ['cultivation'], holdWinner: true });
    s.units = [];
    place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    place2(s, 'A', 'qi-cultivator', 5, 6);
    for (let i = 0; i < 4; i++) s = nextTurn(s);
    
    const line = s.log.find((l) => l.text.includes('滋养了'));
    assert.ok(line, '应有"滋养了 N 名修士"战报');
    
    // 核心引擎中 open 默认为 false，且仅在 true 时才向对象挂载该字段。
    // 所以非公开战报的 open 字段为 undefined。
    assert.ok(!line.open, '战报应仅自己可见'); 
  });

  // 回合触发：对比法，只断言"有灵田的修士经验更多"
  test('灵气滋养：有灵田的修士经验多于无灵田（对比法）', () => {
    const runSeq = (withField: boolean) => {
      let s = fresh({ expansionIds: ['cultivation'], holdWinner: true });
      s.units = [];
      if (withField) place2(s, 'A', 'cultivation-spirit-field', 5, 5);
      place2(s, 'A', 'qi-cultivator', 5, 6);
      for (let i = 0; i < 4; i++) s = nextTurn(s);
      return getExp(unitOf(s, 'qi-cultivator', 'A'));
    };
    const withExp = runSeq(true);
    const withoutExp = runSeq(false);
    assert.ok(withExp > withoutExp, `有灵田(${withExp})应多于无灵田(${withoutExp})`);
  });

  // ── 体修（2026-11-07）──────────────────────────────────
  test('体修：时代 2、算修士、带金刚不坏', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const body = place2(s, 'A', 'body-cultivator', 5, 5);
    assert.equal(s.unitTypes['body-cultivator'].era, 2, '体修是时代 2 的兵');
    assert.ok(
      CULTIVATION_PACK.units.some((u) => u.id === UNIT_IDS.BODY_CULTIVATOR),
      '包里要登记体修',
    );
    assert.ok(CULTIVATION_ABILITIES.some((a) => a.id === 'body-ward'), '能力表里要有金刚不坏');
    // 能修炼才算修士：升到 3 级后属性必须跟着涨
    setCultivationExp(body, expForRank(2));
    assert.ok(
      effectiveStats(s, body).atk > s.unitTypes['body-cultivator'].atk,
      '境界要加攻击，否则它只是个普通兵',
    );
    /*
     * 2026-12-14 用户删掉了这两段面板文案（"金刚不坏：当前减伤 N%…"、
     * "体修：境界攻击 ×1.1…"）：属性卡上不该堆这种长句，
     * 金刚不坏本身是能力，说明在能力那一栏。
     * 这条改成**守着"它们不再出现"**，否则以后有人顺手加回来就没人发现。
     */
    const lines = getCultivationPanelLines(s, body).join('\n');
    assert.ok(!lines.includes('金刚不坏'), '金刚不坏不该再占属性卡（2026-12-14 用户删）');
    assert.ok(!/体修：境界攻击/.test(lines), '体修系数长句不该再占属性卡');
  });

  /*
   * 2026-12-14 改写（原来是把 BODY_WARD_TIERS 整张表抄一遍）。
   *
   * 原版断言 `deepEqual([...BODY_WARD_TIERS], [0.3, 0.35, 0.4, 0.5])`
   * 加四个 `bodyWardPct(...) === 具体百分比`——那是**常量表的复印件**，
   * 不是规则。想把 30% 调成 25% 就得改测试，而那明明是一次正常的平衡调整。
   *
   * 现在守三件**真的算规则**的事：
   *   ① 血越少，减免越高（单调不减）
   *   ② 减免有上下界（不能为负、不能超过 100%）
   *   ③ 没有生命上限时不能除零
   * 具体百分比是 `BODY_WARD_TIERS` 的事，改那张表不该让测试红。
   * （"挨打真的变少"由下一条 `low < full` 守着，不需要在这里重复。）
   */
  test('金刚不坏：血越少减免越高，且有上下界', () => {
    let prev = -1;
    for (let pct = 100; pct >= 0; pct -= 5) {
      const ward = bodyWardPct(pct, 100);
      assert.ok(ward >= 0 && ward <= 1, `减免必须落在 0~1（${pct}% 血时是 ${ward}）`);
      assert.ok(ward >= prev, `血越少减免不能反而变低（${pct}% 血时 ${ward} < ${prev}）`);
      prev = ward;
    }
    assert.equal(bodyWardPct(1, 0), 0, '没有生命上限时不该返回减免');
  });

  test('金刚不坏：挨打真的变少，血越少越硬', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    s.current = 'A';
    const body = place2(s, 'A', 'body-cultivator', 5, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 5, 7);
    const foe = place2(s, 'B', 'artillery', 8, 5);

    const full = computeDamage(s, foe, body);
    body.hp = Math.round(maxHpOf(s, body) * 0.2);
    const low = computeDamage(s, foe, body);
    assert.ok(low < full, `残血(${low})该比满血(${full})挨得少`);

    const qiDmg = computeDamage(s, foe, qi);
    assert.ok(full < qiDmg, `满血体修(${full})也该比炼气士(${qiDmg})抗打`);
  });

  test('金刚不坏：只减物理段，真元原样吃', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    s.current = 'A';
    const body = place2(s, 'A', 'body-cultivator', 5, 5);
    const qi = place2(s, 'B', 'qi-cultivator', 8, 5);
    setCultivationExp(body, expForRank(2));
    setCultivationExp(qi, expForRank(2));

    // 拉到最后一档（50%）：物理段减半，真元一分不少
    body.hp = Math.round(maxHpOf(s, body) * 0.2);
    const trueDmg = trueDamageOf(qi, s.unitTypes[qi.type]);
    assert.ok(trueDmg > 0, '这条用例要求对面有真元');
    const physical = Math.max(0, effectiveStats(s, qi).atk - effectiveStats(s, body).armor);
    assert.equal(
      computeDamage(s, qi, body),
      Math.round(physical * 0.5) + trueDmg,
      '真元不吃减免——炼气士/剑修才是体修的克星',
    );
  });

  test('体修：境界加成偏科（攻 ×1.1，真元/移动/射程 ×0.5）', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    const body = place2(s, 'A', 'body-cultivator', 5, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 5, 7);
    const sword = place2(s, 'A', 'sword-cultivator', 5, 9);
    for (const u of [body, qi, sword]) setCultivationExp(u, expForRank(2)); // 都是 3 级

    // 射程折半：3 级时炼气士 +1、体修 0（射程走的是另一条公式，与移动力无关）
    assert.equal(effectiveStats(s, body).range, 1, '体修射程不涨');
    assert.equal(effectiveStats(s, qi).range, 2, '炼气士照常 +1');
    // 移动：3 级时炼气士 +3，体修拿一半（floor(3 × 0.5) = 1）
    assert.equal(effectiveStats(s, body).move, 2 + 1, '体修移动折半');
    assert.equal(effectiveStats(s, qi).move, 2 + 3, '炼气士照常 +3');

    // 真元折半；炼气士与剑修不变
    assert.equal(trueDamageOf(body, s.unitTypes[body.type]), Math.floor(trueDamageForRank(3) / 2));
    assert.equal(trueDamageOf(qi, s.unitTypes[qi.type]), trueDamageForRank(3));
    assert.equal(trueDamageOf(sword, s.unitTypes[sword.type]), trueDamageForRank(3));

    // 攻击则更高一档：体修用拳头吃饭
    const bodyAtk = effectiveStats(s, body).atk - s.unitTypes['body-cultivator'].atk;
    const qiAtk = effectiveStats(s, qi).atk - s.unitTypes['qi-cultivator'].atk;
    assert.ok(bodyAtk >= qiAtk, `体修境界攻击(${bodyAtk})不该低于炼气士(${qiAtk})`);
  });

  // ── 魔修（2026-11-07）──────────────────────────────────
  /** 摆一个只有魔修的小场景：清空编制，方便数伤害 */
  const mageScene = () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    s.units = [];
    s.current = 'A';
    const mage = place2(s, 'A', 'blood-cultivator', 5, 5);
    return { s, mage };
  };
  const castRite = (s: GameState, mage: any) =>
    applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'blood-rite' });

  test('魔修：时代 3、带血祭、打坐只有 1 点', () => {
    const { s, mage } = mageScene();
    assert.equal(s.unitTypes['blood-cultivator'].era, 3, '魔修是时代 3');
    assert.ok(
      CULTIVATION_PACK.units.some((u) => u.id === UNIT_IDS.BLOOD_CULTIVATOR),
      '包里要登记魔修',
    );
    assert.ok(
      (s.unitTypes['blood-cultivator'].skills ?? []).some((k) => k.id === 'blood-rite'),
      '魔修要自带血祭',
    );
    assert.equal(EXP_GROWTH_BLOOD, 1);
    assert.equal(getExpGrowth(mage, s.unitTypes[mage.type]), EXP_GROWTH_BLOOD, '魔修打坐固定 1 点');
  });

  test('血祭：一圈之内不分敌我，友军和敌军一样能被抽死', () => {
    const { s, mage } = mageScene();
    const foe = place2(s, 'B', 'militia', 6, 5);
    const ally = place2(s, 'A', 'militia', 4, 5);
    ally.hp = 3; // 3 血：血祭一抽就死
    const outside = place2(s, 'B', 'militia', 8, 5);

    const r = castRite(s, mage);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const at = (id: string) => r.state.units.find((u) => u.id === id)!;

    assert.ok(at(foe.id).hp < foe.hp, '敌人要掉血');
    assert.equal(r.state.units.some((u) => u.id === ally.id), false, '友军 3 血被抽死，不保底');
    assert.equal(at(outside.id).hp, outside.hp, '半径外不动');
    // 友军死了不给历练（打自己人不算战斗）
    assert.equal(getDrill(r.state.units.find((u) => u.id === mage.id)!), 0, '抽友军不攒战斗历练');
  });

  test('血祭：打敌军才攒战斗历练，打友军不攒', () => {
    const run = (owner: 'A' | 'B') => {
      const { s, mage } = mageScene();
      // 初阶魔修对民兵只打 5 点（floor(5×0.1)=0 历练），要让伤害够大才看得出"进没进仓库"
      const target = place2(s, owner, 'militia', 6, 5);
      target.hp = 200;
      setCultivationExp(mage, expForRank(6));
      const r = castRite(s, mage);
      assert.ok(r.ok, r.ok ? '' : r.reason);
      return getDrill(r.state.units.find((u) => u.id === mage.id)!);
    };
    assert.ok(run('B') > 0, '抽敌军的伤害要进战斗历练仓库');
    assert.equal(run('A'), 0, '抽友军不进战斗历练仓库');
  });

  test('血祭：修为按伤害折算，而且绕过每回合击杀上限', () => {
    const { s, mage } = mageScene();
    const foes = [
      place2(s, 'B', 'militia', 6, 5),
      place2(s, 'B', 'militia', 4, 5),
      place2(s, 'B', 'militia', 5, 4),
    ];
    const per = computeDamage(s, mage, foes[0]);

    const r = castRite(s, mage);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const exp = getExp(r.state.units.find((u) => u.id === mage.id)!);

    assert.equal(exp, Math.floor(per * 3 * bloodRiteExpMul(0)), '伤害 × 折算率');
    /*
     * 「绕过每回合上限」这条在 2026-12-14 的改版里换了含义：
     * 旧的"每回合击杀上限"（`killExpCapOfRank`）已经删掉了，
     * 现在血祭要绕过的是**消化上限**——它直接给修为经验，不进历练仓库，
     * 所以不受 `drillDigestCap` 限制。
     *
     * 这就是血祭存在的意义：魔修转化效率只有 0.5，靠打仗升得慢，
     * 血祭是那条"不看上限"的路（代价是寿元）。
     */
    assert.ok(
      exp > drillDigestCap(0),
      `血祭(${exp}) 要能超过消化上限(${drillDigestCap(0)})——它直接给修为，不走仓库`,
    );
    assert.equal(getDrill(r.state.units.find((u) => u.id === mage.id)!), 0, '血祭不产生历练，只给修为');
  });

  test('血祭：友军那部分只折四分之一修为', () => {
    const runWith = (owner: 'A' | 'B') => {
      const { s, mage } = mageScene();
      place2(s, owner, 'militia', 6, 5);
      const r = castRite(s, mage);
      assert.ok(r.ok, r.ok ? '' : r.reason);
      return getExp(r.state.units.find((u) => u.id === mage.id)!);
    };
    const foeExp = runWith('B');
    const allyExp = runWith('A');
    assert.ok(foeExp > 0);
    assert.equal(allyExp, Math.floor(foeExp * BLOOD_RITE_ALLY_EXP_MUL), '友军伤害只算 25%');
  });

  test('血祭：每次扣 1 层「天人五衰」（燃烧寿元 = 直接减层数，2026-12-22）', () => {
    const { s, mage } = mageScene();
    place2(s, 'A', 'militia', 6, 5); // 只打友军，经验不足以升级
    mage.status = { ...(mage.status ?? {}), 'heavenly-decay': 10 };
    const r = castRite(s, mage);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === mage.id)!;
    assert.equal(after.status?.['heavenly-decay'], 10 - BLOOD_RITE_LIFESPAN_COST, '天人五衰 −1 层');
  });

  /*
   * 2026-12-14 改写：原来四个半径等值（`forRank(0)==1`、`(3)==2`…）是**半径表的复印件**，
   * 调"每 3 级 +1 格"就会红。现在只守两条趋势：
   *   ① 境界越高半径越大（单调不减，且 9 级确实比 0 级大）
   *   ② 境界越高折算率越低（这是血祭的**代价**，是它存在的理由）
   */
  test('血祭：半径随境界成长，折算率随境界下降', () => {
    let prevR = 0;
    for (let r = 0; r <= 9; r++) {
      const radius = bloodRiteRadiusForRank(r);
      assert.ok(radius >= prevR, `半径不能随境界缩水（${r} 级 ${radius} < ${prevR}）`);
      prevR = radius;
    }
    assert.ok(
      bloodRiteRadiusForRank(9) > bloodRiteRadiusForRank(0),
      '满级半径必须比 0 级大，否则"随境界成长"是句空话',
    );

    assert.ok(
      bloodRiteExpMul(9) < bloodRiteExpMul(0),
      '境界越高越不值钱——这是血祭的代价，破了就没人愿意低境界血祭',
    );
  });

  test('魔修：也攒历练，但转化效率只有一半（2026-12-14 改）', () => {
    /*
     * 旧版是"魔修完全不吃击杀历练"——因为那时击杀经验有每回合封顶，
     * 血祭再给一份就是双通道，两个数会互相打架。
     *
     * 现在不打架了：仓库和消化上限对所有人都一样，魔修只是**转化效率 0.5**。
     * 所以他也攒，只是换出来的修为少一半——血祭就自然是"另一条更快的路"。
     *
     * 这条用例守的是"他确实攒了，只是打折"，而不是"他被整个跳过"。
     */
    const { s, mage } = mageScene();
    setCultivationExp(mage, expForRank(2)); // 3 级
    const foe = place2(s, 'B', 'halberdier', 6, 5);

    CULTIVATION_HOOKS.onDealDamage!({ state: s, attacker: mage, defender: foe, damage: 100, splash: false });
    assert.equal(getDrill(mage), 10, '魔修照样攒历练（100 点伤害 → 10 点）');

    /*
     * 但消化出来的修为只有一半：3 级消化上限 13，100 点伤害的仓库够消化满，
     * 13 × 0.5 = 6（向下取整），而不是 13。
     */
    const before = getExp(mage);
    const d = digestDrill(mage, s.unitTypes[mage.type]);
    assert.equal(d.gain, Math.floor(d.digest * DRILL_CONV_BLOOD), '魔修只换出一半修为');
    addExp(mage, s, d.gain);
    assert.equal(getExp(mage) - before, d.gain, '入账的就是那半份');

    // 对照：炼气士同样 100 点伤害，换出整份
    const qi = place2(s, 'A', 'qi-cultivator', 5, 7);
    setCultivationExp(qi, expForRank(2));
    CULTIVATION_HOOKS.onDealDamage!({ state: s, attacker: qi, defender: foe, damage: 100, splash: false });
    const dq = digestDrill(qi, s.unitTypes[qi.type]);
    assert.equal(dq.digest, d.digest, '两者消化掉同样多的历练');
    assert.ok(dq.gain > d.gain, '炼气士换出的修为更多');
  });

  // ── 宗门大殿（2026-11-08）──────────────────────────────
  //
  // 两个功能都挂在"贴着宗门站的修士"上：招募（灵石、认师父）与传承（打坐倍率）。
  // 放在文件末尾是因为要用上面那几个 nextTurn / unitOf 辅助函数——
  // 它们是在 `run()` 中途才声明的，写在前面会踩 TDZ。

  /** 一块干净的空地，宗门摆 (4,4)-(5,5)，周围的格子留给师徒 */
  const sectScene = () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    s.players.A.gold = 900;
    const sect = place2(s, 'A', 'cultivation-sect', 4, 4);
    return { s, sect };
  };

  test('宗门：2×2、时代 3、执事与管事会盖', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const def = s.unitTypes['cultivation-sect'];
    assert.ok(def, '宗门要在本局兵种表里');
    assert.equal(def.footprint, 2, '宗门占 2×2');
    assert.equal(def.era, 3, '宗门是三代建筑');

    assert.ok(!(s.unitTypes['cultivation-servant'].builds ?? []).includes('cultivation-sect'), '仆役不会盖');
    assert.ok(s.unitTypes['cultivation-deacon'].builds?.includes('cultivation-sect'), '执事会盖');
    assert.ok(s.unitTypes['cultivation-steward'].builds?.includes('cultivation-sect'), '管事继承');
  });

  test('宗门：2×2 的选址按整块地算距离，贴现着的那面墙不报"太远"', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    s.players.A.gold = 900;
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    // 建造者站在 (7,5)：到锚点 (4,4) 是 4 格（> buildRange 2），
    // 但到 2×2 的最近一格 (5,5) 只有 2 格——按锚点算的话这里会被拒。
    const deacon = place2(s, 'A', 'cultivation-deacon', 7, 5);
    const r = applyAction(s, {
      type: 'BUILD',
      unitId: deacon.id,
      unitType: 'cultivation-sect',
      x: 4,
      y: 4,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
  });

  test('宗门：招弟子要相邻有 ≥2 期师傅，且只认己方', () => {
    const { s, sect } = sectScene();
    const qi = s.unitTypes['qi-cultivator'];
    const v = () => produceAt(s, { kind: 'camp', camp: sect }, qi);

    // 没人：拒绝，并写清缺什么
    const none = v();
    assert.equal(none.ok, false, '没有师傅就不该招得出来');
    assert.ok(none.ok ? '' : /师傅/.test(none.reason), `理由要写清缺师傅：${none.ok ? '' : none.reason}`);

    // 0 期的徒弟站在旁边：还是不行
    const novice = place2(s, 'A', 'qi-cultivator', 6, 4);
    assert.equal(v().ok, false, '0 期修士当不了师傅');

    // 敌方 3 期修士贴着站：也不算
    const foe = place2(s, 'B', 'qi-cultivator', 4, 6);
    setCultivationExp(foe, expForRank(2));
    assert.equal(v().ok, false, '敌方修士不给你当师傅');

    // 己方 2 期：够了
    setCultivationExp(novice, expForRank(1));
    assert.equal(getRank(novice), 2, '前提：这位到了第 2 层');
    assert.equal(v().ok, true, '2 期师傅就能开坛收徒');
  });

  test('宗门：招弟子收灵石、不收金币（城市产线照旧收金币）', () => {
    const { s, sect } = sectScene();
    const qi = s.unitTypes['qi-cultivator'];
    const master = place2(s, 'A', 'qi-cultivator', 6, 4);
    setCultivationExp(master, expForRank(1)); // 2 期

    const stone = sectRecruitStone(qi.cost);
    const inSect = recruitResCost(s, 'A', qi, { kind: 'camp', camp: sect });
    assert.equal(inSect[SPIRIT_STONE], stone, `宗门里招炼气士要 ${stone} 灵石`);
    assert.equal(inSect.gold, undefined, '宗门里不收金币');
    // 同城里的价：还是金币
    assert.equal(recruitResCost(s, 'A', qi).gold, qi.cost, '城市产线照旧是金币价');

    const beforeGold = s.players.A.gold;
    const r = applyAction(s, {
      type: 'RECRUIT',
      unitId: sect.id,
      unitType: 'qi-cultivator',
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(r.state.players.A.gold, beforeGold, '不该扣金币');
    assert.equal(r.state.players.A.res![SPIRIT_STONE], 100 - stone, '扣灵石');
    assert.equal(
      r.state.units.filter((u) => u.type === 'qi-cultivator' && u.owner === 'A').length,
      2,
      '新弟子应该站出来了',
    );
  });

  test('传承：摸不到宗门 / 师父不够高都是 ×1；差 3 层才 ×2', () => {
    const { s, sect } = sectScene();
    const disciple = place2(s, 'A', 'qi-cultivator', 6, 4); // 贴着宗门的右边
    assert.equal(sectLegacyMul(s, disciple), 1, '旁边没别人，没有传承');

    const master = place2(s, 'A', 'qi-cultivator', 4, 6); // 贴着宗门的下面
    setCultivationExp(master, expForRank(1)); // 2 期
    assert.equal(sectLegacyMul(s, disciple), 1, '2 期师父带 0 期弟子：2−0−1=1，白搭');

    setCultivationExp(master, expForRank(2)); // 3 期
    assert.equal(sectLegacyMul(s, disciple), 2, '3 期师父带 0 期弟子：×2');

    // 敌人不算师父：把师父换成 B 方
    master.owner = 'B';
    assert.equal(sectLegacyMul(s, disciple), 1, '敌方修士不给你传承');

    // 离开宗门就吃不到
    master.owner = 'A';
    disciple.x = 9;
    disciple.y = 9;
    assert.equal(sectLegacyMul(s, disciple), 1, '离宗门远了就没有传承');
    void sect;
  });

  test('传承：真的让打坐变快（对比法），面板也写出来', () => {
    const runSeq = (withMaster: boolean) => {
      const { s, sect } = sectScene();
      place2(s, 'A', 'qi-cultivator', 6, 4); // 弟子：0 期，贴着宗门
      if (withMaster) {
        const master = place2(s, 'A', 'qi-cultivator', 4, 6);
        setCultivationExp(master, expForRank(2)); // 3 期
        void sect;
      }
      const start = getExp(unitOf(s, 'qi-cultivator', 'A'));
      let cur = s;
      for (let i = 0; i < 4; i++) cur = nextTurn(cur);
      return getExp(unitOf(cur, 'qi-cultivator', 'A')) - start;
    };
    const withMaster = runSeq(true);
    const without = runSeq(false);
    assert.ok(withMaster > without, `有师父(${withMaster})该比没师父(${without})涨得快`);

    // 面板：只在吃得到的时候写这一行
    const { s } = sectScene();
    const disciple = place2(s, 'A', 'qi-cultivator', 6, 4);
    assert.ok(
      !getCultivationPanelLines(s, disciple).some((l) => l.includes('宗门传承')),
      '没师父时面板不该冒出传承行',
    );
    const master = place2(s, 'A', 'qi-cultivator', 4, 6);
    setCultivationExp(master, expForRank(2));
    const line = getCultivationPanelLines(s, disciple).find((l) => l.includes('宗门传承'));
    assert.ok(line, '有师父时要有「宗门传承」这一行');
    assert.ok(line!.includes('×2'), `要把倍率写出来：${line}`);
  });

  // ── 法术 / 灵力 / 藏经阁 / 研发（2027-01-01 重置后口径）──────────────
  //
  // 只有一条上限：法术位（修士级）= 境界 + 1 —— 一个修士"记得住"多少门。
  // 研发额度 / 研发过 / 遗弃 / 取阅归还都取消了；研发挂修士身上（站宗门附近）。

  /** 宗门（4,4 起 2×2）+ 贴着它的藏经阁（6,4） */
  const spellScene = () => {
    const { s, sect } = sectScene();
    const lib = place2(s, 'A', 'cultivation-scripture-pavilion', 6, 4);
    return { s, sect, lib };
  };

  const doAction = (s: GameState, unitId: string, actionId: string) =>
    applyAction(s, { type: 'UNIT_ACTION', unitId, actionId });

  test('灵力：上限按境界算，全部是整十，老存档读出来是满的', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    assert.equal(manaLimitForRank(0), 40, '0 期 40');
    assert.equal(manaLimitForRank(9), 130, '9 期 130');
    for (let r = 0; r <= 9; r++) {
      assert.equal(manaLimitForRank(r) % 10, 0, `${r} 期的上限也必须是整十`);
    }

    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    assert.equal(maxManaOf(qi), 40, '没有落库字段时按当前境界现算');
    assert.equal(manaOf(qi), 40, '老存档没有 mana 字段 → 按满灵力处理');
    setMana(qi, 999);
    assert.equal(manaOf(qi), 40, '写入要被上限夹住');
  });

  test('灵力：回合开始回 30，上限随境界刷新', () => {
    let s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setMana(qi, 0);
    // 两次结束回合才轮到 A 的下一个回合开始（中间夹着 B 的回合）
    s = nextTurn(nextTurn(s));
    const after = unitOf(s, 'qi-cultivator', 'A');
    assert.equal(manaOf(after), MANA_REGEN, `一回合回 ${MANA_REGEN} 点`);
    assert.equal(maxManaOf(after), manaLimitForRank(getRank(after)), '上限跟着境界走');
  });

  test('藏经阁：哪都能建，没有宗门也不失效', () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    s.players.A.gold = 900;
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    const deacon = place2(s, 'A', 'cultivation-deacon', 6, 6);

    // 没有宗门也能盖
    const alone = applyAction(s, {
      type: 'BUILD',
      unitId: deacon.id,
      unitType: 'cultivation-scripture-pavilion',
      x: 7,
      y: 6,
    });
    assert.ok(alone.ok, alone.ok ? '' : alone.reason);
    const lib = alone.state.units.find((u) => u.type === 'cultivation-scripture-pavilion')!;
    assert.ok(libraryIsActive(alone.state, lib), '没有宗门也照样生效');
    assert.equal(activeLibrariesOf(alone.state, 'A').length, 1);
  });

  test('研发：修士站宗门附近、花灵石、书进自己背包；同一本书可以重复研发', () => {
    const { s, sect } = spellScene();
    const spell = spellOf('palm-thunder')!;
    // 修士站在宗门大殿外圈（四邻 1 格或重合）
    const qi = place2(s, 'A', 'qi-cultivator', 4, 6);

    // 灵石不够：拒，要说清灵石不足
    s.players.A.res = { [SPIRIT_STONE]: 10 };
    assert.ok((researchProblem(s, qi, spell) ?? '').includes('灵石'), '要说清灵石不足');
    const poor = doAction(s, qi.id, 'research:palm-thunder');
    assert.equal(poor.ok, false, '灵石不够研发不了');

    // 够了：研发成功、扣灵石、书进背包
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    const r = doAction(s, qi.id, 'research:palm-thunder');
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const qiNow = r.state.units.find((u) => u.id === qi.id)!;
    assert.ok(itemsOf(qiNow).some((it) => it.id === 'book:palm-thunder' && it.slot === 'book'), '书进了研发它的修士背包');
    assert.equal(r.state.players.A.res![SPIRIT_STONE], 100 - researchCostOf(spell), '扣灵石');
    assert.equal(researchCostOf(spell), 50 + 10 * (spell.minRank ?? 0), '研发费 = 50 + 10n');
    assert.ok(r.state.log.some((l) => l.text.includes('研发')), '战报要写明研发了什么');

    // 同一本书可以重复研发（没有「研发过」这回事）；背包 book 槽只有 2 格 → 第 3 本掉地上
    const again = doAction(r.state, qi.id, 'research:palm-thunder');
    assert.ok(again.ok, again.ok ? '' : again.reason);

    // 不在宗门附近：不能研发
    const far = place2(r.state, 'A', 'qi-cultivator', 15, 15);
    assert.ok((researchProblem(r.state, far, spell) ?? '').includes('宗门'), '要说清要站宗门附近');
    assert.ok(sect, '宗门大殿还在');
  });

  test('遗弃已取消：宗门大殿上不再有研发/遗弃按钮', () => {
    const { s, sect } = spellScene();
    const acts = CULTIVATION_HOOKS.unitActions!({ state: s, unit: sect, viewer: 'A' });
    assert.equal(acts.length, 0, '宗门大殿不再列任何法术按钮');
  });

  test('学法术：书在背包里就行（不用先研发）；法术位 = 境界 + 1', () => {
    const { s } = spellScene();
    const qi = place2(s, 'A', 'qi-cultivator', 6, 5);
    const spell = spellOf('palm-thunder')!;
    setCultivationExp(qi, expForRank(1)); // 2 期 → 法术位 3

    // 没书：够不着，学不了
    const early = doAction(s, qi.id, 'learn:palm-thunder');
    assert.equal(early.ok, false, '没有书学不了');

    // 给修士一本书（不用先研发）：就能学
    addItem(s, qi, 'book:palm-thunder', { slot: 'book' });
    assert.ok(availableSpellsFor(s, qi).some((x) => x.skill.id === 'palm-thunder'), '带着书就够得着');
    const learned = doAction(s, qi.id, 'learn:palm-thunder');
    assert.ok(learned.ok, learned.ok ? '' : learned.reason);

    /*
     * 法术位 = 境界等级 + 1（2027-01-01 改）。只守两条规则：
     *   ① 境界越高槽位越多（单调不减，满级确实比入门多）
     *   ② 满级比入门多
     */
    const slotAt = (阶段: number) => {
      const u = place2(s, 'A', 'qi-cultivator', 2 + 阶段, 8);
      setCultivationExp(u, expForRank(Math.min(阶段, 8)));
      return spellSlotsOf(u);
    };
    let prevSlots = 0;
    for (const stage of [0, 1, 2, 5, 8]) {
      const slots = slotAt(stage);
      assert.ok(slots >= prevSlots, `${stage} 期的法术位不能比更低境界少（${slots} < ${prevSlots}）`);
      prevSlots = slots;
    }
    assert.ok(slotAt(8) > slotAt(0), '满级法术位必须比 0 期多');
    assert.ok(spellSlotsOf(qi) >= 1, '0 期也有 1 个法术位');
  });

  test('掌心雷：无视护甲、扣灵力、灵力够就能连放、超射程不生效', () => {
    const { s, sect } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8)); // 9 期：灵力上限 130，够连放两发

    // 修士自己研发（要站宗门附近）——先把书塞给他也行，这里走研发路径
    const r0 = doAction(s, mage.id, 'research:palm-thunder');
    assert.ok(r0.ok, r0.ok ? '' : r0.reason);
    const r1 = doAction(r0.state, mage.id, 'learn:palm-thunder');
    assert.ok(r1.ok, r1.ok ? '' : r1.reason);
    let cur = r1.state;
    assert.ok(sect, '宗门大殿还在');
    const caster = cur.units.find((u) => u.id === mage.id)!;

    const heavy = place2(cur, 'B', 'body-cultivator', 5, 7); // 护甲 2、血 30；距离 3 格
    heavy.hp = 500;
    const dmg = palmThunderDamage(getRank(caster));
    const before = manaOf(caster);

    const hit = (target: Unit) =>
      applyAction(cur, {
        type: 'HERO_SKILL',
        unitId: caster.id,
        skillId: 'palm-thunder',
        targetX: target.x,
        targetY: target.y,
      });

    const a = hit(heavy);
    assert.ok(a.ok, a.ok ? '' : a.reason);
    assert.equal(a.state.units.find((u) => u.id === heavy.id)!.hp, 500 - dmg, `伤害要正好 ${dmg} 点（护甲不参与）`);
    assert.equal(manaOf(a.state.units.find((u) => u.id === caster.id)!), before - PALM_THUNDER_COST, '扣灵力');

    // 第二发：**不限每回合一次**，只要灵力够
    cur = a.state;
    const b = applyAction(cur, {
      type: 'HERO_SKILL',
      unitId: caster.id,
      skillId: 'palm-thunder',
      targetX: heavy.x,
      targetY: heavy.y,
    });
    assert.ok(b.ok, `灵力够就该能连放：${b.ok ? '' : b.reason}`);

    // 第三发：灵力只剩 30，不够 50
    const c3 = applyAction(b.state, {
      type: 'HERO_SKILL',
      unitId: caster.id,
      skillId: 'palm-thunder',
      targetX: heavy.x,
      targetY: heavy.y,
    });
    assert.equal(c3.ok, false, '灵力见底就放不出来');
    assert.ok(c3.ok ? '' : /灵力/.test(c3.reason), `理由要说灵力：${c3.ok ? '' : c3.reason}`);

    // 射程外
    const s2 = spellScene().s;
    const m2 = place2(s2, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(m2, expForRank(1));
    teachSpell(m2, spellOf('palm-thunder')!);
    const far = place2(s2, 'B', 'body-cultivator', 9, 9);
    const tooFar = applyAction(s2, {
      type: 'HERO_SKILL',
      unitId: m2.id,
      skillId: 'palm-thunder',
      targetX: far.x,
      targetY: far.y,
    });
    assert.equal(tooFar.ok, false, '超出射程应该被拒');
    assert.ok(tooFar.ok ? '' : /射程|太远/.test(tooFar.reason), `理由要说射程：${tooFar.ok ? '' : tooFar.reason}`);
  });

  test('掌心雷：灵力不够时按钮是灰的，硬放也不扣灵力', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(1));
    teachSpell(mage, spellOf('palm-thunder')!);
    const foe = place2(s, 'B', 'militia', 5, 7);
    foe.hp = 100;

    setMana(mage, PALM_THUNDER_COST - 1);
    const skill = activeSkillsOf(s, mage).find((k) => k.def.id === 'palm-thunder')!;
    assert.equal(skill.ready, false, '灵力不足时不该显示就绪');
    assert.ok(skill.notReadyReason?.includes('灵力'), `理由要说灵力：${skill.notReadyReason}`);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'palm-thunder',
      targetX: foe.x,
      targetY: foe.y,
    });
    assert.equal(r.ok, false);
    assert.equal(manaOf(s.units.find((u) => u.id === mage.id)!), PALM_THUNDER_COST - 1, '失败不扣灵力');
  });

  test('历练：法术打出的伤害也攒（法术自己报伤害，和普攻同一个入口）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3));
    teachSpell(mage, spellOf('palm-thunder')!);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 200;

    assert.equal(getDrill(mage), 0, '开打前没有历练');
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'palm-thunder',
      targetX: foe.x,
      targetY: foe.y,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const dealt = 200 - r.state.units.find((u) => u.id === foe.id)!.hp;
    assert.ok(dealt > 0, '这一发要真的打掉血');
    assert.equal(getDrill(r.state.units.find((u) => u.id === mage.id)!), Math.floor(dealt * DRILL_PER_DAMAGE), '法术伤害按同一规则换历练');
  });

  // ── 族 1 · 直伤（2026-11-14）──────────────────────
  //
  // 这一组守的是"同族共用一份实现、差别只在数据行"：
  // 掌心雷、灭神枪、元磁神光、五雷正法走的是同一个 `SKILL_EFFECTS['bolt']`，
  // 所以任何一条的算式写错，都会在这里而不是在三个月后的对局里暴露。

  /** 按 id 取单位。别用上面的 `unitOf`——那个的第二参是**兵种**，不是 id */
  const byId = (s: GameState, id: string) => s.units.find((u) => u.id === id)!;

  test('灭神枪：直线贯穿、无视护甲、只打线上的人', () => {
    const { s, sect } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 3 期才够格学
    const researched = doAction(s, mage.id, 'research:mie-shen-qiang');
    assert.ok(researched.ok, researched.ok ? '' : researched.reason);
    const learned = doAction(researched.state, mage.id, 'learn:mie-shen-qiang');
    assert.ok(learned.ok, learned.ok ? '' : learned.reason);
    const cur = learned.state;
    const caster = byId(cur, mage.id);

    // 三个靶子站成一条横线（都在 6,5 往东的直线上），另一个故意站偏
    const targets = [
      [8, 5],
      [9, 5],
      [10, 5],
    ].map(([x, y]) => {
      const u = place2(cur, 'B', 'body-cultivator', x, y);
      u.hp = 500;
      return u;
    });
    const offLine = place2(cur, 'B', 'body-cultivator', 8, 7);
    offLine.hp = 500;

    const dmg = boltDamage({ base: 0, perRank: 0, trueMul: 2 }, caster, getRank(caster));
    assert.ok(dmg > 0, '真元×2 得打出正数');
    const manaBefore = manaOf(caster);

    const r = applyAction(cur, {
      type: 'HERO_SKILL',
      unitId: caster.id,
      skillId: 'mie-shen-qiang',
      targetX: 10,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    for (const t of targets) {
      assert.equal(byId(r.state, t.id).hp, 500 - dmg, `${t.x},${t.y} 要吃到满额真元伤害（护甲不参与）`);
    }
    assert.equal(byId(r.state, offLine.id).hp, 500, '不在直线上的敌人不该挨打');
    assert.equal(manaOf(byId(r.state, caster.id)), manaBefore - MIE_SHEN_QIANG_COST, '扣灵力');
  });

  test('元磁神光：麻痹 1 个自己的回合（多存 1 是因为回合切换时才递减）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('yuan-ci-shen-guang')!);
    const foe = place2(s, 'B', 'body-cultivator', 5, 7);
    foe.hp = 500;

    const dmg = 8 + 4 * getRank(byId(s, mage.id));
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'yuan-ci-shen-guang',
      targetX: foe.x,
      targetY: foe.y,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(byId(r.state, foe.id).hp, 500 - dmg, '无视护甲');
    assert.ok(isStunned(byId(r.state, foe.id)), '命中即麻痹');

    // 轮到 B：状态刚被 tick 过一次（2 → 1），这一整回合仍不能行动
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    const stunnedFoe = byId(cur, foe.id);
    assert.ok(isStunned(stunnedFoe), '接手回合时还在麻痹');
    assert.ok(
      (CULTIVATION_HOOKS.canCommand?.({ state: cur, unit: stunnedFoe }) ?? '').includes('麻痹'),
      '规则层要给出"麻痹"这个理由，否则玩家只看到点了没反应',
    );

    // 再转两圈（B 的下一回合）：麻痹已经过期，可以行动
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.ok(!isStunned(byId(cur, foe.id)), '只麻痹一个回合，不该变成永久定身');
  });

  test('五雷正法：按护甲结算、半径内的敌人一起连锁（不是挑最近的一个）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4));
    teachSpell(mage, spellOf('wu-lei-zheng-fa')!);
    const caster = byId(s, mage.id);

    const first = place2(s, 'B', 'body-cultivator', 5, 7); // 护甲 2
    first.hp = 500;
    // 挤在一起的一堆：连锁是一层层往外扩，半径内的会**同时**挨打
    const crowd = [
      [5, 9],
      [6, 9],
      [4, 9],
      [5, 10],
      [4, 10],
      [6, 10],
      [3, 10],
    ].map(([x, y]) => {
      const u = place2(s, 'B', 'militia', x, y);
      u.hp = 500;
      return u;
    });
    // 站得足够远的那个，连锁够不到
    const far = place2(s, 'B', 'militia', 12, 2);
    far.hp = 500;

    const dmg = 10 + 5 * getRank(caster);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'wu-lei-zheng-fa',
      targetX: first.x,
      targetY: first.y,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const lost = 500 - byId(r.state, first.id).hp;
    assert.equal(lost, Math.max(0, dmg - 2), '普攻型法术要被护甲削（和"无视护甲"的那几门区分开）');

    const hurtCount = [first, ...crowd].filter((u) => byId(r.state, u.id).hp < 500).length;
    assert.equal(hurtCount, crowd.length + 1, '半径内的人应该全被连锁到，一个不漏');
    assert.equal(byId(r.state, far.id).hp, 500, '连锁够不到的人不该挨打');
  });

  // ── 族 2 · 范围伤害（2026-11-14）──────────────────
  //
  // 这一族守两件事：**能打到的格子才打得到**（曼哈顿，不含斜角），
  // 以及"余韵"真的生效（击落 / 定身 / 击退 / 改地形 / 吸血）。
  // 十条法术共用一份实现，所以这里钉的是实现，不是某一条的数值。

  test('如来神掌：范围按曼哈顿算（斜角外打不到）、按护甲结算', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 灵力上限 90，刚好够一发
    teachSpell(mage, spellOf('ru-lai-shen-zhang')!);
    const caster = byId(s, mage.id);

    // 落点 (5,7)：半径 2 的曼哈顿菱形
    const near = place2(s, 'B', 'body-cultivator', 7, 7); // |2|+|0| = 2，在圈里
    near.hp = 500;
    const diagonal = place2(s, 'B', 'body-cultivator', 8, 8); // |3|+|1| = 4，圈外
    diagonal.hp = 500;

    const dmg = 20 + 8 * getRank(caster);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'ru-lai-shen-zhang',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(byId(r.state, near.id).hp, 500 - (dmg - 2), '按护甲结算');
    assert.equal(byId(r.state, diagonal.id).hp, 500, '曼哈顿距离之外的人不该被罩住');
  });

  test('厚土镇岳：击落贴「击落」状态（视为地面层）；落点有人就比血量，多者活、少者死', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5));
    teachSpell(mage, spellOf('hou-tu-zhen-yue')!);
    const caster = byId(s, mage.id);

    // 地面上那个血少、空中那个血多，两者叠在同一格
    const ground = place2(s, 'B', 'militia', 5, 7);
    ground.hp = 200;
    const flyer = place2(s, 'B', 'militia', 8, 7);
    flyer.hp = 300;
    flyer.layer = 'air';
    flyer.x = 5;
    flyer.y = 7;

    const dmg = 12 + 5 * getRank(caster);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'hou-tu-zhen-yue',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const fallen = byId(r.state, flyer.id);
    assert.ok((fallen.status?.grounded ?? 0) > 0, '被击落：贴「击落」状态');
    assert.equal(unitLayer(r.state, fallen), 'ground', '击落状态把它按到地面层');
    assert.ok(!r.state.units.some((u) => u.id === ground.id), '血少的被砸死');
    // 双方各吃一发 dmg，落地时活的那个再扣掉死者的剩余血量
    assert.equal(fallen.hp, 300 - dmg - (200 - dmg), '活着的那个人要扣掉死者的血量');
    assert.ok(isRooted(fallen), '厚土镇岳还要定住活着的人');
    // 击落是暂时的负面状态：状态在时把单位按在地面层（不算空中），且叠格按地面算
    assert.equal(isAirborne(r.state, fallen), false, '被击落期间不算空中（按到地面层）');
    assert.equal(unitLayer(r.state, fallen), 'ground', '按到地面层');
    // 状态消失（到期被删）后恢复原本的层
    assert.ok((fallen.status?.grounded ?? 0) > 0, '状态确实在身上');
  });

  test('移山填海：击退 + 范围内地形化为平原', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6)); // 灵力上限 100，够 100
    teachSpell(mage, spellOf('yi-shan-tian-hai')!);

    // 落点脚下是森林，要变成平原
    s.tiles[idx(s, 5, 7)] = { terrain: 'forest', cityId: null };
    const foe = place2(s, 'B', 'militia', 7, 7); // 在落点东侧 2 格
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'yi-shan-tian-hai',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    // 地形写的是**新 state**：applyAction 不修改入参（和"移动是纯函数"同一条约定）
    assert.equal(r.state.tiles[idx(r.state, 5, 7)].terrain, 'plain', '爆炸范围内的地形化为平原');
    assert.equal(byId(r.state, foe.id).x, 9, '击退 2 格：从 7 推到 9（背向爆心）');
  });

  test('森：生命汲取按实际伤害的一半回血', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6));
    teachSpell(mage, spellOf('sen')!);
    const caster = byId(s, mage.id);
    caster.hp = 10; // 残血，方便看回血
    const before = caster.hp;

    const foe = place2(s, 'B', 'body-cultivator', 5, 7);
    foe.hp = 500;

    const dmg = 18 + 7 * getRank(caster);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'sen',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    // 回血会被生命上限夹住（这个场景里修士上限只有 20），所以按"取小"来断言：
    // 想看出比例是对的，得让 伤害×0.5 小于剩余空间，这里两件事都写清。
    const expected = Math.min(maxHpOf(r.state, caster), before + Math.round(dmg * 0.5));
    assert.equal(byId(r.state, caster.id).hp, expected, '按实际伤害的一半回血（受上限约束）');
  });

  // ── 族 3 · 场域（2026-11-14）──────────────────────
  //
  // 场域自己不结算伤害：它把留痕放到格子上，由 core/marks.ts 在
  // "有人走上来"和"每轮开始"时触发。所以这一组测的是**接线**：
  // 放对了格子、触发时机对、次数按预期递减。

  test('十方火海：以自己为中心铺场，踏入被烧，布设者回合再烧一次', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力上限 90，够一发 85
    teachSpell(mage, spellOf('shi-fang-huo-hai')!);

    const foe = place2(s, 'B', 'militia', 6, 7); // 在半径 3 内
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'shi-fang-huo-hai',
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const fires = marksOf(r.state).filter((m) => m.kind === 'spell-fire');
    assert.equal(fires.length, 25, '半径 3 的曼哈顿菱形是 25 格');
    assert.equal(byId(r.state, foe.id).hp, 500, '落场本身不造成伤害，伤害发生在踏入/回合开始');

    // 走到 B 的回合：火不归 B 结算，这一趟不该烧
    const toB = applyAction(r.state, { type: 'END_TURN' });
    assert.ok(toB.ok, toB.ok ? '' : toB.reason);
    assert.equal(byId(toB.state, foe.id).hp, 500, '对手回合开始不该烧');

    // 再回到 A 的回合：布设者回合开始，站在场里的人各烧一次
    const toA = applyAction(toB.state, { type: 'END_TURN' });
    assert.ok(toA.ok, toA.ok ? '' : toA.reason);
    const dmg = 12 + 4 * getRank(byId(toA.state, mage.id));
    assert.equal(byId(toA.state, foe.id).hp, 500 - dmg, '布设者回合开始烧一次');
    const left = marksOf(toA.state).filter((m) => m.kind === 'spell-fire');
    assert.equal(left[0]!.charges, 2, '烧一轮扣一次，持续 3 轮');
  });

  test('万仞刀山：踩上去挨一刀，割完即散', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 4 期
    teachSpell(mage, spellOf('wan-ren-dao-shan')!);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'wan-ren-dao-shan',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const blades = marksOf(r.state).filter((m) => m.kind === 'spell-blade');
    assert.equal(blades.length, 13, '半径 2 是 13 格');
    assert.equal(blades[0]!.hidden, undefined, '刀山是明面上的，不隐藏');

    // 轮到 B，让一个敌人自己走进去（走真实路径：MOVE 会触发 enterTile）
    const toB = applyAction(r.state, { type: 'END_TURN' });
    const walker = place2(toB.state, 'B', 'militia', 6, 7);
    walker.hp = 500;
    const moved = applyAction(toB.state, { type: 'MOVE', unitId: walker.id, x: 5, y: 7 });
    assert.ok(moved.ok, moved.ok ? '' : moved.reason);

    const dmg = 18 + 6 * getRank(byId(moved.state, mage.id));
    // 民兵 2 甲：刀是物理伤害，走 hurtPhysical，先减甲
    assert.equal(byId(moved.state, walker.id).hp, 500 - Math.max(0, dmg - 2), '按护甲结算');
    assert.equal(marksAt(moved.state, 5, 7).length, 0, '踩过的那一片刀散了');
  });

  test('焱：炸完在范围内留下火海余烬（复用族 3 的场）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力上限 100
    teachSpell(mage, spellOf('yan')!);
    const foe = place2(s, 'B', 'militia', 5, 7);
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'yan',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const embers = marksOf(r.state).filter((m) => m.kind === 'spell-fire');
    assert.equal(embers.length, 13, '半径 2 的余烬');
    const dmg = 24 + 9 * getRank(byId(r.state, mage.id));
    assert.equal(embers[0]!.data?.['dmg'], Math.round(dmg * 0.4), '余烬按本发伤害的 40% 算');
  });

  test('山河敕令：压住范围，施法者一动整片就散', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力上限 100
    teachSpell(mage, spellOf('shan-he-chi-ling')!);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'shan-he-chi-ling',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const edicts = marksOf(r.state).filter((m) => m.kind === 'spell-edict');
    assert.equal(edicts.length, 25, '半径 3 的曼哈顿菱形是 25 格');
    assert.equal(
      (edicts[0]!.custom as { caster?: string } | undefined)?.caster,
      mage.id,
      '敕令要记住是谁放的（这就是给 Mark 开 custom 的用处）',
    );

    // 施法者还在原位：这片地上的产兵点被压住
    const camp = place2(r.state, 'B', 'militia', 5, 7);
    const blocked = CULTIVATION_HOOKS.produceBlocked?.({
      state: r.state,
      source: { kind: 'camp', camp },
      target: r.state.unitTypes['militia']!,
    });
    assert.ok((blocked ?? '').includes('山河敕令'), `要说明是被敕令压住：${blocked}`);

    // 人一动：立刻不再压制，且下一次结算整片散掉
    const caster = byId(r.state, mage.id);
    caster.x = 9;
    caster.y = 9;
    const blockedAfter = CULTIVATION_HOOKS.produceBlocked?.({
      state: r.state,
      source: { kind: 'camp', camp },
      target: r.state.unitTypes['militia']!,
    });
    assert.equal(blockedAfter, null, '施法者走了就不该再压着');

    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(marksOf(cur).filter((m) => m.kind === 'spell-edict').length, 0, '人走了整片敕令散掉');
  });

  test('春风化雨：治疗友军 + 在中心留一汪灵雨（真的补灵气）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2)); // 3 期
    teachSpell(mage, spellOf('chun-feng-hua-yu')!);

    const ally = place2(s, 'A', 'qi-cultivator', 5, 7);
    ally.hp = 5;

    const qiBefore = qiAt(s, 5, 7);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'chun-feng-hua-yu',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const heal = 10 + 4 * getRank(byId(r.state, mage.id));
    assert.equal(byId(r.state, ally.id).hp, Math.min(maxHpOf(r.state, ally), 5 + heal), '治疗友军');

    const springs = marksOf(r.state).filter((m) => m.kind === 'spell-qi-spring');
    assert.equal(springs.length, 1, '只在中心留一汪，铺满整片会让灵气一步到顶');

    // 走到布设者自己的回合计一次，灵气真的涨了
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.ok(qiAt(cur, 5, 7) > qiBefore, `灵雨要真的补灵气：${qiBefore} → ${qiAt(cur, 5, 7)}`);
  });

  // ── 族 6 · 自身增益（2026-11-14）──────────────────
  //
  // 这一族最该守的是"**面板和结算是同一份数**"：状态里写加成、引擎不读，
  // 就会出现"按钮说 ×3、伤害一点没变"。所以每条都从真实入口取数：
  // 视野走 visionOf、射程/攻击次数走 attacksPerTurn、伤害走 computeDamage。

  test('灵目术：视野 +2、射程 +1（到期自动还回去）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('ling-mu-shu')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const visionBefore = visionOf(s, mage);
    const rangeBefore = effectiveRange(s, mage);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ling-mu-shu' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = byId(r.state, mage.id);
    assert.equal(visionOf(r.state, after), visionBefore + 2, '视野 +2');
    assert.equal(effectiveRange(r.state, after), rangeBefore + 1, '射程 +1');

    // 转两圈（自己的两个回合）：状态到期，加成自动消失
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(visionOf(cur, byId(cur, mage.id)), visionBefore, '到期后视野回到原值');
  });

  test('体术：攻击伤害 ×3（钩子层面精确、结算层面确实变高）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('ti-shu')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const hook = (state: GameState, u: any) =>
      CULTIVATION_HOOKS.modifyDamage!({
        state,
        attacker: u,
        defender: foe,
        damage: 100,
        armor: 0,
      } as any);

    const hookBefore = hook(s, byId(s, mage.id));
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ti-shu' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(hook(r.state, byId(r.state, mage.id)), hookBefore * 3, '钩子输出正好三倍');

    /*
     * 结算层面不断言"正好三倍"：`computeDamage` 在钩子之后还会加一段固定加成
     * （这段不该被乘）。所以这里只守"确实变高了"，精确性由上面那条钩子断言负责。
     */
    const dmgBefore = computeDamage(s, byId(s, mage.id), foe);
    const dmgAfter = computeDamage(r.state, byId(r.state, mage.id), byId(r.state, foe.id));
    assert.ok(dmgAfter > dmgBefore * 2, `体术要显著提高伤害：${dmgBefore} → ${dmgAfter}`);
  });

  test('天魔解体大法：掉四分之一生命上限，换来移动/攻击次数/溅射', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 4 期
    teachSpell(mage, spellOf('tian-mo-jie-ti')!);

    const moveBefore = movePower(s, mage);
    const attacksBefore = attacksPerTurn(s, mage);
    const hpBefore = mage.hp;
    const maxHp = maxHpOf(s, mage);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'tian-mo-jie-ti' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = byId(r.state, mage.id);
    assert.equal(after.hp, hpBefore - Math.round(maxHp * 0.25), '代价是四分之一生命上限');
    assert.equal(movePower(r.state, after), moveBefore + 2, '移动 +2');
    assert.equal(attacksPerTurn(r.state, after), attacksBefore + 1, '攻击次数 +1');
  });

  test('御风术：伤害额外加上本回合移动格数', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('yu-feng-shu')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const base = computeDamage(s, byId(s, mage.id), foe);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'yu-feng-shu' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 走了 3 格（引擎自己在 doMove 里累加 moveSpent）
    const caster = byId(r.state, mage.id);
    caster.moveSpent = 3;
    assert.equal(
      computeDamage(r.state, caster, byId(r.state, foe.id)),
      base + 3,
      '御风：移动了几格就加几点伤害',
    );
  });

  // ── 族 5 · 五行免耗（2026-11-14）──────────────────
  //
  // 守两个边界：**第 N 次还免、第 N+1 次照扣**，以及**关系不对时不生效**。
  // 免耗最容易出的两个 bug 是"计数器不清"（永远免）和"关系不判"（随便免）。

  test('小五行相生：相生才免，免完就照常扣灵力', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期：灵力上限 100
    teachSpell(mage, spellOf('xiao-wuxing-sheng')!);
    teachSpell(mage, spellOf('shi-fang-huo-hai')!); // 火，85
    teachSpell(mage, spellOf('yao')!); // 土，100
    // 垚 是范围法术，需要有敌人站在落点才放得出来
    const dummy = place2(s, 'B', 'militia', 5, 7);
    dummy.hp = 500;

    const cast = (state: GameState, id: string) =>
      applyAction(state, {
        type: 'HERO_SKILL',
        unitId: mage.id,
        skillId: id,
        targetX: 5,
        targetY: 7,
      });
    const mana = (state: GameState) => manaOf(byId(state, mage.id));

    let cur = s;
    const credit = cast(cur, 'xiao-wuxing-sheng');
    assert.ok(credit.ok, credit.ok ? '' : credit.reason);
    cur = credit.state;
    assert.equal(mana(cur), 100 - 30, '信用凭证本身要花钱');

    // 第一发五行：还没有起点，算合（否则这门法术要先花一发才有用）
    const first = cast(cur, 'shi-fang-huo-hai'); // 85 > 剩下的 70，不免就放不出来
    assert.ok(first.ok, first.ok ? '' : first.reason);
    cur = first.state;
    assert.equal(mana(cur), 70, '第一发免耗：85 点没扣，剩 70');

    // 第二发：火生土，相生成立
    const second = cast(cur, 'yao'); // 100 > 70，不免也放不出来
    assert.ok(second.ok, second.ok ? '' : second.reason);
    cur = second.state;
    assert.equal(mana(cur), 70, '第二发也免：额度用光为止');

    // 第三发：土 → 土，相生不成立（土生金），照常扣 100，灵力不够
    const third = cast(cur, 'yao');
    assert.equal(third.ok, false, '第 N+1 次必须照常扣灵力');
    assert.ok(third.ok ? '' : /灵力/.test(third.reason), `理由要说灵力：${third.ok ? '' : third.reason}`);
  });

  test('小五行相克：金克木连免两发，关系不对就停', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5));
    teachSpell(mage, spellOf('xiao-wuxing-ke')!);
    teachSpell(mage, spellOf('wan-ren-dao-shan')!); // 金，70
    teachSpell(mage, spellOf('bai-li-du-zhang')!); // 木，70（要有敌人才能放）
    const foe = place2(s, 'B', 'militia', 5, 7);
    foe.hp = 500;

    const mana = (state: GameState) => manaOf(byId(state, mage.id));
    const cast = (state: GameState, id: string) =>
      applyAction(state, {
        type: 'HERO_SKILL',
        unitId: mage.id,
        skillId: id,
        targetX: 5,
        targetY: 7,
      });

    let cur = cast(s, 'xiao-wuxing-ke').state;
    assert.equal(mana(cur), 70, '相克凭证 30');

    cur = cast(cur, 'wan-ren-dao-shan').state; // 金，起手免
    assert.equal(mana(cur), 70, '第一发（金）免');

    cur = cast(cur, 'bai-li-du-zhang').state; // 木，金克木
    assert.equal(mana(cur), 70, '第二发（木）也免，额度用光');

    // 木克土，再放金不成立 → 照常扣 70，正好扣光
    const after = cast(cur, 'wan-ren-dao-shan');
    assert.ok(after.ok, after.ok ? '' : after.reason);
    assert.equal(mana(after.state), 0, '关系不对就照常扣灵力');
  });

  // ── 族 7 · 攻击附加（2026-11-14）──────────────────

  test('炼化：伤害换修为并回血（按实际伤害算）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('lian-hua')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'lian-hua' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    caster.hp = 5;
    const expBefore = getExp(caster);
    const hpBefore = caster.hp;

    // 命中 20 点（模拟一次攻击落地）：修为 +40、回血 +10
    CULTIVATION_HOOKS.onUnitDamaged!({
      state: r.state,
      unit: byId(r.state, foe.id),
      amount: 20,
      source: caster,
      api: abilityApi,
    });
    assert.equal(getExp(byId(r.state, mage.id)), expBefore + 40, '按伤害的 2 倍入修为');
    assert.equal(byId(r.state, mage.id).hp, hpBefore + 10, '回复伤害的一半');

    // 只生效一次
    CULTIVATION_HOOKS.onUnitDamaged!({
      state: r.state,
      unit: byId(r.state, foe.id),
      amount: 20,
      source: byId(r.state, mage.id),
      api: abilityApi,
    });
    assert.equal(getExp(byId(r.state, mage.id)), expBefore + 40, '第二下不再结算');
  });

  test('溯因果：同类的其他单位一起挨同样一刀', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3));
    teachSpell(mage, spellOf('su-yin-guo')!);

    const hit = place2(s, 'B', 'militia', 6, 7);
    const sameA = place2(s, 'B', 'militia', 8, 7);
    const sameB = place2(s, 'B', 'militia', 9, 7);
    const other = place2(s, 'B', 'body-cultivator', 10, 7);
    for (const u of [hit, sameA, sameB, other]) u.hp = 500;

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'su-yin-guo' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    CULTIVATION_HOOKS.onUnitDamaged!({
      state: r.state,
      unit: byId(r.state, hit.id),
      amount: 20,
      source: byId(r.state, mage.id),
      api: abilityApi,
    });
    assert.equal(byId(r.state, sameA.id).hp, 480, '同类型的第一个也挨打');
    assert.equal(byId(r.state, sameB.id).hp, 480, '同类型的第二个也挨打');
    assert.equal(byId(r.state, other.id).hp, 500, '不同兵种不该被牵连');
  });

  // ── 族 9 · 资源经济（2026-11-14）──────────────────

  test('行万里：走过的格数换修为，换完清零（不能原地踏步刷）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('xing-wan-li')!);

    const caster = byId(s, mage.id);
    caster.moveSpent = 4;
    const expBefore = getExp(caster);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'xing-wan-li' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(getExp(byId(r.state, mage.id)), expBefore + 12, '4 格 × 3 点');
    assert.equal(byId(r.state, mage.id).moveSpent, 0, '换过就清零');

    // 再点一次：没走过路，拒绝且不扣灵力
    const manaBefore = manaOf(byId(r.state, mage.id));
    const again = applyAction(r.state, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'xing-wan-li' });
    assert.equal(again.ok, false, '这一回合没走过路就不该生效');
    assert.equal(manaOf(byId(r.state, mage.id)), manaBefore, '失败不扣灵力');
  });

  // ── 护盾 · 族 4（2026-11-14）────────────────────

  test('护体灵光：盾先挨打、盾甲加甲、碎盾那一击的溢出被吃掉', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 4 期
    teachSpell(mage, spellOf('hu-ti-ling-guang')!);

    const armorBefore = effectiveStats(s, mage).armor;
    const hpBefore = mage.hp;

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'hu-ti-ling-guang' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    const sh = shieldOf(caster)!;
    assert.equal(sh.hp, 30 + 10 * getRank(caster), '盾血 = 30 + 境界×10');
    assert.equal(effectiveStats(r.state, caster).armor, armorBefore + sh.armor, '盾有自己的护甲，要加上去');

    // 打 20 点：全被盾吃掉，本体一点血不掉
    abilityApi.hurt(r.state, caster, 20);
    assert.equal(byId(r.state, mage.id).hp, hpBefore, '本体不掉血');
    assert.equal(shieldOf(byId(r.state, mage.id))!.hp, sh.hp - 20, '盾血减少 20');
  });

  test('护体灵光：碎盾那一击的溢出不会穿透到本体', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3));
    teachSpell(mage, spellOf('hu-ti-ling-guang')!);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'hu-ti-ling-guang' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    const sh = shieldOf(caster)!;
    const hpBefore = caster.hp;

    // 一发打穿：溢出部分被吃掉，本体 0 伤害
    abilityApi.hurt(r.state, caster, sh.hp + 40);
    assert.equal(byId(r.state, mage.id).hp, hpBefore, '盾碎的那一击不穿透');
    assert.equal(shieldOf(byId(r.state, mage.id)), undefined, '盾没了');

    // 再挨一下：这次真的掉血
    abilityApi.hurt(r.state, byId(r.state, mage.id), 10);
    assert.equal(byId(r.state, mage.id).hp, hpBefore - 10, '之后再挨打就正常掉血');
  });

  test('牵引术：把敌人拖近，路上被占就停在上一格', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(2));
    teachSpell(mage, spellOf('qian-yin-shu')!);

    const foe = place2(s, 'B', 'militia', 6, 10); // 距离 5，正好在射程内
    foe.hp = 500;
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'qian-yin-shu',
      targetX: 6,
      targetY: 10,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(byId(r.state, foe.id).y, 7, '拖 3 格：10 → 7，停在施法者上面一格');
    assert.equal(byId(r.state, foe.id).hp, 500, '牵引术不造成伤害');

    // 再来一次，这次 (6,6) 上放个人挡路：拖不动了
    setMana(byId(r.state, mage.id), 999); // 补满灵力，第二次才放得出来
    const blocker = place2(r.state, 'A', 'militia', 6, 6);
    const again = applyAction(r.state, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'qian-yin-shu',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(again.ok, again.ok ? '' : again.reason);
    assert.equal(byId(again.state, foe.id).y, 7, '前面被占住了，一格都拖不动');
    assert.equal(byId(again.state, blocker.id).y, 6, '挡路的没被挤走');
  });

  // ── G6 复活 + 族 11（2026-11-14）──────────────────
  //
  // 这一组最重要的是：**免死之后境界/经验不能掉**（放回去的是同一个对象），
  // 以及**只能免一次**（否则等于无限兵源）。

  test('主角光环：免死一次，原地半血，境界与经验一点不掉', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100
    teachSpell(mage, spellOf('zhu-jiao-guang-huan')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'zhu-jiao-guang-huan' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const caster = byId(r.state, mage.id);
    const rankBefore = getRank(caster);
    const expBefore = getExp(caster);
    const maxHp = maxHpOf(r.state, caster);

    // 让它在原位被打死
    abilityApi.killUnit(r.state, caster, byId(r.state, foe.id), '测试击杀');
    const back = r.state.units.find((u) => u.id === mage.id);
    assert.ok(back, '复活后要回到场上');
    assert.equal(back!.hp, Math.round(maxHp * 0.5), '半血站起');
    assert.equal(getRank(back!), rankBefore, '境界不能掉');
    assert.equal(getExp(back!), expBefore, '经验不能掉');
    assert.equal(back!.x, 6, '原地复活');

    // 再死一次：这次真的没了
    abilityApi.killUnit(r.state, back!, byId(r.state, foe.id), '第二次击杀');
    assert.ok(!r.state.units.some((u) => u.id === mage.id), '护命符只生效一次');
  });

  test('替死转生：在凶手的位置站起来', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('ti-si-zhuan-sheng')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ti-si-zhuan-sheng' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    abilityApi.killUnit(r.state, byId(r.state, mage.id), byId(r.state, foe.id), '测试击杀');
    const back = r.state.units.find((u) => u.id === mage.id)!;
    assert.equal(back.x, 6, '落在凶手的位置（x）');
    assert.equal(back.y, 7, '落在凶手的位置（y）');
  });

  test('忘川逆流：把阵亡的同伴以半血唤回，一条记录只能唤一次', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6)); // 7 期，灵力 110
    teachSpell(mage, spellOf('wang-chuan-ni-liu')!);

    // 手动记一条"刚阵亡的同伴"（rules 会在动作清算时写，这里直接造一条）
    s.fallen = [{ owner: 'A', type: 'qi-cultivator', x: 5, y: 5, turn: s.turn }];
    const before = s.units.filter((u) => u.type === 'qi-cultivator').length;

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'wang-chuan-ni-liu' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.filter((u) => u.type === 'qi-cultivator').length;
    assert.equal(after, before + 1, '召唤出一个同类形体');
    assert.equal(r.state.fallen![0]!.revived, true, '记录要打上"已唤回"');

    // 再放一次：没有可唤的人了
    const again = applyAction(r.state, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'wang-chuan-ni-liu' });
    assert.equal(again.ok, false, '一条记录只能唤一次');
  });

  test('撒豆成兵：召出三个仆役，本回合不能行动', () => {
    const { s } = spellScene();
    // 挪到空地上：宗门附近四周都是建筑，站不下三个
    const mage = place2(s, 'A', 'qi-cultivator', 10, 10);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('sa-dou-cheng-bing')!);

    const before = s.units.filter((u) => u.type === 'cultivation-servant').length;
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'sa-dou-cheng-bing' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const servants = r.state.units.filter((u) => u.type === 'cultivation-servant');
    assert.equal(servants.length, before + 3, '召出 3 个');
    assert.ok(servants.every((u) => u.moved && u.acted), '召出来的本回合不能动');
  });

  // ── 族 8 · 绑定（2026-11-14）──────────────────────

  test('替劫灵身：挨打时伤害转给灵身，本体不掉血', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('ti-jie-ling-shen')!);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ti-jie-ling-shen' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    const decoyId = caster.custom!['lingShen'] as string;
    const decoy = r.state.units.find((u) => u.id === decoyId)!;
    assert.ok(decoy, '灵身要在场上');

    const hpBefore = caster.hp;
    const decoyBefore = decoy.hp; // 先存数：decoy 是同一个对象的活引用，扣血后读的就是新值
    abilityApi.hurt(r.state, caster, 20);
    assert.equal(byId(r.state, mage.id).hp, hpBefore, '本体不掉血');
    assert.equal(byId(r.state, decoyId).hp, decoyBefore - 20, '伤害落在灵身身上');
  });

  test('化身分神：造出能行动的分身，到期自己消散', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 10, 10);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100
    teachSpell(mage, spellOf('hua-shen-fen-shen')!);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'hua-shen-fen-shen' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const clone = r.state.units.find((u) => u.type === 'cultivation-clone');
    assert.ok(clone, '分身要造出来');
    assert.equal(clone!.custom?.['cloneOf'], mage.id, '分身要记住本体');

    // 转一圈（自己的回合末）不该消失，第二圈才该走
    let cur = applyAction(r.state, { type: 'END_TURN' }).state; // → B
    cur = applyAction(cur, { type: 'END_TURN' }).state; // → A（B 的回合末不管它）
    assert.ok(cur.units.some((u) => u.type === 'cultivation-clone'), '第一回合还在');
    cur = applyAction(cur, { type: 'END_TURN' }).state; // → B
    cur = applyAction(cur, { type: 'END_TURN' }).state; // → A，A 的回合末它已经活了 2 次
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state; // 第 3 次回合末
    assert.ok(!cur.units.some((u) => u.type === 'cultivation-clone'), '到期消散');
  });

  test('众妙之门：立起来的门每回合给半径内的修士添修为', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 10, 10);
    setCultivationExp(mage, expForRank(7)); // 8 期，灵力 120
    teachSpell(mage, spellOf('zhong-miao-zhi-men')!);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'zhong-miao-zhi-men' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.ok(
      r.state.units.some((u) => u.type === 'cultivation-miao-men'),
      '门是一个建筑单位',
    );

    const expBefore = getExp(byId(r.state, mage.id));
    let cur = applyAction(r.state, { type: 'END_TURN' }).state; // → B
    cur = applyAction(cur, { type: 'END_TURN' }).state; // → A 的回合开始
    assert.ok(getExp(byId(cur, mage.id)) > expBefore, '门要给修士添修为');
  });

  test('魂灯：主人倒下时在灯的位置重生，灯随之熄灭', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 10, 10);
    setCultivationExp(mage, expForRank(3)); // 4 期，灵力 80
    teachSpell(mage, spellOf('hun-deng')!);
    const foe = place2(s, 'B', 'militia', 8, 8);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'hun-deng' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    const lampId = (caster.custom!['hunDeng'] as { id: string }).id;
    const lamp = r.state.units.find((u) => u.id === lampId)!;
    assert.ok(lamp, '灯要立起来');
    const lampPos = { x: lamp.x, y: lamp.y };

    abilityApi.killUnit(r.state, caster, byId(r.state, foe.id), '测试击杀');
    const back = r.state.units.find((u) => u.id === mage.id);
    assert.ok(back, '魂魄被灯接住');
    assert.equal(back!.x, lampPos.x, '在灯的位置重生（x）');
    assert.equal(back!.y, lampPos.y, '在灯的位置重生（y）');
    assert.ok(!r.state.units.some((u) => u.id === lampId), '灯用掉了就熄灭');
  });

  // ── 族 10 · 转化 / 策反（2026-11-14）──────────────
  //
  // 五条只差"什么时候变"。这一组守的是：**变了之后真的是你的兵**
  // （owner 换了、本回合不能再动），以及境界技能不丢（同一个人）。

  test('心魔种道：下一次受伤当场倒戈，且本回合不能再动', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('xin-mo-zhong-dao')!);
    const foe = place2(s, 'B', 'body-cultivator', 6, 7);
    setCultivationExp(foe, expForRank(3)); // 敌方修士也有境界，倒戈后要保留

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'xin-mo-zhong-dao',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(byId(r.state, foe.id).owner, 'B', '种下去还没发作');

    const rankBefore = getRank(byId(r.state, foe.id));
    abilityApi.hurt(r.state, byId(r.state, foe.id), 10);
    const turned = byId(r.state, foe.id);
    assert.equal(turned.owner, 'A', '受伤后倒戈');
    assert.equal(getRank(turned), rankBefore, '境界保留');
    assert.ok(turned.moved && turned.acted, '倒戈当回合不能再动');
  });

  test('胎中之谜：数够回合自己倒戈', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('tai-zhong-zhi-mi')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'tai-zhong-zhi-mi',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    /*
     * 倒计时只在**目标的回合开始**减 1（`onTurnStart` 里判了 `u.owner === player`），
     * 一回合 = 两个 END_TURN，所以第 5 个 END_TURN 才走到第 3 次 B 的回合开始。
     */
    let cur = r.state;
    for (let i = 0; i < 4; i++) {
      cur = applyAction(cur, { type: 'END_TURN' }).state;
    }
    assert.equal(byId(cur, foe.id).owner, 'B', '还没数够（才过两轮减 2）');
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(byId(cur, foe.id).owner, 'A', '第三次轮到 B 时倒戈');
  });

  test('酆都鬼蜮：死在这片地上的敌人变成我方鬼卒', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8)); // 9 期，灵力 130
    teachSpell(mage, spellOf('feng-du-gui-yu')!);
    const foe = place2(s, 'B', 'militia', 5, 7);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'feng-du-gui-yu',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    abilityApi.killUnit(r.state, byId(r.state, foe.id), byId(r.state, mage.id), '测试击杀');
    const risen = byId(r.state, foe.id);
    assert.ok(risen, '不该真的死掉');
    assert.equal(risen!.owner, 'A', '变成鬼卒');
    assert.ok(risen!.hp > 0, '以半血站起来');
  });

  test('道化魔染：染满两层就倒戈', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(7)); // 8 期，灵力 120
    teachSpell(mage, spellOf('dao-hua-mo-ran')!);
    const foe = place2(s, 'B', 'militia', 5, 7);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'dao-hua-mo-ran',
      targetX: 5,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 自己的回合开始染一层（一回合 = 两个 END_TURN）
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(byId(cur, foe.id).owner, 'B', '第一层还没倒戈');
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(byId(cur, foe.id).owner, 'A', '第二层倒戈');
  });

  test('血脉侵蚀：被侵蚀倒下的人不是死，是倒戈', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100（这一发要 95）
    teachSpell(mage, spellOf('xue-mai-qin-shi')!);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 5; // 残血：一发侵蚀就够

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'xue-mai-qin-shi',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // B 的回合开始侵蚀一次（一回合 = 两个 END_TURN）
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    const after = byId(cur, foe.id);
    assert.ok(after, '不该真的死掉');
    assert.equal(after!.owner, 'A', '侵蚀倒下即倒戈');
    assert.ok(after!.hp > 0, '留一口气');
  });

  // ── 簇 C · 规则豁免（2026-11-14）──────────────────

  test('大道三千：学法术不再受流派限制', () => {
    const { s } = spellScene();
    const body = place2(s, 'A', 'body-cultivator', 6, 5);
    setCultivationExp(body, expForRank(4)); // 5 期，灵力 90
    teachSpell(body, spellOf('dao-san-qian')!);
    // 假装这门已经研发过（F 步：往藏经阁书架放那本书），好让闸走到"流派"那一道
    const lib = s.units.find((u) => u.type === 'cultivation-scripture-pavilion')!;
    addItem(s, lib, 'book:palm-thunder', { slot: 'book' });
    const swordOnly = { ...spellOf('palm-thunder')!, schools: ['sword-cultivator'] };

    const before = spellLearnProblem(s, body, swordOnly) ?? '';
    assert.ok(before.includes('学得会'), `体修学剑修的法术要被拦住：${before}`);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: body.id, skillId: 'dao-san-qian' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = spellLearnProblem(r.state, byId(r.state, body.id), swordOnly) ?? '';
    /*
     * 只断言"流派那道闸没了"：后面还有藏经阁、法术位两道闸，
     * 这个场景里不一定站对地方，所以不断言整条为 null。
     */
    assert.ok(!after.includes('学得会'), `参过大道三千就不该再被流派拦：${after}`);
  });

  test('一元复始：把身上的状态与加成一次清空', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 4 期
    teachSpell(mage, spellOf('yi-yuan-fu-shi')!);
    // 2026-12-04：`putStatus` 加了 `state`，`rootFor` 只收三参数的口子
    rootFor((u, k, n) => abilityApi.putStatus(s, u, k, n), mage, 2);
    assert.ok(isRooted(mage), '先挂个定身');

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'yi-yuan-fu-shi' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.ok(!isRooted(byId(r.state, mage.id)), '清空之后不再被定身');
  });

  test('诸邪辟易：免疫减益期间挂不上麻痹与定身', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('zhu-xie-bi-yi')!);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'zhu-xie-bi-yi' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    /*
     * 2026-12-04 第 11 步：`stunFor` / `rootFor` 改成走 `putStatus`
     * （以前它们自己直写 `u.status[...]`，绕过了免疫判断）。
     * 这条用例现在验的是**真路径**：如果 putStatus 不挡负面，
     * 下面两条断言就会红。
     */
    const put = (u: Unit, k: string, n: number) => abilityApi.putStatus(r.state, u, k, n);
    stunFor(put, caster, 2);
    rootFor(put, caster, 2);
    assert.ok(!isStunned(caster), '麻痹挂不上');
    assert.ok(!isRooted(caster), '定身挂不上');

    /*
     * 2026-12-04 第 11 步新验的：**中毒、灼烧这类核心状态也该被挡**。
     *
     * 以前诸邪辟易只在 `stunFor` / `rootFor` / `timedStatusFor` 三处判断，
     * 而中毒走的是核心的 `putStatusOn`——说明上写着"免疫减益"，
     * 实际一条核心负面都挡不住。
     */
    for (const key of ['poison', 'burn', 'curse', 'slow']) {
      assert.equal(abilityApi.putStatus(r.state, caster, key, 3), false, `负面「${key}」该被诸邪辟易挡住`);
    }
    // 增益不该被挡：挡了会变成"开了诸邪辟易就吃不了药"
    assert.equal(abilityApi.putStatus(r.state, caster, 'spell-ti-shu', 2), true, '增益「体术」照常贴得上');
  });

  test('破碎虚空：射程拉满、攻击次数翻倍', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6)); // 7 期，灵力 110
    teachSpell(mage, spellOf('po-sui-xu-kong')!);

    const attacksBefore = attacksPerTurn(s, mage);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'po-sui-xu-kong' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    assert.equal(attacksPerTurn(r.state, caster), attacksBefore * 2, '攻击次数 ×2');
    assert.ok(effectiveRange(r.state, caster) >= 90, '射程拉到全图');
  });

  test('穷极：隔着大半张图也能打到', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 3, 3);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100
    teachSpell(mage, spellOf('qiong-ji')!);
    const foe = place2(s, 'B', 'militia', 12, 12); // 曼哈顿距离 18
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'qiong-ji',
      targetX: 12,
      targetY: 12,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const dmg = 20 + 8 * getRank(byId(r.state, mage.id));
    assert.equal(byId(r.state, foe.id).hp, 500 - dmg, '全图范围内照常结算伤害');
  });

  test('天下皆白：别人的伤害随回合数放大，施法者豁免', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(7)); // 8 期，灵力 120
    teachSpell(mage, spellOf('tian-xia-jie-bai')!);
    const foe = place2(s, 'B', 'militia', 6, 7);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'tian-xia-jie-bai' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    const enemy = byId(r.state, foe.id);

    // 把回合数推到 20：倍率 = 20 × 0.1 = 2
    r.state.turn = 20;
    const enemyHitsMage = computeDamage(r.state, enemy, caster);
    const mageHitsEnemy = computeDamage(r.state, caster, enemy);

    // 关掉法术对照一次
    caster.status = { ...(caster.status ?? {}) };
    delete caster.status['spell-white'];
    const enemyHitsMageOff = computeDamage(r.state, enemy, caster);

    assert.equal(enemyHitsMage, enemyHitsMageOff * 2, '别人的伤害 ×2（回合 20 × 0.1）');
    r.state.turn = 20;
    assert.ok(mageHitsEnemy > 0, '施法者自己的伤害照旧');
  });

  test('平等图腾：境界取视野内敌方最高，离开视野掉回 0', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期
    teachSpell(mage, spellOf('ping-deng-tu-teng')!);
    const ally = place2(s, 'A', 'body-cultivator', 6, 6);
    setCultivationExp(ally, 0); // 从 0 期开始，便于看"抬上去"

    /*
     * 两个敌人是**为了验连锁**：
     *   近处 4 期（起手视野就看得见）→ 境界先抬到 4 → 视野跟着变大（+4）
     *   → 才看得见 7 格外的 8 期 → 境界再抬到 8。
     * 如果只放一个 3 格内的 8 期，一次就抬满了，证明不了"涨了视野再涨境界"。
     */
    const near = place2(s, 'B', 'sword-cultivator', 6, 8); // 距离 2
    setCultivationExp(near, expForRank(3)); // 4 期
    const far = place2(s, 'B', 'sword-cultivator', 6, 13); // 距离 7，起手视野看不到
    setCultivationExp(far, expForRank(7)); // 8 期
    const rankStrong = getRank(byId(s, far.id));
    assert.equal(getRank(byId(s, ally.id)), 0, '起手是 0 期');

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ping-deng-tu-teng' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 转一圈到自己的回合开始：境界按视野内的强敌刷新
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(getRank(byId(cur, ally.id)), rankStrong, '境界被抬到视野内最强的那个');

    // 把两个敌人都挪到看不见的地方：下一次刷新掉回 0
    for (const id of [near.id, far.id]) {
      const u = byId(cur, id);
      u.x = 15;
      u.y = 15;
    }
    let after = applyAction(cur, { type: 'END_TURN' }).state;
    after = applyAction(after, { type: 'END_TURN' }).state;
    assert.equal(getRank(byId(after, ally.id)), 0, '视野里没有强敌就掉回 0 期');
  });

  test('绝地天通：敌方在术中期间产不出修士', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6)); // 7 期，灵力 110
    teachSpell(mage, spellOf('jue-di-tian-tong')!);
    const camp = place2(s, 'B', 'militia', 8, 8);

    const blockedBefore = CULTIVATION_HOOKS.produceBlocked?.({
      state: s,
      source: { kind: 'camp', camp },
      target: s.unitTypes['qi-cultivator']!,
    });
    assert.equal(blockedBefore ?? null, null, '没放之前不受影响');

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'jue-di-tian-tong' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const blocked = CULTIVATION_HOOKS.produceBlocked?.({
      state: r.state,
      source: { kind: 'camp', camp: byId(r.state, camp.id) },
      target: r.state.unitTypes['qi-cultivator']!,
    });
    assert.ok((blocked ?? '').includes('绝地天通'), `要说明是绝地天通挡的：${blocked}`);

    // 非修士不受影响
    const militiaOk = CULTIVATION_HOOKS.produceBlocked?.({
      state: r.state,
      source: { kind: 'camp', camp: byId(r.state, camp.id) },
      target: r.state.unitTypes['militia']!,
    });
    assert.equal(militiaOk ?? null, null, '只封修士，不封普通兵');
  });

  test('法相天地：放大到 2×2；撑不下就卡住、动不了，腾出来就解开', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 10, 10);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100
    teachSpell(mage, spellOf('fa-xiang-tian-di')!);
    // 下面那一格先占住：2×2 撑不开
    const blocker = place2(s, 'A', 'militia', 11, 11);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'fa-xiang-tian-di' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const giant = byId(r.state, mage.id);
    assert.equal(footprintOf(r.state, giant), 2, '长到 2×2');
    assert.ok(coversTile(r.state, giant, 11, 10), '多出来的格子也算它占的');
    assert.equal(movePower(r.state, giant), 0, '撑不下 → 不能移动');

    // 挡路的走开：下一次刷新自动解开
    const b = byId(r.state, blocker.id);
    b.x = 14;
    b.y = 14;
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    const free = byId(cur, mage.id);
    assert.ok(movePower(cur, free) > 0, '腾出空位后能动了');
  });

  // ── 簇 B · 输入通道（2026-11-14）──────────────────

  test('G5 输入通道：需要填值的法术，空着填会被拒', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('ding-tou-qi-jian-shu')!);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.age = 30;

    const noInput = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'ding-tou-qi-jian-shu',
      targetX: 6,
      targetY: 7,
    });
    assert.equal(noInput.ok, false, '不填就不该放出去');
    assert.ok(
      (noInput.ok ? '' : noInput.reason).includes('填'),
      `理由要说清楚要填什么：${noInput.ok ? '' : noInput.reason}`,
    );
  });

  test('钉头七箭书：猜中年龄重创并钉住，猜错只擦到', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期
    teachSpell(mage, spellOf('ding-tou-qi-jian-shu')!);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 500;
    foe.age = 30;

    const wrong = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'ding-tou-qi-jian-shu',
      targetX: 6,
      targetY: 7,
      input: '20',
    });
    assert.ok(wrong.ok, wrong.ok ? '' : wrong.reason);
    const dmg = 50 + 12 * getRank(byId(wrong.state, mage.id));
    assert.equal(byId(wrong.state, foe.id).hp, 500 - Math.round(dmg * 0.2), '猜错只吃两成');
    assert.ok(!isRooted(byId(wrong.state, foe.id)), '猜错不钉住');

    setMana(byId(wrong.state, mage.id), 999); // 补满灵力，第二发才放得出来
    const right = applyAction(wrong.state, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'ding-tou-qi-jian-shu',
      targetX: 6,
      targetY: 7,
      input: '30',
    });
    assert.ok(right.ok, right.ok ? '' : right.reason);
    assert.equal(byId(right.state, foe.id).hp, 500 - Math.round(dmg * 0.2) - dmg, '猜中吃满');
    assert.ok(isRooted(byId(right.state, foe.id)), '猜中钉住');
  });

  test('斩仙飞刀：记录三回合后落刀，挪开就落空', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100
    teachSpell(mage, spellOf('zhan-xian-fei-dao')!);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'zhan-xian-fei-dao',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(byId(r.state, foe.id).hp, 500, '刚记下时不动刀');

    // 三个自己的回合（一回合 = 两个 END_TURN）
    let cur = r.state;
    for (let i = 0; i < 6; i++) cur = applyAction(cur, { type: 'END_TURN' }).state;
    const dmg = 40 + 10 * getRank(byId(cur, mage.id));
    assert.equal(byId(cur, foe.id).hp, 500 - dmg, '三回合后刀落');

    // 再来一次，这次让目标跑开
    const again = applyAction(cur, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'zhan-xian-fei-dao',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(again.ok, again.ok ? '' : again.reason);
    const runner = byId(again.state, foe.id);
    const hpBefore = runner.hp;
    runner.x = 10;
    runner.y = 10;
    let cur2 = again.state;
    for (let i = 0; i < 6; i++) cur2 = applyAction(cur2, { type: 'END_TURN' }).state;
    assert.equal(byId(cur2, foe.id).hp, hpBefore, '离记录点太远就落空');
  });

  test('呼名落马术：报兵种名，全场同种敌人一起落马', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期
    teachSpell(mage, spellOf('hu-ming-luo-ma-shu')!);
    const a = place2(s, 'B', 'militia', 4, 4);
    const b = place2(s, 'B', 'militia', 9, 9);
    const other = place2(s, 'B', 'body-cultivator', 8, 8);
    for (const u of [a, b, other]) u.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'hu-ming-luo-ma-shu',
      input: '民兵',
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const dmg = 12 + 3 * getRank(byId(r.state, mage.id));
    assert.equal(byId(r.state, a.id).hp, 500 - dmg, '第一个民兵落马');
    assert.equal(byId(r.state, b.id).hp, 500 - dmg, '远处的民兵也落马');
    assert.equal(byId(r.state, other.id).hp, 500, '别的兵种不受影响');
    assert.ok(isRooted(byId(r.state, a.id)), '落马就是定身');

    // 叫一个不存在名字：失败且不扣灵力
    const manaBefore = manaOf(byId(r.state, mage.id));
    const miss = applyAction(r.state, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'hu-ming-luo-ma-shu',
      input: '凤凰',
    });
    assert.equal(miss.ok, false, '叫不中就不该空放');
    assert.equal(manaOf(byId(r.state, mage.id)), manaBefore, '失败不扣灵力');
  });

  // ── 簇 D · 效果转移（2026-11-14）──────────────────

  test('张冠李戴：冲你来的伤害全部落到替身头上，替身死了就还给你', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6)); // 7 期，灵力上限 110（这一发要 95）
    teachSpell(mage, spellOf('zhang-guan-li-dai')!);
    setMana(mage, 999);
    const decoy = place2(s, 'B', 'militia', 6, 7);
    decoy.hp = 500;
    const attacker = place2(s, 'B', 'body-cultivator', 5, 7);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'zhang-guan-li-dai',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    const hpBefore = caster.hp;

    // 有人打施法者：伤害落到替身
    abilityApi.hurt(r.state, caster, 20, { source: byId(r.state, attacker.id) });
    assert.equal(byId(r.state, mage.id).hp, hpBefore, '本体不掉血');
    assert.equal(byId(r.state, decoy.id).hp, 480, '替身挨了这 20 点');

    // 替身被打死之后，转移自动失效
    abilityApi.killUnit(r.state, byId(r.state, decoy.id), byId(r.state, attacker.id), '测试击杀');
    abilityApi.hurt(r.state, byId(r.state, mage.id), 10);
    assert.equal(byId(r.state, mage.id).hp, hpBefore - 10, '替身没了就还给自己');
  });

  test('张冠李戴：法术挑的目标也会被换掉（定身转到替身身上）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6));
    teachSpell(mage, spellOf('zhang-guan-li-dai')!);
    setMana(mage, 999);
    const decoy = place2(s, 'B', 'militia', 6, 7);
    decoy.hp = 500;

    // 敌方也来一个修士，用元磁神光（麻痹）打施法者
    const foe = place2(s, 'B', 'qi-cultivator', 6, 8);
    setCultivationExp(foe, expForRank(4));
    teachSpell(foe, spellOf('yuan-ci-shen-guang')!);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'zhang-guan-li-dai',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    r.state.current = 'B'; // 轮到敌方出手（否则"只能给自己人下命令"）
    const hit = applyAction(r.state, {
      type: 'HERO_SKILL',
      unitId: foe.id,
      skillId: 'yuan-ci-shen-guang',
      targetX: 6,
      targetY: 5, // 指向施法者（A 的修士）
    });
    assert.ok(hit.ok, hit.ok ? '' : hit.reason);
    assert.ok(!isStunned(byId(hit.state, mage.id)), '本体不该被麻痹');
    assert.ok(isStunned(byId(hit.state, decoy.id)), '麻痹转到替身身上');
  });

  // ── 簇 A · 时间与序列（2026-11-14，先做四条）────────

  test('一颗金丹：把这一回合的行动额度全还回来，整场只能用一次', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('yi-ke-jin-dan')!);
    setMana(mage, 999);
    // 先把这一回合"花光"：走过、打过、额度清空
    mage.moved = true;
    mage.acted = true;
    mage.moveSpent = 2;
    mage.attacksLeft = 0;

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'yi-ke-jin-dan' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const u = byId(r.state, mage.id);
    assert.equal(u.moved, false, '当作没走');
    assert.equal(u.acted, false, '当作没出手');
    assert.equal(u.moveSpent, 0, '脚程清零');
    assert.ok((u.attacksLeft ?? 0) > 0, '攻击次数回满');

    // 第二次：整场只能吞一次
    setMana(byId(r.state, mage.id), 999);
    r.state.current = 'A';
    const again = applyAction(r.state, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'yi-ke-jin-dan' });
    assert.equal(again.ok, false, '一颗金丹只能用一次');
  });

  test('缩地成寸：落点记下后，下一回合瞬移过去', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 4 期，灵力 80
    teachSpell(mage, spellOf('suo-di-cheng-cun')!);
    setMana(mage, 999);

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'suo-di-cheng-cun',
      targetX: 8,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(byId(r.state, mage.id).x, 6, '当回合不动');

    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.equal(byId(cur, mage.id).x, 8, '下一回合开始就到位');
    assert.equal(byId(cur, mage.id).y, 5, '纵坐标也对');
  });

  test('天外飞仙：蓄力一回合，下一回合移动力拉满', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('tian-wai-fei-xian')!);
    setMana(mage, 999);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'tian-wai-fei-xian' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const before = movePower(r.state, byId(r.state, mage.id));

    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.ok(movePower(cur, byId(cur, mage.id)) > before + 50, '下一回合一步千里');
  });

  test('苍蜣登阶：每 5 回合检定一次，还活着就长修为', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期
    teachSpell(mage, spellOf('cang-qiang-deng-jie')!);
    setMana(mage, 999);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'cang-qiang-deng-jie' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const expBefore = getExp(byId(r.state, mage.id));

    /*
     * 修士每回合本来就会涨修为（打坐/传承），所以只能比**增量差**：
     * 普通回合涨多少 vs 第 5 回合涨多少，差的正好是检定的那一份。
     */
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    const passive = getExp(byId(cur, mage.id)) - expBefore;
    assert.ok(passive >= 0, '没到第 5 回合，只有日常增长');

    // 2026-12-18 第 8 节：苍蜣登阶按「轮」分批（state.round）——这里设的也应是 round
    cur.round = 5;
    const expAt5 = getExp(byId(cur, mage.id));
    let at5 = applyAction(cur, { type: 'END_TURN' }).state;
    at5 = applyAction(at5, { type: 'END_TURN' }).state;
    const onCheck = getExp(byId(at5, mage.id)) - expAt5;
    assert.equal(onCheck - passive, 15, '第 5 回合多出检定的那 15 点');
  });

  // ── 世界阴面（2026-11-14）────────────────────────

  test('世界阴面：第一发法术才建图，尺寸与阳面一致、全境阴影乱流', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6)); // 7 期，灵力 110
    mage.extraSkills = [...(mage.extraSkills ?? []), XU_KONG_FANG_ZHU_SKILL]; // 虚空放逐只能靠境界领悟（6 级）
    setMana(mage, 999);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 500;

    assert.ok(!s.boards?.['shadow-world'], '没人碰它之前不建图');

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'xu-kong-fang-zhu',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const board = r.state.boards!['shadow-world'];
    assert.ok(board, '第一发就把它建出来');
    assert.equal(board.w, r.state.w, '宽和阳面一样');
    assert.equal(board.h, r.state.h, '高和阳面一样');
    assert.ok(board.tiles.every((t) => t.terrain === 'shadow'), '全境阴影乱流');

    const banished = byId(r.state, foe.id);
    assert.equal(banished.board, 'shadow-world', '人已经在阴面了');
    assert.ok(!r.state.units.some((u) => u.id === foe.id && (u.board ?? 'earth') === 'earth'), '阳面那格空出来了');
  });

  test('世界阴面：每回合被撕一次，三回合后自己爬回阳面', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6));
    mage.extraSkills = [...(mage.extraSkills ?? []), XU_KONG_FANG_ZHU_SKILL]; // 虚空放逐只能靠境界领悟（6 级）
    setMana(mage, 999);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'xu-kong-fang-zhu',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // B 的回合开始被撕一次（一回合 = 两个 END_TURN）
    let cur = applyAction(r.state, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    const afterOne = byId(cur, foe.id);
    assert.equal(afterOne.board, 'shadow-world', '还在阴面');
    assert.equal(afterOne.hp, 500 - 6, '被乱流撕掉 6 点（真伤）');

    // 再转两轮：三回合到了就回来
    for (let i = 0; i < 4; i++) cur = applyAction(cur, { type: 'END_TURN' }).state;
    const back = byId(cur, foe.id);
    assert.equal(back.board ?? 'earth', 'earth', '回到阳面');
    assert.ok(back.hp < 500, '阴面的伤不会白挨');
  });

  test('世界阴面：阴影乱流每轮（round）掉一次，不是每次行动（turn）', () => {
    /*
     * 2026-12-20 R1 / E 步：阴影乱流的掉血是 `shadow` 地形自己的 `hooks.onTurnStart`。
     * 引擎在「当前玩家的回合开始」扫脚下地形有钩子的单位——每个单位每轮（round，
     * 走完一席到下一席的一圈）只挨一次，不是按行动序号 turn 每只手都挨。
     * 两人局各放一个兵在阴面，一轮（2 次 END_TURN）后每人各掉 6（不是 12）。
     */
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(6));
    mage.extraSkills = [...(mage.extraSkills ?? []), XU_KONG_FANG_ZHU_SKILL]; // 虚空放逐只能靠境界领悟（6 级）
    setMana(mage, 999);
    const foe = place2(s, 'B', 'militia', 6, 7);
    foe.hp = 500;
    const ally = place2(s, 'A', 'body-cultivator', 5, 5);
    ally.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL', unitId: mage.id, skillId: 'xu-kong-fang-zhu', targetX: 6, targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    // 把 A 自己的兵也放到阴面（先确保阴面图建出来了）
    const cur0 = r.state;
    const a = byId(cur0, ally.id);
    a.board = 'shadow-world';
    a.x = 2; a.y = 2;

    // 两人局：一轮 = 2 次 END_TURN
    let cur = applyAction(cur0, { type: 'END_TURN' }).state;
    cur = applyAction(cur, { type: 'END_TURN' }).state;
    const foe1 = byId(cur, foe.id);
    const a1 = byId(cur, ally.id);
    assert.equal(foe1.hp, 500 - 6, 'B 的兵这一轮只掉 6（每 round 一次）');
    assert.equal(a1.hp, 500 - 6, 'A 的兵这一轮也只掉 6（每 round 一次）');
  });

  // ── 冥天大梦（2026-11-14）────────────────────────

  test('冥天大梦：被困的人走不出圈，外面的人可以进来', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8)); // 9 期，灵力 130
    teachSpell(mage, spellOf('ming-tian-da-meng')!);
    setMana(mage, 999);
    const ally = place2(s, 'A', 'body-cultivator', 6, 6);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ming-tian-da-meng' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const trapped = byId(r.state, ally.id);

    // 圈内可以走，圈外不行（半径 3，圆心在施法者）
    assert.equal(
      CULTIVATION_HOOKS.canEnterTile!({ state: r.state, unit: trapped, x: 7, y: 6 }),
      true,
      '圈内可以走',
    );
    assert.equal(
      CULTIVATION_HOOKS.canEnterTile!({ state: r.state, unit: trapped, x: 9, y: 9 }),
      false,
      '圈外走不过去',
    );
    // 没被困的人不受限制
    const outsider = place2(r.state, 'B', 'militia', 2, 2);
    assert.equal(
      CULTIVATION_HOOKS.canEnterTile!({ state: r.state, unit: outsider, x: 9, y: 9 }),
      true,
      '圈外的人随便走',
    );
  });

  test('冥天大梦：打死施术者，梦里的人回到入梦那一刻，施术者自己也被拉回来', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8));
    teachSpell(mage, spellOf('ming-tian-da-meng')!);
    setMana(mage, 999);
    const ally = place2(s, 'A', 'body-cultivator', 6, 6);
    ally.hp = 30;
    const killer = place2(s, 'B', 'militia', 6, 8);

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ming-tian-da-meng' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 梦里被打了一顿、还挪了位置
    const a = byId(r.state, ally.id);
    a.hp = 5;
    a.x = 7;
    a.y = 6;
    const hpBefore = 30;

    // 打死施术者
    abilityApi.killUnit(r.state, byId(r.state, mage.id), byId(r.state, killer.id), '测试击杀');

    const back = byId(r.state, ally.id);
    assert.equal(back.hp, hpBefore, '血量回到入梦那一刻');
    assert.equal(back.x, 6, '位置也回到入梦那一刻（x）');
    assert.equal(back.y, 6, '位置也回到入梦那一刻（y）');
    assert.ok(r.state.units.some((u) => u.id === mage.id), '施术者自己也被拉回来');
  });

  test('冥天大梦：死在梦里的人不会因为梦醒而复活', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8));
    teachSpell(mage, spellOf('ming-tian-da-meng')!);
    setMana(mage, 999);
    const ally = place2(s, 'A', 'body-cultivator', 6, 6);
    const killer = place2(s, 'B', 'militia', 6, 8);
    ally.hp = 500;

    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'ming-tian-da-meng' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 先在梦里死一个（真死）
    abilityApi.killUnit(r.state, byId(r.state, ally.id), byId(r.state, killer.id), '测试击杀');
    assert.ok(!r.state.units.some((u) => u.id === ally.id), '梦里死了就是死了');

    // 再打死施术者：回滚不该把尸体也拉回来
    abilityApi.killUnit(r.state, byId(r.state, mage.id), byId(r.state, killer.id), '测试击杀');
    assert.ok(!r.state.units.some((u) => u.id === ally.id), '梦醒了也换不回已经死透的人');
  });

  // ── 烂柯棋局（2026-11-15）────────────────────────

  test('烂柯棋局：从盘上抹掉（不挡路、不挨打），到期原样回来', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力 90
    teachSpell(mage, spellOf('lan-ke-qi-ju')!);
    setMana(mage, 999);
    const ally = place2(s, 'A', 'body-cultivator', 6, 6);
    ally.hp = 22;
    setCultivationExp(ally, expForRank(2));

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'lan-ke-qi-ju',
      targetX: 6,
      targetY: 6,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.ok(!r.state.units.some((u) => u.id === ally.id), '盘上没有它了：不挡路也不挨打');
    assert.ok((r.state.timeGap ?? []).some((g) => g.unit.id === ally.id), '快照存在局上');

    // 三个自己的回合后回来
    let cur = r.state;
    for (let i = 0; i < 6; i++) cur = applyAction(cur, { type: 'END_TURN' }).state;
    const back = cur.units.find((u) => u.id === ally.id);
    assert.ok(back, '回来了');
    assert.equal(back!.x, 6, '回原位（x）');
    assert.equal(back!.y, 6, '回原位（y）');
    assert.equal(back!.hp, 22, '血量原样（快照复制回来）');
    assert.equal(getRank(back!), 3, '境界也原样');
  });

  test('烂柯棋局：归来时格子被占就把对方挤开', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4));
    teachSpell(mage, spellOf('lan-ke-qi-ju')!);
    setMana(mage, 999);
    const ally = place2(s, 'A', 'body-cultivator', 8, 5); // 射程 5 之内

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'lan-ke-qi-ju',
      targetX: 8,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 趁它不在，有人站到了那个格子上
    const squatter = place2(r.state, 'B', 'militia', 8, 5);

    let cur = r.state;
    for (let i = 0; i < 6; i++) cur = applyAction(cur, { type: 'END_TURN' }).state;
    const back = cur.units.find((u) => u.id === ally.id)!;
    const pushed = cur.units.find((u) => u.id === squatter.id);
    assert.equal(back.x, 8, '归位');
    assert.equal(back.y, 5, '归位');
    assert.ok(pushed, '对方只是被挤开，没有消失');
    assert.ok(pushed!.x !== 8 || pushed!.y !== 5, '对方被挪开了');
  });

  test('烂柯棋局：挤不开的人被时间乱流卷走', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4));
    teachSpell(mage, spellOf('lan-ke-qi-ju')!);
    setMana(mage, 999);
    const ally = place2(s, 'A', 'body-cultivator', 8, 5); // 射程 5 之内

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'lan-ke-qi-ju',
      targetX: 8,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    // 把落点的人和它周围两圈全站满：挤不开
    const squatter = place2(r.state, 'B', 'militia', 8, 5);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dy === 0) continue;
        place2(r.state, 'B', 'militia', 8 + dx, 5 + dy);
      }
    }

    let cur = r.state;
    for (let i = 0; i < 6; i++) cur = applyAction(cur, { type: 'END_TURN' }).state;
    assert.ok(!cur.units.some((u) => u.id === squatter.id), '挤不开就被时间乱流卷走');
    assert.ok(cur.units.some((u) => u.id === ally.id), '归来的那位站住了');
    assert.ok(
      (cur.log ?? []).some((l) => JSON.stringify(l).includes('时间乱流')),
      '战报要写清楚是被乱流卷走的',
    );
  });

  // ── 天衍四九（2026-11-15）────────────────────────

  test('天衍四九：再放一次回到存点，只回滚棋盘、账目照旧', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8)); // 9 期，灵力 130
    teachSpell(mage, spellOf('tian-yan-si-jiu')!);
    setMana(mage, 200);
    const ally = place2(s, 'A', 'body-cultivator', 7, 5);
    const foe = place2(s, 'B', 'militia', 6, 7);

    // 第一次：存点
    const save = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'tian-yan-si-jiu' });
    assert.ok(save.ok, save.ok ? '' : save.reason);
    assert.ok(save.state.tianyan, '存点留下了');

    // 存点之后世界变了：友军挪位、另一个友军被打死、回合数也走了
    let cur = save.state;
    const a = byId(cur, ally.id);
    a.x = 10;
    a.y = 10;
    byId(cur, mage.id).hp = 3;
    cur.turn = 9;
    const turnBefore = cur.turn;

    // 第二次：回档
    setMana(byId(cur, mage.id), 200);
    const back = applyAction(cur, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'tian-yan-si-jiu' });
    assert.ok(back.ok, back.ok ? '' : back.reason);

    const restored = byId(back.state, ally.id);
    assert.equal(restored.x, 7, '位置回到存点（x）');
    assert.equal(restored.y, 5, '位置回到存点（y）');
    assert.equal(byId(back.state, mage.id).hp, 20, '血量回到存点');
    assert.equal(back.state.turn, turnBefore, '回合数不回滚（账目留着）');
    assert.ok(!back.state.tianyan, '存点用掉了');
    assert.ok(
      (back.state.log ?? []).some((l) => JSON.stringify(l).includes('抹去')),
      '战报要写明这几回合被抹去',
    );
  });

  test('天衍四九：施法者倒下时自动回档（人遁其一）', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(8));
    teachSpell(mage, spellOf('tian-yan-si-jiu')!);
    setMana(mage, 200);
    const killer = place2(s, 'B', 'militia', 6, 7);

    const save = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'tian-yan-si-jiu' });
    assert.ok(save.ok, save.ok ? '' : save.reason);
    const ally = place2(save.state, 'A', 'body-cultivator', 8, 5);
    byId(save.state, ally.id).hp = 7;

    // 他被打死：存点还在，自动回档
    abilityApi.killUnit(save.state, byId(save.state, mage.id), byId(save.state, killer.id), '测试击杀');
    const back = save.state.units.find((u) => u.id === mage.id);
    assert.ok(back, '人回来了');
    assert.equal(back!.hp, 20, '血量是存点那一刻的');
    assert.ok(!save.state.tianyan, '存点用掉了');
  });

  // ── 簇 E · 绝学（2026-11-15）──────────────────────

  test('不周山断：击退并沉默，被沉默的人念不出法术', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(5)); // 6 期，灵力 100
    teachSpell(mage, spellOf('bu-zhou-shan-duan')!);
    setMana(mage, 999);
    const foe = place2(s, 'B', 'qi-cultivator', 6, 7);
    setCultivationExp(foe, expForRank(4));
    teachSpell(foe, spellOf('palm-thunder')!);
    setMana(foe, 999);
    foe.hp = 500;

    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'bu-zhou-shan-duan',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const hit = byId(r.state, foe.id);
    assert.ok(hit.hp < 500, '挨了伤害');
    assert.equal(hit.y, 9, '被推远两格');
    assert.ok(((hit.status?.['spell-silence'] as number) ?? 0) > 0, '挂上了沉默');

    // 轮到他出手：法术放不出来，理由要说沉默
    r.state.current = 'B';
    const silenced = applyAction(r.state, {
      type: 'HERO_SKILL',
      unitId: foe.id,
      skillId: 'palm-thunder',
      targetX: 6,
      targetY: 5,
    });
    assert.equal(silenced.ok, false, '沉默期间不能施法');
    assert.ok((silenced.ok ? '' : silenced.reason).includes('沉默'), `理由要说沉默：${silenced.ok ? '' : silenced.reason}`);
  });

  test('以气御剑：射程从飞剑算起，没有剑就放不出来', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期
    teachSpell(mage, spellOf('yi-qi-yu-jian')!);
    setMana(mage, 999);
    const foe = place2(s, 'B', 'militia', 12, 5); // 离人 6 格，超出"人的射程"
    foe.hp = 500;

    // 没剑：放不出来
    const noSword = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'yi-qi-yu-jian',
      targetX: 12,
      targetY: 5,
    });
    assert.equal(noSword.ok, false, '青木剑不在场就御不动');
    assert.ok((noSword.ok ? '' : noSword.reason).includes('剑'), `理由要说剑：${noSword.ok ? '' : noSword.reason}`);

    // 把剑放到目标旁边：射程从剑算，够得着
    place2(s, 'A', 'cultivation-artifact-wood', 10, 5);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'yi-qi-yu-jian',
      targetX: 12,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.ok(byId(r.state, foe.id).hp < 500, '从剑的位置发出这一剑');
  });

  test('虚无生道：灵力见底的那一刻自动续满', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(4)); // 5 期，灵力上限 90
    teachSpell(mage, spellOf('xu-wu-sheng-dao')!);
    teachSpell(mage, spellOf('palm-thunder')!);
    setMana(mage, 999);

    // 先挂上虚无生道（70）
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'xu-wu-sheng-dao' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const caster = byId(r.state, mage.id);
    // 手动把灵力压到"刚好够放一发掌心雷"，放完就见底
    setMana(caster, 50);
    const foe = place2(r.state, 'B', 'militia', 6, 7);
    foe.hp = 500;

    const hit = applyAction(r.state, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'palm-thunder',
      targetX: 6,
      targetY: 7,
    });
    assert.ok(hit.ok, hit.ok ? '' : hit.reason);
    assert.ok(manaOf(byId(hit.state, mage.id)) > 0, '见底之后又续回来了');
  });

  // ── 吐纳术 / 罡风（2026-11-13）────────────────────
  //
  // 「用法术补强度」的头两发：一个补成长（环境灵气换修为），
  // 一个补面积（远距离、大范围、无视护甲）。
  // 这一组断言守的是同一件事——**按钮上写的数就是实际发生的数**。

  /** 把某一格的灵气钉死（跳过 stepQiField，免得地形缺省来搅局） */
  const setQi = (s: GameState, x: number, y: number, qi: number) => {
    s.tiles[idx(s, x, y)] = { terrain: 'plain', cityId: null, custom: { qi } };
  };

  test('吐纳术：抽走一半灵气换修为，账面按 2:1 平账', () => {
    const { s } = spellScene();
    const mon = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mon, expForRank(5)); // 6 期
    teachSpell(mon, spellOf('spirit-breath')!);
    setQi(s, 6, 5, 100);

    const card = activeSkillsOf(s, mon).find((k) => k.def.id === 'spirit-breath');
    assert.ok(card, '学会之后技能栏里要有它');
    assert.ok(card!.ready, `灵气和灵力都够，就该能点：${card!.notReadyReason}`);

    const expBefore = getExp(mon);
    const manaBefore = manaOf(mon);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mon.id, skillId: 'spirit-breath' });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const after = r.state.units.find((u) => u.id === mon.id)!;
    const exp = spiritBreathExp(100, 6);
    assert.equal(exp, 24, '100 的一半是 50，2 换 1 得 25，被 6 期上限 24 截掉 1');
    assert.equal(getExp(after) - expBefore, exp, '修为按算出来的数入账');
    assert.equal(
      qiAt(r.state, 6, 5),
      100 - exp * SPIRIT_BREATH_QI_PER_EXP,
      '抽走的灵气 = 修为 × 每点修为的灵气（账要平）',
    );
    assert.equal(manaOf(after), manaBefore - SPIRIT_BREATH_COST, '扣灵力');
  });

  test('吐纳术：低境界有上限、灵气太薄时是灰的且不扣灵力', () => {
    const { s } = spellScene();
    const mon = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mon, expForRank(1)); // 2 期
    teachSpell(mon, spellOf('spirit-breath')!);
    setQi(s, 6, 5, 100);

    assert.equal(spiritBreathCap(2), 8, '2 期一口最多 8 点（约两回合打坐）');
    assert.equal(spiritBreathExp(100, 2), 8, '满灵气也只给上限那么多');

    setQi(s, 6, 5, SPIRIT_BREATH_MIN_QI - 1);
    const card = activeSkillsOf(s, mon).find((k) => k.def.id === 'spirit-breath')!;
    assert.equal(card.ready, false, '灵气不够时不该是可点的');
    assert.ok(card.notReadyReason?.includes('灵气'), `理由要说灵气：${card.notReadyReason}`);

    const manaBefore = manaOf(mon);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: mon.id, skillId: 'spirit-breath' });
    assert.equal(r.ok, false, '硬放要被拒');
    assert.equal(manaOf(s.units.find((u) => u.id === mon.id)!), manaBefore, '失败不扣灵力');
  });

  test('罡风：半径内全中、半径外不中，伤害无视护甲', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3)); // 4 期：刚好够门槛
    teachSpell(mage, spellOf('gang-wind')!);

    const onPoint = place2(s, 'B', 'militia', 7, 5); // 落点正上
    const edge = place2(s, 'B', 'militia', 6, 6); // 距落点 2 格，压线
    const outside = place2(s, 'B', 'militia', 9, 7); // 距落点 4 格
    for (const u of [onPoint, edge, outside]) u.hp = 500;

    const dmg = gangWindDamage(4);
    const manaBefore = manaOf(mage);
    const r = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'gang-wind',
      targetX: 7,
      targetY: 5,
    });
    assert.ok(r.ok, r.ok ? '' : r.reason);

    const hpOf = (id: string) => r.state.units.find((u) => u.id === id)!.hp;
    assert.equal(hpOf(onPoint.id), 500 - dmg, `落点上要正好掉 ${dmg}（民兵 1 甲不参与）`);
    assert.equal(hpOf(edge.id), 500 - dmg, `半径 ${GANG_WIND_RADIUS} 内（含斜角）都要中`);
    assert.equal(hpOf(outside.id), 500, '半径外的不能波及');
    assert.equal(
      manaOf(r.state.units.find((u) => u.id === mage.id)!),
      manaBefore - GANG_WIND_COST,
      '扣灵力',
    );
  });

  test('罡风：空放不扣灵力，超射程直接拒', () => {
    const { s } = spellScene();
    const mage = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(mage, expForRank(3));
    teachSpell(mage, spellOf('gang-wind')!);

    const manaBefore = manaOf(mage);
    const empty = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'gang-wind',
      targetX: 7,
      targetY: 5,
    });
    assert.equal(empty.ok, false, '圈里没人就该被拒');
    assert.equal(manaOf(s.units.find((u) => u.id === mage.id)!), manaBefore, '空放不花灵力');

    const far = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: mage.id,
      skillId: 'gang-wind',
      targetX: 14,
      targetY: 14,
    });
    assert.equal(far.ok, false, '超出射程应该被拒');
    assert.ok(far.ok ? '' : /射程|太远/.test(far.reason), `理由要说射程：${far.ok ? '' : far.reason}`);
  });

  test('罡风：4 期才学得会——法术位之外还有一道境界门槛', () => {
    const { s } = spellScene();
    const low = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(low, expForRank(2)); // 3 期
    assert.equal(spellOf('gang-wind')!.minRank, GANG_WIND_MIN_RANK, '法术池里要登记门槛');

    // 给低期修士这本书（书在背包里就能学，但境界不够 → 拒）
    addItem(s, low, 'book:gang-wind', { slot: 'book' });
    const early = doAction(s, low.id, 'learn:gang-wind');
    assert.equal(early.ok, false, '3 期不该学得会');
    assert.ok(early.ok ? '' : /境界/.test(early.reason), `理由要说境界：${early.ok ? '' : early.reason}`);

    // 4 期修士站在宗门附近研发（书进背包）→ 能学
    const mid = place2(s, 'A', 'qi-cultivator', 4, 6);
    setCultivationExp(mid, expForRank(3)); // 4 期
    const r = doAction(s, mid.id, 'research:gang-wind');
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const ok = doAction(r.state, mid.id, 'learn:gang-wind');
    assert.ok(ok.ok, ok.ok ? '' : ok.reason);
  });

  test('修士的按钮：站在宗门附近有「研发」一组；没有遗弃；别人看不到', () => {
    const { s } = spellScene();
    const qi = place2(s, 'A', 'qi-cultivator', 4, 6); // 贴着宗门大殿
    setCultivationExp(qi, expForRank(3));
    const before = CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'A' });
    const research = before.find((b) => b.id === 'research:palm-thunder');
    assert.ok(research, '站宗门附近要列「研发」');
    assert.equal(research!.group, '研发');
    assert.ok(!research!.confirm, '研发是花钱做好事，不该弹确认');
    assert.ok(!before.some((b) => b.id.startsWith('abandon:')), '不再有遗弃按钮');

    // 研发之后：背包多一本书、按钮还在（同一本书可以重复研发）
    const r = doAction(s, qi.id, 'research:palm-thunder');
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = CULTIVATION_HOOKS.unitActions!({ state: r.state, unit: r.state.units.find((u) => u.id === qi.id)!, viewer: 'A' });
    assert.ok(after.find((b) => b.id === 'research:palm-thunder'), '研发过的书还能再研发');

    // 别人的修士：一个按钮都不给
    assert.equal(CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'B' }).length, 0);
  });

  // ── 静心阁（2026-11-08）────────────────────────
  //
  // 藏经阁的对称件：一个往里装、一个往外倒。造型/造价/选址完全一样，
  // 差别只有"站在旁边能做什么"。

  /** 宗门（4,4 起 2×2）+ 藏经阁（6,4）+ 静心阁（3,4） */
  const forgetScene = () => {
    const { s, sect } = sectScene();
    const lib = place2(s, 'A', 'cultivation-scripture-pavilion', 6, 4);
    const silent = place2(s, 'A', 'cultivation-silent-pavilion', 3, 4);
    return { s, sect, lib, silent };
  };

  test('静心阁：和藏经阁对称（1×1、时代 3、都不限选址、执事会盖）', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const def = s.unitTypes['cultivation-silent-pavilion'];
    const lib = s.unitTypes['cultivation-scripture-pavilion'];
    assert.ok(def, '静心阁要在本局兵种表里');
    assert.equal(def.footprint ?? 1, 1, '1×1');
    assert.equal(def.era, lib.era, '和藏经阁同一个时代');
    assert.equal(def.cost, lib.cost, '造价对齐');
    assert.equal(def.adjacent, undefined, '静心阁不限选址');
    assert.equal(lib.adjacent, undefined, '藏经阁不限选址');
    assert.ok(s.unitTypes['cultivation-deacon'].builds?.includes('cultivation-silent-pavilion'), '执事会盖');
    assert.ok(s.unitTypes['cultivation-steward'].builds?.includes('cultivation-silent-pavilion'), '管事继承');
  });

  test('静心阁：站远了忘不了；宗门没了也照样有效', () => {
    const { s, silent } = forgetScene();
    const qi = place2(s, 'A', 'qi-cultivator', 3, 5); // 贴着静心阁
    setCultivationExp(qi, expForRank(1));
    teachSpell(qi, spellOf('palm-thunder')!);

    assert.ok(pavilionIsActive(s, silent), '活着就有效（不再要求贴着宗门）');
    assert.ok(silentPavilionNextTo(s, qi), '站在旁边就找得到');
    assert.equal(forgetProblem(s, qi, spellOf('palm-thunder')!), null, '有位可忘');

    // 站远：忘不了
    qi.x = 9;
    qi.y = 9;
    assert.equal(silentPavilionNextTo(s, qi), null);
    assert.ok((forgetProblem(s, qi, spellOf('palm-thunder')!) ?? '').includes('静心阁'), '理由要指向静心阁');
    qi.x = 3;
    qi.y = 5;

    // 宗门没了：静心阁仍然有效（不再要求贴着宗门）
    const gone = {
      ...s,
      units: s.units.filter((u) => u.type !== 'cultivation-sect'),
    };
    assert.equal(pavilionIsActive(gone, silent), true, '宗门没了，静心阁照样有效');
    assert.ok(silentPavilionNextTo(gone, qi), '照样能找到');
  });

  test('静心阁：忘掉法术腾出法术位，回藏经阁还能再学', () => {
    const { s } = forgetScene();
    const qi = place2(s, 'A', 'qi-cultivator', 6, 5); // 先站在藏经阁旁边
    setCultivationExp(qi, expForRank(1)); // 2 期：法术位 3

    // 书直接塞手里（新口径：不需要先研发），学会
    addItem(s, qi, 'book:palm-thunder', { slot: 'book' });
    let cur = s;
    const r2 = doAction(cur, qi.id, 'learn:palm-thunder');
    assert.ok(r2.ok, r2.ok ? '' : r2.reason);
    cur = r2.state;

    const learned = cur.units.find((u) => u.id === qi.id)!;
    assert.equal(knownSpells(learned).length, 1);
    assert.ok(activeSkillsOf(cur, learned).some((k) => k.def.id === 'palm-thunder'), '技能栏里能看到');

    // 挪到静心阁旁边才能忘（走动是玩家自己的时间成本）
    learned.x = 3;
    learned.y = 5;
    const r3 = doAction(cur, qi.id, 'forget:palm-thunder');
    assert.ok(r3.ok, r3.ok ? '' : r3.reason);
    const after = r3.state.units.find((u) => u.id === qi.id)!;
    assert.equal(knownSpells(after).length, 0, '忘掉了');
    assert.ok(!activeSkillsOf(r3.state, after).some((k) => k.def.id === 'palm-thunder'), '技能栏里也没了');
    assert.ok(r3.state.log.some((l) => l.text.includes('忘掉')), '战报要写');

    // 再忘一次：本来就不会了
    const r4 = doAction(r3.state, after.id, 'forget:palm-thunder');
    assert.equal(r4.ok, false);

    // 回藏经阁能重新学（研发还在）
    const back = r3.state.units.find((u) => u.id === qi.id)!;
    back.x = 6;
    back.y = 5;
    const r5 = doAction(r3.state, back.id, 'learn:palm-thunder');
    assert.ok(r5.ok, r5.ok ? '' : r5.reason);
  });

  test('静心阁：只列"会"的法术，按钮带确认文案；不会的技能不出现', () => {
    const { s } = forgetScene();
    const qi = place2(s, 'A', 'qi-cultivator', 3, 5); // 贴着静心阁
    setCultivationExp(qi, expForRank(3)); // 4 期

    // 什么都不会：一个遗忘按钮都没有
    const none = CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'A' });
    assert.equal(none.filter((b) => b.group === '遗忘').length, 0, '不会就别列');

    teachSpell(qi, spellOf('palm-thunder')!);
    const after = CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'A' });
    const forget = after.find((b) => b.id === 'forget:palm-thunder');
    assert.ok(forget, '会了才列');
    assert.equal(forget!.group, '遗忘');
    assert.ok(forget!.confirm && forget!.confirm.includes('忘掉'), '遗忘必须带确认文案');
    assert.equal(forget!.disabled, false);

    // 流派技能（剑气纵横）不在额外技能里，天然不会出现在列表
    assert.ok(!after.some((b) => b.id.includes('sword-sweep')), '流派技能不该出现在遗忘列表');
  });

  test('法术：面板写出灵力、法术位与藏书', () => {
    const { s } = spellScene();
    const qi = place2(s, 'A', 'qi-cultivator', 6, 5);
    setCultivationExp(qi, expForRank(5)); // 6 期 → 法术位 7
    const lines = getCultivationPanelLines(s, qi);
    assert.ok(lines.some((l) => l.includes('灵力') && l.includes('每回合')), '要有灵力行');
    assert.ok(lines.some((l) => l.includes('法术位')), '要有法术位行');
    assert.ok(!lines.some((l) => l.includes('本方研发')), '不再有阵营研发行');
    assert.ok(lines.some((l) => l.includes('藏书')), '要有藏书行');
  });

  // ── 丹药 / 炼丹炉（2026-11-08）────────────────────────
  //
  // 三条边界，每条都要钉住：
  //   · 动作发起者是**修士**不是炉子（炉子只是个站位条件）；
  //   · 数量是**隐藏信息**（对手看得见 buff，数不出兜里几颗）；
  //   · 服用不需要站在任何地方（药是随身带的）。

  /** 修士（5,5）+ 炼丹炉（6,5）：贴着站 */
  const alchemyScene = () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 3; y <= 9; y++) {
      for (let x = 3; x <= 9; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    s.players.A.res = { [SPIRIT_STONE]: 100 };
    s.players.A.gold = 900;
    const furnace = place2(s, 'A', 'cultivation-alchemy-furnace', 6, 5);
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    return { s, furnace, qi };
  };

  const doAct = (s: GameState, unitId: string, actionId: string) =>
    applyAction(s, { type: 'UNIT_ACTION', unitId, actionId });

  // ── R3 物品层 · E 步：丹药 = 物品（Unit.items，slot:'pill'）──────────────

  test('旧档 v16 迁移：custom.pills（种类→颗数）搬成 Unit.items 里一件一颗的 pillar 实例', () => {
    const { s, qi } = alchemyScene();
    qi.custom = { ...(qi.custom ?? {}), pills: { [HEAL_PILL.id]: 2, [WARD_PILL.id]: 1 } };
    s.version = 16;
    const r = migrateToLatest(s);
    assert.ok(r, 'v16 旧档能迁到当前版本');
    const got = r!.state.units.find((u) => u.id === qi.id)!;
    assert.equal(got.custom?.pills, undefined, '老字段删掉');
    assert.equal(pillsOf(got)[HEAL_PILL.id], 2, '两颗回春丹 → 两条实例');
    assert.equal(pillsOf(got)[WARD_PILL.id], 1, '一颗护体丹');
    assert.equal((got.items ?? []).filter((x) => x.slot === 'pill').length, 3, '共三条 pill 实例');
    /* 幂等：再跑一遍不会多出来 */
    const again = migrateToLatest({ ...r!.state, version: 16 });
    assert.equal(pillsOf(again!.state.units.find((u) => u.id === qi.id)!)[HEAL_PILL.id], 2, '再跑一遍不变');
  });

  test('丹药住在 Unit.items 里（slot:pill、visible:never），上限按境界算', () => {
    const { s, qi } = alchemyScene();
    addPill(qi, HEAL_PILL.id);
    const it = (qi.items ?? []).find((x) => x.id === HEAL_PILL.id);
    assert.ok(it, '丹药要在 Unit.items 里');
    assert.equal(it!.slot, 'pill', '占 pill 槽');
    assert.equal(it!.uid.startsWith('i'), true, '实例有物品层发的 uid');
    assert.equal(pillsOf(qi)[HEAL_PILL.id], 1, 'pillsOf 读出同一颗');
    assert.equal(qi.custom?.pills, undefined, '老字段 custom.pills 不再写');
    assert.equal(itemDefOf(HEAL_PILL.id)?.visible, 'never', '丹药对手不可见');
    assert.equal(itemDefOf(HEAL_PILL.id)?.activate, 'active', '要点一下才生效');
  });

  test('丹药机制在能力上：物品定义不带函数，写 ability 指到 pill-<id>，能力的 onUse 就是原来的效果', () => {
    /* 三颗丹都这样：ItemDef 上不写 onUse / useProblem；能力 id = pill-<丹药 id>，在能力注册表里 */
    for (const it of PILL_ITEMS) {
      assert.equal(it.onUse, undefined, `${it.id} 的 ItemDef 不再写 onUse`);
      assert.equal(it.useProblem, undefined, `${it.id} 的 ItemDef 不再写 useProblem`);
      assert.equal(it.ability, pillAbilityIdOf(it.id), `${it.id} 的 ability 指到 pill-<id>`);
    }
    /* 能力的 onUse / canUse 与原来的 apply / unusable 一致：满血 → canUse 说不能用；半血 → onUse 回血 */
    const def = itemDefOf(HEAL_PILL.id)!;
    const ab = abilityById(def.ability!);
    assert.ok(ab?.hooks?.onUse, '能力有 onUse 钩子');
    assert.ok(ab?.hooks?.canUse, '能力有 canUse 钩子');
    const { s, qi } = alchemyScene();
    qi.hp = Math.floor(maxHpOf(s, qi) / 2);
    const r = ab!.hooks!.onUse!({ state: s, unit: qi, item: def, inst: { id: def.id, uid: 'x', slot: 'pill' }, api: abilityApi });
    assert.equal(typeof r, 'string', 'onUse 返回一句战报');
    void s;
  });

  test('炼丹走物品层：上限满了炼不了；炼出来的也是 Unit.items 实例', () => {
    const { s, qi } = alchemyScene();
    while (addPill(qi, HEAL_PILL.id)) {
      /* 装满 */
    }
    assert.equal(pillCountOf(qi), pillCarryCap(qi));
    assert.ok((pillBrewProblem(s, 'A', qi, HEAL_PILL) ?? '').includes('装不下'), '满了要说装不下');
    const full = doAct(s, qi.id, `brew:${HEAL_PILL.id}`);
    assert.equal(full.ok, false, '满了炼不了');

    const { s: s2, qi: qi2 } = alchemyScene();
    addPill(qi2, HEAL_PILL.id);
    qi2.hp = Math.floor(maxHpOf(s2, qi2) / 2);
    const before = qi2.hp;
    /* 服用按钮收进背包页，走通用激活 `use:<uid>`（`useItemAction` → `onUse`） */
    const healUid = (qi2.items ?? []).find((x) => x.id === HEAL_PILL.id)!.uid;
    const r = doAct(s2, qi2.id, `use:${healUid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi2.id)!;
    assert.equal(after.hp > before, true, '吃一颗回血');
    assert.equal(after.items?.filter((x) => x.slot === 'pill').length ?? 0, 0, '吃完背包里就没这颗了');
  });

  test('上帝模式塞物品：placeItem 把丹药放进 Unit.items，上限也不算', () => {
    const { s, qi } = alchemyScene();
    const r = placeItem(s, qi.id, HEAL_PILL.id);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi.id)!;
    assert.equal(pillsOf(after)[HEAL_PILL.id], 1, '塞进去一颗');
    /* 上限也不算：塞超过 pillCarryCap 颗也放得进（上帝模式就是拿来试的） */
    let st = r.state;
    for (let i = 0; i < pillCarryCap(qi) + 2; i += 1) {
      const rr = placeItem(st, qi.id, HEAL_PILL.id);
      if (!rr.ok) break;
      st = rr.state;
    }
    const u2 = st.units.find((x) => x.id === qi.id)!;
    assert.ok(pillCountOf(u2) > pillCarryCap(qi), '上帝模式塞丹药不受携带上限限制');
  });

  test('物品层的通用激活（use:i<uid>）和修真「服用」是同一颗药（onUse 钩子）', () => {
    const { s, qi } = alchemyScene();
    qi.hp = Math.floor(maxHpOf(s, qi) / 2);
    const before = qi.hp;
    const inst = addItem(s, qi, HEAL_PILL.id);
    assert.equal(typeof inst, 'object', '走通用 addItem 也能放丹药（slot:pill）');
    const r = doAct(s, qi.id, `use:${(inst as { uid: string }).uid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi.id)!;
    assert.equal(after.hp > before, true, '激活回春丹回到血');
    assert.equal(pillsOf(after)[HEAL_PILL.id], undefined, 'consume 的丹药用一次就没了');
  });

  test('对手视图看不到丹药（visible:never 整件抹掉），buff 仍可见', () => {
    const { s, qi } = alchemyScene();
    addPill(qi, WARD_PILL.id);
    addPill(qi, HEAL_PILL.id);
    /* 服用收进背包页，走通用激活 `use:<uid>` */
    const wardUid = (qi.items ?? []).find((x) => x.id === WARD_PILL.id)!.uid;
    const r = doAct(s, qi.id, `use:${wardUid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const foe = playerView(r.state, 'B').state.units.find((u) => u.id === qi.id)!;
    assert.deepEqual(pillsOf(foe), {}, '对手数不出几颗');
    assert.equal(foe.status?.['ward-pill'], 2, '吃药的痕迹藏不住');
    const mine = playerView(r.state, 'A').state.units.find((u) => u.id === qi.id)!;
    assert.equal(pillsOf(mine)[HEAL_PILL.id], 1, '自己看得见自己的丹药');
  });

  test('炼丹炉：1×1、时代 3、执事与管事会盖', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const def = s.unitTypes['cultivation-alchemy-furnace'];
    assert.ok(def, '炼丹炉要在本局兵种表里');
    assert.equal(def.footprint ?? 1, 1, '1×1');
    assert.equal(def.era, 3, '三代');
    assert.equal(def.atk, 0, '不打人');
    assert.ok(s.unitTypes['cultivation-deacon'].builds?.includes('cultivation-alchemy-furnace'), '执事会盖');
    assert.ok(s.unitTypes['cultivation-steward'].builds?.includes('cultivation-alchemy-furnace'), '管事继承');
  });

  test('携带上限：3 + ⌊境界/2⌋，装满了就炼不了', () => {
    const { s, qi } = alchemyScene();
    assert.equal(pillCarryCap(qi), PILL_CARRY_BASE, '0 期 3 颗');
    setCultivationExp(qi, expForRank(5)); // 6 期
    assert.equal(pillCarryCap(qi), PILL_CARRY_BASE + 3, '6 期 6 颗');

    while (addPill(qi, HEAL_PILL.id)) {
      /* 一直装到满 */
    }
    assert.equal(pillCountOf(qi), pillCarryCap(qi));
    assert.ok((pillBrewProblem(s, 'A', qi, HEAL_PILL) ?? '').includes('装不下'), '满了要说装不下');
  });

  test('炼丹：站炉子旁才炼得动，扣金币与灵石，丹进自己袋子', () => {
    const { s, qi } = alchemyScene();
    assert.ok(furnaceNextTo(s, qi), '贴着炉子');

    // 站远：炼不了，理由指向炉子
    qi.x = 9;
    qi.y = 9;
    assert.equal(furnaceNextTo(s, qi), null);
    assert.ok((pillBrewProblem(s, 'A', qi, HEAL_PILL) ?? '').includes('炼丹炉'), '理由要说炉子');
    const far = doAct(s, qi.id, `brew:${HEAL_PILL.id}`);
    assert.equal(far.ok, false, '离得远炼不了');
    qi.x = 5;
    qi.y = 5;

    // 资源不足
    s.players.A.gold = 1;
    assert.ok((pillBrewProblem(s, 'A', qi, HEAL_PILL) ?? '').includes('金币'), '金币不足要说清');
    s.players.A.gold = 900;
    s.players.A.res = { [SPIRIT_STONE]: 0 };
    assert.ok((pillBrewProblem(s, 'A', qi, HEAL_PILL) ?? '').includes('灵石'), '灵石不足要说清');
    s.players.A.res = { [SPIRIT_STONE]: 100 };

    // 真炼一颗
    const beforeGold = s.players.A.gold;
    const beforeStone = s.players.A.res![SPIRIT_STONE];
    const r = doAct(s, qi.id, `brew:${HEAL_PILL.id}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi.id)!;
    assert.equal(pillsOf(after)[HEAL_PILL.id], 1, '身上多了一颗');
    assert.equal(r.state.players.A.gold, beforeGold - HEAL_PILL.cost.gold, '扣金币');
    assert.equal(
      r.state.players.A.res![SPIRIT_STONE],
      beforeStone - HEAL_PILL.cost.stone,
      '扣灵石',
    );
    assert.ok(r.state.log.some((l) => l.text.includes('炼成')), '战报要写炼成了什么');
  });

  test('回春丹：按生命上限回 12%，满血时吃不了', () => {
    const { s, qi } = alchemyScene();
    addPill(qi, HEAL_PILL.id);
    const max = maxHpOf(s, qi);

    assert.ok((pillUseProblem(s, qi, HEAL_PILL) ?? '').includes('满'), '满血时按钮该灰');
    /* 2026-12-21 物品层 I 步：服用按钮收进背包页，走通用激活 `use:<uid>` */
    const healUid = (qi.items ?? []).find((x) => x.id === HEAL_PILL.id)!.uid;
    const full = doAct(s, qi.id, `use:${healUid}`);
    assert.equal(full.ok, false);
    assert.equal(pillCountOf(s.units.find((u) => u.id === qi.id)!), 1, '被拒时不该扣药');

    qi.hp = Math.floor(max / 2);
    const before = qi.hp;
    const r = doAct(s, qi.id, `use:${healUid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi.id)!;
    // 名义回 12%，但不能超过上限：修士 0 期只有一条薄血，按一半血起跳会顶到天花板
    const want = Math.min(Math.max(15, Math.round(max * 0.12)), max - before);
    assert.equal(after.hp, before + want, `该回 ${want} 点`);
    assert.equal(pillCountOf(after), 0, '吃完就没了');
    assert.equal(pillsOf(after)[HEAL_PILL.id], undefined, '归零的键要删掉，别留着 0');
  });

  test('聚灵丹：回 40 灵力，满灵力时吃不了', () => {
    const { s, qi } = alchemyScene();
    addPill(qi, SPIRIT_PILL.id);
    setMana(qi, 0);
    const spiritUid = (qi.items ?? []).find((x) => x.id === SPIRIT_PILL.id)!.uid;
    const r = doAct(s, qi.id, `use:${spiritUid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(manaOf(r.state.units.find((u) => u.id === qi.id)!), 40, '回 40 点');

    const { s: s2, qi: qi2 } = alchemyScene();
    addPill(qi2, SPIRIT_PILL.id);
    assert.ok((pillUseProblem(s2, qi2, SPIRIT_PILL) ?? '').includes('满'), '满灵力该灰');
  });

  test('护体丹：+25% 护甲，2 个自己的回合后掉掉；面板与结算读同一个字段', () => {
    const { s, qi } = alchemyScene();
    setCultivationExp(qi, expForRank(5)); // 6 期，护甲够高才看得出百分比
    addPill(qi, WARD_PILL.id);
    const armorBefore = effectiveStats(s, qi).armor;
    const wardUid = (qi.items ?? []).find((x) => x.id === WARD_PILL.id)!.uid;

    const r = doAct(s, qi.id, `use:${wardUid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const after = r.state.units.find((u) => u.id === qi.id)!;
    assert.equal(after.statusData?.['ward-pill']?.armorPct, 0.25, '要给 ward-pill 状态');
    assert.equal(after.status?.['ward-pill'], 2, '回合数记在 status 里');
    const armorAfter = effectiveStats(r.state, after).armor;
    assert.ok(armorAfter > armorBefore, `护甲该变高：${armorBefore} → ${armorAfter}`);
    assert.equal(
      armorAfter,
      armorBefore + Math.max(1, Math.round(armorBefore * 0.25)),
      '加值要按面板那条式子算',
    );

    // 覆盖而不是叠加：再吃一颗，还是 25%
    addPill(after, WARD_PILL.id);
    const wardUid2 = (after.items ?? []).find((x) => x.id === WARD_PILL.id)!.uid;
    const r2 = doAct(r.state, qi.id, `use:${wardUid2}`);
    assert.ok(r2.ok, r2.ok ? '' : r2.reason);
    assert.equal(
      r2.state.units.find((u) => u.id === qi.id)!.statusData?.['ward-pill']?.armorPct,
      0.25,
      '药力只有一份，新药压旧药',
    );
  });

  test('丹药是隐藏信息：敌方拿到的视图里没有 pills，buff 照旧可见', () => {
    const { s, qi } = alchemyScene();
    addPill(qi, HEAL_PILL.id);
    addPill(qi, WARD_PILL.id);
    qi.status = { ...(qi.status ?? {}), 'ward-pill': 2 };
    qi.statusData = { ...(qi.statusData ?? {}), 'ward-pill': { armorPct: 0.25 } };

    // 自己：看得见
    const mine = playerView(s, 'A').state.units.find((u) => u.id === qi.id)!;
    assert.equal(pillsOf(mine)[HEAL_PILL.id], 1, '自己看得见自己的袋子');

    // 对手：抹掉 items 里的丹药（visible:'never'），但 buff 留着（"看得见吃了药，看不见还有几颗"）
    const foe = playerView(s, 'B').state.units.find((u) => u.id === qi.id);
    assert.ok(foe, '无雾模式下对手看得见这个单位');
    assert.deepEqual(pillsOf(foe!), {}, '对手数不出几颗（Unit.items 里的丹药整件抹掉）');
    assert.equal(foe!.custom?.pills, undefined, '老字段 custom.pills 已经没人写（丹药在 Unit.items）');
    assert.equal(foe!.status?.['ward-pill'], 2, '吃药的痕迹藏不住');

    // 观战：不裁（复盘要看全）
    const replay = playerView(s, 'B', true).state.units.find((u) => u.id === qi.id)!;
    assert.equal(pillsOf(replay)[HEAL_PILL.id], 1, '观战不裁');
  });

  test('面板：丹药列在 Unit.items 里，只在本人视图里看得到（对手视图整件抹掉）', () => {
    const { s, qi } = alchemyScene();
    addPill(qi, HEAL_PILL.id);
    addPill(qi, HEAL_PILL.id);
    /* 2026-12-21 物品层 I 步：丹药列表收进侧栏「背包 / 装备」页（从 `Unit.items` 读），
     * 详情说明区不再印「携带丹药」这一行；这里验那条隐藏口径本身没变。 */
    assert.ok(!getCultivationPanelLines(s, qi, 'A').some((l) => l.includes('携带丹药')), '详情说明不再印携带丹药（搬到背包页）');
    const mine = playerView(s, qi.owner).state.units.find((u) => u.id === qi.id)!;
    assert.equal(pillsOf(mine)[HEAL_PILL.id], 2, '本人视图里两颗都在');
    const foe = playerView(s, 'B').state.units.find((u) => u.id === qi.id)!;
    assert.deepEqual(pillsOf(foe), {}, '敌方视图里丹药整件抹掉（visible:never）');
  });

  test('按钮：站炉子旁列「炼丹」，身上有丹列「服用」，敌方一个都没有', () => {
    const { s, qi } = alchemyScene();
    const brew = CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'A' });
    assert.equal(brew.filter((b) => b.group === '炼丹').length, PILLS.length, '三颗都列出来');
    /* 2026-12-21 物品层 I 步：服用按钮收进背包页（`use:i<uid>`），unitActions 不再列「服用」组 */
    assert.equal(brew.filter((b) => b.group === '服用').length, 0, '服用不在单位操作里列了');

    addPill(qi, HEAL_PILL.id);
    addPill(qi, WARD_PILL.id);
    const withPills = CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'A' });
    assert.equal(withPills.filter((b) => b.group === '服用').length, 0, '有药也不在单位操作里列「服用」');

    // 敌方：连"炼丹"都不该看到（炉子是自己的，更别说袋子）
    assert.equal(CULTIVATION_HOOKS.unitActions!({ state: s, unit: qi, viewer: 'B' }).length, 0);
  });

  test('丹药只在修士身上：工匠站炉子旁也炼不了', () => {
    const { s } = alchemyScene();
    const deacon = place2(s, 'A', 'cultivation-deacon', 6, 6);
    assert.ok(furnaceNextTo(s, deacon), '贴着炉子');
    assert.ok((pillBrewProblem(s, 'A', deacon, HEAL_PILL) ?? '').includes('修士'), '只有修士炼丹');
  });

  test('药力显示：和「中毒 n 回合」同一排，带剩余回合；属性明细里不重复', () => {
    const { s, qi } = alchemyScene();
    setCultivationExp(qi, expForRank(5));
    addPill(qi, WARD_PILL.id);
    const armorBefore = effectiveStats(s, qi).armor;
    const wardUid = (qi.items ?? []).find((x) => x.id === WARD_PILL.id)!.uid;
    const r = doAct(s, qi.id, `use:${wardUid}`);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const st = r.state;
    const unit = st.units.find((u) => u.id === qi.id)!;

    // 1）属性明细里不再出现药力（那串读起来像地形/永久加成，而且没有回合数）
    const eff = effectiveStats(st, unit);
    assert.ok(
      !eff.armorItems.some((it: { label: string }) => it.label === WARD_PILL.name),
      `armorItems 不该列药力：${JSON.stringify(eff.armorItems)}`,
    );
    // 但护甲该加的还是加了（只是不写进明细）
    assert.ok(eff.armor > armorBefore, `药力仍然算进护甲：${armorBefore} → ${eff.armor}`);

    // 2）状态栏里有一条「护体丹 · 2 回合」
    const html = detailCardHtml(
      {
        view: playerView(st, 'A'),
        me: 'A',
        selectedUnit: unit,
        selectedCityId: null,
        selectedTile: null,
      },
      true,
    );
    /*
     * 2026-12-04 状态并表 第 5 步：护体丹从 `Unit.buff` 搬成了状态 `ward-pill`，
     * 所以徽章的 class 从 `st-buff` 变成 `st-ward-pill`——**这正是这步要验的东西**：
     * 它现在和其他状态走同一条渲染路径。
     */
    const chip = /<span class="status-chip st-ward-pill"[^>]*>\s*<b>([^<]+)<\/b><i>([^<]+)<\/i>/.exec(html);
    assert.ok(chip, '药力要画成状态徽章（和中点/减速同一排）');
    assert.equal(chip![1], WARD_PILL.name, '徽章写丹药名');
    assert.ok(
      chip![2]!.includes(String(WARD_PILL_TURNS)) && chip![2]!.includes('回合'),
      `徽章要写剩余回合：${chip![2]}`,
    );
  });

  // ── 灵气浓度（2026-11-09）────────────────────────────
  //
  // 一条扩散方程，四个坑：稳定性、边界零通量、双重缓冲、源汇符号。
  // 这里钉住后三个（稳定性靠常量 D ≤ 0.25 保证，写死在实现里）。

  /** 一张全平原的图（灵气缺省 0），方便逐格铺地形 */
  const qiScene = () => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    s.units = [];
    s.current = 'A';
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
    }
    return s;
  };

  const fillQi = (s: GameState, v: number) => {
    for (let i = 0; i < s.tiles.length; i++) {
      s.tiles[i] = { ...s.tiles[i], custom: { qi: v } };
    }
  };

  test('灵气：没有落库字段时按地形取缺省（老存档不用迁移）', () => {
    const s = qiScene();
    s.tiles[idx(s, 2, 2)] = { terrain: 'forest', cityId: null };
    s.tiles[idx(s, 3, 2)] = { terrain: 'mountain', cityId: null };
    s.tiles[idx(s, 4, 2)] = { terrain: 'water', cityId: null };
    assert.equal(qiAt(s, 2, 2), 50, '森林 50 = 5 / 0.1');
    assert.equal(qiAt(s, 3, 2), 100, '高山 100 = 10 / 0.1');
    assert.equal(qiAt(s, 4, 2), 50, '水域也算');
    assert.equal(qiAt(s, 1, 1), 0, '平原 0');

    // 显式写 0 就是"空的"，不该再退回地形缺省
    s.tiles[idx(s, 2, 2)] = { ...s.tiles[idx(s, 2, 2)], custom: { qi: 0 } };
    assert.equal(qiAt(s, 2, 2), 0, '落库的 0 要压过缺省');
  });

  test('灵气：从浓往稀流，边缘不掉得比中间多（零通量边界）', () => {
    const s = qiScene();
    s.tiles[idx(s, 4, 4)] = { terrain: 'mountain', cityId: null }; // 100
    stepQiField(s);
    assert.ok(qiAt(s, 4, 4) < 100, '浓的那格往外流了');
    assert.ok(qiAt(s, 4, 3) > 0, '邻居涨了');
    assert.ok(
      qiAt(s, 4, 3) > qiAt(s, 4, 1),
      '近的比远的浓——这就是梯度，不用单独算',
    );

    // 全图同浓度：一步之后中心和边缘掉得一样多（边缘没有额外失血）
    const t = qiScene();
    fillQi(t, 50);
    stepQiField(t);
    const corner = qiAt(t, 0, 0);
    const middle = qiAt(t, Math.floor(t.w / 2), Math.floor(t.h / 2));
    assert.ok(
      Math.abs(corner - middle) < 0.01,
      `边缘不该比中间掉得多：角${corner} vs 中${middle}`,
    );
  });

  test('灵气：灵田/灵泉是源，灵矿是汇（不是源）', () => {
    assert.equal(QI_BUILDING_SOURCE['cultivation-spirit-field'], 15);
    assert.equal(QI_BUILDING_SOURCE['cultivation-spirit-spring'], 20);
    assert.equal(QI_BUILDING_SOURCE['cultivation-spirit-mine'], -5, '灵矿是汇');

    const s = qiScene();
    // 两块同样的空地，一块摆灵矿，一块不摆
    place2(s, 'A', 'cultivation-spirit-mine', 6, 6);
    s.tiles[idx(s, 6, 6)] = { ...s.tiles[idx(s, 6, 6)], custom: { qi: 80 } };
    s.tiles[idx(s, 2, 2)] = { ...s.tiles[idx(s, 2, 2)], custom: { qi: 80 } };
    stepQiField(s);
    assert.ok(
      qiAt(s, 6, 6) < qiAt(s, 2, 2),
      `灵矿那格该掉得更狠：${qiAt(s, 6, 6)} vs ${qiAt(s, 2, 2)}`,
    );

    // 灵泉把周围养起来
    const t = qiScene();
    const spring = place2(t, 'A', 'cultivation-spirit-spring', 8, 8);
    const before = qiAt(t, 8, 8);
    for (let i = 0; i < 8; i++) stepQiField(t);
    assert.ok(qiAt(t, 8, 8) > before, '灵泉那格涨了');
    assert.ok(qiAt(t, 7, 8) > 0, '旁边也被带起来了');
    assert.equal(spring.hp > 0, true);
  });

  test('灵气：工地还不吐纳，建好才算源', () => {
    const s = qiScene();
    const field = place2(s, 'A', 'cultivation-spirit-field', 5, 5);
    field.buildNeed = 30;
    field.buildDone = 0;
    assert.equal(qiSourceLabel(s, 5, 5), '', '工地不该出现在源汇说明里');

    field.buildDone = 30;
    assert.ok(qiSourceLabel(s, 5, 5).includes('灵田'), '建好了才算');
    assert.equal(qiSourceLabel(s, 5, 5).includes('+15'), true);
  });

  test('灵气：修士吸灵力——缺口越大吸越多，且不会抽干格子', () => {
    const s = qiScene();
    s.tiles[idx(s, 4, 4)] = { ...s.tiles[idx(s, 4, 4)], custom: { qi: 100 } };
    const qi = place2(s, 'A', 'qi-cultivator', 4, 4);

    // 缺口大：全空
    setMana(qi, 0);
    const max = maxManaOf(qi);
    const r = exchangeMana(s, qi);
    assert.equal(r.delta, Math.ceil(max * 0.25), '吸 = 缺口 × 25%');
    assert.equal(manaOf(qi), r.delta, '灵力涨了这么多');
    assert.equal(qiAt(s, 4, 4), 100 - r.delta, '格子少了同样的量');

    // 缺口小：只差 1 点就只吸 1
    setMana(qi, max - 1);
    assert.equal(exchangeMana(s, qi).delta, 1, '缺口 1 就吸 1');

    // 一次最多抽走一半：格子只剩 2 点时吸不到 12
    const s2 = qiScene();
    s2.tiles[idx(s2, 4, 4)] = { ...s2.tiles[idx(s2, 4, 4)], custom: { qi: 2 } };
    const q2 = place2(s2, 'A', 'qi-cultivator', 4, 4);
    setMana(q2, 0);
    const r2 = exchangeMana(s2, q2);
    assert.equal(r2.delta, 1, 'floor(2 × 0.5) = 1');
    assert.equal(qiAt(s2, 4, 4), 1, '还剩一半');
  });

  test('灵气：贫瘠时灵力反向外漏，境界越高漏得越少', () => {
    const s = qiScene(); // 全 0
    const low = place2(s, 'A', 'qi-cultivator', 3, 3);
    setCultivationExp(low, expForRank(0));
    setMana(low, maxManaOf(low));
    const before = manaOf(low);
    const r = exchangeMana(s, low);
    assert.ok(r.delta < 0, '0 期站在荒地里会漏灵力');
    assert.ok(manaOf(low) < before, '灵力真的少了');
    assert.ok(qiAt(s, 3, 3) > 0, '漏出去的有一半回到格子里');

    const high = place2(s, 'A', 'qi-cultivator', 6, 6);
    setCultivationExp(high, expForRank(8)); // 9 期
    setMana(high, maxManaOf(high));
    const r2 = exchangeMana(s, high);
    assert.ok(r2.delta >= -1, `9 期基本不漏：${r2.delta}`);
  });

  test('灵气：预览和实扣是同一套式子（面板说 +8 就得真涨 8）', () => {
    const s = qiScene();
    s.tiles[idx(s, 4, 4)] = { ...s.tiles[idx(s, 4, 4)], custom: { qi: 100 } };
    const qi = place2(s, 'A', 'qi-cultivator', 4, 4);
    setMana(qi, 10);

    const preview = previewExchange(s, qi);
    const real = exchangeMana(s, qi);
    assert.equal(preview.delta, real.delta, '预览与实际一致');
  });

  test('灵气视图：分 5 档，每格都有颜色（空白也是信息）', () => {
    /*
     * 2026-12-14 改写：原来把 0 / 19.9 / 20 / 60 四个边界全钉死，
     * 分档阈值一调（正常的平衡操作）就红。
     *
     * 现在守的是分档这件事的**形状**：
     *   ① 浓度越高档位越高（单调不减）
     *   ② 0 落最低档、满值落最高档（两端不越界）
     *   ③ 中间确实分出了几档（不是全挤在 0 或全堆在最高档）
     */
    assert.ok(QI_VIEW_TIERS > 1, '至少要有两档，否则浓淡看不出来');
    let prevTier = -1;
    for (let qi = 0; qi <= QI_MAX; qi += QI_MAX / 40) {
      const tier = qiTierOf(qi);
      assert.ok(tier >= 0 && tier < QI_VIEW_TIERS, `档位越界：qi=${qi} → ${tier}`);
      assert.ok(tier >= prevTier, `浓度变高档位不能反降：qi=${qi} → ${tier} < ${prevTier}`);
      prevTier = tier;
    }
    assert.equal(qiTierOf(0), 0, '0 落在最低档');
    assert.equal(qiTierOf(QI_MAX), QI_VIEW_TIERS - 1, '满值落在最后一档');
    assert.ok(
      new Set([0.25, 0.5, 0.75].map((f) => qiTierOf(QI_MAX * f))).size > 1,
      '中间几档要真的分开，不能全挤在同一档',
    );

    const s = qiScene();
    s.tiles[idx(s, 2, 2)] = { terrain: 'mountain', cityId: null };
    const cells = qiOverlayCells(s);
    assert.equal(cells.length, s.w * s.h, '每一格都要返回——空白格本身也是信息');
    assert.ok(cells.every((c) => c.color.startsWith('rgba')), '颜色是带 alpha 的 CSS 串');
    const hot = cells.find((c) => c.x === 2 && c.y === 2)!;
    const cold = cells.find((c) => c.x === 0 && c.y === 0)!;
    assert.notEqual(hot.color, cold.color, '浓淡要看得出来');
  });

  test('灵气视图：通过 boardViews 暴露，核心只拿到"格子和颜色"', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const views = CULTIVATION_HOOKS.boardViews!({ state: s });
    const qi = views.find((v) => v.id === 'cultivation-qi');
    assert.ok(qi, '要有灵气视图');
    assert.equal(qi!.label, '灵气', '顶栏 chip 上就两个字');
    assert.ok(qi!.hint.length > 0, '要有悬停提示');
    const cells = qi!.cells!({ state: s, viewer: 'A' });
    assert.equal(cells.length, s.w * s.h);
    assert.ok(cells[0]!.color.includes('rgba'));
    // 视图定义里**不带颜色**：颜色在 cells 的返回值里，核心拿到的是"这一格染什么"
    assert.equal('color' in (qi as unknown as Record<string, unknown>), false);
  });

  test('灵气：面板写出脚下浓度与格子的源汇', () => {
    const s = qiScene();
    s.tiles[idx(s, 4, 4)] = { terrain: 'forest', cityId: null };
    const qi = place2(s, 'A', 'qi-cultivator', 4, 4);
    setMana(qi, 0);

    const lines = getCultivationPanelLines(s, qi, 'A');
    assert.ok(lines.some((l) => l.includes('脚下灵气')), '修士面板要有这一行');
    const tileLines = CULTIVATION_HOOKS.getTilePanelLines!({ state: s, x: 4, y: 4, viewer: 'A' });
    assert.ok(tileLines.some((l) => l.includes('灵气浓度')), '格子面板要有这一行');
    assert.ok(tileLines[0]!.includes('50'), `森林该写 50：${tileLines[0]}`);
    assert.ok(qiAt(s, 4, 4) <= QI_MAX);
    assert.ok((QI_TERRAIN_SOURCE.forest ?? 0) > 0);
  });

  // ── 魂修（2026-11-09）────────────────────────────────
  //
  // 它的全部特殊性都在"化灵"那一刻。判据是 identity.ts 的 SOUL_MASTER_IDS，
  // 三个消费者分别是 stats.ts（攻击/护甲/移动）和 spirit-ascension.ts 的两处
  // （生命加成、技能）。下面几条把它们逐一钉住，并且留一组普通修士做对照——
  // 少了对照，"魂修没折"和"两边都折了只是数值不同"是分不出来的。

  /** 造一个 9 期修士 → 挂灵体道果 → 被一刀打死，返回化灵后的灵体 */
  const ascend = (type: string) => {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    const u = place2(s, 'A', type, 5, 5);
    setCultivationExp(u, expForRank(8)); // 9 期：境界加成够大，折减看得出来
    u.maxHpBonus = 100;
    u.hp = 101;
    u.custom = { ...u.custom, lifespan: 100 };
    u.extraAbilities = ['spirit-ascension'];
    // 两条**普通**技能（都没有 soulBound 标记）：普通修士死了要丢掉它们
    u.extraSkills = [SKY_STEP_SKILL, PALM_THUNDER_SKILL];
    const killer = place2(s, 'B', 'militia', 6, 5);
    killer.atkBonus = 1000;
    s.current = 'B';
    const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: u.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    if (!r.ok) return null;
    const spirit = r.state.units.find((x) => x.custom?.spiritForm === true);
    assert.ok(spirit, '应该化灵了');
    return { s: r.state, spirit: spirit! };
  };

  test('修士造价：升到下一时代花费的一半', () => {
    // 一条经济刻度，五支修士共用：不跟着这条例走，就会出现"2 代剑修比
    // 骑士贵三倍"这种没人算得清的价格。
    const s = fresh({ expansionIds: ['cultivation'] });
    for (const id of ['qi-cultivator', 'sword-cultivator', 'body-cultivator', 'blood-cultivator', 'soul-cultivator']) {
      const def = s.unitTypes[id];
      assert.ok(def, `${id} 要在本局兵种表里`);
      const want = (nextUpgradeCost(def.era) ?? 0) / 2;
      assert.equal(def.cost, want, `${id}（${def.era} 代）造价该是 ${want}`);
    }
  });

  test('魂修：3 代修士，吃修炼也吃灵力', () => {
    const s = fresh({ expansionIds: ['cultivation'] });
    const def = s.unitTypes['soul-cultivator'];
    assert.ok(def, '魂修要在本局兵种表里');
    assert.equal(def.era, 3, '三代');
    assert.equal(def.category, 'combat');
    const u = place2(s, 'A', 'soul-cultivator', 5, 5);
    assert.ok(isCultivatorUnit(s, u), '要算修士，否则不修炼、不吸灵气');
  });

  test('魂修化灵：境界血一点不折，学过的技能全留着', () => {
    const r = ascend('soul-cultivator');
    assert.ok(r);
    assert.equal(r!.spirit.type, 'cultivator-spirit', '变成灵体');
    assert.equal(r!.spirit.custom?.originType, 'soul-cultivator');
    assert.equal(r!.spirit.maxHpBonus, 100, '魂修不折减：100 还是 100');
    assert.equal(r!.spirit.hp, 101, '基础 1 + 100');
    const ids = skillsOf(r!.s, r!.spirit).map((k) => k.id);
    assert.ok(ids.includes(SKY_STEP_SKILL.id), '领悟的技能要带进魂里');
    assert.ok(ids.includes(PALM_THUNDER_SKILL.id), '学来的法术也在');
  });

  test('对照：普通修士化灵后血掉七成、非魂法技能散掉', () => {
    const r = ascend('qi-cultivator');
    assert.ok(r);
    assert.equal(r!.spirit.maxHpBonus, 30, '100 × 0.3');
    assert.equal(r!.spirit.hp, 31);
    const ids = skillsOf(r!.s, r!.spirit).map((k) => k.id);
    assert.ok(!ids.includes(SKY_STEP_SKILL.id), '没标魂法的技能要散掉');
    assert.ok(!ids.includes(PALM_THUNDER_SKILL.id), '学来的法术也散');
  });

  test('魂修灵体不吃削弱：攻击按境界算，比普通灵体高一截', () => {
    const soul = ascend('soul-cultivator')!;
    const plain = ascend('qi-cultivator')!;
    const a = effectiveStats(soul.s, soul.spirit);
    const b = effectiveStats(plain.s, plain.spirit);

    // 普通灵体攻击 ×0.1；魂修按正常境界值 → 差一个数量级
    assert.ok(a.atk > b.atk * 3, `魂修灵体攻击该高得多：${a.atk} vs ${b.atk}`);
    // 护甲反过来：普通灵体 ×10 是补偿，魂修按正常算
    assert.ok(a.armor < b.armor, `魂修护甲按正常算：${a.armor} vs ${b.armor}`);
    // 但要和"活着的魂修"一个量级 —— 这才是"战斗力没掉"的意思。
    // 差的那一点是**兵种基础值**：灵体 atk/armor 都是 0，魂修活着时是 8/1。
    const soulDef = soul.s.unitTypes['soul-cultivator'];
    const spiritDef = soul.s.unitTypes['cultivator-spirit'];
    const alive = place2(soul.s, 'A', 'soul-cultivator', 3, 3);
    setCultivationExp(alive, expForRank(8));
    const live = effectiveStats(soul.s, alive);
    assert.equal(
      a.atk - (spiritDef.atk ?? 0),
      live.atk - soulDef.atk,
      `境界给的攻击加成和活着时一样：灵体 ${a.atk} / 活人 ${live.atk}`,
    );
    assert.equal(
      a.armor - (spiritDef.armor ?? 0),
      live.armor - soulDef.armor,
      `境界给的护甲加成也一样：灵体 ${a.armor} / 活人 ${live.armor}`,
    );
  });
}

// 这段魔法代码可以让这个文件被单独运行
//
// 判据必须走 `pathToFileURL`。Windows 上 `process.argv[1]` 是 `G:\a\b.ts`，
// 拼成 `` `file://${argv[1]}` `` 得到 `file://G:\a\b.ts`，永远不等于真实的
// `file:///G:/a/b.ts`——于是整套用例静默跑 0 项、退出码 0，`npm run test:cultivation`
// 看起来一直是绿的。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}

test('状态悬停说明能读到"这次加了几点"，不是只有静态文案', () => {
  /*
   * 2026-12-04 状态并表 第 8 步。
   *
   * 面板原来只显示「圣旗 2 回合」+ 静态 summary「护甲、魔抗提升」，
   * 玩家永远不知道这次加的是 3 点还是 5 点——而圣旗的加值由技能参数决定。
   *
   * 现在状态可以给 `detail(val, data)`，面板拿它当悬停说明。
   * 这条钉住两件事：① 有 data 时用 detail；② data 缺失（旧存档只有回合数）
   * 时退回 summary，**不能崩**。
   */
  registerStatus({
    id: 'test-detail',
    name: '用例·明细',
    summary: '静态文案（用例专用）',
    polarity: 'buff',
    tier: 1,
    from: 'test',
    order: 9999,
    detail: (_val, data) => {
      const d = data as { amount?: number } | undefined;
      return d?.amount === undefined ? undefined : `加了 ${d.amount} 点`;
    },
  });
  try {
    const s = fresh({ expansionIds: ['cultivation'], godMode: true });
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    const ctx = () => ({
      view: playerView(s, 'A'), me: 'A' as const, selectedUnit: u,
      selectedCityId: null, selectedTile: null,
    });

    // ① 有数据：用 detail
    u.status = { 'test-detail': 2 };
    u.statusData = { 'test-detail': { amount: 7 } };
    assert.ok(detailCardHtml(ctx(), true).includes('加了 7 点'), '悬停要说出具体数值');

    // ② 旧存档只有回合数：退回 summary，不能崩
    u.statusData = {};
    assert.ok(detailCardHtml(ctx(), true).includes('静态文案'), '没有数据时退回 summary');
  } finally {
    delete STATUS_REGISTRY['test-detail'];
  }
});
