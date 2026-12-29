/** 5-1　两辆架线车离各自的火箭炮恰好七格。困难保留西侧南北转场的走廊。 */
import type { LevelDef } from '../core/level.ts';
import { deadline, place } from './main-ch5-common.ts';

export const mainCh5Seventh: LevelDef = {
  id: 'level:main-ch5-valley',
  version: 1,
  name: '第七格',
  brief: '击毁南北两辆架线车。装甲车在前面找目标，火箭炮留在后面打。谷口的守军不用清光。',
  map: {
    id: 'levelmap:main-ch5-valley',
    name: '第七格',
    source: 'builtin',
    w: 20, h: 13,
    rows: [
      '.^.fhfh^f...h.h^^...',
      'hhhhf..hh.fh..hhh..^',
      '..h......h..f.f..hff',
      'f.........vv....ff.h',
      'ff.......h..fffff.f.',
      '^ff.f.....h^h^^^^...',
      '^^f^....h^^^^^^^^^f.',
      '^...f.......h^^^h...',
      '.f.......h...ffff.h.',
      'f.........vv...f...h',
      '...h.....hf......f..',
      'fhf.hf.h...f.hh.h.ff',
      '.f.h....fff..^h..h..',
    ],
    citiesA: [],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 5, firstSide: 'A', fog: true, gold: { A: 0, B: 0 } },
  units: {
    line_truck: {
      id: 'line_truck', artId: 'armoredcar', name: '架线车', short: '线',
      category: 'combat', era: 5, cost: 0, summonedOnly: true,
      move: 0, atk: 0, armor: 6, maxHp: 72, range: 1, vision: 3,
    },
  },
  deploy: {
    A: [
      place('armoredcar', 'D4'), place('armoredcar', 'D10'),
      place('artillery', 'G4'), place('artillery', 'G10'),
      place('tank', 'F7'), place('rifleman', 'F3'), place('rifleman', 'F11'),
    ],
    B: [
      place('line_truck', 'N4'), place('line_truck', 'N10'),
      place('mg', 'L3', 'sentry'), place('rifleman', 'L11', 'sentry'),
      place('halberdier', 'K5', 'chaser'), place('halberdier', 'K9', 'chaser'),
      place('armoredcar', 'R11', 'chaser'),
    ],
  },
  goals: [{ kind: 'killTarget', seat: 'A', unitType: 'line_truck', label: '架线车' }],
  onlyGoals: true,
  challenges: [
    {
      id: 'reserve', title: '南炮回厂',
      desc: '南谷的火箭炮被调走。仅剩的北炮可以从山脊西边转场。', hint: '只剩北炮',
      modifier: { removePlayerUnits: [{ type: 'artillery' }] },
    },
    {
      id: 'stay-west', title: '不留车辙',
      desc: '我方单位移动后不得停在 J 列及以东。最远可停在 I 列。', hint: '最远停在 I 列',
      check: { kind: 'avoidEvent', eventId: 'over-line', progress: ['未越过 I 列', '已越线'] },
    },
    deadline('reel', '收线之前', 6),
  ],
  events: [
    {
      id: 'over-line',
      when: { all: [
        { kind: 'challenge', id: 'stay-west' },
        { kind: 'enter', owner: 'A', zone: { x0: 9, y0: 0, x1: 19, y1: 12 } },
      ] },
      do: [{ kind: 'log', text: '有部队越过 I 列，留下了车辙。仍可完成其余目标。' }],
    },
    {
      id: 'silence', when: { kind: 'noUnits', owner: 'B', type: 'line_truck' },
      do: [{ kind: 'log', text: '两辆架线车都熄火了。沿着断线找到了河边的渡口。' }],
    },
  ],
};
