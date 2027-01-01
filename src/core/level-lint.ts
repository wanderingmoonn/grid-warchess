/**
 * 关卡的"第二层校验"：**引擎查不了、但编辑器必须拦**的那些事。
 *
 * 为什么不能都塞进 `validateLevel`：
 *   · 它在**建局之前**跑，手里没有本局的兵种表（兵种要看扩展、看玩家勾了哪些）；
 *   · 它的语义是"这份数据能不能建出一局"，坏数据就退回随机地图——那是**保命**，
 *     不是**给作者看**。作者要的是"哪一行、哪一格错了"，而不是一句能跑就行。
 *
 * 所以这里只做两件事：把能确定的错挑出来，把"大概会出问题"的写成警告。
 * **能确定才报错**——虚报一个错，作者会去改一个本来就对的地方，比不报更糟。
 */

import {UNIT_TYPES} from './config.ts';
import { isNaval } from './naval.ts';
import { terrainNameOf as terrainName, terrainPassable, terrainNavigable } from './terrain-defs.ts';
import { EXPANSIONS, expansionUnitsFor, normalizeExpansionIds } from './expansions.ts';
import { airLayer } from './rules.ts';
import { canLayBridgeDeck, isBridgeDef } from './bridges.ts';
import { cityLookup } from './fixed-maps.ts';
import { levelCityPoints, levelSeats } from './level-deployment.ts';
import { loadCustomUnits } from './customUnits.ts';
import { addGeneralSpecialists } from './musou/general.ts';
import { terrainFromChar } from './mapgen.ts';
import { LEVEL_TERRAINS, flattenDo, type DeployUnit, type LevelDef, type LevelDo, type LevelWhen } from './level.ts';
import type { PlayerId, Terrain, UnitTypeDef } from './types.ts';

export interface LevelIssue {
  severity: 'error' | 'warn';
  text: string;
  /** 能定位到某一格时给出来，编辑器可以据此把画布挪过去 */
  at?: { x: number; y: number };
}

/** 建局前能确定的兵种。自选扩展还未确定，关卡必开的扩展已经可以用于摆兵、刷兵与检查。 */
export function knownUnits(level: LevelDef): Record<string, UnitTypeDef> {
  const required = expansionUnitsFor(normalizeExpansionIds(level.expansions?.require ?? []));
  const units = { ...UNIT_TYPES, ...loadCustomUnits(), ...required, ...(level.units ?? {}) };
  if (level.musou?.evolution === 'general-v1') addGeneralSpecialists(units);
  return units;
}

function terrainAt(level: LevelDef, x: number, y: number): Terrain | null {
  const row = level.map.rows[y];
  if (!row || x < 0 || x >= level.map.w) return null;
  return terrainFromChar(row[x] ?? '.');
}

/**
 * 这个兵种能不能站在这种地形上。
 *
 * **导出的**：摆兵面板（`ui/level-army.ts`）要用同一条判据。两边各写一份的话，
 * 会出现"编辑器说能放、建局时被静默跳过"——那是最难查的一类不一致。
 *
 * 判据和引擎的 `tileStandsOk` 对齐到"不会虚报"的程度：
 *   · 水域单位（船）只能待在水面；
 *   · 空中层可以飞越山和水；
 *   · 陆军上水面只警告，可能有掠水能力。
 */
export function standState(def: UnitTypeDef | undefined, t: Terrain, built = false): 'ok' | 'warn' | 'bad' {
  if (!def) return 'ok'; // 未知兵种另有一条警告，别在这儿重复说
  if (built && isBridgeDef(def)) return canLayBridgeDeck(def, { terrain: t }) ? 'ok' : 'bad';
  if (airLayer(def)) return 'ok';
  if (isNaval(def)) return terrainNavigable(t) ? 'ok' : 'bad';
  if (!terrainPassable(t)) return t === 'mountain' ? 'bad' : 'warn';
  return 'ok';
}

/**
 * 校验一张关卡。**顺序固定：先结构（validateLevel 已经做过），再这里这些语义。**
 *
 * 调用方一般是编辑器；`createMatch` 不该调用它——建局时宁可少一批评测，
 * 也不要因为一条"警告"把一局拦下来。
 */
