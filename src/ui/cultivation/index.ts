/**
 * 修真扩展的兵种美术登记表。
 *
 * 走的是 `registerAngledUnitArt`（运行时可注册），**不塞进核心的
 * `BUILTIN_UNIT_SPECS`**——核心不该认识修真扩展的兵种 id。
 *
 * 谁调用：`main.ts` 启动时 import 一次本文件即可（模块加载时自注册）。
 * 这个模式和 `src/prototypes/militia-styles-art.ts` 一致。
 *
 * 尺寸口径（`ringRx / ringRy / hitTop`）照铁器时代的步兵：
 *   单人步兵 10.2 / 4.4 / 24 ~ 26
 * 修士比普通步兵高一档（有发髻），给 hitTop 27。
 */
import type { AngledUnitPainter } from '../angled-units.ts';
import { registerAnimatedUnitArt, registerAngledUnitArt } from '../angled-units.ts';
import { lookOf, rankOf } from './parts.ts';
import {
  paintQiCultivator, paintSwordCultivator, paintFistCultivator,
  paintBloodCultivator, paintSoulCultivator,
} from './cultivators.ts';
import {
  paintServantWorker, paintDeaconWorker, paintStewardWorker,
} from './workers.ts';
import {
  paintSpiritField, paintSpiritMine, paintSpiritTower,
} from './buildings.ts';
import {
  paintSectHall, paintScripturePavilion, paintSilentPavilion,
  paintAlchemyFurnace, paintSpiritSpring,
  paintForgeBasic, paintForgeEarthfire, paintForgeHeavenly,
} from './sect.ts';
import {
  paintKillFormation, paintSealFormation,
  paintGuardFormation, paintTeleportFormation,
} from './formations.ts';
import {
  paintArtifactWood, paintArtifactStone,
  paintArtifactWater, paintArtifactFire,
} from './artifacts.ts';
import {
  paintFormationMaster1, paintFormationMaster2, paintFormationMaster3,
} from './formation-masters.ts';
import { paintLingShen, paintClone, paintMiaoMen, paintHunDeng, paintSpirit } from './summons.ts';

interface Spec {
  paint: AngledUnitPainter;
  ringRx: number;
  ringRy: number;
  hitTop: number;
  barY?: number;
}

/**
 * 兵种 id → 画法。
 *
 * id 必须和 `src/core/cultivation/identity.ts` 的 `UNIT_IDS` 完全一致
 * （那边是唯一来源，这里只是美术侧的对照表）。
 */
const CULTIVATOR_SPECS: Readonly<Record<string, Spec>> = {
  'qi-cultivator': { paint: paintQiCultivator as unknown as AngledUnitPainter, ringRx: 10.2, ringRy: 4.4, hitTop: 27 },
  'sword-cultivator': { paint: paintSwordCultivator as unknown as AngledUnitPainter, ringRx: 10.4, ringRy: 4.5, hitTop: 28 },
  'body-cultivator': { paint: paintFistCultivator as unknown as AngledUnitPainter, ringRx: 10.6, ringRy: 4.6, hitTop: 26 },
  'blood-cultivator': { paint: paintBloodCultivator as unknown as AngledUnitPainter, ringRx: 10.2, ringRy: 4.4, hitTop: 27 },
  'soul-cultivator': { paint: paintSoulCultivator as unknown as AngledUnitPainter, ringRx: 10.2, ringRy: 4.4, hitTop: 27 },
};

/**
 * 建造工人（2026-12-12）：仆役 → 执事 → 管事。
 *
 * 和修士**分开一张表**，因为它们走的注册路径不一样：
 * 修士用 `registerAnimatedUnitArt`（8/9 级要每帧重画），
 * 工人**永远是静止的**（0 级凡人），用普通注册就不会让棋盘每帧空转。
 *
 * `hitTop` 给 25：工人不束道髻，头顶比修士矮两个单位。
 */
const WORKER_SPECS: Readonly<Record<string, Spec>> = {
  'cultivation-servant': { paint: paintServantWorker as unknown as AngledUnitPainter, ringRx: 10.2, ringRy: 4.4, hitTop: 25 },
  'cultivation-deacon': { paint: paintDeaconWorker as unknown as AngledUnitPainter, ringRx: 10.2, ringRy: 4.4, hitTop: 25 },
  'cultivation-steward': { paint: paintStewardWorker as unknown as AngledUnitPainter, ringRx: 10.4, ringRy: 4.5, hitTop: 26 },
};

/**
 * 地块建筑（2026-12-12 第一批）：灵田 / 灵矿 / 散灵台。
 *
 * 尺寸口径变了：建筑**趴在地块上**，所以环要大（盖住整个菱形地台）、
 * 命中框要矮而宽。参照点取铁器时代的箭塔（`ringRx 11.4 / hitTop 34`）——
 * 那是现有建筑里最高的一座，比它矮的按它的比例往下收。
 *
 * `barY` 是血条高度：建筑的血条挂在**屋顶以下**，不能盖住塔尖。
 */
