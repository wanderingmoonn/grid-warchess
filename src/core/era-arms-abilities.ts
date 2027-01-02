/**
 * 「时代军备」专属战术特性、状态与主动技能。
 *
 * 设计原则：
 *   1. 全为写实军事战术机制（反骑方阵、破盾裂甲、排枪齐射、阵地架设、火力压制、
 *      清障破掩、战象践踏、打完即撤、伞兵空降突袭、步坦协同、反应装甲、激光标定/精准制导、
 *      区域防空伞），与奇想扩展形成“写实军阵 × 奇幻法术”双峰对照。
 *   2. 所有 damage / armorPhase / stat* 钩子均为纯函数，且严格校验 `c.side`，保证面板预览与结算一致。
 *   3. 依赖方向严格单向：只依赖底层 core 模块，不反向 import `rules.ts` / `era-packs.ts` / `contemporary-packs.ts`。
 */

import { boardIdOf, boardOf, idxOn } from './board.ts';
import { canSeeTileOn, distBetweenUnits, sameTeam, unitsOnBoard } from './query.ts';
import {
  ARMOR_STAGE,
  DAMAGE_STAGE,
  HIT_STAGE,
  STAT_STAGE,
  STRIKE_STAGE,
  type AbilityApi,
  type HookCtx,
  type StrikeCtx,
} from './ability-hooks.ts';
import type { AbilityDef } from './abilities.ts';
import type { DamageCtx } from './expansions.ts';
import { registerStatuses, type StatusDef } from './statuses.ts';
import { registerSkill } from './skill-decl.ts';
import type { BoardId, GameState, SkillDef, Unit } from './types.ts';

/* ================================================================== */
/* 1. 专属状态（3 条：压制 / 裂甲 / 标定）                             */
/* ================================================================== */

export const ERA_ARMS_STATUSES: StatusDef[] = [
  {
    id: 'era-suppressed',
    name: '压制',
    summary: '被密集火力压制：移动力 −1（最少 1），攻击力 −15%。',
    polarity: 'debuff',
    tier: 1,
    order: 210,
    modifyMove: (_s, _u, _val, move) => Math.max(1, move - 1),
    modifyAtk: (_s, _u, _val, atk) => Math.max(1, Math.round(atk * 0.85)),
  },
  {
    id: 'era-sundered',
    name: '裂甲',
    summary: '盾阵或装甲被劈裂：护甲 −2（最低为 0）。',
    polarity: 'debuff',
    tier: 1,
    order: 220,
    modifyArmor: (_s, _u, _val, armor) => Math.max(0, armor - 2),
  },
  {
    id: 'era-designated',
    name: '标定',
    summary: '已被火控激光锁定：受到来自 4 格以外的远程火力伤害 +15%，并触发「精准制导」。',
    polarity: 'debuff',
    tier: 1,
    order: 230,
  },
];

registerStatuses(ERA_ARMS_STATUSES, 'era-arms');

/* ================================================================== */
/* 2. 公共辅助函数（纯查询 / 位移）                                    */
/* ================================================================== */

function isAirborneRaw(s: GameState, u: Unit): boolean {
  if (u.layer === 'air') return true;
  const def = s.unitTypes[u.type];
  if (def?.layer === 'air') return true;
  if (def?.abilities?.includes('fly-over')) return true;
  if (u.extraAbilities?.includes('fly-over')) return true;
  return false;
}

function hasAbilityRaw(s: GameState, u: Unit, id: string): boolean {
  if (u.abilitiesOff?.includes(id)) return false;
  if (s.unitTypes[u.type]?.abilities?.includes(id)) return true;
  if (u.extraAbilities?.includes(id)) return true;
  if (u.tempAbilities?.some((t) => t.ids.includes(id))) return true;
  return false;
}

