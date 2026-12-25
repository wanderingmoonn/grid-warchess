/**
 * 上帝模式的界面：顶上一条工具栏，侧边一个兵种货架，外加一块战报。
 *
 * 为什么不像平时那样"点单位出卡片"：这个模式里没有人想看属性卡——
 * 兵是自己一手摆上去的，摆的时候就知道它是谁。真正要看的只有三件事：
 * 还能选什么（货架），点下去会发生什么（笔刷），以及**AI 刚才干了什么**。
 *
 * 战报是后加的，原因是这个模式把两边都交给 AI 之后，棋盘上只剩结果：
 * 谁先动的手、不死鸟是不是留下了一枚蛋、矮人王的斧头扔没扔，全看不见。
 * 而"AI 到底会不会用技能"本身就是要验证的东西——不给它说话的地方，
 * 就只能靠猜。所以战报在这里不是装饰，是唯一能读到的过程。
 *
 * 两个函数分开，是因为它们刷新的频率不一样：工具栏里有按钮（AI 跑的时候
 * 要换成一整条进度），货架里有一批 chip。分开画，AI 跑起来的时候
 * 不用每一步都重排 60 个按钮。
 */

import { ERAS } from '../core/config.ts';
import { terrainNameOf } from '../core/terrain-defs.ts';
import { eraCeilingOf, expansionNameOf } from '../core/expansions.ts';
import { buildListOf } from '../core/build-list.ts';
import { unitStatLine } from '../core/info.ts';

import { paintTerrainsFor } from '../core/sandbox.ts';
import { seatsOf, PLAYER_ORDER } from '../core/types.ts';
import type { GameState, LogEntry, PlayerId, Terrain } from '../core/types.ts';
import { packOk, packRow, eraChipRow, eraOk } from './packs.ts';
import { matchRecruit } from './panel.ts';
// 「修士境界」那一排要用 0~9 级的名字
import { REALMS } from '../core/cultivation/progression.ts';

export type GodBrush =
  | { kind: 'none' }
  | { kind: 'city' }
  | { kind: 'erase' }
  | { kind: 'terrain'; terrain: Terrain }
  | { kind: 'unit'; type: string };

/** 框选之后给界面看的摘要（格数、单位数、尺寸） */
export interface GodSelection {
  w: number;
  h: number;
  cells: number;
  units: number;
}

