/**
 * 主线第六章《最后一间工厂》（信息化时代）关卡校验与普通/三星全开实战通关测试。
 *
 * 每张图均以真实规则引擎 + 高级 AI（ai-v3）跑通普通难度与困难三星全开，
 * 校验流程时长适中、普通初见友好、三星全开有解且触发对应剧情与双结局事件。
 */
import { pathToFileURL } from 'node:url';
import { assert, stats, test } from './support.ts';
import { applyAction, attackableTargets, reachableTiles, siegeTargets } from '../../src/core/rules.ts';
import { applyLevelToConfig, levelById, validateLevel } from '../../src/core/level.ts';
import { earnedChallengeIds, evaluateChallenges, resolveLevelChallenges } from '../../src/core/level-challenges.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { aiNextAction } from '../../src/core/ai-v3.ts';
import { CHAPTERS } from '../../src/levels/chapters.ts';
import { lintChapters } from '../../src/core/chapter.ts';
import { briefingForLevel, briefingVictoryLine } from '../../src/ui/campaign-briefing.ts';
import { levelGoalDisplay } from '../../src/ui/level-goal-line.ts';
import type { Action, GameState, Unit } from '../../src/core/types.ts';

const CH6_IDS = [
  'level:main-ch6-blindspot',
  'level:main-ch6-airlift',
  'level:main-ch6-jamming',
  'level:main-ch6-triad',
  'level:main-ch6-factory',
] as const;

function startLevel(id: string, hard: boolean, seed = 42): GameState {
  const lv = levelById(id)!;
  const cfg = applyLevelToConfig(DEFAULT_CONFIG, lv);
  cfg.levelChallenges = hard ? resolveLevelChallenges(lv).map((c) => c.id) : [];
  return createMatch(cfg, seed);
}

function runEnemyTurn(s: GameState): GameState {
  let guard = 0;
  while (!s.winner && s.current !== 'A' && guard++ < 100) {
    const a = aiNextAction(s);
    if (!a) break;
    const r = applyAction(s, a);
    if (!r.ok) break;
    s = r.state;
  }
  if (!s.winner && s.current !== 'A') {
    const r = applyAction(s, { type: 'END_TURN' });
    if (r.ok) s = r.state;
  }
  return s;
}

function endPlayerTurn(s: GameState): GameState {
  if (s.winner || s.current !== 'A') return s;
  const r = applyAction(s, { type: 'END_TURN' });
  if (!r.ok) throw new Error('END_TURN failed: ' + r.reason);
  return runEnemyTurn(r.state);
}

function doAct(s: GameState, a: Action): GameState {
  const r = applyAction(s, a);
  return r.ok ? r.state : s;
}

function dist(x1: number, y1: number, x2: number, y2: number) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

function bestMoveNear(
  s: GameState,
  u: Unit,
  tx: number,
  ty: number,
  opts?: {
    avoidZone?: { x0: number; y0: number; x1: number; y1: number };
    minDistFrom?: Array<{ x: number; y: number; d: number }>;
    desiredDist?: number;
  },
): { x: number; y: number } | null {
  const cells = reachableTiles(s, u).keys();
  let best: { x: number; y: number; score: number } | null = null;
  for (const idx of cells) {
    const x = idx % s.w;
    const y = Math.floor(idx / s.w);
    if (opts?.avoidZone) {
      const z = opts.avoidZone;
      if (x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1) continue;
    }
    let bad = false;
    for (const m of opts?.minDistFrom ?? []) {
      if (dist(x, y, m.x, m.y) < m.d) { bad = true; break; }
    }
    if (bad) continue;
    const d = dist(x, y, tx, ty);
    const score = opts?.desiredDist != null ? -Math.abs(d - opts.desiredDist) * 10 - d : -d * 10;
    if (!best || score > best.score) best = { x, y, score };
  }
  return best ? { x: best.x, y: best.y } : null;
}

function moveAndAttack(s: GameState, u: Unit, gx: number, gy: number, targetPred?: (f: Unit) => boolean): GameState {
  let cur = s.units.find((x) => x.id === u.id && x.hp > 0);
  if (!cur) return s;
  if (!cur.moved) {
    const mv = bestMoveNear(s, cur, gx, gy);
    if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
  }
  cur = s.units.find((x) => x.id === u.id && x.hp > 0);
  if (cur && !cur.acted) {
    const foes = attackableTargets(s, cur).filter((f) => (targetPred ? targetPred(f) : true));
    if (foes[0]) s = doAct(s, { type: 'ATTACK', unitId: cur.id, targetId: foes[0].id });
  }
  return s;
}

