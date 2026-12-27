/**
 * 黑暗动乱扩展的兵种美术登记表。
 *
 * 结构和 `src/ui/cultivation/index.ts` 一样：走 `registerAngledUnitArt`
 * （运行时可注册），**不塞进核心的 `BUILTIN_UNIT_SPECS`**——核心不该认识
 * 扩展的兵种 id。
 *
 * ⚠️ 必须由 `src/ui/board.ts` **显式调用 `registerDarkTurmoilArt()`**。
 * 只 `await import(...)` 不碰导出，打包器会把这个模块判成"没有可观察的副作用"
 * 整段删掉：构建能过、类型能过、运行时一个怪都不画（修真包 2026-12-11 白跑了三轮）。
 *
 * ── 现在到哪一步 ─────────────────────────────────────────────────
 *
 * 2026-12-13：**第 0 步，地基**。27 个 id 全部列在下面、画法全是 `null`，
 * 所以棋盘上它们现在还是白底汉字牌。**这是对的**，不是漏了。
 *
 * 每画完一件，把那行的 `paint` 填上、`ringRx/ringRy/hitTop` 按实际调一调，
 * 然后在 `docs/ART-PLAN-DARK-TURMOIL-2026-12-13.md` 的进度表里改状态。
 *
 * ── 尺寸口径 ─────────────────────────────────────────────────────
 *
 * 照铁器时代步兵：单人 10.2 / 4.4 / hitTop 24~26（修真包的修士是 27，有发髻）。
 * 这个包的怪比人矮、比人宽，多数取 hitTop 22~25；boss 类另算。
 *
 * `airborne` 的 9 件（见计划文档第二节）要自己处理环和血条——核心不会替我们画。
 */
import type { AngledUnitHitQuad, AngledUnitPaintOpts } from '../angled-units.ts';
import { registerAngledUnitArt, registerAnimatedUnitArt } from '../angled-units.ts';
import { paintBoneCorpse, paintBoneSkeleton, paintBoneUnnamed } from './bones.ts';
import { paintDescendant, paintKindred, paintOffspring } from './kindred.ts';
import { paintBlackCocoon, paintBlackLocust, paintUnnamable } from './unnamable.ts';
import { paintBronzeGuard, paintHornGuard, paintPuppetWreck, paintShadowGuard } from './guards.ts';
import { paintBloodMedic, paintPuppetMaster, paintSoulHooker } from './servants.ts';
import {
  paintCorpseEmperor, paintFuneraryUrn, paintImperialStele, paintMortalImmortal, paintSlumberSite,
} from './imperial.ts';
import { paintShade, paintShadowBeast, paintShadowLord } from './shadows.ts';
import { paintBloodCore, paintBloodPool, paintFlesh } from './blood.ts';

/**
 * 一件东西的美术规格。
 *
 * `paint` 为 `null` = **还没画**，登记了但不出图（棋盘照旧画白卡片）。
 * 为什么不一上来就删掉 `null` 的行：id 表在这儿就有清点作用——
 * 27 行和计划文档的总账一一对得上，少一行立刻能看出来。
 */
interface Spec {
  /**
   * 画法。`null` = 还没画。
   *
   * 签名和修真包一样：**画完返回命中框**（一个盖住身体的四边形）。
   * 战棋靠格心判定，不需要精确轮廓——但那个框不能是空的，否则斜俯视的
   * 遮挡排序和轮廓采样都会出问题。
   */
  paint: ((ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts) => void) | null;
  /**
   * 这件的美术**会自己动**（每帧重画）。
   *
   * 谁需要：影主的瞳孔在扫视/聚焦（`opts.time`）。
   * 不标这个的话棋盘画完一帧就停，眼睛会定在第一帧——**看着像不会动**。
   *
   * ⚠️ 代价是这台兵在场时整屏每帧重画，所以只给真正需要的用（目前只有影主）。
   */
  animated?: boolean;
  ringRx: number;
  ringRy: number;
  hitTop: number;
}

