import type { FixedMap } from '../core/fixed-maps.ts';
import { playerView } from '../core/fog.ts';
import { createMatch, DEFAULT_CONFIG } from '../core/setup.ts';
import type { GameState, PlayerId, Terrain, Unit } from '../core/types.ts';
import { createAngledBoard } from '../ui/angled-board.ts';
import { getAngledUnitTeamPalette } from '../ui/angled-units.ts';
import { FANTASY_UNIT_SPECS } from '../ui/angled-units-fantasy.ts';

type TeamMode = PlayerId | 'DIM';
type EraView = 1 | 2 | 3;

interface ReviewMeta {
  id: string;
  name: string;
  tag: string;
  era: EraView;
  airborne?: boolean;
  notes: string;
}

const REVIEW_UNITS: readonly ReviewMeta[] = [
  // ── 时代 1（7 单位） ──
  { id: 'goblin-grunt', name: '哥布林小兵', tag: 'E1 · 20金', era: 1, notes: '<strong>战营炮灰：</strong>双人佝偻赤膊绿皮，木棒与缺口锈短刀。' },
  { id: 'goblin-spearthrower', name: '哥布林投矛手', tag: 'E1 · 45金', era: 1, notes: '<strong>穿林标枪手：</strong>轻兽皮坎肩 + 柳条标枪筒 + 过头细长骨石标枪。' },
  { id: 'poison-bat', name: '蝙蝠', tag: 'E1 · 35金 · 空', era: 1, airborne: true, notes: '<strong>空中三连击：</strong>三只对称双翼暗褐小蝠 + 地面三点飞影。' },
  { id: 'zombie', name: '僵尸', tag: 'E1 · 45金', era: 1, notes: '<strong>盾墙肉盾：</strong>双人驼背腐尸，锯齿撕裂殓布 + 腐朽裂木盾板。' },
  { id: 'serpent-man', name: '蛇人', tag: 'E1 · 72金', era: 1, notes: '<strong>8 甲淬毒前排：</strong>盘尾眼镜蛇战士，青铜鳞胸甲与龟甲盾 + 淬毒曲刃弯刀。' },
  { id: 'orc-shaman', name: '兽人萨满', tag: 'E1 · 95金', era: 1, notes: '<strong>原始治疗：</strong>兽皮披肩 + 骨牙项链 + 兽角颅骨原木图腾杖。' },
  { id: 'goblin-warcamp', name: '哥布林战营', tag: 'E1 · 160金 · 建筑', era: 1, notes: '<strong>召唤营寨：</strong>削尖木桩栅栏 + 拼接兽皮帐篷 + 锯齿阵营战旗与营火。' },

  // ── 时代 2（20 单位） ──
  { id: 'swordsman', name: '剑士', tag: 'E2 · 70金', era: 2, notes: '<strong>骑士团前排：</strong>双人链甲护鼻盔 + 鸢形盾 + 直刃铁剑。' },
  { id: 'elite-cavalry', name: '精英骑兵', tag: 'E2 · 125金', era: 2, notes: '<strong>精锐冲锋骑：</strong>金边半马披衣 + 铁马护额 + 短羽铁盔与旗枪。' },
  { id: 'ranger', name: '游侠', tag: 'E2 · 95金', era: 2, notes: '<strong>林地射手（已修复腰腿无缝衔接）：</strong>深林绿猎装下摆实心包覆腰胯 + 兜帽斗篷 + 反曲猎弓。' },
  { id: 'priest', name: '牧师', tag: 'E2 · 105金', era: 2, notes: '<strong>光系支援：</strong>素白鎏金圣职长袍 + 圣典 + 铜木日轮杖。' },
  { id: 'thief', name: '盗贼', tag: 'E2 · 85金', era: 2, notes: '<strong>隐匿窃掠：</strong>双人暗皮束腰紧身衣 + 蒙面巾 + 双短匕与钱袋。' },
  { id: 'wolf-rider', name: '兽人狼骑士', tag: 'E2 · 55金', era: 2, notes: '<strong>穿林轻骑：</strong>灰褐奔狼 + 铁斧兽人轻骑。' },
  { id: 'spider-rider', name: '蜘蛛骑士', tag: 'E2 · 78金', era: 2, notes: '<strong>跳跃奇兵：</strong>八足严格对称洞穴巨蛛 + 沙漏阵营斑纹 + 哥布林钩矛骑手。' },
  { id: 'centaur', name: '半人马', tag: 'E2 · 105金', era: 2, notes: '<strong>游骑弓骑：</strong>栗棕骏马下身无缝接古铜拉弓上身。' },
  { id: 'slime', name: '史莱姆', tag: 'E2 · 60金', era: 2, notes: '<strong>分裂肉盾：</strong>硕大晶莹胶质大穹体，含阵营晶核与半消化残骨。' },
  { id: 'goblin-trapper', name: '哥布林陷阱师', tag: 'E2 · 80金', era: 2, notes: '<strong>陷阱工兵：</strong>厚皮围裙护目镜 + 锯齿铁捕兽夹与木槌盘绳。' },
  { id: 'goblin-kayak', name: '哥布林皮划艇', tag: 'E2 · 60金 · 水', era: 2, notes: '<strong>轻快水军：</strong>缝皮独木舟自带水纹，操桨与船首标枪手。' },
  { id: 'dwarf-siegecart', name: '矮人攻城车', tag: 'E2 · 150金', era: 2, notes: '<strong>攻城大师：</strong>铁箍橡木斜顶冲车 + 对称木轮 + 重铁撞锤与矮人推车工兵。' },
  { id: 'orc-grunt', name: '兽人步兵', tag: 'E2 · 55金 · 召唤', era: 2, notes: '<strong>酋长战卒：</strong>双人铁钉皮护肩兽人 + 铁砍斧与铁钉木圆盾。' },
  { id: 'bard', name: '吟游诗人', tag: 'E2 · 115金', era: 2, notes: '<strong>双光环辅助：</strong>长白羽帽礼服 + 原木鲁特琴与金色音符。' },
  { id: 'witch', name: '女巫', tag: 'E2 · 115金', era: 2, notes: '<strong>暗系虚咒：</strong>宽檐弯尖帽深紫袍 + 枯木咒杖与紫晶瓶。' },
  { id: 'skeleton', name: '骷髅', tag: 'E2 · 45金 · 召唤', era: 2, notes: '<strong>亡灵轻兵：</strong>双具白骨骷髅，实心颈椎与清晰胸肋。' },
  { id: 'slimelet', name: '小史莱姆', tag: 'E2 · 20金 · 分裂', era: 2, notes: '<strong>分裂小体：</strong>两团小巧晶莹胶质果冻滴。' },
  { id: 'phantom', name: '幻象', tag: 'E2 · 40金 · 召唤', era: 2, notes: '<strong>幻术灵影：</strong>半透明青蓝灵雾剑士与晶刃。' },
  { id: 'earth-wall', name: '土墙', tag: 'E2 · 40金 · 建筑', era: 2, notes: '<strong>高甲掩体：</strong>三叠粗犷岩土壁垒 + 阵营布标。' },
  { id: 'orc-chieftain', name: '兽人酋长', tag: 'E2 · 300金 · 英雄', era: 2, notes: '<strong>时代 2 英雄：</strong>双角重铁肩铠 + 鎏金角盔 + 部落背旗 + 双刃大铁战斧与铁刺重盾。' },

  // ── 时代 3（32 单位） ──
  // 骑士团精锐（8）
  { id: 'royal-cavalry', name: '皇家骑兵', tag: 'E3 · 235金', era: 3, notes: '<strong>皇家重骑（攻38/甲8/冲锋）：</strong>垂地鎏金阵营锦缎马衣 + 亮钢马颈面甲 + 封闭高羽盔重骑与双尾王旗长骑枪。' },
  { id: 'cataphract', name: '超级重骑', tag: 'E3 · 205金', era: 3, notes: '<strong>甲 9 具装重骑：</strong>全身冷铁鳞甲包覆马身与马首 + 叠层肩甲具装圆顶盔 + 全铁长矛与方铁盾，重装坦克感十足。' },
  { id: 'mage', name: '法师', tag: 'E3 · 150金', era: 3, notes: '<strong>奥术主力（魔18）：</strong>金边星蓝高领奥术长袍 + 尖顶法帽 + 悬浮银蓝星环晶球法杖。' },
  { id: 'assassin', name: '刺客', tag: 'E3 · 135金', era: 3, notes: '<strong>高爆隐杀（攻26/隐身）：</strong>黑曜修身风衣 + 飞扬阵营长围巾 + 前后反握双曲寒光影刃。' },
  { id: 'berserker', name: '狂战士', tag: 'E3 · 120金', era: 3, notes: '<strong>狂暴双斧：</strong>双人北欧式赤膊战纹狂战，毛皮披肩 + 双手挥舞重阔斧。' },
  { id: 'paladin', name: '圣骑士', tag: 'E3 · 215金', era: 3, notes: '<strong>光系重步（甲7/双光环）：</strong>银白全覆板甲 + 鎏金十字战袍 + 淡金光环战盔 + 鎏金圣光大战锤与金边鸢形盾。' },
  { id: 'rune-guardian', name: '符文守卫', tag: 'E3 · 165金', era: 3, notes: '<strong>守城修缮（甲6/盾墙）：</strong>敦厚石铁铠甲 + 发光青蓝符文巨型塔盾与符文锻造石锤。' },
  { id: 'griffin-rider', name: '狮鹫骑士', tag: 'E3 · 190金 · 空', era: 3, airborne: true, notes: '<strong>骑士团空骑（移5/视6）：</strong>四足金狮白鹰狮鹫 + 严格 3/4 对称白金羽翼 + 轻板甲长枪骑士（清晰区别于时代 4 龙骑兵）。' },
  // 荒兽巨怪与空兽（6）
  { id: 'treant', name: '树人', tag: 'E3 · 175金', era: 3, notes: '<strong>林地古木守卫（血70/甲6）：</strong>体量与沙盘松林协调的倒三角苍劲古橡守卫 + 贴冠松叶与鹿角古枝 + 琥珀双目苔须。' },
  { id: 'ogre', name: '食人魔', tag: 'E3 · 190金', era: 3, notes: '<strong>吸血肉山（血72/攻27）：</strong>硕大鼓腹巨汉 + 阵营纹章铁护肚盘 + 肩扛巨型铁钉树干大木棒。' },
  { id: 'minotaur', name: '牛头人', tag: 'E3 · 155金', era: 3, notes: '<strong>冲锋群势巨怪：</strong>红褐倒三角肌肉牛头战神 + 对称大幅外展弯白角 + 金鼻环与双刃牛头大铁斧。' },
  { id: 'troll', name: '巨魔', tag: 'E3 · 170金', era: 3, notes: '<strong>再生石肤巨魔：</strong>驼背长臂青灰巨魔 + 肩背岩石硬壳 + 绑藤巨石战锤。' },
  { id: 'gargoyle', name: '石像鬼', tag: 'E3 · 150金 · 空', era: 3, airborne: true, notes: '<strong>高甲空兽（甲5/狂暴）：</strong>暗花岗岩双角魔像 + 左右对称展开双石质蝠翼 + 琥珀亮眼与地面飞影。' },
  { id: 'harpy', name: '鹰身女妖', tag: 'E3 · 120金 · 空', era: 3, airborne: true, notes: '<strong>魅影飞翼女妖（移6/射程2）：</strong>多层扇形飞羽对称双翼 + 飘逸乌紫长发与鎏金羽冠 + 修身束腰羽裙、三趾金爪与疾射风刃。' },
  // 秘法施法者与异兽（10）
  { id: 'druid', name: '德鲁伊', tag: 'E3 · 155金', era: 3, notes: '<strong>自然贤者（魔15/穿林）：</strong>苔绿叶纹长袍 + 对称优雅白鹿角 + 开花活木枝叶法杖。' },
  { id: 'necromancer', name: '死灵法师', tag: 'E3 · 175金', era: 3, notes: '<strong>亡灵召唤师（暗魔12）：</strong>深灰黑兜帽亡灵长袍 + 幽绿魂目 + 骷髅头骨魂火权杖。' },
  { id: 'witch-doctor', name: '巫医', tag: 'E3 · 185金', era: 3, notes: '<strong>部落秘法治疗：</strong>大型彩绘部落木面具与扇形五彩羽冠 + 右握药葫芦图腾杖 + 左扬骨羽摇铃。' },
  { id: 'cursed-knight', name: '诅咒骑士', tag: 'E3 · 195金', era: 3, notes: '<strong>诅咒光环死骑（冲锋）：</strong>暗铁亡灵战马与锯齿破损马衣 + 双角紫眸暗甲死骑 + 紫焰符文大剑。' },
  { id: 'curser', name: '诅咒师', tag: 'E3 · 145金', era: 3, notes: '<strong>暗系咒缚威吓：</strong>紫黑高领蒙面咒术士 + 发光咒术魔典 + 紫晶短咒杖。' },
  { id: 'illusionist', name: '幻术师', tag: 'E3 · 160金', era: 3, notes: '<strong>幻象召唤师：</strong>银质半面具双色宫廷礼袍 + 悬浮青蓝棱镜晶镜与环绕镜片。' },
  { id: 'ghost', name: '幽灵', tag: 'E3 · 130金', era: 3, notes: '<strong>穿行怨灵：</strong>半透明青白飘忽残破殓衣 + 空洞暗眼 + 胸口阵营魂火与幽爪。' },
  { id: 'hellhound', name: '地狱犬', tag: 'E3 · 155金', era: 3, notes: '<strong>高移撕咬魔犬（移5）：</strong>炭黑四足飞奔魔犬 + 背脊炽焰鬃毛与烈焰尾 + 阵营铁刺项圈。' },
  { id: 'elf-archer', name: '精灵弓手', tag: 'E3 · 175金', era: 3, notes: '<strong>超远射程 5 穿隙神射：</strong>银绿轻甲长金发尖耳精灵 + 阵营长披风 + 高大修长鎏金精灵长弓。' },
  { id: 'imp', name: '小恶魔', tag: 'E3 · 55金 · 空', era: 3, airborne: true, notes: '<strong>恶魔召唤小鬼：</strong>暗红双角桃心尾小恶魔 + 严格对称小蝠翼 + 三叉小铁叉。' },
  // 四大元素（4）
  { id: 'fire-elemental', name: '火元素', tag: 'E3 · 170金', era: 3, notes: '<strong>炽焰燃焰元素：</strong>旋涡烈焰巨人 + 炽白火心 + 黑曜岩护臂与阵营符文腰环。' },
  { id: 'water-elemental', name: '水元素', tag: 'E3 · 160金', era: 3, notes: '<strong>霜缚巨浪水灵：</strong>半透明碧蓝海浪精灵 + 拱起浪肩 + 阵营约束水环。' },
  { id: 'earth-elemental', name: '土元素', tag: 'E3 · 190金', era: 3, notes: '<strong>甲 9 筑墙岩巨像：</strong>花岗岩巨躯与巨拳 + 琥珀地脉矿晶核 + 阵营束腰石带。' },
  { id: 'air-elemental', name: '风元素', tag: 'E3 · 165金 · 空', era: 3, airborne: true, notes: '<strong>空中击退风灵：</strong>银白青旋涡气流精灵 + 对称双层环形疾风带与阵营风纹胸带。' },
  // 时代 3 英雄与大史莱姆（4）
  { id: 'dwarf-king', name: '矮人王', tag: 'E3 · 360金 · 英雄', era: 3, notes: '<strong>时代 3 英雄（甲8/护甲光环/盾墙）：</strong>黄金尖顶王冠盔 + 双金扣长白胡须 + 鎏金全钢重甲 + 符文王战锤与金边大盾。' },
  { id: 'slime-giant', name: '大史莱姆', tag: 'E3 · 130金 · 召唤', era: 3, notes: '<strong>高速巨型史莱姆（移5）：</strong>带动态跃动凝胶顶刺与菱形阵营大晶核，稳居普通史莱姆与牢大之间。' },
  { id: 'slime-boss', name: '史莱姆牢大', tag: 'E3 · 520金 · 英雄', era: 3, notes: '<strong>时代 3 史诗英雄（血222）：</strong>巨无霸满溢胶质魔王 + 头顶黄金大王冠 + 腹内半消化铁剑与璀璨多面阵营大王核！' },
  { id: 'night-necromancer', name: '暗夜死灵法师', tag: 'E3 · 320金 · 英雄', era: 3, notes: '<strong>时代 3 暗系英雄（元素护壁）：</strong>悬浮紫黑阵法 + 新月角黑曜王冠 + 宽幅王者披风 + 冥光死神巨镰与环绕魂火球。' },
];

