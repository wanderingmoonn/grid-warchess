import type { DeployUnit, LevelDo, LevelWhen } from '../core/level.ts';
import type { UnitTypeDef } from '../core/types.ts';
import { besieger, marcher, musouDefense, recruitWave } from './musou-defense.ts';

const WEST = 'musou_west_spire';
const EAST = 'musou_east_spire';
const SUMMON = 'dragon-towers-called';
const SILENCE = 'dragon-silence';
const WINGS = 'dragon-bone-wings';
const FIRST_CALL = 19;

function spire(id: string, name: string, short: string): UnitTypeDef {
  return {
    id, name, artId: 'tower', short, category: 'combat', era: 3, summonedOnly: true,
    cost: 125, move: 0, atk: 16, armor: 5, maxHp: 76, range: 3, vision: 5,
  };
}

function standing(type: string): LevelWhen {
  return { not: { kind: 'noUnits', owner: 'B', type } };
}

/** 两座塔分开判断，拆掉一侧只切断那一路的后续召援。 */
function summon(type: string, units: DeployUnit[]): LevelDo {
  return {
    kind: 'branch', when: standing(type),
    then: [
      { kind: 'spawn', owner: 'B', units },
      { kind: 'log', text: `${type === WEST ? '西' : '东'}咒塔仍在，召来 ${units.length} 名援军。` },
    ],
  };
}

function boneWing(x: number, side: string): LevelDo {
  return {
    kind: 'branch', when: { kind: 'challenge', id: WINGS },
    then: [
      { kind: 'spawn', owner: 'B', units: [marcher('bone-dragon', x, 3)] },
      {
        kind: 'card', title: '骨翼蔽日',
        text: `${side}侧山脊上空多了一条骷髅飞龙！即使咒塔已毁，飞龙也会越岭来袭。`,
        highlight: { kind: 'unitType', owner: 'B', type: 'bone-dragon' },
      },
    ],
  };
}

