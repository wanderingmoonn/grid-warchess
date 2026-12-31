/**
 * 关卡主线「路线图」：章和节点的数据结构（2026-12-05）。
 *
 * ── 它解决什么 ───────────────────────────────────────────────────
 *
 * 在这之前，玩家能进关的路有三条互不认：首页的教程弹窗（四关随便点）、
 * 「关卡」页（空的）、「编辑器」页（五张示例关）。**没有任何"打通了没有"的记录**，
 * 所以既没法安排难度顺序，也没法告诉玩家"下一关是什么"。
 *
 * 这个文件只干一件事：**把"哪一关之后打哪一关"写成数据**。
 *
 * ── 三层结构 ─────────────────────────────────────────────────────
 *
 *   章（Chapter）     "新手教学" / "黑暗动乱"
 *     └─ 节点（Node）  "攻下第一座城"
 *          └─ levelId  指向 `level.ts` 里的一张 `LevelDef`
 *
 * **节点不重复描述关卡。** 它只有一个 `levelId` 指过去；地图、兵力、事件、
 * 胜负条件仍然写在关卡里。所以以后调数值、调地图，不用动这个文件。
 *
 * ── 这个文件不读进度、不碰界面 ─────────────────────────────────
 *
 * 这里全是纯数据 + 纯函数（算"这一章长什么样""这个节点能不能点"）。
 * 进度存在 `storage/chapter-progress.ts`，界面在 `ui/setup-panel.ts`。
 * 分开的好处：这个文件在 node 里能直接测，不需要 localStorage、不需要 DOM。
 */

import type { PlayerId } from './types.ts';

/**
 * 章的性质。**只影响界面上那句说明，不影响逻辑**。
 *
 *   tutorial   新手教学。首页「新手教程」那个按钮跳到这里
 *   story      主线
 *   expansion  扩展包主题章。要开对应的扩展包才出现（见 `needsExpansion`）
 */
export type ChapterKind = 'tutorial' | 'story' | 'expansion';

/** 路线图上一个圆点画在第几列、第几行 */
export interface NodeSpot {
  /** 第几列，从 0 开始。同一列的几个节点竖着排 */
  col: number;
  /** 第几行，从 0 开始。0 是主线那一行，分叉时往下错开 */
  row: number;
}