export interface GodUi {
  state: GameState;
  /** 这一下摆哪一方 */
  side: PlayerId;
  brush: GodBrush;
  /**
   * 货架按扩展包筛选：空串 = 全部，`core` = 原版，其它是扩展 id。
   *
   * 沙盒的货架是按时代分组的，而奇想包那批兵种散在各个时代里——
   * 想摆一队"奇想·骑士"得在六个时代组里一个个找。按包切一刀最省事。
   */
  pack: string;
  /**
   * 货架按时代筛选：`ERA_ALL` = 全部。
   *
   * 和 pack 是**与**的关系。沙盒的货架本来就按时代分组，这一维看起来
   * 有点重复，但它解决的是另一件事：想单独看某一代的兵时，分组版仍然
   * 要滚动穿过别的组；筛完就只剩那一组。
   */
  era: number;
  /** 摆城时用哪个时代（1-5） */
  cityEra: number;
  /**
   * 当前框选（null = 没有选区）。
   *
   * 只在沙盒的"摆放档"里出现：操控档下拖动是走子/滚地图，不该弹这块。
   */
  selection: GodSelection | null;
  /** AI 正在打 */
  running: boolean;
  /** 打到第几回合（running 时有意义） */
  round: number;
  /** 正在让 AI 走的是哪一方的席位（工具栏那句「xx阵营AI正在走第 N 回合」用） */
  runningSeat?: PlayerId;
  /** 上一次打完的结论，空串表示还没打过 */
  result: string;
  /** AI 每步之间的停顿档位（索引到 speedNames） */
  speed: number;
  speedNames: readonly string[];
  /** 战报。最新的在最后，渲染时自己倒过来 */
  log: readonly LogEntry[];
  /**
   * 谁亲手走：`null` = 只摆放（老样子），`'me'` = 我打 `side` 这一边，
   * `'both'` = 两边都由我走。
   */
  play: 'me' | 'both' | null;
  /** 现在轮不轮到玩家自己走 */
  myTurn: boolean;
  /** AI 正在替对面走**这一个回合**（不是两边都托管，那个走的是 running） */
  passing: boolean;
  /*
   * 属性卡（`detail`）不在这里了：2026-12-14 G4 收尾后，属性卡归「战场概览」
   * 那一页（普通面板的 card-detail），货架页只放货架。
   */
  /**
   * 货架的按字搜索词（空串＝不过滤）。
   *
   * 和产兵面板用同一个匹配函数（`matchRecruit`）：名字、代号、职能、时代、包名都算，
   * 多词按"且"处理。两个界面搜同一个词命中不同的东西，是最难解释的那种不一致。
   */
  query: string;
  /**
   * **场上搜索词**（2026-12-24 用户）：在兵种货架里按名字搜场上的单位——命中的单位所在格
   * 会在棋盘上被框出来（类似攻击框）。和 `query`（筛货架列表）是两件事、两个框。
   */
  fieldQuery?: string;
  /** 场上搜索命中的格子数（0 = 没搜或没命中；给搜索框旁边的计数用） */
  fieldHits?: number;
  /**
   * **物品搜索词**（2026-12-24 用户）：在「物品增删」里按名字搜物品——持有这件物品的单位、
   * 以及落在地上的这件物品所在格子会被框出来。
   */
  itemQuery?: string;
  /** 物品搜索命中的格子数（0 = 没搜或没命中） */
  itemHits?: number;
  /**
   * 看谁的视野（2026-12-14 G7）：`'off'` = 全图（关雾），或某一方的席位 id（雾按它算）。
   * 对应 `config.god.fogView`；工具栏「视野」那一组三选。
   */
  fogView: 'off' | PlayerId;
  /**
   * 当前纬度（度，−60~+60），从 `state.seed` 派生。
   *
   * 2026-12-14 加的测试旋钮：天气那一整套（气温 / 年温差 / 地转偏向力）
   * 全挂在纬度上，想观察"+18°C 的赤道图长什么样"就得能原地换纬度，
   * 否则只能反复重开新局碰运气。
   */
  latitude: number;
  /**
   * 「修士境界」：**当前选中那个修士**的等级（`null` = 没选中，或者选中的不是修士）。
   *
   * 2026-12-12 用户纠正过一版：这里原来做成了"改场上所有修士"（2026-12-12 用户提的，
   * 做境界差异的美术/数值验收时手动一个个升到化神太折磨），但那样看不到差异——**要逐个改
   * 才能对比**。现在只在选中一个修士时出现。
   *
   * 为什么读这里而不是让面板自己查：面板拿到的 `GameState` 里单位是只读快照，
   * 而"谁是修士、现在几级"的判断要用核心那两个函数（`isCultivatorDef` /
   * `getRank`）。由 main 算好传进来，面板只负责画。
   */
  pickedRank: number | null;
  /**
   * 当前选中的**那一支部队**（`null` = 没选中）。
   * 上帝模式「塞物品」那一行靠它：列出本局 `state.itemTable` 的物品，点一件塞给它。
   */
  pickedUnit?: { id: string; name: string } | null;
  /**
   * 当前选中单位背包里的物品（给「物品增删」页签列出来 + 「移除」按钮用）。
   * 没有选中/没有物品 → 空数组。
   */
  pickedItems?: Array<{ uid: string; id: string; name: string; slot: string; left?: number; active?: boolean; consumable?: boolean }>;
  /**
   * 删一条物品：`data-act="god-item-del"`（`data-uid`）。由 main 调 `removeItem`。
   */
  /**
   * 「细则修改」页的**能力管理**（2026-12-25 用户）：选中单位时，可在这里任意加/删能力。
   *
   *   · `pickedAbilities`：当前选中单位 `extraAbilities` 里的能力（名字 + 一句话说明）；
   *   · `abilityGroups`：本局可加的能力分组（按来源包分组；每组 [{id,name,summary}]）。
   *     main 算好传进来，面板只画（god-panel 不认识能力注册表也行——但已经 import 了
   *     `terrainNameOf` 之类；这一项仍按现有风格由 main 算）。
   *   · `abilitySearch`：能力页的搜索词（空串 = 不过滤）。
   *   · `abilityPanel`：'none'（没点开）| 'manage'（已点开「能力管理」）。
   */
  pickedAbilities?: Array<{ id: string; name: string; summary: string }>;
  /** 可加能力分组：来源名 → 能力列表（hidden 的测试能力不列） */
  abilityGroups?: Array<{ owner: string; label: string; items: Array<{ id: string; name: string; summary: string }> }>;
  abilitySearch?: string;
  abilityPanel?: 'none' | 'manage';
  /** 物品页签要的说明：本局物品按槽位分组（文案由 godItemsHtml 来拼） */
  /**
   * 「物品增删」页里被收起来的来源组（按物品来源分类、可展开可收起）。
   * 键 = 物品的 `owner`（或 `'core'`）。空/不传 = 全展开。
   */
  itemGroupsClosed?: ReadonlySet<string>;
  /**
   * 当前选中的**空地**（上帝模式「物品增删」选中空地时改「落地的物品」——
   * 那一格 `state.drops` 里的 `item:<id>` 条目）。没选单位而有选中格时给。
   * 不传 = 没选中空地。
   */
  pickedTile?: { x: number; y: number; board?: string } | null;
  /**
   * 选中空地上落地的物品（和 `pickedItems` 同一个形状：id/name/slot/次数；给面板列出来 +
   * 「移除」按钮 → `data-act="god-item-remove-drop"` 带 `data-drop-index`）。
   * 每一条是 `state.drops` 里的一个 `item:` 条目（同一件可以出现多条 = 地上多件）。
   */
  pickedDrops?: Array<{ index: number; id: string; name: string; left?: number }>;
}

const chip = (on: boolean, act: string, label: string, extra = ''): string =>
  `<button class="chip ${on ? 'active' : ''}" data-act="${act}" ${extra}>${label}</button>`;

/**
 * 速度档位。
 *
 * 和外面那条"AI 速度"是同一套档位（慢/快/极快），但**分开存**：
 * 正常对局里最慢那一档是给"看清对手怎么走"用的，而沙盒里看的是几十回合的
 * 走势，用最慢档放一场歼灭战要等一分多钟。所以沙盒默认快一档。
 */
function speedRow(ui: GodUi): string {
  const chips = ui.speedNames
    .map((n, i) => chip(ui.speed === i, 'god-speed', n, `data-speed="${i}"`))
    .join('');
  return `<div class="god-group">
      <span class="god-label">速度</span>
      <div class="chip-row">${chips}</div>
    </div>`;
}

