// 只在工作线程里跑规则和决策。没有房间凭证，也不直接读写磁盘。
import { parentPort, workerData } from 'node:worker_threads';
import '../src/core/setup.ts';
import { decodeGameState, encodeGameState } from '../src/core/state-file.ts';
import { migrateBridges } from '../src/core/bridges.ts';
import { aiLevelOf, engineForAi, DEFAULT_BUDGET, aiStepCap } from '../src/core/ai-meta.ts';
import { ORDER_IDLE, ORDER_UPGRADE } from '../src/core/config.ts';
import { applyAction, ordersOf, orderSitesOf } from '../src/core/rules.ts';

async function playTurn({ state, commander }) {
  const actor = state.current;
  const engine = engineForAi({ level: aiLevelOf(state), brain: state.config.aiBrain }) === 'v3'
    ? await import('../src/core/ai-v3.ts') : await import('../src/core/ai.ts');
  const budget = { ...DEFAULT_BUDGET };
  if (commander) {
    const head = ordersOf(state, actor)[0];
    const site = orderSitesOf(state, actor)[0] || null;
    Object.assign(budget, {
      maxRecruit: head && head !== ORDER_IDLE && head !== ORDER_UPGRADE ? 1 : 0,
      maxUpgrade: head === ORDER_UPGRADE ? 1 : 0,
      order: head !== ORDER_IDLE && head !== ORDER_UPGRADE ? head : null, orderSite: site,
    });
  }
  const rejected = new Set();
  const stall = engine.aiStallGuard();
  const cap = Math.min(240, aiStepCap(state));
  let next = state;
  for (let n = 0; n < cap && !next.winner && next.current === actor; n += 1) {
    const action = engine.aiNextAction(next, budget, rejected);
    if (!action || action.type === 'END_TURN') break;
    const result = applyAction(next, action, actor);
    const key = engine.aiActionKey(action);
    if (!result.ok) {
      rejected.add(key);
      continue;
    }
    next = result.state;
    if (action.type === 'RECRUIT') budget.recruited += 1;
    if (action.type === 'UPGRADE') budget.upgraded += 1;
    if (stall.note(key, engine.aiProgressFingerprint(next))) break;
  }
  if (!next.winner && next.current === actor) {
    const end = applyAction(next, { type: 'END_TURN' }, actor);
    if (!end.ok) throw new Error('电脑回合暂时无法结束');
    next = end.state;
  }
  return next;
}

const state = decodeGameState(workerData.stored);
if (!state) throw new Error('房间棋局无法读取');
const next = await playTurn({ state: migrateBridges(state), commander: workerData.commander });
parentPort.postMessage(JSON.stringify(encodeGameState(next)));
