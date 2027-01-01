/**
 * 「装甲时代」（时代 7）——把 `armor.ts` 的那套表接进规则层。
 *
 * 这里只放"必须挂在引擎钩子上"的那部分：护甲 / 移速 / 视野 / 步耗的加法、
 * 无人机召唤、烟幕的减伤。装配、开火、设备效果都在 `armor.ts` 里，
 * 由规则层直接调——它们不是"每回合自动跑一次"的东西，套钩子反而绕。
 */

import type { Expansion } from './expansions.ts';
import type { GameState, Unit, UnitTypeDef } from './types.ts';
import type { MarkKindDef } from './marks.ts';
import type { AuraSpec } from './ability-hooks.ts';
import {
  MODULES,
  MINE_KIND,
  SMOKE_KIND,
  LANCE_KIND,
  OVERLOAD_PERIOD,
  defenseOf,
  hasAllTerrain,
  modulesOf,
  offlineModules,
  setOverheatTurn,
  MODULE_ITEM_DEFS,
  doMount,
  doUnmount,
} from './armor.ts';
import { marksAt } from './marks.ts';
import { cityWorksExternalBonus } from './city-works.ts';
import { activeExpansions } from './expansions.ts';
import { allOwnedUnits, stowedEntries } from './stowed-units.ts';

/* ===========================================================================
 * 一、兵种表
 * ======================================================================== */

export const ARMOR_UNITS: UnitTypeDef[] = [
  // ── 素体（3 台 · 6 槽位模块化设计：主/副/甲/背/统/外） ────────────────
  {
    id: 'armor_hawk',
    name: '「隼」侦察型',
    short: '隼',
    era: 7,
    category: 'combat',
    cost: 420,
    move: 5,
    atk: 26,
    armor: 15,
    maxHp: 185,
    range: 1,
    vision: 6,
    armorFrame: true,
    draw: 14,
    ramAtk: 26,
    slots: { main: 1, sub: 1, plate: 1, pack: 1, system: 1, device: 1 },
    chassis: 'walker',
  },
  {
    id: 'armor_anvil',
    name: '「砧」主战型',
    short: '砧',
    era: 7,
    category: 'combat',
    cost: 540,
    move: 4,
    atk: 42,
    armor: 28,
    maxHp: 310,
    range: 1,
    vision: 4,
    armorFrame: true,
    draw: 20,
    ramAtk: 42,
    slots: { main: 1, sub: 1, plate: 1, pack: 1, system: 1, device: 1 },
    chassis: 'tracked',
  },
  {
    id: 'armor_forge',
    name: '「炉」支援型',
    short: '炉',
    era: 7,
    category: 'combat',
    cost: 480,
    move: 3,
    atk: 32,
    armor: 21,
    maxHp: 255,
    range: 1,
    vision: 5,
    armorFrame: true,
    draw: 24,
    ramAtk: 32,
    slots: { main: 1, sub: 1, plate: 1, pack: 1, system: 2, device: 2 },
    chassis: 'walker',
  },

  // ── 建筑（2 座） ─────────────────────────────────────────────────────
  {
    id: 'armor_dock',
    name: '装配坞',
    short: '坞',
    era: 7,
    category: 'building',
    cost: 420,
    move: 0,
    atk: 0,
    armor: 14,
    maxHp: 150,
    range: 0,
    vision: 3,
  },
  {
    id: 'armor_coal',
    name: '燃煤电站',
    short: '电',
    era: 7,
    category: 'building',
    cost: 600,
    move: 0,
    atk: 0,
    armor: 12,
    maxHp: 115,
    range: 0,
    vision: 3,
    // 供给：装甲这一套唯一的电能来源（派生指标，见 armor.ts 的口径 2）
    armorPower: 120,
  },

  // ── 生产单位（2 台。按 incomeByTerrain 出金，开了「城郭与物料」它自己折） ──
  {
    id: 'armor_minecrew',
    name: '无人矿队',
    short: '掘',
    era: 7,
    category: 'economy',
    cost: 400,
    move: 2,
    atk: 6,
    armor: 8,
    maxHp: 56,
    range: 1,
    vision: 2,
    abilities: ['terrain-income'],
    incomeByTerrain: { hill: 98, forest: 54, city: 36, plain: 24 },
  },
  {
    id: 'armor_agri',
    name: '农产集团',
    short: '农',
    era: 7,
    category: 'economy',
    cost: 380,
    move: 2,
    atk: 6,
    armor: 6,
    maxHp: 50,
    range: 1,
    vision: 3,
    abilities: ['terrain-income'],
    incomeByTerrain: { plain: 94, city: 62, forest: 36, hill: 28 },
  },

  // ── 建造单位 ─────────────────────────────────────────────────────────
  {
    id: 'armor_engineer',
    name: '工程机组',
    short: '组',
    era: 7,
    category: 'builder',
    cost: 400,
    move: 2,
    atk: 10,
    armor: 8,
    maxHp: 60,
    range: 1,
    vision: 2,
    abilities: ['builder'],
    builderPower: { power: 60, sitesPerTurn: 1, radius: 2 },
    // 两代的建筑都写在它身上：第 8 代不再另出一个建造单位（设计稿 6.4）
    builds: ['armor_dock', 'armor_coal', 'armor_fusion', 'armor_yard', 'armor_cmd'],
    cityEraUnlocks: ['armor_fusion', 'armor_yard', 'armor_cmd'],
  },

  // ── 无人机（召唤专用：不进产线、不占编制、不吃电） ────────────────────
  {
    id: 'armor_drone',
    name: '蜂群无人机',
    short: '蜂',
    era: 7,
    category: 'combat',
    cost: 60,
    move: 7,
    atk: 28,
    armor: 4,
    maxHp: 42,
    range: 4,
    vision: 5,
    summonedOnly: true,
    abilities: ['fly-over'],
  },
];

