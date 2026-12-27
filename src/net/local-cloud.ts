/**
 * 自建后端客户端。
 *
 * 前端原来讲的是 PostgREST 方言（`.from(t).select().eq().maybeSingle()`），
 * 这套链式写法本身没问题，问题在于它绑死在 WorkBuddy 的云服务上：
 * endpoint 必须是发布域名（服务端做 Origin 精确校验），换机器就 403。
 *
 * 所以这里**不改编业务代码**，只把同一套链式调用翻译成自己的 HTTP 请求：
 *
 *   .from('warchess_rooms').select('*').eq('code', c).maybeSingle()
 *     → POST /api/db/warchess_rooms/query { filters:[['code','eq',c]], single:true }
 *
 * 为什么不逐字模拟 PostgREST 的 URL 语法（`?code=eq.ABC123`）：
 * 那是给一个通用网关用的，我们只有这几张表、这几种算子，解析器越简单越不容易错。
 *
 * 列投影（`select('id')`、`select('a,b,c')`）**故意不实现**：整行返回，
 * 前端只读自己那几个字段，省下的那点字节远不如少一个 bug 值钱。
 */

import { apiPath } from '../core/channel.ts';

export interface DbError {
  code?: string;
  message?: string;
}

export interface DbResult {
  data: unknown;
  error: DbError | null;
}

type Filter = [string, 'eq' | 'neq' | 'gt' | 'lt', unknown];

const API_BASE = '/api';

/** 一次请求最多等这么久：手机信号差的时候别让界面挂在那儿转圈 */
const TIMEOUT_MS = 12_000;

/** 只发送程序版本和固定事件名，复用既有问题收集入口。 */
export async function sendDiagnostic(build: string, event: 'ai-empty' | 'ai-stalled'): Promise<boolean> {
  const { error } = await post('/db/warchess_snapshots/insert', {
    rows: [{ build, note: event === 'ai-empty' ? '[diagnostic] ai-empty' : '[diagnostic] ai-stalled' }],
  }, true);
  return !error;
}

async function post<T>(path: string, body: unknown, anonymous = false): Promise<{ data: T | null; error: DbError | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(apiPath(`${API_BASE}${path}`), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      ...(anonymous ? { credentials: 'omit', referrerPolicy: 'no-referrer' } as const : {}),
    });
    const text = await res.text();
    let parsed: { data?: unknown; error?: unknown } = {};
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        return { data: null, error: { message: '服务器返回了无法解析的内容' } };
      }
    }
    if (!res.ok || parsed.error) {
      const err = parsed.error;
      if (err) {
        return { data: null, error: typeof err === 'string' ? { message: err } : (err as DbError) };
      }
      return { data: null, error: { message: `HTTP ${res.status}` } };
    }
    return { data: (parsed.data ?? null) as T | null, error: null };
  } catch (err) {
    const aborted = (err as { name?: string })?.name === 'AbortError';
    return { data: null, error: { message: aborted ? '请求超时，网络不太好' : '连不上服务器' } };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 一个查询。既是链式构造器，也是 thenable —— 和 Supabase 的查询对象行为一致，
 * 所以 `await q` 和 `await q.maybeSingle()` 都能用。
 */
class Query implements PromiseLike<DbResult> {
  private readonly table: string;
  private action: 'select' | 'insert' | 'update' = 'select';
  private filters: Filter[] = [];
  private orderBy: { col: string; ascending: boolean } | null = null;
  private limitN: number | null = null;
  private singleMode: 'off' | 'one' | 'maybe' = 'off';
  private patch: Record<string, unknown> = {};
  private rows: Record<string, unknown>[] = [];

  constructor(table: string) {
    this.table = table;
  }

  /** 列投影不实现：整行返回。留着这个方法只是为了链式调用不断 */
  select(_cols?: string): this {
    return this;
  }

  insert(row: Record<string, unknown>): this {
    this.action = 'insert';
    this.rows.push(row);
    return this;
  }

  update(row: Record<string, unknown>): this {
    this.action = 'update';
    this.patch = row;
    return this;
  }

  eq(col: string, value: unknown): this {
    this.filters.push([col, 'eq', value]);
    return this;
  }

  neq(col: string, value: unknown): this {
    this.filters.push([col, 'neq', value]);
    return this;
  }

  gt(col: string, value: unknown): this {
    this.filters.push([col, 'gt', value]);
    return this;
  }

  lt(col: string, value: unknown): this {
    this.filters.push([col, 'lt', value]);
    return this;
  }

  /** `is('x', null)` 就是「这一列是空的」，等价于 eq null */
  is(col: string, value: unknown): this {
    this.filters.push([col, 'eq', value]);
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }): this {
    this.orderBy = { col, ascending: opts?.ascending !== false };
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  maybeSingle(): Promise<DbResult> {
    this.singleMode = 'maybe';
    return this.exec();
  }

  single(): Promise<DbResult> {
    this.singleMode = 'one';
    return this.exec();
  }

  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.exec().then(onfulfilled, onrejected);
  }

  private async exec(): Promise<DbResult> {
    const path =
      this.action === 'insert' ? `/db/${this.table}/insert` : this.action === 'update' ? `/db/${this.table}/update` : `/db/${this.table}/query`;

    const body: Record<string, unknown> = {};
    if (this.action === 'insert') body.rows = this.rows;
    if (this.action === 'update') {
      body.patch = this.patch;
      body.filters = this.filters;
    }
    if (this.action === 'select') {
      body.filters = this.filters;
      if (this.orderBy) body.order = { col: this.orderBy.col, ascending: this.orderBy.ascending };
      if (this.limitN !== null) body.limit = this.limitN;
    }

    // 分享链接有时包含房间信息，战报与反馈不应携带页面地址或登录凭证。
    const anonymous = this.table === 'warchess_reports' || this.table === 'warchess_snapshots';
    const res = await post<unknown>(path, body, anonymous);
    if (res.error) return { data: null, error: res.error };

    let data = res.data;
    if (this.singleMode !== 'off') {
      const arr = Array.isArray(data) ? data : data ? [data] : [];
      data = arr[0] ?? null;
    }
    return { data, error: null };
  }
}

/** 和 SDK 里 `client.database` 同一形状：只暴露 from 和 rpc */
export function createLocalCloud(): { database: { from(name: string): Query; rpc(name: string, args?: Record<string, unknown>): Promise<DbResult> } } {
  return {
    database: {
      from(name: string) {
        return new Query(name);
      },
      async rpc(name: string, args?: Record<string, unknown>) {
        const res = await post<unknown>(`/rpc/${name}`, { args: args ?? {} });
        return res.error ? { data: null, error: res.error } : { data: res.data, error: null };
      },
    },
  };
}

/**
 * 什么时候走自建后端。
 *
 * 规则很简单：**不在 WorkBuddy 的发布域名上，就走自己的 /api**。
 * 这样「发布到 sites」和「跑在 43.139.82.34」两条路都能用同一份代码：
 *   · grid-warchess-76858.app.workbuddy.host → 云 SDK（老路，Origin 对得上）
 *   · 43.139.82.34 / 自己的域名 / localhost → /api
 * 想要临时切回云端调试，加 `?cloud=1`。
 */
export function useLocalApi(): boolean {
  if (typeof location === 'undefined') return false;
  try {
    if (new URLSearchParams(location.search).get('cloud') === '1') return false;
    return !/(^|\.)app\.workbuddy\.host$/i.test(location.hostname);
  } catch {
    return false;
  }
}
