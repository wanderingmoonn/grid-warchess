import { magicAtkOfDef } from '../core/magic-fields.ts';
import { hatchSpecOf } from '../core/ability-registry.ts';
import { evolutionRoutes, evolutionsFrom, evolveCost, isMusouPeakType } from '../core/musou/rules.ts';
import { musouEvolutionRestriction, musouRevivalOptions } from '../core/rules.ts';
import { createMatch } from '../core/setup.ts';
import type { GameState, MatchConfig, PlayerId } from '../core/types.ts';
import { esc as escapeHtml } from './level-html.ts';

/** 展开时只画当前单位仍可走的树，树枝上是单步花费，终点另列从现在起的总价。 */
export function evolutionTree(s: GameState, routes: ReturnType<typeof evolutionRoutes>): string {
  if (!routes.some((path) => path.length > 2)) return '';
  function rows(paths: typeof routes, depth: number, spent: number): string {
    const steps = new Set(paths.map((path) => path[depth]!));
    return `<ul>${[...steps].map((step) => {
      const through = paths.filter((path) => path[depth] === step);
      const from = through[0]![depth - 1]!.type;
      const cost = evolveCost(s, from, step.type);
      const total = spent + cost;
      const end = isMusouPeakType(s, step.type);
      return `<li><span class="evolve-step">${escapeHtml(s.unitTypes[step.type]!.name)} <small>${cost} 金</small></span>${
        end ? `<b>${escapeHtml(step.role)} <span>共 ${total} 金</span></b>` : rows(through, depth + 1, total)
      }</li>`;
    }).join('')}</ul>`;
  }
  return `<details class="evolve-tree">
    <summary>查看进化树 · ${routes.length} 个终点</summary>
    <div class="hint">单步价格列在右侧，合计从当前兵种算起。</div>
    ${rows(routes, 1, 0)}
  </details>`;
}

export function evolutionDescription(s: GameState, routes: ReturnType<typeof evolutionRoutes>, to: string) {
  const paths = routes.filter(p => p[1]?.type === to);
  const step = paths[0]?.[1];
  const def = s.unitTypes[to]!;
  const ends = paths.map(p => escapeHtml(s.unitTypes[p[p.length - 1]!.type]!.name));
  const burst = def.burst ? ' × ' + def.burst : '';
  const splash = def.splash ? ` · ${def.splashLine ? '直线' : ''}溅射 ${def.splash}` : '';
  const magic = magicAtkOfDef(def);
  const stats = step ? `攻 ${def.atk}${burst}${magic ? ' · 魔攻 ' + magic : ''} · 甲 ${def.armor} · 移 ${def.move} · 射程 ${def.range}${splash}` : '';
  const destinations = ends.length > 3 ? ends.slice(0, 2).join(' / ') + ` 等 ${ends.length} 种` : ends.join(' / ');
  return { step, stats, destinations };
}

/** 简报和实战读取同一条路线、价格和限制。只投影开局，不写入存档或进度。 */
export function musouOpening(s: GameState, me: PlayerId): string {
  const city = s.cities.find(c => c.owner === me && !c.ruined);
  const revive = city ? musouRevivalOptions(s, city) : [];
  const seen = new Set<string>();
  const rows: string[] = [];
  for (const u of s.units) {
    if (u.owner !== me || seen.has(u.type)) continue;
    seen.add(u.type);
    const routes = evolutionRoutes(s, u.type);
    if (!routes.some(r => r[1])) continue;
    const options = evolutionsFrom(s, u);
    const type = s.unitTypes[u.type]!;
    const name = escapeHtml(type.name);
    const price = revive.find(o => o.def.id === u.type)?.cost;
    const choices = options.map(o => {
      const { step, stats, destinations } = evolutionDescription(s, routes, o.to);
      const blocked = musouEvolutionRestriction(s, u, o.to);
      const role = step && escapeHtml(step.role);
      const tactic = u.type === 'scout' && o.to === 'knight' ? '贴身截住先头兵，靠移速换防。'
        : u.type === 'scout' && o.to === 'med_horsearcher' ? '留出射距，往后可选范围轰击或破甲。' : '';
      return `<div class="musou-branch" data-branch="${escapeHtml(o.to)}">
        <b>${escapeHtml(o.name)} <span>${o.cost} 金</span></b>
        <strong>${role ?? ''}</strong>${tactic}
        <small>${stats}</small>
        ${destinations && !isMusouPeakType(s, o.to) ? '<small>终点 · ' + destinations + '</small>' : ''}
        ${blocked ? '<small>' + escapeHtml(blocked) + '</small>' : ''}
      </div>`;
    });
    const hs = hatchSpecOf(type);
    const hatch = hs && options.some(o => o.to === hs.into)
      ? `也可以等 ${u.hatchLeft ?? hs.turns} 个己方回合免费孵化。` : '';
    rows.push(`<article data-musou-start="${escapeHtml(u.type)}">
      <h4>${name} · ${options.length > 1 ? '首次进化择一' : '首次进化'}</h4>
      <div class="musou-branches">${choices.join('')}</div>
      ${hatch ? '<p>' + hatch + '</p>' : ''}
      ${price !== undefined ? `<p class="musou-reserve">阵亡后点城复活 <b>${price} 金</b>（双倍造价）。从${name}重新培养，已花的进化费不返还。</p>` : ''}
      ${evolutionTree(s, routes)}
    </article>`);
  }
  return rows.length ? `<section class="field musou-opening">
    <div class="field-label">开局 ${s.players[me].gold} 金 · 进化与复活</div>
    <div class="field-hint">进化不占行动，每次分叉只能选一条路线。${revive.length ? '只有开局可升级的守军阵亡后才能补回。' : ''}</div>
    ${rows.join('')}
  </section>` : '';
}

/** 配置窗口会反复绘制。在战斗参数变化时才重算这份预览。 */
export function createMusouPreview() {
  let key = '';
  let html = '';
  return (config: MatchConfig, seed: number, seat: PlayerId) => {
    if (!config.level?.musou || config.level.musou.evolution === 'legacy') return '';
    const input = JSON.stringify([config, seed, seat]);
    if (input !== key) {
      key = input;
      try {
        html = musouOpening(createMatch(structuredClone(config), seed), seat);
      } catch {
        html = '';
      }
    }
    return html;
  };
}