const CHAR_TO_TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  f: 'forest',
  h: 'hill',
  P: 'plateau',
  '~': 'water',
  s: 'shallow',
};

let currentEra: EraView = 3;
let activeUnitId = 'griffin-rider';
let teamMode: TeamMode = 'A';
let studioZoom = 8.4;
let boardZoom = 1;
let flipFacing = false;
let panX = 0;
let panY = 0;
let selectedUnitId: string | null = 'e3-griffin-rider';

function cellCharEra1(x: number, y: number): string {
  if (y >= 9 && x >= 4 && x <= 7) return y === 9 ? 's' : '~';
  if (y >= 2 && y <= 5 && x >= 1 && x <= 3) return 'f';
  if (y >= 2 && y <= 6 && x >= 6 && x <= 9) return x >= 8 ? 'P' : 'h';
  return '.';
}

function cellCharEra2(x: number, y: number): string {
  if (y >= 11 && y <= 13 && x >= 4 && x <= 11) return y === 11 ? 's' : '~';
  if (y >= 1 && y <= 5 && x >= 1 && x <= 4) return 'f';
  if (y >= 2 && y <= 8 && x >= 9 && x <= 14) return x >= 12 ? 'P' : 'h';
  return '.';
}

function cellCharEra3(x: number, y: number): string {
  if (y >= 14 && y <= 15 && x >= 5 && x <= 12) return y === 14 ? 's' : '~';
  if (y >= 1 && y <= 5 && x >= 1 && x <= 4) return 'f';
  if (y >= 2 && y <= 11 && x >= 11 && x <= 16) return x >= 14 ? 'P' : 'h';
  return '.';
}

