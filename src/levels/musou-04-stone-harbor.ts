import { NAVAL } from '../core/naval-packs.ts';
import { besieger, marcher, musouDefense, recruitWave } from './musou-defense.ts';

const HARBOR = 'harbor-blockade';
const BREACH = 'musou-harbor-breached';
const PINCER = 'harbor-pincer';

// 只在石门港复用现有船模，兵种和数值取自海军包。三个终点分别用不同轮廓。
const shipArt: Record<string, string> = {
  nv_dromon: 'med_cog',
  nv_galleon: 'gp_shipofline',
  nv_turtle_ship: 'tower_ship',
  nv_battlecruiser: 'mod_destroyer',
  nv_monitor: 'ironclad',
  nv_large_cruiser: 'cnt_destroyer',
  nv_aviation_battleship: 'ironclad',
  nv_battleship: 'mod_destroyer',
  nv_galley: 'anc_trireme',
  nv_sailing_frigate: 'gp_shipofline',
};

export const musouStoneHarbor = musouDefense({
  key: 'stone-harbor',
  version: 3,
  name: '潮破石门',
  brief: '民兵守西路，德罗蒙战舰守海口。龟船贴身拦截，盖伦帆船远射，也可以先让民兵转长枪兵或长弓手。第三波大潮冲开石门，敌舰能从东海直入内港。',
  rows: [
    '..f.hff..s~~~~~DDD',
    '.hh..f..ss~~~~~DDD',
    '...h...fs~~~~~~DDD',
    '.ff......s~~~~~DDD',
    '..f..h..ss~~~h~DDD',
    '....hh...s~~~^~DDD',
    '.hh...P..~~~~^~DDD',
    '.........~~~~^~DDD',
    '.........~~~~^~DDD',
    '...f..h..~~~~^~DDD',
    '..hff...ss~~~^~DDD',
    '..hf.....s~~~h~DDD',
    '......h.fs~~~~~DDD',
    '.f...hh..s~~~~~DDD',
    'fff...f...s~~~~DDD',
    '......ff.ss~~~~DDD',
  ],
  city: { x: 7, y: 7, label: '石门港' },
  defenders: '海陆守军',
  openingGold: 113,
  units: Object.fromEntries(
    NAVAL.units!.filter((u) => Object.hasOwn(shipArt, u.id)).map((u) => [u.id, { ...u, artId: shipArt[u.id] }]),
  ),
  general: {
    expansions: { require: ['naval', 'pack-contemporary'] },
    // 本关没有配套舰载机。让航空战列舰能与战列巡洋舰在同一波投入战斗。
    costTable: { 'nv_galleon>nv_aviation_battleship': 390 },
  },
  challenges: [
    {
      id: HARBOR, title: '封锁内港', desc: '全程不让敌舰驶入紧贴城东的两格水面。守舰可以占住其中一格。',
      check: { kind: 'avoidEvent', eventId: BREACH, progress: ['守住港内两格', '已越线'] },
    },
    {
      id: 'harbor-fast', title: '赶在落潮前', desc: '挡住西岸最后一波，最迟在第 47 回合全歼来敌。',
      check: { kind: 'maxRounds', max: 47 },
    },
    {
      id: PINCER, title: '两翼夹击', hint: '敌舰 +2', desc: '石门冲开时，南北水道各多一艘风帆巡航舰。',
    },
  ],
  extraEvents: [{
    id: BREACH,
    when: { all: [
      { kind: 'challenge', id: HARBOR },
      { kind: 'enter', owner: 'B', zone: { x0: 9, y0: 7, x1: 9, y1: 8 } },
    ] },
    do: [{ kind: 'log', text: '敌军已经驶入内港。「封锁内港」挑战失败，仍可继续通关。' }],
  }],
  deploy: {
    A: [{ type: 'nv_dromon', x: 9, y: 7 }, { type: 'militia', x: 6, y: 7 }],
    B: [
      marcher('boat', 11, 6),
      besieger('boat', 11, 14),
      besieger('militia', 5, 7),
      besieger('ge', 1, 9),
      marcher('archer', 0, 3),
    ],
  },
  waves: [
    {
      at: 9,
      text: '第二波。桨帆船绕过北礁，西路弓手沿林地推进。',
      units: [
        besieger('nv_galley', 11, 0), marcher('boat', 12, 1), besieger('boat', 12, 15),
        besieger('spearman', 1, 7), marcher('archer', 0, 6), besieger('militia', 4, 15),
      ],
    },
    {
      at: 17,
      text: '第三波。大潮冲开石门，东海舰队正向缺口驶来。',
      units: [
        marcher('boat', 15, 7), besieger('tower_ship', 16, 8), marcher('gunboat', 17, 7),
        besieger('knight', 0, 7), besieger('ge', 1, 8), marcher('longbow', 0, 9), besieger('militia', 6, 0),
      ],
      effects: [
        // 只冲开正对城门的两格礁石，守舰也可以借缺口切进外海。
        { kind: 'terrain', zone: { x0: 13, y0: 7, x1: 13, y1: 8 }, only: ['mountain'], to: 'water' },
        {
          kind: 'branch', when: { kind: 'challenge', id: PINCER },
          then: [
            { kind: 'spawn', owner: 'B', units: [marcher('nv_sailing_frigate', 11, 0), marcher('nv_sailing_frigate', 11, 15)] },
            { kind: 'log', text: '两翼夹击！风帆巡航舰从南北水道包抄。' },
          ],
        },
        {
          kind: 'card', title: '石门决口',
          text: '东面礁墙被冲开两格，炮艇就在缺口外。可以趁敌舰挤在一起时轰击，也可以穿过缺口抢先截击。',
          highlight: { kind: 'unitType', owner: 'B', type: 'gunboat' },
        },
      ],
    },
    {
      at: 25,
      text: '第四波。北面桨帆船、南面炮艇同时逼近，西路骑兵加速抢城。',
      units: [
        marcher('nv_galley', 11, 1), marcher('gunboat', 11, 14),
        besieger('tower_ship', 15, 8), marcher('boat', 16, 8),
        besieger('knight', 0, 8), besieger('knight', 1, 7), marcher('crossbow', 2, 2), marcher('crossbow', 4, 14),
      ],
    },
    {
      at: 33,
      text: '第五波。铁甲舰领队冲关，西路弓弩齐发。守住石门港，全歼海陆两路敌军。',
      units: [
        marcher('ironclad', 17, 7), marcher('nv_galley', 15, 6), marcher('tower_ship', 15, 9),
        besieger('boat', 11, 1), besieger('boat', 11, 14),
        besieger('spearman', 2, 7), besieger('knight', 0, 9), marcher('archer', 0, 7), marcher('crossbow', 1, 11),
      ],
    },
    recruitWave(39, '第六波。五名新募民兵从港口西岸夹击，消灭残敌守住石门港。', [
      [5, 4], [6, 4], [7, 4], [6, 11], [7, 11],
    ]),
  ],
});
