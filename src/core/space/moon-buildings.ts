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
 * ── 为什么它们不走 `yield`/`income` 字段 ─────────────────────────────
 *
 * 兵种的产出字段（`income` / `incomeByTerrain`）是**无条件**的：
 * 只要它站在那儿、没在施工，`unitYield` 就给钱。而这几座建筑要"有定居点才给"，
 * 是一个**条件产出**。硬要塞进 `yieldByTerrain` 也得不出"看全方有没有一座城"。
 * 所以产出统一走扩展的 `modifyIncome`（和微重力研究室同一条路）：
 * 规则层算完基础收入 → 扩展按"几座在工作的建筑"加一笔。
 *
 * 这也保证界面上的收入预估（`incomeOf`）和真实结算同源——它们本来就是同一个函数。
 */

import type { GameState, PlayerId, SkillDef, UnitTypeDef } from '../types.ts';
import { boardIdOf } from '../board.ts';
import { earthH, earthW } from '../query.ts';
import { registerSkillEffect, registerSkillReadyCheck, registerSkillTargetCells, type SkillCtx } from '../skill-hooks.ts';
import { CONFIG } from '../config.ts';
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
  armor: 6,
  maxHp: 90,
  range: 0,
  vision: 2,
  /** 月壤平地（和定居点一样）；环形山不给——那是钛矿的活 */
  buildOn: ['regolith'],
  requiresPack: 'pack-contemporary',
  abilities: [LUNAR_BUILDING_ABILITY],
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
  vision: 2,
  /**
   * **环形山**（`crater`）。这是这一组的第二块地皮：
   * 月壤能盖定居点和氦站，环形山只能盖钛站——所以"把哪块地留干什么"
   * 变成一个月球上的选址问题，而不是满地乱盖。
   */
  buildOn: ['crater'],
  requiresPack: 'armor-era7',
  abilities: [LUNAR_BUILDING_ABILITY],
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
  vision: 3,
  buildOn: ['regolith'],
  abilities: [LUNAR_BUILDING_ABILITY],
};

/* ── 4. 质量投射器 ──────────────────────────────────────────────── */

export const MASS_DRIVER_ID = 'moon_mass_driver';
export const MASS_DRIVER_COST = 900;
export const MASS_DRIVER_SKILL = 'moon-mass-drive';
/** 打一次要付的金币（不付就不许打）。900 的造价之外，每一发都要再肉痛一次 */
export const MASS_DRIVER_FIRE_COST = 900;
/** 伤害。高到"点名谁死谁死"，代价是钱和 7 回合冷却 */
export const MASS_DRIVER_DAMAGE = 320;
/** 溅射半径（曼哈顿）。爆心周围一圈都吃打折伤害 */
export const MASS_DRIVER_SPLASH = 3;
/** 冷却（自己的回合数） */
export const MASS_DRIVER_COOLDOWN = 7;