/** 顶上那条：阵营 / 笔刷 / 执行。AI 在跑的时候整条换成"正在打 + 停止"。 */
export function godBarHtml(ui: GodUi): string {
  const s = ui.state;

  if (ui.running) {
    // 是哪一方的 AI 在走：有席位名就写出来（多阵营局里光说"AI"不知道是谁）
    const seat = ui.runningSeat ?? s.current;
    const seatName = s.players[seat]?.name ?? seat;
    return `
      <div class="cmd-head">
        <b>上帝模式</b>
        <span class="cmd-hint">${seatName}阵营AI正在走第 ${ui.round} 回合</span>
      </div>
      <div class="god-group">
        ${ui.speedNames
          .map((n, i) => chip(ui.speed === i, 'god-speed', n, `data-speed="${i}"`))
          .join('')}
        <button class="btn god-push" data-act="god-stop">停止</button>
      </div>
    `;
  }

  /*
   * 看谁的视野（2026-12-14 G7）：全图（关雾）/ 以某一方的视野看（雾照常算）。
   * 看的是**这一局的所有席位**——六席局里别只给红蓝。
   */
  const fogChips =
    chip(ui.fogView === 'off', 'god-fog', '全图', 'data-fog="off" title="关掉雾，整张图都看得见（上帝模式一直以来的样子）"') +
    seatsOf(s)
      .map((p) =>
        chip(ui.fogView === p, 'god-fog', s.players[p].name, `data-fog="${p}" title="只看得见${s.players[p].name}看得见的格子（雾照常算）"`),
      )
      .join('');

  /*
   * 地形笔刷（2026-12-14 22:54 用户）：从工具栏挪进侧栏「世界修改」页。
   *
   * 下面只留一颗**当前地形**的指示 chip（有地形笔刷时才有）——点它跳去「世界修改」。
   * 地形列表本身在那边（`godWorldHtml`）。
   */
  const curTerrain = ui.brush.kind === 'terrain' ? ui.brush.terrain : null;
  const terrainChip = curTerrain
    ? chip(true, 'god-tab', `地形：${terrainNameOf(curTerrain)}`, 'data-tab="world" title="在「世界修改」页里换地形"')
    : '';

  /*
   * 「更多」折叠区撤掉（2026-12-14 23:20 用户）：里面只剩 速度 / 接管全灭 / 撤回 / 上传，
   * 展开看也没几样 → 直接平铺在工具栏里，不再要点「展开」。
   *
   * 原来这四样各在一处：速度 =「更多」里的 speedRow；后三颗 =「更多」里的 god-run-dead /
   * undo / god-map-upload。现在：交给 AI · 一回合 / 接管 · 打到全灭 / 撤回 / 上传这张图
   * 并成一行（aiActionsRow），速度另起一行（speedRow）。
   */
  const aiActionsRow = `<div class="god-group">
      <div class="chip-row">
        <button class="btn btn-primary" data-act="god-run-round" title="AI 替当前这一方走完这一回合（顶栏那个「第 N 回合」只加 1），然后交还给你">交给 AI · 一回合</button>
        <button class="btn" data-act="god-run-dead" title="AI 一直打到一方没兵为止，随时可以按停止">接管 · 打到全灭</button>
        <button class="btn btn-sm" data-act="undo" title="退回上一步（包括战斗之前）">撤回</button>
        <button class="btn btn-sm" data-act="god-map-upload" title="把这一局的地形和城位存成一张地图，交到云端地图库（要审核）">上传这张图</button>
      </div>
    </div>`;

  /*
   * 选区那一条。
   *
   * 三个设计点：
   *   · **数量写在按钮上**（删兵(7)），玩家点之前就知道会动到几个；
   *   · 刷地形 / 放兵跟着**当前笔刷**走，没挑笔刷时说清楚"会刷成平原"，
   *     免得点了之后发现地形不对还以为坏了；
   *   · 平移做成四颗箭头而不是"拖过去"：拖动已经是框选和笔刷的，
   *     再抢一手就没人分得清"我在拖什么"。
   */
  const sel = ui.selection;
  const selRow = sel
    ? `<div class="god-group god-select">
         <span class="god-label">选区</span>
         <span class="hint">${sel.w}×${sel.h} · ${sel.cells} 格 · ${sel.units} 个单位</span>
         <div class="chip-row">
           <button class="btn btn-sm" data-act="god-batch-del"${
             sel.units > 0 ? '' : ' disabled'
           } title="把选区里的单位全删掉（城留着）">删兵（${sel.units}）</button>
           <button class="btn btn-sm" data-act="god-batch-terrain" title="按当前地形笔刷刷满选区；没挑笔刷就刷成平原">刷地形</button>
           <button class="btn btn-sm" data-act="god-batch-fill" title="按当前兵种笔刷填满空格；没挑兵种就填民兵">放兵</button>
           <span class="hint">整体平移</span>
           <button class="btn btn-sm" data-act="god-shift" data-dx="0" data-dy="-1">↑</button>
           <button class="btn btn-sm" data-act="god-shift" data-dx="-1" data-dy="0">←</button>
           <button class="btn btn-sm" data-act="god-shift" data-dx="1" data-dy="0">→</button>
           <button class="btn btn-sm" data-act="god-shift" data-dx="0" data-dy="1">↓</button>
           <button class="btn btn-sm" data-act="god-sel-clear" title="收起选区（不影响图上的东西）">取消选区</button>
         </div>
       </div>`
    : '';

  /*
   * 「修士境界」那一排：只在**这一局开了修真扩展**时出现。
   *
   * 为什么需要（2026-12-12 用户）：验收境界差异要把兵摆在不同等级看效果，
   * 手动一个个升级太慢。点一下直接把场上所有修士拉到该等级。
   *
   * 为什么是"所有修士"而不是"选中的"：沙盒里最常见的用法是"摆一排五种修士，
   * 一起调到化神看看"。按人调要连点十几次，而且点完就不记得哪些调过了。
   * 想单独看某个，摆一个兵就行。
   *
   * 计数写在标签上（"修士 7"）：点之前就知道会动到几个，摆空了一看就知道
   * 是没兵而不是按钮坏了。
   */
  /*
   * 「修士境界」那一排：**只在选中了一个修士**时出现。
   *
   * 第一版做成了"改场上所有修士"（2026-12-12 用户纠正）：那样五个流派一起变，
   * 根本看不出差别——验收要的就是"这一个现在是金丹，那个还是凡人"。
   * 现在跟着选中走，点一次只改一个。
   */
  const rankRow =
    ui.pickedRank === null
      ? ''
      : `<div class="god-group">
           <span class="god-label">这个修士的境界<span class="hint">（现在 ${REALMS[ui.pickedRank]}）</span></span>
           <div class="chip-row">
             ${REALMS.map((name, i) =>
               chip(ui.pickedRank === i, 'god-rank', `${i} ${name}`, `data-rank="${i}"`),
             ).join('')}
           </div>
         </div>`;

  return `
    <div class="cmd-head">
      <b>上帝模式</b>
    </div>
    ${selRow}
    <div class="god-group">
      <span class="god-label">视野</span>
      <div class="chip-row">${fogChips}</div>
    </div>
    <div class="god-group">
      <span class="god-label">笔刷</span>
      <div class="chip-row">
        ${chip(
          ui.brush.kind === 'none',
          'god-brush',
          ui.play === null ? '查看' : '操控',
          `data-brush="none" title="${
            ui.play === null ? '点一格看看那儿有什么' : '放下笔刷，点棋盘就是走子/开火'
          }"`,
        )}
        ${terrainChip}
      </div>
    </div>
    ${rankRow}
    ${aiActionsRow}
    ${speedRow(ui)}
    ${(() => {
      const note = ui.result || brushHint(ui, s);
      return note ? `<span class="god-status">${note}</span>` : '';
    })()}
  `;
}

/**
 * 「场上」那两个数字（N 兵 · N 城）。
 *
 * 抽成导出是因为摆兵时它每一下都在变，而货架那一大块**不该**为了这两个数字
 * 整块重写（几百个按钮 + 图标）。main.ts 就地把这两处文字改掉。
 */
export function countUnits(s: GameState, p: PlayerId): number {
  return s.units.filter((u) => u.owner === p).length;
}

/** 场上那一行的文字：`N 兵 · N 城`。货架和就地刷新共用同一份口径 */
export function godSideCountText(s: GameState, p: PlayerId): string {
  return `${countUnits(s, p)} 兵 · ${s.cities.filter((c) => c.owner === p).length} 城`;
}

function brushHint(ui: GodUi, s: GameState): string {
  // 空手 + 操控档：这时候点棋盘不是"查看"，是走子。提示得跟着换，
  // 否则玩家看到"点一格看看那儿有什么"，点下去却把兵动了。
  if (ui.brush.kind === 'none' && ui.play !== null) {
    if (ui.passing) return '对面正在走这一步，走完就轮到你';
    if (!ui.myTurn) return `${s.players[s.current].name}（AI）的回合，它走完就轮到你`;
    // 轮到你了：这里不再写"点兵选中、蓝格红格、走完按结束回合"那一长串。
    // 棋盘和右侧面板已经把这三件事显示得很清楚，工具栏再念一遍只是噪音。
    return '';
  }
  switch (ui.brush.kind) {
    case 'unit': {
      const def = s.unitTypes[ui.brush.type];
      return `笔刷：${def?.name ?? ui.brush.type} —— 点一格落子；按住拖过去能连着铺一片`;
    }
    case 'city':
      return '笔刷：城市 —— 点 2×2 的左上角，橙格是能放的位置';
    case 'erase':
      return '笔刷：橡皮 —— 点单位擦单位、点城擦城、点地上的标记（粉末雨/地雷）也能擦；按住拖过去能连着擦';
    case 'terrain':
      return `笔刷：${terrainNameOf(ui.brush.terrain)} —— 点一格改地形，或按住拖过去整片刷（城格和站着东西的格改不了）`;
    default:
      return '笔刷：查看 —— 点一格看看那儿有什么';
  }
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

/**
 * 货架的搜索框。
 *
 * 样式和产兵面板那个**完全一样**（同 class `recruit-search`），因为它是同一件事：
 * 在几十个兵种里找某一个。两处长得不一样只会让人以为功能不同。
 *
 * 输入法那套处理不在这个文件里——`main.ts` 里有一份 `data-act` 无关的组字保护，
 * 两个搜索框共用它。之前那次"输入文字变成一串乱码"就是组字中途重绘导致的，
 * 所以这里**绝不能**自己再挂一套 keydown/input。
 */
function godSearchBox(q: string, shown: number, total: number): string {
  if (total < 6) return '';
  const qq = q ?? '';
  const count = qq ? `${shown}/${total}` : `共 ${total} 种`;
  return `<div class="recruit-search">
    <input
      type="search"
      class="recruit-search-input"
      data-act="god-search"
      value="${escapeHtml(qq)}"
      placeholder="搜兵种：名字 / 代号 / 职能 / 包名"
      autocomplete="off"
      spellcheck="false"
    />
    <span class="recruit-search-count">${count}</span>
  </div>`;
}

/**
 * 场上搜索框（2026-12-24 用户）：输入名字 → 把场上匹配到的单位所在格框出来
 * （货架页用 `god-field-search`，物品增删页用 `god-item-search`）。
 *
 * 输入法组字保护和货架搜索框共用（`main.ts` 的 `SEARCH_ACTS` 里登记）。
 * 值用 `ui.fieldQuery ?? ''` 回填，重绘后字还在。
 */
function godFieldSearchBox(act: string, q: string, hits: number, placeholder: string): string {
  const qq = q ?? '';
  const count = qq ? `${hits} 格` : '';
  return `<div class="recruit-search">
    <input
      type="search"
      class="recruit-search-input"
      data-act="${act}"
      value="${escapeHtml(qq)}"
      placeholder="${escapeHtml(placeholder)}"
      autocomplete="off"
      spellcheck="false"
    />
    <span class="recruit-search-count">${count}</span>
  </div>`;
}

/**
 * 货架页：**只有兵种货架**（2026-12-14 G4 收尾）。
 *
 * 属性卡 / 战报在「战场概览」那一页；「场上」挪进「世界修改」页的阵营管理卡。
 */
export function godShelfHtml(ui: GodUi): string {
  const s = ui.state;

  // 按时代分组、组内按造价排：想找"坦克"就往现代那一组看，
  // 比在一个 60 项的长列表里从头扫快得多。
  //
  // 先过两维筛选：一屏混着五六个包的时候，"按时代分组"反而是帮倒忙
  // （每个时代组里都掺着别家的兵）；只留一代的时候，分组也只剩一组。
  //
  // 只列到这一局的时代上限：没开「现代战争」的局里不会出现第六代兵种，
  // 但货架是按 ERAS 分组的，不过滤就会留一个永远空着的"现代"标签。
  //
  // 两行 chip 用的都是这份**封顶之后**的清单：筛选栏上的数字必须和货架上
  // 真能点到的按钮对得上，否则"全部 47"里会混进十几个摆不出来的兵。
  const ceiling = eraCeilingOf(s);
  const shelfDefs = Object.values(s.unitTypes).filter((u) => u.era <= ceiling);
  // 三个条件是**与**：包 / 时代 / 搜索词。搜出来的东西永远是"这一包这一代里的"，
  // 不会因为搜索把范围悄悄放大——那会让人以为筛选没生效
  const pool = shelfDefs.filter(
    (u) => packOk(u, ui.pack) && eraOk(u, ui.era) && matchRecruit(u, ui.query),
  );
  const groups = ERAS.filter((era) => era.level <= ceiling).map((era) => {
    const units = pool
      .filter((u) => u.era === era.level)
      .sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
    if (units.length === 0) return '';
    const chips = units
      .map((u) => {
        const on = ui.brush.kind === 'unit' && ui.brush.type === u.id;
        // 货架上也要能看出这个工兵能盖什么，别等摆到棋盘上再点开属性卡
        const builds = buildListOf(u, {
          nameOf: (id) => s.unitTypes[id]?.name ?? id,
          exists: (id) => !!s.unitTypes[id],
          eraOf: (id) => s.unitTypes[id]?.era,
        });
        const buildTip = builds.names.length > 0
          ? ` · 可建 ${escapeHtml(builds.names.join('、'))}`
          : '';
        return `<button class="chip ${on ? 'active' : ''}" data-act="god-pick" data-unit="${u.id}" title="${u.cost} 金 · ${unitStatLine(u)}${buildTip}">
          ${u.short} ${u.name}
        </button>`;
      })
      .join('');
    return `<div class="era-group">
      <span class="era-tag">${era.name}</span>
      <div class="chip-row">${chips}</div>
    </div>`;
  }).join('');

  /*
   * 2026-12-14 23:08 用户：**摆兵种的这几样东西跟着货架走**——「阵营」「城市」「橡皮」
   * 从顶部工具栏挪到货架卡里、排在选兵种（和筛选）之前。
   *
   * 理由："如果我要摆兵种，一般来说也会用上上面那个上帝模式面板里面的选择阵营、
   * 城市、橡皮这 3 个功能"。摆兵的人就在这一页，不必再仰头去点工具栏。
   *
   * 座位跟着这一局的人数走：六席局要能摆紫方/青方的城，而不是只有红蓝。
   */
  const sideChips = seatsOf(s)
    .map((p) => chip(ui.side === p, 'god-side', s.players[p].name, `data-side="${p}"`))
    .join('');
  /*
   * 2026-12-14 23:37 用户：把货架上面那块弄整齐——
   *   · 「城市」从按钮变成**文字**（和「阵营」一样是行标题），后面那排「xx时代」按钮
   *     **一直显示**，并且省掉「时代」两字（用 `ERAS[].short`：青铜 / 铁器 / 火药…）；
   *     点一个时代＝直接拿「城市」笔刷 + 设成那个时代（原来要先点城市、再点时代两步 → 一步）。
   *   · 「橡皮」那行最前面写文字「清除」，后面放「橡皮」按钮，三行（阵营 / 城市 / 清除）对齐。
   *   · 下面兵种那块（按包/按时代筛）和这三行之间画一条分割线，免得两组时代按钮混在一起。
   */
  const eraChips = ERAS.filter((e) => e.level <= eraCeilingOf(s))
    .map((e) => chip(ui.brush.kind === 'city' && ui.cityEra === e.level, 'god-city-era', e.short, `data-era="${e.level}"`))
    .join('');
  const shelfBrushes = `
    <div class="god-shelf-brushes">
      <div class="god-group">
        <span class="god-label">阵营</span>
        <div class="chip-row">${sideChips}</div>
      </div>
      <div class="god-group">
        <span class="god-label">城市</span>
        <div class="chip-row">${eraChips}</div>
      </div>
      <div class="god-group">
        <span class="god-label">清除</span>
        <div class="chip-row">${chip(ui.brush.kind === 'erase', 'god-brush', '橡皮', 'data-brush="erase"')}</div>
      </div>
    </div>`;

  /*
   * 2026-12-14 G4 收尾：**货架页只放货架**。
   *
   * 以前这张卡里还塞着「手上这支兵」（属性卡）、「战报」、「场上」——
   * 那是"侧栏被货架整块替换"时代的旧 UI。现在侧栏有「战场概览」那一页，
   * 属性卡 / 战报都在那边；货架这一页只回答"还能摆什么"。
   * 「场上」挪进世界修改页的阵营管理卡（`godSeatManageHtml`）。
   */
  return ui.running
    ? `<div class="card">
         <div class="card-title">兵种货架</div>
         <div class="hint">AI 在打，摆不了东西。先按「停止」，或者等它打完。</div>
       </div>`
    : `<div class="card">
         <div class="card-title">兵种货架</div>
         ${shelfBrushes}
         ${packRow(shelfDefs, ui.pack, 'god-pack')}
         ${eraChipRow(shelfDefs, ui.era, 'god-era')}
         ${godSearchBox(ui.query, pool.length, shelfDefs.length)}
         ${godFieldSearchBox('god-field-search', ui.fieldQuery ?? '', ui.fieldHits ?? 0, '搜场上单位：名字（命中会在棋盘上框出来）')}
         <div class="god-shelf">${
           groups ||
           `<div class="hint">${
             ui.query
               ? `没有匹配「${escapeHtml(ui.query)}」的兵。清掉搜索框，或者换一个扩展包 / 时代。`
               : '这一档没有兵。换一个扩展包 / 时代，或者点「全部」回到完整货架。'
           }</div>`
         }</div>
       </div>`;
}

/**
 * **阵营管理卡**（上帝模式「世界修改」页的第一张卡）。
 *
 * 原来「场上」那张卡（兵数 / 撤走部队）挂在**普通面板**里（只在 `godTop === 'normal'`
 * 时出现），而且写死只有红蓝两家——三家四家局、上帝模式加出来的
 * 第三家之后，那两家之外的阵营根本看不到、也点不到「撤走部队」。用户 2026-12-23：
 * 「或许应该在上帝面板的『世界修改』页签下放阵营管理，可以撤走部队、删除阵营、增加阵营」。
 *
 * 这张卡做四件事（都在上帝模式里、都是沙盒直改）：
 *   1. 列出**当前在场的所有阵营**（`seatsOf(s)`，几家就列几行）：名字 + 兵/城数；
 *   2. 每行「撤走部队」（`god-clear`，和原来一样：只清兵，城留着）；
 *   3. 每行「删除阵营」（`god-seat-remove`：清兵 + 清城 + 从 `s.seats` 摘掉，至少留两家）；
 *   4. 底部「增加阵营」（`god-seat-add`：用 `addSeatForGod` 取一个空座位 id，默认真人）。
 *
 * （2026-12-24 去掉「改归属」按钮 `god-seat-shift`：有 bug 而且很少用得上，作者要求直接去掉。）
 *
 * 删除阵营/增加阵营都走 `core/sandbox.ts` 的纯函数（`removeSeatWithThings` / `addSeatForGod`），
 * 界面只负责点按钮。
 */
/** 席位圆点的 inline 颜色：席位自己带 `color`（如烤面包机 `#c98a45`）就用它，没有就空串（走老 class 色） */
function seatDotStyle(s: GameState, p: PlayerId): string {
  const c = s.seats?.find((x) => x.id === p)?.color;
  return typeof c === 'string' && c.length > 0 ? ` style="background:${escapeHtml(c)}"` : '';
}

