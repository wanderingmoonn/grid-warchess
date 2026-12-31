import type { LevelEvent } from '../core/level.ts';
import { marcher, musouDefense, recruitWave, siegeChaser } from './musou-defense.ts';

const RAID = 'stone-rear';
const DEADLINE = 'stone-missed';

/** 石台只认落脚，不认经过。落石只削敌方血量，时机由玩家选。 */
function ledge(id: string, y: number, passY: number, name: string): LevelEvent {
  return {
    id,
    when: { kind: 'enter', owner: 'A', zone: { x0: 7, x1: 7, y0: y, y1: y } },
    do: [
      { kind: 'damage', owner: 'B', zone: { x0: 7, x1: 14, y0: passY, y1: passY + 1 }, amount: 18, ignoreArmor: true },
      { kind: 'log', text: name + '石台已放石，峡道里的敌军各受 18 点伤害。' },
    ],
  };
}

export const musouStonefall = musouDefense({
  key: 'stonefall', version: 1, name: '一线天',
  brief: '南北两条窄道通往城门。守军停在高亮石台上可放一次落石，砸伤对应峡道中段的敌军。等队伍挤进来再动手。',
  rows: [
    'f...h^^^f...^^...hff',
    'ff..^^^...f.h^^.hh.f',
    '...h^^^.^hh..^^h...f',
    '.f...h.P^^^^^^^..hf.',
    '....................',
    '......h.............',
    '...f..^^^hhh^^^..f..',
    '......^^^^^^^^^.....',
    '......^^^^^^^^^...f.',
    '...h..^^h^^^h^^..f..',
    '......h.............',
    '....................',
    '..f..h.P^^^^^^^..hh.',
    'f..h^^^.^hh..^^h....',
    '.ff.^^^....fh^^.hf.f',
    '..ffh^^^f...^^...fff',
  ],
  city: { x: 2, y: 7, label: '石关' },
  defenders: '峡口守军', openingGold: 110,
  general: { expansions: { require: ['era-arms', 'pack-contemporary'] } },
  deploy: {
    A: [{ type: 'anc_chariot', x: 5, y: 5 }, { type: 'anc_slinger', x: 4, y: 10 }, { type: 'anc_ballista', x: 3, y: 7 }],
    B: [
      siegeChaser('militia', 10, 4), marcher('spearman', 11, 5), siegeChaser('militia', 13, 4),
      siegeChaser('militia', 10, 11), marcher('archer', 12, 10), siegeChaser('militia', 13, 11),
    ],
  },
  challenges: [
    {
      id: 'stone-both', title: '山鸣两应', hint: '第 5 轮结束前放石',
      desc: '最迟在第 5 轮我方行动结束前，触发南北两座石台。',
      check: { kind: 'avoidEvent', eventId: DEADLINE, progress: ['留意两座石台', '错过放石时机'] },
    },
    {
      id: 'stone-sweep', title: '挤作一团', desc: '我方同一回合击杀至少 5 名敌军。',
      check: { kind: 'killWindow', count: 5, withinTurns: 1 },
    },
    {
      id: RAID, title: '绕山小径', hint: '城后伏骑', desc: '第 7 轮，城后南北两端各出现一名骑士。',
    },
  ],
  extraEvents: [
    ledge('stone-north', 3, 4, '北'), ledge('stone-south', 12, 10, '南'),
    {
      id: DEADLINE,
      when: { all: [
        { kind: 'challenge', id: 'stone-both' }, { kind: 'turn', clock: 'round', at: 6 },
        { not: { all: [{ kind: 'fired', id: 'stone-north' }, { kind: 'fired', id: 'stone-south' }] } },
      ] },
      do: [{ kind: 'log', text: '放石超时，仍可使用剩下的石台。' }],
    },
  ],
  clock: 'round',
  waves: [
    {
      at: 4, text: '第二波。盾兵护着弓手穿峡。',
      units: [
        siegeChaser('spearman', 14, 4), marcher('archer', 15, 5), siegeChaser('militia', 16, 4),
        siegeChaser('spearman', 14, 11), marcher('archer', 15, 10), siegeChaser('militia', 16, 11),
      ],
    },
    {
      at: 7, text: '第三波。骑兵冲在前面，弩手跟上。',
      units: [
        siegeChaser('knight', 16, 5), marcher('crossbow', 17, 4), siegeChaser('spearman', 18, 5),
        siegeChaser('scout', 15, 10), siegeChaser('knight', 17, 11), marcher('crossbow', 18, 10),
      ],
      effects: [{
        kind: 'branch', when: { kind: 'challenge', id: RAID },
        then: [
          { kind: 'spawn', owner: 'B', units: [siegeChaser('knight', 1, 2), siegeChaser('knight', 1, 13)] },
          { kind: 'card', title: '绕山小径', text: '两骑已绕到城后。', highlight: { kind: 'unitType', owner: 'B', type: 'knight' } },
        ],
      }],
    },
    {
      at: 10, text: '第四波。南道是火枪，北道是重骑。',
      units: [
        siegeChaser('gp_cuirassier', 16, 4), siegeChaser('knight', 17, 5), marcher('longbow', 18, 4),
        marcher('musketeer', 15, 10), marcher('musketeer', 16, 11), siegeChaser('halberdier', 17, 10), siegeChaser('scout', 18, 11),
      ],
    },
    {
      at: 14, text: '第五波。装甲车从南北两道同时突进。',
      units: [
        siegeChaser('armoredcar', 16, 5), marcher('rifleman', 17, 4), marcher('musketeer', 18, 5), siegeChaser('knight', 19, 4),
        siegeChaser('armoredcar', 16, 10), marcher('rifleman', 17, 11), marcher('musketeer', 18, 10), siegeChaser('knight', 19, 11),
      ],
    },
    recruitWave(17, '第六波。两道新兵挤进峡口，清掉余敌。', [
      [10, 4], [11, 4], [12, 4], [10, 5], [11, 5], [12, 5],
      [10, 10], [11, 10], [12, 10], [10, 11], [11, 11], [12, 11],
    ]),
  ],
});
