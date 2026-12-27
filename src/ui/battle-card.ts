/**
 * 战报卡的界面层：一张盖住屏幕的卡 + 两个出口（存图、复制文字）。
 *
 * 为什么自己画 canvas 而不是"把 HTML 截成图"：把 DOM 转图要么引依赖（html2canvas），
 * 要么走 SVG foreignObject + drawImage——后者对外链字体、跨域图片、浏览器的
 * 安全策略都很敏感，一个环境不一样就白屏。卡面就这么几行字，2D 画布直接画，
 * 结果是确定的。
 *
 * jsdom 里没有 canvas（getContext 返回 null），所以"存成图片"那颗按钮在那种环境
 * 下会被收起来——界面用例只验结构和文案，不去碰像素。
 */
import { cycleDialogTab } from './dialog-keys.ts';
import { battleCardText, type BattleCardData } from '../core/battle-card.ts';

const W = 720;
const H = 560;

function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * 按**像素宽**截断，不是按字数。
 *
 * 原来写的是 `slice(0, 33)`：中文 33 个字在 17px 下是 561px，能塞进 608 的宽度；
 * 可玩家名、城名里夹着英文和数字时，34 个字符可能只有 300px（留一片空白），
 * 也可能因为全角标点撑到 640px（压到卡片边上）。字数是猜的，量出来才是准的。
 */
function fitText(g: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (g.measureText(text).width <= maxW) return text;
  let cut = text;
  while (cut.length > 1 && g.measureText(`${cut}…`).width > maxW) cut = cut.slice(0, -1);
  return `${cut}…`;
}

