import type { LevelDef } from '../core/level.ts';

const LAST_WAVE_TURN = 30;

export const musouLoneScout: LevelDef = {
  id: 'level:musou-lone-scout',
  version: 2,
  name: '单枪匹马',
  brief: '只带一名斥候守中央城。进城休整，攒金币进化，击退四波敌军。',
  side: true,
  chapter: '无双',
  map: {
    id: 'levelmap:musou-lone-scout',
    name: '单枪匹马',
    source: 'builtin',
    w: 16,
    h: 16,
    rows: [
      '................',
      '................',
      '................',
      '....h......f....',
      '............f...',
      '...h............',
      '................',
      '....f......h....',
      '................',
      '................',
      '................',
      '....h......f....',
      '..........f...h.',
      '................',
      '...f............',
      '................',
    ],
    citiesA: [{ x: 7, y: 7 }],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'], cityless: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 1, firstSide: 'A', twoCities: false, fog: false, gold: { A: 0, B: 0 } },
  expansions: { require: ['pack-contemporary'] },
  musou: {},
  deploy: {
    A: [{ type: 'scout', x: 7, y: 7 }],
    B: [
      { type: 'militia', x: 7, y: 0 },
      { type: 'militia', x: 0, y: 8 },
      { type: 'militia', x: 15, y: 14 },
    ],
  },
  events: [
    {
      id: 'musou-wave-2',
      when: { kind: 'turn', at: 10 },
      do: [
        { kind: 'log', text: '第二波来袭。四名民兵从北、东、南三面逼近。' },
        {
          kind: 'spawn', owner: 'B', units: [
            { type: 'militia', x: 1, y: 1 },
            { type: 'militia', x: 14, y: 1 },
            { type: 'militia', x: 15, y: 7 },
            { type: 'militia', x: 8, y: 15 },
          ],
        },
      ],
    },
    {
      id: 'musou-wave-3',
      when: { kind: 'turn', at: 20 },
      do: [
        { kind: 'log', text: '第三波来袭。五名民兵从外围包抄。' },
        {
          kind: 'spawn', owner: 'B', units: [
            { type: 'militia', x: 4, y: 0 },
            { type: 'militia', x: 14, y: 3 },
            { type: 'militia', x: 0, y: 5 },
            { type: 'militia', x: 15, y: 11 },
            { type: 'militia', x: 4, y: 15 },
          ],
        },
      ],
    },
    {
      id: 'musou-wave-4',
      when: { kind: 'turn', at: LAST_WAVE_TURN },
      do: [
        { kind: 'log', text: '最后一波来袭。五名民兵分头进攻，东路还有一名弓手。' },
        {
          kind: 'spawn', owner: 'B', units: [
            { type: 'militia', x: 0, y: 4 },
            { type: 'militia', x: 7, y: 0 },
            { type: 'militia', x: 15, y: 4 },
            { type: 'militia', x: 4, y: 15 },
            { type: 'militia', x: 11, y: 15 },
            { type: 'archer', x: 15, y: 5 },
          ],
        },
      ],
    },
  ],
  onlyGoals: true,
  goals: [
    { kind: 'takeCity', seat: 'B', target: 'A', label: '中央城', group: 1 },
    { kind: 'assassinate', winner: 'B', loser: 'A', label: '独行者', group: 2 },
    // 回合结算先判胜负再刷兵，因此等到末波出现后的下一手才开放全歼胜利。
    { kind: 'survive', seat: 'A', untilTurn: LAST_WAVE_TURN + 1, group: 3 },
    { kind: 'assassinate', winner: 'A', loser: 'B', label: '来袭敌军', group: 3 },
  ],
};
