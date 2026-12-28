/**
 * 设置弹窗。
 *
 * 为什么要有它：顶栏本来有一排"低频但重要"的入口（规则书 / 反馈 / 导出 / 回首页），
 * 再加上 2026-11-11 做的主题开关——它们共同的问题是**没有家**。挤在顶栏会被
 * 每回合都要看的「迷雾」「交给 AI」淹没，塞进控制台又只有开发者找得到。
 *
 * 所以给一个正经的设置面板，按"改什么"分组：
 *   · 外观：主题（旧版 / 新版）、减少动效
 *   · 声音：铃声音量
 *   · 对局：导出对局、回首页
 *   · 其它：规则书、反馈问题
 *
 * 普通对局与肉鸽共用这张面板，棋盘和对局动作由各自的控制器接入。
 */

import { diagnosticOptIn, setDiagnosticOptIn } from './diagnostics.ts';
import { uiIcon } from './icons.ts';
import { setUiMode, setUiMotion, uiMotionAllowed } from './theme.ts';
import type { UiMotionPreference } from './theme.ts';
import { chimeLabel, playChime, saveChimeVolume } from './sound.ts';
import { getSfxVolume, playSfx, setSfxVolume, sfxLabel, subscribeSfx } from './sfx.ts';
import { bgmLabel, getBgmPlaybackState, getBgmVolume, resumeAutoBgm, setBgmVolume, subscribeBgm } from './bgm.ts';
import {
  customizedKeybindingCount,
  formatBindingParts,
  formatShortcut,
  getKeybinding,
  isKeybindingCustomized,
  resetAllKeybindings,
  subscribeKeybindings,
  type ShortcutActionId,
} from './keybindings.ts';
import { openKeybindingsModal } from './keybindings-modal.ts';
import { openMusicBox } from './music-box.ts';
import type { TerrainRelief } from './terrain-relief.ts';

export interface SettingsOptions {
  /** 当前主题（legacy / modern） */
  theme: 'legacy' | 'modern';
  /** 默认棋盘视角是否为斜俯视 */
  angledBoard?: boolean;
  /** 当前局面是否支持斜俯视切换 */
  canAngle?: boolean;
  terrainRelief?: TerrainRelief;
  motionPreference: UiMotionPreference;
  /**
   * 美术贴图（地形材质 + 棋子贴图）。
   *
   * 2026-11-11 一度拆成两个开关，结果用户点了「棋子贴图」发现地面没变——
   * "切换贴图"在心智上是一个动作，拆成两个就得先知道哪个管地面。
   * 现在合并成一个按钮，两个状态仍然分开存（URL 上 `?terrain=on` / `?art=on`
   * 还能各自压控制，做 A/B 时用得上）。
   */
  /** 铃声音量 0~1 */
  chime: number;
  /** 铃声那一行右边显示的文字（"铃声 60%"，来自 sound.ts） */
  chimeText: string;
  /**
   * 正在复盘别人的棋。
   *
   * 复盘时 `state` 是别人那一局的某一帧，`export` 导出去的就是别人那局——
   * 原来顶栏那颗按钮在复盘里是藏起来的，搬进设置之后这条规矩得跟着搬过来，
   * 否则"藏了入口"变成"换了个地方露出来"。
   */
  replay?: boolean;
  /**
   * 这一局是从「考卷」开的（`?exam=`）。
   *
   * 只在为真时多出一颗「导出动作」——它导出的是**这一局人走过的每一步**，
   * 用来给判分器当"人工答案"。玩家平时不需要它，所以默认不显示。
   */
  exam?: boolean;
  /**
   * 窄屏专用：把顶栏那两颗「联机」「迷雾」也收进来。
   *
   * 360px 宽的顶栏放不下整套按钮（回合胶囊 + 交给 AI + 联机 + 迷雾 + 设置），
   * 只能横向滚——而这两颗恰恰是"一局点不到一次"的。按频率分层之后，
   * 手机顶栏只剩「回合胶囊 · 交给 AI · 设置」，一个滚动条都不用出现。
   */
  compact?: boolean;
  /** 迷雾开着吗（compact 时设置里要显示状态） */
  fog?: boolean;
  /** 看全图（纯显示，不影响 AI 与规则） */
  showAll?: boolean;
  /** 浓雾蔽野：迷雾锁定，开关只做说明 */
  blackout?: boolean;
  /** 联机房间码；null = 本机对局 */
  roomCode?: string | null;
  /** 肉鸽的战斗内设置不展示本体的导出、开局和联机入口。 */
  rogueBattle?: boolean;
  /**
   * 上帝模式的「快捷模式」：开着时按空格＝结束回合。
   *
   * 2026-12-14 从上帝模式工具栏搬进来（用户："快捷模式我觉得可以塞设置里面"）。
   * 它是"设一次就不用碰"的东西，和主题、动效同类，不该占工具栏的位置。
   *
   * 只在上帝模式里出现（`godMode` 为真）——别的模式里开也没有意义。
   */
  godQuick?: boolean;
  /** 这一局是不是上帝模式：决定上面那一行要不要露出来 */
  godMode?: boolean;
  /**
   * 开发者模式（2026-12-19）：规则书打开不涂黑的开发版册子。
   * 普通页面不传，只有调试页面明确传入开关状态。
   */
  manualDev?: boolean;
}