function godSeatManageHtml(ui: GodUi): string {
  const s = ui.state;
  const seats = seatsOf(s);
  const canRemove = seats.length > 2;
  const rows = seats
    .map(
      (p) => `
    <div class="god-side-row god-seat-row" data-seat-row="${p}">
      <span class="vs-dot ${p.toLowerCase()}"${seatDotStyle(s, p)}></span>
      <b>${escapeHtml(s.players[p]?.name ?? p)}</b>
      <span class="hint" data-god-count="${p}">${godSideCountText(s, p)}</span>
      <button class="btn btn-sm btn-quiet-danger" data-act="god-clear" data-side="${p}" title="只清走这一家的兵，城还留着">撤走部队</button>
      <button class="btn btn-sm btn-quiet-danger" data-act="god-seat-remove" data-side="${p}"
        ${canRemove ? '' : 'disabled'} title="${canRemove ? '清走这一家的兵和城，并把它从阵营表里删掉' : '场上至少要留两家阵营'}">删除阵营</button>
    </div>`,
    )
    .join('');
  const full = seats.length >= PLAYER_ORDER.length;
  return `
    <div class="card god-seat-manage">
      <div class="card-title">阵营管理</div>
      <div class="hint">场上有几家就列几家。删除阵营 = 清走它的兵和城再摘掉这个席位（至少留两家）。</div>
      <div class="god-seat-list">${rows}</div>
      <div class="chip-row" style="margin-top:6px">
        <button class="btn btn-sm" data-act="god-seat-add" data-side="next" ${full ? 'disabled' : ''}
          title="${full ? 'A~F 六个座位 id 都被占用了' : '给这一局加一家（取一个空座位 id，默认真人操控）'}">增加阵营</button>
      </div>
    </div>`;
}

