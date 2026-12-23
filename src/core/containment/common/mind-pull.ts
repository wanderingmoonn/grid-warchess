/**
 * 「收容」包 · **同一单位被多个心智动作争抢时的信息深度裁决**。
 *
 * 规则：某个单位在自己的阵营回合开始时，可能同时被几股「心智操纵」争抢
 * （恐惧光环把人赶远 45 / 勾魂把人拉向暗影 0 / 面具吸引把人拉向面具 35）。
 * 这时按信息深度比大小：
 *   · 深度最大的那股生效；
 *   · 深度更小的全部无效（这一回合不拉/不赶它）；
 *   · 如果有多股并列最大 → 平手，不表态，交回引擎按它原来的顺序照常各跑各的
 *     （和其它信息深度裁决一样：平手 = undefined = 谁都不让）。
 *
 * 实现：每个「心智动作」在模块加载时登记一个 **source**（它盯上谁、深度多少）；
 * 动作动手前问 `mindPullAllowedFor(s, unit, myDepth)`：
 *   · 我的深度 < 这一拍该单位被争抢的最大深度 → 不许动它（返回 false）；
 *   · 否则 → 照常（含平手）。
 *
 * 为什么登记而不是互相 import：三个动作分属两个扩展（收容包、暗影包），
 * 收容包不能 import 暗影包（成环红线）——所以各自把 source 塞进这里。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';

export interface MindPullClaim {
  /** 被争抢的单位 id */
  unitId: string;
  /** 这股心智动作的信息深度 */
  depth: number;
}

export interface MindPullSource {
  /** 来源能力 id（排错用；不参与比较） */
  id: string;
  /** 这一拍（`player` 的回合开始）它想抢哪些单位、各自深度多少 */
  targets: (s: GameState, player: PlayerId) => MindPullClaim[];
}

const sources: MindPullSource[] = [];

/** 登记一个「心智动作来源」（模块加载时调一次）。 */
export function registerMindPullSource(src: MindPullSource): void {
  if (!sources.some((x) => x.id === src.id)) sources.push(src);
}

/** 只给测试用：清空登记（一般不用）。 */
export function clearMindPullSources(): void {
  sources.length = 0;
}

/** 这一拍的缓存（按 `s.turn` + player 区分，避免同一拍重复收集） */
let cache: { key: string; maxByUnit: Map<string, number> } | null = null;

function keyOf(s: GameState, player: PlayerId): string {
  return `${s.turn}:${player}`;
}

/** 这一拍（`player` 的回合开始）每个被争抢单位的**最大**深度 */
export function mindPullMaxDepthsOf(s: GameState, player: PlayerId): Map<string, number> {
  const k = keyOf(s, player);
  if (cache && cache.key === k) return cache.maxByUnit;
  const maxByUnit = new Map<string, number>();
  for (const src of sources) {
    for (const c of src.targets(s, player)) {
      const prev = maxByUnit.get(c.unitId);
      if (prev === undefined || c.depth > prev) maxByUnit.set(c.unitId, c.depth);
    }
  }
  cache = { key: k, maxByUnit };
  return maxByUnit;
}

/** 给测试/调试：清掉缓存（局面被改过之后要重算）。 */
export function resetMindPullCache(): void {
  cache = null;
}

/**
 * 一个心智动作要对 `unit` 动手前问：**我能不能动它**？
 *
 * · 我这一股是这个单位被争抢的「最大深度」之一（含并列）→ 允许（true）；
 * · 有别的动作比我的深度更大 → 我不许动它（false）。
 * · 没有任何 source 登记过我（比如没登记）→ 不拦（true，照常）。
 *
 * @param s       局面
 * @param player  当前行动方（这一拍的回合开始者）
 * @param unit    要被动的单位
 * @param myDepth 我这股动作的深度
 */
export function mindPullAllowedFor(s: GameState, player: PlayerId, unit: Unit, myDepth: number): boolean {
  const maxByUnit = mindPullMaxDepthsOf(s, player);
  const max = maxByUnit.get(unit.id);
  if (max === undefined) return true; // 没被登记（没人抢 / 没登记 source）→ 照常
  return myDepth >= max;
}
