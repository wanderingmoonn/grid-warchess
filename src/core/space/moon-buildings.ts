/**
 * 月球建筑（2026-12-02）。
 *
 * ── 共同点：**本方月球定居点还在，它们才工作** ─────────────────────
 *
 * 四座建筑都挂「月球建筑」这条能力（`abilities.ts` 那个文件的规矩：只被一个扩展
 * 用到的能力跟着那个扩展走）。这条能力只做一件事：给它们一个共同的标记，
 * 让"有定居点才生效"这条规则**只写一遍**。
 *
 * 判定函数是 `lunarWorks(state, owner)`：本方在月球上**还有一座没塌的定居点**。
 * 每个建筑的工作方式各自跑一次这个判断，而不是各自查城市——
 * 这样以后"定居点要升到某代才开机"这种改动只有一处。
 *
 * ── 产出走哪条路（2027-01-01 15:29 改） ──────────────────────────────
 *
 * 氦-3 采集站 / 钛采矿站的钱现在写在**自己的 `incomeByTerrain`**（挂 `terrain-income` 能力），
 * 走 `unitYield` 这条普通经济单位的同一条路——这样：
 *   · 界面里点它能看到「每回合多少金」（unitYield），城郭的 modifyYield 也看得到它的金币；
 *   · 「有定居点、没在施工才给」不靠地形：`space-age.ts` 的 `modifyYield` 里判 `lunarWorks` +
 *     施工状态，不满足就把 gold 清掉；
 *   · 以前是 `modifyIncome` 里 `lunarIncomeOf` 打包加一笔（和微重力研究室同路），
 *     已经去掉——它和 unitYield 两条路，城郭算那份「额外产出」时看不到。
 *
 * 纪念碑 / 质量投射器不产金币，只靠 `monumentWorks` / `lunarWorks` 判定要不要生效。
 */

import type { GameState, PlayerId, SkillDef, UnitTypeDef } from '../types.ts';
import { boardIdOf } from '../board.ts';
import { earthH, earthW } from '../query.ts';
import { addSkillPart } from '../skill-decl.ts';
import type { SkillCtx } from '../skill-hooks.ts';
import { canSeeTileOn } from '../query.ts';
import { MOON_BOARD } from './moon.ts';
import { MOON_CITY_PREFIX } from './settlement.ts';

/* ── 能力标记 ───────────────────────────────────────────────────── */

/**
 * 「月球建筑」：四座新建筑的共同标记。
 *
 * 它本身没有钩子——它是一个**分类**。一个兵种挂上它，就等于声明
 * "我只有在月球上、并且主人有定居点时才有意义"。
 * 分类用能力而不是各写一个布尔，是为了让面板和规则书能统一列出"哪些是月球建筑"。
 */
export const LUNAR_BUILDING_ABILITY = 'lunar-building';

/** 这个兵种是不是月球建筑（查能力，不猜 id） */
export function isLunarBuilding(def: UnitTypeDef | undefined): boolean {
  return !!def?.abilities?.includes(LUNAR_BUILDING_ABILITY);
}

/**
 * 本方在月球上还有没有一座**没塌的**定居点。
 *
 * 这是所有月球建筑共用的那一个判断。写成函数而不是各建筑各查一遍，
 * 是因为它以后会变（比如"要升到第 3 代才开机"）——改一处就全改。
 */
export function lunarWorks(s: GameState, owner: PlayerId): boolean {
  return s.cities.some(
    (c) => c.owner === owner && !c.ruined && String(c.id).startsWith(MOON_CITY_PREFIX),
  );
}

/** 这一方现在有几座"正在工作"的某类月球建筑（在月球上、没在施工、定居点在） */
export function activeLunarCount(s: GameState, owner: PlayerId, typeId: string): number {
  if (!lunarWorks(s, owner)) return 0;
  let n = 0;
  for (const u of s.units) {
    if (u.owner !== owner || u.type !== typeId || u.hp <= 0) continue;
    if (boardIdOf(u) !== MOON_BOARD) continue;
    if ((u.buildNeed ?? 0) > (u.buildDone ?? 0)) continue;
    n += 1;
  }
  return n;
}

/* ── 1. 氦-3 采集站 ─────────────────────────────────────────────── */

export const HELIUM3_ID = 'moon_helium3';
/** 造价与每回合产出：`回本 ≈ 造价 / 产出`。380 / 127 ≈ 3 回合。 */
export const HELIUM3_COST = 380;
export const HELIUM3_PER_TURN = 127;

