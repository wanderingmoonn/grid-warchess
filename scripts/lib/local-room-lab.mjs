/** 仅供独立进程中的联机验收。随机回环端口 + 空目录，拒绝复用游戏服务的数据。 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer } from 'node:http';

export async function localRoomLab() {
  const parent = realpathSync(tmpdir());
  const dir = mkdtempSync(join(parent, 'warchess-lab-'));
  process.env.WARCHESS_DATA = dir;
  const { handle } = await import('../../server/api.mjs');
  const http = createServer((req, res) => void handle(req, res));
  await new Promise((resolve, reject) => http.once('error', reject).listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + http.address().port;
  async function post(path, data, status = 200) {
    const reply = await fetch(url + '/api/rooms' + path, {
      method: 'POST', body: JSON.stringify(data), headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(300_000),
    });
    const result = await reply.json();
    assert.equal(reply.status, status, path + ' ' + (result.error ?? reply.status));
    return result.data;
  }
  async function open(state) {
    const tokens = { A: randomUUID(), B: randomUUID() };
    const { snapshot } = await post('', { mode: 'current', state, token: tokens.A, hostKey: randomUUID(), fog: state.fog });
    const { code } = snapshot;
    const send = (seat, op, body = {}, expected) =>
      post('/' + code + '/' + op, { token: tokens[seat], ...body }, expected);
    assert.equal((await send('B', 'claim', { seat: 'B' })).result, 'ok');
    return { url, code, send, tokens };
  }
  async function close() {
    await new Promise(resolve => http.close(resolve));
    if (dirname(dir) === parent && realpathSync(dir) === dir) rmSync(dir, { recursive: true });
  }
  return { url, open, close };
}
