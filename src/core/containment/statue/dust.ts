/**
 * 粉末雨——雕像被打碎时散落在地上的粉末（P3~P7）。
 *
 * 机制（作者 2026-12-16/17 定）：
 *   · 雕像被打碎 → 在它倒下的那一格周围 3 格（曼哈顿距离，菱形 25 格）铺 `statue-dust` 留痕（可见）；
 *   · 单位**站在粉末格上**（只看它自己所站的那一格，不分敌我）→ 在粉末主人的回合开始受 150 点伤害（走护甲）；
 *   · 被粉末打死的**普通兵**会原地化作一只不受玩家控制的雕像（归原兵的主人）；被粉末打碎的雕像不会再变出新雕像；
 *   · 3 个自己方回合后，粉末在**原雕像死亡的那一格**（被占 → 最近能站的格子）复活一只满血雕像，并清掉整批留痕。
 *
 * 留痕只当「可见标记 + 计数」；副作用（伤害 / spawn / 战报）在 `CONTAINMENT.hooks.onTurnStart`
 * （`settleStatueDust`）里做——留痕的 `MarkApi` 没有 `spawn`，而 `Expansion.hooks.onTurnStart`
 * 带完整的 `AbilityApi`。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import type { TurnStartCtx } from '../../expansions.ts';
import type { MarkKindDef } from '../../marks.ts';
import { addMark, marksOf, removeMark } from '../../marks.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { STATUE } from './data.ts';
import { markUnitUncontrolled } from '../common/uncontrolled.ts';
import { nearestStandable, tileKey } from '../common/marks.ts';

/** 粉末雨留痕的 kind id（`state.marks` 里用） */
export const STATUE_DUST_KIND = 'statue-dust';

/** 粉末雨的半径（曼哈顿距离）：**距中心 3 格以内** */
export const STATUE_DUST_RADIUS = 3;

/** 粉末雨每回合伤害（走护甲，`api.hurtPhysical`） */
export const STATUE_DUST_DAMAGE = 150;

/** 粉末雨持续几个「自己方回合」 */
export const STATUE_DUST_TURNS = 3;

/**
 * 粉末雨的留痕种类。
 *
 * 只当**可见标记**（`hidden: false` 双方可见）——给界面画粉末、给
 * `CONTAINMENT.hooks.onTurnStart` 扫范围。
 *
 * 没有 `onEnter`：粉末**不靠"踩上去"触发**（2026-12-17 00:46 用户）——是**站着就受伤**：
 * 单位站在粉末格里，在「粉末主人的回合开始」被结算一次（见 `settleStatueDust`）。
 * 只对**自己站着的那一格**的粉末结算（不是半径内所有粉末）。
 */
export const STATUE_DUST_MARK: MarkKindDef = {
  id: STATUE_DUST_KIND,
  name: '雕像粉末',
  summary: '雕像的粉末。站在粉末格上的单位每回合受 150 点伤害（不分敌我，走护甲）。3 个自己方回合后粉末重新聚合，在雕像死亡的那一格复活一只满血雕像。',
  hidden: false,
};

function utypeName(s: GameState, type: string): string {
  return s.unitTypes[type]?.name ?? type;
}

/**
 * 粉末雨的回合结算（P3）：**每方回合开始**跑（`Expansion.hooks.onTurnStart`）。
 *
 * 口径（作者 2026-12-16/17 定）：
 *   · **只在 `player === mark.owner` 时计**——别的方回合触发时跳过（不消耗、不打）；
 *   · 单位**站在粉末格上**（只看它自己所在的那一格，不分敌我）→ `api.hurtPhysical(state, u, 150)`
 *     （**走护甲**、返回实扣血，可能 0）；
 *   · 打前记快照、打后比对谁死了（P5）；
 *   · `data.ticks` 累计（第几次自己方回合），到 `STATUE_DUST_TURNS` 时 P6 复活。
 *
 * 一片粉末雨（同一 `batch`）**一起结算一次**（不是 25 格各打一次）。
 */