function buildBoardState(): GameState {
  const mapW = currentEra === 3 ? 18 : currentEra === 2 ? 16 : 12;
  const mapH = mapW;
  const cellFn = currentEra === 3 ? cellCharEra3 : currentEra === 2 ? cellCharEra2 : cellCharEra1;

  const map: FixedMap = {
    id: `prototype-fantasy-era${currentEra}-review`,
    name: `奇想时代 ${currentEra} 实机总览`,
    w: mapW,
    h: mapH,
    rows: Array.from({ length: mapH }, (_, y) =>
      Array.from({ length: mapW }, (_, x) => cellFn(x, y)).join('')),
    citiesA: [currentEra === 3 ? { x: 1, y: 15 } : currentEra === 2 ? { x: 1, y: 13 } : { x: 1, y: 9 }],
    citiesB: [currentEra === 3 ? { x: 15, y: 15 } : currentEra === 2 ? { x: 13, y: 13 } : { x: 9, y: 9 }],
  };

  const match = createMatch(
    {
      ...DEFAULT_CONFIG,
      fixedMap: map,
      size: mapW,
      startEra: currentEra,
      expansionIds: ['height-terrain', 'fantasy'],
    },
    20261202,
    {},
  );
  match.fog = false;

  for (let y = 0; y < match.h; y++) {
    for (let x = 0; x < match.w; x++) {
      const tile = match.tiles[y * match.w + x];
      if (tile) tile.terrain = CHAR_TO_TERRAIN[cellFn(x, y)] ?? 'plain';
    }
  }
  match.cities.forEach((city) => {
    city.era = currentEra;
  });

  const primaryOwner: PlayerId = teamMode === 'DIM' ? 'A' : teamMode;
  const secondaryOwner: PlayerId = primaryOwner === 'A' ? 'B' : 'A';
  const dimFlag = teamMode === 'DIM';

  const placements: ReadonlyArray<{ id: string; type: string; x: number; y: number; side: 'primary' | 'secondary' }> =
    currentEra === 3
      ? [
          // 排 1（骑士团精锐 8）
          { id: 'e3-royal-cavalry', type: 'royal-cavalry', x: 2, y: 2, side: 'primary' },
          { id: 'e3-cataphract', type: 'cataphract', x: 4, y: 2, side: 'primary' },
          { id: 'e3-paladin', type: 'paladin', x: 6, y: 2, side: 'primary' },
          { id: 'e3-rune-guardian', type: 'rune-guardian', x: 8, y: 2, side: 'primary' },
          { id: 'e3-mage', type: 'mage', x: 10, y: 2, side: 'primary' },
          { id: 'e3-assassin', type: 'assassin', x: 12, y: 2, side: 'primary' },
          { id: 'e3-berserker', type: 'berserker', x: 14, y: 2, side: 'primary' },
          { id: 'e3-griffin-rider', type: 'griffin-rider', x: 16, y: 2, side: 'primary' },
          // 排 2（荒兽巨怪与空兽 6 + 精灵弓手 + 矮人王英雄）
          { id: 'e3-treant', type: 'treant', x: 2, y: 5, side: 'primary' },
          { id: 'e3-ogre', type: 'ogre', x: 4, y: 5, side: 'secondary' },
          { id: 'e3-minotaur', type: 'minotaur', x: 6, y: 5, side: 'secondary' },
          { id: 'e3-troll', type: 'troll', x: 8, y: 5, side: 'secondary' },
          { id: 'e3-gargoyle', type: 'gargoyle', x: 10, y: 5, side: 'secondary' },
          { id: 'e3-harpy', type: 'harpy', x: 12, y: 5, side: 'secondary' },
          { id: 'e3-elf-archer', type: 'elf-archer', x: 14, y: 5, side: 'primary' },
          { id: 'e3-dwarf-king', type: 'dwarf-king', x: 16, y: 5, side: 'primary' },
          // 排 3（秘法施法者与暗影异兽 8）
          { id: 'e3-druid', type: 'druid', x: 2, y: 8, side: 'primary' },
          { id: 'e3-witch-doctor', type: 'witch-doctor', x: 4, y: 8, side: 'primary' },
          { id: 'e3-illusionist', type: 'illusionist', x: 6, y: 8, side: 'primary' },
          { id: 'e3-necromancer', type: 'necromancer', x: 8, y: 8, side: 'secondary' },
          { id: 'e3-curser', type: 'curser', x: 10, y: 8, side: 'secondary' },
          { id: 'e3-cursed-knight', type: 'cursed-knight', x: 12, y: 8, side: 'secondary' },
          { id: 'e3-ghost', type: 'ghost', x: 14, y: 8, side: 'secondary' },
          { id: 'e3-hellhound', type: 'hellhound', x: 16, y: 8, side: 'secondary' },
          // 排 4（四大元素 + 小恶魔 + 大史莱姆 + 史莱姆牢大 + 暗夜死灵法师）
          { id: 'e3-fire-elemental', type: 'fire-elemental', x: 2, y: 11, side: 'primary' },
          { id: 'e3-water-elemental', type: 'water-elemental', x: 4, y: 11, side: 'primary' },
          { id: 'e3-earth-elemental', type: 'earth-elemental', x: 6, y: 11, side: 'primary' },
          { id: 'e3-air-elemental', type: 'air-elemental', x: 8, y: 11, side: 'primary' },
          { id: 'e3-imp', type: 'imp', x: 10, y: 11, side: 'secondary' },
          { id: 'e3-slime-giant', type: 'slime-giant', x: 12, y: 11, side: 'secondary' },
          { id: 'e3-slime-boss', type: 'slime-boss', x: 14, y: 11, side: 'primary' },
          { id: 'e3-night-necromancer', type: 'night-necromancer', x: 16, y: 11, side: 'secondary' },
        ]
      : currentEra === 2
        ? [
            { id: 'e2-swordsman', type: 'swordsman', x: 2, y: 2, side: 'primary' },
            { id: 'e2-elite-cavalry', type: 'elite-cavalry', x: 5, y: 2, side: 'primary' },
            { id: 'e2-ranger', type: 'ranger', x: 3, y: 4, side: 'primary' },
            { id: 'e2-priest', type: 'priest', x: 7, y: 2, side: 'primary' },
            { id: 'e2-thief', type: 'thief', x: 6, y: 4, side: 'primary' },
            { id: 'e2-orc-chieftain', type: 'orc-chieftain', x: 8, y: 5, side: 'primary' },
            { id: 'e2-orc-grunt', type: 'orc-grunt', x: 6, y: 6, side: 'primary' },
            { id: 'e2-wolf-rider', type: 'wolf-rider', x: 10, y: 2, side: 'secondary' },
            { id: 'e2-spider-rider', type: 'spider-rider', x: 13, y: 2, side: 'secondary' },
            { id: 'e2-centaur', type: 'centaur', x: 10, y: 4, side: 'secondary' },
            { id: 'e2-goblin-trapper', type: 'goblin-trapper', x: 13, y: 4, side: 'secondary' },
            { id: 'e2-dwarf-siegecart', type: 'dwarf-siegecart', x: 12, y: 6, side: 'primary' },
            { id: 'e2-bard', type: 'bard', x: 2, y: 7, side: 'primary' },
            { id: 'e2-witch', type: 'witch', x: 4, y: 8, side: 'secondary' },
            { id: 'e2-skeleton', type: 'skeleton', x: 7, y: 8, side: 'secondary' },
            { id: 'e2-slime', type: 'slime', x: 10, y: 7, side: 'secondary' },
            { id: 'e2-slimelet', type: 'slimelet', x: 12, y: 8, side: 'secondary' },
            { id: 'e2-phantom', type: 'phantom', x: 14, y: 7, side: 'secondary' },
            { id: 'e2-earth-wall', type: 'earth-wall', x: 9, y: 9, side: 'primary' },
            { id: 'e2-goblin-kayak', type: 'goblin-kayak', x: 6, y: 12, side: 'primary' },
            { id: 'e2-goblin-kayak-b', type: 'goblin-kayak', x: 9, y: 12, side: 'secondary' },
            { id: 'ref-knight', type: 'knight', x: 3, y: 10, side: 'primary' },
          ]
        : [
            { id: 'e1-goblin-warcamp', type: 'goblin-warcamp', x: 2, y: 2, side: 'primary' },
            { id: 'e1-goblin-grunt', type: 'goblin-grunt', x: 4, y: 2, side: 'primary' },
            { id: 'e1-goblin-spearthrower', type: 'goblin-spearthrower', x: 2, y: 4, side: 'primary' },
            { id: 'e1-serpent-man', type: 'serpent-man', x: 5, y: 4, side: 'primary' },
            { id: 'e1-orc-shaman', type: 'orc-shaman', x: 4, y: 6, side: 'primary' },
            { id: 'e1-poison-bat', type: 'poison-bat', x: 7, y: 3, side: 'secondary' },
            { id: 'e1-zombie', type: 'zombie', x: 8, y: 5, side: 'secondary' },
            { id: 'e1-serpent-man-b', type: 'serpent-man', x: 9, y: 3, side: 'secondary' },
            { id: 'e1-orc-shaman-b', type: 'orc-shaman', x: 9, y: 6, side: 'secondary' },
            { id: 'ref-militia', type: 'militia', x: 4, y: 8, side: 'primary' },
            { id: 'ref-archer', type: 'archer', x: 7, y: 8, side: 'secondary' },
          ];

  const units: Unit[] = placements
    .filter((p) => Boolean(match.unitTypes[p.type]))
    .map((p) => {
      const def = match.unitTypes[p.type]!;
      const owner = p.side === 'primary' ? primaryOwner : secondaryOwner;
      return {
        id: p.id,
        owner,
        type: p.type,
        x: p.x,
        y: p.y,
        hp: def.maxHp,
        kills: 0,
        moved: p.side === 'primary' && dimFlag,
        acted: p.side === 'primary' && dimFlag,
      };
    });
  match.units = units;
  return match;
}

