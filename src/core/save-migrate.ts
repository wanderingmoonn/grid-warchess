/**
 * 旧存档修改器（迁移器）—— **全仓唯一允许写"老存档兼容"的地方**。
 *
 * ══════════════════════════════════════════════════════════════════════
 *  三条规矩，改这个文件之前先看
 * ══════════════════════════════════════════════════════════════════════
 *
 * **① 新加任何"读老档要特殊处理"的东西，只改这里。**
 *   不许在规则层写 `xxx ?? 默认值`，不许在界面层手写一句"顺手改一下"。
 *   为什么：同一件事以前在三个地方各写了一遍（`applyRoom` 手写改名、
 *   `replay-file` 手写扩展 id、`save.ts` 又是第三份），改一处漏两处。
 *
 * **② 一段迁移的验收标准是：它跑完之后，核心代码里能删掉一处兜底。**
 *   如果跑完之后核心什么都没删，那它大概是**规则**，不是迁移——别放进来。
 *   典型反例：星图航道"老档有、声明里没有的就补进来"。
 *   那是"声明赢还是存档赢"的设计决策，现在还有效，放进迁移器会把设计藏起来。
 *
 * **③ 添了迁移，就要在下面那张表里加一行，并更新 `MIGRATED_FIELDS`。**
 *   `MIGRATED_FIELDS` 是给测试看的：里面列出的字段，`src/core/` 里
 *   **不许再出现 `?? 兜底`**（`scripts/test-rules.ts` 有一条用例盯着）。
 *   这一条比任何文档都管用——它会在你写第一行兜底的那一刻把测试打红。
 *
 * ══════════════════════════════════════════════════════════════════════
 *  版本是怎么回事
 * ══════════════════════════════════════════════════════════════════════
 *
 * `GameState.version` **只在"存档形状变了"时 +1**。
 * 改数值、改平衡、调 AI、改文案——**都不动它**。
 * （改了就变成"每次发版老档全废"，这是以前最容易踩的坑。）
 *
 * 现在的链条（完整表见 `docs/SAVE-COMPAT.md` 第二节）：
 *
 *   v4 → v5 → v6 → v7 → v8 → v9 → v10（当前）
 *
 * 每一级干了什么，看下面 `MIGRATIONS` 里各条的 `what`，那是唯一口径。
 *
 * ══════════════════════════════════════════════════════════════════════
 *  以前散在各处的那几件事，现在都在这
 * ══════════════════════════════════════════════════════════════════════
 *
 * | 原来在哪 | 干了什么 |
 * |---|---|
 * | `setup.ts` `normalizePlayerNames` | "我方/敌方" → 红/蓝 |
 * | `expansions.ts` `normalizeExpansionIds` | 十六个包并成四个后的旧 id |
 * | `draft.ts` `pruneLegacyDraftPool` | 摘掉老选卡池里的磨坊 |
 * | `save.ts` `pruneUnknownUnits` | 摘掉已删除的兵种（弩手） |
 * | `customUnits.ts` `normalizeUnitTypes` | 整数抗性 → 倍率 |
 * | `refreshFleetAndFlak` | 内嵌旧版原装潜艇、轻巡和高射炮的兵种表 |
 * | `bridges.ts` `migrateBridges` | 桥的老存法 → 单位 |
 * | `city.ts` `migrateRuins` | 废墟席位的归还资格 |
 *
 * ⚠️ `migrateBridges` / `migrateRuins` 两个**不是纯迁移**：`applyAction`
 * 每一步都在调它们（`rules.ts` 的 `cloneActionState` 之后）。它们留在这里
 * 是因为"读进来的第一份数据也要过一遍"，但**别以为只有读档时才跑**。
 */
import { migrateRuins } from './city.ts';
import { migrateBridges } from './bridges.ts';
import { normalizeUnitTypes } from './customUnits.ts';
import { CONFUSE, DIVINE, GODS, godType, signOf } from './gods/data.ts';
import { pruneLegacyDraftPool } from './draft.ts';
import { aliasExpansionIds, expansionById } from './expansions.ts';
import { addItem, itemTableFor, itemDefIn } from './items.ts';
import { canonicalGearId } from './roguelike/items.ts';
import { DEFAULT_GOD_ABILITIES, normalizePlayerNames } from './setup.ts';
import { seatsOf, type AiFocus, type GameState, type PlayerId, type Unit } from './types.ts';
import { MOON_LANE_DISTANCE } from './space/moon.ts';
import { LEGACY_MAGIC_FIELDS, LEGACY_UNIT_FIELDS, migrateMagicUnitTypes, rewriteLegacyUnitMap } from './unit-type-legacy.ts';

/**
 * 当前存档形状的版本号。**只在形状变了时 +1**（见文件头）。
 *
 * 2026-12-04 从死值 `4` 改成可增长的版本链：以前是
 * `if (state.version !== 4) 丢掉重开`，等于"发一次版老档全废"。
 */
export const CURRENT_VERSION = 20;

/**
 * 还认得的最低版本。比它老的直接拒绝（走"修不好"那条路：报错 + 备份原档）。
 *
 * 定在 4 而不是 1：v4 之前的存档连 `pieces` 这个形状都还没有，
 * 现在也没有真档能验证，硬猜一个迁移等于给未来埋一个静默错。
 * 真碰上更老的，明确告诉玩家"这份太老了"，比悄悄读进来半个好。
 */
export const MIN_READABLE_VERSION = 4;

/** 版本推进的一步。`from → from + 1`，只做这一件事。 */
export interface Migration {
  /** 从哪个版本升上来 */
  from: number;
  /** 一句话：这一步改了什么。会打进 `[存档]` 日志，出问题好对 */
  what: string;
  run(s: GameState): GameState;
}

