import { earthW, earthH, earthTiles, idxOn, inBoundsOn } from '../query.ts';
import { recordStowedLoss, stowedEntries } from '../stowed-units.ts';
import { EARTH } from '../board.ts';
import { boardIdOf } from '../board.ts';
import type { ExpansionHooks, UnitActionOption } from '../expansions.ts';
import type { GameState, PlayerId, Unit } from '../types.ts';
import { hasAbility } from '../abilities.ts';
import { cityWorksExternalBonus } from '../city-works.ts';
import { isCultivatorUnit, isCultivatorDef, isSwordCultivatorType, isSpirit, UNIT_IDS } from './identity.ts';
import {
  SECT_ID,
  SECT_MASTER_MIN_RANK,
  sectLegacyMul,
  sectRecruitableTypes,
  sectRecruitStone,
} from './sect.ts';
import { regenMana } from './mana.ts';
import {
  isStunned,
  spellStateOf,
  TI_SHU_STATUS,
  YU_FENG_STATUS,
  WAN_ZU_STATUS,
  PO_SUI_STATUS,
  TIAN_WAI_STATUS,
  applySpellState,
} from './spell-statuses.ts';
import { marksOf, marksAt } from '../marks.ts';
import { dropItemAction, parseItemActionId, pickUpUnitFormById, releaseItemAction, useItemAction } from '../item-actions.ts';
import { shieldOf, breakShield, SHIELD_STATUS } from './skills/shield.ts';
import { reviveMarkOf } from './skills/revive.ts';
import { TI_JIE_LING_SHEN_BIND_RADIUS, HUN_DENG_RATIO } from './skills/summon.ts';
import { DAO_HUA_MO_RAN_LAYERS } from './skills/convert.ts';
import { knifeMarkOf } from './skills/record.ts';
import { DREAM_RING_KEY, dreamRingOf, dreamRecordOf } from './skills/dream.ts';
import { returnFromTimeGap } from './skills/timegap.ts';
import { restoreFromTianyan } from './skills/tianyan.ts';
import { SILENCE_STATUS } from './legacy-status.ts';
import { daiTargetOf } from './transfer.ts';
import { BEETLE_STATUS } from './skills/sequence.ts';
import { BANISH_KEY, type BanishMark } from './shadow-world.ts';
import {
	giantStuckOf,
	refreshGiantStuck,
	WHITE_STATUS,
	EQUALITY_STATUS,
	SEAL_STATUS,
	TIAN_XIA_JIE_BAI_COEF,
} from './skills/rewrite.ts';
import { exchangeMana, qiAt, qiOverlayCells, qiSourceLabel, QI_MAX, stepQiField } from './qi-field.ts';
import {
  PILLS,
  addPillIn,
  furnaceNextTo,
  payForPill,
  pillBrewProblem,
  pillOf,
  pillsOf,
  pillUseProblem,
  takePill,
} from './pills.ts';
import { addRes } from '../resources.ts';
import {
  SPELLS,
  type SpellDef,
  availableSpellsFor,
  bookItemDef,
  bookItemId,
  forgetProblem,
  forgetSpell,
  knownSpells,
  pavilionNearTile,
  sectNearForResearch,
  researchCostOf,
  researchProblem,
  silentPavilionNextTo,
  spellLearnProblem,
  spellIdOfBook,
  spellOf,
  spellSlotsOf,
  teachSpell,
} from './spells.ts';
import { addItem, canAddItem, itemsOf, removeItem } from '../items.ts';
import {
  ARTIFACT_MOVE_MUL,
  artifactArmorBonus,
  cultivatorsCovering,
  isArtifact,
} from './artifacts.ts';
import { addExp, getExpGrowth, ensureLifespan, getRank } from './progression.ts';
import { 
  atkModifier, 
  armorModifier, 
  RangeModifier, 
  VisionModifier, 
  attTimesModifier, 
  SplashModifier, 
  moveModifier,
  swordMul,
  SWORD_BASE_MUL,
  addDrill,
  digestDrill,
  trueDamageTotalOf,
  trueDamageWithMods,
} from './stats.ts';
import { getCultivationPanelLines, cultivationStatCells } from './panel.ts';
import { SPIRIT_STONE } from './resources.ts';
import { MINE_MOUNTAIN_STONE_BONUS } from './units.ts';
import { anomalyCellsFor, clearAnomaliesOfOthers } from './abilities/anomaly.ts';
import { applyHeavenlyDecay, hasDefier, heavenlyDecayOf, DEFIER_ABILITY_ID } from './abilities/defier.ts';
import { grantAbility } from './abilities/unlocks.ts';
import { bestAdjacentCultivatorRank } from './abilities/formation-guard.ts';
import { guardianFor } from './abilities/formation-guardian.ts';
import { SEAL_AURA_RADIUS, SEAL_MOVE_PCT } from './abilities/formation-seal.ts';
import { tianRenGanYingCut } from './abilities/tian-ren-gan-ying.ts';
import { hashPick } from '../rng.ts';
// query.ts 只 import type，不会和 rules.ts 形成环。
import { distBetweenUnits, underConstruction, coversTile, sameTeam } from '../query.ts';

/**
 * 写一条**公开**战报。
 *
 * 研发、学会法术、遗忘这几件事对面迟早会通过"对面多了一门法术"察觉，
 * 藏着反而像是 bug（"他什么时候会这个的"）。所以统一走 open: true。
 */
function push(s: GameState, player: PlayerId, text: string): void {
  s.log.push({ turn: s.turn, player, text, open: true });
}

/**
 * 藏经阁「放下书」时，找附近（四邻 1 格或重合）能接这本书的修士：
 * 己方存活修士 + 背包 book 槽还有空位（`canAddItem` 不拒）。按 id 顺序取第一个，结果可复现。
 */
function nearbyCultivatorWithBookRoom(s: GameState, lib: Unit, def: import('../types.ts').ItemDef): Unit | null {
  for (const u of s.units) {
    if (u.id === lib.id || u.owner !== lib.owner || u.hp <= 0) continue;
    if (!isCultivatorUnit(s, u)) continue;
    if (distBetweenUnits(s, lib, u) > 1) continue;
    if (canAddItem(s, u, def)) continue;
    return u;
  }
  return null;
}

/**
 * 这个单位是不是被封印阵压住了。
 *
 * 判据和 `movePower` 里那两步保持一致：**先乘 0.5 向下取整、再减守阵者的境界**。
 * 不能直接调 movePower——那在 rules.ts 里，而 hooks 在它下面，反过来 import 会成环。
 * 所以这里只复算"封印阵造成的那部分"，其他减速（中毒、封冻）不参与判断：
 * 被别的东西压住是另一回事，不该算到封印阵头上。
 */
function sealedReasonOf(s: GameState, unit: Unit): string | null {
  const base = s.unitTypes[unit.type]?.move ?? 0;
  if (base <= 0) return null; // 建筑本来就不动，谈不上被封
  for (const f of s.units) {
    if (f.owner === unit.owner) continue;
    if (f.type !== UNIT_IDS.SEAL_FORMATION) continue;
    if (distBetweenUnits(s, f, unit) > SEAL_AURA_RADIUS) continue;
    const guard = bestAdjacentCultivatorRank(s, f) ?? 0;
    if (Math.floor(base * SEAL_MOVE_PCT) - guard <= 0) {
      return '被封印阵封住，这一回合无法行动';
    }
  }
  return null;
}

/**
 * 法术的"境界档位"——界面拿它做筛选 chip。
 *
 * 为什么由扩展给而不是界面自己算：核心不认识 `SpellDef`，更不认识"境界"。
 * 界面只收到一句话"这一条属于第 5 层"，然后把它变成一排能按的按钮。
 * 不写 `minRank` 的法术是"谁都能学"，用「不限」单列一档——不能并进第 0 层，
 * 那会让人以为它有个"零层"的要求。
 */
function rankFilterOf(sp: SpellDef): { value: string; label: string; order: number } {
	const rank = sp.minRank ?? 0;
	return { value: String(rank), label: rank > 0 ? `${rank} 层` : '不限', order: rank };
}

/**
 * 搜索文本。
 *
 * 法术名往往很抽象（"混元一气""太虚剑意"），玩家记住的其实是**效果**
 * （"回血""恐惧""拉人"）。所以把名字和说明都塞进去，搜"回血"也能命中。
 */
function spellSearchOf(sp: SpellDef): string {
	return `${sp.skill.name} ${sp.skill.summary}`;
}