export function lintLevel(level: LevelDef): LevelIssue[] {
  const out: LevelIssue[] = [];
  const known = knownUnits(level);
  const cityPoints = levelCityPoints(level);
  const cityAt = cityLookup(cityPoints);
  const seatList = levelSeats(level);
  /** 这一席有没有城位（2026-12-18 第 3 步：cityless 删了，直接看有没有城位） */
  const hasCityPoints = (seat: PlayerId): boolean => (cityPoints[seat]?.length ?? 0) > 0;

  // 开局只能用指定格。登场和增援可在两格内另找位置，编辑器无法预判届时的占位。
  function checkUnits(units: DeployUnit[] | undefined, label: string, owner: PlayerId, nearby: boolean): void {
    const severity = nearby ? 'warn' : 'error';
    const hint = nearby ? '到时会在两格内另找空位，找不到会跳过。' : '请换一个开局位置。';
    for (const u of units ?? []) {
      const def = known[u.type];
      const at = { x: u.x, y: u.y };
      // 关卡可以跨时代部署，也可能使用只在对局中启用的扩展兵种。
      if (!def) {
        out.push({
          severity: 'warn',
          text: `${label}里的兵种「${u.type}」在编辑器里找不到。请核对拼写和需要启用的扩展。`,
          at,
        });
      }
      const t = terrainAt(level, u.x, u.y);
      if (!t) continue; // 越界由 validateLevel 检查。
      const spot = standState(def, t, u.built);
      if (spot === 'bad') {
        out.push({
          severity,
          text: `${label}的${def?.name ?? u.type}不能放在 (${u.x}, ${u.y}) 的${terrainName(t)}上。${hint}`,
          at,
        });
        continue;
      }
      if (spot === 'warn') {
        out.push({
          severity: 'warn',
          text: `${label}的 (${u.x}, ${u.y}) 是${terrainName(t)}，请确认兵种可以在这里停留。`,
          at,
        });
      }
      const city = cityAt(u.x, u.y);
      if (city && city.seat !== owner) {
        out.push({
          severity,
          text: `${label}把兵摆到了第 ${city.seat} 家的城里 (${u.x}, ${u.y})。${hint}`,
          at,
        });
      }
    }
  }

  /* ---- 开局部署 ---- */
  for (const [key, units] of Object.entries(level.deploy ?? {})) {
    const owner = key as PlayerId;
    // 第 4 步：seats.hidden / 未登场 删了——deploy 全是开局就摆的兵，近处的格站不了就是错
    checkUnits(units, `第 ${owner} 家的部署`, owner, false);
  }

  /*
   * ---- 禁用兵种 ----
   *
   * 只做两条**能确定**的提醒：
   *   · id 在内置、扩展、关卡兵种里都查不到（多半拼错了）；
   *   · 禁了某个席位开局就摆着的兵（开局有一个、但这一关造不出第二个）。
   * 不查"禁了本局根本没开的扩展兵种"——lint 这一层不知道玩家勾了哪些包。
   */
  const banned = level.banUnits ?? [];
  if (banned.length > 0) {
    const inPacks = new Set<string>();
    for (const e of EXPANSIONS) for (const u of e.units ?? []) inPacks.add(u.id);
    for (const id of banned) {
      if (known[id] || inPacks.has(id)) continue;
      out.push({
        severity: 'warn',
        text: `禁用名单里的「${id}」认不出来：内置、扩展和这一关的兵种表里都没有它，多半是拼错了。`,
      });
    }
    for (const [key, list] of Object.entries(level.deploy ?? {})) {
      const hit = (list ?? []).filter((u) => banned.includes(u.type));
      if (hit.length === 0) continue;
      out.push({
        severity: 'warn',
        text: `第 ${key} 家的开局兵力里有 ${hit.length} 个被禁用的兵种（${hit
          .map((u) => known[u.type]?.name ?? u.type)
          .join('、')}）：开局就有一个，但这一关造不出第二个。`,
      });
    }
  }

  /* ---- 事件条件的引用（`fired` 串事件） ---- */

  /*
   * 条件里可以写 `fired: '某条事件'`。这类引用有两个必须查的错：
   *   · 引用了不存在的 id —— 条件永远不成立，而且不报错；
   *   · 互相等待（A 等 B、B 等 A）—— 两件事都不会触发。
   * 还有一个值得提醒但不算错的：引用了一个 `repeat` 事件——它第一次触发之后
   * `fired` 就恒为真，引用它的条件不会"每次跟着再来一次"。
   */
  const eventIds = new Set((level.events ?? []).map((e) => e.id));
  /** 条件里所有 `fired` 叶子（带次数） */
  const firedLeaves = (when: LevelWhen): Array<{ id: string; times?: number; op?: string }> => {
    if ('all' in when) return when.all.flatMap(firedLeaves);
    if ('any' in when) return when.any.flatMap(firedLeaves);
    if ('not' in when) return firedLeaves(when.not);
    return when.kind === 'fired' ? [when] : [];
  };
  /** 这个条件至少需要目标事件发生几次 */
  const needTimes = (leaf: { times?: number; op?: string }): number => {
    if (leaf.times === undefined) return 1;
    if (leaf.op === '>') return leaf.times + 1;
    if (leaf.op === '<' || leaf.op === '<=') return 1;
    return leaf.times;
  };
  const refGraph = new Map<string, string[]>();
  for (const ev of level.events ?? []) {
    const leaves = firedLeaves(ev.when);
    refGraph.set(
      ev.id,
      /* 自引用（事件在自己的条件里写 `fired(自己, times: 1)`）是 `repeat` 事件的
       * 「只做一次」模板（见 level.ts 自引用说明），不是「互相等待」，不参与找环。 */
      leaves.map((l) => l.id).filter((id) => id !== ev.id),
    );
    for (const leaf of leaves) {
      if (!eventIds.has(leaf.id)) {
        out.push({
          severity: 'error',
          text: `事件「${ev.id}」的条件引用了不存在的「${leaf.id}」：这个条件永远不会成立。`,
        });
        continue;
      }
      const target = (level.events ?? []).find((e) => e.id === leaf.id);
      if (target?.repeat === true) {
        /*
         * 引用了会重复触发的事件：
         *   · 写了次数 → 正是它的用途（"第 3 次走进来"），不提醒；
         *   · 没写次数 → 第一次之后条件恒为真，作者可能想要"每次跟着来"。
         */
        if (leaf.times === undefined) {
          out.push({
            severity: 'warn',
            text: `事件「${ev.id}」引用了会重复触发的「${leaf.id}」：它第一次触发之后这个条件就恒为真，「${ev.id}」不会跟着再来一次。要"第几次"就填次数。`,
          });
        }
      } else if (needTimes(leaf) >= 2) {
        out.push({
          severity: 'error',
          text: `事件「${ev.id}」要「${leaf.id}」发生 ${needTimes(leaf)} 次，但它不是 repeat 事件：普通事件只触发一次，这个条件永远不会成立。`,
        });
      }
    }
  }
  /* 找环：DFS 的三色标记，找到一条就报，报多了也是同一件事 */
  const mark = new Map<string, 0 | 1 | 2>();
  const findCycle = (id: string, trail: string[]): string[] | null => {
    const st = mark.get(id) ?? 0;
    if (st === 1) {
      const at = trail.indexOf(id);
      return [...(at >= 0 ? trail.slice(at) : trail), id];
    }
    if (st === 2) return null;
    mark.set(id, 1);
    for (const next of refGraph.get(id) ?? []) {
      if (!refGraph.has(next)) continue;
      const found = findCycle(next, [...trail, id]);
      if (found) return found;
    }
    mark.set(id, 2);
    return null;
  };
  for (const id of refGraph.keys()) {
    const cycle = findCycle(id, []);
    if (cycle) {
      out.push({
        severity: 'error',
        text: `事件之间互相等待（${cycle.join(' → ')}）：它们一条都不会触发，因为谁也等不到谁。`,
      });
      break;
    }
  }

  /*
   * 局势条件看的是"这一家的城"。没有城的席位（`cityless`）这两条恒为 0，
   * 写了就是永远不会成立的那一半——提醒一句，作者大多是想写给有城的那家。
   */
  const stateLeaves = (when: LevelWhen): Array<{ kind: string; seat: string }> => {
    if ('all' in when) return when.all.flatMap(stateLeaves);
    if ('any' in when) return when.any.flatMap(stateLeaves);
    if ('not' in when) return stateLeaves(when.not);
    return when.kind === 'cityEra' || when.kind === 'cityHp' ? [when] : [];
  };
  for (const ev of level.events ?? []) {
    for (const leaf of stateLeaves(ev.when)) {
      if (!hasCityPoints(leaf.seat as PlayerId)) {
        out.push({
          severity: 'warn',
          text: `事件「${ev.id}」的条件看的是第 ${leaf.seat} 家的城，但这一席没有城：这一条恒为 0。`,
        });
      }
    }
  }

  /* ---- 事件 ---- */
  for (const ev of level.events ?? []) {
    const acts = flattenDo(ev.do);
    /*
     * 改地形的提示算"说过话了"（2026-12-06）：`log` 和 `card` 都算。
     * 原来只认 `say`，`say` 删掉之后这里会永远 false，
     * 于是"改了地形却没提示"的警告会对**每一处**改地形都报一次。
     */
    const hasSay = acts.some((a) => a.kind === 'log' || a.kind === 'card');
    for (const act of acts) {
      if (act.kind === 'spawn') {
        checkUnits(act.units, `事件「${ev.id}」刷兵`, act.owner, true);
      }
      if (act.kind === 'addSeat' && act.units && act.units.length > 0) {
        // 第 4 步：addSeat 的登场兵和刷兵同一种写法——到时会就近找空位，所以用「附近能站」口径
        checkUnits(act.units, `事件「${ev.id}」给第 ${act.seat} 家摆的兵`, act.seat, true);
      }
      if (act.kind === 'terrain') {
        checkTerrainAction(ev.id, act, level, hasSay, out);
      }
    }
  }

  /*
   * 「没有城位」的席位必须写 `deploy`。
   *
   * 2026-12-18 第 3 步：删了 `cityless`，没城改成「这一席在关卡里没有城位」现算。
   * 没有城（也没有产线）的席位如果还不写 `deploy` → 开局零兵 → 没法行动，
   * 在 ≥3 人标准战役里第一帧就出局；在关卡里也永远轮不到它做事。
   * 所以照旧在编辑器里当场拦。
   */
  for (const seat of seatList) {
    if (hasCityPoints(seat)) continue;
    const list = level.deploy?.[seat] ?? [];
    if (list.length === 0) {
      out.push({
        severity: 'error',
        text: `第 ${seat} 家没有城位，又没写开局兵力。它会以零兵开局、没法行动——去「摆兵」里给它摆几个兵。`,
      });
    }
  }

  /* ---- 胜负 ---- */
  /*
   * `onlyGoals` 会把"城丢光 / 没兵"那套通用判负整个关掉（2026-12-06）。
   * 所以它**必须配至少一条目标**，否则这一局永远结束不了——
   * 玩家会把兵打完、城占光，界面还是一动不动。
   */
  if (level.onlyGoals === true && (level.goals ?? []).length === 0) {
    out.push({
      severity: 'error',
      text: '开了「只按目标判胜负」，但一条目标都没写——这一局永远结束不了。要么写一条目标，要么关掉这个开关。',
    });
  }
  for (const goal of level.goals ?? []) {
    /*
     * 护送：点亮区域必须和终点**完全一致**。
     *
     * 玩家看不见"终点判定框"，他是拿雾里亮起来的那片当终点的。亮区只要比终点
     * 大一圈，就会出现"信使明明已经到了亮着的地方，怎么没赢"——实测踩过。
     */
    if (goal.kind === 'escort') {
      const z = goal.zone;
      for (const e of level.events ?? []) {
        for (const act of flattenDo(e.do)) {
          if (act.kind !== 'reveal') continue;
          const r = act.zone;
          const same = r.x0 === z.x0 && r.y0 === z.y0 && r.x1 === z.x1 && r.y1 === z.y1;
          const overlap = r.x0 <= z.x1 && r.x1 >= z.x0 && r.y0 <= z.y1 && r.y1 >= z.y0;
          if (same || !overlap) continue;
          out.push({
            severity: 'warn',
            text: `事件「${e.id}」点亮的区域 (${r.x0},${r.y0})–(${r.x1},${r.y1}) 和「护送」的终点 (${z.x0},${z.y0})–(${z.x1},${z.y1}) 不一致：玩家会拿亮区当终点，走到边上以为赢了。`,
          });
        }
      }
      continue;
    }
    if (goal.kind !== 'killTarget' && goal.kind !== 'keepTarget') continue;
    /*
     * 目标兵种必须是"造不出来"的兵种。
     *
     * 否则对面一边死一边补，这个条件永远不会成立——玩家会以为"我明明杀了他"。
     * 正确写法是在 `level.units` 里自带一个 `summonedOnly: true` 的单位。
     */
    const type = goal.unitType;
    if (!type) continue;
    const def = known[type];
    const label = goal.kind === 'killTarget' ? '击杀目标' : '保护目标';
    if (!def) {
      out.push({
        severity: 'error',
        text: `「${label}」的兵种「${type}」不存在，这个条件永远不会成立（不是白送胜利，是永远打不完）。`,
      });
    } else if (def.summonedOnly !== true && !banned.includes(type) && seatList.some(hasCityPoints)) {
      /*
       * 固定编队的无城关和禁止生产的兵种不会从城中补员。
       * 只警告，不拦。
       *
       * 严格说这个条件"很难成立"而不是"不可能"：把对面的城全打掉、或者一口气清空同型兵，
       * 它也能成立。所以这是设计选择（虽然多半是没想到），不是配置错误——
       * 2026-11-16 定的口径是"框架内的东西越自由越好，编辑器不替作者判断"。
       */
      out.push({
        severity: 'warn',
        text: `「${label}」的「${def.name}」玩家造得出来，对面会一直补人，条件很难成立。想让它可靠，在 units 里给它加 summonedOnly: true。`,
      });
    }
  }

  /* ---- 覆盖不到的席位（提示，不拦） ---- */
  for (const key of Object.keys(level.deploy ?? {})) {
    if (!seatList.includes(key as PlayerId)) {
      out.push({ severity: 'warn', text: `部署里有第 ${key} 家，但这一关只坐 ${seatList.join(' / ')}。` });
    }
  }

  return out;
}

