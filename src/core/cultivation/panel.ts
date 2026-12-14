// 面板

import type { GameState, PlayerId, Unit } from '../types.ts';
import { skillsOf } from '../query.ts';
import { REALMS, MAX_RANK, getRank, getExp, getExpGrowth, getLifespan, getAgingYears, AGING_DEATH_AGE, expForRank, getMaxHp, EXP_GROWTH_BLOOD } from './progression.ts';
import { isCultivatorUnit, isSwordCultivatorType, isBodyCultivatorType, isBloodCultivatorType, isSpirit } from './identity.ts';
import { drillDigestCap, drillStockCap, drillConvOf, getDrill, DRILL_CONV_BLOOD, trueDamageTotalOf, trueDamageWithMods } from './stats.ts';
import { sectLegacyMul } from './sect.ts';
import { MANA_REGEN, manaOf, maxManaOf } from './mana.ts';
import { QI_MAX, previewExchange, qiAt } from './qi-field.ts';
import { LIBRARY_SPELL_SLOTS, activeLibrariesOf, knownSpells, researchCapOf, researchedOf, spellSlotsOf } from './spells.ts';
import { PILLS, pillCarryCap, pillCountOf, pillsOf } from './pills.ts';
import { 
  trueDamageOf,
  SWORD_BASE_MUL,
  SWORD_SWEEP_MUL,
  attTimesModifier,
  realmAtkBase,
  realmArmorBase,
  realmRangeBase,
  realmVisionBase,
  realmAtkFor,
  moveModifier,
  RangeModifier,
  BODY_ATK_MUL,
  BODY_TRUE_DAMAGE_MUL,
  BODY_MOVE_MUL,
  BODY_RANGE_MUL,
} from './stats.ts';
import { sweepReachForRank } from './skills/index.ts';
import { spiritAuraBonusOf, SPIRIT_AURA_LABEL } from './abilities/spirit-aura.ts';
import { bodyWardPct, BODY_WARD_LABEL } from './abilities/body-ward.ts';
import {
  bloodRiteRadiusForRank,
  bloodRiteExpMul,
  BLOOD_RITE_RADIUS_STEP,
  BLOOD_RITE_ALLY_EXP_MUL,
  BLOOD_RITE_LIFESPAN_COST,
} from './skills/index.ts';

// 原来在扩展里它是匿名的箭头函数，现在给它起个正式名字
//
// `viewer` 是可选的：丹药那一行只该给本人看（敌方卡片上印"携带 0 颗"比不印
// 更误导），但老调用方（测试、别的扩展）不传也不该坏，所以缺省就按"看不到"处理。
/**
 * 面板上「战斗历练」那一行（2026-12-14）。
 *
 * 格式：
 *   战斗历练：87 / 145        本回合可消化 22
 *   战斗历练：145 / 145（已满）
 *
 * ── 为什么要有这一行 ────────────────────────────────────────────
 *
 * 新机制下"打了伤害"和"涨了修为"之间隔着一个消化过程。玩家杀完一片，
 * 修为立刻没什么变化，**如果没有这一行，他只会觉得"打了没用"**。
 * 这一行就是那个中间态的可视化：左边是库存（我攒了多少原料），
 * 右边是上限（还能囤多少）。
 *
 * ── 括号里那个数 ────────────────────────────────────────────────
 *
 * 「本回合可消化 N」直接来自 `drillDigestCap`——它就是**限速阀门的读数**。
 * 玩家想算"我还差多久升级"，需要的就是这一个数。
 *
 * ── 三个特例 ────────────────────────────────────────────────────
 *
 *   · 灵体：不攒历练（见 hooks.ts 的 `onDealDamage`），但**旧库存还留着**，
 *     所以照常显示，只是"可消化"那半句会说明它现在不能消化。
 *   · 魔修：转化效率 0.5，面板要写清"1 历练 = 0.5 修为"，
 *     否则他会以为自己算错了。
 *   · 剑修：效率 2，同理。
 * 效率不是 1 的时候把换算写出来，这是"面板必须和规则同一个数"的老规矩。
 */