/**
 * 迁移链。**按 `from` 升序**，每级只管"到下一版"。
 *
 * 加一级的写法：`{ from: 5, what: '…', run: (s) => ({ ...s, xxx: 新值 }) }`。
 * `run` 必须是**幂等**的（同一份数据跑两次结果一样），因为回放/重读会再跑。
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    from: 4,
    what: '把原先散在四个入口里的归一搬进一条链（形状未变）',
    run: (s) => {
      // 只搬不改：v4 的形状就是 v5 的形状，这一步证明"链条本身能跑通"。
      return s;
    },
  },
  {
    from: 5,
    what: '清掉 4 个旧字段：barracks / transport+capacity / requiresWater',
    run: (s) => {
      rewriteLegacyUnitMap(s.unitTypes);
      return s;
    },
  },
  {
    from: 6,
    what: '航道补齐 distance；关卡事件补 counts',
    run: (s) => {
      fillLaneDistance(s);
      fillLevelEventCounts(s);
      return s;
    },
  },
  {
    from: 7,
    what: 'AI 跨回合记忆：aiIntent + aiCommit 并进 aiFocus',
    run: (s) => {
      mergeAiFocus(s);
      return s;
    },
  },
  {
    from: 8,
    what: '技能：五个专用字段（armorUp 等）搬进 custom.fx',
    run: (s) => {
      moveSkillFx(s);
      return s;
    },
  },
  {
    from: 9,
    what: '记下"是哪一版程序写的"：writtenBy',
    run: (s) => {
      /*
       * 老存档不知道自己是哪版程序写的，就写 `'unknown'`。
       *
       * **不猜一个版本号**：猜错了，"读不开存档"时会把它当成"新程序写的"，
       * 于是我们去找一个并不存在的迁移器 bug。`'unknown'` 会如实说"不知道"。
       * 同一条理由见 `build-info.ts` 文件头。
       */
      if (typeof s.writtenBy !== 'string' || !s.writtenBy) s.writtenBy = 'unknown';
      return s;
    },
  },
  {
    from: 10,
    what: '魔法/元素 5 个字段搬进 traits：magicAtk / magicRes / element / weak / resist',
    run: (s) => {
      /*
       * 兵种表里的硬字段 → `traits['fantasy-core:xxx']`。
       *
       * 为什么升版本：`GameState.unitTypes` 是**存进存档的一份完整快照**，
       * 形状变了就得升。不升的话，v10 的存档读进来会没有 traits，
       * 法师全变成"不会打人的兵"——而且不报错，只是数不对。
       *
       * 幂等：新存档里 traits 已经有值、硬字段已经删干净，跑一遍返回 false。
       * **新写法优先**：两边都有时以 traits 为准（见 `migrateOneMagicType`）。
       */
      migrateMagicUnitTypes(s.unitTypes);
      return s;
    },
  },
  {
    from: 11,
    what: '单位身上的魔法运行时字段搬进 custom：magicAtkBonus / magicResBonus / element',
    run: (s) => {
      /*
       * 圣剑觉醒那种"这个兵永久 +8 魔攻"记在单位身上。
       *
       * 2026-12-05：这两个字段从 `Unit` 的具名字段搬进 `Unit.custom`
       * （带命名空间的键）。理由和兵种字段一样——只有奇想包会写它们，
       * 不该是核心类型上的具名字段。
       *
       * **不搬就会静默掉数值**：老存档里的 +8 读不到了，
       * 那个兵就"觉醒了一整局但魔攻没涨"。
       */
      for (const u of Array.isArray(s.units) ? s.units : []) {
        const raw = u as unknown as Record<string, unknown>;
        const atk = raw.magicAtkBonus;
        const res = raw.magicResBonus;
        /* 当前的攻击属性（至尊法师转属性写的就是它） */
        const el = raw.element;
        if (atk === undefined && res === undefined && el === undefined) continue;
        const custom: Record<string, unknown> = { ...(u.custom ?? {}) };
        if (atk !== undefined && custom['fantasy-core:magicAtkPlus'] === undefined) {
          custom['fantasy-core:magicAtkPlus'] = atk;
        }
        if (res !== undefined && custom['fantasy-core:magicResPlus'] === undefined) {
          custom['fantasy-core:magicResPlus'] = res;
        }
        if (el !== undefined && custom['fantasy-core:elementNow'] === undefined) {
          custom['fantasy-core:elementNow'] = el;
        }
        u.custom = custom;
        delete raw.magicAtkBonus;
        delete raw.magicResBonus;
        delete raw.element;
      }
      return s;
    },
  },
  {
    from: 12,
    what: '上帝模式能力拆进 config.god：老档 godMode:true → 默认能力组',
    run: (s) => {
      fillGodAbilities(s);
      return s;
    },
  },
  {
    from: 13,
    what: '关卡困难词条「产能爬坡/产能过热」：存档里没有 challengeCost 的旧档补一个空表',
    run: (s) => {
      fillChallengeCost(s);
      return s;
    },
  },
  {
    from: 14,
    what: '回合计数：补 round（第几轮）与 seatTurn（每个席位自己的第几手）',
    run: (s) => {
      fillTurnCounts(s);
      return s;
    },
  },
  {
    from: 15,
    what: '装甲/弹药的运行时字段搬进 custom：modules/charges/weaponUse/extraHp/extraHpBonus/overheatTurn → custom.armor.*，ammoLeft → custom.ammoPlus.left',
    run: (s) => {
      moveUnitRuntimeToCustom(s);
      return s;
    },
  },
  {
    from: 16,
    what: '丹药搬进 Unit.items：custom.pills（种类 → 颗数）→ slot:"pill" 的实例（每颗一条）',
    run: (s) => {
      movePillsToItems(s);
      return s;
    },
  },
  {
    from: 17,
    what: '装备搬进 Unit.items：`#g:` 派生兵种 id（militia~R1#g:sword+leather）拆回基础兵种 + slot:"gear" 的物品实例',
    run: (s) => {
      splitGearTypeToItems(s);
      return s;
    },
  },
  {
    from: 18,
    what: '图的类型 `shadow` 改名 `space`（异空间）：世界阴面 / 口袋次元 / 曲速泡统一归这一类',
    run: (s) => {
      fixLegacyBoardKinds(s);
      return s;
    },
  },
  {
    from: 19,
    what: '兵种机制能力化（2026-12-29~30）：老存档兵种表的 blocksVision / autoAttack / bridges / domain / hero 字段 → abilities 挂能力；carry 数据补 carry-hold / carry-deck；incomeByTerrain 补 terrain-income；produce 补 camp；adjacent/buildOn 补 placement；domain:water 补 naval-surface（水下另补 naval-underwater）；hero 补 hero；hatch 数据补 hatch；mergeInto 数据补 fuse；obstacle:true 补 obstacle；decays 数据补 decays；ammo 数据补 ammo',
    run: (s) => {
      migrateLegacyUnitMechanics(s);
      return s;
    },
  },
];

/**
 * v20（2026-12-29 兵种机制能力化）：
 *
 * 老存档的 `unitTypes` 里存的是**当时那份兵种表**，那时候「挡视野」是
 * `blocksVision: true` 字段、「反应射击」是 `autoAttack: true` 字段、
 * 「货舱/甲板」是 `carry: {...}` 数据。现在规则层改成查**能力**
 * （`blocks-vision` / `reaction-shot` / `carry-hold` / `carry-deck`），
 * 不迁移的话旧存档的塔会变成"既不挡视野也不反应射击"、渡船变成没货舱。
 *
 * 这里把旧字段翻译成能力（幂等：已挂能力的不重复挂；旧字段删掉不留双份）。
 * `carry` 数据保留（它是能力的数值参数，不是开关）。
 */
