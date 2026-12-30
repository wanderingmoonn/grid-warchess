/**
 * 收容扩展 · 第 3 关「甜味空气糖」（2026-12-30 首稿）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家守城。奇想包开着，但玩家造不了任何奇想兵（`banUnits` = 奇想包全部兵种），
 * 只能靠本体同时代的兵；敌人（C 席，无城、电脑）按回合在东北方向刷奇想兵。
 *
 * ── 这关教什么 ───────────────────────────────────────────────────
 *   1. 收容物是「超模」的：糖（吃了以后射程/视野/移动/攻击次数/护甲翻倍 + 减伤）
 *      和药瓶（不占行动、无限次清负面 + 回满血）；
 *   2. 不好好利用就会输：普通兵扛不住带负面状态的奇想兵；
 *   3. 用了就能赢：守到第 N 轮。
 *
 * ── 地图（22×18）─────────────────────────────────────────────────
 *   玩家城在西南 (0,14)；奇想敌人从东北角（右上）刷出来。
 *   中间是开阔地 + 少量丘陵/森林，距离够远，刷兵不会直接刷在脸上。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：`survive`（守到 `SURVIVE_ROUNDS` 轮，轮数不写死在关里时按 15 轮先试）。
 *   负：城被攻破、或玩家全灭（普通判负，onlyGoals 只关「我能赢」不关「我会输」）。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮（首稿） */
export const C03_SURVIVE_ROUNDS = 15;

/** 糖 / 药瓶摆的格子（城外西南角的两格，玩家开局就能捡） */
export const C03_DROPS = {
  candy: { x: 1, y: 16 },
  potion: { x: 2, y: 16 },
} as const;

/**
 * 22×18。`.` 平原 `f` 森林 `h` 丘陵 `~` 水。
 * 玩家城 2×2 占 (0,14)~(1,15)。
 */
const ROWS = [
  '......................', // 0
  '......................', // 1
  '......................', // 2
  '.....h................', // 3
  '......................', // 4
  '..........f...........', // 5
  '......................', // 6
  '........h.............', // 7
  '......................', // 8
  '..............f.......', // 9
  '......................', // 10
  '........h.............', // 11
  '......................', // 12
  '............h.........', // 13
  '......................', // 14
  '......................', // 15
  '......................', // 16
  '......................', // 17
];

/** 玩家开局兵（时代 4 / 本体兵） */
const PLAYER_OPEN = [
  { type: 'musketeer', x: 2, y: 15 },
  { type: 'musketeer', x: 3, y: 15 },
  { type: 'halberdier', x: 2, y: 13 },
  { type: 'crossbow', x: 3, y: 13 },
];

export const containment03AirCandy: LevelDef = {
  id: 'level:containment-03-aircandy',
  version: 1,
  name: '甜味空气糖',
  brief: '奇想的兵打不过，但城边的两件东西不是给你看的——捡起来用。',
  map: {
    id: 'levelmap:containment-03-aircandy',
    name: '甜味空气糖',
    source: 'builtin',
    w: 22,
    h: 18,
    rows: ROWS,
    citiesA: [{ x: 0, y: 14 }],
    citiesB: [],
  },
  /* 3 席：A 玩家（有城）、B 空席（不占回合）、C 奇想敌人（无城、电脑） */
  seats: { count: 3, ai: ['B', 'C'] },
  /* 收容包 + 奇想包（敌人用奇想兵），但玩家造不了奇想兵（banUnits） */
  expansions: { require: ['containment', 'fantasy'] },
  setup: { startEra: 4, firstSide: 'A' },
  /* 奇想包的兵全部禁造（= FANTASY.units 的全部 84 个 id）；敌人照样由事件刷出来 */
  banUnits: [
    'swordsman', 'elite-cavalry', 'royal-cavalry', 'royal-king', 'ranger', 'priest', 'thief',
    'cataphract', 'mage', 'assassin', 'berserker', 'paladin', 'rune-guardian', 'royal-guard',
    'griffin-rider', 'dragoon-rider', 'alchemist', 'unicorn-knight', 'serpent-man', 'wolf-rider',
    'spider-rider', 'poison-bat', 'centaur', 'slime', 'goblin-trapper', 'treant', 'ogre',
    'minotaur', 'troll', 'gargoyle', 'harpy', 'werewolf', 'two-head-giant', 'bone-dragon',
    'stone-giant', 'goblin-spearthrower', 'orc-shaman', 'goblin-kayak', 'siren', 'dwarf-siegecart',
    'goblin-warcamp', 'goblin-grunt', 'orc-grunt', 'zombie', 'bard', 'druid', 'necromancer',
    'witch-doctor', 'witch', 'cursed-knight', 'curser', 'illusionist', 'fire-elemental',
    'water-elemental', 'earth-elemental', 'air-elemental', 'ghost', 'hellhound', 'elf-archer',
    'elementalist', 'vampire', 'clockwork-golem', 'demon', 'skeleton', 'slimelet', 'imp',
    'phantom', 'earth-wall', 'elf-queen', 'orc-chieftain', 'dwarf-king', 'hydra', 'phoenix',
    'archmage', 'angel', 'assassin-master', 'slime-boss', 'slime-giant', 'night-necromancer',
    'holy-knight-lord', 'sword-saint', 'evil-dragon-king', 'dragon-egg', 'magic-dragon',
  ],
  deploy: {
    A: PLAYER_OPEN,
    B: [],
    C: [
      { type: 'curser', x: 19, y: 2 },
      { type: 'necromancer', x: 19, y: 3 },
    ],
  },
  events: [
    /* 开局把糖和药瓶摆在玩家城边（通用 drop 动作） */
    {
      id: 'c03-drops',
      when: { kind: 'turn', at: 1 },
      do: [
        {
          kind: 'drop',
          items: [
            { id: 'sweet-air-candy', x: C03_DROPS.candy.x, y: C03_DROPS.candy.y },
            { id: 'omnipotent-potion', x: C03_DROPS.potion.x, y: C03_DROPS.potion.y },
          ],
        },
      ],
    },
    {
      id: 'c03-wave-1',
      when: { kind: 'turn', at: 1, clock: 'round' },
      do: [{ kind: 'spawn', owner: 'C', units: [{ type: 'skeleton', x: 20, y: 1 }, { type: 'skeleton', x: 21, y: 1 }] }],
    },
    {
      id: 'c03-wave-2',
      when: { kind: 'turn', at: 4, clock: 'round' },
      do: [{ kind: 'spawn', owner: 'C', units: [{ type: 'gargoyle', x: 20, y: 2 }, { type: 'hellhound', x: 20, y: 3 }] }],
    },
    {
      id: 'c03-wave-3',
      when: { kind: 'turn', at: 8, clock: 'round' },
      do: [{ kind: 'spawn', owner: 'C', units: [{ type: 'vampire', x: 20, y: 4 }, { type: 'elf-archer', x: 19, y: 4 }] }],
    },
    {
      id: 'c03-wave-4',
      when: { kind: 'turn', at: 12, clock: 'round' },
      do: [{ kind: 'spawn', owner: 'C', units: [{ type: 'gargoyle', x: 20, y: 5 }] }],
    },
  ],
  goals: [{ kind: 'survive', seat: 'A', untilTurn: C03_SURVIVE_ROUNDS, clock: 'round' }],
  onlyGoals: true,
};