function adjacentAlliedCombatCount(s: GameState, self: Unit): number {
  const board = boardIdOf(self);
  let count = 0;
  for (const u of unitsOnBoard(s, board)) {
    if (u.id === self.id || u.hp <= 0) continue;
    if (!sameTeam(s, u.owner, self.owner)) continue;
    const def = s.unitTypes[u.type];
    if (!def || def.category !== 'combat' || def.move <= 0) continue;
    if (distBetweenUnits(s, u, self) <= 1) {
      count += 1;
      if (count >= 3) return 3;
    }
  }
  return count;
}

function hasArmoredAllyAdjacent(s: GameState, self: Unit): boolean {
  const board = boardIdOf(self);
  for (const u of unitsOnBoard(s, board)) {
    if (u.id === self.id || u.hp <= 0) continue;
    if (!sameTeam(s, u.owner, self.owner)) continue;
    const def = s.unitTypes[u.type];
    if (!def || def.category !== 'combat' || def.move <= 0) continue;
    if (def.bio !== false && def.armor < 10) continue;
    if (distBetweenUnits(s, u, self) <= 1) return true;
  }
  return false;
}

function isFastGroundTarget(c: HookCtx, foe: Unit): boolean {
  if (c.api.isAirborne(c.state, foe)) return false;
  const fdef = c.api.utype(c.state, foe.type);
  return fdef.move >= 3 && fdef.category === 'combat' && !(fdef.abilities ?? []).includes('naval-surface');
}

function pushBackOneTile(c: StrikeCtx): void {
  if (c.target.hp <= 0) return;
  if (c.api.isAirborne(c.state, c.target)) return;
  const targetDef = c.api.utype(c.state, c.target.type);
  if (targetDef.move <= 0) return;
  const dx = Math.sign(c.target.x - c.self.x);
  const dy = Math.sign(c.target.y - c.self.y);
  if (dx === 0 && dy === 0) return;
  const nx = c.target.x + dx;
  const ny = c.target.y + dy;
  if (!c.api.canStandAt(c.state, boardIdOf(c.target), nx, ny, c.target.type, { moving: c.target })) return;
  c.target.x = nx;
  c.target.y = ny;
  c.result.pushed = true;
}

/* ================================================================== */
/* 3. 伞兵主动技能：「空降突袭」（era-airdrop）                        */
/* ================================================================== */

export const ERA_AIRDROP_SKILL: SkillDef = {
  id: 'era-airdrop',
  effect: 'era-airdrop',
  name: '空降突袭',
  summary: '未移动时可空降至 6 格内已侦察的陆地空格（越过地形与防线）；落地后消耗本回合移动，但仍可立即开火。',
  targeting: 'point',
  cooldown: 4,
  radius: 6,
};

export function airdropCells(
  canStandAt: Pick<AbilityApi, 'canStandAt'>['canStandAt'],
  s: GameState,
  board: BoardId,
  self: Unit,
  radius: number,
): Array<{ x: number; y: number }> {
  const grid = boardOf(s, board);
  const out: Array<{ x: number; y: number }> = [];
  const y0 = Math.max(0, self.y - radius);
  const y1 = Math.min(grid.h - 1, self.y + radius);
  const x0 = Math.max(0, self.x - radius);
  const x1 = Math.min(grid.w - 1, self.x + radius);
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      if (x === self.x && y === self.y) continue;
      if (Math.abs(x - self.x) + Math.abs(y - self.y) > radius) continue;
      if (s.fog && !canSeeTileOn(s, self.owner, board, x, y)) continue;
      if (!canStandAt(s, board, x, y, self.type, { moving: self })) continue;
      out.push({ x, y });
    }
  }
  return out;
}

