/**
 * 肉鸽试玩版界面冒烟测试（jsdom）。
 *
 * 不开浏览器，验证"点得下去、界面会换"这条链：
 *   开局 → 房间图 → 进房（事件/商店/营地）→ 进战斗 → 认输 → 结算 → 再来一局
 *
 *   node --experimental-strip-types scripts/rogue-ui-smoke.ts
 *
 * jsdom 里没有布局，所以这里只验结构与状态流转；手感和美术要在真浏览器里看。
 */
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/?rogue=1',
  pretendToBeVisual: true,
});
const { window } = dom;
const g = globalThis as unknown as Record<string, unknown>;
const put = (key: string, value: unknown): void => {
  try {
    Object.defineProperty(g, key, { value, configurable: true, writable: true });
  } catch {
    /* 有的全局属性不可写（node 22 的 navigator），跳过就好 */
  }
};
put('window', window);
put('document', window.document);
put('navigator', window.navigator);
put('HTMLElement', window.HTMLElement);
put('Element', window.Element);
put('Node', window.Node);
put('MouseEvent', window.MouseEvent);
put('AbortController', window.AbortController);
put('localStorage', window.localStorage);
put('requestAnimationFrame', (cb: FrameRequestCallback): number => window.setTimeout(() => cb(Date.now()), 16));
put('cancelAnimationFrame', (id: number): void => window.clearTimeout(id));

