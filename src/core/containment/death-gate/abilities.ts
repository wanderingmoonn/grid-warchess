/**
 * 「死境之门」的能力定义（机制做成能力，方便以后设信息深度和裁决）。
 *
 * 能力的信息深度：夺取心脏 / 心脏缺失 / 巢穴结算 / 隐形 / 建门 / 传送 = `DEATH_GATE_DEPTH`（77），
 * 使用心脏 = `HEART_USE_DEPTH`（0）；只改 data.ts 一个数。
 *   · `ABILITY_TAKE_HEART`「夺取心脏」——挂在**黑色人影**身上：`onStrike` 命中（含致死）时
 *       给自己背包放一颗**心脏**（`addItem`）+ 给目标贴「心脏缺失」10 回合（`putStatus`）；
 *   · `ABILITY_HEART_MISSING`「心脏缺失」——挂在地形/状态侧的标签能力（状态定义在 status.ts，
 *       每回合 200 无视护甲、10 回合）；这里只做能力表里的文字条目；
 *   · `ABILITY_BLACK_FIGURE_HIDDEN`「常态隐形」——挂在黑色人影身上：`hidden: () => !c.self.acted`
 *       （出手后现形，照「无形」的模板）；
 *   · `ABILITY_NEST_SETTLE`「巢穴结算」——挂在**巢穴地形**上的地形能力（`mount: 'terrain'`）：
 *       标签 + 说明；实际结算走扩展钩子 `onTurnEnd`（死境之门席位回合末）。
 *   · `ABILITY_HEART_USE`「使用心脏」——挂在心脏物品上：`onUse` 返回一句“销毁”，物品 consume 自动移出背包；
 *   · `ABILITY_MAKE_DOOR`「建门」/`ABILITY_TELEPORT`「传送」——把生成（spawn）和跨图搬运（displace）过信息深度裁决。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { GameState, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { addItem } from '../../items.ts';
import {
  ABILITY_BLACK_FIGURE_HIDDEN,
  ABILITY_DOOR,
  ABILITY_SPAWN,
  ABILITY_HEART_MISSING,
  ABILITY_MAKE_DOOR,
  ABILITY_NEST_SETTLE,
  ABILITY_TAKE_HEART,
  ABILITY_TELEPORT,
  DEATH_GATE_DEPTH,
  HEART_USE_DEPTH,
  HEART_ITEM,
  HEART_MISSING_STATUS,
  HEART_MISSING_TURNS,
} from './data.ts';
import { ABILITY_HEART_USE } from './items.ts';

/**
 * 攻击命中（真打出伤害）时：给黑色人影背包放一颗心脏，并给目标贴「心脏缺失」。
 *
 * 走 `onStrike`（不是 `onHit`）：`onHit` 只在「目标还活着」时触发（`applyOnHitStatus`
 * 的条件 `dmg <= 0 || target.hp <= 0` 直接返回空），而黑色人影攻击力 66 常常一击把目标打死——
 * 打死那一下也是「命中」，心脏照样要夺（作者口径「攻击命中就在背包里放一个心脏」）。
 * `onStrike` 在击杀之前触发、带 `api`、`damage` 是实际打出的伤害。
 */
export function takeHeartOnHit(c: {
  state: GameState;
  self: Unit;
  target: Unit;
  damage?: number;
  api: AbilityApi;
}): void {
  const { state, self, target, api } = c;
  if (c.damage !== undefined && c.damage <= 0) return; // 没打出伤害（被挡掉）不算命中
  /* 自己背包里放一颗心脏（`addItem` 走物品层的唯一入口；不占槽） */
  addItem(state, self, HEART_ITEM, {});
  /* 目标还活着 → 贴「心脏缺失」：每回合 200 无视护甲、持续 10 回合（死了就不贴了） */
  if (target.hp > 0) {
    api.putStatus(state, target, HEART_MISSING_STATUS, HEART_MISSING_TURNS, self, ABILITY_TAKE_HEART);
  }
}

export const TAKE_HEART_ABILITY_DEF: AbilityDef = {
  id: ABILITY_TAKE_HEART,
  name: '夺取心脏',
  summary: `攻击命中时，自己背包里获得一颗「心脏」；被命中的单位获得「心脏缺失」（每回合 200 点无视护甲伤害，持续 ${HEART_MISSING_TURNS} 回合）。`,
  group: 'attack',
  infoDepth: DEATH_GATE_DEPTH,
  hooks: {
    /* 命中即夺（含致死的一击）：走 onStrike（击杀之前），伤害为 0 不算命中 */
    onStrike: [
      {
        stage: STRIKE_STAGE.afterDamage,
        apply: (c) => takeHeartOnHit({ state: c.state, self: c.self, target: c.target, damage: c.damage, api: c.api }),
      },
    ],
  },
};

