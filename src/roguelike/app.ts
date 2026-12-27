/**
 * 试玩版的界面层：开局面板 → 层地图 → 房间（事件/商店/休整）→ 战斗 → 结算。
 *
 * 全部是一块 DOM 反复重写，不引框架。房间图、金币、军队这些状态都活在
 * `RunState` 里，这里只负责"显示它、把点击变成对它的修改"。
 */
import { STRATEGIES, armyText, eventById, relicById, relicDesc, rankOfExp, themeOf, unitDefOf, unitName } from './run.ts';
import { CULTIVATORS, EVENTS, WORLDS } from './data.ts';
import {
  PACK_PLANS,
  defaultExtraPacks,
  ruleChoices,
  supportChoices,
  unavailablePacks,
} from './packs.ts';
import { EXPANSIONS } from '../core/expansions.ts';
import { expForRank, REALMS, totalHpBonusForRank } from '../core/cultivation/progression.ts';
import { moveForRank, realmArmorBase, realmAtkBase, realmRangeBase } from '../core/cultivation/stats.ts';
import { abilityById } from '../core/ability-registry.ts';
import {
  addUnits,
  applyDecision,
  decisionOptions,
  refreshCost,
  afterRoom,
  applyEffect,
  armyCount,
  battleFor,
  bossFor,
  bossRewards,
  finishBattle,
  loseRun,
  nextLayer,
  resolveWorld,
  restOptions,
  rewardOptions,
  shopStock,
  specialRewards,
  isHeroUnit,
  choiceHint,
  effectiveGold,
  startRun,
  STEPS_PER_LAYER,
  trialActive,
  jumpRunTo,
  setRunWorld,
} from './run.ts';
import { isBetaChannel } from '../core/channel.ts';
import {
  notifyBetaDevtools,
  registerRogue2BetaBridge,
  type Rogue2BattleBetaHooks,
} from '../ui/beta-devtools-bridge.ts';
import { makeRng, randomSeed } from './rng.ts';
import { clearSave, loadSave, saveRun, saveSummary } from './save.ts';
import type { Rng } from './rng.ts';
import type { ArmyEntry, BattleResult, EventDef, RewardOption, RoomNode, RunState } from './types.ts';
import { syncBgmScene } from '../ui/bgm.ts';

let run: RunState | null = null;
/**
 * 开局勾选的可选扩展。
 *
 * 放在模块层而不是每次画开局面板时重建：玩家会先勾几个包、再比较几个方略，
 * 每次点方略都重置选择的话，"勾选"就成了摆设。回到标题再进来时保留上一次的
 * 选择（和原版开局面板的记忆一致），点「恢复推荐」才回默认。
 */
let pickedPacks = new Set<string>(defaultExtraPacks());
/** 退出回标题（由 mount.ts 传进来；地址直开时也有） */
let exitToTitle: (() => void) | null = null;

/**
 * 内容预览：`?rogueAuto=win` 时所有战斗直接判胜。
 *
 * 不是作弊开关，是给"看内容 / 走流程"用的——想确认三层的事件、商店、结算都对，
 * 不必一场一场打过去。默认路径不受影响。
 */
let autoWinOverride: boolean | null = null;
function autoWin(): boolean {
  if (autoWinOverride !== null) return autoWinOverride;
  return new URLSearchParams(window.location.search).get('rogueAuto') === 'win';
}
let rng: Rng = makeRng(1);
let cleanupBattle: (() => void) | null = null;
/** 上一次成功写档的时间（地图页右上角显示"已存 HH:MM"） */
let savedAt = 0;
/** 上一次写档失败了吗（隐私模式 / 配额满）；失败要在界面上说出来 */
let saveFailed = false;

/**
 * **自动存档**。
 *
 * 调用点只有两类：进/出一间房（地图页重绘）、买东西（商店里每一次成交）。
 * 不放在"每个状态改动"上——那种散点迟早会漏一个。地图页重绘已经覆盖了
 * 事件/休整/战斗/战利品/层末/换层的全部结算路径。
 *
 * 战斗中不存：存档点是**进这间房之前**，所以打到一半关网页，续档会回到门口。
 * 这条也写在开局页的说明里，免得玩家以为丢进度。
 */
function autosave(): void {
  // 内容预览（?rogueAuto=win）不写档：那是在看流程，别把玩家的正经存档顶掉
  if (!run || run.over || autoWin()) return;
  const ok = saveRun(run, rng.state());
  saveFailed = !ok;
  if (ok) savedAt = Date.now();
}

/** 顶栏那颗「已存 / 未存档」 */
function saveChip(): string {
  if (saveFailed) {
    return `<button class="rg-save fail" data-act="save" title="存档写不进去（浏览器隐私模式或空间满了）。关掉网页这一局会丢">未存档</button>`;
  }
  return `<button class="rg-save" data-act="save" title="自动保存：每走完一间房都会存一次；点一下可以立即存">已存 <b>${hhmm(
    savedAt,
  )}</b></button>`;
}