/**
 * 「世界修改」页（2026-12-14 22:54 用户）：**地形笔刷** + **测试旋钮**（纬度 / 手数）。
 *
 * 用户："上帝模式上面的面板还是太多东西了…… 在右侧卡片里面的战场概览、兵种货架
 * 之外加一个标签页「世界修改」，把那些地形修改的东西全部丢这里，还有什么修改纬度
 * 之类的东西也丢这里。"
 *
 * 这两样原来都在顶部工具栏（地形是「笔刷」组里的下拉菜单、纬度/手数是「更多」折叠区
 * 里的一组），都是"偶尔才用一次"的：摆兵走子才是天天点的。挪进侧栏第三页之后
 * 工具栏只剩 阵营 / 视野 / 笔刷 / 交给 AI / 更多。
 *
 * 地形沿用原来那套 `god-terrain`（点一种地形当笔刷，再点一次同一种放下）。
 */
export function godWorldHtml(ui: GodUi): string {
  const s = ui.state;
  const curTerrain = ui.brush.kind === 'terrain' ? ui.brush.terrain : null;
  const terrains = paintTerrainsFor(s)
    .map((t) => chip(curTerrain === t, 'god-terrain', terrainNameOf(t), `data-terrain="${t}"`))
    .join('');

  const lat = Math.round(ui.latitude);
  const where = lat === 0 ? '赤道' : lat > 0 ? `北纬 ${lat}°` : `南纬 ${-lat}°`;

  return `
    ${godSeatManageHtml(ui)}

    <div class="card god-exp-card">
      <div class="card-title">扩展包</div>
      <div class="hint">对局中途开 / 关世界规则（含子条目）。点按钮弹出扩展包修改窗口。</div>
      <div class="chip-row" style="margin-top:6px">
        <button class="btn btn-sm" data-act="god-exp-edit" title="打开扩展包修改窗口：勾选 / 取消本局启用的扩展包和子条目">修改扩展包…</button>
      </div>
    </div>

    <div class="card">
      <div class="card-title">地形</div>
      <div class="chip-row god-world-terrains">${terrains}</div>
    </div>

    <div class="card">
      <div class="card-title">纬度 · 手数</div>
      <div class="hint">纬度由种子决定，管气温、年温差与地转偏向力。换一条纬度＝换种子（这张图仍然可复现）。</div>
      <div class="chip-row">
        <span class="hint" title="纬度由种子决定，管气温、年温差与地转偏向力">${escapeHtml(where)}</span>
        <button class="btn btn-sm" data-act="god-lat-reroll" title="随机换一条纬度（换种子，整张图的气候带跟着变）">换一条纬度</button>
        <button class="btn btn-sm" data-act="god-lat-set" data-lat="0" title="调到赤道：全年最热，几乎没有冬天">赤道</button>
        <button class="btn btn-sm" data-act="god-lat-set" data-lat="30" title="调到北纬 30°：亚热带">N30</button>
        <button class="btn btn-sm" data-act="god-lat-set" data-lat="60" title="调到北纬 60°：冬天最狠">N60</button>
      </div>
      <div class="chip-row" style="margin-top:8px">
        <span class="hint">手数 ${s.turn}</span>
        <button class="btn btn-sm" data-act="god-turn-set" data-turn="-10" title="往回拨 10 手（天气场会重新跑一遍）">−10</button>
        <button class="btn btn-sm" data-act="god-turn-set" data-turn="-1" title="往回拨 1 手">−1</button>
        <button class="btn btn-sm" data-act="god-turn-set" data-turn="1" title="往前拨 1 手">+1</button>
        <button class="btn btn-sm" data-act="god-turn-set" data-turn="10" title="往前拨 10 手">+10</button>
      </div>
    </div>`;
}


