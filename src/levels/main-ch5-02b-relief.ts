/** 5-2b　守住中央城六轮。开局的坦克是现役车，禁造只限新车。两棚失守只影响困难。 */
import type { LevelDef } from '../core/level.ts';
import { arrival, at, built, place } from './main-ch5-common.ts';

export const mainCh5Relief: LevelDef = {
  id: 'level:main-ch5-watch',
  version: 1,
  name: '换防',
  brief: '守完六轮。北面先来，南路随后，最后两面夹击。城内停造坦克、火箭炮，步兵和装甲车可补。',
  map: {
    id: 'levelmap:main-ch5-watch',
    name: '换防',
    source: 'builtin',
    w: 15, h: 23,
    rows: [
      '..f..h......h^^',
      'fff.h......f.h^',
      '^^..f......f.h.',
      '^h.h........f~~',
      '.f...f....h.f..',
      '...fh....f...h.',
      '~~~.h....f...^.',
      '~=..........hh^',
      '~~.ff........^.',
      '~..f........^^.',
      'f...........^^.',
      '.ff........h.h~',
      '..^.f.....f...~',
      '.^..f........~~',
      '.^h........f~=~',
      '.^........f.~~~',
      '^..f.........~.',
      '..h.f.......f..',
      '.f..fh.........',
      '.^.^..f.....f.h',
      '..^.......h..f.',
      'h~~h.....^h.h.f',
      '.~~.h......f..^',
    ],
    citiesA: [at('G12')],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 5, firstSide: 'A', fog: false, gold: { A: 650, B: 0 } },
  banUnits: ['tank', 'artillery'],
  units: {
    depot: {
      id: 'depot', artId: 'arsenal', name: '军械棚', short: '棚',
      category: 'building', era: 4, cost: 0, summonedOnly: true,
      move: 0, atk: 0, armor: 6, maxHp: 56, range: 1, vision: 4,
    },
    lead_car: {
      id: 'lead_car', artId: 'armoredcar', name: '前导车', short: '导',
      category: 'combat', era: 5, cost: 0, summonedOnly: true,
      move: 4, atk: 24, burst: 2, armor: 8, maxHp: 82, range: 4, vision: 5,
      aiProfile: 'core:siege-chaser', aiAutonomy: 1,
    },
  },
  deploy: {
    A: [
      built('depot', 'F7'), built('depot', 'J17'),
      place('hmg', 'G8'), place('hmg', 'I16'), place('rifleman', 'F12'),
      place('tank', 'H11'), place('armoredcar', 'H10'), place('armoredcar', 'I13'),
    ],
    B: [
      place('lead_car', 'H2'), place('mg', 'G3', 'chaser'),
      place('mortar', 'J2', 'siege-chaser'), place('hussar', 'F4', 'chaser'),
      // 敌军从两端兵工厂出发。即使首波全灭，也不会因空席跳过蓝方而推迟后续增援。
      built('arsenal', 'D2'), built('arsenal', 'L22'),
    ],
  },
  onlyGoals: true,
  goals: [{ kind: 'survive', seat: 'A', untilTurn: 13 }],
  challenges: [
    {
      id: 'depot', title: '两棚有货',
      desc: 'F7、J17 的军械棚都要保全。它们没有火力，不能重建。', hint: '保住 F7 和 J17',
      check: { kind: 'avoidEvent', eventId: 'store-lost', progress: ['两棚完好', '已失军械棚'] },
    },
    {
      id: 'one-car', title: '一车两用',
      desc: '南边的装甲车调离，城中也停造装甲车。可补步枪兵和重机枪组。', hint: '只有一辆装甲车',
      modifier: { removePlayerUnits: [{ type: 'armoredcar' }], banUnits: ['armoredcar'] },
    },
    {
      id: 'intercept', title: '截断联络',
      desc: '在第 2 轮我方回合结束前击毁北路的前导车。迟到会引来南路炮兵。', hint: '前两轮击毁前导车',
      check: { kind: 'avoidEvent', eventId: 'contact', progress: ['尚未通联', '已通联'] },
    },
  ],
  events: [
    {
      id: 'store-lost', when: { kind: 'unitDied', owner: 'A', type: 'depot' },
      do: [{ kind: 'log', text: '军械棚失守。主城还在，继续守住城门。' }],
    },
    {
      id: 'contact',
      when: { all: [
        { kind: 'turn', at: 4 }, { kind: 'challenge', id: 'intercept' },
        { not: { kind: 'noUnits', owner: 'B', type: 'lead_car' } },
      ] },
      do: [
        { kind: 'log', text: '前导车发出了坐标，南路火箭炮进场。' },
        { kind: 'spawn', owner: 'B', units: [place('artillery', 'H22', 'siege-chaser')] },
      ],
    },
    arrival('south', 3, '南路扬尘，装甲车正向北冲。', [
      place('armoredcar', 'I21', 'siege-chaser'), place('armoredcar', 'K20', 'chaser'),
      place('mg', 'H20', 'chaser'), place('mortar', 'J21', 'siege-chaser'),
    ]),
    arrival('both', 5, '最后两轮，南北的汽笛同时响了。', [
      place('tank', 'D1', 'siege-chaser'), place('rifleman', 'F3', 'chaser'),
      place('armoredcar', 'K4', 'chaser'), place('tank', 'L23', 'siege-chaser'),
      place('mg', 'K21', 'chaser'), place('hussar', 'G19', 'chaser'),
    ]),
    {
      id: 'breach', when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
      do: [{ kind: 'win', seat: 'B' }],
    },
  ],
};
