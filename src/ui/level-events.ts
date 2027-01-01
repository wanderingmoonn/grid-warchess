/**
 * 关卡编辑器的事件表单（E4a）。
 *
 * 这块是整套编辑器里唯一"有逻辑"的东西。设计上的核心判断：
 * **它不是一门语言，只是把 `LevelEvent` 摊成能点的句子。**
 * 所以没有分支、没有变量、没有事件链，也不做拖拽连线——那三条边界一旦破了，
 * 保存格式、校验、试玩全要跟着改。
 *
 * 一条事件 = 一张卡片：`当 … 就 …`。
 *   · 当：第 N 次行动 / 某家的兵死了 / 有单位走进区域；
 *   · 就：播报 / 刷兵 / 换打法 / 让某家登场 / 改地形。
 *
 * 两个"必须让人看得见"的地方：
 *   1. **`turn` 是行动序号不是轮**——输入框旁边直接算给你看（两家局约第几轮）；
 *   2. **区域和落点在地图上点**，不让人手写 x0/y0/x1/y1。
 */

import { terrainNameOf } from '../core/terrain-defs.ts';
import { deploymentAt } from '../core/level-deployment.ts';
import { allItemDefs, itemDefOf } from '../core/items.ts';
import { DEFAULT_PLAYER_NAMES as SEAT_NAME } from '../core/setup.ts';
import {
  LEVEL_TERRAINS,
  type LevelDo,
  type LevelEvent,
  type LevelDef,
  type LevelTerrain,
  type LevelWhen,
  type LevelWhenLeaf,
  type LevelZone,
} from '../core/level.ts';
import { PLAYER_ORDER, type PlayerId } from '../core/types.ts';
import {
  bindGridCoords, bindZoneDrag, cellFromEvent, centerZone, levelGrid, renderLevelGrid, terrainAt,
  zoneBounds, zoneCellCount, zoneText,
} from './level-grid.ts';
import { esc, levelOptions } from './level-html.ts';
import { toast } from './toast.ts';

const STRATEGY_NAME: Record<string, string> = {
  auto: '自动（按局势自己判断）',
  rush: '速攻（压上去打）',
  boom: '发育（先攒经济）',
  hold: '固守（守住不出）',
};
const DO_KIND_NAME: Record<string, string> = {
  /*
   * `say` 已删（2026-12-06）。两个替代品：
   *   · `card`——剧情，**挡住画面**，玩家必须点继续；
   *   · `log` ——播报，只进战报，不挡屏。
   * 名字直接说清了挡不挡，作者不用猜。
   */
  card: '弹一张卡（剧情）',
  log: '只写进战报（不挡屏）',
  spawn: '刷一批兵',
  drop: '把物品摆到地上',
  claim: '写进战报的关键一步',
  doctrine: '换这一家的打法',
  addSeat: '让某一家中途加入',
  terrain: '改一片地形',
  reveal: '点亮一片区域',
  gold: '给某一家金币',
  win: '直接判某一家胜利',
  branch: '如果…就…（分支）',
  damage: '区域伤害',
};
const WHEN_KIND_NAME: Record<string, string> = {
  turn: '第 N 次行动',
  unitDied: '某一家的兵死了',
  enter: '有单位走进区域',
  fired: '另一件事已发生',
  musouPeak: '无双守军首次满级',
  challenge: '本局已选困难挑战',
};

/** 组合节点的名字。下拉里和叶子并列，选它就是"把这个条件换成一个组" */
const WHEN_GROUP_NAME: Record<string, string> = {
  all: '全部满足（且）',
  any: '任一满足（或）',
  not: '取反（不）',
};

export interface LevelEventsOptions {
  level: LevelDef;
  onApply: (level: LevelDef) => void;
  onClose?: () => void;
}

/** 选点/选区时"正在给谁选" */
type PickTarget =
  | {
      kind: 'zone';
      ev: number;
      slot: 'when' | 'do';
      /** 动作树里的节点 key（`doIndex` 的键）；slot 是 when 时用 path */
      actKey?: string;
      path?: string;
    }
  | { kind: 'spawn'; ev: number; actKey: string }
  | { kind: 'drop'; ev: number; actKey: string };

