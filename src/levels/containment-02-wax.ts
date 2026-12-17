/**
 * 收容扩展 · 第 2 关「蜡」（2026-12-17）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家（A）有一座城（西南），要在一段**限定回合**内自己想办法「收容」增殖蜡像；
 * 时间一到，**A 的席位交给 AI 自动操作 15 个 A 回合**，15 回合后如果场上
 * 「增殖蜡像」数量 < 阈值 → A 赢。
 *
 * ── 蜡像的既有机制（这关要围绕它们设计）──────────────────────────
 *   · 增殖：每只蜡像每 3 个自己方回合，在相邻空格复制一只满血自己（无上限）；
 *   · 同化：对非建筑单位造成伤害并破防 → 目标立刻变成一只新蜡像；
 *   · 锁血：全场只剩 1 只蜡像时它无敌（挨打不掉血）；
 *   · AI：朝视野内最近的非蜡像单位走、打（不分敌我）。
 *
 * 「收容措施」不写死在关卡里——由玩家用现有条件自己实现（围堵、清剿、
 * 用城防/兵线压制等），最终目的就是「到点时蜡像数量 < 3」。
 *
 * ── 机制 ─────────────────────────────────────────────────────────
 *   · 事件 `handover`（第 40 次行动）：`aiControl` 把 A 交给 AI 玩 15 个 A 回合
 *     （`aiAutoTurns.A = 15`，每轮到 A 扣 1，到 0 收回）。
 *   · 目标 `waxBelow`：到第 70 次行动时（40 + 15×2，即 15 个 A 回合后），
 *     场上「增殖蜡像」< 3 只 → A 胜。
 */
import type { LevelDef } from '../core/level.ts';

/** 玩家自己准备的回合数（直到交给 AI 前） */
export const WAX_LIMIT_TURN = 40;
/** 交给 AI 的玩家回合数 */
export const WAX_AI_TURNS = 15;
/** 判胜回合：40 次行动（玩家发展期）+ 15 个 A 回合（每 A 回合 = 2 次行动） */
export const WAX_DECIDE_TURN = WAX_LIMIT_TURN + WAX_AI_TURNS * 2;
/** 判胜阈值：到点时全场蜡像 < 3 只即胜 */
export const WAX_MAX_LEFT = 3;

/** 16×10 地图：西侧（A 城），东侧（蜡像扎堆） */
const ROWS = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
];

export const containment02Wax: LevelDef = {
  id: 'level:containment-02-wax',
  version: 1,
  name: '蜡',
  brief: '城里出了一窝增殖蜡像。你有几手时间做准备——到点后由 AI 替你打 15 个回合，到那时蜡像少于 3 只才算过关。',
  map: {
    id: 'levelmap:containment-02-wax',
    name: '蜡',
    source: 'builtin',
    w: 16,
    h: 10,
    rows: ROWS,
    citiesA: [{ x: 1, y: 7 }],
    citiesB: [],
  },
  /* B 无城（只有蜡像）；cityless 的 "兵打光即输" 不适用于本例——B 的蜡像会增殖 */
  seats: { count: 2, ai: ['B'], cityless: ['B'] },
  /* 兵种来自「收容」扩展包：关卡强制开这个包 */
  expansions: { require: ['containment'] },
  setup: { startEra: 4, firstSide: 'A' },
  deploy: {
    /* A 城开局给几个兵（会自己造兵） */
    A: [
      { type: 'militia', x: 2, y: 7 },
      { type: 'militia', x: 2, y: 8 },
      { type: 'rifleman', x: 3, y: 7 },
      { type: 'archer', x: 2, y: 6 },
    ],
    /* 蜡像：**只放 1 只、放在远处角落**（作者 22:29：一开始 4 个太难；先 1 只远处，玩家有 40 回合发展期） */
    B: [
      { type: 'wax-effigy', x: 14, y: 1, aiProfile: 'wax-spread', aiAutonomy: 1 },
    ],
  },
  events: [
    {
      id: 'handover',
      when: { kind: 'turn', at: WAX_LIMIT_TURN },
      do: [
        { kind: 'log', text: '时间到了。你把手上的兵权交给了值守 AI——接下来 15 个回合由它替你走。' },
        { kind: 'aiControl', seat: 'A', turns: WAX_AI_TURNS },
      ],
    },
  ],
  goals: [{ kind: 'waxBelow', seat: 'A', afterTurn: WAX_DECIDE_TURN, max: WAX_MAX_LEFT }],
  /* 只认这个目标：蜡像被清光不直接判赢（B 是 cityless，兵打光会被判出局）——到点才判 */
  onlyGoals: true,
  challenges: [],
};
