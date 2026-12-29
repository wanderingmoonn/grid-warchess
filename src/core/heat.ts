/**
 * 战况烈度：上回（自己上次结束回合之后）这一格被打了多少下。
 *
 * ── 它回答的问题 ───────────────────────────────────────────────────────
 *
 * 轮到你了，但上一回合对面到底打了哪儿？——是试探性地碰了一下左翼，
 * 还是把整条中路犁了一遍？这个问题在战报里翻起来很累，在看棋盘时却应该一眼可见。
 * 所以这里按"格"记账：**每块格子上，这一窗口里被打了多少次**（见下方口径）。
 *
 * ── 为什么不按"谁能打到这一格"算 ──────────────────────────────────────
 *
 * 那算的是"未来的威胁"，是预测：射程覆盖不等于真的开火。而玩家真正需要复盘的是
 * **已经发生过的事**——哪儿被打得最狠，就该往哪儿补人、修工事、或者干脆放弃。
 * 预测会把整条战线都标红（敌人射程本来就很长），反而什么都看不出来。
 *
 * ── 记账口径（2026-12-18 第 8 节 · 用户定的窗口）───────────────────────────
 *
 * 某一方 X 看到的格子 = **从上一个 X 结束回合之后开始，到 X 这一回合第一次行动之前**，
 * **其他 seat** 发起的攻击（以及溅射覆盖）打到的格子。
 *   · 所以 `heat[X]` 是 X 的「当前窗口」的账：`Record<格号, 次数>`（不再按轮分层）；
 *   · X 结束回合（`clearHeatFor(s, X)`）→ 清空 X 的账，新窗口开始；
 *   · 其他 seat 打（`noteHeatFrom(s, attackerOwner, x, y)`）→ 记给**所有不是攻击方的席位**；
 *   · X 这一回合第一次行动 → 界面收起（`visibleHeat` 的 `dismissed`，main.ts 的 `heatDismissTurn`）。
 *
 * 一次伤害 = 一次计数（溅射打到三个人 = 三格各 +1，多动连打三次 = 那格 +3）；
 * 记的是**那一刻**的格子（兵被打退、被打死后位置会变，复盘要看"当时在哪儿挨的打"）。
 *
 * 不计入的：中毒/灼烧这类回合开始的持续伤害、天气钩子在回合末扣的血。
 * 它们是"环境"，不是"对面打了你"，混进来会让"哪里打得最狠"失真。
 */

import { earthW, earthH } from './query.ts';
import { seatsOf } from './types.ts';
import type { GameState, PlayerId, Unit } from './types.ts';

/**
 * 一次攻击"几何上覆盖到的所有格子"。
 *
 * 圆心就是**主命中格**（鼠标点的那一格），不是目标矩形。上一版按矩形
 * 往外扩是错的：那会把"打城的右下角"扩散成"围绕整座城一圈"。
 *
 *   · 主命中格无条件记录——"这一下确实贴上了"；
 *   · 溅射 = 以主命中格为中心、曼哈顿半径 <= radius 的所有格
 *     （和 splashTilesOf 的距离度量保持一致，视觉上才是"半径"）；
 *   · 主命中格与溅射格去重（一次攻击计一次）。
 *
 * `line=true`：溅射只取"攻击者 → 主命中格"这条直线上
 * 的格。方向由鼠标点的那一格决定，不由矩形锚点决定——点城的右侧，
 * 剑气就往右侧穿过去。
 */
/**
 * 只取"宽高"是有意的：覆盖格是一串**格号**，而格号只在某一张图里成立
 * （地球 20 宽的 `i=45` 和月球 9 宽的 `i=45` 是两个位置）。
 * 所以调用方传的是"这张图"的 `{ w, h }`，不是整个 state——
 * 传 state 就会不自觉地按地球算，月面战斗第一次接上时这里正好是最容易漏的一处。
 */
