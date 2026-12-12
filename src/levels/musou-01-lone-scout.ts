import { musouDefense } from './musou-defense.ts';

export const musouLoneScout = musouDefense({
  key: 'lone-scout',
  version: 2,
  name: '单枪匹马',
  brief: '只带一名斥候守中央城。进城休整，攒金币进化，击退四波敌军。',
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
  city: { x: 7, y: 7, label: '中央城' },
  defenders: '独行者',
  deploy: {
    A: [{ type: 'scout', x: 7, y: 7 }],
    B: [
      { type: 'militia', x: 7, y: 0 },
      { type: 'militia', x: 0, y: 8 },
      { type: 'militia', x: 15, y: 14 },
    ],
  },
  waves: [
    {
      at: 10,
      text: '第二波来袭。四名民兵从北、东、南三面逼近。',
      units: [
        { type: 'militia', x: 1, y: 1 },
        { type: 'militia', x: 14, y: 1 },
        { type: 'militia', x: 15, y: 7 },
        { type: 'militia', x: 8, y: 15 },
      ],
    },
    {
      at: 20,
      text: '第三波来袭。五名民兵从外围包抄。',
      units: [
        { type: 'militia', x: 4, y: 0 },
        { type: 'militia', x: 14, y: 3 },
        { type: 'militia', x: 0, y: 5 },
        { type: 'militia', x: 15, y: 11 },
        { type: 'militia', x: 4, y: 15 },
      ],
    },
    {
      at: 30,
      text: '最后一波来袭。五名民兵分头进攻，东路还有一名弓手。',
      units: [
        { type: 'militia', x: 0, y: 4 },
        { type: 'militia', x: 7, y: 0 },
        { type: 'militia', x: 15, y: 4 },
        { type: 'militia', x: 4, y: 15 },
        { type: 'militia', x: 11, y: 15 },
        { type: 'archer', x: 15, y: 5 },
      ],
    },
  ],
});