function drillLineOf(unit: Unit): string {
  const stock = getDrill(unit);
  const cap = drillStockCap(getRank(unit));
  const full = stock >= cap;
  const digest = drillDigestCap(getRank(unit));
  const conv = drillConvOf(unit);
  const head = full
    ? `战斗历练：${stock} / ${cap}（已满）`
    : `战斗历练：${stock} / ${cap}`;
  if (isSpirit(unit)) return `${head}（灵体不攒历练）`;
  const convNote = conv === 1 ? '' : `，1 历练 = ${conv} 修为`;
  return `${head}（每回合可消化 ${Math.min(digest, stock)}${convNote}）`;
}

/**
 * 属性网格里的「真元」格（2026-12-14）。
 *
 * ── 为什么从"说明区一行字"挪到这里 ──────────────────────────
 *
 * 用户 2026-12-14 看着奇想包的面板说：魔法攻击能和生命、攻击/护甲排在一排，
 * 真元也可以，这样就不用写下面那行字了。
 *
 * 这个判断是对的，而且理由比"好看"更硬：**真元本来就是属性**。
 * 属性该在属性网格里，说明该在说明区——把一项属性写成一句长话
 * （"每次攻击附带 26 点无视护甲的真实伤害"）是把它当成规则，而不是当成数。
 *
 * ── 印哪个数 ────────────────────────────────────────────────
 *
 * 印**这一下实际打多少**：`trueDamageWithMods(裸值, 光环)`。
 *
 * 为什么不印裸值：玩家看面板是为了算"我这一下能打多少"。
 * 有赤炎珠光环时裸值是 26、实际是 29——印 26 会让人以为光环坏了
 * （这条口径和攻击/护甲那两格一致：它们印的也是加成之后的值）。
 *
 * ── 0 的时候不印 ────────────────────────────────────────────
 *
 * 凡人（0 级）真元是 0，那一格印出来只会占地方。
 * 判断用"实际值 > 0"，所以 0 级修士的面板看不到真元——
 * 和原来"境界 > 0 才写那行字"的条件一致。
 */
export function cultivationStatCells(
  state: GameState,
  unit: Unit,
  /**
   * 光环加成比例（0.1 = +10%）。由**调用方**查好传进来。
   *
   * ⚠️ 本文件不能自己去 `auras.ts` 查：`panel.ts` 被 `hooks.ts` 导入，
   * 而 `hooks.ts` 在初始化链上游（packs → hooks → …），
   * import `auras.ts` 会把它拉起来遍历还没赋值的 `EXPANSIONS`，
   * 启动即炸 `Cannot access 'EXPANSIONS' before initialization`。
   * （`stats.ts:179` 那条注释讲的是同一个坑。）
   *
   * 所以和 `trueDamageWithMods` 一样：**这一层只算，不查**。
   */
  auraPct = 0,
): Array<{ label: string; value: string }> {
  if (!isCultivatorUnit(state, unit)) return [];
  const base = trueDamageTotalOf(state, unit);
  if (base <= 0) return [];
  const actual = trueDamageWithMods(base, auraPct);
  if (actual <= 0) return [];
  return [{ label: '真元', value: String(actual) }];
}