export const CULTIVATION_HOOKS: ExpansionHooks = {
  /**
   * 属性网格里加一格「真元」（2026-12-14）。
   *
   * 真元是属性，就该和生命、移动力、攻击/护甲排在一起；
   * 原来它只是说明区的一行字（"每次攻击附带 26 点…"），
   * 玩家扫面板时根本抓不到。
   *
   * ⚠️ 和上面 `getUnitPanelLines` 里那段"真元不再写在这里"是**一对**：
   * 挪进格子之后，说明区那行字已经删了。别两头都写。
   */
  getUnitStatCells: ({ state, unit, auraPct }) =>
    cultivationStatCells(state, unit, auraPct('allyTrueDamagePct')),

	// 1. 击杀敌人获得历练（规则在 stats.ts，这里只管读写额度）
	//
	// 额度记在击杀者身上（custom.killExpThisTurn），随存档走。
	// "哪一回合"用 s.turn 判：跨回合自动归零，不用额外的清理钩子。
	onUnitKilled: (c) => {
		/*
		 * ── 免死（族 11）────────────────────────────────────────
		 *
		 * `killUnit` 的顺序是"先从 `s.units` 摘掉、再通知钩子"，
		 * 所以这里把**同一个对象** push 回去就是复活：境界、经验、寿元、
		 * 学过的技能全在对象里，一条都没丢（G6 要守的就是这条）。
		 *
		 * 复活后把 `moved/acted` 置真：这一回合不能再动，否则等于凭空多一个回合。
		 * 也顺手 return —— 没死成就不该给对面击杀经验。
		 */
		/*
		 * ── 魂灯（族 8）──────────────────────────────────────────
		 *
		 * 比"护命符"更早判：灯是**有位置的**，而且会被敌方拆掉——
		 * 灯在，就按灯的位置接回来；灯没了，才轮到身上的护命符。
		 * 这样两条免死同时存在时，玩家看到的是"灯先亮"，符合造物的直觉。
		 */
		const lampId = c.victim.custom?.['hunDeng'] as
			| { id: string; x: number; y: number }
			| undefined;
		if (lampId) {
			const lamp = c.state.units.find((u) => u.id === lampId.id && u.hp > 0);
			if (lamp) {
				const v = c.victim;
				const maxHp = c.api.maxHpOf(c.state, v);
				v.hp = Math.max(1, Math.round(maxHp * HUN_DENG_RATIO));
				v.x = lamp.x;
				v.y = lamp.y;
				v.moved = true;
				v.acted = true;
				// 灯只能接一次：把灯熄掉（走 killUnit，战报和编制都跟着走）
				c.api.killUnit(c.state, lamp, undefined, '魂灯燃尽');
				c.state.units.push(v);
				c.api.pushLog(
					c.state,
					v.owner,
					`${c.api.utype(c.state, v.type).name}的魂魄被魂灯接住，自灯火中重生`,
					true,
				);
				return;
			}
		}

		const mark = reviveMarkOf(c.victim);
		if (mark && !mark.used) {
			const v = c.victim;
			const maxHp = c.api.maxHpOf(c.state, v);
			v.hp = Math.max(1, Math.round(maxHp * mark.ratio));
			if (mark.atKiller && c.killer) {
				v.x = c.killer.x;
				v.y = c.killer.y;
			}
			v.moved = true;
			v.acted = true;
			// `used` 记在同一个对象上：整局只生效一次，这是天然的
			v.custom = { ...(v.custom ?? {}), revive: { ...mark, used: true } };
			c.state.units.push(v);
			c.api.pushLog(
				c.state,
				v.owner,
				`${c.api.utype(c.state, v.type).name}的护命符碎了——${mark.atKiller ? '在凶手面前' : '原地'}重新站起`,
				true,
			);
			return;
		}

		/*
		 * 酆都鬼蜮：死在我方鬼蜮上的敌人不会死，变成鬼卒。
		 *
		 * 先于"护命符"之外的所有死亡逻辑判——它是**地形**在起作用（谁站上去谁挨），
		 * 和"这个人身上有没有护命符"无关。
		 */
		const ghost = marksAt(c.state, c.victim.x, c.victim.y).find(
			(m) => m.kind === 'spell-ghost' && m.owner !== c.victim.owner,
		);
		if (ghost) {
			const v = c.victim;
			v.hp = Math.max(1, Math.round(c.api.maxHpOf(c.state, v) * 0.5));
			v.moved = true;
			v.acted = true;
			c.state.units.push(v);
			c.api.convert(c.state, v, ghost.owner, `酆都鬼蜮：${unitNameOf(c.state, v)} 被拉起来，改听鬼蜮之主号令`);
			return;
		}

		/*
		 * 血脉侵蚀：被侵蚀到 0 的人不是"死"，是**倒戈**。
		 *
		 * 它和鬼蜮的区别是：鬼蜮吃的是"死在我地上的人"，侵蚀吃的是"我亲手侵蚀死的人"，
		 * 所以判据挂在单位身上（`custom.erode`）而不是地上。
		 */
		const erode = c.victim.custom?.['erode'] as { pct: number; to: string } | undefined;
		if (erode) {
			const v = c.victim;
			v.hp = Math.max(1, Math.round(c.api.maxHpOf(c.state, v) * 0.3));
			v.moved = true;
			v.acted = true;
			const rest = { ...(v.custom ?? {}) };
			delete rest['erode'];
			v.custom = rest;
			c.state.units.push(v);
			c.api.convert(c.state, v, erode.to as never, `血脉侵蚀：${unitNameOf(c.state, v)} 血被换尽，倒戈`);
			return;
		}

		/*
		 * 天衍四九的被动触发：存点的施法者倒下 → 自动回档（"人遁其一"）。
		 *
		 * 放在所有死亡处理**之前**：回档会把整个棋盘换掉，包括"他死了"这件事本身，
		 * 所以后面的击杀经验、亡语、分身回流都不该再跑一遍——那个人的死被抹掉了。
		 */
		if (c.state.tianyan?.caster === c.victim.id) {
			restoreFromTianyan(c.state, (owner, text) =>
				c.api.pushLog(c.state, owner as never, text, true),
			);
			return;
		}

		/*
		 * ── 冥天大梦（2026-11-14）──────────────────────────────
		 *
		 * 两种死法要分开处理：
		 *   · 施术者死 → **回滚**：梦里还活着的人 + 他自己，回到入梦那一刻；
		 *   · 梦里的人死 → **真死**：从回滚名单里划掉，梦醒也换不回来。
		 *
		 * 顺序要紧：先判施术者（他也有 ring，不能先被当成普通被困者划掉）。
		 */
		const rec = dreamRecordOf(c.victim);
		if (rec) {
			const v = c.victim;
			for (const [id, sn] of Object.entries(rec.snap)) {
				if (id === v.id) continue;
				const u = c.state.units.find((x) => x.id === id && x.hp > 0);
				if (!u) continue; // 死在梦里的不复活
				u.x = sn.x;
				u.y = sn.y;
				u.hp = Math.min(sn.hp, c.api.maxHpOf(c.state, u));
				u.board = sn.board;
				u.moved = sn.moved;
				u.acted = sn.acted;
				u.status = { ...sn.status };
				u.custom = { ...sn.custom };
			}
			const mine = rec.snap[v.id];
			if (mine) {
				v.x = mine.x;
				v.y = mine.y;
				v.hp = Math.max(1, mine.hp);
				v.board = mine.board;
				v.status = { ...mine.status };
				v.custom = { ...mine.custom };
				v.moved = true;
				v.acted = true;
				c.state.units.push(v);
			}
			c.api.pushLog(c.state, v.owner, '冥天大梦散了：梦里的人回到入梦那一刻', true);
			return;
		}

		const ring = dreamRingOf(c.victim);
		if (ring) {
			// 梦里死了就是真死：从回滚名单里划掉，免得梦醒把尸体也"恢复"回来
			const owner = c.state.units.find((x) => x.id === ring.by);
			const ownerRec = owner ? dreamRecordOf(owner) : undefined;
			if (ownerRec?.snap[c.victim.id]) delete ownerRec.snap[c.victim.id];
		}

		/*
		 * ── 击杀不再直接给修为（2026-12-14）────────────────────────
		 *
		 * 旧版在这里发"击杀历练"：三张表（境界系数 / atk 门槛 / 每回合封顶）
		 * 一起决定给多少，6 级起归零、7 级之后彻底不给。
		 *
		 * 现在修为只从「消化历练」来（见 `onDealDamage` 和回合开始那一段），
		 * **打死人这件事本身不产生任何数值**——伤害已经在打的过程中记过了，
		 * 再给一份就是双通道。
		 *
		 * 分身（`cloneOf`）的功劳转移也一并删掉：它当初存在只是为了把
		 * "击杀经验"转回本体，现在伤害发生在分身出手的那一刻，
		 * `onDealDamage` 的 `attacker` 就是分身，转给谁需要在那边处理。
		 */
	},

	/**
	 * 战斗历练：**打出伤害就攒**（2026-12-14 重写）。
	 *
	 * ── 为什么挂在伤害上，不挂在击杀上 ────────────────────────────
	 *
	 * 用户要的机制是"战斗造成伤害会获得历练值"。挂在击杀上有两个毛病：
	 *   · 打残一个高血量单位（最费劲的事）却一点不给；
	 *   · AOE 一次打死五个拿一笔，而一刀一刀磨死一个拿零笔。
	 * 挂在伤害上，付出的劳动和收获就成正比了。
	 *
	 * ── 这里只管往仓库里放，不管升级 ────────────────────────────
	 *
	 * 攒进来只是"原料到货"。修为要等自己回合开始"消化"那一步
	 * （见下面 `turnStart` 里的 `digestDrill`）——这样升级速度由
	 * "每回合能消化多少"决定，不由"这一回合杀了多少"决定。
	 */
	onDealDamage: (c) => {
		/*
		 * 只给"打敌人"记历练：打自己人（血祭抽友军、自伤）不算战斗。
		 * 规则层 `notifyDealDamage` 已经在同阵营时拦了一道，这里再守一道——
		 * 直接驱动这个钩子的测试/回放也能守住同一条规则。
		 */
		if (sameTeam(c.state, c.attacker.owner, c.defender.owner)) return;
		/*
		 * 化身分神：分身打出来的伤害，历练归本体。
		 *
		 * 分身不是修士（另一类兵种），下面那条"是修士才攒"会把它挡掉。
		 * 但它的伤害是真打出去的——不转给本体就等于"造个分身去砍人"白砍，
		 * 玩家会本能地觉得亏。
		 */
		const cloneOf = c.attacker.custom?.['cloneOf'] as string | undefined;
		const earner = cloneOf
			? c.state.units.find((u) => u.id === cloneOf)
			: c.attacker;
		if (!earner || !isCultivatorUnit(c.state, earner)) return;
		/*
		 * 灵体不攒历练：它是死后逃出来的魂光，本来就没有"肉体去历练"这回事，
		 * 而且它的所有数值都是打折的（见 `isSpirit` 那一套）。
		 * 但**已经存在的仓库不清空**——灵体重生回肉身之后接着消化，
		 * 这是"宿慧犹在"该有的样子。
		 */
		if (isSpirit(earner)) return;
		addDrill(earner, c.damage);
	},

	/**
	 * 真元：**在真实伤害层追加一段**（2026-12-14 从能力改成属性）。
	 *
	 * ── 为什么走这个钩子，不走能力 ──────────────────────────────
	 *
	 * 真元本来是"每个兵天生带的一项属性"（用户：境界提升都是加属性，
	 * 真元也是属性之一，只是当年没沙盒才做成能力）。做成能力有三个副作用：
	 * 规则书数值印一列、能力又印一条；自定义兵种时多看到一个"要不要带真元"；
	 * 核心为了把光环传进去专门开了个 `HookCtx.trueDamagePct` 字段。
	 *
	 * `extraTrueDamage` 这个口子当初就是**为了真元**加的——它的注释原文：
	 * 「像修真真元、黑暗动乱暗蚀这种『某个兵天生带的、非技能性质的』额外伤害，
	 * 只能被迫做成一条能力……这个钩子给它们一条不走能力的路」。
	 *
	 * ── 算的是什么 ──────────────────────────────────────────────
	 *
	 *   真元 = (兵种基础值 + 境界修正) × 光环倍率
	 *
	 * 三项分别对应属性那三段：
	 *   ① `trueDamageBaseOf`  —— 兵种 `traits['cultivation:trueDamage']`（修士写 0）
	 *   ② `trueDamageOf`      —— 境界给的（`trueDamageForRank`，体修再 × 系数）
	 *   ③ `allyTrueDamagePctOf` —— 赤炎珠那类光环，取最强一条不叠乘
	 *
	 * ── 光环为什么在这里查，而不是核心注入 ────────────────────
	 *
	 * 以前核心在 `computeDamage` 里每一击都填一次 `trueDamagePct`，
	 * 就为了让这个光环能生效——那是一条只服务修真的通道。
	 * 现在修真自己查：核心不再需要认识"真元加成"这个概念。
	 */
	extraTrueDamage: (c) => {
		if (!isCultivatorUnit(c.state, c.attacker)) return c.damage;
		/*
		 * 攻城**照常吃真元**（2026-12-14 用户定的语义修正）。
		 *
		 * ── 之前为什么没有 ────────────────────────────────────────
		 *
		 * 它走的是能力钩子，而 `bindHooks` 的老判据是
		 * `!cityTarget || h.againstCity`——**攻城时默认跳过所有钩子**，
		 * 那条能力没写 `againstCity`，于是攻城不加真元。
		 * 搬过来时我把它当"既有行为"原样保留了，尺子也证实了（差 7 点）。
		 *
		 * 但用户指出这是读错了字段的意思：城市也是一坨血，所有伤害都该照常
		 * 打上去；`againstCity` 的原意是"**只能**作用于城市"。
		 * 现在 core 那边已经改成默认全生效（`onlyVsCity` 才是特例），
		 * 所以这里不再需要任何"是不是城"的判断——**什么都加**。
		 */
		const base = trueDamageTotalOf(c.state, c.attacker);
		if (base <= 0) return c.damage;
		/*
		 * 光环：赤炎珠那类「友军真元 +N%」，取最强的一条不叠乘。
		 *
		 * ⚠️ **不能静态 import `auras.ts`**（实测炸
		 * `Cannot access 'EXPANSIONS' before initialization`）：
		 * `auras.ts` → `ability-registry` → 顶层遍历 `EXPANSIONS`，
		 * 那一刻注册表还没建好。
		 *
		 * 所以走核心递进来的 `allyAuraPct`：**和 `hasAbility` 是同一个模式**
		 * （`rules.ts` → `expansions.ts` 这条链没法反向 import，就把要问的
		 * 那件事当函数递进来）。核心不知道"真元"是什么，只知道
		 * "有一条叫 allyTrueDamagePct 的光环值"——这比原来那个
		 * 专用的 `trueDamagePct` 字段通用得多：以后别的属性要加光环，
		 * 用的是同一个口子。
		 */
		const pct = c.allyAuraPct?.('allyTrueDamagePct') ?? 0;
		return c.damage + trueDamageWithMods(base, pct);
	},

	/* 天人感应（8 级）：非状态类来源的伤害 50% 概率闪避。
	 * 在 `hurtUnit` 的「即将掉血前」钩子问：返回 `amount` = 这一下全减掉（不扣血）。
	 * 掷骰走核心唯一随机入口 `hashPick`（按 seed/turn/salt 散列，回放联机一致）。
	 * salt 混入受害者的 id 哈希和来源名，避免同一回合里所有伤害用同一个结果。 */
	onBeforeLoseHp: ({ state, victim, amount, attrition, sourceName }) => {
		const salt = ((victim.id.length * 131 + victim.x * 17 + victim.y * 7 + (sourceName?.length ?? 0) * 977 + state.turn * 31) >>> 0);
		const roll = hashPick(state, salt, 1000) / 1000;
		return tianRenGanYingCut({ victim, amount, attrition, sourceName, roll });
	},
	/*
	 * 族 7（攻击附加）的结算点：血真的掉了之后，看施法者身上有没有"待结算"。
	 *
	 * 三条都按**实际伤害**算：偷多少灵石、换多少修为都该看对方掉了几点血，
	 * 按纸面伤害算会让高甲单位变成提款机。
	 *
	 * 结算前先把标记摘掉：溯因果会再造成伤害，而那次伤害也会走进本钩子——
	 * 不清标记就是无限连锁（而且每一层都会真实扣血）。
	 */
	onUnitDamaged: ({ state, unit, amount, source, api }) => {
		/*
		 * 心魔种道：**下一次受伤当场倒戈**。
		 *
		 * 放在"有没有待结算的攻击附加"之前判：那是施法者的账，这是挨打者身上的账，
		 * 两件事不该互相挡。倒戈之后这一下伤害照样已经落地了（钩子在扣血之后），
		 * 也就意味着"你先把他打疼，他才肯降"——正是这门法术的意象。
		 */
		const onHurt = unit.custom?.['convertOnHurt'] as { to: string } | undefined;
		if (onHurt && unit.owner !== onHurt.to) {
			const rest = { ...(unit.custom ?? {}) };
			delete rest['convertOnHurt'];
			unit.custom = rest;
			api.convert(state, unit, onHurt.to as never, `心魔种发：${unitNameOf(state, unit)} 当场倒戈`);
			return;
		}

		if (!source || amount <= 0) return;
		const pending = source.custom?.['pendingStrike'] as
			| { mode: 'steal' | 'refine' | 'cause'; ratio: number }
			| undefined;
		if (!pending) return;

		const rest = { ...(source.custom ?? {}) };
		delete rest['pendingStrike'];
		source.custom = rest;

		if (pending.mode === 'steal') {
			// 偷的是**灵石**：它是这个包唯一的通用货币，偷金币对修士没有意义
			const want = Math.floor(amount * pending.ratio);
			const victim = state.players[unit.owner];
			const have = victim ? Number((victim.res ?? {})[SPIRIT_STONE] ?? 0) : 0;
			const take = Math.max(0, Math.min(want, have));
			if (take > 0) {
				addRes(victim!, SPIRIT_STONE, -take);
				addRes(state.players[source.owner], SPIRIT_STONE, take);
				api.pushLog(state, source.owner, `天予不取：从对手处取得 ${take} 灵石`);
			}
			return;
		}

		if (pending.mode === 'refine') {
			addExp(source, state, Math.floor(amount * pending.ratio));
			const before = source.hp;
			source.hp = Math.min(api.maxHpOf(state, source), source.hp + Math.floor(amount * 0.5));
			const healed = source.hp - before;
			api.pushLog(
				state,
				source.owner,
				`炼化：伤害尽归己用` + (healed > 0 ? `，回复 ${healed} 点生命` : ''),
			);
			return;
		}

		// 溯因果：同类型的其他单位挨同样一刀（真伤，不再走护甲）
		const others = state.units.filter(
			(u) => u !== unit && u.hp > 0 && u.type === unit.type && u.owner !== source.owner,
		);
		for (const u of others) {
			api.hurt(state, u, amount, {
				source,
				logText: `${api.utype(state, u.type).name}因因果牵连，受到 ${amount} 点伤害`,
			});
		}
		if (others.length > 0) api.pushLog(state, source.owner, `溯因果：牵连 ${others.length} 名同类`);
	},
	modifyDamage: ({ state, attacker, damage }) => {
    /*
     * 天下皆白：**全场**伤害随回合数放大，施法者本人豁免（唯我独黑）。
     *
     * 放在最前面，因为它是"世界规则"而不是某人的加成——先按世界放大，
     * 再叠加各人的倍率，读起来也符合玩家的直觉。
     *
     * **不设上限**（作者明确要求）：倍率 = 当前回合 × 0.1，第 50 回合就是 ×5。
     * `Math.max(1, …)` 只是让前几回合不至于反而变弱。
     */
    const white = state.units.find(
      (u) => ((u.status?.[WHITE_STATUS] ?? 0) as number) > 0 && u.hp > 0,
    );
    if (white && attacker.id !== white.id) {
      const mul = Math.max(1, state.turn * TIAN_XIA_JIE_BAI_COEF);
      damage = Math.max(1, Math.round(damage * mul));
    }

    if (!isCultivatorUnit(state, attacker)) return damage;
    let out = damage + Math.floor(atkModifier(attacker, state.unitTypes[attacker.type]) * swordMul(attacker, state.unitTypes[attacker.type]));
    /*
     * 族 6 的临时加成。放在这里而不是 `modifyStatAtk`：
     *   · 体术的 ×3 是"打出来的伤害"，不是面板攻击力——写进面板会让玩家
     *     按 ×3 去算攻城和反击，而那两条走的是别的钩子。
     *   · 御风术加的是"本回合移动格数"，只有伤害结算这一拍才知道要不要加。
     */
    /*
     * 2026-12-04 第 6 步：法术加成改成"每门法术一条状态"。
     * 倍率类和依赖场况的加成表达不成 `StatusDef` 的通用钩子，
     * 就继续在这里读——**核心不认识这些法术**。
     */
    const tiShu = spellStateOf(attacker, TI_SHU_STATUS);
    if (tiShu?.atkMul) out = Math.floor(out * tiShu.atkMul);
    if (spellStateOf(attacker, YU_FENG_STATUS)) out += attacker.moveSpent ?? 0;
    /*
     * 万族之劫：麾下有几种兵，就多几分攻击。
     *
     * 数的是**兵种种类**而不是个数：按个数给会让"爆兵"变成唯一解，
     * 而这条法术的意象是"万族来朝"——凑齐各族比堆同一族更契合。
     */
    if (spellStateOf(attacker, WAN_ZU_STATUS)) {
      const kinds = new Set<string>();
      for (const u of state.units) {
        if (u.owner === attacker.owner && u.hp > 0) kinds.add(u.type);
      }
      out += kinds.size;
    }
    return out;
  },
	modifySiegeDamage: ({ state, attacker, damage }) => {
    if (!isCultivatorUnit(state, attacker)) return damage;
    return Math.max(0, damage + Math.floor(atkModifier(attacker, state.unitTypes[attacker.type]) * swordMul(attacker, state.unitTypes[attacker.type])));
  },
	// 面板显示的是「普攻期望」：不随剑气纵横开关跳动，所以固定用 SWORD_BASE_MUL，
  // 不走 swordMul。这是策划决定，不是遗漏——改之前先确认需求。
  modifyStatAtk: ({ state, unit, atk }) => {
    if (!isCultivatorUnit(state, unit)) return atk;
    const mul = isSwordCultivatorType(state.unitTypes[unit.type]) ? SWORD_BASE_MUL : 1.0;
    return atk + Math.floor(atkModifier(unit, state.unitTypes[unit.type]) * mul);
  },
	// 护甲修正
	modifyArmor: ({ state, defender, armor, armorOf, visionOf }) => {
		// 法器：神识范围内按修士护甲加甲（「器灵」）。
		// 取范围内**护甲最高**的那位的一半，不叠加——堆修士不该变成乘法收益。
		if (isArtifact(state, defender)) {
			const bonus = artifactArmorBonus(
				state,
				defender,
				visionOf ?? (() => 0),
				armorOf ?? (() => 0),
			);
			return armor + bonus;
		}
		if (!isCultivatorUnit(state, defender)) return armor;
		// 护体灵光的盾甲：有盾才加，盾碎/到期就没了（护甲也只挡物理，和法术口径一致）
		return Math.max(0, armor + armorModifier(defender) + (shieldOf(defender)?.armor ?? 0));
	},
	/*
	 * 护体灵光：在扣真血之前把伤害吃掉。
	 *
	 * **碎盾那一击吃掉全部溢出**（作者明确要的手感）：不是"盾剩 5 点就只挡 5 点、
	 * 剩下 30 点穿透"，而是这一击整个被盾吃掉、盾消失。所以 `amount >= hp` 时
	 * 返回的是 `amount`，不是 `hp`。
	 */
	absorbDamage: ({ victim, amount }) => {
		const sh = shieldOf(victim);
		if (!sh) return 0;
		if (amount >= sh.hp) {
			breakShield(victim);
			return amount;
		}
		/*
		 * 没碎：把新盾值写回**同一条状态的数据**。
		 *
		 * 2026-12-04 第 6 步：原来是写回 `custom.shield`，现在写 `statusData`。
		 * 键就是状态 id `spell-shield`——数据跟着状态走，盾碎了状态没了，
		 * 数据自然读不到，不需要额外清理。
		 */
		victim.statusData = { ...(victim.statusData ?? {}), [SHIELD_STATUS]: { ...sh, hp: sh.hp - amount } };
		return amount;
	},
	// 射程修正
	/*
	 * 梦境边界：被困住的人踏不进圈外的格子。
	 *
	 * 走 `canEnterTile` 而不是 `canCommand`：他要能打、能施法，
	 * 只是**走不出这个圈**。`canCommand` 会连攻击一起封掉，那是封印的语义。
	 */
	/*
	 * 沉默：只封法术。
	 *
	 * 和 `canCommand` 分开：封住的是"念咒"，不是手脚——他还能走、还能普攻。
	 * 用 `canCommand` 会变成"整个人被钉住"，那是封印。
	 */
	canCastSkill: ({ unit }) => {
		if (((unit.status?.[SILENCE_STATUS] ?? 0) as number) > 0) {
			return '被沉默封住了法门，念不出法术';
		}
		return null;
	},

	canEnterTile: ({ unit, x, y }) => {
		const ring = unit.custom?.[DREAM_RING_KEY] as
			| { cx: number; cy: number; radius: number }
			| undefined;
		if (!ring) return true;
		return Math.abs(x - ring.cx) + Math.abs(y - ring.cy) <= ring.radius;
	},

	modifyRange: ({ state, unit, range }) => {
		if (!isCultivatorUnit(state, unit)) return range;
		/*
		 * 灵目术 / 破碎虚空的射程加成**不在这里**：它们是状态
		 * `spell-ling-mu` / `spell-po-sui`，由 `StatusDef.modifyRange` 算，
		 * 引擎会在扩展钩子**之前**调一次。这里只管境界带的 `RangeModifier`。
		 *
		 * 两边都写就会算两次——2026-12-04 第 6 步踩过（体术 ×3 被乘两次）。
		 */
		return range + RangeModifier(unit, state.unitTypes[unit.type]);
	},
	// ── 额外视野：异象点亮的那一格 ──────────────────
	// 这是**纯函数**，会被寻路、威胁圈、记忆刷新反复调用，所以
	// anomalyCellsFor 第一行就是 `s.current !== player` 早退。
	// 放进 visibleTilesOf 意味着 AI 也认：对面能据此派兵来劫杀。
	extraVision: ({ state, player }) => anomalyCellsFor(state, player),
	// ── 守御阵：把这一下伤害接到阵身上 ──────────────
	// 只换"谁掉血"，不换"谁被命中"：命中状态、击退、反击全部留在原目标身上。
	// 规则层的 hurtUnit 保证只问一次、接替者活着且在册、不会转给自己。
	// 中毒/灼烧/自损不走这条路径（它们本来就不经过 hurtUnit）。
	/*
	 * 谁会替这个单位挨这一下。
	 *
	 * 顺序：**先替劫灵身，再守御阵**。灵身是"专门为挡刀造出来的"，
	 * 让它先上才符合玩家的预期（造它的钱就是为这一刻花的）；
	 * 守御阵是顺手挡，不该抢在它前面把阵耗掉。
	 */
	redirectDamage: ({ state, victim }) => {
		/*
		 * 张冠李戴排在最前：它是"冲着我来的一切都给他"，
		 * 比替劫灵身（专为挡刀造的）和守御阵（顺手挡）都更根本。
		 */
		const transferred = daiTargetOf(state, victim);
		if (transferred) return transferred;

		const decoyId = victim.custom?.['lingShen'] as string | undefined;
		if (decoyId) {
			const decoy = state.units.find((u) => u.id === decoyId && u.hp > 0);
			// 距离是有意的约束：灵身被远远甩开就不该还替他挨打
			if (decoy && distBetweenUnits(state, victim, decoy) <= TI_JIE_LING_SHEN_BIND_RADIUS) {
				return decoy;
			}
		}
		return guardianFor(state, victim);
	},
	// 视野修正
	modifyVision: ({ state, unit, base }) => {
		if (!unit || !isCultivatorUnit(state, unit)) return base;
		// 灵目术的视野加成走 `StatusDef.modifyVision`（状态自己做），这里只管境界
		return Math.max(1, base + VisionModifier(unit));
	},
	// 攻击次数
	modifyAttacks: ({ state, unit, attacks }) => {
    if (unit.type === UNIT_IDS.SPIRIT_TOWER) {
      return (unit.custom?.burstCharges as number) ?? 0;
    }
		if (isCultivatorUnit(state, unit)) {
		  /*
		   * 天魔解体的「攻击次数 +1」**不在这里**，由 `StatusDef.modifyAttacks`
		   * 算（引擎在扩展钩子之后调）。这里只剩破碎虚空的 ×2：
		   * 倍率不是加减法，`StatusDef.modifyAttacks` 只做加减，所以留在这。
		   */
		  let out = attacks + attTimesModifier(unit);
		  if (spellStateOf(unit, PO_SUI_STATUS)) out = Math.floor(out * 2);
		  return out;
    }
    return attacks;
	},
	// 溅射半径
	modifySplash: ({ state, attacker, splash }) => {
		if (!isCultivatorUnit(state, attacker)) return splash;
		// 天魔解体的溅射加成走 `StatusDef.modifySplash`（状态自己做），这里只管境界
		return splash + SplashModifier(attacker);
	},
	// 移动修正
	modifyMove: ({ state, unit, move, visionOf }) => {
		// 法器：出了己方修士的神识就减半（「器灵」）。
		// 留 1 格保底——移动力被减速压到 1 时再减半会变成 0，
		// 那不是"飞剑掉地上"，那是"这件东西被永久钉死了"。
		if (isArtifact(state, unit)) {
			if (move <= 0) return move;
			const watched = visionOf ? cultivatorsCovering(state, unit, visionOf).length > 0 : false;
			if (watched) return move;
			return Math.max(1, Math.floor(move * ARTIFACT_MOVE_MUL));
		}
		if (!isCultivatorUnit(state, unit)) return move;
		/*
		 * 法相天地：身形撑不下四格时**动不了**。
		 *
		 * 用"移动力归零"而不是 `canCommand`：卡住的是身子，不是手脚——
		 * 他还能打、还能施法，只是挪不动。用 `canCommand` 会连攻击一起封掉，
		 * 那是另一种法术（封印）的语义。
		 */
		if (giantStuckOf(unit)) return 0;
		// 天魔解体 / 天外飞仙的移动加成走 `StatusDef.modifyMove`（状态自己做）
		return move + moveModifier(unit, state.unitTypes[unit.type]);
	},
  modifyYield: ({ state, unit, yields }) => {
    // 2027-01-01 16:28：灵田 → 灵草、灵矿 → 玄铁（照无人矿队 / 钛采矿站先例）。
    // 只加不减（灵石照旧）；物料包开着才多给。
    const def = state.unitTypes[unit.type];
    if (def && (def.id === 'cultivation-spirit-field' || def.id === 'cultivation-spirit-mine')) {
      if (state.config.expansionIds.includes('city-works')) {
        const out: typeof yields = { ...yields };
        cityWorksExternalBonus(def, out.gold ?? 0, out);
        yields = out;
      }
    }
    if (!hasAbility(def, 'mine-mountain-bonus')) return yields;
    let mountainCount = 0;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nx = unit.x + dx;
      const ny = unit.y + dy;
      // 必须显式判边界：直接写 (y+dy)*w+(x+dx) 的话，x 越界会绕到相邻行的
      // 另一头——灵矿站在最左列时，会把**上一行最右格**的山当成自己旁边，
      // 白拿 2 灵石（实测过）。
      if (!inBoundsOn(state, EARTH, nx, ny)) continue;
      const tile = earthTiles(state)[idxOn(state, EARTH, nx, ny)];
      if (tile && tile.terrain === 'mountain') {
        mountainCount++;
      }
    }
    if (mountainCount > 0) {
      // 每相邻一座高山，额外 +2 灵石
      const bonus = mountainCount * MINE_MOUNTAIN_STONE_BONUS;
      yields[SPIRIT_STONE] = (yields[SPIRIT_STONE] ?? 0) + bonus;
    }
    return yields;
  },
	// ── 宗门大殿（2026-11-08）──────────────────────
	//
	// 三条钩子干的是同一件事的两个面：**宗门只认"贴着它站的修士"**。
	//   · produceBlocked：有 ≥2 期的师父站着，才招得出这个流派；
	//   · modifyCost / modifyResourceCost：宗门里招弟子不收金币，改收灵石；
	//   · onTurnStart（下面）：贴着宗门打坐的弟子吃「传承」加成。
	//
	// 定价必须走钩子而不是写死在兵种表上：同一件修士，城市产线仍然卖金币，
	// 只有宗门这一条线收灵石。这就是 `source` 那个参数存在的全部理由。
	produceBlocked: ({ state, source, target }) => {
		// ① 山河敕令压住的地方不许兴建（任何产兵点都不行）
		const owner = source.kind === 'city' ? source.city.owner : source.camp.owner;
		const at = source.kind === 'city' ? source.city : source.camp;
		for (const m of marksOf(state)) {
			if (m.kind !== 'spell-edict' || m.owner === owner) continue;
			if (m.x !== at.x || m.y !== at.y) continue;
			const cust = (m.custom ?? {}) as { caster?: string; cx?: number; cy?: number };
			const caster = cust.caster ? state.units.find((u) => u.id === cust.caster) : undefined;
			if (!caster || caster.x !== cust.cx || caster.y !== cust.cy) continue;
			return '山河敕令压着这片地，无法兴建';
		}

		// ①b 绝地天通：敌方在术中期间产不出修士
		const sealed = state.units.some(
			(u) => u.owner !== owner && u.hp > 0 && ((u.status?.[SEAL_STATUS] ?? 0) as number) > 0,
		);
		if (sealed && isCultivatorDef(target)) return '绝地天通：天地断绝，修士降不下来';

		// ② 宗门只收修士弟子（原来的规则，顺序不能换：敕令比"收谁"更根本）
		if (source.kind !== 'camp') return null;
		if (state.unitTypes[source.camp.type]?.id !== SECT_ID) return null;
		if (!isCultivatorDef(target)) return `${state.unitTypes[source.camp.type].name}只收修士弟子`;
		// 灵体这类召唤物到不了这里（produceAt 在更前面就挡了），不重复判
		const allowed = sectRecruitableTypes(state, source.camp);
		if (!allowed.has(target.id)) {
			return `附近没有 ${SECT_MASTER_MIN_RANK} 期以上的${target.name}师傅`;
		}
		return null;
	},
	modifyCost: ({ state, source, cost }) => {
		if (source?.kind !== 'camp') return cost;
		return state.unitTypes[source.camp.type]?.id === SECT_ID ? 0 : cost;
	},
	modifyResourceCost: ({ state, source, baseCost, cost }) => {
		if (source?.kind !== 'camp') return cost;
		if (state.unitTypes[source.camp.type]?.id !== SECT_ID) return cost;
		// 金币那一段已经被 modifyCost 归零；这里按**原始金币价**折成灵石，
		// 而不是按折后价——以后要是再来一条"宗门打折"的规则，两次折算不会打架。
		return { ...cost, [SPIRIT_STONE]: (cost[SPIRIT_STONE] ?? 0) + sectRecruitStone(baseCost) };
	},
	// ── 修士：研发 / 研读 / 遗忘（2027-01-01 重置）──
	//
	// 按钮和判定是同一份（`researchProblem` / `spellLearnProblem` / `forgetProblem`）：
	// 面板拿它决定灰不灰，这里拿它决定放不放行。两处各写一遍就会变成
	// "按钮能点、点下去被拒"。
	//
	// 每组都带 `filter` + `search`（2026-11-20）：法术有 78 门，宗庙那一屏平铺下来
	// 是十几屏。界面不认"境界"这个概念，所以由这里告诉它"这一门属于第几层"，
	// 其余（搜索框、chip 行、折叠）交给通用的那套。
	unitActions: ({ state, unit, viewer }) => {
		if (unit.owner !== viewer) return [];
		const out: UnitActionOption[] = [];

		// 修士：站在宗门大殿附近 → 研发；带着书 / 站在藏经阁附近 → 研读；站在静心阁旁 → 遗忘
		if (!isCultivatorUnit(state, unit)) return [];

		const slots = spellSlotsOf(unit);
		const known = knownSpells(unit);

		/*
		 * 研发：修士站在宗门大殿附近（四邻 1 格或重合）+ 境界 n ≥ 法术 minRank。
		 * 不再有「阵营额度 / 研发过」：同一本书可以重复研发。
		 */
		{
			const sect = sectNearForResearch(state, unit);
			if (sect && !underConstruction(sect)) {
				for (const sp of SPELLS) {
					const problem = researchProblem(state, unit, sp);
					out.push({
						id: `research:${sp.skill.id}`,
						group: '研发',
						label: `研发「${sp.skill.name}」`,
						detail: sp.skill.summary,
						disabled: !!problem,
						note: problem ?? `${researchCostOf(sp)} 灵石`,
						filter: rankFilterOf(sp),
						search: spellSearchOf(sp),
					});
				}
			}
		}

		/*
		 * 研读：书在自己背包里，或者在旁边的藏经阁里（不分敌我，捡到谁的都能学）。
		 * 资格（境界门槛、法术位、流派）由 `spellLearnProblem` 判。
		 */
		{
			const avail = availableSpellsFor(state, unit);
			for (const sp of avail) {
				const problem = spellLearnProblem(state, unit, sp);
				out.push({
					id: `learn:${sp.skill.id}`,
					group: '研修',
					label: `学习「${sp.skill.name}」`,
					detail: sp.skill.summary,
					disabled: !!problem,
					note: problem ?? `法术位 ${known.length} / ${slots}`,
					filter: rankFilterOf(sp),
					search: spellSearchOf(sp),
				});
			}
		}

		/* 遗忘：站在己方静心阁旁边（保留） */
		if (silentPavilionNextTo(state, unit)) {
			for (const sk of known) {
				const sp = spellOf(sk.id);
				if (!sp) continue;
				const problem = forgetProblem(state, unit, sp);
				out.push({
					id: `forget:${sp.skill.id}`,
					group: '遗忘',
					label: `忘掉「${sp.skill.name}」`,
					detail: '腾出一个法术位；想再学要再找到这本书',
					confirm: `忘掉「${sp.skill.name}」？这个修士会立刻失去它，` +
						`腾出的法术位可以学别的。`,
					disabled: !!problem,
					note: problem ?? `法术位 ${known.length} / ${slots}`,
					filter: rankFilterOf(sp),
					search: spellSearchOf(sp),
				});
			}
		}

		/*
		 * 服用：身上有什么就列什么，**不需要站在任何地方**。
		 *
		 * 这是丹药和「法术」「炼丹」最本质的区别：药是随身带的，
		 * 法术要藏书楼、炼丹要炉子，而吃药只取决于"你兜里有没有"。
		 * 也正因为这样，敌方看不到这一组按钮——`unitActions` 只对本人调用，
		 * 而数量在视图层已经被 `redactUnit` 抹掉了。
		 */
		/*
		 * **「服用」不再在这里列**——
		 * 「两个专用面板（修真丹药列表、装甲块）也收进背包页」（用户拍板）：丹药已经住在
		 * `Unit.items` 里，由侧栏「背包 / 装备」页的 `use:i<uid>` 按钮吃（`useItemAction`
		 * → `ItemDef.onUse` → `apply`），可用性原因由 `ItemDef.useProblem` 给。
		 * 这里只留「炼丹」等非物品动作。
		 * （老的 `use:<丹药id>` 动作仍由 `onUnitAction` 认——老存档 / 回放兼容。）
		 */

		// 炼丹：站在炉子旁边才列。三颗都列出来（钱不够就灰着写原因），
		// 和炼器炉"看得见目标"同一口径。
		if (furnaceNextTo(state, unit)) {
			for (const pill of PILLS) {
				const problem = pillBrewProblem(state, unit.owner, unit, pill);
				out.push({
					id: `brew:${pill.id}`,
					group: '炼丹',
					label: `炼制「${pill.name}」`,
					detail: pill.summary,
					disabled: !!problem,
					note: problem ?? `${pill.cost.gold} 金 + ${pill.cost.stone} 灵石`,
				});
			}
		}
		return out;
	},
	onUnitAction: ({ state, unit, actionId }) => {
		/*
		 * `use:i<数字>` / `drop:i<数字>` 是**核心的通用物品动作**，
		 * 修文的 `UNIT_ACTION` 由核心在扩展之前分流到这里；这里再接一次是为了
		 * 走 `CULTIVATION_HOOKS.onUnitAction` 直接调用的测试（单元测试不过规则层）。
		 */
		const coreItem = parseItemActionId(actionId);
		if (coreItem) {
			if (coreItem.kind === 'use') return useItemAction(state, unit, coreItem.uid);
			if (coreItem.kind === 'release') return releaseItemAction(state, unit, coreItem.uid);
			if (coreItem.kind === 'pickup-unit') return pickUpUnitFormById(state, unit, coreItem.unitId);
			return dropItemAction(state, unit, coreItem.uid);
		}
		const m = /^(learn|research|forget|use|brew):(.+)$/.exec(actionId);
		if (!m) return `认不出这个操作：${actionId}`;
		const kind = m[1]!;

		/*
		 * 丹药先分流：`use:` / `brew:` 后面是 **PillDef 的 id**，不是法术 id。
		 * 混在下面那句 `spellOf` 里会被当成"没有这门法术"全拦掉。
		 *
		 * `use:<丹药id>` 已不在 `unitActions` 里列按钮了
		 * （服用按钮收进背包页的 `use:i<uid>`）；但老存档 / 回放 / 老测试还发这个动作，
		 * 下面 `onUnitAction` 仍认它，保持兼容。
		 */
		if (kind === 'use' || kind === 'brew') {
			const pill = pillOf(m[2]!);
			if (!pill) return '没有这种丹药';
			if (!isCultivatorUnit(state, unit)) return '只有修士才用丹药';
			const who = state.unitTypes[unit.type]?.name ?? unit.type;

			if (kind === 'use') {
				const problem = pillUseProblem(state, unit, pill);
				if (problem) return problem;
				// 先算效果再扣药：`apply` 返回 null 说明"这一颗现在用不上"，
				// 那时候不能把药扣掉（否则满血点一下就是白扔一颗）
				const log = pill.apply(state, unit);
				if (!log) return `这一颗「${pill.name}」现在用不上`;
				takePill(unit, pill.id);
				push(state, unit.owner, `${who}服下「${pill.name}」，${log}（还剩 ${pillsOf(unit)[pill.id] ?? 0} 颗）`);
				return null;
			}

			const problem = pillBrewProblem(state, unit.owner, unit, pill);
			if (problem) return problem;
			payForPill(state, unit.owner, pill);
			addPillIn(state, unit, pill.id);
			push(
				state,
				unit.owner,
				`${who}在炼丹炉旁炼成一颗「${pill.name}」（耗 ${pill.cost.gold} 金 + ${pill.cost.stone} 灵石）`,
			);
			return null;
		}

		const spell = spellOf(m[2]!);
		if (!spell) return '没有这门法术';

		if (kind === 'learn' || kind === 'forget') {
			if (!isCultivatorUnit(state, unit)) return '只有修士能做这件事';
			if (kind === 'learn') {
				const problem = spellLearnProblem(state, unit, spell);
				if (problem) return problem;
				// 书在背包里或旁边藏经阁里才能学（availableSpellsFor 算出「够得着的书」）
				const avail = availableSpellsFor(state, unit);
				if (!avail.some((x) => x.skill.id === spell.skill.id)) return `够不着《${spell.skill.name}》`;
				if (!teachSpell(unit, spell)) return `已经会「${spell.skill.name}」了`;
				push(state, unit.owner, `${state.unitTypes[unit.type]?.name ?? unit.type}学会了法术「${spell.skill.name}」`);
				return null;
			}
			const problem = forgetProblem(state, unit, spell);
			if (problem) return problem;
			if (!forgetSpell(unit, spell)) return `本来就不会「${spell.skill.name}」`;
			push(state, unit.owner, `${state.unitTypes[unit.type]?.name ?? unit.type}在静心阁静坐，忘掉了法术「${spell.skill.name}」`);
			return null;
		}

		// 研发：修士站在宗门大殿附近 + 境界够，花灵石产出一本书进自己背包（满了掉脚下）
		if (kind === 'research') {
			if (!isCultivatorUnit(state, unit)) return '只有修士能研发';
			const problem = researchProblem(state, unit, spell);
			if (problem) return problem;
			const cost = researchCostOf(spell);
			addRes(state.players[unit.owner], SPIRIT_STONE, -cost);
			const item = addItem(state, unit, bookItemId(spell.skill.id), { slot: 'book' });
			if (typeof item === 'string') {
				/* 背包 book 槽满了 → 书掉在修士脚下地上（不再退回灵石：研发已经发生了） */
				state.drops = state.drops ?? [];
				state.drops.push({
					x: unit.x,
					y: unit.y,
					board: boardIdOf(unit),
					fromType: `item:${bookItemId(spell.skill.id)}`,
				});
				push(state, unit.owner, `${state.unitTypes[unit.type]?.name ?? unit.type}研发出法术「${spell.skill.name}」（耗 ${cost} 灵石），背包满了，书掉在脚下`);
				return null;
			}
			push(state, unit.owner, `${state.unitTypes[unit.type]?.name ?? unit.type}研发出法术「${spell.skill.name}」，书已放进背包（耗 ${cost} 灵石）`);
			return null;
		}

		return `认不出这个操作：${actionId}`;
	},
	/*
	 * ── 放下物品之前（核心 beforeItemDrop）：藏经阁「放下」书 ──
	 *
	 * 藏经阁也是一个普通单位，背包里放着的书一样能按通用「放下」。
	 * 这里认领它的 drop：优先塞给附近（四邻 1 格或重合）背包有空位的己方修士，
	 * 没人才落到地上。**不触发藏经阁自己的收纳**（返回 true 后核心不再吹 onItemDropped）。
	 */
	beforeItemDrop: ({ state, unit, uid, itemId }) => {
		if (unit.type !== UNIT_IDS.SCRIPTURE_PAVILION) return false;
		const inst = itemsOf(unit).find((it) => it.uid === uid);
		if (!inst || inst.slot !== 'book') return false;
		const sp = spellOf(spellIdOfBook(itemId) ?? '');
		if (!sp) return false;
		const def = bookItemDef(sp);
		const receiver = nearbyCultivatorWithBookRoom(state, unit, def);
		if (receiver) {
			removeItem(unit, inst.uid);
			const r = addItem(state, receiver, def.id, { slot: 'book' });
			if (typeof r !== 'string') return true;
			/* 塞不进（理论上 canAddItem 已判过，兜底）→ 落地 */
		}
		removeItem(unit, inst.uid);
		state.drops = state.drops ?? [];
		state.drops.push({ x: unit.x, y: unit.y, board: boardIdOf(unit), fromType: `item:${itemId}` });
		return true;
	},
	/*
	 * ── 物品落地（核心 onItemDropped）：书掉在藏经阁/静心阁旁边 ──
	 *
	 * · 藏经阁附近（四邻 1 格或重合）：自动收进藏经阁的 book 槽（满了留地上）；
	 * · 静心阁附近：自动销毁（不写战报——战报要留给人真正关心的信息）；
	 * · 不分敌我：谁的书掉到旁边都能被收 / 被毁。
	 *
	 * 触发点：修士放下书、修士/藏经阁阵亡掉书、外部 spawnItem。藏经阁自己「放下」
	 * 书走的是另一条路（`drop:<uid>` 被本包在 `onUnitAction` 里拦走 → 优先塞附近修士背包），
	 * 那条路不会走到这里，所以不会「自己收自己」。
	 */
	onItemDropped: ({ state, x, y, board, itemId }) => {
		const sp = spellOf(spellIdOfBook(itemId) ?? '');
		if (!sp) return;
		const sil = pavilionNearTile(state, UNIT_IDS.SILENT_PAVILION, x, y, board);
		if (sil) {
			// 静心阁销毁：把刚落地的这条从 drops 里摘掉（同样落的其他书不动）
			state.drops = (state.drops ?? []).filter(
				(d) => !((d.board ?? EARTH) === board && d.x === x && d.y === y && d.fromType === `item:${itemId}`),
			);
			return;
		}
		const lib = pavilionNearTile(state, UNIT_IDS.SCRIPTURE_PAVILION, x, y, board);
		if (!lib) return;
		const def = bookItemDef(sp);
		const why = canAddItem(state, lib, def);
		if (why) return; // 满了 / 没有槽 → 留在地上
		addItem(state, lib, def.id, { slot: 'book' });
		state.drops = (state.drops ?? []).filter(
			(d) => !((d.board ?? EARTH) === board && d.x === x && d.y === y && d.fromType === `item:${itemId}`),
		);
	},
	/*
	 * ── 建筑建成（核心 onUnitBuilt）：藏经阁落成时扫一遍附近的旧书 ──
	 *
	 * 之前掉在附近的、无主（或谁的都行）的书书籍——建出来一座藏经阁就自动吸进背包。
	 * 同样遵循「附近 = 四邻 1 格或重合」「不分敌我」「满了留地上」。
	 */
	onUnitBuilt: ({ state, unit }) => {
		if (unit.type !== UNIT_IDS.SCRIPTURE_PAVILION) return;
		const board = (unit.board ?? EARTH);
		const fp = state.unitTypes[unit.type]?.footprint ?? 1;
		const ux2 = unit.x + fp - 1;
		const uy2 = unit.y + fp - 1;
		const drops = state.drops ?? [];
		const left: typeof drops = [];
		for (const d of drops) {
			const db = d.board ?? EARTH;
			if (db !== board) { left.push(d); continue; }
			const dx = Math.max(0, Math.max(d.x - ux2, unit.x - d.x));
			const dy = Math.max(0, Math.max(d.y - uy2, unit.y - d.y));
			if (dx + dy > 1) { left.push(d); continue; }
			if (!d.fromType.startsWith('item:')) { left.push(d); continue; }
			const id = d.fromType.slice('item:'.length);
			const sp = spellOf(spellIdOfBook(id) ?? '');
			if (!sp) { left.push(d); continue; }
			const def = bookItemDef(sp);
			const why = canAddItem(state, unit, def);
			if (why) { left.push(d); continue; }
			addItem(state, unit, def.id, { slot: 'book' });
		}
		state.drops = left;
	},
	/*
	 * 隐藏信息：丹药是"藏起来的实力"，敌方数不出你兜里还有几颗。
	 *
	 * 起丹药住在 `Unit.items`（`visible:'never'`），对手视图的
	 * `fog.ts → redactItems` 已经逐件按 `visible` 整件抹掉——这里不再碰 `custom`。
	 * 境界、灵力本来就该看得见（面板要显示"3 期剑修"）；buff 也不抹——
	 * 药力是**结果**，藏不住，这正是"看得见吃了药、看不见还有几颗"的分界。
	 *
	 * 留这条注释而不是删字段：老存档读进来时 `custom.pills` 会被迁移搬走（v16），
	 * 万一还有漏网的，这条钩子（不在了）也不会把别的东西动掉。
	 */
	// ── 回合开始：寿元判定 + 打坐 ──────────────────
	onTurnStart: ({ state, player, api }) => {
		/*
		 * ── 族 10 的回合开始结算 ────────────────────────────────
		 *
		 * 三件事都放在"某个人的回合开始"这一拍，因为它们的时钟就是回合：
		 *   · 胎中之谜：倒计时 −1，到 0 倒戈；
		 *   · 血脉侵蚀：按比例掉血（**内生损耗**，不该被守御阵接走、也不触发挨打）；
		 *   · 道化魔染：站在染区里的敌人被染一层，积满两层倒戈。
		 *
		 * 换主一律走 `api.convert`（规则层唯一出口）：它会顺手把"本回合不能再动"
		 * 和"击杀额度清零"做掉。直接改 `owner` 会漏，而且不会报错。
		 */
		for (const u of [...state.units]) {
			if (u.hp <= 0 || u.owner !== player) continue;

			const convertIn = u.custom?.['convertIn'] as { turns: number; to: string } | undefined;
			if (convertIn) {
				if (convertIn.turns <= 1) {
					const rest = { ...(u.custom ?? {}) };
					delete rest['convertIn'];
					u.custom = rest;
					api.convert(state, u, convertIn.to as never, `胎中之谜解开：${unitNameOf(state, u)} 倒戈`);
				} else {
					u.custom = { ...(u.custom ?? {}), convertIn: { ...convertIn, turns: convertIn.turns - 1 } };
				}
			}

			const erode = u.custom?.['erode'] as { pct: number; to: string } | undefined;
			if (erode) {
				const dmg = Math.max(1, Math.round(api.maxHpOf(state, u) * erode.pct));
				api.hurt(state, u, dmg, { attrition: true });
				// 掉到 0 的收场在 onUnitKilled 里（那边会按 erode 直接倒戈）
			}
		}

		/*
		 * 平等图腾：境界动态化 + **连锁反应**。
		 *
		 * 迭代到不动点为止：
		 *   境界↑ → `VisionModifier` 让视野变大 → 看到更强的敌人 → 境界↑ …
		 * 视野里一个修士都没有就直接落到 0（作者要的"全部离开视野就掉 0"）。
		 *
		 * 上限 8 轮只是防"两边都挂着图腾"时的互指无限递归；正常局面两三轮就收敛。
		 */
		for (const u of state.units) {
			if (u.hp <= 0 || u.owner !== player) continue;
			const on = ((u.status?.[EQUALITY_STATUS] ?? 0) as number) > 0;
			if (!on) {
				// 状态没了就把覆盖摘掉，境界回到自己的修为
				if (u.custom && u.custom['rankOverride'] !== undefined) {
					const rest = { ...u.custom };
					delete rest['rankOverride'];
					u.custom = rest;
				}
				continue;
			}
			let best = 0;
			for (let i = 0; i < 8; i++) {
				u.custom = { ...(u.custom ?? {}), rankOverride: best };
				const vision = Math.max(
					1,
					(state.unitTypes[u.type]?.vision ?? 0) + VisionModifier(u),
				);
				let maxEnemy = 0;
				for (const e of state.units) {
					if (e.hp <= 0 || e.owner === u.owner) continue;
					if (!isCultivatorUnit(state, e)) continue;
					if (Math.abs(e.x - u.x) + Math.abs(e.y - u.y) > vision) continue;
					maxEnemy = Math.max(maxEnemy, getRank(e));
				}
				if (maxEnemy === best) break;
				best = maxEnemy;
			}
			u.custom = { ...(u.custom ?? {}), rankOverride: best };
		}

		/*
		 * 斩仙飞刀：记满三回合，刀落。
		 *
		 * 判"挪没挪开"用**记录点**（曼哈顿 1 格内算没动）：草案里的"记录位置"
		 * 只有在"跑得掉"时才有意义，否则它就只是一个延迟 3 回合的伤害。
		 * 落刀用 `attrition`——这一刀没有攻方，也不该被守御阵接走。
		 */
		for (const u of [...state.units]) {
			if (u.hp <= 0) continue;
			const mark = knifeMarkOf(u);
			if (!mark || mark.by !== player) continue;
			if (mark.turns > 1) {
				u.custom = { ...(u.custom ?? {}), feiDao: { ...mark, turns: mark.turns - 1 } };
				continue;
			}
			const rest = { ...(u.custom ?? {}) };
			delete rest['feiDao'];
			u.custom = rest;
			const moved = Math.abs(u.x - mark.x) + Math.abs(u.y - mark.y);
			if (moved > 1) {
				api.pushLog(state, player, `斩仙飞刀落空：${unitNameOf(state, u)} 已经不在记录的位置`);
				continue;
			}
			api.hurt(state, u, mark.dmg, {
				attrition: true,
				logText: `斩仙飞刀落下：${unitNameOf(state, u)} 受到 ${mark.dmg} 点伤害`,
			});
		}

		/*
		 * 簇 A 的三条"下一回合生效"（都放在回合开始这一拍）：
		 *
		 *   · 缩地成寸：记好的落点这一刻生效——**瞬移**，不走寻路，
		 *     所以中间隔山隔水都一样（它卖的就是这个）；
		 *   · 天外飞仙：蓄力还了，移动力拉满一回合；
		 *   · 苍蜣登阶：每 5 回合检定一次，还活着就长修为。
		 */
		for (const u of [...state.units]) {
			if (u.hp <= 0 || u.owner !== player) continue;

			const step = u.custom?.['suoDi'] as { x: number; y: number } | undefined;
			if (step) {
				const rest = { ...(u.custom ?? {}) };
				delete rest['suoDi'];
				u.custom = rest;
				// 落点这一刻还站得住就过去；被人抢占了就留在原地（不硬挤）
				const taken = state.units.some(
					(o) => o.id !== u.id && o.hp > 0 && coversTile(state, o, step.x, step.y),
				);
				if (!taken && api.canStandAt(state, boardIdOf(u), step.x, step.y, u.type, { ignoreUnits: true })) {
					u.x = step.x;
					u.y = step.y;
					api.pushLog(state, player, `缩地成寸：${unitNameOf(state, u)} 一步踏到 (${step.x},${step.y})`);
				} else {
					api.pushLog(state, player, `缩地成寸没能落下：${unitNameOf(state, u)} 的落点被占了`);
				}
			}

			if (u.custom?.['feiXianCharge']) {
				const rest = { ...(u.custom ?? {}) };
				delete rest['feiXianCharge'];
				u.custom = rest;
				applySpellState(state, u, TIAN_WAI_STATUS, 1, { move: 99 });
				api.pushLog(state, player, `天外飞仙：${unitNameOf(state, u)} 这一回合可一步千里`);
			}

			/*
			 * 苍蜣登阶：用"第几个 5 回合"判断，而不是 `turn % 5 === 0`。
			 *
			 * 取模会被"hook 在加一之前还是之后跑"这种细节坑到：只要有一次
			 * 跳过了 5 的倍数，那一个周期的检定就永远丢了。记下已检定的批次，
			 * 跨过新的批次就检定一次，早晚都不漏。
			 *
			 * 2026-12-18 第 8 节：批次按**轮**（`state.round`，走完一圈才 +1）算，
			 * 不再用行动序号 `state.turn`——3 人局下「5 回合」会变成 1.6 轮。
			 */
			if (((u.status?.[BEETLE_STATUS] ?? 0) as number) > 0) {
				const bucket = Math.floor((state.round ?? 0) / 5);
				const last = Number(u.custom?.['beetleBucket'] ?? 0);
				if (bucket > last) {
					const gain = Number(u.custom?.['beetleExp'] ?? 15);
					addExp(u, state, gain);
					u.custom = { ...(u.custom ?? {}), beetleBucket: bucket };
					api.pushLog(state, player, `苍蜣登阶：${unitNameOf(state, u)} 检定通过，修为 +${gain}`);
				}
			}
		}

		/*
		 * 世界阴面：乱流每回合撕一次，以及"放逐到期自己爬回来"。
		 *
		 * 伤害按**自己的回合**结算（和灵力、修炼同一拍）：两人局一回合 tick 两次，
		 * 放在"回合开始"就自然等于"每个单位每轮挨一次"。
		 */
		for (const u of [...state.units]) {
			if (u.hp <= 0 || u.owner !== player) continue;

			/*
			 * 2026-12-20 R1 / E 步：阴影乱流的「每回合掉血」从这段手扫挪到了
			 * `shadow` 地形自己的 `hooks.onTurnStart`（见 cultivation-packs.ts）——
			 * 地形效果归地形定义管，这里不再点名 SHADOW_BOARD。
			 * 「放逐到期自己爬回来」仍在这里（那是放逐状态的事、不是地形的事）。
			 */

			const ban = u.custom?.[BANISH_KEY] as BanishMark | undefined;
			if (ban) {
				if (ban.turns > 1) {
					u.custom = { ...(u.custom ?? {}), [BANISH_KEY]: { ...ban, turns: ban.turns - 1 } };
					continue;
				}
				// 回来：优先回原位，被占了就在阳面找一格空地（阴面不产兵，扫一遍很便宜）
				const rest = { ...(u.custom ?? {}) };
				delete rest[BANISH_KEY];
				u.custom = rest;
				const back = freeSpotOnEarth(state, ban.x, ban.y);
				u.board = ban.board;
				u.x = back.x;
				u.y = back.y;
				u.moved = true;
				u.acted = true;
				api.pushLog(state, player, `虚空放逐结束：${unitNameOf(state, u)} 从阴面爬了回来（${back.x},${back.y}）`);
			}
		}

		/*
		 * 烂柯棋局：到期把快照复制回来。
		 *
		 * 计数按**它自己的主人**的回合走（和侵蚀、放逐同一套时钟）：
		 * 两人局一回合 tick 两次，挂在"回合开始"就正好是每个单位每轮一次。
		 */
		for (const rec of [...(state.timeGap ?? [])]) {
			if (rec.unit.owner !== player) continue;
			if (rec.left > 1) {
				rec.left -= 1;
				continue;
			}
			state.timeGap = (state.timeGap ?? []).filter((r) => r !== rec);
			returnFromTimeGap(state, rec, (owner, text) => api.pushLog(state, owner as never, text));
		}

		// 法相天地：每回合重算一次"卡住没有"（挡路的人走开就自动解开）
		for (const u of state.units) {
			if (u.hp <= 0 || u.owner !== player) continue;
			if (u.custom?.['footprint'] !== 2) continue;
			refreshGiantStuck(state, api, u);
		}

		// 道化魔染：染区里每回合 +1 层
		for (const mark of marksOf(state)) {
			if (mark.kind !== 'spell-tint' || mark.owner !== player) continue;
			for (const u of state.units) {
				if (u.hp <= 0 || u.owner === mark.owner) continue;
				if (!coversTile(state, u, mark.x, mark.y)) continue;
				const tint = u.custom?.['tint'] as { to: string; layers: number } | undefined;
				const layers = (tint?.layers ?? 0) + 1;
				if (layers >= DAO_HUA_MO_RAN_LAYERS) {
					const rest = { ...(u.custom ?? {}) };
					delete rest['tint'];
					u.custom = rest;
					api.convert(state, u, mark.owner, `道化魔染：${unitNameOf(state, u)} 被染透，倒戈`);
				} else {
					u.custom = { ...(u.custom ?? {}), tint: { to: mark.owner, layers } };
				}
			}
		}

		// 灵气场：每方回合走一步。必须在遍历单位之前——它和"谁在场上"无关，
		// 是环境自己的演化；后面的交换读的正是这一步之后的结果。
		stepQiField(state);

		// 众妙之门：每回合给半径内的友方修士添一份修为。
		// 放在"遍历单位刷灵力"之前——它不依赖灵力，也不该被某个修士的死亡顺序影响。
		for (const gate of state.units) {
			if (gate.hp <= 0 || gate.owner !== player) continue;
			const radius = Number(gate.custom?.['gateRadius'] ?? 0);
			const exp = Number(gate.custom?.['gateExp'] ?? 0);
			if (radius <= 0 || exp <= 0) continue;
			for (const u of state.units) {
				if (u.owner !== player || !isCultivatorUnit(state, u)) continue;
				if (distBetweenUnits(state, gate, u) > radius) continue;
				addExp(u, state, exp);
			}
		}

		for (const u of state.units) {
      if (u.owner !== player) continue;
      if (u.owner === player && u.type === UNIT_IDS.SPIRIT_TOWER && u.custom?.burstCharges) {
        delete u.custom.burstCharges;
      }
      if (!isCultivatorUnit(state, u)) continue;
      // 灵力：刷新上限并回一点。放在最前面——它和寿元无关，
      // 一个这回合就要坐化的修士，灵力也该按当前境界结算。
      regenMana(u);
      // 灵气交换：必须等在 regenMana 之后。它补的是"基础恢复完"剩下的缺口——
      // 放在前面，玩家看到的就是"我缺 30、环境补了 8、然后又 +30"这种算不清的账。
      exchangeMana(state, u);
      /*
       * 寿元改成「天人五衰」倒计时（旧寿元字段/超龄惩罚/坐化倒计时都删掉）。
       * 回合开始先补齐：逆天者身上没有天人五衰（新兵 / 老存档 / 被清掉）→ 贴初值
       * （层数 = 当前境界基础寿元）；层数到 0 的寿尽判定在核心 `tickStatuses` 里做。
       */
      if (hasDefier(u) && heavenlyDecayOf(u) <= 0 && !u.custom?.['cultivation:heavenlyDoomed']) {
        applyHeavenlyDecay(u);
      }

      // 打坐：老死前照常修炼
      //
      // 宗门传承按"贴着宗门站的最高境界 − 自己 − 1"放大这一次打坐。
      // 乘在这里而不是改进 getExpGrowth：那个函数只拿得到 Unit，
      // 看不见棋盘上有没有宗门，改进它就得把 GameState 塞进去（或做缓存），
      // 而缓存会过期——师父一走加成还挂着，玩家根本没法验证规则。
      addExp(u, state, getExpGrowth(u, state.unitTypes[u.type]) * sectLegacyMul(state, u));

      /*
       * ── 消化历练（2026-12-14）───────────────────────────────────
       *
       * 把仓库里攒的历练转成修为。**这一步才是战斗真正换来升级的地方**——
       * 打的时候只是往仓库里放原料（见 `onDealDamage`），
       * 每到自己的回合才把原料变成修为。
       *
       * ── 为什么挨着打坐放 ──────────────────────────────────────
       *
       * 两者都是"这个单位每回合自动获得的成长"，同一个性质、同一个时机，
       * 放在一起玩家算账最清楚：本回合 = 打坐 + 消化。
       * 而且它必须在 `addExp(打坐)` **之后**——否则一次 `addExp` 里
       * 同时进两笔，跨级判定会只看最后一次，容易少升一级。
       *
       * ── 魔修也吃这一条 ────────────────────────────────────────
       *
       * 旧版魔修"不吃击杀历练"，因为那会和血祭的每回合上限打架。
       * 现在不会了：魔修的转化效率是 0.5（`drillConvOf`），
       * 而消化上限对所有人都一样，血祭照旧是另一条独立的路。
       * 这两个数相乘就是他的上限，天然咬合，不需要"整个跳过"这种特例。
       */
      const digested = digestDrill(u, state.unitTypes[u.type]);
      if (digested.gain > 0) {
        addExp(u, state, digested.gain);
        /*
         * 战报：只在**消化得比较多**的时候说一句。
         *
         * 每回合都写一条"消化了 13 点历练"会把战报刷满——那是面板该说的，
         * 不是战报该说的（面板上有一行常驻的「战斗历练：x/y」）。
         * 这里只在"这一下真的推动了什么"的时候出声：跨级。
         * 跨级由 `addExp` 自己写"突破至 X 期"，所以这里其实不用补——
         * 留这个分支是为了以后想加"消化爆满"提示时有地方挂。
         */
      }
		}

		/*
		 * ── 载具 / 太空货箱 / 在途火箭内的单位（烂柯棋局时间静止除外）──
		 *
		 * 运输机、运输船、发射井、货箱与在途航道里的单位时间照常流逝：
		 *   · 修士照常计算寿元（age 已由核心 +1）、超龄警告、油尽灯枯后在载具中坐化；
		 *   · 灵力基础回复、基础打坐（不吃宗门传承 / 灵气场 / 众妙之门）与消化历练照常进行；
		 *   · 胎中之谜、血脉侵蚀、斩仙飞刀、平等图腾覆盖照常推进，不可靠上载具永久冻结。
		 */
		for (const entry of stowedEntries(state)) {
			const u = entry.unit;
			if (u.hp <= 0) continue;

			// 1. 斩仙飞刀（按施法者回合推进；若载具已带离记录点 > 1 格或正在星际航道中则落空）
			const mark = knifeMarkOf(u);
			if (mark && mark.by === player) {
				if (mark.turns > 1) {
					u.custom = { ...(u.custom ?? {}), feiDao: { ...mark, turns: mark.turns - 1 } };
				} else {
					const rest = { ...(u.custom ?? {}) };
					delete rest['feiDao'];
					u.custom = rest;
					const cx = entry.carrier?.x ?? u.x;
					const cy = entry.carrier?.y ?? u.y;
					const moved = entry.source === 'transit' ? Infinity : Math.abs(cx - mark.x) + Math.abs(cy - mark.y);
					if (moved > 1) {
						api.pushLog(state, player, `斩仙飞刀落空：${unitNameOf(state, u)} 已经不在记录的位置`);
					} else {
						u.hp = Math.max(0, u.hp - mark.dmg);
						api.pushLog(state, player, `斩仙飞刀落下：${unitNameOf(state, u)} 在载具中受到 ${mark.dmg} 点伤害`);
						if (u.hp <= 0) {
							entry.remove();
							recordStowedLoss(state, u);
							continue;
						}
					}
				}
			}

			if (u.owner !== player) continue;

			// 2. 胎中之谜：到期在载具旁现身倒戈（无空地则在载具内叛变失踪）
			const convertIn = u.custom?.['convertIn'] as { turns: number; to: string } | undefined;
			if (convertIn) {
				if (convertIn.turns <= 1) {
					const rest = { ...(u.custom ?? {}) };
					delete rest['convertIn'];
					u.custom = rest;
					const host = entry.carrier;
					let ejected = false;
					if (host) {
						const board = boardIdOf(host);
						for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
							const nx = host.x + dx;
							const ny = host.y + dy;
							if (!api.canStandAt(state, board, nx, ny, u.type)) continue;
							entry.remove();
							u.x = nx;
							u.y = ny;
							if (host.board !== undefined) u.board = host.board;
							else delete u.board;
							state.units.push(u);
							api.convert(state, u, convertIn.to as never, `胎中之谜解开：${unitNameOf(state, u)} 从载具中现身倒戈`);
							ejected = true;
							break;
						}
					}
					if (!ejected) {
						entry.remove();
						recordStowedLoss(state, u);
						state.log.push({
							turn: state.turn,
							player,
							text: `胎中之谜解开：${unitNameOf(state, u)} 在载具中倒戈失踪`,
							open: true,
						});
					}
					continue;
				}
				u.custom = { ...(u.custom ?? {}), convertIn: { ...convertIn, turns: convertIn.turns - 1 } };
			}

			// 3. 血脉侵蚀
			const erode = u.custom?.['erode'] as { pct: number; to: string } | undefined;
			if (erode) {
				const dmg = Math.max(1, Math.round(api.maxHpOf(state, u) * erode.pct));
				u.hp = Math.max(0, u.hp - dmg);
				if (u.hp <= 0) {
					entry.remove();
					recordStowedLoss(state, u);
					state.log.push({
						turn: state.turn,
						player,
						text: `${unitNameOf(state, u)} 在载具中血脉侵蚀而亡`,
						open: true,
					});
					continue;
				}
			}

			// 4. 平等图腾在货舱内无视野，不维持高阶覆盖；清理失效蓄力
			const eqOn = ((u.status?.[EQUALITY_STATUS] ?? 0) as number) > 0;
			if (!eqOn) {
				if (u.custom && u.custom['rankOverride'] !== undefined) {
					const rest = { ...u.custom };
					delete rest['rankOverride'];
					u.custom = rest;
				}
			} else {
				u.custom = { ...(u.custom ?? {}), rankOverride: 0 };
			}
			if (u.custom?.['suoDi'] || u.custom?.['feiXianCharge']) {
				const rest = { ...u.custom };
				delete rest['suoDi'];
				delete rest['feiXianCharge'];
				u.custom = rest;
			}

			if (!isCultivatorUnit(state, u)) continue;

			// 5. 修士寿元判定与基础成长
			regenMana(u);
			const age = u.age ?? 0;
			const lifespan = ensureLifespan(u);
			/* 寿元口径统一走「天人五衰」倒计时（2026-12-22 用户定，旧 age 超龄坐化已删）：
			 * 新兵 / 老存档 / 刚转运进来的修士身上还没有逆天者时，和棋盘修士一样先补挂逆天者，
			 * 再补「天人五衰」初值（层数 = 当前境界寿元）；层数到 0 由核心 tickStatuses 的
			 * onExpire 判死、sweepDeadStowed 清出货舱。货舱里的人和棋盘上同一条规则；
			 * main 的旧 age 体系（ensureLifespan / isDoomed 按超龄 3 年判死）在这里不再用。 */
			if (!hasDefier(u)) grantAbility(u, DEFIER_ABILITY_ID);
			if (hasDefier(u) && heavenlyDecayOf(u) <= 0 && !u.custom?.['cultivation:heavenlyDoomed']) applyHeavenlyDecay(u);
			void age; void lifespan;
			if (age === -1) {
				state.log.push({ turn: state.turn, player, text: `${state.unitTypes[u.type].name}寿元将尽，身体每况愈下。` });
			}
			addExp(u, state, getExpGrowth(u, state.unitTypes[u.type]));
			const digested = digestDrill(u, state.unitTypes[u.type]);
			if (digested.gain > 0) addExp(u, state, digested.gain);
		}
	},

	// ── 回合结束：熄灭别人的异象 ──────────────────
	// 只清"别人"的：突破发生在自己回合，如果自己回合结束也清，
	// 那盏灯还没等到敌方回合就被自己掐了。
	onTurnEnd: ({ state, player, hurt, log }) => {
		clearAnomaliesOfOthers(state, player);

		/*
		 * 化身分神到期。
		 *
		 * 在自己的回合末结算，而不是"每回合都减"：分身是"自己的"召唤物，
		 * 按主人的回合数计才符合"持续 N 回合"的读法。
		 *
		 * 用 `hurt` 而不是直接删：扣血到 0 之后由规则层统一清场，
		 * 死亡流程（战报、经验回流）一条都不会漏。
		 */
		for (const u of state.units) {
			if (u.owner !== player || u.hp <= 0) continue;
			const turns = Number(u.custom?.['cloneTurns'] ?? 0);
			if (!turns) continue;
			const left = turns - 1;
			if (left > 0) {
				u.custom = { ...(u.custom ?? {}), cloneTurns: left };
				continue;
			}
			log(player, `${state.unitTypes[u.type]?.name ?? '化身'}的化身消散了`);
			hurt(u, u.hp);
		}
		// 载具/货箱/在途火箭内的化身分神照常倒计时并消散，不可靠上载具永久存续
		for (const entry of stowedEntries(state)) {
			const u = entry.unit;
			if (u.owner !== player || u.hp <= 0) continue;
			const turns = Number(u.custom?.['cloneTurns'] ?? 0);
			if (!turns) continue;
			const left = turns - 1;
			if (left > 0) {
				u.custom = { ...(u.custom ?? {}), cloneTurns: left };
				continue;
			}
			u.hp = 0;
			entry.remove();
			recordStowedLoss(state, u);
			log(player, `${state.unitTypes[u.type]?.name ?? '化身'}的化身在载具中消散了`);
		}
	},

	// ── 面板信息 ───────────────────────────────────
	// ── 完全封印：被压到 0 移动力的单位不能下任何命令 ──
	// 规则层会在移动/攻击/攻城/放技能/建造五个入口统一问它。
	// 面板上也要写一行，否则玩家只看到"点了没反应"。
	//
	// 麻痹也走这一条：「动不了」必须对移动、攻击、施法同时生效。分散着写
	// 迟早出现"能动但打不了"这种半瘫，而且只在特定动作上复现，很难查。
	// 封印优先于麻痹报理由——封印是持续状态，麻痹只是这一回合的事，
	// 先告诉玩家更根本的那条。
	canCommand: ({ state, unit }) => sealedReasonOf(state, unit) ?? (isStunned(unit) ? '麻痹中，无法行动' : null),
	/*
	 * 山河敕令压住的地不能兴建。
	 *
	 * 判据和留痕那边一致：**施法者还站在原地**才算数（人走了场就散了，
	 * 只是散场的时机在回合结算，这里不能再等那一拍，所以自己复核一次）。
	 * 只封别人的敕令——自己人的场地当然不挡自己。
	 */
	/*
	 * 山河敕令压住的地不能兴建 —— 已经并进上面那个 `produceBlocked` 的 ① 段。
	 * 同一个钩子只能有一个实现，分两处写会互相覆盖（TS 也会直接报重复键）。
	 */
	getUnitPanelLines: ({ state, unit, viewer }) => {
		const lines = getCultivationPanelLines(state, unit, viewer);
		const sealed = sealedReasonOf(state, unit);
		if (sealed) lines.push(`封印：${sealed}`);
		return lines;
	},
	// 空地上有什么，核心不知道——它只认识"平原/森林"，灵气浓度是扩展写在
	// `Tile.custom.qi` 里的。所以文案也由扩展出。
	getTilePanelLines: ({ state, x, y }) => {
		const q = qiAt(state, x, y);
		const src = qiSourceLabel(state, x, y);
		return [`灵气浓度：${Math.round(q)} / ${QI_MAX}${src ? `（${src}）` : ''}`];
	},
	/*
	 * 顶栏那个「灵气」chip：悬停看全图、点一下钉住（交互在 main.ts）。
	 *
	 * 核心拿到的是"哪几格染什么色"，不知道绿色代表浓度——所以这个视图
	 * 换个语境能变成"污染视图""视野视图"，核心一行不用改。
	 */
	boardViews: () => [
		{
			id: 'cultivation-qi',
			label: '灵气',
			hint: '悬停查看视野内的灵气浓度；点一下钉住，再点取消',
			cells: ({ state }) => qiOverlayCells(state),
		},
	],
};