/**
 * 「物品增删」页签：上帝模式塞物品的功能从工具栏搬到这儿。
 *
 * 三段：
 *   1. 选中单位 + 它现在的背包（每件一行「移除」按钮 → `god-item-del`，`data-uid`）；
 *   2. 本局 `state.itemTable` 的全部物品（按槽位分组，每件「＋塞入」按钮 → `god-item`）；
 *   3. 没选中时提示"先在棋盘上选中一个单位"。
 *
 * 塞的逻辑仍是 `sandbox.placeItem`（免费、不算槽位上限、槽位类型仍认）；移除 = `items.removeItem`。
 */
/**
 * 「物品增删」页签：上帝模式塞物品的功能从工具栏搬到这儿。
 *
 * 三段：
 *   1. 选中单位 + 它现在的背包（每件一行「移除」按钮 → `god-item-del`，`data-uid`）；
 *   2. 本局 `state.itemTable` 的全部物品，**按物品来源（`ItemDef.owner`）分类**——
 *      核心（远征装备）、各扩展（修真 / 装甲时代 / 聚变时代 / 收容 …）各一个可展开可收起的组；
 *      每组每件「＋塞入」按钮 → `god-item`；
 *   3. 没选中时提示"先在棋盘上选中一个单位"。
 *
 * 折叠状态放在 `GodUi.itemGroupsClosed`（main 记着，面板每帧重建也不丢）。
 * 塞的逻辑仍是 `sandbox.placeItem`（免费、不算槽位上限、槽位类型仍认）；移除 = `items.removeItem`。
 */