export function migrateLegacyUnitMechanics(s: GameState): void {
  const types = s.unitTypes;
  if (!types) return;
  for (const def of Object.values(types)) {
    if (!def) continue;
    /* 2026-12-30（奇想对核心的污染清理）：unlockCost / splitInto 两个奇想字段搬进 traits（走 unitStats 沙盒）。
     * 放在 continue 之前——只带 splitInto 的兵（slime-boss）不会被上面的「有机制 flag」筛掉。 */
    {
      const l2 = def as unknown as { unlockCost?: number; splitInto?: string; traits?: Record<string, unknown> };
      if (l2.unlockCost !== undefined || l2.splitInto !== undefined) {
        const traits = { ...(l2.traits ?? {}) };
        if (l2.unlockCost !== undefined) traits['fantasy-core:unlockCost'] = l2.unlockCost;
        if (l2.splitInto !== undefined) traits['fantasy-core:splitInto'] = l2.splitInto;
        (def as unknown as { traits?: Record<string, unknown> }).traits = traits;
        delete l2.unlockCost;
        delete l2.splitInto;
      }
    }
    const legacy = def as unknown as { flight?: boolean; layer?: string; blocksVision?: boolean; autoAttack?: boolean; carry?: { hold?: unknown; deck?: unknown }; incomeByTerrain?: unknown; produce?: unknown; adjacent?: unknown; buildOn?: unknown; bridges?: boolean; domain?: string; hero?: boolean; hatch?: unknown; mergeInto?: unknown; obstacle?: boolean; decays?: unknown; ammo?: unknown };
    /* 2026-12-30 飞行层能力化：`flight: true` / `layer: 'air'` → 能力 fly-over；删 flight 字段。
     * `layer: 'underwater'`（潜艇）保留不动。 `layer: 'air'` 在 airLayer() 里仍兼容，但老档改成能力口径。 */
    const hasFlight = legacy.flight === true || legacy.layer === 'air';
    if (hasFlight) {
      const abf = new Set(def.abilities ?? []);
      abf.add('fly-over');
      def.abilities = [...abf];
      delete (def as unknown as { flight?: boolean }).flight;
    }
    if (legacy.layer === 'air') delete (def as unknown as { layer?: string }).layer;
    const hasBlocks = legacy.blocksVision === true;
    const hasAuto = legacy.autoAttack === true;
    const hasCarryHold = !!legacy.carry?.hold;
    const hasCarryDeck = !!legacy.carry?.deck;
    const hasTerrainIncome = !!legacy.incomeByTerrain;
    const hasProduce = legacy.produce !== undefined;
    const hasPlacement = !!(legacy.adjacent || legacy.buildOn);
    const hasBridge = legacy.bridges === true;
    const hasWaterDomain = legacy.domain === 'water';
    const hasHero = legacy.hero === true;
    const hasHatch = !!legacy.hatch;
    const hasFuse = !!legacy.mergeInto;
    const hasObstacle = legacy.obstacle === true;
    const hasDecays = !!legacy.decays;
    const hasAmmo = typeof legacy.ammo === 'number';
    if (!hasBlocks && !hasAuto && !hasCarryHold && !hasCarryDeck && !hasTerrainIncome && !hasProduce && !hasPlacement && !hasBridge && !hasWaterDomain && !hasHero && !hasHatch && !hasFuse && !hasObstacle && !hasDecays && !hasAmmo) continue;
    const ab = new Set(def.abilities ?? []);
    if (hasBlocks) ab.add('blocks-vision');
    if (hasAuto) ab.add('reaction-shot');
    if (hasCarryHold) ab.add('carry-hold');
    if (hasCarryDeck) ab.add('carry-deck');
    if (hasTerrainIncome) ab.add('terrain-income');
    if (hasProduce) ab.add('camp');
    if (hasPlacement) ab.add('placement');
    if (hasBridge) ab.add('bridge');
    if (hasHero) ab.add('hero');
    if (hasHatch) ab.add('hatch');
    if (hasFuse) ab.add('fuse');
    if (hasObstacle) ab.add('obstacle');
    if (hasDecays) ab.add('decays');
    if (hasAmmo) ab.add('ammo');
    /* 2026-12-29 能力化：原 `domain: 'water'` → naval-surface；带 layer:'underwater' 的（潜艇）加 naval-underwater */
    if (hasWaterDomain) {
      ab.add('naval-surface');
      if (def.layer === 'underwater') ab.add('naval-underwater');
    }
    def.abilities = [...ab];
    delete (def as unknown as { blocksVision?: boolean }).blocksVision;
    delete (def as unknown as { autoAttack?: boolean }).autoAttack;
    delete (def as unknown as { bridges?: boolean }).bridges;
    delete (def as unknown as { domain?: string }).domain;
    delete (def as unknown as { hero?: boolean }).hero;
    delete (def as unknown as { obstacle?: boolean }).obstacle;
    delete (def as unknown as { decays?: number }).decays;
    delete (def as unknown as { hatch?: unknown }).hatch;
    delete (def as unknown as { mergeInto?: unknown }).mergeInto;
    delete (def as unknown as { ammo?: unknown }).ammo;
  }
}

/**
 * 老存档里 `Board.kind` 写的旧名字 `'shadow'` → 新名字 `'space'`（2026-12-25，v19）。
 * 幂等：已经是 `'space'` 的不动；别的 type 不认识的不动（交给读档的兜底按星球处理）。
 */
export function fixLegacyBoardKinds(s: GameState): void {
  if (!s.boards) return;
  for (const b of Object.values(s.boards)) {
    if (!b) continue;
    // 老存档的 kind 是运行期字符串，类型上是 BoardKind（已不含 'shadow'），先当 string 读
    const k = (b as { kind: string }).kind;
    if (k === 'shadow') (b as { kind: string }).kind = 'space';
  }
}

/** `militia#g:sword+leather` 的分隔符 */
const LEGACY_GEAR_MARK = '#g:';

/**
 * 老存档里「可上舰」的那 4 架飞机（能力化之前是一份写死的名单，见 air-packs.ts）。
 * 新档这些兵已经挂了 `carrier-capable` 能力；这里只给老档补。
 */
const CARRIER_BOARDABLE_LEGACY: ReadonlySet<string> = new Set([
  'af_naval_plane',
  'af_jet',
  'af_attack_jet',
  'af_awacs',
]);

/** 老存档里的修士（能力化之前的 id 名单；读档时补 `cultivator` 能力用）。 */
const CULTIVATOR_LEGACY_IDS: ReadonlySet<string> = new Set([
  'qi-cultivator',
  'sword-cultivator',
  'cultivator-spirit',
  'body-cultivator',
  'blood-cultivator',
  'soul-cultivator',
]);
/** 老存档里的流派 id → 流派能力 id（读档时补上用）。 */
const CULTIVATOR_STYLE_LEGACY: ReadonlyMap<string, string> = new Map([
  ['sword-cultivator', 'cultivator-sword'],
  ['body-cultivator', 'cultivator-body'],
  ['blood-cultivator', 'cultivator-blood'],
  ['soul-cultivator', 'cultivator-soul'],
]);

