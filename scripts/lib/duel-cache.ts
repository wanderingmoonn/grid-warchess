/**
 * **对局结果的缓存**（2026-11-27，用户要求）。
 *
 * 为什么要有它：标定一次要跑几百场"6 打 6"，一场 1~2 秒，十几分钟就没了；
 * 而拟合参数要反复搜几百组，每次重跑对局根本等不起。
 * 现在把每场结果落盘到 `data/duel-cache.json`，**跑一次，之后拟合秒出**。
 *
 * ── 缓存键 ────────────────────────────────────────────────
 *
 *   `打法版本 | a | b | n`
 *
 * `打法版本` 是 `POLICY` 常量：**只要改了镜像打法（走位、选目标），必须手动 +1**，
 * 否则会读到旧打法下的数——那种错很难发现（数字都"看起来正常"，只是不对应现在的 AI）。
 *
 * ── 用法 ──────────────────────────────────────────────────
 *
 *   const r = duel('musketeer', 'halberdier', 6);   // 有缓存直接读，没有就跑一场并记下
 *   flushDuelCache();                                // 脚本结束前写盘（也可以靠进程退出钩子）
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isNaval } from '../../src/core/naval.ts';
import { dirname } from 'node:path';
import { DEFAULT_CONFIG, createMatch } from '../../src/core/setup.ts';
import { fight } from './duel.ts';

/**
 * 镜像打法版本：改了 `duel.ts` 的走位/选目标就 +1。
 *
 * **v3（2026-11-29 阶段 6 B0-b）**：main 把 12 种兵的数值重调过之后旧场次还在缓存里，
 * 新旧两批数被混着用了（同一次谈话里前后两批读数对不上）。从此**缓存键带"兵种数据指纹"**，
 * 数据一变自动失效——详见下面的 `dataKey()`。`POLICY` 自己不再负责这件事。
 *
 * **v4（2026-11-29 12:30）**：标定台改成"集火到死、余下次数换下一个"（连发兵的次数以前会被浪费），
 * 所有旧场次作废。
 */
const POLICY = 4;
/**
 * **兵种数据指纹**：所有战斗兵种（陆 + 水）的"会进战斗判定"的那些字段。
 *
 * 为什么不用文件哈希：`config.ts` 改一句注释也会变，缓存会白扔。
 * 为什么只取这几个字段：它们是 `fight()` 真正读的东西——血、甲、攻、射程、移动、连发、
 * 破甲/溅射这类能力；改别的（名字、立绘、造价）不会改变打斗结果。
 * 造价故意**不进**指纹：造价不进战斗，只影响决策层的比价。
 */
/**
 * 这个时代的兵在默认对局里出不出得来。
 *
 * 默认配置是 1 代开局、最多升到 5 代；扩展开关关着时 6 代兵（奇幻包那类）根本造不出。
 * 但**6 代兵的数据仍然在 `unitTypes` 里**（`createMatch` 会先铺全表），
 * 它们的数值变了不该让基础兵的缓存失效。
 */
function groundEraOk(era: number): boolean {
  return era >= 1 && era <= 5;
}

let dataKeyCache: string | null = null;
export function dataKey(): string {
  if (dataKeyCache) return dataKeyCache;
  const s = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 1 }, 7);
  const rows = Object.values(s.unitTypes)
    .filter((d) => d.category === 'combat')
    /* 只取**对局里真能出现**的兵种：没开的扩展包碰不着，把它们的数值算进指纹，
       会让"勾不勾这个扩展"改变基础兵的缓存命中——那是白失效 */
    .filter((d) => groundEraOk(d.era ?? 1))
    .map((d) =>
      [
        d.id,
        isNaval(d) ? 'water' : 'land',
        d.maxHp ?? 0,
        d.armor ?? 0,
        d.atk ?? 0,
        d.range ?? 1,
        d.move ?? 1,
        d.burst ?? 1,
        d.splash ?? 0,
        (d.abilities ?? []).filter((a) => a === 'armor-pierce' || a === 'crossesWater' || a === 'fly-over').sort().join('+'),
      ].join(':'),
    )
    .sort();
  /* 不引加密库：走一个 32 位 FNV-1a，够用来"变了就变"，不需要抗碰撞 */
  let h = 0x811c9dc5;
  const text = rows.join('|');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  dataKeyCache = h.toString(36);
  return dataKeyCache;
}
const FILE = 'data/duel-cache.json';

export interface DuelResult {
  aLeft: number;
  bLeft: number;
  turns: number;
}

let cache: Record<string, DuelResult> | null = null;
let dirty = false;

const load = (): Record<string, DuelResult> => {
  if (cache) return cache;
  if (!existsSync(FILE)) return (cache = {});
  try {
    cache = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, DuelResult>;
  } catch {
    cache = {};
  }
  return cache;
};

/** 缓存键：打法版本 | 兵种数据指纹 | 扩展包 | a | b | n（扩展包没开时那一段是 `-`） */
export function keyOf(a: string, b: string, n: number, expansions: readonly string[] = []): string {
  const exp = expansions.length ? [...expansions].sort().join('+') : '-';
  return `v${POLICY}|${dataKey()}|${exp}|${a}|${b}|${n}`;
}

/** 打一场（优先读缓存）。同参数永远同一个结果，因为打法里没有随机数。 */
export function duel(
  a: string,
  b: string,
  n: number,
  refresh = false,
  expansions: readonly string[] = [],
): DuelResult {
  const c = load();
  const key = keyOf(a, b, n, expansions);
  if (!refresh && c[key]) return c[key]!;
  const r = fight(a, b, n, expansions);
  c[key] = { aLeft: r.aLeft, bLeft: r.bLeft, turns: r.turns };
  dirty = true;
  return c[key]!;
}

/** 写盘（幂等） */
export function flushDuelCache(): void {
  if (!dirty || !cache) return;
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, JSON.stringify(cache, null, 0) + '\n');
  dirty = false;
}

process.on('exit', flushDuelCache);
