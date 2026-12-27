import { isAiSide } from './ai-meta.ts';
import { campaignTime } from './campaign-time.ts';
import { seatsOf, type GameState, type LogEntry, type PlayerId } from './types.ts';

/** 首页和存档槽同源。只用已写进战报的事实，不能用今天的视野猜上轮看到了什么。 */
export function previousCampaignEvent(s: GameState, room?: { seat: PlayerId; spectator?: boolean } | null): string | undefined {
  const round = s.round;
  if (!s.config || !round || round <= 1 || !campaignTime(s) || !Array.isArray(s.log)) return;
  const order = seatsOf(s);
  // 同屏玩家共用菜单，仅展示公开消息。房间草稿必须以本机席位为准。
  const humans = order.filter(p => !isAiSide(s, p));
  const viewer = room ? room.spectator ? undefined : room.seat : humans.length === 1 ? humans[0] : undefined;
  // 没有轮次标记的消息，只有逐席计数能证明全程按序行动，才取对应区间。
  const index = order.indexOf(s.current);
  const complete = index >= 0 && order.every((p, j) => (s.seatTurn?.[p] ?? 0) === round - Number(j > index)) &&
    s.turn === (round - 1) * order.length + index + 1;
  const end = s.turn - index;
  let best: { priority: number; text: string } | undefined;
  for (let i = s.log.length - 1; i >= 0; i--) {
    const e = s.log[i];
    if (!e || typeof e.text !== 'string' || (e.open !== true && (!viewer || e.player !== viewer))) continue;
    if (e.round !== undefined ? e.round !== round - 1 : !complete || e.turn < end - order.length || e.turn >= end) continue;
    const item = notable(e, s.players[e.player]?.name ?? e.player);
    if (item && (!best || item.priority > best.priority)) best = item;
  }
  return best ? `上轮 · ${best.text}` : undefined;
}

function notable(e: LogEntry, side: string) {
  const text = e.text;
  // 同城在同一轮先破后修时，同等优先级保留较晚的消息。不能把公开的“归你”照抄给对手。
  const rebuilt = /重建，([A-Z]+\d+) 归你/.exec(text);
  if (rebuilt) return { priority: 5, text: `${side}重建 ${rebuilt[1]}` };
  const fallen = /^([A-Z]+\d+) 被攻破/.exec(text);
  if (fallen) return { priority: 5, text: `${fallen[1]} 城被攻破` };
  const wall = /命中 ([A-Z]+\d+)，城墙损失 (\d+) 点耐久/.exec(text);
  if (wall) return { priority: 4, text: `${wall[1]} 城损失 ${wall[2]} 耐久` };
  const raised = /^城市 ([A-Z]+\d+) 升级到「([^」]+)」/.exec(text);
  if (raised) return { priority: 3, text: `${raised[1]} 升至${raised[2]}` };
  if (text.includes('被消灭') || text.includes('被炮火波及消灭')) return { priority: 2, text };
  if (text.includes('产出了')) return { priority: 1, text };
  return undefined;
}
