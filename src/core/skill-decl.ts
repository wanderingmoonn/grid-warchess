/**
 * 技能声明：**一条技能只在一个地方登记。**
 *
 * ══════════════════════════════════════════════════════════════════════
 *  为什么要有这一层（2026-12-04）
 * ══════════════════════════════════════════════════════════════════════
 *
 * 以前一条技能要登记 4~5 处，散在五张表里：
 *
 * | 表 | 干什么 | key 是 |
 * |---|---|---|
 * | 效果表 | 真正结算 | 效果名 |
 * | `SKILL_AI_HINTS` | AI 觉得值多少分 | 效果名 |
 * | `SKILL_PREVIEWERS` | 瞄准时高亮哪几格 | **技能 id** |
 * | `SKILL_TARGET_CELLS` | 哪些格子能点 | 效果名 |
 * | `SKILL_READY_CHECKS` | 什么算"就绪" | **技能 id** |
 *
 * 五张表、**两个不同的键**。漏登记一处不报错，只是"点了没反应"、
 * "不画范围"、"AI 整局不放"——三种都是玩家能看见、开发者查不出的事。
 *
 * 现在收成一份 `SkillDecl`，**一律用技能 id 认**。效果名降级成 `impl`：
 * 它是"用哪段代码"，不是身份。这样修真包里"一条法术借用别人的结算"
 * （`rewrite.ts` 的 `po-sui-xu-kong` 借 `bolt`）就有了说得清的写法。
 *
 * ══════════════════════════════════════════════════════════════════════
 *  怎么加一条技能
 * ══════════════════════════════════════════════════════════════════════
 *
 * ```ts
 * registerSkill({
 *   id: 'holy-banner',        // 身份，存档里认这个
 *   impl: 'holy-banner',      // 用哪段结算（多数时候和 id 一样）
 *   preview: (c) => [...],    // 可选：瞄准高亮
 *   ai: (c) => score,         // 可选：AI 觉得值多少
 *   targets: (c) => [...],    // 可选：能点哪些格
 *   ready: (s, u) => true,    // 可选：什么算就绪
 * });
 * ```
 *
 * **只有 `id` 是必须的。** 其余缺了会退化成"没有这一项"，
 * 而不是"点了没反应"——因为结算没登记时 `castSkill` 会明确报
 * "这个技能还没有实现"。
 *
 * ══════════════════════════════════════════════════════════════════════
 *  和旧五张表的关系（过渡期）
 * ══════════════════════════════════════════════════════════════════════
 *
 * `registerSkillEffect` 等五个老函数**还在**，但它们的实现改成"往这里写一条声明"。
 * 好处是几十个已经写好的包**一行都不用动**就能先跑起来，
 * 然后一批一批把调用点换成 `registerSkill`。
 *
 * 查的时候一律走 `skillDeclOf(id)` / 从 id 反查 `impl`：
 * 以前"按效果名直接查表"的写法，现在都走这里的 `implOf` / `effectHandlerOf`。
 */
import type { AbilityApi } from './ability-hooks.ts';
import type { BoardId, GameState, Unit, UnitTypeDef, SkillDef } from './types.ts';
import type { SkillCtx, SkillAiCtx, SkillAiHintResult, SkillPreviewCtx, SkillTargetCells } from './skill-hooks.ts';

/**
 * 一条技能的全部登记项。**只有 `id` 必填。**
 *
 * 每一项都可能缺，缺了自己那一项就退化成"没有"：
 *   · 没有结算代码 → 放不出来（`castSkill` 会明说"还没实现"）
 *   · 没有 `ai` → 只有 v1/v3 主内核不放它（黑暗动乱的 `unitAi` 走别的路）
 *   · 没有 `preview` → 瞄准时不画范围
 *   · 没有 `targets` → 界面不知道该点亮哪些格
 *   · 没有 `ready` → 冷却到了就算就绪
 */