/**
 * 旧档里带装备的兵种 id（`militia#g:sword+leather` /
 * `militia~R1#g:sword+leather`）拆回基础兵种 + `Unit.items`。
 *
 * 拆法：`type` 去掉 `#g:...` 尾巴（保留 `~R1`/`~L2` 前缀）；尾巴按 `+` 拆出的每个 id
 * 走 `addItem(s, u, id, { slot: 'gear' })` 加进背包（装备 / 许可 / 押运封条都是
 * `owner:'core'` 的物品）。幂等：拆完 `type` 里就没有 `#g:` 了，item 只在有 `#g:` 时才加。
 *
 * 和 `moveUnitRuntimeToCustom` 一样：`pieces` 形状的存档要等 `finishDecode` 拆完再调。
 */
function splitGearTypeToItems(s: GameState): void {
  const raw = s as unknown as { units?: unknown; pieces?: unknown };
  const list: unknown[] = [
    ...(Array.isArray(raw.units) ? raw.units : []),
    ...(Array.isArray(raw.pieces) ? raw.pieces : []),
  ];
  const hasAny = list.some((it) => it && typeof it === 'object' && typeof (it as { type?: unknown }).type === 'string'
    && ((it as { type: string }).type.includes(LEGACY_GEAR_MARK)));
  if (!hasAny) return;
  if (!s.itemTable || Object.keys(s.itemTable).length === 0) s.itemTable = itemTableFor(s.config?.expansionIds ?? []);
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const u = item as Unit & Record<string, unknown>;
    if (typeof u.type !== 'string') continue;
    const at = u.type.indexOf(LEGACY_GEAR_MARK);
    if (at <= 0) continue;
    const base = u.type.slice(0, at);
    const gear = u.type.slice(at + LEGACY_GEAR_MARK.length).split('+').filter(Boolean).map(canonicalGearId);
    u.type = base;
    for (const id of gear) {
      /* 老派生 id 只记"有效的那几件"（见旧 gearSig）；被挤掉的同类装备当年就不生效，不补 */
      if (!itemDefIn(s, id)) continue;
      addItem(s, u, id, { slot: 'gear' });
    }
  }
}

/**
 * 旧档的 `Unit.custom.pills` → `Unit.items` 里 `slot:'pill'` 的实例。
 *
 * 老的袋子是 `{ [pillId]: 颗数 }`（一种一颗数），新的背包是**每颗一条** `ItemInstance`：
 * 三颗回春丹 = 三条 `{ id:'healing-pill', uid:'i1'…, slot:'pill' }`。uid 由 `state.nextItemSeq`
 * 发（没有就从 1 起）；`state.itemTable` 先按扩展拼好，`itemDefIn` 才认得出丹药的
 * `activate/consume`。新值优先：单位已经有 `items` 的（新档）不动，只搬 `custom.pills`。
 * 幂等：搬完把 `custom.pills` 删掉，再跑一遍什么都不做。
 *
 * 和 `moveUnitRuntimeToCustom` 一样：存档文件是 `pieces` 形状时迁移看不到单位，
 * 所以 `finishDecode` 里也调一次（`units` 已经拆出来）。
 */
function movePillsToItems(s: GameState): void {
  const raw = s as unknown as { units?: unknown; pieces?: unknown };
  const list: unknown[] = [
    ...(Array.isArray(raw.units) ? raw.units : []),
    ...(Array.isArray(raw.pieces) ? raw.pieces : []),
  ];
  const hasAny = list.some((it) => it && typeof it === 'object' && (it as Record<string, unknown>).custom
    && typeof ((it as Record<string, unknown>).custom as Record<string, unknown>).pills === 'object');
  if (!hasAny) return;
  /* 先按这一局的扩展开关把物品定义表拼好（`canAddItem`/`addItem` 要看本局表里有这件） */
  s.itemTable = itemTableFor(s.config.expansionIds ?? []);
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const u = item as Unit & Record<string, unknown>;
    const custom = u.custom as Record<string, unknown> | undefined;
    if (!custom || !('pills' in custom)) continue;
    const bag = custom.pills;
    const nextCustom = { ...custom };
    delete nextCustom.pills;
    u.custom = Object.keys(nextCustom).length > 0 ? nextCustom : undefined;
    if (u.custom === undefined) delete (u as Record<string, unknown>).custom;
    if (!bag || typeof bag !== 'object') continue;
    for (const [id, n] of Object.entries(bag as Record<string, unknown>)) {
      if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) continue;
      for (let i = 0; i < Math.floor(n); i += 1) {
        const r = addItem(s, u, id, { slot: 'pill' });
        void r; /* 放不进（槽满/不认识）就跳过：老档的丹药数量比现在上限多也照搬不下 */
      }
    }
  }
}

/**
 * 清污染（2026-12-20）：把旧档 `Unit` 上的 7 个具名字段搬进 `custom`。
 *
 * 原来长在 `Unit` 上的：`modules / charges / weaponUse / extraHp / extraHpBonus /
 * overheatTurn`（只有装甲包用）和 `ammoLeft`（只有奇想包用）。A 步把它们从类型上删掉了，
 * 新代码只读 `Unit.custom.armor.*` 与 `Unit.custom.ammoPlus.left`——老档不搬的话，
 * 读进来就是"模块全没装、弹药满发"（静默丢数值）。
 *
 * 规则：**新的 `custom` 写法优先**——`custom.armor` 里已经有值的不覆盖，只补缺的；
 * 旧字段一律删。幂等（跑第二遍什么都不改）。
 */
function moveUnitRuntimeToCustom(s: GameState): void {
  /*
   * ⚠️ 存档文件的长相是 `pieces`（单位 + 城混在一个数组里，见 state-file.ts），
   * 而 `decodeGameState` 先把 `pieces` 解构出来、只把**其余字段**（`rest`）交给
   * `migrateToLatest`——所以迁移这一步看不到 `pieces`，单位上的旧字段得等拆完再搬。
   * 两个入口都挂在 `finishDecode`：那里 `s.units` 才是最终的单位列表。
   */
  const raw = s as unknown as { units?: unknown; pieces?: unknown };
  const list: unknown[] = [
    ...(Array.isArray(raw.units) ? raw.units : []),
    ...(Array.isArray(raw.pieces) ? raw.pieces : []),
  ];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const u = item as Unit & Record<string, unknown>;
    const hasAny = ['modules', 'charges', 'weaponUse', 'extraHp', 'extraHpBonus', 'overheatTurn', 'ammoLeft']
      .some((k) => u[k] !== undefined);
    if (!hasAny) continue;
    const custom: Record<string, unknown> = { ...(u.custom ?? {}) };
    const prevArmor = custom.armor && typeof custom.armor === 'object'
      ? { ...(custom.armor as Record<string, unknown>) }
      : {};
    const armor: Record<string, unknown> = { ...prevArmor };
    for (const k of ['modules', 'charges', 'weaponUse', 'extraHp', 'extraHpBonus', 'overheatTurn'] as const) {
      if (armor[k] === undefined && u[k] !== undefined) armor[k] = u[k];
    }
    if (Object.keys(armor).length > 0) custom.armor = armor;
    if (u.ammoLeft !== undefined) {
      const prevAmmo = custom.ammoPlus && typeof custom.ammoPlus === 'object'
        ? { ...(custom.ammoPlus as Record<string, unknown>) }
        : {};
      if (prevAmmo.left === undefined) prevAmmo.left = u.ammoLeft;
      custom.ammoPlus = prevAmmo;
    }
    u.custom = custom;
    for (const k of ['modules', 'charges', 'weaponUse', 'extraHp', 'extraHpBonus', 'overheatTurn', 'ammoLeft']) {
      delete u[k];
    }
  }
}