const chip = (on: boolean, act: string, label: string, extra = ''): string =>
  `<button class="chip${on ? ' active' : ''}" aria-pressed="${on}" data-act="${act}" ${extra}>${label}</button>`;

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PREVIEW_SHORTCUTS: ReadonlyArray<{ id: ShortcutActionId; label: string }> = [
  { id: 'nextIdle', label: '待命' },
  { id: 'centerCamera', label: '居中' },
  { id: 'toggleMinimap', label: '小地图' },
  { id: 'undo', label: '撤回' },
  { id: 'newMatch', label: '新对局' },
  { id: 'endTurn', label: '结束回合' },
];

function settingsKeyPreviewHtml(): string {
  return PREVIEW_SHORTCUTS.map(({ id, label }) => {
    const binding = getKeybinding(id);
    const custom = isKeybindingCustomized(id);
    const parts = formatBindingParts(binding);
    const keysHtml = parts.length
      ? parts.map((p) => `<kbd class="set-kb-mini-cap">${esc(p)}</kbd>`).join('')
      : '<span class="set-kb-mini-empty">未设</span>';
    return `<button type="button" class="set-kb-chip${custom ? ' is-custom' : ''}" data-act="open-keybindings" data-kb-focus="${id}" title="点击修改「${esc(label)}」快捷键"><span class="set-kb-chip-name">${esc(label)}</span><span class="set-kb-chip-keys">${keysHtml}</span></button>`;
  }).join('');
}

function boardNavHintText(): string {
  const g = getKeybinding('focusBoard') ? formatShortcut('focusBoard') : '未绑定';
  const p = getKeybinding('focusPanel') ? formatShortcut('focusPanel') : '未绑定';
  return `${g} 定位棋盘，方向键逐格走，回车确认。${p} 聚焦操作区，Tab 逐项切换，Esc 退出选格。`;
}

