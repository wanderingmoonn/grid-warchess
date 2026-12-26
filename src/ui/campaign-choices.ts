import { EARTH, boardIdOf } from '../core/board.ts';
import type { PlayerView } from '../core/fog.ts';
import { cityChoices, lostCityOf, type CityChoices, type FormerCity } from '../core/campaign-choices.ts';
import type { PlayerId } from '../core/types.ts';

const advice: Record<CityChoices['status'], string> = {
  ready: '驻军已就位。选中城址里的部队即可重建。',
  enter: '本回合有部队能走进城址。先入城，存活并站稳后再重建。',
  short: '先补足金币。也可以保留兵力，寻找反攻机会。',
  occupied: '城址内有可见敌军，先清场再重建。',
  blocked: '目前没有可确认的一步入城路线。可以靠近城址或转向反攻。',
  scout: '城址需侦察。先看清整个城址，再判断能否重建。',
  taken: '城址已被接管。需要重新攻破城防。',
};

export function cityChoicesPanel(doc: Document, data: CityChoices, focus: (x: number, y: number) => void) {
  const panel = doc.createElement('section');
  panel.className = 'recovery-options';
  panel.setAttribute('aria-label', '失城后的选择');
  const row = (tag: string, text: string) => {
    const el = doc.createElement(tag);
    el.textContent = text;
    panel.appendChild(el);
    return el;
  };
  const point = (pt: CityChoices['home']) => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm';
    btn.textContent = pt.label;
    btn.title = '定位到棋盘，不执行指令';
    btn.addEventListener('click', () => focus(pt.x, pt.y));
    return btn;
  };
  const head = row('header', '城池失守');
  head.appendChild(point(data.home));
  row('p', advice[data.status]);
  if (data.cost !== undefined) {
    row('strong', '重建 ' + data.cost + ' 金 · ' + (data.short ? '还差 ' + data.short + ' 金' : '金币足够') +
      ' · 恢复 ' + data.hp + ' 耐久');
  }
  if (data.routes.length) {
    const routes = row('div', '');
    routes.className = 'objective-links';
    for (const route of data.routes) routes.appendChild(point(route));
  }
  row('h4', '反攻方向');
  if (data.enemies.length) {
    const targets = row('div', '');
    targets.className = 'objective-links';
    for (const enemy of data.enemies) targets.appendChild(point(enemy));
  } else row('p', '敌城需侦察');
  row('small', '按钮只定位。路线按当前视野估算，途中仍可能遭遇敌人。');
  const close = doc.createElement('button');
  close.className = 'btn btn-sm btn-primary';
  close.type = 'button';
  close.textContent = '继续指挥';
  close.addEventListener('click', () => panel.closest<HTMLElement>('[popover]')?.hidePopover?.());
  panel.appendChild(close);
  return panel;
}

/** 对策只存在本机界面中。轮到自己时提醒一次，随时可从顶栏重新打开。 */
export function createRecoveryGuide() {
  const previous = new Map<PlayerId, FormerCity>();
  const lost = new Map<PlayerId, FormerCity>();
  const prompted = new Map<PlayerId, string>();
  let cached: { view: PlayerView; p: PlayerId; panel: HTMLElement } | undefined;
  function reset() {
    previous.clear();
    lost.clear();
    prompted.clear();
    cached = undefined;
  }
  function update(view: PlayerView, p: PlayerId) {
    const s = view.state;
    const last = previous.get(p);
    if (last && !s.cities.some(c => c.id === last.id && c.owner === p && !c.ruined)) lost.set(p, last);
    const owned = s.cities.find(c => c.owner === p && boardIdOf(c) === EARTH && !c.ruined);
    if (owned) previous.set(p, { id: owned.id, x: owned.x, y: owned.y });
    else previous.delete(p);
    const home = lostCityOf(view, p, lost.get(p));
    if (!home) {
      lost.delete(p);
      prompted.delete(p);
      cached = undefined;
      return;
    }
    lost.set(p, home);
    if (s.current !== p) return;
    return {
      mount(top: HTMLElement, canPrompt: boolean, focus: (x: number, y: number) => void) {
        const info = top.querySelector<HTMLElement>('[data-ref="goal-info"]');
        if (!info) return;
        if (!cached || cached.view !== view || cached.p !== p) {
          const panel = cityChoicesPanel(info.ownerDocument, cityChoices(view, p, home), (x, y) => {
            info.hidePopover?.();
            focus(x, y);
          });
          cached = { view, p, panel };
        }
        if (cached.panel.parentNode !== info) {
          info.querySelector('.recovery-options')?.remove();
          info.prepend(cached.panel);
        }
        if (canPrompt && prompted.get(p) !== home.id && info.isConnected && info.showPopover) {
          prompted.set(p, home.id);
          info.showPopover();
          info.querySelector<HTMLElement>('.recovery-options .btn-primary')?.focus({ preventScroll: true });
        }
      },
    };
  }
  return { reset, update };
}
