/**
 * 螺旋路 · 放出「未进场的收容物」。
 *
 * 口径（两轮修正）：
 *   **未进场 = 扫描全场（所有棋盘的地块 + 单位 + 地上和背包里的物品 + 已生效的世界规则）
 *   找不到它**。不维护"已放出"标记：放出来它就出现在场上了，下次扫描就能找到；
 *   死了/被清理掉又扫描不到，就再放。
 *
 * "在场"按**地图上看得见的东西**判（不是"包开没开"——包一开所有定义表都填满了，
 * 那不叫进场，叫"引擎里有"）：
 *   · 单位型：`state.units` 里有这个兵种；或某块地形/城市的记录里记着它（单位 id）
 *   · 物品型：`state.drops` 里有它；或某个单位的背包（`unit.items`）里有它
 *   · 地形型：任意棋盘上有一格 `tile.terrain === 它的 id`
 *   · 能力型：某个单位的 `extraAbilities` 里带着它；或某个在场兵种的 `abilities` 里有它
 *   · 世界规则：`state.config.expansionIds` 里有它（已启用 = 生效中）
 *
 * 每次触发：把候选里未进场的筛出来 → 随机挑**一只**放出来（作者：不要全放出来）。
 *
 * **进场只放「主体」**（`UnfieldedCandidate.main`）：变体/衍生物（卵、收割者、可移动现实稳定锚、
 * 单兵现实稳定锚、弹力球物品形态……）只参与「在场」扫描，**不会被选中进场**——
 * 见 `containment/index.ts` 的 `ANOMALY_MAIN` 表。
 *
 * 候选清单（收容包全部的收容物）由 `containment/index.ts` 在模块加载后注入，
 * 避免 `spiral-road` 反向 import 装配车间造成循环依赖。
 */
import type { GameState } from '../../types.ts';
import type { ExternalKind } from '../../expansions.ts';
import { boardIds, boardOf } from '../../board.ts';

export interface ReleaseApi {
  hashPick: (s: GameState, salt: number, n: number) => number;
  releaseIntoMatch: (
    s: GameState,
    kind: ExternalKind,
    id: string,
    opts?: { at?: { board?: string; x: number; y: number }; by?: string | null; sourceAbility?: string },
  ) => boolean;
}

export interface UnfieldedCandidate {
  kind: ExternalKind;
  id: string;
  name: string;
  /**
   * 这只收容物的**全部形态**（主体 + 变体/衍生物）。
   * 扫描在场：**任一形态在场 = 整只在场**（不会被再放一次）。
   */
  forms?: Array<{ kind: ExternalKind; id: string }>;
  /**
   * 这只收容物从外部进场时**真正要放出来**的那一个形态（主体）：
   *   · 否决人类 → 鸡人（不是它的卵）；献祭池 → 献祭池地形（不是收割者）；
   *     现实稳定锚 → 建筑（不是可移动形态 / 单兵物品）；弹力球 → 兵种（不是物品）。
   * 不写 = 用 `forms[0]`。
   *
   * 每个收容物**必须**写 `main`（测试会卡）：否则后来的人会把「没有 `main` / 走兜底」
   * 误认为「这只没写进场逻辑」——其实只是没声明主体。
   */
  main?: { kind: ExternalKind; id: string };
}

let candidateSource: ((s: GameState) => UnfieldedCandidate[]) | null = null;

/** 由收容包 `index.ts` 在模块加载时登记：本包全部可被放出的收容物候选 */
export function setUnfieldedCandidateSource(fn: (s: GameState) => UnfieldedCandidate[]): void {
  candidateSource = fn;
}