function scoreAirdropSpot(
  s: GameState,
  unit: Unit,
  spot: { x: number; y: number },
  foes: Unit[],
  api: AbilityApi,
): number {
  const def = api.utype(s, unit.type);
  const range = Math.max(1, def.range);
  let bestTargetScore = 0;
  let adjacentFoes = 0;
  for (const f of foes) {
    if (boardIdOf(f) !== boardIdOf(unit) || f.hp <= 0) continue;
    const d = Math.abs(f.x - spot.x) + Math.abs(f.y - spot.y);
    if (d <= 1) adjacentFoes += 1;
    if (d <= range) {
      const fdef = api.utype(s, f.type);
      const dmg = Math.max(0, def.atk - fdef.armor);
      const killBonus = dmg >= f.hp ? 24 : 0;
      const valueBonus = fdef.category === 'economy' || fdef.range >= 5 ? 18 : 8;
      const cand = dmg * 0.9 + killBonus + valueBonus;
      if (cand > bestTargetScore) bestTargetScore = cand;
    }
  }
  if (bestTargetScore <= 0) return -1;
  // 尽量抢森林/丘陵掩体，避免空降到多名敌军怀里送命
  const tile = api.tileAt(s, boardIdOf(unit), spot.x, spot.y);
  const coverBonus = tile && (tile.terrain === 'forest' || tile.terrain === 'hill') ? 8 : 0;
  const dangerPenalty = adjacentFoes * 14;
  return bestTargetScore + coverBonus - dangerPenalty;
}

registerSkill({
  id: 'era-airdrop',
  ready: (_s, u) => (u.moved ? '本回合已移动，无法再空降' : true),
  targets: ({ state, board, self, skill }, api) => {
    if (self.moved) return [];
    return airdropCells(api.canStandAt, state, board, self, skill.radius ?? 6);
  },
  preview: ({ state, board, target }) => [idxOn(state, board, target.x, target.y)],
  run: (c) => {
    if (c.self.moved) {
      c.result.ok = false;
      c.result.reason = '本回合已移动，无法再空降';
      return;
    }
    const radius = c.skill.radius ?? 6;
    const spots = airdropCells(c.api.canStandAt, c.state, c.board, c.self, radius);
    if (spots.length === 0) {
      c.result.ok = false;
      c.result.reason = `${radius} 格内没有已侦察的可空降落点`;
      return;
    }

    let pick: { x: number; y: number } | null = null;
    if (c.target) {
      const hit = spots.find((p) => p.x === c.target!.x && p.y === c.target!.y);
      if (!hit) {
        c.result.ok = false;
        const dist = Math.abs(c.target.x - c.self.x) + Math.abs(c.target.y - c.self.y);
        if (dist === 0 || dist > radius) {
          c.result.reason = `空降目标必须在 ${radius} 格以内`;
        } else if (c.state.fog && !canSeeTileOn(c.state, c.self.owner, c.board, c.target.x, c.target.y)) {
          c.result.reason = '只能空降到已侦察的视野格内';
        } else {
          c.result.reason = '该格无法空降着陆';
        }
        return;
      }
      pick = hit;
    } else {
      const foes = unitsOnBoard(c.state, c.board).filter(
        (u) => u.hp > 0 && !sameTeam(c.state, u.owner, c.self.owner),
      );
      let bestScore = -Infinity;
      for (const p of spots) {
        const sc = scoreAirdropSpot(c.state, c.self, p, foes, c.api);
        if (sc > bestScore) {
          bestScore = sc;
          pick = p;
        }
      }
      if (!pick) pick = spots[0]!;
    }

    const def = c.api.utype(c.state, c.self.type);
    c.self.x = pick.x;
    c.self.y = pick.y;
    c.self.moved = true;
    c.self.moveSpent = Math.max(c.self.moveSpent ?? 0, def.move);
    c.api.noteHeat(c.state, pick.x, pick.y, c.board);
    c.result.log = `${def.name} 空降突袭至 (${pick.x}, ${pick.y})，落地即可开火`;
  },
  ai: (c) => {
    if (c.unit.moved || c.unit.acted || c.foes.length === 0) return null;
    const board = boardIdOf(c.unit);
    // 若原地已在射程内打得到敌军，优先正常开火留着空降冷却
    const inRangeNow = c.foes.some(
      (f) => boardIdOf(f) === board && c.api.strikeDistance(c.state, c.unit, f) <= c.def.range,
    );
    if (inRangeNow) return null;
    const spots = airdropCells(c.api.canStandAt, c.state, board, c.unit, c.skill.radius ?? 6);
    if (spots.length === 0) return null;
    let best: { x: number; y: number; score: number } | null = null;
    for (const p of spots) {
      const sc = scoreAirdropSpot(c.state, c.unit, p, c.foes, c.api);
      if (sc >= 28 && (!best || sc > best.score)) {
        best = { x: p.x, y: p.y, score: sc };
      }
    }
    return best ? { score: best.score, x: best.x, y: best.y } : null;
  },
});