const pageTitleEl = document.querySelector<HTMLElement>('#page-title')!;
const pageSubEl = document.querySelector<HTMLElement>('#page-sub')!;
const boardTitleEl = document.querySelector<HTMLElement>('#board-title')!;
const unitStripEl = document.querySelector<HTMLElement>('#unit-strip')!;
const studioTitleEl = document.querySelector<HTMLElement>('#studio-title')!;
const studioSubEl = document.querySelector<HTMLElement>('#studio-sub')!;
const studioNotesEl = document.querySelector<HTMLElement>('#studio-notes')!;
const studioCanvas = document.querySelector<HTMLCanvasElement>('#studio-canvas')!;
const boardViewport = document.querySelector<HTMLElement>('#board-viewport')!;
const boardCanvas = document.querySelector<HTMLCanvasElement>('#review-board')!;
const stageEl = document.querySelector<HTMLElement>('#stage')!;
const flipBtn = document.querySelector<HTMLButtonElement>('#flip-facing')!;

const angled = createAngledBoard(boardCanvas, new URL('../../', document.baseURI).href);
let currentState: GameState = buildBoardState();

function rebuildUnitStrip(): void {
  const list = REVIEW_UNITS.filter((u) => u.era === currentEra);
  if (!list.some((u) => u.id === activeUnitId)) {
    activeUnitId = list[0]!.id;
  }
  unitStripEl.innerHTML = list
    .map(
      (u) =>
        `<button class="unit-chip" data-unit="${u.id}" aria-pressed="${u.id === activeUnitId}">${u.name}<small>${u.tag}</small></button>`,
    )
    .join('');
  unitStripEl.querySelectorAll<HTMLButtonElement>('[data-unit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeUnitId = btn.dataset.unit || list[0]!.id;
      const matchOnBoard = currentState.units.find((u) => u.type === activeUnitId);
      selectedUnitId = matchOnBoard?.id ?? null;
      renderAll();
    });
  });

  if (currentEra === 3) {
    pageTitleEl.textContent = '奇想美术精审 · 时代 3 全 32 单位';
    pageSubEl.textContent = '骑士团精锐 / 荒兽巨怪 / 秘法四大元素 / 矮人王 · 史莱姆牢大 · 暗夜死灵法师';
    boardTitleEl.textContent = '真实 3D 斜俯视沙盘总览（奇想时代 3 全 32 单位同屏检阅）';
  } else if (currentEra === 2) {
    pageTitleEl.textContent = '奇想美术精审 · 时代 2 全 20 单位';
    pageSubEl.textContent = '铁器链甲 / 荒兽骑兵 / 秘法召唤 / 兽人酋长英雄（已修复游侠/盗贼腰腿无缝衔接）';
    boardTitleEl.textContent = '真实 3D 斜俯视沙盘总览（奇想时代 2 全 20 单位 + 原版骑士对照）';
  } else {
    pageTitleEl.textContent = '奇想美术精审 · 时代 1 全 7 单位';
    pageSubEl.textContent = '青铜原始克制阶 · 为时代 2~6 高级兵种预留清晰升级空间';
    boardTitleEl.textContent = '真实 3D 斜俯视沙盘总览（奇想时代 1 全 7 单位 + 原版民兵/弓手对照）';
  }
}

