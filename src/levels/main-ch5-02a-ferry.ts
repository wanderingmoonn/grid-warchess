/** 5-2a　接线房内必须同时留人。两类乘员各有替补，保护目标在货舱中也算存活。 */
import type { LevelDef } from '../core/level.ts';
import { built, deadline, place } from './main-ch5-common.ts';

const southBridge = { x0: 8, y0: 11, x1: 11, y1: 11 };

export const mainCh5Ferry: LevelDef = {
  id: 'level:main-ch5-cross',
  version: 1,
  name: '末班渡船',
  brief: '把工程师和突击队送进对岸接线房。可乘船抄近路，水没涨时也能走南桥。',
  map: {
    id: 'levelmap:main-ch5-cross',
    name: '末班渡船',
    source: 'builtin',
    w: 18, h: 18,
    rows: [
      'ff~~~~.f.f^^h..f^^',
      '..~~~~f.h..h.f.f^h',
      '..~~~~~..fh..ff...',
      'ff.~~~~..ff......f',
      'f...~~~~...h.h..h.',
      '.hh~~~~~.......hf.',
      '......~~~......f.f',
      'h.f...~~~~......^.',
      'f.f....~~~~...h^.f',
      '...f...~~~..hh...h',
      '^^......~~~~.....^',
      'h..f....====....h.',
      '.ff......~~~~.hh..',
      '.f....f..~~~~.h.f.',
      '...hh..f..~~~~...f',
      '^..h.....f~~~~....',
      'h^h..f.....~~~~.f.',
      '.....f...^f~~~~fh.',
    ],
    citiesA: [],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 5, firstSide: 'A', fog: false, gold: { A: 0, B: 0 } },
  units: {
    pilot_light: {
      id: 'pilot_light', artId: 'tower', name: '引航灯', short: '灯',
      category: 'building', era: 5, cost: 0, summonedOnly: true,
      move: 0, atk: 16, armor: 5, maxHp: 52, range: 4, vision: 5, abilities: ['reaction-shot'],
    },
  },
  deploy: {
    A: [
      place('foreman', 'F8'), place('commando', 'G9'), place('ferry', 'G8'),
      place('foreman', 'F11'), place('commando', 'E12'), place('ferry', 'H10'),
      place('tank', 'F12'), place('artillery', 'F7'), place('armoredcar', 'G12'),
    ],
    B: [
      built('pilot_light', 'N8'), place('mg', 'L6', 'sentry'), place('musketeer', 'M7', 'sentry'),
      place('halberdier', 'N12', 'chaser'), place('rifleman', 'P11', 'sentry'),
      place('gunboat', 'N16', 'kiter'),
    ],
  },
  onlyGoals: true,
  goals: [
    { kind: 'escort', seat: 'A', unitType: 'commando', group: 1, zone: { x0: 10, y0: 5, x1: 12, y1: 6 } },
    { kind: 'escort', seat: 'A', unitType: 'foreman', group: 1, zone: { x0: 10, y0: 5, x1: 12, y1: 6 } },
    { kind: 'keepTarget', seat: 'A', unitType: 'foreman', group: 2 },
    { kind: 'keepTarget', seat: 'A', unitType: 'commando', group: 3 },
  ],
  challenges: [
    {
      id: 'flood', title: '桥下涨水',
      desc: '开局南桥被冲走，不能搭新桥。靠渡船过河，渡船全失便会退水，退水会丢这颗星。',
      hint: '南桥断，靠渡船过河',
      modifier: { banUnits: ['bridge', 'bridge2', 'bridge3'] },
      check: { kind: 'avoidEvent', eventId: 'low-tide', progress: ['未等退水', '已等退水'] },
    },
    {
      id: 'lamp', title: '留盏归灯',
      desc: '保住对岸 N8 的敌方引航灯。它仍会开火，当心火箭炮溅射。', hint: '保留 N8 引航灯',
      check: { kind: 'avoidEvent', eventId: 'lamp-out', progress: ['灯亮', '灯灭'] },
    },
    {
      ...deadline('last-trip', '只走一班', 4),
      desc: '调走南边的渡船。最迟在第 4 轮我方回合内完成会合。',
      hint: '仅一船 · 第 4 轮内',
      modifier: { removePlayerUnits: [{ type: 'ferry' }] },
    },
  ],
  events: [
    {
      id: 'flooded', when: { kind: 'challenge', id: 'flood' },
      // 用涨水事件冲掉桥面，随即回到本体河水。深水常驻需要海军包。
      do: [
        { kind: 'terrain', zone: southBridge, to: 'deep' },
        { kind: 'terrain', zone: southBridge, to: 'water' },
        { kind: 'log', text: '水位漫过桥墩，南桥已断。' },
      ],
    },
    {
      id: 'low-tide',
      when: { all: [{ kind: 'challenge', id: 'flood' }, { kind: 'noUnits', owner: 'A', type: 'ferry' }] },
      do: [
        { kind: 'terrain', zone: southBridge, to: 'shallow' },
        { kind: 'card', title: '水退了', text: '南桥的桥墩露出来了。沿第 12 行的浅流过河，仍可完成其余目标。' },
      ],
    },
    {
      id: 'lamp-out', when: { kind: 'noUnits', owner: 'B', type: 'pilot_light' },
      do: [{ kind: 'log', text: '引航灯熄灭了。' }],
    },
  ],
};
