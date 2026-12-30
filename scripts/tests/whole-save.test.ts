// @ts-nocheck
/**
 * 整份存档导出 / 合并导入（2026-12-16）：
 *   · 导出码带版本前缀 + 校验和，坏码 / 截断码要被拒；
 *   · 导入是**合并**不是覆盖：挑战并集、材质取高、回合与损兵取小、别的节点不动；
 *   · 远征搜掠按粗粒度合并（数值取大、数组并集、进行中的 run 优先本机）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/whole-save.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import {
  exportWholeSaveCode,
  inspectProgressExport,
  parseWholeSaveCode,
  readWholeSave,
  loadProgressBackup,
  mergeWholeSave,
  mergeWholeSaveIntoStorage,
  mergeChapterProgress,
  mergeNodeRecordsForTest,
  WHOLE_SAVE_PREFIX,
  WHOLE_SAVE_BACKUP_KEY,
} from '../../src/storage/whole-save.ts';
import { markCleared, readProgress, PROGRESS_KEY, writeProgress } from '../../src/storage/chapter-progress.ts';
import { emptyProfile, parseProfile, PROFILE_KEY } from '../../src/core/roguelike/profile.ts';
import { newRun } from '../../src/core/roguelike/run-state.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { levelById, applyLevelToConfig } from '../../src/core/level.ts';
import { listSlots, readSlot, resumableLocalSlot, slotAsExportText, slotStorageKey, writeSlotText, SLOTS_META_KEY } from '../../src/storage/save-slots.ts';
import { ROGUE_PROGRESS_KEY } from '../../src/storage/rogue.ts';
import { checkedRoomTransfer, rememberedRooms, recoverRooms, seatStorageKey } from '../../src/storage/room-memory.ts';
import { appChannel } from '../../src/core/channel.ts';

function base(uid: string, serial: number) {
  return parseProfile(JSON.stringify({ ...emptyProfile(), barracks: [{ uid, type: 'militia', hp: 10, serial, cardLv: 0 }] }));
}

function mem(): Storage {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => { m.clear(); },
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  } as Storage;
}

export function run() {
  test('导出码：带 WSA1 前缀与校验和，能原样读回来；截断/改一个字符要被拒', () => {
    const data = { v: 1, exportedAt: 123, progress: { 'main-1': { cleared: true, at: 1, turns: 8, stars: ['a'] } } };
    const code = exportWholeSaveCode(data);
    assert.ok(code.startsWith(WHOLE_SAVE_PREFIX), '要以 WSA1: 开头');
    const back = parseWholeSaveCode(code);
    assert.equal(back.ok, true);
    assert.equal(back.ok && back.data.progress['main-1'].turns, 8);
    // 截断：校验和不对 → 拒
    const cut = code.slice(0, -4);
    const r1 = parseWholeSaveCode(cut);
    assert.equal(r1.ok, false, '截断的码要被拒');
    // 乱内容 → 拒
    assert.equal(parseWholeSaveCode('hello').ok, false);
    assert.equal(parseWholeSaveCode('WSA1:abcd:00000000').ok, false);
  });

  test('合并：挑战并集、星级材质取高、回合/损兵取小；本机有而导入没有的节点保留', () => {
    const local = markCleared({}, 'main-1', { turns: 30, myLosses: 5, earnedStars: ['a', 'b'] }, 100);
    const incoming = markCleared({}, 'main-1', { turns: 20, myLosses: 3, earnedStars: ['a', 'b', 'c'] }, 200);
    const merged = mergeChapterProgress(local, incoming);
    const rec = merged['main-1'];
    assert.deepEqual([...rec.stars].sort(), ['a', 'b', 'c'], '挑战取并集');
    assert.equal(rec.turns, 20, '回合取更小的（更好的成绩）');
    assert.equal(rec.myLosses, 3, '损兵取更小的');
    // 材质取高：本机 a/b 银，导入 a/b/c 金 → 三颗金星
    assert.deepEqual(rec.awards, [
      { ids: ['a'], grade: 'gold' }, { ids: ['b'], grade: 'gold' }, { ids: ['c'], grade: 'gold' },
    ]);
    // 其它节点不动：本机独有节点保留
    const local2 = { ...local, 'main-9': { cleared: true, at: 1, turns: 5, stars: ['x'] } };
    const m2 = mergeChapterProgress(local2, incoming);
    assert.ok(m2['main-9'], '本机独有的节点不能被导入抹掉');
    assert.equal(m2['main-9'].turns, 5);
  });

  test('合并：低级不顶高级——本机金星、导入铜星，结果还是金', () => {
    const local = markCleared({}, 'main-1', { earnedStars: ['a', 'b', 'c'] }, 100); // 一次 3 项 = 三金
    // 导入这份：三条各一颗铜（老式 awards）
    const incoming = {
      'main-1': {
        cleared: true, at: 200, turns: 99,
        stars: ['a', 'b', 'c'],
        awards: [{ ids: ['a'], grade: 'bronze' }, { ids: ['b'], grade: 'bronze' }, { ids: ['c'], grade: 'bronze' }],
      },
    };
    const merged = mergeChapterProgress(local, incoming);
    assert.deepEqual(merged['main-1'].awards.map((a) => a.grade), ['gold', 'gold', 'gold'], '金星不能被铜星顶掉');
    assert.equal(merged['main-1'].turns, 99, '只有导入那份记了回合，取它');
  });

  test('整份导入：先备份本机档，再合并写回；写之前本机的都还在', () => {
    const st = mem();
    writeProgress(st, markCleared({}, 'main-1', { turns: 12, earnedStars: ['a'] }, 50), PROGRESS_KEY);
    const run = newRun(123, { allowRestart: true });
    st.setItem(ROGUE_PROGRESS_KEY, JSON.stringify({ profile: { ...base('b1', 1), gold: 100, bestStage: 2 }, run }));
    const incoming = {
      v: 1, exportedAt: 999,
      progress: { ...markCleared({}, 'main-1', { turns: 9, earnedStars: ['a', 'b'] }, 60), 'main-2': { cleared: true, at: 1, turns: 7, stars: ['c'] } },
      rogue: { profile: { ...base('b2', 2), gold: 500, bestStage: 3, contractRefreshes: 2 }, run: null },
    };
    const res = mergeWholeSaveIntoStorage(st, incoming);
    assert.equal(res.ok, true);
    // 备份键在
    const backup = JSON.parse(st.getItem(WHOLE_SAVE_BACKUP_KEY));
    assert.equal(backup.progress['main-1'].turns, 12, '备份里是合并前的本机档');
    // 合并结果
    const after = readProgress(st, PROGRESS_KEY);
    assert.equal(after['main-1'].turns, 9, '回合取小');
    assert.deepEqual([...after['main-1'].stars].sort(), ['a', 'b'], '挑战并集');
    assert.ok(after['main-2'], '导入独有的节点也收下');
    // 远征搜掠：数值取大、数组并集、本机有 run 时不动 run
    const rogue = JSON.parse(st.getItem(ROGUE_PROGRESS_KEY));
    assert.equal(rogue.profile.gold, 500, '金币取大');
    assert.equal(rogue.profile.bestStage, 3, '最远关取大');
    assert.deepEqual(rogue.profile.barracks.map(u => u.uid).sort(), ['b1', 'b2'], '兵营并集');
    assert.equal(rogue.run.seed, run.seed, '本机有进行中的 run，保留本机的');
    assert.equal(rogue.profile.contractRefreshes, incoming.rogue.profile.contractRefreshes);
    const original = loadProgressBackup(st);
    assert.ok(mergeWholeSaveIntoStorage(st, incoming).ok);
    assert.deepEqual(readWholeSave(st).rogue, rogue, '重复导入不可复制兵员');
    assert.ok(mergeWholeSaveIntoStorage(st, original, Date.now(), true).ok);
    assert.deepEqual(readWholeSave(st, original.exportedAt), original);
  });

  test('readWholeSave 读 localStorage：有章节进度和肉鸽进度', () => {
    const st = mem();
    writeProgress(st, markCleared({}, 'main-1', { turns: 12, earnedStars: ['a'] }, 50), PROGRESS_KEY);
    st.setItem(ROGUE_PROGRESS_KEY, JSON.stringify({ profile: { ...emptyProfile(), gold: 100 }, run: null }));
    const data = readWholeSave(st, 1000);
    assert.equal(data.v, 1);
    assert.equal(data.progress['main-1'].turns, 12);
    assert.ok(data.rogue);
  });

  test('进度导入在任一键写满后回退原档，坏字段即使带有效校验也不接受', () => {
    const incoming = { v: 1, progress: markCleared({}, 'new', {}), rogue: { profile: emptyProfile(), run: null } };
    for (const key of [WHOLE_SAVE_BACKUP_KEY, PROGRESS_KEY, ROGUE_PROGRESS_KEY]) {
      const st = mem();
      writeProgress(st, markCleared({}, 'old', { earnedStars: ['a'] }));
      const old = st.getItem(PROGRESS_KEY);
      st.setItem(WHOLE_SAVE_BACKUP_KEY, 'previous');
      const set = st.setItem;
      st.setItem = (k, value) => { if (k === key) throw Error('quota'); set(k, value); };
      assert.equal(mergeWholeSaveIntoStorage(st, incoming).ok, false);
      assert.equal(st.getItem(PROGRESS_KEY), old);
      assert.equal(st.getItem(WHOLE_SAVE_BACKUP_KEY), 'previous');
      assert.equal(st.getItem(ROGUE_PROGRESS_KEY), null);
    }
    for (const bad of [{ progress: [] }, { progress: { x: { cleared: true, stars: 5 } } }, { rogue: { profile: {}, run: [] } }]) {
      assert.equal(parseWholeSaveCode(exportWholeSaveCode({ ...incoming, ...bad })).ok, false);
    }
  });

  test('空设备能恢复旧版远征和章节，进度码不夹带棋局，损坏的本机原件拒绝覆盖', () => {
    const source = mem(), target = mem();
    source.setItem(PROFILE_KEY, JSON.stringify({ ...emptyProfile(), v: 1, gold: 567 }));
    source.setItem(PROGRESS_KEY, JSON.stringify({ old: { cleared: true, stars: ['a'] } }));
    source.setItem(slotStorageKey(0), 'unrelated');
    const decoded = parseWholeSaveCode(exportWholeSaveCode(readWholeSave(source)));
    assert.ok(decoded.ok);
    assert.ok(mergeWholeSaveIntoStorage(target, decoded.data).ok);
    assert.deepEqual(readWholeSave(target).progress, readWholeSave(source).progress);
    assert.equal(readWholeSave(target).rogue.profile.gold, 567);
    assert.equal(target.getItem(slotStorageKey(0)), null);
    target.setItem(ROGUE_PROGRESS_KEY, '{');
    assert.equal(mergeWholeSaveIntoStorage(target, decoded.data).ok, false);
    assert.equal(target.getItem(ROGUE_PROGRESS_KEY), '{');
  });

  test('旧装备和委托可以迁移，坏记录只能单独留存，导出不改原档', () => {
    const source = mem();
    const profile = base('old', 1);
    profile.stash = ['composite'];
    profile.barracks[0].gear = ['lance', null, null];
    const task = profile.contracts.find(c => c.kind === 'procure');
    task.reward.exp = 10; // v0.9.189 的已发布档
    task.accepted = true;
    task.progress = 1;
    const raw = JSON.stringify({ profile, run: null });
    source.setItem(ROGUE_PROGRESS_KEY, raw);
    const old = parseWholeSaveCode(exportWholeSaveCode(readWholeSave(source)));
    assert.ok(old.ok);
    assert.deepEqual(old.data.rogue.profile, parseProfile(JSON.stringify(profile)));
    assert.equal(source.getItem(ROGUE_PROGRESS_KEY), raw);
    const chapters = markCleared({}, 'saved', { earnedStars: ['done'] });
    source.setItem(PROGRESS_KEY, JSON.stringify({ ...chapters, broken: { cleared: false } }));
    source.setItem(ROGUE_PROGRESS_KEY, '{');
    source.setItem(slotStorageKey(0), 'private');
    const partial = inspectProgressExport(source);
    assert.ok(partial.warnings.length);
    assert.deepEqual(partial.data.progress, chapters);
    assert.equal(partial.data.rogue, undefined);
    assert.equal(JSON.parse(partial.original)[ROGUE_PROGRESS_KEY], source.getItem(ROGUE_PROGRESS_KEY));
    assert.ok(!partial.original.includes('private'));
    assert.throws(() => readWholeSave(source));
  });

  test('进度文件只能附带房间号，独立找回可补原席且不覆盖已有席位和存档', () => {
    const old = mem(), dest = mem();
    const player = { code: 'ONE123', seat: 'B', token: '11111111-1111-4111-8111-111111111111' };
    const key = seatStorageKey(player.code);
    old.setItem(key, JSON.stringify({ ...player, chat: 'private' }));
    old.setItem(SLOTS_META_KEY, JSON.stringify({ room: { 0: { code: 'ONLY42' }, 1: player } }));
    old.setItem('warchess-beta::' + key.replace(player.code, 'BETA13'), JSON.stringify(player));
    const rooms = checkedRoomTransfer(rememberedRooms(old));
    assert.deepEqual(rooms, [{ code: 'ONLY42' }, player]);
    assert.equal(checkedRoomTransfer([player, player]), null);
    const data = readWholeSave(old);
    assert.equal(data.roomNumbers, undefined);
    const file = exportWholeSaveCode({ ...data, roomNumbers: {
      channel: appChannel(), codes: rooms.map(r => r.code), token: player.token,
    } });
    const raw = Buffer.from(file.split(':')[1], 'base64url').toString();
    assert.ok(!raw.includes(player.token) && !raw.includes('private'));
    const decoded = parseWholeSaveCode(file);
    assert.ok(decoded.ok && mergeWholeSaveIntoStorage(dest, decoded.data).ok);
    assert.deepEqual(JSON.parse(dest.getItem(key)), { code: player.code });
    assert.equal(dest.getItem(WHOLE_SAVE_BACKUP_KEY), null);
    dest.setItem(slotStorageKey(0), 'local');
    dest.setItem(SLOTS_META_KEY, 'current');
    assert.ok(recoverRooms(dest, rooms).ok);
    assert.deepEqual(JSON.parse(dest.getItem(key)), player);
    assert.equal(recoverRooms(dest, rooms).added, 0);
    const other = { ...player, seat: 'A', token: player.token.replaceAll('1', '2') };
    assert.deepEqual(recoverRooms(dest, [other]).kept, [player.code]);
    assert.deepEqual(JSON.parse(dest.getItem(key)), player);
    assert.equal(dest.getItem(slotStorageKey(0)), 'local');
    assert.equal(dest.getItem(SLOTS_META_KEY), 'current');
    const full = mem(), put = full.setItem;
    full.setItem = (k, v) => { if (k === key) throw new Error('quota'); put(k, v); };
    assert.equal(recoverRooms(full, rooms).ok, false);
    assert.equal(full.length, 0);
  });

  test('只续未结束的本机局，坏槽和房间不阻挡读档，导入失败保留旧局及增量', () => {
    const st = mem();
    const local = createMatch(DEFAULT_CONFIG, 45);
    const level = createMatch(applyLevelToConfig(DEFAULT_CONFIG, levelById('level:main-ford')), 72);
    const key = slotStorageKey(1);
    /*
     * 2026-12-29 用户定：「默认读取自动存档，其他几个存档只能从存档槽读取」——
     * resumableLocalSlot 现在**只看 0 号自动存档**；1~6 号手动槽即使有没打完的好局，
     * 也不会被「继续」这条默认入口读到（它们只能去存档槽里点「继续」）。
     */
    assert.equal(resumableLocalSlot(st), null);
    // 0 号自动存档被房间占着 → 不续
    assert.ok(writeSlotText(st, 0, slotAsExportText(local), { code: 'ABC123', seat: 'A' }));
    // 2 号是打完的、3 号是坏数据、1 号有没打完的好局 → 都不行（手动槽不归默认入口管）
    assert.ok(writeSlotText(st, 2, slotAsExportText({ ...local, winner: 'A' })));
    st.setItem(slotStorageKey(3), '{');
    assert.equal(resumableLocalSlot(st), null);
    assert.ok(writeSlotText(st, 1, slotAsExportText(level)));
    assert.equal(resumableLocalSlot(st), null, '手动槽里没打完的局也不归「继续」读（只能从存档槽读）');
    // 0 号换成没打完的本机局 → 续
    assert.ok(writeSlotText(st, 0, slotAsExportText(local)));
    assert.equal(resumableLocalSlot(st)?.state.seed, local.seed, '默认续的是 0 号自动存档那一局');
    assert.ok(readSlot(st, 0)?.seed === local.seed);
    const raw = st.getItem(key);
    st.setItem(key + ':delta', 'old-step');
    const set = st.setItem;
    st.setItem = (k, v) => { if (k === SLOTS_META_KEY) throw Error('quota'); set(k, v); };
    assert.equal(writeSlotText(st, 1, slotAsExportText(local), { code: 'ABC123', seat: 'A' }), false);
    assert.equal(st.getItem(key), raw);
    assert.equal(st.getItem(key + ':delta'), 'old-step');
  });

  test('合并 node record 的老记录（没有 awards 只有 stars）：兜底按同口径（金）参与比较', () => {
    const local = { cleared: true, at: 1, stars: ['a', 'b'] }; // 老记录，无 awards
    const incoming = { cleared: true, at: 2, stars: ['a', 'b', 'c'], awards: [{ ids: ['c'], grade: 'bronze' }] };
    const m = mergeNodeRecordsForTest(local, incoming);
    assert.equal(m.turns, undefined);
    assert.deepEqual(m.awards.map((x) => x.grade), ['gold', 'gold', 'bronze'], '老记录的 a/b 金、新 c 铜');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
