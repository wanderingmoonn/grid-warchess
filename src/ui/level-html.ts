import { isPseudoUnit } from '../core/config.ts';
import { levelSeats } from '../core/level-deployment.ts';
import { knownUnits } from '../core/level-lint.ts';
import type { LevelDef } from '../core/level.ts';
import { DEFAULT_PLAYER_NAMES as SEAT_NAME } from '../core/setup.ts';
import type { PlayerId } from '../core/types.ts';

/** 关卡面板拼接 HTML 时，正文和双引号包围的属性值都从这里转义。 */
export const esc = (t: string) =>
  t.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));

/** 事件和胜负条件都可引用任意时代的兵种。保留各字段是否允许空选的区别。 */
export function levelOptions(level: LevelDef) {
  const seats = levelSeats(level);
  const catalog = knownUnits(level);
  const unitOptions = Object.values(catalog).filter((d) => !isPseudoUnit(d.id));

  const seatOptions = (cur: PlayerId | undefined, allowAny = false): string =>
    `${allowAny ? `<option value="" ${!cur ? 'selected' : ''}>任何一家</option>` : ''}${seats
      .map((s) => `<option value="${s}" ${cur === s ? 'selected' : ''}>${SEAT_NAME[s] ?? s}</option>`)
      .join('')}`;

  const unitOptionsHtml = (cur: string | undefined, allowAny = false): string =>
    `${allowAny ? `<option value="" ${!cur ? 'selected' : ''}>任何兵种</option>` : ''}${unitOptions
      .map((d) => `<option value="${esc(d.id)}" ${cur === d.id ? 'selected' : ''}>${esc(d.name)}</option>`)
      .join('')}`;

  return { seats, catalog, unitOptions, seatOptions, unitOptionsHtml };
}