/** 影系三兵：蚀影（地面）→ 暗影（空中）→ 影主（空中）。 */
const SHADOW_SPECS: Record<string, Spec> = {
  'shadow-beast': { paint: paintShadowBeast, ringRx: 10.6, ringRy: 4.6, hitTop: 18 },
  'shade': { paint: paintShade, ringRx: 10.2, ringRy: 4.4, hitTop: 28 },
  'shadow-lord': { paint: paintShadowLord, ringRx: 10.8, ringRy: 4.7, hitTop: 30, animated: true },
};

/** 血系三兵：淤血（贴地）→ 血肉（站）→ 血核（站）。 */
const BLOOD_SPECS: Record<string, Spec> = {
  'blood-pool': { paint: paintBloodPool, ringRx: 10.6, ringRy: 4.5, hitTop: 8 },
  'flesh': { paint: paintFlesh, ringRx: 11.0, ringRy: 4.8, hitTop: 20 },
  'blood-core': { paint: paintBloodCore, ringRx: 11.2, ringRy: 4.9, hitTop: 22, animated: true },
};

/** 骨系三兵：骸骨 → 尸骸 → 不详（**平时站地上**，不是空中单位）。 */
const BONE_SPECS: Record<string, Spec> = {
  'bone-skeleton': { paint: paintBoneSkeleton, ringRx: 10.6, ringRy: 4.6, hitTop: 23 },
  'bone-corpse': { paint: paintBoneCorpse, ringRx: 10.6, ringRy: 4.6, hitTop: 23 },
  'bone-unnamed': { paint: paintBoneUnnamed, ringRx: 11.0, ringRy: 4.7, hitTop: 28, animated: true },
};

/** 诡异系：黑蝗（空中）/ 黑茧（建筑，不动）/ 诡异（空中）。 */
const ROT_SPECS: Record<string, Spec> = {
  /* ⚠️ 黑蝗**不是 animated**：它一下子能刷好多，每只都跑动画会拖帧（作者 2026-12-13） */
  'black-locust': { paint: paintBlackLocust, ringRx: 7.4, ringRy: 3.4, hitTop: 12 },
  'black-cocoon': { paint: paintBlackCocoon, ringRx: 10.2, ringRy: 4.4, hitTop: 20 },
  'unnamable': { paint: paintUnnamable, ringRx: 10.4, ringRy: 4.5, hitTop: 25 },
};

/** 眷属三兵：人形，灰皮黑眼。子嗣会飞。 */
const KINDRED_SPECS: Record<string, Spec> = {
  'kindred': { paint: paintKindred, ringRx: 10.6, ringRy: 4.6, hitTop: 24 },
  'descendant': { paint: paintDescendant, ringRx: 10.8, ringRy: 4.6, hitTop: 24 },
  'offspring': { paint: paintOffspring, ringRx: 11.0, ringRy: 4.7, hitTop: 26, animated: true },
};

/** 卫系（傀儡仆从）七件：青铜 + 锈，和上面五套血肉是两套材质。 */
const THRALL_SPECS: Record<string, Spec> = {
  'bronze-guard': { paint: paintBronzeGuard, ringRx: 10.4, ringRy: 4.5, hitTop: 24 },
  'puppet-wreck': { paint: paintPuppetWreck, ringRx: 9.8, ringRy: 4.2, hitTop: 20 },
  'shadow-guard': { paint: paintShadowGuard, ringRx: 10.3, ringRy: 4.5, hitTop: 24 },
  'horn-guard': { paint: paintHornGuard, ringRx: 10.4, ringRy: 4.5, hitTop: 26 },
  'puppet-master': { paint: paintPuppetMaster, ringRx: 10.2, ringRy: 4.4, hitTop: 25 },
  'soul-hooker': { paint: paintSoulHooker, ringRx: 10.3, ringRy: 4.5, hitTop: 25 },
  'blood-medic': { paint: paintBloodMedic, ringRx: 10.2, ringRy: 4.4, hitTop: 25 },
};

