/**
 * 一轮战斗的"外壳"：撤离阶段 + 结算（2026-11-19）。
 *
 * 为什么放 core 而不是 UI：它是纯状态机——只读 GameState，产出一个新快照。
 * 这样能在 node 里直接跑真对局来测，不用开浏览器。
 *
 * **不改 rules.ts**：敌人清空、倒计时、入城判定都在这里看，规则层一个字没动。
 */

import type { GameState, PlayerId } from '../types.ts';
import { cityTiles } from '../rules.ts';
import type { RosterUnit, RunState } from './run-state.ts';
import { itemPrice, keepBest, lootFrom, padGear, parseGearType } from './items.ts';
import { cityCapacity, settleRoster } from './roster.ts';
import { settleGold } from './rewards.ts';

export type Phase = 'battle' | 'evac' | 'done';

export interface RunnerSnapshot {
  phase: Phase;
  /** 撤离还剩几手（只在 evac 阶段有意义） */
  evacLeft: number;
  /** 敌人清空时是第几手（用来算"省了几手"） */
  clearedTurn: number | null;
}

export interface RunnerCtx {
  run: RunState;
  stageIndex: number;
  /** 普通关 2 / Boss 1 / 任务 3 */
  evacTurns: number;
  /** 期望手数：算"省下几手"的基准 */
  expectedTurns: number;
  /** 玩家席位（撤离只看"我的兵有没有进城"） */
  playerSeat: PlayerId;
  /** 遗物「军械」：带回来的兵按上限回满 */
  healIntake?: boolean;
}

export interface StageResult {
  gold: number;
  /** 带走的人（已经受兵额限制） */
  taken: RosterUnit[];
  /** 没带走的人（城外 / 兵额溢出） */
  left: RosterUnit[];
  refund: number;
  /** 实际用了几手 */
  turnsUsed: number;
  /** 没清场就结束（败退） */
  halfDone: boolean;
  /** 战利品变现得到的金币（撤离时按"每类只留最好的一件"卖掉其余） */
  lootGold: number;
  /** 卖掉的东西（给提示用） */
  sold: string[];
  /** 本关结束时剩下的钥匙（写回 run.keys，跨关保留） */
  keys: number;
  /** 因为 3 格满了而丢掉的件数 */
  dropped: number;
}

/**
 * 撤离阶段必须**把胜负按下不表**（2026-11-19）。
 *
 * `applyAction` 开头就有一句 `if (s.winner) return { ok:false, reason:'对局已结束' }`，
 * 而"敌人清空"会立刻判赢——不处理的话倒计时一开始就动不了，玩家只能干看着。
 *
 * 做法：撤离期间把 `winner` 抹掉（记在 runner 的快照里），结算时再按快照恢复。
 * **不改 rules**：这里动的是这一局的状态副本，规则层的判定一个字没变。
 */
export function keepPlaying(state: GameState): GameState {
  if (state.winner) state.winner = null;
  return state;
}

export function initRunner(): RunnerSnapshot {
  return { phase: 'battle', evacLeft: 0, clearedTurn: null };
}

function foesOf(state: GameState, seat: PlayerId): number {
  // 守卫箱的塔不算敌人（2026-11-29）：不挡撤离，玩家可以绕开它们
  return state.units.filter((u) => u.owner !== seat && u.hp > 0 && !u.lootGuard).length;
}

/**
 * 每走一步之后调一次。
 *
 * 两条转移：
 *   · 敌人清空（且没分胜负）→ 进入撤离，倒计时 = `ctx.evacTurns`
 *   · 撤离中每次**换手**（`turn` 变化）→ 倒计时 -1，到 0 就结束
 *
 * 用 `turn` 变化而不是"每次 END_TURN"：AI 回合也会 END_TURN，
 * 按行动数扣会让倒计时凭空变短。
 */