export function settingsHtml(o: SettingsOptions): string {
  const customKeys = customizedKeybindingCount();
  return `
  <div class="modal modal-narrow" role="dialog" aria-modal="true" aria-label="设置">
    <div class="modal-head">
      <h2 class="modal-title-ico">${uiIcon('settings')}<span>设置</span></h2>
    </div>

    <div class="modal-body">
      <section class="set-group">
        <div class="set-title">画面与视角 <span class="set-hint">仅此设备</span></div>
        <div class="set-row">
          <div class="set-label">主题
            <span class="set-hint">日间羊皮纸 / 夜间板岩</span>
          </div>
          <div class="chip-row">
            ${chip(o.theme === 'legacy', 'set-theme', '浅色', 'data-theme="legacy"')}
            ${chip(o.theme === 'modern', 'set-theme', '深色', 'data-theme="modern"')}
          </div>
        </div>
        ${
          o.canAngle !== false
            ? `<div class="set-row">
          <div class="set-label">默认视角
            <span class="set-hint">斜俯视下按住中键拖转</span>
          </div>
          <div class="chip-row">
            ${chip(o.angledBoard !== false, 'set-board-angle', '斜俯视', 'data-angle="angled"')}
            ${chip(o.angledBoard === false, 'set-board-angle', '正俯视', 'data-angle="flat"')}
          </div>
        </div>`
            : ''
        }
        <div class="set-row">
          <div class="set-label">地形高程</div>
          <div class="chip-row" role="group" aria-label="地形高程">
            ${chip(o.terrainRelief !== 'slope', 'set-terrain-relief', 'B 台阶', 'data-relief="terrace"')}
            ${chip(o.terrainRelief === 'slope', 'set-terrain-relief', 'C 连续缓坡', 'data-relief="slope"')}
          </div>
        </div>
        <div class="set-row">
          <div class="set-label">动态效果
            <span class="set-hint">水波、受击与过渡动画</span>
          </div>
          <div class="chip-row" role="group" aria-label="动态效果">
            ${chip(o.motionPreference === 'system', 'set-motion', '跟随系统', 'data-motion="system"')}
            ${chip(o.motionPreference === 'full', 'set-motion', '正常', 'data-motion="full"')}
            ${chip(o.motionPreference === 'reduced', 'set-motion', '减少', 'data-motion="reduced"')}
          </div>
        </div>
      </section>

      <section class="set-group">
        <div class="set-title">声音</div>
        <div class="set-row">
          <div class="set-label">背景音乐
            <span class="set-hint">随时代自动平滑变奏</span>
          </div>
          <div class="set-control">
            <input class="set-range" type="range" min="0" max="100" step="5"
              value="${Math.round(getBgmVolume() * 100)}" data-act="bgm-range" aria-label="背景音乐音量" />
            <span class="set-value" data-bgm-value>${bgmLabel(getBgmVolume())}</span>
            <button class="btn btn-sm" data-act="bgm-toggle">${getBgmVolume() <= 0.001 ? '开启' : '静音'}</button>
          </div>
        </div>
        <div class="set-row">
          <div class="set-label">原声音乐盒
            <span class="set-hint" data-bgm-now>收听全部已接入原声配乐</span>
          </div>
          <div class="set-control">
            <button class="btn btn-sm" data-act="bgm-auto" hidden>恢复自动</button>
            <button class="btn btn-sm" data-act="open-jukebox">打开音乐盒</button>
          </div>
        </div>
        <div class="set-row">
          <div class="set-label">战斗与界面音效
            <span class="set-hint">行军、打击、破城与按钮反馈</span>
          </div>
          <div class="set-control">
            <input class="set-range" type="range" min="0" max="100" step="5"
              value="${Math.round(getSfxVolume() * 100)}" data-act="sfx-range" aria-label="战斗与界面音效音量" />
            <span class="set-value" data-sfx-value>${sfxLabel(getSfxVolume())}</span>
            <button class="btn btn-sm" data-act="sfx-test">试听</button>
          </div>
        </div>
        <div class="set-row">
          <div class="set-label">铃声
            <span class="set-hint">回合开始时提醒</span>
          </div>
          <div class="set-control">
            <input class="set-range" type="range" min="0" max="100" step="5"
              value="${Math.round(o.chime * 100)}" data-act="chime-range" aria-label="铃声音量" />
            <span class="set-value" data-chime-value>${o.chimeText}</span>
            <button class="btn btn-sm" data-act="chime-test">试听</button>
          </div>
        </div>
      </section>

      <section class="set-group">
        <div class="set-title">快捷键 <span class="set-hint">仅此设备</span><span class="set-kb-head-badge" data-kb-badge${customKeys > 0 ? '' : ' hidden'}>已自定义 ${customKeys} 项</span></div>
        <div class="set-row">
          <div class="set-label">自定义键位
            <span class="set-hint">战场指挥、镜头平移、键盘选格与复盘控制均可按习惯改键</span>
          </div>
          <div class="set-control">
            <button type="button" class="btn btn-sm" data-act="reset-keybindings"${customKeys > 0 ? '' : ' hidden'}>恢复默认</button>
            <button type="button" class="btn btn-sm set-kb-open-btn" data-act="open-keybindings">${uiIcon('keyboard')}<span>修改快捷键</span></button>
          </div>
        </div>
        <div class="set-kb-preview" data-kb-preview>${settingsKeyPreviewHtml()}</div>
      </section>

      ${o.rogueBattle ? '' : `<section class="set-group">
        <div class="set-title">对局</div>
        <div class="set-actions">
          ${
            o.replay
              ? '<span class="set-hint">退出复盘后可打开存档槽。</span>'
              : '<button class="btn btn-sm" data-act="save-slots" title="0 号自动存档 + 1~6 号手动槽：继续、存入、导出到剪贴板、导入">存档槽</button>'
          }
          ${o.exam && !o.replay ? '<button class="btn btn-sm" data-act="export-actions">导出动作</button>' : ''}
          <button class="btn btn-sm" data-act="new-match">新对局</button>
          <button class="btn btn-sm" data-act="new-game">回首页</button>
        </div>
        <div class="set-title" style="margin-top:10px">长期进度 <span class="set-hint">章节星级和远征档案。单局棋盘请用上方「存档槽」，联机请凭房间码返回。</span></div>
        <div class="set-actions">
          <button class="btn btn-sm" data-act="export-save" title="查看将包含哪些进度">导出进度</button>
          <button class="btn btn-sm" data-act="import-save" title="比较本机与导入后的进度">导入进度</button>
          <button class="btn btn-sm" data-act="restore-progress">恢复导入前进度</button>
        </div>
        <div class="set-row">
          <div class="set-label">键盘选格
            <span class="set-hint" data-kb-board-hint>${esc(boardNavHintText())}</span>
          </div>
        </div>
        <div class="set-row">
          <div class="set-label">战场标记
            <span class="set-hint">空心圆是可移动格，斜纹是威胁范围。己方血条旁的三角表示已走仍可攻，对勾表示本轮行动用完。</span>
          </div>
        </div>
      </section>`}

      ${
        /*
         * 「对局中」这一组只在窄屏出现。
         *
         * 桌面顶栏本来就有「联机」这颗按钮，这里再放一份就是两处状态、
         * 两条路径；手机上顶栏放不下，它们才搬进来。
         */
        o.compact && !o.rogueBattle
          ? `<section class="set-group">
        <div class="set-title">对局中</div>
        <div class="set-row">
          <div class="set-label">看全图
            <span class="set-hint">仅改变显示，不影响 AI 视野。</span>
          </div>
          <div class="chip-row">
            <button class="chip${o.showAll ? ' active' : ''}" data-act="toggle-show-all">${
              o.showAll ? '开' : '关'
            }</button>
          </div>
        </div>
        <div class="set-row">
          <div class="set-label">联机
            <span class="set-hint">${
              o.roomCode ? `当前房间 ${o.roomCode}` : '创建或加入房间'
            }</span>
          </div>
          <button class="btn btn-sm" data-act="online">${o.roomCode ? '房间' : '联机'}</button>
        </div>
      </section>`
          : ''
      }

      ${
        o.godMode === true
          ? `<section class="set-group">
        <div class="set-title">上帝模式</div>
        <div class="set-row">
          <div class="set-label">快捷模式
            <span class="set-hint">按空格直接结束回合</span>
          </div>
          <div class="chip-row">
            ${chip(o.godQuick === true, 'set-god-quick', o.godQuick === true ? '启动' : '关闭', `data-quick="${o.godQuick === true ? '1' : '0'}"`)}
          </div>
        </div>
      </section>`
          : ''
      }

      <section class="set-group">
        <div class="set-title">问题诊断</div>
        <label class="fb-check">
          <input type="checkbox" data-field="auto-diagnostic" ${diagnosticOptIn() ? 'checked' : ''}>
          <span>自动发送电脑空转和停顿诊断</span>
        </label>
        <p class="set-hint">默认只在本机记录。开启后只向游戏服务发送程序版本和故障类别，用于排查卡顿。不会发送棋局、房间码、设备代号或日志。自愿战报在结算时单独选择。</p>
        <p data-diagnostic-result role="status" class="set-hint"></p>
        <div class="set-title">其它</div>
        <div class="set-actions">
          <button class="btn btn-sm" data-act="manual">规则书</button>
          <button class="btn btn-sm" data-act="feedback">反馈问题</button>
        </div>
        ${o.manualDev === undefined ? '' : `
        <div class="set-row">
          <div class="set-label">开发者模式
            <span class="set-hint">规则书不涂黑（打开开发版）</span>
          </div>
          <div class="chip-row">
            ${chip(o.manualDev === true, 'set-manual-dev', o.manualDev === true ? '启动' : '关闭', `data-dev="${o.manualDev === true ? '1' : '0'}"`)}
          </div>
        </div>`}
      </section>
    </div>

    <div class="modal-foot">
      <button class="btn btn-sm btn-primary" data-act="settings-close">完成</button>
    </div>
  </div>`;
}

