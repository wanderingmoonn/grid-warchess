import { DIRS } from '../ability-hooks.ts';
import { hasAbility } from '../abilities.ts';
import { resistOfDef, weakOfDef } from '../magic-fields.ts';
import { rawUnitStat } from '../unit-stats.ts';
import { addCustomPlus, elementMul, magicOf } from './magic.ts';
import type { AbilityApi } from '../ability-hooks.ts';
import { boardIdOf } from '../board.ts';
import { canPay, costLabel, missingLabel, payRes } from '../resources.ts';
import { addSkillPart } from '../skill-decl.ts';
import type { BoardId, FallenRecord, GameState, Unit, UnitTypeDef } from '../types.ts';
import { unitsOnBoard } from '../query.ts';
import { allOwnedUnits } from '../stowed-units.ts';
import type { SkillCtx } from '../skill-hooks.ts';

/**
 * 读技能自己的数值包 `custom.fx`。
 *
 * 2026-12-04 之前，圣旗和圣剑觉醒的加成是 `SkillDef` 上的具名字段
 * （`armorUp` / `magicAtkUp` / `hpUp` …）。那等于核心替奇想包记着
 * "护甲增益""魔法攻击提升"这些概念——和状态系统那一轮要消灭的是同一个病。
 *
 * 现在挪进 `custom`：**引擎只透传、不解释**，怎么读是奇想包自己的约定。
 * 和 `custom.soulBound`（魂法）走同一个沙盒，规矩也同一套。
 */
function fxOf(c: SkillCtx): Record<string, number> {
  const fx = (c.skill as { custom?: { fx?: Record<string, number> } }).custom?.fx;
  return fx ?? {};
}

/**
 * 招魂（暗夜死灵法师）：付这个兵的生产价格，把本回合倒下的一名友军拉回来。
 *
 * 三个刻意的选择：
 *   · **自动挑最贵的那个**。技能按钮不带选目标（引擎的 HERO_SKILL 没有目标字段），
 *     而"救便宜的那个"等于替玩家做了一笔亏本买卖——按造价排序，
 *     最贵的那次牺牲先被拉回来，这是唯一不需要额外操作、也不会被骂的判断。
 *   · **出场即"本回合不能动"**。走 makeUnit 的老规矩（moved/acted 都是 true），
 *     否则招魂就成了一次白送的行动，节奏上等于凭空多出一个回合。
 *   · **一条记录只能复活一次**。不标记的话，同一具尸体能被反复招起来，
 *     那就不是"复活"而是"无限兵源"，一条技能就能拖死整局。
 */
