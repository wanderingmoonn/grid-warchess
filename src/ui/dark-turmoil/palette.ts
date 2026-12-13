/**
 * 黑暗动乱扩展 · 色板与笔法。
 *
 * ── 这个包的颜色为什么这样定 ──────────────────────────────────────
 *
 * 它和修真包**同场作战**（主线关卡 `require: ['cultivation', 'dark-turmoil']`），
 * 棋盘上同时有玩家的修士和这一堆东西。所以两套颜色不是"风格不同"，
 * 是**敌我识别**：修真是青灰瓦 + 白石 + 青玉（清雅、亮、对称），
 * 黑暗动乱必须是**墨黑 + 暗红 + 骨白 + 脏绿**（脏、暗、破）。
 *
 * 判据只有一条：**并排站一起，一眼知道哪边是怪物。** 如果两个包的东西
 * 需要有"一个整体色调"才分得开，那色板就错了。
 *
 * ── 用法 ─────────────────────────────────────────────────────────
 *
 * 五套"三兵"各自一个色系（`SHADOW` / `BLOOD` / `BONE` / `ROT` / `KINDRED`），
 * 每个色系都是 **主体色 + 暗部 + 亮部 + 一处高光**（高光 = 眼睛 / 核心 / 伤口，
 * 一处就够，多了就不是"暗"了）。
 *
 * 描边**全部用 `EDGE`**，不要各画各的：修真包踩过这个坑
 * （差 0.05 的透明度，在棋盘上就是"这批东西轻了"）。
 *
 * ⚠️ 不要复用 `cultivation/parts.ts` 的 `getSpiritMat()`——那是修真的材质。
 * 人体零件（`BODY` / `drawLegs` / `drawHead`）**可以借**，颜色必须从这里取。
 */

/** 描边：比修真包的 `SPIRIT_EDGE` 更黑更硬。东西看起来才"沉"。 */
export const EDGE = 'rgba(10,8,12,0.85)';

/** 更淡一档的描边，给内部结构线用（肋骨、筋络、缝合线）。 */
export const EDGE_SOFT = 'rgba(16,12,18,0.55)';

/**
 * 贴地的暗影领域色。
 *
 * 这个包有"暗影侵蚀"——格子被侵蚀后会变黑。美术不画那个格子，
 * 但所有东西的边缘都该和它协调（偏紫黑，不是纯黑）。
 */
export const SHADOW_GROUND = 'rgba(24,16,32,0.55)';

/** 影系：墨黑 → 紫。高光是暗红的眼。 */
export const SHADOW = {
  body: '#2a2430',
  dark: '#161020',
  light: '#463a52',
  /** 眼睛 / 核心。**整个包唯一的紫红**，别用在别处 */
  glow: '#b0394a',
  haze: 'rgba(58,40,78,0.42)',
} as const;

/** 血系：暗红 → 肉粉。**肉用粉、血用暗红**，两者别混。 */
export const BLOOD = {
  /** 凝住的血（淤血、血丝） */
  body: '#6b2330',
  dark: '#3a1018',
  /** 活肉（血肉的表面、血核的内壁） */
  light: '#a8606a',
  /** 新鲜的血、发亮的伤口 */
  glow: '#c9424c',
  haze: 'rgba(107,35,48,0.35)',
} as const;

/**
 * 骨系：骨白 → 土黄。**土黄是污渍**，不是第二种骨头。
 *
 * ⚠️ 骨头本身要**发灰发暗**（2026-12-13 用户：「现在看只是一个普通的骷髅」）。
 * 第一版给的 `#cdc3a8` 太亮太暖，在草地上像刚刷干净的骨头，
 * 一点都不像"被黑暗力量缠了几百年的东西"。留一点亮度只是为了和
 * 脚下那块地面区分，**高光全部交给 `CORRUPT`（黑红）**。
 */
export const BONE = {
  body: '#a89c84',
  dark: '#5a5240',
  light: '#c4b99e',
  /** 骨缝里的脏东西 / 不详身上多余的那部分 */
  glow: '#8a7a3a',
  haze: 'rgba(160,148,110,0.28)',
} as const;

