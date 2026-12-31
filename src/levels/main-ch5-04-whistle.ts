/** 5-4　南岸接敌、湖口抢渡、北岸决战。中路击毁督战车与两翼拆塔是独立的胜利路线。 */
import type { LevelDef } from '../core/level.ts';
import { WHISTLE_OBJECTIVE } from '../core/level-objective.ts';
import { at, built, guard, place } from './main-ch5-common.ts';

export const mainCh5Whistle: LevelDef = {
  id: 'level:main-ch5-ring',
  version: 2,
  name: '第二声汽笛',
  brief: WHISTLE_OBJECTIVE,
  map: {
    id: 'levelmap:main-ch5-ring',
    name: '第二声汽笛',
    source: 'builtin',
    w: 22, h: 42,
    rows: [
      'f^h^..^.......^^h...^^',
      '^f...h.^^.....f^.f...h',
      '^...hff.^f....^f...f..',
      '..f.........f....h....',
      'f.hh......hh.......h..',
      '.......fh...fh......f.',
      'hf....f......f....h.f.',
      '..f....~~.....~......^',
      '~~..f.~~~~...~^~~...~~',
      '~~.h.f~~~....~~~..h.~~',
      '.~^...~^~....~~~f.f.h.',
      '.f....~~~....~~~...f.^',
      '...h...~~....~~....h.^',
      '.f....^.~...~~.^...^f.',
      '..h...~.f.....f..h....',
      '^........h..f......f.^',
      '..f.....h......h.....^',
      '~...f............f...~',
      '~~...~....ff....~...~~',
      '~~~.=~~~~~..~~~~~=.~~~',
      '~~~~=~~~~~..~~~~~=~~~~',
      '..~~=~~~.h..h.~~~=~~..',
      '...h...h......h.......',
      '..f....f......f...h.f.',
      '...f.h..........h...h.',
      'h.......ff....f......^',
      '^^..f......h.....fh..h',
      '.h......h....f.....f..',
      '....f..............h..',
      'f....h....f....h.....f',
      '~.f....~~....~~...f..~',
      '~~~...~~~~..~~~~...~~~',
      '~~.....~~....~~.....~~',
      '..h.....f....h.....f..',
      '..f..h^.f.f....f.h....',
      '...f..h.^.h..h.^^...f.',
      '.....f.hh.........ff..',
      'f^.........f.......h..',
      'f.h...................',
      'h.^..........f..f..f..',
      '.f.hf....f........f.^h',
      '......f.....f........^',
    ],
    citiesA: [at('K39')],
    citiesB: [at('K3')],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 5, firstSide: 'A', fog: false, gold: { A: 500, B: 100 } },
  units: {
    marshal: {
      id: 'marshal', artId: 'tank', artScale: 1.22, name: '督战车', short: '督',
      category: 'combat', era: 5, cost: 0, summonedOnly: true,
      move: 3, atk: 56, armor: 16, maxHp: 228, range: 4, vision: 5,
      abilities: ['siege-master'],
    },
    command_tower: {
      id: 'command_tower', artId: 'fortress', name: '号令塔', short: '令',
      category: 'building', era: 5, cost: 0, summonedOnly: true,
      move: 0, atk: 28, armor: 10, maxHp: 100, range: 4, vision: 6, abilities: ['reaction-shot'],
    },
    ambulance: {
      id: 'ambulance', artId: 'foreman', name: '救护队', short: '救',
      category: 'combat', era: 5, cost: 0, summonedOnly: true,
      move: 0, atk: 0, armor: 0, maxHp: 16, range: 1, vision: 1,
    },
  },
  deploy: {
    A: [
      place('tank', 'E37'), place('tank', 'R37'), place('armoredcar', 'D37'), place('armoredcar', 'S37'),
      place('commando', 'F36'), place('commando', 'R36'),
      place('hmg', 'K36'), place('artillery', 'F35'), place('artillery', 'Q35'),
      place('tank', 'L36'), place('rifleman', 'K37'),
    ],
    B: [
      built('command_tower', 'E6'), built('command_tower', 'R6'),
      place('ambulance', 'E7'), place('ambulance', 'R7'),
      guard('marshal', 'K6', 2, { patrolTo: 'L10' }), place('armoredcar', 'L27', 'siege-chaser'), place('mg', 'L28', 'chaser'),
      guard('hmg', 'E11', 2, { patrolTo: 'E14' }), guard('hmg', 'R11', 2, { patrolTo: 'R14' }),
      guard('rifleman', 'G5', 2, { patrolTo: 'F9', post: 'E6', counterTo: 'E11' }),
      guard('rifleman', 'P5', 2, { patrolTo: 'R9', post: 'R6', counterTo: 'R11' }),
      place('rifleman', 'E30', 'chaser'), place('rifleman', 'R30', 'chaser'),
      guard('mg', 'E23', 2, { patrolTo: 'F26' }), guard('mg', 'R23', 2, { patrolTo: 'Q26' }),
      guard('mortar', 'J16', 3, { patrolTo: 'H17' }), guard('mortar', 'M16', 3, { patrolTo: 'O17' }),
    ],
  },
  onlyGoals: true,
  goals: [
    { kind: 'killTarget', seat: 'A', unitType: 'marshal', label: '督战车', group: 1 },
    { kind: 'killTarget', seat: 'A', unitType: 'command_tower', label: '号令塔', group: 2 },
  ],
  challenges: [
    {
      id: 'together', title: '一声不差',
      desc: '在我方同一回合摧毁双塔，保住督战车组。', hint: '同回合拆双塔，救车组',
      check: { kind: 'sameTurnEvents', first: 'first-tower', last: 'silence' },
    },
    {
      id: 'spare', title: '留出担架道',
      desc: '保住 E7、R7 的两支敌方救护队。', hint: '两支救护队存活',
      check: { kind: 'avoidEvent', eventId: 'lost-medics', progress: ['救护队在场', '救护队遇难'] },
    },
    {
      id: 'rush', title: '中路急进',
      desc: '督战车前移两格，中路增派一辆敌军坦克。', hint: '督战车前移，中路增兵',
      modifier: {
        shiftEnemyUnits: [{ type: 'marshal', dy: 2 }],
        extraEnemyUnits: [place('tank', 'L17', 'siege-chaser')],
      },
    },
  ],
  events: [
    {
      id: 'north-shore', when: { kind: 'enter', owner: 'A', zone: { x0: 0, y0: 0, x1: 21, y1: 18 } },
      do: [
        { kind: 'log', text: '湖口已经突破，北岸装甲车前来反扑。' },
        { kind: 'spawn', owner: 'B', units: [
          guard('armoredcar', 'G8', 3, { patrolTo: 'D16' }), guard('armoredcar', 'P8', 3, { patrolTo: 'S16' }),
        ] },
      ],
    },
    {
      id: 'first-tower', when: { kind: 'unitDied', owner: 'B', type: 'command_tower' },
      do: [{ kind: 'log', text: '一座塔哑了。' }],
    },
    {
      id: 'lost-medics', when: { kind: 'unitDied', owner: 'B', type: 'ambulance' },
      do: [{ kind: 'log', text: '塔下的担架落了地。' }],
    },
    {
      id: 'silence',
      when: { all: [
        { kind: 'noUnits', owner: 'B', type: 'command_tower' },
        { not: { kind: 'noUnits', owner: 'B', type: 'marshal' } },
      ] },
      do: [{ kind: 'log', text: '两座号令塔都已停机。督战车组放下了武器。' }],
    },
    {
      id: 'wreck', when: { kind: 'noUnits', owner: 'B', type: 'marshal' },
      do: [{ kind: 'log', text: '督战车已毁。在残骸里找到一卷录音。' }],
    },
    {
      id: 'home-lost', when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
      do: [{ kind: 'win', seat: 'B' }],
    },
  ],
};