/** 一个节点 = 一关 + 它和别关的关系 */
export interface ChapterNode {
  /**
   * 节点编号，**全局唯一**（跨章也算）。
   *
   * 为什么全局唯一：进度是按这个 id 存的，两章各有一个 `n1` 会互相顶掉，
   * 而且不报错——表现是"打通了另一章的关"。
   */
  id: string;
  /**
   * 打哪张关卡（`LevelDef.id`）。
   *
   * **2026-12-30：分叉先占位**——还没做出来的岔路（如 C-5b 破晓之时）先摆一个节点占住路线图，
   * 不写 `levelId`（或写空串 `''`；类型仍是 `string`，脚本测试里到处按 string 用）。
   * `levelId === ''` = 占位节点（不能点，显示「还没做」）。
   */
  levelId: string;
  /** 卡片上的名字。不写＝取关卡的 `name` */
  title?: string;
  /**
   * 路线图上显示的**编号**，比如 `1-1`、`2-2a`（2026-12-06）。
   *
   * ── 为什么要有 ────────────────────────────────────────────────
   *
   * 用户："现在玩家不知道哪个是第一章，哪个是第二章，我的想法是加上编号。"
   *
   * 光有关卡名（「渡口」「别硬拼」「来路不明的人」）看不出先后和章属，
   * 打完一关也不知道自己走到哪了。编号是玩家认路的锚点。
   *
   * ── 格式 ──────────────────────────────────────────────────────
   *
   * `章-关`，岔路在小节号后面再挂 a / b（`2-2a` / `2-2b`）。
   * **写在数据里，不由代码算**：编号要跟着故事走，不跟着数组下标走——
   * 以后在中间插一关，手工改编号比让代码重排安全（重排会让玩家
   * 记忆里的"我是 2-3"突然变成"2-4"）。
   *
   * 不写＝这一格不显示编号（未完成的章、扩展章的节点可以不给）。
   */
  num?: string;
  /**
   * 打赢之后点亮哪些节点。**列表，所以能分叉**。
   *
   * 一个节点可以是多条路的上游（见 `full-tide` 那种"两条都要打完"的汇合）。
   * 不写＝没有下游（这一章到此为止）。
   */
  next?: string[];
/**
 * 进来之前必须先通关哪些节点。**不写＝取"上一个节点"的 `next`**。
 *
 * 只有两种情况要手写：
 *   · 汇合：这一关要前面两条路都打完才开；
 *   · 一章的第一个节点：不写，永远能点。
 *
 * 这里写的是"**与**"：列表里每一个都要打过。要"打其中一个就行"，用 `requiresAny`。
 */
requires?: string[];
/**
 * 打过其中**任意一个**就能进来（"或"）。2026-12-06 加，给主线的岔路用。
 *
 * 和 `requires` 同时写，两个条件是"与"的关系：
 * "必须打过第 3 关，并且打过第 4 关或第 5 关"＝
 * `requires: ['n3'], requiresAny: ['n4','n5']`。
 *
 * 为什么是平铺的两个字段、而不是 `{ any, all }` 那种对象：
 * 关卡数据是手写的表，改一行就能看懂关系；套成对象要多看一眼才明白谁管谁。
 */
requiresAny?: string[];
  /**
   * 画在路线图上的位置。**手填，不自动排版**。
   *
   * 为什么手填：一章关数不固定，自动排版一多就画出交叉线。
   * 不写＝接在上一个节点右边（`col + 1`，`row` 相同）。
   */
  at?: NodeSpot;
}

/** 一章 = 路线图上的一块 */
export interface Chapter {
  /** 章编号，全局唯一 */
  id: string;
  /** 章名 */
  title: string;
  /** 一句话说这章讲什么 */
  brief?: string;
  kind: ChapterKind;
  /**
   * 要开哪个扩展包才显示这一章（扩展包的 `id`）。
   *
   * 不开这个包，那些兵根本不存在，关卡打不了。所以整章都不显示，
   * 而不是显示出来点不动——后者会让玩家以为是 bug。
   */
  needsExpansion?: string;
  /** 章在关卡页里排第几，小的在前 */
  order: number;
  nodes: ChapterNode[];
  /**
   * 这一章还没内容（2026-12-05 用户：主线先摆出来、点进去空着）。
   *
   * 界面上仍然画这一章的标题，点进去是一句"还没写完"。
   * 不写＝有内容。
   */
  empty?: boolean;
}

/**
 * 一个节点当前的可见状态。
 *
 *   done       已经赢了
 *   open       现在能点
 *   locked     还差前置关卡
 */
export type NodeState = 'done' | 'open' | 'locked';

/**
 * 一个节点"要赢哪些关才能点"。
 *
 * **不写 `requires` 时**，取章里上一个节点的 `next`；没有上一个（第一个节点），
 * 就是空数组＝永远能点。
 *
 * 为什么要这个函数而不是就地写 `node.requires ?? ...`：这段逻辑在
 * "画界面"和"判定能不能点"两处都要用，两处各写一份迟早不一致。
 */
export function requiredNodes(chapter: Chapter, node: ChapterNode): string[] {
  if (node.requires) return node.requires;
  const i = chapter.nodes.indexOf(node);
  // 第一个节点：没有前置，永远能点
  if (i <= 0) return [];
  const prev = chapter.nodes[i - 1]!;
  /*
   * 上一个节点不写 `next` 时，当作"它的下游就是紧跟着的这个"——
   * 也就是"要打通上一个节点"。
   *
   * **这里写的是上一个节点的 id，不是当前节点的 id。** 第一版写成了
   * `[node.id]`，"自己当中自己的前置"，结果是每个节点都得先通关自己才能开，
   * 整条链永远锁死。`chapter.test.ts` 第一条状态用例就抓住了它。
   */
  return prev.next ?? [prev.id];
}

