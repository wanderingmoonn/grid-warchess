/**
 * 生成肉鸽内容总表（藏品 / 临时增益 / 事件 / 休整 / 试炼）。
 *
 *   npm run rogue:content
 *
 * 数值不是手抄的：事件用真实的 `applyEffect(..., { scaleGold: true })` 跑一遍再 diff，
 * 休整/决议用 `restOptions` / `decisionOptions` 的同一套换算，所以表里的数和游戏里一致。
 * 输出 `docs/ROGUELIKE-CONTENT.md` 与 `docs/肉鸽内容表.tsv`。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DECISIONS, EVENTS, RELICS, REST_OPTIONS, TRIALS, WORLDS, unitName } from '../src/roguelike/data.ts';
import {
  applyEffect,
  choiceHint,
  decisionOptions,
  relicDesc,
  restOptions,
  shopStock,
  startRun,
} from '../src/roguelike/run.ts';
import type { Rng } from '../src/roguelike/rng.ts';
import type { Effect, LayerId, RunState } from '../src/roguelike/types.ts';

const LAYERS: LayerId[] = [1, 2, 3];
const CN = ['一', '二', '三'];

/** 恒定随机：`v` 决定 risk 走哪一岔（0 = 必赢，0.999 = 必输）；`rotate` 用来把抽三的池子转一圈 */
function stubRng(v: number, rotate = 0): Rng {
  return {
    next: () => v,
    int: (n) => (v < 0.5 ? 0 : Math.max(0, n - 1)),
    pick: (list) => list[v < 0.5 ? 0 : list.length - 1] as never,
    shuffle: <T,>(list: T[]): T[] => {
      const n = rotate % Math.max(1, list.length);
      const out = [...list.slice(n), ...list.slice(0, n)];
      list.length = 0;
      list.push(...out);
      return list;
    },
    // 桩随机没有"状态"可存（它只用来跑一遍文案，不参与存档）
    state: () => 0,
  };
}

function baseRun(layer: LayerId): RunState {
  const run = startRun(1234, 'frontier');
  run.layer = layer;
  run.clock = 4;
  run.gold = 100000; // 表里要的是"标价"，别让"买不起"把它挡掉
  return run;
}

const armyMap = (run: RunState): Map<string, number> => {
  const m = new Map<string, number>();
  for (const a of run.army) m.set(a.type, (m.get(a.type) ?? 0) + a.count);
  return m;
};

/** 队伍变化只写差值：`戈兵−1、机枪队+1` */
function armyDelta(before: RunState, after: RunState): string {
  const a = armyMap(before);
  const b = armyMap(after);
  const parts: string[] = [];
  for (const [type, n] of b) {
    const d = n - (a.get(type) ?? 0);
    if (d > 0) parts.push(`${unitName(type)}+${d}`);
  }
  for (const [type, n] of a) {
    const d = (b.get(type) ?? 0) - n;
    if (d < 0) parts.push(`${unitName(type)}−${Math.abs(d)}`);
  }
  return parts.join('、');
}

/**
 * 跑一条效果，返回这一层的真实结算文案。
 *
 * `addByClock` / `world` / `pack` 这三样 `applyEffect` 不写成"钱/兵/藏品"，
 * 所以在跑之前摘出来，单独写成一句话——否则史线事件会显示成"无事发生"，
 * 而 `addByClock` 会按桩随机的固定值塞一个具体兵名（那一格就假了）。
 */
function describe(effect: Effect, layer: LayerId, win: boolean, scaleGold: boolean): string {
  const { addByClock, world, pack, ...rest } = effect;
  const run = baseRun(layer);
  const before = JSON.parse(JSON.stringify(run)) as RunState;
  applyEffect(run, rest as Effect, stubRng(win ? 0 : 0.999), { scaleGold });
  const parts: string[] = [];
  const dg = run.gold - before.gold;
  if (dg !== 0) parts.push(`${dg > 0 ? '+' : '−'}${Math.abs(dg)} 金`);
  const diff = armyDelta(before, run);
  if (diff) parts.push(diff);
  if (run.relics.length > before.relics.length) parts.push('藏品 +1');
  const names: Array<[keyof typeof run.buffs, string]> = [
    ['atk', '攻击'],
    ['armor', '护甲'],
    ['hp', '生命'],
    ['move', '移动'],
    ['enemyCut', '敌军人数'],
  ];
  for (const [k, label] of names) {
    const d = run.buffs[k] - before.buffs[k];
    if (d !== 0) parts.push(`下一战${label} ${d > 0 ? '+' : ''}${d}`);
  }
  if (world?.lock) parts.push(`史线锁定：${WORLDS[world.lock].name}`);
  if (world?.ban) parts.push(`史线排斥：${WORLDS[world.ban].name}`);
  if (addByClock) parts.push(`按钟抽 ${addByClock.count} 个「${WORLDS[addByClock.world].name}」兵（钟越靠后越可能高代）`);
  if (pack) parts.push(`解锁扩展 ${pack}`);
  return parts.join('；') || '无事发生';
}

