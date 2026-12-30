// 各种身份认定
import type { GameState, Unit, UnitTypeDef } from '../types.ts';
import { hasAbility } from '../abilities.ts';
import {
  CULTIVATOR_ABILITY_ID,
  SWORD_CULTIVATOR_ABILITY_ID,
  BODY_CULTIVATOR_ABILITY_ID,
  BLOOD_CULTIVATOR_ABILITY_ID,
  SOUL_CULTIVATOR_ABILITY_ID,
} from './abilities/identity-abilities.ts';

/**
 * 本扩展所有兵种的 id。
 *
 * 以前这批字符串有两个副本：`units.ts` 里每个 `id:` 写一遍，这里再用一个 Set
 * 写一遍。改 id 要记得改两处，漏一处就是"这个兵种既存在又不被当成修士"。
 * 现在只有这一份，`units.ts` 的 `id:` / `builds:` 全部引用它。
 */
export const UNIT_IDS = {
  QI_CULTIVATOR: 'qi-cultivator',
  SWORD_CULTIVATOR: 'sword-cultivator',
  BODY_CULTIVATOR: 'body-cultivator',
  BLOOD_CULTIVATOR: 'blood-cultivator',
  SOUL_CULTIVATOR: 'soul-cultivator',
  SPIRIT: 'cultivator-spirit',
  SERVANT: 'cultivation-servant',
  DEACON: 'cultivation-deacon',
  STEWARD: 'cultivation-steward',
  // 召唤物（只能由法术造出来，建造表里没有）
  LING_SHEN: 'cultivation-ling-shen',
  CLONE: 'cultivation-clone',
  MIAO_MEN: 'cultivation-miao-men',
  HUN_DENG: 'cultivation-hun-deng',
  SPIRIT_FIELD: 'cultivation-spirit-field',
  SPIRIT_MINE: 'cultivation-spirit-mine',
  SPIRIT_TOWER: 'cultivation-spirit-tower',
  SPIRIT_SPRING: 'cultivation-spirit-spring',
  SECT: 'cultivation-sect',
  SCRIPTURE_PAVILION: 'cultivation-scripture-pavilion',
  SILENT_PAVILION: 'cultivation-silent-pavilion',
  ALCHEMY_FURNACE: 'cultivation-alchemy-furnace',
  FORGE_1: 'cultivation-forge-1',
  FORGE_2: 'cultivation-forge-2',
  FORGE_3: 'cultivation-forge-3',
  ARTIFACT_WOOD: 'cultivation-artifact-wood',
  ARTIFACT_STONE: 'cultivation-artifact-stone',
  ARTIFACT_WATER: 'cultivation-artifact-water',
  ARTIFACT_FIRE: 'cultivation-artifact-fire',
  FORMATION_MASTER: 'cultivation-formation-master',
  FORMATION_MASTER_2: 'cultivation-formation-master-2',
  FORMATION_MASTER_3: 'cultivation-formation-master-3',
  KILL_FORMATION: 'cultivation-kill-formation',
  SEAL_FORMATION: 'cultivation-seal-formation',
  TELEPORT_FORMATION: 'cultivation-teleport-formation',
  GUARD_FORMATION: 'cultivation-guard-formation',
} as const;

// 修士身份判定
//
// 2026-12-30 能力化：身份由能力声明（`cultivator`「修炼者」/ `artifact`「法器」/
// 流派能力 `cultivator-sword` …），不再按兵种 id 名单判（旧 `CULTIVATOR_IDS` 已删）。
// 「谁挂能力谁就是」——加新流派只要给兵种挂能力，判定点一个字不改。

/**
 * 变体 id → 原始兵种 id。
 *
 * 肉鸽（`src/roguelike`）会给单位套"变体"：我方加成、境界加成会把 `u.type`
 * 改写成 `rg:qi-cultivator@攻@移@甲@血`，工事还有自己的缩放变体。
 * 本扩展认兵种**只认 id**，不剥这一层的话，玩家带加成的修士会一夜之间
 * 不被当成修士：不打坐涨修为、不放法术、吃不到境界——而它看起来还叫炼气士。
 *
 * 只剥"前缀"和"@参数"，不碰真实 id（真实 id 里没有冒号也没有 @）。
 */
export function baseUnitId(id: string): string {
  return id.split('#')[0]!.replace(/^(?:[^:@]+:)+/, '').split('@')[0]!.replace(/~[LR]\d+$/g, '');
}

/** 从兵种定义查「是不是修士」（挂了 `cultivator`「修炼者」能力）。 */
export function isCultivatorDef(def: UnitTypeDef | undefined | null): boolean {
  return hasAbility(def ?? undefined, CULTIVATOR_ABILITY_ID);
}

/** 从单位查。给钩子用——钩子里拿到的几乎都是 Unit。 */
export function isCultivatorUnit(s: GameState, u: Unit): boolean {
  return isCultivatorDef(s.unitTypes[u.type]);
}

