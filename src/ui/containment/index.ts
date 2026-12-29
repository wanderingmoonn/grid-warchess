/**
 * 收容扩展的兵种美术登记表（2026-12-17）。
 *
 * 走 `registerAngledUnitArt`（运行时可注册），不塞进核心 `BUILTIN_UNIT_SPECS`。
 * 和 `cultivation/index.ts`、`dark-turmoil/index.ts` 同一个模式。
 *
 * 目前：恐怖老人（horror-elder）草案。
 */
import type { AngledUnitPainter } from '../angled-units.ts';
import { registerAnimatedUnitArt, registerAngledUnitArt } from '../angled-units.ts';
import * as angledUnits from '../angled-units.ts';
import { registerStatueArtPool, registerHasUnitArt } from '../../core/containment/statue/art.ts';
import { registerWaxArtPool, registerHasWaxUnitArt } from '../../core/containment/wax/art.ts';
import { activeExpansions } from '../../core/expansions.ts';
import { paintHorrorElder } from './elder.ts';
import { paintImmortalLizard } from './lizard.ts';
import { paintChickenEgg, paintChickenHuman } from './chicken.ts';
import { paintSlenderMan } from './slender.ts';
import { paintGiantEel } from './eel.ts';
import { paintBouncyBall } from './bouncy-ball.ts';
import { paintGelLump } from './gel-lump.ts';
import { paintRealityAnchor, paintRealityAnchorCart } from './reality-anchor.ts';
import { paintReaper } from './reaper.ts';
import { paintBlackFigure, paintDeathGateDoor, paintDeathGateSpawn } from './death-gate.ts';

interface Spec {
  paint: AngledUnitPainter;
  ringRx: number;
  ringRy: number;
  hitTop: number;
  animated?: boolean;
}

/** 收容扩展兵种美术登记表（按 SCP 原作形象绘制） */
const ELDER_SPECS: Readonly<Record<string, Spec>> = {
  'horror-elder': { paint: paintHorrorElder as unknown as AngledUnitPainter, ringRx: 10.6, ringRy: 4.6, hitTop: 26 },
  'immortal-lizard': { paint: paintImmortalLizard as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.8, hitTop: 24 },
  'chicken-egg': { paint: paintChickenEgg as unknown as AngledUnitPainter, ringRx: 10.2, ringRy: 4.4, hitTop: 24 },
  'chicken-human': { paint: paintChickenHuman as unknown as AngledUnitPainter, ringRx: 10.4, ringRy: 4.4, hitTop: 27 },
  'slender-man': { paint: paintSlenderMan as unknown as AngledUnitPainter, ringRx: 10.4, ringRy: 4.4, hitTop: 28 },
  'giant-eel': { paint: paintGiantEel as unknown as AngledUnitPainter, ringRx: 26.0, ringRy: 11.0, hitTop: 44 },
  'bouncy-ball': { paint: paintBouncyBall as unknown as AngledUnitPainter, ringRx: 8.6, ringRy: 3.6, hitTop: 18, animated: true },
  'gel-lump': { paint: paintGelLump as unknown as AngledUnitPainter, ringRx: 11.2, ringRy: 4.8, hitTop: 21, animated: true },
  'reality-anchor': { paint: paintRealityAnchor as unknown as AngledUnitPainter, ringRx: 11.2, ringRy: 4.8, hitTop: 28, animated: true },
  'reality-anchor-cart': { paint: paintRealityAnchorCart as unknown as AngledUnitPainter, ringRx: 11.6, ringRy: 4.8, hitTop: 24, animated: true },
  'reaper': { paint: paintReaper as unknown as AngledUnitPainter, ringRx: 10.6, ringRy: 4.6, hitTop: 31, animated: true },
  // 异空间「死境之门」三单位（2026-12-29 补画）：门/生门是建筑，黑色人影是会动的衍生物
  'death-gate-door': { paint: paintDeathGateDoor as unknown as AngledUnitPainter, ringRx: 11.6, ringRy: 4.8, hitTop: 28, animated: true },
  'death-gate-spawn': { paint: paintDeathGateSpawn as unknown as AngledUnitPainter, ringRx: 11.0, ringRy: 4.6, hitTop: 27, animated: true },
  'black-figure': { paint: paintBlackFigure as unknown as AngledUnitPainter, ringRx: 8.8, ringRy: 4.0, hitTop: 26, animated: true },
};