function drawStudio(): void {
  const meta = REVIEW_UNITS.find((u) => u.id === activeUnitId) ?? REVIEW_UNITS[0]!;
  studioTitleEl.textContent = `高清单兵精审 · ${meta.name}（${meta.id}）`;
  studioSubEl.textContent = `${meta.tag} · 4.8头身写实微缩 · 西北受光`;
  studioNotesEl.innerHTML = meta.notes;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cssW = Math.max(320, Math.round(studioCanvas.clientWidth || 560));
  const cssH = Math.max(320, Math.round(studioCanvas.clientHeight || 540));
  if (studioCanvas.width !== cssW * dpr || studioCanvas.height !== cssH * dpr) {
    studioCanvas.width = cssW * dpr;
    studioCanvas.height = cssH * dpr;
  }
  const ctx = studioCanvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const cx = cssW * 0.5;
  const airborne = Boolean(meta.airborne);
  const largeIds = new Set(['orc-chieftain', 'dwarf-siegecart', 'slime-boss', 'night-necromancer', 'griffin-rider', 'royal-cavalry', 'cataphract']);
  const zoomEff = largeIds.has(meta.id) ? studioZoom * 0.86 : studioZoom;
  const cy = airborne
    ? (studioZoom >= 10 ? cssH * 0.70 : cssH * 0.58)
    : (studioZoom >= 10 ? cssH * 0.82 : cssH * 0.74);

  const discY = airborne ? cy + 10.2 * zoomEff * 0.92 : cy + 6;
  ctx.beginPath();
  ctx.ellipse(cx, discY, Math.min(cssW * 0.34, 170), 28, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(54, 48, 38, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(138, 108, 72, 0.28)';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const spec = FANTASY_UNIT_SPECS[meta.id];
  if (!spec) return;
  const owner: PlayerId = teamMode === 'DIM' ? 'A' : teamMode;
  const dim = teamMode === 'DIM';
  const pal = getAngledUnitTeamPalette(owner, dim);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(zoomEff, zoomEff);
  spec.paint(ctx, pal, {
    typeId: meta.id,
    owner,
    hp: 40,
    maxHp: 40,
    selected: false,
    target: false,
    dim,
    isMine: true,
    spent: dim,
    moved: dim,
    airborne,
    scale: zoomEff,
    x: cx,
    y: cy,
    facing: flipFacing ? -1 : 1,
  });
  ctx.restore();
}

function applyStageTransform(): void {
  if (boardZoom <= 1) {
    panX = 0;
    panY = 0;
  } else {
    const maxPanX = boardViewport.clientWidth * (boardZoom - 1) * 0.52;
    const maxPanY = boardViewport.clientHeight * (boardZoom - 1) * 0.52;
    panX = Math.max(-maxPanX, Math.min(maxPanX, panX));
    panY = Math.max(-maxPanY, Math.min(maxPanY, panY));
  }
  stageEl.style.transform = `translate(${panX.toFixed(1)}px, ${panY.toFixed(1)}px) scale(${boardZoom})`;
}

function drawBoard(): void {
  currentState = buildBoardState();
  const view = playerView(currentState, 'A', true);
  const me: PlayerId = teamMode === 'DIM' ? 'A' : teamMode;
  angled?.draw(view, {
    selectedId: selectedUnitId,
    selectedCityId: null,
    reach: [],
    targets: [],
    siegeTargets: [],
    placeable: [],
    threat: [],
    me,
  });
  applyStageTransform();
}

function syncButtons(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-era]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.era) === currentEra));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-unit]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.unit === activeUnitId));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-team]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.team === teamMode));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-studio]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.studio) === studioZoom));
  });
  document.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.zoom) === boardZoom));
  });
  flipBtn.setAttribute('aria-pressed', String(flipFacing));
}