/* ------------------------------------------------------------------ 藏品 */

const same = (a: string, b: string, c: string): boolean => a === b && b === c;

const relicRows = RELICS.map((r) => {
  const cell = (layer: LayerId): string =>
    relicDesc(r.id, layer)
      .replace(/^我军全体/, '')
      .replace(/^每场战斗敌人/, '敌人');
  const raw = [cell(1), cell(2), cell(3)];
  const keep = same(raw[0] as string, raw[1] as string, raw[2] as string);
  return {
    id: r.id,
    name: r.name,
    values: raw,
    l1: raw[0] as string,
    l2: keep ? '同左' : (raw[1] as string),
    l3: keep ? '同左' : (raw[2] as string),
    base: r.price ?? 200,
    price: Math.round((r.price ?? 200) * 1.15),
    note: r.desc,
  };
});

/* ------------------------------------------------------------------ 决议 */

const decisionRows = DECISIONS.map((d) => {
  const hintAt = (layer: LayerId): string => {
    const run = baseRun(layer);
    for (let rot = 0; rot < DECISIONS.length; rot += 1) {
      const hit = decisionOptions(run, stubRng(0.5, rot)).find((o) => o.id === d.id);
      if (hit) return hit.hint;
    }
    return d.hint;
  };
  return { id: d.id, label: d.label, l1: hintAt(1), l2: hintAt(2), l3: hintAt(3) };
});

/* ------------------------------------------------------------------ 事件 */

interface ChoiceRow {
  eventId: string;
  eventTitle: string;
  body: string;
  story: boolean;
  label: string;
  hint: string;
  l1: string;
  l2: string;
  l3: string;
  hasRisk: boolean;
}
const choiceRows: ChoiceRow[] = [];
for (const ev of EVENTS) {
  for (const c of ev.choices) {
    const at = (layer: LayerId): string => {
      // 史线事件只出现在第一层（`story` 事件不进二三层的事件池），二三层写"不出现"更诚实
      if (ev.story && layer !== 1) return '—（只第一层出现）';
      return c.effect.risk
        ? `赢：${describe(c.effect, layer, true, true)} ／ 输：${describe(c.effect, layer, false, true)}`
        : describe(c.effect, layer, true, true);
    };
    choiceRows.push({
      eventId: ev.id,
      eventTitle: ev.title,
      body: ev.body ?? '',
      story: !!ev.story,
      label: c.label,
      hint: choiceHint(c, baseRun(1)),
      l1: at(1),
      l2: at(2),
      l3: at(3),
      hasRisk: !!c.effect.risk,
    });
  }
}

/* ------------------------------------------------------------------ 休整 */

const restRows = REST_OPTIONS.map((o) => {
  const at = (layer: LayerId): string => {
    const run = baseRun(layer);
    for (let rot = 0; rot < REST_OPTIONS.length; rot += 1) {
      const hit = restOptions(run, stubRng(0.5, rot)).find((x) => x.id === o.id);
      if (hit) return hit.sub;
    }
    return o.hint;
  };
  return { id: o.id, label: o.label, l1: at(1), l2: at(2), l3: at(3) };
});

/* ------------------------------------------------------------------ 商店补给 */

const supplyRow = (layer: LayerId): { sub: string; price: number } => {
  const run = baseRun(layer);
  const item = shopStock(run, stubRng(0.5, 0)).find((x) => x.id === 'buy-supply');
  return { sub: item?.sub ?? '', price: item?.price ?? 0 };
};

/* ------------------------------------------------------------------ 输出 */

const lines: string[] = [];
const push = (s = ''): void => {
  lines.push(s);
};

push('# 肉鸽 2.0 内容总表（2026-11-29）');
push();
push('> 这张表由 `npm run rogue:content`（`scripts/rogue-content.ts`）从代码跑出来，**数值就是游戏里的数值**，不是手抄的。');
push('> "第一层/第二层/第三层"三列已经是换算后的实际值；改数据后重跑生成器即可刷新。');
  push('> Excel 版：同一条命令还会写 `docs/肉鸽内容表.xlsx`——那是**参数表**（一个字段一列、全是数字），要改设计就用它；本文是"改完长什么样"。');