/**
 * 黑暗侵蚀（黑红）：**这个包唯一的"能量色"**。
 *
 * 它表示"骨子里有东西在动"——不是外挂的光环，是从骨缝里渗出来的。
 * 用在三个地方，一处就够，多了就成了霓虹灯：
 *   ① 骨缝渗出（脊柱节之间、胸腔肋缝）
 *   ② 眼窝深处一点红芯（不是发光的眼，是"眼里有东西"）
 *   ③ 身外几缕黑红的烟丝（纠缠感，必须是丝不是雾）
 *
 * 和影系的 `SHADOW.glow`（紫红 `#b0394a`）要分开：
 * 那个是被侵蚀的血肉，这个是**骨头里烧的黑红**，更暗、更脏、偏橙。
 */
export const CORRUPT = {
  /** 芯：最深处的红，几乎黑 */
  core: '#3a0a0c',
  /** 主色：烧红的样子 */
  body: '#8c1a18',
  /** 亮：最亮的一道，只在极小面积用 */
  light: '#d8412a',
} as const;

/** 诡异系：脏绿 → 虫褐。越往上越不可名状，绿也越脏。 */
export const ROT = {
  body: '#4a5a3a',
  dark: '#222a1a',
  light: '#7a8a52',
  /** 茧壳上的纹、诡异身上那点"看着不对"的光 */
  glow: '#9aa860',
  haze: 'rgba(74,90,58,0.32)',
} as const;

/** 眷属：人形，但皮肤灰、眼睛全黑。**灰皮是这一套唯一的身份标签。** */
export const KINDRED = {
  /** 灰皮 */
  body: '#8a8288',
  /** 身上的黑衣 */
  dark: '#1e1a20',
  light: '#b0a8ae',
  /** 眼睛：**不是发光，是黑洞**。所以是纯黑，不从这里取 glow */
  glow: '#000000',
  haze: 'rgba(70,64,72,0.3)',
} as const;

/** 卫系：锈蚀青铜 → 铜绿。和上面五套"血肉"是两套材质。 */
export const BRONZE = {
  body: '#5c7a5c',
  dark: '#2e4030',
  light: '#8ea27a',
  /** 锈斑、关节处渗出的东西 */
  glow: '#a8603a',
  haze: 'rgba(92,122,92,0.3)',
} as const;

/** 帝系：黑金。**金只出现在"帝"身上**，别给仆从用。 */
export const IMPERIAL = {
  body: '#1c1a16',
  dark: '#0a0908',
  light: '#3a352a',
  gold: '#8a6a2a',
  /** 帝的暗蚀光：比影系的紫红更偏"烧红的铁" */
  glow: '#c2552a',
  haze: 'rgba(138,106,42,0.3)',
} as const;

/** 一个色系的结构。凡是"一套三件"的东西都按这个取色。 */
export interface Palette {
  body: string;
  dark: string;
  light: string;
  glow: string;
  haze: string;
}

/**
 * 按"暗 → 亮"推一档明度。
 *
 * 为什么要这个：**三档的差别靠明度跨区间，不是同色系微调**（修真包踩过：
 * 阵师三件都画成中低明度青灰，离三格就分不出谁是谁）。
 * `shade(色, -0.25)` / `tone(色, +0.2)` 是唯一允许的调光方式。
 */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, Math.round(((n >> 16) & 0xff) * (1 + k))));
  const g = Math.max(0, Math.min(255, Math.round(((n >> 8) & 0xff) * (1 + k))));
  const b = Math.max(0, Math.min(255, Math.round((n & 0xff) * (1 + k))));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** 往白里提一档（`k` 0~1）。和 `shade` 一起用来跨明度区间。 */
export function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 0xff) + (255 - ((n >> 16) & 0xff)) * k);
  const g = Math.round(((n >> 8) & 0xff) + (255 - ((n >> 8) & 0xff)) * k);
  const b = Math.round((n & 0xff) + (255 - (n & 0xff)) * k);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
