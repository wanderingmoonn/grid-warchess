// @ts-nocheck
/**
 * 规则书「涂黑」的规则测试（2026-12-19）。
 *
 * 只钉**规则**，不钉具体文案：
 *   · 条件不满足 → 不显示；全部满足 → 显示；
 *   · 空条件 = 永远锁着；
 *   · 收容扩展的解锁表：第一关只放凝视词条；第二关放增殖蜡像；恐怖老人/不灭孽蜥全锁。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/containment-manual.test.ts`
 */
import { test, assert, stats } from '../support.ts';
import { manualGateOpen, takeUnlockMark } from '../../../src/core/manual-lock.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';
import { CONTAINMENT_TERM_GATES } from '../../../src/core/containment/manual-unlocks.ts';
import { CHAPTERS } from '../../../src/levels/chapters.ts';
import { clearedLevelIds, nodeOfLevel } from '../../../src/core/chapter.ts';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';

/** 用给定通关记录（节点 id 集合）打开生成好的规则书页面，返回 document */
function openManual(html: string, clearedNodes: string[]) {
  const prog = Object.fromEntries(clearedNodes.map((id) => [id, { cleared: true, at: 1 }]));
  return new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'http://localhost/manual-pack-containment.html',
    beforeParse(w) {
      w.localStorage.setItem('warchess:chapter-progress:v1', JSON.stringify(prog));
    },
  }).window.document;
}
const isBlack = (el: Element) => el.classList.contains('m-black');

