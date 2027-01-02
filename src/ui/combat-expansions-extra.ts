/**
 * 城郭与物料（4）、收容（10）、黑暗动乱（23）全扩展战斗动作注册模块。
 *
 * 与 `combat-art.ts` 无缝对接，覆盖全游戏所有剩余可见扩展的战斗单位，实现 100% 动画统一：
 * - 近战单位走 `close(...)` 突进挥击/扑咬/碾压管线；
 * - 远程单位走 `ranged(...)` 发射对应风格弹道（灵气/黑影/血芒/骨刺/重炮）与多发连射 `volley`；
 * - 与 `angled-units.ts` 既有的零偏移逆矩阵自定义画笔包装完美协作，静止态 0 像素偏差。
 */
import { close, ranged, type JointMove } from './combat-joints.ts';

/** 城郭与物料扩展（4 个可攻击勤务/经济单位） */
export const cityWorksMoves: JointMove[] = [
  close('tax_collector', 16, 0.72, 0.62, 0.23),
  close('quarrier', 19, 0.68, 0.64, 0.25),
  close('minecrew', 18, 0.7, 0.65, 0.25),
  close('materials', 17, 0.72, 0.68, 0.26),
];

/** 收容扩展（10 个战斗/异常单位，覆盖既有 7 只 + R4 新增 3 只战斗单位） */
export const containmentMoves: JointMove[] = [
  // 雕像（SCP-173 瞬间贴脸折颈扑杀）与增殖蜡像（近距同化突刺）
  close('statue', 26, 0.42, 0.48, 0.22),
  close('wax-effigy', 20, 0.66, 0.62, 0.24),
  // 恐怖老人（SCP-106 腐蚀黑爪突袭）、不灭孽蜥（SCP-682 凶猛撕咬扑击）
  close('horror-elder', 22, 0.64, 0.62, 0.25),
  close('immortal-lizard', 25, 0.58, 0.6, 0.26),
  // 否决人类（SCP-3199 狂暴扑抓）、瘦长鬼影（虚空触须突袭）
  close('chicken-human', 23, 0.56, 0.56, 0.24),
  close('slender-man', 24, 0.62, 0.6, 0.25),
  // 巨型海鳗（SCP-3000 3×3 深海巨口吞噬）
  close('giant-eel', 22, 0.76, 0.72, 0.28),
  // R4 新增：收割者（空中血镰远程血芒斩）、弹力球（高速碰撞弹射）、凝胶团块（血肉吞噬喷射）
  { ...ranged('reaper', 'qi', [8.5, -18.0], 0.34, 0.42), scale: 0.28 },
  close('bouncy-ball', 28, 0.42, 0.44, 0.21),
  { ...ranged('gel-lump', 'ball', [6.8, -7.5], 0.4, 0.46), scale: 0.26 },
  // 死境之门系列：黑色人影（隐形高速扑击夺心，2 连击）
  close('black-figure', 26, 0.44, 0.46, 0.21),
];