export function observe(
  _prev: GameState,
  next: GameState,
  snap: RunnerSnapshot,
  ctx: RunnerCtx,
): RunnerSnapshot {
  if (snap.phase === 'done') return snap;

  if (snap.phase === 'battle') {
    // 输了就没得撤
    if (next.winner && next.winner !== ctx.playerSeat) return { ...snap, phase: 'done' };
    /*
     * 清场只记一个时间戳（算"省了几手"用），**不再触发撤离**。
     * 2026-11-29：上一版"敌人清空 → 自动撤离"是清版肉鸽的遗留，
     * 搜打撤里撤是你随时能做的决定，跟敌人死没死无关。
     */
    const clearedTurn = snap.clearedTurn ?? (foesOf(next, ctx.playerSeat) === 0 ? next.turn : null);
    /*
     * 2026-11-30：**撤离改成按钮**。这里不再自动进撤，只记清场时间；
     * 条件判定挪到 `evacReadiness()`，由顶栏那颗「撤离」按钮按需来问。
     */
    return { ...snap, clearedTurn };
  }

  /*
   * 撤离倒计时**不在这里扣**（2026-11-19 第三次修）。
   *
   * 试过两种信号都不成立：
   *   · 按 `turn` 变化 → 敌人被清空后它的回合空转，一个来回烧掉两手；
   *   · 按 `current` 回到玩家 → 敌人没兵时引擎直接把回合跳回玩家，
   *     `current` 从头到尾都是 A，信号根本不出现（实测 evacLeft 卡在 2）。
   * 现在改成**玩家每按一次"结束回合"扣一手**（见 `onPlayerEndTurn`），
   * 这才是"写 2 就真能走两个回合"的字面意思。
   */
  return snap;
}

/**
 * 玩家结束了自己的一回合：撤离倒计时 -1，到 0 就结束。
 *
 * 只认玩家自己的动作，不猜状态变化——敌人有没有兵、引擎跳不跳回合都不影响。
 */
export function onPlayerEndTurn(snap: RunnerSnapshot, _ctx: RunnerCtx): RunnerSnapshot {
  if (snap.phase !== 'evac') return snap;
  const left = snap.evacLeft - 1;
  return left <= 0 ? { ...snap, phase: 'done', evacLeft: 0 } : { ...snap, evacLeft: left };
}

/** 城内格子判定：城市占 size×size，直接用规则层的 cityTiles（口径只有一处） */
function insideCitySet(state: GameState, seat: PlayerId): Set<string> {
  const city = state.cities.find((c) => c.owner === seat && !c.ruined);
  if (!city) return new Set();
  return new Set(cityTiles(city).map((t) => `${t.x},${t.y}`));
}

/** 玩家单位的"身价"：按招募价估，查不到就按 60 */
function valueOfUnit(state: GameState, type: string): number {
  const def = state.unitTypes[type];
  if (!def) return 60;
  return Math.max(30, def.cost ?? 60);
}

/**
 * 结束这一关并结算。
 *
 * 顺序很重要：**先按城内/城外分，再受兵额限制**——城外的人不管兵额多少都带不走，
 * 城内的人超过兵额才需要按身价排。
 */
export function settleStage(state: GameState, snap: RunnerSnapshot, ctx: RunnerCtx): StageResult {
  /*
   * 撤离点 ∪ 城内（2026-11-29）：站进撤离点撤出去的兵要能带走，
   * 城内则保留原来的"回家=保住"口径。
   */
  const inside = insideCitySet(state, ctx.playerSeat);
  const mine = state.units.filter((u) => u.owner === ctx.playerSeat);
  const toRoster = (u: (typeof mine)[number]): RosterUnit => {
    /*
     * 装备挂在派生 type 上（形如 `militia#g:mail+sword`）。撤离时把尾巴剥掉、
     * 装备原样记回花名册——**活着带出去的才是你的**。
     * 阵亡的兵根本不会走到这里（`state.units` 里已经没了），所以"死了丢装备"是自动成立的。
     */
    const parsed = parseGearType(u.type);
    const gear = padGear(parsed?.gear);
    // 这一关捡到的东西：有空格就装进去，满了就丢（"带不回去"的痛）
    for (const fromType of picksOf.get(u.id) ?? []) {
      const slot = gear.indexOf(null);
      if (slot < 0) {
        dropped += 1;
        continue;
      }
      const roll = (hash32(`${u.id}#${fromType}#${slot}`) % 1000) / 1000;
      // 箱子掉落用 `chest:N`，没有对应兵种；`lootFrom` 两条路都认
      gear[slot] = lootFrom(fromType, state.unitTypes[fromType], roll);
    }
    return {
      type: parsed ? parsed.base : u.type,
      hp: Math.max(1, u.hp),
      cardLv: 0,
      record: { kills: u.kills },
      gear,
    };
  };

  /*
   * 拾取记录按"谁捡的"分组（2026-11-29 真拾取）。
   * 捡到的人死了就不在 `mine` 里了，他捡的那些自然落空——这就是搜打撤的代价。
   */
  const picksOf = new Map<string, string[]>();
  for (const p of state.picked ?? []) {
    const arr = picksOf.get(p.unitId) ?? [];
    arr.push(p.fromType);
    picksOf.set(p.unitId, arr);
  }
  let dropped = 0;

  const inCity: RosterUnit[] = [];
  const outside: RosterUnit[] = [];
  for (const u of mine) {
    if (inside.has(`${u.x},${u.y}`)) inCity.push(toRoster(u));
    else outside.push(toRoster(u));
  }

  /*
   * 兵额 = 城格数，**没有任何加成**（2026-11-21）。
   * 以前这里还有一项 `ctx.capacityBonus`（驮马遗物 +2），等于绕过"空间就是名额"
   * 凭空多塞两个人——和"城里挤满了就得当场选"这条设计正面冲突，已删除。
   */
  let lootGold = 0;
  const sold: string[] = [];
  const capacity = cityCapacity(state.config.citySize ?? 2);
  const valueOf = (u: RosterUnit): number => valueOfUnit(state, u.type);
  const split = settleRoster(inCity, outside, capacity, valueOf);
  /*
   * 遗物「军械」：带回来的人按兵种上限回满（2026-11-19）。
   * 放在 settleRoster 之后，只影响"真的被带走的人"——没带走的不该白回血。
   */
  if (ctx.healIntake) {
    split.taken = split.taken.map((u) => ({
      ...u,
      hp: state.unitTypes[u.type]?.maxHp ?? u.hp,
    }));
  }

  const halfDone = snap.clearedTurn === null;
  const turnsUsed = snap.clearedTurn ?? state.turn;
  const gold = settleGold({
    stageIndex: ctx.stageIndex,
    taken: split.taken.length,
    turnsSaved: ctx.expectedTurns - turnsUsed,
    campDestroyed: false,
    halfDone,
  });

  /*
   * 变现（2026-11-29）：撤离成功后，**每类只留最好的一件穿身上**，其余卖掉。
   *
   * 掉落不再按击杀数算——现在靠"真的走过去捡"（`state.picked`），
   * 上面 `toRoster` 里已经把捡到的东西填进空格了。
   */
  const taken = split.taken.map((u) => {
    const { keep, sell } = keepBest(u.gear);
    for (const id of sell) {
      sold.push(id);
      lootGold += itemPrice(id);
    }
    return { ...u, gear: keep };
  });

  return { gold, taken, left: split.left, refund: split.refund, turnsUsed, halfDone, lootGold, sold, dropped, keys: state.lootKeys ?? 0 };
}