export function run() {
  console.log('\n规则书涂黑（2026-12-19）');

  test('manualGateOpen：条件里的关卡全部通关才算开', () => {
    const none = new Set<string>();
    assert.equal(manualGateOpen(['a'], none), false, '一个都没通关 → 锁着');
    assert.equal(manualGateOpen(['a', 'b'], new Set(['a'])), false, '缺一个 → 锁着');
    assert.equal(manualGateOpen(['a', 'b'], new Set(['a', 'b'])), true, '全部通关 → 开');
    assert.equal(manualGateOpen(['a'], new Set(['a', 'other'])), true, '多通关别的关不影响');
  });

  test('manualGateOpen：空条件 = 永远锁着（先全黑，等后面的关卡写好再填）', () => {
    const all = new Set(['level:containment-01-evac', 'level:containment-02-wax', 'x']);
    assert.equal(manualGateOpen([], all), false, '空数组永远不开');
    assert.equal(manualGateOpen(undefined, all), false, '没有条件也不开');
  });

  test('clearedLevelIds：进度里存节点 id，按章节表换算成关卡 id', () => {
    const lv1 = 'level:containment-01-evac';
    const hit = nodeOfLevel(CHAPTERS, lv1);
    assert.ok(hit, '收容第一关在章节表里');
    const cleared = new Set([hit.node.id]);
    assert.equal(clearedLevelIds(CHAPTERS, cleared).has(lv1), true, '节点通关 → 对应关卡 id 算通关');
    assert.equal(clearedLevelIds(CHAPTERS, new Set()).size, 0, '没通关 → 空集');
  });

  test('收容第一关：放凝视和状态抗性两条词条，雕像其余（粉末雨、超感知、数值）仍锁着', () => {
    const lv1 = 'level:containment-01-evac';
    const cleared = new Set([lv1]);
    const open = Object.entries(CONTAINMENT_TERM_GATES)
      .filter(([, g]) => manualGateOpen(g, cleared))
      .map(([k]) => k);
    assert.ok(open.includes('ab-statue-gaze'), '第一关通关后凝视词条解锁');
    assert.ok(open.includes('ab-statue-status-resist'), '第一关通关后状态抗性词条解锁（2026-12-19 用户定）');
    for (const k of ['ab-statue-dust', 'ab-super-sense']) {
      assert.equal(manualGateOpen(CONTAINMENT_TERM_GATES[k], cleared), false, `第一关还没有「${k}」，仍锁着`);
    }
    // 雕像的数值列第一关也遇不上：仍锁着
    const statueCols = CONTAINMENT.manualUnlocks?.units?.['statue'] ?? {};
    for (const col of Object.values(statueCols)) {
      assert.equal(manualGateOpen(col, cleared), false, '第一关通关后雕像数值列仍锁着');
    }
    // 第一关只解锁这两条词条：不是整只雕像
    assert.deepEqual(open.sort(), ['ab-statue-gaze', 'ab-statue-status-resist'], '第一关通关后只解锁凝视、状态抗性两条词条');
  });

  test('收容第二关：增殖蜡像整章解锁（词条 + 补充规则）', () => {
    const lv2 = 'level:containment-02-wax';
    const cleared = new Set([lv2]);
    for (const k of ['ab-wax-proliferate', 'ab-wax-assimilate', 'ab-wax-melt-armor']) {
      assert.equal(manualGateOpen(CONTAINMENT_TERM_GATES[k], cleared), true, `第二关通关后「${k}」解锁`);
    }
    /* 补充规则的解锁条件写在 manualNotes 行尾标记里：第二关的蜡像条目都带 LV2 标记 */
    const notes = CONTAINMENT.manualNotes ?? [];
    const waxNotes = notes.filter((raw) => raw.includes('蜡像') && raw.includes('level:containment-02-wax'));
    assert.ok(waxNotes.length > 0, '第二关通关后增殖蜡像的补充规则解锁');
    // 恐怖老人 / 不灭孽蜥仍在锁着（关卡还没写）
    for (const k of Object.keys(CONTAINMENT_TERM_GATES).filter((x) => /elder|lizard/.test(x))) {
      assert.equal(manualGateOpen(CONTAINMENT_TERM_GATES[k], new Set([lv2])), false, `第二关通关后「${k}」仍锁着`);
    }
  });

  test('收容第三关：甜味空气糖 / 万能药瓶的补充规则通关后整条放出来', () => {
    const lv3 = 'level:containment-03-aircandy';
    const cleared = new Set([lv3]);
    const notes = CONTAINMENT.manualNotes ?? [];
    const gateOf = (line: string) => {
      const m = line.match(/<!--\s*unlock:\s*(.*?)\s*-->/);
      return m ? m[1]!.split(/\s+/).filter(Boolean) : undefined; // undefined = 没写标记 = 永远显示
    };
    /* 只看各自的「补充规则」那一行（标题行是 `## 名字`；别把别的条目里顺带提到这两样的句子也算进来） */
    const ruleOf = (key: string) => notes.filter((l) => !l.startsWith('## ') && l.includes(key));
    const potion = ruleOf('万能药瓶');
    const candy = ruleOf('甜味空气糖');
    assert.ok(potion.length > 0 && candy.length > 0, '规则书里有糖和药瓶的补充规则');
    for (const l of [...potion, ...candy]) {
      const g = gateOf(l);
      assert.ok(Array.isArray(g) && g.length > 0, `「${l.slice(0, 20)}…」应带解锁标记（不是永远显示）`);
      assert.equal(manualGateOpen(g, cleared), true, '通关 C-3 后这一条放出来');
      assert.equal(manualGateOpen(g, new Set()), false, '没通关 C-3 前仍锁着');
    }
  });

  test('恐怖老人 / 不灭孽蜥：两关都通了也全部涂黑（还没写对应关卡）', () => {
    const both = new Set(['level:containment-01-evac', 'level:containment-02-wax']);
    const stillLocked = Object.entries(CONTAINMENT_TERM_GATES).filter(
      ([k, g]) => /elder|lizard/.test(k) && !manualGateOpen(g, both),
    );
    assert.ok(stillLocked.length >= 7, '两只收容物的能力词条全部仍锁着');
    const unitGates = CONTAINMENT.manualUnlocks?.units ?? {};
    for (const id of ['horror-elder', 'immortal-lizard']) {
      assert.ok(unitGates[id], `「${id}」的兵种列有锁`);
      for (const g of Object.values(unitGates[id]!)) assert.equal(manualGateOpen(g, both), false, `${id} 两关都通了仍锁`);
    }
  });

  /* ── 生成好的页面：黑块 / 原文按通关记录切换 ─────────────────────── */
  const pageHtml = readFileSync(new URL('../../../public/manual-pack-containment.html', import.meta.url), 'utf8');
  const devHtml = readFileSync(new URL('../../../public/manual-dev-pack-containment.html', import.meta.url), 'utf8');

  test('规则书页面：什么都没通关时，收容物规则全是黑块，不露答案', () => {
    const d = openManual(pageHtml, []);
    assert.equal(d.querySelectorAll('.m-black').length > 0, true, '页面里有黑块');
    assert.equal(d.querySelector('.m-black')?.textContent, '', '黑块里没有任何文字');
    assert.equal(isBlack(d.querySelector('.m-black')!), true, '黑块是黑格元素');
    /* 黑块按字符铺：字数多的规则黑格明显多于字数少的（用户：一个黑格看不出内容量） */
    assert.ok(d.querySelectorAll('p .m-black, li .m-black').length > 20, '逐字涂黑，不是一大段一个格');
    const text = d.body.textContent ?? '';
    assert.equal(text.includes('凝视'), false, '凝视还没解锁（第一关没打）');
    // 注意：鸡人有自己的词条「亡语·留卵」——这里只能断言雕像那条规则特有的别的词（粉末 / 复活）
    assert.equal(text.includes('雕像在被打碎时'), false, '雕像亡语还没解锁');
    assert.equal(text.includes('全场同类蜡像只剩'), false, '增殖蜡像还没解锁');
    assert.equal(d.body.querySelectorAll('template').length > 0, true, '原文留在模板里等解锁');
    /* 标点保留：黑块之间还能看到逗号/句号/冒号（文字、数字才涂） */
    const sample = d.querySelector('.pack-notes li .m-gate');
    assert.ok(sample, '有规则的锁块');
    const rest = sample!.textContent ?? '';
    assert.ok(/[，。：；]/.test(rest), '标点不该被涂黑');
  });

  test('规则书页面：通了第一关 → 只把凝视词条换出来，其余仍是黑块', () => {
    const d = openManual(pageHtml, ['containment-1']);
    const text = d.body.textContent ?? '';
    assert.equal(text.includes('凝视'), true, '凝视词条已显示');
    assert.equal(text.includes('雕像在被打碎时'), false, '雕像亡语仍未解锁');
    assert.equal(text.includes('全场同类蜡像只剩'), false, '蜡像（第二关）仍未解锁');
  });

  test('规则书页面：通了第二关 → 增殖蜡像整章显示', () => {
    const d = openManual(pageHtml, ['containment-2']);
    const text = d.body.textContent ?? '';
    assert.equal(text.includes('全场同类蜡像只剩'), true, '增殖蜡像规则已显示');
    assert.equal(text.includes('同化'), true, '增殖蜡像同化已显示');
    assert.equal(text.includes('雕像在被打碎时'), false, '雕像亡语仍未解锁');
    assert.equal(text.includes('适应'), false, '恐怖老人 / 不灭孽蜥仍未解锁');
  });

  test('规则书页面：通了第三关 → 糖和药瓶的补充规则换出来（没通时是黑块）', () => {
    /* 页面上有两处会提到这两件物品：物品表（介绍文案，不锁）和补充规则（锁）。
     * 要验的是补充规则：数「带 data-gate=containment-3 的 .m-gate 块」有几块。 */
    const count = (doc: Document) => doc.querySelectorAll('.m-gate[data-gate="containment-3"]').length;
    const before = count(openManual(pageHtml, []));
    const after = count(openManual(pageHtml, ['containment-3']));
    assert.ok(before > 0, '没通 C-3 时糖/药瓶的补充规则块还锁着（标着 containment-3 的 gate）');
    assert.equal(after, 0, '通了 C-3 这些块都换出来（还剩 0 块锁着）');
  });

  test('规则书页面：献祭池的补充规则通 C-4 后才放出来；「异常场」哪都看不到', () => {
    const count = (doc: Document, gate: string) => doc.querySelectorAll(`.m-gate[data-gate="${gate}"]`).length;
    /* 没通 C-4：献祭池的补充规则是黑块 */
    const before = openManual(pageHtml, []);
    assert.ok(count(before, 'containment-4') > 0, '没通 C-4 时献祭池补充规则被锁着');
    assert.equal((before.body.textContent ?? '').includes('连续 3 回合没有杀死单位'), false, '没通 C-4 不露献祭池规则正文');
    /* 通了 C-4：这些块都换出来 */
    const after = openManual(pageHtml, ['containment-4']);
    assert.equal(count(after, 'containment-4'), 0, '通了 C-4 献祭池规则解锁');
    assert.equal((after.body.textContent ?? '').includes('连续 3 回合没有杀死单位'), true, '通了 C-4 看得到献祭池机制');
    /* 「异常场」C-4 不涉及：通没通、规则书里都**不出现** */
    for (const doc of [before, after, openManual(pageHtml, ['containment-1', 'containment-2', 'containment-3', 'containment-4'])]) {
      assert.equal((doc.body.textContent ?? '').includes('异常场'), false, '规则书正文不出现「异常场」');
      assert.equal(doc.body.innerHTML.includes('异常场'), false, '连模板里也不留「异常场」原文');
    }
  });

  test('规则书页面：世界规则子条目（半衰期/破晓之时/常态/死亡终结）通关前是黑块，半衰期通 C-5a 才放出', () => {
    const count = (doc: Document, gate: string) => doc.querySelectorAll(`.m-gate[data-gate="${gate}"]`).length;
    const before = openManual(pageHtml, []);
    assert.ok(count(before, 'containment-5a') > 0, '没通 C-5a 时半衰期（标题/引言/补充规则）被锁着');
    assert.ok(count(before, 'containment-5b') > 0, '没通 C-5b 时破晓之时被锁着');
    assert.equal((before.body.textContent ?? '').includes('收入结算之后'), false, '没通 C-5a 不露半衰期正文');
    const after = openManual(pageHtml, ['containment-4', 'containment-5a']);
    assert.equal(count(after, 'containment-5a'), 0, '通了 C-5a 半衰期解锁');
    assert.equal((after.body.textContent ?? '').includes('收入结算之后'), true, '通了 C-5a 看得到半衰期规则');
    assert.ok(count(after, 'containment-5b') > 0, 'C-5b 破晓之时仍锁着（没通）');
    /* 通了 C-5b 才放出破晓之时 */
    const afterB = openManual(pageHtml, ['containment-4', 'containment-5b']);
    assert.equal(count(afterB, 'containment-5b'), 0, '通了 C-5b 破晓之时解锁');
    assert.equal((afterB.body.textContent ?? '').includes('凝胶团块'), true, '通了 C-5b 看得到破晓之时规则');
  });

  test('通 C-6 放出否决人类（鸡人）五条词条 + 整表；没通 C-6 一条都不显示', () => {
    const lv6 = 'level:containment-06-chicken';
    const terms = CONTAINMENT.manualUnlocks?.terms ?? {};
    const abIds = ['chicken-lay', 'chicken-hatch', 'chicken-leave-egg', 'chicken-egg-shell', 'chicken-egg-regen'];
    for (const a of abIds) {
      const g = terms[`ab-${a}`];
      assert.ok(g && g.length > 0, `「${a}」有解锁条件`);
      assert.equal(manualGateOpen(g, new Set([lv6])), true, `通 C-6 后「${a}」解开`);
      assert.equal(manualGateOpen(g, new Set()), false, `没通 C-6「${a}」仍锁着`);
    }
    /* 通关后整表放出：兵种表里那一行的黑块变少（没通时整行都是黑块、字都认不出） */
    const doc = openManual(pageHtml, ['containment-6']);
    const tr = [...doc.querySelectorAll('tr')].find((x) => (x.textContent ?? '').includes('否决人类'));
    assert.ok(tr, '通 C-6 兵种表里有否决人类这一行（名称显示出来）');
    assert.equal(tr.querySelectorAll('.m-black').length, 0, '通 C-6 这一行的名称/数值不再涂黑');
  });

  test('通 C-7 放出现实稳定锚（三条能力 + 补充规则）与巨型海鳗整表；没通 C-7 仍锁着', () => {
    const lv7 = 'level:containment-07-eel';
    const terms = CONTAINMENT.manualUnlocks?.terms ?? {};
    for (const a of ['reality-anchor-aura', 'reality-anchor-cart-aura', 'personal-reality-anchor-aura']) {
      const g = terms[`ab-${a}`];
      assert.ok(g && g.length > 0, `「${a}」有解锁条件`);
      assert.equal(manualGateOpen(g, new Set([lv7])), true, `通 C-7 后「${a}」解开`);
      assert.equal(manualGateOpen(g, new Set()), false, `没通 C-7「${a}」仍锁着`);
    }
    /* 兵种表整表锁：没通 C-7 海鳗那一行有黑块；通了不黑。行用 data-unit 认（m-black 藏在 <template> 里，别按 textContent 找） */
    const blackAndName = (tr: Element | undefined) => ({
      black: tr ? tr.querySelectorAll('.m-black').length : -1,
      gate: tr ? tr.querySelectorAll('[data-gate="containment-7"]').length : -1,
      text: tr ? (tr.textContent ?? '').replace(/\s/g, '') : '',
    });
    /* 页面按**节点 id** 认通关（`containment-7`）；黑块数在通关前后变少、data-gate 的壳解开 */
    const before = [...openManual(pageHtml, []).querySelectorAll('tr[data-unit="giant-eel"]')][0];
    const opened = [...openManual(pageHtml, ['containment-7']).querySelectorAll('tr[data-unit="giant-eel"]')][0];
    assert.ok(opened, '通 C-7 兵种表里有巨型海鳗这一行');
    const b = blackAndName(before);
    const a = blackAndName(opened);
    assert.ok(b.black > 0 && b.gate > 0, '没通 C-7：这一行有涂黑块、挂着 containment-7 锁');
    assert.ok(a.black < b.black, '通 C-7 这一行的黑块变少');
    assert.equal(a.gate, 0, '通 C-7 这一行的锁解开了');
    assert.ok(a.text.includes('巨型海鳗'), '通 C-7 名称显示出来');
  });

  test('通 C-8 放出不灭孽蜥（无限适应 + 四条对策词条 + 补充规则）；没通 C-8 仍锁着', () => {
    const lv8 = 'level:containment-08-lizard';
    const terms = CONTAINMENT.manualUnlocks?.terms ?? {};
    for (const a of ['lizard-adapt', 'lizard-counter-debuff', 'lizard-counter-displace', 'lizard-resist', 'lizard-counter-mind']) {
      const g = terms[`ab-${a}`];
      assert.ok(g && g.length > 0, `「${a}」有解锁条件`);
      assert.equal(manualGateOpen(g, new Set([lv8])), true, `通 C-8 后「${a}」解开`);
      assert.equal(manualGateOpen(g, new Set()), false, `没通 C-8「${a}」仍锁着`);
    }
    const before = [...openManual(pageHtml, []).querySelectorAll('tr[data-unit="immortal-lizard"]')][0];
    const opened = [...openManual(pageHtml, ['containment-8']).querySelectorAll('tr[data-unit="immortal-lizard"]')][0];
    assert.ok(opened, '通 C-8 兵种表里有不灭孽蜥这一行');
    const b = { black: before ? before.querySelectorAll('.m-black').length : -1, gate: before ? before.querySelectorAll('[data-gate="containment-8"]').length : -1 };
    const a = { black: opened.querySelectorAll('.m-black').length, gate: opened.querySelectorAll('[data-gate="containment-8"]').length };
    assert.ok(b.black > 0 && b.gate > 0, '没通 C-8：这一行有涂黑块、挂着 containment-8 锁');
    assert.ok(a.black < b.black && a.gate === 0, '通 C-8 这一行的锁解开');
  });

  test('通 C-5b 放出破晓之时的全部词条（子条目四条能力 + 补充规则）；没通 C-5b 一条都不显示', () => {
    const lv5b = 'level:containment-05b-dawntime';
    const dawn = CONTAINMENT.subRules?.find((r) => r.id === 'dawn-time');
    assert.ok(dawn && (dawn.abilities ?? []).length > 0, '破晓之时子条目带能力词条');
    const terms = CONTAINMENT.manualUnlocks?.terms ?? {};
    for (const a of dawn!.abilities ?? []) {
      const g = terms[`ab-${a.id}`];
      assert.ok(g && g.length > 0, `「${a.id}」有解锁条件（不是永远显示）`);
      assert.equal(manualGateOpen(g, new Set([lv5b])), true, `通 C-5b 后「${a.id}」解开`);
      assert.equal(manualGateOpen(g, new Set()), false, `没通 C-5b「${a.id}」仍锁着`);
    }
    /* 补充规则（manualNotes）：以生成好的页面为准——通 C-5b 后破晓之时整节全文显示，没通时一句都不露 */
    const hasRule = (doc: Document) => (doc.body.textContent ?? '').includes('凝胶团块击杀的非建筑单位');
    assert.equal(hasRule(openManual(pageHtml, [])), false, '没通 C-5b 不露破晓之时补充规则');
    assert.equal(hasRule(openManual(pageHtml, ['containment-5b'])), true, '通 C-5b 破晓之时补充规则全文显示');
    /* 子条目那几条的标记必须指向 C-5b（不能是永远锁、也不能是别的关） */
    for (const raw of dawn!.manualNotes ?? []) {
      const { gate } = takeUnlockMark(raw);
      assert.ok(gate && gate.length > 0, `子条目「${raw.slice(0, 16)}…」应带解锁标记`);
      assert.equal(manualGateOpen(gate, new Set([lv5b])), true, '通 C-5b 子条目这一条放出来');
      assert.equal(manualGateOpen(gate, new Set()), false, '没通 C-5b 仍锁着');
    }
  });

  test('规则书物品表：通 C-3 前万能药瓶整行锁住（含槽位/生效列）；通 C-3 才放出来', () => {
    const row = (doc: Document) => doc.querySelector('tr.item-table tr, tr[data-item="omnipotent-potion"]');
    const before = openManual(pageHtml, []);
    assert.ok(row(before)?.classList.contains('is-locked'), '没通 C-3：物品表里万能药瓶那一行整行锁着');
    assert.equal(row(before)?.textContent?.includes('主动生效') ?? false, false, '锁着的行不露「主动生效」');
    const after = openManual(pageHtml, ['containment-3']);
    assert.ok(!row(after)?.classList.contains('is-locked'), '通了 C-3：万能药瓶那一行放出来');
    assert.ok(row(after)?.textContent?.includes('主动生效'), '放出来后看得到槽位/生效');
    /* 槽位/生效两列不换行（加宽/nowrap 的 CSS 在规则书里） */
    for (const doc of [before, after]) {
      const th = [...doc.querySelectorAll('table.item-table thead th')].map((t) => t.textContent?.trim());
      assert.deepEqual(th, ['名称', '槽位', '生效', '说明']);
    }
    assert.ok(pageHtml.includes('table.item-table th:nth-child(2)'), '物品表有槽位列宽/不换行样式');
  });

  test('规则书页面：两关都通了 → 恐怖老人、不灭孽蜥仍是黑块', () => {
    const d = openManual(pageHtml, ['containment-1', 'containment-2']);
    const text = d.body.textContent ?? '';
    assert.equal(text.includes('适应'), false, '不灭孽蜥仍未解锁');
    assert.equal(text.includes('穿墙'), false, '恐怖老人仍未解锁');
    assert.ok(d.querySelectorAll('.m-black').length > 0, '还有黑块');
  });

  test('规则书兵种表列序：造价之后依次是 血、甲、攻、射、视、移、溅射、特性', () => {
    // 以生成好的 public/manual.html 为准（基础册）：任一张兵种表都要按这个顺序
    const html = readFileSync(new URL('../../../public/manual.html', import.meta.url), 'utf8');
    const d = new JSDOM(html).window.document;
    /* 兵种表：表头首格是「名称」且不是物品表（物品表有自己的 class="item-table" 和「槽位」列） */
    const tables = [...d.querySelectorAll('table')].filter((t) =>
      t.querySelector('thead th')?.textContent === '名称' && !t.classList.contains('item-table'));
    assert.ok(tables.length > 0, '基础册里至少有兵种表');
    const want = ['名称', '图标', '造价', '血', '甲', '攻', '射', '视', '移', '溅射', '特性'];
    for (const t of tables) {
      const got = [...t.querySelectorAll('thead th')].map((th) => th.textContent);
      assert.deepEqual(got, want, '列头顺序应为 造价 → 血甲攻射视移溅射 → 特性');
    }
    // 扩展合册（收容册）带「时代」列，其余顺序一致
    const pack = readFileSync(new URL('../../../public/manual-pack-containment.html', import.meta.url), 'utf8');
    const pd = new JSDOM(pack).window.document;
    const pt = [...pd.querySelectorAll('table')].filter((t) => t.querySelector('thead th')?.textContent === '名称')[0];
    assert.ok(pt, '收容册有兵种表');
    const pgot = [...pt.querySelectorAll('thead th')].map((th) => th.textContent);
    assert.deepEqual(pgot, ['名称', '图标', '时代', '造价', '血', '甲', '攻', '射', '视', '移', '溅射', '特性'], '扩展册同样按新列序');
  });

  test('规则书跟随游戏主题：localStorage 的 warchess:ui=modern 时 html 带 data-ui=modern（浅色则不带）', () => {
    const html = readFileSync(new URL('../../../public/manual.html', import.meta.url), 'utf8');
    // 深色
    const dark = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'http://localhost/manual.html',
      beforeParse(w) {
        w.localStorage.setItem('warchess:ui', 'modern');
      },
    }).window.document.documentElement;
    assert.equal(dark.getAttribute('data-ui'), 'modern', '设置里选了深色（modern）→ 规则书也切到深色');
    // 浅色（legacy 或不存）
    const light = new JSDOM(html, {
      runScripts: 'dangerously',
      url: 'http://localhost/manual.html',
    }).window.document.documentElement;
    assert.equal(light.getAttribute('data-ui'), null, '没选深色 → 规则书保持浅色');
    // 深色样式块确实存在（否则属性挂了也不变样）
    assert.ok(html.includes("[data-ui='modern']"), '深色变量块在页面里');
  });

  test('规则书页面：开发者版不涂黑——一打开就全部可见', () => {
    assert.equal(devHtml.includes('data-gate='), false, '开发版里没有黑块');
    const d = new JSDOM(devHtml, { runScripts: 'dangerously', url: 'http://localhost/manual-dev-pack-containment.html' }).window.document;
    const text = d.body.textContent ?? '';
    assert.equal(text.includes('凝视'), true, '开发版能看到凝视');
    assert.equal(text.includes('雕像在被打碎时'), true, '开发版能看到雕像亡语规则');
    assert.equal(text.includes('适应'), true, '开发版能看到不灭孽蜥');
    assert.equal(text.includes('穿墙'), true, '开发版能看到恐怖老人');
  });
}

if (process.argv[1]?.endsWith('containment-manual.test.ts')) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