/** 时间戳 → "21:40" */
function hhmm(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

let activeBattleHooks: Rogue2BattleBetaHooks | null = null;

export function bootRogue(root: HTMLElement, opts: { onExit?: () => void } = {}): void {
  const userExit = opts.onExit ?? null;
  exitToTitle = userExit
    ? () => {
        activeBattleHooks = null;
        registerRogue2BetaBridge(null);
        userExit();
      }
    : null;
  if (isBetaChannel()) {
    registerRogue2BetaBridge({
      snapshot: () => {
        const b = activeBattleHooks?.snapshot();
        return {
          inRun: run !== null && !run.over,
          inBattle: activeBattleHooks !== null,
          layer: run?.layer ?? 1,
          step: run?.step ?? 0,
          stepsPerLayer: STEPS_PER_LAYER,
          gold: run?.gold ?? 0,
          clock: run?.clock ?? 0,
          world: run?.world ?? 'base',
          worldLocked: run?.worldLock ?? null,
          autoWin: autoWin(),
          aiFrozen: b?.aiFrozen ?? false,
          armyCount: run ? armyCount(run.army) : 0,
          relicCount: run?.relics.length ?? 0,
          ...(b ? { battleTurn: b.turn, battleCurrent: b.current } : {}),
        };
      },
      addGold: (delta) => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        run.gold = Math.max(0, run.gold + Math.floor(delta));
        if (!activeBattleHooks) showMap(root);
        notifyBetaDevtools();
        return `肉鸽金币 ${delta >= 0 ? '+' : ''}${Math.floor(delta)}（当前 ${run.gold}）`;
      },
      setGold: (value) => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        run.gold = Math.max(0, Math.floor(value));
        if (!activeBattleHooks) showMap(root);
        notifyBetaDevtools();
        return `肉鸽金币已设为 ${run.gold}`;
      },
      setAutoWin: (on) => {
        autoWinOverride = on;
        notifyBetaDevtools();
        return on ? '已开启肉鸽 2.0 战斗自动判胜' : '已关闭肉鸽 2.0 战斗自动判胜';
      },
      jumpTo: (layer, step) => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        if (activeBattleHooks) return '请先结束当前战斗再跳转层/步';
        document.querySelectorAll('.rg-mask').forEach((el) => el.remove());
        jumpRunTo(run, layer, step, run.seed);
        showMap(root);
        notifyBetaDevtools();
        return `已跳转至第 ${run.layer} 层 · 第 ${run.step} 步`;
      },
      setWorld: (world) => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        if (activeBattleHooks) return '请先结束当前战斗再切换史线';
        setRunWorld(run, world, run.seed);
        showMap(root);
        notifyBetaDevtools();
        return `史线已切换为「${WORLDS[world].name}」`;
      },
      addRelic: (relicId) => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        if (activeBattleHooks) return '请在非战斗界面添加藏品';
        const def = relicById(relicId);
        if (!def) return '未找到该藏品';
        if (!run.relics.includes(relicId)) run.relics.push(relicId);
        run.log.push(`[调试] 获得藏品「${def.name}」`);
        showMap(root);
        notifyBetaDevtools();
        return `已获得藏品「${def.name}」`;
      },
      addUnit: (typeId, count = 1) => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        if (activeBattleHooks) return '请在非战斗界面增援队伍';
        addUnits(run.army, typeId, Math.max(1, count));
        run.log.push(`[调试] 编入 ${unitName(typeId)} ×${count}`);
        showMap(root);
        notifyBetaDevtools();
        return `已加入 ${unitName(typeId)} ×${count}`;
      },
      promoteArmy: () => {
        if (!run) return '尚未开始肉鸽 2.0 对局';
        if (activeBattleHooks) return '请在非战斗界面晋升队伍';
        const notes = applyEffect(run, { promote: Math.max(1, armyCount(run.army)) }, rng);
        showMap(root);
        notifyBetaDevtools();
        return notes.length ? `已晋升：${notes.join('，')}` : '当前队伍无可晋升兵种';
      },
      battleSkipEnemyTurn: () => activeBattleHooks?.skipEnemyTurn() ?? '当前不在战斗中',
      battleSetAiFrozen: (on) => activeBattleHooks?.setAiFrozen(on) ?? '当前不在战斗中',
      battleRefreshOwnUnits: () => activeBattleHooks?.refreshOwnUnits() ?? '当前不在战斗中',
      battleHealOwnUnits: () => activeBattleHooks?.healOwnUnits() ?? '当前不在战斗中',
      battleWeakenEnemies: () => activeBattleHooks?.weakenEnemies() ?? '当前不在战斗中',
      battleInstantWin: () => activeBattleHooks?.instantWin() ?? '当前不在战斗中',
    });
  }
  root.innerHTML = '';
  showStart(root);
}

/** 「返回标题」按钮：只在有人接这个动作时才画 */
function exitBtn(cls = 'rg-exit'): string {
  return exitToTitle ? `<button class="${cls}" data-act="exit">← 返回标题</button>` : '';
}

// ------------------------------------------------------------------ 开局

/** 一张可选扩展的卡：点一下开/关，勾选状态写在 `pickedPacks` 里 */
function packCard(c: { id: string; name: string; blurb: string; reason: string; defaultOn: boolean }): string {
  const on = pickedPacks.has(c.id);
  return `<button class="rg-pack ${on ? 'on' : ''}" data-pack="${escapeHtml(c.id)}" aria-pressed="${on}">
    <b>${escapeHtml(c.name)}</b>
    <span>${escapeHtml(c.blurb)}</span>
    <em>${escapeHtml(c.reason)}</em>
    <i>${on ? '已开启' : '关闭'}</i>
  </button>`;
}

/**
 * 「本局扩展」这一块。
 *
 * 结构照原版开局面板：
 *   · **随史线**的兵种包只读（第一层的事件/试炼决定第二层走哪支，不能开局点）；
 *   · **规则包 / 联动兵种包**可勾，勾了就是这一局的 `config.expansionIds`；
 *   · **本版不接的包**单列一段并写明缺哪套系统——不然下次接手的人会以为漏了。
 */
function dlcSection(): string {
  const fixed = EXPANSIONS.filter((e) => {
    const plan = PACK_PLANS[e.id];
    return plan?.kind === 'story' || (plan?.kind === 'support' && plan.choosable !== true);
  });
  const rules = ruleChoices();
  const support = supportChoices();
  const off = unavailablePacks();
  return `<section class="rg-dlc">
    <header class="rg-dlc-head">
      <div>
        <h2>本局扩展 <small>（照战役模式的接法：包决定兵池与规则）</small></h2>
        <p class="rg-dim">兵池不再手写：每个包按自己的时代、编制与前置条件进场。剧情兵种包跟着第一层的选择走。
        <b>本版所有可选扩展默认关闭</b>；正式版由道中事件解锁（接口已留），现在想先试规则可以手动打开。</p>
      </div>
      <div class="rg-dlc-btns">
        <button class="rg-btn ghost mini" data-pack-reset>全部关闭</button>
        <button class="rg-btn ghost mini" data-pack-all>全部打开（调试）</button>
      </div>
    </header>
    <div class="rg-dlc-fixed">
      <span class="rg-dlc-label">随史线</span>
      ${fixed
        .map(
          (e) =>
            `<span class="rg-pack-chip" title="${escapeHtml(PACK_PLANS[e.id]?.reason ?? '')}">${escapeHtml(e.name)}</span>`,
        )
        .join('')}
      <span class="rg-dlc-note">剧情包由第一层的事件/试炼决定；信息化由第三层结构固定开启</span>
    </div>
    <div class="rg-dlc-group">
      <h3>规则扩展 <small>不影响兵池，只改这一局的规则</small></h3>
      <div class="rg-pack-grid">${rules.map(packCard).join('')}</div>
    </div>
    ${
      support.length > 0
        ? `<div class="rg-dlc-group">
             <h3>联动兵种 <small>按时代进入对应层，不和史线抢主体</small></h3>
             <div class="rg-pack-grid">${support.map(packCard).join('')}</div>
           </div>`
        : ''
    }
    <details class="rg-dlc-off">
      <summary>本版不接的扩展（${off.length}）——每条都写了缺哪一块</summary>
      <div class="rg-dlc-offlist">
        ${off
          .map(
            (p) =>
              `<div class="rg-dlc-offrow"><b>${escapeHtml(p.name)}</b><span>${escapeHtml(p.reason)}</span><i>${
                p.kind === 'locked' ? '无作用' : '缺系统'
              }</i></div>`,
          )
          .join('')}
      </div>
    </details>
  </section>`;
}

