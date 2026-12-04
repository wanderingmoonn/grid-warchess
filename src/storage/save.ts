import { earthW, earthH } from '../core/query.ts';
/**
 * 存档层（本机）。
 *
 * 连续动作合并写入，结束回合和离开页面时立即保存。
 * 联机槽保存服务端已经下发的席位视图，和本机对局分开。
 *
 * ⚠️ **这一层不许再写任何"老存档兼容"。** 读档时的归一、迁移全部在
 * `core/save-migrate.ts`（经 `decodeGameState` 统一跑）。以前这里手写过一串
 * `normalizePlayerNames / normalizeUnitTypes / normalizeExpansionIds /
 * pruneLegacyDraftPool / pruneUnknownUnits`，而 `applyRoom` 和
 * `replay-file` 又各抄了一遍——改一处漏两处，就是这么来的。
 */

import { pruneUnknownUnitEntries } from '../core/save-migrate.ts';
import { levelById } from '../core/level.ts';
import { decodeGameState, encodeGameState } from '../core/state-file.ts';
import type { BoardId, GameState, PlayerId } from '../core/types.ts';
import { clearMatchRecord, forgetMatchCheckpoint, MATCH_KEY, readMatchRecord, writeMatchRecord } from './match-record.ts';

const KEY_META = 'warchess:meta:v1';
const AUTOSAVE_MS = 400;

/**
 * 当前存档写到哪个键。
 *
 * 本机对局写 warchess:match:v1；进了联机房间就写 warchess:match:v1:room:<CODE>。
 * 分开是为了两件事：
 *   1. 房间里的草稿不会把你本机那局冲掉，退出房间还能接着打；
 *   2. 同一个浏览器同时挂两局也不会互相覆盖。
 */
let scopedKey = MATCH_KEY;
let pending: { key: string; state: GameState } | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => forgetMatchCheckpoint(event.key));
}

/**
 * 存档暂停开关。
 *
 * 复盘、教程或首页占位局面期间暂停写入棋局和相机。
 * 暂停前先把已经排队的棋局写入原槽。
 */
let suspended = false;

export function suspendSaves(on: boolean): void {
  if (on) flushMatchSave();
  suspended = on;
}

function saveScopeKey(roomCode: string | null): string {
  return roomCode ? `${MATCH_KEY}:room:${roomCode}` : MATCH_KEY;
}

export function isSaveScope(roomCode: string | null): boolean {
  return scopedKey === saveScopeKey(roomCode);
}

/** 切到某个房间的草稿槽；传 null 回到本机对局 */
export function setSaveScope(roomCode: string | null): void {
  const key = saveScopeKey(roomCode);
  if (key === scopedKey && !roomCode) return;
  flushMatchSave();
  // 重新进同一间房也要立新检查点，参战和观战可能拿到不同的视图。
  if (roomCode) forgetMatchCheckpoint(key);
  scopedKey = key;
}

export interface MatchMeta {
  createdAt: number;
  updatedAt: number;
  /** 当前应该由谁操作 */
  pendingFor: PlayerId;
}

export interface MatchCamera {
  board: BoardId;
  zoom: number;
  /** 视口中心在整张地图上的比例，换屏幕尺寸后仍指向同一片地形。 */
  x: number;
  y: number;
}

export function saveMatchCamera(state: GameState, camera: MatchCamera): void {
  if (suspended) return;
  const { seed, w, h } = state;
  try {
    localStorage.setItem(`${scopedKey}:camera`, JSON.stringify({ seed, w, h, ...camera }));
  } catch {
    // 浏览器禁用本地存储时仍可正常下棋。
  }
}

