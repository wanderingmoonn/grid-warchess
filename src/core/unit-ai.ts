/**
 * 单兵 AI 注册表：把各扩展的 `Expansion.unitAi` 合并成一张按 id 查的表。
 *
 * 和 `ability-registry.ts` / `mark-registry.ts` 同一个模式：**这里只做"合并与查询"**，
 * 不放实现。实现跟着扩展走（谁家的兵谁家管），引擎只认这张表。
 *
 * ── 2026-12-01：这里还是**唯一的询问闸门** ────────────────────────
 *
 * 以前"调扩展的 handler、校验它提的动作、把分换算成候选"这三件事
 * 在 `ai.ts` 和 `ai-v3.ts` 里**各抄了一份**，v4 一份都没有。
 * 结果是：单兵 AI 的接线随核心 AI 版本而变——v4 里仙帝的剧本行为直接消失，
 * 而加一个新版本就要再抄第三份。
 *
 * 现在全部收进 `askUnitAi()` / `unitAiClaimsOf()`，所有 AI 版本都只调这两个。
 * **加新版本时不用改任何扩展。**
 *
 * 为了不引环（rules → 扩展 → rules），`abilityApi` 和 `utype` 由调用方传进来，
 * 这里只做协调，不 import rules。
 *
 * 为什么不看"这一局勾了哪些扩展"：和兵种能力同一条理由——行为是内容的一部分。
 * 真要按扩展过滤，那是规则层的事；放进注册表的话，存档里一个 boss 在被关掉扩展
 * 之后会变成"血很厚的杂兵"，而且查不出为什么。
 *
 * ── 默认值的纪律 ──────────────────────────────────────────────────
 *
 * `aiAutonomy` 不写 = 0 = **完全不问扩展**。这一条是硬要求：任何兵种默认有自主分，
 * 都会改变现有对局的行为，208 场跑批基线会整批作废，而且没人能一眼看出为什么。
 * 所以 `unitAiOf` 在 autonomy ≤ 0 时**连表都不查**，直接返回 null。
 */

import { EXPANSIONS } from './expansions.ts';
import { CORE_UNIT_AI } from './unit-ai-core.ts';
import type { AbilityApi } from './ability-hooks.ts';
import type { UnitAiProfile, UnitAiResult } from './expansions.ts';
import type { Action, GameState, Unit, UnitTypeDef } from './types.ts';

const REGISTRY = new Map<string, UnitAiProfile>();

/**
 * 注册一个行为表。
 *
 * 重复 id **直接抛错**，不做"后来者覆盖"：那会变成"开了某个包，boss 换了个脑子"，
 * 玩家永远查不清自己漏了什么（和核心能力表同一条理由）。
 */
export function registerUnitAiProfile(p: UnitAiProfile): void {
  if (REGISTRY.has(p.id)) throw new Error(`单兵 AI profile 重复注册：${p.id}`);
  REGISTRY.set(p.id, p);
}

/* 2026-12-24 R4 / D 步：子条目（`Expansion.subRules`，世界规则型收容物）也能带 `unitAi`
 * （如「破晓之时」的「凝胶团块」）——照 items.ts 的做法把 subRules 也扫一遍。 */
for (const e of [...EXPANSIONS, ...EXPANSIONS.flatMap((x) => x.subRules ?? [])]) {
  for (const p of e.unitAi ?? []) registerUnitAiProfile(p);
}

export function allUnitAiProfiles(): UnitAiProfile[] {
  return [...REGISTRY.values()];
}

export function unitAiProfileOf(id: string): UnitAiProfile | null {
  return REGISTRY.get(id) ?? null;
}

/**
 * 只警告一次。
 *
 * 这类问题（兵种写了名字、包里没注册）会**每一步**都遇到——AI 一回合要问几十次。
 * 每步刷一屏日志的结果是没人看，所以按 key 去重。
 */
const warned = new Set<string>();
export function unitAiWarn(key: string, text: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(text);
}

/** 测试用：清掉"只警告一次"的记录（正式流程不需要） */
export function resetUnitAiWarnings(): void {
  warned.clear();
}

export interface UnitAiBinding {
  profile: UnitAiProfile;
  /** 0~1，已经夹过 */
  autonomy: number;
}