/**
 * 开局页顶上的「继续上一局」。
 *
 * 只在真的有一份能读的档时出现——`saveSummary()` 内部已经过了一遍校验，
 * 坏档会被它顺手清掉，所以这里不需要再判一次。
 */
function resumeCard(): string {
  const s = saveSummary();
  if (!s) return '';
  const step = Math.min(s.step + 1, STEPS_PER_LAYER);
  return `<section class="rg-resume">
    <div class="rg-resume-text">
      <b>继续上一局 · ${escapeHtml(s.strategyName)}</b>
      <span>第 ${s.layer} 层 · 第 ${step} 步 · ${s.gold} 金 · ${s.units} 个兵 · ${s.relics} 件藏品${
        s.world ? ` · ${escapeHtml(s.world)}` : ''
      }</span>
      <i>${s.ago}存的。战斗中关掉网页会回到那间房的门口；选下面的方略会开新局并覆盖它。</i>
    </div>
    <div class="rg-resume-btns">
      <button class="rg-btn" data-act="resume">继续</button>
      <button class="rg-btn ghost" data-act="discard">放弃</button>
    </div>
  </section>`;
}

/** 续档：读回来 → 重建随机流 → 直接进地图 */
function resumeRun(root: HTMLElement): void {
  const file = loadSave();
  // 读失败（坏档 / 被清掉）就退回开局页，`loadSave` 已经删掉那份坏档
  if (!file) {
    showStart(root);
    return;
  }
  run = file.run;
  rng = makeRng(file.rng);
  savedAt = file.savedAt;
  showMap(root);
}

function showStart(root: HTMLElement): void {
  syncBgmScene('rogue:map');
  root.innerHTML = `
    <div class="rg-start">
      ${exitBtn()}
      <header class="rg-hero">
        <h1>肉鸽 2.0 <span class="rg-tag">if 线</span></h1>
        <p>三层、每层十步，走房间图。赢了往下一层走，输了这一局就没了。</p>
        <p class="rg-sub">和标题页那个「肉鸽」不是同一套：那套是原版规则的线性切片；这一套把所有东西都揉进来了——房间图、事件、商店、营地、藏品。第四层不在本次范围内。</p>
      </header>
      ${resumeCard()}
      <section class="rg-strategies">
        ${STRATEGIES.map(
          (s) => `<button class="rg-strategy" data-strategy="${s.id}">
            <b>${s.name}${s.tag ? `<u class="rg-strat-tag">${s.tag}</u>` : ''}</b>
            <i>${s.sub}</i>
            <span>${armyText(s.army)}</span>
            <em>${s.passive}</em>
          </button>`,
        ).join('')}
      </section>
      ${dlcSection()}
      <p class="rg-note">选一个方略出发。开局 80–180 金（方略不同）、三层房图随机、敌人编成随时代钟变硬。</p>
    </div>`;

  // 用 onclick 而不是 addEventListener：回到开局页会重跑这一段，
  // 用 addEventListener 的话每回来一次就多挂一个监听，点一下会开两局。
  root.onclick = (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest('[data-act="exit"]')) {
      exitToTitle?.();
      return;
    }
    if (el?.closest('[data-act="resume"]')) {
      resumeRun(root);
      return;
    }
    if (el?.closest('[data-act="discard"]')) {
      clearSave();
      run = null;
      showStart(root);
      return;
    }
    if (el?.closest('[data-pack-reset]')) {
      pickedPacks = new Set(defaultExtraPacks());
      showStart(root);
      return;
    }
    if (el?.closest('[data-pack-all]')) {
      // 调试用：把可选包一次全打开（正式版走事件解锁）
      pickedPacks = new Set([...ruleChoices(), ...supportChoices()].map((c) => c.id));
      showStart(root);
      return;
    }
    const pack = el?.closest<HTMLElement>('[data-pack]')?.dataset.pack;
    if (pack) {
      if (pickedPacks.has(pack)) pickedPacks.delete(pack);
      else pickedPacks.add(pack);
      const card = el?.closest<HTMLElement>('[data-pack]');
      if (card) {
        const on = pickedPacks.has(pack);
        card.classList.toggle('on', on);
        card.setAttribute('aria-pressed', String(on));
        const tag = card.querySelector('i');
        if (tag) tag.textContent = on ? '已开启' : '关闭';
      }
      return;
    }
    const id = el?.closest<HTMLElement>('[data-strategy]')?.dataset.strategy;
    if (!id) return;
    beginRun(root, id);
  };
}

function beginRun(root: HTMLElement, strategyId: string): void {
  /*
   * `?rogueSeed=123` 固定这一局：冒烟脚本靠它复现，玩家想复盘同一张图也能用。
   * 没写就随机——正常开局不受影响。
   */
  const fixed = Number(new URLSearchParams(window.location.search).get('rogueSeed'));
  const seed = Number.isFinite(fixed) && fixed > 0 ? fixed >>> 0 : randomSeed();
  run = startRun(seed, strategyId, [...pickedPacks]);
  rng = makeRng((seed ^ 0x85ebca6b) >>> 0);
  showMap(root);
}

// ------------------------------------------------------------------ 层地图

