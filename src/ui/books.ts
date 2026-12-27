/**
 * 规则书的书单。
 *
 * 规则书原来只有一本，扩展规则挤在第 14 章。拆成多册之后，
 * 「点规则书看什么」就成了一个真问题：核心规则永远相关；
 * 小型扩展合订本只在开了至少一条小型扩展时相关；大包的合册只在他开了
 * 其中至少一个包时相关。
 *
 * 归册的粒度是**玩法系列**，不是单个包：五个奇想包合成一本，时代兵备那几个包
 * （五个时代 + 第六代的底座与加料）合成一本。按包拆的代价是"同一段机制要印五遍，想在两个包里挑个兵得开五个
 * 标签页"——那和"别让无关内容占版面"的初衷正好相反。
 *
 * 书单由本局的 `config.expansionIds` 算出来，所以联机房里两边看到的
 * 书单天然一致——规则以 id 记进存档，这是同一份事实。
 */

import { EXPANSIONS, normalizeExpansionIds } from '../core/expansions.ts';

export interface ManualBook {
  /** 相对路径，从 index.html 所在目录起 */
  file: string;
  /** 书名（列表里显示的） */
  title: string;
  /** 一句话说明这本讲什么 */
  note: string;
  /**
   * 开发版文件（不涂黑）：只有带涂黑内容的册子才有。开了「开发者模式」时
   * 打开这一本，普通玩家打开 `file`（2026-12-19）。
   */
  devFile?: string;
}

/** 核心规则书的文件名。其它册都由 build-manual.ts 生成 */
const SMALL_FILE = 'manual-small.html';

/**
 * 合册：开了其中任一包，这本就上架。
 *
 * `ids` 必须和 build-manual.ts 里的 BOOK_GROUPS 对齐。两边各写一份是刻意的：
 * 生成器决定"哪些包印进哪本"，这里决定"什么时候把这本书列出来"。
 * 合成一个常量会把两件事绑死，而分开写时最坏的情况只是多列一本——
 * 生成器已经保证不会产出空册。
 *
 * 2026-11-04 之前这里是 `prefix`（'fantasy-' / 'naval-' / 'pack-'）。
 * 包合并成四个之后一个系列只剩一个 id，前缀规则全部失效
 * （'fantasy' 不以 'fantasy-' 开头），所以改成显式 id 列表。
 */
const GROUP_BOOKS: Array<{ ids: readonly string[]; file: string; title: string; note: string }> = [
  {
    ids: ['cultivation', 'dark-turmoil'],
    file: 'manual-pack-cultivation.html',
    title: '修真扩展',
    note: '修真系列合册（修真 + 黑暗动乱）：境界、寿元、法术，以及诡异的暗影领域',
  },
  {
    ids: ['fantasy'],
    file: 'manual-pack-fantasy.html',
    title: '奇幻扩展',
    note: '奇想合册（法则 + 骑士团 + 荒兽 + 秘法 + 英雄）：兵种总表 + 机制词条',
  },
  {
    ids: ['naval'],
    file: 'manual-pack-naval.html',
    title: '海战扩展',
    note: '海上力量合册（E2~E6，第六代要同时开「信息化」）：船种总表、封锁与抢修、航母甲板接口',
  },
  {
    ids: ['air'],
    file: 'manual-pack-air.html',
    title: '空军扩展',
    note: '空中力量合册（E4~E6，第六代要同时开「信息化」）：机种总表、制空与对地、航母甲板接口',
  },
  {
    ids: ['era-arms', 'pack-contemporary'],
    file: 'manual-pack-eras.html',
    title: '时代兵备',
    note: '六个时代的兵种扩充合册——青铜、铁器、火器、蒸汽、机械化，外加「信息化」底座与第六代专精兵',
  },
];

