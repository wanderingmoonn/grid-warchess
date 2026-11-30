import { clientId } from './client-id.ts';
import { roomApi, type RoomSeat } from './room.ts';

/**
 * 多久没心跳就算"人已经走了"。
 *
 * 心跳间隔是 12 秒，TTL 给 45 秒：容得下两三次丢包或标签页被节流，
 * 又不至于让一个关掉的页面在人数里挂上十分钟。代价是"刚关掉的人"
 * 会多留半分钟——比起"人还在看，人数却掉了"，这个方向的错更不刺眼。
 */
export const PRESENCE_TTL_MS = 45_000;

/** 心跳间隔：房间轮询是 15 秒，这个比它略快一点，免得人数总是比场面慢一拍 */
export const PRESENCE_BEAT_MS = 12_000;

export type PresenceRole = 'watch' | 'seat';

export interface PresenceRow {
  clientId: string;
  role: PresenceRole;
  name: string;
  /** 最后一次心跳的时刻（毫秒时间戳） */
  seenAt: number;
}

/* ---------- 纯函数：能单独测的那部分 ---------- */

/** 数据库行 → 我们自己的形状。时间统一换成毫秒数，后面的判断就不用再解析字符串 */
export function presenceFromRow(raw: {
  client_id?: unknown;
  role?: unknown;
  name?: unknown;
  seen_at?: unknown;
}): PresenceRow | null {
  const id = typeof raw.client_id === 'string' ? raw.client_id : '';
  if (!id) return null;
  const role: PresenceRole = raw.role === 'seat' ? 'seat' : 'watch';
  const seenAt = Date.parse(String(raw.seen_at ?? ''));
  return {
    clientId: id,
    role,
    name: typeof raw.name === 'string' ? raw.name : '',
    seenAt: Number.isFinite(seenAt) ? seenAt : 0,
  };
}

/**
 * 数一数"还活着"的观战者。
 *
 * 只算 `watch`：参赛者本来就在棋盘上，把他算进"观战人数"会让 1v1 永远显示 2 人。
 * 未来的时间戳（本机时钟慢于服务器）按"刚说话"处理，不算过期——
 * 时钟差不是玩家的错，宁可多算一个也不要让人数凭空消失。
 */
export function countWatchers(
  rows: readonly PresenceRow[],
  now: number,
  ttl = PRESENCE_TTL_MS,
): number {
  let n = 0;
  for (const r of rows) {
    if (r.role !== 'watch') continue;
    if (r.seenAt > now) {
      n += 1;
      continue;
    }
    if (now - r.seenAt <= ttl) n += 1;
  }
  return n;
}

/**
 * 顶栏上那句话。0 人的时候返回空串：没人看的时候不需要专门说一句"没人看"。
 *
 * 观战者自己也看得见这个数字（含他自己）——"还有谁在看"这件事本来就该一致，
 * 给自己单独减一是另一种说法，只会让两边对不上号。
 */
export function watchLabel(n: number): string {
  if (n <= 0) return '';
  return `观战 ${n} 人`;
}

/** 同一请求写入本客户端心跳并取回当前房间的在线人数。 */
export async function syncRoomPresence(seat: RoomSeat): Promise<number | undefined> {
  try {
    const result = await roomApi<{ watchers: number }>(seat.code, 'presence', {
      token: seat.token || undefined, clientId: clientId(),
    });
    return result.watchers;
  } catch {
    return undefined;
  }
}