const BUILDING_SPECS: Readonly<Record<string, Spec>> = {
  'cultivation-spirit-field': { paint: paintSpiritField as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 12, barY: -3.4 },
  'cultivation-spirit-mine': { paint: paintSpiritMine as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 16, barY: -3.4 },
  'cultivation-spirit-tower': { paint: paintSpiritTower as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 28, barY: -3.4 },

  /*
   * 宗门大殿（2×2）：环和命中框都要按 2×2 给。
   * `ringRx` 不要给满 38——选中圈是菱形，给满会伸到相邻格上
   * （太空包的经验值：`ringRx ≈ 模型半宽 × 0.82`）。
   * `hitTop` 要盖到屋脊宝珠，不然点不到顶上那块。
   */
  'cultivation-sect': { paint: paintSectHall as unknown as AngledUnitPainter, ringRx: 30, ringRy: 13, hitTop: 62, barY: -6.5 },

  /* 宗门系列的其余四座：都是 1×1，口径和灵田/散灵台一样 */
  'cultivation-scripture-pavilion': { paint: paintScripturePavilion as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 30, barY: -3.4 },
  'cultivation-silent-pavilion': { paint: paintSilentPavilion as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 24, barY: -3.4 },
  'cultivation-alchemy-furnace': { paint: paintAlchemyFurnace as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 22, barY: -3.4 },
  'cultivation-spirit-spring': { paint: paintSpiritSpring as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 12, barY: -3.4 },

  /* 三档炼器炉：一套画法递增，`hitTop` 按各自最高点给（天工炉有框架，最高） */
  'cultivation-forge-1': { paint: paintForgeBasic as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 16, barY: -3.4 },
  'cultivation-forge-2': { paint: paintForgeEarthfire as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 26, barY: -3.4 },
  'cultivation-forge-3': { paint: paintForgeHeavenly as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 38, barY: -3.4 },

  /*
   * 阵法四座：它们**贴地**，所以 `hitTop` 给很小的值——
   * 命中/选中判定应该落在格子里，而不是在"图案上方"留一个看不见的框。
   * `barY` 也贴近地面，血条不要飘在半空。
   */
  'cultivation-kill-formation': { paint: paintKillFormation as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 6, barY: -1.4 },
  'cultivation-seal-formation': { paint: paintSealFormation as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 6, barY: -1.4 },
  'cultivation-guard-formation': { paint: paintGuardFormation as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 6, barY: -1.4 },
  'cultivation-teleport-formation': { paint: paintTeleportFormation as unknown as AngledUnitPainter, ringRx: 11.4, ringRy: 4.9, hitTop: 6, barY: -1.4 },

  /*
   * 法器四件：它们是 **combat 单位**（会走会打），所以环和血条按普通单位给。
   * `ringRx` 比建筑小一圈（法器只有半格大，环给满会压到邻格）——
   * 给 9.5 / 4.2，正好包住本体又不出格。
   * `hitTop` 按各自悬浮高度给：剑最高（-19 出头），印最矮。
   */
  'cultivation-artifact-wood': { paint: paintArtifactWood as unknown as AngledUnitPainter, ringRx: 9.5, ringRy: 4.2, hitTop: 22, barY: -3.0 },
  'cultivation-artifact-stone': { paint: paintArtifactStone as unknown as AngledUnitPainter, ringRx: 9.5, ringRy: 4.2, hitTop: 22, barY: -3.0 },
  'cultivation-artifact-water': { paint: paintArtifactWater as unknown as AngledUnitPainter, ringRx: 9.5, ringRy: 4.2, hitTop: 21, barY: -3.0 },
  'cultivation-artifact-fire': { paint: paintArtifactFire as unknown as AngledUnitPainter, ringRx: 9.5, ringRy: 4.2, hitTop: 21, barY: -3.0 },

  /*
   * 阵师三档：他们是 **builder（工匠）**，和工人一样站在地上。
   * 环和血条按普通单位给；`hitTop` 按"人 + 举起的旗"给（旗比人高）。
   */
  'cultivation-formation-master': { paint: paintFormationMaster1 as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 26, barY: -3.2 },
  'cultivation-formation-master-2': { paint: paintFormationMaster2 as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 26, barY: -3.2 },
  'cultivation-formation-master-3': { paint: paintFormationMaster3 as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 26, barY: -3.2 },

  /*
   * 法术召唤物四件。前两件是人形（`hitTop` 按人给），
   * 后两件是器物——门楣高、灯柱细，`hitTop` 按各自最高点给。
   */
  'cultivation-ling-shen': { paint: paintLingShen as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 24, barY: -3.2 },
  'cultivation-clone': { paint: paintClone as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 24, barY: -3.2 },
  'cultivation-miao-men': { paint: paintMiaoMen as unknown as AngledUnitPainter, ringRx: 10.5, ringRy: 4.4, hitTop: 28, barY: -3.2 },
  'cultivation-hun-deng': { paint: paintHunDeng as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 26, barY: -3.2 },

  /*
   * **灵体**（`cultivator-spirit`）：高级修士死后逃出来的一团魂光。
   *
   * 注意 id 没有 `cultivation-` 前缀（它在 id 表里就叫这个）。
   * 它是 `layer: 'air'` + `flight: true` 的**空中单位**：
   *   · 环投在**下方地面**（画笔里自己画的，`ringY` 对齐核心的 10.2）
   *   · 主体飘在 -21 高度，所以 `hitTop` 要给到 27，血条也要抬高
   */
  /*
   * `barY: -21` 是**跟着光球走的**，不是跟着地面走的：
   * 主体飘在 -13、光晕顶到 -18 出头，血条再压在 -6 会横穿光球本身。
   * 空中单位的血条必须和主体同一高度，否则读成"地上的血条浮在天上"。
   */
  'cultivator-spirit': { paint: paintSpirit as unknown as AngledUnitPainter, ringRx: 9.8, ringRy: 4.2, hitTop: 26, barY: -21.0 },
};

