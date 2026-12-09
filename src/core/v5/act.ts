/**
 * **最小处置层**：只做"走"和"打"。
 *
 * 方案：`docs/PLAN-V5-2-2026-12-09.md`。
 *
 * ── 它为什么"最小" ──────────────────────────────────────────
 *
 * V5-2 要验的是**上层的线清单对不对**，不是这一层聪不聪明。
 *
 * **这一层越笨，题过了就越是清单的功劳；题没过也越容易归因。**
 * 所以这里故意不做：不打分、不排序、不算"这一步净赚多少"。
 *
 * ── 它做两件事 ──────────────────────────────────────────────
 *
 *   · **打**：射程内能打到，就打**血最少**的那个（不打就没意义）；
 *   · **走**：朝这条线的目标走一格（用距离场的父指针 `nxt`）。
 *
 * ── 它明确不做的事（都有人负责，别在这里补）────────────────
 *
 * | 不做 | 谁管 |
 * |---|---|
 * | **造兵** | 还没做（用户 2026-12-09 15:17：历代都没解好，先不做） |
 * | 阵型 / 包抄 / "站哪更好" | 以后再说 |
 * | "打这个划不划算" | 这一版不算，只看血最少的 |
 * | 谁归哪条线（分配） | 这一版是"只交清单"，所以**这里要自己决定派谁** |
 *
 * ── "自己决定派谁"是怎么决定的（这一版最粗糙的地方）────────
 *
 * 用户 14:14 定了"只交清单，处置层自己决定派谁"，并且说"我不确定这是不是对的"。
 *
 * 所以这一版的派法**极简、可见**：
 *
 *   1. 按 `priority` 从高到低看每一条线（守 > 攻 > 发展）；
 *   2. 每条线拿**离它目标最近的那个兵**（一次只派一个人）；
 *   3. 一个兵只有一次移动 + 一次攻击，用完就没了。
 *
 * 这就是"谁先拿人"的全部规则，**没有配额、没有抵扣**。
 * 如果清单说要 6 人攻城而实际只派了 2 人，那就是这个设计的实验结果
 * （见 `PLAN-V5-2` §8.2），**不是 bug**。
 */
import type { Action, City, GameState, PlayerId, Unit } from '../types.ts';
import type { TaskLine } from './tasklines.ts';
import { graph, field } from './reach.ts';
import { attackableTargets, canSiegeAt, reachableTiles, utype, previewAttack } from '../rules.ts';
import { boardOf, EARTH } from '../board.ts';

/** 这一步做了什么（进日志，出问题第一眼看这个） */
export interface StepLog {
  /** 哪条线派的 */
  lineId: string;
  unitId: string;
  /** 做了什么事 */
  what: 'attack' | 'move';
  /** 一句话说清为什么 */
  why: string;
}

export interface ActResult {
  actions: Action[];
  logs: StepLog[];
}

export interface ActInput {
  s: GameState;
  me: PlayerId;
  lines: readonly TaskLine[];
}

/**
 * **这一格有没有人站着**（我方的、敌方的都算）。
 *
 * 用处：挑"走到哪"的时候只挑空格。
 *
 * 为什么必须查：`reachableTiles` 会告诉你"走得到"，但**停不下来**的格也在里面
 * （友军占的、敌城格、障碍）。探针抓到过——战斗兵被派去走自己的城格，
 * 引擎拒"目标格不可达"。
 */
function isFreeCell(s: GameState, k: number, w: number): boolean {
  const x = k % w;
  const y = (k - x) / w;
  return !s.units.some((u) => u.x === x && u.y === y);
}

/** 一条线的"目标格集合"：城就是它的 2×2；其它就是那一格 */
function targetCells(city: City): { x: number; y: number }[] {
  const sz = city.size ?? 2;
  const out: { x: number; y: number }[] = [];
  for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) out.push({ x: city.x + dx, y: city.y + dy });
  return out;
}

/**
 * **这一手要做什么**。
 *
 * 返回的是**动作列表**（一个兵最多一步 MOVE + 一步 ATTACK），
 * 不是"一个决定"——这正是和 v4 的区别：v4 一手只有一个 `Decision`。
 */