export interface SkillDecl {
  /** **身份**：存档、按钮、回放、联机都认这个。定了就别改。 */
  id: string;
  /**
   * **用哪段结算代码**（就是原来自建效果表的那个键）。不写等于 `id`。
   *
   * 只有"一条法术借用别人的结算"才需要显式写——比如修真包的「破碎虚空」
   * 用直伤族的结算，就写 `impl: 'bolt'`。
   *
   * 叫什么不好：早期草图里它叫 `effect`，和"结算函数本身"撞了名，
   * 于是 `effect: (c) => …` 和 `effect: 'bolt'` 变成两个意思。
   * 现在固定叫 `impl`（implementation），函数用 `run`。
   */
  impl?: string;
  /**
   * 结算函数本身。
   *
   * 放在声明里，是为了让"这条技能干什么"和"它什么时候算就绪"写在**同一处**；
   * 但真正被调用的仍是 `impl` 那段代码（`run` 登记到那段代码下面）。
   */
  run?: SkillEffectHandler;
  /** AI 判断"这条技能现在值多少分"。没有 = 主内核不放它。 */
  ai?: SkillAiHint;
  /** 瞄准时高亮哪几格（返回格子下标）。 */
  preview?: SkillPreviewer;
  /** 选点类技能能点哪些格（返回坐标）。 */
  targets?: SkillTargetCells;
  /** 什么算"就绪"（灵力够不够、有没有充能…）。返回字符串 = 不就绪的理由。 */
  ready?: SkillReadyCheck;
}

/** 效果名 → 结算函数。**这是唯一的效果表**（旧的那张 2026-12-04 已删）。 */
export type SkillEffectHandler = (c: SkillCtx) => void;

/** 技能 id → 这条技能的全部登记项。**这是唯一的真相表。** */
const DECLS = new Map<string, SkillDecl>();

/** 效果名 → 结算函数。一条效果可以被多条技能共用（修真"族"就是这么来的）。 */
const EFFECTS = new Map<string, SkillEffectHandler>();

/** 技能 id → 显式声明的 `impl`。**没写 impl 的技能这里就没有键**，查的时候回退到 effect / id。 */
const IMPL_OF = new Map<string, string>();

/** 登记时撞了 id / 撞了效果名。两条都抛错，绝不静默覆盖。 */
export function registerSkill(decl: SkillDecl): void {
  if (!decl.id) throw new Error('技能声明缺 id');
  if (DECLS.has(decl.id)) throw new Error(`技能「${decl.id}」已经登记过了`);
  DECLS.set(decl.id, decl);
  /*
   * **只在真的写了 `impl` 时才记下来。**
   *
   * 不写就什么都不记——查的时候会回退到"技能定义自己的 `effect`"，
   * 修真那 90 条法术正是靠这条（它们的 `effect` 在数据行里）。
   * 如果这里"默认填成 id"，第二级回退就永远走不到，
   * 表现是所有法术都报"未实现的技能效果：bolt"。
   */
  if (decl.impl) IMPL_OF.set(decl.id, decl.impl);
  /*
   * 声明里带了结算函数，就顺手登记到"效果名 → 函数"那张表上。
   *
   * 为什么 check 一遍：修真包"一族共用一段结算"，10 条声明会带 10 个 `run`，
   * 但它们应该指向**同一段代码**。真出了两个不同的函数却抢同一个效果名，
   * 说明有人写错了——那是必须抛错的事（和"同一把技能两个脑子"同一条纪律）。
   */
  if (decl.run) putEffect(decl.impl ?? decl.id, decl.run, decl.id);
}

/**
 * 把结算函数登记到"效果名 → 函数"那张表。
 *
 * 两个入口共用（`registerSkill` 里带 `run` 的、和 `addSkillPart(id, 'run', …)`），
 * 判断只写一遍：同一效果名不许被两个不同的函数抢。
 */
function putEffect(impl: string, handler: SkillEffectHandler, skillId: string): void {
  const prev = EFFECTS.get(impl);
  if (prev && prev !== handler) {
    throw new Error(
      `效果「${impl}」已经由别的函数登记过了（技能「${skillId}」想再用它）。` +
        '一族共用结算时，应当只在族骨架里登记一次 run，这里就不要再带 run。',
    );
  }
  if (!prev) EFFECTS.set(impl, handler);
}

/**
 * 只登记"结算实现"（原来的 `registerSkillEffect`）。
 *
 * 效果名和技能 id **不一定是同一条**：修真包里一族法术共用一段结算，
 * 这时候调用方通常已经用 `registerSkill` 登记过 id 了，
 * 所以这里只管"效果名 → 函数"那一半。
 */
export function registerEffect(effect: string, handler: SkillEffectHandler): void {
  if (EFFECTS.has(effect)) throw new Error(`技能效果「${effect}」已经注册过了`);
  EFFECTS.set(effect, handler);
}

