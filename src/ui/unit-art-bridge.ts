/**
 * 轻量兵种美术 ID 解析与画笔桥接层。
 *
 * 目的：切断 `combat-motion.ts` / `unit-thumb.ts` 对 `angled-units.ts`（含全部时代与扩展的
 * Canvas 绘制代码，体积 >1MB）的静态依赖，让首屏入口只加载轻量逻辑，完整兵种美术随斜俯视
 * 棋盘（`angled-board.ts`）异步按需加载；加载完成后通过 `registerUnitArtBridge` 注入画笔。
 */

import type { AngledUnitHitQuad, AngledUnitPaintOpts } from './angled-units.ts';

export interface UnitArtBridge {
  hasAngledUnitArt: (typeId: string) => boolean;
  paintAngledUnit: (ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts) => AngledUnitHitQuad;
}

let bridge: UnitArtBridge | null = null;

export function registerUnitArtBridge(next: UnitArtBridge): void {
  bridge = next;
}

export function getUnitArtBridge(): UnitArtBridge | null {
  return bridge;
}

/**
 * 剥掉变体前缀（与 `unit-variant.ts` 的 `baseUnitType` 同口径；UI 侧不能 import core 的那个）。
 * `#g:` 是旧写法（装备曾派生兵种），保留兼容老存档/旧回放。
 */
export function stripVariantPrefix(type: string): string {
  let t = type;
  for (;;) {
    if (t.startsWith('lv:')) {
      t = t.slice(3).split('@')[0]!;
      continue;
    }
    if (t.startsWith('rg:')) {
      t = t.slice(3).split('@')[0]!;
      continue;
    }
    const g = t.indexOf('#g:');
    if (g > 0) {
      t = t.slice(0, g);
      continue;
    }
    return t;
  }
}

export function resolveAngledUnitArtId(type: string, artId?: string): string {
  const id = artId ?? type;
  if (bridge?.hasAngledUnitArt(id)) return id;
  return id.split('#g:', 1)[0]!.replace(/(?:~[LR]\d+)+$/, '');
}

/**
 * 具体单位的美术 ID 解析（`*:artId` 单位级覆盖 > 兵种 `def.artId` > 剥离变体前缀）。
 */
export function unitArtIdOf(
  type: string,
  defArtId?: string,
  custom?: Record<string, unknown> | null,
): string {
  if (custom) {
    for (const k of Object.keys(custom)) {
      if (k.endsWith(':artId')) {
        const v = custom[k];
        if (typeof v === 'string' && v.length > 0) return v;
      }
    }
  }
  const stripped = stripVariantPrefix(type);
  if (stripped !== type) {
    if (defArtId) return resolveAngledUnitArtId(stripped, defArtId);
    return stripped;
  }
  return resolveAngledUnitArtId(type, defArtId);
}