/* ===========================================================================
 * 一之二、第 8 代「聚变时代」的兵种（9 个）
 *
 * 三台素体把 7 代那三台的定位各自推到极端：塔是"走得慢、扛得住、打得远"，
 * 蜂群母体是"平台多、带电多"，猎手是"快到你打不着"。
 * 注意蜂群母体与猎手都是**空中层**——8 代只有塔还需要地面。
 * ======================================================================== */

export const ARMOR8_UNITS: UnitTypeDef[] = [
  {
    id: 'armor_tower',
    name: '「塔」重型',
    short: '塔',
    era: 8,
    category: 'combat',
    cost: 980,
    move: 3,
    atk: 68,
    armor: 42,
    maxHp: 680,
    range: 1,
    vision: 5,
    footprint: 2,
    armorFrame: true,
    draw: 36,
    ramAtk: 68,
    slots: { main: 2, sub: 1, plate: 2, pack: 1, system: 2, device: 1 },
    chassis: 'tracked',
  },
  {
    id: 'armor_swarm',
    name: '「蜂群母体」',
    short: '群',
    era: 8,
    category: 'combat',
    cost: 860,
    move: 5,
    atk: 48,
    armor: 30,
    maxHp: 490,
    range: 1,
    vision: 6,
    armorFrame: true,
    draw: 30,
    ramAtk: 48,
    slots: { main: 0, sub: 1, plate: 1, pack: 1, system: 1, device: 3 },
    chassis: 'hover',
    abilities: ['fly-over'],
  },
  {
    id: 'armor_hunter',
    name: '「猎手」高速',
    short: '猎',
    era: 8,
    category: 'combat',
    cost: 900,
    move: 7,
    atk: 56,
    armor: 26,
    maxHp: 430,
    range: 1,
    vision: 7,
    armorFrame: true,
    draw: 26,
    ramAtk: 56,
    slots: { main: 1, sub: 2, plate: 1, pack: 1, system: 1, device: 2 },
    chassis: 'hover',
    abilities: ['fly-over'],
  },

  // ── 建筑（3 座） ─────────────────────────────────────────────────────
  {
    id: 'armor_fusion',
    name: '聚变堆',
    short: '堆',
    era: 8,
    category: 'building',
    cost: 1560,
    move: 0,
    atk: 0,
    armor: 16,
    maxHp: 170,
    range: 0,
    vision: 3,
    armorPower: 360,
  },
  {
    id: 'armor_yard',
    name: '装配总厂',
    short: '厂',
    era: 8,
    category: 'building',
    cost: 1100,
    move: 0,
    atk: 0,
    armor: 18,
    maxHp: 220,
    range: 0,
    vision: 3,
  },
  {
    id: 'armor_cmd',
    name: '战区指挥车坞',
    short: '指',
    era: 8,
    category: 'building',
    cost: 740,
    move: 0,
    atk: 0,
    armor: 15,
    maxHp: 160,
    range: 0,
    vision: 6,
    armorPower: 100,
  },

  // ── 生产单位（2 台） ─────────────────────────────────────────────────
  {
    id: 'armor_forge8',
    name: '元素铸造局',
    short: '铸',
    era: 8,
    category: 'economy',
    cost: 580,
    move: 2,
    atk: 8,
    armor: 10,
    maxHp: 72,
    range: 1,
    vision: 2,
    abilities: ['terrain-income'],
    incomeByTerrain: { hill: 145, forest: 80, city: 56, plain: 38 },
  },
  {
    id: 'armor_food8',
    name: '合成食品局',
    short: '食',
    era: 8,
    category: 'economy',
    cost: 560,
    move: 2,
    atk: 8,
    armor: 8,
    maxHp: 64,
    range: 1,
    vision: 3,
    abilities: ['terrain-income'],
    incomeByTerrain: { plain: 140, city: 92, forest: 54, hill: 44 },
  },

  // ── 无人机（重装型，召唤专用） ────────────────────────────────────────
  {
    id: 'armor_drone2',
    name: '重装无人机',
    short: '重',
    era: 8,
    category: 'combat',
    cost: 130,
    move: 6,
    atk: 48,
    armor: 10,
    maxHp: 76,
    range: 5,
    vision: 6,
    summonedOnly: true,
    abilities: ['fly-over'],
  },
];