export function openLevelEvents(opts: LevelEventsOptions): void {
  const level = opts.level;
  const board = levelGrid(level);
  const { w, h, grid } = board;
  const { seats, catalog, unitOptions, seatOptions, unitOptionsHtml } = levelOptions(level);
  const seatCount = seats.length;
  /* 第 4 步：`seats.hidden` 删了——「还没坐的席位」= A~F 里不在 seats 里的（给 addSeat 事件选） */
  const unseated: PlayerId[] = PLAYER_ORDER.filter((s) => !seats.includes(s));

  const firstCombat = unitOptions.find((d) => d.category === 'combat')?.id ?? unitOptions[0]?.id ?? 'militia';

  let events: LevelEvent[] = structuredClone(level.events ?? []);
  /** 卡片 / 时间轴。时间轴是"看节奏"的视图，改数据仍然在卡片里 */
  let view: 'cards' | 'timeline' = 'cards';
  /** 从时间轴点进来时要高亮哪一张卡 */
  let focusIdx: number | null = null;
  let pick: PickTarget | null = null;
  /** 拖拽中的预览区域（松手就写进事件里） */
  let previewZone: LevelZone | null = null;

  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `
    <div class="modal wide">
      <div class="modal-head level-events-head">
        <div class="level-events-head-text">
          <h2>关卡事件</h2>
          <p>一条事件就是「当…就…」，动作按顺序执行。区域和落点在右边地图上点。</p>
        </div>
        <button class="btn btn-sm" data-act="help" title="条件 / 动作 / 规则一页看完">速查</button>
      </div>
      <div class="modal-body">
        <div class="level-events-wrap">
          <div class="level-events-col">
            <div class="level-events-toolbar">
              <button class="chip" data-view="cards">卡片</button>
              <button class="chip" data-view="timeline">时间轴</button>
              <select data-template class="level-mini-select"></select>
              <button class="btn btn-sm" data-act="add-event">加一条事件</button>
              <span class="field-hint" data-summary></span>
            </div>
            <div class="level-events-list" data-list></div>
            <div class="level-issues" data-issues></div>
          </div>
          <div class="level-events-side">
            <div class="level-pick-hint" data-pick-hint>右边这块地图用来选区域 / 点落点。</div>
            <div class="level-canvas" data-canvas></div>
            <div class="level-canvas-foot"><span data-coord>第 -, - 格</span><span data-pick-state></span></div>
          </div>
        </div>
        <div class="field-hint" data-foot>改完点「保存」。</div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-primary" data-act="apply">保存</button>
        <button class="btn" data-act="cancel">取消</button>
      </div>
    </div>
    <div class="level-help-layer" data-help hidden>
      <div class="level-help-card">
        <div class="level-help-head">
          <b>事件系统速查</b>
          <button class="btn btn-sm" data-act="help-close">关闭</button>
        </div>
        <div class="level-help-body">
          <h3>条件（什么时候）</h3>
          <ul class="level-help-list">
            <li><b>第 N 次行动</b> —— 可配 ≥ ≤ = &gt; &lt;（默认 ≥）</li>
            <li><b>某一家的兵死了</b> —— 可限定兵种</li>
            <li><b>有单位走进区域</b> —— 从区域外走进来才算</li>
            <li><b>另一件事已发生</b> —— 可填次数；只有勾了「每次走进都触发」的事件次数会超过 1</li>
            <li><b>最高城的时代 / 最低城的血 / 手上的金币</b> —— 读当前局面，没城按 0 算</li>
            <li><b>全部满足 / 任一满足 / 取反</b> —— 可以套娃，最多 3 层；空组会报错</li>
          </ul>
          <h3>动作（做什么）</h3>
          <ul class="level-help-list">
            <li><b>播报</b> —— 战报里写一句；带它的事件会把战报自动展开</li>
            <li><b>刷兵</b> —— 不看钱、不看产线，只看格子站不站得住</li>
            <li><b>改 AI 打法 / 让某一家中途加入 / 改地形 / 点亮 / 加扣金币</b></li>
            <li><b>直接判胜</b> —— 不用等胜利条件，一局只认第一次</li>
            <li><b>如果…就…（分支）</b> —— 按当下局势二选一，可再嵌分支</li>
            <li><b>对区域内的单位造成伤害</b> —— 可无视护甲、可分多段、可只打一家</li>
          </ul>
          <h3>三条规则</h3>
          <ol class="level-help-list">
            <li>每条事件默认<b>只触发一次</b>；要反复触发就勾「每次走进都触发」。</li>
            <li>每手检查一次。<b>兵死了 / 走进区域</b> 只在这一手成立——两个这类条件写在一起，
                意思是"<b>同一个动作里</b>同时发生"，不是"之前发生过"。</li>
            <li>事件的条件读<b>当下</b>；分支里的条件读的是"<b>执行到那一步</b>"，
                所以"先加钱、再判断有没有钱"是能工作的。</li>
          </ol>
          <p class="field-hint">完整说明（含六种常见剧本）见仓库里的 docs/GUIDE-EVENTS.md。</p>
        </div>
      </div>
    </div>`;

  const q = <T extends Element>(sel: string): T => mask.querySelector(sel) as T;
  const listEl = q<HTMLDivElement>('[data-list]');
  const issuesEl = q<HTMLDivElement>('[data-issues]');
  const summaryEl = q<HTMLSpanElement>('[data-summary]');
  const canvasEl = q<HTMLDivElement>('[data-canvas]');
  const coordEl = q<HTMLSpanElement>('[data-coord]');
  const pickStateEl = q<HTMLSpanElement>('[data-pick-state]');
  const pickHintEl = q<HTMLDivElement>('[data-pick-hint]');
  const footEl = q<HTMLDivElement>('[data-foot]');
  const templateSel = q<HTMLSelectElement>('[data-template]');

  /* ---------- 默认值与小工具 ---------- */

  /** 下一个没被占用的 id。**改 id 等于换一件事**，所以只在新事件上生成 */
  const nextId = (): string => {
    const used = new Set(events.map((e) => e.id));
    for (let i = 1; i < 999; i += 1) {
      const id = `e${i}`;
      if (!used.has(id)) return id;
    }
    return `e${Date.now().toString(36)}`;
  };

  const defaultWhen = (kind: LevelWhenLeaf['kind']): LevelWhenLeaf => {
    if (kind === 'musouPeak') return { kind };
    if (kind === 'unitDied') return { kind: 'unitDied' };
    if (kind === 'enter') return { kind: 'enter', zone: centerZone(w, h, 1) };
    return { kind: 'turn', at: 5 };
  };

  const defaultDo = (kind: LevelDo['kind']): LevelDo => {
    if (kind === 'spawn') return { kind: 'spawn', owner: seats[1] ?? 'B', units: [] };
    if (kind === 'drop') return { kind: 'drop', items: [] };
    if (kind === 'claim') return { kind: 'claim', key: 'step-' + Math.random().toString(36).slice(2, 8), text: '发生了值得记住的事' };
    if (kind === 'doctrine') return { kind: 'doctrine', seat: seats[1] ?? 'B', strategy: 'rush' };
    if (kind === 'addSeat') {
      const seat = unseated[0] ?? 'C';
      return { kind: 'addSeat', seat, controller: 'ai' };
    }
    if (kind === 'terrain') return { kind: 'terrain', zone: centerZone(w, h, 1), to: 'deep' };
    if (kind === 'reveal') return { kind: 'reveal', zone: centerZone(w, h, 1) };
    if (kind === 'gold') return { kind: 'gold', seat: seats[0] ?? 'A', amount: 100 };
    if (kind === 'win') return { kind: 'win', seat: seats[0] ?? 'A' };
    if (kind === 'branch') {
      return { kind: 'branch', when: { kind: 'turn', at: 5 }, then: [{ kind: 'log', text: '满足时' }] };
    }
    if (kind === 'damage') return { kind: 'damage', zone: centerZone(w, h, 1), amount: 5 };
    /*
     * 默认给 `card` 而不是 `log`：作者新建一个动作时，多数是想说**剧情**。
     * 想知道"选错了会怎样"的人，看到它挡屏就会立刻换成 log——
     * 反过来（默认 log、玩家漏掉剧情）是不会被发现的。
     */
    return { kind: 'card', text: '这一关发生了点事。' };
  };

  /* ---------- 渲染：卡片 ---------- */

  /*
   * ── 条件树的路径 ──
   *
   * 条件是一棵树，但 DOM 里每个控件都得知道"我改的是哪一个节点"。
   * 用一段字符串路径表示位置：
   *
   *   ''        根（就是 ev.when 本身）
   *   '0'       根这个组里的第 0 个子节点（是 all 还是 any 由父节点决定）
   *   '0.not'   上面那个节点的 not 子节点
   *
   * 只写**下标**，不写 `all`/`any`：父节点只有一个列表，从它身上就能判断。
   * 控件属性统一写成 `{事件序号}:{路径}`。
   */
  const joinPath = (path: string, seg: string): string => (path ? `${path}.${seg}` : seg);

  /** 控件属性统一写成 `事件序号:路径`，这里拆开 */
  const parseKey = (key: string): { i: number; path: string } => {
    const at = key.indexOf(':');
    return at < 0 ? { i: Number(key), path: '' } : { i: Number(key.slice(0, at)), path: key.slice(at + 1) };
  };

  const whenAt = (root: LevelWhen, path: string): LevelWhen | null => {
    let cur: LevelWhen | null = root;
    for (const seg of path.split('.').filter(Boolean)) {
      if (!cur) return null;
      if (seg === 'not') {
        cur = 'not' in cur ? cur.not : null;
        continue;
      }
      const idx = Number(seg);
      const list = 'all' in cur ? cur.all : 'any' in cur ? cur.any : null;
      cur = list && Number.isInteger(idx) ? (list[idx] ?? null) : null;
    }
    return cur;
  };

  /** 把某处换成 `next`（`null` = 删掉）。根不能删 */
  const whenReplace = (ev: LevelEvent, path: string, next: LevelWhen | null): void => {
    if (!path) {
      if (next) ev.when = next;
      return;
    }
    const parts = path.split('.');
    const last = parts.pop()!;
    const parent = whenAt(ev.when, parts.join('.'));
    if (!parent) return;
    if (last === 'not') {
      // `not` 必须有一个子节点：删它没有意义，换才有的说
      if (next && 'not' in parent) parent.not = next;
      return;
    }
    const idx = Number(last);
    const list = 'all' in parent ? parent.all : 'any' in parent ? parent.any : null;
    if (!list || !Number.isInteger(idx)) return;
    if (next) list[idx] = next;
    else if (list.length > 1) list.splice(idx, 1);
  };

  const whenChildren = (node: LevelWhen): { kind: 'all' | 'any' | 'not'; list: LevelWhen[] } | null => {
    if ('all' in node) return { kind: 'all', list: node.all };
    if ('any' in node) return { kind: 'any', list: node.any };
    if ('not' in node) return { kind: 'not', list: [node.not] };
    return null;
  };

  const whenAddChild = (ev: LevelEvent, path: string, what: 'leaf' | 'group'): void => {
    const node = whenAt(ev.when, path);
    if (!node) return;
    const kids = whenChildren(node);
    if (!kids || kids.kind === 'not') return;
    if (what === 'leaf') {
      kids.list.push({ kind: 'turn', at: 5 });
      return;
    }
    // 新加一个"另一种"组：当前是且就加或，反之亦然——最常用的组合就是这两种混着写
    const other: LevelWhen = kids.kind === 'all' ? { any: [{ kind: 'turn', at: 5 }] } : { all: [{ kind: 'turn', at: 5 }] };
    kids.list.push(other);
  };

  /**
   * 条件类型下拉：**叶子和组放在同一个下拉里**。
   *
   * 分成两个下拉的话，"把一个条件换成组"就没有入口了——而这正是写组合条件
   * 的第一步（先换成「全部满足」，再往里加条件）。
   */
  const whenKindSelect = (key: string, current: string, rounds = false): string =>
    `<select class="level-mini-select" data-when-kind="${key}">
       <optgroup label="单个条件">${Object.entries(WHEN_KIND_NAME)
         .filter(([k]) => (k !== 'musouPeak' || level.musou || k === current) && (k !== 'challenge' || k === current))
         .map(([k, n]) => `<option value="${k}" ${current === k ? 'selected' : ''}>${rounds && k === 'turn' ? '第 N 轮' : esc(n)}</option>`)
         .join('')}</optgroup>
       <optgroup label="改成组合">${Object.entries(WHEN_GROUP_NAME)
         .map(([k, n]) => `<option value="${k}" ${current === k ? 'selected' : ''}>${esc(n)}</option>`)
         .join('')}</optgroup>
     </select>`;

  /** 叶子条件的那一行。`key` 是 `事件序号:路径` */
  function whenLeafRow(node: LevelWhenLeaf, key: string, depth: number, canDelete: boolean): string {
    const kindSel = whenKindSelect(key, node.kind, node.kind === 'turn' && node.clock === 'round');
    const del = `<button class="btn btn-sm when-del" data-when-del="${key}" ${
      canDelete ? '' : 'disabled title="条件至少要有一条"'
    }>×</button>`;

    if (node.kind === 'challenge') {
      const title = level.challenges?.find((c) => c.id === node.id)?.title ?? node.id;
      return `<div class="when-row" style="--d:${depth}">${kindSel} ${esc(title)}${del}</div>`;
    }
    if (node.kind === 'turn') {
      // 轮次换算是这块最容易被算错的地方：直接写出来，不让人自己除
      const rounds = seatCount > 0 ? Math.ceil(node.at / seatCount) : node.at;
      const op = node.op ?? '>=';
      const opSel = `<select class="level-mini-select" data-when-op="${key}">${(
        ['>=', '<=', '=', '>', '<'] as const
      )
        .map((o) => `<option value="${o}" ${op === o ? 'selected' : ''}>${o}</option>`)
        .join('')}</select>`;
      return `<div class="when-row" style="--d:${depth}"><span class="when-row-arg">${kindSel} ${opSel}
          <input type="number" min="1" max="999" class="level-mini-num" data-when-at="${key}" value="${node.at}">
          <span class="field-hint">${node.clock === 'round' ? '轮' : `（${seatCount} 家局 ≈ 第 ${rounds} 轮）`}</span></span>${del}</div>`;
    }
    if (node.kind === 'unitDied') {
      return `<div class="when-row" style="--d:${depth}"><span class="when-row-arg">${kindSel}
          <select class="level-mini-select" data-when-owner="${key}">${seatOptions(node.owner, true)}</select>
          <select class="level-mini-select" data-when-type="${key}">${unitOptionsHtml(node.type, true)}</select>
          死了</span>${del}</div>`;
    }
    if (node.kind === 'enter') {
      return `<div class="when-row" style="--d:${depth}"><span class="when-row-arg">${kindSel}
        <select class="level-mini-select" data-when-owner="${key}">${seatOptions(node.owner, true)}</select>
        <select class="level-mini-select" data-when-type="${key}">${unitOptionsHtml(node.type, true)}</select>
        走进 <button class="btn btn-sm" data-pick-when-zone="${key}">${esc(zoneText(node.zone))}</button>
      </span>${del}</div>`;
    }
    if (node.kind === 'cityEra' || node.kind === 'cityHp' || node.kind === 'gold') {
      const label =
        node.kind === 'cityEra' ? '最高的城的时代' : node.kind === 'cityHp' ? '最低的城的血量' : '手上的金币';
      const opSel = `<select class="level-mini-select" data-when-op="${key}" title="怎么比">${(
        ['>=', '<=', '=', '>', '<'] as const
      )
        .map((o) => `<option value="${o}" ${(node.op ?? '>=') === o ? 'selected' : ''}>${o}</option>`)
        .join('')}</select>`;
      return `<div class="when-row" style="--d:${depth}"><span class="when-row-arg">${kindSel}
          <select class="level-mini-select" data-when-seat="${key}">${seatOptions(node.seat)}</select>
          的 ${label} ${opSel}
          <input type="number" min="0" max="99999" class="level-mini-num" data-when-value="${key}" value="${node.value}">
        </span>${del}</div>`;
    }

    if (node.kind !== 'fired') return `${kindSel}${del}`;

    // fired：从本关其它事件里挑一个，可选"已经发生过几次"
    const others = events.filter((e) => e.id !== events[Number(key.split(':')[0])]?.id);
    const firedSel = `<select class="level-mini-select" data-when-fired="${key}">${
      others.length === 0
        ? '<option value="">（这一关还没有别的事件）</option>'
        : others
            .map((e) => `<option value="${esc(e.id)}" ${node.id === e.id ? 'selected' : ''}>${esc(e.id)}</option>`)
            .join('')
    }</select>`;
    /*
     * 次数：留空＝"发生过就行"（老语义）。填了才按比较符比。
     * 比较符只在填了次数时才有意义，所以下拉放在输入框前面、默认 >=。
     */
    const opSel = `<select class="level-mini-select" data-when-times-op="${key}" title="次数怎么比">${(
      ['>=', '=', '>', '<=', '<'] as const
    )
      .map((o) => `<option value="${o}" ${(node.op ?? '>=') === o ? 'selected' : ''}>${o}</option>`)
      .join('')}</select>`;
    const timesInput = `<input type="number" min="1" max="999" class="level-mini-num" data-when-times="${key}"
        value="${node.times ?? ''}" placeholder="—" title="留空＝只要发生过就算">`;
    return `<div class="when-row" style="--d:${depth}"><span class="when-row-arg">${kindSel} ${firedSel} 已发生
        ${opSel}${timesInput} 次<span class="field-hint">（不填次数＝发生过就行）</span></span>${del}</div>`;
  }

  /** 递归渲染：叶子一行，组是"标题 + 缩进的子节点 + 加按钮" */
  function whenTree(ev: LevelEvent, i: number, node: LevelWhen, path: string, depth: number): string {
    const key = `${i}:${path}`;
    const kids = whenChildren(node);
    if (!kids) {
      return whenLeafRow(node as LevelWhenLeaf, key, depth, path !== '');
    }
    const groupSel = whenKindSelect(key, kids.kind);
    const del = `<button class="btn btn-sm when-del" data-when-del="${key}" ${
      path !== '' ? '' : 'disabled title="根条件不能删，可以改成单个条件"'
    }>×</button>`;
    const children = kids.list
      .map((child, idx) => whenTree(ev, i, child, joinPath(path, kids.kind === 'not' ? 'not' : String(idx)), depth + 1))
      .join('');
    const add =
      kids.kind === 'not'
        ? ''
        : `<div class="when-add" style="--d:${depth + 1}">
             <button class="btn btn-sm" data-when-add="${key}:leaf">+ 条件</button>
             <button class="btn btn-sm" data-when-add="${key}:group">+ ${kids.kind === 'all' ? '或组' : '且组'}</button>
           </div>`;
    return `<div class="when-group" style="--d:${depth}">
        <div class="when-row when-group-head"><span class="when-row-arg">${groupSel}</span>${del}</div>
        <div class="when-children">${children}</div>
        ${add}
      </div>`;
  }

  function whenControls(ev: LevelEvent, i: number): string {
    return `<div class="when-tree">${whenTree(ev, i, ev.when, '', 0)}</div>`;
  }

  /*
   * 动作现在也是树（分支）。控件同样用 `事件序号:路径` 那套不合适——
   * 动作的父容器是"某个列表"，不是固定的 ev。所以渲染时给每个动作分配一个
   * 短 key，同时记下"它在哪个数组的第几位"，交互时按 key 查。
   */
  let doSeq = 0;
  const doIndex = new Map<string, { list: LevelDo[]; idx: number }>();
  const nextDoKey = (list: LevelDo[], idx: number): string => {
    const k = `d${doSeq++}`;
    doIndex.set(k, { list, idx });
    return k;
  };
  const doNode = (key: string): LevelDo | undefined => {
    const slot = doIndex.get(key);
    return slot ? slot.list[slot.idx] : undefined;
  };

  function doControls(act: LevelDo, key: string): string {
    const kindSel = `<select class="level-mini-select" data-do-kind="${key}">${Object.entries(DO_KIND_NAME)
      .map(([k, n]) => `<option value="${k}" ${act.kind === k ? 'selected' : ''}>${esc(n)}</option>`)
      .join('')}</select>`;

    if (act.kind === 'log') {
      return `${kindSel}<input class="level-say-input" data-do-text="${key}" value="${esc(act.text)}" placeholder="只进战报，玩家很可能看不到——剧情请用「弹一张卡」">`;
    }
    if (act.kind === 'card') {
      return (
        `${kindSel}<input class="level-say-input" data-do-title="${key}" value="${esc(act.title ?? '')}" placeholder="卡上的标题（可以不填）">` +
        `<input class="level-say-input" data-do-text="${key}" value="${esc(act.text)}" placeholder="剧情正文（block 里可以换行）">`
      );
    }
    if (act.kind === 'spawn') {
      const chips =
        act.units.length === 0
          ? '<span class="level-spawn-empty">还没有落点——点下面的按钮，然后在地图上点位置</span>'
          : act.units
              .map(
                (u, k) =>
                  `<span class="level-spawn-chip">${esc(catalog[u.type]?.short ?? '?')} (${u.x},${u.y})
                     <button data-spawn-del="${key}:${k}" title="删掉这个落点">×</button></span>`,
              )
              .join('');
      return `${kindSel}
        <span class="level-when-arg">
          <select class="level-mini-select" data-spawn-owner="${key}">${seatOptions(act.owner)}</select>
          派
          <select class="level-mini-select" data-spawn-type="${key}">${unitOptionsHtml(
            (act as { lastType?: string }).lastType ?? firstCombat,
          )}</select>
          <button class="btn btn-sm" data-pick-spawn="${key}">在地图上点位置</button>
        </span>
        <div class="level-spawn-chips">${chips}</div>`;
    }
    if (act.kind === 'drop') {
      const allItems = allItemDefs().filter((d) => !d.hidden);
      const chips =
        act.items.length === 0
          ? '<span class="level-spawn-empty">还没摆物品——选好物品，点下面的按钮，然后在地图上点位置</span>'
          : act.items
              .map(
                (it, k) =>
                  `<span class="level-spawn-chip">${esc(itemDefOf(it.id)?.name ?? it.id)} (${it.x},${it.y})
                     <button data-drop-del="${key}:${k}" title="删掉这个落点">×</button></span>`,
              )
              .join('');
      const itemSel = `<select class="level-mini-select" data-drop-item="${key}">${allItems
        .map((d) => `<option value="${esc(d.id)}" ${((act as { lastItem?: string }).lastItem ?? allItems[0]?.id) === d.id ? 'selected' : ''}>${esc(d.name)}</option>`)
        .join('')}</select>`;
      return `${kindSel}
        <span class="level-when-arg">
          摆 ${itemSel}
          <button class="btn btn-sm" data-pick-drop="${key}">在地图上点位置</button>
        </span>
        <div class="level-spawn-chips">${chips}</div>`;
    }
    if (act.kind === 'claim') {
      return `${kindSel}<span class="level-when-arg">
          写进战报第 2 条的「关键一步」：
          <input class="level-say-input" data-claim-text="${key}" value="${esc(act.text)}" placeholder="比如：拿到世界上最锋利的法棍">
        </span>`;
    }
    if (act.kind === 'doctrine') {
      return `${kindSel}<span class="level-when-arg">
          <select class="level-mini-select" data-doc-seat="${key}">${seatOptions(act.seat)}</select>
          改成
          <select class="level-mini-select" data-doc-strategy="${key}">${Object.entries(STRATEGY_NAME)
            .map(([k, n]) => `<option value="${k}" ${act.strategy === k ? 'selected' : ''}>${esc(n)}</option>`)
            .join('')}</select>
        </span>`;
    }
    if (act.kind === 'addSeat') {
      const opts = unseated.includes(act.seat) ? unseated : [act.seat, ...unseated];
      return `${kindSel}<span class="level-when-arg">
          <select class="level-mini-select" data-addseat-seat="${key}">${opts
            .map((s) => `<option value="${s}" ${act.seat === s ? 'selected' : ''}>${SEAT_NAME[s] ?? s}</option>`)
            .join('')}</select>
          中途加入这一局（城/时代/兵写在事件里）
        </span>`;
    }
    if (act.kind === 'reveal') {
      /*
       * `turns` 写负数 = 一直亮（引擎语义不变）。编辑器保留「一直亮」勾选框，
       * 但给一句提示：一直亮的格子后期容易让人误解成那里还看得见，关卡里
       * 尽量填有限的手数（2026-12-15 用户：关卡里别写负数，写有限数字）。
       */
      const forever = (act.turns ?? 1) < 0;
      return `${kindSel}<span class="level-when-arg">
          点亮 <button class="btn btn-sm" data-pick-do-zone="${key}">${esc(zoneText(act.zone))}</button>
          持续 <input type="number" min="1" max="99" class="level-mini-num" data-reveal-turns="${key}" value="${
            forever ? 1 : act.turns ?? 1
          }" ${forever ? 'disabled' : ''}>
          次行动
          <label class="editor-check"><input type="checkbox" data-reveal-forever="${key}" ${
            forever ? 'checked' : ''
          }> 一直亮</label>
          <span class="field-hint">（到期重新没入迷雾；1 次 ≈ 亮到下一手；一直亮的格子后期容易让人误解）</span>
        </span>`;
    }
    if (act.kind === 'gold') {
      return `${kindSel}<span class="level-when-arg">
          <select class="level-mini-select" data-gold-seat="${key}">${seatOptions(act.seat)}</select>
          <input type="number" class="level-mini-num" min="-9999" max="9999" data-gold-amount="${key}" value="${act.amount}">
          金币
          <span class="field-hint">（正数给钱，负数扣钱；扣到 0 为止，不会变负）</span>
        </span>`;
    }
    if (act.kind === 'win') {
      return `${kindSel}<span class="level-when-arg">
          <select class="level-mini-select" data-win-seat="${key}">${seatOptions(act.seat)}</select>
          赢
          <span class="field-hint">（事件一触发就结算，不用等胜利条件；一局只认第一次）</span>
        </span>`;
    }
    if (act.kind === 'branch') {
      return `${kindSel}<span class="field-hint">满足条件时做一组动作，否则做另一组</span>`;
    }
    if (act.kind === 'damage') {
      return `${kindSel}<span class="level-when-arg">
        <button class="btn btn-sm" data-pick-do-zone="${key}">${esc(zoneText(act.zone))}</button>
        内的
        <select class="level-mini-select" data-dmg-targets="${key}" aria-label="伤害目标">
          <option value="units" ${!act.targets || act.targets === 'units' ? 'selected' : ''}>单位</option>
          <option value="cities" ${act.targets === 'cities' ? 'selected' : ''}>城墙</option>
          <option value="both" ${act.targets === 'both' ? 'selected' : ''}>单位和城墙</option>
        </select>
        每个受到
        <input type="number" min="1" max="9999" class="level-mini-num" data-dmg-amount="${key}" value="${act.amount}">
        点 ×
        <input type="number" min="1" max="20" class="level-mini-num" data-dmg-times="${key}" value="${act.times ?? 1}">
        段
        <label class="editor-check"><input type="checkbox" data-dmg-ignore="${key}" ${act.ignoreArmor ? 'checked' : ''}> 无视护甲</label>
        <select class="level-mini-select" data-dmg-owner="${key}">
          <option value="" ${act.owner ? '' : 'selected'}>不分敌我</option>
          ${seatOptions(act.owner)}
        </select>
      </span>`;
    }
    if (act.kind !== 'terrain') return `${kindSel}`;
    return `${kindSel}<span class="level-when-arg">
        把 <button class="btn btn-sm" data-pick-do-zone="${key}">${esc(zoneText(act.zone))}</button>
        改成
        <select class="level-mini-select" data-terr-to="${key}">${LEVEL_TERRAINS.map(
          (t) => `<option value="${t}" ${act.to === t ? 'selected' : ''}>${esc(terrainNameOf(t))}</option>`,
        ).join('')}</select>
        <span class="field-hint">（城和桥改不了；改成<b>深水</b>会把桥冲垮）</span>
      </span>`;
  }

  /**
   * 渲染一组动作。分支的 `then` / `else` 各自递归一层，缩进就是层级。
   *
   * 每行左边那个序号是"这一组里的第几个"，不是全局序号——分支里重新从 1 数，
   * 否则作者会以为"第 7 个动作"是整个事件里的第 7 个。
   */
  function doListHtml(list: LevelDo[], depth: number): string {
    return list
      .map((act, idx) => {
        const key = nextDoKey(list, idx);
        const row = `<div class="level-do-row" style="--d:${depth}">
            ${doControls(act, key)}
            <button class="btn btn-sm" data-do-del="${key}" title="删掉这个动作">×</button>
          </div>`;
        if (act.kind !== 'branch') return row;
        return `${row}
          <div class="level-do-branch">
            <div class="level-do-sub-label">满足时</div>
            ${doListHtml(act.then, depth + 1)}
            ${
              act.else
                ? `<div class="level-do-sub-label">否则</div>${doListHtml(act.else, depth + 1)}`
                : ''
            }
            <div class="level-do-sub-add">
              <button class="btn btn-sm" data-do-add-sub="${key}:then">+ 动作</button>
              ${act.else ? '' : `<button class="btn btn-sm" data-do-add-else="${key}">+ 否则</button>`}
            </div>
          </div>`;
      })
      .join('');
  }

  /** 把一件事压成一行摘要，供时间轴用 */
  function summarize(ev: LevelEvent): { chips: string[]; detail: string } {
    const chips: string[] = [];
    const details: string[] = [];
    for (const act of ev.do) {
      if (act.kind === 'log') chips.push('战报');
      if (act.kind === 'card') chips.push('卡片');
      else if (act.kind === 'spawn') {
        chips.push(`刷兵 ${act.units.length}`);
        const where = act.units.slice(0, 3).map((u) => `(${u.x},${u.y})`).join(' ');
        details.push(`落点 ${where}${act.units.length > 3 ? ' …' : ''}`);
      } else if (act.kind === 'reveal') {
        const n = zoneCellCount(act.zone);
        const span = (act.turns ?? 1) < 0 ? '一直亮' : act.turns && act.turns > 1 ? `${act.turns} 次` : '1 次';
        chips.push(`点亮 ${n} 格 · ${span}`);
      } else if (act.kind === 'doctrine') chips.push('换打法');
      else if (act.kind === 'addSeat') chips.push(`第 ${act.seat} 家加入`);
      else if (act.kind === 'terrain') {
        // 真数一遍会被改到的格子：只按 `only` 过滤，不猜引擎的兜底（城格/占位）
        let cells = 0;
        const { x0, y0, x1, y1 } = zoneBounds(act.zone);
        for (let y = y0; y <= y1; y += 1) {
          for (let x = x0; x <= x1; x += 1) {
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const t = terrainAt(grid, x, y);
            /*
             * 桥面：只有"改成深水"才会把它冲垮，那才算一格变化。
             * 其余情况下桥面不动（变的是桥下河床），不该报进"改几格"。
             */
            if (t === 'bridge') {
              if (act.to === 'deep' && (!act.only || act.only.length === 0 || act.only.includes('water'))) {
                cells += 1;
              }
              continue;
            }
            if (act.only && act.only.length > 0) {
              // 事件能改的地形是 LEVEL_TERRAINS 的子集，这里的 t 可能更宽（城/虚空），
              // 用 includes 前先确认它在这个子集里
              if (!LEVEL_TERRAINS.includes(t as LevelTerrain) || !act.only.includes(t as LevelTerrain)) continue;
            }
            cells += 1;
          }
        }
        chips.push(`改地形 ${cells} 格`);
        details.push(`改成${terrainNameOf(act.to)}`);
      }
    }
    return { chips, detail: details.join(' · ') };
  }

  function renderTimeline(): void {
    if (events.length === 0) {
      listEl.innerHTML = '<div class="editor-empty">还没有事件，时间轴是空的。</div>';
      return;
    }
    /*
     * 条件可能是组合树（没有 `kind`）。这类归到"看情况触发"那一组——
     * "第几次行动"只对单条件 `turn` 有意义。
     */
    const turnAt = (w: LevelWhen): number | null =>
      'kind' in w && w.kind === 'turn' ? w.at : null;
    const judgeLabel = (w: LevelWhen): [string, string] => {
      if (!('kind' in w)) return ['多条件', '满足组合条件时'];
      if (w.kind === 'unitDied') return ['兵死了', '有人阵亡时'];
      if (w.kind === 'fired') return ['事件已发生', '之前那件事之后'];
      return ['走进区域', '踩到点上时'];
    };
    const withAt = events
      .map((ev, i) => ({ ev, i, at: turnAt(ev.when) }))
      .filter((x) => x.at !== null)
      .sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
    const others = events.map((ev, i) => ({ ev, i })).filter((x) => turnAt(x.ev.when) === null);

    const row = (x: { ev: LevelEvent; i: number }, at: string, sub: string): string => {
      const sum = summarize(x.ev);
      return `<button type="button" class="level-timeline-row" data-jump="${x.i}">
          <span class="level-timeline-at">${at}<i>${sub}</i></span>
          <span class="level-timeline-body">
            <span class="level-timeline-chips">${sum.chips
              .map((c) => `<span class="level-tl-chip">${esc(c)}</span>`)
              .join('')}</span>
            ${sum.detail ? `<span class="level-timeline-detail">${esc(sum.detail)}</span>` : ''}
          </span>
        </button>`;
    };

    listEl.innerHTML = `
      <div class="level-timeline">
        ${
          withAt.length > 0
            ? withAt
                .map((x) =>
                  'kind' in x.ev.when && x.ev.when.kind === 'turn' && x.ev.when.clock === 'round'
                    ? row(x, `第 ${x.at} 轮`, '按轮计时')
                    : row(x, `第 ${x.at ?? 0} 次`, `约第 ${Math.ceil((x.at ?? 0) / Math.max(1, seatCount))} 轮`),
                )
                .join('')
            : '<div class="editor-empty">还没有按时机触发的事件。</div>'
        }
        ${
          others.length > 0
            ? `<div class="level-timeline-group">看情况触发</div>${others
                .map((x) =>
                  row(x, ...judgeLabel(x.ev.when)),
                )
                .join('')}`
            : ''
        }
      </div>`;
  }

  function renderList(): void {
    // 每次重画都重建"key → 在哪个数组第几位"的映射：动作树可能已经变了
    doIndex.clear();
    doSeq = 0;
    if (view === 'timeline') {
      renderTimeline();
      return;
    }
    if (events.length === 0) {
      listEl.innerHTML =
        '<div class="editor-empty">还没有事件。上面选一个模板开始，或者加一条空的自己填。</div>';
      return;
    }
    listEl.innerHTML = events
      .map(
        (ev, i) => `
      <div class="level-event-card ${focusIdx === i ? 'is-focus' : ''}" data-ev="${i}">
        <div class="level-event-head">
          <span class="level-event-no">${i + 1}</span>
          <span class="level-event-when">当 ${whenControls(ev, i)}</span>
          <button class="btn btn-sm level-event-del" data-ev-del="${i}">删除</button>
        </div>
        ${
          'kind' in ev.when && ev.when.kind === 'enter'
            ? `<label class="editor-check level-event-repeat"><input type="checkbox" data-repeat="${i}" ${
                ev.repeat ? 'checked' : ''
              }> 每次走进都触发（不勾＝只触发一次）</label>`
            : ''
        }
        <div class="level-event-dos">${doListHtml(ev.do, 0)}</div>
        <div class="level-event-foot">
          <select class="level-mini-select" data-do-add-kind="${i}">${Object.entries(DO_KIND_NAME)
            .map(([k, n]) => `<option value="${k}">${esc(n)}</option>`)
            .join('')}</select>
          <button class="btn btn-sm" data-do-add="${i}">再做一个动作</button>
          <span class="field-hint">id ${esc(ev.id)}</span>
        </div>
      </div>`,
      )
      .join('');
  }

  function renderSummary(): void {
    const turns = events
      .map((e) => ('kind' in e.when && e.when.kind === 'turn' ? e.when.at : null))
      .filter((n): n is number => n !== null);
    const early = turns.length > 0 ? Math.min(...turns) : null;
    const late = turns.length > 0 ? Math.max(...turns) : null;
    summaryEl.textContent =
      events.length === 0
        ? '还没有事件'
        : `共 ${events.length} 条${early !== null ? ` · 最早第 ${early} 次、最晚第 ${late} 次行动` : ''}`;
  }

  /* ---------- 渲染：地图（选区 / 落点） ---------- */

  /** 当前该高亮哪一片：拖拽中优先，其次是这次选点要改的那一块 */
  const activeZone = (): LevelZone | null => {
    if (previewZone) return previewZone;
    if (!pick) return null;
    if (pick.kind === 'zone') {
      // 动作分支的选区只认 key，`pick.ev` 在那一支里是 -1
      if (pick.slot === 'do') {
        const act = pick.actKey ? doNode(pick.actKey) : undefined;
        return act && 'zone' in act ? act.zone : null;
      }
      const ev = events[pick.ev];
      if (!ev) return null;
      const node = whenAt(ev.when, pick.path ?? '');
      return node && 'kind' in node && node.kind === 'enter' ? node.zone : null;
    }
    return null;
  };

  function renderMap(): void {
    renderLevelGrid(canvasEl, {
      ...board,
      selectedZone: activeZone(),
      overlay: (x, y) => {
        // 刷兵落点标出来，作者一眼能看到"兵会落在哪"
        const marks: string[] = [];
        for (const ev of events) {
          for (const act of ev.do) {
            if (act.kind !== 'spawn') continue;
            for (const u of act.units) {
              if (u.x === x && u.y === y) marks.push(`<span class="lv-spawn-dot">${esc(catalog[u.type]?.short ?? '?')}</span>`);
            }
          }
        }
        return marks.join('');
      },
    });
    pickStateEl.textContent = pick ? (pick.kind === 'zone' ? '正在框选区域…' : '正在点落点…') : '';
  }

  /** 两个视图按钮谁高亮——统一在这儿刷，别在模板字符串里算（那里 view 的类型会被收窄） */
  const syncViewChips = (): void => {
    mask.querySelectorAll<HTMLElement>('[data-view]').forEach((el) => {
      el.classList.toggle('active', el.dataset.view === view);
    });
  };

  function renderAll(): void {
    renderList();
    renderSummary();
    renderMap();
    syncViewChips();
  }

  /* ---------- 校验（表单这一层） ---------- */

  function problems(): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
    const allIds = new Set(events.map((e) => e.id));
    const refsOf = (w: LevelWhen): string[] => {
      if ('all' in w) return w.all.flatMap(refsOf);
      if ('any' in w) return w.any.flatMap(refsOf);
      if ('not' in w) return refsOf(w.not);
      return w.kind === 'fired' ? [w.id] : [];
    };
    for (const [i, ev] of events.entries()) {
      const tag = `第 ${i + 1} 条`;
      if (seen.has(ev.id)) out.push(`${tag}：事件 id「${ev.id}」重复了，触发记录会分不清`);
      seen.add(ev.id);
      for (const ref of refsOf(ev.when)) {
        if (!allIds.has(ref)) out.push(`${tag}：条件引用了不存在的「${ref}」，这个条件永远不会成立`);
      }

      if ('kind' in ev.when) {
        if (ev.when.kind === 'turn' && (!Number.isFinite(ev.when.at) || ev.when.at < 1)) {
          out.push(`${tag}：触发时机要是大于 0 的行动序号`);
        }
        if (ev.when.kind === 'enter' && outOfBounds(ev.when.zone)) {
          out.push(`${tag}：进入区域整块在地图外，永远不会触发`);
        }
      }
      if (ev.do.length === 0) out.push(`${tag}：一个动作都没有`);
      for (const [j, act] of ev.do.entries()) {
        const at = `${tag} 第 ${j + 1} 个动作`;
        if ((act.kind === 'log' || act.kind === 'card') && act.text.trim().length === 0) {
          out.push(`${at}：播报是空的（玩家会看到一行空白）`);
        }
        if (act.kind === 'terrain') {
          if (!LEVEL_TERRAINS.includes(act.to)) out.push(`${at}：改成「${act.to}」不被允许（桥/城/虚空改不了）`);
          if (outOfBounds(act.zone)) out.push(`${at}：区域整块在地图外，改了也没有效果`);
        }
        if (act.kind === 'reveal' && outOfBounds(act.zone)) {
          out.push(`${at}：点亮区域整块在地图外，点了也没有效果`);
        }
        if (act.kind === 'damage' && outOfBounds(act.zone)) {
          out.push(`${at}：伤害区域整块在地图外`);
        }
        if (act.kind === 'drop') {
          if (act.items.length === 0) out.push(`${at}：摆物品没有落点（至少在地图上点一个位置）`);
          for (const it of act.items) {
            if (outOfBounds({ x0: it.x, y0: it.y, x1: it.x, y1: it.y })) out.push(`${at}：物品落点 (${it.x},${it.y}) 在棋盘外`);
          }
        }
        if (act.kind === 'spawn') {
          if (act.units.length === 0) out.push(`${at}：刷兵没有落点（至少在地图上点一个位置）`);
          for (const u of act.units) {
            if (!catalog[u.type]) out.push(`${at}：兵种「${u.type}」在这一局不存在`);
            if (outOfBounds({ x0: u.x, y0: u.y, x1: u.x, y1: u.y })) {
              out.push(`${at}：落点 (${u.x},${u.y}) 在棋盘外`);
            }
            // 能在两格内另找位置，地形和城市冲突交给主面板的 lintLevel 提醒。
          }
        }
        if (act.kind === 'addSeat' && seats.includes(act.seat)) {
          out.push(`${at}：「${SEAT_NAME[act.seat] ?? act.seat}」开局就已经坐了这一家，这个动作会失败`);
        }
      }
    }
    return out;
  }

  function outOfBounds(z: LevelZone): boolean {
    const { x0, y0, x1, y1 } = zoneBounds(z);
    return x1 < 0 || y1 < 0 || x0 >= w || y0 >= h;
  }

  const renderIssues = (list: string[]): void => {
    issuesEl.innerHTML =
      list.length === 0
        ? ''
        : list.map((t) => `<div class="level-issue is-error"><b>还不能存</b>${esc(t)}</div>`).join('');
  };

  /* ---------- 交互：地图 ---------- */

  /*
   * 刷兵选点：点一格加一个兵。
   * 框选区域交给共用的 `bindZoneDrag`——它和胜负条件里的护送区是同一件事，
   * 各写一份迟早会出现"事件里能拖、胜负里拖不动"这种鬼问题。
   */
  canvasEl.addEventListener('pointerdown', (ev) => {
    if (pick?.kind !== 'spawn') return;
    const cell = cellFromEvent(ev, canvasEl);
    if (!cell) return;
    ev.preventDefault();
    const act = doNode(pick.actKey);
    if (act?.kind === 'drop') {
      const iid = (act as { lastItem?: string }).lastItem ?? allItemDefs().find((d) => !d.hidden)?.id;
      if (!iid) return;
      act.items = [...act.items, { id: iid, x: cell.x, y: cell.y }];
      renderAll();
      footEl.textContent = `落点 (${cell.x}, ${cell.y}) 已加。继续点，或者再点一次「在地图上点位置」结束。`;
      return;
    }
    if (!act || act.kind !== 'spawn') return;
    const def = catalog[(act as { lastType?: string }).lastType ?? firstCombat];
    if (!def) return;
    act.units = [...act.units, deploymentAt(def, cell.x, cell.y)];
    renderAll();
    footEl.textContent = `落点 (${cell.x}, ${cell.y}) 已加。继续点，或者再点一次「在地图上点位置」结束。`;
  });

  bindGridCoords(canvasEl, coordEl);

  bindZoneDrag(canvasEl, {
    enabled: () => pick?.kind === 'zone',
    onUpdate: (z) => {
      previewZone = z;
      renderMap();
    },
    onCommit: (zone) => {
      if (!pick || pick.kind !== 'zone') return;
      if (pick.slot === 'do') {
        const act = pick.actKey ? doNode(pick.actKey) : undefined;
        if (act && 'zone' in act) act.zone = zone;
      } else {
        const ev0 = events[pick.ev];
        const node = ev0 ? whenAt(ev0.when, pick.path ?? '') : null;
        if (node && 'kind' in node && node.kind === 'enter') node.zone = zone;
      }
      previewZone = null;
      pick = null;
      renderAll();
      footEl.textContent = '区域改好了。';
    },
  });

  /* ---------- 交互：按钮与表单 ---------- */

  mask.addEventListener('input', (ev) => {
    const el = ev.target as HTMLElement;
    const dmgAmount = el.getAttribute('data-dmg-amount');
    if (dmgAmount) {
      const act = doNode(dmgAmount);
      if (act && act.kind === 'damage') {
        act.amount = Math.max(1, Math.min(9999, Math.round(Number((el as HTMLInputElement).value) || 1)));
      }
      return;
    }
    const dmgTimes = el.getAttribute('data-dmg-times');
    if (dmgTimes) {
      const act = doNode(dmgTimes);
      if (act && act.kind === 'damage') {
        const n = Math.max(1, Math.min(20, Math.round(Number((el as HTMLInputElement).value) || 1)));
        // 1 段是默认值，不写进 JSON
        if (n === 1) delete act.times;
        else act.times = n;
      }
      return;
    }
    const doText = el.getAttribute('data-do-text');
    if (doText) {
      const act = doNode(doText.split(':')[0]!);
      if (act && (act.kind === 'log' || act.kind === 'card')) act.text = (el as HTMLInputElement).value;
      return;
    }
    const doTitle = el.getAttribute('data-do-title');
    if (doTitle) {
      const act = doNode(doTitle.split(':')[0]!);
      if (act && act.kind === 'card') act.title = (el as HTMLInputElement).value;
      return;
    }
    const rvTurns = el.getAttribute('data-reveal-turns');
    if (rvTurns) {
      const act = doNode(rvTurns.split(':')[0]!);
      if (act && act.kind === 'reveal') {
        const n = Math.max(1, Math.min(99, Math.round(Number((el as HTMLInputElement).value) || 1)));
        // 1 是默认值，不写进 JSON（少一个字段少一句要解释的话）
        if (n === 1) delete act.turns;
        else act.turns = n;
      }
      return;
    }
    const whenValue = el.getAttribute('data-when-value');
    if (whenValue) {
      const key = parseKey(whenValue);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && (node.kind === 'cityEra' || node.kind === 'cityHp' || node.kind === 'gold')) {
        node.value = Math.max(0, Math.min(99999, Math.round(Number((el as HTMLInputElement).value) || 0)));
      }
      return;
    }
    const times = el.getAttribute('data-when-times');
    if (times) {
      const key = parseKey(times);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && node.kind === 'fired') {
        const raw = (el as HTMLInputElement).value.trim();
        if (!raw) {
          // 清空＝回到"发生过就行"，顺手把比较符也删掉（留着是死字段）
          delete node.times;
          delete node.op;
        } else {
          node.times = Math.max(1, Math.min(999, Math.round(Number(raw) || 1)));
        }
      }
      return;
    }
    const at = el.getAttribute('data-when-at');
    if (at) {
      const key = parseKey(at);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && node.kind === 'turn') {
        node.at = Math.max(1, Math.round(Number((el as HTMLInputElement).value) || 1));
      }
    }
  });

  mask.addEventListener('change', (ev) => {
    const el = ev.target as HTMLElement;
    const val = (el as HTMLInputElement | HTMLSelectElement).value;

    const whenKind = el.getAttribute('data-when-kind');
    if (whenKind !== null) {
      /*
       * 换类型 = 把这一处**整个替换**成新节点：叶子换叶子就是换 kind，
       * 换成组就是包一层（里面放一个默认叶子）。原来写的是 `ev0.when = ...`，
       * 现在要精准落到树上某一处，所以走 `whenReplace`。
       */
      const key = parseKey(whenKind);
      const ev0 = events[key.i];
      if (ev0) {
        const next: LevelWhen | null =
          val === 'all'
            ? { all: [{ kind: 'turn', at: 5 }] }
            : val === 'any'
              ? { any: [{ kind: 'turn', at: 5 }] }
              : val === 'not'
                ? { not: { kind: 'turn', at: 5 } }
                : defaultWhen(val as LevelWhenLeaf['kind']);
        if (next) whenReplace(ev0, key.path, next);
      }
      renderAll();
      return;
    }
    const whenOwner = el.getAttribute('data-when-owner');
    if (whenOwner !== null) {
      const key = parseKey(whenOwner);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && (node.kind === 'unitDied' || node.kind === 'enter')) {
        node.owner = (val || undefined) as PlayerId | undefined;
      }
      renderList();
      return;
    }
    const whenSeat = el.getAttribute('data-when-seat');
    if (whenSeat !== null) {
      const key = parseKey(whenSeat);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && (node.kind === 'cityEra' || node.kind === 'cityHp' || node.kind === 'gold')) {
        node.seat = val as PlayerId;
      }
      renderList();
      return;
    }
    const whenType = el.getAttribute('data-when-type');
    if (whenType !== null) {
      const key = parseKey(whenType);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && (node.kind === 'unitDied' || node.kind === 'enter')) node.type = val || undefined;
      return;
    }
    const whenOp = el.getAttribute('data-when-op');
    if (whenOp !== null) {
      const key = parseKey(whenOp);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && (node.kind === 'turn' || node.kind === 'cityEra' || node.kind === 'cityHp' || node.kind === 'gold')) {
        // 默认值 `>=` 不写进数据：少一个字段少一句要解释的话
        if (val === '>=') delete node.op;
        else node.op = val as '>=' | '<=' | '=' | '>' | '<';
      }
      renderList();
      return;
    }
    const whenFired = el.getAttribute('data-when-fired');
    if (whenFired !== null) {
      const key = parseKey(whenFired);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && node.kind === 'fired' && val) node.id = val;
      return;
    }
    const timesOp = el.getAttribute('data-when-times-op');
    if (timesOp !== null) {
      const key = parseKey(timesOp);
      const node = events[key.i] ? whenAt(events[key.i]!.when, key.path) : null;
      if (node && 'kind' in node && node.kind === 'fired' && node.times !== undefined) {
        if (val === '>=') delete node.op;
        else node.op = val as '>=' | '<=' | '=' | '>' | '<';
      }
      renderList();
      return;
    }
    const dmgIgnore = el.getAttribute('data-dmg-ignore');
    if (dmgIgnore !== null) {
      const act = doNode(dmgIgnore);
      if (act && act.kind === 'damage') {
        if ((el as HTMLInputElement).checked) act.ignoreArmor = true;
        else delete act.ignoreArmor;
      }
      return;
    }
    const dmgTargets = el.getAttribute('data-dmg-targets');
    if (dmgTargets !== null) {
      const act = doNode(dmgTargets);
      if (act && act.kind === 'damage') {
        if (val === 'cities' || val === 'both') act.targets = val;
        else delete act.targets;
      }
      return;
    }
    const dmgOwner = el.getAttribute('data-dmg-owner');
    if (dmgOwner !== null) {
      const act = doNode(dmgOwner);
      if (act && act.kind === 'damage') {
        if (val) act.owner = val as PlayerId;
        else delete act.owner;
      }
      return;
    }
    const winSeat = el.getAttribute('data-win-seat');
    if (winSeat) {
      const act = doNode(winSeat.split(':')[0]!);
      if (act && act.kind === 'win') act.seat = val as PlayerId;
      return;
    }
    const doKind = el.getAttribute('data-do-kind');
    if (doKind) {
      const slot = doIndex.get(doKind);
      if (slot) slot.list[slot.idx] = defaultDo(val as LevelDo['kind']);
      renderAll();
      return;
    }
    const spawnOwner = el.getAttribute('data-spawn-owner');
    if (spawnOwner) {
      const act = doNode(spawnOwner.split(':')[0]!);
      if (act && act.kind === 'spawn') act.owner = val as PlayerId;
      return;
    }
    const spawnType = el.getAttribute('data-spawn-type');
    if (spawnType) {
      const act = doNode(spawnType.split(':')[0]!);
      // 记在动作上，但不写进 JSON：这是"下一个点要放什么"的界面状态
      if (act && act.kind === 'spawn') (act as { lastType?: string }).lastType = val;
      return;
    }
    const dropItem = el.getAttribute('data-drop-item');
    if (dropItem) {
      const act = doNode(dropItem.split(':')[0]!);
      // 同 spawn：只记界面状态（下一个落点摆什么物品），不写进 JSON
      if (act && act.kind === 'drop') (act as { lastItem?: string }).lastItem = val;
      return;
    }
    const claimText = el.getAttribute('data-claim-text');
    if (claimText) {
      const act = doNode(claimText.split(':')[0]!);
      if (act && act.kind === 'claim') act.text = val as string;
      return;
    }
    const goldSeat = el.getAttribute('data-gold-seat');
    if (goldSeat) {
      const act = doNode(goldSeat.split(':')[0]!);
      if (act && act.kind === 'gold') act.seat = val as PlayerId;
      return;
    }
    const goldAmount = el.getAttribute('data-gold-amount');
    if (goldAmount) {
      const act = doNode(goldAmount.split(':')[0]!);
      if (act && act.kind === 'gold') {
        // 0 没有意义（等于什么都没做），退到 ±1
        const n = Math.round(Number(val) || 0);
        act.amount = n === 0 ? 1 : Math.max(-9999, Math.min(9999, n));
      }
      return;
    }
    const docSeat = el.getAttribute('data-doc-seat');
    if (docSeat) {
      const act = doNode(docSeat.split(':')[0]!);
      if (act && act.kind === 'doctrine') act.seat = val as PlayerId;
      return;
    }
    const docStrategy = el.getAttribute('data-doc-strategy');
    if (docStrategy) {
      const act = doNode(docStrategy.split(':')[0]!);
      if (act && act.kind === 'doctrine') act.strategy = val as 'auto' | 'rush' | 'boom' | 'hold';
      return;
    }
    const addseatSeat = el.getAttribute('data-addseat-seat');
    if (addseatSeat) {
      const act = doNode(addseatSeat.split(':')[0]!);
      if (act && act.kind === 'addSeat') act.seat = val as PlayerId;
      return;
    }
    const terrTo = el.getAttribute('data-terr-to');
    if (terrTo) {
      const act = doNode(terrTo.split(':')[0]!);
      if (act && act.kind === 'terrain') act.to = val as LevelTerrain;
      return;
    }
    const forever = el.getAttribute('data-reveal-forever');
    if (forever) {
      const act = doNode(forever.split(':')[0]!);
      if (act && act.kind === 'reveal') {
        if ((el as HTMLInputElement).checked) act.turns = -1;
        else delete act.turns;
      }
      renderList();
      return;
    }
    const repeat = el.getAttribute('data-repeat');
    if (repeat !== null) {
      const ev0 = events[Number(repeat)];
      if (ev0) ev0.repeat = (el as HTMLInputElement).checked;
    }
  });

  mask.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;

    // 速查：只有点在遮罩空白处才关（点在卡片里、或者点卡片上的按钮，都不拦）
    const helpLayer = t.closest<HTMLElement>('[data-help]');
    if (helpLayer && t === helpLayer) {
      helpLayer.hidden = true;
      return;
    }

    // 选区域 / 点落点：进入待选模式，提示作者去右边地图上操作
    const pickWhenZone = t.closest<HTMLElement>('[data-pick-when-zone]');
    if (pickWhenZone) {
      const key = parseKey(pickWhenZone.dataset.pickWhenZone ?? '');
      pick = { kind: 'zone', ev: key.i, slot: 'when', path: key.path };
      pickHintEl.textContent = '在下面的地图上拖一个矩形 → 松手就定区域。';
      renderMap();
      return;
    }
    const pickDoZone = t.closest<HTMLElement>('[data-pick-do-zone]');
    if (pickDoZone) {
      pick = { kind: 'zone', ev: -1, slot: 'do', actKey: pickDoZone.dataset.pickDoZone ?? '' };
      pickHintEl.textContent = '在下面的地图上拖一个矩形 → 松手就定区域。';
      renderMap();
      return;
    }
    const pickSpawn = t.closest<HTMLElement>('[data-pick-spawn]');
    if (pickSpawn) {
      pick = { kind: 'spawn', ev: -1, actKey: pickSpawn.dataset.pickSpawn ?? '' };
      pickHintEl.textContent = '在地图上点位置，点一次加一个兵；再点一次这个按钮结束。';
      renderMap();
      return;
    }
    const pickDrop = t.closest<HTMLElement>('[data-pick-drop]');
    if (pickDrop) {
      pick = { kind: 'drop', ev: -1, actKey: pickDrop.dataset.pickDrop ?? '' };
      pickHintEl.textContent = '在地图上点位置，点一次摆一件物品；再点一次这个按钮结束。';
      renderMap();
      return;
    }
    const dropDel = t.closest<HTMLElement>('[data-drop-del]');
    if (dropDel) {
      const raw = (dropDel.dataset.dropDel ?? '').split(':');
      const act = doNode(raw[0] ?? '');
      const k = Number(raw[1]);
      if (act && act.kind === 'drop') act.items = act.items.filter((_it, idx) => idx !== k);
      renderAll();
      return;
    }

    const spawnDel = t.closest<HTMLElement>('[data-spawn-del]');
    if (spawnDel) {
      const raw = (spawnDel.dataset.spawnDel ?? '').split(':');
      const act = doNode(raw[0] ?? '');
      const k = Number(raw[1]);
      if (act && act.kind === 'spawn') act.units = act.units.filter((_u, idx) => idx !== k);
      renderAll();
      return;
    }

    const whenDel = t.closest<HTMLElement>('[data-when-del]');
    if (whenDel) {
      const key = parseKey(whenDel.dataset.whenDel ?? '');
      const ev0 = events[key.i];
      // 根不能删：删了这条事件就没有条件了。按钮那边也是 disabled 的
      if (ev0 && key.path) whenReplace(ev0, key.path, null);
      renderAll();
      return;
    }
    const whenAdd = t.closest<HTMLElement>('[data-when-add]');
    if (whenAdd) {
      const raw = whenAdd.dataset.whenAdd ?? '';
      const cut = raw.lastIndexOf(':');
      const key = parseKey(raw.slice(0, cut));
      const what = raw.slice(cut + 1) as 'leaf' | 'group';
      const ev0 = events[key.i];
      if (ev0) whenAddChild(ev0, key.path, what);
      renderAll();
      return;
    }

    const evDel = t.closest<HTMLElement>('[data-ev-del]');
    if (evDel) {
      events = events.filter((_e, idx) => idx !== Number(evDel.dataset.evDel));
      pick = null;
      renderAll();
      return;
    }
    const doDel = t.closest<HTMLElement>('[data-do-del]');
    if (doDel) {
      const slot = doIndex.get(doDel.dataset.doDel ?? '');
      // 删到空是允许的：校验会提示"事件没有任何动作"，比禁止删更好解释
      if (slot) slot.list.splice(slot.idx, 1);
      renderAll();
      return;
    }
    const doAddSub = t.closest<HTMLElement>('[data-do-add-sub]');
    if (doAddSub) {
      const raw = doAddSub.dataset.doAddSub ?? '';
      const cut = raw.indexOf(':');
      const slot = doIndex.get(raw.slice(0, cut));
      const node = slot ? slot.list[slot.idx] : undefined;
      if (node && node.kind === 'branch') {
        const list = raw.slice(cut + 1) === 'else' ? (node.else ??= []) : node.then;
        list.push({ kind: 'card', text: '' });
      }
      renderAll();
      return;
    }
    const doAddElse = t.closest<HTMLElement>('[data-do-add-else]');
    if (doAddElse) {
      const slot = doIndex.get(doAddElse.dataset.doAddElse ?? '');
      const node = slot ? slot.list[slot.idx] : undefined;
      if (node && node.kind === 'branch' && !node.else) node.else = [{ kind: 'card', text: '' }];
      renderAll();
      return;
    }
    const doAdd = t.closest<HTMLElement>('[data-do-add]');
    if (doAdd) {
      const i = Number(doAdd.dataset.doAdd);
      const sel = mask.querySelector<HTMLSelectElement>(`[data-do-add-kind="${i}"]`);
      const ev0 = events[i];
      if (ev0 && sel) ev0.do = [...ev0.do, defaultDo(sel.value as LevelDo['kind'])];
      renderAll();
      return;
    }

    const viewBtn = t.closest<HTMLElement>('[data-view]');
    if (viewBtn) {
      view = viewBtn.dataset.view === 'timeline' ? 'timeline' : 'cards';
      focusIdx = null;
      renderList();
      syncViewChips();
      return;
    }
    const jump = t.closest<HTMLElement>('[data-jump]');
    if (jump) {
      focusIdx = Number(jump.dataset.jump);
      view = 'cards';
      renderList();
      syncViewChips();
      // 滚到那一张卡：列表是内滚动的，不滚的话点完像没反应
      const card = listEl.querySelector<HTMLElement>(`[data-ev="${focusIdx}"]`);
      card?.scrollIntoView?.({ block: 'nearest' });
      return;
    }

    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;

    // 速查层：打开 / 关闭。它不参与保存，纯阅读
    if (act === 'help') {
      const layer = mask.querySelector<HTMLElement>('[data-help]');
      if (layer) layer.hidden = false;
      return;
    }
    if (act === 'help-close') {
      const layer = mask.querySelector<HTMLElement>('[data-help]');
      if (layer) layer.hidden = true;
      return;
    }

    if (act === 'add-event') {
      events = [...events, { id: nextId(), when: defaultWhen('turn'), do: [defaultDo('card')] }];
      renderAll();
      return;
    }
    if (act === 'cancel') {
      mask.remove();
      opts.onClose?.();
      return;
    }
    if (act === 'apply') {
      const list = problems();
      if (list.length > 0) {
        renderIssues(list);
        footEl.textContent = `还有 ${list.length} 处不能存，先改完。`;
        return;
      }
      const next: LevelDef = { ...level };
      // 把界面上的临时字段（lastType）剥掉，别让它跟着 JSON 走
      const cleaned = events.map((e) => ({
        ...e,
        do: e.do.map((a) => {
          if (a.kind !== 'spawn') return a;
          const { lastType: _drop, ...rest } = a as typeof a & { lastType?: string };
          return rest as LevelDo;
        }),
      }));
      if (cleaned.length > 0) next.events = cleaned;
      else delete (next as { events?: unknown }).events;
      opts.onApply(next);
      mask.remove();
      toast('事件已更新，别忘了点「保存到我的关卡」');
    }
  });

  /* ---------- 模板 ---------- */

  const templates: Array<{ id: string; name: string; build: () => LevelEvent }> = [
    {
      id: 'bridge',
      name: '炸桥 / 塌方',
      build: () => ({
        id: '',
        when: { kind: 'turn', at: 10 },
        do: [
          { kind: 'log', text: '桥被炸断了。' },
          { kind: 'terrain', zone: centerZone(w, h, 1), to: 'deep' },
        ],
      }),
    },
    {
      id: 'reinforce',
      name: '边缘援军',
      build: () => ({
        id: '',
        when: { kind: 'turn', at: 8 },
        // 落点默认给地图**边缘**：直接刷在玩家腹地，玩家的第一反应是"AI 在耍赖"
        do: [
          { kind: 'log', text: '远处来了援军。' },
          { kind: 'spawn', owner: seats[1] ?? 'B', units: [{ type: firstCombat, x: 0, y: 0 }] },
        ],
      }),
    },
    {
      id: 'latecomer',
      name: '第三方中途登场',
      build: () => ({
        id: '',
        when: { kind: 'turn', at: 8 },
        do: [
          { kind: 'log', text: '第三方进场了。' },
          { kind: 'addSeat', seat: unseated[0] ?? 'C', controller: 'ai' },
        ],
      }),
    },
    {
      id: 'doctrine',
      name: '换这一家的打法',
      build: () => ({
        id: '',
        when: { kind: 'turn', at: 6 },
        do: [{ kind: 'doctrine', seat: seats[1] ?? 'B', strategy: 'rush' }],
      }),
    },
    {
      id: 'collapse',
      name: '定时塌方（只改平原）',
      build: () => ({
        id: '',
        when: { kind: 'turn', at: 12 },
        do: [
          { kind: 'log', text: '地面塌了一片。' },
          { kind: 'terrain', zone: centerZone(w, h, 1), to: 'water', only: ['plain'] },
        ],
      }),
    },
  ];

  templateSel.innerHTML =
    '<option value="">从模板开始…</option>' +
    templates.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('');

  templateSel.addEventListener('change', () => {
    const tpl = templates.find((t) => t.id === templateSel.value);
    if (!tpl) return;
    const ev0 = tpl.build();
    ev0.id = nextId();
    events = [...events, ev0];
    templateSel.value = '';
    renderAll();
    footEl.textContent = `已加入「${tpl.name}」。数字和区域按你这一关的情况改。`;
  });

  renderAll();
  document.body.appendChild(mask);
  if (events.length === 0) {
    footEl.textContent = '这一关还没有事件。先从上面选一个模板，或者加一条空的。';
  }
}
