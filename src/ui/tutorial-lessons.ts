/**
 * 新手教学只有**四关**（2026-12-05 定稿）。
 *
 * 原来的第 5 关「别硬拼」搬去主线了——它要算交换比，属于战术，
 * 不是"基础动作和基础信息"（用户 2026-12-05 定的判据）。
 */
const LESSON_IDS = [1, 2, 3, 4] as const;
import { FIRST_CAPTURE } from '../core/level-objective.ts';
export type TutorialLesson = typeof LESSON_IDS[number];

export const TUTORIAL_LESSONS = {
  1: { name: '攻下第一座城', summary: FIRST_CAPTURE },
  2: { name: '地形和远程兵', summary: '丘陵站上去看得远也扛打；弓手隔两格就能打，但它更脆。' },
  3: { name: '造建筑', summary: '造个工兵盖一座箭塔——要两回合才盖好，盖好之后它自己打人。' },
  // 第 4 关 2026-12-05 从「守住补给」改成「钱从哪来」
  4: { name: '钱从哪来', summary: '钱每回合自己到账；让农民站到平原上，每回合多收几金。' },
} satisfies Record<TutorialLesson, { name: string; summary: string }>;

export function parseTutorialLesson(value: string | null | undefined): TutorialLesson | undefined {
  return LESSON_IDS.find((id) => String(id) === value);
}