push();
push('## 〇、层系数（所有"对不上"的数值都是它们造成的）');
push();
push('| 系数 | 第一层 | 第二层 | 第三层 | 用在哪 |');
push('|---|---|---|---|---|');
push('| `PRICE_SCALE` 钱 | ×1 | ×4 | ×9 | 事件里的金币、休整的募饷、商店兵价 |');
push('| `BUFF_SCALE` 攻/甲/血 | ×1 | ×2 | ×4 | 下一战 +攻/+甲/+血（补给、决议），以及决议「买通」的花费 |');
push('| 藏品（比例） | +10% | +10% | +10% | 攻 / 甲 / 血：比例不随层变，三层同一个强度 |');
push();
push('移动、减兵、破城、敌军掉血**不参与**层换算（它们是节奏或百分比）；藏品的攻/甲/血也是比例，不参与。');
  push();
  push('「买通」的花费走 `BUFF_SCALE`（1:2:4）而不是钱的水位：它买的是“敌人少 2 个兵”，这件事不随层涨价。');
push();
push(`## 一、藏品（${RELICS.length} 件）`);
push();
push('售价 = 基准价 × 1.15（再乘商店折扣），**不随层上涨**；攻/甲/血是**比例**（+10% 在任何一层都是 +10%），其他效果（每层金、破城、折扣）本来就与层无关。');
push();
push('| ID | 名称 | 第一层 | 第二层 | 第三层 | 基准价 | 售价 | 原始文案（代码里的 desc） |');
push('|---|---|---|---|---|---|---|---|');
for (const r of relicRows) {
  push(`| \`${r.id}\` | ${r.name} | ${r.l1} | ${r.l2} | ${r.l3} | ${r.base} | ${r.price} | ${r.note} |`);
}
push();
push('## 二、临时增益（只影响下一场，战后清零）');
push();
push(`### 2.1 临战决议（层末 boss 前抽 3 出 1，共 ${DECISIONS.length} 条）`);
push();
push('| ID | 名称 | 第一层 | 第二层 | 第三层 |');
push('|---|---|---|---|---|');
for (const d of decisionRows) {
  push(`| \`${d.id}\` | ${d.label} | ${d.l1} | ${d.l2} | ${d.l3} |`);
}
push();
push('### 2.2 商店补给');
push();
push('| 层 | 效果 | 价格 |');
push('|---|---|---|');
for (const layer of LAYERS) {
  const s = supplyRow(layer);
  push(`| 第${CN[layer - 1]}层 | ${s.sub} | ${s.price} 金 |`);
}
push();
push('> 效果与价格都按 `BUFF_SCALE` 走（花 1 倍钱买 1 倍效果），所以它是"钱多到没处花"的出口，不是主要成长线。');
push();
push(`## 三、事件（${EVENTS.length} 条 / ${choiceRows.length} 个选项）`);
push();
push('金币按 ×1/×4/×9 换算；「买兵」的负数再夹一道「不超过 0.9 × 兵价」的上限（所以有的选项实际比提示文案便宜）。');
  push('带赌博的选项写成「赢：… ／ 输：…」，两栏都是**净变化**（已经把先付的那笔算进去）。');
push();
for (const ev of EVENTS) {
  const rows = choiceRows.filter((r) => r.eventId === ev.id);
  push(`### ${ev.title} \`${ev.id}\``);
  push();
  push(`> ${ev.body}`);
  push();
  push('| 选项 | 提示文案 | 第一层实际 | 第二层实际 | 第三层实际 |');
  push('|---|---|---|---|---|');
  for (const r of rows) {
    push(`| ${r.label} | ${r.hint} | ${r.l1} | ${r.l2} | ${r.l3} |`);
  }
  push();
}
push(`## 四、休整房（${REST_OPTIONS.length} 选 3）`);
push();
push('| ID | 名称 | 第一层 | 第二层 | 第三层 |');
push('|---|---|---|---|---|');
for (const r of restRows) {
  push(`| \`${r.id}\` | ${r.label} | ${r.l1} | ${r.l2} | ${r.l3} |`);
}
push();
push('## 五、史线试炼（第一层，另一扇门是普通战斗）');
push();
push('| ID | 史线 | 标题 | 敌方编成 | 奖励兵 |');
push('|---|---|---|---|---|');
for (const t of TRIALS) {
  push(
    `| \`${t.id}\` | ${t.world} | ${t.title} | ${t.enemy.map((x) => unitName(x)).join('、')} | ${t.reward
      .map((x) => unitName(x))
      .join('、')} |`,
  );
}
push();
push('## 六、奖励与价格口径（调数值时要一起看的）');
push();
push('| 项 | 口径 |');
push('|---|---|');
push('| 战斗奖励 | 三选一：本层兵 ×1（或 ×2，攻坚）／约 1.15 个兵价的金 ／ 下一战攻击 +10%（比例，不随层） |');
push('| 精英奖励 | 兵 ×3 ／ 约 3.3 个兵价的金 ／ 兵 ×1 ＋ 藏品 |');
push('| 层末 | 全给：藏品 + 本层高级兵 ×1 + 等价钱 + 下一层的入门兵 ×1 |');
push('| 商店兵价 | 造价 × 1.15 ×（1−折扣）×（1 +（层−1）× 8%） |');
push('| 商店刷新 | 40 × 层系数 |');
push('| 战利品选兵 | 在"本层最强一档"里随机（≥最强×0.62、至少 4 个候选），最近 3 个降权 |');
push();
const ROOT = path.resolve(import.meta.dirname, '..');
fs.writeFileSync(path.join(ROOT, 'docs/ROGUELIKE-CONTENT.md'), lines.join('\n'), 'utf-8');

