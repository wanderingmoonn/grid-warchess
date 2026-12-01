/**
 * 临时诊断：帝骸渡关卡里仙帝到底在干什么。
 * 用法：node --experimental-strip-types scripts/tmp-diag-emperor.ts [v1|v3]
 */
import { applyAction } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { LEVELS } from '../src/core/level.ts';
import { EMPEROR, SLUMBER } from '../src/core/dark-turmoil-packs.ts';
import { unitAiOf } from '../src/core/unit-ai.ts';
import type { GameState } from '../src/core/types.ts';

const which = (process.argv[2] ?? 'v3') as 'v1' | 'v3';
const { aiNextAction } =
  which === 'v1'
    ? await import('../src/core/ai.ts')
    : await import('../src/core/ai-v3.ts');

const level = LEVELS.find((l) => l.id === 'level:bone-sea')!;
let s: GameState = createMatch(
  { ...DEFAULT_CONFIG, level, expansionIds: ['dark-turmoil', 'cultivation', 'era-arms', 'naval', 'air'] } as never,
  1234,
);

const empStart = s.units.find((u) => u.type === EMPEROR)!;
const home = s.units.find((u) => u.type === SLUMBER)!;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

console.log(`引擎=${which}`);
console.log(`仙帝 ${empStart.x},${empStart.y} | 沉眠地 ${home.x},${home.y} 距离 ${dist(empStart, home)}`);
console.log(`aiProfile=${s.unitTypes[EMPEROR].aiProfile} autonomy=${s.unitTypes[EMPEROR].aiAutonomy}`);
console.log(`unitAiOf → ${unitAiOf(s, empStart)?.profile.id ?? 'null'}`);
console.log('');

let guard = 0;
let lastTurn = 0;
while (guard++ < 200 && !s.winner) {
  const me = s.current;
  const turn = s.turn;
  const e = s.units.find((u) => u.type === EMPEROR && u.hp > 0);

  if (me === 'C' && e && turn !== lastTurn) {
    lastTurn = turn;
    console.log(
      `T${turn} [C] 仙帝 ${e.x},${e.y} 血${Math.round(e.hp)} 龄${e.age} 寿${e.custom?.lifespan ?? '-'} ` +
        `out=${e.custom?.outTurns ?? '-'} 离家${dist(e, home)} 敌城${s.cities.filter((c) => c.owner !== 'C' && !c.ruined).length}`,
    );
  }

  let steps = 0;
  while (s.current === me && steps < 40 && !s.winner) {
    const a = aiNextAction(s, undefined, new Set());
    if (!a) {
      const r = applyAction(s, { type: 'END_TURN' });
      if (!r.ok) { console.log('  END_TURN 被拒:', r.reason); break; }
      s = r.state;
      break;
    }
    if (me === 'C' && 'unitId' in a && (a as { unitId?: string }).unitId === e?.id) {
      console.log(`   → 仙帝动作 ${JSON.stringify(a).slice(0, 150)}`);
    }
    const r = applyAction(s, a);
    if (!r.ok) { console.log('  动作被拒:', r.reason, JSON.stringify(a).slice(0, 80)); break; }
    s = r.state;
    steps++;
  }
  if (s.current === me && !s.winner) {
    const r = applyAction(s, { type: 'END_TURN' });
    if (!r.ok) { console.log('  END_TURN 被拒:', r.reason); break; }
    s = r.state;
  }
  if (s.turn > 70) break;
}
console.log('');
console.log(`结束 turn=${s.turn} winner=${JSON.stringify(s.winner)}`);
const empEnd = s.units.find((u) => u.type === EMPEROR);
console.log(
  `仙帝结局 ${empEnd ? `${empEnd.x},${empEnd.y} 血${Math.round(empEnd.hp)} 寿${empEnd.custom?.lifespan} out=${empEnd.custom?.outTurns}` : '已死'}`,
);
