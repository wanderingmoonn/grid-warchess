/**
 * 收容扩展的兵种美术登记表（2026-12-17）。
 *
 * 走 `registerAngledUnitArt`（运行时可注册），不塞进核心 `BUILTIN_UNIT_SPECS`。
 * 和 `cultivation/index.ts`、`dark-turmoil/index.ts` 同一个模式。
 *
 * 目前：恐怖老人（horror-elder）草案。
 */
import type { AngledUnitPainter } from '../angled-units.ts';
import { registerAngledUnitArt } from '../angled-units.ts';
import { paintHorrorElder } from './elder.ts';
import { paintImmortalLizard } from './lizard.ts';

interface Spec {
  paint: AngledUnitPainter;
  ringRx: number;
  ringRy: number;
  hitTop: number;
}

/** 恐怖老人：佝偻、高大（hitTop 26），单人格（ringRx 10.6） */
const ELDER_SPECS: Readonly<Record<string, Spec>> = {
  'horror-elder': { paint: paintHorrorElder as unknown as AngledUnitPainter, ringRx: 10.6, ringRy: 4.6, hitTop: 26 },
  'immortal-lizard': { paint: paintImmortalLizard as unknown as AngledUnitPainter, ringRx: 10.6, ringRy: 4.6, hitTop: 26 },
};

let registered = false;

export function registerContainmentArt(): void {
  if (registered) return;
  registered = true;
  for (const [id, spec] of Object.entries(ELDER_SPECS)) {
    registerAngledUnitArt(id, spec.paint, {
      ringRx: spec.ringRx,
      ringRy: spec.ringRy,
      hitTop: spec.hitTop,
    });
  }
}
