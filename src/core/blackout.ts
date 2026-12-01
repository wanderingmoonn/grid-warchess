import type { Expansion } from './expansions.ts';

const ID = 'blackout';

export const BLACKOUT: Expansion = {
  id: ID,
  name: '浓雾蔽野',
  blurb: '连地图也遮住，走过才记得。',
  summary:
    '基础规则的雾只遮单位，地图永远看得见。这个扩展把地图本身也遮掉：没去过的格连地形和城市都不画，只剩一片黑。走过的地方会留在记忆里——地形按上次看到的样子画（压暗），城画成虚线框的"旧情报"，敌人的位置停在最后被看见的那一格。而且迷雾锁定开启、不能关掉；对面的金币也看不见（HUD 上只有一个「?」）。',
  // 纯表现层扩展：不改任何规则数值，只让渲染层把"没去过"画成空白，
  // 顺带让 HUD 藏起对面的金币（见 ui/panel.ts 的 resLine）——
  // 两件事是同一个意思：看不见的东西不该出现在屏幕上。
  //
  // 为什么不连 AI 一起遮：地形是静态的，走一遍就记住了，让 AI 忘掉地形
  // 只会让它的寻路整体失灵（一支部队卡在山口来回走），而不是变成"更笨的对手"。
  // 单位迷雾照旧——AI 本来就只拿 playerView，看不到视野外的敌人。
  // （玩家这边的"记忆里的地形"也只画不改：它进 PlayerView 的独立字段，
  //   不覆盖 state.tiles，所以不会顺手把 AI 也蒙上眼睛。）
  hooks: {},
  presentationOnly: true,
};

/** 浓雾使用已完成配置迁移的规范包 ID。 */
export function hidesTerrainInFog(expansionIds: readonly string[]): boolean {
  return expansionIds.includes(ID);
}
