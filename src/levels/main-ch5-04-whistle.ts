/** 5-4　中轴击毁督战车和两翼拆塔分别成组。救人线记录第一座塔和最后一座塔倒下的回合。 */
import type { LevelDef } from '../core/level.ts';
import { at, built, place } from './main-ch5-common.ts';

export const mainCh5Whistle: LevelDef = {
  id: 'level:main-ch5-ring',
  version: 1,
  name: '第二声汽笛',
  brief: '击毁中路的督战车，或打掉东西两座号令塔。两种都能取胜。两翼火箭炮先压制近处的重机枪，等中路敌军进入射程。',
  map: {
    id: 'levelmap:main-ch5-ring',
    name: '第二声汽笛',
    source: 'builtin',
    w: 22, h: 22,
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
      '..f..h^.f.f....f.h....',
      '...f..h.^.h..h.^^...f.',
      '.....f.hh.........ff..',
      'f^.........f.......h..',
      'f.h...................',
      'h.^..........f..f..f..',
      '.f.hf....f........f.^h',
      '......f.....f........^',
    ],
    citiesA: [at('K19')],
    citiesB: [at('K3')],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 5, firstSide: 'A', fog: false, gold: { A: 500, B: 100 } },
  units: {
    marshal: {
      id: 'marshal', artId: 'tank', artScale: 1.22, name: '督战车', short: '督',
      category: 'combat', era: 5, cost: 0, summonedOnly: true,
      move: 3, atk: 56, armor: 16, maxHp: 228, range: 4, vision: 5,
      abilities: ['siege-master'], aiProfile: 'core:siege-chaser', aiAutonomy: 1,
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
      place('tank', 'E17'), place('tank', 'R17'), place('armoredcar', 'D17'), place('armoredcar', 'S17'),
      place('commando', 'F16'), place('commando', 'R16'),
      place('hmg', 'K16'), place('artillery', 'F12'), place('artillery', 'Q12'),
      place('tank', 'L16'), place('rifleman', 'K17'),
    ],
    B: [
      built('command_tower', 'E6'), built('command_tower', 'R6'),
      place('ambulance', 'E7'), place('ambulance', 'R7'),
      place('marshal', 'K6'), place('armoredcar', 'L8', 'siege-chaser'), place('mg', 'L7', 'chaser'),
      place('hmg', 'E10', 'sentry'), place('hmg', 'R10', 'sentry'),
      place('rifleman', 'G5', 'sentry'), place('rifleman', 'P5', 'sentry'),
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
      desc: '让督战车组活下来。在同一个我方回合摧毁 E6、R6 两座号令塔，阻断第二声汽笛。', hint: '同回合拆塔',
      check: { kind: 'sameTurnEvents', first: 'first-tower', last: 'silence' },
    },
    {
      id: 'spare', title: '留出担架道',
      desc: '保住 E7、R7 的两支敌方救护队。塔边不要用有溅射的火箭炮。', hint: '勿伤及两支救护队',
      check: { kind: 'avoidEvent', eventId: 'lost-medics', progress: ['救护队在场', '救护队遇难'] },
    },
    {
      id: 'rush', title: '中路急进',
      desc: '督战车前移两格，中路多一辆敌方坦克。必须有人接住正面。', hint: '督战车提前，坦克开道',
      modifier: {
        shiftEnemyUnits: [{ type: 'marshal', dy: 2 }],
        extraEnemyUnits: [place('tank', 'L9', 'siege-chaser')],
      },
    },
  ],
  events: [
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