/** 战报里用的兵种名；兵种表被改坏也不该让钩子炸掉 */
function unitNameOf(s: GameState, u: Unit): string {
	return s.unitTypes[u.type]?.name ?? u.type;
}

/**
 * 在阳面找一格能站的地方：优先回原位（原主走开之后那格往往还空着），
 * 被人占了就整张图扫一遍。扫不到就贴着原点多试几圈——总比把人卡在阴面好。
 */
function freeSpotOnEarth(s: GameState, ox: number, oy: number): { x: number; y: number } {
	const taken = (x: number, y: number) =>
		s.units.some((o) => o.hp > 0 && (o.board ?? 'earth') === 'earth' && coversTile(s, o, x, y));
	if (ox >= 0 && oy >= 0 && ox < earthW(s) && oy < earthH(s) && !taken(ox, oy)) return { x: ox, y: oy };
	for (let r = 1; r < Math.max(earthW(s), earthH(s)); r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				const x = ox + dx;
				const y = oy + dy;
				if (x < 0 || y < 0 || x >= earthW(s) || y >= earthH(s)) continue;
				if (!taken(x, y)) return { x, y };
			}
		}
	}
	return { x: Math.max(0, Math.min(earthW(s) - 1, ox)), y: Math.max(0, Math.min(earthH(s) - 1, oy)) };
}