/** 黑暗动乱扩展（全部 23 个可攻击单位：影系 / 血系 / 骨系 / 诡异系 / 眷属 / 卫系 / 帝系） */
export const darkTurmoilMoves: JointMove[] = [
  // 帝系 Boss：尸骸仙帝（射程 6 / 5 连发毁灭仙光）与红尘仙（射程 5 / 4 连发）
  { ...ranged('corpse-emperor', 'qi', [6.0, -22.0], 0.32, 0.42), volley: 3, interval: 0.14, scale: 0.3 },
  { ...ranged('mortal-immortal', 'qi', [5.5, -20.0], 0.3, 0.4), volley: 3, interval: 0.14, scale: 0.28 },

  // 影系：蚀影（近战扑咬）、暗影（3 连发短距影刺）、影主（射程 4 / 2 连发虚空影束）
  close('shadow-beast', 24, 0.58, 0.58, 0.24),
  { ...ranged('shade', 'qi', [6.0, -14.0], 0.28, 0.34), volley: 2, interval: 0.14, scale: 0.23 },
  { ...ranged('shadow-lord', 'qi', [5.0, -21.0], 0.34, 0.42), volley: 2, interval: 0.16, scale: 0.28 },

  // 血系：淤血（3 连发血弹）、血肉（近战重砸）、血核（射程 3 血球轰击）
  { ...ranged('blood-pool', 'ball', [4.0, -5.5], 0.34, 0.4), volley: 2, interval: 0.15, scale: 0.22 },
  close('flesh', 22, 0.68, 0.64, 0.26),
  { ...ranged('blood-core', 'ball', [4.5, -14.0], 0.38, 0.44), scale: 0.28 },

  // 骨系：骸骨（近战骨刃）、尸骸（射程 3 骨矛）、不详（射程 3 / 2 连发不详诅咒）
  close('bone-skeleton', 21, 0.62, 0.58, 0.24),
  { ...ranged('bone-corpse', 'javelin', [6.0, -15.5], 0.36, 0.44), scale: 0.26 },
  { ...ranged('bone-unnamed', 'qi', [6.0, -19.0], 0.34, 0.42), volley: 2, interval: 0.16, scale: 0.28 },

  // 诡异系：黑蝗（高频近战扑袭）、黑茧（固定建筑 3 连发虫群/毒刺）、诡异（射程 3 灵异射线）
  close('black-locust', 24, 0.46, 0.48, 0.2),
  { ...ranged('black-cocoon', 'bolt', [0, -14.0], 0.32, 0.38, [0, -14.0]), volley: 2, interval: 0.15, scale: 0.24 },
  { ...ranged('unnamable', 'qi', [5.0, -16.0], 0.34, 0.42), scale: 0.27 },

  // 卫系（傀儡仆从）：青铜卫(近)、暗影卫(2连)、号卫(射程6远狙)、傀儡师(射2)、勾魂使(射3)、血医(射2)
  close('bronze-guard', 22, 0.64, 0.62, 0.25),
  { ...ranged('shadow-guard', 'bolt', [6.5, -15.5], 0.3, 0.38), volley: 2, interval: 0.15, scale: 0.25 },
  { ...ranged('horn-guard', 'qi', [6.0, -17.5], 0.42, 0.48), scale: 0.27 },
  { ...ranged('puppet-master', 'qi', [5.5, -16.0], 0.36, 0.42), scale: 0.25 },
  { ...ranged('soul-hooker', 'javelin', [6.5, -17.0], 0.34, 0.42), scale: 0.26 },
  { ...ranged('blood-medic', 'ball', [5.5, -15.0], 0.36, 0.42), scale: 0.24 },

  // 眷属三阶：眷属(射2)、后裔(射3)、子嗣(飞行射4)
  { ...ranged('kindred', 'bolt', [5.5, -15.0], 0.34, 0.4), scale: 0.25 },
  { ...ranged('descendant', 'qi', [6.0, -16.5], 0.34, 0.42), scale: 0.26 },
  { ...ranged('offspring', 'qi', [6.5, -18.5], 0.34, 0.42), scale: 0.28 },
];

/** 时代 7 装甲时代主力机甲、勤务车与无人机默认战斗动画 */
export const armorE7Moves: JointMove[] = [
  { ...ranged('armor_hawk', 'round', [11.5, -13.0], 0.24, 0.24), volley: 3, interval: 0.2, scale: 0.26 },
  { ...ranged('armor_anvil', 'ball', [13.5, -12.0], 0.32, 0.32), scale: 0.3 },
  { ...ranged('armor_forge', 'ball', [12.0, -12.5], 0.32, 0.34), scale: 0.28 },
  { ...ranged('armor_drone', 'round', [6.2, -9.8], 0.22, 0.24, [1.5, -12.8]), volley: 2, interval: 0.12, scale: 0.21 },
  close('armor_minecrew', 17, 0.66, 0.6, 0.25),
  close('armor_agri', 16, 0.68, 0.62, 0.25),
  close('armor_engineer', 18, 0.64, 0.6, 0.25),
];

