/** 5-3　中路长桥适合压城，南北两条厂道先拿军费。两侧厂房相隔九格，单次溅射不可兼得。 */
import { eraDef } from '../core/config.ts';
import type { LevelDef } from '../core/level.ts';
import { at, built, place } from './main-ch5-common.ts';

const startEra = 5;

export const mainCh5Works: LevelDef = {
  id: 'level:main-ch5-works',
  version: 1,
  name: '停产令',
  brief: '攻破东城。双方都不能补造火箭炮。北、南两座配电房各有 180 金，拆掉就能拿来补兵。',
  map: {
    id: 'levelmap:main-ch5-works',
    name: '停产令',
    source: 'builtin',
    w: 24, h: 16,
    rows: [
      'fff..^^h.f.f..^...h...f.',
      '..h..^....h^^fhh..f....f',
      'f.....ff..h....h.ff...hh',
      '.hf..f.................^',
      '.f..f..hh...........~~f^',
      '~......~.~~h..f.f....f~~',
      '~~.....~~~~~~~.~~.....~.',
      '~......==========.......',
      '~......~~~~~~~~~~.......',
      '.~f....~~.~~f~~~.....~f~',
      '....ff.^..~.~.h.....f...',
      'h.....^.h...~h...h....^f',
      '.hf...h..f........h....^',
      '...f.h..f......f.^..ff..',
      '^f....f..^^.....f^^h..h.',
      '^^....f...^........f..f.',
    ],
    citiesA: [at('D8')],
    citiesB: [at('T8')],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra, firstSide: 'A', fog: false, gold: { A: 530, B: 120 } },
  banUnits: ['artillery'],
  units: {
    switch_room: {
      id: 'switch_room', artId: 'industrialpark', name: '配电房', short: '电',
      category: 'building', era: 5, cost: 0, summonedOnly: true,
      move: 0, atk: 0, armor: 6, maxHp: 64, range: 1, vision: 3,
    },
  },
  deploy: {
    A: [
      place('tank', 'G8'), place('artillery', 'F9'), place('armoredcar', 'G4'),
      place('commando', 'G5'), place('commando', 'H13'),
      place('rifleman', 'F8'), place('hmg', 'F13'), place('agribusiness', 'D10'),
    ],
    B: [
      built('switch_room', 'Q4'), built('switch_room', 'Q13'),
      place('mg', 'O4', 'sentry'), place('rifleman', 'O13', 'sentry'),
      place('tank', 'Q8', 'chaser'), place('mg', 'S9', 'sentry'),
      place('artillery', 'V8', 'sentry'), place('halberdier', 'S5', 'chaser'),
    ],
  },
  goals: [{ kind: 'takeCity', seat: 'A', target: 'B', which: 'all', label: '东城' }],
  challenges: [
    {
      id: 'no-tank', title: '坦克封存',
      desc: '开局坦克被封存，我方也不能造坦克。敌军的装甲线照常运转。', hint: '我方无坦克',
      modifier: { removePlayerUnits: [{ type: 'tank' }], banUnits: ['tank'] },
    },
    {
      id: 'cut-power', title: '拉闸再攻',
      desc: '东城首次受损前，先摧毁 Q4 和 Q13 两座配电房。', hint: '两房断电前别伤城',
      check: { kind: 'avoidEvent', eventId: 'live-wall', progress: ['顺序正常', '城墙先受损'] },
    },
    {
      id: 'vanguard', title: '突击队领功',
      desc: '突击队至少取得一次击杀，按兵种统计的击杀数位列我方第一，允许并列。', hint: '突击队击杀居首',
      check: { kind: 'topKillerType', type: 'commando' },
    },
  ],
  events: [
    {
      id: 'salvage', repeat: true, when: { kind: 'unitDied', owner: 'B', type: 'switch_room' },
      do: [
        { kind: 'gold', seat: 'A', amount: 180 },
        { kind: 'log', text: '取回配电房的军费，获得 180 金。' },
      ],
    },
    {
      id: 'live-wall',
      when: { all: [
        { kind: 'challenge', id: 'cut-power' },
        { kind: 'cityHp', seat: 'B', op: '<', value: eraDef(startEra).cityMaxHp },
        { not: { kind: 'noUnits', owner: 'B', type: 'switch_room' } },
      ] },
      do: [{ kind: 'log', text: '城墙已经受损，还有配电房在运转。' }],
    },
    {
      id: 'unplugged', when: { kind: 'noUnits', owner: 'B', type: 'switch_room' },
      do: [{ kind: 'log', text: '两座配电房已停机，现在可以集中攻城。' }],
    },
  ],
};