function renderAll(): void {
  syncButtons();
  drawStudio();
  drawBoard();
}

document.querySelectorAll<HTMLButtonElement>('[data-era]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const num = Number(btn.dataset.era);
    const nextEra = (num === 1 ? 1 : num === 2 ? 2 : 3) as EraView;
    if (nextEra === currentEra) return;
    currentEra = nextEra;
    activeUnitId = currentEra === 3 ? 'griffin-rider' : currentEra === 2 ? 'ranger' : 'serpent-man';
    selectedUnitId = currentEra === 3 ? 'e3-griffin-rider' : currentEra === 2 ? 'e2-ranger' : 'e1-serpent-man';
    rebuildUnitStrip();
    renderAll();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-team]').forEach((btn) => {
  btn.addEventListener('click', () => {
    teamMode = (btn.dataset.team as TeamMode) || 'A';
    renderAll();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-studio]').forEach((btn) => {
  btn.addEventListener('click', () => {
    studioZoom = Number(btn.dataset.studio) || 8.4;
    renderAll();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-zoom]').forEach((btn) => {
  btn.addEventListener('click', () => {
    boardZoom = Number(btn.dataset.zoom) || 1;
    syncButtons();
    applyStageTransform();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!angled) return;
    const action = btn.dataset.cam;
    if (action === 'reset') {
      angled.resetCamera();
      panX = 0;
      panY = 0;
      applyStageTransform();
    } else {
      const cur = angled.getCamera();
      const delta = action === 'left' ? -Math.PI / 4 : Math.PI / 4;
      angled.setCamera({ yaw: cur.yaw + delta });
    }
  });
});

