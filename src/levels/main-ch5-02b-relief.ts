/** 5-2b　守住中央城十轮。开局的坦克是现役车，禁造只限新车。两棚失守只影响困难。 */
import type { LevelDef } from '../core/level.ts';
import { RELIEF_OBJECTIVE, RELIEF_ROUNDS } from '../core/level-objective.ts';
import { arrival, at, built, guard, place } from './main-ch5-common.ts';

export const mainCh5Relief: LevelDef = {
  id: 'level:main-ch5-watch',
  version: 2,
  name: '换防',
  brief: RELIEF_OBJECTIVE,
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
  goals: [{ kind: 'survive', seat: 'A', untilTurn: RELIEF_ROUNDS * 2 + 1 }],
  challenges: [
    {
      id: 'depot', title: '两棚有货',
      desc: '保住 F7、J17 两座军械棚。无火力，无法重建。', hint: '保住 F7 和 J17',
      check: { kind: 'avoidEvent', eventId: 'store-lost', progress: ['两棚完好', '已失军械棚'] },
    },
    {
      id: 'one-car', title: '一车两用',
      desc: '调走南路装甲车，城内停造装甲车。', hint: '只有一辆装甲车',
      modifier: { removePlayerUnits: [{ type: 'armoredcar' }], banUnits: ['armoredcar'] },
    },
    {
      id: 'intercept', title: '截断联络',
      desc: '第 2 轮我方回合结束前击毁前导车，否则南路会有火箭炮增援。', hint: '前两轮击毁前导车',
      check: { kind: 'avoidEvent', eventId: 'contact', progress: ['尚未通联', '已通联'] },
    },
  ],
  events: [
    {
      id: 'store-lost', when: { kind: 'unitDied', owner: 'A', type: 'depot' },
      do: [{ kind: 'log', text: '军械棚失守。' }],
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
      guard('mg', 'H20', 3, { patrolTo: 'J17' }), place('mortar', 'J21', 'siege-chaser'),
    ]),
    arrival('both', 5, '南北同时来袭。', [
      place('tank', 'D1', 'chaser'), place('rifleman', 'F3', 'chaser'),
      place('armoredcar', 'K4', 'chaser'), place('tank', 'L23', 'chaser'),
      place('mg', 'K21', 'chaser'), place('hussar', 'G19', 'chaser'),
    ]),
    {
      id: 'flank-warning', when: { kind: 'turn', at: 11 },
      do: [
        { kind: 'log', text: '接防队先遣班已到。下一轮敌军将从东西两侧包抄。' },
        { kind: 'spawn', owner: 'A', units: [place('rifleman', 'G12'), place('commando', 'H13')] },
      ],
    },
    arrival('flank', 7, '两队轻兵绕过军械棚，直扑城门。', [
      place('armoredcar', 'A11', 'siege-chaser'), place('rifleman', 'B10', 'chaser'),
      place('armoredcar', 'N13', 'siege-chaser'), place('mortar', 'M14', 'chaser'),
    ]),
    arrival('last', 9, '接防队还有两轮到达，南北主力又压了上来。', [
      place('tank', 'H4', 'chaser'), place('mg', 'F3', 'chaser'),
      place('armoredcar', 'M3', 'chaser'), place('tank', 'J20', 'chaser'),
      place('armoredcar', 'G19', 'chaser'), place('rifleman', 'I20', 'chaser'),
    ]),
    {
      id: 'breach', when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
      do: [{ kind: 'win', seat: 'B' }],
    },
  ],
};