export function settleStatueDust(c: TurnStartCtx): void {
  const { state, player, api } = c;
  const dusts = marksOf(state).filter((m) => m.kind === STATUE_DUST_KIND);
  if (dusts.length === 0) return;
  /*
   * 2026-12-17 00:29：**一片粉末雨按批（batch）结算一次**，不是每格留痕各打一次
   * ——P4 在 25 格上各铺了一条留痕，如果每条都打 150，范围内单位一轮就吃 25 次
   * 150。同一批（原雕像死亡那次的 `custom['containment:batch']`）合在一起算。
   *
   * 没带 batch 的留痕（测试手插的、老存档）用 `solo:${owner}:${x},${y}:${id}` 当自己的批
   * —— 每条自成一摊。
   */
  const groups = new Map<string, typeof dusts>();
  for (const m of dusts) {
    // 只在自己方回合计（别的方回合：跳过这条，不动它）
    if (m.owner !== player) continue;
    const b = batchOf(m);
    const arr = groups.get(b);
    if (arr) arr.push(m);
    else groups.set(b, [m]);
  }
  if (groups.size === 0) return;

  for (const [batch, marks] of groups) {
    // 这一批的「原点」= 原雕像死亡格（没有就取批里第一条的位置）
    const origin = readOrigin(marks[0]!) ?? { x: marks[0]!.x, y: marks[0]!.y };
    /*
     * 2026-12-17 00:46 用户：不是"踩上触发"，是**踩着就触发**——单位站在粉末格上，
     * 在粉末主人的回合开始就挨一下（不是半径内所有单位，也不是只踩的那一下）。
     * 只结算「单位所在的那一格」：`covered.has(tileKey(x, y))`。
     */
    const covered = new Set<number>();
    for (const m of marks) covered.add(tileKey(m.x, m.y));
    // 打前快照：活着的单位——打完比对谁死了（给 P5）
    const before = new Map<string, Unit>();
    for (const u of state.units) if (u.hp > 0) before.set(u.id, u);
    // 站在粉末格上的每个单位（不分敌我）：各 150 物理伤（走护甲）——一批只打一次
    for (const u of [...state.units]) {
      if (u.hp <= 0) continue;
      if (!covered.has(tileKey(u.x, u.y))) continue;
      api.hurtPhysical(state, u, STATUE_DUST_DAMAGE, {
        logText: `${utypeName(state, u.type)} 被雕像粉末侵蚀，损失 ${STATUE_DUST_DAMAGE} 点生命`,
      });
    }
    // 计数：这一批的每条留痕都过了一次「自己方回合」
    for (const m of marks) m.data = { ...(m.data ?? {}), ticks: (m.data?.ticks ?? 0) + 1 };

    /*
     * P5：粉末雨打死的人 → 原地生成一只雕像（不受玩家控制）。
     * 判定「因这一下死掉」：打前 before 里活着（hp>0）、打后 hp <= 0（hurtPhysical 只扣
     * hp 不删单位；清场由稍后的 sweepDead 做）。
     * 归属 = **死掉那个兵的主人**；新雕像带单位级 `containment:uncontrolled`。
     */
    for (const [id, _was] of before) {
      const now = state.units.find((u) => u.id === id);
      if (!now) continue;
      if (now.hp > 0) continue; // 还活着
      if (now.type === STATUE) continue; // P7：粉末打碎的雕像不生成新雕像
      const victim = now;
      state.units = state.units.filter((u) => u.id !== victim.id);
      api.spawn(state, victim.owner, STATUE, victim.x, victim.y, victim.board ?? undefined);
      const spawned = state.units[state.units.length - 1];
      if (spawned) markUnitUncontrolled(spawned);
      api.pushLog(
        state,
        victim.owner,
        `${utypeName(state, victim.type)} 在粉末中倒下——原地化作一尊雕像（不受控制）。`,
        true,
      );
    }

    /*
     * P6：3 个自己方回合后 → 雕像满血复活。
     *
     * 用户 00:29 定：**不是每个标记格都生成一个**——只在「被打碎的那只雕像死亡的那一格」
     * （`custom['containment:origin']`）**原地生成一只**。其余留痕到期只删除、不生成。
     * 那一格被占 → 找**最近的能站的格子**（按曼哈顿距离逐圈找）。
     * 归属 = 原雕像的主人（`mark.owner`）。
     */
    if ((marks[0]!.data?.ticks ?? 0) >= STATUE_DUST_TURNS) {
      const d = nearestStandable(
        { w: boardOf(state, boardIdOfOfMark(state, marks[0]!)).w, h: boardOf(state, boardIdOfOfMark(state, marks[0]!)).h },
        (x, y, type) => api.canStandAt(state, boardIdOfOfMark(state, marks[0]!), x, y, type),
        origin.x,
        origin.y,
        STATUE,
      );
      if (d) {
        api.spawn(state, markOwnerOf(marks), STATUE, d.x, d.y);
        const born = state.units[state.units.length - 1];
        if (born) markUnitUncontrolled(born);
        api.pushLog(state, markOwnerOf(marks), '雕像粉末重新聚合——一尊满血雕像复活了。', true);
      }
      // 整批到期：全部移除
      for (const m of marks) removeMark(state, m.id);
    }
    void batch;
  }
}

