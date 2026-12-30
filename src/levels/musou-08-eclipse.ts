import type { LevelDo, LevelWhen } from '../core/level.ts';
import { besieger, marcher, musouDefense, recruitWave } from './musou-defense.ts';

const SUN = 'musou_sun';
const MOON = 'musou_moon';
const WINGS = 'eclipse-wings';
const FIRST = 'eclipse-first';
const BOTH = 'eclipse-both';
const fallen = (type: string): LevelWhen => ({ kind: 'noUnits', owner: 'B', type });
const kingDied: LevelWhen = {
  any: [SUN, MOON].map(type => ({ kind: 'unitDied', owner: 'B', type })),
};

/** 仅在两次钟响时检查。双王都倒下就断开还魂，绝不会凭空召回一对。 */
function toll(): LevelDo {
  const recall = (type: string, x: number, name: string): LevelDo[] => [
    { kind: 'spawn', owner: 'B', units: [besieger(type, x, 2)] },
    { kind: 'card', title: '还魂钟', text: name + '重返山口。', highlight: { kind: 'unitType', owner: 'B', type } },
  ];
  return {
    kind: 'branch', when: { all: [fallen(SUN), { not: fallen(MOON) }] },
    then: recall(SUN, 5, '日王'),
    else: [{
      kind: 'branch', when: { all: [fallen(MOON), { not: fallen(SUN) }] },
      then: recall(MOON, 14, '月王'),
    }],
  };
}

export const musouEclipse = musouDefense({
  key: 'eclipse', version: 1, name: '双生夜',
  brief: '第 12 轮，日王和月王分道下山。第 15、18 轮开始时若只剩一王，另一王就会还魂。熬过两声钟，清掉余敌。',
  rows: [
    'ff.h.....^^.....h.ff',
    'f..h...ff..ff...h..f',
    '...f.P...hh...P.f...',
    '..f....h.^^.h....f..',
    '.hh..f..^^^^..f..hh.',
    '.....f.h.^^.h.f.....',
    'ffh....h....h....hff',
    '..ff....f..f....ff..',
    '...hh..........hh...',
    'f.....f......f.....f',
    '..f..............f..',
    'f..h..h......h..h..f',
    '.......f....f.......',
    '...f..ff.h..ff..f...',
    '..h..hf..ff..fh..h..',
    '.ff...h......h...ff.',
    '.f..f...h..h...f..f.',
    '....ff........ff....',
  ],
  city: { x: 9, y: 10, label: '守夜城' },
  defenders: '守夜人', openingGold: 190,
  general: { expansions: { require: ['fantasy', 'pack-contemporary'] } },
  units: {
    [SUN]: {
      id: SUN, name: '日王', short: '日', artId: 'minotaur', category: 'combat', era: 4,
      summonedOnly: true, cost: 125, move: 3, atk: 26, armor: 5, maxHp: 132, range: 1, vision: 6,
    },
    [MOON]: {
      id: MOON, name: '月王', short: '月', artId: 'cursed-knight', category: 'combat', era: 4,
      summonedOnly: true, cost: 125, move: 3, atk: 20, armor: 3, maxHp: 108, range: 4, vision: 7,
    },
  },
  deploy: {
    A: [
      { type: 'wolf-rider', x: 8, y: 9 }, { type: 'ranger', x: 10, y: 9 },
      { type: 'mage', x: 9, y: 11 }, { type: 'priest', x: 10, y: 11 },
    ],
    B: [
      besieger('goblin-grunt', 5, 9), marcher('goblin-spearthrower', 4, 10),
      besieger('goblin-grunt', 14, 9), marcher('goblin-spearthrower', 15, 10),
      besieger('goblin-grunt', 8, 14), besieger('goblin-grunt', 11, 14),
    ],
  },
  challenges: [
    {
      id: 'eclipse-pair', title: '日月同坠', hint: '双王',
      desc: '两王第一次倒下必须在同一个我方回合。还魂后重杀不算。',
      check: { kind: 'sameTurnEvents', first: FIRST, last: BOTH },
    },
    {
      id: 'eclipse-three', title: '三席加冕', desc: '胜利时，至少三名守军存活且已进化到各自路线的终点。',
      check: { kind: 'musouPeakAlive', min: 3 },
    },
    {
      id: WINGS, title: '鸦翼遮月', hint: '两翼夹击', desc: '双王现身时，东西两翼各有两名鹰身女妖越岭袭城。',
    },
  ],
  extraEvents: [
    { id: FIRST, when: kingDied, do: [{ kind: 'log', text: '第一顶王冠落地。' }] },
    { id: BOTH, when: { all: [kingDied, fallen(SUN), fallen(MOON)] }, do: [{ kind: 'log', text: '双王已倒，还魂钟沉寂。' }] },
  ],
  clock: 'round',
  waves: [
    {
      at: 4, text: '第二波。狼骑冲下山坡，蝙蝠从南侧扑来。',
      units: [
        besieger('wolf-rider', 4, 6), besieger('wolf-rider', 15, 6),
        marcher('orc-grunt', 2, 12), marcher('orc-grunt', 17, 12),
        marcher('poison-bat', 8, 16), marcher('poison-bat', 11, 16),
      ],
    },
    {
      at: 7, text: '第三波。食人魔开路，投矛手压阵。',
      units: [
        besieger('ogre', 4, 5), besieger('orc-grunt', 15, 5),
        marcher('goblin-spearthrower', 3, 4), marcher('goblin-spearthrower', 16, 4),
        besieger('spider-rider', 2, 10), besieger('spider-rider', 17, 10),
        besieger('orc-grunt', 9, 16), besieger('orc-grunt', 10, 16),
      ],
    },
    {
      at: 10, text: '第四波。地狱犬绕到城后，北岭上已经能听见脚步声。',
      units: [
        besieger('hellhound', 5, 15), besieger('hellhound', 14, 15),
        marcher('imp', 2, 12), marcher('imp', 17, 12), besieger('wolf-rider', 9, 6), besieger('wolf-rider', 10, 6),
      ],
    },
    {
      at: 12, text: '第五波。日王在西，月王在东。',
      units: [besieger(SUN, 5, 2), besieger(MOON, 14, 2)],
      effects: [
        {
          kind: 'branch', when: { kind: 'challenge', id: WINGS },
          then: [{ kind: 'spawn', owner: 'B', units: [
            marcher('harpy', 1, 8), marcher('harpy', 2, 8), marcher('harpy', 17, 8), marcher('harpy', 18, 8),
          ] }],
        },
        {
          kind: 'card', title: '双王下山',
          text: '第 15、18 轮开始时，若只剩一王，另一王就会还魂。',
        },
      ],
    },
    {
      at: 15, text: '第六波。第一声钟响，林中涌出狼骑。',
      units: [besieger('wolf-rider', 1, 11), besieger('wolf-rider', 18, 11), marcher('orc-grunt', 8, 16), marcher('orc-grunt', 11, 16)],
      effects: [toll()],
    },
    {
      at: 18, text: '第七波。最后一声钟响，此后再无还魂机会。',
      units: [besieger('ogre', 2, 9), besieger('ogre', 17, 9), marcher('orc-grunt', 7, 4), marcher('orc-grunt', 12, 4)],
      effects: [toll()],
    },
    recruitWave(20, '第八波。山门洞开，扫清最后的追兵。', [
      [3, 8], [4, 8], [3, 9], [4, 9], [15, 8], [16, 8], [15, 9], [16, 9],
      [8, 15], [9, 15], [10, 15], [11, 15],
    ]),
  ],
});
