import type { LevelWhen } from '../core/level.ts';
import { besieger, marcher, musouDefense } from './musou-defense.ts';

const ANCHOR = 'musou_whale_anchor';
const WHALE = 'musou_whale';
const BEACONS: LevelWhen = { kind: 'noUnits', owner: 'B', type: ANCHOR };
const LATE = 'whale-late';
const WAKE = 'whale-wake';
const ESCORT = 'whale-escort';

export const musouWhale = musouDefense({
  key: 'whale', version: 1, name: '猎鲸',
  brief: '两船分猎南北锚舰，弩兵留守西岸。第 12 轮前击沉两艘锚舰，白鲸号进港时便会触雷，损失 100 点耐久。火船撞击会自毁，可先将它进化。',
  rows: [
    'ff....h...h..f.^^h.ffff',
    '...h...s~~~~~~~~~~~~s.h',
    '..h..~~~~~~~~~~~~~~~~~f',
    '....~~~~~~~~~~~~~~~~~~~',
    '.f.~~~~~s~~~~~~s~~~~~~~',
    '...~~~~hhf~~~shh~~~~~s~',
    '...s~~~~~~~~~~~~~~~~~~~',
    '....~~~~~~~~~~~~~~~~~~~',
    '....~~~~~~~~~~~~~~~~~~~',
    '....~~~~~~~~~~~~~~~~~~~',
    '...s~~~~~~~~~~~~~~~~~~~',
    '.f.~~~~sfh~~~hhs~~~~~~~',
    '...~~~~~s~~~~~~~~~~~~~~',
    '..h.~~~~~~~~~~~~~~~~~~~',
    '.....~~~~~~~~~~~~~~~~~h',
    'h..h..fs~~~~~~~~~~~~sf.',
    'fff.....h..fh..^^f..h..',
  ],
  city: { x: 2, y: 7, label: '望潮台' },
  defenders: '猎鲸队', openingGold: 235, clock: 'round',
  general: { expansions: { require: ['naval', 'pack-contemporary', 'era-arms'] } },
  units: {
    [ANCHOR]: {
      id: ANCHOR, name: '锚舰', short: '锚', artId: 'nv_monitor', category: 'combat', abilities: ['naval-surface'], era: 4,
      summonedOnly: true, cost: 125, move: 0, atk: 10, armor: 6, maxHp: 64, range: 2, vision: 5,
    },
    [WHALE]: {
      id: WHALE, name: '白鲸号', short: '鲸', artId: 'nv_battleship', category: 'combat', abilities: ['naval-surface'], era: 5,
      summonedOnly: true, cost: 320, move: 3, atk: 30, armor: 10, maxHp: 285, range: 5, vision: 7,
    },
  },
  target: { unitType: WHALE, label: '白鲸号' },
  deploy: {
    A: [{ type: 'nv_fireship', x: 5, y: 5 }, { type: 'nv_galley', x: 5, y: 11 }, { type: 'crossbow', x: 2, y: 9 }],
    B: [
      { type: ANCHOR, x: 13, y: 3 }, { type: ANCHOR, x: 13, y: 13 },
      marcher('boat', 9, 3), marcher('boat', 10, 13), besieger('militia', 2, 4), besieger('militia', 2, 13),
    ],
  },
  challenges: [
    {
      id: 'whale-pincer', title: '双锚尽断', hint: '限 9 轮',
      desc: '第 9 轮结束前，击沉两艘锚舰。比正常触雷条件早两轮。',
      check: { kind: 'avoidEvent', eventId: LATE, progress: ['仍有锚舰', '未能按时断锚'] },
    },
    {
      id: 'whale-split', title: '隐去尾迹', desc: '全程不能在中央航道 I7–O11 停留。可以穿过。',
      check: { kind: 'avoidEvent', eventId: WAKE, progress: ['未留尾迹', '已暴露'] },
    },
    {
      id: ESCORT, title: '贴身护航', hint: '旗舰带护卫',
      desc: '白鲸号进港时，南北各多一艘炮艇。炮艇会避开雷阵。',
    },
  ],
  extraEvents: [
    {
      id: LATE, when: { all: [
        { kind: 'challenge', id: 'whale-pincer' }, { kind: 'turn', clock: 'round', at: 10 }, { not: BEACONS },
      ] },
      do: [{ kind: 'log', text: '已错过双锚尽断。第 12 轮前仍可引爆水雷。' }],
    },
    {
      id: WAKE, when: { all: [
        { kind: 'challenge', id: 'whale-split' }, { kind: 'enter', owner: 'A', zone: { x0: 8, y0: 6, x1: 14, y1: 10 } },
      ] },
      do: [{ kind: 'log', text: '中央航道出现白色尾迹，隐去尾迹失星。' }],
    },
  ],
  waves: [
    {
      at: 3, text: '第二波。两艘战船封锁岬角，矛兵沿海岸逼近。',
      units: [marcher('tower_ship', 12, 2), marcher('tower_ship', 12, 14), besieger('spearman', 4, 1), besieger('spearman', 4, 15)],
    },
    {
      at: 5, text: '第三波。桨帆船掩护岸上弓弩手。',
      units: [marcher('nv_galley', 16, 4), marcher('nv_galley', 16, 12), besieger('archer', 3, 1), besieger('crossbow', 3, 15)],
    },
    {
      at: 7, text: '第四波。中路两舰直取望潮台。',
      units: [besieger('gunboat', 13, 7), besieger('gunboat', 13, 9), marcher('nv_galley', 17, 3), marcher('nv_galley', 17, 13)],
    },
    {
      at: 10, text: '第五波。陆上最后一支援军，海上楼船开道。',
      units: [marcher('tower_ship', 18, 8), besieger('knight', 6, 1), besieger('knight', 6, 15),
        marcher('boat', 15, 6), marcher('boat', 15, 10)],
    },
    {
      at: 12, text: '第六波。白鲸号驶进东港。击沉旗舰即可。',
      units: [besieger(WHALE, 19, 8), ...[2, 4, 12, 14].map(y => marcher('boat', 21, y))],
      effects: [
        {
          kind: 'branch', when: BEACONS,
          then: [
            { kind: 'damage', owner: 'B', zone: { x0: 17, x1: 21, y0: 6, y1: 10 }, ignoreArmor: true, amount: 100 },
            { kind: 'card', title: '双锚沉没', text: '雷阵引爆，白鲸号损失 100 点耐久。', highlight: { kind: 'unitType', owner: 'B', type: WHALE } },
          ],
          else: [{ kind: 'card', title: '白鲸现身', text: '锚舰护住了旗舰。', highlight: { kind: 'unitType', owner: 'B', type: WHALE } }],
        },
        {
          kind: 'branch', when: { kind: 'challenge', id: ESCORT },
          then: [{ kind: 'spawn', owner: 'B', units: [marcher('gunboat', 18, 5), marcher('gunboat', 18, 11)] }],
        },
      ],
    },
  ],
});