/**
 * 把收容画笔包成"以单位脚点为原点"的画法（2026-12-17 实机：恐怖老人/不灭孽蜥完全看不见）。
 *
 * 为什么需要包一层：
 *   · `paintAngledUnit` 的 `opts.x / opts.y` 是**屏幕绝对坐标**（单位在哪一格就传哪一格），
 *     界面给 `opts.scale` 也是放大后的倍数（棋盘里约 2.1、重生还要再放大）。
 *   · 收容的两个画笔（`elder.ts` / `lizard.ts`）是按**1 倍坐标、原点=脚心**写的：
 *     它们用 `ctx.scale(opts.facing, 1)` 把 `facing` 当**缩放倍数**用了（正确意思是左右镜像），
 *     于是把原点挪回 (0,0) —— 画在屏幕左上角，离单位十万八千里（实际被画在画布外）。
 *   · 修法不动画笔一行：外面先 `translate(opts.x, opts.y)`、`scale(opts.scale)` 回到
 *     "以脚点为原点、1 倍"的坐标系，再给它一个 `facing` 只用来决定镜像（+1 / -1 当缩放用
 *     就是 1 倍，正好）。这样两个画笔里 `ctx.scale(opts.facing, 1)` 恰好等于
 *     "朝右 1 倍 / 朝左左右翻转"，方向也一起对了（以前 facing=-1 会把整个单位缩成 0）。
 *   · 以后新写的收容画笔也按这个约定写即可（原点=脚心、1 倍、只认 facing 的正负）。
 */
function normFacing(facing: number): 1 | -1 {
  return facing < 0 ? -1 : 1;
}

/** 把"1 倍、原点=脚心"的画笔包成 paintAngledUnit 要的形式 */
export function wrapContainmentPainter(
  paint: AngledUnitPainter,
): AngledUnitPainter {
  return (ctx, opts) => {
    ctx.save();
    ctx.translate(opts.x, opts.y);
    ctx.scale(opts.scale, opts.scale);
    // 画笔内部用 ctx.scale(opts.facing, 1)：给 ±1 才会是"镜像/不镜像"而不是 0 倍
    paint(ctx, { ...opts, x: 0, y: 0, scale: 1, facing: normFacing(opts.facing) });
    ctx.restore();
    return [[0, 0], [0, 0], [0, 0], [0, 0]];
  };
}

let registered = false;

/**
 * 把雕像 / 蜡像「随机美术池」的注册并进来（2026-12-27 用户：单位"在生成时"要能挑到美术）。
 *
 * 以前这两份池子是在 `board.ts` 的 `ensureExpansionArtForState`（懒加载、**渲染时**才跑）里注册的；
 * 而关卡摆兵的单位在**建局那一刻**的 `onUnitSpawned` 就去 `assignWaxArt/assignStatueArt` 了——
 * 那时池子还是空的，随机挑不出来，`unit:spawned` 那个"只触发一次"的标记又已经被打上，
 * 于是关卡里摆的蜡像/雕像永远没有美术（用户截图那张「蜡」字方块）。
 *
 * 所以：**谁建收容的美术，谁就把池子也注册好**——这个函数在建局之前（棋盘第一次渲染）就会跑，
 * 调用点提前到 `main.ts` 的开局流程里（见 `registerContainmentArtPools`），不依赖渲染先后。
 */
export function registerContainmentArtPools(): void {
  const { listAngledUnitArtIds, hasAnimatedArt, hasAngledUnitArt } = angledUnits;
  registerHasUnitArt((artId) => hasAngledUnitArt(artId));
  registerHasWaxUnitArt((artId) => hasAngledUnitArt(artId));
  const makePool = (state: { unitTypes: Record<string, unknown>; config: { expansionIds?: string[] } }) => {
    const openUnitIds = new Set<string>();
    for (const e of activeExpansions(state as never)) for (const u of e.units ?? []) openUnitIds.add(u.id);
    const out: string[] = [];
    for (const id of listAngledUnitArtIds()) {
      if (hasAnimatedArt(id)) continue;
      const def = state.unitTypes[id] as { category?: string } | undefined;
      if (!def || !openUnitIds.has(id) || def.category === 'building') continue;
      out.push(id);
    }
    return out;
  };
  registerStatueArtPool(makePool as never);
  registerWaxArtPool(makePool as never);
}

export function registerContainmentArt(): void {
  if (registered) return;
  registered = true;
  registerContainmentArtPools();
  for (const [id, spec] of Object.entries(ELDER_SPECS)) {
    const painter = wrapContainmentPainter(spec.paint);
    const meta = {
      ringRx: spec.ringRx,
      ringRy: spec.ringRy,
      hitTop: spec.hitTop,
    };
    if (spec.animated) {
      registerAnimatedUnitArt(id, painter, undefined, meta);
    } else {
      registerAngledUnitArt(id, painter, meta);
    }
  }
}