/** 本局里**未进场**的收容物（扫描全场，找不到 = 未进场） */
export function unfieldedContainmentOf(s: GameState): UnfieldedCandidate[] {
  if (!candidateSource) return [];
  // 扫一遍场上的东西，缓存成几个集合（一次触发只扫一遍，不每只收容物各扫一遍）
  const boardSet = new Set<string>();
  for (const b of boardIds(s)) {
    const g = boardOf(s, b);
    for (const t of g.tiles) boardSet.add(t.terrain);
  }
  /*
   * 「同一只收容物的不同形态」算同一只：兵种定义用
   * `traits['containment:anomaly']` 写自己属于哪一只——否决人类和卵都写 `chicken-human`。
   * 场上出现了任意一种形态 → 这一只收容物就算在场（不会被再放一次）。
   */
  const anomalyOf = (typeId: string): string => {
    const v = s.unitTypes[typeId]?.traits?.['containment:anomaly'];
    return typeof v === 'string' && v.length > 0 ? v : typeId;
  };
  const unitTypes = new Set<string>();
  for (const u of s.units) {
    unitTypes.add(u.type);
    unitTypes.add(anomalyOf(u.type));
  }
  const itemIds = new Set<string>();
  /* 物品也按 `traits['containment:anomaly']` 归：物品和同属那只收容物的
   * 兵种/地形归成一条时，任一形态在场就把整个 anomaly id 记进「在场」。 */
  const anomalyOfItem = (itemId: string): string => {
    const def = s.itemTable?.[itemId];
    const v = def?.traits?.['containment:anomaly'];
    return typeof v === 'string' && v.length > 0 ? v : itemId;
  };
  for (const d of s.drops ?? []) {
    const id = d.fromType?.startsWith('item:') ? d.fromType.slice(5) : d.fromType;
    if (id) {
      itemIds.add(id);
      itemIds.add(anomalyOfItem(id));
    }
  }
  for (const u of s.units) {
    for (const it of u.items ?? []) {
      if (!it?.id) continue;
      itemIds.add(it.id);
      itemIds.add(anomalyOfItem(it.id));
    }
  }
  const abilities = new Set<string>();
  for (const u of s.units) for (const a of u.extraAbilities ?? []) abilities.add(a);
  for (const t of unitTypes) {
    for (const a of s.unitTypes[t]?.abilities ?? []) abilities.add(a);
    // 兵种定义本身也可能带 traits 标识（只对真在役的兵种类型查一次）
  }
  const rulesOn = new Set<string>(s.config.expansionIds ?? []);

  /** 单个形态在不在场 */
  const formPresent = (f: { kind: string; id: string }): boolean => {
    switch (f.kind) {
      case 'unit':
        return unitTypes.has(f.id) || boardSet.has(f.id);
      case 'item':
        return itemIds.has(f.id);
      case 'terrain':
        return boardSet.has(f.id) || unitTypes.has(f.id);
      case 'ability':
        return abilities.has(f.id);
      case 'rule':
        return rulesOn.has(f.id);
      case 'space':
        /* 异空间型（曲速泡…）：**这张图建出来过 = 进场**（`state.boards` 里有它）。
         * 建图就是进场——不求落点、不选单位（2026-12-25 作者口径）。 */
        return !!s.boards?.[f.id];
      default:
        return false;
    }
  };
  /** 这只收容物在不在场：任一形态在场即可 */
  const present = (c: UnfieldedCandidate): boolean => {
    if (c.forms && c.forms.length > 0) return c.forms.some(formPresent);
    return formPresent({ kind: c.kind, id: c.id });
  };
  return candidateSource(s).filter((c) => !present(c));
}

/**
 * 放出一只未进场的收容物（随机挑一只，确定性随机）；返回它的显示名，没有可放的就 null。
 * `at` = 螺旋路落脚的那一格（收容物自己定位置时作参考）。
 */
export function releaseUnfieldedContainment(
  s: GameState,
  api: ReleaseApi,
  at: { board: string; x: number; y: number },
  by: string,
  /**
   * 是哪条能力在「召唤」（信息深度裁决用；2026-12-24 晚加）。
   * 螺旋路 = 「螺旋路」能力（深度 10）；资料卷「翻阅」= 「资料卷持有者」（深度 42）；「常态」= 「常态」（深度 101）。
   * 不传 = 深度 0。
   */
  sourceAbility?: string,
): string | null {
  const cand = unfieldedContainmentOf(s);
  if (cand.length === 0) return null;
  const pick = cand[api.hashPick(s, (at.x * 92821 + at.y * 68917 + s.turn * 131) >>> 0, cand.length)]!;
  // 放出**主体**（`main`；没写就退回 forms[0] / kind·id）——绝不放变体/衍生物
  const main = pick.main ?? pick.forms?.[0] ?? { kind: pick.kind, id: pick.id };
  const ok = api.releaseIntoMatch(s, main.kind, main.id, { at, by, sourceAbility });
  if (!ok) return null;
  return pick.name;
}