/** 6-1 盲区 · 困难三星全开精算解法（隐身战机绕防空盲区 + 电子战机/特种/无人机协同收割，绝不杀防空营） */
function solve6_1Hard(seed = 42) {
  let s = startLevel('level:main-ch6-blindspot', true, seed);
  for (let round = 1; round <= 5 && !s.winner; round++) {
    const st = s.units.find((u) => u.owner === 'A' && u.type === 'af_stealth' && u.hp > 0);
    const uav = s.units.find((u) => u.owner === 'A' && u.type === 'cnt_uav' && u.hp > 0);
    const ew = s.units.find((u) => u.owner === 'A' && u.type === 'af_ew' && u.hp > 0);
    const specs = s.units.filter((u) => u.owner === 'A' && u.type === 'cnt_specops' && u.hp > 0);
    const northRadar = s.units.find((u) => u.owner === 'B' && u.type === 'radar_post' && u.y < 6 && u.hp > 0);
    const southRadar = s.units.find((u) => u.owner === 'B' && u.type === 'radar_post' && u.y >= 6 && u.hp > 0);
    const sams = s.units.filter((u) => u.owner === 'B' && u.type === 'cnt_sam' && u.hp > 0);
    const samAvoid = sams.map((sm) => ({ x: sm.x, y: sm.y, d: 7 }));

    // 电子战机先飞北盲区压制/补刀北雷达，随后南下补刀南雷达（始终离 SAM >= 7 格）
    if (ew) {
      const wp = round === 1 ? { x: 8, y: 0 }
        : northRadar ? { x: 18, y: 1 }
          : { x: 19, y: 12 };
      const mv = bestMoveNear(s, ew, wp.x, wp.y, { minDistFrom: samAvoid });
      if (mv) s = doAct(s, { type: 'MOVE', unitId: ew.id, x: mv.x, y: mv.y });
      const e2 = s.units.find((u) => u.id === ew.id && u.hp > 0);
      if (e2 && !e2.acted) {
        const tg = attackableTargets(s, e2).find((f) => f.type === 'radar_post');
        if (tg) s = doAct(s, { type: 'ATTACK', unitId: e2.id, targetId: tg.id });
      }
    }

    // 隐身战机：R1 飞至北盲区 I1(8,0)，R2 绕至 T2(19,1) 斩北雷达，R3/R4 飞至 T12(19,11) 斩南雷达
    if (st) {
      const wp = round === 1 ? { x: 8, y: 0 }
        : northRadar ? { x: 19, y: 1 }
          : { x: 19, y: 11 };
      const mv = bestMoveNear(s, st, wp.x, wp.y, { minDistFrom: samAvoid });
      if (mv) s = doAct(s, { type: 'MOVE', unitId: st.id, x: mv.x, y: mv.y });
      const st2 = s.units.find((u) => u.id === st.id && u.hp > 0);
      if (st2 && !st2.acted) {
        const tg = attackableTargets(s, st2).find((f) => f.type === 'radar_post');
        if (tg) s = doAct(s, { type: 'ATTACK', unitId: st2.id, targetId: tg.id });
      }
    }

    // 察打无人机避开 SAM 提供视野并补刀
    if (uav) {
      const wp = northRadar ? { x: 15, y: 0 } : { x: 19, y: 13 };
      const mv = bestMoveNear(s, uav, wp.x, wp.y, { minDistFrom: samAvoid });
      if (mv) s = doAct(s, { type: 'MOVE', unitId: uav.id, x: mv.x, y: mv.y });
      const u2 = s.units.find((u) => u.id === uav.id && u.hp > 0);
      if (u2 && !u2.acted) {
        const tg = attackableTargets(s, u2).find((f) => f.type === 'radar_post');
        if (tg) s = doAct(s, { type: 'ATTACK', unitId: u2.id, targetId: tg.id });
      }
    }

    // 自行榴弹炮沿南侧安全路跟进，必要时远程补刀南雷达（绝不溅射 SAM）
    const sph = s.units.find((u) => u.owner === 'A' && u.type === 'cnt_sph' && u.hp > 0);
    if (sph && southRadar) {
      const mv = bestMoveNear(s, sph, 9, 12);
      if (mv) s = doAct(s, { type: 'MOVE', unitId: sph.id, x: mv.x, y: mv.y });
      const s2 = s.units.find((u) => u.id === sph.id && u.hp > 0);
      if (s2 && !s2.acted) {
        const tg = attackableTargets(s, s2).find(
          (f) => f.type === 'radar_post' && sams.every((sm) => dist(sm.x, sm.y, f.x, f.y) > 2),
        );
        if (tg) s = doAct(s, { type: 'ATTACK', unitId: s2.id, targetId: tg.id });
      }
    }

    // 南北特种部队沿南北边林地渗透直取雷达站（绝不打 SAM）
    for (const sp of specs) {
      const targetR = sp.y < 7 ? (northRadar ?? southRadar) : (southRadar ?? northRadar);
      if (!targetR) continue;
      s = moveAndAttack(s, sp, targetR.x - 4, targetR.y, (f) => f.type === 'radar_post');
    }

    if (s.winner) break;
    s = endPlayerTurn(s);
  }
  return { s, earned: earnedChallengeIds(s, 'A'), evals: evaluateChallenges(s, 'A') };
}