/** 把卡画到画布上。返回 null = 这个环境没有 2D 画布（jsdom / 老浏览器） */
export function drawBattleCard(d: BattleCardData, doc: Document): HTMLCanvasElement | null {
  const canvas = doc.createElement('canvas');
  const g = canvas.getContext?.('2d');
  if (!g) return null;
  const hasChallenges = (d.challenges?.length ?? 0) > 0;
  const cardH = hasChallenges ? 636 : H;
  canvas.width = W;
  canvas.height = cardH;

  // 底：和游戏同一个米色，圆角 + 细边
  g.fillStyle = '#f2efe8';
  g.fillRect(0, 0, W, cardH);
  g.fillStyle = '#ffffff';
  roundRect(g, 24, 24, W - 48, cardH - 48, 18);
  g.fill();
  g.strokeStyle = '#ded8cc';
  g.lineWidth = 2;
  g.stroke();

  // 顶部色带：赢是红，输是灰蓝
  g.fillStyle = d.winner ? (d.iWon ? '#b8433a' : '#6b7280') : '#9a9287';
  roundRect(g, 24, 24, W - 48, 10, 5);
  g.fill();

  const pad = 56;
  g.textBaseline = 'top';

  g.fillStyle = '#6b6459';
  g.font = '600 16px system-ui, "Microsoft YaHei", sans-serif';
  g.fillText('时代与回旋镖 · 战报', pad, 62);

  // 标题：一句话说清结果。用「胜利/失败」而不是「我赢了/我输了」——
  // 这张卡是要转发出去的，别人看不到"我"是谁，第一人称在别人手里会读成他自己。
  g.fillStyle = '#2b2823';
  g.font = '800 40px system-ui, "Microsoft YaHei", sans-serif';
  const head = d.winner ? (d.iWon ? '胜利' : '失败') : '平局';
  g.fillText(head, pad, 90);

  /*
   * 破城回合：卡面上最想被看到的那一个，所以给最大字号。
   *
   * 三档要分清，别图省事合成一档：
   *   · 有胜负、破过城 → 大号数字（赢了写「破城」，输了写「对方破城」，
   *     因为那座城未必是我的——对方可能先拿了中立城，写「被破城」会撒谎）；
   *   · 有胜负、没破城 → 这局赢法不是攻城，写"撑到第几回合"；
   *   · 平局 → 没有"破城回合"这回事，只写打了多久。
   * 之前把平局也塞进第二档，`by` 会退化成"我"，卡上就出现了"对方破城"配着
   * 我自己那一刀——同一张卡自相矛盾。
   */
  const bigTurn = d.winner ? (d.time ? d.breachTime ?? null : d.winTurn) : null;
  if (bigTurn !== null) {
    g.fillStyle = d.iWon ? '#b8433a' : '#6b7280';
    g.font = '800 64px system-ui, "Microsoft YaHei", sans-serif';
    const num = typeof bigTurn === 'string' ? bigTurn : `第${bigTurn}回合`;
    const wNum = Math.min(g.measureText(num).width, W - 2 * pad - 110);
    g.fillText(num, pad, 146, wNum);
    g.fillStyle = '#9a9287';
    g.font = '500 20px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText(d.iWon ? '破城' : '对方破城', pad + wNum + 12, 190);
  } else {
    g.fillStyle = '#6b6459';
    g.font = '600 22px system-ui, "Microsoft YaHei", sans-serif';
    const result = d.time ?? (d.winner ? `第 ${d.turns} 回合${d.iWon ? '取胜' : '失利'}` : `打了 ${d.turns} 回合，没分出胜负`);
    g.fillText(result, pad, 160, W - 2 * pad);
  }

  // MVP
  g.fillStyle = '#faf8f4';
  roundRect(g, pad, 238, W - pad * 2, 78, 12);
  g.fill();
  g.fillStyle = '#9a9287';
  g.font = '600 14px system-ui, "Microsoft YaHei", sans-serif';
  g.fillText('MVP 兵种', pad + 20, 252);
  /*
   * 名字和右侧那串数字在同一行：先量右边的，再把名字压进剩下的宽度。
   * 反过来做（先写名字再看右边）在扩展兵种上会撞——"星界龙骑士"这类长名字
   * 一多，右侧的击杀数就叠在名字尾巴上，两边都看不清。
   */
  const mvpName = d.mvp ? d.mvp.name : '没有击杀';
  const mvpStat = d.mvp ? `击杀 ${d.mvp.kills} · 终局存活 ${d.mvp.alive}` : '';
  const statFont = '600 18px system-ui, "Microsoft YaHei", sans-serif';
  g.font = statFont;
  const statW = mvpStat ? g.measureText(mvpStat).width : 0;
  const nameMax = W - pad * 2 - 40 - statW - 24;
  g.fillStyle = '#2b2823';
  g.font = '700 26px system-ui, "Microsoft YaHei", sans-serif';
  g.fillText(fitText(g, mvpName, Math.max(60, nameMax)), pad + 20, 274);
  if (mvpStat) {
    g.fillStyle = '#6b6459';
    g.font = statFont;
    g.fillText(mvpStat, W - pad - 20 - statW, 280);
  }

  // 关键三步
  const innerW = W - pad * 2;
  g.fillStyle = '#9a9287';
  g.font = '600 14px system-ui, "Microsoft YaHei", sans-serif';
  g.fillText('关键三步', pad, 336);
  g.fillStyle = '#2b2823';
  g.font = '500 17px system-ui, "Microsoft YaHei", sans-serif';
  d.steps.slice(0, 3).forEach((line, i) => {
    const y = 360 + i * 30;
    // 超长就截断：卡面是给人扫一眼的，不是让人读小作文
    const prefix = `${i + 1}. `;
    const rest = fitText(g, line, innerW - g.measureText(prefix).width);
    g.fillText(`${prefix}${rest}`, pad, y);
  });

  // 困难模式星级结算（仅本局勾选了困难挑战时出现）
  if (hasChallenges && d.challenges) {
    const chals = d.challenges.slice(0, 3);
    const passed = chals.filter((c) => c.status === 'pass').length;
    const boxY = 456;
    const boxH = 74;
    g.fillStyle = '#fbf7ea';
    roundRect(g, pad, boxY, innerW, boxH, 12);
    g.fill();
    g.strokeStyle = '#e0c78d';
    g.lineWidth = 1.5;
    g.stroke();

    g.fillStyle = '#a8761a';
    g.font = '700 14px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText(`★ 困难挑战结算 · 达成 ${passed}/${chals.length} ★`, pad + 16, boxY + 13);

    const colW = (innerW - 32) / chals.length;
    g.font = '600 15px system-ui, "Microsoft YaHei", sans-serif';
    /* 这次通关达成的挑战数决定这次星是什么材质（2026-12-16）：1 铜 / 2 银 / 3 金 */
    const passedNow = chals.filter((c) => c.status === 'pass').length;
    const gradeColor = passedNow >= 3 ? '#f3c44f' : passedNow === 2 ? '#c9d1d9' : '#c47a44';
    chals.forEach((c, idx) => {
      const ok = c.status === 'pass';
      g.fillStyle = ok ? gradeColor : '#8b8378';
      const label = `${ok ? '★' : '☆'} ${c.title}`;
      g.fillText(fitText(g, label, colW - 8), pad + 16 + idx * colW, boxY + 41);
    });
  }

  // 页脚：双方比分 + 种子
  g.fillStyle = '#9a9287';
  g.font = '500 14px system-ui, "Microsoft YaHei", sans-serif';
  /*
   * 两边的比数之间要有**看得见的分隔**。
   *
   * 原来只用一个全角空格，两人局读起来是"我 9 兵 / 时代 5　电脑·高级 3 兵 / 时代 4"——
   * 扫一眼会以为是一整串。竖线是卡面上最便宜的分界，不比加行高更占地方。
   * 玩家名是自己起的，四人局四条拼起来能长到溢出，所以量着缩，别让字顶出卡片。
   */
  g.fillText(
    fitText(
      g,
      d.sides.map((x, i) => `${x.name}${i && d.limitedView ? '（可见）' : ''} ${x.units} 兵 / ${x.cities} 城` +
        (x.era ? ' / 时代 ' + x.era : '')).join('　|　'),
      innerW,
    ),
    pad,
    cardH - 90,
  );
  g.fillText(fitText(g, `${d.campaignRule ? d.campaignRule + ' · ' : ''}${d.board} · 种子 ${d.seed} · v${d.build}`, innerW), pad, cardH - 66);

  return canvas;
}