/**
 * 局外面板里的一行兵。
 *
 * 以前这里只有一行 `armyText`（"戈兵×3、弓手×2"），属性、境界、伤一概看不见——
 * 玩家要在"买兵 / 换兵 / 走哪条路"上做决定，却看不到手里这些兵到底是什么。
 * 现在把**能查到的都写出来**，不再需要点进战斗才认得出自己的队伍。
 */
export function armyRow(r: RunState, entry: ArmyEntry): string {
  const def = unitDefOf(entry.type);
  const name = def?.name ?? unitName(entry.type);
  const stats = !def
    ? ''
    : def.category === 'building'
      ? `攻 ${def.atk} · 耐久 ${def.maxHp}`
      : `攻 ${def.atk} · 甲 ${def.armor} · 血 ${def.maxHp} · 射 ${def.range} · 移 ${def.move}`;
  let realm = '';
  let realmLine = '';
  if (CULTIVATORS.has(entry.type)) {
    // 修士的境界 = 时代钟给的下限与修出来的取高者（和 `battleFor` 一个口径）
    const base = WORLDS[r.world].rankOf?.(r.clock) ?? 0;
    const exp = r.cultivation[entry.type] ?? 0;
    const rank = Math.max(base, rankOfExp(exp));
    const shown = Math.max(0, Math.min(9, rank));
    realm = `<i class="rg-realm">${REALMS[shown] ?? '凡人'}</i>`;
    /*
     * 只写"筑基"不够：修为涨到哪、下一级还差多少，决定这个修士还值不值得带。
     * 局外没有 `Unit`，就用 `run.cultivation` 里存的 exp 和同一套门槛算。
     */
    const next = shown < 9 ? expForRank(shown) : 0;
    realmLine = `<div class="rg-armyline">修为 ${exp}${
      shown >= 9 ? '（已至顶）' : ` / ${next}`
    } · 境界加成 攻 +${realmAtkBase(shown)} / 甲 +${realmArmorBase(
      shown,
    )} / 血 +${totalHpBonusForRank(shown)} / 射 +${realmRangeBase(shown)} / 移 +${moveForRank(shown)}</div>`;
  }
  /*
   * 能力与技能：修真单位的信息量大头在这里（真元伤害、剑扫、化灵……）。
   * 以前局外只有一行数值，玩家得点进战斗、再把鼠标悬上去才知道自己买的是什么。
   */
  const traits = [
    ...(def?.abilities ?? []).map((id) => abilityById(id)?.name ?? id),
    ...(def?.skills ?? []).map((k) => k.name),
  ];
  const traitLine =
    traits.length > 0 ? `<div class="rg-armyline">能力：${escapeHtml(traits.join('、'))}</div>` : '';
  const wound = r.wounds[entry.type];
  const hurt =
    wound !== undefined && wound < 0.995
      ? `<i class="rg-hurt">伤 ${Math.round(wound * 100)}%</i>`
      : '';
  const tag = def?.hero ? '<i class="rg-hero">英雄</i>' : '';
  return `<div class="rg-armyrow">
    <div class="rg-armyhead">
      <span class="n">${escapeHtml(name)}${entry.count > 1 ? ` ×${entry.count}` : ''}</span>
      <b>${stats}</b>${realm}${tag}${hurt}
    </div>
    ${realmLine}${traitLine}
  </div>`;
}

/** "下一战生效"的那几条加成，翻成人话 */
function buffRows(r: RunState): string[] {
  const b = r.buffs;
  const out: string[] = [];
  const pct = (v: number): string => `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%`;
  if (b.atk) out.push(`我军攻击 ${pct(b.atk)}`);
  if (b.armor) out.push(`我军护甲 ${pct(b.armor)}`);
  if (b.hp) out.push(`我军生命 ${pct(b.hp)}`);
  if (b.move) out.push(`我军移动 ${b.move > 0 ? '+' : ''}${b.move}`);
  if (b.enemyCut) out.push(`敌军少 ${b.enemyCut} 个兵`);
  if (b.enemyHp) out.push(`敌军开场掉 ${Math.round(b.enemyHp * 100)}% 血`);
  if (b.cityDamage) out.push(`敌城耐久 −${Math.round(b.cityDamage * 100)}%`);
  if (b.defenseDamage) out.push(`敌工事 −${Math.round(b.defenseDamage * 100)}%`);
  if (b.tempUnits) out.push(`临时兵 +${b.tempUnits} 个`);
  return out;
}