/**
 * 补「回合」的两个新计数（2026-12-18 · 席位与回合流转重构 第 0 步）。
 *
 * v14 之前的存档只有 `turn`（行动序号，每结束一次回合 +1），没有 `round`
 * （走完一圈才 +1）和 `seatTurn`（每个人自己的第几手）。旧档读进来如果这两样
 * 是 undefined，判定里 `s.round >= 50` 这种比较永远不成立，血战/期限全失效。
 *
 * 从 `turn` 反推：
 *   · 一轮的席位数量 = `playerCount`（缺省 2）；
 *   · `round = ceil(turn / 席位数量)`——`turn=1` 是第 1 轮，`turn=2`（第二席）
 *     仍是第 1 轮，`turn=3` 回到第一席是第 2 轮；
 *   · `seatTurn[p]`：每个席位已经轮到的次数 = `floor((turn - 1) / n) + 1`
 *     （第一席先动，所以第一席多一次）。
 *
 * 只在字段缺省时补，不覆盖已有值（幂等）。
 */
function fillTurnCounts(s: GameState): void {
  const n = Math.max(1, seatsCountOf(s));
  const turn = typeof s.turn === 'number' && Number.isFinite(s.turn) ? s.turn : 1;
  if (typeof s.round !== 'number' || !Number.isFinite(s.round)) {
    s.round = Math.max(1, Math.ceil(turn / n));
  }
  if (!s.seatTurn || typeof s.seatTurn !== 'object') {
    const turnsIn = Math.floor((turn - 1) / n);
    const map: Partial<Record<PlayerId, number>> = {};
    const list = seatsOf(s);
    for (let i = 0; i < list.length; i += 1) {
      // 当前这一轮里排在第 i 位、且已经轮到过的席位多 +1
      map[list[i]!] = Math.max(1, turnsIn + (i <= ((turn - 1) % n) ? 1 : 0));
    }
    s.seatTurn = map;
  }
}

/** 这一局坐几个席位（迁移里反推用）：优先读 config.playerCount，缺省 2。 */
function seatsCountOf(s: GameState): number {
  const n = s.config?.playerCount;
  if (typeof n === 'number' && Number.isFinite(n)) return Math.max(1, Math.round(n));
  return 2;
}

/**
 * 把老存档的两份 AI 记忆（`aiIntent` 攒钱目标 / `aiCommit` 产业链承诺）
 * 合并进 `aiFocus`，然后把那两个旧字段删掉。
 *
 * 为什么必须合并：它们本来就是同一个问题的两半，分开存的时候
 * "雾图副本 → 真状态"要各搬一次，漏一处就是**攒到一半忘了**。
 * 以前是靠读的时候回落 + 写的时候清旧字段来过渡，但那只在"AI 真的写过一次"
 * 之后才干净；读进来没动过的席位，两套记忆会一直并存。
 *
 * `aiFocus` 已经有了就以它为准（说明是新存档，旧字段只是残留），只删不并。
 */
export function mergeAiFocus(s: GameState): boolean {
  /* 旧字段已从类型里删掉，只能按原始字典读（能在类型上读到就说明还有人在用） */
  const raw = s as unknown as Record<string, unknown>;
  const intent = raw.aiIntent as Partial<Record<PlayerId, AiFocus['save']>> | undefined;
  const commit = raw.aiCommit as Partial<Record<PlayerId, AiFocus['chain']>> | undefined;
  if (!intent && !commit) return false;

  const seats = new Set<string>([
    ...Object.keys(intent ?? {}),
    ...Object.keys(commit ?? {}),
  ]);
  const focus: NonNullable<GameState['aiFocus']> = { ...(s.aiFocus ?? {}) };
  for (const p of seats) {
    const seat = p as PlayerId;
    const existing = focus[seat];
    // 新写法优先：已经有 `aiFocus` 的席位说明新代码写过，旧字段只删不并
    if (existing && Object.keys(existing).length > 0) continue;
    focus[seat] = { save: intent?.[seat] ?? null, chain: commit?.[seat] ?? null };
  }
  s.aiFocus = focus;
  delete raw.aiIntent;
  delete raw.aiCommit;
  return true;
}

/**
 * 航道缺 `distance` 的补上。
 *
 * 为什么要有这一步：`turns` 字段在 2026-12-03 步 5 被删掉了，而更老的存档里
 * **只有 `turns`、没有 `distance`**。不补的话，老存档里那条航道算不出距离，
 * 空间站开过去会变成"0 回合瞬移"——不报错，就是瞬移。
 *
 * 补的值是 `MOON_LANE_DISTANCE`（现在只有地月一条航道，按那条算不会错）。
 * 补完 `laneDistance` 就可以直接读 `l.distance`，不必再兜底。
 */
/**
 * 上帝模式老存档：`config.godMode === true` 但没有 `config.god` → 补上默认能力组。
 *
 * 为什么必须补：2026-12-14（G2）之后可选能力读的是 `config.god.*`（`freeMount` /
 * `fogView` / `place` …），不再读 `godMode`。老存档里只有 `godMode: true`，
 * 不补的话它读进来是"门面在、能力全没"——上帝模式里会装甲断电、雾又回来。
 * （不判胜负不在这里：那是上帝模式的定义，读 `godMode`，仍是 true。）
 *
 * 只处理"门面在、能力缺"这一种形状：
 *   · 非上帝模式 → 不动；
 *   · 已有 `config.god` → 不动（新档，以它为准）；
 *   · `godMode: true` 且没 `god` → 补 `DEFAULT_GOD_ABILITIES`。
 *
 * 幂等：补完再跑一遍，`god` 已在 → 直接返回 false。
 */
export function fillGodAbilities(s: GameState): boolean {
  const cfg = s.config;
  if (!cfg || cfg.godMode !== true) return false;
  if (cfg.god && typeof cfg.god === 'object') return false;
  cfg.god = { ...DEFAULT_GOD_ABILITIES };
  return true;
}

