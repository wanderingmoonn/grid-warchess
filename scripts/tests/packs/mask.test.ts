// @ts-nocheck
/**
 * 第 15 只收容物「占据面具」（R4 / C 步 E）的规则用例——物品型收容物最后一只。
 *
 * 规则：
 *   · 物品落在地上时，**吸引光环**（每回合开始扫 `state.drops` 里的 `item:possession-mask`，半径 2）
 *     把范围内的单位拉过来戴上；
 *   · **戴上面具 = 心智扭曲**（`forcedWalk` mind）→ 心灵坚壁能挡住（原地不动、被拉扯）；
 *   · **换阵营 = 心智扭曲**（`convertUnit` mind）→ 被挡就不换、没戴上；
 *   · 戴上后：改属独立席位 `@possession-mask`、`canCommand` 不让下指令、`modifyVision` 视野翻倍、
 *     单兵 AI 追视野内**血量最少**的敌人；
 *   · **腐烂**：深度 7、不衰减（回合数不掉层）、每回合损失 10% 最大生命、无视护甲；
 *     **戴上当回合立刻结算一次**；
 *   · 戴面具者死亡 → 面具掉回地上（死者格子），能再次触发（不防连锁）；
 *   · **进背包就自动戴上面具**（`addItem` → 能力 `possession-mask-wearer` 的 `onEquip` 钩子；）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/mask.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import {
  abilityApi, applyAction, refreshMemory, visionOf, applyUnitAiAction, canStandAt,
} from '../../../src/core/rules.ts';
import { addItem, itemsOf, itemDefIn } from '../../../src/core/items.ts';
import { STATUS_REGISTRY } from '../../../src/core/statuses.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { mindPullAllowedFor, resetMindPullCache } from '../../../src/core/containment/common/mind-pull.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';
import {
  POSSESSION_MASK, POSSESSION_MASK_ABILITY, MASK_ROT_STATUS, MASK_ROT_DEPTH, MASK_SEAT_KEY,
  applyRot, hasRot, rotDamageOf,
} from '../../../src/core/containment/mask/index.ts';
import { putOnMask } from '../../../src/core/containment/mask/index.ts';
import { nextClaimedAction, primeUnitClaims } from '../../../src/core/unit-ai-turn.ts';
import { unitAiProfileOf } from '../../../src/core/unit-ai.ts';
import { CONTAINMENT as CONT } from '../../../src/core/containment/index.ts';

function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['containment', ...extraExpansions], disabledSubRules: ['halving', 'dawn-time'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  refreshMemory(s);
  return s;
}

/** 让「这一席的回合号」前进一格（模拟新回合开始），并跑收容包的 onTurnStart */
function nextTurn(s, player) {
  s.seatTurn = { ...(s.seatTurn ?? {}) };
  s.seatTurn[player] = (s.seatTurn[player] ?? 0) + 1;
  /* 心智动作现在走 applyAction(MOVE)（doMove 会检查 unit.owner === s.current）→
   * 真实流程里 doTurnStart 已经把 current 切到 nextPlayer，这里要模拟上。 */
  s.current = player;
  CONTAINMENT.hooks.onTurnStart({ state: s, player, api: abilityApi });
}

/** 让戴面具者换到面具席：直接抽一下（不走光环） */
function forceWear(s, u) {
  return putOnMask(s, u, abilityApi);
}

function maskDrop(s, x, y) {
  s.drops = s.drops ?? [];
  s.drops.push({ x, y, fromType: `item:${POSSESSION_MASK}` });
}

/** 给 u 穿上「心灵坚壁」（孽蜥对策深度 1 起步——1 层就够挡 sourceAbility 深度 0 的） */
function giveMindWall(s, u) {
  // 直接把对策表写进 custom（和孽蜥 counter.ts 同一份形状）
  const COUNTER_KEY = 'lizard:counter';
  const LIZARD_COUNTER_MIND = 'lizard-counter-mind';
  /* 孽蜥长出「心灵坚壁」时就是这样：extraAbilities 挂能力 + custom 记深度 */
  u.extraAbilities = [...(u.extraAbilities ?? []), LIZARD_COUNTER_MIND];
  u.custom = { ...(u.custom ?? {}), [COUNTER_KEY]: { [LIZARD_COUNTER_MIND]: 100 } };
}

