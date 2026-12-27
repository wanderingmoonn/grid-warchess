import { roomApi, type RoomSeat } from './room.ts';

/** 一条消息最多这么多个字。超过就截断——聊天框不是记事本 */
export const CHAT_MAX_LEN = 120;

/** 聊天里的身份：某一席，或者观战。席位跟着人数走（见 core/types 的 PlayerId） */
import type { PlayerId } from '../core/types.ts';

export type ChatSeat = PlayerId | 'watch';

export interface ChatLine {
  id: number;
  seat: ChatSeat;
  /** 发言者名字（玩家名，或者"观众"） */
  name: string;
  body: string;
  /** ISO 时间串 */
  at: string;
}

/* ---------- 纯函数：能单独测的那部分 ---------- */

/**
 * 把输入收拾成能发出去的样子。
 *
 * 做四件事：去掉首尾空白、把连续空行压成一个空格（聊天里换行会把面板撑开）、
 * 去掉不可见控制字符、按 `CHAT_MAX_LEN` 截断。
 * 返回空串＝这条不该发（全空格、只敲了回车）。
 */
export function trimChatBody(raw: string): string {
  return trimFlat(raw).slice(0, CHAT_MAX_LEN);
}

/** 清洗里"压平"的那一步（不含截断）。截断要不要做，由调用方决定 */
function trimFlat(raw: string): string {
  return raw
    // 控制字符（含 \u0000-\u001f）：粘贴进来的富文本里常有
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 清洗之后有多少个字（含超出上限、会被截掉的部分）。
 *
 * 提示要用它算：`trimChatBody` 的结果永远不超过上限，拿它去说"现在 N 字"
 * 只会永远显示 120，等于没告诉人超了多少。
 */
export function chatBodyLength(raw: string): number {
  return trimFlat(raw).length;
}

/**
 * 这条按上限会被截掉一截吗。
 *
 * 为什么要单独问一句：`<input maxlength>` 是**输入框自己**在拦，而输入法（以及
 * 某些浏览器的粘贴）并不总是老老实实遵守它——中英文混排、组字过程中上屏一长串，
 * 值就会超过上限。这时候如果直接 `trimChatBody` 发出去，发的人看到的是一整句，
 * 收的人看到的是半句，两边都以为"就这些"。
 * 所以发送前先问一句，超了就不发、把字留在框里，让人自己决定怎么拆。
 */
export function chatBodyOverflows(raw: string): boolean {
  return chatBodyLength(raw) > CHAT_MAX_LEN;
}

function escapeHtml(t: string): string {
  return t.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/** 这一条是谁说的：站在"我"的角度写，别用 A/B——屏幕两边都写着同样的名字 */
export function chatWhoLabel(seat: ChatSeat, mine: ChatSeat): string {
  if (seat === 'watch') return '观众';
  return seat === mine ? '我方' : '对方';
}

/**
 * 折叠状态下，这一页新消息该不该把面板自动展开。
 *
 * 抽成纯函数是因为这是三种模式里唯一"有判断"的地方：
 *   · 只有**折叠**会自己弹；开着的时候本来就在看，屏蔽的时候不该弹；
 *   · 只有**对方**说话才弹。自己刚发出去那条会被增量拉回来，
 *     拿它触发展开就等于"我一说话，面板自己弹到自己脸上"；
 *   · 观众没有"对方"，任何玩家开口都算（观战跟着局面走）。
 */
export function shouldAutoExpand(
  mode: 'open' | 'folded' | 'muted',
  fresh: readonly ChatLine[],
  mine: ChatSeat,
): boolean {
  if (mode !== 'folded') return false;
  return fresh.some((l) => l.seat !== 'watch' && l.seat !== mine);
}

/** 时间只留时分：聊天里没人关心日期，而队列本来就在同一局里 */
export function chatTimeLabel(at: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(at);
  return m ? `${m[1]}:${m[2]}` : '';
}

/**
 * 聊天记录的那一屏。
 *
 * 抽成纯函数是为了能测：这段 HTML 里有三件容易出错的事——转义（消息是用户输入）、
 * 归属标签（观众 / 我方 / 对方）、空态（一条都没有时说什么）。
 */
export function chatLinesHtml(lines: readonly ChatLine[], mine: ChatSeat): string {
  if (lines.length === 0) {
    return '<div class="chat-empty">还没有人说话。对面在等你想好这一回合怎么打。</div>';
  }
  return lines
    .map((l) => {
      const who = l.seat === 'watch' ? 'watch' : l.seat === mine ? 'mine' : 'foe';
      /*
       * 颜色跟**说话人坐哪**，不跟"我方/对方"。
       *
       * 以前只有 mine / foe 两个类，CSS 拿 --team-a / --team-b 上色——
       * 也就是"我永远是红的、对面永远是蓝的"。红方玩家看到自己那句是红的
       * 没问题，可蓝方玩家看红方说话，那条线是 `foe`，画出来是**蓝的**：
       * 一个红方玩家顶着蓝条说话。三人四人局更糟，席位直接塌成两种颜色。
       *
       * 所以拆成两层：`seat-*` 决定色条（谁就是谁的颜色），
       * `mine/foe/watch` 只决定文字标签和灰度。
       */
      const seatCls = l.seat === 'watch' ? '' : ` seat-${l.seat.toLowerCase()}`;
      const time = chatTimeLabel(l.at);
      return `<div class="chat-line ${who}${seatCls}">
        <span class="chat-meta">${escapeHtml(l.name)} · ${chatWhoLabel(l.seat, mine)}${
          time ? ` · ${time}` : ''
        }</span>
        <span class="chat-body">${escapeHtml(l.body)}</span>
      </div>`;
    })
    .join('');
}

/* ---------- 本地那一份记录 ---------- */

/**
 * 聊天记录的本地状态：已收到的行 + 一个"拉到哪儿了"的水位。
 *
 * 单拎出来是为了能测，也是为了把那条水位线的规矩写死：
 * **水位只能由服务器返回的数据推**，不能由"我这边见过的大 id"推。
 *
 * 以前的写法是"收进一行就把水位推到它的 id"，包括自己刚发出去的那一条。
 * 两个人几乎同时说话就丢消息：
 *
 *   我上次拉到 99 → 对方发了 100（我还没拉）→ 我发了一条，id 101
 *   → 界面立刻把水位推到 101 → 下一轮问的是 `id > 101` → 100 永远拉不回来。
 *
 * 对方那句只在我这儿没了，在他那儿好好的。看起来就是"对方说的只收到一半"，
 * 而刷新一次又全都在（重新从 0 拉）——最容易归咎成"网络不好"的那种 bug。
 *
 * 所以分成两个入口：
 *   · `adopt()`：自己刚发出去的那条先显示出来，**不动水位**；
 *   · `accept()`：收服务器返回的一页（按 id 升序），去重后把水位推到这一页的最大 id。
 *     自己那条如果也在这一页里，会被 id 去重掉，正好不会重复显示。
 */
export class ChatFeed {
  lines: ChatLine[] = [];
  /** 拉到哪儿了：下一轮问的是 `id > lastId` */
  lastId = 0;

  /** 超过这么多条就丢最老的：聊天是过程，不是档案 */
  private readonly keep: number;

  // 不用"构造函数参数属性"（`constructor(private readonly keep = 200)`）：
  // 测试是 `node --experimental-strip-types` 直接跑 .ts 的，那个模式不支持这种语法。
  constructor(keep = 200) {
    this.keep = keep;
  }

  /**
   * 收下服务器返回的一页，返回**这次新增**的那几条。
   *
   * 水位取这一页的最大 id——不能取"全局最大"，也不能取自己发过的 id：
   * 服务端按 id 升序、一次最多一页，所以"这一页跑完了"就等于"到这儿为止都见过了"。
   */
  accept(page: readonly ChatLine[]): ChatLine[] {
    const added = page.filter((l) => this.push(l));
    if (page.length > 0) {
      const maxId = page.reduce((m, l) => Math.max(m, l.id), 0);
      if (maxId > this.lastId) this.lastId = maxId;
    }
    return added;
  }

  /**
   * 收下自己刚发出去的那一条（乐观显示）。
   *
   * **不动水位**：它的 id 一定比"我拉到的地方"大，把它当成水位就等于
   * 宣布"中间那些我都有了"，而中间恰恰可能有别人刚发的消息。
   * 下一轮照样会把它拉回来，`accept` 按 id 去重，不会重复显示。
   */
  adopt(line: ChatLine): boolean {
    return this.push(line);
  }

  reset(): void {
    this.lines = [];
    this.lastId = 0;
  }

  private push(line: ChatLine): boolean {
    if (this.lines.some((l) => l.id === line.id)) return false;
    this.lines.push(line);
    // 按 id 排一下：自己那条是"先显示、后拉回"的，它可能比夹在中间的那条
    // （别人的、我还没拉到的）先到；不排就会看见"我的回复排在对方那句之前"。
    // 同一间屋子里 id 就是先后，所以排序＝按时间线。
    this.lines.sort((a, b) => a.id - b.id);
    if (this.lines.length > this.keep) this.lines.splice(0, this.lines.length - this.keep);
    return true;
  }
}

/* ---------- 云端读写 ---------- */

export interface RoomChatRow {
  id: number;
  seat: string;
  name: string;
  body: string;
  created_at: string;
}

/**
 * 一行记录里的席位字符串 → 界面用的席位。
 *
 * 必须原样保留 C / D。以前这里是 `row.seat === 'B' ? 'B' : 'A'`：
 * 三人四人局里 C、D 一整就塌成 A 座——他们说的话顶着红方的色条出现，
 * "我方/对方"的标签也跟着算错（C 座玩家看到自己那条被标成"对方"）。
 * 抽成函数是为了能测：这段逻辑埋在云端读写的回调里，平时只能靠开两个浏览器看。
 */
export function chatSeatOf(raw: string): ChatSeat {
  if (raw === 'watch') return 'watch';
  if (raw === 'A' || raw === 'B' || raw === 'C' || raw === 'D') return raw;
  // 认不出来的（老数据、被手改过的行）当 A 座：总比整条消息消失好
  return 'A';
}

export function chatLineOf(row: RoomChatRow): ChatLine {
  return {
    id: Number(row.id),
    seat: chatSeatOf(row.seat),
    name: row.name,
    body: row.body,
    at: row.created_at,
  };
}

export async function fetchChat(
  seat: RoomSeat,
  afterId: number,
): Promise<{ ok: boolean; lines: ChatLine[]; reason?: string }> {
  try {
    const rows = await roomApi<RoomChatRow[]>(seat.code, 'chat', { token: seat.token || undefined, afterId });
    return { ok: true, lines: rows.map(chatLineOf) };
  } catch (err) {
    return { ok: false, lines: [], reason: err instanceof Error ? err.message : '读取聊天失败' };
  }
}

export async function sendChat(
  seat: RoomSeat,
  raw: string,
): Promise<{ ok: boolean; reason?: string; line?: ChatLine }> {
  const message = trimChatBody(raw);
  if (!message) return { ok: false, reason: '说点什么再发' };
  try {
    const row = await roomApi<RoomChatRow>(seat.code, 'chat', { token: seat.token || undefined, message });
    return { ok: true, line: chatLineOf(row) };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : '发送失败' };
  }
}