let registered = false;

/**
 * 注册全部修士美术。重复调用是安全的（注册函数是覆盖写）。
 */
export function registerCultivationArt(): void {
  if (registered) return;
  registered = true;
  for (const [id, spec] of Object.entries(CULTIVATOR_SPECS)) {
    /*
     * 用 registerAnimatedUnitArt 而不是普通注册：8 级大乘的七彩流光要每帧重画，
     * 棋盘得知道"场上有会动的兵"才肯继续请求下一帧（见 hasAnimatedUnits）。
     * 代价很小：0~7 级虽然静止，也一样会被要求重画——
     * 宁可多画几帧，也不要在该动的时候停住。
     */
    registerAnimatedUnitArt(id, (ctx, opts) => {
      const paint = spec.paint as unknown as (
        c: CanvasRenderingContext2D, o: typeof opts,
      ) => void;
      paint(ctx, opts);
      // 命中框：给一个盖住身体的四边形即可（战棋靠格心判定，不靠精确轮廓）
      const w = spec.ringRx * 0.55;
      return [[-w, -spec.hitTop], [w, -spec.hitTop], [w, 0], [-w, 0]];
    }, (unit) => {
      /*
       * **只有 8 级大乘在动**（七彩流光）。
       *
       * 兵种级注册只是这一类可能动，这里回答这一个此刻在不在动。
       * 不细分的话，场上有任何修士——哪怕是个凡人——棋盘就会每帧重画整屏，
       * 白白烧 CPU（2026-12-12 实测：0 级修士也会被当成动画源）。
       */
      /*
       * **8 级大乘（发光壳）和 9 级渡劫（云是七彩的）都在动。**
       *
       * 9 级必须算进来：它的七彩只在**御空**时画在脚下那团云上
       * （2026-12-12 用户要求的）。不判它的话，渲染层认为这一帧"没人动"，
       * 就不再请求下一帧——云上的七彩会停住，而且看不出是哪一步坏了。
       * 站在地上时多算几帧没有影响（画出来还是同一张图）。
       */
      const r = rankOf({ unit } as never);
      return lookOf(r).glow || r >= 9;
    });
  }

  /*
   * 工人：**普通注册**，不走 `registerAnimatedUnitArt`。
   *
   * 理由：工人是 0 级凡人，画出来永远一样。用会动的那条注册，
   * 棋盘会以为"场上有会动的兵"，每帧重画整屏——白白烧 CPU。
   * （修士那条之所以例外，是因为 8/9 级真的在变色。）
   */
  for (const [id, spec] of Object.entries({ ...WORKER_SPECS, ...BUILDING_SPECS })) {
    registerAngledUnitArt(id, (ctx, opts) => {
      const paint = spec.paint as unknown as (
        c: CanvasRenderingContext2D, o: typeof opts,
      ) => void;
      paint(ctx, opts);
      const w = spec.ringRx * 0.55;
      return [[-w, -spec.hitTop], [w, -spec.hitTop], [w, 0], [-w, 0]];
    });
  }
}

/** 这个 id 有没有修真美术。给调试/预览页用。 */
export function hasCultivationArt(id: string): boolean {
  return Object.hasOwn(CULTIVATOR_SPECS, id) || Object.hasOwn(WORKER_SPECS, id)
    || Object.hasOwn(BUILDING_SPECS, id);
}

/*
 * 这里**故意不在模块末尾自动调用 `registerCultivationArt()`**。
 *
 * 靠副作用注册看起来很省事，但打包器会把"只被 import、导出一个都没用到"的
 * 模块当成没有可观察副作用而整段删掉（2026-12-11 栽过：构建通过、类型通过、
 * 运行时一个修士都不画）。所以由 `src/ui/board.ts` 显式调用。
 */
