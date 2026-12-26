import type { AiGoal, AiGoalCtx } from './ai-goal.ts';
import { MODULES, canMount, energyReport, offlineModules, weaponsOf } from './armor.ts';
import { unitLayer, strikeDistance, utype } from './rules.ts';
import type { Action, GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';

/* ---------------------------------------------------------------------------
 * 装甲（时代 7 / 8）：AI 至少要会三件事——盖电站、买素体、给素体装炮
 *
 * 在这之前 AI 对这套东西一无所知，后果是"装甲时代"的包里它一台素体都不造：
 * 素体面板 atk 只有 12~34（那只是撞击），在采购评分里永远排在火枪兵后面。
 * 而且"造了也没用"：没电站 → 模块全断电；没坞 → 一件都装不上。
 * 三段一起补，缺一段这套内容在 AI 手里就是空的。
 * ------------------------------------------------------------------------ */

/** 装甲基建。它们既不产兵也不产钱，普通建造评分永远排不上 */
export const ARMOR_SUPPORT_BUILDINGS = new Set(['armor_coal', 'armor_fusion', 'armor_dock', 'armor_yard']);

/** 装配坞（含升级档）：装甲基建里"不是电站"的那一半 */
function isArmorDockDef(d: UnitTypeDef): boolean {
  return ARMOR_SUPPORT_BUILDINGS.has(d.id) && (d.armorPower ?? 0) <= 0;
}


/**
 * 一台素体"装完之后"值多少分。
 *
 * 用老尺子的形状（每回合伤害 × √耐久）去和坦克比：坦克是 `78 × √260`。
 * 直接拿素体的 atk 去比是没意义的——那只是撞击，真正打的在武器里。
 */
export function armorFrameScore(s: GameState, me: PlayerId, d: UnitTypeDef): number {
  const gold = s.players[me].gold;
  let best = 0;
  for (const m of Object.values(MODULES)) {
    if (!m.weapon) continue;
    if (m.frames && !m.frames.includes(d.id)) continue;
    if (m.excludeFrames?.includes(d.id)) continue;
    // 买不起的武器不算：否则 AI 会按"装着轨道炮的塔"去估值，然后买回来一台空壳
    if (m.cost > gold) continue;
    const perTurn = (m.weapon.damage * (m.weapon.shots ?? 1)) / (1 + (m.weapon.reload ?? 0));
    const power = perTurn * Math.sqrt(d.maxHp + (d.armor ?? 0) * 4);
    if (power > best) best = power;
  }
  const tank = 78 * Math.sqrt(260);
  return Math.min(34, (best / tank) * 46);
}

function isArmorDock(unit: Unit): boolean {
  return unit.type === 'armor_dock' || unit.type === 'armor_yard';
}

function hasOwnDock(s: GameState, owner: PlayerId): boolean {
  return s.units.some((u) => u.owner === owner && u.hp > 0 && isArmorDock(u));
}

/** 最近的己方装配坞（含总厂） */
function nearestOwnDock(s: GameState, me: PlayerId, from: { x: number; y: number }): Unit | null {
  let best: Unit | null = null;
  let bestD = Infinity;
  for (const u of s.units) {
    if (u.owner !== me || u.hp <= 0 || !isArmorDock(u)) continue;
    const d = Math.abs(u.x - from.x) + Math.abs(u.y - from.y);
    if (d < bestD) {
      bestD = d;
      best = u;
    }
  }
  return best;
}

/** 这台素体现在最该装哪一件（null = 先不装） */
function bestModuleToMount(s: GameState, u: Unit): string | null {
  const def = utype(s, u.type);
  if (!def.armorFrame) return null;
  const armed = weaponsOf(u).length > 0;
  // 已经能打了：只有手头很宽裕才继续往上堆，别把回合都花在装配上
  if (armed && s.players[u.owner].gold < 700) return null;
  let best: { id: string; v: number } | null = null;
  for (const m of Object.values(MODULES)) {
    if (!canMount(s, u, m.id).ok) continue;
    const v = moduleValueForArmor(m);
    if (v <= 0) continue;
    if (!best || v > best.v) best = { id: m.id, v };
  }
  return best ? best.id : null;
}

/** 一件模块大致值多少：只用来排序，不进任何公式 */
function moduleValueForArmor(m: (typeof MODULES)[string]): number {
  if (m.weapon) {
    const perTurn = (m.weapon.damage * (m.weapon.shots ?? 1)) / (1 + (m.weapon.reload ?? 0));
    return (
      perTurn +
      (m.weapon.pierce ? 12 : 0) +
      (m.weapon.range >= 6 ? 8 : 0) +
      (m.weapon.splash ? 6 : 0)
    );
  }
  if (m.extraHp) return m.extraHp * 0.35 + (m.armor ?? 0) * 2;
  if (m.armor) return m.armor * 3;
  if (m.summon) return 16;
  if (m.aura) return 14;
  if (m.rangeBonus) return 12;
  if (m.power) return 10;
  if (m.charges) return 6 + m.charges * 2;
  if (m.layerAir) return 15;
  if (m.move || m.moveIdle) return 7;
  if (m.steady) return 6;
  return 0;
}

/**
 * 这一发该用哪件武器：按"扣完甲之后每回合能打多少"挑。
 *
 * 不挑的话 `resolveArmorWeapon` 会退到"第一件能开火的"，于是装了防空炮
 * 又装加农的装甲会拿防空炮去打地面目标——动作被规则层拒掉，
 * 而 AI 的调度器遇到非法动作会中断整回合。
 */
export function bestWeaponFor(s: GameState, u: Unit, target: Unit): string | null {
  const off = offlineModules(s, u);
  const layer = unitLayer(s, target);
  const armor = utype(s, target.type).armor;
  const dist = strikeDistance(s, u, target);
  let best: { id: string; v: number } | null = null;
  for (const x of weaponsOf(u)) {
    if (off.has(x.id)) continue;
    const t = x.w.targets ?? 'both';
    if (t !== 'both' && t !== layer) continue;
    if (dist > x.w.range) continue;
    const eff = x.w.pierce ? Math.floor(armor / 2) : armor;
    const per = Math.max(0, x.w.damage - eff) * (x.w.shots ?? 1);
    if (!best || per > best.v) best = { id: x.id, v: per };
  }
  return best ? best.id : null;
}

/**
 * 「装甲」：两段前置——先有电，再有坞。
 *
 * 分数与判据逐字照搬自 `armorSupportNudge`（2026-11-20 迁移）。原来那一段
 * 写在 `rawBuildScore` 的一个特判分支里，注释记着它为什么必须早于所有 −999：
 * 电站/坞不产兵、不产钱、不是桥，会掉进"工事/塔"那条线，而那条线要求
 * 离敌人 7 格内——老家后院的电站永远拿不到分，于是"没电 → 素体断电 →
 * 采购被挡 → 更不会盖电站"是一个死结。
 *
 * 迁移之后这个死结由**段内顺序**表达：第一段没完成时，电站就是当前那一步，
 * 排在所有 −999 之前；建好电站才轮到坞。
 */
const ARMOR_VALUE = (c: AiGoalCtx): number => {
  // 一台素体都没有、也还没到第 7 代：别把钱砸在基建上
  const frames = c.count((d) => d.armorFrame === true);
  return frames > 0 || c.era >= 7 ? 1 : 0;
};

/**
 * 电：没有任何电站时最急（70），已经有了但余电不足 40 时还值 40，其余不建。
 *
 * 注意电站和坞是**两条并行支线**，不是先后置。第一版把它们写成同一个目标的
 * 两段（先电后坞），实测坞从 4 座掉到 1 座——因为"余电不足"会让第一段长期
 * 不算完成，第二段永远排不上。而旧代码里两者各查各的条件，本来就是并行的。
 * 顺序链留给修真（宗门→藏经阁→研发，那是真的硬前置）。
 */
export const ARMOR_POWER_GOAL: AiGoal = {
  id: 'armor-power',
  value: ARMOR_VALUE,
  steps: [
    {
      id: 'plant',
      done: (c) =>
        c.count((d) => (d.armorPower ?? 0) > 0) > 0 &&
        energyReport(c.state, c.me).headroom >= 40,
      claimsBuild: (d) => (d.armorPower ?? 0) > 0,
      // 最便宜的那一档电站要多少钱：钱不够时进"攒钱"那张表
      cost: (c) => {
        const plants = Object.values(c.state.unitTypes).filter((d) => (d.armorPower ?? 0) > 0);
        return plants.length > 0 ? Math.min(...plants.map((d) => d.cost ?? 0)) : 0;
      },
      saveScore: 10,
      buildScore: (c, _buildId, spot, def) => {
        const plants = c.count((d) => (d.armorPower ?? 0) > 0);
        const need = plants === 0 ? 70 : energyReport(c.state, c.me).headroom < 40 ? 40 : -25;
        if (need <= 0) return null;
        return 40 + need - (c.inDanger(spot.x, spot.y) ? 30 : 0) - def.cost * 0.01;
      },
    },
  ],
};

/** 坞：一座起步；素体多起来（每三台一座）再要第二座 */
export const ARMOR_DOCK_GOAL: AiGoal = {
  id: 'armor-dock',
  value: ARMOR_VALUE,
  steps: [
    {
      id: 'dock',
      done: (c) => {
        const frames = c.count((d) => d.armorFrame === true);
        return c.count(isArmorDockDef) >= Math.max(1, Math.floor(frames / 3));
      },
      claimsBuild: isArmorDockDef,
      buildScore: (c, _buildId, spot, def) => {
        const frames = c.count((d) => d.armorFrame === true);
        const docks = c.count(isArmorDockDef);
        const need = docks === 0 ? (frames > 0 ? 65 : 35) : 10;
        if (need <= 0) return null;
        return 40 + need - (c.inDanger(spot.x, spot.y) ? 30 : 0) - def.cost * 0.01;
      },
    },
  ],
};


/**
 * 素体：这条链真正花钱、也真正打仗的一环。
 *
 * 原来是断的——电站盖了、坞盖了，**素体一台都不买**，于是整条链没有任何产出。
 * 原因很实在：素体面板 atk 只有 12~34（那只是撞击），按常规估值永远排不过
 * 同代步兵；而它的价值在"装上一门炮之后"，那件事采购评分看不见。
 *
 * 这里不做定价，只表达一句话："这条链需要它"。加 30 分是采购基准（50~70）
 * 的半档——够把素体从"排第五"抬到"排第一"，不够让更该买的东西翻盘。
 */
export const ARMOR_FRAME_GOAL: AiGoal = {
  id: 'armor-frame',
  /*
   * **有电有坞才要素体**（2026-11-20 实测）：和采购里那两道门（没电 / 没坞可装）
   * 同一个判据。不加这一条会死锁——目标是按注册顺序抢并列的，素体排在电/坞
   * 前面就会一直"攒一台装不了炮的素体"，而电和坞永远排不上（实测 40 回合
   * 一台电站都没建，坞建了又被拆，素体 0）。
   *
   * 这条也让"顺序"回到了它该在的地方：素体是这条链的产出，不是起点。
   */
  value: (c) => {
    if (c.era < 7) return 0;
    const hasPower = c.count((d) => (d.armorPower ?? 0) > 0) > 0;
    const hasDock = c.count(isArmorDockDef) > 0;
    return hasPower && hasDock ? 1 : 0;
  },
  steps: [
    {
      id: 'frames',
      // 两台起：一台装不了"多兵种配合"，两台才谈得上编成
      done: (c) => c.count((d) => d.armorFrame === true) >= 2,
      claimsUnit: (d) => d.armorFrame === true,
      unitScore: 30,
      // 最便宜的那台素体要多少钱
      cost: (c) => {
        const frames = Object.values(c.state.unitTypes).filter((d) => d.armorFrame === true);
        return frames.length > 0 ? Math.min(...frames.map((d) => d.cost ?? 0)) : 0;
      },
      saveScore: 12,
    },
  ],
};

/** 空壳素体急需武器，已配武器的素体把回合优先留给作战。 */
export function armorMountCandidate(s: GameState, unit: Unit): { action: Action; score: number } | null {
  const moduleId = bestModuleToMount(s, unit);
  if (!moduleId) return null;
  return {
    action: { type: 'MOUNT', unitId: unit.id, moduleId },
    score: weaponsOf(unit).length === 0 ? 150 : 62,
  };
}

/** 让空壳素体靠近装配坞，抵消原有走位评分的推进倾向。 */
export function armorMoveScore(s: GameState, owner: PlayerId, unit: Unit, x: number, y: number, score: number): number {
  if (weaponsOf(unit).length !== 0) return score;
  const dock = nearestOwnDock(s, owner, unit);
  if (!dock) return score;
  const before = Math.abs(unit.x - dock.x) + Math.abs(unit.y - dock.y);
  const after = Math.abs(x - dock.x) + Math.abs(y - dock.y);
  if (after < before) score += (before - after) * 120;
  if (after <= 1) score += 80;
  return score;
}

export function armorRecruitBlock(s: GameState, owner: PlayerId, def: UnitTypeDef): string | undefined {
  if (energyReport(s, owner).headroom < (def.draw ?? 0)) return '没电';
  if (!hasOwnDock(s, owner)) return '没坞可装';
  return undefined;
}

/** 工程机组要先入场，它才能修建供电和装配设施。 */
export function armorBuilderRecruitBonus(def: UnitTypeDef, units: readonly Unit[], eraNow: () => number): number {
  if (!(def.builds ?? []).some((id) => ARMOR_SUPPORT_BUILDINGS.has(id))) return 0;
  const hasBuilder = units.some((unit) => unit.type === def.id);
  return eraNow() >= 7 && !hasBuilder ? 45 : 0;
}