addSkillPart('raise-dead', 'run', (c) => {
  const owner = c.self.owner;
  // `turn >= 当前-1`：上一回合（对手刚打完的那一轮）+ 本回合。
  // 只看"当前 turn"不够用——你的兵基本都死在对面回合里。
  // 英雄不进名单：全场唯一，招魂再拉一个出来就变成"两个牢大"，
  // 而"唯一"是英雄这条设计的根。活着的时候不能有两只，死了也不该被造出第二只。
  const pool = (c.state.fallen ?? []).filter(
    (r) =>
      r.owner === owner &&
      r.turn >= (c.state.round ?? 1) - 1 &&
      !r.revived &&
      !!c.state.unitTypes[r.type] &&
      !hasAbility(c.state.unitTypes[r.type], 'hero'),
  );
  if (pool.length === 0) {
    c.result.ok = false;
    c.result.reason = '本轮没有可招魂的友军（英雄不在其列）';
    return;
  }
  // 造价高的排前面：钱是按生产价格付的，先救回最值钱的那一次牺牲
  const ranked = [...pool].sort(
    (a, b) =>
      c.api.recruitCost(c.state, owner, c.state.unitTypes[b.type] as UnitTypeDef) -
      c.api.recruitCost(c.state, owner, c.state.unitTypes[a.type] as UnitTypeDef),
  );
  const pick = ranked[0] as FallenRecord;
  const def = c.state.unitTypes[pick.type] as UnitTypeDef;
  const cost = c.api.recruitResCost(c.state, owner, def);
  const me = c.state.players[owner];
  if (!canPay(me, cost)) {
    c.result.ok = false;
    c.result.reason = `招魂「${def.name}」还差：${missingLabel(me, cost)}`;
    return;
  }
  // 两格以内（2026-10-31 从"相邻一格"放宽）：混战里贴身的四格基本是满的。
  // 落点按**施法者所在的那张图**找：月球上招魂，不该站起来一个地球单位。
  const spot = c.api.freeSpotWithin(c.state, c.self, pick.type, 2);
  if (!spot) {
    c.result.ok = false;
    c.result.reason = '两格内没有能站起来的空地';
    return;
  }
  payRes(me, cost);
  c.api.spawn(c.state, owner, pick.type, spot.x, spot.y, boardIdOf(c.self));
  pick.revived = true;
  c.api.pushLog(
    c.state,
    owner,
    `招魂：${def.name} 重新站起（支付 ${costLabel(cost)}，落位 ${spot.x},${spot.y}）`,
    true,
  );
});
/**
 * 圣旗（神圣骑士长）：半径内的友军（含自己）获得护甲、魔抗与阵列。
 *
 * 三样东西一起给，是因为它们各自单拎出来都不够看：+3 甲挡不住一轮集火、
 * +4 魔抗只对法师有用、阵列只免疫溅射。合起来才是"这一片阵线顶住了这一轮"，
 * 也才对得起一个英雄的一次出手。
 */
addSkillPart('holy-banner', 'run', (c) => {
  const radius = c.skill.radius ?? 2;
  /*
   * 加成读 `custom.fx`（2026-12-04 从 `SkillDef` 顶层搬过来的）。
   * 为什么搬：`armorUp` / `magicAtkUp` 这类字段只有这两条技能用，
   * 长在公共类型上等于让核心替奇想包记着"护甲增益"这个概念。
   */
  const fx = fxOf(c);
  const armorUp = fx.armorUp ?? 3;
  const magicUp = fx.magicResUp ?? 4;
  let n = 0;
  for (const t of c.state.units) {
    if (t.owner !== c.self.owner || t.hp <= 0) continue;
    if (c.api.distance(t, c.self) > radius) continue;
    /*
     * 2026-12-04 状态并表 第 5 步：从 `u.buff` 改成写状态。
     *
     * 值放 `statusData.banner`——加值由技能参数决定（不一定是 3 点），
     * 光靠状态里那个"还剩几回合"记不住。
     *
     * `turns: 1` 的语义保持不变：撑到自己的下个回合开始，
     * 要保护的是**对面**那一个回合。状态的回合数是"自己的回合数"，
     * 写 1 正好等于"这一回合 + 对面那一回合"。
     */
    t.status = { ...(t.status ?? {}), banner: Math.max(t.status?.banner ?? 0, 1) };
    t.statusData = { ...(t.statusData ?? {}), banner: { armor: armorUp, magicRes: magicUp } };
    n += 1;
  }
  if (n === 0) {
    c.result.ok = false;
    c.result.reason = '半径内没有友军';
    return;
  }
  c.api.pushLog(c.state, c.self.owner, `圣旗：${n} 个友军获得护甲 +${armorUp}、魔抗 +${magicUp}、阵列`);
});

/**
 * 圣剑觉醒（圣剑勇者）：永久强化自己，并回一口血。
 *
 * 为什么是**永久**而不是"这一回合"：这个英雄的定位就是"越打越强"，
 * 它没有位移、没有控场，全部价值都压在"给它两三个回合，它就变成另一个兵"。
 * 加成写在单位上（`atkBonus` / `armorBonus` / `maxHpBonus`），不写兵种表——
 * 兵种表是这一局的公共表，动了它等于全场同名单位一起变强。
 */