/**
 * 这个节点现在是什么状态。
 *
 * @param cleared 已经通关的节点 id 集合
 */
export function nodeState(chapter: Chapter, node: ChapterNode, cleared: ReadonlySet<string>): NodeState {
  /* 占位节点（还没做的岔路，`levelId` 是空串）：永远不能点 */
  if (!node.levelId) return 'locked';
  if (cleared.has(node.id)) return 'done';
  const need = requiredNodes(chapter, node);
  // "与"：每一个都要打过
  if (!need.every((id) => cleared.has(id))) return 'locked';
  /*
   * "或"：`requiresAny` 是另一组条件，打过一个就成立；没写这一组就不算障碍。
   * 和上面那组是"与"的关系——两组都成立才能点。
   */
  const anyOf = node.requiresAny ?? [];
  if (anyOf.length > 0 && !anyOf.some((id) => cleared.has(id))) return 'locked';
  return 'open';
}

/**
 * 这个节点还差哪几关才能点（给界面写"先通关 xx"用）。
 *
 * 已经能点或已经通了时返回空数组。
 *
 * **这是"与"那一组里还缺的。** 光看它不够：一个节点可能"与"都满足、
 * 但"或"那组一个都没打（`requiresAny`）——那种情况下这里会返回空数组。
 * 所以界面要判断**能不能点**时一律问 `nodeState`；这个函数只负责
 * 在"还差谁"的时候把名字凑出来。`missingAnyNodes` 同理。
 */
export function missingNodes(chapter: Chapter, node: ChapterNode, cleared: ReadonlySet<string>): string[] {
  return requiredNodes(chapter, node).filter((id) => !cleared.has(id));
}

/**
 * "或"那一组里还缺的（`requiresAny` 一个都没打时，把这些名字列出来让玩家挑）。
 *
 * 打过一个就返回空数组——**不需要全打**，所以只报"一个都没打"这一种情况。
 */
export function missingAnyNodes(node: ChapterNode, cleared: ReadonlySet<string>): string[] {
  const anyOf = node.requiresAny ?? [];
  if (anyOf.length === 0) return [];
  if (anyOf.some((id) => cleared.has(id))) return [];
  return [...anyOf];
}

/**
 * 节点在路线图上的坐标。
 *
 * 不写 `at` 时接在上一个节点右边；第一个节点默认 (0, 0)。
 * 只算"没写 `at` 时该在哪"，真正画线的排版交给界面。
 */
export function spotOf(chapter: Chapter, node: ChapterNode): NodeSpot {
  if (node.at) return node.at;
  const i = chapter.nodes.indexOf(node);
  const prev = i > 0 ? chapter.nodes[i - 1]! : null;
  const prevSpot = prev ? spotOf(chapter, prev) : { col: -1, row: 0 };
  return { col: prevSpot.col + 1, row: prevSpot.row };
}

/**
 * 这一局打的是**哪个节点**（2026-12-05 步 4）。
 *
 * 打完之后要记进度，得先知道"赢的这一关在路线图上是哪个节点"。
 * 关卡文件里只有关卡 id，节点才知道自己叫 `tut-1`。
 *
 * 返回 `null` 表示这一局不是从路线图进来的（自由对局、示例关、玩家的自制关），
 * 那种局**不记进度**——路线图上没有它。
 *
 * 一张关卡只许出现在一个章的一个节点里（`lintChapters` 有检查），
 * 所以这里返回单个结果而不是数组。
 */