export function fillLaneDistance(s: GameState): boolean {
  const lanes = s.starmap?.lanes;
  if (!Array.isArray(lanes)) return false;
  let touched = false;
  for (const l of lanes) {
    if (typeof l.distance === 'number' && Number.isFinite(l.distance) && l.distance > 0) continue;
    l.distance = MOON_LANE_DISTANCE;
    touched = true;
  }
  return touched;
}

/**
 * 关卡事件：老存档只有 `fired`（"触发过"）没有 `counts`（"触发到第几次"）。
 *
 * 按 `fired` 补成 1——"发生过"至少算一次。语义上这是**唯一说得通的取值**：
 * 只知道某事件触发过，那它最少触发了一次。补不了更高的数，也不该补 0
 * （补 0 等于"从没发生过"，事件会重新触发一遍，那是另一个 bug）。
 *
 * 注意 `counts` 是**运行时会继续长**的字段（每触发一次 +1），所以这里只负责
 * "让老存档读进来时不缺这个键"，之后由规则层自己维护。
 */
export function fillLevelEventCounts(s: GameState): boolean {
  const fired = s.levelState?.fired;
  if (!Array.isArray(fired) || fired.length === 0) return false;
  const counts: Record<string, number> = { ...(s.levelState?.counts ?? {}) };
  let touched = false;
  for (const id of fired) {
    if (counts[id] === undefined) {
      counts[id] = 1;
      touched = true;
    }
  }
  if (!touched) return false;
  s.levelState = { ...s.levelState, fired: [...fired], counts };
  return true;
}

/**
 * 关卡困难词条「产能爬坡 / 产能过热」的累计表（2026-12-15）。
 *
 * 老存档里没有 `levelState.challengeCost`；补一个空表，核心就不用到处
 * 写 `?? {}` 兜底。普通对局（没有勾这两个词条）永远不会再往里面写东西。
 */
export function fillChallengeCost(s: GameState): boolean {
  if (!s.levelState) return false;
  if (s.levelState.challengeCost) return false;
  s.levelState = { ...s.levelState, challengeCost: { built: {}, overheat: {} } };
  return true;
}

/**
 * **迁移器已经翻译掉、并且删掉了的老字段**。
 *
 * 列在这里的字段，读档那一刻已经被翻成新写法（见 `unit-type-legacy.ts`），
 * 原字段不再存在。所以 `src/core/` 里**不许再读它们**
 * （`test:rules` 有一条用例盯着：同一行里出现"兵种定义"和这些字段名，就红）。
 *
 * 注意这里和"保证有值"是**相反**的意思：不是"保证有值，所以可以不判空"，
 * 而是"**保证已经没有了，所以不许再读**"。当年那个名字没有 `unitTypes[` / `def`
 * 这类上下文就分不清同名不同物（航母的甲板容量也叫 `capacity`），
 * 所以用例的判据要求同时出现兵种定义的变量名。
 */
/**
 * 老存档里技能定义上的五个专用字段 → 搬进 `custom.fx`。
 *
 * 这是技能重构（`docs/PLAN-SKILL-REFACTOR.md`）的第一步。核心已经不认识
 * `armorUp` / `magicAtkUp` 这些名字了，只有奇想包的两条技能从 `custom.fx` 读。
 * 老存档里这些值还在 `SkillDef` 顶层，不搬的话**圣旗会退化成默认的 3 甲 4 魔抗、
 * 圣剑觉醒会退化成默认的 +8 攻**——不报错，就是数值悄悄变回默认。
 *
 * 三个地方都要扫（技能定义不止一处）：
 *   ① `state.unitTypes[].skills` —— 兵种自带的天赋技能；
 *   ② `state.unitTypes[].extraSkills` —— 如果哪天兵种表里也存了学会的技能；
 *   ③ `unit.extraSkills` —— **单位身上学会的技能**（修真"升级领悟"走这条）。
 *
 * `custom.fx` 已经有了就以它为准（新写法优先），老字段只删不搬。
 */
export function moveSkillFx(s: GameState): boolean {
  let touched = false;
  const visit = (defs: readonly unknown[] | undefined): void => {
    if (!Array.isArray(defs)) return;
    for (const d of defs) if (d && typeof d === 'object' && moveOneSkillFx(d as Record<string, unknown>)) touched = true;
  };
  for (const def of Object.values(s.unitTypes ?? {})) {
    visit((def as { skills?: unknown[] }).skills);
    visit((def as { extraSkills?: unknown[] }).extraSkills);
  }
  for (const u of s.units ?? []) visit(u.extraSkills as unknown[] | undefined);
  return touched;
}

/** 单个技能定义。改了就返回 true。 */
function moveOneSkillFx(sk: Record<string, unknown>): boolean {
  const names = ['armorUp', 'magicResUp', 'atkUp', 'hpUp', 'magicAtkUp'] as const;
  if (!names.some((k) => sk[k] !== undefined)) return false;
  const custom = (sk.custom ?? {}) as Record<string, unknown>;
  const existing = (custom.fx ?? {}) as Record<string, unknown>;
  const fx: Record<string, unknown> = { ...existing };
  for (const k of names) {
    if (fx[k] === undefined && typeof sk[k] === 'number') fx[k] = sk[k];
    delete sk[k];
  }
  sk.custom = { ...custom, fx };
  return true;
}

// refreshFleetAndFlak 只更新现有能力与视野，没有改名或废弃存档字段。
export const MIGRATED_FIELDS: readonly string[] = [
  ...LEGACY_UNIT_FIELDS,
  ...LEGACY_MAGIC_FIELDS,
  'distance',
  'aiIntent',
  'aiCommit',
  'writtenBy',
  /* 清污染（2026-12-20）：从 Unit 上搬进 custom 的 7 个旧字段 */
  'modules',
  'charges',
  'weaponUse',
  'extraHp',
  'extraHpBonus',
  'overheatTurn',
  'ammoLeft',
  /* 兵种机制能力化（2026-12-29 v20）：兵种表旧字段 → 能力；核心不许再读这些字段 */
  'flight',
  'blocksVision',
  'autoAttack',
  'bridges',
  'domain',
  'hero',
];

/** 迁移过程的需要告诉玩家/开发者的事。读档时收集，最后一次性打出来。 */
export interface MigrateReport {
  /** 原始版本（读进来时那个数） */
  from: number;
  /** 迁移后版本 */
  to: number;
  /** 每一步做了什么 */
  steps: string[];
  /** 修不好的地方（有它就是要提醒玩家） */
  problems: string[];
}

/**
 * 把任意版本的存档升到 `CURRENT_VERSION`。**幂等**：已经是当前版的直接返回。
 *
 * 返回 `null` = 版本太老 / 版本号认不出，调用方该走"修不好"那条路。
 */
