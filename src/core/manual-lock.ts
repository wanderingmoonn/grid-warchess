/**
 * 规则书「涂黑」：按已通关的关卡决定某条内容给不给玩家看（2026-12-19）。
 *
 * ── 设计（用户 2026-12-19 定）────────────────────────────────────
 *
 * 规则书原来把所有东西都印给玩家看，收容物那种"要靠试才知道规则"的关卡就没了题目。
 * 现在每块内容可以挂一条**解锁条件**：条件是"通关某一张或某几张关卡"。
 * 没通关就把那块内容**换成一张黑色方块**——不是灰字、不是问号，也不告诉玩家
 * "通关哪一关才解锁"。
 *
 * 这是**通用机制**：核心只认识一句话——"条件没满足就不显示内容"。
 * 哪只收容物的哪句话要哪一关才能看，不写在核心引擎里，而是写在收容扩展自己的
 * 数据（规则书的解锁表）里；核心只负责按条件挡住。
 *
 * ── 两条规矩 ────────────────────────────────────────────────────
 *
 * 1. **核心引擎不认识"收容物"**：这里只出现 `ManualGate = 关卡 id 数组`。
 * 2. **涂黑是给"翻书"的人看的**：生成规则书时不知道玩家通了哪些关（那是一台
 *    设备上的事），所以每条内容**生成时就带齐**：外面是黑块（`template 原文`
 *    包在里面，普通看页面的玩家看不见、悬停拿不到、打印只出黑块），页面里的
 *    脚本按浏览器里的通关记录把黑块换成原文。它不是防作弊手段——"查看网页源代码"
 *    的人还是能看到原文，这是"静态单文件规则书"这个形态本身决定的取舍。
 *    开发者模式走另一个文件（`manual-dev-pack-<id>.html`），那本不涂黑。
 *
 * ── 数据形状 ────────────────────────────────────────────────────
 *
 * 解锁表（由扩展声明，见 `Expansion.manualUnlocks`）：
 *
 * ```ts
 * {
 *   units: { 'statue': { '移': [...关卡id] } },  // 兵种表：按兵种 + 列标题
 *   terms: { 'ab-statue-gaze': [...] },          // 机制词条：按词条键
 * }
 * ```
 *
 * 空数组 = 永远锁着（先全部涂黑，等后面的关卡写好再填 id）。
 *
 * 2026-12-19 二次改：**补充规则（`manualNotes`）的锁不写在这张表里**，直接写在
 * 每行文案末尾的 `<!-- unlock: 关卡id -->` 标记里（改文案只改一处）——
 * 那段解析在 `build-manual.ts` 的 `takeMark`。这里 `notes` 字段保留兼容但已不使用。
 */

import { EXPANSIONS } from './expansions.ts';
import { abilityById } from './ability-registry.ts';

/** 一条内容的解锁条件：通关其中**全部**关卡后才显示。空数组 = 永远锁着。 */
export type ManualGate = readonly string[];

/**
 * 一块被涂黑的内容。
 *
 * `raw` 是解锁后的原始 HTML 片段（已经过 `rich()` 转义，不含外层标签）。
 * 生成时按**空进度**（什么都没通关）出页面：`raw` 留在 `<template>` 里，外面只露一块黑。
 */
export interface ManualLocked {
  kind: 'locked';
  gate: ManualGate;
  raw: string;
}

/** 一块普通内容（本来就没人要求锁它）。字符串同样按普通内容处理。 */
export type ManualCell = string | ManualLocked;

/** 这个兵种行里有没有需要按列锁的——列解锁表：列标题 → 关卡 id 列表 */
export type ManualUnitGates = Record<string, Record<string, ManualGate>>;

/**
 * 一个扩展声明的规则书解锁表（`Expansion.manualUnlocks`）。
 *
 * 没写 = 这个扩展的规则书跟以前一样全部可见。
 */