/** 时代 8 聚变时代主力机甲、重装无人机与勤务单位默认战斗动画（全面升级为聚变脉冲/光束，彻底告别修真绿灵球） */
export const armorE8Moves: JointMove[] = [
  { ...ranged('armor_tower', 'railgun', [22.0, -16.2], 0.36, 0.24, [21.5, -19.2]), scale: 0.34 },
  { ...ranged('armor_swarm', 'micromissile', [11.5, -14.5], 0.3, 0.44, [8.5, -18.5]), volley: 3, interval: 0.24, scale: 0.28 },
  { ...ranged('armor_hunter', 'laser', [12.0, -13.5], 0.24, 0.22, [10.0, -16.5]), volley: 2, interval: 0.14, scale: 0.27 },
  { ...ranged('armor_drone2', 'fusionpulse', [7.8, -8.5], 0.22, 0.24, [1.8, -13.5]), volley: 2, interval: 0.12, scale: 0.23 },
  close('armor_forge8', 17, 0.66, 0.6, 0.25),
  close('armor_food8', 16, 0.68, 0.62, 0.25),
];

/**
 * 时代 7 / 时代 8 装甲模块专属武器动作表（覆盖全部 21 件武器 + 裸机冲撞 `ram`）。
 * `combatMotion` 根据实际开火的 `weapon` 精准匹配对应弹道/近战突进，
 * 让「火焰喷射器喷火、链锯臂与等离子刃突进劈砍、轨道炮超音速穿刺、微导弹群齐射、EMP 电弧爆裂」一一兑现。
 */
export const armorWeaponMoves: JointMove[] = [
  // ── 机甲近战武器与裸机冲撞（前冲突刺 + 专属命中刀光/电弧/重力塌缩特效） ──
  close('armor_w:ram', 20, 0.58, 0.54, 0.26),
  close('armor_w:dozer', 20, 0.6, 0.56, 0.28),
  close('armor_w:chainsaw', 22, 0.54, 0.52, 0.27),
  close('armor_w:maghammer', 21, 0.64, 0.6, 0.29),
  close('armor_w:plasmaedge', 26, 0.44, 0.48, 0.27),
  close('armor_w:gravityhammer', 22, 0.68, 0.62, 0.3),

  // ── 时代 7 动能 / 爆破 / 喷火 / 导弹模块 ──
  { ...ranged('armor_w:autocannon', 'round', [12.5, -12.5], 0.22, 0.22), volley: 3, interval: 0.2, scale: 0.26 },
  { ...ranged('armor_w:coax', 'round', [10.5, -13.5], 0.2, 0.2), volley: 2, interval: 0.13, scale: 0.23 },
  { ...ranged('armor_w:flak', 'round', [10.8, -16.5], 0.22, 0.24), volley: 3, interval: 0.18, scale: 0.25 },
  { ...ranged('armor_w:antitank', 'ball', [14.0, -12.5], 0.3, 0.28), scale: 0.31 },
  { ...ranged('armor_w:twin', 'ball', [14.2, -12.0], 0.3, 0.3, [13.2, -15.5]), volley: 2, interval: 0.16, scale: 0.31 },
  { ...ranged('armor_w:grenade', 'grenade', [10.5, -14.0], 0.32, 0.5), scale: 0.27 },
  { ...ranged('armor_w:flamer', 'flame', [12.5, -12.2], 0.28, 0.38), scale: 0.28 },
  { ...ranged('armor_w:pod_missile', 'micromissile', [7.5, -23.0], 0.28, 0.46, [5.5, -24.5]), volley: 3, interval: 0.24, scale: 0.26 },

  // ── 时代 8 聚变能量 / 电磁 / 等离子 / 制导微导弹模块 ──
  { ...ranged('armor_w:railgun', 'railgun', [20.5, -14.8], 0.36, 0.22), scale: 0.35 },
  { ...ranged('armor_w:plasmacannon', 'plasma', [14.5, -13.2], 0.34, 0.38), scale: 0.31 },
  { ...ranged('armor_w:laserarray', 'laser', [13.5, -12.8], 0.24, 0.22, [12.5, -14.4]), volley: 2, interval: 0.15, scale: 0.28 },
  { ...ranged('armor_w:empcannon', 'emp', [13.5, -13.0], 0.32, 0.34), scale: 0.3 },
  { ...ranged('armor_w:micromissile', 'micromissile', [8.0, -22.5], 0.28, 0.44, [6.0, -24.2]), volley: 4, interval: 0.28, scale: 0.26 },
  { ...ranged('armor_w:ciws', 'laser', [10.5, -15.8], 0.2, 0.18, [9.5, -17.2]), volley: 2, interval: 0.12, scale: 0.24 },
  { ...ranged('armor_w:slowmissile', 'cryomissile', [8.5, -21.5], 0.28, 0.46, [6.5, -23.0]), volley: 2, interval: 0.18, scale: 0.26 },
];