/**
 * 改地形这条动作的单独特有毛病：作者很容易只写"把水改成深水"，忘了播报。
 * 引擎那边会兜底（城格跳过、兵挤走），但**它不会替你说话**——
 * 玩家只看到地形自己变了，会当成渲染 bug。
 */
function checkTerrainAction(
  eventId: string,
  act: Extract<LevelDo, { kind: 'terrain' }>,
  level: LevelDef,
  hasSay: boolean,
  out: LevelIssue[],
): void {
  if (!hasSay) {
    out.push({
      severity: 'warn',
      text: `事件「${eventId}」改了地形却没配一句播报。玩家只会看到地形自己变了——建议加一条「播报」。`,
    });
  }
  const { x0, y0, x1, y1 } = act.zone;
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  if (right < 0 || bottom < 0 || left >= level.map.w || top >= level.map.h) {
    out.push({
      severity: 'error',
      text: `事件「${eventId}」改地形的区域整块在地图外，永远不会生效。`,
    });
    return;
  }

  /*
   * 目标地形必须是"事件能改的"。
   *
   * 地图字符表（`TERRAIN_CHARS`）比这里宽：地图上能画桥 `=`、虚空 `#`、甲板 `_`。
   * 但事件改地形**改不了桥**——桥面由桥单位维持，`syncBridges` 每步对账，
   * 写进去的桥面下一步会被悄悄改回水面。作者会以为"我写了但没生效"。
   */
  if (!LEVEL_TERRAINS.includes(act.to as (typeof LEVEL_TERRAINS)[number])) {
    out.push({
      severity: 'error',
      text: `事件「${eventId}」想把地形改成「${terrainName(act.to as Terrain)}」，这一项不能由事件改（桥面、城、虚空都不行）。`,
    });
  }

  /*
   * 改成深水会**把这一片里的桥冲垮**（桥面撑得住浅水/干河床，撑不住深水）。
   * 这是目前"用事件拆桥"的唯一办法，所以不是错误；但桥上要是有兵会被挤走，
   * 值得先提醒一句——作者多半是想要这个效果，只是没想到连人一起波及。
   */
  if (act.to === 'deep') {
    let bridges = 0;
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        if (terrainAt(level, x, y) === 'bridge') bridges += 1;
      }
    }
    if (bridges > 0) {
      out.push({
        severity: 'warn',
        text: `事件「${eventId}」把 ${bridges} 格桥面改成了深水：桥会被冲垮，站在上面的兵会被挤走。这是"用事件拆桥"的正常做法，确认一下是不是想要的。`,
      });
    }
  }
}