/** 一条留痕属于哪一批粉末雨（同一次雕像死亡铺的 25 格共用）。 */
function batchOf(m: { id: string; owner: PlayerId; x: number; y: number; custom?: Record<string, unknown> }): string {
  const b = m.custom?.['containment:batch'];
  return typeof b === 'string' ? b : `solo:${m.owner}:${m.x},${m.y}:${m.id}`;
}

/** 一整批留痕的主人（同批同主人）。 */
function markOwnerOf(marks: Array<{ owner: PlayerId }>): PlayerId {
  return marks[0]!.owner;
}

/** 留痕上记的「原雕像死亡格」（P6 复活点）：`custom['containment:origin'] = { x, y }`。 */
function readOrigin(mark: { custom?: Record<string, unknown> }): { x: number; y: number } | null {
  const raw = mark.custom?.['containment:origin'];
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { x?: unknown; y?: unknown };
  if (typeof o.x !== 'number' || typeof o.y !== 'number') return null;
  return { x: o.x, y: o.y };
}

/** 留痕的图：marks 目前没有 board 字段（先按地球）。 */
function boardIdOfOfMark(_s: GameState, _mark: { owner: PlayerId }): ReturnType<typeof boardIdOf> {
  return 'earth';
}

/**
 * 雕像死亡 → 铺 3 圈留痕（P4）。
 *
 * 在 `Expansion.hooks.onUnitKilled` 里调：`victim.type === 'statue'` 时，
 * 以雕像脚下为中心、**曼哈顿距离 ≤ 3** 的菱形每一格上各放一条 `statue-dust`
 * 留痕（`owner = victim.owner`、`charges: 3`、`data: { radius: 3, ticks: 0 }`），
 * 写一条战报。
 *
 * ⚠️ `onUnitKilled` 里 victim 已经从 `s.units` 里摘掉了（`killUnit` 先 filter 再
 * 喊钩子），所以只能从 victim 身上读坐标/owner/图——不能查 `s.units` 找它。
 */
export function scatterStatueDust(s: GameState, victim: Unit, api: { pushLog: (s: GameState, p: PlayerId, text: string, open?: boolean) => void }): void {
  const board = boardIdOf(victim);
  const grid = boardOf(s, board);
  const radius = STATUE_DUST_RADIUS;
  let placed = 0;
  /*
   * 同一批（同一次雕像死亡）的留痕共用一个 `batch` 标识 —— P6 复活时靠它认出
   * 「这一批只复活**一只**雕像」，不会 25 格各长一只（2026-12-17）。
   */
  const batch = `${s.turn}:${victim.x},${victim.y}:${s.nextMarkSeq ?? 1}`;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue; // 曼哈顿菱形
      const x = victim.x + dx;
      const y = victim.y + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      addMark(s, {
        kind: STATUE_DUST_KIND,
        owner: victim.owner,
        x,
        y,
        charges: STATUE_DUST_TURNS,
        data: { radius, ticks: 0 },
        custom: { 'containment:batch': batch, 'containment:origin': { x: victim.x, y: victim.y } },
      });
      placed += 1;
    }
  }
  api.pushLog(
    s,
    victim.owner,
    `雕像碎裂了——四面八方扬起雕像粉末（${placed} 格，3 回合内每回合 ${STATUE_DUST_DAMAGE} 伤）。`,
    true,
  );
}


/**
 * 地形卡里补一行「粉末雨」（2026-12-17）：玩家点开一格能知道这块地上有什么
 * （`Expansion.hooks.getTilePanelLines`）。返回纯文本行，核心负责转义。
 *
 * 只报**这一格**的 `statue-dust`（按 `state.marks` 查 x/y）。雾外（`viewer` 看不见）
 * 由核心不调用钩子兜底；这里再按 `viewer` 过滤 `hidden`（粉末是可见的，`hidden: false`，
 * 所以基本都显示）。返回空数组 = 这格没有粉末。
 */
export function statueDustTileLines(c: { state: GameState; x: number; y: number }): string[] {
  const here = marksOf(c.state).filter(
    (m) => m.kind === STATUE_DUST_KIND && m.x === c.x && m.y === c.y,
  );
  if (here.length === 0) return [];
  // 同批的 25 格每格各一条，只看本格这一条（几回合后复活看 data.ticks）
  const m = here[0]!;
  const ticks = m.data?.ticks ?? 0;
  const left = Math.max(0, STATUE_DUST_TURNS - ticks);
  return [
    `雕像粉末（站在这一格上，每回合受 ${STATUE_DUST_DAMAGE} 点伤害；再 ${left} 个自己方回合后复活）`,
  ];
}