export const HELIUM3: UnitTypeDef = {
  id: HELIUM3_ID,
  name: '氦-3 采集站',
  short: '氦',
  era: 6,
  category: 'building',
  cost: HELIUM3_COST,
  buildCost: 60,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 110,
  range: 0,
  vision: 3,
  /** 月壤平地（和定居点一样）；环形山不给——那是钛矿的活 */
  buildOn: ['regolith'],
  requiresPack: 'pack-contemporary',
  abilities: ['terrain-income', LUNAR_BUILDING_ABILITY, 'placement'],
  /**
   * 2027-01-01：改成逐单位产出金币（照普通经济单位走 `unitYield`）——之前走 `modifyIncome` 的
   * `lunarIncomeOf` 打包结算，城郭的 `modifyYield` 看不到它的金币，多给的那份矿石/粗钛永远算不出来。
   * 「有定居点、没在施工才产」由 `modifyYield` 钩子负责（不是靠地形）。
   */
  incomeByTerrain: { regolith: HELIUM3_PER_TURN },
};

/* ── 2. 钛采矿站 ────────────────────────────────────────────────── */

export const TITANIUM_ID = 'moon_titanium';
export const TITANIUM_COST = 520;
export const TITANIUM_PER_TURN = 175;

export const TITANIUM: UnitTypeDef = {
  id: TITANIUM_ID,
  name: '钛采矿站',
  short: '钛',
  era: 7,
  category: 'building',
  cost: TITANIUM_COST,
  buildCost: 70,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 100,
  range: 0,
  vision: 3,
  /**
   * **环形山**（`crater`）。这是这一组的第二块地皮：
   * 月壤能盖定居点和氦站，环形山只能盖钛站——所以"把哪块地留干什么"
   * 变成一个月球上的选址问题，而不是满地乱盖。
   */
  buildOn: ['crater'],
  requiresPack: 'armor-era7',
  abilities: ['terrain-income', LUNAR_BUILDING_ABILITY, 'placement'],
  /** 同氦站：逐单位产出金币（`unitYield`），有定居点才给——见 `space-age.ts` 的 modifyYield */
  incomeByTerrain: { crater: TITANIUM_PER_TURN },
};

/* ── 3. 纪念碑 ──────────────────────────────────────────────────── */

export const MONUMENT_ID = 'moon_monument';
export const MONUMENT_COST = 400;
/** 全方攻击力 +10%（乘法，见下面的 `modifyDamage`） */
export const MONUMENT_ATK_PCT = 0.1;

export const MONUMENT: UnitTypeDef = {
  id: MONUMENT_ID,
  name: '纪念碑',
  short: '碑',
  era: 5,
  category: 'building',
  cost: MONUMENT_COST,
  buildCost: 55,
  move: 0,
  atk: 0,
  armor: 8,
  maxHp: 120,
  range: 0,
  vision: 4,
  buildOn: ['regolith'],
  abilities: [LUNAR_BUILDING_ABILITY, 'placement'],
};

/* ── 4. 质量投射器 ──────────────────────────────────────────────── */

export const MASS_DRIVER_ID = 'moon_mass_driver';
export const MASS_DRIVER_COST = 900;
export const MASS_DRIVER_SKILL = 'moon-mass-drive';
/** 打一次要付的金币（不付就不许打）。900 的造价之外，每一发都要再肉痛一次 */
export const MASS_DRIVER_FIRE_COST = 900;
/**
 * 攻击力。**只在技能结算时被 `strikeDamage` 读**（建筑 `move: 0`，不会平A）。
 * 320 是"一记重拳"的量级：多数兵挨一下就没。
 */
export const MASS_DRIVER_ATK = 320;
/** 溅射半径（曼哈顿）。爆心周围一圈都吃打折伤害 */
export const MASS_DRIVER_SPLASH = 3;
/** 冷却（自己的回合数） */
export const MASS_DRIVER_COOLDOWN = 7;

export const MASS_DRIVE_SKILL_DEF: SkillDef = {
  id: MASS_DRIVER_SKILL,
  name: '质量投射',
  summary:
    '向地球任意可见格投射载荷：爆心按 320 攻击力结算（受护甲影响），'
    + `溅射半径 ${MASS_DRIVER_SPLASH}，可伤兵与城；每发 ${MASS_DRIVER_FIRE_COST} 金，冷却 ${MASS_DRIVER_COOLDOWN} 回合。`,
  effect: MASS_DRIVER_SKILL,
  cooldown: MASS_DRIVER_COOLDOWN,
  targeting: 'point',
  /** 溅射半径：写在这里，规则书和按钮文案才读得到 */
  radius: MASS_DRIVER_SPLASH,
};

