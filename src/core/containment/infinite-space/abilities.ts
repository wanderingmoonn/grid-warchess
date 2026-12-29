/**
 * 「无限空间」的能力定义（信息深度全部 **93**，作者 2026-12-26）。
 *
 * 机制全部挂到能力上（方便以后设信息深度和裁决）：
 *   · `ABILITY_WRAP`   周期边界（走 / 视线 / 射程绕圈）——深度 93；
 *   · `ABILITY_SWALLOW` 吞人（每圈开始 1/10 概率吞一个非建筑单位）——深度 93；
 *   · `ABILITY_REFRESH` 视野外地形刷新（每 turn 末）——深度 93；
 *   · `ABILITY_EXIT`   出口传送（踩上出口 → 随机传送到地球可站格）——深度 93。
 *
 * 实际执行在 `space.ts` / `hooks.ts`；能力本身承载深度 + 说明。
 */
import type { AbilityDef } from '../../abilities.ts';
import {
  ABILITY_EXIT,
  ABILITY_REFRESH,
  ABILITY_SWALLOW,
  ABILITY_WRAP,
  INFINITE_DEPTH,
} from './data.ts';

export const INFINITE_ABILITY_DEFS: AbilityDef[] = [
  {
    id: ABILITY_WRAP,
    name: '无限回廊',
    summary: '无限空间的边界是周期性的：走出边界会从对面回来（走、视线、射程都绕）。',
    group: 'move',
    infoDepth: INFINITE_DEPTH,
  },
  {
    id: ABILITY_SWALLOW,
    name: '吞人',
    summary: '每个圈开始时有 1/10 概率吞人：随机吞一个地球上的非建筑单位，落进空间里一个他能站立的随机格。',
    group: 'attack',
    infoDepth: INFINITE_DEPTH,
  },
  {
    id: ABILITY_REFRESH,
    name: '地形刷新',
    summary: '每 turn 末，无限空间里所有阵营视野之外的格子随机换成地球此刻存在的非城市地形；视野外的地形不稳定。',
    group: 'move',
    infoDepth: INFINITE_DEPTH,
  },
  {
    id: ABILITY_EXIT,
    name: '出口',
    summary: '无限空间里只有一个出口：踩上去会随机传送到地球上可站立的格。出口没了会在视野外随机一格重放。',
    group: 'attack',
    infoDepth: INFINITE_DEPTH,
  },
];