export const musouDragonVale = musouDefense({
  key: 'dragon-vale',
  version: 3,
  name: '龙醒双塔',
  brief: `剑士护卵守谷。花 95 金让魔龙立即破壳，或等第 5 回合免费孵化。魔龙可转疾风、岩甲或邪龙王。第三至第五波，东西咒塔会召援。派龙越岭拆塔，剑士留守。`,
  rows: [
    'ff....^^....^^....ff',
    'f....h^h....h^h...ff',
    '..ff.hh..vv..hh.ff..',
    '.f..........f.....f.',
    '..hP.h........h.Ph..',
    '.hh..^..h..h..^..hh.',
    '....h^..^hh^..^h....',
    '.f..h...^^^^...h..f.',
    '..f...v.h^^h.v...ff.',
    '..hh..v......v..hh..',
    '..f..vv......vv..f..',
    '....f..........f....',
    '..hf...h....h...fh..',
    '.h^h..f......f..h^h.',
    'ff^..ff..hh..ff..^ff',
    '..h.....h^^h.....h..',
    '..f...f.h^^h.f...f..',
    'ff.....ff..ff.....ff',
  ],
  city: { x: 9, y: 11, label: '栖龙城' },
  defenders: '栖龙守军',
  openingGold: 145,
  general: {
    expansions: { require: ['fantasy', 'pack-contemporary'] },
    // 本关开局保留两种花法。剑士的战役价格变化时，首阶进化仍能按原预算与孵龙搭配。
    costTable: {
      'dragon-egg>magic-dragon': 95,
      'swordsman>berserker': 50,
      'swordsman>rune-guardian': 95,
      'swordsman>paladin': 145,
    },
  },
  units: {
    [WEST]: spire(WEST, '西咒塔', '西'),
    [EAST]: spire(EAST, '东咒塔', '东'),
  },
  challenges: [
    {
      id: SILENCE, title: '双塔沉寂', desc: `在第 ${FIRST_CALL} 回合开始前摧毁两座咒塔，阻止首次召援。`,
      check: { kind: 'avoidEvent', eventId: SUMMON, progress: ['召援 0 次', '已召援'] },
    },
    {
      id: 'dragon-chain', title: '一息燎原', desc: '单回合击杀至少 4 名敌军。两名守军的击杀合计，龙息溅射也算。',
      check: { kind: 'killWindow', count: 4, withinTurns: 1 },
    },
    {
      id: WINGS, title: '骨翼蔽日', hint: '飞龙 +2', desc: '第四波西侧、第五波东侧各增援一条骷髅飞龙，拆塔无法阻止。',
    },
  ],
  extraEvents: [{
    id: SUMMON,
    when: { all: [
      { kind: 'challenge', id: SILENCE },
      { kind: 'turn', at: FIRST_CALL },
      { any: [standing(WEST), standing(EAST)] },
    ] },
    do: [{ kind: 'log', text: '咒塔已经完成召援。「双塔沉寂」挑战失败，仍可继续通关。' }],
  }],
  deploy: {
    A: [{ type: 'swordsman', x: 8, y: 11 }, { type: 'dragon-egg', x: 10, y: 11 }],
    B: [
      { type: WEST, x: 3, y: 4 }, { type: EAST, x: 16, y: 4 },
      marcher('goblin-grunt', 7, 11), besieger('goblin-grunt', 5, 10),
      besieger('goblin-grunt', 15, 11), marcher('goblin-spearthrower', 16, 10),
      besieger('wolf-rider', 3, 7), besieger('goblin-grunt', 12, 4),
    ],
  },
  waves: [
    {
      at: 9,
      text: '第二波。狼骑士钻出两侧密林，投矛手在背后掩护。',
      units: [
        besieger('wolf-rider', 2, 11), besieger('goblin-grunt', 5, 7), marcher('goblin-spearthrower', 3, 8),
        besieger('wolf-rider', 17, 11), besieger('goblin-grunt', 14, 7), marcher('goblin-spearthrower', 16, 8),
        marcher('poison-bat', 10, 4),
      ],
      effects: [{
        kind: 'card', title: '山脊上的咒塔',
        text: `第 ${FIRST_CALL} 回合起，接下来三波西塔召来地面部队，东塔召来飞兵。拆掉一塔就能截断一路。`,
      }],
    },
    {
      at: FIRST_CALL,
      text: '第三波。食人魔沿西谷下山，东谷的蜘蛛骑士越过林地。',
      units: [
        marcher('ogre', 2, 7), besieger('goblin-grunt', 1, 10), marcher('goblin-spearthrower', 2, 9),
        besieger('spider-rider', 16, 10), besieger('goblin-grunt', 17, 10), marcher('goblin-spearthrower', 18, 11),
        marcher('poison-bat', 8, 3), marcher('poison-bat', 11, 3),
      ],
      effects: [
        summon(WEST, [besieger('orc-grunt', 4, 5), besieger('goblin-grunt', 3, 6)]),
        summon(EAST, [marcher('poison-bat', 15, 5), marcher('imp', 16, 6)]),
      ],
    },
    {
      at: 29,
      text: '第四波。西谷食人魔牵制守军，东谷两队狼骑士突进，南面也出现了敌人。',
      units: [
        besieger('ogre', 3, 10), besieger('goblin-grunt', 2, 10), marcher('goblin-spearthrower', 1, 11),
        besieger('wolf-rider', 16, 10), besieger('wolf-rider', 17, 11), marcher('goblin-spearthrower', 18, 10),
        besieger('poison-bat', 6, 16), besieger('goblin-grunt', 13, 16), marcher('poison-bat', 10, 2),
      ],
      effects: [
        summon(WEST, [besieger('minotaur', 4, 5), besieger('wolf-rider', 3, 6)]),
        summon(EAST, [marcher('harpy', 15, 5), marcher('poison-bat', 16, 6)]),
        boneWing(4, '西'),
      ],
    },
    {
      at: 37,
      text: '第五波。食人魔和牛头人沿两翼推进，骷髅飞龙越过北岭。摧毁残余咒塔，扫清敌军。',
      units: [
        besieger('ogre', 1, 7), besieger('goblin-grunt', 2, 11), marcher('goblin-spearthrower', 1, 10),
        marcher('minotaur', 18, 7), besieger('goblin-grunt', 17, 11), marcher('goblin-spearthrower', 18, 10),
        marcher('bone-dragon', 9, 0), marcher('harpy', 10, 3),
        besieger('goblin-grunt', 6, 16), besieger('goblin-grunt', 13, 16),
      ],
      effects: [
        summon(WEST, [besieger('ogre', 4, 5), besieger('orc-grunt', 3, 6)]),
        summon(EAST, [besieger('gargoyle', 15, 5), marcher('harpy', 16, 6)]),
        boneWing(15, '东'),
      ],
    },
    recruitWave(43, '第六波。八名新募民兵从两侧谷口涌出，扫清最后的来敌。', [
      [6, 9], [7, 9], [6, 10], [7, 10], [12, 9], [13, 9], [12, 10], [13, 10],
    ]),
  ],
});