export function loadMatchCamera(state: GameState): MatchCamera | null {
  try {
    const raw = localStorage.getItem(`${scopedKey}:camera`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as MatchCamera & Pick<GameState, 'seed' | 'w' | 'h'>;
    if (!saved || saved.seed !== state.seed || saved.w !== earthW(state) || saved.h !== earthH(state)) return null;
    const { board, zoom, x, y } = saved;
    if (typeof board !== 'string' || !Number.isFinite(zoom) ||
        !Number.isFinite(x) || x < 0 || x > 1 || !Number.isFinite(y) || y < 0 || y > 1) return null;
    return { board, zoom, x, y };
  } catch {
    return null;
  }
}

export function clearMatchCamera(): void {
  try {
    localStorage.removeItem(`${scopedKey}:camera`);
  } catch {
    // 有些浏览器不允许访问本地存储。
  }
}

function takePending(): typeof pending {
  if (saveTimer !== undefined) clearTimeout(saveTimer);
  saveTimer = undefined;
  const current = pending;
  pending = null;
  return current;
}

/** 窗口从第一步开始计时，连续行动时也会定期落盘。 */
export function queueMatchSave(s: GameState): void {
  if (suspended) return;
  pending = { key: scopedKey, state: s };
  saveTimer ??= setTimeout(flushMatchSave, AUTOSAVE_MS);
}

export function saveMatch(s: GameState): void {
  if (suspended) return;
  pending = { key: scopedKey, state: s };
  flushMatchSave();
}

export function flushMatchSave(): void {
  const save = takePending();
  if (!save) return;
  const { key, state } = save;
  try {
    writeMatchRecord(localStorage, key, state, { roomSnapshot: key !== MATCH_KEY });
    const prev = loadMeta();
    const now = Date.now();
    const meta: MatchMeta = {
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      pendingFor: state.current,
    };
    localStorage.setItem(KEY_META, JSON.stringify(meta));
  } catch {
    // 隐私模式下 localStorage 不可写，静默降级为纯内存对局
  }
}


/**
 * 摘掉"这一版已经不存在的兵种"。
 *
 * **2026-12-04 搬进 `core/save-migrate.ts`**（它本来就是迁移，不该长在界面层）。
 * 这里留一个转调，是因为测试和界面还有几处在用它。
 * 新代码请直接用 `save-migrate.ts` 里那个。
 */
export function pruneUnknownUnits(s: GameState): number {
  return pruneUnknownUnitEntries(s);
}

/**
 * 这一槽里是不是真的躺着一份存档（区别于"从没存过"）。
 *
 * 用途只有一个：`loadMatch` 读不出来时，判断"该不该备份 + 报错"。
 * 读不出可能是两种：① 真没有存档；② 有一份但版本太老/格式认不出。
 * 前者什么都不用做，后者必须留证据。
 */
function rawMatchExists(): boolean {
  try {
    return localStorage.getItem(scopedKey) !== null;
  } catch {
    return false;
  }
}

/**
 * 存档读不开：备份原档 + 说一句人话。
 *
 * 为什么要有这一步（2026-12-04，旧存档修改器）：
 *   以前 `version !== 4` 那行是**直接 `clearMatch()` 重开**——玩家的局没了，
 *   而且没有任何痕迹能查。现在的原则是"**修不好也不许静默丢**"：
 *   先落到 `*.broken.<n>`，再让人知道发生了什么。
 *
 * 备份用的是已有的 `backupMatch`（会自增编号、连增量一起存），
 * 不另写一套。
 */
export function reportUnreadableMatch(): void {
  const kept = backupMatch(scopedKey);
  const msg =
    '你上一局的存档是更早的格式，这一版读不开了。已经帮你留了一份备份，' +
    '不会再被覆盖。这一局会新开。';
  console.warn(`[存档] ${msg}${kept ? '（备份已保存）' : '（备份没保存成功，可能是浏览器不允许本地存储）'}`);
  // 界面层能听到就弹一下；听不到（测试环境）也不报错
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('warchess:save-unreadable', { detail: { kept, msg } }));
    } catch {
      /* 老浏览器不支持 CustomEvent 构造：日志已经有了，够了 */
    }
  }
}

