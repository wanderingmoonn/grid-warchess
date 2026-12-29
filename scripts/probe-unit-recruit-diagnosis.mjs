/**
 * 只读复查一笔真实交易的采购筛选。输入是一局带 offers[].orders 的 probe-unit-careers 记录。
 * Get-Content -Raw -Encoding utf8 一局.json | node --experimental-strip-types scripts/probe-unit-recruit-diagnosis.mjs 86
 * 参数为交易对应的动作序号，从 1 开始。
 * 一次决策可能考察多座城市、营地和后续订单。按候选汇总看见过哪些拒绝，不能当作唯一原因。
 */
import { strict as assert } from 'node:assert';
import { text } from 'node:stream/consumers';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAction, cloneState } from '../src/core/rules.ts';
import { aiActionKey } from '../src/core/ai-meta.ts';
import { purchasePrefix } from './probe-unit-switch.mjs';

export async function diagnosePurchase(game, index, targets) {
  assert(Number.isInteger(index) && index >= 1 && index <= game.actions.length, '动作序号必须在记录内，从 1 开始');
  const { by, ...buy } = game.actions[index - 1];
  assert.equal(buy.type, 'RECRUIT');
  const offer = game.offers.find((t) => t.index === index);
  assert(offer?.orders, '需要包含 AI 计划的长局记录');
  const { s, budget } = purchasePrefix(game, index);
  assert.equal(s.current, by);
  Object.assign(s, structuredClone(offer.orders));
  const options = targets ?? offer.ids;
  for (const id of options) {
    assert(offer.ids.includes(id), '该兵种不在成交时的备选中');
    const order = { type: 'RECRUIT', unitType: id };
    if (buy.cityId) order.cityId = buy.cityId;
    else order.unitId = buy.unitId;
    const r = applyAction(s, order, by);
    assert(r.ok, r.reason);
  }
  assert(['advanced', 'tactic'].includes(game.level));
  const { aiNextAction, aiRecruitTrace: trace } =
    game.level === 'advanced' ? await import('../src/core/ai-v3.ts') : await import('../src/core/ai.ts');
  const decide = () => aiNextAction(cloneState(s), { ...budget }, new Set());
  const previous = { ...trace };
  const expected = aiActionKey(buy);
  try {
    trace.on = false;
    const control = decide();
    trace.on = true;
    trace.detail = new Map();
    const traced = decide();
    const repeated = !!control && !!traced && [control, traced].every((action) => aiActionKey(action) === expected);
    const reasons = repeated
      ? Object.fromEntries(options.map((id) => [id, [...(trace.detail.get(id)?.keys() ?? [])]]))
      : null;
    return { game: game.id, index, expected, repeated, reasons };
  } finally {
    Object.assign(trace, previous);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const record = JSON.parse(await text(process.stdin));
  console.log(JSON.stringify(await diagnosePurchase(record, Number(process.argv[2]))));
}