export function nodeOfLevel(
  chapters: readonly Chapter[],
  levelId: string | null | undefined,
): { chapter: Chapter; node: ChapterNode } | null {
  if (!levelId) return null;
  for (const chapter of chapters) {
    for (const node of chapter.nodes) {
      if (node.levelId === levelId) return { chapter, node };
    }
  }
  return null;
}

/**
 * 已经通关的关卡 id 集合（2026-12-19）。
 *
 * 进度里存的是**节点 id**；有些东西（规则书的解锁条件）按**关卡 id** 说话——
 * 关卡 id 稳定，节点 id 是路线图上的位置。这里做一次换算，把两边对上。
 * 只认 `cleared: true` 的记录，和路线图判"已通关"是同一把尺子。
 */
export function clearedLevelIds(
  chapters: readonly Chapter[],
  cleared: ReadonlySet<string>,
): Set<string> {
  const out = new Set<string>();
  for (const chapter of chapters) {
    for (const node of chapter.nodes) {
      if (cleared.has(node.id) && node.levelId) out.add(node.levelId);
    }
  }
  return out;
}

/**
 * 把章的节点按"能不能点"分一下，顺便算出这一章第一个能打的节点。
 *
 * 界面和"从首页跳进来落在哪"两处都要用它，所以放在这里。
 */
export interface ChapterView {
  chapter: Chapter;
  nodes: Array<{
    node: ChapterNode;
    state: NodeState;
    /** "与"那组还缺的 */
    missing: string[];
    /** "或"那组还缺的（一个都没打时才非空；打过一个就空） */
    missingAny: string[];
    spot: NodeSpot;
  }>;
  /** 现在应该引导玩家去打的那个节点（第一个能点的）；全通了返回 null */
  next: ChapterNode | null;
  /** 一共几关、通了几关 */
  total: number;
  done: number;
}

export function viewChapter(chapter: Chapter, cleared: ReadonlySet<string>): ChapterView {
  let next: ChapterNode | null = null;
  let done = 0;
  const nodes = chapter.nodes.map((node) => {
    const state = nodeState(chapter, node, cleared);
    if (state === 'done') done += 1;
    // "第一个能点的"＝按数组顺序找第一个 open。**不用 `next` 字段**：
    // 分叉之后哪条都不算"唯一的下一个"，按顺序取第一个是最不容易冤枉玩家的做法。
    if (state === 'open' && !next) next = node;
    return {
      node,
      state,
      missing: missingNodes(chapter, node, cleared),
      missingAny: missingAnyNodes(node, cleared),
      spot: spotOf(chapter, node),
    };
  });
  return { chapter, nodes, next, total: chapter.nodes.length, done };
}

/** 界面要用的"还差哪几关"的人话名字 */
export function titleOfNode(chapter: Chapter, id: string, titles: ReadonlyMap<string, string>): string {
  const node = chapter.nodes.find((n) => n.id === id);
  if (!node) return id;
  return node.title ?? (node.levelId ? titles.get(node.levelId) ?? node.levelId : node.id);
}

/**
 * 检查一份章数据有没有明显写错的地方。**只在开发时用**，不拦玩家。
 *
 * 查的是那种"写错了不报错、只是界面上看起来怪"的问题：
 *   · 节点 id 重复（进度会互相顶掉）
 *   · `next` / `requires` 指到不存在的节点（那个节点永远亮不起来）
 *   · 位置撞车（两个节点画在同一格）
 *
 * 返回空数组＝没查出问题。**不是"绝对正确"**，只是能把最常见的手滑抓出来。
 */