/**
 * 登记一条技能，**同时**登记它的结算实现——这是最常用的组合。
 *
 * 绝大多数技能 `id === effect`，所以给一个一步到位的写法，
 * 免得每个包都写两行。
 */
export function registerSkillWithEffect(
  id: string,
  handler: SkillEffectHandler,
  extra: Omit<SkillDecl, 'id' | 'impl' | 'run'> = {},
): void {
  registerEffect(id, handler);
  registerSkill({ ...extra, id, impl: id, run: handler });
}

/** 列出全部已登记的技能 id。给启动对账和测试用。 */
export function allSkillIds(): string[] {
  return [...DECLS.keys()];
}

/**
 * 启动对账：**声明了"用哪段结算"，但那段代码根本不存在**的，列出来。
 *
 * 为什么要它：以前技能写错了不会报错，只是"点了没反应"——玩家以为卡了，
 * 开发者查不出。现在启动时扫一遍，缺实现直接说出来。
 *
 * 注意两种缺法都要抓：
 *   · `registerSkill({ id })` 没带 `run`，且没有人用 `addSkillPart(id, 'run', …)` 补；
 *   · 带了 `run` 但 `impl` 指向一个没人注册的效果名。
 */
export function auditSkillDecls(): string[] {
  const problems: string[] = [];
  for (const [id, decl] of DECLS) {
    /*
     * 只查**自己带了 `run`** 的声明。
     *
     * 为什么不能查全部：修真那 90 条法术的结算代码挂在"族"上
     * （`effect: 'bolt'` 写在**数据行**里），声明本身没有 `run`。
     * 审计这一刻手上没有技能定义，判断不了它们到底是缺实现还是借用族。
     * 那种情况由运行时兜底：`doHeroSkill` 找不到结算会明确报
     * "未实现的技能效果：xxx"，不再静默。
     */
    /*
     * 两种都查：
     *   · **显式写了 `impl`** 的——它明确说了"用那段代码"，就得有那段；
     *   · 自己带了 `run` 的——上面那条其实已经覆盖（run 会顺手登记效果）。
     * 只声明了 id、什么都没写的**不查**：修真 90 条法术就是这种，
     * 它们的结算在技能定义的 `effect` 里，审计这一刻拿不到定义。
     */
    if (decl.impl === undefined && !decl.run) continue;
    const impl = decl.impl ?? id;
    const handler = EFFECTS.get(impl);
    if (!handler) {
      problems.push(`技能「${id}」说要用的效果「${impl}」并不存在，放技能会没反应`);
      continue;
    }
    /* 声明里带了 run，却和效果名下的不是同一个函数：两套实现抢一条技能 */
    if (handler !== decl.run) {
      problems.push(`技能「${id}」的 run 和效果「${impl}」下的函数不是同一个`);
    }
  }
  return problems;
}

/** 取一条技能的登记项。没有就返回 `undefined`（不是抛错：没登记 = 没有这一项）。 */
export function skillDeclOf(id: string): SkillDecl | undefined {
  return DECLS.get(id);
}

/** 这个技能用哪段结算（`impl`）。没登记过的技能按"id 就是效果名"算。 */
export function implOfSkillId(id: string): string {
  return IMPL_OF.get(id) ?? id;
}

/**
 * **一条技能用哪段结算代码**——这是 C-5 之后唯一该用的查法。
 *
 * 三级回退，顺序不能换：
 *   ① 声明的 `impl`（一条技能借别人的结算，比如返航、释放灵气）；
 *   ② **技能定义自己的 `effect`**（修真 90 条法术全靠这一级：
 *      `defineSpellSkill` 把数据行的 `effect` 填进了 `SkillDef.effect`，
 *      所以"如来神掌"用的是 `blast` 那族的代码）；
 *   ③ 技能 id（最常见的情况）。
 *
 * 为什么不干脆统一成"声明里必须写 impl"：修真那 90 条法术的 `effect` 写在
 * **数据行**里（一行一条），要它们各自再声明一次 `impl` 等于把同一个信息抄两遍。
 * 数据行本来就有这个字段，就以它为准。
 */
export function implOf(
  skill: { id: string; effect?: string; custom?: unknown } | undefined | null,
): string {
  if (!skill) return '';
  return IMPL_OF.get(skill.id) ?? skill.effect ?? skill.id;
}