/* ===========================================================================
 * 二、留痕：地雷与烟幕（设备放上去的东西，见 armor.ts 六）
 * ======================================================================== */

/**
 * 反装甲地雷。
 *
 * 和「火器时代」那两种地雷（16 / 30）是同一张注册表的不同条目，伤害高一档：
 * 第七时代一个素体的血量是 145~175，40 点正好是"踩一枚必须处理掉"的量级，
 * 又不至于一发把人钉死。
 *
 * `trigger: 'enemy'` 是引擎负责的那一半（自己人踩不到自己布的雷），
 * 这里只管"炸多少、写什么战报"。扫雷兵踩上去减半，这条和两种老雷一致。
 */
export const ARMOR_MINE_DAMAGE = 88;
export const ARMOR_LANCE_DAMAGE = 260;
export const ARMOR_FUSION_BLAST = 110;

const ARMOR_MINE: MarkKindDef = {
  id: MINE_KIND,
  name: '反装甲地雷',
  summary: `敌人踩上来炸 ${ARMOR_MINE_DAMAGE} 点（破甲：目标护甲减半），炸完就没。自己人不炸。`,
  tags: ['mine', 'land'],
  hidden: true,
  on: ['plain', 'forest', 'hill', 'dune', 'valley', 'plateau', 'marsh', 'city'],
  trigger: 'enemy',
  detect: 1,
  onEnter: (c) => {
    if (!c.unit) return;
    const def = c.api.utype(c.unit.type);
    const swept = (def.abilities ?? []).includes('clear-mines');
    const dmg = swept ? Math.floor(ARMOR_MINE_DAMAGE / 2) : ARMOR_MINE_DAMAGE;
    /*
     * 破甲，不是"无视护甲"（2026-11-13 与火器时代那两种雷统一）：
     * 无视护甲等于把"装甲"这个属性整个作废，而破甲只砍一半——
     * 重装素体仍然比轻甲兵扛得住，这才是"反装甲"该有的意思。
     */
    c.api.hurtPhysical(c.unit, dmg, (dealt) => `${def.name} 踩中反装甲地雷，损失 ${dealt} 点生命`, {
      pierce: true,
    });
    c.api.log(c.mark.owner, `反装甲地雷命中 ${def.name}`);
  },
};

/**
 * 烟幕。
 *
 * 两条要点：
 *   1. **不隐藏**——烟幕本来就是给双方看的地形，藏起来反而让人不知道自己站在没站在里面；
 *   2. 次数只在**布设者自己的回合开始**递减。`tickMarks` 是每个玩家的回合开始都会
 *      遍历所有留痕的，不挡一下的话，对面一结束回合烟就散了，两回合变成半回合。
 */
