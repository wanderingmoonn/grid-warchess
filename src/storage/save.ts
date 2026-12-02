import { earthW, earthH } from '../core/query.ts';
import { migrateBridges } from '../core/bridges.ts';
/**
 * 存档层（本机）。
 *
 * 连续动作合并写入，结束回合和离开页面时立即保存。
 * 联机槽保存服务端已经下发的席位视图，和本机对局分开。
 */

import { normalizeUnitTypes } from '../core/customUnits.ts';
// 扩展 id 会被合并/改名（2026-11-04 十六个包并成四个），老存档读进来必须先迁移，
// 否则 config 里留着旧 id，运行期按新 id 查不到包——表现就是"读档后扩展全失效"
import { normalizeExpansionIds } from '../core/expansions.ts';
import { normalizePlayerNames } from '../core/setup.ts';
import { pruneLegacyDraftPool } from '../core/draft.ts';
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
 * 兵种会被删：2026-11-09 的 `med_crossbow`（弩手）就因为和本体弩兵重复被拿掉了。
 * 而 `utype()` 对不认识的 id 是**直接抛错**的（`本局没有兵种: xx`），
 * 存档里只要站着一个，这一局就再也读不开——不是少一个兵，是整局打不开。
 *
 * 只摘单位本身：
 *   · 货舱里的也跟着摘（船上的弩手同样会让 `utype` 炸）；
 *   · 选卡名单里残留的 id 不用管——`canUseType` 先查 `unitTypes`，查不到就当没有；
 *   · 战报是历史文本，改它反而是篡改记录。
 *
 * 返回摘掉几个，方便测试断言。
 */
export function pruneUnknownUnits(s: GameState): number {
  if (!Array.isArray(s.units)) return 0;
  const known = (id: string): boolean => !!s.unitTypes?.[id];
  let dropped = 0;
  s.units = s.units.filter((u) => {
    if (known(u.type)) return true;
    dropped += 1;
    return false;
  });
  for (const u of s.units) {
    if (!u.cargo || u.cargo.length === 0) continue;
    const before = u.cargo.length;
    u.cargo = u.cargo.filter((c) => known(c.type));
    dropped += before - u.cargo.length;
  }
  return dropped;
}

export function loadMatch(): GameState | null {
  flushMatchSave();
  try {
    const parsed = readMatchRecord(localStorage, scopedKey);
    if (!parsed) return null;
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
    normalizePlayerNames(parsed);
    // 老存档里内嵌的兵种表用的是"整数抗性"，按倍率语义重新折算一次。
    // 只改内存里的这一份，下次落盘自然就是新格式——存档不必为了格式单独迁移。
    if (parsed.unitTypes) normalizeUnitTypes(parsed.unitTypes);
    // 旧扩展 id 迁移（只改内存这份，下次落盘自然写成新格式）
    if (parsed.config?.expansionIds) {
      parsed.config.expansionIds = normalizeExpansionIds(parsed.config.expansionIds);
    }
    // 选卡池是**存下来的**，不会因为规则改了而重抽：11-07 把经济建筑移出卡池
    // 之后，之前存的、打到一半的对局还顶着含磨坊的旧池子。这里就地摘掉
    // （凑不够签位就不动，见 pruneLegacyDraftPool）。同样只改内存这份。
    pruneLegacyDraftPool(parsed);
    // 兵种表会被删（2026-11-09 删了弩手）：存档里残留的旧兵种必须在这里摘掉，
    // 否则 `utype()` 一抛错，这局就是"读不开"而不是"少个兵"。
    pruneUnknownUnits(parsed);
    return migrateBridges(parsed);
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
    const state = decodeGameState(parsed.state);
    if (!state) return null;
    normalizePlayerNames(state);
    return migrateBridges(state);
  } catch {
    return null;
  }
}
