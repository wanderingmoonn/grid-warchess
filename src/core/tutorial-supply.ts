import type { LevelDef } from './level.ts';

export const supply: LevelDef = {
  id: 'level:tutorial-supply',
  version: 1,
  guide: 'supply',
  name: '守住补给',
  map: {
    id: 'levelmap:tutorial-supply',
    name: '守住补给',
    source: 'builtin',
    w: 8,
    h: 10,
    /*
     * 城周围一圈平原，其余全丘陵（2026-12-05）。
     *
     * ── 为什么要改 ─────────────────────────────────────────────
     *
     * 原来整张图全是平原，农民站哪都一样（都是 7 金），
     * 于是"农民站对地方"这一步**没有"错"可站**，教不出任何东西。
     *
     * 现在城边一圈平原（7 金）、外面丘陵（4 金）。农民走出城一格就到平原，
     * 再往远走反而变穷——玩家自己就能看出"住在城边最优"。
     *
     * `'.'` 平原 `'h'` 丘陵，和 `fixed-maps.ts` 的字符表一致。
     */
    rows: [
      'hhhhhhhh',
      'hhhhhhhh',
      'hhhhhhhh',
      'hh....hh',
      'hh....hh',
      'hh....hh',
      'hh....hh',
      'hhhhhhhh',
      'hhhhhhhh',
      'hhhhhhhh',
    ],
    citiesA: [{ x: 3, y: 4 }],
    citiesB: [],
  },
  seats: { count: 2, cityless: ['B'] },
  /*
   * 开局 100 金（2026-12-05 从 165 降下来）。
   *
   * 用户："数值上可以降低到 100，这也是防呆设计，避免乱花钱。"
   *
   * 165 金开局 + 57 金/回合，玩家在第一回合就能造 6 个兵，一路碾压过去，
   * 这一课"钱要算着花"的分量就没了。100 金只够造两个便宜兵，
   * 想多造就得等收入到账——**这就是这一课要让人体会的东西**。
   */
  setup: { startEra: 1, firstSide: 'A', gold: { A: 100, B: 0 }, fog: false },
  deploy: {
    A: [{ type: 'militia', x: 3, y: 3 }, { type: 'farmer', x: 4, y: 5 }],
    B: [
      { type: 'militia', x: 3, y: 0 },
      { type: 'militia', x: 4, y: 0 },
    ],
  },
  /*
   * 胜负（2026-12-05 改）。
   *
   * ── 原来那条事件为什么不能留 ──────────────────────────────────
   *
   * 原来是 `events: [{ when: cityHp <= 0, do: win B }]`，计划文档说它
   * "城血到 0 本来就判输，是重复的，可以直接删"。**实测那句是错的**：
   * 删掉之后这一关永远分不出胜负——
   *   · B 是无城席位，按规则"兵打光才算输"，它兵还在；
   *   · A 城破了但兵还在，也不算输。
   * 所以那条事件不是重复，它是这一关**唯一的**胜负出口。
   *
   * ── 现在怎么写 ────────────────────────────────────────────────
   *
   * 用关卡目标，和第三关同一套写法（`tutorial-build.ts`）：
   *   · 赢：B 的兵清光（不指定兵种＝清掉它所有兵）；
   *   · 输：城的耐久归零——这一条仍然要写，因为上面说过
   *     "A 城破但兵还在"不算出局，不写就真的不判负。
   *
   * 为什么不写成 `goals` 里的"输"：`goals` 只负责"提前宣布赢"，
   * 不接管"怎么算输"（见 `rules.ts` 的 `checkWinner` 注释）。
   * 所以输的那一半还得靠事件。
   */
  goals: [{ kind: 'assassinate', winner: 'A', loser: 'B' }],
  events: [{
    id: 'supply-city-fell',
    when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
    do: [{ kind: 'win', seat: 'B' }],
  }],
};
