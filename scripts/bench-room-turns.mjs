/**
 * node --experimental-strip-types scripts/bench-room-turns.mjs [16|64] [轮数]
 * HTTP 按实际协议跑本机服务。新版异步请求和旧版同步等待同一轮完整 AI。
 */
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { cpus } from 'node:os';
import { localRoomLab } from './lib/local-room-lab.mjs';
import { playSample, quantiles } from './lib/play-sample.mjs';
import { reachableTiles } from '../src/core/rules.ts';

const size = Number(process.argv[2] ?? 16);
const rounds = Number(process.argv[3] ?? 3);
assert.ok(Number.isSafeInteger(rounds) && rounds >= 3);
const sample = playSample(size);
const service = await localRoomLab();
try {
  const { send } = await service.open(sample);
  const spans = {}, sequence = [], chat = [];
  const note = (name, start) => (spans[name] ??= []).push(performance.now() - start);
  let revision = 0, accepted = 0, replayRejected = 0, deferred = 0, heartbeats = 0;
  async function read(seat, name = 'reconnect') {
    const start = performance.now();
    const snap = await send(seat, 'snapshot');
    note(name, start);
    assert.equal(snap.revision, revision);
    return snap;
  }
  async function order(seat, action) {
    const request = { action, revision };
    const now = performance.now();
    const snap = await send(seat, 'action', request);
    note(action.type === 'MOVE' ? 'move' : 'pass', now);
    assert.equal(snap.revision, ++revision);
    accepted++;
    // 第一份回包视作丢失，旧客户端用相同版本再投一次。
    await send(seat, 'action', request, 409);
    replayRejected++;
    return snap;
  }
  for (let round = 1; round <= rounds; round++) {
    for (const seat of ['A', 'B']) {
      const { state, current } = await read(seat);
      assert.equal(current, seat);
      assert.equal(state.winner, null);
      assert.equal(state.turn, (round - 1) * 3 + (seat === 'A' ? 1 : 2));
      const mover = state.units.find(u => u.owner === seat && reachableTiles(state, u).size > 0);
      assert.ok(mover);
      const cell = reachableTiles(state, mover).keys().next().value;
      const x = cell % size, y = Math.floor(cell / size);
      await order(seat, { type: 'MOVE', unitId: mover.id, x, y });
      const other = seat === 'A' ? 'B' : 'A';
      const standby = await send(other, 'snapshot', { turnOnly: true, sinceRevision: revision - 1 });
      assert.ok(standby.deferred && !standby.state);
      deferred++;
      const after = await read(seat);
      const unit = after.state.units.find(u => u.id === mover.id);
      assert.deepEqual([unit?.x, unit?.y], [x, y]);
      await order(seat, { type: 'END_TURN' });
    }
    const head = await send('A', 'info');
    assert.equal(head.current, 'C');
    const t0 = performance.now();
    const job = await send('A', 'auto', { revision, background: true });
    assert.equal(job.pending, true);
    note('ack', t0);
    // 与新版并发的旧版请求应该加入已有任务，不能让电脑多行动一轮。
    let done = false;
    const finished = send('B', 'auto', { revision }).finally(() => { done = true; note('aiTurn', t0); });
    const message = '第' + round + '轮进度';
    const t = performance.now();
    await send('A', 'chat', { message });
    chat.push(message);
    assert.deepEqual((await send('B', 'chat', { afterId: 0 })).map(row => row.body), chat);
    note('chatRoundTrip', t);
    const tick = async () => {
      do {
        const now = performance.now();
        const info = await send('A', 'snapshot', { sinceRevision: revision, chatAfter: 0, turnOnly: true });
        if (info.thinking) {
          assert.equal(info.state, undefined);
          note('pollWhileThinking', now);
          heartbeats++;
        }
        if (info.revision > revision) break;
        await wait(size === 64 ? 225 : 50);
      } while (!done);
    };
    const [result] = await Promise.all([finished, tick()]);
    assert.equal(result.revision, ++revision);
    assert.equal(result.current, 'A');
    const fresh = await read('A');
    assert.equal(fresh.state.turn, round * 3 + 1);
    assert.equal(fresh.current, 'A');
    assert.ok(!fresh.thinking);
    sequence.push({ round, revision, turn: fresh.state.turn, visible: fresh.state.units.length, chat: chat.length });
    console.error('轮次', round, '累计已提交', revision, '电脑耗时 ms', Math.round(spans.aiTurn.at(-1)));
  }
  assert.equal(accepted, replayRejected);
  assert.ok(heartbeats > 0);
  assert.deepEqual((await send('A', 'chat', {})).map(row => row.body), chat);
  console.log(JSON.stringify({ node: process.version, cpu: cpus()[0]?.model, size, seed: sample.seed,
    units: sample.units.length, rounds, sequence, accepted, replayRejected, deferred, heartbeats,
    ms: Object.fromEntries(Object.entries(spans).map(([k, v]) => [k, quantiles(v)])), ai: spans.aiTurn }, null, 2));
} finally { await service.close(); }
