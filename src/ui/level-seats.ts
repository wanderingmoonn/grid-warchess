/**
 * 关卡编辑器的席位面板。
 *
 * 框架里本来就有一整套席位设定（`LevelSeats` / `LevelSetup`），但编辑器一直只让人改 JSON。
 * 结果是"第三家中途登场""这一家的城开局就是铁器"这些**正经设计**，只能靠背字段名。
 * 这个面板把它们搬成能点的东西。
 *
 * 一条原则（2026-11-16 用户定的）：**框架支持的东西，编辑器不许缩窄。**
 * 所以这里没有"推荐值"、没有"这样会变难"的拦截，只有事实性的提示
 * （比如"第三家还没有城，得先去画地图摆一座"）。
 */

import { ERAS } from '../core/config.ts';
import { levelCityPoints } from '../core/level-deployment.ts';
import { validateLevel, type LevelDef, type LevelSeats } from '../core/level.ts';
import type { MapPoint } from '../core/fixed-maps.ts';
import { DEFAULT_PLAYER_NAMES as SEAT_NAME } from '../core/setup.ts';
import { PLAYER_ORDER as SEAT_ORDER, type PlayerId, type SeatCount } from '../core/types.ts';
import {
  EDITOR_CITY_SIZE as CITY_SIZE, cityLookup, cityPlacementIssue, cloneCities, gridFromRows,
  withLevelCities, type CityPoints,
} from './level-grid.ts';
import { esc } from './level-html.ts';
import { toast } from './toast.ts';

export interface LevelSeatsOptions {
  level: LevelDef;
  onApply: (level: LevelDef) => void;
  onClose?: () => void;
}