const ARMOR_SMOKE: MarkKindDef = {
  id: SMOKE_KIND,
  name: '烟幕',
  summary: '站里面的己方单位受远程伤害 −30%，两个自己回合后散去。',
  tags: ['smoke'],
  hidden: false,
  onTurnStart: (c) => {
    if (c.player !== c.mark.owner) return false; // 不消耗：还没轮到布设者
  },
};

/**
 * 轨道引导：下一回合开始时，3×3 里的**每一个**单位各吃 `ARMOR_LANCE_DAMAGE`。
 *
 * 不分敌我是刻意的：轨道打击本来就是"那片区域没了"。要是不打自己人，
 * 它就会退化成"贴脸放一发必中的免费技能"，而不是"提前一回合标点"。
 * `charges: 1` 由引擎扣，不需要这里自己删。
 */
const ARMOR_LANCE: MarkKindDef = {
  id: LANCE_KIND,
  name: '轨道引导',
  summary: `下一回合开始时，这一片里的每个单位各受 ${ARMOR_LANCE_DAMAGE} 伤害（不分敌我）。`,
  tags: ['strike'],
  hidden: false,
  onTurnStart: (c) => {
    for (const t of [...c.state.units]) {
      if (t.hp <= 0) continue;
      if (Math.abs(t.x - c.mark.x) + Math.abs(t.y - c.mark.y) > 1) continue;
      c.api.hurt(t, ARMOR_LANCE_DAMAGE, `${c.api.utype(t.type).name} 被轨道打击命中，损失 ${ARMOR_LANCE_DAMAGE} 点生命`);
    }
  },
};

/* ===========================================================================
 * 三、钩子：只做"加法"与"步耗"，不动任何判定顺序
 * ======================================================================== */

/**
 * 已装模块在某个字段上的累加值。
 *
 * **断电的模块不算**——这一条以前漏了，于是"电不够、模块停用"只停武器，
 * 护甲 / 移速 / 视野照给，断电等于白停。判据统一走 `offlineModules`，
 * 别在钩子里各自再算一遍。
 */
function moduleSum(
  s: GameState,
  u: Unit | undefined,
  key: 'armor' | 'move' | 'vision',
): number {
  if (!u) return 0;
  const off = offlineModules(s, u);
  let n = 0;
  for (const id of modulesOf(u)) {
    if (off.has(id)) continue;
    n += MODULES[id]?.[key] ?? 0;
  }
  return n;
}

/** 模块给的、只在"本回合没出过手"时才生效的移速（战术冲刺） */
function idleMoveBonus(s: GameState, u: Unit | undefined): number {
  if (!u || u.acted) return 0;
  const off = offlineModules(s, u);
  let n = 0;
  for (const id of modulesOf(u)) if (!off.has(id)) n += MODULES[id]?.moveIdle ?? 0;
  return n;
}