export function migrateToLatest(s: GameState): { state: GameState; report: MigrateReport } | null {
  const from = typeof s.version === 'number' ? s.version : -1;
  if (!Number.isFinite(from) || from < MIN_READABLE_VERSION) return null;

  const report: MigrateReport = { from, to: from, steps: [], problems: [] };
  if (from === CURRENT_VERSION) return { state: s, report };

  let cur = s;
  let version = from;
  while (version < CURRENT_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === version);
    if (!step) {
      // 链条断了（有人加了一级忘了接上）：当场说清是哪一版，别让数据半升不升
      report.problems.push(`从第 ${version} 版升到第 ${version + 1} 版的迁移没有写`);
      return { state: cur, report };
    }
    cur = step.run(cur);
    report.steps.push(`v${version}→v${version + 1}：${step.what}`);
    version += 1;
    cur = { ...cur, version };
  }

  report.to = version;
  return { state: cur, report };
}

/** 继续玩时升级原装能力。带开局快照的战报沿用当时的武器，避免历史动作被新限制拦截。 */
export type DecodeUse = 'play' | 'replay';

function refreshStockUnitRules(s: GameState, use: DecodeUse): void {
  // 续玩与复盘可能共用一份快照。仅在需升级时复制兵种表和改动项。
  let edits: GameState['unitTypes'] | undefined;
  const patch = (id: string, fields: Partial<GameState['unitTypes'][string]>) => {
    edits ??= { ...s.unitTypes };
    edits[id] = { ...edits[id]!, ...fields };
  };
  const original = (id: string, ability: string) => {
    const d = s.unitTypes[id];
    if (use === 'replay' || s.config?.level?.units?.[id] || d?.id !== id) return;
    if (d.abilities?.length === 1 && d.abilities[0] === ability) return d;
  };
  for (const id of ['nv_submarine', 'nv_fleet_sub', 'nv_attack_sub', 'nv_ssk']) {
    const def = s.unitTypes[id];
    if (!def?.abilities?.includes('nv-submerge')) continue;
    if (def.layer != null && def.layer !== 'underwater') continue;
    if (original(id, 'nv-submerge')) {
      patch(id, { layer: 'underwater', abilities: ['nv-submerge', 'nv-surface-strike', 'naval-surface', 'naval-underwater'] });
    } else if (def.layer == null) {
      patch(id, { layer: 'underwater' });
    }
  }
  const cruiser = original('nv_light_cruiser', 'armor-pierce');
  if (cruiser?.vision === 6) {
    patch(cruiser.id, { vision: 8, abilities: ['armor-pierce', 'nv-asw', 'naval-surface'] });
  }
  const flak = original('mod_flak', 'anti-air-2');
  if (flak) patch(flak.id, { abilities: ['flak-fire'] });
  /* 2026-12-30 能力化：老存档的航母/带甲板的船没有「舰载机位」能力、可上舰的飞机
   * 没有「可上舰」能力——补上（`deckSpecOf` 现在要求 `carrier-receiver`，
   * 不补的话老档的航母会突然不能收飞机）。按数据判，不按 id 名单硬塞：
   * 有 `carry.deck` 且没有能力 → 补；由 AIRWING 白名单判定的 4 架 → 补。 */
  for (const [id, def] of Object.entries(s.unitTypes)) {
    const d = def as { id?: string; carry?: { deck?: { max?: number }; hold?: unknown }; abilities?: string[] } | undefined;
    if (!d || d.id !== id) continue;
    if (use === 'replay' || s.config?.level?.units?.[id]) continue;
    const ab = d.abilities ?? [];
    if (d.carry?.deck && (d.carry.deck.max ?? 0) > 0 && !ab.includes('carrier-receiver')) {
      patch(id, { abilities: [...ab, 'carrier-receiver'] });
    }
    if (d.carry?.hold || d.carry?.deck) continue; // 载具本身不是飞机
    if (CARRIER_BOARDABLE_LEGACY.has(id) && !ab.includes('carrier-capable')) {
      patch(id, { abilities: [...ab, 'carrier-capable'] });
    }
  }
  /* 2026-12-30 飞行层能力化：老存档里写着 `flight: true`/`layer: 'air'`（或内置的飞行兵种）
   * 没有 `fly-over` 能力——补上（`airLayer()` 虽然兼容 layer:'air'，但新口径一律按能力）。
   * 判据：def 带 flight 或 layer:'air' 或 abilities 里已有能力者不动。 */
  for (const [id, def] of Object.entries(s.unitTypes)) {
    const d = def as { id?: string; abilities?: string[]; flight?: boolean; layer?: string } | undefined;
    if (!d || d.id !== id) continue;
    if (use === 'replay' || s.config?.level?.units?.[id]) continue;
    if (d.flight !== true && d.layer !== 'air') continue;
    const ab = d.abilities ?? [];
    if (ab.includes('fly-over')) continue;
    patch(id, { abilities: [...ab, 'fly-over'] });
  }
  /* 2026-12-30 修真身份/流派能力化：老存档的修士没挂 `cultivator`、流派没挂流派能力、
   * 法器没挂 `artifact` / `produce-near`、灵矿没挂 `mine-mountain-bonus`——按旧名单/旧字段补。
   * （判定表是旧数据，只用于迁移读档；新档这些能力已经写在兵种表里。） */
  for (const [id, def] of Object.entries(s.unitTypes)) {
    const d = def as { id?: string; abilities?: string[]; artifact?: boolean; produceNear?: unknown } | undefined;
    if (!d || d.id !== id) continue;
    if (use === 'replay' || s.config?.level?.units?.[id]) continue;
    const ab = new Set(d.abilities ?? []);
    let changed = false;
    const add = (a: string) => { if (!ab.has(a)) { ab.add(a); changed = true; } };
    if (CULTIVATOR_LEGACY_IDS.has(id)) add('cultivator');
    const style = CULTIVATOR_STYLE_LEGACY.get(id);
    if (style) add(style);
    if (d.artifact === true) { add('artifact'); add('produce-near'); }
    if (d.produceNear) add('produce-near');
    if (id === 'cultivation-spirit-mine') add('mine-mountain-bonus');
    if (changed) patch(id, { abilities: [...ab] });
  }
  // 旧存档的兵种表是快照。只续接原装产线已有的项目，保留关卡、改造名单和战报。
  if (use === 'play') {
    // 首批试玩局保存了整张兵种表。仅纠正命中旧官方名字的显示字段，保留自制关、录像和改过的数值。
    for (const [key, label, glyph] of [
      ['uriel', '阿耆尼', '火'], ['cthulhu', '厄里斯', '乱'],
      ['chimera', '赫淮斯托斯', '锻'], ['zonbi', '阿努比斯', '冥'],
    ] as const) {
      const id = godType(key);
      const old = s.unitTypes[id];
      if (old?.id !== id || old.name !== label || s.config?.level?.units?.[id] ||
          !old.abilities?.includes(DIVINE) || !old.abilities.includes(signOf(key))) continue;
      const stock = GODS.find(d => d.id === id)!;
      const skill = stock.skills?.find(v => v.id === CONFUSE);
      patch(id, {
        name: stock.name,
        ...(old.short === glyph ? { short: stock.short } : {}),
        ...(skill && old.skills ? { skills: old.skills.map(v =>
          v.id === CONFUSE && v.name === '金苹果' ? { ...v, name: skill.name } : v) } : {}),
      });
    }
    for (const [pack, id] of [['armor-era7', 'armor_engineer'], ['naval', 'nv-dock']] as const) {
      const old = s.unitTypes[id];
      if (!old || old.id !== id || old.cityEraUnlocks !== undefined || s.config?.level?.units?.[id]) continue;
      const stock = expansionById(pack)?.units?.find((d) => d.id === id);
      if (!stock?.cityEraUnlocks || old.category !== stock.category || old.era !== stock.era || old.name !== stock.name) continue;
      const list = (d: typeof stock) => d.builds ?? d.produce?.units;
      const projects = list(stock);
      const saved = list(old);
      if (!projects || !saved || projects.length !== saved.length || projects.some((v, i) => saved[i] !== v)) continue;
      patch(id, { cityEraUnlocks: [...stock.cityEraUnlocks] });
    }
  }
  if (edits) s.unitTypes = edits;
}