export function getCultivationPanelLines(state: GameState, unit: Unit, viewer?: PlayerId): string[] {
  if (!isCultivatorUnit(state, unit)) return [];
	const rank = getRank(unit);
	const exp = getExp(unit);
	const age = unit.age ?? 0;
	const lifespan = getLifespan(unit);
	const aging = getAgingYears(unit);

	// 升级所需总经验：走 progression 里那一份，别在这里再抄一遍公式
	const nextExp = rank < MAX_RANK ? expForRank(rank) : null;

	const lines = [
	`当前境界：第 ${rank} / ${MAX_RANK} 层   ${REALMS[rank]}期`,
	nextExp !== null
			? `修为经验：${exp} / ${nextExp}`
			: `修为经验：${exp}（已臻化境）`,
	drillLineOf(unit),
	`寿元：${age} / ${Number.isFinite(lifespan) ? lifespan : '∞'}`,
	];

	/*
	 * 灵力 + 法术位。
	 *
	 * 这两条必须常驻：法术的按钮会因为"灵力不够"变灰，而灰按钮不会告诉你
	 * "还差多少"——面板上得有一个数，玩家才知道"再等一回合"还是"这辈子放不起"。
	 * 法术位同理：`0 / 0` 是最容易被当成 bug 的状态，所以连"境界给几个、
	 * 藏经阁给几个"一起拆开写。
	 */
	lines.push(`灵力：${manaOf(unit)} / ${maxManaOf(unit)}（每回合 +${MANA_REGEN}）`);

	/*
	 * 脚下灵气，紧挨着灵力写。
	 *
	 * 一个是"池子里还有多少"，一个是"周围还能吸到多少"——玩家看这两行
	 * 就能判断"再等一回合"还是"得挪个地方站"。少了后面这行，
	 * 环境吸取就是一笔看不见的账（和"中毒/减速看不见"是同一类问题）。
	 */
	{
		const q = qiAt(state, unit.x, unit.y);
		const ex = previewExchange(state, unit);
		const tail =
			ex.delta > 0
				? `每回合吸 ${ex.delta}`
				: ex.delta < 0
					? `灵气贫瘠，每回合漏 ${-ex.delta}`
					: '不吸也不漏';
		lines.push(`脚下灵气：${Math.round(q)} / ${QI_MAX}（${tail}）`);
	}
	{
		const slots = spellSlotsOf(unit);
		const known = knownSpells(unit).length;
		if (slots > 0 || known > 0) {
			lines.push(`法术位：${known} / ${slots}（境界 ${Math.floor(rank / 2)}）`);
		}
		// 阵营的研发额度：只有开了藏经阁（或已研发过）才印，否则每张修士卡都多一行 0/0
		const researchCap = researchCapOf(state, unit.owner);
		const researched = researchedOf(state, unit.owner).length;
		if (researchCap > 0 || researched > 0) {
			const libs = activeLibrariesOf(state, unit.owner).length;
			lines.push(
				`本方研发：${researched} / ${researchCap}（藏经阁 ${libs} × ${LIBRARY_SPELL_SLOTS}）`,
			);
		}
	}

	/*
	 * 携带丹药：**只给本人看**。
	 *
	 * 这是设计的一部分，不是漏了：对手能看见 buff（药力藏不住），
	 * 但数不出你兜里还有几颗。视图层（fog.ts 的 redactUnit）已经把敌方的
	 * `custom.pills` 抹掉了，这里再判一次 viewer，是为了不让"敌方卡片上
	 * 印一行 0 / 4"这种更糟的误导出现——看不到就该整行不出现。
	 *
	 * 0 颗时也印：新系统得先让人知道"这里能装东西"，才会去炉子旁边试。
	 */
	if (viewer === unit.owner) {
		const bag = pillsOf(unit);
		const total = pillCountOf(unit);
		const cap = pillCarryCap(unit);
		if (total === 0) {
			lines.push(`携带丹药：空（0 / ${cap}）`);
		} else {
			const names = PILLS.filter((p) => (bag[p.id] ?? 0) > 0)
				.map((p) => `${p.name}×${bag[p.id]}`)
				.join('、');
			lines.push(`携带丹药：${names}（${total} / ${cap}）`);
		}
	}

	if (isSwordCultivatorType(unit.type)) {
    lines.push(`剑修：境界加成在普攻时 ×${SWORD_BASE_MUL}，剑气纵横时 ×${SWORD_SWEEP_MUL}`);
  }

  if (isBodyCultivatorType(unit.type)) {
    // 当前减伤是"此刻"的值：血一少，面板上的数字就该跟着涨，玩家才信这套机制
    const ward = Math.round(bodyWardPct(unit.hp, getMaxHp(state, unit)) * 100);
    lines.push(
      `${BODY_WARD_LABEL}：当前减伤 ${ward}%（血越少越高，残血 50%）`,
    );
    // 上面那行「境界加成」印的是纯境界值（不乘系数），体修的射程/移动是要折算的，
    // 所以这里把**折算后实际加到多少**也写出来，免得玩家对着 +1 的射程发呆。
    lines.push(
      `体修：境界攻击 ×${BODY_ATK_MUL}（+${realmAtkFor(unit)}）· ` +
        `真元 ×${BODY_TRUE_DAMAGE_MUL}（${trueDamageOf(unit)} 点）· ` +
        `移动 ×${BODY_MOVE_MUL}（+${moveModifier(unit)}）· 射程 ×${BODY_RANGE_MUL}（+${RangeModifier(unit)}）`,
    );
  }

  if (isBloodCultivatorType(unit.type)) {
    const r = getRank(unit);
    lines.push(
      `血祭：半径 ${bloodRiteRadiusForRank(r)} 格（每 ${BLOOD_RITE_RADIUS_STEP} 级 +1），` +
        `每点伤害折 ${Math.round(bloodRiteExpMul(r) * 100)}% 修为（境界越高越低），` +
        `友军伤害只算 ${Math.round(BLOOD_RITE_ALLY_EXP_MUL * 100)}%`,
    );
    lines.push(
      `血祭代价：每次 −${BLOOD_RITE_LIFESPAN_COST} 年寿元；` +
        `打坐每回合只 +${EXP_GROWTH_BLOOD} 点，历练转化效率只有 ${DRILL_CONV_BLOOD} 倍（要修为靠血祭）`,
    );
  }

	const hasSwordSweep = skillsOf(state, unit).some((sk) => sk.id === 'sword-sweep');
	if (hasSwordSweep) {
	const reach = sweepReachForRank(getRank(unit));
	lines.push(`剑气纵横：向指定方向挥出 ${reach} 格直线剑气，伤害受境界加成`);
	}

	if (rank > 0) {
	// 这一行印的是"修到这一层本身给了多少"：**不乘流派系数、不扣衰老**。
	// 超龄的惩罚在下面的「油尽灯枯」单独一行，灵体/剑修的系数由各自的说明行交代。
	lines.push(
			`境界加成：
      攻击 +${realmAtkBase(rank)} · 
      护甲 +${realmArmorBase(rank)} · 
      射程 +${realmRangeBase(rank)} · 神识 +${realmVisionBase(rank)} · 
      攻击次数 +${attTimesModifier(unit)}`,
	);
	/*
	 * 真元**不再写在这里**（2026-12-14）。
	 *
	 * 它挪到属性网格里去了（和生命、移动力、攻击/护甲同一排）——那才是
	 * "属性"该待的地方。原来那句"每次攻击附带 N 点无视护甲的真实伤害"
	 * 是**说明**，挤在下面十几行字里；玩家扫面板时先看的是数字格子。
	 *
	 * 实现见文件下方的 `CULTIVATION_STAT_CELLS`（挂在扩展的
	 * `getUnitStatCells` 上）。
	 */
	}

  const auraBonus = spiritAuraBonusOf(state, unit);	if (auraBonus > 0) {
		lines.push(`${SPIRIT_AURA_LABEL}：每轮 +${auraBonus} 修为经验`);
	}

  /*
   * 宗门传承：只在**吃得到**的时候单独写一行。
   *
   * 这条加成是乘在打坐量上的，而打坐量（境界 + 2，剑修减半、魔修固定 1）
   * 本来就不在面板上印——两个都没写，玩家就完全看不见"师父站在旁边有没有用"。
   * 所以这里要把乘完之后的实际数字一起写出来，而不是只说"受传承影响"。
   */
  const legacy = sectLegacyMul(state, unit);
  if (legacy > 1) {
    lines.push(
      `宗门传承：打坐 ×${legacy}（师父比自己高 ${legacy + 1} 层以上）→ 每轮 +${getExpGrowth(unit) * legacy} 修为`,
    );
  }

	if (aging > 0) {
	lines.push(
			`油尽灯枯：攻击 -${aging * 2} · 护甲 -${aging} · 神识 -${aging}`,
	);
	const remaining = lifespan + AGING_DEATH_AGE - age;
	if (remaining > 0) lines.push(`坐化倒计时：${remaining} 年`);
	}

	return lines;
}