export const MASS_DRIVER: UnitTypeDef = {
  id: MASS_DRIVER_ID,
  name: '质量投射器',
  short: '投',
  era: 7,
  category: 'building',
  cost: MASS_DRIVER_COST,
  buildCost: 90,
  move: 0,
  atk: MASS_DRIVER_ATK,
  armor: 10,
  maxHp: 140,
  range: 0,
  vision: 5,
  buildOn: ['regolith'],
  requiresPack: 'armor-era7',
  abilities: [LUNAR_BUILDING_ABILITY, 'placement'],
  // 主动技能挂在兵种上（和空间站的攻击型机械臂同一种写法）
  skills: [MASS_DRIVE_SKILL_DEF],
};


/* ── 注册：技能效果 / 可点格 / 就绪检查 ─────────────────────────── */

/**
 * 可点的格子：**地球上一整张图**。
 *
 * 这是整个太空包里唯一"从月球指向地球"的动作，所以 `board` 必须显式写成
 * 地球——不写的话界面会按施法者所在的月球去高亮，玩家点的是月面。
 */
addSkillPart(MASS_DRIVER_SKILL, 'targets', (c) => {
  /*
   * 用 `earthW` / `earthH` 而不是 `state.w` / `state.tiles`：后两个是"默认地球"
   * 的写法（多图护栏零容忍，见 `scripts/lint-boards.ts`）。这里要的确实是地球，
   * 但写成"按图取"的接口，读代码的人一眼就知道"这是有意指向地球"。
   */
  const { state } = c;
  const cells: Array<{ x: number; y: number }> = [];
  const w = earthW(state);
  const h = earthH(state);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) cells.push({ x, y });
  }
  return { board: 'earth', cells };
});

/** 就绪检查：定居点在、钱够。两者都写在理由里，玩家不用猜 */
addSkillPart(MASS_DRIVER_SKILL, 'ready', (s, u) => {
  if (!lunarWorks(s, u.owner)) return '本方在月球上没有定居点，质量投射器不工作';
  if (s.players[u.owner].gold < MASS_DRIVER_FIRE_COST) {
    return `金币不足（要 ${MASS_DRIVER_FIRE_COST}）`;
  }
  return true;
});