flipBtn.addEventListener('click', () => {
  flipFacing = !flipFacing;
  renderAll();
});

let dragMode: null | {
  kind: 'orbit' | 'pan';
  id: number;
  x: number;
  y: number;
  yaw: number;
  tilt: number;
  panX: number;
  panY: number;
  moved: boolean;
} = null;
let orbitRaf = 0;
let pendingCam: { yaw: number; tilt: number } | null = null;

boardViewport.addEventListener('contextmenu', (e) => e.preventDefault());
boardViewport.addEventListener('mousedown', (e) => {
  if (e.button === 1) e.preventDefault();
});

boardViewport.addEventListener('pointerdown', (e) => {
  if (!angled) return;
  const shouldOrbit = e.button === 1 || e.button === 2 || (e.button === 0 && boardZoom <= 1);
  if (shouldOrbit) {
    e.preventDefault();
    const cur = angled.getCamera();
    dragMode = {
      kind: 'orbit',
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: cur.yaw,
      tilt: cur.tilt,
      panX,
      panY,
      moved: false,
    };
    boardViewport.setPointerCapture?.(e.pointerId);
    boardViewport.classList.add('is-dragging');
  } else if (e.button === 0 && boardZoom > 1) {
    dragMode = {
      kind: 'pan',
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: 0,
      tilt: 0,
      panX,
      panY,
      moved: false,
    };
    boardViewport.setPointerCapture?.(e.pointerId);
    boardViewport.classList.add('is-dragging');
  }
});