/* TSV：一行一个可调项，粘到 Excel 直接改 */
const tsv: string[] = [];
const row = (...cells: Array<string | number>): void => {
  tsv.push(cells.map((c) => String(c).replace(/\t/g, ' ')).join('\t'));
};
row('分类', 'ID', '名称', '子项/选项', '提示文案', '第一层实际', '第二层实际', '第三层实际', '基准价/备注');
for (const r of relicRows) row('藏品', r.id, r.name, '', r.note, r.l1, r.l2, r.l3, `${r.base}/${r.price}`);
for (const d of decisionRows) row('临时增益·决议', d.id, d.label, '', '', d.l1, d.l2, d.l3, '');
for (const layer of LAYERS) {
  const s = supplyRow(layer);
  row('临时增益·补给', 'supply', `随军补给（第${CN[layer - 1]}层）`, '', s.sub, '', '', '', s.price);
}
for (const c of choiceRows) row('事件', c.eventId, c.eventTitle, c.label, c.hint, c.l1, c.l2, c.l3, c.hasRisk ? '有赌博' : '');
for (const r of restRows) row('休整', r.id, r.label, '', '', r.l1, r.l2, r.l3, '');
for (const t of TRIALS) {
  row('试炼', t.id, t.title, t.enemy.map(unitName).join('、'), t.sub, '', '', '', t.reward.map(unitName).join('、'));
}
fs.writeFileSync(path.join(ROOT, 'docs/肉鸽内容表.tsv'), tsv.join('\n'), 'utf-8');

/*
 * 同一份数据再导一份 JSON：`scripts/rogue-content-xlsx.mjs` 用它建 Excel。
 * 只写中间产物 `.tmp/content.json`，不进版本库——xlsx 才是交付物。
 */
fs.mkdirSync(path.join(ROOT, '.tmp'), { recursive: true });
const contentJson = {
  meta: { generated: new Date().toISOString().slice(0, 10) },
  /*
   * 原始参数（未换算）：Excel 的参数表要用这一份，一个字段一列，方便直接改数。
   * 上面那些 `l1/l2/l3` 是"玩家看到的样子"，这里是"代码里的样子"。
   */
  raw: {
    relics: RELICS.map((r) => ({ id: r.id, name: r.name, price: r.price ?? 200, effect: r.effect, desc: r.desc })),
    decisions: DECISIONS.map((d) => ({
      id: d.id,
      label: d.label,
      hint: d.hint,
      cost: d.cost ?? 0,
      atk: d.atk ?? 0,
      hp: d.hp ?? 0,
      armor: d.armor ?? 0,
      move: d.move ?? 0,
      enemyCut: d.enemyCut ?? 0,
      cityDamage: d.cityDamage ?? 0,
      defenseDamage: d.defenseDamage ?? 0,
      enemyHp: d.enemyHp ?? 0,
      tempUnits: d.tempUnits ?? 0,
    })),
    supply: { hp: 6, armor: 1, base: 110 },
    worlds: Object.fromEntries(Object.entries(WORLDS).map(([id, w]) => [id, w.name])),
    events: EVENTS.map((e) => ({
      id: e.id,
      title: e.title,
      choices: e.choices.map((c) => ({ label: c.label, hint: c.hint ?? '', effect: c.effect })),
    })),
  },
  relics: relicRows.map((r) => ({
    id: r.id,
    name: r.name,
    values: r.values,
    base: r.base,
    price: r.price,
    note: r.note,
  })),
  decisions: decisionRows,
  supply: LAYERS.map((layer) => {
    const s = supplyRow(layer);
    return { id: 'supply', layer, name: '随军补给', effect: s.sub, price: s.price };
  }),
  events: choiceRows,
  rests: restRows,
  trials: TRIALS.map((t) => ({
    id: t.id,
    name: t.title,
    world: t.world,
    enemy: t.enemy.map((x) => unitName(x)).join('、'),
    reward: t.reward.map((x) => unitName(x)).join('、'),
    sub: t.sub,
  })),
};
fs.writeFileSync(path.join(ROOT, '.tmp/content.json'), JSON.stringify(contentJson, null, 1), 'utf-8');

console.log(`写好了：docs/ROGUELIKE-CONTENT.md（${lines.length} 行）、docs/肉鸽内容表.tsv（${tsv.length} 行）、.tmp/content.json`);
