import { besieger, marcher, musouDefense } from './musou-defense.ts';

export const musouLoneScout = musouDefense({
  key: 'lone-scout',
  version: 3,
  name: '单枪匹马',
  brief: '一名斥候守中央城。先在城里迎击北面的民兵，拿下首杀就能进化为骑士。守住四波攻势。',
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
  openingGold: 20,
  deploy: {
    A: [{ type: 'scout', x: 7, y: 7 }],
    B: [
      // 第一手就能在城里接战，另两路错开抵达。20 金加一名民兵的赏金刚好够升骑士。
      marcher('militia', 7, 6),
      marcher('militia', 0, 10),
      marcher('militia', 15, 12),
    ],
  },
  waves: [
    {
      at: 11,
      text: '第二波来袭。四名民兵从三面逼近，南路直奔城门。',
      units: [
        marcher('militia', 1, 0),
        marcher('militia', 15, 0),
        marcher('militia', 13, 7),
        besieger('militia', 8, 14),
      ],
    },
    {
      at: 25,
      text: '第三波来袭。五名民兵从外围包抄。',
      units: [
        marcher('militia', 2, 0),
        besieger('militia', 15, 0),
        marcher('militia', 2, 6),
        marcher('militia', 12, 10),
        marcher('militia', 1, 15),
      ],
    },
    {
      at: 37,
      text: '最后一波来袭。五名民兵分头进攻，东路还有一名弓手。',
      units: [
        marcher('militia', 0, 0),
        besieger('militia', 8, 2),
        marcher('militia', 15, 0),
        besieger('militia', 2, 15),
        marcher('militia', 14, 15),
        marcher('archer', 15, 6),
      ],
    },
  ],
});