addSkillPart(MASS_DRIVER_SKILL, 'run', (c: SkillCtx) => {
  const s = c.state;
  const self = c.self;
  const t = c.target;
  if (!t) {
    c.result.ok = false;
    c.result.reason = '要选地球上的一格';
    return;
  }
  if (!lunarWorks(s, self.owner)) {
    c.result.ok = false;
    c.result.reason = '本方在月球上没有定居点，质量投射器不工作';
    return;
  }
  if (s.players[self.owner].gold < MASS_DRIVER_FIRE_COST) {
    c.result.ok = false;
    c.result.reason = `金币不足（要 ${MASS_DRIVER_FIRE_COST}）`;
    return;
  }
  /*
   * **先看视野**（用户定：要有视野才能打）。
   *
   * `canSeeTileOn` 在 `query.ts` 里，是"看得见"这件事的**唯一判据**：
   * 自己视野圈、城格公开、点亮一回合、侦察情报四层都在它里面。
   * 所以"能不能打"和"界面亮不亮"用的是同一份算法。
   */
  if (!canSeeTileOn(s, self.owner, 'earth', t.x, t.y)) {
    c.result.ok = false;
    c.result.reason = '那一格不在你的视野里';
    return;
  }

  /*
   * 爆心那一格：**敌方的兵、或者敌方的城**。
   *
   * 城要单独找——`s.units` 里没有城（城在 `s.cities`），只查单位的话
   * "对着城中心投射"会被判成"那格没东西"。城按 2×2 的矩形算，
   * 爆心落在任意一格上就算命中那座城。
   */
  const victim = s.units.find(
    (u) =>
      boardIdOf(u) === 'earth' &&
      u.x === t.x && u.y === t.y &&
      !c.api.sameTeam(s, u.owner, self.owner),
  );
  const city = s.cities.find(
    (ci) =>
      ci.owner &&
      !c.api.sameTeam(s, ci.owner, self.owner) &&
      t.x >= ci.x && t.x < ci.x + ci.size &&
      t.y >= ci.y && t.y < ci.y + ci.size,
  );
  if (!victim && !city) {
    c.result.ok = false;
    c.result.reason = '那一格上没有敌方单位或城市';
    return;
  }

  s.players[self.owner].gold -= MASS_DRIVER_FIRE_COST;
  const parts: string[] = [];
  let killed = 0;

  /*
   * 伤害**只有一条路**：`api.strikeDamage`（就是攻城/普攻用的 `strikeDamage`）。
   *
   * 用户原话："打城市不要直接扣耐久，就走正常的攻击流程，
   * 不要给伤害计算搞出太多路径。"所以城也吃"攻 − 城甲"那一套，
   * 不再用 `hurtCity` 直伤、也不再有写死的伤害数。
   *
   * 那"320 点"去哪了：**它就是这座建筑的 `atk`**（见 `MASS_DRIVER.atk`）。
   * 建筑 `move: 0`，所以它永远不能平A谁；`atk` 只在技能里被
   * `strikeDamage` 当作"这一次打击的攻击力"读出来。这比另开一个
   * `MASS_DRIVER_DAMAGE` 常数干净——那条就是"多一条伤害路径"。
   */
  if (victim) {
    const dmg = c.api.strikeDamage(s, self, victim);
    c.api.hurt(s, victim, dmg, { source: self });
    parts.push(`${c.api.utype(s, victim.type).name} ${dmg} 点`);
    if (victim.hp <= 0) {
      c.api.killUnit(s, victim, self, `${c.api.utype(s, victim.type).name} 被质量投射击毁`);
      killed += 1;
    }
  }
  if (city) {
    // 走和攻城完全同一条算式（城甲、地形、扩展修正都在 `strikeDamage` 里）
    const dmg = c.api.strikeDamage(s, self, city);
    c.api.hurtCity(s, city, dmg, self, 'siege');
    parts.push(`${cellName(city.x, city.y)} 城 ${dmg} 点城墙`);
  }

  /*
   * 溅射**复用规则层的 `splashVictims`**（用户原话："也应该统一，
   * 不要两边自己实现一遍"）。唯一要交代的是**在哪张图上铺**：
   * 施法者在月球、目标在地球，所以传 `onBoard: 'earth'`，
   * 半径由这条技能自己给（`radius`）。
   *
   * 它已经替我们处理了三件事：只打敌人、2×2 单位占任一格算中弹、
   * 免疫溅射的（阵列/圣旗）跳过。这几条以前是我自己那段循环漏掉的。
   */
  const rect = city
    ? { x: city.x, y: city.y, n: city.size }
    : { x: t.x, y: t.y, n: 1 };
  const splashed = c.api.splashVictims(s, {
    attacker: self,
    rect,
    hit: { x: t.x, y: t.y },
    onBoard: 'earth',
    radius: MASS_DRIVER_SPLASH,
    excludeIds: victim ? [victim.id] : [],
  });
  for (const v of splashed) {
    c.api.hurt(s, v.unit, v.dmg, { source: self });
    if (v.unit.hp <= 0) {
      c.api.killUnit(s, v.unit, self, `${c.api.utype(s, v.unit.type).name} 被质量投射的余波击毁`);
      killed += 1;
    }
  }

  c.api.pushLog(
    s,
    self.owner,
    `质量投射器向地球 ${cellName(t.x, t.y)} 投下一枚载荷：${parts.join('、')}`
      + (splashed.length > 0 ? `，溅射波及 ${splashed.length} 人` : '')
      + (killed > 0 ? `，击毁 ${killed} 个目标` : ''),
    true,
  );
  c.result.ok = true;
});

/** 坐标写成"B4"这种，战报里到处用 */
function cellName(x: number, y: number): string {
  return `${String.fromCharCode(65 + x)}${y + 1}`;
}

/* ── 汇总 ───────────────────────────────────────────────────────── */

export const LUNAR_BUILDINGS: UnitTypeDef[] = [HELIUM3, TITANIUM, MONUMENT, MASS_DRIVER];

/**
 * 每座"在工作"的氦站 / 钛站合计多少金币（**已改为逐单位产出**：见两颗矿站的 `incomeByTerrain`）。
 * 2027-01-01 15:29 起不进 `modifyIncome` 了（和 unitYield 重复算两次就翻倍）；只剩「按座数汇总」的用途
 * ——现在没有调用方（测试/调试除外）。
 */
export function lunarIncomeOf(s: GameState, owner: PlayerId): number {
  return (
    activeLunarCount(s, owner, HELIUM3_ID) * HELIUM3_PER_TURN
    + activeLunarCount(s, owner, TITANIUM_ID) * TITANIUM_PER_TURN
  );
}

/** 有没有正在工作的纪念碑（限 1 座，所以只要问"有没有"） */
export function monumentWorks(s: GameState, owner: PlayerId): boolean {
  return activeLunarCount(s, owner, MONUMENT_ID) > 0;
}