boardViewport.addEventListener('pointermove', (e) => {
  if (!dragMode || e.pointerId !== dragMode.id || !angled) return;
  const dx = e.clientX - dragMode.x;
  const dy = e.clientY - dragMode.y;
  if (!dragMode.moved && Math.abs(dx) + Math.abs(dy) >= 4) dragMode.moved = true;
  if (dragMode.kind === 'orbit') {
    pendingCam = { yaw: dragMode.yaw - dx * 0.0056, tilt: dragMode.tilt + dy * 0.0028 };
    if (!orbitRaf) {
      orbitRaf = requestAnimationFrame(() => {
        orbitRaf = 0;
        if (pendingCam) {
          angled.setCamera(pendingCam);
          pendingCam = null;
        }
      });
    }
  } else {
    panX = dragMode.panX + dx;
    panY = dragMode.panY + dy;
    applyStageTransform();
  }
});

const endDrag = (e: PointerEvent): void => {
  if (!dragMode || e.pointerId !== dragMode.id) return;
  const wasMoved = dragMode.moved;
  dragMode = null;
  boardViewport.classList.remove('is-dragging');
  if (boardViewport.hasPointerCapture?.(e.pointerId)) boardViewport.releasePointerCapture(e.pointerId);
  if (!wasMoved && e.button === 0 && angled) {
    const cell = angled.pick(e.clientX, e.clientY);
    const hit = cell ? currentState.units.find((u) => u.x === cell.x && u.y === cell.y) : undefined;
    if (hit) {
      selectedUnitId = hit.id;
      const meta = REVIEW_UNITS.find((u) => u.id === hit.type);
      if (meta && meta.era === currentEra) {
        activeUnitId = hit.type;
      }
      renderAll();
    } else {
      selectedUnitId = null;
      drawBoard();
    }
  }
};
boardViewport.addEventListener('pointerup', endDrag);
boardViewport.addEventListener('pointercancel', endDrag);

rebuildUnitStrip();
window.addEventListener('resize', renderAll);
renderAll();