/* ================================================================== */
/* 4. 时代军备专属能力表（19 条写实军事特性）                           */
/* ================================================================== */

export const ERA_ARMS_EXTRA_ABILITIES: AbilityDef[] = [
  // ---- 阵型与兵种克制 ----
  {
    id: 'era-anti-cav',
    name: '反骑方阵',
    summary: '对基础移动力 ≥ 3 的地面快速单位伤害 +35%；遭到其进攻时反击伤害再 +30%。',
    group: 'attack',
    aiValue: { bonus: 0.1, tempoTilt: -0.15 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            if (!isFastGroundTarget(c, c.foe)) return;
            const mul = c.isCounter ? 1.65 : 1.35;
            c.damage = Math.round(c.damage * mul);
          },
        },
      ],
    },
  },
  {
    id: 'era-sunder',
    name: '破盾裂甲',
    summary: '攻击持有「盾墙」的目标伤害 +20%；命中后施加 2 回合「裂甲」（护甲 −2）。',
    group: 'attack',
    aiValue: { bonus: 0.08, tempoTilt: 0.25 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            if (c.api.hasAbility(c.state, c.foe, 'shield-wall')) {
              c.damage = Math.round(c.damage * 1.2);
            }
          },
        },
      ],
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'era-sundered', 2, c.self, 'era-sunder')) {
              c.touched.push('裂甲');
            }
          },
        },
      ],
    },
  },
  {
    id: 'era-skirmish-ward',
    name: '散阵抗射',
    summary: '受到来自 2 格或更远处的远程攻击时，最终伤害 −25%。',
    group: 'defense',
    aiValue: { bonus: 0.08, tempoTilt: -0.2 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.damageTakenMul,
          apply: (c) => {
            if (c.side !== 'defender' || c.distance < 2 || c.damage <= 0) return;
            c.damage = Math.round(c.damage * 0.75);
          },
        },
      ],
    },
  },
  {
    id: 'era-momentum',
    name: '连战鼓舞',
    summary: '亲手击杀敌人后回复 15% 生命上限（至少 4 点），并立即恢复本回合移动力。',
    group: 'move',
    aiValue: { bonus: 0.1, tempoTilt: 0.35 },
    hooks: {
      onKill: (c) => {
        const maxHp = c.api.maxHpOf(c.state, c.self);
        if (c.api.canBeHealed(c.state, c.self) && c.self.hp < maxHp) {
          const heal = Math.max(4, Math.ceil(maxHp * 0.15));
          c.self.hp = Math.min(maxHp, c.self.hp + heal);
        }
        delete c.self.moveSpent;
        c.result.moveBack = true;
      },
    },
  },
  {
    id: 'era-ram-impact',
    name: '撞角冲撞',
    summary: '本回合移动过再主动攻击时，伤害 +25% 并将可移动目标撞退 1 格。',
    group: 'attack',
    aiValue: { bonus: 0.1, tempoTilt: 0.35 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter || !c.self.moved) return;
            c.damage = Math.round(c.damage * 1.25);
          },
        },
      ],
      onStrike: [
        {
          stage: STRIKE_STAGE.afterStatus,
          apply: (c) => {
            if (!c.self.moved) return;
            pushBackOneTile(c);
          },
        },
      ],
    },
  },
  {
    id: 'era-cleave-break',
    name: '破阵重斩',
    summary: '对持有「盾墙」或「反骑方阵」的目标伤害 +35%；命中后施加 2 回合「裂甲」（护甲 −2）。',
    group: 'attack',
    aiValue: { bonus: 0.1, tempoTilt: 0.3 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            if (
              c.api.hasAbility(c.state, c.foe, 'shield-wall') ||
              c.api.hasAbility(c.state, c.foe, 'era-anti-cav')
            ) {
              c.damage = Math.round(c.damage * 1.35);
            }
          },
        },
      ],
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'era-sundered', 2, c.self, 'era-cleave-break')) {
              c.touched.push('裂甲');
            }
          },
        },
      ],
    },
  },
  {
    id: 'era-siege-cover',
    name: '攻城掩护',
    summary: '自身免疫炮火溅射；相邻（1 格内）友军获得 +3 护甲掩护。',
    group: 'defense',
    aiValue: { bonus: 0.1, tempoTilt: -0.25 },
    hooks: {
      immuneSplash: true,
      aura: { label: '攻城掩护', allyArmor: 3, radius: 1 },
    },
  },
  {
    id: 'era-wagon-fort',
    name: '车堡坚守',
    summary: '本回合未移动时，自身护甲 +3、主动攻击伤害 +20%；且相邻友军获得 +2 护甲。',
    group: 'defense',
    aiValue: { bonus: 0.12, tempoTilt: -0.25 },
    hooks: {
      aura: { label: '车堡掩护', allyArmor: 2, radius: 1 },
      statArmor: [
        {
          stage: STAT_STAGE.base,
          apply: (c) => {
            if (c.self.moved) return;
            c.armor += 3;
            c.items.push({ label: '车堡坚守', delta: 3 });
          },
        },
      ],
      armorPhase: [
        {
          stage: ARMOR_STAGE.postWoodland,
          apply: (c) => {
            if (c.side !== 'defender' || c.self.moved) return;
            c.armor += 3;
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter || c.self.moved) return;
            c.damage = Math.round(c.damage * 1.2);
          },
        },
      ],
    },
  },
  {
    id: 'era-trample',
    name: '战象践踏',
    summary: '攻击将可移动目标撞退 1 格；周围 1 格敌军攻击 −3；生命 ≤ 50% 时进入惊怒践踏，攻击伤害 +25%（不再自爆）。',
    group: 'attack',
    aiValue: { bonus: 0.14, tempoTilt: 0.25 },
    hooks: {
      aura: { label: '巨兽威压', foeAtk: -3, radius: 1, maxLayers: 2 },
      statAttack: [
        {
          stage: STAT_STAGE.base,
          apply: (c) => {
            const maxHp = c.api.maxHpOf(c.state, c.self);
            if (c.self.hp * 2 > maxHp) return;
            const bonus = Math.max(1, Math.round(c.atk * 0.25));
            c.atk += bonus;
            c.items.push({ label: '惊怒践踏', delta: bonus });
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker') return;
            const maxHp = c.api.maxHpOf(c.state, c.self);
            if (c.self.hp * 2 <= maxHp) {
              c.damage = Math.round(c.damage * 1.25);
            }
          },
        },
      ],
      onStrike: [
        {
          stage: STRIKE_STAGE.afterStatus,
          apply: (c) => {
            pushBackOneTile(c);
          },
        },
      ],
    },
  },

  // ---- 火器与堑壕火力战术 ----
  {
    id: 'era-volley-line',
    name: '排枪齐射',
    summary: '每相邻 1 名己方机动战斗单位（最多计 3 名），主动攻击伤害 +10%（最高 +30%）。',
    group: 'attack',
    aiValue: { bonus: 0.1, tempoTilt: -0.1 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter) return;
            const allies = adjacentAlliedCombatCount(c.state, c.self);
            if (allies > 0) c.damage = Math.round(c.damage * (1 + allies * 0.1));
          },
        },
      ],
    },
  },
  {
    id: 'era-entrench',
    name: '架设射击',
    summary: '本回合未移动直接开火时，攻击伤害 +20%。',
    group: 'attack',
    aiValue: { bonus: 0.08, tempoTilt: -0.2 },
    hooks: {
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter || c.self.moved) return;
            c.damage = Math.round(c.damage * 1.2);
          },
        },
      ],
    },
  },
  {
    id: 'era-suppress',
    name: '火力压制',
    summary: '命中主目标及溅射波及的敌人时，均施加 2 回合「压制」（移动 −1、攻击 −15%）。',
    group: 'support',
    aiValue: { bonus: 0.09, tempoTilt: -0.1 },
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'era-suppressed', 2, c.self, 'era-suppress')) {
              c.touched.push('压制');
            }
          },
        },
      ],
      onSplash: (c) => {
        c.api.putStatus(c.state, c.victim, 'era-suppressed', 2, c.attacker, 'era-suppress');
      },
    },
  },
  {
    id: 'era-bunker-buster',
    name: '清障破掩',
    summary: '攻击无视目标脚下地形护甲；对防御建筑或处于「压制」状态的敌人伤害 +30%。',
    group: 'attack',
    aiValue: { bonus: 0.1, tempoTilt: 0.3 },
    hooks: {
      armorPhase: [
        {
          stage: ARMOR_STAGE.ignoreCover,
          apply: (c) => {
            if (c.side !== 'attacker') return;
            c.armor -= c.terrainBonus;
            c.ignoreCover = true;
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            const fdef = c.api.utype(c.state, c.foe.type);
            const suppressed = (c.foe.status?.['era-suppressed'] ?? 0) > 0;
            if (fdef.category === 'building' || suppressed) {
              c.damage = Math.round(c.damage * 1.3);
            }
          },
        },
      ],
    },
  },
  {
    id: 'era-broadside',
    name: '舷侧齐射',
    summary: '本回合未移动直接开火时，攻击伤害 +25%，且削减目标 30% 护甲。',
    group: 'attack',
    aiValue: { bonus: 0.12, tempoTilt: -0.1 },
    hooks: {
      armorPhase: [
        {
          stage: ARMOR_STAGE.postExpanded,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter || c.self.moved) return;
            c.armor = Math.floor(c.armor * 0.7);
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || c.isCounter || c.self.moved) return;
            c.damage = Math.round(c.damage * 1.25);
          },
        },
      ],
    },
  },
  {
    id: 'era-gas-cloud',
    name: '毒雾弥散',
    summary: '命中主目标与溅射波及的生物单位时，均施加 2 回合「中毒」（机械单位免疫）。',
    group: 'attack',
    aiValue: { bonus: 0.09, tempoTilt: 0.15 },
    hooks: {
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (!c.api.canBeHealed(c.state, c.target)) return;
            if (c.api.putStatus(c.state, c.target, 'poison', 2, c.self, 'era-gas-cloud')) {
              c.touched.push('中毒');
            }
          },
        },
      ],
      onSplash: (c) => {
        if (!c.api.canBeHealed(c.state, c.victim)) return;
        c.api.putStatus(c.state, c.victim, 'poison', 2, c.attacker, 'era-gas-cloud');
      },
    },
  },

  // ---- 现代与信息化合成作战 ----
  {
    id: 'era-airborne',
    name: '空降突袭',
    summary: '森林与丘陵移动耗 1 步；并习得主动技能「空降突袭」（空降至 6 格内视野空格，落地仍可开火）。',
    group: 'move',
    aiValue: { bonus: 0.14, tempoTilt: 0.4 },
    skills: [ERA_AIRDROP_SKILL],
    hooks: {
      moveCost: (c) => (c.terrain === 'forest' || c.terrain === 'hill' ? 1 : undefined),
    },
  },
  {
    id: 'era-shoot-scoot',
    name: '打完即撤',
    summary: '主动开火后可立即获得 1 步转移撤离（每回合限触发 1 次）。',
    group: 'move',
    aiValue: { bonus: 0.1, tempoTilt: 0.3 },
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.postStatus,
          apply: (c) => {
            if (c.self.hp <= 0) return;
            if (c.self.custom?.['era:scootTurn'] === c.state.turn) return;
            const baseMove = c.api.utype(c.state, c.self.type).move;
            if (baseMove <= 0) return;
            c.self.custom = { ...(c.self.custom ?? {}), 'era:scootTurn': c.state.turn };
            c.self.moveSpent = Math.max(0, baseMove - 1);
            c.result.moveBack = true;
            c.api.pushLog(
              c.state,
              c.self.owner,
              `${c.api.utype(c.state, c.self.type).name} 打完即撤，获得 1 步转移移动`,
            );
          },
        },
      ],
    },
  },
  {
    id: 'era-heavy-plate',
    name: '倾斜重甲',
    summary: '免疫炮火溅射；受到来自 4 格或更远处的远程打击时，最终伤害 −20%。',
    group: 'defense',
    aiValue: { bonus: 0.1, tempoTilt: -0.25 },
    hooks: {
      immuneSplash: true,
      damage: [
        {
          stage: DAMAGE_STAGE.damageTakenMul,
          apply: (c) => {
            if (c.side !== 'defender' || c.distance < 4 || c.damage <= 0) return;
            c.damage = Math.round(c.damage * 0.8);
          },
        },
      ],
    },
  },
  {
    id: 'era-escort-screen',
    name: '舰队护航',
    summary: '主动声纳与雷达反隐 +2 格；为半径 2 内己方水面舰船提供防空护航（受空袭伤害 −20%）。',
    group: 'support',
    aiValue: { bonus: 0.1, tempoTilt: -0.1 },
    hooks: {
      detect: () => 2,
    },
  },
  {
    id: 'era-combined-arms',
    name: '步坦协同',
    summary: '森林与丘陵耗 1 步；与己方装甲或机械化战斗单位相邻时，自身攻击 +15%、护甲 +2。',
    group: 'support',
    aiValue: { bonus: 0.1, tempoTilt: 0.1 },
    hooks: {
      moveCost: (c) => (c.terrain === 'forest' || c.terrain === 'hill' ? 1 : undefined),
      statAttack: [
        {
          stage: STAT_STAGE.base,
          apply: (c) => {
            if (!hasArmoredAllyAdjacent(c.state, c.self)) return;
            const bonus = Math.max(1, Math.round(c.atk * 0.15));
            c.atk += bonus;
            c.items.push({ label: '步坦协同', delta: bonus });
          },
        },
      ],
      statArmor: [
        {
          stage: STAT_STAGE.base,
          apply: (c) => {
            if (!hasArmoredAllyAdjacent(c.state, c.self)) return;
            c.armor += 2;
            c.items.push({ label: '步坦协同', delta: 2 });
          },
        },
      ],
      armorPhase: [
        {
          stage: ARMOR_STAGE.postWoodland,
          apply: (c) => {
            if (c.side !== 'defender') return;
            if (hasArmoredAllyAdjacent(c.state, c.self)) c.armor += 2;
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker') return;
            if (hasArmoredAllyAdjacent(c.state, c.self)) c.damage = Math.round(c.damage * 1.15);
          },
        },
      ],
    },
  },
  {
    id: 'era-reactive-armor',
    name: '反应装甲',
    summary: '免疫炮火溅射；抵御穿甲爆破——面对携带「破甲」或「破甲Ⅱ」的攻击时，最终伤害 −25%。',
    group: 'defense',
    aiValue: { bonus: 0.12, tempoTilt: -0.25 },
    hooks: {
      immuneSplash: true,
      damage: [
        {
          stage: DAMAGE_STAGE.damageTakenMul,
          apply: (c) => {
            if (c.side !== 'defender' || !c.foe || c.damage <= 0) return;
            const isAp =
              c.api.hasAbility(c.state, c.foe, 'armor-pierce') ||
              c.api.hasAbility(c.state, c.foe, 'armor-pierce-2');
            if (isAp) c.damage = Math.round(c.damage * 0.75);
          },
        },
      ],
    },
  },
  {
    id: 'era-laser-designate',
    name: '激光标定',
    summary: '反隐侦察 +2 格；命中与溅射敌人时施加 2 回合「标定」（4 格以外远程攻击对其 +15% 伤害，并触发精准制导）。',
    group: 'support',
    aiValue: { bonus: 0.12, tempoTilt: 0.2 },
    hooks: {
      detect: () => 2,
      onHit: [
        {
          stage: HIT_STAGE.status,
          apply: (c) => {
            if (c.api.putStatus(c.state, c.target, 'era-designated', 2, c.self, 'era-laser-designate')) {
              c.touched.push('标定');
            }
          },
        },
      ],
      onSplash: (c) => {
        c.api.putStatus(c.state, c.victim, 'era-designated', 2, c.attacker, 'era-laser-designate');
      },
    },
  },
  {
    id: 'era-guided-strike',
    name: '精准制导',
    summary: '攻击携带「标定」状态的目标时，伤害额外 +20% 并再削减目标 25% 剩余护甲。',
    group: 'attack',
    aiValue: { bonus: 0.1, tempoTilt: 0.25 },
    hooks: {
      armorPhase: [
        {
          stage: ARMOR_STAGE.postPierce,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            if ((c.foe.status?.['era-designated'] ?? 0) > 0) {
              c.armor = Math.floor(c.armor * 0.75);
            }
          },
        },
      ],
      damage: [
        {
          stage: DAMAGE_STAGE.attackMul,
          apply: (c) => {
            if (c.side !== 'attacker' || !c.foe) return;
            if ((c.foe.status?.['era-designated'] ?? 0) > 0) {
              c.damage = Math.round(c.damage * 1.2);
            }
          },
        },
      ],
    },
  },
  {
    id: 'era-sam-umbrella',
    name: '区域防空伞',
    summary: '为半径 2 内其他友方机动单位提供区域防空保护：受到空中单位攻击时，实际伤害 −20%。',
    group: 'defense',
    aiValue: { bonus: 0.12, tempoTilt: -0.25 },
  },
];