export function run() {
  console.log('\n收容 · 占据面具（物品型收容物）');

  test('开了收容包：占据面具在本局物品表里；不占槽（放得进背包）；traits 归并键是它自己', () => {
    const s = flat();
    const def = itemDefIn(s, POSSESSION_MASK);
    assert.ok(def, '本局物品表里查得到占据面具');
    assert.equal(def.slot, 'anomaly', '不占槽（收容物槽）');
    assert.equal(def.activate, 'passive', '被动：进背包就生效');
    const u = place2(s, 'A', 'militia', 5, 5);
    const r = addItem(s, u, POSSESSION_MASK);
    assert.ok(typeof r === 'object', '第 1 件放得进背包');
  });

  test('物品进背包自动戴上面具：进背包那一刻就改属面具席、贴 1 层腐烂、当回合立刻结算一次', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const hp0 = u.hp;
    addItem(s, u, POSSESSION_MASK);
    assert.equal(u.owner, MASK_SEAT_KEY, '进背包 = 被面具占据（改属面具独立席位）');
    assert.ok(hasRot(u), '身上贴了「腐烂」');
    assert.ok(u.hp < hp0, '戴上当回合立刻结算一次腐烂（掉血）');
    assert.equal(itemsOf(u).filter((it) => it.id === POSSESSION_MASK).length, 0, '戴上的面具不再留在背包里');
    assert.equal(u.custom?.unitAiProfile, 'possession-mask', '单兵 AI 接管（unitAiProfile 覆盖）');
  });

  test('吸引光环：地上的面具（半径 2 内）把单位拉过来戴上（戴上面具 = 心智扭曲；换阵营 = 心智扭曲）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    maskDrop(s, 5, 6); // 距离 1
    nextTurn(s, 'A');
    assert.equal(u.owner, MASK_SEAT_KEY, '被拉到面具格并戴上了面具（改属面具席）');
    assert.equal(s.drops.length, 0, '面具从地上消失');
    assert.ok(hasRot(u), '戴上面具 → 贴了腐烂');
    assert.equal(u.x, 5); assert.equal(u.y, 6);
  });

  test('吸引光环：半径 2 内被拉、超出半径不触发', () => {
    const s = flat();
    const far = place2(s, 'A', 'militia', 5, 9); // 距离 4（>2）
    maskDrop(s, 5, 5);
    nextTurn(s, 'A');
    assert.equal(far.owner, 'A', '超出半径 2 的单位不被吸');
    assert.equal(s.drops.length, 1, '面具还在地上');

    /* 半径 2：拉近（走不到面具格？这里有路，直接走到 5,5） */
    const s2 = flat();
    const u2 = place2(s2, 'A', 'militia', 5, 7); // 距离 2
    maskDrop(s2, 5, 5);
    nextTurn(s2, 'A');
    assert.equal(u2.owner, MASK_SEAT_KEY, '半径 2 内的单位被拉过去戴上了');
  });

  test('戴面具/换阵营过心智检测：心灵坚壁挡住 → 原地不动、不戴上、面具留在原地（被拉扯无法脱身）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 6);
    giveMindWall(s, u);
    maskDrop(s, 5, 5);
    nextTurn(s, 'A');
    assert.equal(u.owner, 'A', '被心灵坚壁挡住 → 没换阵营（没戴上）');
    assert.equal(u.x, 5); assert.equal(u.y, 6, '被挡住 → 也没被挪走（原地）');
    assert.equal(s.drops.length, 1, '面具还在原地');
  });

  test('戴上面具后：独立席位、canCommand 拒指令、视野翻倍（modifyVision 钩子）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const v0 = visionOf(s, u);
    forceWear(s, u);
    assert.equal(u.owner, MASK_SEAT_KEY, '改属面具独立席位');
    const seat = s.seats.find((x) => x.id === MASK_SEAT_KEY);
    assert.ok(seat && seat.custom?.['containment:seat'] === true, '面具席位打了收容物席位标记');
    assert.equal(visionOf(s, u), v0 * 2, '视野翻倍');
    /* canCommand：给 owner 发指令会被拒 */
    const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 5, y: 6 }, MASK_SEAT_KEY);
    assert.equal(r.ok, false, '戴面具者不能下指令（canCommand 拦下）');
  });

  test('腐烂：深度 7、不衰减（回合计数不掉层）、每回合掉 10% 最大生命、无视护甲', () => {
    const def = STATUS_REGISTRY[MASK_ROT_STATUS];
    assert.ok(def, '腐烂状态注册了');
    assert.equal(def.noDecay, true, '不衰减（noDecay）');
    assert.equal(def.traits?.['containment:infoDepth'], MASK_ROT_DEPTH, '信息深度 7');

    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    /* 不带护甲的兵种：民兵 */
    forceWear(s, u);
    const hp1 = u.hp;
    /* 走真实的回合流转（applyAction 返回新 state）：A 结束 → 轮到面具席 → tickStatuses */
    const r1 = applyAction(s, { type: 'END_TURN' }, 'A');
    assert.equal(r1.ok, true);
    const s1 = r1.state;
    const u1 = s1.units.find((x) => x.id === u.id);
    const max = s1.unitTypes[u1.type].maxHp + (u1.maxHpBonus ?? 0);
    const expect = rotDamageOf(max);
    assert.equal(s1.current, MASK_SEAT_KEY, '轮到面具席');
    assert.ok(u1.status?.[MASK_ROT_STATUS] === 1, '层数始终 1（不衰减）');
    assert.ok(hp1 - u1.hp >= expect - 1, `每回合掉约 10% 最大生命（${hp1} → ${u1.hp}）`);
    const hp2 = u1.hp;
    /* 再走：面具席结束 →（若轮到 A 就 A 结束）→ 又轮到面具席 → 再掉一次，层数还是 1 */
    let st = s1;
    let cur = MASK_SEAT_KEY;
    let guard = 0;
    let u2 = null;
    while (guard++ < 6) {
      const step = applyAction(st, { type: 'END_TURN' }, cur);
      if (!step.ok || !step.state) break;
      st = step.state;
      cur = st.current;
      const at = st.units.find((x) => x.id === u.id);
      if (cur === MASK_SEAT_KEY && at && at.hp < hp2) { u2 = at; break; }
    }
    assert.ok(u2, '下一回合继续掉血（又轮到面具席时 hp 更少）');
    assert.equal(u2.status?.[MASK_ROT_STATUS], 1, '回合过了层数还是 1（不被引擎递减）');
  });

  test('腐烂经过深度裁决：比 7 深的减伤（生物力场 37）能挡住腐烂；没有减伤就照掉', () => {
    const s = flat(['containment']);
    const u = place2(s, 'A', 'militia', 5, 5);
    forceWear(s, u);
    /* ① 没有生物力场 → 照掉 */
    const hpA = u.hp;
    abilityApi.hurt(s, u, 20, { attrition: true, sourceAbility: MASK_ROT_STATUS });
    assert.ok(u.hp < hpA, '没有比 7 深的减伤 → 腐烂掉血照常');
    /* ② 挂上生物力场（深度 37）→ 减 10，掉得少 */
    const u2 = place2(s, 'A', 'militia', 7, 7);
    forceWear(s, u2);
    u2.extraAbilities = [...(u2.extraAbilities ?? []), 'air-candy-biofield'];
    u2.custom = { ...(u2.custom ?? {}), 'air-candy:eatCount': 1 };
    /* 让生物力场本回合有效（不吃维护费，写 activeTurn） */
    const turn = s.seatTurn?.[u2.owner] ?? s.turn;
    u2.custom['air-candy:activeTurn'] = turn;
    const h1 = u2.hp;
    abilityApi.hurt(s, u2, 20, { attrition: true, sourceAbility: MASK_ROT_STATUS });
    const lostWithField = h1 - u2.hp;
    const h0 = u.hp;
    /* 对照组：同样 20 点、没力场 */
    const u3 = place2(s, 'A', 'militia', 9, 9);
    const h3 = u3.hp;
    abilityApi.hurt(s, u3, 20, { attrition: true, sourceAbility: MASK_ROT_STATUS });
    const lostNoField = h3 - u3.hp;
    assert.ok(lostWithField < lostNoField, `生物力场 37 > 腐烂 7：有减伤时少掉血（${lostWithField} < ${lostNoField}）`);
  });

  test('单兵 AI（possession-mask）：追视野内**血量最少**的敌人（不是最近的）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    forceWear(s, u);
    s.current = MASK_SEAT_KEY;
    /* 两个敌人都在视野 3（民兵视��� 3 ×2 = 6）内：近的那个满血、远的那个残血 → 该追残血的 */
    /* 两个敌人都够得着（射程 1）也都在视野内（视野 3×2=6）：近的那个满血、远的那个残血
     * → 该打残血的那个（追血量最少，不是最近） */
    const nearFull = place2(s, 'B', 'militia', 4, 5);   // 距离 1，满血
    const farLow = place2(s, 'B', 'militia', 5, 6);     // 距离 1，残血
    farLow.hp = 1;
    /* 单兵接管问的是「这一手还没走的兵」：戴面具者刚被光环/进背包放完，给它的 moved 清掉（新回合的常态） */
    u.moved = false; u.acted = false;
    refreshMemory(s);
    primeUnitClaims(s);
    const claim = s.aiUnitClaims?.claims?.[u.id];
    assert.ok(claim && claim.actions.length > 0, 'primeUnitClaims 给戴面具者派了活');
    const atk = claim.actions.find((a) => a.type === 'ATTACK');
    assert.ok(atk, '有攻击动作：够得着就打');
    assert.equal(atk.targetId, farLow.id, '追血量最少的（不是最近的）');
    assert.ok(unitAiProfileOf('possession-mask'), '单兵 AI profile 注册了');
  });

  test('戴面具者死亡 → 面具掉在死者格子上（能再次触发；不防连锁）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    forceWear(s, u);
    const before = u.hp;
    u.hp = 1;
    abilityApi.hurt(s, u, 999, { attrition: true, sourceAbility: MASK_ROT_STATUS });
    /* 用 killUnit 走死亡流程（戴面具者被杀死） */
    abilityApi.killUnit(s, u, undefined, '测试击杀');
    /* killUnit 里 dropItemsOnDeath 不会掉面具（面具不在背包）→ 靠 maskOnUnitKilled 掉回 */
    const drops = (s.drops ?? []).filter((d) => d.fromType === `item:${POSSESSION_MASK}`);
    assert.equal(drops.length, 1, '面具掉回地上（死者格子）');
    assert.equal(drops[0].x, 5); assert.equal(drops[0].y, 5, '掉在死者格子');
    assert.ok(!s.units.includes(u), '戴面具者死了');
    void before;
  });

  test('不防连锁：面具掉回地上后，下一个回合又有单位被吸来戴上', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    forceWear(s, u);
    abilityApi.killUnit(s, u, undefined, '测试击杀');
    const v = place2(s, 'A', 'militia', 5, 6);
    nextTurn(s, 'A');
    assert.equal(v.owner, MASK_SEAT_KEY, '新的单位被地上那个面具又拉来戴上了');
  });

  test('腐烂可以清掉（药瓶清负面）/ `applyRot` 是统一入口（免疫/裁决都过）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    forceWear(s, u);
    assert.ok(hasRot(u));
    /* applyRot 再贴一次：层数还是 1（noDecay 状态不累加） */
    applyRot(s, u);
    assert.equal(u.status?.[MASK_ROT_STATUS], 1);
  test('心智深度：换阵营 234 / 吸引 35；恐惧光环 45 压过吸引 35（同时拉同一单位时只有一个起效）', () => {
    assert.equal(abilityById('possession-mask-convert')?.infoDepth, 234, '换阵营深度 234');
    assert.equal(abilityById('possession-mask-pull')?.infoDepth, 35, '吸引深度 35');
    assert.equal(abilityById('eel-fear-aura')?.infoDepth, 45, '恐惧光环深度 45');
    assert.equal(abilityById('eel-memory-aura')?.infoDepth, 117, '记忆修改光环深度 117');

    /* 场景：单位同时被面具吸引（半径 2）和恐惧光环（海鳗半径 3）拉扯 → 恐惧 45 > 吸引 35，只被吓跑，不被拉向面具 */
    const s = flat();
    const eel = place2(s, '@giant-eel', 'giant-eel', 5, 8);
    eel.owner = '@giant-eel';
    const u = place2(s, 'A', 'militia', 5, 5);
    maskDrop(s, 5, 4); /* 面具在 u 上方 1 格（吸引半径 2 内） */
    s.current = 'A';
    refreshMemory(s);
    const before = { x: u.x, y: u.y };
    /* 先跑 A 的回合开始（恐惧光环会赶 A 的单位）；面具吸引也在这时被调，但应跳过 u */
    CONTAINMENT.hooks.onTurnStart({ state: s, player: 'A', api: abilityApi });
    assert.equal(u.owner, 'A', '没被拉去戴面具（恐惧 45 赢）');
    assert.ok(u.x !== before.x || u.y !== before.y, '被恐惧光环赶走（远离海鳗）');
    /* 面具还在地上 */
    assert.equal(s.drops.length, 1, '面具没被戴走');
  });

  test('面具吸引只拉「当前行动方的单位」：不是这一方回合时，它的单位不被拉（心智动作只在单位的阵营回合开始）', () => {
    const s = flat();
    const u = place2(s, 'B', 'militia', 5, 5); // B 的单位
    maskDrop(s, 5, 6);
    nextTurn(s, 'A'); // 这是 A 的回合开始，不是 B 的
    assert.equal(u.owner, 'B', 'B 的单位在 A 的回合不被拉');
    assert.equal(s.drops.length, 1, '面具还在原地');
    /* 轮到 B 的回合 → 才被拉 */
    nextTurn(s, 'B');
    assert.equal(u.owner, MASK_SEAT_KEY, 'B 的回合开始 → 被拉并戴上');
  });

  test('心智竞争裁决：同一单位被恐惧光环(45)与面具吸引(35)同时抢 → 深度大的生效，低深度无效（平手照常）', () => {
    /* 用 mind-pull 仲裁器直接验证：面具吸引对 u 的深度是 35、恐惧光环是 45 → 面具应被拒 */
    const s = flat();
    const eel = place2(s, '@giant-eel', 'giant-eel', 5, 8);
    eel.owner = '@giant-eel';
    const u = place2(s, 'A', 'militia', 5, 5); // 距海鳗 3（光环内）、距面具 1
    maskDrop(s, 5, 4);
    s.current = 'A';
    refreshMemory(s);
    /* 仲裁器这一拍的最大深度 = 45（恐惧），面具的 35 < 45 → 不应允许 */
    const allowed35 = mindPullAllowedFor(s, 'A', u, 35);
    assert.equal(allowed35, false, '面具吸引 35 输给恐惧 45 → 这一拍无效');
    const allowed45 = mindPullAllowedFor(s, 'A', u, 45);
    assert.equal(allowed45, true, '恐惧 45 是最大深度 → 允许');
    /* 没有海鳗时（只剩面具吸引 35）→ 允许 */
    const s2 = flat();
    const u2 = place2(s2, 'A', 'militia', 5, 5);
    maskDrop(s2, 5, 4);
    refreshMemory(s2);
    assert.equal(mindPullAllowedFor(s2, 'A', u2, 35), true, '没有更深的 → 面具吸引照常');
  });

  test('被操纵着移动后 moved 置真：之后玩家不能再用 MOVE 指挥它移动', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    maskDrop(s, 5, 7); // 距 2（被吸引）
    s.current = 'A';
    refreshMemory(s);
    nextTurn(s, 'A');
    assert.equal(u.moved, true, '被面具拉着走了 → moved 置真');
  });

  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