let failures = 0;
function check(ok: boolean, label: string, extra = ''): void {
  if (ok) console.log(`  ✓ ${label}`);
  else {
    failures += 1;
    console.log(`  ✗ ${label} ${extra}`);
  }
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const doc = window.document;
const click = (el: Element | null): void => {
  if (!el) return;
  el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
};

const { bootRogue } = await import('../src/roguelike/app.ts');
const root = doc.getElementById('root') as HTMLElement;

console.log('\n[1] 开局');
// 固定开局 seed：不固定的话 [3] 的"第一扇门是战斗"会随机红
window.history.replaceState({}, '', '/?rogue=1&rogueSeed=2026112601');
bootRogue(root);
check(!!root.querySelector('.rg-start'), '显示方略选择');
const cards = root.querySelectorAll('.rg-strategy');
check(cards.length >= 3, '方略卡片都在', `${cards.length} 个`);
check(root.querySelectorAll('.rg-strat-tag').length >= 2, '试验型方略有角标');
// 扩展接入：可选规则包 / 联动包 + 不接的包（每条都有理由）
// 2026-12-20 R2 / B 步：12 个规则小包合成 tactics 一包（一张卡），可选卡少了，下限也跟着改
check(root.querySelectorAll('.rg-pack').length >= 3, '开局面板列出可选扩展', `${root.querySelectorAll('.rg-pack').length} 个`);
check(root.querySelectorAll('.rg-dlc-offrow').length >= 8, '不接的扩展也列出来并写明理由', `${root.querySelectorAll('.rg-dlc-offrow').length} 条`);
check(root.querySelectorAll('.rg-dlc-fixed .rg-pack-chip').length >= 4, '剧情包与固定包单列');
const onBefore = root.querySelectorAll('.rg-pack.on').length;
click(root.querySelector('[data-pack="air"]'));
check(root.querySelectorAll('.rg-pack.on').length === onBefore + 1, '点一下能把联动兵种包打开');
check(root.querySelector('[data-pack="air"]')?.getAttribute('aria-pressed') === 'true', '卡片状态同步到 aria-pressed');

console.log('\n[2] 房间图');
click(cards[0] as Element);
check(!!root.querySelector('.rg-map'), '进入层地图');
const steps = root.querySelectorAll('.rg-step');
check(steps.length === 10, '10 步都在', `实际 ${steps.length}`);
const nowDoors = root.querySelectorAll('.rg-step.now .rg-door');
check(nowDoors.length === 2, '当前步有两扇门');
check(!root.querySelector('.rg-bossrow'), '没走完 10 步时不显示层末会战');

console.log('\n[2b] 存档：自动存、续档、放弃');
{
  const key = 'grid-warchess:roguelike2:save';
  check(!!window.localStorage.getItem(key), '进地图就自动存了一份');
  const chip = root.querySelector('.rg-save');
  check(!!chip, '顶栏有「已存」标记');
  const stamp = chip?.querySelector('b')?.textContent ?? '';
  check(/^\d{2}:\d{2}$/.test(stamp), '「已存」显示 HH:MM', stamp);

  // 模拟"关掉网页再打开"：重新 boot 一次，开局页应出现续档卡
  bootRogue(root);
  check(!!root.querySelector('.rg-start'), '重新打开先到开局页');
  check(!!root.querySelector('.rg-resume'), '有存档时出现「继续上一局」');
  const resumeText = (root.querySelector('.rg-resume')?.textContent ?? '').replace(/\s+/g, ' ');
  check(
    resumeText.includes('第 1 层') && /\d+ 个兵/.test(resumeText),
    '续档卡写着层数与兵力',
    resumeText.slice(0, 80),
  );

  click(root.querySelector('[data-act="resume"]'));
  check(!!root.querySelector('.rg-map'), '点「继续」直接回到地图');
  check(root.querySelectorAll('.rg-step.now').length === 1, '回到存档时的那一步');
  check(root.querySelectorAll('.rg-door').length === 2, '门还是那两扇（只露当前步）');

  /*
   * 写不进去的时候必须说出来（隐私模式 / 配额满）。
   * 这里把 Storage.prototype.setItem 换成一抛异常的桩，点一下「已存」，
   * 芯片应该变成「未存档」；换回来再点，恢复成「已存 HH:MM」。
   */
  const proto = window.Storage.prototype;
  const origSet = proto.setItem;
  proto.setItem = () => {
    throw new Error('quota');
  };
  click(root.querySelector('[data-act="save"]'));
  check(
    (root.querySelector('.rg-save')?.textContent ?? '').includes('未存档'),
    '写档失败时显示「未存档」',
    root.querySelector('.rg-save')?.textContent ?? '',
  );
  proto.setItem = origSet;
  click(root.querySelector('[data-act="save"]'));
  check(
    /已存\s*\d{2}:\d{2}/.test(root.querySelector('.rg-save')?.textContent ?? ''),
    '恢复之后又变回「已存 HH:MM」',
    root.querySelector('.rg-save')?.textContent ?? '',
  );

  // 放弃：档被删，开局页不再出现续档卡
  bootRogue(root);
  click(root.querySelector('[data-act="discard"]'));
  check(!root.querySelector('.rg-resume'), '「放弃」之后不再显示续档卡');
  check(!window.localStorage.getItem(key), '「放弃」把档删了');
  // 重新开一局，后面的流程接着走
  click(root.querySelector('.rg-strategy'));
  check(!!root.querySelector('.rg-map'), '重新开局回到地图');
}

// 局外检视栏：军队 / 藏品 / 待生效 / 行记（2026-11-26 从一行文字扩成四块）
const inspect = root.querySelector('.rg-inspect');
check(!!inspect, '局外有检视栏');
check(
  ['军队', '藏品', '待生效', '行记'].every((t) => inspect?.textContent?.includes(t)),
  '检视栏列出军队/藏品/待生效/行记',
);
check((inspect?.querySelectorAll('.rg-armyrow').length ?? 0) > 0, '军队逐条列出兵种属性');

console.log('\n[3] 进战斗：界面元素齐全，认输能回到结算');
{
  click(root.querySelector('.rg-step.now .rg-door:not([disabled])'));
  await wait(30);
  check(!!root.querySelector('.rg-battle-app'), '战斗界面已挂载（战役模式那套外壳）');
  check(!!root.querySelector('#rg-board'), '战斗界面有棋盘容器');
  check(root.querySelectorAll('[data-pick-unit]').length > 0, '侧栏列出了我军单位');
  check(!!root.querySelector('[data-act="end-turn"]'), '有结束行动按钮');
  check(!!root.querySelector('#rg-battle-status [data-act="undo"]'), '有撤回按钮');
  /*
   * 「玩家没城 → 没有招募面板」。只查招募面板本身，别拿「外人」卡的
   * data-parley 当探针：常规战斗有 34% 概率刷出中立单位，那是随机的，
   * 放这儿会让断言偶发失败（外人卡由 [6] 单独测）。
   */
  check(!root.querySelector('[data-recruit], .rg-recruit, #rg-recruit'), '没有招募面板（玩家没城）');
  // 强制模式：空地叠同格要靠强制移动 / 强制攻击，照抄本体的两个按钮。
  // 它们长在单位详情卡的「进阶操作」里——先选中一个兵，面板才会画出来。
  click(root.querySelector('[data-pick-unit]'));
  await wait(10);
  const forceMove = root.querySelector('[data-act="force-move"]');
  const forceAttack = root.querySelector('[data-act="force-attack"]');
  check(!!forceMove && !!forceAttack, '有强制移动/强制攻击按钮');
  click(forceMove);
  await wait(10);
  check(root.querySelector('[data-act="force-move"]')?.classList.contains('armed') === true, '点强制移动后按钮亮起');
  click(root.querySelector('[data-act="force-move"]'));
  await wait(10);
  check(root.querySelector('[data-act="force-move"]')?.classList.contains('armed') === false, '再点一次退出强制模式');
  click(root.querySelector('[data-act="force-attack"]'));
  await wait(10);
  check(root.querySelector('[data-act="force-attack"]')?.classList.contains('armed') === true, '强制攻击也能亮起');
  click(root.querySelector('[data-act="force-attack"]'));
  // 查看敌方：点横条上的敌军徽章，详情卡直接置顶（不需要滚到底）
  const foeChip = root.querySelector<HTMLElement>('.rg-armychip.foe');
  check(!!foeChip, '横条上有敌军徽章');
  click(foeChip);
  await wait(10);
  const side = root.querySelector('#rg-side');
  check(side?.firstElementChild?.classList.contains('rg-army-bar') === true && side?.children[1]?.classList.contains('card-detail') === true, '徽章条在最上、详情卡紧随其后');
  const foeText = root.querySelector('#rg-side .card-detail')?.textContent ?? '';
  check(foeText.includes('敌军') && (foeText.includes('攻击 / 护甲') || foeText.includes('生命')), '点敌军能读到具体数据', foeText.replace(/\s+/g, ' ').slice(0, 90));
  check(root.querySelectorAll('.rg-armychip.mine').length > 0 && root.querySelectorAll('.rg-armychip.foe').length > 0, '我军/敌军分两组');

  check(root.querySelectorAll('#rg-board .tile').length > 0, '棋盘格子已渲染');
  check(root.querySelectorAll('#rg-board .unit').length > 0, '棋子已渲染');
  const battle = root.querySelector('.rg-battle-app');
  click(root.querySelector('[data-act="settings"]'));
  const settings = root.querySelector('[role="dialog"][aria-label="设置"]');
  check(!!settings && !settings.querySelector('[data-act="new-match"], [data-act="export"]'), '肉鸽战斗内打开共用设置');
  click(settings?.querySelector('[data-motion="reduced"]') ?? null);
  check(
    doc.documentElement.dataset.motion === 'reduced' && settings === root.querySelector('[role="dialog"][aria-label="设置"]'),
    '设置动效后弹窗就地更新',
  );
  click(settings?.querySelector('[data-motion="system"]') ?? null);
  const volume = settings?.querySelector<HTMLInputElement>('[data-act="chime-range"]');
  if (volume) {
    volume.value = '30';
    volume.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
  check(window.localStorage.getItem('warchess:chime:v1') === '0.3', '肉鸽设置记住回合提示音量');
  settings?.querySelector('[data-act="settings-close"]')?.dispatchEvent(
    new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
  );
  check(!root.querySelector('.modal-mask') && battle === root.querySelector('.rg-battle-app'), 'Escape 关闭设置并回到原战斗');
  click(root.querySelector('[data-act="surrender"]'));
  await wait(30);
  check(!!root.querySelector('.rg-over'), '认输后直接进结算');
  check(!!root.querySelector('[data-act="again"]'), '结算页有「再来一局」');
}

console.log('\n[4] 内容预览（?rogueAuto=win）：一路走到第三层结局');
{
  /*
   * 把地址切成自动判胜，再开一局：这样能一次走完三层，把事件/商店/营地/层间
   * 都过一遍。`rogueSeed` 固定这一局——不然每次跑到的房间图/试炼都不同，
   * 「第二层进入那支史」这类断言会随机红。
   */
  window.history.replaceState({}, '', '/?rogue=1&rogueAuto=win&rogueSeed=20261127');
  click(root.querySelector('[data-act="again"]'));
  await wait(20);
  click(root.querySelector('.rg-strategy'));
  await wait(20);

  /*
   * 第一层：路还没定，但"史线"这件事要写在顶栏。
   *
   * 2026-11-29 起房间图只告诉你"走到哪儿了 + 下一步"：试炼被挪到第 8 步，
   * 开局时它根本不在 DOM 里。所以这里改成验"后面的步骤被遮住"，以及
   * "第 2 步就能看到史线事件门"——那才是决定 L2 走向的第一件事。
   */
  check(
    (root.querySelector('.rg-world-tag')?.textContent ?? '').includes('史线：未定'),
    '一层顶栏显示「史线：未定」',
    root.querySelector('.rg-world-tag')?.textContent ?? '',
  );
  check(
    root.querySelectorAll('.rg-veil').length > 0,
    '后面的步骤只显示「未探明」',
    `${root.querySelectorAll('.rg-veil').length} 格`,
  );
  check(!root.querySelector('.rg-door.k-trial'), '开局不该看见第 8 步的试炼门');
  /*
   * 开局只该露出**这一步**的两扇门：整层 10 步不再一次摊开。
   * 第一次真正"看门"是在第 1 步（两场遭遇战），史线事件在第 2 步，走过去才看得见。
   */
  check(
    root.querySelectorAll('.rg-door').length === 2,
    '开局只渲染当前这一步的两扇门',
    `${root.querySelectorAll('.rg-door').length} 扇`,
  );

  let modals = 0;
  let portals = 0;
  let battles = 0;
  let shops = 0;
  let decisions = 0;
  let worlds = 0;
  const interludes: string[] = [];
  let guard = 0;
  let layers = 1;
  while (guard < 400) {
    guard += 1;
    if (root.querySelector('.rg-over')) break;

    const mask = doc.querySelector('.rg-mask');
    if (mask) {
      modals += 1;
      if (mask.querySelector('.rg-shop-row')) shops += 1;
      if ((mask.textContent ?? '').includes('临战决议')) decisions += 1;
      // 四选一已经删掉；如果它又冒出来，记一笔并随便点一个（避免卡死）
      if (mask.querySelector('.rg-world')) {
        worlds += 1;
        click(mask.querySelector('.rg-world'));
        await wait(4);
        continue;
      }
      // 商店是三行货架（没有 .rg-choice），点「离开」；其余弹层点第一个选项
      const pick =
        mask.querySelector('.rg-choice') ??
        mask.querySelector('[data-ok]') ??
        mask.querySelector('[data-shop="leave"]');
      click(pick);
      await wait(4);
      continue;
    }
    if (root.querySelector('.rg-inter')) {
      const title = root.querySelector('.rg-inter h2')?.textContent?.trim() ?? '';
      if (title) interludes.push(title);
      layers += 1;
      portals += 1;
      click(root.querySelector('[data-act="go"]'));
      await wait(4);
      continue;
    }
    const boss = root.querySelector('[data-act="boss"]');
    if (boss) {
      battles += 1;
      click(boss);
      await wait(4);
      continue;
    }
    const door = root.querySelector('.rg-step.now .rg-door:not([disabled])');
    if (door) {
      click(door);
      await wait(4);
      continue;
    }
    break;
  }
  console.log(
    `    经过 ${modals} 个弹层（其中商店 ${shops}、临战决议 ${decisions}）、${battles} 场（自动判胜的）战斗、${portals} 次层间推进`,
  );
  check(worlds === 0, '第一层末不再弹「四种历史」四选一', `实际 ${worlds}`);
  check(
    interludes.some((t) => t.includes('异境') || t.includes('山门') || t.includes('军械库')),
    '第一层的选择把第二层定到某支史',
    interludes.join(' / '),
  );
  check(shops > 0, '商店是三行货架');
  check(decisions >= 3, '每层层末都有临战决议', `实际 ${decisions}`);
  check(layers === 3, '走到了第三层', `实际 ${layers}`);
  check(modals >= 5, '事件/商店/营地/战利品至少弹了 5 次', `实际 ${modals}`);
  check(!!root.querySelector('.rg-over'), '第三层结束后有结局画面');
  const overText = root.querySelector('.rg-over')?.textContent ?? '';
  check(overText.includes('钟'), '结局文案提到了钟', overText.slice(0, 60));
}

console.log('\n[5] 战斗屏的技能栏');
{
  /*
   * 英雄技能：以前战斗屏只接了"走 / 打 / 攻城 / 结束回合"，英雄带进来
   * 却放不出技能。这一节直接挂一场带英雄的战斗，点一下技能按钮，
   * 确认它真的被规则层接住了（按钮从"可用"变"不可用"）。
   */
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const run = startRun(31, 'frontier');
  run.layer = 2;
  run.world = 'fantasy';
  run.army = [{ type: 'elf-queen', count: 1 }, { type: 'berserker', count: 3 }];
  const node = { kind: 'battle' as const, title: '遭遇战', sub: '' };
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  let done = false;
  const stop = mountBattle(host, battleFor(run, node, 606), { onDone: () => { done = true; } });
  check(!!host.querySelector('.rg-battle-app'), '战斗屏用的是战役外壳');
  const heroRow = host.querySelector<HTMLElement>('[data-pick-unit][title*="精灵女王"]');
  check(!!heroRow, '我军清单里有英雄');
  click(heroRow ?? null);
  await wait(10);
  /* 2026-12-21：单位侧栏改成「基础信息｜动作｜背包」三页后，技能在「动作」页 */
  click(host.querySelector<HTMLElement>('[data-act="unit-tab"][data-tab="action"]'));
  await wait(10);
  const btns = [...host.querySelectorAll<HTMLButtonElement>('[data-act="hero-skill"]')];
  check(btns.length > 0, '选中英雄后列出技能', `${btns.length} 个`);
  check(btns.some((b) => !b.disabled), '刚开局至少有一个技能可用');
  const before = btns.find((b) => !b.disabled);
  if (before) click(before);
  await wait(20);
  const after = [...host.querySelectorAll<HTMLButtonElement>('[data-act="hero-skill"]')];
  check(
    after.length > 0 && after.every((b) => b.disabled),
    '放过技能之后按钮变灰（这一回合不能连放）',
    after.map((b) => `${b.textContent?.slice(0, 6)}:${b.disabled}`).join(','),
  );
  check(!done, '放技能不会直接结束战斗');
  stop();
  host.remove();
}

console.log('\n[5b] 修真单位：悬停卡带境界，且不超出视口');
{
  /*
   * 修真单位的信息比普通兵多一大截（境界、修为、真元伤害、剑扫……），
   * 原来的悬停卡把 top 硬夹在 `innerHeight - 160`，玩家自己的兵在棋盘下沿时
   * 卡片底部会被屏幕切掉。现在按实际高度翻转，并且卡上补了境界行。
   */
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const run = startRun(32, 'frontier');
  run.layer = 2;
  run.world = 'cultivation';
  run.clock = 6;
  run.army = [{ type: 'sword-cultivator', count: 2 }];
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const stop = mountBattle(host, battleFor(run, { kind: 'battle', title: '遭遇战', sub: '' }, 61), {
    onDone: () => {},
  });
  const units = [...host.querySelectorAll<HTMLElement>('#rg-board .unit[data-id]')];
  check(units.length > 0, '棋盘上有单位', String(units.length));
  const row = host.querySelector<HTMLElement>('[data-pick-unit][title*="剑修"]');
  check(!!row, '我军清单里有修士');
  click(row ?? null);
  await wait(10);
  const card = host.querySelector('.card-detail')?.textContent ?? '';
  check(card.includes('境界'), '修士详情卡写着境界', card.replace(/\s+/g, ' ').slice(0, 120));
  check(card.includes('修为'), '修士详情卡写着修为');
  stop();
  host.remove();
}

console.log('\n[6] 战场两侧的"外人"：场外交涉');
{
  /*
   * 中立单位挪到两侧之后，战斗屏右侧多一张「外人」卡：可以直接花钱把人
   * 招进来（战后留在队里），也可以请它走开。这一节验的是那条链路：
   * 卡片出现 → 点招募 → 我方多一个人、金币扣掉、卡片少一行。
   */
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const run = startRun(20, 'frontier');
  run.layer = 1;
  run.world = 'base';
  run.gold = 600;
  run.army = [{ type: 'ge', count: 4 }, { type: 'archer', count: 2 }];
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const stop = mountBattle(host, battleFor(run, { kind: 'battle', title: '遭遇战', sub: '' }, 20), {
    onDone: () => {},
  });
  const card = host.querySelector<HTMLElement>('.rg-parley-card');
  check(!!card, '有中立单位时出现「外人」卡');
  const rows = [...host.querySelectorAll<HTMLElement>('.rg-parley-row')];
  /*
   * 迷雾恢复（2026-11-29）之后，这张卡只列**看得见**的外人：
   * 这场刷了两队中立，站在雾里的那队进不来列表——这就是要的行为。
   */
  check(rows.length >= 1 && rows.length <= 2, '外人卡只列看得见的人', String(rows.length));
  const mineBefore = host.querySelectorAll('.rg-armychip.mine').length;
  const goldOf = (): number => {
    const m = /金币\s*(\d+)/.exec(host.querySelector('#rg-battle-status')?.textContent?.replace(/\s+/g, ' ') ?? '');
    return m ? Number(m[1]) : -1;
  };
  const goldBefore = goldOf();
  const rec = rows[0]?.querySelector<HTMLButtonElement>('[data-parley]');
  const recId = rec?.dataset.parley;
  check(!!rec && !rec.disabled, '钱够的时候招募按钮可点');
  click(rec ?? null);
  await wait(10);
  check(host.querySelectorAll('.rg-armychip.mine').length === mineBefore + 1, '招募之后我方多一个人');
  check(
    !!recId && !!host.querySelector(`[data-pick-unit="${recId}"]`),
    '招进来的人出现在我军列表里（不再是"外人"）',
  );
  check(host.querySelectorAll('.rg-parley-row').length === rows.length - 1, '「外人」少一行');
  check(goldBefore - goldOf() === 170, '招募扣的是标价（170 金）', `${goldBefore} → ${goldOf()}`);
  const hud = host.querySelector('#rg-battle-status')?.textContent ?? '';
  check(/金币\s*\d+/.test(hud), '资源条能看到金币', hud.replace(/\s+/g, ' ').slice(0, 80));
  // 撤回：钱和人都要退回去（交涉是唯一"改 state 不经过规则层"的操作，得单独验）
  host.querySelector('.rg-battle-app')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  await wait(10);
  check(goldOf() === goldBefore, 'Ctrl+Z 把招募的钱退回来', `${goldOf()} vs ${goldBefore}`);
  check(
    host.querySelectorAll('.rg-parley-row').length === rows.length,
    'Ctrl+Z 把人也退回去（又变回"外人"）',
    String(host.querySelectorAll('.rg-parley-row').length),
  );
  for (let i = 0; i < rows.length; i += 1) {
    const dis = host.querySelector<HTMLButtonElement>('[data-dismiss]');
    if (dis) click(dis);
    await wait(6);
  }
  check(host.querySelectorAll('.rg-parley-row').length === 0, '请走之后卡片空掉');
  stop();
  host.remove();
}

console.log('\n[6b] 守城战：三席面板与守满轮次目标');
{
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const run = startRun(88, 'frontier');
  run.layer = 2;
  run.world = 'base';
  run.army = [{ type: 'musketeer', count: 4 }, { type: 'halberdier', count: 2 }];
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const stop = mountBattle(host, battleFor(run, { kind: 'special', title: '守城战', sub: '' }, 88), {
    onDone: () => {},
  });
  const seats = [...host.querySelectorAll('.seat-row')].map((el) => el.textContent ?? '');
  check(seats.length === 3, '守城战面板列三个席位', String(seats.length));
  check(seats.some((t) => t.includes('我军')), 'A 席是我军');
  check(seats.some((t) => t.includes('友军')), 'B 席是友军（不是"敌军"）');
  check(seats.some((t) => t.includes('攻方')), 'C 席是攻方');
  check((host.querySelector('#rg-topbar [data-ref="goal"]')?.textContent ?? '').includes('守住'), '顶栏写「守住 N 轮」');
  stop();
  host.remove();
}

console.log('\n[6c] 攻坚战：城体命中、强制攻击与预览');
{
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { buildBattle } = await import('../src/roguelike/battle.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const { hasAngledUnitArt } = await import('../src/ui/angled-units.ts');
  const run = startRun(4242, 'frontier');
  run.layer = 2;
  const init = {
    ...battleFor(run, { kind: 'siege', title: '攻坚战', sub: '' }, 617),
    size: 8, playerArmy: [{ type: 'archer', count: 1 }], enemyTypes: ['militia'],
    enemyDefense: [], tempUnits: [], neutral: [], bonusAtk: 2,
  };
  const battle = buildBattle(init);
  const city = battle.cities.find((entry) => entry.owner === 'B')!;
  const archer = battle.units.find((unit) => unit.owner === 'A' && unit.type.startsWith('rg:archer@'))!;
  const defender = battle.units.find((unit) => unit.owner === 'B')!;
  const archerArt = battle.unitTypes[archer.type]?.artId;
  check(archerArt === 'archer' && hasAngledUnitArt(archerArt), '加成弓手继承原兵模');
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const stop = mountBattle(host, init, { onDone: () => {} });
  try {
    const pickArcher = () => click(host.querySelector('.rg-armychip.mine'));
    const wall = () => host.querySelector(`.city-block[data-city-id="${city.id}"]`);
    const hp = () => Number(wall()?.querySelector('.city-hp')?.textContent?.split('/')[0]);
    const mark = () => host.querySelector(`.unit[data-id="${archer.id}"] .unit-action-mark`)?.textContent;
    const undo = () => click(host.querySelector('#rg-battle-status [data-act="undo"]'));
    const confirm = () => host.querySelector('#rg-combat-preview:not([hidden]) [data-combat="confirm"]');
    const pointAtWall = (type: 'mouse' | 'touch' | 'pen') => {
      const target = wall();
      const down = new window.MouseEvent('pointerdown', { bubbles: true, button: 0 });
      Object.defineProperty(down, 'pointerType', { value: type });
      target?.dispatchEvent(down);
      click(target);
    };
    const hpBefore = hp();
    pickArcher();
    click(host.querySelector('.tile[data-x="4"][data-y="4"]'));
    check(mark() === '攻', '走完还可攻击时显示攻标');
    // 射程只够到右下角。命中城体时渲染器交给点击层的是左上角锚点。
    click(host.querySelector(`.tile[data-x="${city.x}"][data-y="${city.y}"]`));
    check(hp() === hpBefore, '精确点远端城格不攻城');
    pointAtWall('mouse');
    check(hp() < hpBefore, '点城体从近侧城墙结算伤害');
    check(mark() === '✓', '耗尽行动后显示完成标记');
    check(!!host.querySelector('.combat-cues[data-phase="result"] .combat-cue'), '攻城后使用共用伤害提示');

    undo();
    check(hp() === hpBefore, '撤回恢复城墙耐久');
    check(mark() === '攻' && !host.querySelector('.combat-cues[data-phase="result"]'), '撤回恢复行动标记并清除结果提示');
    pickArcher();
    pointAtWall('touch');
    check(!!confirm() && hp() === hpBefore, '触屏攻城先确认');
    click(host.querySelector('[data-combat="cancel"]'));
    check(!confirm() && hp() === hpBefore, '取消预览不消耗行动');
    pointAtWall('pen');
    check(!!confirm() && hp() === hpBefore, '触控笔攻城先确认');
    click(confirm());
    check(hp() < hpBefore && !confirm(), '确认一次后扣血并清除预览');

    undo();
    pickArcher();
    click(host.querySelector('[data-act="force-attack"]'));
    click(host.querySelector('[data-act="combat-aim"]'));
    pointAtWall('mouse');
    check(confirm()?.textContent === '确认攻城' && hp() === hpBefore, '强制攻击可预览攻城');
    click(confirm());
    check(hp() < hpBefore, '确认后扣除城墙耐久');
    undo();
    pickArcher();
    click(host.querySelector(`.unit[data-id="${defender.id}"]`));
    check(host.querySelector('.combat-cues[data-phase="result"]')?.textContent === '已击杀', '肉鸽棋盘明确显示击杀');
    check(/28 → 0；已击杀/.test(host.querySelector('#rg-action-feedback')?.textContent ?? ''), '肉鸽击杀详情显示目标生命归零');
  } finally {
    stop();
    host.remove();
  }
}

console.log('\n[6d] 不可撤回技能清空已保存的行动');
{
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { buildBattle } = await import('../src/roguelike/battle.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const { CULTIVATION_HOOKS } = await import('../src/core/cultivation/hooks.ts');
  const { addRes } = await import('../src/core/resources.ts');
  const { reachableTiles } = await import('../src/core/rules.ts');
  const run = startRun(4242, 'frontier');
  run.layer = 2;
  run.world = 'cultivation';
  const init = {
    ...battleFor(run, { kind: 'battle', title: '遭遇战', sub: '' }, 999),
    era: 6,
    playerArmy: [{ type: 'archer', count: 1 }],
    playerDefense: [{ type: 'cultivation-teleport-formation', count: 1 }],
    enemyTypes: ['militia'], neutral: [], tempUnits: [],
  };
  const battle = buildBattle(init);
  const archer = battle.units.find((unit) => unit.owner === 'A' && unit.type.startsWith('rg:archer@'))!;
  const formation = battle.units.find((unit) => unit.owner === 'A' && unit.type === 'cultivation-teleport-formation')!;
  const destination = [...reachableTiles(battle, archer).keys()].find((key) => key !== archer.y * battle.w + archer.x)!;
  const host = doc.createElement('div');
  doc.body.appendChild(host);
  const onStart = CULTIVATION_HOOKS.onMatchStart;
  // 只在开局测试夹具中发灵石，技能和撤回走真实入口。
  CULTIVATION_HOOKS.onMatchStart = (ctx) => {
    onStart?.(ctx);
    addRes(ctx.state.players.A, 'spirit-stone', 20);
  };
  let stop: (() => void) | undefined;
  try {
    stop = mountBattle(host, init, { onDone: () => {} });
  } finally {
    CULTIVATION_HOOKS.onMatchStart = onStart;
  }
  try {
    const tile = (x: number, y: number) => host.querySelector(`.tile[data-x="${x}"][data-y="${y}"]`);
    const undo = host.querySelector<HTMLButtonElement>('[data-ref="battle-undo"]')!;
    const stones = () => host.querySelector('#rg-battle-status [data-res-id="spirit-stone"] b')?.textContent;
    click(host.querySelector(`[data-pick-unit="${archer.id}"]`));
    click(tile(destination % battle.w, Math.floor(destination / battle.w)));
    check(!undo.disabled && stones() === '20', '施法前普通移动可以撤回');
    click(host.querySelector(`.unit[data-id="${formation.id}"]`));
    /* 2026-12-21：单位侧栏改成三页签后，技能按钮在「动作」页 */
    click(host.querySelector<HTMLElement>('[data-act="unit-tab"][data-tab="action"]'));
    click(host.querySelector('[data-skill="teleport-swap"]'));
    click(tile(formation.x, 0));
    check(stones() === '10' && undo.disabled, '传送阵扣款并清空之前的撤回记录');
    host.querySelector('.rg-battle-app')?.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    check(stones() === '10', '快捷键也无法撤回传送费用');
  } finally {
    stop?.();
    host.remove();
  }
}

console.log('\n[6e] 守城战堵门和 AI 回合故障恢复');
{
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const { aiEngines } = await import('../src/core/ai-loader.ts');
  const { CULTIVATION_HOOKS } = await import('../src/core/cultivation/hooks.ts');
  const { boardOf, EARTH, setBoardTile } = await import('../src/core/board.ts');
  const { reachableTiles } = await import('../src/core/rules.ts');
  const loadAi = aiEngines.v1;
  const engine = await loadAi();
  const onStart = CULTIVATION_HOOKS.onMatchStart;
  const onEnd = CULTIVATION_HOOKS.onTurnEnd;
  const init = {
    ...battleFor(startRun(4242, 'frontier'), { kind: 'special', title: '守城战', sub: '' }, 88),
    expansions: ['cultivation'],
    enemyTypes: ['militia'],
  };
  const observed = { blocked: false };
  CULTIVATION_HOOKS.onMatchStart = (ctx) => {
    onStart?.(ctx);
    const foe = ctx.state.units.find((unit) => unit.owner === 'C')!;
    const grid = boardOf(ctx.state, EARTH);
    foe.x = Math.floor(grid.w / 2);
    foe.y = 0;
    for (const [x, y] of [[foe.x - 1, 0], [foe.x + 1, 0], [foe.x, 1]]) {
      const i = y * grid.w + x;
      setBoardTile(grid, i, { ...grid.tiles[i]!, terrain: 'mountain' });
    }
    observed.blocked = reachableTiles(ctx.state, foe).size === 0;
  };

  for (const mode of ['围堵', '决策抛错', '换席暂时失败', '换席连续失败']) {
    let failuresLeft = mode === '换席暂时失败' ? 1 : mode === '换席连续失败' ? 2 : 0;
    let decisionErrors = 0;
    CULTIVATION_HOOKS.onTurnEnd = (ctx) => {
      if (ctx.player === 'B' && failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error('测试：友军回合末失败');
      }
      onEnd?.(ctx);
    };
    aiEngines.v1 = async () => ({
      ...engine,
      aiNextAction(state, ...args) {
        if (state.current === 'B' && mode === '决策抛错') {
          decisionErrors += 1;
          throw new Error('测试：友军无法计算下一步');
        }
        return engine.aiNextAction(state, ...args);
      },
    });
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const stop = mountBattle(host, init, { onDone: () => {} });
    try {
      const retry = host.querySelector<HTMLButtonElement>('[data-act="retry-ai"]')!;
      const playerTurn = () => host.querySelector('[data-ref="who"]')?.textContent === '轮到你' &&
        host.querySelector<HTMLButtonElement>('[data-act="end-turn"]')?.disabled === false;
      const waitUntil = async (done: () => boolean): Promise<void> => {
        for (let i = 0; i < 150 && !done(); i += 1) await wait(20);
      };
      click(host.querySelector('[data-act="speed"]'));
      click(host.querySelector('[data-act="end-turn"]'));
      await waitUntil(() => playerTurn() || !retry.hidden);
      if (mode === '围堵') check(observed.blocked, '攻方单位没有可移动格');
      if (mode === '决策抛错') check(decisionErrors === 1, '实际触发友军决策异常');
      if (mode === '换席连续失败') {
        check(!retry.hidden && retry.title.includes('友军回合末失败'), '两次失败后保留局面并显示重试入口');
        click(retry);
        await waitUntil(playerTurn);
      }
      check(playerTurn() && retry.hidden && failuresLeft === 0, `${mode}后正常交回玩家行动权`);
    } finally {
      stop();
      host.remove();
      aiEngines.v1 = loadAi;
      CULTIVATION_HOOKS.onTurnEnd = onEnd;
    }
  }
  CULTIVATION_HOOKS.onMatchStart = onStart;
}

console.log('\n[7] 成长型英雄：角标、属性卡、第 2 层长满');
{
  const { startRun, battleFor } = await import('../src/roguelike/run.ts');
  const { mountBattle } = await import('../src/roguelike/battle-screen.ts');
  const mount = (layer: 1 | 2 | 3) => {
    const run = startRun(20, 'champion');
    run.layer = layer;
    run.world = 'fantasy';
    const host = doc.createElement('div');
    doc.body.appendChild(host);
    const stop = mountBattle(host, battleFor(run, { kind: 'battle', title: 't', sub: '' }, 20), {
      onDone: () => {},
    });
    return { host, stop };
  };
  const a = mount(1);
  const badge = a.host.querySelector('.rg-armychip-grow');
  check(badge?.getAttribute('data-grow') === '1/2', '第一层：我军徽章上有「成长 1/2」', badge?.getAttribute('data-grow') ?? '无');
  const one = a.host.querySelector('[data-pick-unit]');
  check(a.host.querySelectorAll('.rg-armychip.mine').length === 1, '英雄开局我军只有一行');
  check((one?.getAttribute('title') ?? '').includes('神圣骑士长'), '那一行就是英雄');
  a.stop();
  a.host.remove();

  const b = mount(2);
  check(!b.host.querySelector('.rg-armychip-grow'), '第二层：长满了，角标消失');
  b.stop();
  b.host.remove();
}

console.log('\n[8] 局外军队行：修士的修为与能力也写出来');
{
  /*
   * 局外原来只有一行「攻 / 甲 / 血 / 射 / 移」，修士的境界与能力要进战斗、
   * 再把鼠标悬上去才看得见。现在每一行补「修为 x / y」与「能力：…」。
   */
  const { armyRow } = await import('../src/roguelike/app.ts');
  const { startRun } = await import('../src/roguelike/run.ts');
  const r = startRun(41, 'frontier');
  r.layer = 2;
  r.world = 'cultivation';
  r.clock = 6;
  r.army = [{ type: 'sword-cultivator', count: 2 }];
  r.cultivation['sword-cultivator'] = 500;
  const html = armyRow(r, r.army[0]!);
  check(html.includes('修为'), '局外行写出修为进度', html.slice(0, 100));
  check(html.includes('境界加成'), '局外行写出境界加成');
  check(html.includes('能力：'), '局外行列出能力/技能', html.slice(0, 160));

  const plain = startRun(42, 'frontier');
  check(!armyRow(plain, plain.army[0]!).includes('修为'), '普通兵没有修士行');
}

console.log(failures === 0 ? '\n全部通过。' : `\n有 ${failures} 项没通过。`);
if (failures > 0) process.exitCode = 1;