addSkillPart('ascend', 'run', (c) => {
  const fx = fxOf(c);
  const atkUp = fx.atkUp ?? 8;
  const armorUp = fx.armorUp ?? 2;
  const hpUp = fx.hpUp ?? 30;
  const magicAtkUp = fx.magicAtkUp ?? 0;
  const magicResUp = fx.magicResUp ?? 0;
  const heal = c.skill.power ?? 0.3;
  c.self.atkBonus = (c.self.atkBonus ?? 0) + atkUp;
  c.self.armorBonus = (c.self.armorBonus ?? 0) + armorUp;
  c.self.maxHpBonus = (c.self.maxHpBonus ?? 0) + hpUp;
  // 魔法段的两项：只在这条技能真的配了值时才写，免得老数据平白多出 0 字段
  if (magicAtkUp) addCustomPlus(c.self, 'magicAtkPlus', magicAtkUp);
  if (magicResUp) addCustomPlus(c.self, 'magicResPlus', magicResUp);
  // 上限涨了，回血按**新的**上限算：先加上限再回血，这一口才吃得到自己刚长出来的那截
  const max = c.api.maxHpOf(c.state, c.self);
  const healed = Math.max(1, Math.round(max * heal)) + hpUp;
  c.self.hp = Math.min(max, c.self.hp + healed);
  const extra = (magicAtkUp ? `、魔攻 +${magicAtkUp}` : '') + (magicResUp ? `、魔抗 +${magicResUp}` : '');
  c.result.log = `圣剑觉醒：攻 +${atkUp}、甲 +${armorUp}${extra}、生命上限 +${hpUp}，回复 ${healed} 点`;
});

/**
 * 陨卵能落在哪些格：曼哈顿半径 `reach` 内、棋盘里、那一格放得下蛋。
 *
 * `blast` 给了就再多筛一层"砸得到人"——界面高亮用这个口径。
 * 一处口径给两个消费者（界面高亮 / 效果实现兜底），避免"高亮了点下去说不行"。
 */
function eggDropCells(
  canStandAt: AbilityApi['canStandAt'],
  s: GameState,
  board: BoardId,
  self: Unit,
  reach: number,
  blast?: number,
  eggType = 'dragon-egg',
): Array<{ x: number; y: number }> {
  // 按图筛：月面上放的卵不该去砸"地球同坐标"的人
  const foes =
    blast === undefined
      ? []
      : unitsOnBoard(s, board).filter((u) => u.owner !== self.owner && u.hp > 0);
  const out: Array<{ x: number; y: number }> = [];
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > reach) continue;
      const x = self.x + dx;
      const y = self.y + dy;
      if (!canStandAt(s, board, x, y, eggType)) continue;
      if (blast !== undefined) {
        const hits = foes.some((f) => Math.abs(f.x - x) + Math.abs(f.y - y) <= blast);
        if (!hits) continue;
      }
      out.push({ x, y });
    }
  }
  return out;
}

// 界面：把"能落蛋"的格子高亮出来（选点类技能的统一入口）。
// 2026-11-10 起不再筛"砸得到人"——点空地也能放蛋，高亮就得跟着放宽，
// 否则玩家会遇到"这一格能用却没亮"的反向挫败。
addSkillPart('dragon-egg', 'targets', ({ state: s, board, self, skill }, api) =>
  // 落点按**施法者那张图**算：月面上放蛋，能点的格子是月球那一片
  eggDropCells(api.canStandAt, s, board, self, skill.radius ?? 11, undefined, 'dragon-egg'),
);

/**
 * 陨卵（邪龙王）：在超大范围内落下一枚魔龙卵，落点周围吃一发暗属性魔法。
 *
 * 落点**由玩家选**（技能声明了 `targeting: 'point'`，界面会把合法格子高亮，
 * 点哪格就落哪格）。只有一种情况会退回自动挑：`c.target` 没传——
 * AI 走这条（它不需要"看一眼再决定"的操作节奏），旧复盘也走这条，
 * 所以老录像仍然能一模一样地重放。
 *
 * 自动挑的规则沿用原来的：按"这一发能打出最多伤害"选——先算每个可站格子里
 * 能覆盖到多少敌人、各吃多少，再挑总和最高的那个；并列时取扫描顺序里的第一个
 * （左上到右下），和改动前逐字一致，旧复盘才能重放成一模一样。
 *
 * 伤害走魔法段（不吃护甲、只被魔抗挡），再过一遍属性倍率——
 * 光属性的敌人会吃双倍，这正是邪龙王那条属性弱点的另一半。
 */