export function lintChapters(chapters: readonly Chapter[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const usedLevels = new Map<string, string>();

  for (const ch of chapters) {
    const ids = new Set(ch.nodes.map((n) => n.id));
    if (ids.size !== ch.nodes.length) {
      const dup = ch.nodes.map((n) => n.id).filter((id, i, all) => all.indexOf(id) !== i);
      out.push(`章「${ch.title}」节点 id 重复：${[...new Set(dup)].join('、')}`);
    }
    const spots = new Set<string>();
    /*
     * 谁显式写了 `requires`。用来查"分叉的岔路忘了写 requires"——
     * 那种情况下它会退回"上一个节点"，于是两条岔路被串成一条链：
     * 上一条没通，下一条就锁着，玩家以为分叉没了。
     *
     * 这是这一层最容易踩的一处（写数据时极少有人想到"我这条要手写"），
     * 所以对**分叉点之后的每一条岔路**都查一遍：分叉点自己（第一条）不用写，
     * 后面跟的那些只要不在 `requires` 里点名，就是漏了。
     */
    const explicit = new Set(ch.nodes.filter((n) => n.requires || n.requiresAny).map((n) => n.id));
    for (const branch of ch.nodes) {
      const downstream = branch.next;
      if (!downstream || downstream.length < 2) continue;
      for (const id of downstream) {
        const node = ch.nodes.find((n) => n.id === id);
        if (!node || explicit.has(id)) continue;
        out.push(
          `节点「${id}」是分叉点「${branch.id}」的第 2 条及以后的岔路，却没写 requires，` +
            `会被当成"必须打完它前面那个节点"。请手写 requires（通常是分叉点的前置）`,
        );
      }
    }
    for (const node of ch.nodes) {
      // 全局唯一：跨章也不许重名
      if (seen.has(node.id)) out.push(`节点 id「${node.id}」在不止一章里出现`);
      seen.add(node.id);
      /*
       * 同一张关卡不许出现在两个节点里（2026-12-05 用户定）。
       * 界面上会出现两个"已通关"标记，而且进度按节点 id 存、不按关卡存，
       * 打完一个另一个还是没亮——看起来像 bug。
       */
      if (node.levelId) {
        const owner = usedLevels.get(node.levelId);
        if (owner) out.push(`关卡「${node.levelId}」同时是节点「${owner}」和「${node.id}」，一章一关一节点`);
        else usedLevels.set(node.levelId, node.id);
      }

      for (const id of [...(node.next ?? []), ...(node.requires ?? []), ...(node.requiresAny ?? [])]) {
        if (!ids.has(id)) out.push(`节点「${node.id}」指向了本章不存在的节点「${id}」`);
      }
      /*
       * `requiresAny` 写成空数组。
       *
       * 空组在判定里等于"没有这一组"（`anyOf.length > 0` 才查），
       * 所以不会出错——但写的人多半是想写点什么、结果漏了，或者
       * 本意是"永远能点"却没意识到 `requires: []` 表达的是同一件事。
       * 让他把这行删掉，比留一行看不懂的空数组好。
       */
      if (node.requiresAny && node.requiresAny.length === 0) {
        out.push(`节点「${node.id}」写了空的 requiresAny——要"永远能点"就把这一行删掉`);
      }
      /*
       * 同一个 id 同时出现在 `requires` 和 `requiresAny` 里。
       * 逻辑上不矛盾（"与"那组要求它、"或"那组也允许它），但一定是写错了：
       * 玩家的表现是"这一关锁着，提示说差它，可它已经通了"。
       */
      for (const id of node.requiresAny ?? []) {
        if ((node.requires ?? []).includes(id)) {
          out.push(`节点「${node.id}」的 requires 和 requiresAny 里都有「${id}」，写重了`);
        }
      }
      const spot = spotOf(ch, node);
      const key = `${spot.col},${spot.row}`;
      if (spots.has(key)) out.push(`节点「${node.id}」和别的节点画在同一格（第 ${spot.col} 列第 ${spot.row} 行）`);
      spots.add(key);
    }
  }
  return out;
}

/** 只为界面留个类型出口：一张卡片上要印的"当时成绩" */
export interface NodeScore {
  turns?: number;
  myLosses?: number;
  /** 这一局是谁赢的。只在 `cleared` 为 true 时才有意义 */
  winner?: PlayerId;
}