export const HEART_MISSING_ABILITY_DEF: AbilityDef = {
  id: ABILITY_HEART_MISSING,
  name: '心脏缺失',
  summary: `负面状态：每回合受到 200 点无视护甲伤害，持续 ${HEART_MISSING_TURNS} 回合；黑色人影不会主动攻击带此状态的单位。`,
  group: 'attack',
  infoDepth: DEATH_GATE_DEPTH,
};

export const BLACK_FIGURE_HIDDEN_ABILITY_DEF: AbilityDef = {
  id: ABILITY_BLACK_FIGURE_HIDDEN,
  name: '常态隐形',
  summary: '黑色人影常态隐形，出手后现形。',
  group: 'move',
  infoDepth: DEATH_GATE_DEPTH,
  hooks: {
    /* 出手后现形（`acted` 置真）；没出手就看不见 */
    hidden: (c) => !c.self.acted,
  },
};

export const NEST_SETTLE_ABILITY_DEF: AbilityDef = {
  id: ABILITY_NEST_SETTLE,
  name: '巢穴结算',
  summary: '「死境之门」席位的回合末，消耗死境中央 3×3 地面上所有的心脏，在死境随机空地生成等量黑色人影。',
  group: 'support',
  infoDepth: DEATH_GATE_DEPTH,
  mount: 'terrain',
};

/**
 * 建门（死境之门 / 生门）的能力：深度 77。
 * 生成单位时 `api.spawn(..., sourceAbility: ABILITY_MAKE_DOOR)` → 过「生成单位前」的
 * 信息深度裁决（`rejectEffect` kind 'spawn'）：这一格被现实稳定光环（初始深度 90）覆盖时
 * 77 < 90 → 门生不出来（无效化）。核心只问、不比深度，判定在稳定锚的 `rejectEffect` 里。
 */
export const MAKE_DOOR_ABILITY_DEF: AbilityDef = {
  id: ABILITY_MAKE_DOOR,
  name: '死境之门·制造',
  summary: '在地球上生成死境之门、在死境里生成生门时参与「生成单位前」的信息深度裁决（深度 77）：被现实稳定光环覆盖的地方生不出来。',
  group: 'support',
  infoDepth: DEATH_GATE_DEPTH,
};

/**
 * 传送（死境之门 ↔ 死境 / 生门 ↔ 地球）的能力：深度 77。
 * 传送走 `askDisplaceGate({ sourceAbility: ABILITY_TELEPORT })` → 过「位移前」的信息深度裁决
 * （`rejectEffect` kind 'displace' 与现实稳定光环 / `diffDisplace` 与孽蜥「空间抗性」对抗）。
 */
export const TELEPORT_ABILITY_DEF: AbilityDef = {
  id: ABILITY_TELEPORT,
  name: '死境之门·传送',
  summary: '被死境之门 / 生门传送时参与「位移前」的信息深度裁决（深度 77）：与空间抗性、现实稳定光环冲突。',
  group: 'move',
  infoDepth: DEATH_GATE_DEPTH,
};

/** 心脏物品的能力：使用 = 销毁（物品本身 consume:true，规则层用完移出背包）；深度 0（就是销毁） */
export const HEART_USE_ABILITY_DEF: AbilityDef = {
  id: ABILITY_HEART_USE,
  name: '使用心脏',
  summary: '使用后销毁这颗心脏，没有其他效果。',
  group: 'support',
  infoDepth: HEART_USE_DEPTH,
  hooks: {
    onUse: (_c) => '心脏化作灰烬。',
  },
};

/** 「死境之门」：地球上那扇门（建筑）。站着相邻格的非本席位单位被传进死境；被摧毁时所有生门关闭。 */
export const DOOR_ABILITY_DEF: AbilityDef = {
  id: ABILITY_DOOR,
  name: '死境之门',
  summary: '走到它相邻格的非「死境之门」席位单位会被传进「死境」；它被摧毁时，所有生门都会关闭。',
  group: 'support',
  infoDepth: DEATH_GATE_DEPTH,
};

/** 「生门」：死境里的门（建筑）。本席位单位走到旁边会传回地球；其他单位可以「传送」或「关闭生门」。 */
export const SPAWN_ABILITY_DEF: AbilityDef = {
  id: ABILITY_SPAWN,
  name: '生门',
  summary: '「死境之门」席位单位走到它旁边会传回地球的死境之门旁；其他单位站在旁边可以选择「传送」或「关闭生门」。所有生门都关闭时，死境之门也随之消失。',
  group: 'support',
  infoDepth: DEATH_GATE_DEPTH,
};

export const DEATH_GATE_ABILITY_DEFS: AbilityDef[] = [
  DOOR_ABILITY_DEF,
  SPAWN_ABILITY_DEF,
  TAKE_HEART_ABILITY_DEF,
  HEART_MISSING_ABILITY_DEF,
  BLACK_FIGURE_HIDDEN_ABILITY_DEF,
  NEST_SETTLE_ABILITY_DEF,
  HEART_USE_ABILITY_DEF,
  MAKE_DOOR_ABILITY_DEF,
  TELEPORT_ABILITY_DEF,
];

