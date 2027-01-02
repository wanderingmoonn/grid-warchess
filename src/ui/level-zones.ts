import type { LevelWhen, LevelZone } from '../core/level.ts';
import { activeChallengesOf } from '../core/level-challenges.ts';
import { gridRange } from '../core/grid-label.ts';
import { boardOf, EARTH } from '../core/board.ts';
import type { GameState, PlayerId } from '../core/types.ts';

/** 只画公开目标。不能把所有 enter 都画出来，护送途中的伏兵也用同一种触发条件。 */
export const zoneStyles = {
  arrive: { title: '我方抵达', color: '#006354', icon: '⚑' },
  avoid: { title: '我方禁停', color: '#a33563', icon: '⊘' },
  guard: { title: '拦截敌军', color: '#9a4c0b', icon: '⬟' },
  switch: { title: '触发机关', color: '#5a439e', icon: '◆' },
  tide: { title: '退水', color: '#0e536c', icon: '≈' },
  blast: { title: '落石范围', color: '#8f5219', icon: '✦' },
} as const;

export interface ObjectiveZone {
  kind: keyof typeof zoneStyles;
  label: string;
  zone: LevelZone;
  detail?: string;
}

export function inZone({ x0, x1, y0, y1 }: LevelZone, x: number, y: number): boolean {
  return x >= x0 && x <= x1 && y >= y0 && y <= y1;
}

function entry(when: LevelWhen): Extract<LevelWhen, { kind: 'enter' }> | undefined {
  if ('kind' in when) return when.kind === 'enter' ? when : undefined;
  if ('all' in when) {
    for (const w of when.all) {
      const point = entry(w);
      if (point) return point;
    }
  }
}

/** 读关卡快照里的坐标，不从文案反推。任务达成、错过或撤回时跟随当前局面。 */
export function objectiveZones(s: GameState, me: PlayerId): ObjectiveZone[] {
  const level = s.config.level;
  if (!level || s.winner) return [];
  const zones: ObjectiveZone[] = [];
  const { w, h } = boardOf(s, EARTH);
  const add = (kind: ObjectiveZone['kind'], label: string, zone: LevelZone, detail?: string) => {
    const { x0, y0, x1, y1 } = zone;
    if (![x0, y0, x1, y1].every(Number.isSafeInteger) || x0 < 0 || y0 < 0 ||
      x1 >= w || y1 >= h || x1 < x0 || y1 < y0) return;
    if (zones.some(z => z.kind === kind && z.zone.x0 === zone.x0 && z.zone.y0 === zone.y0 &&
      z.zone.x1 === zone.x1 && z.zone.y1 === zone.y1)) return;
    zones.push({ kind, label, zone, detail });
  };
  for (const goal of level.goals ?? []) {
    if (goal.kind !== 'escort' || goal.seat !== me) continue;
    const label = level.id === 'level:main-ch5-cross' ? '接线房'
      : level.id === 'level:main-ch6-airlift' ? '中继站'
      : level.id === 'level:musou-lantern' ? '东港'
      : level.id === 'level:containment-01-evac' ? '撤离区'
      : level.id === 'level:fantasy-nests' ? (goal.label ?? '龙巢') + ' · 魔龙'
      : level.id === 'level:fantasy-knights' ? '东关 · 皇家骑兵'
      : level.id === 'level:fantasy-funeral' ? '北门 · 真王'
      : (goal.label ?? s.unitTypes[goal.unitType ?? '']?.name ?? '') + '终点';
    add('arrive', label, goal.zone);
  }
  if (!level.events?.length) return zones;
  const fired = (id: string) => s.levelState?.fired.includes(id);
  const active = activeChallengesOf(s);
  for (const event of level.events) {
    if (fired(event.id)) continue;
    if (level.id === 'level:fantasy-tide' && 'kind' in event.when && event.when.kind === 'turn') {
      const shore = event.do.find(d => d.kind === 'terrain');
      if (shore?.kind === 'terrain') {
        const name = event.id === 'east-tide' ? '东滩' : '南滩';
        add('tide', name + ' · 第 ' + event.when.at + ' 轮', shore.zone, '届时变为可通行的浅滩');
      }
    }
    const enter = entry(event.when);
    if (!enter) continue;
    const challenge = active.find(c => c.check?.kind === 'avoidEvent' && c.check.eventId === event.id);
    if (challenge && enter.owner) {
      const limit = enter.type ? '仅限' + (s.unitTypes[enter.type]?.name ?? enter.type) : undefined;
      add(enter.owner === me ? 'avoid' : 'guard', challenge.title, enter.zone, limit);
    } else if (enter.owner === me && (event.id === 'north' || event.id === 'south')) {
      const side = event.id === 'north' ? '北' : '南';
      if (level.id === 'level:fantasy-bells') add('switch', side + '铃', enter.zone, '任一我方单位到达即可敲响');
      if (level.id === 'level:fantasy-knights' && active.some(c => c.id === 'camps')) {
        add('arrive', side + '营 · 国王', enter.zone, '国王亲自到场才算巡营');
      }
    } else if (enter.owner && enter.owner !== me && event.do.some(d => d.kind === 'win' && d.seat === enter.owner)) {
      add('guard', '逃脱口', enter.zone);
    } else if (level.id === 'level:rear-guard' && event.id === 'crossed') {
      add('guard', '桥头警戒', enter.zone);
    } else if (enter.owner === me && level.id === 'level:musou-stonefall') {
      const hit = event.do.find(d => d.kind === 'damage');
      if (hit?.kind === 'damage') {
        const side = event.id === 'stone-north' ? '北' : '南';
        add('switch', side + '石台', enter.zone,
          '敌军在 ' + gridRange(hit.zone) + ' 受 ' + hit.amount + ' 点伤害');
        add('blast', side + '落石区', hit.zone,
          '踩' + side + '石台触发，敌军受 ' + hit.amount + ' 点无视护甲伤害');
      }
    } else if (enter.owner === me && level.id === 'level:musou-lantern' &&
      event.id === 'lantern-bell' && !fired('lantern-patrol')) {
      add('switch', '北汊钟', enter.zone);
    }
  }
  return zones;
}

/** 只遍历外框。边的顺序与棋盘地形顶面的北、东、南、西四段一致。 */
export interface ZoneEdge {
  zone: ObjectiveZone;
  sides: number[];
  badge: boolean;
}

export function objectiveEdges(zones: readonly ObjectiveZone[] | undefined, w: number): Map<number, ZoneEdge[]> {
  const edges = new Map<number, ZoneEdge[]>();
  for (const zone of zones ?? []) {
    const { x0, y0, x1, y1 } = zone.zone;
    const cell = (x: number, y: number) => {
      const sides: number[] = [];
      if (y === y0) sides.push(0);
      if (x === x1) sides.push(1);
      if (y === y1) sides.push(2);
      if (x === x0) sides.push(3);
      const key = y * w + x;
      const list = edges.get(key) ?? [];
      list.push({ zone, sides, badge: x === x0 && y === y0 });
      edges.set(key, list);
    };
    for (let x = x0; x <= x1; x++) {
      cell(x, y0);
      if (y0 !== y1) cell(x, y1);
    }
    for (let y = y0 + 1; y < y1; y++) {
      cell(x0, y);
      if (x0 !== x1) cell(x1, y);
    }
  }
  return edges;
}