export interface ManualUnlocks {
  /**
   * 补充规则（`manualNotes`）的条目锁。
   *
   * 键是**条目的原文**（`manualNotes` 里那一条字符串）：生成器不用给每条规则起 id，
   * 写规则的人也就在规则文字旁边写一行条件，两样东西挨着，改文字时不会忘了改条件。
   */
  notes?: Readonly<Record<string, ManualGate>>;
  /**
   * 兵种表的列锁：兵种 id → 列标题（`名称` / `图标` / `攻` / `特性` …）→ 关卡 id 列表。
   * 没列出的列照常显示。
   */
  units?: ManualUnitGates;
  /**
   * 机制词条（`<dl class="terms">` 里的 dt 键）锁：词条键 → 关卡 id 列表。
   * 词条键就是正文里 `ref()` 用的那个键（`ab-statue-gaze` / `splash` …）。
   */
  terms?: Readonly<Record<string, ManualGate>>;
}

/**
 * 全套解锁表里「词条」这一类的汇总。
 * 词条键就是 `ab-<能力 id>`（见 CONTAINMENT_TERM_GATES 的注释）。
 * 哪个包有锁就并进来——核心只认「键 → 条件」，不认识收容物。
 */
export function allManualTermGates(): Readonly<Record<string, ManualGate>> {
  const out: Record<string, ManualGate> = {};
  for (const e of EXPANSIONS) {
    /* 2026-12-24 R4 / D 步：子条目（`subRules`，世界规则型收容物）也可能带
     * `manualUnlocks`（如它带来的兵种/词条要涂黑）——包这一层之后跟进它的每条子条目。 */
    for (const r of [e, ...(e.subRules ?? [])]) {
      const t = r.manualUnlocks?.terms;
      if (t) Object.assign(out, t);
    }
  }
  return out;
}

/** 兵种 id → 列的解锁表（汇总，规则书用自己册子的那份，百科用这份）。 */
export function allManualUnitGates(): Readonly<Record<string, Readonly<Record<string, ManualGate>>>> {
  const out: Record<string, Readonly<Record<string, ManualGate>>> = {};
  for (const e of EXPANSIONS) {
    for (const r of [e, ...(e.subRules ?? [])]) {
      const u = r.manualUnlocks?.units;
      if (u) Object.assign(out, u);
    }
  }
  return out;
}

/** 黑块占位的 HTML（页面里按空进度出）。文字只用作屏幕阅读器的说明，不泄密。 */
export const MANUAL_BLACK_BLOCK = '<span class="m-black" aria-label="未解锁"></span>';

/**
 * 条件满不满足：`cleared` 里要**同时**有 `gate` 里的每一张关卡。
 * 空条件 = 永远不满足（永远锁着）。
 */
export function manualGateOpen(gate: ManualGate | undefined, cleared: ReadonlySet<string>): boolean {
  if (!gate || gate.length === 0) return false;
  return gate.every((id) => cleared.has(id));
}

/**
 * 一条 `manualNotes` 末尾的 `<!-- unlock: 关卡 -->` 标记 → `{ text, gate }`。
 *
 * 规则书生成器（`build-manual.ts`）和 UI 侧（`subRuleManualLocked`）共用这一份，
 * 免得两边各写一套解析、日后标记语法一改就对不上。
 * 空标记（`<!-- unlock: -->`）= 永远锁着（`gate = []`）；没有标记 = 不锁（`gate = undefined`）。
 */
export function takeUnlockMark(raw: string): { text: string; gate: ManualGate | undefined } {
  const m = /<!--\s*unlock\s*:([^>]*)-->/.exec(raw);
  if (!m) return { text: raw, gate: undefined };
  const ids = (m[1] ?? '')
    .split('|')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
  return { text: raw.replace(m[0], '').replace(/\s+$/, ''), gate: ids };
}

/**
 * 某条子条目现在是不是**锁着**的（开局面板里那串子勾选框用；2026-12-30 用户：
 * 「世界规则类也是明牌的…要和规则书一起变成黑色方块」）。
 *
 * 判据 = 这条子条目在自己的 `manualNotes` 里**写了**解锁标记、而且还没满足条件。
 * 没写标记（`tactics` 的 12 条等）→ 永远不锁，照常显示。
 * 标记语法和规则书生成器同源（`build-manual.ts` 的 `takeMark`）：
 *   `## 半衰期 <!-- unlock: level:containment-05a-halving -->`
 */
export function subRuleManualLocked(
  r: { id: string; manualNotes?: readonly string[] },
  cleared: ReadonlySet<string>,
): boolean {
  const gates = (r.manualNotes ?? [])
    .map((n) => takeUnlockMark(n).gate)
    .filter((g): g is ManualGate => g !== undefined);
  if (gates.length === 0) return false;
  if (cleared.has('*')) return false;
  return !gates.some((g) => manualGateOpen(g, cleared));
}

