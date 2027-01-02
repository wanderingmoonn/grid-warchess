import { boardIdOf } from '../board.ts';
import {
  canSeeTileOn, coversTile, distance, distToUnit, idxOn, inBoundsOn, isActiveCity,
  sameTeam, tileAtOn, unitInView, unitsOnBoard,
} from '../query.ts';
import { registerSkill } from '../skill-decl.ts';
import type { SkillCtx } from '../skill-hooks.ts';
import type { BoardId, GameState, Terrain, Unit } from '../types.ts';
import { CONFUSE, CONFUSION, GATE, RAZE, RESHAPE, SEND } from './data.ts';
import { confuseCity, divine, owns } from './faith.ts';
import { gateSkillAiHint } from './tactics.ts';

type Point = { x: number; y: number };
type Ritual = {
  id: string;
  can: (s: GameState, u: Unit, board: BoardId, p: Point) => boolean;
  act: (c: SkillCtx, p: Point) => string | null;
  area?: number;
};
function square(s: GameState, b: BoardId, p: Point, r: number) {
  const result: Point[] = [];
  for (let y = p.y - r; y <= p.y + r; y++) {
    for (let x = p.x - r; x <= p.x + r; x++) {
      if (inBoundsOn(s, b, x, y) && distance(p, { x, y }) <= r) result.push({ x, y });
    }
  }
  return result;
}
/** 瞄准、实际施法共用审查，不能靠手写坐标越图施法。 */
function register(r: Ritual): void {
  function valid(s: GameState, u: Unit, b: BoardId, p: Point, radius: number) {
    return s.config.expansionIds.includes(GATE) && b === boardIdOf(u) && Number.isInteger(p.x) && Number.isInteger(p.y)
      && inBoundsOn(s, b, p.x, p.y) && distance(u, p) <= radius
      && (!s.fog || canSeeTileOn(s, u.owner, b, p.x, p.y)) && r.can(s, u, b, p);
  }
  registerSkill({
    id: r.id,
    targets: ({ state, board, self, skill }) => square(state, board, self, skill.radius)
      .filter((p) => valid(state, self, board, p, skill.radius)),
    preview: ({ state, board, target }) => square(state, board, target, r.area ?? 0)
      .map((p) => idxOn(state, board, p.x, p.y)),
    ai: ({ state, unit, skill, api }) => gateSkillAiHint(state, unit, skill.id, skill.radius ?? 0, api),
    run: (c) => {
      if (!c.target || (c.targetBoard !== undefined && c.targetBoard !== c.board) ||
          !valid(c.state, c.self, c.board, c.target, c.skill.radius)) {
        c.result.ok = false;
        c.result.reason = '请选择本棋盘上范围内的可见有效目标';
        return;
      }
      const problem = r.act(c, c.target);
      if (problem) {
        c.result.ok = false;
        c.result.reason = problem;
      }
    },
  });
}

function tangibleBuilding(s: GameState, self: Unit, board: BoardId, p: Point): Unit | undefined {
  return s.units.find((u) => boardIdOf(u) === board && u.hp > 0 && s.unitTypes[u.type]?.category === 'building'
    && !sameTeam(s, self.owner, u.owner) && !owns(s, u, SEND) && coversTile(s, u, p.x, p.y) && unitInView(s, self.owner, u));
}
register({
  id: RAZE,
  can: (s, u, b, p) => !!tangibleBuilding(s, u, b, p),
  act: ({ state: s, self, board, api, result }, p) => {
    const u = tangibleBuilding(s, self, board, p)!;
    const def = s.unitTypes[u.type]!;
    const price = def.cost;
    const wallet = s.players[self.owner];
    if (wallet.gold < price) return '拆除' + def.name + '需要 ' + price + ' 金';
    api.killUnit(s, u, self);
    if (s.units.includes(u)) return '这座建筑无法被摧毁';
    wallet.gold -= price;
    result.log = '普罗塞庇娜支付 ' + price + ' 金，收割了' + def.name;
    return null;
  },
});
register({
  id: CONFUSE, area: 1,
  can: () => true,
  act: ({ state: s, self, board, api }, p) => {
    for (const u of unitsOnBoard(s, board)) {
      if (u.hp <= 0 || divine(s, u) || owns(s, u, SEND) || distToUnit(s, p, u) > 1) continue;
      api.putStatus(s, u, CONFUSION, 1, self, CONFUSE);
    }
    for (const city of s.cities) {
      if (boardIdOf(city) === board && isActiveCity(city) && distToUnit(s, p, city) <= 1) {
        confuseCity(s, city.id, city.owner);
      }
    }
    return null;
  },
});

const shape: ReadonlyArray<[Terrain, readonly Terrain[]]> = [
  ['plain', ['hill', 'forest', 'mountain', 'water', 'shallow', 'deep']],
  ['forest', ['plain', 'hill']],
  ['water', ['plain', 'hill', 'forest']],
];
for (const [to, from] of shape) {
  register({
    id: RESHAPE + '-' + to,
    can: (s, u, board, p) => {
      const t = tileAtOn(s, board, p.x, p.y);
      if (!t || t.cityId || t.bridge || !from.includes(t.terrain)) return false;
      return !s.units.some((v) => boardIdOf(v) === board && coversTile(s, v, p.x, p.y) && unitInView(s, u.owner, v));
    },
    act: ({ state, api, board, skill }, p) => {
      if (api.unitsAt(state, board, p.x, p.y).length || !api.changeTerrain(state, board, p.x, p.y, to, skill.id)) {
        return '此处无法改造';
      }
      return null;
    },
  });
}