/**
 * 读档的统一后处理：**所有入口都该走这里**。
 *
 * 现在四个入口（本机存档 / 回放报告 / 地图关卡 / 导入文本）都经过
 * `decodeGameState`，所以真正的调用点在 `state-file.ts`。
 * 这个函数单列出来，是为了让"迁移"和"解码"两件事在代码里看得见地分开：
 * 解码管"这份 JSON 是不是一个局面"，迁移管"它是不是**今天的**局面"。
 *
 * `decodeGameState` 里那几件"就地修"（地形名认不出 → 虚空、`pieces` 拆人城）
 * 留在那边，因为它们是**解码**的一部分：不修根本拼不出 `GameState`。
 */
export function finishDecode(s: GameState, use: DecodeUse = 'play'): GameState {
  if (s.config?.campaignV2 && !s.config.campaignEconomy && s.mineSites?.length) {
    s.config.campaignEconomy = 'mines';
  }
  // 顺序和原来 `loadMatch` 里手写的一致（改名 → 兵种表 → 扩展 id → 选卡池 → 摘兵种）
  normalizePlayerNames(s);
  if (s.unitTypes) {
    normalizeUnitTypes(s.unitTypes);
    refreshStockUnitRules(s, use);
  }
  if (Array.isArray(s.config?.expansionIds)) {
    /*
     * 2026-12-20 R2 / C 步：读档时**不能**用 `normalizeExpansionIds`——它会把
     * 「tactics + 只勾两条子条目」压成 `['tactics']`（= 12 条全开）。
     * 这里只过别名表 + 去重（保留原文写法；包 id 在时子条目是否算开由
     * `resolveExpansionSelection` 判，不在这里丢信息）。
     */
    s.config.expansionIds = aliasExpansionIds(s.config.expansionIds);
  }
  pruneLegacyDraftPool(s);
  pruneUnknownUnitEntries(s);
  /* 清污染：存档文件是 `pieces` 形状时，迁移看不到 pieces（decode 先拆再迁移），
   * 所以拆完、单位落到 `s.units` 之后在这里再搬一次（幂等：新档没旧字段 → 什么都不做）。 */
  moveUnitRuntimeToCustom(s);
  /* ：读档时按这一局的扩展开关把物品定义表重拼一遍（老档没有它） */
  s.itemTable = itemTableFor(s.config.expansionIds ?? []);
  /* 老档 `custom.pills` → `Unit.items`（同样要等 pieces 拆完） */
  movePillsToItems(s);
  /* 老档 `#g:` 派生兵种 id → 基础兵种 + `Unit.items`（同样要等 pieces 拆完） */
  splitGearTypeToItems(s);
  // 只迁移远征背包装备，同名的机甲部件必须保留模块编号。
  for (const u of s.units) {
    if (!Array.isArray(u.items)) continue;
    for (const it of u.items) if (it?.slot === 'gear') it.id = canonicalGearId(it.id);
  }
  return migrateBridges(s);
}

/**
 * 摘掉"这一版已经不存在的兵种"。
 *
 * 原先在 `storage/save.ts` 里，搬过来是因为它**就是迁移**：
 * 兵种会被删（2026-11-09 的弩手），而 `utype()` 对不认识的 id 直接抛错，
 * 存档里站着一个就是"整局读不开"而不是"少个兵"。
 *
 * 只摘单位本身：货舱里的也跟着摘；选卡名单不用管（`canUseType` 先查表）；
 * 战报是历史文本，改它反而是篡改记录。
 */
export function pruneUnknownUnitEntries(s: GameState): number {
  if (!Array.isArray(s.units)) return 0;
  const known = (id: string): boolean => !!s.unitTypes?.[id];
  let dropped = 0;
  s.units = s.units.filter((u) => {
    if (known(u.type)) return true;
    dropped += 1;
    return false;
  });
  for (const u of s.units) {
    if (!u.cargo || u.cargo.length === 0) continue;
    const before = u.cargo.length;
    u.cargo = u.cargo.filter((c) => known(c.type));
    dropped += before - u.cargo.length;
  }
  return dropped;
}

/** 顺带把废墟席位归一（`migrateRuins` 的调用点收在这里，别在入口各写一次）。 */
export function finishRepair(s: GameState): GameState {
  return migrateRuins(s);
}

/**
 * **远端来的局面**（联机房间快照、服务端下发）的接管入口。
 *
 * 为什么单独一个函数：房间快照不是走 `decodeGameState` 进来的（它是
 * `RoomSnapshot.state`，直接就是个对象），所以以前在 `main.ts` 的
 * `applyRoom` 里**手写了一句** `normalizePlayerNames`——那是"老存档兼容"
 * 被抄到第二处的典型。现在一律转给这里，和本地读档同一个答案。
 *
 * 版本对不上（房间是很老的版本建的）就先跑迁移链；跑不动就给一句话，
 * 让调用方决定要不要进这个房间，**不要静默进一个半新半旧的对局**。
 */
export function adoptRemoteState(s: GameState): GameState {
  const adopted = migrateToLatest(s);
  const base = adopted ? adopted.state : s;
  if (adopted && adopted.report.problems.length > 0) {
    for (const p of adopted.report.problems) console.warn(`[联机] ${p}`);
  }
  return finishRepair(finishDecode(base));
}
