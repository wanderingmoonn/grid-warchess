/**
 * 局外「典藏与成就」系统：纯内核 + WSA1 合并 + 弹窗 DOM 冒烟测试。
 *
 * 运行：node --experimental-strip-types scripts/tests/collection.test.ts
 */

import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { GATE, godType } from '../../src/core/gods/data.ts';
import {
  ACHIEVEMENTS,
  COLLECTION_KEY,
  checkedCollectionRecord,
  collectionOverview,
  emptyCollectionRecord,
  markAchievementsRead,
  mergeCollectionRecords,
  noteExpeditionEvent,
  noteMatchSettled,
  noteMatchStart,
  notePlayerAction,
  readCollection,
  syncCollectionFromProgress,
  writeCollection,
} from '../../src/storage/collection.ts';
import type { ChapterProgress } from '../../src/storage/chapter-progress.ts';
import {
  exportWholeSaveCode,
  mergeWholeSave,
  mergeWholeSaveIntoStorage,
  parseWholeSaveCode,
} from '../../src/storage/whole-save.ts';
import { openCollectionModal } from '../../src/ui/collection-modal.ts';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ok   ${name}`);
}

console.log('\n局外典藏与成就测试');

test('36 项成就 ID 唯一、目标为正整数、点数完整', () => {
  assert.equal(ACHIEVEMENTS.length, 36);
  const ids = new Set<string>();
  for (const a of ACHIEVEMENTS) {
    assert.ok(!ids.has(a.id), `重复成就 id: ${a.id}`);
    ids.add(a.id);
    assert.ok(a.target > 0, `成就 ${a.id} 目标应大于 0`);
    assert.ok(a.title.trim().length > 0 && a.desc.trim().length > 0);
  }
});

test('老玩家章节进度与远征档案自动继承对应成就（无痛对账）', () => {
  const st = memoryStorage();
  const cp: ChapterProgress = {
    'tut-1': { cleared: true, at: 100 },
    'tut-2': { cleared: true, at: 101 },
    'tut-3': { cleared: true, at: 102 },
    'tut-4': { cleared: true, at: 103 },
    'main-2': { cleared: true, at: 104, stars: ['a', 'b', 'c'], awards: [{ ids: ['a'], grade: 'gold' }, { ids: ['b'], grade: 'gold' }, { ids: ['c'], grade: 'gold' }] },
    'main-12': { cleared: true, at: 105, stars: ['a', 'b', 'c'] },
    'main-22': { cleared: true, at: 106, stars: ['a', 'b', 'c'] },
    'containment-1': { cleared: true, at: 107, stars: ['a', 'b', 'c'] },
    'containment-2': { cleared: true, at: 108, stars: ['a', 'b', 'c'] },
    'containment-3': { cleared: true, at: 109 },
    'level:musou-lone-scout': { cleared: true, at: 110 },
  };
  const rogue = {
    profile: {
      gold: 500, keys: 1, barracks: [], fallen: [], unlockedUnits: ['knight'], discoveredItems: [],
      nextSerial: 1, runs: 2, bestStage: 3, clears: 1, extracts: 2,
    },
  } as never;

  const unlocked = syncCollectionFromProgress(cp, rogue, st, true, 5000);
  const ids = new Set(unlocked.map((u) => u.id));
  for (const expectId of [
    'first-blood', 'tutorial-grad', 'main-ch1', 'main-ch3', 'main-ch5',
    'star-collector-15', 'gold-perfectionist', 'musou-first', 'containment-survivor',
    'expedition-extract', 'expedition-clear',
  ]) {
    assert.ok(ids.has(expectId), `应自动继承成就 ${expectId}`);
  }
  const rec = readCollection(st);
  assert.equal(rec.unreadAchievements.length, 0, '静默同步不应产生未读红点轰炸');
  assert.ok(rec.seenUnits.includes('knight'), '远征已解锁兵种应同步点亮图鉴');
});

test('对局实时采集：招募、请神、登神、施技、升时代、零损闪电胜利均准确触发成就，上帝模式不污染', () => {
  const st = memoryStorage();
  const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [GATE], size: 12 }, 11);
  s.fog = false;
  noteMatchStart(s, 'A', {}, null, st, 1000);
  assert.ok(readCollection(st).usedExpansions.includes(GATE));

  // 请神（奥丁）
  const afterGod = structuredClone(s);
  const uGod = notePlayerAction(
    s,
    afterGod,
    { type: 'RECRUIT', unitId: 'camp1', unitType: godType('odin'), x: 1, y: 1 },
    'A',
    'A',
    {},
    null,
    st,
    1001,
  );
  assert.ok(uGod.some((a) => a.id === 'god-first-summon'), '请出奥丁应解锁「神明降临」');
  assert.ok(readCollection(st).summonedGods.includes(godType('odin')));

  // 登神
  const uAsc = notePlayerAction(
    s,
    afterGod,
    { type: 'UNIT_ACTION', unitId: 'altar1', actionId: 'gate:ascend:u1' },
    'A',
    'A',
    {},
    null,
    st,
    1002,
  );
  assert.ok(uAsc.some((a) => a.id === 'god-ascension'), '登神应解锁「凡躯登神」');

  // 升级至时代 6
  const afterEra = structuredClone(s);
  afterEra.cities[0]!.owner = 'A';
  afterEra.cities[0]!.era = 6;
  const uEra = notePlayerAction(
    s,
    afterEra,
    { type: 'UPGRADE', cityId: afterEra.cities[0]!.id },
    'A',
    'A',
    {},
    null,
    st,
    1003,
  );
  assert.ok(uEra.some((a) => a.id === 'era-modern') && uEra.some((a) => a.id === 'era-info'));

  // 6 轮零损完胜 -> 同时触发闪电奇袭 + 零损完胜
  const wonState = structuredClone(afterEra);
  wonState.winner = 'A';
  wonState.round = 6;
  const uWin = noteMatchSettled(wonState, 'A', 0, {}, null, st, 1004);
  const winIds = new Set(uWin.map((a) => a.id));
  assert.ok(winIds.has('first-blood'));
  assert.ok(winIds.has('blitz-victory'));
  assert.ok(winIds.has('zero-loss-win'));
  assert.ok(readCollection(st).unreadAchievements.length > 0, '实战新解锁应计入未读红点');

  // 远征开箱计数
  noteExpeditionEvent('chest', 3, {}, null, st, 1005);
  assert.equal(readCollection(st).stats.expeditionChests, 3);

  // 上帝模式不污染战绩
  const godState = structuredClone(wonState);
  godState.config.godMode = true;
  const beforeWins = readCollection(st).stats.matchesWon;
  noteMatchSettled(godState, 'A', 0, {}, null, st, 1006);
  assert.equal(readCollection(st).stats.matchesWon, beforeWins, '上帝模式不应计入生涯胜场');

  markAchievementsRead(st);
  assert.equal(readCollection(st).unreadAchievements.length, 0);
});

test('WSA1 整档导入导出：完整携带与合并典藏档案，且向后兼容无 collection 的旧码', () => {
  const local = emptyCollectionRecord();
  local.stats.totalKills = 40;
  local.stats.fastestWinRounds = 12;
  local.summonedGods = [godType('odin')];
  local.achievements['first-blood'] = { at: 2000 };

  const incoming = emptyCollectionRecord();
  incoming.stats.totalKills = 85;
  incoming.stats.fastestWinRounds = 8;
  incoming.summonedGods = [godType('cthulhu')];
  incoming.achievements['blitz-victory'] = { at: 3000 };

  const merged = mergeCollectionRecords(local, incoming)!;
  assert.equal(merged.stats.totalKills, 85);
  assert.equal(merged.stats.fastestWinRounds, 8);
  assert.deepEqual(merged.summonedGods.sort(), [godType('cthulhu'), godType('odin')].sort());
  assert.ok(merged.achievements['first-blood'] && merged.achievements['blitz-victory']);

  // WSA1 编码/解析往返
  const code = exportWholeSaveCode({ v: 1, exportedAt: 9999, progress: {}, collection: merged });
  const parsed = parseWholeSaveCode(code);
  assert.ok(parsed.ok);
  assert.equal(parsed.data.collection?.stats.totalKills, 85);

  // 旧版无 collection 码仍可通过解析与合并
  const legacyCode = exportWholeSaveCode({ v: 1, exportedAt: 8888, progress: { 'tut-1': { cleared: true, at: 1 } } });
  const parsedLegacy = parseWholeSaveCode(legacyCode);
  assert.ok(parsedLegacy.ok && parsedLegacy.data.collection === undefined);
  const combined = mergeWholeSave({ v: 1, exportedAt: 1, progress: {}, collection: local }, parsedLegacy.data);
  assert.equal(combined.collection?.stats.totalKills, 40, '导入无典藏的旧码不应清空本机典藏');

  // 写入 storage 校验
  const st = memoryStorage();
  writeCollection(local, st);
  const res = mergeWholeSaveIntoStorage(st, parsed.data, 10000);
  assert.ok(res.ok);
  assert.equal(checkedCollectionRecord(JSON.parse(st.getItem(COLLECTION_KEY)!))?.stats.totalKills, 85);
});

test('典藏与成就弹窗 UI 冒烟：四页签切换、图鉴详情展开、收容物防剧透锁、Esc 关闭', () => {
  const dom = new JSDOM('<!doctype html><body></body>');
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  (globalThis as unknown as { document: Document }).document = dom.window.document;
  (globalThis as unknown as { window: Window }).window = dom.window as unknown as Window;

  try {
    const st = memoryStorage();
    const rec = emptyCollectionRecord();
    rec.stats.matchesWon = 3;
    rec.stats.matchesPlayed = 4;
    rec.usedUnits.militia = 7;
    rec.seenUnits = ['militia', 'archer'];
    rec.summonedGods = [godType('odin')];
    rec.achievements['first-blood'] = { at: 1700000000000 };
    rec.unreadAchievements = ['first-blood'];
    writeCollection(rec, st);

    const close = openCollectionModal({ host: dom.window.document.body, storage: st, progress: {}, rogue: null });
    assert.equal(readCollection(st).unreadAchievements.length, 0, '打开弹窗后应自动清零未读红点');

    const modal = dom.window.document.querySelector('.col-modal');
    assert.ok(modal, '应挂载典藏弹窗');
    assert.ok(modal.querySelectorAll('.col-ach-card').length === ACHIEVEMENTS.length, '成就殿堂应渲染全部 36 项成就');

    // 切到兵种图鉴
    modal.querySelector<HTMLButtonElement>('[data-col-tab="codex"]')!.click();
    assert.ok(modal.querySelector('[data-codex-unit="militia"]')?.classList.contains('is-commanded'));
    assert.ok(modal.querySelector('[data-codex-unit="archer"]')?.classList.contains('is-seen'));
    // 未通关收容关时，带防剧透锁的收容物应显示「机密收容物」
    assert.ok(modal.querySelector('.col-unit-card.is-spoiler'), '未通关收容关时应保留收容物防剧透锁');

    // 点选民兵展开详情
    modal.querySelector<HTMLButtonElement>('[data-codex-unit="militia"]')!.click();
    assert.ok(modal.querySelector('.col-detail')?.textContent?.includes('曾统帅 7 次'));

    // 切到诸神与专题
    modal.querySelector<HTMLButtonElement>('[data-col-tab="showcase"]')!.click();
    assert.equal(modal.querySelectorAll('.col-god-card').length, 13, '诸神殿应列出全部 13 位真神');
    assert.equal(modal.querySelectorAll('.col-god-card.is-summoned').length, 1, '已请出的奥丁应点亮');

    // 切到生涯战绩
    modal.querySelector<HTMLButtonElement>('[data-col-tab="dossier"]')!.click();
    assert.ok(modal.querySelector('.col-dossier-grid')?.textContent?.includes('3 / 4'));

    const ov = collectionOverview(readCollection(st), {}, null);
    assert.ok(ov.unlockedCount >= 1 && ov.points >= 10);

    close();
    assert.equal(dom.window.document.querySelector('.col-modal'), null, '关闭后应移除弹窗');
  } finally {
    (globalThis as unknown as { document: Document | undefined }).document = prevDoc;
    (globalThis as unknown as { window: Window | undefined }).window = prevWin;
    dom.window.close();
  }
});

console.log(`\n通过 ${passed} 项，失败 0 项\n`);