const ARMOR_WEAPON_MODEL_IDS = new Set(armorWeaponMoves.map((m) => m.id));

/** 诸神之门扩展（全 12 个可攻击神明与天兵的专属神术弹道 / 武器挥斩与连击动作） */
export const godsMoves: JointMove[] = [
  // 天兵（射程 4：金色天界神矛突刺投射）
  { ...ranged('gate-celestial', 'qi', [10.0, -24.0], 0.34, 0.42), scale: 0.25 },
  // 大天使乌尔列（射程 6 / 2 连击：烈阳炽焰剑气二连斩）
  { ...ranged('deity-agni', 'qi', [10.5, -24.0], 0.3, 0.38), volley: 2, interval: 0.16, scale: 0.29 },
  // 奥丁（射程 9 / 溅射 1：贯界之矛昆古尼尔耀金雷光穿刺）
  { ...ranged('deity-odin', 'qi', [11.5, -28.0], 0.36, 0.44), scale: 0.34 },
  // 克苏鲁（射程 5：深渊碧绿星芒冲击波）
  { ...ranged('deity-eris', 'qi', [8.5, -16.0], 0.34, 0.42), scale: 0.3 },
  // 奇美拉（射程 5：雄狮炽焰吐息冲击）
  { ...ranged('deity-forge', 'qi', [13.0, -13.5], 0.34, 0.42), scale: 0.28 },
  // 奈芙蒂斯（射程 5：埃及碧金神光束）
  { ...ranged('deity-nephthys', 'qi', [8.2, -22.5], 0.34, 0.42), scale: 0.28 },
  // 后土（射程 4：青玉地脉灵波）
  { ...ranged('deity-houtu', 'qi', [8.6, -22.5], 0.36, 0.44), scale: 0.27 },
  // 巫毒僵尸（射程 4 / 3 连击：幽绿魂火三连弹）
  { ...ranged('deity-anubis', 'qi', [9.8, -11.5], 0.28, 0.36), volley: 3, interval: 0.13, scale: 0.26 },
  // 普罗塞庇娜（射程 6 / 溅射 1：冥界绯红新月镰斩）
  { ...ranged('deity-proserpina', 'qi', [13.5, -19.5], 0.36, 0.44), scale: 0.31 },
  // 黄泉丑女（射程 2：幽紫鬼爪裂空疾袭）
  { ...ranged('deity-yomi', 'qi', [11.5, -14.0], 0.28, 0.34), scale: 0.28 },
  // 毗湿奴（射程 6：旋转妙见金轮飞掷）
  { ...ranged('deity-vishnu', 'qi', [9.6, -23.6], 0.34, 0.42), scale: 0.3 },
  // 努阿达（射程 5 / 2 连击：银手光之圣剑银青剑气二连发）
  { ...ranged('deity-nuada', 'qi', [11.0, -25.0], 0.3, 0.38), volley: 2, interval: 0.15, scale: 0.29 },
];

/** 按开火模块 ID 返回对应的装甲战斗动作模型 ID（未命中时回退到素体默认动作）。 */
export function armorWeaponModelId(weaponId: string | undefined): string | undefined {
  if (!weaponId) return undefined;
  const candidate = `armor_w:${weaponId}`;
  return ARMOR_WEAPON_MODEL_IDS.has(candidate) ? candidate : undefined;
}