/** 6-2b 静默走廊 · 困难三星全开解法（防空守城零伤 + 混编防过热 + 攻击机/电子战协同精斩双引导所） */
function solve6_2bHard(seed = 42) {
  let s = startLevel('level:main-ch6-jamming', true, seed);
  // R1 招募攻击机（620 金，一发 92 伤可单斩 90 血引导所），后续混编武装直升机/察打无人机（远程收残血引导所）/坦克防过热
  const recruitList = ['af_attack_jet', 'af_heli', 'cnt_uav', 'af_jet', 'cnt_mbt'];
  let rIdx = 0;

  for (let round = 1; round <= 12 && !s.winner; round++) {
    const myCity = s.cities.find((c) => c.owner === 'A' && !c.ruined);
    if (!s.winner && myCity) {
      const nextType = recruitList[rIdx % recruitList.length]!;
      const r = applyAction(s, { type: 'RECRUIT', cityId: myCity.id, unitType: nextType });
      if (r.ok) { s = r.state; rIdx++; }
    }

    const myUnits = s.units.filter((u) => u.owner === 'A' && u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
    myUnits.sort((a, b) => {
      const r = (t: string) => (t === 'af_ew' ? 0 : t === 'cnt_sam' ? 1 : t === 'cnt_atgm' ? 2 : t === 'cnt_mbt' ? 3 : t === 'cnt_sph' ? 4 : 5);
      return r(a.type) - r(b.type);
    });

    for (const u of myUnits) {
      if (s.winner) break;
      const cur = s.units.find((x) => x.id === u.id && x.hp > 0);
      if (!cur) continue;

      const bomber = s.units.find((x) => x.owner === 'B' && x.hp > 0 && x.type === 'af_strategic');
      const nearCityThreats = s.units
        .filter((x) => x.owner === 'B' && x.hp > 0 && (x.type === 'af_strategic' || x.type === 'af_attack_jet' || x.type === 'cnt_mbt' || x.type === 'af_heli' || x.type === 'cnt_uav' || x.y >= 10))
        .sort((a, b) => (a.type === 'af_strategic' ? -100 : 0) - (b.type === 'af_strategic' ? -100 : 0) || b.y - a.y);
      const spotters = s.units
        .filter((x) => x.owner === 'B' && x.hp > 0 && x.type === 'spotter_post')
        .sort((a, b) => a.x - b.x);
      const eastSam = s.units.find((x) => x.owner === 'B' && x.hp > 0 && x.type === 'cnt_sam');

      const isGroundGuard = ['cnt_sam', 'cnt_atgm', 'cnt_mbt', 'cnt_sph'].includes(cur.type);
      if (isGroundGuard) {
        const mbtThreat = s.units.find((x) => x.owner === 'B' && x.hp > 0 && x.type === 'cnt_mbt' && x.y >= 5);
        const tg = bomber ?? mbtThreat ?? nearCityThreats[0] ?? eastSam ?? spotters[0];
        if (!tg) continue;
        const prioRank = (a: Unit) => (a.type === 'af_strategic' ? 0 : a.type === 'cnt_mbt' ? 1 : a.type === 'af_attack_jet' ? 2 : a.type === 'cnt_uav' ? 3 : a.type === 'spotter_post' ? 4 : a.type === 'cnt_sam' ? 5 : 6);
        const inRange = attackableTargets(s, cur).sort((a, b) => prioRank(a) - prioRank(b) || b.y - a.y);
        if (inRange[0] && prioRank(inRange[0]) <= 5) {
          s = doAct(s, { type: 'ATTACK', unitId: cur.id, targetId: inRange[0].id });
        }
        const cur2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (cur2 && !cur2.moved) {
          const navX = (cur2.y > 12 && tg.y < 12) ? (tg.x < 6 ? 3 : tg.x > 13 ? 16 : 10) : tg.x;
          const navY = (cur2.y > 12 && tg.y < 12) ? 11 : tg.y;
          const mv = bestMoveNear(s, cur2, navX, navY, { desiredDist: (cur2.y > 12 && tg.y < 12) ? 0 : Math.max(1, (s.unitTypes[cur2.type]?.range ?? 5) - 2) });
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur2.id, x: mv.x, y: mv.y });
        }
        const cur3 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (cur3 && !cur3.acted) {
          const hit = attackableTargets(s, cur3).sort((a, b) => prioRank(a) - prioRank(b) || b.y - a.y)[0];
          if (hit) s = doAct(s, { type: 'ATTACK', unitId: cur3.id, targetId: hit.id });
        }
      } else if (cur.type === 'af_ew') {
        // R1-R2 在中场安全位待机，R3 起伴随攻击机压制 O4 防空营，不孤军送死
        const ewGoal = round <= 2 ? { x: 12, y: 10 } : (eastSam ?? spotters[0]);
        if (ewGoal) {
          const mv = bestMoveNear(s, cur, ewGoal.x, ewGoal.y, { desiredDist: round <= 2 ? 0 : 3 });
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        }
        const cur2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (cur2 && !cur2.acted) {
          const hit = attackableTargets(s, cur2).find((f) => f.type === 'spotter_post' || f.type === 'af_strategic');
          if (hit) s = doAct(s, { type: 'ATTACK', unitId: cur2.id, targetId: hit.id });
        }
      } else if (cur.type === 'af_jet') {
        // 喷气战机主责制空：R1 在河岸中场安全待机避开步坦协同集火，R2 起猎杀轰炸机/攻击机/直升机并斩西引导所 D3
        if (round === 1) {
          const mv = bestMoveNear(s, cur, 9, 11, { desiredDist: 0 });
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
          continue;
        }
        const airFoe = s.units.find((x) => x.owner === 'B' && x.hp > 0 && (x.type === 'af_strategic' || x.type === 'af_attack_jet' || x.type === 'af_heli'));
        const westSpot = spotters.find((sp) => sp.x < 10);
        const tg = airFoe ?? westSpot ?? spotters[0];
        if (!tg) continue;
        const sams = eastSam && tg.type !== 'af_strategic' ? [{ x: eastSam.x, y: eastSam.y, d: 7 }] : [];
        const mv = bestMoveNear(s, cur, tg.x, tg.y, { minDistFrom: sams, desiredDist: Math.max(1, (s.unitTypes[cur.type]?.range ?? 5) - 1) });
        if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        const cur2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (cur2 && !cur2.acted) {
          const foes = attackableTargets(s, cur2).sort((a, b) => {
            const rk = (t: string) => (t === 'af_strategic' ? 0 : t === 'af_attack_jet' ? 1 : t === 'af_heli' ? 2 : t === 'spotter_post' ? 3 : 6);
            return rk(a.type) - rk(b.type);
          });
          if (foes[0]) s = doAct(s, { type: 'ATTACK', unitId: cur2.id, targetId: foes[0].id });
        }
      } else {
        // 攻击机 / 隐身机 / 直升机：R2 停在河岸南侧安全位 P15(15,14)，R3 借电子战压制一步切入 P6(15,5) 单斩 P3，随后西转斩 D3！
        const eastSpot = spotters.find((sp) => sp.x >= 10);
        const westSpot = spotters.find((sp) => sp.x < 10);
        const tg = (round === 2 && cur.type === 'af_attack_jet'
          ? { x: 15, y: 14, type: 'wp' }
          : (eastSpot ?? westSpot ?? bomber ?? nearCityThreats[0]));
        if (!tg) continue;
        const sams = (eastSam && tg.x < 10) ? [{ x: eastSam.x, y: eastSam.y, d: 7 }] : [];
        const mv = bestMoveNear(s, cur, tg.x, tg.y, { minDistFrom: sams, desiredDist: tg.type === 'wp' ? 0 : Math.max(1, (s.unitTypes[cur.type]?.range ?? 4) - 1) });
        if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        const cur2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (cur2 && !cur2.acted) {
          const foes = attackableTargets(s, cur2).sort((a, b) => {
            const rk = (t: string) => (t === 'spotter_post' ? 0 : t === 'af_strategic' ? 1 : t === 'cnt_sam' ? 2 : 5);
            return rk(a.type) - rk(b.type) || a.hp - b.hp;
          });
          if (foes[0] && (tg.type !== 'wp' || foes[0].type === 'af_strategic')) {
            s = doAct(s, { type: 'ATTACK', unitId: cur2.id, targetId: foes[0].id });
          }
        }
      }
    }

    if (s.winner) break;
    s = endPlayerTurn(s);
  }
  return { s, earned: earnedChallengeIds(s, 'A'), evals: evaluateChallenges(s, 'A') };
}