export function openLevelSeats(opts: LevelSeatsOptions): void {
  const level = opts.level;
  const w = level.map.w;
  const h = level.map.h;

  let count: SeatCount = (level.seats?.count ?? 2) as SeatCount;
  const ai = new Set<PlayerId>(level.seats?.ai ?? []);
  const hidden = new Set<PlayerId>(level.seats?.hidden ?? []);
  /** 没有城的席位（靠开局兵力打）。和"中途登场"互斥，apply 时会拦 */
  const cityless = new Set<PlayerId>(level.seats?.cityless ?? []);
  /** 只记"和开局时代不一样"的那些 */
  const cityEra: Partial<Record<PlayerId, number>> = { ...(level.seats?.cityEra ?? {}) };
  /**
   * 同盟：勾上之后每家行尾多一个「第 N 队」，队号相同的互为友军。
   *
   * 为什么用"队号"而不是"和谁一队"的下拉：同盟是**组关系**，不是单家属性。
   * 用队号，作者一眼就能看出"A、B 都是第 1 队"，也能表达 2v2（1、1、2、2）；
   * 用"和谁一队"则要传递闭包，A 选 B、B 选 C 到底是几人一队，谁都说不清。
   */
  let allied = (level.seats?.teams?.length ?? 0) > 0;
  /** 席位 → 队号。只有 `allied` 为真时才有意义 */
  const teamNo: Partial<Record<PlayerId, number>> = {};
  for (const [gi, group] of (level.seats?.teams ?? []).entries()) {
    for (const seat of group) teamNo[seat] = gi + 1;
  }
  const grid = gridFromRows(level.map.rows, w, h);
  let cities = cloneCities(levelCityPoints(level));
  let startEra = level.setup?.startEra;

  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal wide">
      <div class="modal-head">
        <h2>席位</h2>
        <p>几家、谁交给电脑、谁中途登场、每家的城是第几级。</p>
      </div>
      <div class="modal-body">
        <label class="editor-field level-seat-start">
          <span>开局时代（所有城的默认等级，也决定开局金币）</span>
          <select data-start-era></select>
        </label>
        <div class="field-hint" data-start-hint></div>
        <label class="editor-field">
          <span>开局雾气</span>
          <select class="editor-input" data-fog>
            <option value="">跟默认（开雾）</option>
            <option value="off">关雾（单机制题用这个）</option>
          </select>
        </label>
        <label class="editor-field">
          <span>开局金币（留空＝按时代自动给；写 0 就是一分钱都不给）</span>
          <span class="level-gold-row">
            <input class="editor-input" type="number" min="0" max="9999" step="10"
              placeholder="红方 自动" data-gold="A" />
            <input class="editor-input" type="number" min="0" max="9999" step="10"
              placeholder="蓝方 自动" data-gold="B" />
          </span>
        </label>
        <label class="editor-check">
          <input type="checkbox" data-musou-mode ${level.musou ? 'checked' : ''}>
          无双模式（守军进化）
        </label>
        <div class="field-hint">开启后，玩家靠击杀赚金，城市不产金，默认只能花双倍金币复活开局可进化的守军。请在「摆兵」放入守军，在「扩展与 AI」选择扩展。</div>
        <div class="level-seat-count" data-count></div>
        <div class="level-seat-allies">
          <label class="editor-check"><input type="checkbox" data-allies> 同盟（同一队的互为友军）</label>
          <span class="field-hint" data-allies-hint></span>
        </div>
        <div class="level-seat-list" data-rows></div>
        <div class="field-hint" data-foot></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" data-act="apply">保存</button>
        <button class="btn" data-act="cancel">取消</button>
      </div>
    </div>`;

  const q = <T extends Element>(sel: string): T => mask.querySelector(sel) as T;
  const rowsEl = q<HTMLDivElement>('[data-rows]');
  const countEl = q<HTMLDivElement>('[data-count]');
  const startSel = q<HTMLSelectElement>('[data-start-era]');
  const startHintEl = q<HTMLDivElement>('[data-start-hint]');
  const footEl = q<HTMLDivElement>('[data-foot]');
  const alliesBox = q<HTMLInputElement>('[data-allies]');
  const alliesHintEl = q<HTMLSpanElement>('[data-allies-hint]');

  startSel.innerHTML =
    `<option value="">跟面板走（玩家自己选）</option>` +
    ERAS.map((e) => `<option value="${e.level}">${esc(e.name)}（第 ${e.level} 级）</option>`).join('');
  startSel.value = startEra === undefined ? '' : String(startEra);
  const fogSel = mask.querySelector<HTMLSelectElement>('[data-fog]');
  if (fogSel) fogSel.value = level.setup?.fog === false ? 'off' : '';
  for (const seat of ['A', 'B'] as PlayerId[]) {
    const box = mask.querySelector<HTMLInputElement>(`[data-gold="${seat}"]`);
    const v = level.setup?.gold?.[seat];
    if (box && v !== undefined) box.value = String(v);
  }

  const seated = (): PlayerId[] => SEAT_ORDER.slice(0, count);

  /**
   * 这一席的队号。没设过的按"自己一队"算（第 index+1 队）——
   * 这样打开同盟开关的瞬间不会出现"没选队"的空档，作者看到的就是明确的第 N 队。
   */
  const teamNoOf = (seat: PlayerId): number => teamNo[seat] ?? seated().indexOf(seat) + 1;

  /**
   * 给新加的一家找一块能放城的地方。
   *
   * 为什么不直接拒绝"没有城就不能加第三家"：那样流程会死锁——
   * 加不了第三家，就没法在画布上摆它的城；而画布的席位页签是跟着 `seats.count` 走的。
   * 所以先塞到角落，作者再去画布挪。找不到空地才真的拒绝。
   */
  const findCitySpot = (occupied: CityPoints): MapPoint | null => {
    const cityAt = cityLookup(occupied);
    const candidates: MapPoint[] = [
      { x: 1, y: h - 1 - CITY_SIZE },
      { x: w - 1 - CITY_SIZE, y: 1 },
      { x: 1, y: 1 },
      { x: w - 1 - CITY_SIZE, y: h - 1 - CITY_SIZE },
      { x: Math.floor((w - CITY_SIZE) / 2), y: Math.floor((h - CITY_SIZE) / 2) },
    ];
    const preferred = candidates.find((p) => !cityPlacementIssue(grid, cityAt, p.x, p.y));
    if (preferred) return preferred;
    // 角落和中心都被占用时，贴边等其他合法位置仍可放城。
    for (let y = 0; y <= h - CITY_SIZE; y += 1) {
      for (let x = 0; x <= w - CITY_SIZE; x += 1) {
        if (!cityPlacementIssue(grid, cityAt, x, y)) return { x, y };
      }
    }
    return null;
  };

  const setCount = (n: SeatCount): void => {
    if (n === count) return;
    if (n > count) {
      // 一次加多席，全都找到位置才写回，避免半途失败后留下未入席的城。
      const pending = { ...cities };
      for (const seat of SEAT_ORDER.slice(count, n)) {
        const spot = findCitySpot(pending);
        if (!spot) {
          footEl.textContent = `无法增加到 ${n} 家。请先去「画地图」为${SEAT_NAME[seat]}腾出 ${CITY_SIZE}×${CITY_SIZE} 的空地。`;
          return;
        }
        pending[seat] = [spot];
      }
      cities = pending;
    } else {
      // 减席位：把尾巴上那几家的城 / 晚登场 / 时代一起清掉，别留下查不到的脏数据
      for (const seat of SEAT_ORDER.slice(n, count)) {
        delete cities[seat];
        cityless.delete(seat);
        hidden.delete(seat);
        delete cityEra[seat];
        delete teamNo[seat];
      }
    }
    count = n;
    for (const seat of [...ai]) if (!seated().includes(seat)) ai.delete(seat);
    // 两家局谈不上一同盟（一队就没有敌人），减到 2 家时把开关和队号一起关掉
    if (count < 3 && allied) {
      allied = false;
      for (const seat of Object.keys(teamNo) as PlayerId[]) delete teamNo[seat];
    }
    render();
  };

  const render = (): void => {
    alliesBox.checked = allied;
    alliesBox.disabled = count < 3;
    alliesHintEl.textContent =
      count < 3
        ? '（至少 3 家才谈得上同盟：两家一队就没有敌人了）'
        : allied
          ? '队号相同的互为友军：不能互打、可以穿过对方的兵、按队判胜负。视野仍然各看各的。'
          : '不勾就是各自为战。勾上之后每家行尾会出现「第 N 队」。';
    countEl.innerHTML = [2, 3, 4, 5, 6]
      .map(
        (n) => `<button type="button" class="chip ${count === n ? 'active' : ''}" data-count-btn="${n}">${n} 家</button>`,
      )
      .join('');

    rowsEl.innerHTML = seated()
      .map((seat) => {
        const hasCity = (cities[seat]?.length ?? 0) > 0;
        const eraSel = `<select data-era-for="${seat}">
            <option value="">跟开局一样</option>
            ${ERAS.map(
              (e) =>
                `<option value="${e.level}" ${Number(cityEra[seat]) === e.level ? 'selected' : ''}>${esc(
                  e.name,
                )}</option>`,
            ).join('')}
          </select>`;
        return `<div class="level-seat-row lv-${seat}">
            <span class="level-seat-name">${SEAT_NAME[seat] ?? seat}</span>
            <label class="editor-check"><input type="checkbox" data-ai-for="${seat}" ${
              ai.has(seat) ? 'checked' : ''
            }> 电脑托管</label>
            <label class="editor-check"><input type="checkbox" data-hidden-for="${seat}" ${
              hidden.has(seat) ? 'checked' : ''
            }> 中途才登场</label>
            <label class="editor-check"><input type="checkbox" data-cityless-for="${seat}" ${
              cityless.has(seat) ? 'checked' : ''
            }> 没有城</label>
            ${
              cityless.has(seat)
                ? '<span class="level-seat-city">靠开局兵力打（没有产线、没有收入）</span>'
                : `<label class="level-seat-era">城的时代 ${eraSel}</label>
                   <span class="level-seat-city ${hasCity ? '' : 'is-missing'}">${hasCity ? '有城' : '没有城'}</span>`
            }
            ${
              allied
                ? `<label class="level-seat-era">队伍 <select data-team-for="${seat}">${seated()
                    .map(
                      (_, k) =>
                        `<option value="${k + 1}" ${teamNoOf(seat) === k + 1 ? 'selected' : ''}>第 ${
                          k + 1
                        } 队</option>`,
                    )
                    .join('')}</select></label>`
                : ''
            }
          </div>`;
      })
      .join('');

    const startLabel =
      startEra === undefined
        ? '开局时代：不锁定，玩家自己选（锁了就等于锁开局金币）'
        : `开局时代：锁定 ${ERAS[startEra - 1]?.name ?? startEra}`;
    startHintEl.textContent = startLabel;

    const noCity = seated().filter((seat) => !cityless.has(seat) && !cities[seat]?.length);
    footEl.textContent =
      noCity.length > 0
        ? `${noCity.map((s) => SEAT_NAME[s] ?? s).join('、')}还没有城。${noCity.some((s) => s !== 'A' && s !== 'B') ? '去「画地图」给它们各摆一座。' : ''}`
        : '城位可以在「画地图」里调整。中途登场的席位还需要在「事件」里设置登场时机。';
  };

  mask.addEventListener('change', (ev) => {
    const el = ev.target as HTMLElement;
    if (el === alliesBox) {
      if (!alliesBox.checked) {
        allied = false;
        for (const seat of Object.keys(teamNo) as PlayerId[]) delete teamNo[seat];
        render();
        return;
      }
      if (count < 3) {
        // 按钮已经 disabled，这里是兜底（键盘/脚本触发）
        render();
        return;
      }
      /*
       * 打开同盟：默认把前两家并成一队，其余各自一队。
       * 合作关最常见的形状就是"两个玩家打第三家"，默认值直接是它，
       * 省得作者每次都要改两遍下拉。
       */
      allied = true;
      for (const seat of Object.keys(teamNo) as PlayerId[]) delete teamNo[seat];
      const seats = seated();
      teamNo[seats[0]!] = 1;
      teamNo[seats[1]!] = 1;
      for (let k = 2; k < seats.length; k += 1) teamNo[seats[k]!] = k === 2 ? 2 : k;
      render();
      return;
    }
    const teamSeat = el.getAttribute('data-team-for') as PlayerId | null;
    if (teamSeat) {
      teamNo[teamSeat] = Number((el as HTMLSelectElement).value) || 1;
      return;
    }
    if (el === startSel) {
      startEra = startSel.value === '' ? undefined : Number(startSel.value);
      render();
      return;
    }
    const aiSeat = el.getAttribute('data-ai-for') as PlayerId | null;
    if (aiSeat) {
      if ((el as HTMLInputElement).checked) ai.add(aiSeat);
      else ai.delete(aiSeat);
      return;
    }
    const hiddenSeat = el.getAttribute('data-hidden-for') as PlayerId | null;
    if (hiddenSeat) {
      if ((el as HTMLInputElement).checked) hidden.add(hiddenSeat);
      else hidden.delete(hiddenSeat);
      render();
      return;
    }
    const citylessSeat = el.getAttribute('data-cityless-for') as PlayerId | null;
    if (citylessSeat) {
      if ((el as HTMLInputElement).checked) {
        // 保存时再移除城和时代，勾错后取消能完整还原。
        cityless.add(citylessSeat);
      } else {
        if (!cities[citylessSeat]?.length) {
          const spot = findCitySpot(cities);
          if (!spot) {
            render();
            footEl.textContent = `请先去「画地图」为${SEAT_NAME[citylessSeat]}腾出 ${CITY_SIZE}×${CITY_SIZE} 的空地，再取消「没有城」。`;
            return;
          }
          cities[citylessSeat] = [spot];
        }
        cityless.delete(citylessSeat);
      }
      render();
      return;
    }

    const eraSeat = el.getAttribute('data-era-for') as PlayerId | null;
    if (eraSeat) {
      const v = (el as HTMLSelectElement).value;
      if (v === '') delete cityEra[eraSeat];
      else cityEra[eraSeat] = Number(v);
    }
  });

  mask.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const countBtn = t.closest<HTMLElement>('[data-count-btn]');
    if (countBtn) {
      setCount(Number(countBtn.dataset.countBtn) as SeatCount);
      return;
    }
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'cancel') {
      mask.remove();
      opts.onClose?.();
      return;
    }
    if (act === 'apply') {
      const clash = [...cityless].filter((seat) => hidden.has(seat));
      if (clash.length > 0) {
        footEl.textContent = `${clash.map((s) => SEAT_NAME[s] ?? s).join('、')}同时被标成「没有城」和「中途才登场」：未登场要靠 deploy 事件放城，这两件事冲突。`;
        return;
      }
      /*
       * 同盟：队号分组。校验三条，都是"写错就造出坏局面"的：
       * 队数不足 2（没有敌人）、某队只剩已出局的人（这里不涉及）、
       * 或者把 2 家勾成一队。
       */
      let teams: PlayerId[][] | undefined;
      if (allied) {
        const groups = new Map<number, PlayerId[]>();
        for (const seat of seated()) {
          const n = teamNoOf(seat);
          const list = groups.get(n) ?? [];
          list.push(seat);
          groups.set(n, list);
        }
        const list = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, g]) => g);
        if (list.length < 2) {
          footEl.textContent = '所有席位都被分进了同一个队——那样就没有敌人了。至少留一家在外面。';
          return;
        }
        teams = list;
      }

      const eras = { ...cityEra };
      for (const seat of cityless) delete eras[seat];
      const noUpgrade = level.seats?.noUpgrade?.filter((seat) => seated().includes(seat));
      const seats: LevelSeats = {
        count,
        ...(cityless.size > 0 ? { cityless: [...cityless] } : {}),
        ...(teams ? { teams } : {}),
        // 显式写出来（含空数组）：这是"这一关的硬设定"，不留给面板去猜
        ai: [...ai],
        ...(hidden.size > 0 ? { hidden: [...hidden] } : {}),
        ...(Object.keys(eras).length > 0 ? { cityEra: eras } : {}),
        ...(noUpgrade?.length ? { noUpgrade } : {}),
      };
      const next = withLevelCities({ ...level, seats }, cities);
      if (q<HTMLInputElement>('[data-musou-mode]').checked) {
        next.musou ??= { evolution: 'general-v1' };
      } else {
        delete next.musou;
      }
      const setup = { ...(level.setup ?? {}) };
      if (startEra === undefined) delete (setup as { startEra?: number }).startEra;
      else setup.startEra = startEra;

      /*
       * 开局金：输入框留空 = 不写（保持"按时代给"）。
       * 写 0 是**有含义**的（一分钱都不给），所以判的是空串而不是 falsy。
       */
      /* 雾：只表达"关"；"跟默认"就不写字段 */
      const fogBox = mask.querySelector<HTMLSelectElement>('[data-fog]');
      if (fogBox?.value === 'off') setup.fog = false;
      else delete (setup as { fog?: boolean }).fog;

      const gold: Partial<Record<PlayerId, number>> = {};
      for (const seat of seated()) {
        const box = mask.querySelector<HTMLInputElement>(`[data-gold="${seat}"]`);
        // 面板只显示红蓝两家的输入框，保留其余在场席位的开局金（包括 0）。
        const raw = box ? box.value.trim() : String(level.setup?.gold?.[seat] ?? '');
        if (raw === '') continue;
        const n = Math.round(Number(raw));
        if (!Number.isFinite(n) || n < 0 || n > 9999) {
          footEl.textContent = `第 ${seat} 家的开局金要落在 0~9999 之间（现在 ${raw}）`;
          return;
        }
        gold[seat] = n;
      }
      if (Object.keys(gold).length > 0) setup.gold = gold;
      else delete (setup as { gold?: unknown }).gold;
      if (Object.keys(setup).length > 0) next.setup = setup;
      else delete (next as { setup?: unknown }).setup;

      const checked = validateLevel(next);
      if (!checked.ok) {
        footEl.textContent = checked.errors.join('。');
        return;
      }
      opts.onApply(next);
      mask.remove();
      toast('席位已更新，别忘了点「保存到我的关卡」');
    }
  });

  render();
  document.body.appendChild(mask);
}