export function act({ s, me, lines }: ActInput): ActResult {
  const actions: Action[] = [];
  const logs: StepLog[] = [];
  const w = boardOf(s, EARTH).w;

  /* 这一手已经用掉的兵（一个兵一个 MOVE + 一个 ATTACK） */
  const moved = new Set<string>();
  const attacked = new Set<string>();
  /*
   * **这一手已经被预定的格**。
   *
   * 为什么要有它：两个兵可能被不同线派去**同一格**（实测：`defend:c2` 和
   * `push:c4` 都把目标挑成 (8,9)）。引擎只认"提交时的局面"，
   * 所以后提交的那个会被拒"目标格不可达"——整手作废。
   *
   * 这一版只是"先到先得"。**真正该谁去是资源层的事（V5-3）**，
   * 这里只保证"不提交一个必然被拒的动作"。
   */
  const claimed = new Set<number>();

  /*
   * 我方能动的兵：**战斗兵**（这一版不管经济兵、不管建造兵）。
   *
   * 经济兵怎么走是另一件事（配岗），造兵也不做，所以先把范围收到最小。
   */
  /*
   * **只挑这一手还没动过的兵**（`!u.moved`）。
   *
   * 为什么要查：一个兵一回合只能走一次，引擎对此是硬拒（"该单位本回合已经移动过"）。
   * 探针抓到过——开局就有兵的 `moved` 是 true（初始部署时走过），
   * 不筛就会提出一个必被拒的动作，白白让整手作废。
   */
  const mine = s.units.filter(
    (u) => u.owner === me && utype(s, u.type).category === 'combat' && !u.moved,
  );

  /* 按优先级看每条线（`lines` 已按 priority 排好，但这里再排一次防调用方传乱序） */
  const ordered = [...lines].sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : 1));

  for (const line of ordered) {
    /*
     * ⚠️ **`develop` 线这一版空跑**（2026-12-09）。
     *
     * 原因：`develop` 的目标是"发展这座城"，干这件事的是**经济兵**和**造兵**，
     * 而这一版两样都不做（用户 15:17：造兵先不做）。
     *
     * 探针抓到过证据：战斗兵被派去"朝 c2 走"——那是自己的城，
     * 走到城格上既没意义，还会被规则拒（友军占位）。
     *
     * **留这条空跑是有用的**：线清单里那条 `develop` 还在，
     * 以后接上经济兵/造兵时它就活了。现在明确跳过，不要让它派人。
     */
    if (line.kind === 'develop') continue;

    /*
     * **这条线还剩哪些兵可用**：这一手既没走也没打的。
     *
     * 注意：走完才能打，所以"走了但没打"的兵仍然可以被这条线自己用（打）。
     * 但它**不能再被另一条线派去走**——那会挪两次。
     */
    const free = mine.filter((u) => !moved.has(u.id));
    if (free.length === 0) break; /* 没人了，后面的线也分不到 */

    /*
     * 选人：**离目标最近的那个**。
     *
     * 用 `stepsFrom` 的场（一格一层、按格计步），不是回合一回合的图——
     * 这里只问"谁走过去更近"，不需要精确到回合。
     */
    const target = targetCells(line.target);
    const targetKeys = new Set(target.map((t) => t.y * w + t.x));
    let pick: Unit | undefined;
    let pickDist = Infinity;
    for (const u of free) {
      if (targetKeys.has(u.y * w + u.x)) {
        /* 已经站在目标上：它是最好的人选（距离 0） */
        pick = u;
        pickDist = 0;
        break;
      }
      /* 用曼哈顿当粗估就够——这里只是"选谁去"，不是"走几步" */
      const d = target.reduce((best, t) => Math.min(best, Math.abs(u.x - t.x) + Math.abs(u.y - t.y)), Infinity);
      if (d < pickDist) {
        pickDist = d;
        pick = u;
      }
    }
    if (!pick) continue;

    /* ── ① 先看能不能打（打不用先走，射程内就能打）── */
    if (!attacked.has(pick.id) && !pick.acted) {
      /*
       * 能打的敌人：**引擎说了算**（`attackableTargets` 已经过了射程/视野/同盟）。
       * 打血最少的那个——"血最少"是纯事实，不需要判断。
       */
      const foes = attackableTargets(s, pick);
      let bestFoe: Unit | undefined;
      for (const f of foes) {
        if (!bestFoe || f.hp < bestFoe.hp) bestFoe = f;
      }

      /*
       * 能打的城：**要逐格问引擎**（`canSiegeAt`），因为攻城是打到城里某一格。
       *
       * 只考虑这条线的目标城？**不是**——一个兵在身边能打到什么就打什么，
       * "该不该打这座城"是线的事，这里只负责"手能碰到就动手"。
       */
      let bestCity: City | undefined;
      for (const c of s.cities) {
        if (c.owner === me || c.ruined) continue;
        for (const t of targetCells(c)) {
          if (canSiegeAt(s, pick, c, t.x, t.y)) {
            if (!bestCity || c.hp < bestCity.hp) bestCity = c;
            break;
          }
        }
      }

      /* 敌人和城都能打时，打**血更少的那个**（同一把尺子） */
      if (bestFoe && (!bestCity || bestFoe.hp <= bestCity.hp)) {
        const dmg = previewAttack(s, pick, bestFoe);
        actions.push({ type: 'ATTACK', unitId: pick.id, targetId: bestFoe.id });
        attacked.add(pick.id);
        /*
         * ⚠️ **攻击同时把 `moved` 置真**（引擎的规则）。
         * 所以打过之后这个兵这一手就结束了，不能再派它走。
         */
        moved.add(pick.id);
        logs.push({
          lineId: line.id,
          unitId: pick.id,
          what: 'attack',
          why: `打 ${bestFoe.type}（${bestFoe.hp}/${utype(s, bestFoe.type).maxHp ?? '?'} 血，能打 ${foes.length} 个目标里血最少的；这一枪 ${dmg.toDefender} 伤）`,
        });
        continue;
      }
      if (bestCity) {
        actions.push({ type: 'SIEGE', unitId: pick.id, cityId: bestCity.id });
        attacked.add(pick.id);
        moved.add(pick.id); /* 攻城同样把这一手用完了 */
        logs.push({
          lineId: line.id,
          unitId: pick.id,
          what: 'attack',
          why: `攻城 ${bestCity.id}（${bestCity.hp} 血）`,
        });
        continue;
      }
    }

    /* ── ② 走：朝目标走一格（用距离场的父指针）── */
    if (moved.has(pick.id)) continue;
    const from = pick.y * w + pick.x;
    /*
     * ⚠️ **必须问引擎"这一手能到哪"**（`reachableTiles`），不能用一格一层的图。
     *
     * 一条被拒的动作的代价不是"白走一步"，而是**整手作废**。
     * 我在第一版用了 `field()` 的邻居，探针立刻抓到 2 个
     * "目标格不可达"——因为一格一层的图**不知道这个兵的移动力**：
     * 森林要 2 步，移动力 1 的兵根本挪不进去。
     *
     * `reachableTiles` 就是引擎的答案（含地形代价、占位、是否已经走过）。
     */
    const reachable = reachableTiles(s, pick);
    /*
     * **目标格只取"能站上去的"**。
     *
     * 敌城的 2×2 是"行军目标"，但**不能走进去**（敌方建筑不能停）——
     * 就像 v5 第 8 步 `marchTurns` 到城时取外一圈，这里同理：
     * 能到城的外一圈 = 到了。
     *
     * 不筛这个会产生"目标格不可达"的不合法动作（探针抓到的就是这个）。
     */
    const goalCells = new Set<number>();
    for (const k of targetKeys) if (isFreeCell(s, k, w)) goalCells.add(k);
    if (goalCells.size === 0) {
      /* 一格都到不了：目标城的外一圈（能站上去的那几格）当终点 */
      const sz = line.target.size ?? 2;
      for (let yy = line.target.y - 1; yy <= line.target.y + sz; yy++) {
        for (let xx = line.target.x - 1; xx <= line.target.x + sz; xx++) {
          if (xx < 0 || yy < 0 || xx >= w || yy >= boardOf(s, EARTH).h) continue;
          /* 城自己那几格不算 */
          if (xx >= line.target.x && xx < line.target.x + sz && yy >= line.target.y && yy < line.target.y + sz) continue;
          const k = yy * w + xx;
          if (isFreeCell(s, k, w)) goalCells.add(k);
        }
      }
    }
    /* 目标格在这手就能到？那直接跳过去，比分一步更省 */
    for (const t of goalCells) {
      const dist = reachable.get(t);
      if (dist === undefined) continue;
      if (claimed.has(t)) continue; /* 这格已经被别人这一手占了 */
      /* 走得到目标格：一步到位 */
      actions.push({ type: 'MOVE', unitId: pick.id, x: t % w, y: (t - (t % w)) / w });
      moved.add(pick.id);
      claimed.add(t);
      logs.push({
        lineId: line.id,
        unitId: pick.id,
        what: 'move',
        why: `这一手就够到 ${line.target.id}（花 ${dist} 步）`,
      });
      break;
    }
    if (moved.has(pick.id)) continue;

    /*
     * 够不到：往"离目标最近的那一格"挪一步。
     *
     * "离目标多近"用一格一层的场（`inT`）当尺子——**它只是尺子**，
     * 真正"能挪到哪"由 `reachable` 决定。
     */
    const g = graph(s, { unit: utype(s, pick.type) });
    const f = field({ cells: [from] }, { cells: [...targetKeys] }, g);
    let bestTo = -1;
    let bestInT = f.inT![from] ?? Infinity;
    for (const nb of reachable.keys()) {
      if (nb === from) continue;
      if (claimed.has(nb)) continue; /* 已经被别人这一手占了 */
      const v = f.inT![nb] ?? Infinity;
      if (v < bestInT) {
        bestInT = v;
        bestTo = nb;
      }
    }
    if (bestTo < 0) continue; /* 这一步哪都去不了更近 */

    actions.push({ type: 'MOVE', unitId: pick.id, x: bestTo % w, y: (bestTo - (bestTo % w)) / w });
    moved.add(pick.id);
    claimed.add(bestTo);
    logs.push({
      lineId: line.id,
      unitId: pick.id,
      what: 'move',
      why: `朝 ${line.target.id} 走一格（离目标从 ${f.inT![from]} 步降到 ${bestInT} 步）`,
    });
  }

  return { actions, logs };
}
