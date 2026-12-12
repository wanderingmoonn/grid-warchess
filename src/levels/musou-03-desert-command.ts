import { besieger, musouDefense, marcher } from './musou-defense.ts';

const COMMANDER = 'musou_command_tank';

export const musouDesertCommand = musouDefense({
  key: 'desert-command',
  version: 2,
  name: '大漠擒王',
  brief: '骑士和长枪兵共守绿洲。开局金够让其中一人进化。第四波两翼会加速合围，第五波击毁北谷的指挥坦克即可取胜。',
  rows: [
    'dd.ddddd..dddd..dd',
    'ddddddh....hdd.ddd',
    'ddd.dh^^..^^h.dddd',
    '..ddh^^....^^hd.dd',
    'ddd.d^h....h^dddd.',
    'dddddhd.vv.dhdd.dd',
    '.ddddd.vvvv.dddddd',
    'ddd.h^h....h^h.ddd',
    '..dd.h......h.dd..',
    '......h....h......',
    '..................',
    '....d........d....',
    '..ddd..f..f..ddd..',
    'ddh^d.ff~~ff.d^hdd',
    'd.^^h..~~~~..h^^dd',
    'ddd^hd..~~..dh^d.d',
    '.dd.dddd..dddd.ddd',
    'dddd.dddddddd.dddd',
  ],
  city: { x: 8, y: 10, label: '绿洲城' },
  defenders: '绿洲守军',
  openingGold: 55,
  units: {
    // 单独的关卡兵种，玩家进化出的普通坦克不会被算作首领。
    [COMMANDER]: {
      id: COMMANDER,
      name: '指挥坦克',
      artId: 'tank',
      short: '帅',
      category: 'combat',
      era: 5,
      summonedOnly: true,
      cost: 440,
      move: 2,
      atk: 30,
      armor: 10,
      maxHp: 150,
      range: 3,
      vision: 5,
    },
  },
  target: { unitType: COMMANDER, label: '指挥坦克' },
  deploy: {
    // 两人分列城外，骑士第一手可以迎击西路，长枪兵可回城也可向东接敌。
    A: [{ type: 'knight', x: 7, y: 10 }, { type: 'spearman', x: 10, y: 10 }],
    B: [
      besieger('militia', 3, 10),
      // 步兵先到，弓手稍后才进入射程，给两名守军留出首轮击杀和回城的时间。
      marcher('archer', 0, 6),
      besieger('ge', 13, 11),
      marcher('archer', 17, 8),
    ],
  },
  waves: [
    {
      at: 9,
      text: '第二波。西路骑士直奔城门，东路长枪兵压上。',
      units: [
        besieger('knight', 1, 10),
        besieger('militia', 0, 9),
        marcher('archer', 1, 11),
        besieger('spearman', 16, 10),
        marcher('longbow', 17, 11),
      ],
    },
    {
      at: 17,
      text: '第三波。东路骑兵沿平地突进，西路弩兵跟在戟兵身后。',
      units: [
        besieger('knight', 15, 10),
        besieger('hussar', 17, 11),
        marcher('crossbow', 17, 9),
        besieger('halberdier', 2, 10),
        marcher('crossbow', 0, 10),
        marcher('longbow', 0, 8),
      ],
    },
    {
      at: 23,
      text: '第四波。两翼同时压上，北谷也传来了履带声。',
      units: [
        besieger('hussar', 1, 10),
        besieger('halberdier', 2, 11),
        marcher('musketeer', 0, 9),
        besieger('knight', 16, 9),
        besieger('hussar', 16, 11),
        marcher('musketeer', 17, 10),
        marcher('crossbow', 17, 8),
      ],
    },
    {
      at: 31,
      text: '第五波。指挥坦克驶入北谷，两翼的部队还在攻城。',
      units: [
        besieger(COMMANDER, 8, 0),
        besieger('halberdier', 8, 3),
        besieger('halberdier', 9, 3),
        marcher('rifleman', 7, 1),
        besieger('hussar', 1, 10),
        marcher('musketeer', 0, 11),
        besieger('hussar', 16, 10),
        marcher('musketeer', 17, 9),
      ],
      effects: [
        {
          kind: 'card',
          title: '擒王',
          text: '指挥坦克从北谷来了！击毁它就能取胜，不必清掉护卫。出城截击时，记得留人守城。',
          highlight: { kind: 'unitType', owner: 'B', type: COMMANDER },
        },
      ],
    },
  ],
});
