import { besieger, musouDefense, marcher } from './musou-defense.ts';

export const musouTwinCrossings = musouDefense({
  key: 'twin-crossings',
  version: 2,
  name: '一弓双渡',
  brief: '据台地守石桥。可以先升长弓手，也可以击败东岸弓手后再升弩兵。第三波退水，当心南渡口的骑兵。',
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
          kind: 'card',
          title: '南渡口退水',
          text: '河床露出来了！石桥南边也能过河。守桥还是回城，先看南路骑兵离城还有多远。',
          highlight: { kind: 'unitType', owner: 'B', type: 'knight' },
        },
      ],
    },
    {
      at: 37,
      text: '最后一波。北桥有火枪兵压阵，南渡口有骠骑兵抢渡。守住西岸城，扫清两路来敌。',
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
  ],
});
