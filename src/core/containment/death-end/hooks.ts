/**
 * 「死亡终结」· 规则实现（挂在 `DEATH_END_RULE.hooks` 上）。
 *
 * 1. `deathEndIntercept`（`interceptDeath` 钩子）：
 *    `killUnit` 先过信息深度裁决（`rejectEffect` 的 `kind: 'kill'`——被现实稳定光环无效化时
 *    根本不会问到我们），之后才问这里。**建筑放行**（照常死）；其余返回 `true` = 拦下这次死亡
 *    （`killUnit` 负责：hp 夹 0、不删单位、不跑亡语、不记击杀、不掉落、写「没死」战报）。
 * 2. `deathEndAttachAfterlifeOnTurnStart`（`onTurnStart`）：
 *    某个 turn 开始（某方回合开始）时，把**全场所有「hp<=0 且身上没有身后事」**的单位施加
 *    「身后事」状态（来源 = 「死亡终结」能力，深度 66）——走 `putStatusFromExtension` → 过
 *    「状态施加前裁决」：现实稳定光环覆盖的地方同样 66 < 90 → 贴不上；光环外的照常贴。
 * 3. `settleAfterlifeMadness`（同一个 `onTurnStart` 里）：
 *    轮到某一方时，扫**这一方**身上挂着「身后事」的单位：疯癫度 > 最大生命（`maxHpOf`）→
 *    陷入疯狂、转换阵营进「死者」（`@afterlife`，黑色）；用 `api.convert(..., { sourceAbility })`
 *    → 过**心灵坚壁**（被挡就不转、下回合继续攒）；转换后状态还在、继续积累。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { putStatusFromExtension } from '../../statuses.ts';
import { lookupAbility } from '../common/ability-lookup-hook.ts';
import {
  DEATH_END_ABILITY,
  DEATH_END_DEPTH,
  AFTERLIFE_STATUS,
  AFTERLIFE_SEAT_KEY,
  AFTERLIFE_SEAT_NAME,
  AFTERLIFE_SEAT_COLOR,
  AFTERLIFE_AI_PROFILE,
} from './data.ts';
import { afterlifeMadnessOf, afterlifeNOf } from './status.ts';

/** 收容包这里只用到的那点能力层 api（由核心 `c.api` 传进来） */
type DeathEndApi = Pick<AbilityApi, 'convert' | 'addSeat' | 'pushLog' | 'maxHpOf'>;

/**
 * 拦截死亡（`interceptDeath` 钩子）。建筑不拦（照常死）；其余返回 `true`。
 * 现实稳定光环的无效化在 `killUnit` 里先判过了（`rejectEffect` `kind:'kill'`）——
 * 被无效化时这里根本不会被调用 → 走正常死亡流程。
 */
export function deathEndIntercept(c: { state: GameState; victim: Unit }): boolean | { block: boolean; blockLog?: boolean; depth: number } {
  const s = c.state;
  if (s.unitTypes[c.victim.type]?.category === 'building') return false;
  /* 拦截方自己的能力深度：**读能力定义**（`abilityById(DEATH_END_ABILITY)?.infoDepth`），
   * 不是写死 `DEATH_END_DEPTH` 常数——改深度时裁决跟着变（避免第二个硬编码）。 */
  const depth = lookupAbility(DEATH_END_ABILITY)?.infoDepth ?? DEATH_END_DEPTH;
  /*
   * 战报去重（2026-12-25 作者：死亡终结战报刷屏）：
   * 一个 hp=0 的单位本来就挂着「身后事」（死了、只是还没被清场），后面任何 `sweepDead` 再来扫它时
   * `killUnit` 会再问一次 `interceptDeath`——以前每次都返回 block 并写一句「倒下了但没有真正死去」，
   * 于是同一个单位在同一个回合里被扫多少次就念多少遍。
   * 不再念了：拦还是拦（不能让 sweepDead 把它删掉），但这次**不写战报**（`blockLog: false`）。
   */
  if (hasAfterlifeStatus(c.victim)) return { block: true, blockLog: false, depth };
  return { block: true, depth };
}

