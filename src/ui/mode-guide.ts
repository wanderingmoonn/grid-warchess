import { MIN_EVAC_TURN } from '../core/roguelike/runner.ts';
import { musouRevivalOptions } from '../core/rules.ts';
import { startGoldFor } from '../core/setup.ts';
import type { GameState, PlayerId } from '../core/types.ts';
import { levelGoalDisplay } from './level-goal-line.ts';

type Mode = 'musou' | 'expedition';
export type GuideKey = 'expedition-base' | 'expedition-raid' | 'musou-battle';
const storageKey = 'warchess:mode-guide:v1';
const sessionSeen = new Set<GuideKey>();

function readFlags(): Partial<Record<GuideKey, boolean>> {
  try {
    const flags = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (flags && typeof flags === 'object' && !Array.isArray(flags)) return flags;
  } catch { /* 隐私模式或损坏的记录 */ }
  return {};
}

export function isGuideDismissed(key: GuideKey): boolean {
  return sessionSeen.has(key) || readFlags()[key] === true;
}

export function dismissGuide(key: GuideKey): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ ...readFlags(), [key]: true }));
  } catch { sessionSeen.add(key); }
}

export function resetGuides(): void {
  sessionSeen.clear();
  try { localStorage.removeItem(storageKey); } catch { /* 仅能清除本页记录 */ }
}

const steps = {
  musou: [
    ['以战养战 · 击杀赚赏金', '城池不产兵，也不产金。用开局守军消灭来敌赚取赏金。选中敌军，就能看到击杀可得多少金币。'],
    ['随时进化 · 不占行动', '选中己方守军，在右侧面板点「进化」，沿进化链提升战力。进化不消耗本回合的移动或攻击机会。遇到分支只能选一条路线。'],
    ['回城休整 · 点城复活', '让受伤的守军退回己方城内，每次己方回合开始时按比例回血。开局守军阵亡后，点己方城池，花双倍金币从初始兵种重新培养。'],
    ['守住末波 · 确认目标', '进化到满级后仍要迎战后续波次。留意顶栏的援军时间和末波目标，提前把守军调回城边。通关后可在选关页勾选困难挑战，争取 3 星。'],
  ],
  expedition: [
    ['远征营地 · 选区编队', '先从 E1 起步，勾选出勤小队。启用扩展后还可开放更高战区。每次出勤从 6 种地貌和 5 种局势词条中随机组合。兵营为空时，出发会自动签发免费起步小队。'],
    ['三格背囊 · 五档稀有度', '每名士兵有 3 格背囊，装备和战利品共用，出发前记得留空格。同类装备只生效一件，取最高品质。五档配色依次为普通、精良、稀有、史诗、传说。'],
    ['搜寻宝箱 · 警惕守军', '踩上宝箱自动开箱拾取。1 档散落箱直接开，有机会获得钥匙。2、3 档上锁箱要消耗钥匙。深处高阶箱可出紫色、金色装备和兵种解锁许可。留意哨兵警戒范围和巡逻路线。'],
    ['回城撤离 · 养成循环', `第 ${MIN_EVAC_TURN} 回合起，让存活部队回到己方城内，点顶部「撤离」带回装备、许可、金币和老兵经验。城外部队及装备会损失，全灭也会失去兵员和装备。回营治疗、换装、解锁兵种、接委托。首次出勤可以先在营地做一次撤离练习。`],
  ],
};