/**
 * 这个兵现在该不该问扩展。返回 null = 不问，**行为和现在完全一样**。
 *
 * 四种返回 null 的情况：兵种表里没有它、没写 `aiProfile`、自主分 ≤ 0、
 * 写了名字但注册表里查不到（会告警一次）。
 */
export function unitAiOf(s: GameState, unit: Unit): UnitAiBinding | null {
  const def = s.unitTypes[unit.type];
  if (!def) return null;
  /*
   * **单个兵的覆盖优先于兵种**（2026-12-06）。
   *
   * 用途：同一波兵各干各的——三个正面冲门、两个绕后偷经济。
   * 兵的 `type` 一样，按兵种只能给一个行为，所以覆盖落在单位上
   * （存在 `custom` 里，见 `DeployUnit.aiProfile` 那段注释）。
   *
   * 不写覆盖 = 听兵种的，和以前完全一样。
   */
  const over = unit.custom as { unitAiProfile?: unknown; unitAiAutonomy?: unknown } | undefined;
  const overProfile = typeof over?.unitAiProfile === 'string' ? over.unitAiProfile : '';
  const id = overProfile || def.aiProfile;
  if (!id) return null;
  const rawAutonomy = overProfile ? Number(over?.unitAiAutonomy) : (def.aiAutonomy ?? 0);
  const autonomy = Math.min(1, Math.max(0, Number.isFinite(rawAutonomy) ? rawAutonomy : 0));
  if (autonomy <= 0) return null;
  /*
   * 先查扩展注册表，再查核心自带的那几种（2026-12-06）。
   *
   * 核心那几种用 `core:` 前缀，和扩展分开命名，**两边同名直接报错**——
   * 静默覆盖会让"这个兵到底听谁的"永远查不清（和 `registerUnitAiProfile`
   * 那条"重复 id 直接抛错"同一个理由）。
   *
   * 核心这几种是给关卡用的：关卡自带的兵种没法注册 handler（关卡要存成 JSON），
   * 但它们需要"朝敌人走""朝城砸"这类**和题材无关**的通用意图。
   */
  const profile = REGISTRY.get(id) ?? coreProfileOf(id);
  if (!profile) {
    unitAiWarn(
      `missing:${id}`,
      `[unit-ai] 兵种「${def.name}」写了 aiProfile='${id}'，但没有扩展注册它` +
        `——按"没有自主行为"处理（这局它和普通兵一样）。`,
    );
    return null;
  }
  return { profile, autonomy };
}

/**
 * 核心自带的行为表（`docs` 见 `unit-ai-core.ts`）。
 *
 * 只有地球上的单位才认——那几种行为读的是地球的格子（`reachableTiles` 按图算，
 * 但关卡事件本身也只作用于地球，两边口径保持一致）。太空/月球上的兵
 * 写 `core:` 名字会被当成"没有自主行为"，并告警一次。
 */
function coreProfileOf(id: string): UnitAiProfile | null {
  const fn = CORE_UNIT_AI[id];
  if (!fn) return null;
  if (REGISTRY.has(id)) {
    unitAiWarn(`dup:${id}`, `[unit-ai] 核心行为「${id}」和扩展注册的重名了，这次按扩展处理`);
    return null;
  }
  return { id, handler: fn };
}

/**
 * 单兵动作白名单。
 *
 * 只放"这个兵自己能做"的事。招募、升级、结束回合、改策略这些**席位级**的东西
 * 一律拒绝——让单兵 AI 能造兵，等于绕过整套招募规划（编制、省钱、换血、时代取舍），
 * 一定会出现"某个兵自作主张把钱花光"。
 */
const ALLOWED_ACTIONS = new Set<string>([
  'MOVE',
  'ATTACK',
  'SIEGE',
  'HERO_SKILL',
  'USE_DEVICE',
  'MOUNT',
  'UNMOUNT',
  'LOAD',
  'UNLOAD',
  'LAUNCH',
  'RECOVER',
  'RECHARGE',
  'BUILD',
]);

/**
 * `must` 的固定分。
 *
 * 沿用代码里已有的量级（英雄技能 +300、指挥官指定升级 +1000），保证它压得住
 * 一次普攻、也压得住"造个兵"。为什么不写成"很高很大的数"：分差太大的话，
 * 多条 must 之间、must 与深推之间会失去可比性，调试时看不出排名。
 */
export const UNIT_AI_MUST_SCORE = 1000;