/**
 * 是不是剑修（挂了 `sword-cultivator` 能力）。
 *
 * 2026-12-30 能力化：以前按 `u.type` 查 id 名单，现在查兵种的 `abilities`。
 * 所以参数从「type 字符串」改成「兵种定义」——调用方都有 `state`，
 * 传 `state.unitTypes[u.type]` 就行。
 *
 * 剑修这一支的特殊规则（打坐减半、击杀翻倍、境界加成 ×0.8/×1.2）全走它。
 */
export function isSwordCultivatorType(def: UnitTypeDef | undefined | null): boolean {
  return hasAbility(def ?? undefined, SWORD_CULTIVATOR_ABILITY_ID);
}

/** 是不是体修（挂了 `body-cultivator` 能力）。 */
export function isBodyCultivatorType(def: UnitTypeDef | undefined | null): boolean {
  return hasAbility(def ?? undefined, BODY_CULTIVATOR_ABILITY_ID);
}

/**
 * 是不是魔修（挂了 `blood-cultivator` 能力）。
 *
 * 魔修不走"打坐"这条常规路（见 progression.ts 的 getExpGrowth
 * 与 hooks.ts 的 onUnitKilled），全部修为来自「血祭」——那条路的经验绕过了
 * 每回合击杀上限，所以它不能同时再吃一份击杀经验，否则节奏直接翻倍。
 */
export function isBloodCultivatorType(def: UnitTypeDef | undefined | null): boolean {
  return hasAbility(def ?? undefined, BLOOD_CULTIVATOR_ABILITY_ID);
}

export function isSpirit(u: Unit): boolean {
  return baseUnitId(u.type) === UNIT_IDS.SPIRIT;
}

/**
 * 「灵体道果」的最低境界：达到它才会"死而不灭"，跌破它就会失去这份道果。
 *
 * 放在 identity.ts 是因为它有四个消费者，而且分属三层：
 *   · unlocks.ts（几级解锁）、abilities/spirit-ascension.ts（几级才能化灵）、
 *     progression.ts 的 cleanupAfterRankDrop（几级以下要收回去）、规则书正文。
 * 以前这四处各写一个 `4`，改一次要回来找四遍——正是文档和代码对不上的典型来源。
 */
export const SPIRIT_ASCENSION_RANK = 4;

/**
 * 「逆天者」的能力 id。
 *
 * 放在 identity.ts 而不是 abilities/defier.ts，是因为 **progression.ts 要用它**：
 * 突破战报公开与否，取决于"身上有没有这个标记"。而 progression 比 abilities
 * 更底层，反过来 import 会成环。这里只放一个字符串 id——progression 只问
 * "有没有"，不知道逆天者是什么、怎么生效。
 *
 * 老存档里还带着旧 id `'anomaly'` 的也按逆天者认（见 `abilities/defier.ts` 的
 * `hasDefier` 与 progression 的战报公开判定）。
 */
export const ANOMALY_ABILITY_ID = 'defier-of-heaven';
/** 旧「异象」能力 id（老存档兼容；不要给新修士挂它） */
export const LEGACY_ANOMALY_ID = 'anomaly';

/**
 * 魂修：化灵之后**不吃灵体削弱**的那一支（挂了 `soul-cultivator` 能力）。
 *
 * 整条魂修设计的唯一开关——`stats.ts` 的 `isWeakenedSpirit` 查的就是这里：
 *
 *   · 普通灵体：攻击 ×0.1、护甲 ×10、移动 ×1.2（`SPIRIT_*_MUL`）
 *   · 魂修灵体：攻击/护甲/移动全按**活着时**的境界值算
 *
 * 所以"魂修死了战斗力掉得不多"不是另写一套加成，而是**不走进那条削弱分支**。
 * 想让某个流派也免疫灵体削弱，给它挂 `soul-cultivator` 能力就行，别处一个字不用改。
 */
export function isSoulMasterType(type: string, s?: GameState): boolean {
  if (!s) return false;
  return isSoulMasterTyped(s.unitTypes[type]);
}

/** 兵种定义版（有 def 时直接用）。 */
export function isSoulMasterTyped(def: UnitTypeDef | undefined | null): boolean {
  return hasAbility(def ?? undefined, SOUL_CULTIVATOR_ABILITY_ID);
}

export function isSoulMasterSpirit(u: Unit): boolean {
  if (!isSpirit(u)) return false;
  /* 化灵那一刻若原身是魂修，`spirit-ascension` 会把 `soul-cultivator` 能力
   * 留在 `extraAbilities` 里（兵种天赋挂在灵体兵种上就没有了）——
   * 所以这里查「后天挂的能力」而不是 id。 */
  return u.extraAbilities?.includes(SOUL_CULTIVATOR_ABILITY_ID) === true;
}

/** 魂修判定（需要 state 的版本：化灵那一刻原 type 还没换成灵体）。 */
export function isSoulMasterId(type: string, s: GameState): boolean {
  return isSoulMasterTyped(s.unitTypes[type]);
}