function showMap(root: HTMLElement): void {
  if (!run) return;
  syncBgmScene('rogue:map');
  cleanup();
  /*
   * 进地图就把当前局面写下去。
   *
   * 所有结算路径最后都会回到这里（事件/休整/战斗/战利品/守城报酬/层末/换层），
   * 所以这一个点就等于"每走完一间房存一次"，不用在每个分支里各写一遍。
   */
  autosave();
  const r = run;
  const theme = themeOf(r);
  /*
   * **只告诉你走到哪儿了、下一步能选什么**（2026-11-29）。
   *
   * 以前整层 10 步 × 2 门全摊开：还没进门就知道"第 8 步有商店、第 9 步有守城战"，
   * 路线可以当成解谜来算。现在：
   *   · 走过的（i < step）：照旧显示门牌与描述；
   *   · 当前这一步：显示两扇门的**部分信息**——事件只给标题、战斗只给地图与性质；
   *   · 后面的：一律"未探明"。
   */
  const sizeOf = (kind: RoomNode['kind']): number =>
    theme.size[kind === 'siege' ? 2 : kind === 'elite' ? 1 : 0] as number;
  const partialSub = (d: RoomNode): string => {
    if (d.kind === 'battle' || d.kind === 'elite' || d.kind === 'siege' || d.kind === 'special') {
      const size = sizeOf(d.kind);
      return `地图 ${size}×${size} · ${d.sub}`;
    }
    if (d.kind === 'event') return '有人等你说话（进去才知道是谁）';
    if (d.kind === 'shop') return '路边有摊子';
    if (d.kind === 'rest') return '今晚不开战';
    return d.sub;
  };
  const rows = r.plan.steps
    .map((doors, i) => {
      const state = i < r.step ? 'done' : i === r.step ? 'now' : 'future';
      if (state === 'future') {
        return `<div class="rg-step future">
          <div class="rg-stepno">${i + 1}</div>
          <div class="rg-doors"><div class="rg-veil">未探明</div></div>
        </div>`;
      }
      return `<div class="rg-step ${state}">
        <div class="rg-stepno">${i + 1}</div>
        <div class="rg-doors">
          ${doors
            .map(
              (d, j) => `<button class="rg-door k-${d.kind}" data-step="${i}" data-door="${j}" ${
                state === 'now' ? '' : 'disabled'
              }>
                <b>${doorTitle(d)}</b>
                <span>${escapeHtml(state === 'now' ? partialSub(d) : d.sub)}</span>
              </button>`,
            )
            .join('')}
        </div>
      </div>`;
    })
    .join('');

  const bossRow =
    r.step >= STEPS_PER_LAYER
      ? `<div class="rg-bossrow">
           <b>层末会战</b>
           <span>${r.layer === 3 ? '钟楼：三家共守的地方' : '挡在路上的最后一道'}</span>
           <button class="rg-btn" data-act="boss">开战</button>
         </div>`
      : '';

  root.innerHTML = `
    <div class="rg-map">
      <header class="rg-top">
        <div class="rg-top-title">
          <b>${theme.name}</b>${
            r.layer === 1
              ? `<em class="rg-world-tag${r.worldLock ? ' locked' : ''}">${
                  r.worldLock ? `史线：${WORLDS[r.worldLock].name}` : '史线：未定'
                }</em>`
              : r.layer === 2
                ? `<em class="rg-world-tag">${WORLDS[r.world].name}</em>`
                : ''
          }<span>${theme.subtitle}</span>
        </div>
        <div class="rg-top-stats">
          <span>步 <b>${Math.min(r.step, STEPS_PER_LAYER)}</b>/${STEPS_PER_LAYER}</span>
          <span>钟 <b>${r.clock}</b></span>
          <span>金 <b>${r.gold}</b></span>
          <span>兵 <b>${armyCount(r.army)}</b></span>
          <span title="${escapeHtml(r.packs.join('、') || '没有可选扩展')}">扩展 <b>${r.packs.length}</b></span>
          ${saveChip()}
          ${exitBtn('rg-btn ghost rg-exit-inline')}
        </div>
      </header>
      <div class="rg-mapbody">
        <div class="rg-steps">${rows}${bossRow}</div>
        <aside class="rg-inspect">
          <div class="rg-side-card">
            <h4>军队（${armyCount(r.army)}）</h4>
            <div class="rg-armylist">${
              r.army.length === 0
                ? '<p class="rg-dim">一个兵都没有。</p>'
                : r.army.map((a) => armyRow(r, a)).join('')
            }</div>
          </div>
          <div class="rg-side-card">
            <h4>藏品（${r.relics.length}）</h4>
            <div class="rg-reliclist">${
              r.relics.length === 0
                ? '<p class="rg-dim">还没有。</p>'
                : r.relics
                    .map(
                      (id) =>
                        `<div class="rg-relicrow"><b>${escapeHtml(relicById(id)?.name ?? id)}</b><span>${escapeHtml(
                          relicDesc(id, r.layer),
                        )}</span></div>`,
                    )
                    .join('')
            }</div>
          </div>
          <div class="rg-side-card">
            <h4>待生效</h4>
            <div class="rg-bufflist">${
              buffRows(r).length === 0
                ? '<p class="rg-dim">没有待生效的加成。下一战从头打。</p>'
                : buffRows(r).map((t) => `<div class="rg-buffrow">${escapeHtml(t)}</div>`).join('')
            }</div>
          </div>
          <div class="rg-side-card grow">
            <h4>行记</h4>
            <ul class="rg-log">${r.log
              .slice(-12)
              .map((l) => `<li>${escapeHtml(l)}</li>`)
              .join('')}</ul>
          </div>
        </aside>
      </div>
    </div>`;

  root.onclick = (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest('[data-act="save"]')) {
      autosave();
      // 整颗换掉（成功/失败是两种结构），换完闪一下——失败态不闪，别让它像"操作成功"
      const chip = root.querySelector('.rg-save');
      if (chip) {
        const shell = document.createElement('div');
        shell.innerHTML = saveChip();
        const next = shell.firstElementChild as HTMLElement | null;
        if (next) {
          chip.replaceWith(next);
          if (!saveFailed) {
            next.classList.add('flash');
            window.setTimeout(() => next.classList.remove('flash'), 700);
          }
        }
      }
      return;
    }
    if (el?.closest('[data-act="exit"]')) {
      // 退出前再存一次：从别处（比如战斗里）退回来时，档还停在进房之前
      autosave();
      exitToTitle?.();
      return;
    }
    const boss = el?.closest<HTMLElement>('[data-act="boss"]');
    if (boss) {
      enterBoss(root);
      return;
    }
    const door = el?.closest<HTMLElement>('[data-door]');
    if (!door) return;
    const step = Number(door.dataset.step);
    const idx = Number(door.dataset.door);
    if (!run || step !== run.step) return;
    const node = run.plan.steps[step]?.[idx];
    if (node) enterRoom(root, node);
  };
}

/**
 * 事件房实际会弹哪一条。
 *
 * 史线事件（军备）在路已经定了、或这支史被明确排斥之后，就不该再问一遍
 * "要不要支持"——退回普通事件池里稳定抽一条（同一扇门每次看都是同一条）。
 */
function eventFor(d: RoomNode): EventDef {
  const base = eventById(d.eventId ?? '');
  if (!base.story || !run) return base;
  if (!run.worldLock && !run.worldBan.includes(base.story)) return base;
  const normal = EVENTS.filter((e) => !e.story);
  const key = Array.from(d.eventId ?? '').reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  return normal[key % normal.length] as EventDef;
}

function doorTitle(d: RoomNode): string {
  if (d.kind === 'event') return `事件 · ${eventFor(d).title}`;
  if (d.kind === 'special') return `守城战 · ${d.special?.name ?? ''}`;
  /*
   * 试炼：门牌直接写"特殊"。路已经定了 / 这支史被排斥之后，它退回成一场
   * 普通战斗——门牌也跟着变，不然玩家会以为还能靠它改路。
   */
  if (d.kind === 'trial') return run && trialActive(run, d) ? `特殊 · ${d.title}` : '遭遇战';
  if (d.kind === 'boss') return '层末会战';
  return d.title;
}

