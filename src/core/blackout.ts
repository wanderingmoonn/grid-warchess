import type { Expansion } from './expansions.ts';

const ID = 'blackout';

export const BLACKOUT: Expansion = {
  id: ID,
  name: '浓雾蔽野',
  blurb: '未探索地形全黑，走过才留地图记忆，并隐藏敌方金币。',
  summary:
    '锁死战争迷雾并遮蔽未探索区域：未踏足的格子连地形与城池一并隐藏；探索后保留暗化地形记忆与敌城旧情报，且无法查看对手金币。',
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