/** 32 位字符串哈希：只用来把"兵+序号"变成稳定的 [0, 2^32) 整数 */
function hash32(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/**
 * 现在能不能撤（2026-11-29 定稿：**城市本身就是撤离点**）。
 *
 * 三个条件同时成立才开撤：
 *   ① 有自己人站在城里——城内就是"带走的区域"，和结算口径是同一个集合；
 *   ② 城里没有敌人——被围城时撤走等于白送一座城，那不叫撤离；
 *   ③ 过了最低回合（`MIN_EVAC_TURN`）——否则开局站在城里就能直接收工，
 *      前几关会被刷成白给。
 */
const MIN_EVAC_TURN = 3;

export interface EvacReadiness {
  /** 现在能不能撤 */
  ok: boolean;
  /** 不能撤的一句话原因（能撤时是空串） */
  reason: string;
  /** 城里会被带走的兵数 */
  carried: number;
  /** 城外会被丢下的兵数 */
  lost: number;
}

/**
 * 现在按「撤离」会怎样（2026-11-30 改成按钮制）。
 *
 * 按钮必须能提前说清代价——"带走 3 个、丢下 2 个"比事后一句"你丢了两个兵"有用得多。
 * 三个门槛没变：在城里、城里没敌人、过了最低回合；无城的关卡退回"清场即可"。
 */
export function evacReadiness(state: GameState, seat: PlayerId): EvacReadiness {
  const inside = insideCitySet(state, seat);
  const mine = state.units.filter((u) => u.owner === seat && u.hp > 0);
  const carried = mine.filter((u) => inside.has(`${u.x},${u.y}`)).length;
  const lost = mine.length - carried;
  const out = (ok: boolean, reason: string): EvacReadiness => ({ ok, reason, carried, lost });

  if (state.turn < MIN_EVAC_TURN) return out(false, `第 ${MIN_EVAC_TURN} 回合起才能撤（现在第 ${state.turn}）`);
  if (inside.size === 0) {
    // 没有城的关卡（守城战）：退回"清场即可撤"
    return foesOf(state, seat) === 0 ? out(true, '') : out(false, '先把敌人清空才能撤');
  }
  if (carried === 0) return out(false, '城里没有兵，走回自己的城市才能撤');
  const foeInside = state.units.some((u) => u.owner !== seat && u.hp > 0 && inside.has(`${u.x},${u.y}`));
  if (foeInside) return out(false, '城里有敌人，先清掉才能撤');
  return out(true, '');
}