export function strikeCoverCells(
  // 参数是**一张图的格子表**（调用方给 `boardOf(...)`），不是 `GameState`。
  // 2026-12-02 从 `s` 改名成 `g`：叫 `s` 会被多图护栏误判成"读地球宽高"。
  g: { w: number; h: number; wrap?: boolean },
  attacker: { x: number; y: number },
  hit: { x: number; y: number },
  radius: number,
  line: boolean,
): number[] {
  if (hit.x < 0 || hit.y < 0 || hit.x >= g.w || hit.y >= g.h) return [];
  const out: number[] = [hit.y * g.w + hit.x];
  if (radius <= 0) return out;

  /* 周期边界（无限空间）：溅射圆也绕圈——靠近边的爆心，另一侧对应的格同样被覆盖；
   * 直线溅射（line）按「从对面绕回来的向量」判断方向。 */
  const wrap = g.wrap === true;
  const mod = (v: number, size: number) => ((v % size) + size) % size;
  const fold = (d: number, size: number) => {
    const m = ((d % size) + size) % size;
    return m > size / 2 ? size - m : m;
  };
  const seen = new Set<number>(out);
  for (let ty = hit.y - radius; ty <= hit.y + radius; ty++) {
    for (let tx = hit.x - radius; tx <= hit.x + radius; tx++) {
      let x: number;
      let y: number;
      let d: number;
      if (wrap) {
        x = mod(tx, g.w);
        y = mod(ty, g.h);
        d = Math.abs(fold(tx - hit.x, g.w)) + Math.abs(fold(ty - hit.y, g.h));
      } else {
        if (tx < 0 || ty < 0 || tx >= g.w || ty >= g.h) continue;
        x = tx; y = ty;
        d = Math.abs(tx - hit.x) + Math.abs(ty - hit.y);
      }
      if (d > radius) continue;
      if (line && !onStrikeRay(attacker, hit, x, y)) continue;
      const i = y * g.w + x;
      if (seen.has(i)) continue;
      seen.add(i);
      out.push(i);
    }
  }
  return out;
}

/** 直线判定：从攻击者到主命中格这条线上（含对角） */
function onStrikeRay(
  a: { x: number; y: number },
  hit: { x: number; y: number },
  vx: number,
  vy: number,
): boolean {
  const dx = Math.sign(hit.x - a.x);
  const dy = Math.sign(hit.y - a.y);
  if (dx === 0 && dy === 0) return true;
  const x = vx - a.x;
  const y = vy - a.y;
  if (dx === 0) return x === 0 && Math.sign(y) === dy;
  if (dy === 0) return y === 0 && Math.sign(x) === dx;
  return x * dy === y * dx && Math.sign(x) === dx && Math.sign(y) === dy;
}

/**
 * 在某一格上给某个「看客」玩家记一次（`viewer` = 谁看到的这份账）。
 *
 * 2026-12-18 第 8 节：语义从「挨打方」改成「看客的窗口」——见文件头。
 */
export function noteHeatAt(s: GameState, viewer: PlayerId, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= earthW(s) || y >= earthH(s)) return;
  const perPlayer = ((s.heat ??= {})[viewer] ??= {});
  const i = y * earthW(s) + x;
  perPlayer[i] = (perPlayer[i] ?? 0) + 1;
}

/**
 * 一次攻击（攻击方 = `attackerOwner`）覆盖的一格：记给**所有不是攻击方**的席位。
 *
 * 「其他 seat 攻击以及溅射覆盖的格子」——不管打到谁，别的席位都看得到这片红。
 */
export function noteHeatFrom(s: GameState, attackerOwner: PlayerId, x: number, y: number): void {
  if (x < 0 || y < 0 || x >= earthW(s) || y >= earthH(s)) return;
  for (const p of seatsOf(s)) {
    if (p === attackerOwner) continue;
    noteHeatAt(s, p, x, y);
  }
}

/** 兼容旧签名：把一个单位的锚点记一次（记给「不是它主人」的所有席位） */
export function noteHeat(s: GameState, victim: Unit): void {
  noteHeatFrom(s, victim.owner, victim.x, victim.y);
}

/**
 * 便捷版：当前行动方的攻击——记给**所有不是当前行动方**的席位。
 */
export function noteHeatCell(s: GameState, x: number, y: number): void {
  noteHeatFrom(s, s.current, x, y);
}

/**
 * X 结束自己的回合：清空 X 的窗口（下一次别人打的重新记）。
 * 2026-12-18 第 8 节：窗口「从上一个 X 结束回合后开始记录」。
 */