export const ARMOR_ERA7: Expansion = {
  id: 'armor-era7',
  name: '装甲时代',
  blurb: '解锁第七时代：模块化机甲素体、6 槽装配与电网供电。',
  summary:
    '解锁第七时代「装甲时代」：推出「隼」「砧」「炉」三款可定制素体与 6 类插槽模块（主武/副盾/外甲/推进背/系统/外加）。' +
    '素体贴近装配坞即可耗费一回合自由装拆；所有装甲耗能总和不得超过己方电站供电，超载将按装配顺序倒序断电。' +
    '其中「隼」加装「喷射飞翼背包」可升空为低空悬浮单位。',
  scale: 'large',
  unlockEra: 7,
  requires: ['pack-contemporary'],
  units: ARMOR_UNITS,
  marks: [ARMOR_MINE, ARMOR_SMOKE, ARMOR_LANCE],
  /* 模块 = 物品（由 MODULES 自动派生） */
  items: MODULE_ITEM_DEFS.filter((d) => d.owner === 'armor-era7'),
  hooks: {
    /*
     * 「动作」页里不再列「装配 / 拆卸」——背包 / 装备页已经有了
     * （装配块 + 模块行的「销毁」退一半金），同一件事两处入口重复又容易看串。
     * `mount:<模块>` / `unmount:<模块>` 的 `onUnitAction` 保留（老存档 / 回放 / 旧测试还发）。
     */
    unitActions: () => [],
    /**
     * 开了「城郭与物料」时：无人矿队（本包的单位）额外给一份等量金币的矿石（2027-01-01 用户定）。
     * 本包的兵种定义一个字段都不动；只在这里往产出里加。
     */
    modifyYield: ({ state, unit, yields }) => {
      if (unit.type !== 'armor_minecrew') return yields;
      if (!activeExpansions(state).some((e) => e.id === 'city-works')) return yields;
      const out: typeof yields = { ...yields };
      cityWorksExternalBonus(state.unitTypes[unit.type]!, yields.gold ?? 0, out);
      return out;
    },
    onUnitAction: ({ state, unit, actionId }) => {
      const m = /^(mount|unmount):(.+)$/.exec(actionId);
      if (!m) return `认不出这个操作：${actionId}`;
      const res = m[1] === 'mount' ? doMount(state, unit.id, m[2]!) : doUnmount(state, unit.id, m[2]!);
      return res.ok ? null : (res.reason ?? '装不上');
    },
    /**
     * 烟幕：站在烟里的己方单位挨**远程**打时少掉 30%。
     *
     * 为什么用 `modifyDamage` 而不是 `modifyArmor`：烟幕是"看不清，打偏了"，
     * 不是"甲变厚了"。走护甲那一侧会被破甲削掉、也会影响"打不打得动"的判定，
     * 语义完全不对。贴脸打（曼哈顿距离 ≤1）不减——那已经不是视野问题了。
     *
     * 只保护**布设者自己那方**：烟幕挡住的是"被自己人扬起来的灰"，
     * 不是说对面站进去也能蹭到掩体（对面要能蹭，这设备就成了给敌人用的）。
     *
     * ── 为什么要"把甲补回去" ─────────────────────────────────────────────
     * 引擎在这一步**之后**才做 `damage − armor`，所以钩子手里的是扣甲之前的数。
     * 直接乘 0.7 得到的是"攻击力打七折"：22 攻打 12 甲，本来掉 10，打七折之后
     * 是 15−12=3 —— 实际掉了七成血，不是三成。想让**掉血量**正好是七成，
     * 就得把甲加回去再交给引擎：
     *     want = round(0.7 × max(0, damage − armor))；返回 want + armor，
     *     引擎再减一次 armor，正好落回 want。
     */
    modifyDamage: ({ state, attacker, defender, damage, armor, splash }) => {
      if (damage <= 0) return damage;
      const gap = Math.abs(attacker.x - defender.x) + Math.abs(attacker.y - defender.y);
      const post0 = Math.max(0, damage - armor);
      let post = post0;

      // 反应堆护罩 / 防爆裙板：只削**溅射**那一下（主目标照吃满，封顶 100% 免疫）
      if (splash) {
        const cut = Math.min(1, defenseOf(state, defender).splashCut);
        if (cut > 0) post = Math.round(post * (1 - cut));
      }
      // 近防激光 / 矢量喷口：只对**远程**（贴脸打不吃）
      if (gap > 1) {
        const d = defenseOf(state, defender);
        if (d.ciws > 0) post = Math.max(0, post - d.ciws);
        if (d.vector > 0 && defender.moved) post = Math.max(0, post - d.vector);
      }
      // 烟幕：远程 −30%（按掉血量算，见上面那段说明）
      if (gap > 1) {
        const sheltered = marksAt(state, defender.x, defender.y).some(
          (m) => m.kind === SMOKE_KIND && m.owner === defender.owner,
        );
        if (sheltered) post = Math.round(post * 0.7);
      }
      if (post === post0) return damage; // 一条都没生效：原样交还，别动别的东西
      return Math.max(0, post) + armor;
    },
    /** 模块给的护甲：只有被装甲吃掉时才加（ctx.defender 才是挨打的那个） */
    modifyArmor: ({ state, defender, armor }) => {
      const extra = moduleSum(state, defender, 'armor');
      return extra === 0 ? armor : Math.max(0, armor + extra);
    },
    /** 模块给的移动力（含"只在没出手时生效"的战术冲刺） */
    modifyMove: ({ state, unit, move }) => {
      const extra = moduleSum(state, unit, 'move') + idleMoveBonus(state, unit);
      return extra === 0 ? move : Math.max(1, move + extra);
    },
    /** 模块给的视野 */
    modifyVision: ({ state, unit, base }) => {
      if (!unit) return base;
      const extra = moduleSum(state, unit, 'vision');
      return extra === 0 ? base : Math.max(1, base + extra);
    },
    /**
     * 全地形履带：森林 / 丘陵 / 沼泽按 1 步算。
     *
     * `cost > 1` 之前必须过 `Number.isFinite`——水面与高山的步耗是 Infinity，
     * 直接 `Math.min(cost, 1)` 会让履带车**开进海里**。这条是踩过的坑的类型：
     * "按 1 步算"这句话只对**本来走得进去**的地形成立。
     */
    modifyStepCost: ({ unit, cost }) => {
      if (!unit || typeof cost !== 'number') return undefined;
      if (!Number.isFinite(cost)) return undefined;
      if (cost <= 1) return undefined;
      if (!hasAllTerrain(unit)) return undefined;
      return 1;
    },
    /**
     * 召唤：无人机母舱每 2 回合放 1 架，场上最多 2 架。
     *
     * 引擎的 `summon` 只认兵种。按模块召唤要在这里自己数，所以先只做
     * 「母舱」那一条，`every` 用**自己的回合数**取模——纯函数，不依赖任何随机。
     * 2026-12-18 第 8 节：原来写 `state.turn % spec.every`（行动序号），
     * 3 人局每 3 次行动才碰到一次 2 的倍数 → 「每 2 回合」错位；改读 `seatTurn[player]`
     * （这个席位自己的第几手；`onTurnStart` 是它自己的回合开始）。
     */
    onTurnStart: ({ state, player }) => {
      for (const u of state.units) {
        if (u.owner !== player || u.hp <= 0) continue;
        /*
         * 超载协议：每 `OVERLOAD_PERIOD` 个自己的回合停一次机。
         *
         * 计数落在 `custom` 上（不是武器账、也不是断电账）：它是"用了多久"的回数，
         * 断电/拆卸都不该清零。停机那一回合靠 `overheatTurnOf(u) === state.turn`
         * 让 `offlineModules` 把整台打下来，下一个回合自然恢复。
         */
        if (modulesOf(u).includes('overload')) {
          const tick = Number(u.custom?.overloadTick ?? 0) + 1;
          u.custom = { ...(u.custom ?? {}), overloadTick: tick };
          if (tick % OVERLOAD_PERIOD === 0) setOverheatTurn(u, state.turn);
        }
        const bay = modulesOf(u).find((id) => MODULES[id]?.summon);
        if (!bay) continue;
        const spec = MODULES[bay]!.summon!;
        if ((state.seatTurn?.[player] ?? 0) % spec.every !== 0) continue;
        const alive = allOwnedUnits(state, player, { includeTimeGap: true }).filter((d) => d.type === spec.type).length;
        if (alive >= spec.max) continue;
        // 放在身边最近的空格；满了就这一回合不放
        const spot = freeSpotNear(state, u);
        if (!spot) continue;
        state.units.push({
          id: `${u.id}-d${state.turn}`,
          type: spec.type,
          owner: player,
          x: spot.x,
          y: spot.y,
          hp: state.unitTypes[spec.type]?.maxHp ?? 16,
          kills: 0,
          summoned: true,
          moved: true,
          acted: true,
        });
      }
      // 载具/转运内装备「超载协议」的装甲照常推进过热周期，避免靠上运输机卡停机节奏
      for (const entry of stowedEntries(state)) {
        const u = entry.unit;
        if (u.owner !== player || u.hp <= 0) continue;
        if (modulesOf(u).includes('overload')) {
          const tick = Number(u.custom?.overloadTick ?? 0) + 1;
          u.custom = { ...(u.custom ?? {}), overloadTick: tick };
          if (tick % OVERLOAD_PERIOD === 0) setOverheatTurn(u, state.turn);
        }
      }
    },
    /**
     * 光环：8 代那两条（集群协议 / 反导穹顶）和指挥车坞都从这里进合并表。
     *
     * 为什么不走 `ability`：光环是**模块**带来的，而 `aurasOf` 只认兵种能力和
     * extraAbilities。给模块表挂函数字段会让它从纯数据变成能被序列化坏掉的东西，
     * 所以走这个钩子，模块表里只留一个 `aura: AuraSpec`。
     */
    extraAura: ({ state, unit }): AuraSpec[] => {
      const out: AuraSpec[] = [];
      if (unit.type === 'armor_cmd') out.push({ label: '战区指挥', allyArmor: 5, allyAtkPct: 0.1, radius: 3 });
      const def = state.unitTypes[unit.type];
      if (!def?.armorFrame) return out;
      const off = offlineModules(state, unit);
      for (const id of modulesOf(unit)) {
        if (off.has(id)) continue;
        const a = MODULES[id]?.aura;
        if (a) out.push(a);
      }
      return out;
    },
    /**
     * 聚变堆被拆掉时自爆：半径 1，110 点，**不分敌我**。
     *
     * 为什么不分敌我：这是给"把电站堆在前线"判的刑。只炸对面的话，
     * 聚变堆就会变成一个"越挨打越赚"的诱饵——那和"又贵又脆"的定位正好相反。
     * 走 `api.hurt` 而不是自己改 hp：扣完得让引擎统一扫一遍尸体，
     * 自己删会漏掉战报和击杀归属。
     */
    onUnitKilled: ({ state, victim, api }) => {
      if (victim.type !== 'armor_fusion') return;
      for (const t of [...state.units]) {
        if (t.id === victim.id || t.hp <= 0) continue;
        if (Math.abs(t.x - victim.x) + Math.abs(t.y - victim.y) > 1) continue;
        const name = api.utype(state, t.type).name;
        api.hurt(state, t, ARMOR_FUSION_BLAST, { logText: `聚变堆爆炸，${name} 损失 ${ARMOR_FUSION_BLAST} 点生命` });
      }
    },
  },
};