/** 拿到（或创建）「死者」阵营的独立席位 `@afterlife`（名字「死者」、颜色黑色、AI 控制） */
export function ensureAfterlifeSeat(s: GameState, api: Pick<AbilityApi, 'addSeat'>): PlayerId | null {
  const existing = s.seats?.find((x) => x.id === AFTERLIFE_SEAT_KEY);
  if (existing) return existing.id;
  try {
    const r = api.addSeat(s, {
      id: AFTERLIFE_SEAT_KEY,
      controller: { kind: 'ai' },
      priority: -1,
      team: AFTERLIFE_SEAT_KEY,
      name: AFTERLIFE_SEAT_NAME,
      color: AFTERLIFE_SEAT_COLOR,
      custom: { 'containment:seat': true },
    });
    return r.seat;
  } catch {
    return null;
  }
}

/** 这个单位身上有没有挂「身后事」 */
export function hasAfterlifeStatus(u: Unit): boolean {
  const v = u.status?.[AFTERLIFE_STATUS];
  return typeof v === 'number' && v > 0;
}

/**
 * 每个 turn 开始：全场所有 `hp <= 0` 且**没有「身后事」**的单位，尝试施加「身后事」。
 *
 * 走 `putStatusFromExtension`：内部到 `putStatusOn` → `statusApplyGate`（`rejectEffect`）——
 * 现实稳定光环覆盖的地方 66 < 90 → 无效化（贴不上）；光环外贴成功。
 * 返回本次新增贴上的个数（测试/统计用）。
 */
export function deathEndAttachAfterlifeOnTurnStart(s: GameState): number {
  let attached = 0;
  for (const u of [...s.units]) {
    if (u.hp > 0) continue;
    if (hasAfterlifeStatus(u)) continue;
    putStatusFromExtension(s, u, AFTERLIFE_STATUS, 1, undefined, DEATH_END_ABILITY);
    if (hasAfterlifeStatus(u)) attached += 1;
  }
  return attached;
}

/**
 * 轮到某一方：这一方身上挂着「身后事」的单位，疯癫度 > 最大生命（`maxHpOf`）→ 陷入疯狂、
 * 转换阵营进「死者」。**过心灵坚壁**（`api.convert` → `askMindGate`）：被挡就不转、下回合继续攒。
 * 转换后状态还在 → 还继续积累疯癫度（`StatusDef.onTurnStart` 照常跑）。
 *
 * 返回本次成功转换的个数。
 */
export function settleAfterlifeMadness(s: GameState, api: DeathEndApi, player: PlayerId): number {
  let turned = 0;
  for (const u of [...s.units]) {
    if (u.owner !== player) continue;
    if (!hasAfterlifeStatus(u)) continue;
    /* 已经在「死者」阵营里了 → 不再重复转 */
    if (u.owner === AFTERLIFE_SEAT_KEY) continue;
    const max = api.maxHpOf(s, u);
    if (afterlifeMadnessOf(u) <= max) continue;
    const seat = ensureAfterlifeSeat(s, api);
    if (!seat) continue;
    const name = s.unitTypes[u.type]?.name ?? u.type;
    /* 转换（走 convertUnit → 过心灵坚壁 askMindGate；来源 = 身后事状态本身） */
    api.convert(s, u, seat, `死亡终结：${name} 陷入疯狂，成为了「${AFTERLIFE_SEAT_NAME}」`, {
      sourceAbility: AFTERLIFE_STATUS,
    });
    /* 被心灵坚壁挡住 → convert 没改 owner → 没转成功；下回合继续攒 */
    if (u.owner !== seat) continue;
    /* 挂单兵 AI：随机移动 + 随机攻击 */
    u.custom = {
      ...(u.custom ?? {}),
      unitAiProfile: AFTERLIFE_AI_PROFILE,
      unitAiAutonomy: 1,
    };
    turned += 1;
  }
  return turned;
}

/** 供外部读：这个单位当前的疯癫度 / 死后时间 */
export { afterlifeMadnessOf, afterlifeNOf };