export function clearHeatFor(s: GameState, player: PlayerId): void {
  if (s.heat && s.heat[player]) delete s.heat[player];
}

/**
 * 这个玩家**当前窗口**里看到的格子（格索引 → 次数）。
 *
 * 从 X 上一个结束回合之后起、到 X 这一回合第一次行动前，其他 seat 打到的格。
 */
export function heatCells(s: GameState, player: PlayerId): Map<number, number> {
  const out = new Map<number, number>();
  const cells = s.heat?.[player];
  if (!cells) return out;
  for (const [k, v] of Object.entries(cells)) {
    const i = Number(k);
    // 老存档的旧形状（heat[玩家][轮][格]）里 v 是对象——跳过，别把对象塞进 Map
    if (typeof v === 'number' && v > 0) out.set(i, v);
  }
  return out;
}

/**
 * 把次数折成闪烁档位（1~5）。
 *
 * 3 次和 4 次的差别玩家看得出来，7 次和 8 次看不出来——五档封顶是为了
 * 让"最激烈的那几格"保持醒目，而不是让整张图一起乱闪。
 */
export function heatStep(count: number): number {
  if (count <= 0) return 0;
  return Math.min(5, Math.max(1, Math.trunc(count)));
}

/**
 * 把"所有玩家的当前窗口"的记账摊平成「格索引 → 次数」。
 *
 * 2026-12-18 第 8 节（C6）：`heat` 变成「玩家 → 格 → 次数」两层了（不再按轮分层）。
 * 这个函数只关心"整盘棋一共记了多少"，用来给两个状态做差。
 */
function heatTally(s: GameState): Map<number, number> {
  const out = new Map<number, number>();
  for (const perPlayer of Object.values(s.heat ?? {})) {
    for (const [k, v] of Object.entries(perPlayer ?? {})) {
      const i = Number(k);
      if (typeof v !== 'number' || !(v > 0)) continue;
      out.set(i, (out.get(i) ?? 0) + v);
    }
  }
  return out;
}

/**
 * 这一步比上一步**多记了**哪些格子（格索引 → 新增次数）。
 *
 * 出手闪烁就靠它：动作前后各拍一张记账快照，差出来的就是"这一下覆盖到哪"。
 * 好处是不必按动作类型逐个特判——普攻、溅射、反击、攻城、技能直伤走的都是
 * `noteHeatCell`，谁记了账谁就浮出来。
 *
 * 只看"增加"：结束回合时 `clearHeatFor` 会清空窗口（减少），那种变化和开火无关。
 * 移动、建造、招募都不会记账，所以返回空表，界面自然不闪。
 */
export function newHeatCells(before: GameState, after: GameState): Map<number, number> {
  const was = heatTally(before);
  const now = heatTally(after);
  const out = new Map<number, number>();
  for (const [i, n] of now) {
    const delta = n - (was.get(i) ?? 0);
    if (delta > 0) out.set(i, delta);
  }
  return out;
}

/** 什么时候该把红格画出来 */
export interface HeatViewOpts {
  /** 此刻看得见的格子（雾）。不传 = 全图可见 */
  visible?: ReadonlySet<number>;
  /** 这一回合已经出过手了：红格只留到第一次行动，之后收起来 */
  dismissed?: boolean;
  /** 现在是不是轮到"自己这一方"看（观战、对方回合都不算） */
  active?: boolean;
}

/**
 * 交给界面的那一份烈度表：没东西可显示时返回 undefined。
 *
 * 三条规则都在这里落地，界面只管画：
 *   · 不是自己的回合 / 观战中 → 不显示；
 *   · 这一回合已经出手 → 收起（红格是"上回合的答卷"，看完就该让位）；
 *   · 视野外的格子 → 不显示，连坐标都不给。
 */
export function visibleHeat(
  s: GameState,
  player: PlayerId,
  opts: HeatViewOpts = {},
): Map<number, number> | undefined {
  if (opts.active === false) return undefined;
  if (opts.dismissed) return undefined;
  const out = new Map<number, number>();
  for (const [i, n] of heatCells(s, player)) {
    if (opts.visible && !opts.visible.has(i)) continue;
    out.set(i, n);
  }
  return out.size > 0 ? out : undefined;
}