// ------------------------------------------------------------------ 房间

function enterRoom(root: HTMLElement, node: RoomNode): void {
  if (!run) return;
  /*
   * 试炼：路已经定了（或这支史被 ban）就退回普通战斗——房间不能凭空消失，
   * 但也不该再给锁定奖励。`trialActive` 是唯一判据，门牌和这里共用。
   */
  if (node.kind === 'trial') {
    startBattle(root, trialActive(run, node) ? node : { ...node, kind: 'battle', title: '遭遇战' });
    return;
  }
  if (node.kind === 'battle' || node.kind === 'elite' || node.kind === 'siege' || node.kind === 'special') {
    startBattle(root, node);
    return;
  }
  if (node.kind === 'event') {
    const def = eventFor(node);
    /*
     * 掏不起钱的选项**不出现**。
     *
     * 以前钱是写死的 30/50，几乎总掏得起；按层换算之后第三层一个选项要
     * 几百金，"点了照样给"就变成了白嫖。过滤掉比事后扣成负数干净。
     * 全掏不起时退回全部选项（至少让人有得选）。
     */
    const r = run;
    const indexed = def.choices.map((c, i) => ({ c, i }));
    const affordable = indexed.filter(({ c }) => {
      const g = effectiveGold(c.effect, r);
      return g >= 0 || r.gold >= Math.abs(g);
    });
    const choices = affordable.length > 0 ? affordable : indexed;
    openModal(
      root,
      `<h3>${def.title}</h3><p class="rg-body">${def.body}</p>`,
      choices.map(({ c, i }) => ({
        id: String(i),
        title: c.label,
        sub: choiceHint(c, r),
      })),
      (pick) => {
        const choice = def.choices[Number(pick)];
        if (!choice) return;
        const notes = applyEffect(run!, choice.effect, rng, { scaleGold: true });
        run!.log.push(`事件「${def.title}」：${choice.label}`);
        afterRoom(run!);
        showResultThen(root, `事件 · ${def.title}`, notes.length ? notes.join('，') : '什么都没发生');
      },
    );
    return;
  }
  if (node.kind === 'shop') {
    openShop(root);
    return;
  }
  // rest
  const opts = restOptions(run, rng);
  openModal(
    root,
    `<h3>营地</h3><p class="rg-body">今晚不开战。火堆边能做的事不多，只能挑一件。</p>`,
    opts,
    (pick) => {
      const item = opts.find((o) => o.id === pick);
      if (!item) return;
      const notes = applyEffect(run!, item.effect, rng);
      run!.log.push(`营地：${item.title}`);
      afterRoom(run!);
      showResultThen(root, '营地', notes.join('，'));
    },
  );
}

// ------------------------------------------------------------------ 战斗

function startBattle(root: HTMLElement, node: RoomNode): void {
  if (!run) return;
  if (autoWin()) {
    const r = run;
    if (!r) return;
    onBattleDone(root, node, { win: true, survivors: r.army.map((a) => ({ ...a })), gold: r.gold, turns: 1 });
    return;
  }
  const init = battleFor(run, node, (run.seed ^ (run.layer * 7919 + run.step * 104729)) >>> 0);
  const host = document.createElement('div');
  root.innerHTML = '';
  root.appendChild(host);
  cleanupBattle = mountInto(host, init, (result) => onBattleDone(root, node, result));
}

function enterBoss(root: HTMLElement): void {
  if (!run) return;
  /*
   * 临战决议：打之前先做一次三选一。
   *
   * 这是设计里的固定节点（层末必有），选项只影响这一场：夜袭 / 强攻 / 买通 /
   * 就地征召 / 工兵破墙。钱不够的选项直接不出现，免得点了没反应。
   * 内容预览（`?rogueAuto=win`）也走这一步——预览要能看见全流程，包括决议。
   */
  const affordable = decisionOptions(run, rng).filter((o) => (o.cost ?? 0) <= (run as RunState).gold);
  const opts = affordable.length > 0 ? affordable : decisionOptions(run, rng);
  openModal(
    root,
    `<h3>临战决议</h3><p class="rg-body">${escapeHtml(
      run.layer === 3 ? '钟楼就在前面。' : '再往前就是他们的城了。',
    )}这一仗怎么打，你说了算。</p>`,
    opts.map((o) => ({ id: o.id, title: o.label, sub: o.hint })),
    (pick) => {
      const opt = opts.find((o) => o.id === pick);
      if (opt) applyDecision(run!, opt);
      const r = run;
      if (!r) return;
      if (autoWin()) {
        onBossDone(root, { kind: 'boss', title: '层末会战', sub: '' }, {
          win: true,
          survivors: r.army.map((a) => ({ ...a })),
          gold: r.gold,
          turns: 1,
        });
        return;
      }
      startBossFight(root);
    },
  );
}

function startBossFight(root: HTMLElement): void {
  if (!run) return;
  const { node, init } = bossFor(run, (run.seed ^ (run.layer * 99991)) >>> 0);
  const host = document.createElement('div');
  root.innerHTML = '';
  root.appendChild(host);
  cleanupBattle = mountInto(host, init, (result) => onBossDone(root, node, result));
}

/**
 * 商店：三行（兵种 / 藏品 / 补给），买完不关店，可以接着买，也能花钱刷新。
 *
 * 上一版是"三选一，选完就走"，那不是商店，是奖励房。现在按组分行摆，
 * 每件标价、买过的置灰、刷新换一批。
 */