/**
 * 校验扩展提的动作。返回字符串 = 不许，字符串是给日志的理由。
 *
 * 三条：类型在白名单里、`unitId` 必须是这个兵（不能替别的兵做决定）、`type` 不能缺。
 * **越界/冷却/距离这类合法性不在这里查**——那些交给规则层拒，扩展自己该先查一遍
 * （被拒不会崩，但会白耗一步）。
 */
export function unitAiActionProblem(action: Action, unitId: string): string | null {
  const type = (action as { type?: string }).type;
  if (!type) return '动作没有 type';
  if (!ALLOWED_ACTIONS.has(type)) return `不允许的单兵动作：${type}`;
  const id = (action as { unitId?: string }).unitId;
  if (id !== unitId) return `动作指向的不是这个兵（${String(id)} ≠ ${unitId}）`;
  return null;
}

/* ══════════════════════════════════════════════════════════════════
 * 一、唯一的询问闸门（2026-12-01）
 *
 * 核心 AI 的每个版本都只通过下面两个函数问扩展，不再自己抄一份。
 *
 *   · `askUnitAi`      —— 上下文 + 调 handler + 校验 + 返回原始回答
 *   · `unitAiClaimsOf` —— 只问"这个兵被接管了吗"，返回要执行的动作
 *
 * 为什么要拆两步：`askUnitAi` 是"问一次"（有副作用：handle 可能被调、可能告警），
 * `unitAiClaimsOf` 是"问接管"，语义清楚。引擎两边都要用，但不是每次都要。
 * ══════════════════════════════════════════════════════════════════ */

/** 动作的去重键。和 AI 内部用来记 `rejected` 的同一套（JSON 文本即可） */
export const aiActionKey = (a: Action): string => JSON.stringify(a);

/** 闸门需要调用方提供的东西：它自己不 import rules，避免环依赖 */
export interface UnitAiAskInput {
  /** 雾图投影。**不是真局**——扩展只能看到这一份 */
  view: GameState;
  unit: Unit;
  /** 这个兵种的类型定义（调用方从 `view.unitTypes` 取） */
  def: UnitTypeDef;
  /** 能力层查询工具，由调用方注入（来自 rules 的 `abilityApi`） */
  api: AbilityApi;
  /** 全局已经给这个兵算好的候选，给扩展参考"它本来想干什么" */
  own: ReadonlyArray<{ action: Action; score: number }>;
  rejected: ReadonlySet<string>;
  foes: Unit[];
  allies: Unit[];
  /**
   * 这一方看得见的格子（`y*w+x`）。开雾时用来"朝没看过的地方搜"。
   *
   * 不传＝空集，核心那几种行为会当成"哪儿都没看过"处理（会往雾里走）。
   * 开雾之外的局面本来也没有"看不见的地方"，所以传不传都不影响正常对局。
   */
  visible?: ReadonlySet<number>;
}

/**
 * 问一次扩展：它对这个兵有什么意见。
 *
 * 返回 null = 没问（兵种没写 aiProfile / 自主分 ≤ 0 / 查不到 profile）。
 * 返回对象 = 它的原始回答，**已经过空值兜底**（至少是 `{}`）。
 *
 * 三层防御都在这里（以前 `ai.ts` 和 `ai-v3.ts` 各抄了一份）：
 *   · handler 抛错 → 告警一次，按"没意见"处理（一个写坏的扩展不能把整局打死）；
 *   · 返回的不是对象 → 同上。
 * 至于"提了不该提的动作"，那属于 `claim` / `must` / `add` 各自的地盘，
 * 在 `unitAiClaimsOf` 和 `unitAiAddsOf` 里分别查——因为三者的权限不完全一样。
 */
export function askUnitAi(input: UnitAiAskInput): { binding: UnitAiBinding; out: UnitAiResult } | null {
  const binding = unitAiOf(input.view, input.unit);
  if (!binding) return null;
  let out: UnitAiResult;
  try {
    out = binding.profile.handler({
      state: input.view,
      unit: input.unit,
      def: input.def,
      api: input.api,
      candidates: input.own.map((c) => ({ action: c.action, score: c.score })),
      rejected: input.rejected,
      foes: input.foes,
      allies: input.allies,
      visible: input.visible ?? new Set<number>(),
    });
  } catch (err) {
    unitAiWarn(
      `crash:${binding.profile.id}`,
      `[unit-ai] profile「${binding.profile.id}」抛错了，这一步按"没意见"处理：${String(err)}`,
    );
    return null;
  }
  if (!out || typeof out !== 'object') {
    unitAiWarn(
      `shape:${binding.profile.id}`,
      `[unit-ai] profile「${binding.profile.id}」返回的不是对象（${String(out)}），按"没意见"处理。`,
    );
    return null;
  }
  return { binding, out };
}