/**
 * 规则书「物品表」里的一行（一个物品 id）现在是不是**锁着**的（2026-12-31 用户：
 * 「物品表……也没有'锁住'」）。
 *
 * 判据 = 这个物品所属的扩展（`owner`）的 `manualNotes` 里有**提到这个物品名**的小节
 * （`## 现实稳定锚` 也管「单兵现实稳定锚」这种子物品），而且这一节的解锁标记没通关
 * → 这一行整行涂黑（名字/槽位/生效/说明全黑）。
 * 没被任何带标记小节提到、或提到的是永远显示的小节（核心 34 件装备、死心等）→ 不锁。
 * `cleared` 是已通关的关卡 id 集合（空集 = 一关没通；含 `'*'` 视为全开）。
 */
export function itemManualGate(
  item: { id: string; name: string; owner?: string },
  cleared: ReadonlySet<string>,
): ManualGate | undefined {
  const owner = EXPANSIONS.find((e) => e.id === item.owner);
  /* 一条 manualNotes 行 → 它属于哪一节（`## 标题` 开新节，其余行跟着最近的小节标题） */
  const notes = owner?.manualNotes ?? [];
  let sectionGate: ManualGate | undefined;
  const hit: ManualGate[] = [];
  for (const raw of notes) {
    const { text, gate } = takeUnlockMark(raw);
    const t = text.trim();
    if (/^##\s+/.test(t)) {
      sectionGate = gate;
      const title = t.replace(/^##\s+/, '');
      if (gate !== undefined && (item.name === title || item.name.includes(title) || title.includes(item.name))) {
        hit.push(gate);
      }
    } else if (sectionGate !== undefined && t.includes(item.name)) {
      hit.push(sectionGate);
    }
  }
  if (hit.length === 0) return undefined;
  if (cleared.has('*')) return undefined;
  return hit.some((g) => manualGateOpen(g, cleared)) ? undefined : hit[0];
}

/**
 * 一个机制词条（词条键 = `ab-<能力 id>` 或通用词条键）现在是不是**锁着**的
 * （2026-12-30 用户：「统一做成规则书和游戏 UI 同时显示或者不显示」）。
 *
 * 游戏里所有会露出词条名/正文的地方——地形卡的能力芯片、能力 hovertip、百科——
 * 都用这一个判断：解锁了就照常显示；没解锁就**什么都不露**（不显示名字、不给悬停）。
 * `cleared` 是已通关的**关卡 id**集合（空集 = 一关没通）。
 */
export function manualTermLocked(termKey: string, cleared: ReadonlySet<string>): boolean {
  const gate = allManualTermGates()[termKey];
  return !!gate && !manualGateOpen(gate, cleared);
}

/** 页面里切换锁的脚本要用的版本号（改脚本时 +1，旧页面缓存不会读到新结构） */
export const MANUAL_GATE_SCRIPT_VERSION = 1;

/* ────────────────────────────────────────────────────────────────
 * 规则书内容视图（2026-12-31 用户：「让百科直接读取规则书内容，而不是自己独立实现，
 * 从而让规则书的解锁状态能控制百科的解锁状态」）。
 *
 * 百科（`src/ui/encyclopedia.ts`）不再自己维护第二套解锁/涂黑逻辑：
 * 下面这几个函数是**规则书生成器和百科共用的唯一一套「门 + 文案」判据**：
 *   · 门：`allManualTermGates` / `allManualUnitGates` / `subRuleManualLocked` /
 *     `itemManualGate` 这些表（百科只调用，不重新定义）；
 *   · 文案：兵种的「特性」列（`manualUnitTraitText`）取规则书兵种表兵种
 *     `traitsOf` 的同一份（能查到的能力：名 + 说明；说明来自 `AbilityDef.summary`，
 *     规则书与百科同源）；词条卡的正文也是 `AbilityDef.summary`（`manualAbilityText`）。
 *
 * 关键规矩（2026-12-31）：
 *   · 有门的内容在没通关前**一个字都不露**（名称、图标、数值、特性说明、补充规则）——
 *     不是"露名字只黑说明"；
 *   · 兵种/词条/地形/物品的锁**全部从 `Expansion.manualUnlocks` 和 `manualNotes` 推**，
 *     百科不再有自己硬编码的名单（旧 `encyclopedia.ts` 里写死的「雕像/蜡像」列表已删）。
 * ─────────────────────────────────────────────────────────────── */

/**
 * 兵种在规则书兵种表里「特性」那一列会公示的文字（百科单位卡也显示这一份）。
 *
 * 取自能力定义：`name` + `summary`（`valueLabel` 是单位身上的现算数字，百科没有单位
 * 实例，不拼它）。规则书兵种表的「特性」列是 能力名 链接（悬停出 summary）——
 * 百科把「名字 + 说明」排成列表，两者数据和锁门是同一份。
 */
export function manualAbilityText(id: string): { id: string; name: string; summary: string } | undefined {
  const a = abilityById(id);
  if (!a) return undefined;
  return { id: a.id, name: a.name, summary: a.summary || '' };
}

/**
 * 兵种在规则书兵种表里有没有「任何一列」被锁（名称/图标/数值/特性任一）。
 * 用于百科列表卡：只要整行有锁，名字/图标/数值/特性说明都按「未解锁」处理——
 * 和规则书兵种表那一行（每格自己带锁）是同一个事实：锁着就不该露。
 */
export function manualUnitLocked(defId: string, cleared: ReadonlySet<string>): boolean {
  if (cleared.has('*')) return false;
  const gates = allManualUnitGates()[defId];
  if (gates && Object.values(gates).some((g) => !manualGateOpen(g, cleared))) return true;
  return false;
}

/**
 * 兵种这一列在某组已通关记录下是否锁着（列标题：名称/图标/攻/甲/血/移/射/视/特性）。
 * 没有列锁 = 不锁。
 */
export function manualUnitColLocked(defId: string, col: string, cleared: ReadonlySet<string>): boolean {
  if (cleared.has('*')) return false;
  const gate = allManualUnitGates()[defId]?.[col];
  return !!gate && !manualGateOpen(gate, cleared);
}

/**
 * 兵种「特性」那列显示的完整文字（百科单位卡用）。
 * 每个能力一项：`manualAbilityText` 的 name + summary；能力被词条锁着时 **整项黑着**
 * （和规则书兵种表里「特性」那一格里单项锁是同一把尺子）。
 */
export function manualUnitTraitLines(def: { abilities?: readonly string[] }, cleared: ReadonlySet<string>): Array<{ id: string; name: string; summary: string; locked: boolean }> {
  const out: Array<{ id: string; name: string; summary: string; locked: boolean }> = [];
  for (const id of def.abilities ?? []) {
    const t = manualAbilityText(id);
    if (!t) continue;
    const termKey = `ab-${id}`;
    const g = allManualTermGates()[termKey];
    const locked = !!g && !manualGateOpen(g, cleared);
    out.push({ ...t, locked });
  }
  return out;
}

/**
 * 规则书「地形说明」的可读文字（百科地形页用）。`abilityIds` = 地形挂的能力。
 *
 * 规则书地形说明是从 `TerrainDef.info.note` 出发、按地形能力列表逐条展开的；
 * 这里给百科同一份一句话说明。**是否锁**沿用百科原来的口径：地形上挂的
 * 非异常场能力还有锁着的 → 整句说明锁着（异常场永远锁不算，别把整张卡拖死）。
 */
export function manualTerrainNoteLocked(abilityIds: readonly string[], cleared: ReadonlySet<string>): boolean {
  if (cleared.has('*')) return false;
  for (const ab of abilityIds) {
    if (ab.endsWith('-anomaly-field')) continue;
    const g = allManualTermGates()[`ab-${ab}`];
    if (g && !manualGateOpen(g, cleared)) return true;
  }
  return false;
}

/**
 * 一个物品在规则书物品表里是否整行锁住——同一张 `itemManualGate` 表（规则书与
 * 百科物品/装备列表共用）。物品不带 `owner` 时从 `EXPANSIONS` 里按 `owner` 字段找。
 */
export function manualItemLocked(item: { id: string; name: string; owner?: string }, cleared: ReadonlySet<string>): boolean {
  if (cleared.has('*')) return false;
  return !!itemManualGate(item, cleared);
}