export function openModeGuide(mode: Mode, onClose?: () => void): HTMLElement {
  const pages = steps[mode];
  const previous = document.activeElement as HTMLElement | null;
  const mask = document.createElement('div');
  mask.className = 'modal-mask mode-guide-mask';
  mask.innerHTML = `<div class="modal mode-guide-modal" role="dialog" aria-modal="true"
    aria-labelledby="mg-title" data-mode-guide="${mode}">
    <div class="modal-head"><h2 id="mg-title">${mode === 'musou' ? '无双模式' : '远征搜掠'} · 玩法引导</h2>
      <div class="mg-steps">${pages.map(([title], i) =>
        `<button class="btn mg-step-pill" title="${title}">${i + 1}/${pages.length}</button>`).join('')}</div>
    </div>
    <div class="modal-body mg-body" aria-live="polite"><h3></h3><p></p></div>
    <div class="modal-foot"><button class="btn mg-prev">上一步</button>
      <button class="btn btn-primary mg-next"></button></div>
  </div>`;
  const pills = [...mask.querySelectorAll<HTMLButtonElement>('.mg-step-pill')];
  const back = mask.querySelector<HTMLButtonElement>('.mg-prev')!;
  const next = mask.querySelector<HTMLButtonElement>('.mg-next')!;
  let index = 0;
  function show(i: number) {
    index = i;
    pills.forEach((pill, n) => pill.setAttribute('aria-current', n === i ? 'step' : 'false'));
    const body = mask.querySelector<HTMLElement>('.mg-body')!;
    body.querySelector('h3')!.textContent = pages[i][0];
    body.querySelector('p')!.textContent = pages[i][1];
    body.scrollTop = 0;
    back.disabled = i === 0;
    next.textContent = i === pages.length - 1 ? '开始体验' : '下一步';
  }
  function close() {
    window.removeEventListener('keydown', keydown, true);
    mask.remove();
    previous?.focus({ preventScroll: true });
    onClose?.();
  }
  function keydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    } else if (e.key === 'Tab' && (e.shiftKey ? document.activeElement === pills[0] : document.activeElement === next)) {
      e.preventDefault();
      (e.shiftKey ? next : pills[0]).focus();
    }
  }
  pills.forEach((pill, i) => { pill.onclick = () => show(i); });
  back.onclick = () => show(index - 1);
  next.onclick = () => index === pages.length - 1 ? close() : show(index + 1);
  mask.onclick = e => { if (e.target === mask) close(); };
  show(0);
  document.body.append(mask);
  window.addEventListener('keydown', keydown, true);
  pills[0].focus();
  return mask;
}

export function expeditionBaseGuideHtml(): string {
  if (isGuideDismissed('expedition-base')) return '';
  return `<section class="mode-guide-banner">
    <div class="rb-row"><strong>首次出勤</strong><div class="mg-actions">
      <button type="button" class="btn btn-primary btn-sm" data-act="practice-evac">撤离与配装练习</button>
      <button class="btn btn-sm" data-act="open-guide">查看详细引导</button>
      <button class="btn btn-sm" data-act="dismiss-guide">知道了</button>
    </div></div>
    <ol>${['选区留空格', '踩箱自动拾取', `第 ${MIN_EVAC_TURN} 回合起可撤`, '营地换装接委托'].map((label, i) =>
      `<li><b>${i + 1}</b> ${label}</li>`).join('')}</ol>
  </section>`;
}

interface CoachContext {
  state: GameState;
  me: PlayerId;
  mode: Mode | null;
  evolved?: boolean;
  evacReady?: boolean;
  /** 远征：这一关踩过箱子（`activeRaid.lootLog` 非空） */
  looted?: boolean;
  onOpenGuide: (mode: Mode) => void;
}