export interface BattleCardCampaignMeta {
  chapterTitle: string;
  levelNum?: string;
  levelName: string;
  victory: boolean;
  newlyCleared?: boolean;
  /** 本关累计星数（0~3）；教学或无星级关卡可为 null */
  stars: number | null;
  commander: string;
  portraitSvg: string;
  epilogue: string;
}

export interface BattleCardHooks {
  onRetry?: () => void;
  onReview?: (step: number) => void;
  /** 复制到剪贴板；返回 false = 这个环境复制不了（由调用方兜底提示） */
  onCopied?: () => void;
  /**
   * 「回路线图」的标签（2026-12-05 步 4）。
   *
   * **不传就是没有这个按钮**。什么时候传由调用方决定：
   * 只有"赢了 + 这一局是路线图上的关"才该出现——自由对局没有路线图可回。
   *
   * 为什么不在这里判断：这张卡只管画，它不知道"这一局算不算通关"。
   * 那个判断要读章数据，属于调用方。
   */
  backLabel?: string;
  /** 点「回路线图」。调用方负责关面板、开关卡页 */
  onBack?: () => void;
  /**
   * 「下一关」的标签（2026-12-06）。
   *
   * **只有"这一关打完、下游唯一确定"时才传。**
   *
   * 用户的原话：「弹出战报卡下面除了'回到选关'按钮之外加一个'下一关'按钮，
   * 如果有分支的话就没有这个按钮。」
   *
   * 为什么分叉就不给：「下一关」这个词默认了**只有一条路**。
   * 有二选一的时候该回路线图让玩家自己挑，塞一个"下一关"等于替他做决定。
   *
   * 和 `backLabel` 一样，判不算得由调用方决定——这张卡只负责画。
   */
  nextLabel?: string;
  /** 点「下一关」。调用方负责关面板、直接开下一关 */
  onNext?: () => void;
  /** 战役结算荣誉演出信息（星级勋章 + 指挥官凯旋/复盘评语）。 */
  campaign?: BattleCardCampaignMeta;
}

/**
 * 打开战报卡。返回关闭函数。
 *
 * 卡片挂在 body 上，不挂 #app：右侧面板每帧重写，挂进去会被冲掉——
 * 和教程卡片、首页是同一个理由。
 */
