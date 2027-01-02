/** 6-2a　大峡谷隔断东西。打掉北坡变电箱可瘫痪峡谷防空，三星带电纯空投五轮突降。 */
import type { LevelDef } from '../core/level.ts';
import { AIRLIFT_OBJECTIVE } from '../core/level-objective.ts';
import { built, deadline, guard, place } from './level-tools.ts';

const northPass = { x0: 7, y0: 0, x1: 13, y1: 3 };
const canyonSamZone = { x0: 11, y0: 4, x1: 14, y1: 13 };

export const mainCh6Airlift: LevelDef = {
  id: 'level:main-ch6-airlift',
  version: 1,
  name: '空降窗口',
  brief: AIRLIFT_OBJECTIVE,
  expansions: { require: ['pack-contemporary', 'era-arms', 'air'] },
  map: {
    id: 'levelmap:main-ch6-airlift',
    name: '空降窗口',
    source: 'builtin',
    w: 20,
    h: 15,
    rows: [
      '..f..h..h.hh..f..h..',
      '.h..f..f..h..f..h...',
      '..f...h..f.h...f..h.',
      '.f..h..f..h.f...h...',
      '...f....^^^~..h..f..',
      'h....f..^~~^.......h',
      '..f.....^~~^....f...',
      '.....f..^~~^........',
      '..h.....^~~^....h...',
      'f.......^~~^..f....f',
      '..f..h..^~~^....h...',
      '....f...^~~^..f.....',
      '.h......^~~^.....f..',
      '...f..h.^~~^.h..f..h',
      'f..h....^^^^...h...f',
    ],
    citiesA: [],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra: 6, firstSide: 'A', fog: false, gold: { A: 0, B: 0 } },
  units: {
    power_box: {
      id: 'power_box',
      artId: 'industrialpark',
      name: '变电箱',
      short: '电',
      category: 'building',
      era: 6,
      cost: 0,
      summonedOnly: true,
      move: 0,
      atk: 0,
      armor: 6,
      maxHp: 56,
      range: 1,
      vision: 3,
    },
  },
  deploy: {
    A: [
      place('af_heavy_transport', 'E8'),
      place('cnt_specops', 'D8'),
      place('ct_sapper', 'E7'),
      place('cnt_specops', 'D10'),
      place('ct_sapper', 'E10'),
      place('af_heli', 'F6'),
      place('af_ew', 'F9'),
      place('af_attack_jet', 'C7'),
      place('cnt_sph', 'G7'),
    ],
    B: [
      built('power_box', 'K3'),
      guard('cnt_sam', 'M6', 1, { post: 'Q7' }),
      guard('cnt_sam', 'M10', 1, { post: 'Q7' }),
      built('ct_pillbox', 'O5'),
      guard('cnt_mechinf', 'P8', 2, { patrolTo: 'Q6', post: 'Q7', counterTo: 'O7' }),
      guard('cnt_atgm', 'L2', 2, { patrolTo: 'I2', post: 'K3', counterTo: 'J2' }),
      guard('cnt_uav', 'R11', 3, { patrolTo: 'O11' }),
    ],
  },
  onlyGoals: true,
  goals: [
    { kind: 'escort', seat: 'A', unitType: 'cnt_specops', group: 1, zone: { x0: 15, y0: 5, x1: 17, y1: 7 }, label: '中继站' },
    { kind: 'escort', seat: 'A', unitType: 'ct_sapper', group: 1, zone: { x0: 15, y0: 5, x1: 17, y1: 7 }, label: '中继站' },
    { kind: 'keepTarget', seat: 'A', unitType: 'cnt_specops', group: 2 },
    { kind: 'keepTarget', seat: 'A', unitType: 'ct_sapper', group: 3 },
  ],
  challenges: [
    {
      id: 'live-wire',
      title: '带电强插',
      desc: '不摧毁 K3 变电箱，顶着完整防空火力强行开辟空降走廊。',
      hint: '保留 K3 变电箱',
      check: { kind: 'avoidEvent', eventId: 'power-cut', progress: ['变电箱完好', '已拉闸'] },
    },
    {
      id: 'air-only',
      title: '封锁北道',
      desc: '我方特种部队与工程兵不得踏入北路隘口（H1–N4），必须纯靠运输机空投会合。',
      hint: '双兵种禁入 H1–N4',
      check: { kind: 'avoidEvent', eventId: 'north-pass', progress: ['未走北道', '踏入北道'] },
    },
    {
      ...deadline('swift-drop', '五轮突降', 5),
      desc: '撤走自行榴弹炮，5 轮内完成双兵种会合。',
      hint: '无自行火炮 · 5 轮内',
      modifier: { removePlayerUnits: [{ type: 'cnt_sph' }] },
    },
  ],
  events: [
    {
      id: 'power-cut',
      when: { kind: 'noUnits', owner: 'B', type: 'power_box' },
      do: [
        { kind: 'damage', zone: canyonSamZone, amount: 65, ignoreArmor: true, owner: 'B' },
        { kind: 'log', text: '北坡变电箱跳闸！峡谷东岸防空火控瞬间过载失灵。' },
      ],
    },
    {
      id: 'north-pass',
      when: {
        all: [
          { kind: 'challenge', id: 'air-only' },
          {
            any: [
              { kind: 'enter', owner: 'A', type: 'cnt_specops', zone: northPass },
              { kind: 'enter', owner: 'A', type: 'ct_sapper', zone: northPass },
            ],
          },
        ],
      },
      do: [{ kind: 'log', text: '地面渗透队踏入了北路隘口，放弃了纯空投方案。' }],
    },
  ],
};
