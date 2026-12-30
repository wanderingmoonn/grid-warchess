import { NAVAL } from '../core/naval-packs.ts';
import { besieger, marcher, musouDefense, recruitWave } from './musou-defense.ts';

const LAMP = 'musou_lantern';
const BELL = 'lantern-bell';
const PATROL = 'lantern-patrol';
const PURSUIT = 'lantern-pursuit';

const shipArt: Record<string, string> = {
  nv_galley: 'anc_trireme', nv_sailing_frigate: 'gp_shipofline', nv_frigate: 'mod_destroyer',
  nv_cruiser: 'ironclad', nv_light_cruiser: 'mod_destroyer', nv_lcs: 'cnt_destroyer',
  nv_heavy_cruiser: 'ironclad', nv_aegis: 'cnt_destroyer', nv_dromon: 'med_cog',
};

export const musouLantern = musouDefense({
  key: 'lantern', version: 1, name: '灯船靠岸',
  brief: '灯船要在末波后停进东港。南线近，北汊的钟能叫停巡船。西岸的城也要守。灯船不能进化或复活。',
  rows: [
    'f....h...f.^hhh....ff.',
    '.h..ff.h..ff^.....f.h.',
    'ff..f...~~~~~~s...hhh.',
    '...h...~~~~~~~~~~s....',
    '..f..s~~~.h.hf~~~~~s.f',
    '.ff..~~~.^^.^^..~~~~~.',
    '..hh.~~.f.h..ff...~~~~',
    '...f.~~.fh.h......~~~~',
    '.f...~~~..~~~~~~~~~~~~',
    '.....~~~~~~~~~~~~~~~~~',
    '.f...~~~~~~....s~~~~~s',
    '....~~~s...fh.h..f.s..',
    '....~~...hh...ff.h....',
    '.h.....f..f....h...ff.',
    'ff..hf..h...h....f..hf',
    '.....ff...f....hh.....',
  ],
  city: { x: 2, y: 11, label: '旧渡城' },
  defenders: '灯船', openingGold: 140,
  general: { expansions: { require: ['naval', 'pack-contemporary'] } },
  escort: { unitType: LAMP, label: '灯船', zone: { x0: 19, x1: 21, y0: 6, y1: 8 } },
  units: {
    ...Object.fromEntries(NAVAL.units!.filter(u => Object.hasOwn(shipArt, u.id)).map(u => [u.id, { ...u, artId: shipArt[u.id] }])),
    [LAMP]: {
      id: LAMP, name: '灯船', short: '灯', artId: 'ferry', category: 'combat', abilities: ['naval-surface'],
      summonedOnly: true, era: 1, cost: 60, move: 2, atk: 0, armor: 4, maxHp: 82, range: 0, vision: 5,
    },
  },
  deploy: {
    A: [
      { type: 'nv_galley', x: 6, y: 9 }, { type: 'spearman', x: 4, y: 10 },
      { type: 'archer', x: 3, y: 12 }, { type: LAMP, x: 5, y: 10 },
    ],
    B: [
      besieger('militia', 2, 6), besieger('militia', 7, 13), marcher('archer', 9, 14),
      marcher('boat', 10, 9), marcher('boat', 7, 4),
    ],
  },
  challenges: [
    {
      id: 'lantern-ring', title: '先闻其声', hint: '限 8 轮敲钟',
      desc: '第 8 轮结束前，任一己方船只停进北汊钟区，遣散东港巡船。',
      check: { kind: 'avoidEvent', eventId: PATROL, progress: ['巡船未出', '巡船已出'] },
    },
    {
      id: 'lantern-time', title: '赶上潮头', desc: '最迟在第 16 轮获胜。灯船要在末波来袭后仍停在东港。',
      check: { kind: 'maxRounds', max: 16 },
    },
    {
      id: PURSUIT, title: '尾随而至', desc: '第 6 轮，一艘德罗蒙战舰从北汊追来。敲钟无法阻止它。', hint: '追兵 +1',
    },
  ],
  extraEvents: [
    {
      id: BELL,
      when: { all: [
        { kind: 'enter', owner: 'A', zone: { x0: 9, y0: 2, x1: 11, y1: 3 } },
        { kind: 'turn', op: '<', clock: 'round', at: 9 },
      ] },
      do: [{ kind: 'log', text: '钟声传到东港，两艘巡船收帆了。' }],
    },
    {
      id: PATROL, when: { all: [{ kind: 'turn', clock: 'round', at: 9 }, { not: { kind: 'fired', id: BELL } }] },
      do: [
        { kind: 'spawn', owner: 'B', units: [marcher('boat', 18, 4), marcher('tower_ship', 20, 10)] },
        { kind: 'log', text: '北汊无钟声，东港两艘巡船出航。' },
      ],
    },
  ],
  clock: 'round',
  waves: [
    {
      at: 3, text: '第二波。水寨放船，骑兵沿南岸迂回。',
      units: [marcher('boat', 16, 8), marcher('boat', 15, 3), besieger('scout', 10, 14), marcher('archer', 12, 13)],
    },
    {
      at: 6, text: '第三波。楼船封住直道，长枪兵向城门靠拢。',
      units: [
        marcher('tower_ship', 16, 10), marcher('boat', 17, 9), besieger('spearman', 3, 3),
        marcher('longbow', 2, 1), besieger('knight', 12, 14),
      ],
      effects: [{
        kind: 'branch', when: { kind: 'challenge', id: PURSUIT },
        then: [
          { kind: 'spawn', owner: 'B', units: [marcher('nv_dromon', 6, 5)] },
          { kind: 'card', title: '尾随而至', text: '追兵从北汊抄了后路。', highlight: { kind: 'unitType', owner: 'B', type: 'nv_dromon' } },
        ],
      }],
    },
    {
      at: 9, text: '第四波。东港出现炮艇，南岸骑兵再度进攻。',
      units: [
        marcher('gunboat', 20, 5), marcher('boat', 21, 9), besieger('knight', 11, 15),
        besieger('spearman', 10, 13), marcher('musketeer', 12, 12),
      ],
    },
    {
      at: 12, text: '第五波。水军分两路向城与灯船逼近。',
      units: [
        marcher('nv_sailing_frigate', 17, 4), marcher('boat', 6, 6),
        besieger('knight', 3, 2), marcher('musketeer', 1, 2), besieger('halberdier', 10, 14),
      ],
    },
    recruitWave(14, '第六波。守过这一轮，灯船在东港即可取胜，无需清场。', [
      [1, 6], [2, 6], [3, 6], [1, 5], [6, 13], [7, 13], [6, 14], [7, 14],
    ]),
  ],
});