export function openBattleCard(
  data: BattleCardData,
  host: HTMLElement,
  hooks: BattleCardHooks = {},
): () => void {
  const doc = host.ownerDocument;
  const nav = doc.defaultView?.navigator as
    | (Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d: ShareData) => boolean })
    | undefined;
  const canShare = typeof nav?.share === 'function';
  /*
   * 「主色只给一个」：三个按钮（存图 / 回路线图 / 下一关）里，
   * 优先级 下一关 > 回路线图 > 存图。并排三个主色玩家看不出该点哪个。
   */
  const hasPrimary = !!hooks.onRetry || !!(hooks.nextLabel && hooks.onNext) || !!(hooks.backLabel && hooks.onBack);
  /** 按钮文字要转义：`backLabel` / `nextLabel` 是调用方传进来的字符串 */
  const esc = (t: string): string =>
    t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]!);
  const previous = doc.activeElement as HTMLElement | null;
  const layer = doc.createElement('div');
  layer.className = 'bc-mask';
  const canvas = drawBattleCard(data, doc);
  const imgUrl = canvas ? canvas.toDataURL('image/png') : '';

  const celeb = hooks.campaign;
  const celebHtml = celeb
    ? `<div class="bc-celebration ${celeb.victory ? 'is-win' : 'is-loss'}">
        <div class="bc-celeb-portrait">${celeb.portraitSvg}</div>
        <div class="bc-celeb-body">
          <div class="bc-celeb-top">
            <span class="bc-ribbon">${celeb.victory ? (celeb.newlyCleared ? '首通告捷' : '凯旋告捷') : '重整旗鼓'}</span>
            <span class="bc-stage">${esc(celeb.chapterTitle)}${celeb.levelNum ? ` · ${esc(celeb.levelNum)}` : ''} ${esc(celeb.levelName)}</span>
            ${
              celeb.stars !== null
                ? `<span class="bc-stars" aria-label="战绩评级 ${celeb.stars} 星">${[0, 1, 2]
                    .map(
                      (i) =>
                        `<i class="bc-star${i < celeb.stars! ? ' is-lit' : ''}" style="--i:${i}">★</i>`,
                    )
                    .join('')}</span>`
                : celeb.victory
                  ? `<span class="bc-laurel">✦ 课目通过</span>`
                  : ''
            }
          </div>
          <p class="bc-epilogue"><b>${esc(celeb.commander)}：</b>“${esc(celeb.epilogue)}”</p>
        </div>
      </div>`
    : '';

  layer.innerHTML = `
    <div class="bc-box" role="dialog" aria-modal="true" aria-label="战报卡">
      <div class="bc-head">
        <b>战报卡</b>
        <button class="bc-close" data-bc="close" type="button" title="关闭" aria-label="关闭战报卡">×</button>
      </div>
      ${celebHtml}
      ${data.limitedView ? '<p class="bc-visibility">战场记录仅显示当时可见的敌情。</p>' : ''}
      ${data.moments?.length ? `<section class="bc-moments" aria-label="关键一手">
        <div class="bc-moments-head"><b>关键一手</b><small>轮次 · 行动方 · 复盘步数</small></div>
        <div class="bc-entries">${data.moments.map(e => `
          <div class="bc-event event-${e.kind}">
            <span class="bc-event-turn">${e.time ? esc(e.time).replace(' · ', '<br>') : `第 ${e.round} 轮`}<small>第 ${e.step} 步</small></span>
            <span><b>${esc(e.title)}</b><small>${esc(e.detail)}</small></span>
            ${hooks.onReview ? `<button type="button" class="btn btn-sm" data-bc="review" data-step="${e.step}" aria-label="回看第 ${e.round} 轮${esc(e.title)}">回看</button>` : ''}
          </div>`).join('')}</div>
      </section>` : ''}
      ${imgUrl ? `<img class="bc-img" alt="${esc(battleCardText(data))}" src="${imgUrl}" />` : '<p class="bc-fallback"></p>'}
      <div class="bc-actions">
        ${
          /*
           * 有「回路线图」时，**主色留给它**（2026-12-05 步 4）。
           *
           * 两个主色按钮并排，玩家看不出该点哪个。而打完一局的下一步
           * 是回路线图看下一关亮没亮，存图是次要动作。
           */
          imgUrl ? `<button class="btn btn-sm ${hasPrimary ? '' : 'btn-primary'}" data-bc="save" type="button">存成图片</button>` : ''
        }
        ${canShare ? '<button class="btn btn-sm" data-bc="share" type="button">分享</button>' : ''}
        <button class="btn btn-sm" data-bc="copy" type="button">复制文字</button>
        ${hooks.onRetry ? '<button class="btn btn-sm btn-primary" data-bc="retry" type="button">同图重试</button>' : ''}
        ${hooks.backLabel && hooks.onBack ? `<button class="btn btn-sm ${hooks.onRetry || (hooks.nextLabel && hooks.onNext) ? '' : 'btn-primary'}" data-bc="back" type="button">${esc(hooks.backLabel)}</button>` : ''}
        ${hooks.nextLabel && hooks.onNext ? `<button class="btn btn-sm btn-primary" data-bc="next" type="button">${esc(hooks.nextLabel)}</button>` : ''}
        <button class="btn btn-sm" data-bc="close" type="button">关闭</button>
      </div>
    </div>
  `;

  // 没有 canvas 的宿主（jsdom）用纯文本兜底，保证卡片不是空的
  const fallback = layer.querySelector<HTMLElement>('.bc-fallback');
  if (fallback) fallback.textContent = battleCardText(data);

  const close = (): void => {
    const restore = layer.contains(doc.activeElement);
    layer.remove();
    doc.removeEventListener('keydown', onKey);
    if (restore) {
      const back = previous?.isConnected && previous !== doc.body ? previous : doc.getElementById('board');
      back?.focus({ preventScroll: true });
    }
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else cycleDialogTab(layer, e);
  };
  doc.addEventListener('keydown', onKey);

  layer.addEventListener('click', (e) => {
    const el = e.target as HTMLElement;
    if (el === layer) { close(); return; }
    const btn = el.closest<HTMLElement>('[data-bc]');
    if (!btn) return;
    const act = btn.dataset.bc;
    if (act === 'close') { close(); return; }
    /*
     * 回路线图（2026-12-05 步 4）：先关卡再跳，顺序不能反——
     * 反过来的话新开的面板会被这张卡的遮罩压在下面，看着像"点了没反应"。
     */
    if (act === 'retry' && hooks.onRetry) { close(); hooks.onRetry(); return; }
    if (act === 'review' && hooks.onReview) {
      const step = Number((e.target as HTMLElement).closest<HTMLElement>('[data-step]')?.dataset.step);
      if (data.moments?.some(item => item.step === step)) { close(); hooks.onReview(step); }
      return;
    }
    if (act === 'back' && hooks.onBack) { close(); hooks.onBack(); return; }
    if (act === 'next' && hooks.onNext) { close(); hooks.onNext(); return; }
    if (act === 'save' && imgUrl) {
      const a = doc.createElement('a');
      a.href = imgUrl;
      a.download = `战报-${data.seed}-${data.turns}.png`;
      a.click();
      return;
    }
    if (act === 'share' && nav?.share) {
      /*
       * 系统分享面板（手机上才能真正把图发出去）。
       *
       * 有图的机型优先发图：战报卡的价值一半在图上，只发一行字等于没发。
       * `canShare` 不支持的浏览器会直接 reject，所以要先问一句再决定发什么。
       * 整个流程用 catch 吞掉异常——用户点"取消"也会走 reject，
       * 那不是错误，不该再弹一个"分享失败"。
       */
      const text = battleCardText(data);
      void (async () => {
        try {
          if (imgUrl && typeof File === 'function') {
            const blob = await (await fetch(imgUrl)).blob();
            const file = new File([blob], `战报-${data.seed}.png`, { type: 'image/png' });
            if (!nav.canShare || nav.canShare({ files: [file] })) {
              await nav.share!({ files: [file], text });
              return;
            }
          }
          await nav.share!({ title: '战报', text });
        } catch { /* 取消 / 不支持：静默 */ }
      })();
      return;
    }
    if (act === 'copy') {
      const text = battleCardText(data);
      const clip = doc.defaultView?.navigator?.clipboard;
      if (clip?.writeText) {
        void clip.writeText(text).then(() => hooks.onCopied?.());
      } else {
        // 老浏览器 / 非安全上下文：退回复选框，至少让人能手动复制
        const ta = doc.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        doc.body.appendChild(ta);
        ta.select();
        try { doc.execCommand?.('copy'); } catch { /* 复制不了就算了，文本已经选中 */ }
        ta.remove();
        hooks.onCopied?.();
      }
    }
  });

  host.appendChild(layer);
  layer.querySelector<HTMLButtonElement>('.bc-close')?.focus({ preventScroll: true });
  return close;
}
