/** 6-2b　守城七轮或主动反推端掉两座引导所。三星禁守、产能过热、战略轰炸机扑城且城墙满血。 */
import { eraDef } from '../core/config.ts';
import type { LevelDef } from '../core/level.ts';
import { JAMMING_OBJECTIVE, JAMMING_ROUNDS } from '../core/level-objective.ts';
import { at, built, guard, place } from './level-tools.ts';

const startEra = 6;

export const mainCh6Jamming: LevelDef = {
  id: 'level:main-ch6-jamming',
  version: 1,
  name: '静默走廊',
  brief: JAMMING_OBJECTIVE,
  expansions: { require: ['pack-contemporary', 'era-arms', 'air'] },
  map: {
    id: 'levelmap:main-ch6-jamming',
    name: '静默走廊',
    source: 'builtin',
    w: 19,
    h: 20,
    rows: [
      'f..h....h.h....h..f',
      '..f..h.......h..f..',
      '.h......f.f......h.',
      '....h.........h....',
      '..f...h.....h...f..',
      'h....f.......f....h',
      '...h....f.f....h...',
      '..f..h.......h..f..',
      '....f....h....f....',
      '.h....f.....f....h.',
      '..f..h.......h..f..',
      '....f....h....f....',
      '~~~=~~~~~===~~~~=~~',
      '....f....h....f....',
      '..h.............h..',
      '.f...............f.',
      '..h.............h..',
      '.f...............f.',
      '..h.............h..',
      'f....h.......h....f',
    ],
    citiesA: [at('I17')],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
  setup: { startEra, firstSide: 'A', fog: false, gold: { A: 640, B: 0 } },
  units: {
    spotter_post: {
      id: 'spotter_post',
      artId: 'cnt_hq',
      name: '引导所',
      short: '导',
      category: 'building',
      era: 6,
      cost: 0,
      summonedOnly: true,
      move: 0,
      atk: 0,
      armor: 10,
      maxHp: 90,
      range: 1,
      vision: 7,
      abilities: ['aura-command'],
    },
  },
  deploy: {
    A: [
      place('cnt_mbt', 'H14'),
      place('cnt_atgm', 'K14'),
      place('cnt_sam', 'I15'),
      place('af_jet', 'F16'),
      place('af_ew', 'M16'),
      place('cnt_sph', 'G16'),
      built('cnt_bunker', 'J12'),
    ],
    B: [
      built('spotter_post', 'D3'),
      built('spotter_post', 'P3'),
      place('cnt_mbt', 'J4', 'siege-chaser'),
      place('cnt_mechinf', 'D6', 'chaser'),
      place('cnt_mechinf', 'P6', 'chaser'),
      place('af_attack_jet', 'J2', 'chaser'),
      place('cnt_uav', 'M5', 'chaser'),
      guard('cnt_atgm', 'E4', 2, { post: 'D3', counterTo: 'D5' }),
      guard('cnt_sam', 'O4', 2, { post: 'P3', counterTo: 'P5' }),
    ],
  },
  onlyGoals: true,
  goals: [
    { kind: 'survive', seat: 'A', untilTurn: 2 * JAMMING_ROUNDS - 1, group: 1 },
    { kind: 'killTarget', seat: 'A', unitType: 'spotter_post', label: '引导所', group: 2 },
  ],
  challenges: [
    {
      id: 'counter-strike',
      title: '以攻代守',
      desc: '守满轮数不再判胜，必须主动出击摧毁 D3、P3 两座引导所终结攻势。',
      hint: '不能靠守赢 · 拆双引导所',
      modifier: { forbidSurvive: true },
      check: { kind: 'requireEvents', ids: ['both-spotters-down'] },
    },
    {
      id: 'overheat',
      title: '产能过热',
      desc: '连续生产同型兵种将触发产能过热（造价倍率 +1.5，每轮冷却 -0.5）。',
      hint: '同兵连造涨价',
      modifier: { productionOverheat: true },
    },
    {
      id: 'untouched-wall',
      title: '城墙无损',
      desc: '敌军额外出动一架战略轰炸机扑城，且我方主城全程保持满血。',
      hint: '敌增战略轰炸机 · 城墙满血',
      modifier: { extraEnemyUnits: [place('af_strategic', 'J1', 'siege-chaser')] },
      check: { kind: 'avoidEvent', eventId: 'city-scratched', progress: ['城墙满血', '城墙受损'] },
    },
  ],
  events: [
    {
      id: 'spotter-bounty',
      repeat: true,
      when: { kind: 'unitDied', owner: 'B', type: 'spotter_post' },
      do: [
        { kind: 'gold', seat: 'A', amount: 180 },
        { kind: 'log', text: '一座敌军引导所被摧毁，缴获军费 +180 金。' },
      ],
    },
    {
      id: 'both-spotters-down',
      when: { kind: 'noUnits', owner: 'B', type: 'spotter_post' },
      do: [{ kind: 'log', text: '两座炮兵引导所全部哑火，敌军攻势失去引导而瓦解！' }],
    },
    {
      id: 'wave-r3',
      when: { kind: 'turn', at: 5 },
      do: [
        {
          kind: 'branch',
          when: { not: { kind: 'noUnits', owner: 'B', type: 'spotter_post' } },
          then: [
            { kind: 'log', text: '引导所呼唤的增援梯队正沿公路压上！' },
            {
              kind: 'spawn',
              owner: 'B',
              units: [
                place('cnt_mechinf', 'E2', 'chaser'),
                place('af_heli', 'O2', 'chaser'),
              ],
            },
          ],
          else: [{ kind: 'log', text: '敌军无线电静默，第三轮增援未能接通。' }],
        },
      ],
    },
    {
      id: 'wave-r5',
      when: { kind: 'turn', at: 9 },
      do: [
        {
          kind: 'branch',
          when: { not: { kind: 'noUnits', owner: 'B', type: 'spotter_post' } },
          then: [
            { kind: 'log', text: '敌军第二波重装甲按引导坐标压入战场！' },
            {
              kind: 'spawn',
              owner: 'B',
              units: [
                place('cnt_mbt', 'J2', 'siege-chaser'),
                place('cnt_uav', 'G2', 'chaser'),
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'city-scratched',
      when: {
        all: [
          { kind: 'challenge', id: 'untouched-wall' },
          { kind: 'cityHp', seat: 'A', op: '<', value: eraDef(startEra).cityMaxHp },
        ],
      },
      do: [{ kind: 'log', text: '主城外墙遭到命中，城墙无损挑战已失效。' }],
    },
    {
      id: 'home-lost',
      when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
      do: [{ kind: 'win', seat: 'B' }],
    },
  ],
};
