/**
 * 联机房间（云端存档）。
 *
 * 这一层只做一件事：把一局完整的 GameState 存到云数据库里，用一个 6 位房间码找回来。
 *
 * 为什么不是"实时同步"：这个游戏的线下玩法本来就是"各走一段再交接"，
 * 一回合半小时。所以这里刻意不做增量同步、不做每一步推送，
 * 只在**结束回合（提交）**时把整局状态写上去。
 * 好处有两个：
 *   1. 对方看不到你这个回合正在怎么摆兵，迷雾的观感才成立；
 *   2. 断网、关页面、换设备都不会把这一回合弄坏——草稿在你本机。
 *
 * 边界（必须诚实说明）：state 是一整块存进去的，服务端不参与规则计算，
 * 所以迷雾只是"界面不给你看"，不是安全边界。真要防作弊得把 playerView
 * 挪到服务端去算，那是下一步的事。
 */

/**
 * 云 SDK 只取类型，**运行时不在这里引入**。
 *
 * 这个 SDK 有 70KB（minify 后，占主包 14%），而它只服务"联机房间"和
 * "云端战报"两件事——首屏（开局面板 → 进对局 → 打一局本地对战）里
 * 一行都不碰它。写在这里的 `import` 会被整段算进主包，所以真正的引入
 * 挪到 `cloudDatabase()` 里做动态 import：用到的那一刻才去取。
 */
