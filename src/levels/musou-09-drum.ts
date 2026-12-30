import { besieger, marcher, musouDefense } from './musou-defense.ts';

const WALL = 'musou_drum_wall';
const GENERAL = 'musou_drum_general';
const BEAT = 'drum-beat';
const REAR = 'drum-rear';
const BREACH = 'drum-breach';

export const musouDrum = musouDefense({
  key: 'drum', version: 1, name: '破阵鼓',
  brief: '击破盾垒，正面就会敞开。第 7 轮前拿下前阵鼓将，可截断援骑。第 12 轮，第二名鼓将在东营擂鼓。两将都要击倒。',
  rows: [
    'ff.h....^^^hh...f...ff',
    '...hf....^...ff...h..f',
    'h...f..h...h....ff....',
    '........h^h..h......h.',
    'f..f....^^^....h.h..f.',
    '..f..h...^....f......h',
    '.........^......h.....',
    '.................h....',
    '.........^............',
    '.....h...^......h.....',
    '..h...f.^^^...f.....h.',
    'f....h..h^h...h...ff..',
    '.ff..h......f.........',
    '.....f..h^...ff.h..h..',
    'h.f.....^^^h........ff',
    'fff....hh^^^..h..h..ff',
  ],
  city: { x: 2, y: 7, label: '雁门' },
  defenders: '破阵营', openingGold: 165, clock: 'round',
  general: { expansions: { require: ['era-arms', 'pack-contemporary'] } },
  units: {
    [WALL]: {
      id: WALL, name: '盾垒', short: '垒', artId: 'med_wagon', category: 'building', era: 2,
      summonedOnly: true, cost: 70, move: 0, atk: 0, armor: 5, maxHp: 64, range: 0, vision: 2,
    },
    [GENERAL]: {
      id: GENERAL, name: '鼓将', short: '鼓', artId: 'anc_legionary', category: 'combat', era: 3,
      summonedOnly: true, cost: 130, move: 0, atk: 20, armor: 6, maxHp: 120, range: 3, vision: 5,
    },
  },
  deploy: {
    A: [{ type: 'anc_ram', x: 6, y: 7 }, { type: 'anc_bronzesword', x: 5, y: 8 }, { type: 'med_horsearcher', x: 4, y: 6 }],
    B: [
      { type: WALL, x: 9, y: 7 }, { type: GENERAL, x: 13, y: 7 },
      marcher('musou_recruit', 7, 5), marcher('musou_recruit', 7, 9),
      besieger('anc_skirmisher', 8, 7), marcher('musou_recruit', 8, 8),
    ],
  },
  target: { unitType: GENERAL, label: '两名鼓将' },
  challenges: [
    {
      id: 'drum-first', title: '偃旗息鼓', hint: '限 6 轮夺鼓',
      desc: '最迟在第 6 轮击倒前阵鼓将，让援骑收兵。',
      check: { kind: 'avoidEvent', eventId: BEAT, progress: ['前鼓未歇', '援骑已到'] },
    },
    {
      id: 'drum-gate', title: '营门如铁', desc: '敌军不能在雁门前的 A6–E11 落脚。',
      check: { kind: 'avoidEvent', eventId: BREACH, progress: ['营门未破', '已进营'] },
    },
    {
      id: REAR, title: '双钩夹击', hint: '两路夹击',
      desc: '第 5 轮，南北山道各多一名骑士直奔雁门。',
    },
  ],
  extraEvents: [
    {
      id: 'drum-open', when: { kind: 'unitDied', owner: 'B', type: WALL },
      do: [
        { kind: 'terrain', zone: { x0: 9, y0: 5, x1: 9, y1: 9 }, to: 'plain' },
        { kind: 'log', text: '盾垒倒了，正面已可并排进军。' },
      ],
    },
    {
      id: 'drum-silenced', when: { kind: 'unitDied', owner: 'B', type: GENERAL },
      do: [{ kind: 'log', text: '一面鼓沉寂了。' }],
    },
    {
      id: BEAT, when: { all: [{ kind: 'turn', clock: 'round', at: 7 }, { not: { kind: 'fired', id: 'drum-silenced' } }] },
      do: [
        { kind: 'spawn', owner: 'B', units: [besieger('knight', 10, 2), besieger('knight', 10, 12)] },
        { kind: 'log', text: '前鼓三响，两名援骑赶到。' },
      ],
    },
    {
      id: BREACH, when: { all: [
        { kind: 'challenge', id: 'drum-gate' }, { kind: 'enter', owner: 'B', zone: { x0: 0, y0: 5, x1: 4, y1: 10 } },
      ] },
      do: [{ kind: 'log', text: '敌兵踏进雁门，营门如铁失星。' }],
    },
  ],
  waves: [
    {
      at: 3, text: '第二波。轻盾在前，弓手在后。',
      units: [marcher('anc_skirmisher', 11, 6), marcher('archer', 11, 8), marcher('militia', 12, 7), besieger('militia', 9, 2)],
    },
    {
      at: 5, text: '第三波。南北两路都扬起烟尘。',
      units: [besieger('spearman', 8, 2), besieger('spearman', 8, 12), marcher('crossbow', 14, 5), marcher('crossbow', 14, 9)],
      effects: [{
        kind: 'branch', when: { kind: 'challenge', id: REAR },
        then: [{ kind: 'spawn', owner: 'B', units: [besieger('knight', 10, 2), besieger('knight', 10, 12)] }],
      }],
    },
    {
      at: 7, text: '第四波。中军战车前出，北路骑射手掩护。',
      units: [marcher('med_wagon', 15, 6), marcher('med_horsearcher', 15, 3), marcher('anc_chariot', 15, 8), marcher('anc_chariot', 16, 9)],
    },
    {
      at: 9, text: '第五波。东营火枪列队，长戟兵向山口挺进。',
      units: [marcher('musketeer', 19, 6), marcher('halberdier', 17, 5), marcher('halberdier', 17, 9),
        marcher('musketeer', 19, 8), besieger('spearman', 12, 12)],
    },
    {
      at: 12, text: '第六波。东营升旗，击倒剩余鼓将即可收兵。',
      units: [{ type: GENERAL, x: 19, y: 7 }, marcher('gp_cuirassier', 18, 6), marcher('gp_cuirassier', 18, 8),
        ...[3, 4, 5, 9, 10, 11].map(y => marcher('musou_recruit', 20, y))],
      effects: [{ kind: 'card', title: '最后一面鼓', text: '击倒所有鼓将，无须清场。', highlight: { kind: 'unitType', owner: 'B', type: GENERAL } }],
    },
  ],
});