function openShop(root: HTMLElement): void {
  if (!run) return;
  const r = run;
  let stock = shopStock(r, rng);
  const bought = new Set<string>();

  const host = document.createElement('div');
  host.className = 'rg-mask';
  document.body.appendChild(host);

  const paint = (): void => {
    /*
     * 英雄**同名只能有一只**（不同名的可以有多个——奇想的高级兵就是收英雄）。
     * 所以这里判的是"这一只买过了吗"，不是"队里有没有英雄"。
     */
    const ownedHero = (id: string): boolean => r.army.some((a) => a.type === id);
    const row = (group: 'unit' | 'relic' | 'supply', title: string): string => {
      const items = stock.filter((it) => it.group === group);
      if (items.length === 0) return '';
      return `<div class="rg-shop-row"><h5>${title}</h5><div class="rg-shop-items">
        ${items
          .map((it) => {
            // 兵是**按人头卖**的：有钱就能一直买（不然金币会堆成死钱）；
            // 藏品和补给是摊子上就那一件，买完没了。
            const repeatable = it.group === 'unit';
            const addType = it.effect.add?.type;
            const heroBlocked = !!addType && isHeroUnit(addType) && ownedHero(addType);
            const sold = !repeatable && bought.has(it.id);
            const poor = r.gold < it.price;
            return `<button class="rg-shop-item" data-buy="${it.id}" ${
              sold || poor || heroBlocked ? 'disabled' : ''
            }>
              <b>${escapeHtml(it.title)}</b>
              <span>${escapeHtml(it.sub)}</span>
              <em>${heroBlocked ? '已经有一只了' : sold ? '已售' : poor ? '钱不够' : `${it.price} 金`}</em>
            </button>`;
          })
          .join('')}
      </div></div>`;
    };
    host.innerHTML = `<div class="rg-modal wide">
      <h3>行商</h3>
      <p class="rg-body">摊子支在路边。<b>身上 ${r.gold} 金</b>，看中哪件点哪件，买完可以接着挑。</p>
      <div class="rg-shop">
        ${row('unit', '兵种')}
        ${row('relic', '藏品')}
        ${row('supply', '补给')}
      </div>
      <div class="rg-shop-foot">
        <button class="rg-btn ghost" data-shop="refresh">刷新（${refreshCost(r)} 金）</button>
        <button class="rg-btn" data-shop="leave">离开</button>
      </div>
    </div>`;
  };

  host.onclick = (e) => {
    const el = e.target as HTMLElement | null;
    const buyId = el?.closest<HTMLElement>('[data-buy]')?.dataset.buy;
    if (buyId) {
      const item = stock.find((it) => it.id === buyId);
      if (!item || r.gold < item.price) return;
      if (item.group !== 'unit' && bought.has(item.id)) return;
      const addType = item.effect.add?.type;
      if (addType && isHeroUnit(addType) && r.army.some((a) => a.type === addType)) {
        r.log.push('这一只英雄已经在队里了，没有重复买');
        paint();
        return;
      }
      r.gold -= item.price;
      applyEffect(r, item.effect, rng);
      r.log.push(`买下 ${item.title}（${item.price} 金）`);
      if (item.group !== 'unit') bought.add(item.id);
      // 成交就存：不然"买完关网页"会退回进店之前，等于白拿
      autosave();
      paint();
      return;
    }
    const act = el?.closest<HTMLElement>('[data-shop]')?.dataset.shop;
    if (act === 'refresh') {
      const cost = refreshCost(r);
      if (r.gold < cost) return;
      r.gold -= cost;
      stock = shopStock(r, rng);
      bought.clear();
      autosave();
      paint();
      return;
    }
    if (act === 'leave') {
      host.remove();
      afterRoom(r);
      showMap(root);
    }
  };
  paint();
}

/** 动态 import 战斗屏：不进战斗就不加载 AI 那三十多 KB */
function mountInto(host: HTMLElement, init: Parameters<typeof import('./battle-screen.ts').mountBattle>[1], onDone: (r: BattleResult) => void): () => void {
  let stop: (() => void) | null = null;
  let cancelled = false;
  void import('./battle-screen.ts').then((mod) => {
    if (cancelled) return;
    stop = mod.mountBattle(host, init, {
      onDone,
      onBetaHooks: (hooks) => {
        activeBattleHooks = hooks;
        notifyBetaDevtools();
      },
    });
  });
  return () => {
    cancelled = true;
    activeBattleHooks = null;
    notifyBetaDevtools();
    stop?.();
    host.remove();
  };
}

function onBattleDone(root: HTMLElement, node: RoomNode, result: BattleResult): void {
  if (!run) return;
  const r = run;
  if (!result.win) {
    loseRun(r, `「${node.title}」没打下来`);
    showOver(root);
    return;
  }
  syncBgmScene('rogue:map');
  finishBattle(r, result);
  r.log.push(`打赢「${node.title}」，剩 ${armyCount(r.army)} 人`);
  /*
   * 守城战：报酬是**定好的**（东家给的兵 + 一件藏品 + 一笔钱），不给三选一。
   * 你答应了谁，就拿谁的东西——这跟"打完捡战利品"是两件事，所以单独走一条。
   */
  if (node.kind === 'special') {
    const notes = specialRewards(r, node, rng);
    afterRoom(r);
    showResultThen(root, `${node.title} · 守住了`, `报酬：${notes.join('；')}。`);
    return;
  }
  /*
   * 史线试炼：赢了不是三选一，是**把整条历史拽过来**——第二层锁定这支史，
   * 投降的人直接进队（写死的两个弱兵，不按本层池子抽）。
   * 只有在 `trialActive` 还成立时才算；路已经定了的话，上面已经把它当普通
   * 战斗打了，走不到这里。
   */
  if (node.kind === 'trial' && node.trial && trialActive(r, node)) {
    const t = node.trial;
    const notes = applyEffect(r, { world: { lock: t.world } }, rng);
    for (const type of t.reward) addUnits(r.army, type, 1);
    notes.push(...t.reward.map((type) => `${unitName(type)} ×1`));
    r.log.push(`打赢试炼「${node.title}」：${WORLDS[t.world].name}`);
    afterRoom(r);
    showResultThen(root, `${node.title} · 打服了`, `${notes.join('，')}。他们放下了武器。`);
    return;
  }
  const options = rewardOptions(r, node.kind, rng);
  openModal(
    root,
    `<h3>战利品</h3><p class="rg-body">挑一样带走。</p>`,
    options,
    (pick) => {
      const item = options.find((o) => o.id === pick);
      if (item) applyEffect(run!, item.effect, rng);
      afterRoom(run!);
      showMap(root);
    },
  );
}

/**
 * 层末结算：**战利品是一整套，不给选择**。
 *
 * 按设计：藏品 1 件 + 本层高级兵 1 个 + 相当于高级兵的钱 + **下一层的初级兵 1 个**。
 * 最后那一项是给下一层开局的（不换装之后，玩家会带着一队上一代的兵进新层）。
 */