function checklist(ctx: CoachContext) {
  const { mode, state, me, evolved, evacReady } = ctx;
  if (mode === 'expedition') {
    /*
     * 起：箱子当场开成物品进 `Unit.items`（`slot:'gear'`），不再记 `state.picked` 账。
     * 判据：开箱日志 `ctx.looted`（远征 `activeRaid.lootLog` 有条目 = 踩过箱子）或旧账 `state.picked`。
     */
    const picked = (state.picked?.length ?? 0) > 0 || ctx.looted === true;
    return [
      { done: picked, text: '移动部队踩上宝箱，自动开箱拾取' },
      { done: picked && state.turn >= 2, text: '留意顶部地貌与局势，避开敌军巡逻并预留背囊空格' },
      { ready: evacReady, text: evacReady ? '已可撤离！点击顶部「撤离」带回收获' : `第 ${MIN_EVAC_TURN} 回合起退回己方城内，点顶部「撤离」带回战利品` },
    ];
  }
  const mine = state.units.filter(u => u.owner === me);
  const logged = (word: string) => state.log?.some(e => e.player === me && e.text.includes(word));
  const openingGold = state.config.level?.setup?.gold?.[me] ?? startGoldFor(state.config.startEra);
  const earned = mine.some(u => u.kills > 0) || Object.values(state.killTally?.[me] ?? {}).some(n => n > 0) ||
    state.players[me].gold > openingGold || logged('击杀奖励') || logged('赏金');
  const revive = !mine.some(u => u.hp > 0) && state.cities.some(c =>
    c.owner === me && musouRevivalOptions(state, c).some(option => !option.reason));
  const goal = levelGoalDisplay(state, me).goalSummary;
  return [
    { done: earned, text: '击杀敌军赚取赏金' },
    { done: evolved || logged('进化成了'), text: '选中守军，在右侧面板完成首次进化（不占行动）' },
    { ready: revive, text: revive ? '守军全灭：点击己方城池可复活！' :
      '回城回合初自动回血，阵亡点城复活，迎接下波进攻' + (goal ? ' · ' + goal : '') },
  ];
}

export function removeModeCoach(): void {
  document.getElementById('mode-guide-card')?.remove();
}

export function syncModeCoach(ctx: CoachContext): void {
  const { mode, onOpenGuide } = ctx;
  const key = mode === 'musou' ? 'musou-battle' : 'expedition-raid';
  if (!mode || ctx.state.winner || isGuideDismissed(key)) return removeModeCoach();
  let card = document.getElementById('mode-guide-card');
  if (!card || card.dataset.mode !== mode) {
    removeModeCoach();
    card = document.createElement('aside');
    card.id = 'mode-guide-card';
    card.className = 'mode-guide-card';
    card.dataset.mode = mode;
    card.innerHTML = `<div class="mg-actions"><strong>${mode === 'musou' ? '无双' : '远征'}实战引导</strong>
      <button class="btn btn-sm mg-toggle" aria-expanded="true">收起</button>
      <button class="btn btn-sm mg-detail">详细说明</button>
      <button class="btn btn-sm mg-dismiss">不再提示</button></div>
      <ol class="mg-checklist" aria-live="polite"><li></li><li></li><li></li></ol>`;
    const toggle = card.querySelector<HTMLButtonElement>('.mg-toggle')!;
    const list = card.querySelector<HTMLElement>('.mg-checklist')!;
    toggle.onclick = () => {
      list.hidden = !list.hidden;
      toggle.setAttribute('aria-expanded', String(!list.hidden));
      toggle.textContent = list.hidden ? '展开引导' : '收起';
      card!.classList.toggle('is-collapsed', list.hidden);
    };
    card.querySelector<HTMLButtonElement>('.mg-dismiss')!.onclick = () => {
      dismissGuide(key);
      removeModeCoach();
    };
    document.body.append(card);
  }
  card.querySelector<HTMLButtonElement>('.mg-detail')!.onclick = () => onOpenGuide(mode);
  const rows = checklist(ctx);
  const ready = rows.findIndex(r => r.ready);
  const active = ready >= 0 ? ready : rows.findIndex(r => !r.done);
  card.querySelectorAll('li').forEach((li, i) => {
    const row = rows[i];
    const label = (row.done ? '✓ ' : `${i + 1}  `) + row.text;
    if (li.textContent !== label) li.textContent = label;
    li.classList.toggle('is-done', !!row.done);
    li.classList.toggle('is-active', i === active);
    li.classList.toggle('is-ready', !!row.ready);
  });
}