interface SettingsDialogHandlers {
  setAngle: (angled: boolean) => void;
  setRelief: (relief: TerrainRelief) => void;
  setVolume: (volume: number) => void;
  /** 上帝模式快捷模式（2026-12-14） */
  setGodQuick?: (on: boolean) => void;
  /** 开发者模式：规则书不涂黑（2026-12-19） */
  setManualDev?: (on: boolean) => void;
  onAction: (action: string) => void;
}

export function openSettingsDialog(
  host: HTMLElement,
  options: SettingsOptions,
  handlers: SettingsDialogHandlers,
): { mask: HTMLElement; close: () => void } {
  const doc = host.ownerDocument;
  const opener = doc.activeElement;
  const mask = doc.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = settingsHtml(options);
  if (!uiMotionAllowed(mask)) mask.querySelector('.modal')?.classList.add('no-enter');
  let volume = options.chime;
  let lastNonZeroBgm = getBgmVolume() > 0.001 ? getBgmVolume() : 0.45;

  function syncBgmUi(v: number): void {
    const range = mask.querySelector<HTMLInputElement>('[data-act="bgm-range"]');
    if (range) range.value = String(Math.round(v * 100));
    const label = mask.querySelector('[data-bgm-value]');
    if (label) label.textContent = bgmLabel(v);
    const btn = mask.querySelector('[data-act="bgm-toggle"]');
    if (btn) btn.textContent = v <= 0.001 ? '开启' : '静音';
    const snap = getBgmPlaybackState();
    const nowEl = mask.querySelector('[data-bgm-now]');
    if (nowEl) {
      nowEl.textContent = snap.meta
        ? `当前：${snap.meta.title}${snap.isManual ? '（手动点播）' : ''}`
        : '收听全部已接入原声配乐';
    }
    const autoBtn = mask.querySelector<HTMLButtonElement>('[data-act="bgm-auto"]');
    if (autoBtn) autoBtn.hidden = !snap.isManual;
  }

  const unsubBgm = subscribeBgm(() => syncBgmUi(getBgmVolume()));
  syncBgmUi(getBgmVolume());

  function syncSfxUi(v: number): void {
    const range = mask.querySelector<HTMLInputElement>('[data-act="sfx-range"]');
    if (range) range.value = String(Math.round(v * 100));
    const label = mask.querySelector('[data-sfx-value]');
    if (label) label.textContent = sfxLabel(v);
  }
  const unsubSfx = subscribeSfx(() => syncSfxUi(getSfxVolume()));
  syncSfxUi(getSfxVolume());

  function syncKeybindingsUi(): void {
    const n = customizedKeybindingCount();
    const badge = mask.querySelector<HTMLElement>('[data-kb-badge]');
    if (badge) {
      badge.hidden = n === 0;
      badge.textContent = `已自定义 ${n} 项`;
    }
    const resetBtn = mask.querySelector<HTMLButtonElement>('[data-act="reset-keybindings"]');
    if (resetBtn) resetBtn.hidden = n === 0;
    const preview = mask.querySelector<HTMLElement>('[data-kb-preview]');
    if (preview) preview.innerHTML = settingsKeyPreviewHtml();
    const boardHint = mask.querySelector<HTMLElement>('[data-kb-board-hint]');
    if (boardHint) boardHint.textContent = boardNavHintText();
  }
  const unsubKeys = subscribeKeybindings(syncKeybindingsUi);
  syncKeybindingsUi();

  function close(): void {
    if (!mask.isConnected) return;
    unsubBgm();
    unsubSfx();
    unsubKeys();
    doc.removeEventListener('keydown', onKey);
    mask.remove();
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !doc.querySelector('.mbox-mask, .kb-mask')) close();
  }

  function selectChip(act: string, key: string, value: string): void {
    for (const button of mask.querySelectorAll<HTMLElement>(`[data-act="${act}"]`)) {
      const on = button.dataset[key] === value;
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }

  /** 只改一颗 chip 的当前值（`data-<key>`）：开发者模式这种"点一下翻面"的开关用 */
  function setChipValue(act: string, key: string, value: string): void {
    for (const button of mask.querySelectorAll<HTMLElement>(`[data-act="${act}"]`)) {
      button.dataset[key] = value;
      button.classList.toggle('active', value === '1');
      button.setAttribute('aria-pressed', String(value === '1'));
    }
  }

  mask.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLElement>('[data-act]');
    const act = button?.dataset.act;
    if (target === mask || act === 'settings-close') {
      close();
    } else if (act === 'set-theme') {
      const mode = button!.dataset.theme === 'modern' ? 'modern' : 'legacy';
      setUiMode(mode, doc.documentElement);
      selectChip(act, 'theme', mode);
    } else if (act === 'set-board-angle') {
      const angle = button!.dataset.angle === 'angled' ? 'angled' : 'flat';
      handlers.setAngle(angle === 'angled');
      selectChip(act, 'angle', angle);
    } else if (act === 'set-terrain-relief') {
      const relief = button!.dataset.relief;
      if (relief !== 'terrace' && relief !== 'slope') return;
      handlers.setRelief(relief);
      selectChip(act, 'relief', relief);
    } else if (act === 'set-motion') {
      const motion = button!.dataset.motion;
      if (motion !== 'system' && motion !== 'full' && motion !== 'reduced') return;
      setUiMotion(motion, doc.documentElement);
      selectChip(act, 'motion', motion);
    } else if (act === 'set-god-quick') {
      /*
       * 上帝模式快捷模式：启动 / 关闭（2026-12-14 从工具栏搬进来）。
       *
       * 这里只切按钮文字（启动 / 关闭），真正的状态由 `handlers.setGodQuick`
       * 交给 main——它要顺手写 localStorage 和作废工具栏签名。
       */
      const on = button!.dataset.quick !== '1';
      handlers.setGodQuick?.(on);
      selectChip(act, 'quick', on ? '1' : '0');
      // 按钮文字跟着变：chip() 把 label 写死了，这里改一下
      if (button) button.textContent = on ? '启动' : '关闭';
    } else if (act === 'set-manual-dev') {
      /* 开发者模式：只切按钮文字（启动 / 关闭），真正的状态由 main 存到本机 */
      const on = button!.dataset.dev !== '1';
      handlers.setManualDev?.(on);
      setChipValue(act, 'dev', on ? '1' : '0');
      if (button) button.textContent = on ? '启动' : '关闭';
    } else if (act === 'chime-test') {
      playChime(volume);
    } else if (act === 'sfx-test') {
      playSfx('city-capture');
    } else if (act === 'bgm-toggle') {
      const cur = getBgmVolume();
      const next = cur > 0.001 ? 0 : lastNonZeroBgm;
      if (cur > 0.001) lastNonZeroBgm = cur;
      setBgmVolume(next);
      syncBgmUi(next);
    } else if (act === 'open-jukebox') {
      openMusicBox();
    } else if (act === 'bgm-auto') {
      resumeAutoBgm();
      syncBgmUi(getBgmVolume());
    } else if (act === 'open-keybindings') {
      const focusAction = button?.dataset.kbFocus as ShortcutActionId | undefined;
      openKeybindingsModal({ host, focusAction });
    } else if (act === 'reset-keybindings') {
      resetAllKeybindings();
      playSfx('ui-click');
    } else if (act && act !== 'chime-range' && act !== 'bgm-range' && act !== 'sfx-range') {
      close();
      handlers.onAction(act);
    }
  });
  mask.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.field !== 'auto-diagnostic') return;
    const saved = setDiagnosticOptIn(input.checked);
    input.checked = diagnosticOptIn();
    const result = mask.querySelector('[data-diagnostic-result]');
    if (result) result.textContent = !saved ? '浏览器未保存设置，请检查存储权限。'
      : input.checked ? '已允许发送最少诊断信息。' : '诊断仅留在本机。';
  });
  mask.addEventListener('input', (event) => {
    const input = event.target as HTMLInputElement;
    if (!Number.isFinite(input.valueAsNumber)) return;
    if (input.dataset.act === 'bgm-range') {
      const v = Math.min(1, Math.max(0, input.valueAsNumber / 100));
      if (v > 0.001) lastNonZeroBgm = v;
      setBgmVolume(v);
      syncBgmUi(v);
      return;
    }
    if (input.dataset.act === 'sfx-range') {
      const v = Math.min(1, Math.max(0, input.valueAsNumber / 100));
      setSfxVolume(v);
      syncSfxUi(v);
      return;
    }
    if (input.dataset.act !== 'chime-range') return;
    volume = Math.min(1, Math.max(0, input.valueAsNumber / 100));
    saveChimeVolume(volume);
    handlers.setVolume(volume);
    const label = mask.querySelector('[data-chime-value]');
    if (label) label.textContent = chimeLabel(volume);
  });
  doc.addEventListener('keydown', onKey);
  host.appendChild(mask);
  mask.querySelector<HTMLElement>('[data-act="settings-close"]')?.focus({ preventScroll: true });
  return { mask, close };
}