function onBossDone(root: HTMLElement, node: RoomNode, result: BattleResult): void {
  if (!run) return;
  const r = run;
  if (!result.win) {
    loseRun(r, `「${node.title}」没打下来`);
    showOver(root);
    return;
  }
  syncBgmScene('victory');
  finishBattle(r, result);
  r.bossDone = true;
  r.log.push(`破「${node.title}」`);

  /*
   * 结算顺序：**先选路，再发战利品**。
   *
   * 战利品里有一项是"下一层的初级兵"，而下一层是哪一层要等选完路才知道
   * （奇想的下一层兵和修真的不是同一批）。所以第一层末的那次结算，
   * 岔口必须排在发奖前面。
   */
  const award = (): void => {
    if (!run) return;
    const notes = bossRewards(run, rng);
    const last = run.layer >= 3;
    if (last) {
      run.over = {
        win: true,
        title: '常规结局 · 破钟',
        body: '钟楼倒了，钟声断在半途。这一代到此为止——你没有再往前走。',
      };
    }
    showResultThen(root, `${node.title} · 已破`, `战利品：${notes.join('；')}。`, () => {
      if (!run) return;
      if (run.layer >= 3) {
        showOver(root);
        return;
      }
      nextLayer(run, run.seed);
      showInterlude(root);
    });
  };

  /*
   * 第一层末**不再弹四选一**：路在这一层里已经由事件/试炼决定了。
   * 没锁任何一支 = 正史——"完全不作为，自然就进原版"。
   * `resolveWorld` 必须在 `award()` 之前：战利品里那一个"下一层的兵"
   * 要按已经定下来的世界抽。
   */
  if (r.layer === 1) resolveWorld(r);
  award();
}

/*
 * 这里原来是「四种历史」的四选一面板（`showWorldChoice`）。
 *
 * 2026-11-27 按反馈删掉：路不再在通关时挑，而是第一层的事件（军备）与
 * 特殊战斗（奇想 / 修真）里一点点定下来的；什么都没做就是正史。
 * 所以 L1 末只需要 `resolveWorld`，没有面板。
 */

function showInterlude(root: HTMLElement): void {
  if (!run) return;
  const theme = themeOf(run);
  root.innerHTML = `
    <div class="rg-inter">
      <h2>${theme.name}</h2>
      <p>${theme.subtitle}</p>
      <p class="rg-dim">身上带着 ${armyCount(run.army)} 个兵、${run.gold} 金、${run.relics.length} 件藏品。</p>
      <button class="rg-btn big" data-act="go">继续</button>
    </div>`;
  root.onclick = (e) => {
    if ((e.target as HTMLElement | null)?.closest('[data-act="go"]')) showMap(root);
  };
}

// ------------------------------------------------------------------ 通用

function showResultThen(root: HTMLElement, title: string, body: string, next?: () => void): void {
  if (!run) return;
  const host = document.createElement('div');
  host.className = 'rg-mask';
  host.innerHTML = `<div class="rg-modal small">
      <h3>${escapeHtml(title)}</h3>
      <p class="rg-body">${escapeHtml(body)}</p>
      <div class="rg-choices"><button class="rg-choice" data-ok="1"><b>继续</b><span></span></button></div>
    </div>`;
  document.body.appendChild(host);
  host.onclick = (e) => {
    const ok = (e.target as HTMLElement | null)?.closest('[data-ok]');
    if (!ok) return;
    host.remove();
    if (next) next();
    else if (run?.over) showOver(root);
    else showMap(root);
  };
}

function showOver(root: HTMLElement): void {
  if (!run) return;
  // 一局结束了就不该再"继续"：这份档留着只会在开局页骗人点进去
  clearSave();
  const r = run;
  const over = r.over ?? { win: false, title: '结束', body: '' };
  syncBgmScene(over.win ? 'victory' : 'defeat');
  root.innerHTML = `
    <div class="rg-over ${over.win ? 'win' : 'lose'}">
      <h2>${escapeHtml(over.title)}</h2>
      <p class="rg-body">${escapeHtml(over.body)}</p>
      <dl class="rg-stats">
        <div><dt>打到的层</dt><dd>第 ${r.layer} 层</dd></div>
        <div><dt>走完的步</dt><dd>${r.step}/${STEPS_PER_LAYER}</dd></div>
        <div><dt>剩下的兵</dt><dd>${armyCount(r.army)}</dd></div>
        <div><dt>藏品</dt><dd>${r.relics.length}</dd></div>
        <div><dt>金币</dt><dd>${r.gold}</dd></div>
      </dl>
      <div class="rg-over-btns">
        <button class="rg-btn big" data-act="again">再来一局</button>
        ${exitBtn('rg-btn ghost')}
      </div>
    </div>`;
  root.onclick = (e) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest('[data-act="exit"]')) {
      exitToTitle?.();
      return;
    }
    if (!el?.closest('[data-act="again"]')) return;
    run = null;
    showStart(root);
  };
}

/** 通用三选一面板（事件/商店/休整/战利品共用） */
function openModal(
  _root: HTMLElement,
  head: string,
  options: Array<RewardOption | { id: string; title: string; sub: string; effect?: undefined }>,
  onPick: (id: string) => void,
  onCancel?: () => void,
): void {
  const host = document.createElement('div');
  host.className = 'rg-mask';
  host.innerHTML = `<div class="rg-modal">
      ${head}
      <div class="rg-choices">
        ${options
          .map(
            (o) => `<button class="rg-choice" data-pick="${o.id}">
              <b>${escapeHtml(o.title)}</b><span>${escapeHtml(o.sub ?? '')}</span>
            </button>`,
          )
          .join('')}
      </div>
      ${onCancel ? '<button class="rg-cancel" data-cancel="1">离开</button>' : ''}
    </div>`;
  document.body.appendChild(host);
  host.onclick = (e) => {
    const el = e.target as HTMLElement | null;
    const pick = el?.closest<HTMLElement>('[data-pick]')?.dataset.pick;
    if (pick !== undefined) {
      host.remove();
      onPick(pick);
      return;
    }
    if (el?.closest('[data-cancel]')) {
      host.remove();
      onCancel?.();
    }
  };
}

function cleanup(): void {
  cleanupBattle?.();
  cleanupBattle = null;
  document.querySelectorAll('.rg-mask').forEach((el) => el.remove());
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}
