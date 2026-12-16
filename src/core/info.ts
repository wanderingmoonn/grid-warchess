/**
 * 单位与地形的"说明书"。
 *
 * 规则都写在数据里，但玩家看不出"农民站哪赚钱""丘陵到底加多少防"。
 * 这里把这些隐含规则翻成人话，点一下就弹出来。
 */

// 能力表是"核心 + 各扩展贡献"合并出来的，所以从这里查，而不是某个文件里的一张表。
import { campaignEconomyGold } from './campaign-mines.ts';
import { CONFIG, UNIT_TYPES, buildCostOf, buildPowerOf, eraDef } from './config.ts';
import { abilityById, abilityNames } from './ability-registry.ts';
import { activeExpansions, unitSourceOf } from './expansions.ts';
import { adjacentRequirementText, heightOfTerrain, nearSpecText, splashRadiusOf, splashRatioOf } from './rules.ts';
import { buildListOf } from './build-list.ts';
import { canUseType } from './draft.ts';
import { deckCarryOf, describeAllow, holdOf } from './carry.ts';
import { isProducer, produceEveryTurns, produceOf } from './produce.ts';
import { resourceShort } from './resources.ts';
import { ELEMENT_NAME } from './types.ts';
import { TERRAIN_DEFS, type TerrainDef } from './terrain-defs.ts';
import type { Element, GameState, PlayerId, Terrain, Unit, UnitTypeDef } from './types.ts';
import { cycleOfDef, elementOfDef, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from './magic-fields.ts';

export interface TerrainInfo {
  name: string;
  /** 进入消耗 */
  cost: string;
  /** 防御加成 */
  defense: string;
  /** 一句话说明它为什么重要 */
  note: string;
}

/**
 * 地形说明（悬停 / 规则书用）。
 *
 * 2026-12-03：名字和"一句话说明"来自 `core/terrain-defs.ts`（每种地形一条记录），
 * 这里只负责把数字翻成人话——消耗和防御的措辞要看具体数值，
 * 而且水域那条还要带上"河边经济"的额外说明，纯数据表里放不下。
 */
export const TERRAIN_INFO: Record<Terrain, TerrainInfo> = (() => {
  const out = {} as Record<Terrain, TerrainInfo>;
  for (const d of Object.values(TERRAIN_DEFS)) out[d.id] = terrainInfoOf(d);
  return out;
})();

function costText(d: { cost: number }): string {
  return d.cost >= 99 ? '不可通行' : `${d.cost} 移动力`;
}

function defenseText(d: { def: number }): string {
  if (d.def === 0) return '无加成';
  return `护甲 ${d.def > 0 ? '+' : ''}${d.def}`;
}

/**
 * "这格站不上去"的地形，防御栏写破折号而不是"无加成"。
 *
 * 判据是消耗 99（不可通行）——防御加成对它们是**没有意义**的，
 * 而"无加成"会让人以为"站在上面不加防御"，两者不是一回事。
 */
function defenseOrDash(d: TerrainDef): string {
  return d.cost >= 99 ? '—' : defenseText(d);
}

function terrainInfoOf(d: TerrainDef): TerrainInfo {
  /*
   * 少数几种的措辞要看具体规则，不是"消耗 + 防御"两句话能说完的。
   * 这些特例都留在这里，数据表（`terrain-defs.ts`）只放"这种地形是什么"。
   */
  switch (d.id) {
    case 'deep':
      return { name: d.name, cost: '船 1 移动力 / 陆军不可通行', defense: '无加成', note: d.note };
    case 'mountain':
    case 'void':
      return { name: d.name, cost: '不可通行', defense: '—', note: d.note };
    case 'water':
      return {
        name: d.name,
        cost: '不可通行',
        defense: '无加成',
        note: `相邻的经济单位或经济建筑会额外产出 ${CONFIG.riverTradeBonus} 金。`,
      };
    case 'marsh':
      return {
        name: d.name,
        cost: '2 移动力（走出去 +1）',
        defense: '无加成',
        note: d.note,
      };
    case 'shallow':
      return { name: d.name, cost: '2 移动力（陆军可涉水）', defense: defenseText(d), note: d.note };
    case 'plateau':
      return { name: d.name, cost: '2 移动力（爬坡另计）', defense: defenseText(d), note: d.note };
    default:
      /*
       * 空间站内部的地面（`surface: false`，甲板和破损舱段）：
       * 没遮没挡，措辞用"无掩护"而不是"无加成"——它们连"地面"都不是，
       * 说"无加成"会让人以为像平原那样只是没掩护。
       *
       * 用 `surface` 判、而不是点名 `deck`/`wreck`：2026-12-03 步 7 之后
       * 核心不认识那两种地形的名字（定义在太空包里）。
       */
      return {
        name: d.name,
        cost: costText(d),
        defense: d.surface ? defenseOrDash(d) : '无掩护',
        note: d.note,
      };
  }
}

/**
 * 一个单位的特殊之处，翻成人话。
 * 返回空数组表示它就是个普通单位。
 */
/**
 * 一行数值：**界面所有地方共用这一份**（2026-11-09）。
 *
 * 以前这条是各写各的：产兵按钮写「攻·甲·血·移·射」，选卡卡片写「攻·甲·血·移·射·视」，
 * 建造清单写「攻·甲·血」，上帝模式的悬停又只有「攻·甲」——同一个兵，四处看到四种
 * 数字，而且**只有选卡那里有视野**。玩家问"这兵能看多远"时，答案取决于是从哪个
 * 面板点进去的，这不叫信息量，叫不一致。
 *
 * 现在统一走这里：攻 / 甲 / 血（人人都有）→ 移（能动才写）→ 射 / 视野 →
 * 溅射 / 连击 / 魔攻（有才写）。
 *
 * 用 `unitStatBits` 而不是直接拼字符串的场合：调用方已经有血条或耐久数字，
 * 不想重复写「血 24」时，按前缀筛掉那一段即可。
 */
export function unitStatBits(def: UnitTypeDef): string[] {
  const bits = [`攻 ${def.atk}`, `甲 ${def.armor}`, `血 ${def.maxHp}`];
  // 移 0 的东西（建筑、城墙、桥）写「移 0」只会占地方
  if (def.move > 0) bits.push(`移 ${def.move}`);
  // `?? 0` 是兜底：扩展包里手写的兵种定义偶尔漏字段，界面上不该出现「视野 undefined」
  bits.push(`射 ${def.range}`, `视野 ${def.vision ?? 0}`);
  if (def.splash) bits.push(`溅射 ${def.splash}`);
  if (def.burst && def.burst > 1) bits.push(`连击 ${def.burst}`);
  const mAtk0 = magicAtkOfDef(def);
  if (mAtk0) bits.push(`魔攻 ${mAtk0}`);
  return bits;
}

/** 上面那串的成品行：`攻 10 · 甲 4 · 血 32 · 射 4 · 视野 6` */
export function unitStatLine(def: UnitTypeDef): string {
  return unitStatBits(def).join(' · ');
}

export function describeUnit(
  s: GameState,
  def: UnitTypeDef,
  owner?: PlayerId,
  unit?: Unit,
): string[] {
  const lines: string[] = [];
  // allow.types 里存的是兵种 id，写给人看得翻成名字（本局兵种表优先，原版表兜底）
  const nameOf = (id: string): string => s.unitTypes[id]?.name ?? UNIT_TYPES[id]?.name ?? id;

  /*
   * ── 「特殊能力」总览 + 每条说明 ────────────────────────────────
   *
   * 2026-12-01 一度删掉过，**又加回来了**（作者原话："最方便的观看地方还是这里，
   * 不然还要去看规则书，来回翻找不好"）。
   *
   * 删的理由是"上方技能按钮已经写过了"。但实际上：
   *   · 按钮只管**可点的技能**，被动能力（加速衰老、断传承、痴愚）根本没按钮；
   *   · 按钮的说明在 `title` 里，要**悬停**才看得到，手机上等于没有；
   *   · 玩家想知道"这东西还有什么本事"，最顺的地方就是这一屏文字。
   *
   * 挤占该看信息的问题改在别处解决了：**扩展补的行排在最前面**
   * （见 `ui/panel.ts` 的 `notesBlock`），所以暗影领域、暗蚀那些不会被压下去。
   */
  const names = abilityNames(def);
  if (names.length > 0) {
    lines.push(`特殊能力：${names.join('、')}`);
    for (const id of def.abilities ?? []) {
      const a = abilityById(id);
      if (a) lines.push(`　${a.name} — ${a.summary}`);
    }
  }

  for (const expansion of activeExpansions(s)) {
    const description = expansion.unitDescription?.(s, owner);
    if (description) lines.push(description);
  }

  if (def.domain === 'water') {
    lines.push('只在水上行动：上不了岸，只能在临水的城市下水。能打岸上的目标，也会被岸上打。');
  }
  // ── 移动层与飞行（原版机制，不是某个兵种包的特权） ────────────────────
  if (def.layer === 'underwater') {
    lines.push('水下层：可从舰船下方穿行或停留，与水面、空中单位互不占格。');
  }
  if (def.layer === 'air' || def.flight === true) {
    lines.push(
      '飞行：能掠过水面（也能停在水上），森林和丘陵按 1 步算，和地面单位互不占格；地上打天上距离 +1。河防对它不成立。');
  }
  // ── 奇想兵种包的机制 ──────────────────────────────────────────────────
  const mAtk = magicAtkOfDef(def);
  const mRes = magicResOfDef(def);
  const el = elementOfDef(def);
  if (mAtk) {
    lines.push(
      `魔法攻击 ${mAtk}：这是**第二段伤害**，不吃护甲、不吃地形、也不吃破甲，只被目标的魔法抗性平减。打重甲特别划算。`,
    );
  }
  if (mRes) lines.push(`魔法抗性 ${mRes}：直接减掉对方魔法段，对物理伤害无效。`);
  if (el) {
    lines.push(
      `攻击属性：${ELEMENT_NAME[el]}。属性本身不加伤害，但怕它的兵会多吃——看下面的弱点表。`,
    );
  }
  const weakEntries = Object.entries(weakOfDef(def)) as Array<[Element, number]>;
  if (weakEntries.length > 0) {
    lines.push(
      `弱点：${weakEntries.map(([k, v]) => `${ELEMENT_NAME[k]}属性伤害 ×${v}`).join('、')}`,
    );
  }
  /*
   * 抗性是**倍率**（0.7 = 打七折），不是"少挨几点"。
   * 2026-12-05 修：原来这里印的是 `−${v}`，玩家看到"抗水 −0.7"，
   * 读起来像"少挨 0.7 点"——和实际差了十万八千里。
   * 改成 `×${v}`，和弱点那一行的写法对齐。
   */
  const resistEntries = Object.entries(resistOfDef(def)) as Array<[Element, number]>;
  if (resistEntries.length > 0) {
    lines.push(
      `抗性：${resistEntries.map(([k, v]) => `${ELEMENT_NAME[k]}属性伤害 ×${v}`).join('、')}`,
    );
  }
  if (def.ammo) lines.push(`弹药 ${def.ammo} 发：打完魔法段归零、射程掉到 1，只能贴身砍。`);
  if (def.summon) {
    const what = def.summon.random
      ? '随机一种元素'
      : (def.summon.type ? '随从' : '随从');
    lines.push(
      `召唤：每 ${def.summon.every} 个自己的回合，在相邻空格召来一个${what}，场上最多 ${def.summon.max} 个。`,
    );
  }
  if (cycleOfDef(def).length > 0) {
    lines.push(
      `可切属性：${cycleOfDef(def).map((e) => ELEMENT_NAME[e]).join(' → ')}。切换后攻击按当前属性附带效果（火=点燃、水=霜缚、自然=自身回血 10%、暗=魔法段 ×1.5）。`,
    );
  }

  /*
   * ── 这里**不再复述技能的名字和说明**（2026-12-01 作者反馈）──────────
   *
   * 作者原话："两个技能也没用，因为上方就是这2个技能的按钮和说明，
   * 这里又说了一次。"
   *
   * 面板上那块技能按钮本来就带着名字、可用状态和悬浮说明——同一个信息
   * 在上面已经有一份，这里再铺一遍只会把说明区拉长。
   *
   * 冷却/充能这些**按钮上不一定看得全**的信息，由按钮自己的 `title` 负责
   * （见 `ui/panel.ts` 的 `skillTitle`）。要查完整说明去规则书。
   */
  if (def.hero) {
    lines.push(
      `英雄：同方场上只能有一个。第一次招募要额外付 ${def.unlockCost ?? 0} 金解锁，解锁后永久开放。`,
    );
  }
  if (def.summonedOnly) lines.push('只能被召唤出来，不能从产线生产。');
  if (def.decays) lines.push(`每回合自损 ${def.decays} 点生命，撑不了几回合。`);
  // 传了具体单位就按它现在的数值说（境界、custom.splashRatio 都会改这两项），
  // 只给兵种定义时退化成兵种表里的基数。修士的溅射完全由扩展给，
  // 兵种表里没有 splash，所以判断条件要看"算出来的半径"，不能只看 def.splash。
  /*
   * 溅射：**必须按"现在这一发"的半径和比例写**，不能照兵种表写死。
   *
   * 两样都会被改：
   *   · 半径 —— 扩展按境界给（修士），兵种表里根本没有 `splash`；
   *   · 比例 —— 单位自己的 `custom.splashRatio`（`splashRatioOf`）。
   *
   * 侧栏要是照兵种表印，玩家看到的就是一句谎话，所以 `smoke-dom.ts` 有一条
   * "溅射兵的面板写的是'现在这一发'的半径和比例"钉着这件事。
   *
   * ── 和属性行有点重复，这条重复是**故意的**（2026-12-01）────────
   *
   * 属性行有「溅射 1」，这里又写"主目标 1 格内各吃 50%"。
   * 一开始我按"重复"把它删了，结果 `smoke-dom.ts` 那条
   * "溅射兵的面板写的是'现在这一发'的半径和比例"立刻红——
   * 因为比例（那 50% / 30%）只有这里才有，属性行只写半径。
   *
   * 折中过"只在比例非默认时才说"，同样不对：玩家看不到"默认是 50%"
   * 这件事，也没法确认扩展有没有改过它。**宁可多一行，不能少一个数**。
   */
  const baseSplash = def.splash ?? 0;
  const radius = unit ? splashRadiusOf(s, unit) : baseSplash;
  const ratio = unit ? splashRatioOf(unit) : CONFIG.splashRatio;
  if (baseSplash > 0 || radius > 0) {
    lines.push(
      radius > 0
        ? `溅射：主目标 ${radius} 格内的敌人各吃 ${Math.round(ratio * 100)}% 伤害（不打自己人）`
        : '溅射：这个单位眼下没有溅射范围（扩展按境界/状态给的半径是 0）',
    );
  }
  // 载具：说清"装什么、几个、装进去之后怎么存"，全部来自兵种数据的 carry。
  const hold = holdOf(def);
  if (hold) {
    lines.push(
      `货舱：能把贴身的${describeAllow(hold.allow, nameOf)}装进来，最多 ${hold.max} 个。` +
        `装船占掉那个单位这一回合，运过去再放下来。`,
    );
    lines.push('舱里的人在棋盘上不存在：不占格、不挨打，也不能作战。船被打沉，里面的人一起没。');
  }
  const deck = deckCarryOf(def);
  if (deck) {
    lines.push(
      `甲板：能停 ${deck.max} 架舰载机，起飞/回收半径 ${deck.launchRange} 格。` +
        `停在甲板上的飞机仍然是一架能出击的单位（需要空军扩展接入）。`,
    );
  }
  if (def.bridges) {
    /*
     * 文案从 `buildOn` 生成，不写死"水面"：桥现在也能架在沼泽上。
     * 顺带改掉一句**错话**——这里以前写着"不能停留"，可桥面明明能站人
     * （`rules.ts` 的 `if (d.bridges) return false` 就是给"谁都能站"放的行，
     * 用例「架桥：水面变桥面，友军能过，也能停在桥上」也一直守着这条）。
     * 属性卡上写反了，玩家会以为守桥、堵桥都做不到。
     */
    const on = (def.buildOn ?? ['water']).map((t) => TERRAIN_INFO[t].name).join('或');
    lines.push(
      `架在${on}上：双向通行，谁都能从上面走过，也能停在桥上；船还能从桥下过。耐久归零就塌回${on}。`,
    );
  }
  if (isProducer(def)) {
    const spec = produceOf(def) ?? {};
    lines.push('军营类：兵从营门四邻的空地出来，按自己的时代等级出兵。');
    if (spec.units?.length) {
      lines.push(`产能：只造 ${spec.units.map(nameOf).join('、')}。`);
    }
    const every = produceEveryTurns(def);
    if (every > 1) lines.push(`产能：每 ${every} 回合一兵，产完要等一个冷却。`);
    const scale = spec.costScale ?? 1;
    if (scale !== 1) {
      const pct = Math.round((scale - 1) * 100);
      lines.push(`造价：在这里产兵${pct < 0 ? '便宜' : '加价'} ${Math.abs(pct)}%。`);
    }
    if ((spec.pop ?? 0) > 0) lines.push(`占编制：这座营本身占 ${spec.pop} 格编制。`);
    const on = (def.buildOn ?? []).map((t) => TERRAIN_INFO[t].name).join('或');
    if (on) lines.push(`只能扎在${on}上`);
  }
  if (def.campOnly) {
    lines.push('只能由产兵建筑制造：城市产线里没有它。');
  }
  if (def.produceNear) {
    // 和选址要求同构：产兵点的每一格连同四邻都算。
    // 多条 spec 之间是**或**（青木剑：相邻森林 或 2 块灵田），
    // 文案由 rules.nearSpecText 出，和规则层的拒绝理由一字不差。
    const specs = Array.isArray(def.produceNear) ? def.produceNear : [def.produceNear];
    const parts = specs.map((sp) => nearSpecText(sp, nameOf)).filter(Boolean);
    if (parts.length > 0) {
      lines.push(`产地要求：造它的产兵点必须挨着${parts.join('，或 ')}（占地每格和四邻都算）。`);
    }
  }
  if (def.category === 'building') {
    // 选址要求只有一处来源（rules.adjacentRequirementOf），文案也由它生成。
    // 以前这句写死在"军营"那一段里，换成别的建筑就看不见了。
    const siteNeed = adjacentRequirementText(def, nameOf);
    if (siteNeed) {
      lines.push(`${siteNeed}`);
    }
    const cost = buildCostOf(def);
    lines.push(`建造点数 ${cost}`);
  }
  if ((def.builds ?? []).length > 0) {
    lines.push(
      `施工能力 ${buildPowerOf(def)}：每回合能往工地里投多少点。换个更强的工兵，同一座塔会更快立起来。`,
    );
  }
  if ((def.footprint ?? 1) > 1) {
    lines.push('占地 2×2 ，锚点在左上角。');
  }
  if (def.garrison) {
    lines.push(
      `可驻军：友军站上来额外 +${CONFIG.garrisonArmor} 护甲、并借用它的视野。`,
    );
  }

  if (def.category === 'economy' || def.category === 'building') {
    // 多资源：同一个单位在不同地形上可以产不同的东西，所以先列"哪块地出什么"
    if (def.yieldByTerrain) {
      const parts = (Object.keys(def.yieldByTerrain) as Terrain[])
        .map((t) => {
          const table = def.yieldByTerrain?.[t] ?? {};
          const items = Object.entries(table)
            .filter(([, v]) => (v ?? 0) > 0)
            .map(([id, v]) => `+${v} ${resourceShort(id)}`)
            .join(' ');
          return items ? `${TERRAIN_INFO[t].name} ${items}` : '';
        })
        .filter(Boolean)
        .join(' · ');
      // 这里印的是兵种基础值，不含扩展的 modifyYield（灵矿邻山、城郭包折算……）。
      // 当前实际产出由属性卡那行负责，两者并排出现时靠"基础"两个字区分开，
      // 否则玩家会看到"说明写 +5 灵石、面板写 +7"然后认为哪边算错了。
      if (parts) lines.push(`基础产出（按所站地形，未计扩展加成）：${parts}`);
    } else if (def.yield) {
      const items = Object.entries(def.yield)
        .filter(([, v]) => (v ?? 0) > 0)
        .map(([id, v]) => `+${v} ${resourceShort(id)}`)
        .join(' ');
      if (items) lines.push(`基础产出（未计扩展加成）：${items}`);
    }
    if (def.incomeByTerrain) {
      const parts = (Object.keys(def.incomeByTerrain) as Terrain[])
        .map((t) => {
          const v = campaignEconomyGold(s.config, def, def.incomeByTerrain?.[t] ?? 0);
          return `${TERRAIN_INFO[t].name} +${v}`;
        })
        .join(' · ');
      lines.push(`基础产出（金币，按所站地形）：${parts}`);
      lines.push(s.config.campaignV2 && def.category === 'economy'
        ? `战役2.0 · 上表为折算后产金。临水奖励先加 ${CONFIG.riverTradeBonus} 金，连同常规收入减半，矿金另计。`
        : `相邻水域额外 +${CONFIG.riverTradeBonus} 金`);
    } else if (def.income) {
      lines.push(`基础产出 ${campaignEconomyGold(s.config, def, def.income)} 金（未计扩展加成）`);
    }
  }

  if (def.costRes) {
    const extra = Object.entries(def.costRes)
      .filter(([, v]) => (v ?? 0) > 0)
      .map(([id, v]) => `${v} ${resourceShort(id)}`)
      .join(' + ');
    if (extra) lines.push(`另外要 ${extra}（金币之外的那份）`);
  }

  if ((def.builds ?? []).length > 0) {
    // 走共用口径：和产兵按钮同一次过滤（本局没有的建筑不列、选卡没选到的不列），
    // 名字用上面那个带双表兜底的 nameOf，不再冒出英文 id。
    //
    // 第二层 `canUseType` 是 2026-11-08 补的：选卡模式下这张卡写着"可建造：箭塔、
    // 城墙……"，其中一半根本没被选进名单，点下去才被拒。判据和 `doBuild` 同一个函数。
    // 不知道是谁的兵（规则书 / 图鉴，没有 unit）时不按名单过滤——那种场合没有"这一局"。
    const seat = unit?.owner ?? owner;
    const { names } = buildListOf(def, {
      nameOf,
      exists: (id) => !!s.unitTypes[id] && (!seat || canUseType(s, seat, id)),
      eraOf: (id) => s.unitTypes[id]?.era,
    });
    lines.push(`可建造：${names.join('、')}（建造占掉整个回合，范围 ${CONFIG.buildRange} 格）`);
    lines.push('本身不产金，靠盖出来的东西挣钱或防守');
  }

  if (def.autoAttack) {
    lines.push(
      `敌人踏进 ${def.range} 格射程时立即开火（反应射击），先打刚进来的那一个，` +
        '其次按"最近、血最少"选目标；打出去的发数和手动开火共用同一份次数',
    );
  }

  if (def.range > 1) {
    lines.push(`远程攻击，射程 ${def.range} 格`);
  }

  if (def.range === 1) {
    lines.push('近战：攻击后会遭到对方反击（除非一击必杀）');
  }

  lines.push(`来自「${eraDef(def.era).name}」，造价 ${def.cost}`);

  // 扩展包兵种要说清出处：不然玩家在列表里看见"九头蛇"，
  // 既不知道它属于哪个包，也不知道为什么下把没了。
  const src = unitSourceOf(def.id);
  if (src) lines.push(`来源：${src}`);

  return lines;
}

/**
 * 这一局有没有"高度"这回事。
 *
 * 高度是「地形高差」扩展带来的：没勾这个扩展，所有地形一样高，
 * 面板上就不该出现"高 2 层"这种没有对应规则的数字。
 */
function heightRuleOn(s: GameState): boolean {
  return activeExpansions(s).some((e) => typeof e.hooks.terrainHeight === 'function');
}

/**
 * 属性在「属性精研」下的实际效果，一句话版（面板上那行小字）。
 *
 * 数值的真相在 `fantasy-packs.ts` 的 `element-mastery` 里，这里只负责
 * "说得清"：玩家看着「当前属性：暗」得知道这代表什么，否则那个词只是一枚徽标。
 * 改那条能力时这张表要跟着改——它是同一件事的两种写法。
 */
export const ELEMENT_EFFECT: Partial<Record<Element, string>> = {
  fire: '命中再点一层火',
  water: '命中挂霜缚（移动 −1）',
  nature: '攻击时回自己 10% 生命',
  dark: '魔法段 ×1.5',
};

/** 地形说明，直接给面板用。传了 state 才会算高度（高度是扩展给的）。 */
export function describeTerrain(t: Terrain, s?: GameState): string[] {  const info = TERRAIN_INFO[t];
  const lines = [`进入消耗：${info.cost}`, `防御：${info.defense}`, info.note];

  if (s && heightRuleOn(s)) {
    const h = heightOfTerrain(s, t);
    const base = heightOfTerrain(s, 'plain');
    const d = h - base;
    lines.push(
      d === 0
        ? `高度：${h} 层（与平原同高）`
        : `高度：${h} 层（比平原${d > 0 ? '高' : '低'} ${Math.abs(d)} 层）`,
    );
    lines.push('俯射：比目标高 2 层以上，远程兵射程 +1；低 2 层以上 -1');
    lines.push('爬坡：从更低处走进来，每高 1 层多花 1 点移动力（最多算 2 层）；下坡不加价');
  }

  // 这个地形适合谁，从兵种表里现查，改了数值这里自动跟着变
  const fit = Object.values(UNIT_TYPES).filter((d) => {
    const v = d.incomeByTerrain?.[t];
    return typeof v === 'number' && v > 0;
  });
  if (fit.length > 0) {
    const names = fit.map((d) => `${d.name} +${s ? campaignEconomyGold(s.config, d, d.incomeByTerrain?.[t] ?? 0) : d.incomeByTerrain?.[t] ?? 0}`).join('、');
    lines.push(`适合布置：${names}`);
  }

  return lines;
}

/** 给面板显示"这个单位现在站在什么地形上、赚多少" */
export function currentIncomeText(s: GameState, typeId: string): string {
  const def = s.unitTypes[typeId];
  if (!def) return '';
  const table = def.incomeByTerrain;
  if (!table) return '';
  const best = (Object.keys(table) as Terrain[]).sort(
    (a, b) => (table[b] ?? 0) - (table[a] ?? 0),
  )[0];
  if (!best) return '';
  return `最佳地形：${TERRAIN_INFO[best].name}（+${campaignEconomyGold(s.config, def, table[best] ?? 0)}）`;
}

/** 单位是不是"经济型"，UI 用来决定显不显示产出说明 */
export function isEarner(def: UnitTypeDef): boolean {
  return !!def.incomeByTerrain || typeof def.income === 'number';
}

/* ------------------------------------------------------------------ */
/* 天气                                                                */
/* ------------------------------------------------------------------ */

/**
 * 每种气候的图标。
 *
 * 用字形而不是图片：不用加载资源、跟着字号缩放、在深色浅色下都不糊。
 * 图标只负责"一眼认出是哪一类"，具体数值永远由下面的文字给出——
 * 图标认错一次没关系，数值写错一次就是另一局游戏了。
 */