addSkillPart('dragon-egg', 'run', (c) => {
  const reach = c.skill.radius ?? 6;
  const blast = c.skill.power ?? 1;
  const eggType = 'dragon-egg';
  if (!c.state.unitTypes[eggType]) {
    c.result.ok = false;
    c.result.reason = '这个版本里没有魔龙卵';
    return;
  }
  // 落点、遮挡、能砸到谁，全都按**施法者那张图**看：月球上放的卵不该去砸地球的人
  const board = c.board;
  const foes = unitsOnBoard(c.state, board).filter((u) => u.owner !== c.self.owner && u.hp > 0);

  /*
   * 玩家能点的格子 = 射程内放得下蛋的格子，**不要求周围有敌人**（2026-11-10）。
   *
   * 以前这里把"砸得到人"当合法性的一部分，于是想往空地上放蛋（等两回合后
   * 孵出一条龙、当筹码用）会被回一句"那一格周围没有敌人"。卵本身是战力，
   * 不是只能当陨石——所以合法性只看"落得下"，伤害交给下面那一段自己算：
   * 一个都没砸到就写"这一下没砸到人"。
   */
  const spots = eggDropCells(c.api.canStandAt, c.state, c.board, c.self, reach, undefined, eggType);
  if (spots.length === 0) {
    c.result.ok = false;
    c.result.reason = `陨卵只能落在 ${reach} 格内的空地上`;
    return;
  }

  let best: { x: number; y: number } | null = null;
  if (c.target) {
    const hit = spots.find((p) => p.x === c.target!.x && p.y === c.target!.y);
    if (!hit) {
      c.result.ok = false;
      // 两种失败要分开说：射程外 / 那一格放不下
      const inReach =
        Math.abs(c.target.x - c.self.x) + Math.abs(c.target.y - c.self.y) <= reach;
      c.result.reason = !inReach
        ? `陨卵只能落在 ${reach} 格内`
        : '那一格放不下魔龙卵';
      return;
    }
    best = hit;
  } else {
    /*
     * 自动挑（AI / 旧复盘）：口径**故意不跟着放宽**——AI 只有当这一发能伤到人
     * 才算"值得放"，而且老录像要能逐字重放（当年就是在"砸得到人"的格子里挑的）。
     * 玩家手动点空地的自由不影响这条。
     */
    const legal = eggDropCells(c.api.canStandAt, c.state, c.board, c.self, reach, blast, eggType);
    let bestScore = -1;
    for (const p of legal) {
      let score = 0;
      for (const f of foes) {
        if (Math.abs(f.x - p.x) + Math.abs(f.y - p.y) > blast) continue;
        score += magicOf(c.state, c.self, f, { utype: c.api.utype, hasAbility: c.api.hasAbility, ammoOf: c.api.ammoOf });
      }
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    // 和旧行为对齐：自动挑的时候，"砸下去一个人都伤不到"不算找到落点。
    // （手动选点不套这一条——玩家点的那一格，地是他自己挑的。）
    if (bestScore <= 0) best = null;
  }
  if (!best) {
    c.result.ok = false;
    c.result.reason = '没有能砸到敌人的落点';
    return;
  }

  c.api.spawn(c.state, c.self.owner, eggType, best.x, best.y, boardIdOf(c.self));
  let hit = 0;
  let dealt = 0;
  for (const f of foes) {
    if (Math.abs(f.x - best.x) + Math.abs(f.y - best.y) > blast) continue;
    const fd = c.api.utype(c.state, f.type);
    const raw = magicOf(c.state, c.self, f, { utype: c.api.utype, hasAbility: c.api.hasAbility, ammoOf: c.api.ammoOf });
    const dmg = Math.max(0, Math.round(elementMul(raw, 'dark', weakOfDef(fd), resistOfDef(fd))));
    if (dmg <= 0) continue;
    // 扩展技能的直伤也算"敌人打过来的伤害"，走唯一出口才能被守御阵接走
    // 陨卵是暗属性**魔法伤害**（2027-01-02）：标 magical，致死时 `magicKills` 判据才算「魔攻击杀」
    c.api.hurt(c.state, f, dmg, { source: c.self, magical: true });
    hit += 1;
    dealt += dmg;
  }
  c.api.sweepDead(c.state);
  c.result.log =
    hit > 0
      ? `陨卵落在 (${best.x},${best.y})：${hit} 个敌人共受 ${dealt} 点暗属性伤害`
      : `陨卵落在 (${best.x},${best.y})，这一下没砸到人`;
});
addSkillPart('mitosis', 'run', (c) => {
  const def = c.api.utype(c.state, c.self.type);
  const kid = rawUnitStat(def, 'splitInto') as string | undefined;
  if (!kid || !c.state.unitTypes[kid]) {
    c.result.ok = false;
    c.result.reason = '这个单位没有可裂出的形态';
    return;
  }
  const spots: Array<{ x: number; y: number }> = [];
  for (const [dx, dy] of DIRS) {
    if (c.api.canStandAt(c.state, c.board, c.self.x + dx, c.self.y + dy, kid)) {
      spots.push({ x: c.self.x + dx, y: c.self.y + dy });
    }
  }
  if (spots.length < 4) {
    c.result.ok = false;
    c.result.reason = `周围只有 ${spots.length} 格空地，裂成四个需要 4 格`;
    return;
  }
  const share = Math.max(1, Math.floor(c.self.hp / 4));
  let left = c.self.hp;
  // 把自己从棋盘上删掉
  c.state.units = c.state.units.filter((x) => x.id !== c.self.id);
  for (let i = 0; i < 4; i += 1) {
    const spot = spots[i]!;
    const born = c.api.makeUnit(c.state, c.self.owner, kid, spot.x, spot.y);
    const hp = i === 3 ? Math.max(1, left) : share;
    born.hp = Math.max(1, Math.min(c.api.maxHpOf(c.state, born), hp));
    left -= hp;
    c.state.units.push(born);
  }
});

addSkillPart('fuse', 'run', (c) => {
  // 'fuse' 技能只有大史莱姆一个兵种带 → 合体目标写死（见能力 `fuse` 钩子）
  const bossId = 'slime-boss';
  if (!c.api.hasAbility(c.state, c.self, 'fuse') || !c.state.unitTypes[bossId]) {
    c.result.ok = false;
    c.result.reason = '这个单位没有可合体的形态';
    return;
  }
  const baseType = (t: string) => t.split('#')[0]!.replace(/~[LR]\d+$/g, '');
  if (allOwnedUnits(c.state, c.self.owner, { includeTimeGap: true }).some((x) => baseType(x.type) === bossId)) {
    c.result.ok = false;
    c.result.reason = '牢大已经在场上了';
    return;
  }
  const selfBase = baseType(c.self.type);
  const kin = c.state.units.filter((x) => x.owner === c.self.owner && baseType(x.type) === selfBase && x.hp > 0);
  if (kin.length < 2) {
    c.result.ok = false;
    c.result.reason = '至少要有两只大史莱姆才能合体';
    return;
  }
  const bossDef = c.api.utype(c.state, bossId);
  const total = kin.reduce((n, x) => n + x.hp, 0);
  const at = { x: c.self.x, y: c.self.y };
  c.state.units = c.state.units.filter((n) => !kin.some((k) => k.id === n.id));
  const boss = c.api.makeUnit(c.state, c.self.owner, bossId, at.x, at.y);
  boss.hp = Math.max(1, Math.min(c.api.maxHpOf(c.state, boss), total));
  c.state.units.push(boss);
  c.api.pushLog(c.state, c.self.owner, `${kin.length} 只大史莱姆聚合，${bossDef.name}带着 ${boss.hp} 点生命归位`);
});
