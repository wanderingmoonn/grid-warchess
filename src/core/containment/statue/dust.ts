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
import type { BoardId, GameState, Mark, PlayerId, Unit } from '../../types.ts';
import type { TurnStartCtx } from '../../expansions.ts';
import type { MarkKindDef } from '../../marks.ts';
import { addMark, marksOf, removeMark } from '../../marks.ts';
import { boardIdOf, boardOf, EARTH, hasBoard } from '../../board.ts';
import { STATUE } from './data.ts';
import { markUnitUncontrolled } from '../common/uncontrolled.ts';
import { assignStatueArt } from './art.ts';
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
    const b = JSON.stringify([dustBoard(m), batchOf(m)]);
    const arr = groups.get(b);
    if (arr) arr.push(m);
    else groups.set(b, [m]);
  }
  if (groups.size === 0) return;

  for (const [batch, marks] of groups) {
    // 这一批的「原点」= 原雕像死亡格（没有就取批里第一条的位置）
    const board = dustBoard(marks[0]!);
    if (!hasBoard(state, board)) continue;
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
    /*
     * 2026-12-17 10:30 用户：**粉末雨不攻击雕像**（雕像也不攻击别的雕像，同理）。
     * 只打非雕像单位：雕像站在粉末上不吃这段伤害。
     */
    for (const u of [...state.units]) {
      if (u.hp <= 0 || boardIdOf(u) !== board) continue;
      if (u.type === STATUE) continue; // 粉末雨打不到雕像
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
      if (spawned) {
        markUnitUncontrolled(spawned);
        // 雕像美术：粉末击杀 → 沿用死者美术；死者没美术 → 随机（2026-12-17）
        assignStatueArt(state, spawned, victim);
      }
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
        boardOf(state, board),
        (x, y, type) => api.canStandAt(state, board, x, y, type),
        origin.x,
        origin.y,
        STATUE,
      );
      if (d) {
        api.spawn(state, markOwnerOf(marks), STATUE, d.x, d.y, board);
        const born = state.units[state.units.length - 1];
        if (born) {
          markUnitUncontrolled(born);
          // 每次复活重抽美术（2026-12-17）
          assignStatueArt(state, born);
        }
        api.pushLog(state, markOwnerOf(marks), '雕像粉末重新聚合——一尊满血雕像复活了。', true);
      }
      // 整批到期：全部移除
      for (const m of marks) removeMark(state, m.id);
    }

    /*
     * 被覆盖的旧批（2026-12-17 10:30 用户）：旧批的标记被新粉盖掉了，但它的「原雕像
     * 复活流程」还得走完——每次这一批（同 owner）结算时，把挂在 mark 上的
     * `custom['containment:covered']` 里的旧批各推进一个自己方回合；ticks 满 3 就
     * 在旧批的 origin 格复活（同样受「原点被占 → 最近空格」）。
     */
    for (const m of marks) {
      const covered = m.custom?.['containment:covered'] as
        | Array<{ owner: PlayerId; origin: { x: number; y: number }; ticks: number; batch?: string }>
        | undefined;
      if (!covered || covered.length === 0) continue;
      const rest: typeof covered = [];
      for (const cb of covered) {
        cb.ticks = (cb.ticks ?? 0) + 1;
        if (cb.ticks >= STATUE_DUST_TURNS) {
          const d2 = nearestStandable(
            boardOf(state, board),
            (x, y, type) => api.canStandAt(state, board, x, y, type),
            cb.origin.x,
            cb.origin.y,
            STATUE,
          );
          if (d2) {
            api.spawn(state, cb.owner, STATUE, d2.x, d2.y, board);
            const born2 = state.units[state.units.length - 1];
            if (born2) {
              markUnitUncontrolled(born2);
              // 每次复活重抽美术（2026-12-17）
              assignStatueArt(state, born2);
            }
            api.pushLog(state, cb.owner, '雕像粉末重新聚合——一尊满血雕像复活了。', true);
          }
        } else {
          rest.push(cb);
        }
      }
      if (rest.length > 0) m.custom = { ...(m.custom ?? {}), 'containment:covered': rest };
      else {
        const { ['containment:covered']: _drop, ...other } = m.custom ?? {};
        m.custom = other;
      }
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

/** 旧存档的粉末没有记录地图，沿用地球。 */
function dustBoard(mark: Mark): BoardId {
  const board = mark.custom?.['containment:board'];
  return typeof board === 'string' ? board : EARTH;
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
  /*
   * 被新粉覆盖的旧批（2026-12-17 10:30 用户）：**每批只记一条代办**——铺完这一批后
   * 挂到新批**第一条** mark 上（不是每格都挂，否则每格各复活一只）。
   * 旧批自身（其 origin/ticks）在 `coveredBatches` 里；旧批被删掉的 mark 不再参与结算。
   */
  const coveredSeen = new Set<string>();
  const coveredBatches: Array<{ owner: PlayerId; origin: { x: number; y: number }; ticks: number; batch: string }> = [];

  /*
   * 先把**这一带会被覆盖的旧批**整批收掉（2026-12-17 10:30 用户）：
   * 新粉覆盖同格旧粉时，如果旧批只被覆盖“一部分”（两个菱形不完全重合，旧批边角还留着），
   * 旧批的 marks 还在 → 旧批自己会再复活一次 + covered 又让它复活一次 = 两只。
   * 所以：凡是同格被新粉覆盖到的旧批（`batch`），把它的**全部 mark** 删掉，
   * 旧批的复活改由这个新批的 covered 代办推进（每批只记一条代办）。
   */
  const toCover = new Set<string>();
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue;
      const x = victim.x + dx;
      const y = victim.y + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      for (const om of marksOf(s)) {
        if (om.kind !== STATUE_DUST_KIND || dustBoard(om) !== board || om.x !== x || om.y !== y) continue;
        const ob = om.custom?.['containment:batch'] as string | undefined;
        if (ob && ob !== batch) toCover.add(ob);
      }
    }
  }
  for (const ob of toCover) {
    for (const om of marksOf(s).filter((m) => m.kind === STATUE_DUST_KIND && dustBoard(m) === board && m.custom?.['containment:batch'] === ob)) {
      const oo = readOrigin(om);
      if (!coveredSeen.has(ob)) {
        coveredSeen.add(ob);
        coveredBatches.push({ owner: om.owner, origin: oo ?? { x: om.x, y: om.y }, ticks: om.data?.ticks ?? 0, batch: ob });
      }
      removeMark(s, om.id);
    }
  }
  /*
   * 2026-12-17 10:30 用户：**粉末雨不叠加**——后被打碎的雕像产生的粉末覆盖之前雕像
   * 产生的粉末标记（同一格只留新的那条），但**不影响前一个雕像的复活流程**。
   *
   * 实现：铺新粉时，同格上已有的 `statue-dust` 先摘掉（同格只留新的一条）；
   * 被摘掉的旧批的「复活代办」（owner / origin / 已 ticks）记到**新 mark 的
   * `custom['containment:covered']`** 上——结算新批时顺带把这批示的旧批推进一步
   * （每过一次自己方回合 ticks+1，到 3 → 在原 origin 格复活），复活后移除该代办。
   * 这样旧批的 25 格里即使被覆盖光了，它的复活流程照样走完。
   */
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue; // 曼哈顿菱形
      const x = victim.x + dx;
      const y = victim.y + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      // 同格残留的旧粉（上面已按批整批收掉；这里兜底再清一次）
      for (const om of marksOf(s).filter((m) => m.kind === STATUE_DUST_KIND && dustBoard(m) === board && m.x === x && m.y === y)) {
        removeMark(s, om.id);
      }
      addMark(s, {
        kind: STATUE_DUST_KIND,
        owner: victim.owner,
        x,
        y,
        charges: STATUE_DUST_TURNS,
        data: { radius, ticks: 0 },
        custom: {
          'containment:board': board,
          'containment:batch': batch,
          'containment:origin': { x: victim.x, y: victim.y },
        },
      });
      placed += 1;
    }
  }
  if (coveredBatches.length > 0) {
    const first = marksOf(s).find((m) => m.custom?.['containment:batch'] === batch);
    if (first) {
      first.custom = { ...(first.custom ?? {}), 'containment:covered': coveredBatches };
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
export function statueDustTileLines(c: { state: GameState; x: number; y: number; board?: BoardId }): string[] {
  const here = marksOf(c.state).filter(
    (m) => m.kind === STATUE_DUST_KIND && dustBoard(m) === boardIdOf(c) && m.x === c.x && m.y === c.y,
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