/**
 * 「细则修改」页顶部：**能力管理**（2026-12-25 用户）。
 *
 * 点开的是一个单位时（`ui.pickedUnit` 有值）才出现一颗按钮「能力管理」：
 *   · 点一下展开（`data-act="god-ability-toggle"`，state 在 main 的 `godAbilityPanel`）；
 *   · 展开后列出该单位 `extraAbilities` 里的能力，每条带「移除」按钮（`god-ability-del`，`data-id`）；
 *   · 下面是「可加的能力」：按来源包分组（`<details>`），每颗「＋能力名」（`god-ability-add`，`data-id`），
 *     带一句话说明（`title`）；
 *   · 搜索框 `god-ability-search` 按名字/说明过滤。
 *
 * 没选中单位（或没点开）→ 什么都不画（原有物品模板照旧）。
 */
function godAbilityBlock(ui: GodUi): string {
  if (!ui.pickedUnit) return '';
  const open = ui.abilityPanel === 'manage';
  const picked = ui.pickedAbilities ?? [];
  const groups = ui.abilityGroups ?? [];
  const q = (ui.abilitySearch ?? '').trim().toLowerCase();
  const match = (a: { id: string; name: string; summary: string }): boolean =>
    !q || a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q) || (a.summary ?? '').toLowerCase().includes(q);
  const toggle = `<div class="god-group">
      <span class="god-label">能力<span class="hint">（${escapeHtml(ui.pickedUnit.name)}）</span></span>
      <button class="chip${open ? ' active' : ''}" data-act="god-ability-toggle" title="展开/收起：给这个单位加能力、删能力">
        ${open ? '收起能力管理' : '能力管理'}
      </button>
      ${picked.length === 0 ? '' : `<div class="chip-row god-ability-owned">${picked
        .map(
          (a) =>
            `<span class="chip god-item-chip" title="${escapeHtml(a.summary ?? '')}">${escapeHtml(a.name)}<button class="btn btn-xs" data-act="god-ability-del" data-id="${escapeHtml(a.id)}" title="从单位身上移除这条能力">移除</button></span>`,
        )
        .join('')}</div>`}
    </div>`;
  if (!open) return toggle;
  const filtered = groups
    .map((g) => ({ ...g, items: g.items.filter(match) }))
    .filter((g) => g.items.length > 0);
  const listHtml = filtered.length === 0
    ? `<div class="hint">${q ? '没有匹配的能力。' : '这一局没有可加的能力。'}</div>`
    : filtered
        .map(
          (g) =>
            `<details class="god-item-group" data-ability-group="${escapeHtml(g.owner)}" open>
              <summary class="god-item-group-head"><b>${escapeHtml(g.label)}</b><span class="hint">${g.items.length} 条</span></summary>
              <div class="chip-row god-item-group-body">${g.items
                .map(
                  (a) =>
                    `<button class="chip" data-act="god-ability-add" data-id="${escapeHtml(a.id)}" title="${escapeHtml(a.summary ?? '')}">＋${escapeHtml(a.name)}</button>`,
                )
                .join('')}</div>
            </details>`,
        )
        .join('');
  return `<div class="god-ability-block">
      ${toggle}
      <div class="god-group">
        <span class="god-label">可加的能力<span class="hint">（点一下加到当前单位身上；已带的再点不会重复）</span></span>
        ${godFieldSearchBox('god-ability-search', ui.abilitySearch ?? '', 0, '搜能力：名字 / 说明')}
        ${listHtml}
      </div>
    </div>`;
}