export const MASS_DRIVE_SKILL_DEF: SkillDef = {
  id: MASS_DRIVER_SKILL,
  name: '质量投射',
  summary:
    `向<b>地球</b>任意一格投射一枚载荷：那一格上的敌方单位受 ${MASS_DRIVER_DAMAGE} 点伤害`
    + `（走普通攻击判定，吃护甲）。每发 ${MASS_DRIVER_FIRE_COST} 金，冷却 ${MASS_DRIVER_COOLDOWN} 回合。`,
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
  atk: 0,
  armor: 10,
  maxHp: 140,
  range: 0,
  vision: 4,
  buildOn: ['regolith'],
  requiresPack: 'armor-era7',
  abilities: [LUNAR_BUILDING_ABILITY],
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
registerSkillTargetCells(MASS_DRIVER_SKILL, (c) => {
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
registerSkillReadyCheck(MASS_DRIVER_SKILL, (s, u) => {
  if (!lunarWorks(s, u.owner)) return '本方在月球上没有定居点，质量投射器不工作';
  if (s.players[u.owner].gold < MASS_DRIVER_FIRE_COST) {
    return `金币不足（要 ${MASS_DRIVER_FIRE_COST}）`;
  }
  return true;
});

registerSkillEffect(MASS_DRIVER_SKILL, (c: SkillCtx) => {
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
   * 用 `canSeeTile` 而不是自己算距离：能不能"看见"和能不能"打着"是两件事，
   * 而"看见"这件事已经有一份权威判据（雾、侦察、雷达都算在里面）。
   * 跨图投射最怕的就是"隔着星球打黑格"——那等于白送一个全图开火权。
   */
  if (!c.api.canSee(s, self.owner, 'earth', t.x, t.y)) {
    c.result.ok = false;
    c.result.reason = '那一格不在你的视野里';
    return;
  }

  s.players[self.owner].gold -= MASS_DRIVER_FIRE_COST;

  /*
   * 爆心那一格：**敌方的兵、或者敌方的城**。
   *
   * 城要单独判——`s.units` 里没有城（城在 `s.cities`），只查单位的话
   * "对着城中心投射"会被判成"那格没东西"。城按 2×2 的矩形算，
   * 只要爆心落在城的任意一格上就算命中那座城。
   */
  const victim = s.units.find(
    (u) => boardIdOf(u) === 'earth' && u.x === t.x && u.y === t.y && !c.api.sameTeam(s, u.owner, self.owner),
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

  /*
   * 伤害：**走物理通道**（该吃护甲）。
   *
   * 不用 `hurtCity` 给城算：城防是几百点、护甲另算，而这一下的定位是
   * "隔着星球砸一颗铁块下来"，按单位伤害那一套（攻击 − 护甲）才讲得通。
   * 所以城也吃 `hurtCity` 的直伤，但数值取这一击的伤害值。
   */
  const hits: string[] = [];
  let killed = 0;

  if (victim) {
    const dealt = c.api.hurtPhysical(s, victim, MASS_DRIVER_DAMAGE, { source: self });
    hits.push(`${c.api.utype(s, victim.type).name} ${dealt} 点`);
    if (victim.hp <= 0) {
      c.api.killUnit(s, victim, self, `${c.api.utype(s, victim.type).name} 被质量投射击毁`);
      killed += 1;
    }
  }
  if (city) {
    c.api.hurtCity(s, city, MASS_DRIVER_DAMAGE, self, 'skill');
    hits.push(`${cellName(city.x, city.y)} 城 ${MASS_DRIVER_DAMAGE} 点`);
  }

  /*
   * 溅射：爆心半径 3（曼哈顿）内**所有敌方单位**吃打折伤害。
   *
   * 为什么自己写这段而不是复用 `splashVictims`：那个函数按**攻击者所在图**
   * 算格号（它服务的是同图开火），而这一次施法者在月球、目标在地球——
   * 直接用会算到月球的格号上，一个都命中不了。所以这里按地球的宽高自己铺。
   *
   * 只打敌方：溅射误伤在回合制里只会让人不敢开火，不会让人算得更细。
   */
  const w = earthW(s);
  const splashCells = new Set<number>();
  for (let dy = -MASS_DRIVER_SPLASH; dy <= MASS_DRIVER_SPLASH; dy += 1) {
    for (let dx = -MASS_DRIVER_SPLASH; dx <= MASS_DRIVER_SPLASH; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > MASS_DRIVER_SPLASH) continue;
      const x = t.x + dx;
      const y = t.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= earthH(s)) continue;
      splashCells.add(y * w + x);
    }
  }
  const ratio = CONFIG.splashRatio;
  let splashed = 0;
  for (const u of [...s.units]) {
    if (boardIdOf(u) !== 'earth' || u.hp <= 0) continue;
    if (c.api.sameTeam(s, u.owner, self.owner)) continue;
    if (u.x === t.x && u.y === t.y) continue; // 爆心那个已经吃过全额
    if (!splashCells.has(u.y * w + u.x)) continue;
    const dmg = Math.max(1, Math.floor(MASS_DRIVER_DAMAGE * ratio));
    c.api.hurtPhysical(s, u, dmg, { source: self });
    splashed += 1;
    if (u.hp <= 0) {
      c.api.killUnit(s, u, self, `${c.api.utype(s, u.type).name} 被质量投射的余波击毁`);
      killed += 1;
    }
  }

  c.api.pushLog(
    s,
    self.owner,
    `质量投射器向地球 ${cellName(t.x, t.y)} 投下一枚载荷：${hits.join('、')}`
      + (splashed > 0 ? `，溅射波及 ${splashed} 人` : '')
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

/** 每座"在工作"的氦站给多少钱 / 每座钛站给多少钱 */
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