/** 某个效果名的结算函数。 */
export function effectHandlerOf(effect: string): SkillEffectHandler | undefined {
  return EFFECTS.get(effect);
}

/**
 * 给一条技能挂上一项（**按字段名**，可以分多处调用）。
 *
 * 为什么要它：有些技能的三样附挂分散在文件的不同位置，中间隔着上百行代码
 * （典型是太空的质量投射器：选点在最上面、结算在中间、就绪检查夹在两者之间）。
 * 为了合成一个对象把它们**搬**到一起，改起来风险大、diff 也难看
 * （真试过一次，把文件改坏了）。
 *
 * 用 `addSkillPart(id, 'targets', fn)` 就地改一行就够了：代码位置不动，
 * 但登记**仍然进同一份声明**——这正是合表要的效果。
 *
 * 同一项挂两次会抛错（和"一条技能一个脑子"同一条纪律）。
 */
export function addSkillPart(id: string, part: 'run', value: SkillEffectHandler): void;
export function addSkillPart(
  id: string,
  part: 'ai',
  value: SkillAiHint,
): void;
export function addSkillPart(
  id: string,
  part: 'preview',
  value: SkillPreviewer,
): void;
export function addSkillPart(
  id: string,
  part: 'targets',
  value: SkillTargetCells,
): void;
export function addSkillPart(
  id: string,
  part: 'ready',
  value: SkillReadyCheck,
): void;
export function addSkillPart(
  id: string,
  part: 'run' | 'ai' | 'preview' | 'targets' | 'ready',
  value: SkillEffectHandler | SkillAiHint | SkillPreviewer | SkillTargetCells | SkillReadyCheck,
): void {
  /*
   * 结算函数要同时写进"效果名 → 函数"那张表，否则技能点不动。
   * 其余四项只挂到声明上即可。
   */
  if (part === 'run') {
    attachSkill(id, 'run', value as SkillEffectHandler);
    putEffect(implOfSkillId(id), value as SkillEffectHandler, id);
    return;
  }
  attachSkill(id, part, value as never);
}

/** 给一条技能补上登记项（给"分批迁移"用的）。
 *
 * 为什么要有它：几十个已经写好的包是用老的五个 `registerXxx` 写的，
 * 那些调用点改成 `registerSkill` 要一批批来。中间态的写法是——
 * 包先只登记一项（比如只补个 AI 提示），其余项后面再迁。
 *
 * `path` 说明要补哪一项，用字段名：`'ai'` / `'preview'` / `'targets'` / `'ready'` / `'impl'`。
 * 同一个字段补两次会抛错（和原来的重复注册同一条纪律）。
 */
export function attachSkill<T extends keyof Omit<SkillDecl, 'id' | 'impl'>>(
  id: string,
  path: T,
  value: NonNullable<SkillDecl[T]>,
): void {
  const existing = DECLS.get(id);
  if (!existing) {
    /*
     * 还没登记过这条技能：先建个只有 id 的空壳，后面补上。
     * **这里不能往 `IMPL_OF` 里填 id**——填了就等于"声明了 impl 等于自己"，
     * 之后查结算永远找不到技能定义里的 `effect`（修真 90 条法术全靠它）。
     */
    DECLS.set(id, { id });
  } else if (existing[path] !== undefined) {
    throw new Error(`技能「${id}」的「${path}」已经登记过了`);
  }
  (DECLS.get(id) as unknown as Record<string, unknown>)[path] = value;
}

/** 清空（只给测试用；游戏里不会调）。 */
export function resetSkillDeclsForTest(): void {
  DECLS.clear();
  EFFECTS.clear();
  IMPL_OF.clear();
}

// ── 类型别名：让老五张表的签名能原样搬进来 ──────────────────────────
export type SkillAiHint = (c: SkillAiCtx) => SkillAiHintResult;
export type SkillPreviewer = (c: SkillPreviewCtx) => number[];
export type SkillReadyCheck = (s: GameState, u: Unit, api?: AbilityApi) => boolean | string;

/** 让 `skill-hooks.ts` 里的旧类型能复用，避免两处定义漂移 */
export type { SkillCtx, SkillAiCtx, SkillTargetCells, BoardId, UnitTypeDef, SkillDef };
