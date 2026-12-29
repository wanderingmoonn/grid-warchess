import { PLAYER_ORDER } from '../core/types.ts';
import { appChannel, type AppChannel } from '../core/channel.ts';
import type { RoomSeat } from '../net/room.ts';
import { LEGACY_ROOM_PREFIX, SLOT_INDICES, SLOTS_META_KEY } from './save-slots.ts';
import { writeImport } from './import-transaction.ts';

/** {code} 仅是书签。loadSeat 需要 token，不能拿书签自动入座。 */
export type RoomMemory = RoomSeat | { code: string; seat?: never; token?: never; spectator?: never };
export type RoomNumbers = { channel: AppChannel; codes: string[] };
const SEAT_PREFIX = 'warchess:seat:';
export const seatStorageKey = (code: string) => SEAT_PREFIX + code;

function validCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Z0-9]{4,12}$/.test(code);
}

/** 与联机服务的凭据格式一致。永远重新组装白名单字段，不转发旧对象。 */
function cleanRoom(raw: unknown): RoomMemory | null {
  if (!raw || typeof raw !== 'object') return null;
  const { code, seat, token, spectator } = raw as Partial<RoomSeat>;
  if (!validCode(code)) return null;
  if (spectator === true) return { code, seat: 'A', token: '', spectator: true };
  if (seat === undefined && token === undefined && spectator === undefined) return { code };
  if ((spectator !== undefined && spectator !== false) || !seat || !PLAYER_ORDER.includes(seat) ||
    typeof token !== 'string' || !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(token)) return null;
  return { code, seat, token };
}

function parse(text: string | null): unknown {
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

/** 不解码棋盘，不迁移存档槽，不向服务器查询其他玩家的房间。 */
export function rememberedRooms(storage: Storage): RoomMemory[] {
  const codes = new Set<string>();
  const add = (code: unknown) => { if (validCode(code)) codes.add(code); };
  const meta = parse(storage.getItem(SLOTS_META_KEY)) as { room?: Record<string, { code?: unknown }> } | null;
  for (const i of SLOT_INDICES) add(meta?.room?.[i]?.code);
  add(storage.getItem('warchess:room-current'));
  // 自动槽被新棋局替换后，按房间号保存的席位仍然有效。
  for (let i = 0, n = storage.length; i < n; i++) {
    const key = storage.key(i);
    if (key?.startsWith(SEAT_PREFIX)) add(key.slice(SEAT_PREFIX.length));
    if (key?.startsWith(LEGACY_ROOM_PREFIX)) add(key.slice(LEGACY_ROOM_PREFIX.length));
  }
  return [...codes].map(code => {
    const saved = cleanRoom(parse(storage.getItem(seatStorageKey(code))));
    return saved?.code === code ? saved : { code };
  });
}

/** 文件只接受房间号和渠道。既不导出也不从文件读取席位、聊天或棋局。 */
export function checkedRoomNumbers(raw: unknown): RoomNumbers | undefined {
  if (!raw || typeof raw !== 'object') return;
  const { channel, codes } = raw as Partial<RoomNumbers>;
  if ((channel !== 'prod' && channel !== 'beta') || !Array.isArray(codes) ||
      !codes.length || codes.length > 4096 || !codes.every(validCode)) return;
  return { channel, codes: [...new Set(codes)] };
}

export function addNumberWrites(storage: Storage, rooms: RoomNumbers, writes: Map<string, string | null>) {
  if (rooms.channel !== appChannel()) return;
  for (const code of rooms.codes) {
    const key = seatStorageKey(code);
    if (storage.getItem(key) === null) writes.set(key, JSON.stringify({ code }));
  }
}

/** 仅用于旧站与新站之间的一次性通道，不用于解析进度文件。 */
export function checkedRoomTransfer(raw: unknown): RoomMemory[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 4096) return null;
  const rooms = new Map<string, RoomMemory>();
  for (const item of raw) {
    const room = cleanRoom(item);
    if (!room || rooms.has(room.code)) return null;
    rooms.set(room.code, room);
  }
  return [...rooms.values()];
}

export function recoverRooms(storage: Storage, incoming: RoomMemory[]) {
  const writes = new Map<string, string | null>();
  const kept: string[] = [];
  for (const entry of incoming) {
    const key = seatStorageKey(entry.code);
    const raw = storage.getItem(key);
    if (raw !== null) {
      const current = cleanRoom(parse(raw));
      // 以确认时的记录为准。原席 > 观战 > 书签，遇到冲突或无法识别的原文保留新站记录。
      if (!current || current.code !== entry.code) {
        kept.push(entry.code);
        continue;
      }
      if (current.token) {
        if (entry.token && (current.token !== entry.token || current.seat !== entry.seat)) kept.push(entry.code);
        continue;
      }
      if (!entry.seat || (current.spectator && !entry.token)) continue;
    }
    writes.set(key, JSON.stringify(entry));
  }
  return { ok: writeImport(storage, writes), added: writes.size, kept };
}
