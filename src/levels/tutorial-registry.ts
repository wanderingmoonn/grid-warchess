/**
 * 把四张教程关接进关卡注册表（2026-12-05）。
 *
 * ── 为什么需要这个文件 ───────────────────────────────────────────
 *
 * 这四关原来是各自建局函数里的**私有常量**（`const basics: LevelDef = ...`），
 * 外界按 id 查不到。路线图要按 id 指过去（`levelId: 'level:tutorial-basics'`），
 * 查不到就会变成一个点不动的节点。
 *
 * ── 为什么在这里注册，而不是在 `level.ts` 里 import 它们 ──────────
 *
 * `tutorial-*.ts` 要用 `setup.ts`，而 `setup.ts` 要 import `level.ts`。
 * 如果 `level.ts` 反过来 import 教程文件，就是循环依赖——启动时会炸。
 * 所以走 `registerLevelSource` 这条已有的口子，**谁依赖谁就由谁注册**。
 *
 * ── 为什么标 `dev: true` ──────────────────────────────────────
 *
 * 教程关**不该出现在玩家的"自由选关"里**——它们是路线图上的节点，
 * 从路线图点进去。`dev: true` 让 `playableLevels()` 把它们滤掉
 * （那个函数是"玩家菜单能看到的关卡"），但 `levelById()` 仍然查得到。
 *
 * 这个标记原来专给测试夹具用（平地探针、三岔口那些）。这里借用它，
 * 含义从"不给人看"放宽成"不进玩家选关列表"——两者在代码里是同一个行为。
 * `chapter.test.ts` 有一条用例盯着"教程关查得到、但不在 playableLevels 里"。
 */
import { registerLevelSource } from '../core/level.ts';
import { basics } from '../core/tutorial-basics.ts';
import { crossing } from '../core/tutorial-crossing.ts';
import { counter } from '../core/tutorial-counter.ts';
import { supply } from '../core/tutorial-supply.ts';

/**
 * 四张教程关。`dev` 写在这里、不写进关卡对象本身，
 * 是为了让关卡文件保持"它只是关卡的描述"，不属于关卡的内容不放进去。
 */
const TUTORIAL_LEVELS = [basics, crossing, supply, counter].map((l) => ({ ...l, dev: true as const }));

let registered = false;

/**
 * 注册一次。
 *
 * 幂等：`registerLevelSource` 本身会去重，这里再加一个开关是因为
 * 这个函数可能被多个入口调用（main.ts、探针、用例），没必要反复 map 一遍。
 */
export function registerTutorialLevels(): void {
  if (registered) return;
  registered = true;
  registerLevelSource(() => TUTORIAL_LEVELS);
}

/** 四张教程关的 id，按教学顺序。给用例和路线图核对接引用 */
export const TUTORIAL_LEVEL_IDS = TUTORIAL_LEVELS.map((l) => l.id);