/**
 * 帝系五件：boss + 三件叙事物件。
 *
 * 尸骸仙帝**占 1 格**（`footprint` 不改），气场靠光撑，
 * 但光只能铺地面、不许盖住邻格单位（计划文档 0.1 节）。
 */
const IMPERIAL_SPECS: Record<string, Spec> = {
  /*
   * `hitTop` 的用途（斜视时 `fitToCell` 是 `undefined`，只有俯视才按它等比缩放）：
   *
   *   `y += (hitTop - hitBottom) * scale / 2`
   *
   * 所以它 = **模型顶部到脚底的屏幕高度**。画笔的冠顶在 `-21.2`，
   * 给 26 是"多留 5 给冠和浮空"。
   *
   * ⚠️ 我一度以为它是"超出格子"的原因，改成 26 之后发现**画面没变**——
   * 因为 `solo` 场景会自动放大取景，**solo 图不能用来判断尺寸**。
   * 要判断尺寸必须看 `rollcall` 全景。
   */
  'corpse-emperor': { paint: paintCorpseEmperor, ringRx: 11.0, ringRy: 4.8, hitTop: 26, animated: true },
  'mortal-immortal': { paint: paintMortalImmortal, ringRx: 10.6, ringRy: 4.6, hitTop: 26, animated: true },
  'slumber-site': { paint: paintSlumberSite, ringRx: 10.6, ringRy: 4.6, hitTop: 18, animated: true },
  'imperial-stele': { paint: paintImperialStele, ringRx: 10.2, ringRy: 4.4, hitTop: 22, animated: true },
  'funerary-urn': { paint: paintFuneraryUrn, ringRx: 10.2, ringRy: 4.4, hitTop: 18 },
};

/** 27 个 id 的总表。**加新东西时只往这七张分表里加。** */
const ALL_SPECS: ReadonlyArray<Record<string, Spec>> = [
  SHADOW_SPECS, BLOOD_SPECS, BONE_SPECS, ROT_SPECS,
  KINDRED_SPECS, THRALL_SPECS, IMPERIAL_SPECS,
];

/** 27 个 id，按分组顺序。给截图脚本点名用。 */
export const DARK_TURMOIL_UNIT_IDS: ReadonlyArray<string> =
  ALL_SPECS.flatMap((group) => Object.keys(group));

/**
 * 已登记的 id → 规格。截图脚本用它读环的大小和坐标（没画的也在里面）。
 */
export const DARK_TURMOIL_SPECS: Readonly<Record<string, Spec>> =
  Object.assign({}, ...ALL_SPECS);

let registered = false;

/**
 * 注册全部黑暗动乱美术。重复调用是安全的（注册函数是覆盖写）。
 *
 * 现在**一个画笔都没有**，所以这个函数暂时什么也不做——它存在的意义是
 * 让 `board.ts` 的调用点先立住，以后每画一件就往对应的分表里填 `paint`。
 */
export function registerDarkTurmoilArt(): void {
  if (registered) return;
  registered = true;
  for (const [id, spec] of Object.entries(DARK_TURMOIL_SPECS)) {
    const paint = spec.paint;
    if (!paint) continue;
    /*
     * 第三个参数把尺寸交给核心：**环、血条、命中框都用它**。
     * 不传的话血条永远落在地面位置（4.4），空中单位的血条会横穿身体。
     */
    const painter = (ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): AngledUnitHitQuad => {
      paint(ctx, opts);
      const w = spec.ringRx * 0.55;
      return [[-w, -spec.hitTop], [w, -spec.hitTop], [w, 0], [-w, 0]];
    };
    /* 会动的走动画注册（否则棋盘画完一帧就停，瞳孔定死在第一帧）。 */
    // 这些画笔只读绘制参数（含同帧时钟），不读取单位的私有状态。
    const art = { ...spec, instanceIndependent: true };
    if (spec.animated) registerAnimatedUnitArt(id, painter, undefined, art);
    else registerAngledUnitArt(id, painter, art);
  }
}