/** 身边一圈里第一个空着的格子（只看地形与层，不看是谁挡住） */
// 参数是**一张图的格子表**（不是 `GameState`）。2026-12-02 从 `state` 改名 `g`：
// 叫 `state` 会被多图护栏误判成"读地球宽高"。
function freeSpotNear(g: { units: { x: number; y: number }[]; w: number; h: number; tiles: { terrain: string }[] }, u: { x: number; y: number }): { x: number; y: number } | null {
  const taken = (x: number, y: number) => g.units.some((d) => d.x === x && d.y === y);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = u.x + dx;
      const y = u.y + dy;
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      if (taken(x, y)) continue;
      return { x, y };
    }
  }
  return null;
}

/* ===========================================================================
 * 五、第 8 代「聚变时代」
 *
 * **这个包故意不带钩子。**
 *
 * 它 `requires: ['armor-era7']`，所以只要有 8 代，7 代的钩子就必然在场上；
 * 而模块行为完全是数据驱动的（护甲 / 移速 / 视野 / 减伤全部读 `MODULES`），
 * 7 代那份钩子对 8 代素体一样管用。
 *
 * 一开始写的是 `hooks: ARMOR_ERA7.hooks`，图的是"两代绝不分叉"。实测立刻炸：
 * `activeExpansions` 会把**每一个**扩展的钩子都跑一遍，于是同一条伤减算两次——
 * 近防激光写着 −8，实际 −16；护甲 +3 变成 +6。这类错误在面板上完全看不出来。
 * ======================================================================== */

export const ARMOR_ERA8: Expansion = {
  id: 'armor-era8',
  name: '聚变时代',
  blurb: '解锁第八时代：2×2 重型泰坦、浮空母体与聚变模块。',
  summary:
    '解锁第八时代「聚变时代」：新增「塔」（2×2 重型平台）、「蜂群母体」「猎手」三款终局素体及 24 件高阶模块与聚变基建。' +
    '支持超载协议自供电（+60 电力，每 3 回合过热停机 1 回合）、集群/反导/指挥光环，以及让地面重甲升空的「反重力悬浮」。',
  scale: 'large',
  unlockEra: 8,
  requires: ['armor-era7'],
  units: ARMOR8_UNITS,
  // 空对象，不是"忘了写"：留痕种类按 id 注册进全局表（7 代那份已经在了），
  // 钩子也全走 7 代。这里再填一份就会跑两遍（见本节开头）。
  items: MODULE_ITEM_DEFS.filter((d) => d.owner === 'armor-era8'),
  hooks: {},
};