/** 6-4 最后一间工厂 · 困难三星全开解法（两翼分兵压血 + 预警机/电子战协同 + 同回合双频同断） */
function solve6_4Hard(seed = 42) {
  let s = startLevel('level:main-ch6-factory', true, seed);
  let recDone = false;
  for (let round = 1; round <= 7 && !s.winner; round++) {
    const nodes = s.units.filter((u) => u.owner === 'B' && u.type === 'freq_node' && u.hp > 0);
    const westNode = nodes.find((n) => n.x < 10);
    const eastNode = nodes.find((n) => n.x >= 10);
    // 只有当东西两座节点都已压到斩杀线（<= 95 HP），且我方东西两侧各有至少一名可攻击单位在近旁时，才开启同回合双杀！
    const westReady = westNode && westNode.hp <= 95 && s.units.some((u) => u.owner === 'A' && u.hp > 0 && u.type !== 'af_awacs' && dist(u.x, u.y, westNode.x, westNode.y) <= (s.unitTypes[u.type]?.move ?? 3) + (s.unitTypes[u.type]?.range ?? 4));
    const eastReady = eastNode && eastNode.hp <= 95 && s.units.some((u) => u.owner === 'A' && u.hp > 0 && u.type !== 'af_awacs' && dist(u.x, u.y, eastNode.x, eastNode.y) <= (s.unitTypes[u.type]?.move ?? 3) + (s.unitTypes[u.type]?.range ?? 4));
    const syncKillNow = nodes.length === 2 && Boolean(westReady && eastReady);

    const myUnits = s.units.filter((u) => u.owner === 'A' && u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
    // 先动电子战机和预警机，再动隐身战机/攻击机，最后地面部队补刀收割
    myUnits.sort((a, b) => {
      const r = (t: string) => (t === 'af_ew' ? 0 : t === 'af_awacs' ? 1 : t === 'af_stealth' ? 2 : t === 'af_attack_jet' ? 3 : 5);
      return r(a.type) - r(b.type);
    });

    for (const u of myUnits) {
      if (s.winner) break;
      const cur = s.units.find((x) => x.id === u.id && x.hp > 0);
      if (!cur) continue;
      // 东西分兵：优先同步削弱未达斩杀线的那一侧；两侧都进斩杀线后各司其职同回合斩杀！
      const assignedNode = (() => {
        if (westNode && eastNode) {
          if (!syncKillNow) {
            if (westNode.hp <= 95 && eastNode.hp > 95 && ['af_stealth', 'af_attack_jet', 'af_ew', 'af_awacs'].includes(cur.type)) return eastNode;
            if (eastNode.hp <= 95 && westNode.hp > 95 && ['af_stealth', 'af_attack_jet', 'af_ew', 'af_awacs'].includes(cur.type)) return westNode;
          }
          if (cur.type === 'af_stealth') return westNode;
          if (cur.type === 'af_attack_jet') return eastNode;
          return cur.x < 10 ? westNode : eastNode;
        }
        return westNode ?? eastNode;
      })();

      if (cur.type === 'af_awacs') {
        const anchor = s.units.find((x) => x.owner === 'A' && x.hp > 0 && x.x < 10 && (x.type === 'cnt_mbt' || x.type === 'af_stealth'))
          ?? s.units.find((x) => x.owner === 'A' && x.hp > 0 && (x.type === 'af_attack_jet' || x.type === 'af_stealth' || x.type === 'cnt_mbt'));
        if (anchor) {
          const mv = bestMoveNear(s, cur, anchor.x, anchor.y, { desiredDist: 2 });
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        }
        continue;
      }

      if (cur.type === 'af_ew' && assignedNode) {
        const ewTarget = syncKillNow && westNode && eastNode
          ? (westNode.hp >= eastNode.hp ? westNode : eastNode)
          : assignedNode;
        const mv = bestMoveNear(s, cur, ewTarget.x, ewTarget.y, { desiredDist: 3 });
        if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        const e2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (e2 && !e2.acted) {
          const fn = attackableTargets(s, e2).find((f) => f.type === 'freq_node' && (syncKillNow || f.hp > 85));
          if (fn) s = doAct(s, { type: 'ATTACK', unitId: e2.id, targetId: fn.id });
        }
        continue;
      }

      // 同步总攻回合时：若某一侧节点已被炸毁，剩余未行动单位立即转向仅存的那座节点补刀！
      const liveNodesNow = s.units.filter((x) => x.owner === 'B' && x.type === 'freq_node' && x.hp > 0);
      const goal = (liveNodesNow.length === 1 ? liveNodesNow[0] : assignedNode) ?? s.units.find((x) => x.owner === 'B' && x.hp > 0 && x.type !== 'factory_core');
      if (goal && !cur.moved) {
        const rng = s.unitTypes[cur.type]?.range ?? 4;
        const mv = bestMoveNear(s, cur, goal.x, goal.y, { desiredDist: Math.max(1, rng - 1) });
        if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
      }

      const cur2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
      if (cur2 && !cur2.acted) {
        const foes = attackableTargets(s, cur2).filter((f) => f.type !== 'factory_core');
        const safeFoes = foes.filter((f) => {
          if (f.type !== 'freq_node') return true;
          const liveNodes = s.units.filter((x) => x.owner === 'B' && x.type === 'freq_node' && x.hp > 0);
          if (liveNodes.length < 2) return true; // 另一座已经在本回合炸了，立刻补刀收尾！
          if (syncKillNow) return true;
          // 另一座血还高时，若这一发可能直接斩杀当前节点则先控血不打
          const est = Math.max(1, (s.unitTypes[cur2.type]?.atk ?? 60) * 1.25 - 10);
          return f.hp > est + 10;
        });
        safeFoes.sort((a, b) => {
          const score = (f: Unit) => (f.type === 'freq_node' ? 0 : f.type === 'cnt_sam' ? 1 : f.type === 'af_stealth' ? 2 : f.type === 'af_ew' ? 3 : 5);
          return score(a) - score(b) || a.hp - b.hp;
        });
        if (safeFoes[0]) s = doAct(s, { type: 'ATTACK', unitId: cur2.id, targetId: safeFoes[0].id });
      }
    }

    // 编制上限 9（开局 8 人）：补 1 架攻击机定向支援东翼！
    if (!s.winner && !recDone) {
      const myCity = s.cities.find((c) => c.owner === 'A' && !c.ruined);
      if (myCity) {
        const r = applyAction(s, { type: 'RECRUIT', cityId: myCity.id, unitType: 'af_attack_jet' });
        if (r.ok) { s = r.state; recDone = true; }
      }
    }

    if (s.winner) break;
    s = endPlayerTurn(s);
  }
  return { s, earned: earnedChallengeIds(s, 'A'), evals: evaluateChallenges(s, 'A') };
}

interface PlayOpts {
  priorityTypes?: string[];
  forbiddenKillTypes?: string[];
  keepAwacsSafe?: boolean;
  preferAttackJetKills?: boolean;
  focusCity?: boolean;
  airliftPlan?: boolean;
  syncKillType?: string;
  recruitOrder?: string[];
  defendOnly?: boolean;
}

function playLevel(id: string, hard: boolean, maxRounds: number, opts: PlayOpts, seed = 42) {
  let s = startLevel(id, hard, seed);
  let recIdx = 0;

  for (let round = 1; round <= maxRounds && !s.winner; round++) {
    // 1) 6-2a 重型运输机空降逻辑：先打空/压制北防空，装齐特种+工程兵后直飞中继站内部 (Q7 / P7) 卸载
    if (opts.airliftPlan) {
      // 先让战斗机/直升机/电子战机/火炮行动清开空降走廊
      const escorts = s.units.filter(
        (u) => u.owner === 'A' && u.hp > 0 && ['af_ew', 'af_attack_jet', 'af_heli', 'cnt_sph'].includes(u.type),
      );
      escorts.sort((a, b) => (a.type === 'af_ew' ? -1 : b.type === 'af_ew' ? 1 : 0));
      for (const u of escorts) {
        if (s.winner) break;
        const cur = s.units.find((x) => x.id === u.id && x.hp > 0);
        if (!cur) continue;
        const foes = s.units.filter((x) => x.owner === 'B' && x.hp > 0 && !(opts.forbiddenKillTypes ?? []).includes(x.type));
        const prio = foes.filter((f) => (opts.priorityTypes ?? []).includes(f.type));
        const tg = (prio[0] ?? foes[0]);
        if (cur.type === 'af_ew') {
          const sam = s.units.find((x) => x.owner === 'B' && x.hp > 0 && x.type === 'cnt_sam');
          if (sam) {
            const mv = bestMoveNear(s, cur, sam.x, sam.y, { desiredDist: 3 });
            if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
          }
        } else if (tg) {
          const mv = bestMoveNear(s, cur, tg.x, tg.y, { desiredDist: Math.max(1, (s.unitTypes[cur.type]?.range ?? 4) - 1) });
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        }
        const cur2 = s.units.find((x) => x.id === cur.id && x.hp > 0);
        if (cur2 && !cur2.acted) {
          const atkFoes = attackableTargets(s, cur2).filter((f) => !(opts.forbiddenKillTypes ?? []).includes(f.type));
          atkFoes.sort((a, b) => {
            const ia = (opts.priorityTypes ?? []).indexOf(a.type);
            const ib = (opts.priorityTypes ?? []).indexOf(b.type);
            return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
          });
          if (atkFoes[0]) s = doAct(s, { type: 'ATTACK', unitId: cur2.id, targetId: atkFoes[0].id });
        }
      }

      const tr = s.units.find((u) => u.owner === 'A' && u.type === 'af_heavy_transport' && u.hp > 0);
      if (tr) {
        const cargo = tr.cargo ?? [];
        const hasSpec = cargo.some((c) => c.type === 'cnt_specops');
        const hasSap = cargo.some((c) => c.type === 'ct_sapper');
        const inRelay = (t: string) =>
          s.units.some((u) => u.owner === 'A' && u.type === t && u.hp > 0 && u.x >= 15 && u.x <= 17 && u.y >= 5 && u.y <= 7);

        if (!tr.acted && !hasSpec && !inRelay('cnt_specops')) {
          const sp = s.units.find((u) => u.owner === 'A' && u.type === 'cnt_specops' && u.hp > 0 && dist(u.x, u.y, tr.x, tr.y) === 1);
          if (sp) s = doAct(s, { type: 'LOAD', unitId: tr.id, cargoId: sp.id });
        } else if (!tr.acted && !hasSap && !inRelay('ct_sapper')) {
          const sap = s.units.find((u) => u.owner === 'A' && u.type === 'ct_sapper' && u.hp > 0 && dist(u.x, u.y, tr.x, tr.y) === 1);
          if (sap) s = doAct(s, { type: 'LOAD', unitId: tr.id, cargoId: sap.id });
        }
        const trNow = s.units.find((u) => u.id === tr.id && u.hp > 0);
        if (trNow) {
          const cNow = trNow.cargo ?? [];
          const readyToFly = (cNow.some((c) => c.type === 'cnt_specops') || inRelay('cnt_specops')) &&
            (cNow.some((c) => c.type === 'ct_sapper') || inRelay('ct_sapper'));
          if (readyToFly && !trNow.moved && dist(trNow.x, trNow.y, 16, 6) > 1) {
            const mv = bestMoveNear(s, trNow, 16, 6);
            if (mv) s = doAct(s, { type: 'MOVE', unitId: trNow.id, x: mv.x, y: mv.y });
          }
          const trAfter = s.units.find((u) => u.id === tr.id && u.hp > 0);
          if (trAfter && !trAfter.acted && (trAfter.cargo?.length ?? 0) > 0) {
            for (const c of trAfter.cargo ?? []) {
              let unloaded = false;
              for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
                const ux = trAfter.x + dx;
                const uy = trAfter.y + dy;
                if (ux >= 15 && ux <= 17 && uy >= 5 && uy <= 7) {
                  const r = applyAction(s, { type: 'UNLOAD', unitId: trAfter.id, cargoId: c.id, x: ux, y: uy });
                  if (r.ok) { s = r.state; unloaded = true; break; }
                }
              }
              if (unloaded) break;
            }
          }
        }
      }

      if (s.winner) break;
      s = endPlayerTurn(s);
      continue;
    }

    const myUnits = s.units.filter((u) => u.owner === 'A' && u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
    const orderRank = (u: Unit) => {
      if (u.type === 'af_ew') return 0;
      if (u.type === 'af_awacs') return 1;
      if (u.type === 'cnt_uav') return 2;
      if (opts.preferAttackJetKills && u.type === 'af_attack_jet') return 3;
      return 10;
    };
    myUnits.sort((a, b) => orderRank(a) - orderRank(b));

    const tryAttack = (u: Unit): boolean => {
      const cur = s.units.find((x) => x.id === u.id && x.hp > 0);
      if (!cur || cur.acted) return false;
      const foes = attackableTargets(s, cur)
        .filter((f) => !(opts.forbiddenKillTypes ?? []).includes(f.type));

      const syncType = opts.syncKillType;
      const scored = foes.map((f) => {
        let sc = 50;
        const priIdx = (opts.priorityTypes ?? []).indexOf(f.type);
        if (priIdx >= 0) sc += (130 - priIdx * 20);
        if (f.type === 'af_strategic') sc += 250;
        if (f.type === 'cnt_sam') sc += 45;
        if (f.type === 'af_jet' || f.type === 'af_stealth' || f.type === 'af_attack_jet') sc += 40;
        if (cur.type === 'cnt_sam' && (s.unitTypes[f.type]?.abilities ?? []).includes('fly-over')) sc += 90;
        if (cur.type === 'af_jet' && (s.unitTypes[f.type]?.abilities ?? []).includes('fly-over')) sc += 90;
        sc += Math.max(0, 100 - f.hp) * 0.4;
        if (syncType && f.type === syncType) {
          const allSync = s.units.filter((x) => x.owner === 'B' && x.type === syncType && x.hp > 0);
          if (allSync.length === 2) {
            const other = allSync.find((x) => x.id !== f.id)!;
            const estDmg = Math.max(1, (s.unitTypes[cur.type]?.atk ?? 50) - (s.unitTypes[f.type]?.armor ?? 10) + 18);
            if (f.hp <= estDmg && other.hp > 90) sc -= 600;
          }
        }
        if ((s.unitTypes[cur.type]?.splash ?? 0) > 0 && (opts.forbiddenKillTypes?.length ?? 0) > 0) {
          const sp = s.unitTypes[cur.type]!.splash!;
          const nearForb = s.units.some(
            (x) => x.owner === 'B' && x.hp > 0 && (opts.forbiddenKillTypes ?? []).includes(x.type) && dist(x.x, x.y, f.x, f.y) <= sp,
          );
          if (nearForb) sc -= 1000;
        }
        if (opts.preferAttackJetKills && cur.type !== 'af_attack_jet' && f.hp <= 75) sc -= 45;
        if (opts.preferAttackJetKills && cur.type === 'af_attack_jet' && f.hp <= 85) sc += 90;
        return { f, sc };
      });
      // 若主攻敌城且敌城已在射程内、且没有高危敌军（防空/战机/协调所），优先直接破城而不是反复清民兵牧民！
      if (opts.focusCity) {
        const urgentFoe = foes.some((f) => ['af_jet', 'cnt_sam', 'coord_hq', 'cnt_bunker'].includes(f.type));
        if (!urgentFoe) {
          for (const c of siegeTargets(s, cur)) {
            if (c.owner === 'B' && !c.ruined) {
              const r = applyAction(s, { type: 'SIEGE', unitId: cur.id, cityId: c.id });
              if (r.ok) { s = r.state; return true; }
            }
          }
        }
      }
      scored.sort((a, b) => b.sc - a.sc);
      if (scored[0] && scored[0].sc > -200) {
        const r = applyAction(s, { type: 'ATTACK', unitId: cur.id, targetId: scored[0].f.id });
        if (r.ok) { s = r.state; return true; }
      }
      if (opts.focusCity) {
        for (const c of siegeTargets(s, cur)) {
          if (c.owner === 'B' && !c.ruined) {
            const r = applyAction(s, { type: 'SIEGE', unitId: cur.id, cityId: c.id });
            if (r.ok) { s = r.state; return true; }
          }
        }
      }
      return false;
    };

    for (const u of myUnits) {
      if (s.winner) break;
      const cur = s.units.find((x) => x.id === u.id && x.hp > 0);
      if (!cur) continue;

      const foes = s.units.filter((x) => x.owner === 'B' && x.hp > 0 && !(opts.forbiddenKillTypes ?? []).includes(x.type));
      let goalX = Math.floor(s.w * 0.5);
      let goalY = Math.floor(s.h * 0.3);
      const prioFoes = foes.filter((f) => (opts.priorityTypes ?? []).includes(f.type));
      if (opts.defendOnly) {
        const myCity = s.cities.find((c) => c.owner === 'A' && !c.ruined);
        const nearFoes = foes.slice().sort((a, b) =>
          dist(a.x, a.y, myCity?.x ?? 9, myCity?.y ?? 16) - dist(b.x, b.y, myCity?.x ?? 9, myCity?.y ?? 16));
        if (nearFoes[0]) { goalX = nearFoes[0].x; goalY = Math.max(12, nearFoes[0].y); }
      } else if (prioFoes.length > 0) {
        if (opts.syncKillType) {
          const syncs = prioFoes.filter((f) => f.type === opts.syncKillType);
          if (syncs.length === 2) {
            // Split West units to West node and East units to East node, unless one is already primed low (<85 HP)
            const west = syncs[0]!.x < syncs[1]!.x ? syncs[0]! : syncs[1]!;
            const east = syncs[0]!.x < syncs[1]!.x ? syncs[1]! : syncs[0]!;
            const pick = (west.hp <= 85 && east.hp > 85) ? east
              : (east.hp <= 85 && west.hp > 85) ? west
                : (cur.x < s.w / 2 ? west : east);
            goalX = pick.x;
            goalY = pick.y;
          } else {
            prioFoes.sort((a, b) => dist(cur.x, cur.y, a.x, a.y) - dist(cur.x, cur.y, b.x, b.y));
            goalX = prioFoes[0]!.x;
            goalY = prioFoes[0]!.y;
          }
        } else {
          // Always prioritize highest priority type first (e.g. af_strategic, then spotter_post)
          prioFoes.sort((a, b) => {
            const ia = (opts.priorityTypes ?? []).indexOf(a.type);
            const ib = (opts.priorityTypes ?? []).indexOf(b.type);
            if (ia !== ib) return ia - ib;
            return dist(cur.x, cur.y, a.x, a.y) - dist(cur.x, cur.y, b.x, b.y);
          });
          goalX = prioFoes[0]!.x;
          goalY = prioFoes[0]!.y;
        }
      } else if (opts.focusCity) {
        const ec = s.cities.find((c) => c.owner === 'B' && !c.ruined);
        if (ec) { goalX = ec.x; goalY = ec.y; }
      } else if (foes.length > 0) {
        foes.sort((a, b) => dist(cur.x, cur.y, a.x, a.y) - dist(cur.x, cur.y, b.x, b.y));
        goalX = foes[0]!.x;
        goalY = foes[0]!.y;
      }

      if (cur.type === 'af_awacs') {
        const allies = s.units.filter((x) => x.owner === 'A' && x.hp > 0 && x.id !== cur.id && (x.type === 'af_attack_jet' || x.type === 'cnt_destroyer' || x.type === 'cnt_mbt'));
        if (allies.length > 0) {
          const lead = allies[0]!;
          const sams = s.units.filter((x) => x.owner === 'B' && x.hp > 0 && (x.type === 'cnt_sam' || x.type === 'af_jet' || x.type === 'af_heli' || x.type === 'cnt_bunker'));
          const minDistFrom = opts.keepAwacsSafe ? sams.map((sm) => ({ x: sm.x, y: sm.y, d: sm.type === 'cnt_bunker' ? 7 : 8 })) : [];
          const mv = bestMoveNear(s, cur, lead.x, lead.y, { minDistFrom, desiredDist: 2 })
            ?? bestMoveNear(s, cur, 2, 10);
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        }
        continue;
      }
      if (cur.type === 'af_ew') {
        const targetJam = s.units.find((x) => x.owner === 'B' && x.hp > 0 && (x.type === 'cnt_sam' || (opts.priorityTypes ?? []).includes(x.type)));
        if (targetJam) {
          const mv = bestMoveNear(s, cur, targetJam.x, targetJam.y, { desiredDist: 3 });
          if (mv) s = doAct(s, { type: 'MOVE', unitId: cur.id, x: mv.x, y: mv.y });
        }
        tryAttack(cur);
        continue;
      }

      const attackedBefore = tryAttack(cur);
      const after1 = s.units.find((x) => x.id === cur.id && x.hp > 0);
      if (after1 && !after1.moved) {
        const rng = s.unitTypes[after1.type]?.range ?? 1;
        const desiredDist = Math.max(1, rng - 1);
        const minDistFrom = opts.preferAttackJetKills && after1.type === 'af_attack_jet'
          ? s.units
              .filter((x) => x.owner === 'B' && x.hp > 0 && x.type === 'cnt_bunker')
              .map((b) => ({ x: b.x, y: b.y, d: 6 }))
          : undefined;
        const mv = bestMoveNear(s, after1, goalX, goalY, { minDistFrom, desiredDist })
          ?? bestMoveNear(s, after1, goalX, goalY, { desiredDist });
        if (mv) s = doAct(s, { type: 'MOVE', unitId: after1.id, x: mv.x, y: mv.y });
      }
      if (!attackedBefore) tryAttack(cur);
    }

    if (!s.winner && opts.recruitOrder?.length) {
      const myCity = s.cities.find((c) => c.owner === 'A' && !c.ruined);
      if (myCity) {
        for (let tries = 0; tries < 2; tries++) {
          const t = opts.recruitOrder[recIdx % opts.recruitOrder.length]!;
          const r = applyAction(s, { type: 'RECRUIT', cityId: myCity.id, unitType: t });
          if (r.ok) { s = r.state; recIdx++; } else break;
        }
      }
    }

    if (s.winner) break;
    s = endPlayerTurn(s);
  }

  return {
    s,
    earned: earnedChallengeIds(s, 'A'),
    evals: evaluateChallenges(s, 'A'),
  };
}

export function runMainCh6Tests() {
  console.log('\n主线第六章《最后一间工厂》（信息化时代）测试');

  test('五张关卡结构、章节连线、简报肖像与目标栏均完整有效', () => {
    assert.deepEqual(lintChapters(CHAPTERS), []);
    for (const id of CH6_IDS) {
      const lv = levelById(id);
      assert.ok(lv, `应能找到关卡 ${id}`);
      const v = validateLevel(lv!);
      assert.ok(v.ok, `${id} 校验失败: ${v.ok ? '' : v.errors.join('; ')}`);
      assert.equal(lv!.challenges?.length, 3, `${id} 应有 3 项困难词条`);
      const br = briefingForLevel(id);
      assert.ok(br && br.theme === 'info', `${id} 应有信息化主题简报`);
      const s = startLevel(id, true, 42);
      const disp = levelGoalDisplay(s, 'A');
      assert.ok(disp.goalLine.length > 0, `${id} 顶栏目标不应为空`);
    }
  });

  test('6-1「盲区」：普通与困难三星全开（绕开防空伞 + 轻装 + 5 轮）均可通关', () => {
    for (const seed of [42, 7, 108]) {
      const norm = playLevel('level:main-ch6-blindspot', false, 8, { priorityTypes: ['radar_post', 'cnt_sam'] }, seed);
      const hard = solve6_1Hard(seed);
      assert.equal(norm.s.winner, 'A', `6-1 普通难度(seed=${seed})应顺利通关`);
      assert.equal(hard.s.winner, 'A', `6-1 三星困难(seed=${seed})应能通关`);
      assert.equal(hard.earned.length, 3, `6-1 三星全开(seed=${seed})应拿满 3 星`);
    }
  });

  test('6-2a「空降窗口」：普通拉闸与困难三星全开（带电 + 纯空投 + 无火炮 5 轮）均可通关', () => {
    for (const seed of [42, 7, 108]) {
      const norm = playLevel('level:main-ch6-airlift', false, 8, { priorityTypes: ['power_box', 'cnt_sam', 'cnt_mechinf'], airliftPlan: true }, seed);
      const hard = playLevel('level:main-ch6-airlift', true, 6, { priorityTypes: ['cnt_sam', 'cnt_mechinf'], forbiddenKillTypes: ['power_box'], airliftPlan: true }, seed);
      assert.equal(norm.s.winner, 'A', `6-2a 普通难度(seed=${seed})应顺利通关`);
      assert.ok(norm.s.levelState?.fired.includes('power-cut'), `6-2a 普通拉闸(seed=${seed})应触发 power-cut`);
      assert.equal(hard.s.winner, 'A', `6-2a 三星困难(seed=${seed})应能通关`);
      assert.equal(hard.earned.length, 3, `6-2a 三星全开(seed=${seed})应拿满 3 星`);
    }
  });

  test('6-2b「静默走廊」：普通守城与困难三星全开（禁守反推 + 过热 + 轰炸机扑城无损）均可通关', () => {
    for (const seed of [42, 7, 108]) {
      const norm = playLevel('level:main-ch6-jamming', false, 9, { defendOnly: true, priorityTypes: ['af_attack_jet', 'cnt_mbt'], recruitOrder: ['cnt_sam', 'cnt_atgm', 'cnt_mbt'] }, seed);
      const hard = solve6_2bHard(seed);
      assert.equal(norm.s.winner, 'A', `6-2b 普通守城(seed=${seed})应顺利通关`);
      assert.equal(hard.s.winner, 'A', `6-2b 三星反推(seed=${seed})应能通关`);
      assert.equal(hard.earned.length, 3, `6-2b 三星全开(seed=${seed})应拿满 3 星`);
    }
  });

  test('6-3「海空铁幕」：普通与困难三星全开（断桥 + 攻击机居首 + 盲雾护预警）均可通关', () => {
    for (const seed of [42, 7, 108]) {
      const norm = playLevel('level:main-ch6-triad', false, 12, { priorityTypes: ['af_jet', 'coord_hq', 'cnt_sam', 'cnt_bunker'], focusCity: true, keepAwacsSafe: true, recruitOrder: ['af_attack_jet', 'cnt_mbt', 'cnt_destroyer'] }, seed);
      const hard = playLevel('level:main-ch6-triad', true, 12, { priorityTypes: ['af_jet', 'coord_hq', 'cnt_sam', 'cnt_bunker'], focusCity: true, keepAwacsSafe: true, preferAttackJetKills: true, recruitOrder: ['af_attack_jet', 'af_attack_jet', 'af_jet'] }, seed);
      assert.equal(norm.s.winner, 'A', `6-3 普通难度(seed=${seed})应顺利通关`);
      assert.equal(hard.s.winner, 'A', `6-3 三星困难(seed=${seed})应能通关`);
      assert.equal(hard.earned.length, 3, `6-3 三星全开(seed=${seed})应拿满 3 星`);
    }
  });

  test('6-4「最后一间工厂」：普通正面拆核与困难三星全开（双频同断真结局 + 限编制 + 7 轮）均可通关', () => {
    const br = briefingForLevel('level:main-ch6-factory')!;
    for (const seed of [42, 7, 108]) {
      const norm = playLevel('level:main-ch6-factory', false, 10, { priorityTypes: ['factory_core', 'overseer_mbt', 'af_jet', 'cnt_bunker'], recruitOrder: ['af_attack_jet', 'cnt_mbt', 'cnt_sph'] }, seed);
      const hard = solve6_4Hard(seed);
      assert.equal(norm.s.winner, 'A', `6-4 普通拆核(seed=${seed})应顺利通关`);
      assert.ok(norm.s.levelState?.fired.includes('core-wrecked'), `6-4 普通拆核(seed=${seed})应走核心爆破结局`);
      assert.equal(hard.s.winner, 'A', `6-4 三星双频停机(seed=${seed})应能通关`);
      assert.equal(hard.earned.length, 3, `6-4 三星全开(seed=${seed})应拿满 3 星`);
      assert.ok(briefingVictoryLine(br, hard.s.levelState?.fired).includes('停机锁'), '双频同断应触发真结局评语');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMainCh6Tests();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项`);
  process.exit(stats.failed ? 1 : 0);
}