export function loadMatch(): GameState | null {
  flushMatchSave();
  try {
    const parsed = readMatchRecord(localStorage, scopedKey);
    if (!parsed) {
      /*
       * 读不出来 = 版本太老 / 认不出（`decodeGameState` 返回了 null）。
       *
       * **不要静默当"没有存档"。** 2026-12-04 起：先把原档留一份
       * `warchess:match:v1.broken.<n>`，再返回 null 让上层开新局。
       * 这样玩家看到"这局读不开了"，作者能拿备份查；以前是存档凭空消失。
       *
       * 只在**真的有一份原始数据**时才备份——`readMatchRecord` 返回 null 也
       * 可能本来就是空（没存过档），那种情况备份没意义。
       */
      if (rawMatchExists()) reportUnreadableMatch();
      return null;
    }
    /*
     * 关卡改过之后：**照样续档，只提醒一句**。
     *
     * `createMatch` 把关卡整包快照进 `config.level`，所以旧存档跑的是旧内容——
     * 但它是**自洽的**（事件、城位、部署都来自同一份快照），不会崩。
     *
     * 之前这里写的是"不一致就当没有存档"（`return null`），直接扔掉了存档。
     * 那一下同时干掉两样东西：**「继续上一局」不见了**，而且**配置也回到默认**——
     * 因为新开局的默认配置本来就寄生在这一局的 `state.config` 上。
     * 对作者是方便（不用手动清缓存），对玩家是灾难。所以改成只警告。
     *
     * 想验证新版关卡：开一局新的就行（或者在开发者工具里清掉 localStorage）。
     */
    const snap = parsed.config?.level;
    if (snap?.id) {
      const now = levelById(snap.id);
      if (now) {
        const changed =
          JSON.stringify(now.events ?? []) !== JSON.stringify(snap.events ?? []) ||
          JSON.stringify(now.map?.rows ?? []) !== JSON.stringify(snap.map?.rows ?? []);
        if (changed) {
          console.warn(
            `[存档] 关卡「${now.name}」在保存之后改过，这一局按旧版本继续。想看新版请开新局。`,
          );
        }
      }
    }
    // 老存档里双方还叫"我方/敌方"：读出来顺手换成红蓝，不用玩家重开一局
    // （2026-12-04 起，这一串连同兵种表、扩展 id、选卡池、摘兵种
    //   **全部搬进 `core/save-migrate.ts` 的 `finishDecode`**，并且已经在
    //   `decodeGameState` 里统一跑过了。这里不再手写，否则又是第二份。）
    return parsed;
  } catch {
    return null;
  }
}
export function loadMeta(): MatchMeta | null {
  try {
    const raw = localStorage.getItem(KEY_META);
    if (!raw) return null;
    return JSON.parse(raw) as MatchMeta;
  } catch {
    return null;
  }
}

export function clearMatch(): void {
  takePending();
  clearMatchCamera();
  try {
    clearMatchRecord(localStorage, scopedKey);
    localStorage.removeItem(KEY_META);
  } catch {
    // ignore
  }
}

export function backupMatch(key = scopedKey): boolean {
  let raw = localStorage.getItem(key);
  let delta = localStorage.getItem(`${key}:delta`);
  if (pending?.key === key) {
    raw = JSON.stringify(encodeGameState(pending.state));
    delta = null;
  } else {
    try {
      const full = readMatchRecord(localStorage, key);
      if (full) {
        raw = JSON.stringify(full);
        delta = null;
      }
    } catch {
      // 检查点损坏时保留原文和增量。
    }
  }
  if (raw === null && delta === null) return false;
  const base = `${key}.broken`;
  let backup = base;
  for (let index = 2; localStorage.getItem(backup) !== null || localStorage.getItem(`${backup}:delta`) !== null; index++) {
    backup = `${base}.${index}`;
  }
  if (raw !== null) localStorage.setItem(backup, raw);
  if (delta !== null) localStorage.setItem(`${backup}:delta`, delta);
  return true;
}

export function resetLocalMatch(): void {
  backupMatch(MATCH_KEY);
  if (pending?.key === MATCH_KEY) takePending();
  clearMatchRecord(localStorage, MATCH_KEY);
  localStorage.removeItem(`${MATCH_KEY}:camera`);
  if (scopedKey === MATCH_KEY) {
    suspended = true;
    localStorage.removeItem(KEY_META);
  }
}

/** 导出成一段文本，可以直接发微信给对方 */
export function exportMatch(s: GameState): string {
  return JSON.stringify({ kind: 'warchess-match', version: 2, state: encodeGameState(s) });
}

/**
 * 读一段存档文本。
 *
 * 除了「导出对局」那种 `warchess-match`，也收 `kind: 'snapshot'`——
 * 那是「反馈」面板拍下来的 bug 快照（见 core/snapshot.ts）。它的 `state`
 * 就是同一个完整局面，所以收到别人发来的一份快照，直接粘进来就能站到那一格上，
 * 不用先写脚本把 state 抠出来。
 */
export function importMatch(text: string): GameState | null {
  try {
    const parsed = JSON.parse(text) as { kind?: string; state?: unknown };
    if (parsed.kind !== 'warchess-match' && parsed.kind !== 'snapshot') return null;
    // 迁移已经在 `decodeGameState` 里统一跑过（见 core/save-migrate.ts），不再手写
    return decodeGameState(parsed.state);
  } catch {
    return null;
  }
}