export function godItemsHtml(ui: GodUi): string {
  const s = ui.state;
  /* hidden 的测试物品（`ItemDef.hidden`）不该出现在上帝模式「物品增删」面板里 */
  const items = Object.values(s.itemTable ?? {}).filter((d) => d.hidden !== true);
  if (items.length === 0) {
    return `<div class="card">
      <div class="card-title">细则修改</div>
      <div class="hint">这一局启用的扩展没有物品。</div>
    </div>`;
  }
  const picked = ui.pickedUnit ?? null;
  const mine = ui.pickedItems ?? [];
  const pickedTile = ui.pickedTile ?? null;
  const pickedDrops = ui.pickedDrops ?? [];
  const closed = ui.itemGroupsClosed ?? new Set<string>();
  /* 按来源（owner）分组：core 排最前，其余按扩展名排序 */
  const srcLabel = (owner: string): string => (owner === 'core' ? '核心（远征装备）' : expansionNameOf(owner) || owner);
  const groups = new Map<string, typeof items>();
  for (const d of items) {
    const key = d.owner || 'core';
    const list = groups.get(key);
    if (list) list.push(d);
    else groups.set(key, [d]);
  }
  const ordered = [...groups.keys()].sort((a, b) => {
    if (a === 'core') return -1;
    if (b === 'core') return 1;
    return srcLabel(a).localeCompare(srcLabel(b), 'zh');
  });
  /*
   * 物品增删不只看单位背包——**点空地时改的是「落地的物品」**：
   * 选中空地（没有选中单位）→ 本格 `state.drops` 里的 `item:` 掉落列出来、每件「移除」；
   * 下面「塞物品」的按钮落到这一格（`data-act="god-drop-item"`）。
   * 选中单位 → 还是原来的「背包」；两者都没选 → 提示。
   */
  const tileHead = pickedTile
    ? `<div class="god-group">
         <span class="god-label">选中格子（${pickedTile.x}, ${pickedTile.y}）的落地物品</span>
         ${
           pickedDrops.length === 0
             ? `<div class="hint">这一格地上没有物品。</div>`
             : `<div class="chip-row">${pickedDrops
                 .map(
                   (d) =>
                     `<span class="chip god-item-chip">${escapeHtml(d.name)}${
                       d.left !== undefined ? ` ×${d.left}` : ''
                     }<button class="btn btn-xs" data-act="god-item-remove-drop" data-drop-index="${d.index}" title="从这一格地上移除">移除</button></span>`,
                 )
                 .join('')}</div>`
         }
       </div>`
    : '';
  const unitHead = picked
    ? `<div class="god-group">
         <span class="god-label">当前单位<span class="hint">（${escapeHtml(picked.name)}）</span></span>
         ${
           mine.length === 0
             ? `<div class="hint">背包是空的。</div>`
             : `<div class="chip-row">${mine
                 .map(
                   (it) =>
                     `<span class="chip god-item-chip" title="${escapeHtml(it.slot)}">${escapeHtml(it.name)}${
                       it.left !== undefined ? ` ×${it.left}` : ''
                     }${it.active ? `<button class="btn btn-xs" data-act="unit-action" data-id="${escapeHtml(picked.id)}" data-action="use:${escapeHtml(it.uid)}" title="使用这件物品（和背包页的「使用」同一个动作）">${it.consumable ? '使用' : '启用'}</button>` : ''}<button class="btn btn-xs" data-act="god-item-del" data-uid="${escapeHtml(it.uid)}" title="从背包移除">移除</button></span>`,
                 )
                 .join('')}</div>`
         }
       </div>`
    : '';
  const head = picked ? unitHead : pickedTile ? tileHead : `<div class="hint">先在棋盘上点选一个单位（塞进背包）或点一格空地（放到地上）。</div>`;
  /* 选中单位 → 塞进背包（god-item）；选中空地 → 放到地上（god-drop-item，带格坐标） */
  const canPlace = !!picked || !!pickedTile;
  const placeLabel = pickedTile && !picked
    ? `放到地上（${pickedTile.x}, ${pickedTile.y}）`
    : '塞进背包';
  const groupHtml = ordered.map((key) => {
    const list = groups.get(key)!;
    const isClosed = closed.has(key);
    return `<details class="god-item-group" data-item-group="${escapeHtml(key)}"${isClosed ? '' : ' open'}>
      <summary class="god-item-group-head"><b>${escapeHtml(srcLabel(key))}</b><span class="hint">${list.length} 件</span></summary>
      <div class="chip-row god-item-group-body">
        ${list
          .map((d) => {
            if (picked) {
              return `<button class="chip" data-act="god-item" data-item="${escapeHtml(d.id)}" title="${escapeHtml(d.summary)}"${
                canPlace ? '' : ' disabled'
              }>＋${escapeHtml(d.name)}</button>`;
            }
            const x = pickedTile?.x ?? 0;
            const y = pickedTile?.y ?? 0;
            return `<button class="chip" data-act="god-drop-item" data-item="${escapeHtml(d.id)}" data-x="${x}" data-y="${y}" title="${escapeHtml(d.summary)}"${
              canPlace ? '' : ' disabled'
            }>＋${escapeHtml(d.name)}</button>`;
          })
          .join('')}
      </div>
    </details>`;
  }).join('');
  const placeHint = picked
    ? '免费、不算槽位上限'
    : pickedTile
      ? '放到这一格上'
      : '免费、不算槽位上限';
  return `<div class="card">
      <div class="card-title">细则修改</div>
      ${godAbilityBlock(ui)}
      ${godFieldSearchBox('god-item-search', ui.itemQuery ?? '', ui.itemHits ?? 0, '搜物品：名字（持有者 / 掉在地上所在格会在棋盘上框出来）')}
      ${head}
      <div class="god-group">
        <span class="god-label">${placeLabel}<span class="hint">（${placeHint}）</span></span>
        ${groupHtml}
      </div>
    </div>`;
}