export function manualBooks(enabled: string[]): ManualBook[] {
  const books: ManualBook[] = [
    {
      file: 'manual.html',
      title: '核心规则书',
      note: '回合流程、地形、战斗、经济、时代——不开任何扩展也成立的那部分',
    },
  ];

  // 只认配置里真有的 id：存档可能带着一个已经删掉的扩展。
  // 先过别名表再比对——老存档里写的是合并前的 id（fantasy-core / naval-fleet……），
  // 不迁移的话书单会少掉整册，而玩家不会知道"规则书去哪了"。
  const live = normalizeExpansionIds(enabled);
  /*
   * 2026-12-20 R2 / B 步：`live` 里可能有子条目 id（`Expansion.subRules` 里的）——
   * 开了某包的子条目，那个包的册子（小型册）就该出现。
   */
  const active = EXPANSIONS.filter(
    (e) => live.includes(e.id) || (e.subRules ?? []).some((r) => live.includes(r.id)),
  );

  const small = active.filter((e) => e.scale !== 'large');
  if (small.length > 0) {
    books.push({
      file: SMALL_FILE,
      title: '扩展规则（小型）',
      note: `${small.length} 条已启用：${small.map((e) => e.name).join('、')}`,
    });
  }

  // 合册：一本顶原来好几本，所以 note 要写清"你这局开的是哪几个包"
  const grouped = new Set<string>();
  for (const g of GROUP_BOOKS) {
    const on = active.filter((e) => e.scale === 'large' && g.ids.includes(e.id));
    if (on.length === 0) continue;
    for (const e of on) grouped.add(e.id);
    books.push({
      file: g.file,
      title: g.title,
      note: `${g.note}（已启用：${on.map((e) => e.name).join('、')}）`,
    });
  }

  // 剩下的单个大包（城郭与物料、季节与气候这类）仍各自一本
  for (const e of active) {
    if (e.scale !== 'large' || grouped.has(e.id)) continue;
    /* 有 manualUnlocks 的册子才有涂黑内容：同一张表决定有没有开发版（见 build-manual.ts） */
    const gated = (e.manualUnlocks?.notes ?? e.manualUnlocks?.terms ?? e.manualUnlocks?.units) !== undefined;
    books.push({
      file: `manual-pack-${e.id}.html`,
      title: e.name,
      // 优先用一句话的 blurb：summary 是写给规则书看的，列表里塞一整段没人读
      note: e.blurb ?? e.summary.split('。')[0] ?? e.summary,
      ...(gated ? { devFile: `manual-dev-pack-${e.id}.html` } : {}),
    });
  }

  return books;
}

/**
 * 书单选择弹窗。
 *
 * 只有一本书的时候调用方应该直接打开它，别为了形式多问一次；
 * 这个函数只在真的存在"看哪本"这个选择时才被调。
 *
 * `dev`（开发者模式，2026-12-19）：为真时点了书打开的是开发版文件（不涂黑）；
 * 没有开发版的册子照旧打开 `file`。
 */
export function openManualChooser(books: ManualBook[], host: HTMLElement = document.body, dev = false): void {
  const mask = host.ownerDocument.createElement('div');
  mask.className = 'modal-mask';

  const close = () => mask.remove();
  mask.addEventListener('click', (e) => {
    if (e.target === mask) close();
  });

  const open = (file: string) => {
    /* 用宿主所在的那个窗口开：jsdom 用例里 host 是它自己 document 里的节点，全局
       `window` 是 Node 包装层拿不到的那个（既有那条冒烟测试跑在打包后的全局上） */
    (host.ownerDocument.defaultView ?? window).open(`./${file}`, '_blank', 'noopener');
    close();
  };
  /** 开发者模式：有 devFile 的打开开发版；没有的原样 */
  const fileOf = (b: ManualBook): string => (dev && b.devFile ? b.devFile : b.file);

  mask.innerHTML = `
    <div class="modal modal-narrow">
      <div class="modal-head">
        <h2>规则书</h2>
        <p>按这一局启用的扩展列出相关分册；合册收的是同一套玩法的几个包</p>
      </div>
      <div class="modal-body">
        <div class="book-list">
          ${books
            .map(
              (b) => `
            <button class="book-row" data-file="${fileOf(b)}">
              <b>${b.title}</b>
              <span>${b.note}</span>
            </button>`,
            )
            .join('')}
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn" data-close>关闭</button>
      </div>
    </div>`;

  mask.querySelectorAll<HTMLElement>('.book-row').forEach((row) => {
    row.addEventListener('click', () => open(row.dataset.file ?? 'manual.html'));
  });
  mask.querySelector<HTMLElement>('[data-close]')?.addEventListener('click', close);

  host.appendChild(mask);
}
