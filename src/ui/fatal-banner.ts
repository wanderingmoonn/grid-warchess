import { resetLocalMatch } from '../storage/save.ts';

/**
 * 白屏兜底。
 *
 * 启动是整套界面里唯一"一炸就什么都没了"的地方：state 从存档读出来可能是脏的，
 * 兵种表对不上存档里的 id 时 `utype` 会直接 throw，而 `render()` 要给每个棋子
 * 查兵种——一抛错，页面上一个字都不会出现。
 *
 * 玩家那边看到的就是白屏：没有提示、没有按钮，不知道是网断了、站点挂了、
 * 还是自己点坏了，只知道"登不上去了"。这是最糟糕的失败方式。
 *
 * 所以这里必须做两件事：把错误**显示出来**，并且留一条**一定能进来**的路。
 */
export function fatalBanner(err: unknown, title = '启动出错'): void {
  const msg = err instanceof Error ? err.message : String(err);
  console.error('[时代与回旋镖]', title, err);
  if (document.getElementById('fatal-banner')) return;

  const box = document.createElement('div');
  box.id = 'fatal-banner';
  box.className = 'fatal-banner';
  const head = document.createElement('div');
  head.className = 'fatal-title';
  head.textContent = `${title}，页面没能启动`;
  const body = document.createElement('div');
  body.className = 'fatal-msg';
  body.textContent = msg;
  const hint = document.createElement('div');
  hint.className = 'fatal-hint';
  hint.textContent = '可以先刷新重试。清空本机存档前会保留一份备份。';
  const actions = document.createElement('div');
  actions.className = 'fatal-actions';
  const reset = document.createElement('button');
  reset.className = 'btn btn-sm';
  reset.textContent = '清空本机存档并重开';
  reset.addEventListener('click', () => {
    try {
      resetLocalMatch();
    } catch {
      hint.textContent = '无法完成存档备份或清理，请先检查浏览器存储空间，再试一次。';
      return;
    }
    location.reload();
  });
  const reload = document.createElement('button');
  reload.className = 'btn btn-sm btn-quiet';
  reload.textContent = '刷新页面';
  reload.addEventListener('click', () => location.reload());
  actions.append(reset, reload);
  box.append(head, body, actions, hint);
  document.body.prepend(box);
}
