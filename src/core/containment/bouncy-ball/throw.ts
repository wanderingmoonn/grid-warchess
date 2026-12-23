/**
 * 弹力球 · 「扔」（持有物品的单位朝某个方向把球扔出去）—— `targeting: 'direction'` 的方向型技能。
 *
 * 仿修真「剑气纵横」（`sword-sweep.ts`）：点四邻一格 = 选方向。
 * 扔出去：在持有者那一格（或旁边空位）生成一颗「弹力球」单位（兵种 `bouncy-ball`），
 * 朝该方向、速度 = 基础速度（2），然后它这一回合由单兵 AI 沿方向走。
 * 持有者：消耗一次非移动动作（`acted = true`）+ 背包里那件物品移除（变成单位）。
 */
import { registerSkill } from '../../skill-decl.ts';
import { boardOf, boardIdOf } from '../../board.ts';
import { BOUNCY_BALL, BOUNCY_BALL_BASE_SPEED, BOUNCY_DIR_KEY, BOUNCY_SPEED_KEY, BOUNCY_BALL_UNIT } from './data.ts';
import { initBall } from './motion.ts';

/** 技能 id */
export const BOUNCY_THROW_SKILL = 'bouncy-ball-throw';

/** 技能定义（挂到能力 `skills` 上；`registerSkill` 只注册 run/ready，定义用这个） */
export const BOUNCY_THROW_SKILL_DEF: import('../../types.ts').SkillDef = {
  id: BOUNCY_THROW_SKILL,
  name: '扔弹力球',
  summary: '朝一个方向把弹力球扔出去：在相邻格生成一颗弹力球单位，它会朝那个方向运动。',
  effect: BOUNCY_THROW_SKILL,
  cooldown: 0,
  multiCast: true,
  targeting: 'direction',
};

/** 从「点的那一格」算方向（四向吸附：哪个方向占优） */
function dirToward(selfX: number, selfY: number, tx: number, ty: number): [number, number] | null {
  const dx = tx - selfX;
  const dy = ty - selfY;
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return [Math.sign(dx), 0];
  return [0, Math.sign(dy)];
}

registerSkill({
  id: BOUNCY_THROW_SKILL,
  run: (c) => {
    const s = c.state;
    const self = c.self;
    if (self.moved && self.acted) {
      c.result.ok = false;
      c.result.reason = '本回合已经做过动作';
      return;
    }
    /* 手上有弹力球吗（背包里） */
    const inst = (self.items ?? []).find((it) => it.id === BOUNCY_BALL);
    if (!inst) {
      c.result.ok = false;
      c.result.reason = '背包里没有弹力球';
      return;
    }
    const tx = c.target?.x ?? self.x + 1;
    const ty = c.target?.y ?? self.y;
    const dir = dirToward(self.x, self.y, tx, ty);
    if (!dir) {
      c.result.ok = false;
      c.result.reason = '要选一个方向（相邻四格）';
      return;
    }
    /* 落点：先试「面前那一格」，不行就在自己的格子上（球可以叠在持有者的格子上？这里取面前格） */
    const board = boardIdOf(self);
    const bw = boardOf(s, board).w;
    const bh = boardOf(s, board).h;
    let px = self.x + dir[0];
    let py = self.y + dir[1];
    if (px < 0 || py < 0 || px >= bw || py >= bh) {
      px = self.x;
      py = self.y;
    }
    /* 在落点生成球单位（走 makeUnit —— 交给技能引擎，自动编号） */
    const ball = c.api.makeUnit(s, self.owner, BOUNCY_BALL_UNIT, px, py, board);
    initBall(s, ball, dir);
    ball.custom = { ...(ball.custom ?? {}), [BOUNCY_SPEED_KEY]: BOUNCY_BALL_BASE_SPEED, [BOUNCY_DIR_KEY]: [dir[0], dir[1]] };
    /* 物品从背包移除 */
    (self.items ?? []).splice((self.items ?? []).findIndex((it) => it.uid === inst.uid), 1);
    /* 持有者算做了动作（扔出去） */
    self.acted = true;
    c.result.log = `${c.api.utype(s, self.type).name} 扔出了弹力球（方向 ${dir[0]},${dir[1]}）`;
  },
});
