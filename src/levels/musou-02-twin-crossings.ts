import { besieger, musouDefense, marcher, recruitWave } from './musou-defense.ts';

const BANK = 'crossings-bank';
const BREACH = 'musou-bank-breached';
const CAVALRY = 'crossings-cavalry';

export const musouTwinCrossings = musouDefense({
  key: 'twin-crossings',
  version: 6,
  name: '一弓双渡',
  brief: '据台地守石桥。开局可升长弓手，后续选轰击或游击。也可击败东岸弓手后升弩兵，走连射或破甲路线。第三波退水，当心南渡口的骑兵。',
  rows: [
    '..ff...~~...h...',
    '...f..~~~....hh.',
    '.h.....~~....fh.',
    '.hh.....~~.f....',
    '....ff..~~......',
    '....fh..~~......',
    '.....hPh==......',
    '......P.~~....f.',
    '..f.....~~...ff.',
    '.ff....~~~......',
    '..f...P.~~......',
    '........~~......',
    '...hh...~~~.....',
    '..h...f..~~..hh.',
    '.....ff.~~~..ff.',
    '........~~......',
  ],
  city: { x: 4, y: 7, label: '西岸城' },
  defenders: '守桥人',
  openingGold: 25,
  challenges: [
    {
      id: BANK, title: '寸步不让', desc: '把来敌拦在城外，全程不让敌军进入地图最左侧 6 列。',
      check: { kind: 'avoidEvent', eventId: BREACH, progress: ['守住西侧六列', '已越线'] },
    },
    {
      id: 'crossings-chain', title: '箭如雨下', desc: '单回合击杀至少 3 名敌军。等敌人聚拢再出手，溅射也算。',
      check: { kind: 'killWindow', count: 3, withinTurns: 1 },
    },
    {
      id: CAVALRY, title: '暗渡奇兵', hint: '南渡口 +2 骑', desc: '第三波退水时，南渡口额外出现 2 名骑士。挡住援军并取胜。',
    },
  ],
  extraEvents: [{
    id: BREACH,
    when: { all: [{ kind: 'challenge', id: BANK }, { kind: 'enter', owner: 'B', zone: { x0: 0, y0: 0, x1: 5, y1: 15 } }] },
    do: [{ kind: 'log', text: '敌军已进入西侧六列。「寸步不让」挑战失败，仍可继续通关。' }],
  }],
  deploy: {
    // 台地比桥头高两层，第一箭就能打到东岸。城与台地间留出退路。
    A: [{ type: 'archer', x: 6, y: 6 }],
    // 先与东岸弓手交锋，再分批拦下上桥的步兵。三次击杀可支撑长弓和弩兵两条路线。
    B: [marcher('archer', 10, 6), besieger('militia', 15, 6), besieger('spearman', 15, 15)],
  },
  waves: [
    {
      at: 17,
      text: '第二波。东岸弓手掩护步兵上桥。南边的水位在降。',
      units: [
        besieger('militia', 11, 6),
        besieger('spearman', 13, 7),
        besieger('ge', 15, 2),
        marcher('archer', 14, 6),
        marcher('archer', 15, 10),
      ],
    },
    {
      at: 27,
      text: '第三波。南渡口露出水面，骑兵开始涉水。',
      units: [
        besieger('spearman', 12, 6),
        marcher('longbow', 14, 6),
        besieger('knight', 12, 11),
        besieger('militia', 13, 12),
        besieger('ge', 15, 10),
        marcher('archer', 14, 11),
      ],
      effects: [
        // 只退两格水，保留上游的固定石桥。
        { kind: 'terrain', zone: { x0: 8, y0: 11, x1: 9, y1: 11 }, only: ['water'], to: 'shallow' },
        {
          kind: 'branch', when: { kind: 'challenge', id: CAVALRY },
          then: [
            { kind: 'spawn', owner: 'B', units: [besieger('knight', 10, 11), besieger('knight', 11, 10)] },
            { kind: 'log', text: '暗渡奇兵！南渡口多了两名骑士。' },
          ],
        },
        {
          kind: 'card',
          title: '南渡口退水',
          text: '河床露出来了！石桥南边也能过河。守桥还是回城，先看南路骑兵离城还有多远。',
          highlight: { kind: 'unitType', owner: 'B', type: 'knight' },
        },
      ],
    },
    {
      at: 37,
      text: '第四波。北桥有火枪兵压阵，南渡口有骠骑兵抢渡。守住西岸城，扫清两路来敌。',
      units: [
        besieger('halberdier', 11, 6),
        besieger('knight', 13, 5),
        marcher('musketeer', 14, 6),
        marcher('crossbow', 15, 4),
        besieger('hussar', 12, 11),
        besieger('knight', 14, 12),
        marcher('crossbow', 15, 11),
      ],
    },
    recruitWave(45, '第五波。最后五名新募民兵分两路冲向石桥和南渡口。', [
      [10, 6], [11, 6], [10, 5], [10, 10], [10, 11],
    ]),
  ],
});
