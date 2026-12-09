/**
 * 给 `process.env` / `process.stderr` 加浏览器守卫。
 *
 * 为什么需要（2026-11-29）：v4 那批代码直接读了 `process.env.V5_*`，
 * 而 node 脚本里 `process` 永远存在，所以本地跑测试一切正常；一进浏览器
 * （以及 happy-dom 的冒烟环境）就是 `process is not defined` 直接抛错——
 * 表现为 `?debug=v4` 的右下角面板整块炸掉。
 *
 * 仓库里本来就有这个写法（`ai-v3.ts`、`unit-value.ts` 都是
 * `typeof process === 'undefined' ? … : process.env.X`），这里把它收成一个函数，
 * 免得在十几个地方重复三段式。
 *
 * 这两件事都是"调试开关"：没有 process 就当开关全关、日志吞掉。
 */

/** 读一个环境变量；浏览器里恒为 undefined（= 开关关闭） */
export const v5Env = (name: string): string | undefined =>
  typeof process === 'undefined' ? undefined : process.env?.[name];

/** 往 stderr 写一行调试日志；浏览器里什么都不做 */
export const v5Say = (line: string): void => {
  if (typeof process !== 'undefined' && process.stderr) process.stderr.write(line);
};
