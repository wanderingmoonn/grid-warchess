import { besieger, marcher, musouDefense, recruitWave } from './musou-defense.ts';

export const musouLoneScout = musouDefense({
  key: 'lone-scout',
  version: 7,
  name: '单枪匹马',
  brief: '一名斥候守中央城。迎击北面的民兵，攒够 45 金就能选骑士或骑射手。骑士擅长突击，骑射手可转远程火力。守住五波攻势。',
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
  challenges: [
    {
      id: 'scout-peak', title: '一骑绝尘', desc: '最迟在第 45 回合把斥候进化到满级，再取胜。',
      check: { kind: 'musouPeakBy', turn: 45 },
    },
    {
      id: 'scout-chain', title: '横扫千军', desc: '单回合击杀至少 2 名敌军。可用连射或溅射一次击败聚拢的敌人。',
      check: { kind: 'killWindow', count: 2, withinTurns: 1 },
    },
    {
      id: 'scout-no-gold', title: '白手起家', hint: '0 金开局', desc: '从 0 金起步，先用斥候击杀两名民兵才能首次进化。',
      modifier: { playerGoldPct: 0 },
    },
  ],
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
      text: '第四波来袭。五名民兵分头进攻，东路还有一名弓手。',
      units: [
        marcher('militia', 0, 0),
        besieger('militia', 8, 2),
        marcher('militia', 15, 0),
        besieger('militia', 2, 15),
        marcher('militia', 14, 15),
        marcher('archer', 15, 6),
      ],
    },
    recruitWave(45, '第五波。最后四名新募民兵从南北两路扑向中央城。', [
      [7, 3], [8, 3], [7, 12], [8, 12],
    ]),
  ],
});