import type { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk';

import { seatsOf } from '../core/types.ts';
import type { GameState, PlayerId } from '../core/types.ts';
import { CLOUD_CONFIG } from './cloud-config.ts';
import { createLocalCloud, useLocalApi } from './local-cloud.ts';

export type Seat = PlayerId;

/** 席位 → 房间表的列名。加人只改这一张表 */
export const SEAT_COLUMN: Record<Seat, string> = {
  A: 'seat_a',
  B: 'seat_b',
  C: 'seat_c',
  D: 'seat_d',
};

/** 一次拉取拿到的房间快照 */
export interface RoomSnapshot {
  code: string;
  state: GameState;
  /** 冗余出来的两个字段，用来判断"是否轮到我"而不用解析整局 */
  turn: number;
  current: PlayerId;
  /** 最后一次提交时间（ISO 字符串） */
  updatedAt: string;
  seats: Record<Seat, string | null>;
}

/** 我在这局房间里坐哪一桌 */
export interface RoomSeat {
  code: string;
  seat: Seat;
  /** 席位令牌：换设备时凭它证明"这还是我" */
  token: string;
  /**
   * 观战席位：不占座、不写云端，只看。
   *
   * 刻意**不在数据库里加一列**。加列意味着要给已经在跑的房间做迁移，
   * 而且观战这件事本来就不需要互斥——两个朋友同时看同一局完全正常，
   * 抢座位反而会互相挤掉。所以观战只是本机的一个视角标记：
   * 进房间时不 claimSeat、提交时被 myTurn 挡住、渲染时给全图。
   *
   * 代价要写清楚：观战看到的是**全图**，能看见对方的伏兵和金币。
   * 适合看完局和复盘，不适合在两个人还在打的时候开着麦。
   */
  spectator?: boolean;
}

const TABLE = 'warchess_rooms';
/** 去掉了 I/O/0/1，念给对面听不会听错 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let client: ReturnType<typeof createWorkBuddyCloud> | null = null;

/**
 * 云数据库句柄（联机房间和「对局报告」共用）。
 *
 * 一个客户端就够：凭据本来就是同一个应用的，多建一个只会多一份会话状态，
 * 真出问题时还更难判断是哪一份在过期。
 *
 * **异步**是因为 SDK 是动态引入的（见文件顶上那段说明）：第一次调用会多花
 * 一次拉 chunk 的时间（本地缓存后为 0），之后都走同一个 client。
 * 所有调用方本来就都在 async 函数里（发消息、拉房间、传战报），改这一处不影响别的。
 */
export async function cloudDatabase(): Promise<ReturnType<typeof createWorkBuddyCloud>['database']> {
  if (!client) {
    /*
     * 两个后端，同一套链式调用。
     *
     * 自建服务器用的是 `local-cloud.ts`（同源 /api，无凭据、无 Origin 校验）；
     * 只有在 WorkBuddy 的发布域名上才回落到云 SDK —— 那边的服务端会拿
     * endpoint 去对 Origin，换了域名就 403，所以不能反过来。
     *
     * 判断逻辑在 useLocalApi() 里，加 `?cloud=1` 可以临时切回云端对比。
     */
    if (useLocalApi()) {
      client = createLocalCloud() as unknown as ReturnType<typeof createWorkBuddyCloud>;
    } else {
      const { createWorkBuddyCloud: create } = await import('@tencent-ai/workbuddy-cloud-sdk');
      client = create({
        endpoint: CLOUD_CONFIG.endpoint,
        oauthRelayBaseUrl: CLOUD_CONFIG.oauthRelayBaseUrl,
        publishableKey: CLOUD_CONFIG.publishableKey,
      });
    }
  }
  return client.database;
}

/**
 * 表操作入口。
 *
 * SDK 的 schema 泛型要靠代码生成才有，我们没生成，所以默认会把行类型推成 never。
 * 这里只收窄到本项目实际用到的几个方法，返回再显式断言成 Row ——
 * 比到处 `as any` 干净，也比手写 fetch 安全（凭证注入、会话都还在 SDK 里）。
 */
interface Queryish {
  select(cols?: string): Queryish;
  insert(row: Record<string, unknown>): Queryish;
  update(row: Record<string, unknown>): Queryish;
  eq(col: string, value: unknown): Queryish;
  is(col: string, value: unknown): Queryish;
  maybeSingle(): Promise<{ data: unknown; error: DbError }>;
  then: PromiseLike<{ data: unknown; error: DbError }>['then'];
}

interface DbError {
  code?: string;
  message?: string;
}

/**
 * "这一列不存在"。
 *
 * 用在两处：房间表的 seat_c/seat_d、战报表的 player_count——都是**后加的列**，
 * 而线上库可能还没跑迁移。认得出它，才能"少写一列先跑起来"，
 * 而不是让玩家看到一句 `column "seat_c" does not exist`。
 *
 * Postgres 是 42703 + `column "x" does not exist`；PostgREST 有时候把话放在
 * message 里（`Could not find the 'x' column of ... in the schema cache`）。
 */
export function isMissingColumn(err: DbError | null | undefined): boolean {
  const text = `${err?.code ?? ''} ${err?.message ?? ''}`;
  return /42703|column .* does not exist|could not find the '.*' column/i.test(text);
}

/**
 * 表操作入口。
 *
 * 返回的是一个**普通对象** `{ q }`，不是查询本身。原因：SDK 的查询对象是
 * thenable（`await query` 才拿到 `{ data, error }`），而 Promise 的解析过程会
 * 把这个 thenable 直接"吃掉"——`Promise<Queryish>` 实际拿到的永远是查询结果，
 * 于是 `.select()` / `.insert()` 全都不见了。包一层是唯一干净的解。
 */
async function table(): Promise<{ q: Queryish }> {
  const database = (await cloudDatabase()) as unknown as { from(name: string): Queryish };
  return { q: database.from(TABLE) };
}

export function newCode(len = 6): string {
  const bytes = new Uint8Array(len);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = '';
  for (let i = 0; i < len; i++) out += ALPHABET[(bytes[i] ?? 0) % ALPHABET.length];
  return out;
}

export function newToken(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 用户可能带着空格、小写、甚至整条链接黏进来，这里统一收拾干净 */
export function normalizeCode(raw: string): string {
  const fromUrl = raw.match(/[?&]room=([A-Z0-9]+)/i);
  const text = fromUrl?.[1] ?? raw;
  return text.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
}

interface Row {
  code: string;
  state: GameState;
  turn: number;
  current: PlayerId;
  seat_a: string | null;
  seat_b: string | null;
  seat_c?: string | null;
  seat_d?: string | null;
  updated_at: string;
}

function toSnapshot(row: Row): RoomSnapshot {
  return {
    code: row.code,
    state: row.state,
    turn: row.turn,
    current: row.current,
    updatedAt: row.updated_at,
    // C/D 是后加的两列：老房间没有它们，读出来就是 undefined → null
    seats: { A: row.seat_a, B: row.seat_b, C: row.seat_c ?? null, D: row.seat_d ?? null },
  };
}

/**
 * 桌面上早就有一局了，把它变成房间：坐在"当前该行动的那一方"。
 *
 * 选卡没打完时，`turn` 列存的是 **BP 进度号**（见 draft.ts 的 seq）而不是回合数：
 * 建房之后两边才能在同一把锁上继续 BP。
 */

export async function createRoom(state: GameState, seat: Seat, token: string): Promise<RoomSeat> {
  let lastError: unknown = null;
  /**
   * 线上库可能还没跑 `sql/warchess_rooms_seats.sql`（seat_c / seat_d 两列）。
   *
   * 两人局的房间不需要那两列，所以第一次撞上"列不存在"时把新列摘掉重写一遍，
   * 让老房间照旧能用；三人四人局没有那两列就是**真的坐不下**，这时只能说实话，
   * 让作者去跑那条 alter——含糊成"创建失败"只会让人反复重试。
   */
  let legacy = false;

  for (let attempt = 0; attempt < 6; attempt++) {
    const code = newCode();
    const row: Record<string, unknown> = {
      code,
      state,
      turn: state.draft && state.draft.phase !== 'done' ? state.draft.seq : state.turn,
      current: state.current,
      seat_a: seat === 'A' ? token : null,
      seat_b: seat === 'B' ? token : null,
      ...(legacy
        ? {}
        : { seat_c: seat === 'C' ? token : null, seat_d: seat === 'D' ? token : null }),
    };
    const { error } = await (await table()).q
      .insert(row)
      // 让 PostgREST 回报实际写入的行：没有 .select() 就分不清"写成功"和"被策略挡了"
      .select();

    if (!error) return { code, seat, token };
    // 主键冲突就是代码撞车了，换一个再来
    if (error.code === '23505') {
      lastError = error;
      continue;
    }
    if (isMissingColumn(error)) {
      if (seatsOf(state).length > 2) {
        throw new Error(
          '云端这张房间表还没有 seat_c / seat_d 两列，三/四人局坐不下：' +
            '在云数据库里跑一次 sql/warchess_rooms_seats.sql（两人局不受影响）。',
        );
      }
      legacy = true;
      lastError = error;
      continue;
    }
    throw new Error(readableError(error));
  }

  throw new Error(readableError(lastError) || '连续撞了几次代码，再试一次');
}

export async function fetchRoom(code: string): Promise<RoomSnapshot | null> {
  /*
   * **房间读取走 RPC，不走 GET**（2026-11-18 恢复并保留）。
   *
   * 观战端停在某一帧的原因，两次独立观测都指向"读到了旧响应"：
   *   · 11-17：库里 turn=16，观战端拿到 12；
   *   · 11-18：房主侧 turn=14 且已推送 8 次，观战端 0 秒前刚拉取，拿到的仍是 6。
   * 后者尤其干净——"刚拉过"和"拿到旧数据"同时成立，只可能是响应被缓存了。
   *
   * GET 会经过网关/CDN 缓存；RPC 是 POST，天然不缓存，因此读取改走
   * `warchess_room_get(code)`（SECURITY DEFINER，已授权 anon）。
   * 函数不存在或报错时退回下面的老路径，老房间不会因此打不开。
   */
  try {
    const rpcDb = (await cloudDatabase()) as unknown as {
      rpc(
        name: string,
        args?: Record<string, unknown>,
      ): PromiseLike<{ data?: unknown; error?: unknown }>;
    };
    const rpc = await rpcDb.rpc('warchess_room_get', { code: code.toUpperCase() });
    if (!rpc.error && rpc.data) {
      const row = rpc.data as Row;
      /*
       * RPC 回执不可信时，必须继续走下面的直查，不能把它当成"房间不存在"。
       *
       * 2026-11-19 实测：创建 QC7BQ4 成功，直查也能立刻读到；RPC 却始终返回
       * 另一个旧房间 647B2K。上一版在这里 return null，导致每个新房都进不去。
       * code 校验仍然保留，但它只负责否决这份 RPC 回执，不负责否决直查结果。
       */
      if (String(row.code ?? '').toUpperCase() === code.toUpperCase()) {
        const state = typeof row.state === 'string' ? (JSON.parse(row.state) as GameState) : row.state;
        return toSnapshot({ ...row, state });
      }
    }
  } catch {
    /* 函数不存在 / 网络不通：落到下面的老路径 */
  }
  const { data, error } = await (await table()).q.select('*').eq('code', code).maybeSingle();
  if (error) throw new Error(readableError(error));
  // 服务端是 jsonb 列，SDK 会直接反序列化成对象；个别环境会退回字符串
  const row = data as Row | null;
  if (!row) return null;
  if (String(row.code ?? '').toUpperCase() !== code.toUpperCase()) return null;
  const state = typeof row.state === 'string' ? (JSON.parse(row.state) as GameState) : row.state;
  return toSnapshot({ ...row, state });
}

/**
 * 占一个空席位。
 *
 * 三种结果：
 *   ok      —— 成功坐下（或者本来就是我）
 *   taken   —— 被另一个人坐了
 *   missing —— 没有这个房间
 */
export async function claimSeat(
  code: string,
  seat: Seat,
  token: string,
): Promise<'ok' | 'taken' | 'missing'> {
  const snapshot = await fetchRoom(code);
  if (!snapshot) return 'missing';

  const current = snapshot.seats[seat];
  if (current === token) return 'ok';
  if (current) return 'taken';

  const column = SEAT_COLUMN[seat];
  // 加 is(column, null) 是为了原子性：两个人同时抢占时只有一个人能写进去
  const { data, error } = await (await table()).q
    .update({ [column]: token })
    .eq('code', code)
    .is(column, null)
    .select();
  if (error) throw new Error(readableError(error));
  if (Array.isArray(data) && data.length === 0) return 'taken';
  return 'ok';
}

/**
 * 提交这一回合。
 *
 * expectedTurn 是提交前本机看到的回合数：如果云端已经是别的回合，
 * 说明对面也提交过（两边同时走），这次写入会被 `.eq('turn', …)` 挡掉，
 * 返回 false，让 UI 提醒"冲突了，先同步"而不是直接覆盖掉对方的棋。
 */
export async function submitTurn(
  code: string,
  state: GameState,
  expectedTurn: number,
): Promise<boolean> {
  const { data, error } = await (await table()).q
    .update({
      state,
      turn: state.turn,
      current: state.current,
      updated_at: new Date().toISOString(),
    })
    .eq('code', code)
    .eq('turn', expectedTurn)
    .select();
  if (error) throw new Error(readableError(error));
  return Array.isArray(data) && data.length > 0;
}

/**
 * 强制提交：不带乐观锁。
 *
 * 只给**自动推进的回合**用（房间里电脑的那一手）。理由：那一方只有本机会写，
 * 云端不可能同时被别人改，所以"锁对不上"在这里不是冲突，而是**我们自己的
 * 上一次提交没算清进度号**——用带锁的写法会静默失败，观战端于是永远停在
 * "轮到电脑"那一帧。
 */
export async function submitTurnForce(code: string, state: GameState): Promise<boolean> {
  const { data, error } = await (await table()).q
    .update({
      state,
      turn: state.turn,
      current: state.current,
      updated_at: new Date().toISOString(),
    })
    .eq('code', code)
    .select();
  if (error) throw new Error(readableError(error));
  return Array.isArray(data) && data.length > 0;
}

/**
 * 提交一步 BP（禁用/选人/超时）。
 *
 * `expectedSeq` 是本机提交前看到的 `draft.seq`，也就是房间里 `turn` 列当前的值。
 * 为什么复用 turn 列而不是加一列：BP 有十几个来回而回合数一直是 1，
 * 拿回合做锁等于没锁（两边都匹配得上，后写的直接盖掉前面那一步）。
 * 把进度号写进 turn 列，锁就是真的；BP 的最后一笔再把 turn 写回 1，
 * 把锁干干净净交还给正常对局。
 *
 * 返回 false = 被挡了（对面先写了），调用方应当重新拉一次、把自己的这一步
 * 补到最新状态上再交——禁用期双方本来就是同时提交的。
 */
export async function submitDraft(
  code: string,
  state: GameState,
  expectedSeq: number,
): Promise<boolean> {
  const draft = state.draft;
  if (!draft) return false;
  const lock = draft.phase === 'done' ? state.turn : draft.seq;
  const { data, error } = await (await table()).q
    .update({
      state,
      turn: lock,
      current: state.current,
      updated_at: new Date().toISOString(),
    })
    .eq('code', code)
    .eq('turn', expectedSeq)
    .select();
  if (error) throw new Error(readableError(error));
  return Array.isArray(data) && data.length > 0;
}

/**
 * 拉回来的云端快照要不要装进本机。
 *
 * 单独抽成纯函数，是因为这段判断**只在联机里出错、却只能在真实房间复现**：
 * 认输那次事故（2026-10-29）就是"回合没变、行动方没变，于是谁都没去拉云端"，
 * 赢的那一边永远停在旧局面上。这条规则值得有几条能跑的用例盯着，
 * 而不是靠两个人开两个浏览器手点一遍。
 *
 * 顺序就是优先级：
 *   1. 云端说这局已经结束、而本机还不知道 → 装（终局压倒一切，
 *      认输不推进回合、也不换行动方，只按轮次判断会漏掉它）；
 *   2. 观战位：回合/行动方/胜负任一变就装（它没有"轮到我"这回事）；
 *   3. 本机还有没提交的草稿 → 不装（否则会把人刚摆好的兵清掉）；
 *   4. 其余参赛者：**回合或行动方任一变就装**。
 *
 * 第 4 条改过两回，两次都是"只在自己回合才更新"的病：
 *
 *   · 三人局 A 认输：认输只换行动方、不推进回合（见 doSurrender），
 *     旧判据"回合没变 → 不装"于是把 B、C 都卡在原地——局面停在 A 认输前，
 *     没人知道自己该走了，这局就死在那儿。两人局因为会直接判出胜负
 *     （`finished` 那条接住）才看不出问题。
 *   · 更普遍的一种：只要"不是我的回合"就不装。于是你交完回合之后，
 *     对面走完的那一整轮你都看不见——棋盘、顶栏的当前行动方、战报，
 *     全部停在你自己交回合那一刻，直到下一次轮到你才"刷"地跳到新局面。
 *     三个人打的时候更明显：B 和 C 之间的来回，A 一次都看不到。
 *
 * 云端的 state 只会在"交回合"时写入（submitTurn），所以这里装进来的永远是
 * **已经走完的一轮**，不存在偷看对面半回合的问题。真正要防的只有一件事：
 * 本机还有没交上去的走法（`draft`），那条仍然挡在最前面。
 */
/**
 * 房间读写请求闸门。
 *
 * 轮询会被定时器、焦点和可见性事件同时触发；提交又会和轮询并行。只检查房间码
 * 挡不住"先发旧请求、后收到旧响应"：它会把刚提交的新回合覆盖掉。这里给每次
 * 轮询发一张票，只有最新轮询、且期间没有任何房间写入时才允许采纳。
 */
export interface RoomPollTicket {
  poll: number;
  write: number;
}

export class RoomRequestGate {
  private pollSeq = 0;
  private writeSeq = 0;
  private activeWrites = 0;

  beginPoll(): RoomPollTicket {
    return { poll: ++this.pollSeq, write: this.writeSeq };
  }

  beginWrite(): void {
    this.writeSeq += 1;
    this.activeWrites += 1;
  }

  endWrite(): void {
    this.activeWrites = Math.max(0, this.activeWrites - 1);
  }

  /** 进房、退房或换房时，让所有在途旧响应失效 */
  invalidate(): void {
    this.pollSeq += 1;
    this.writeSeq += 1;
  }

  canApply(ticket: RoomPollTicket): boolean {
    return (
      this.activeWrites === 0 &&
      ticket.poll === this.pollSeq &&
      ticket.write === this.writeSeq
    );
  }
}

export type AdoptDecision =
  | { take: false; why: 'same' | 'draft' }
  | { take: true; why: 'finished' | 'turn' };

export interface RemoteHead {
  turn: number;
  current: PlayerId;
  winner: PlayerId | null;
  /** 棋盘种子：同房换了一局但 turn/current 恰好相同时，仍能识别出来 */
  seed?: number;
}

export function adoptDecision(
  remote: RemoteHead,
  local: RemoteHead,
  seat: { seat: Seat; spectator?: boolean; draft?: boolean },
): AdoptDecision {
  if (remote.winner && !local.winner) return { take: true, why: 'finished' };
  // 房主换局可能仍然是 turn=1/current=A；seed 不同就不能再当"没变化"。
  // 这条放在 draft 前面：房间已经换局，本机旧棋盘上没提交的走法也不再有效。
  if (remote.seed !== undefined && local.seed !== undefined && remote.seed !== local.seed) {
    return { take: true, why: 'turn' };
  }
  if (seat.spectator) {
    const changed =
      remote.turn !== local.turn ||
      remote.current !== local.current ||
      !!remote.winner !== !!local.winner;
    return changed ? { take: true, why: 'turn' } : { take: false, why: 'same' };
  }
  if (seat.draft) return { take: false, why: 'draft' };
  // 回合或行动方变了就装：认输不推进回合，只换人
  if (remote.turn !== local.turn || remote.current !== local.current) {
    return { take: true, why: 'turn' };
  }
  return { take: false, why: 'same' };
}

/* ---------- 本机的席位记忆 ---------- */
/**
 * 我在这局坐哪一桌，存在本机。
 * 换设备时没有这条记录，就只能凭"哪个席位是空的"入座——
 * 所以邀请链接要一直留着，它比房间码多带了你的身份。
 */
export function seatStorageKey(code: string): string {
  return `warchess:seat:${code}`;
}

export function loadSeat(code: string): RoomSeat | null {
  try {
    const raw = localStorage.getItem(seatStorageKey(code));
    if (!raw) return null;
    const seat = JSON.parse(raw) as RoomSeat;
    return seat && seat.code === code && typeof seat.token === 'string' ? seat : null;
  } catch {
    return null;
  }
}

export function saveSeat(seat: RoomSeat): void {
  try {
    localStorage.setItem(seatStorageKey(seat.code), JSON.stringify(seat));
  } catch {
    // 隐私模式下写不进去，不影响这局本身
  }
}

function readableError(err: unknown): string {
  const e = err as
    | { code?: string; message?: string; error?: string; error_description?: string }
    | null;
  if (!err) return '';
  // 数据面的"网关级"错误（鉴权/域名）不是 PostgREST 那种 {code,message} 形状，
  // 而是 OAuth 风格的 {error, error_description}。2026-10-27 那次事故里
  // 前端只认 code/message，于是 403 被降级成"网络不通"，把人往网络问题上带。
  if (e?.error === 'invalid_client' || e?.error_description?.includes('client credential')) {
    return '云端不认这个应用的密钥（publishableKey 已失效）。重新发布后要回来更新它';
  }
  if (e?.error === 'access_denied' || e?.error_description?.includes('request origin')) {
    return '云端拒绝了当前域名（Origin 不匹配）。endpoint 必须等于你打开页面的那条发布域名';
  }
  if (e?.error_description) return e.error_description;
  // 错误码可能带 DATABASE_ 前缀，剥掉再认（见 reports.ts 同一处注释）
  const code = (e?.code ?? '').replace(/^DATABASE_/, '');
  if (code === '42P01') return '云端还没有房间表，需要先初始化数据库';
  if (code === '42501') return '云端拒绝了这次读写（权限策略问题）';
  if (code === '23505') return '房间码撞车了';
  if (e?.message) return e.message;
  return '网络不通，稍后再试';
}

/* ---------- 云端自检 ---------- */

/**
 * 自建后端的自检：只问 /api/health，不碰数据库。
 *
 * 三种失败要分开说，否则又回到"网络不通"那句废话：
 *   · 502/504 —— Nginx 起着，但后面的 Node 服务没跑（systemctl 没起来）
 *   · 其它非 2xx —— 服务在，但路由/配置不对
 *   · fetch 抛错 —— 整条链路不通（DNS、防火墙、代理）
 */
async function probeLocalApi(): Promise<CloudProbe> {
  try {
    const res = await fetch('/api/health', { cache: 'no-store' });
    if (res.status === 502 || res.status === 504) {
      return {
        ok: false,
        kind: 'network',
        message: '本站的接口服务没起来（HTTP 502）：Nginx 在，但后面的 Node 服务没跑。',
      };
    }
    if (!res.ok) {
      return { ok: false, kind: 'unknown', message: `自建后端返回 HTTP ${res.status}，路由或配置不对。` };
    }
    const body = (await res.json().catch(() => null)) as { ok?: boolean; rooms?: number } | null;
    if (!body?.ok) {
      return { ok: false, kind: 'unknown', message: '后端有响应，但不是预期的健康检查结果（可能被别的服务占了 /api）。' };
    }
    return { ok: true };
  } catch {
    return { ok: false, kind: 'network', message: '连不上本站的 /api（服务没起，或被前面的代理挡住了）。' };
  }
}

/**
 * 自检结果：只回答"联机这条路现在是通的吗，不通断在哪一步"。
 */
export type CloudProbe =
  | { ok: true }
  | { ok: false; kind: 'origin' | 'key' | 'table' | 'network' | 'unknown'; message: string };

/**
 * 直接敲一次数据面，把状态码翻成人话。
 *
 * 为什么要绕开 SDK 单独 probe：SDK 会把 HTTP 层的失败包成一个**既没有 code
 * 也没有 message** 的错误对象——401（密钥作废）、403（域名不匹配）、404（表
 * 不存在）、真断网，四种情况到界面上长得一模一样，只能落到兜底文案
 * "网络不通，稍后再试"。而真凶往往是一行过期的配置，不是网络。
 *
 * 这一发是**只读诊断**：读一行房间表，带的是同一个 publishableKey，
 * 不带额外凭据，不写任何东西。业务读写仍然全部走 SDK（上面几个函数），
 * 这里只负责在出问题时说清楚是哪一环。
 */
export async function probeCloud(): Promise<CloudProbe> {
  // 自建后端和云 SDK 是两条完全不同的链路，自检也得分开问，否则永远报"连不上云端"
  if (useLocalApi()) return probeLocalApi();

  const base = CLOUD_CONFIG.endpoint;
  const url = `${base}/.cloud/database/rest/${TABLE}?select=code&limit=1`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { 'x-wb-webapp-access-key': CLOUD_CONFIG.publishableKey },
      cache: 'no-store',
    });
  } catch {
    return {
      ok: false,
      kind: 'network',
      message: `连不上云端地址 ${base}（域名打不开，或本地断网）`,
    };
  }

  if (res.ok) return { ok: true };

  const body = await res.text().catch(() => '');
  const detail = body.slice(0, 120);
  if (res.status === 401) {
    return {
      ok: false,
      kind: 'key',
      message: `云端不认这个应用的密钥（HTTP 401）。多半是重新发布后 publishableKey 没跟着更新。${detail}`,
    };
  }
  if (res.status === 403) {
    return {
      ok: false,
      kind: 'origin',
      message:
        `云端拒绝了当前域名（HTTP 403）。配置里的 endpoint 是 ${base}，` +
        `而你现在从 ${location.origin} 打开——两者必须完全一致。${detail}`,
    };
  }
  if (res.status === 404) {
    return {
      ok: false,
      kind: 'table',
      message: `云端找不到房间表 ${TABLE}（HTTP 404），需要先初始化数据库。${detail}`,
    };
  }
  return {
    ok: false,
    kind: 'unknown',
    message: `云端返回 ${res.status}。${detail}`,
  };
}

/**
 * 当前页面域名和配置里的 endpoint 是否对不上。
 *
 * 对不上就是"联机必然失败"，而且报错会伪装成网络问题。所以启动时先看一眼，
 * 在控制台留一条明确的线索——不弹窗打扰，因为本机对局完全用不到云端。
 *
 * 只在**发布域名**上核对：localhost、局域网预览、jsdom 测试里的 origin
 * 本来就该和 endpoint 不同，那些环境下报这一条纯属噪音。
 */
export function originMismatch(): { actual: string; configured: string } | null {
  if (typeof location === 'undefined') return null;
  const actual = location.origin;
  // 只看云托管发出去的域名；本机跑 dev / 预览时不用管
  if (!location.hostname.endsWith('.workbuddy.host')) return null;
  const configured = new URL(CLOUD_CONFIG.endpoint).origin;
  return actual === configured ? null : { actual, configured };
}