/* ================================================================== */
/* 5. 扩展级纯伤害钩子（标定全局远程协同 + 区域防空伞）                 */
/* ================================================================== */

export function eraArmsModifyDamage(c: DamageCtx): number {
  let dmg = c.damage;

  // 1) 「标定」目标受到 4 格以外的主动远程打击：全局伤害 +15%
  if (!c.isCounter && (c.defender.status?.['era-designated'] ?? 0) > 0) {
    if (distBetweenUnits(c.state, c.attacker, c.defender) >= 4) {
      dmg = Math.round(dmg * 1.15);
    }
  }

  // 2) 「区域防空伞」与「舰队护航」：为半径 2 内友军机动单位/舰船提供防空减伤（取最强的 20%，不叠加）
  const defType = c.state.unitTypes[c.defender.type];
  if (
    isAirborneRaw(c.state, c.attacker) &&
    dmg > c.armor &&
    defType &&
    defType.category !== 'building' &&
    defType.move > 0
  ) {
    const defenderIsShip = (defType.abilities ?? []).includes('naval-surface');
    const board = boardIdOf(c.defender);
    let sheltered = false;
    for (const u of unitsOnBoard(c.state, board)) {
      if (u.hp <= 0 || u.id === c.defender.id) continue;
      if (!sameTeam(c.state, u.owner, c.defender.owner)) continue;
      if (distBetweenUnits(c.state, u, c.defender) > 2) continue;
      if (hasAbilityRaw(c.state, u, 'era-sam-umbrella')) {
        sheltered = true;
        break;
      }
      if (defenderIsShip && hasAbilityRaw(c.state, u, 'era-escort-screen')) {
        sheltered = true;
        break;
      }
    }
    if (sheltered) {
      const eff = Math.max(0, dmg - c.armor);
      dmg = Math.max(c.armor, dmg - Math.round(eff * 0.2));
    }
  }

  return dmg;
}
