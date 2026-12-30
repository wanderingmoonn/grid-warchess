/** 真实走棋 → 玩家视图 → 交锋与行军。执行 node --experimental-strip-types scripts/tests/field-motion.test.ts */
import assert from 'node:assert/strict';
import { fresh, place } from './support.ts';
import { applyAction, applyUnitAiAction, simulateCombat, type ActionTrace } from '../../src/core/rules.ts';
import type { Action, GameState } from '../../src/core/types.ts';
import { playerView } from '../../src/core/fog.ts';
import { setModulesOf } from '../../src/core/armor.ts';
import { combatMotion, type CombatMotion } from '../../src/ui/combat-motion.ts';
import { paintAngledUnit } from '../../src/ui/angled-units.ts';
import { combatModel } from '../../src/ui/combat-art.ts';
import { actionFeedback, actionMovePath, combatResultCues, forecastCombat } from '../../src/ui/combat-feedback.ts';
import { volleyMotion } from '../../src/ui/combat-volley.ts';
import { encodeGameState } from '../../src/core/state-file.ts';

// 走到最终棋子画笔。上游武器和动作都正确时，绘制层仍可能错误地按机体重新选回默认动作。
function strokes(motion: CombatMotion): string {
  const ops: unknown[] = [];
  const ctx = new Proxy({}, {
    get: (_, key) => {
      if (key === 'measureText') return () => ({ width: 10 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
      return (...args: unknown[]) => ops.push([String(key), ...args]);
    },
    set: (_, key, value) => { ops.push([String(key), value]); return true; },
  }) as CanvasRenderingContext2D;
  for (const t of [0.35, 0.53, 0.75, 1]) {
    paintAngledUnit(ctx, {
      typeId: motion.attacker.type, owner: 'A', hp: 100, maxHp: 100,
      selected: false, target: false, isMine: true, dim: false, activity: 'ready',
      x: 56, y: 112, scale: 2, facing: 1, airborne: false,
      combat: { motion, elapsed: motion.msPerSecond * t, target: { x: 306, y: 112, scale: 2 }, defeated: false },
    });
  }
  return JSON.stringify(ops);
}

const packs = ['era-arms', 'naval', 'pack-contemporary', 'air', 'cultivation', 'fantasy', 'city-works'];
function arena(expansionIds: string[] = []) {
  const s = fresh({ startEra: 6, expansionIds });
  s.current = 'A';
  s.fog = false;
  s.units = [];
  for (const t of s.tiles) if (!t.cityId) t.terrain = 'plain';
  return s;
}

function resolve(s: GameState, action: Action, ai = false) {
  const trace: ActionTrace = {};
  const before = playerView(s, 'A');
  const raw = JSON.stringify(encodeGameState(s));
  const result = ai ? applyUnitAiAction(s, action, trace) : applyAction(s, action, 'A', trace);
  if (!result.ok) throw Error(result.reason);
  // 表现采集不能改变规则、存档、输入对象或网络返回形状。
  const control = ai ? applyUnitAiAction(s, action) : applyAction(s, action, 'A');
  assert.deepEqual(result, control);
  assert.equal(raw, JSON.stringify(encodeGameState(s)));
  const after = playerView(result.state, 'A');
  const path = actionMovePath(action, result.movePath);
  const defs = result.combatDefeats;
  const message = actionFeedback(before, after, action, defs, trace);
  const volley = volleyMotion(before, after, action, trace, 'earth', path, 'A');
  assert.equal(volleyMotion(before, after, action, trace, 'earth', path, 'A', undefined, 0), undefined);
  assert.equal(volleyMotion(before, after, action, trace, 'moon', path, 'A'), undefined);
  if (volley) {
    for (const pace of [180, 70]) {
      const fast = volleyMotion(before, after, action, trace, 'earth', path, 'A', path ? pace : undefined, pace);
      assert(fast && fast.durationMs <= pace + 1e-6);
      if (fast.march) assert(fast.impactMs >= fast.march.durationMs);
      for (const s of fast.shots) assert(Math.abs(s.startMs + s.motion.impactMs - fast.impactMs) < 1e-6);
      for (const v of fast.victims.values()) assert(v.injury.start + v.injury.duration <= fast.durationMs + 1e-6);
    }
  }
  return { before, after, path, trace, message, volley, defs };
}

function duel(left: string, right: string, gap: number, setup?: (s: GameState) => void) {
  const s = arena();
  const a = place(s, 'A', left, 6, 7);
  const b = place(s, 'B', right, 6 + gap, 7);
  setup?.(s);
  const act = { type: 'ATTACK', unitId: a.id, targetId: b.id } as const;
  const r = resolve(s, act);
  const { before, after, trace, defs } = r;
  const effect = combatMotion(before, after, act, 'earth', defs, undefined, trace);
  const remote = combatMotion(before, after, act, 'earth', defs);
  const cues = combatResultCues(before, after, act, defs, trace);
  assert(effect);
  assert.equal(!!effect.reply, !!trace.countered);
  assert.equal(!!remote?.reply, !!trace.countered);
  assert.equal(combatMotion(before, after, act, 'earth', defs, 0, trace), undefined);
  assert.equal(combatMotion(before, after, act, 'moon', defs, undefined, trace), undefined);
  assert.equal(forecastCombat(before, 'A', act)?.countered, !!trace.countered);
  if (effect.reply) {
    assert.equal(effect.reply.motion.attacker.id, b.id);
    assert.equal(effect.reply.motion.target?.id, a.id);
    assert(effect.reply.startMs > effect.impactMs);
    assert(effect.durationMs >= effect.reply.startMs + effect.reply.motion.durationMs);
    if (effect.counter) assert.equal(effect.counter.start, effect.reply.startMs + effect.reply.motion.impactMs);
  }
  return { ...r, effect, cues, act };
}

{
  const { effect } = duel('archer', 'archer', 2);
  assert.equal(effect.reply?.motion.kind, combatModel('archer')?.kind);
  assert(duel('militia', 'tank', 1).effect.counter?.fatal);
  assert(!duel('tank', 'militia', 1).effect.reply);
  assert(!duel('spearman', 'knight', 2).effect.reply);
  const still = duel('militia', 'militia', 1, (s) => { s.units[1]!.countersLeft = 0; });
  assert.equal(still.effect.reply, undefined);
  // 伪造一次仅损血的视图，模拟反伤。没有消耗反击次数时不能凭掉血画还手。
  still.after.state.units.find((t) => t.id === still.act.unitId)!.hp--;
  const hurt = combatMotion(still.before, still.after, still.act, 'earth', still.defs);
  assert(hurt?.counter && !hurt.reply);
  const stopped = duel('militia', 'militia', 1, (s) => {
    s.unitTypes.militia = { ...s.unitTypes.militia!, armor: s.unitTypes.tank!.maxHp };
  });
  assert(stopped.effect.reply && !stopped.effect.counter);
  assert.match(stopped.cues[1]!.text, /反击未减血/);
  const filter = duel('militia', 'militia', 1);
  filter.after.state.units = filter.after.state.units.filter((u) => u.id !== filter.act.targetId);
  assert.equal(combatMotion(filter.before, filter.after, filter.act, 'earth'), undefined);
  console.log('  ok   真实反击、无伤还手、次数用尽、射程外、阵亡、视野与反伤分开');
}

{
  for (const weapon of ['railgun', 'laserarray', 'ram']) {
    const s = arena(['pack-contemporary', 'armor-era7', 'armor-era8']);
    const u = place(s, 'A', 'armor_tower', 5, 7);
    const v = place(s, 'B', 'tank', weapon === 'ram' ? 7 : 9, 7);
    place(s, 'A', 'armor_fusion', 2, 5);
    if (weapon !== 'ram') setModulesOf(u, ['laserarray', 'railgun'], s);
    const act = { type: 'ATTACK', unitId: u.id, targetId: v.id, ...weapon === 'ram' ? {} : { weapon } } as const;
    const { trace, before, after, defs } = resolve(s, act);
    const m = combatMotion(before, after, act, 'earth', defs, undefined, trace);
    assert.equal(trace.weapon, weapon);
    assert.equal(m?.kind, combatModel('armor_w:' + weapon)?.kind);
    const base = combatModel(u.type);
    assert(base && m && base.kind !== m.kind);
    assert(strokes(m) !== strokes({ ...m, kind: base.kind }), weapon + ' 实际绘制不能退回机体动作');
  }
  const s = arena(['fantasy']);
  const king = place(s, 'A', 'dwarf-king', 6, 7);
  const target = place(s, 'B', 'tank', 9, 7);
  const cast = applyAction(s, { type: 'HERO_SKILL', unitId: king.id, skillId: 'throw-axe' });
  assert(cast.ok);
  const action = { type: 'ATTACK', unitId: king.id, targetId: target.id } as const;
  const out = resolve(cast.state, action);
  const throwing = combatMotion(out.before, out.after, action, 'earth', out.defs);
  const close = combatModel(king.type);
  assert(throwing && close && throwing.kind === combatModel('dwarf-king-throw')?.kind);
  assert(strokes(throwing) !== strokes({ ...throwing, kind: close.kind }));
  console.log('  ok   同一机体按实际消耗的武器绘制，投斧不沿用近战');
}

{
  const sample = arena(packs);
  const buildings = Object.values(sample.unitTypes).filter(d => (d.abilities ?? []).includes('reaction-shot') && d.id !== '__city__');
  let deaths = 0, hit = 0;
  for (const def of buildings) {
    const s = arena(packs);
    const a = place(s, 'A', 'militia', 6, 7);
    const b = place(s, 'B', def.id, 8, 7);
    if (def.id === 'cultivation-spirit-tower') b.attacksLeft = 5; // 已释放灵气
    const action = { type: 'MOVE', unitId: a.id, x: 7, y: 7 } as const;
    const { volley, trace, message } = resolve(s, action, true);
    assert.equal(volley?.shots[0].motion.attacker.id, b.id, def.id);
    assert.equal(volley?.shots[0].motion.kind, combatModel(def.id)?.kind);
    assert.equal(volley?.march?.id, a.id);
    assert(volley && volley.march && trace.volleys?.length);
    assert(volley.impactMs >= volley.march.durationMs);
    const victim = volley.victims.get(a.id);
    assert(victim && victim.unit.x === action.x && victim.unit.y === action.y);
    assert.match(message ?? '', /建筑射击/);
    if (victim.injury.fatal) {
      deaths++;
      assert.match(message ?? '', /阵亡/);
    } else hit++;
  }
  assert(deaths && hit);
  console.log('  ok   ' + buildings.length + ' 种建筑移动触发，含抵达后幸存与阵亡');
}

{
  const s = arena();
  const u = place(s, 'A', 'militia', 6, 7);
  const gun = place(s, 'B', 'tower', 9, 7);
  const act = { type: 'MOVE', unitId: u.id, x: 7, y: 7 } as const;
  assert(resolve(s, act).volley);
  s.fog = true;
  const concealed = resolve(s, act);
  assert(!concealed.volley);
  assert(!concealed.message?.includes(s.unitTypes[gun.type]!.name));
  place(s, 'A', 'scout', 8, 6);
  assert(resolve(s, act).volley);
  gun.acted = true;
  assert(!resolve(s, act).volley);
  gun.acted = false;
  const trace: ActionTrace = { countered: true, weapon: 'weapon' };
  const attack = { type: 'ATTACK', unitId: u.id, targetId: gun.id } as const;
  simulateCombat(s, attack, trace);
  assert(!trace.weapon && !trace.countered);
  const end = resolve(s, { type: 'END_TURN' });
  assert(end.volley?.shots.length && !end.volley.march);
  assert(!applyAction(s, { type: 'MOVE', unitId: u.id, x: -1, y: -1 }, undefined, end.trace).ok);
  assert(!end.trace.volleys);
  console.log('  ok   开雾不泄露塔位，闭雾正常播放，跨图、跳过动画及下一手不复用旧弹道');
}

{
  const s = arena();
  const u = place(s, 'A', 'tank', 6, 7);
  const ally = place(s, 'A', 'militia', 7, 8);
  place(s, 'B', 'tower', 9, 7);
  place(s, 'B', 'battery', 8, 7);
  const act = { type: 'MOVE', unitId: u.id, x: 7, y: 7 } as const;
  const { volley } = resolve(s, act);
  assert.equal(volley?.shooters.size, 2);
  assert(volley?.victims.has(ally.id));
  assert.equal(volley?.shots.filter(t => t.motion.target?.id === ally.id).length, 0);
  console.log('  ok   两塔共同反应，溅射不另画一发炮弹');
}