/**
 * 这个兵被接管了吗？被接管就返回**要执行的动作**（已经过白名单和 rejected 过滤）。
 *
 * 返回 null = **没接管**，调用方走原来的流程（行为完全不变）。
 * 返回数组（可能是空的）= **接管了**：
 *   · 非空 → 按顺序试，做不到的跳过；
 *   · 空数组 → 接管了但这一回合原地不动（仙帝待在沉眠地就是这种）。
 *
 * ── 两个容易写错的地方 ──────────────────────────────────────────
 *
 * 1. **空数组不是 null**。前者是"我决定待着"，后者是"我不干预"。
 *    调用方必须用 `=== null` 判断，不能用 `if (!result)`。
 * 2. **接管不打折**（不乘 `aiAutonomy`）。理由见 `UnitAiResult.claim` 的注释：
 *    接管了再打三折等于"只有 35% 的接管权"，比不接管更让人摸不着头脑。
 */
export function unitAiClaimsOf(input: UnitAiAskInput): { actions: Action[]; reason?: string } | null {
  const asked = askUnitAi(input);
  if (!asked) return null;
  const { binding, out } = asked;
  if (out.claim === undefined) return null;

  const actions: Action[] = [];
  for (const action of out.claim.actions ?? []) {
    const problem = unitAiActionProblem(action, input.unit.id);
    if (problem) {
      unitAiWarn(
        `bad:${binding.profile.id}:${problem}`,
        `[unit-ai] profile「${binding.profile.id}」的 claim 提了不能执行的动作，已丢弃：${problem}`,
      );
      continue;
    }
    if (input.rejected.has(aiActionKey(action))) continue;
    actions.push(action);
  }
  /*
   * 就算一条都没剩下也**照样算接管**：它表过态了（比如"原地不动"），
   * 那就不能让总指挥趁虚而入。这一条是"接管"和"加分"最本质的区别。
   */
  return { actions, reason: out.claim.reason };
}

/** 一条扩展提的加分候选。`ignoreRisk` 见 `Candidate` 的注释 */
export interface UnitAiAddCandidate {
  action: Action;
  score: number;
  ignoreRisk?: boolean;
}

/**
 * 这个兵要不要往候选表里加几条（`add` + `must`）。
 *
 * 返回的分数**已经乘过自主分**（`must` 除外，它是固定高分）。
 * 调用方只管把它们并进候选表，后面照常走"排序 / 推演 / 随机带宽"。
 *
 * 为什么 `must` 不打折也不吃推演：它表达的不是"我偏好"，而是"剧本要求"。
 * "对面下一回合能打多疼"不该否决一段剧情——那会让作者写的流程时灵时不灵。
 */
export function unitAiAddsOf(input: UnitAiAskInput): UnitAiAddCandidate[] {
  const asked = askUnitAi(input);
  if (!asked) return [];
  const { binding, out } = asked;
  const list: UnitAiAddCandidate[] = [];

  const take = (action: Action, score: number, ignoreRisk?: boolean): void => {
    const problem = unitAiActionProblem(action, input.unit.id);
    if (problem) {
      unitAiWarn(
        `bad:${binding.profile.id}:${problem}`,
        `[unit-ai] profile「${binding.profile.id}」提了不能执行的动作，已丢弃：${problem}`,
      );
      return;
    }
    if (!Number.isFinite(score)) {
      unitAiWarn(
        `nan:${binding.profile.id}`,
        `[unit-ai] profile「${binding.profile.id}」给了一个非数字的分（${String(score)}），已丢弃。`,
      );
      return;
    }
    if (input.rejected.has(aiActionKey(action))) return;
    list.push({ action, score, ignoreRisk });
  };

  for (const c of out.add ?? []) take(c.action, c.score * binding.autonomy, c.ignoreRisk);
  if (out.must) take(out.must.action, UNIT_AI_MUST_SCORE, true);
  return list;
}
