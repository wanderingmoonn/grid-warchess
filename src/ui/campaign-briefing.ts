/**
 * 战役指挥官战前简报与过关评语演出（覆盖新手教学 / 主线 / 无双 / 收容）。
 *
 * 设计原则：
 * - 非阻塞羊皮纸军情电报浮条，挂在棋盘上方偏左，**绝不加整屏遮罩**，玩家可边读边观察棋盘布阵；
 * - 玩家执行第一步操作或点击关闭后自动优雅收起，不打扰中局，不阻断自动化测试；
 * - 内置矢量指挥官徽章肖像，零外链图片体积。
 */

import { FIRST_CAPTURE, FORD_OBJECTIVE } from '../core/level-objective.ts';
export type BriefingTheme = 'bronze' | 'iron' | 'gunpowder' | 'steam' | 'mechanized' | 'info' | 'musou' | 'containment'
  | 'dragon' | 'crown';

export interface CampaignBriefing {
  levelId: string;
  theme: BriefingTheme;
  code: string;
  commander: string;
  quote: string;
  tip?: string;
  victoryLine: string;
  defeatLine: string;
}

const PORTRAITS: Record<BriefingTheme, string> = {
  dragon: `<svg viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="20" fill="#183737" stroke="#c4a362" stroke-width="2"/>
    <path d="M18 23 7 14l2 10 4-1 3 5 5-2m5-3 11-9-2 10-4-1-3 5-5-2" fill="#72bfab"/>
    <path d="M22 10c-4 0-9 11-9 16a9 9 0 1 0 18 0c0-5-5-16-9-16" fill="#f2dc98"/>
    <path d="m14 21 6 3 3-5 7 5m-10 0 2 4-2 3" stroke="#765329" stroke-width="1.8" fill="none"/>
  </svg>`,
  crown: `<svg viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="20" fill="#402743" stroke="#d2aa62" stroke-width="2"/>
    <path d="m9 15 8 5 5-11 5 11 8-5-3 13H12zm4 15h18v3H13z" fill="#edc576"/>
    <path d="m22 16 3 6-3 4-3-4z" fill="#b04454"/>
    <path d="m30 10 6 20" stroke="#402743" stroke-width="1.5" fill="none"/>
  </svg>`,
  bronze: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#d4a359"/><stop offset="100%" stop-color="#7c5324"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#2d2419" stroke="url(#cb-b)" stroke-width="2"/><path d="M13 15 L22 10 L31 15 V25 C31 31 22 35 22 35 C22 35 13 31 13 25 Z" fill="url(#cb-b)" opacity=".92"/><path d="M22 12 V33 M15 20 H29" stroke="#2d2419" stroke-width="1.8"/></svg>`,
  iron: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-i" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#475569"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#1e2430" stroke="url(#cb-i)" stroke-width="2"/><path d="M14 25 C14 15 17 11 22 10 C27 11 30 15 30 25 L27 32 H17 Z" fill="url(#cb-i)"/><path d="M16 22 H28 M22 13 V29" stroke="#1e2430" stroke-width="2"/><path d="M22 6 L24.5 11 H19.5 Z" fill="#dc2626"/></svg>`,
  gunpowder: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#9a3412"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#261c17" stroke="url(#cb-g)" stroke-width="2"/><path d="M12 30 L30 12 M32 30 L14 12" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/><circle cx="22" cy="22" r="6" fill="url(#cb-g)"/><circle cx="22" cy="22" r="2.2" fill="#fff7ed"/></svg>`,
  steam: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#78350f"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#1e2229" stroke="url(#cb-s)" stroke-width="2"/><circle cx="22" cy="22" r="9.5" fill="none" stroke="url(#cb-s)" stroke-width="3.2" stroke-dasharray="4 3"/><circle cx="22" cy="22" r="4.5" fill="#94a3b8"/></svg>`,
  mechanized: `<svg viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="20" fill="#183638" stroke="#c79e55" stroke-width="2"/>
    <path d="M8 24v-4a14 14 0 0 1 28 0v4" fill="none" stroke="#d8b873" stroke-width="2"/>
    <path d="M12 19a10 10 0 1 1 20 0l2 2H10z" fill="#92aca2"/>
    <path d="M13 22v4q2 6 9 9 7-3 9-9v-4l-9 2z" fill="#567872"/>
    <path d="M8 21h4v8H8zm24 0h4v8h-4zM20 11h4v6h-4z" fill="#ebc57b"/>
    <path d="M34 28q0 5-10 5" fill="none" stroke="#f7d69a" stroke-width="1.7"/>
    <circle cx="23" cy="33" r="2.2" fill="#f7d69a"/>
  </svg>`,
  info: `<svg viewBox="0 0 44 44" aria-hidden="true">
    <circle cx="22" cy="22" r="20" fill="#102230" stroke="#38bdf8" stroke-width="2"/>
    <circle cx="22" cy="22" r="13" fill="none" stroke="#38bdf8" stroke-width="1.3" opacity=".45"/>
    <circle cx="22" cy="22" r="7.5" fill="none" stroke="#7dd3fc" stroke-width="1.3" opacity=".7"/>
    <path d="M22 22 L33 13 A14 14 0 0 1 35 24 Z" fill="#38bdf8" opacity=".32"/>
    <path d="M22 9 V35 M9 22 H35" stroke="#38bdf8" stroke-width="1" opacity=".35"/>
    <circle cx="22" cy="22" r="2.8" fill="#e0f2fe"/>
    <circle cx="30" cy="16" r="2" fill="#f59e0b"/>
  </svg>`,
  musou: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-m" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f87171"/><stop offset="100%" stop-color="#991b1b"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#291214" stroke="#f59e0b" stroke-width="2"/><path d="M22 9 L26 20 L35 22 L26 25 L22 35 L18 25 L9 22 L18 20 Z" fill="url(#cb-m)" stroke="#fde68a" stroke-width="1"/></svg>`,
  containment: `<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="#111318" stroke="#eab308" stroke-width="2"/><circle cx="22" cy="22" r="11" fill="none" stroke="#eab308" stroke-width="1.8" stroke-dasharray="10 5"/><circle cx="22" cy="22" r="4.2" fill="#ef4444"/><path d="M22 10 V16 M12 28 L17 25 M32 28 L27 25" stroke="#eab308" stroke-width="2" stroke-linecap="round"/></svg>`,
};

export function portraitSvgOf(theme: BriefingTheme): string {
  return PORTRAITS[theme];
}

const BRIEFINGS: Record<string, CampaignBriefing> = {
  'level:fantasy-bells': {
    levelId: 'level:fantasy-bells', theme: 'dragon', code: '恶龙的急件 · 一',
    commander: '吟游诗人', quote: '两处签章，少一处也不行。牢大，你怎么开始数自己了？',
    victoryLine: '船夫翻到收件人那一栏。上面写着两个还没起好的名字。',
    defeatLine: '河水卷走了诗人的签收单。',
  },
  'level:fantasy-tide': {
    levelId: 'level:fantasy-tide', theme: 'dragon', code: '恶龙的急件 · 二',
    commander: '海妖', quote: '别开舱。有颗蛋在里面打喷嚏。',
    victoryLine: '水涨了。船底又响了两下，这回是从里面敲的。',
    defeatLine: '桅杆倒了，摇篮曲也停了。',
  },
  'level:fantasy-nests': {
    levelId: 'level:fantasy-nests', theme: 'dragon', code: '恶龙的急件 · 三',
    commander: '邪龙王', quote: '飞不动就叫我。别一人挑一个方向啊！',
    victoryLine: '勇者把剑插回鞘里，替两只小龙按了爪印。急件签收。',
    defeatLine: '幼龙叫了两声。山那边没有回答。',
  },
  'level:fantasy-knights': {
    levelId: 'level:fantasy-knights', theme: 'crown', code: '王冠借我一天 · 一',
    commander: '吟游诗人', quote: '陛下出城一天，我从酒馆找了三个替身。马都认得陛下，幸好人不一定。',
    victoryLine: '骑士把王命送到了关前。门上贴着三张告示，笔迹各不相同。',
    defeatLine: '东关还等着那道盖过印的王命。',
  },
  'level:fantasy-standin': {
    levelId: 'level:fantasy-standin', theme: 'crown', code: '王冠借我一天 · 二',
    commander: '幻术师', quote: '我今天替陛下挨了十七箭。第三个替身上哪儿去了？',
    victoryLine: '援军带来了一封请柬。第三个替身明早登基，今晚先给国王办葬礼。',
    defeatLine: '最后一道门倒下时，满城的替身一起摘了王冠。',
  },
  'level:fantasy-funeral': {
    levelId: 'level:fantasy-funeral', theme: 'crown', code: '王冠借我一天 · 三',
    commander: '暗夜死灵法师', quote: '陛下，今早我只复活了一位。那边致悼词的，又是谁？',
    victoryLine: '国王亲自谢过了来宾。此后每逢巡营，诗人只准替他看马。',
    defeatLine: '悼词终于念完了。台下再没有人站起来反驳。',
  },
  /* ── 新手教学（4 关） ── */
  'level:tutorial-basics': {
    levelId: 'level:tutorial-basics',
    theme: 'bronze',
    code: '军校课目 · 0-1',
    commander: '陈教头',
    quote: '先把民兵推过中线。敲开城门后，得有人进城接管，才算真正拿下这座城。',
    tip: FIRST_CAPTURE,
    victoryLine: '攻城、入城、重建，你已经会了。接下来可以去渡口接敌，也可以留营练习远程协同。',
    defeatLine: '集中兵力逐个击破，不要分兵冒进，重整一次即可过关。',
  },
  'level:tutorial-crossing': {
    levelId: 'level:tutorial-crossing',
    theme: 'bronze',
    code: '军校课目 · 0-2',
    commander: '陈教头',
    quote: '河谷不好强渡。先让近战占住树林和丘陵顶住正面，弓手在后排隔格射击。',
    tip: '森林与丘陵提供额外护甲；远程隔格输出不触发近战反击。',
    victoryLine: '借助掩体和射程差以少胜多，基础战术已经成型。',
    defeatLine: '不要让弓手暴露在最前排，先用近战卡住地形再推进。',
  },
  'level:tutorial-build': {
    levelId: 'level:tutorial-build',
    theme: 'bronze',
    code: '军校课目 · 0-3',
    commander: '陈教头',
    quote: '战线拉长后单靠后方产兵来不及。带建造单位在要道起塔筑营，把补给压到前线。',
    tip: '选中建造单位并在 2 格内落位起建，工地投入足够建造点数即完工。',
    victoryLine: '前线据点立稳，进攻纵深就打开了。最后一课看经济与补给。',
    defeatLine: '建造消耗整回合且施工单位脆弱，注意派兵护卫工地。',
  },
  'level:tutorial-supply': {
    levelId: 'level:tutorial-supply',
    theme: 'bronze',
    code: '军校课目 · 0-4',
    commander: '陈教头',
    quote: '持久战拼的是每回合进账。把农民和伐木工派到对应地形与河岸，让钱滚起来。',
    tip: '农民宜站平原、伐木工宜站森林，临水还可获得额外贸易金币。',
    victoryLine: '四课结业。行军、地形、建造与经济全部到位，可以出征了。',
    defeatLine: '先铺开经济单位稳住收入，再借资金优势持续出兵压制。',
  },

  /* ── 主线第 1 章：青铜（1-1 ~ 1-2） ── */
  'level:main-ford': {
    levelId: 'level:main-ford',
    theme: 'bronze',
    code: '边关急报 · 1-1',
    commander: '林校尉',
    quote: '一伙不明武装截断了商路。桥上只能过一个人，咱们在哪儿接敌？',
    tip: FORD_OBJECTIVE + '。点顶栏目标可定位桥口和弓手。',
    victoryLine: '渡口已经夺回，但这伙人的兵械制式绝非普通流寇。',
    defeatLine: '再试一次，看看敌人下一步能碰到谁。',
  },
  'level:main-counter': {
    levelId: 'level:main-counter',
    theme: 'bronze',
    code: '战地简报 · 1-2',
    commander: '林校尉',
    quote: '对面护甲厚、阵型密，拿轻步兵硬撞只会白白折损。算清交换比再动手。',
    tip: '攻击前查看伤害预览：先用远程压低血线，再派近战补刀可免吃反击。',
    victoryLine: '换血干净利落。斥候回报，东面出现了更大股的铁甲部队。',
    defeatLine: '出手前核对反击数值，避免残血单位在近战中被反杀。',
  },

  /* ── 主线第 2 章：铁器（2-1 ~ 2-4） ── */
  'level:main-ch2-recon': {
    levelId: 'level:main-ch2-recon',
    theme: 'iron',
    code: '军情急电 · 2-1',
    commander: '周参将',
    quote: '前线大雾弥漫，隐约可见重甲铁骑调动。先探清敌军部署，切勿一头扎进埋伏。',
    tip: '派高视野轻骑前出开雾，主力保持紧凑阵型，随时互相掩护。',
    victoryLine: '敌情已查明。前方分出强攻城关与固守城门两条战线，由你择一推进。',
    defeatLine: '探雾切忌单兵孤进，步步推进拉开视野后再接战。',
  },
  'level:main-ch2-assault': {
    levelId: 'level:main-ch2-assault',
    theme: 'iron',
    code: '攻坚令 · 2-2a',
    commander: '周参将',
    quote: '这支突击队没有后方城池，折损一人便少一人。收拢队列，一次把城关拿下来。',
    tip: '避免分兵添油，先清外围散兵，再集中全队火力一次破城。',
    victoryLine: '城关已夺回，前线士气稳住，下一步直指敌军双城防线。',
    defeatLine: '我方无城补兵，切忌零散送人，合兵一路稳步压上。',
  },
  'level:main-ch2-hold': {
    levelId: 'level:main-ch2-hold',
    theme: 'iron',
    code: '死守令 · 2-2b',
    commander: '周参将',
    quote: '敌军主力正朝城门压来，身后就是补给线。依托城防撑住攻势，别让防线裂开。',
    tip: '借城池与有利地形轮换前排，残血单位退后修整，持续拖垮攻势。',
    victoryLine: '城门守住了。敌军锐气已泄，可以转入正面推进。',
    defeatLine: '守城重在稳住产兵与前排轮换，不要追出掩体过深。',
  },
  'level:main-ch2-duel': {
    levelId: 'level:main-ch2-duel',
    theme: 'iron',
    code: '战地简报 · 2-3',
    commander: '周参将',
    quote: '两座铁器城隔野对峙。注意：他们一直盯着我们的科技，每升一次时代都会引来骑兵截杀。',
    tip: '权衡先出兵还是先升时代，升级前先在城周留好应对敌方骑兵的防线。',
    victoryLine: '双城对峙告捷，敌方残部退回了大本营，准备发动总攻。',
    defeatLine: '升级时代会立刻引来东北角骑兵增援，务必攒足防线再升。',
  },
  'level:main-ch2-stronghold': {
    levelId: 'level:main-ch2-stronghold',
    theme: 'iron',
    code: '总攻密电 · 2-4',
    commander: '周参将',
    quote: '城南站着他们的首领「无声者」，外围有三层守军护卫。斩首目标，其余守军自会瓦解。',
    tip: '本关仅以击杀无声者判胜；先借长弓清掉外围守军，必要时先占城补兵再合围。',
    victoryLine: '无声者伏诛，大本营瓦解。但缴获的箱子里竟发现了成批火药与火铳……',
    defeatLine: '直接扑向无声者会陷入三层守军夹击，先逐层清理外围或夺城补给。',
  },

  /* ── 主线第 3 章：火器（3-1 ~ 3-4） ── */
  'level:main-ch3-contact': {
    levelId: 'level:main-ch3-contact',
    theme: 'gunpowder',
    code: '火线急电 · 3-1',
    commander: '沈提督',
    quote: '对面列出了火枪与火炮。旧式重甲在平地上硬冲只会被破甲齐射打穿，换种打法。',
    tip: '利用森林与丘陵缩短接敌距离，同时尽快升级城市换装火器兵种。',
    victoryLine: '顶住了第一波火器攻势。前方出现强攻阵地与扼守河桥两条路线。',
    defeatLine: '避免在开阔平地承受火枪齐射，善用掩体与高机动单位贴近。',
  },
  'level:main-ch3-assault': {
    levelId: 'level:main-ch3-assault',
    theme: 'gunpowder',
    code: '破阵密令 · 3-2a',
    commander: '沈提督',
    quote: '敌军阵地前沿布满火炮交叉火力，正面硬啃代价太大。从侧翼切入，先拔炮位再破城。',
    tip: '用高机动骑兵绕侧切入敌炮射程盲区，瓦解远程火力网。',
    victoryLine: '敌方炮阵已毁，正面防线打开缺口。',
    defeatLine: '切勿放任敌炮在后排持续溅射，优先集火或绕后清除炮兵。',
  },
  'level:main-ch3-hold-bridge': {
    levelId: 'level:main-ch3-hold-bridge',
    theme: 'gunpowder',
    code: '扼守急电 · 3-2b',
    commander: '沈提督',
    quote: '石桥是敌方重炮过河的唯一通道。把交叉火力架在河岸，绝不放敌军站稳桥头。',
    tip: '控制桥头两侧掩体，利用狭窄通道集火先头过桥的破阵单位。',
    victoryLine: '敌军被死死压回对岸，两翼可以转入合围。',
    defeatLine: '保住桥头两侧远程阵地，优先点杀准备强渡的重甲与火炮。',
  },
  'level:main-ch3-two-cities': {
    levelId: 'level:main-ch3-two-cities',
    theme: 'gunpowder',
    code: '双线军报 · 3-3',
    commander: '沈提督',
    quote: '南北两线同时吃紧，平摊兵力只会两边失守。一翼依托地形固守，集中主力速拔另一城。',
    tip: '不要两线平均派兵，先合力打下一座城即可迅速逆转经济与兵力。',
    victoryLine: '双线皆捷。一名敌方信使正携带密件向东逃窜，立刻组织追击。',
    defeatLine: '集中主力尽快拔除其中一座敌城，破局后再回防另一翼。',
  },
  'level:main-ch3-chase': {
    levelId: 'level:main-ch3-chase',
    theme: 'gunpowder',
    code: '追击电报 · 3-4',
    commander: '沈提督',
    quote: '敌方信使护甲极厚，正沿中线向东突围，南北山口还会持续涌出援军。截住他，别让他越界。',
    tip: '骠骑负责绕前堵路，火枪的破甲是击杀信使的主力输出，臼炮用溅射清理山口援军。',
    victoryLine: '信使被截杀在边境前。远方烟囱林立，钢铁与蒸汽的防线已在眼前。',
    defeatLine: '信使抵达最东端即告失败，务必让骠骑提早绕到东侧卡位拖延。',
  },

  /* ── 主线第 4 章：蒸汽（4-1 ~ 4-4） ── */
  'level:main-ch4-contact': {
    levelId: 'level:main-ch4-contact',
    theme: 'steam',
    code: '蒸汽前哨 · 4-1',
    commander: '顾总督',
    quote: '对面投入了蒸汽装甲车与重炮。普通步兵难以破防，必须用破甲火力集中拆解。',
    tip: '高护甲单位减伤明显，优先调配穿甲重炮与多段火力协同集火。',
    victoryLine: '第一波装甲攻势已被打退，前方铁骑突袭与护厂守卫两线急待支援。',
    defeatLine: '不要用低攻轻步兵硬磨高甲单位，优先保护并投入破甲主力。',
  },
  'level:main-ch4-iron-riders': {
    levelId: 'level:main-ch4-iron-riders',
    theme: 'steam',
    code: '突袭密令 · 4-2a',
    commander: '顾总督',
    quote: '敌方装甲纵队推进极快，不能等他们压进腹地。抢占高地，在半道截断这支机动部队。',
    tip: '预判高速单位的突进路径，提前在要道布好反甲火力，护住后排远程。',
    victoryLine: '装甲纵队被拦腰截断，通往油港的陆上走廊已经畅通。',
    defeatLine: '提防敌方高速装甲绕后贴脸，前排卡住通道保护后排输出。',
  },
  'level:main-ch4-hold-iron': {
    levelId: 'level:main-ch4-hold-iron',
    theme: 'steam',
    code: '固防令 · 4-2b',
    commander: '顾总督',
    quote: '铁厂掌控着前线的军械产出，绝不能丢。依托工事构建纵深防线，顶住这轮强攻。',
    tip: '不要把全部兵力压在最外圈，留出预备队补防并优先清除攻城火力。',
    victoryLine: '铁厂保全无恙，充足的蒸汽装备足以支撑下一阶段夺取油港。',
    defeatLine: '分层布防、及时轮换残血单位，优先击毁威胁城防的敌方重炮。',
  },
  'level:main-ch4-oil-port': {
    levelId: 'level:main-ch4-oil-port',
    theme: 'steam',
    code: '港湾作战 · 4-3',
    commander: '顾总督',
    quote: '油港维系着敌方铁甲舰队的燃料供应。水陆协同拿下岸上枢纽，切断港湾补给。',
    tip: '留意岸防炮与水面舰艇的跨岸火力，先夺岸上据点再压缩港湾空间。',
    victoryLine: '油港易手！但上游急报：敌方巨舰「船督」正沿河西进，直扑我方滨海双城。',
    defeatLine: '清理岸边视野、提防水面舰艇的远程压制，水陆同步推进。',
  },
  'level:main-ch4-iron-dock': {
    levelId: 'level:main-ch4-iron-dock',
    theme: 'steam',
    code: '决战电报 · 4-4',
    commander: '顾总督',
    quote: '敌方旗舰「船督」正从河道上游西进，专攻城防，一轮齐射便能重创蒸汽城。在它砸塌双城前击沉它。',
    tip: '船督会先逼近南岸东城再转向西城；岸上火力与河面铁甲舰同步集火，两座城全毁即败。',
    victoryLine: '船督沉没在河湾里，双城得以保全。但上游浓烟未散，更大的风暴仍在后头。',
    defeatLine: '别被护航炮艇分散火力，利用滨海双城持续补船与重火力，集中击沉船督。',
  },

  /* ── 第五章　第二声汽笛 ── */
  'level:main-ch5-valley': {
    levelId: 'level:main-ch5-valley',
    theme: 'mechanized',
    code: '谷口电报 · 5-1',
    commander: '斥候',
    quote: '沉船的油漂上了岸。两道新车辙，一道向北，一道向南。',
    victoryLine: '线穿过河床，在对岸分了岔。一队去找接线房，一队回城换防。',
    defeatLine: '炮手只看得见五格，炮弹却能落到第七格。',
  },
  'level:main-ch5-cross': {
    levelId: 'level:main-ch5-cross',
    theme: 'mechanized',
    code: '渡口电报 · 5-2a',
    commander: '队长',
    quote: '突击队认得暗号，接线得靠工程师。',
    tip: '每船可载两队，每轮只能装或卸一队。',
    victoryLine: '线路里传来两声汽笛。第一声很远，第二声就在工厂里。',
    defeatLine: '听筒里只剩下河水声。',
  },
  'level:main-ch5-watch': {
    levelId: 'level:main-ch5-watch',
    theme: 'mechanized',
    code: '换防电报 · 5-2b',
    commander: '斥候',
    quote: '北路已经交火。第三轮南路来兵，第七轮提防城侧。',
    victoryLine: '接防的守军带来一张停产令。签发的城，就在长桥东头。',
    defeatLine: '接防队赶到时，城头已换了旗。',
  },
  'level:main-ch5-works': {
    levelId: 'level:main-ch5-works',
    theme: 'mechanized',
    code: '厂区电报 · 5-3',
    commander: '队长',
    quote: '桥头的机器停了，东城的烟囱却还在冒烟。',
    tip: '配电房每座值 180 金。两座全拆，援军过桥。',
    victoryLine: '停产令底下没有签名，只有两座号令塔的呼号。有人从湖那头指挥。',
    defeatLine: '长桥那头，厂房的灯一盏盏灭了。',
  },
  'level:main-ch5-ring': {
    levelId: 'level:main-ch5-ring',
    theme: 'mechanized',
    code: '湖区电报 · 5-4',
    commander: '斥候',
    quote: '头一声汽笛，炮口垂了下去。第二声，北岸的督战车动了。',
    victoryLine: '斥候从督战车的残骸里取出一卷录音。“另一边最后一间工厂开起来那天，也响过两声汽笛。别让他们再开……”',
    defeatLine: '城门失守了。湖上又响了两声汽笛。',
  },

  /* ── 第六章　最后一间工厂（信息化） ── */
  'level:main-ch6-blindspot': {
    levelId: 'level:main-ch6-blindspot',
    theme: 'info',
    code: '频段截获 · 6-1',
    commander: '信号官',
    quote: '过河之后全是加密频道。南北两座雷达站把整条山谷罩死了，防空营就蹲在雷达前面。',
    tip: '电子战机半径 3 格可大幅削弱敌防空与护甲；隐身战机与特种部队可绕切防空盲区。',
    victoryLine: '屏幕黑了。两道航线同时露出来：北边是峡谷空降走廊，南边是敌军的炮兵引导网。',
    defeatLine: '防空导弹锁定了我们的编队。先用电子战机压制，或从雷达盲区切入。',
  },
  'level:main-ch6-airlift': {
    levelId: 'level:main-ch6-airlift',
    theme: 'info',
    code: '空降简报 · 6-2a',
    commander: '空勤队长',
    quote: '峡谷没桥，北坡那条窄道挤满了反坦克伏兵。重型运输机一趟就能把特种和工程兵送到对面中继站。',
    tip: '打掉 K3 变电箱会瞬间瘫痪峡谷东岸的防空火力；也可以借电子战机压制后直接强行空投。',
    victoryLine: '中继站接通了。海面上的加密信标全部显形，海峡对面就是他们的补给基地。',
    defeatLine: '运输机一旦中弹，舱内人员会一同损失。先清理或压制落点附近的防空营。',
  },
  'level:main-ch6-jamming': {
    levelId: 'level:main-ch6-jamming',
    theme: 'info',
    code: '前指电报 · 6-2b',
    commander: '信号官',
    quote: '对面两座引导所一直在给炮兵和战机报点。要么顶住七轮攻势，要么直接推上去把两座引导所砸哑。',
    tip: '每摧毁一座引导所可获 180 金并切断后续增援波次；两座全毁将立刻提前获胜。',
    victoryLine: '电台里只剩白噪声。截获的最后一段坐标，指向海峡东岸的海空联防基地。',
    defeatLine: '别让敌军贴近河岸城防，优先拦截空中威胁并借桥梁阻滞重甲。',
  },
  'level:main-ch6-triad': {
    levelId: 'level:main-ch6-triad',
    theme: 'info',
    code: '联合作战 · 6-3',
    commander: '联合参谋',
    quote: '海峡中岛立着他们的海空协调所，两艘导弹驱逐舰正在海峡巡弋。把预警机推上去，海空陆一起破阵。',
    tip: '预警机半径 3 格内友军攻击 +25%；打掉中岛协调所可获 260 金并在中岛空降特种先遣队。',
    victoryLine: '东岸基地降旗了。穿过港后的山道，我们听见了最后一间工厂的机器轰鸣。',
    defeatLine: '让预警机在安全距离为驱逐舰和攻击机提供增益，先夺制空权再推过长桥。',
  },
  'level:main-ch6-factory': {
    levelId: 'level:main-ch6-factory',
    theme: 'info',
    code: '总厂终战 · 6-4',
    commander: '信号官',
    quote: '终于找到它了——「最后一间工厂」。正面硬拆主控核心，或者切断东西两座频率节点让它无损停机。',
    tip: '频率节点存活时工厂会定时装配增援；每拔除一座节点不仅加 180 金，还会反冲核心 60 点耐久。',
    victoryLine: '主控核心在火光中坍塌，机器停了。灰烬里只剩半截烧焦的磁带——第二声汽笛再也不会响了。',
    defeatLine: '自动化产线淹没了南岸防线。尽早拔除两翼频率节点或集中空地火力直击核心。',
  },

  /* ── 无双章节 ── */
  'level:musou-lone-scout': {
    levelId: 'level:musou-lone-scout',
    theme: 'musou',
    code: '无双战令 · 01',
    commander: '骁骑校尉',
    quote: '孤骑突阵，这一战靠以战养战。收割残血攒够赏金，尽早推进进化链形成压制。',
    tip: '无双单位击杀可获金币与连斩收益，优先收割残血并尽早升级进化。',
    victoryLine: '孤骑破阵，初具锋芒。下一战双渡口敌军密度更高。',
    defeatLine: '避免在未进化前扎入敌群中心，借助地形卡位逐个收割。',
  },
  'level:musou-twin-crossings': {
    levelId: 'level:musou-twin-crossings',
    theme: 'musou',
    code: '无双战令 · 02',
    commander: '骁骑校尉',
    quote: '南北双渡口都有敌军压来。守住桥头收割先头部队，趁势完成关键阶位进化。',
    tip: '卡住窄口减少同时接敌数量，及时用战利品金币点出高阶形态。',
    victoryLine: '双渡口敌军尽数击溃，行军路线已清空。',
    defeatLine: '留意血线与反击损耗，适时利用进化补强生存与清场能力。',
  },
  'level:musou-desert-command': {
    levelId: 'level:musou-desert-command',
    theme: 'musou',
    code: '无双战令 · 03',
    commander: '骁骑校尉',
    quote: '敌军在沙丘后方设了指挥大营，远程火力密集。先拆远程威胁，再直取中军。',
    tip: '善用沙丘与掩体规避远程齐射，尽快进化高阶形态提高容错。',
    victoryLine: '大漠指挥营已破，敌军退守石港。',
    defeatLine: '不要顶着成片远程硬吃伤害，先点杀脆皮远程单位滚起雪球。',
  },
  'level:musou-stone-harbor': {
    levelId: 'level:musou-stone-harbor',
    theme: 'musou',
    code: '无双战令 · 04',
    commander: '骁骑校尉',
    quote: '石港重兵云集，后段还会有终末波次强攻。前中期稳住血线，留好余地迎战总攻。',
    tip: '为终末波次预留血量与卡位地形，靠高阶连斩迅速清场。',
    victoryLine: '石港守军全线溃退，前方就是龙谷。',
    defeatLine: '中段注意控血与站位，终末波次刷新前先退守易守地形。',
  },
  'level:musou-dragon-vale': {
    levelId: 'level:musou-dragon-vale',
    theme: 'musou',
    code: '无双战令 · 05',
    commander: '骁骑校尉',
    quote: '龙谷集结了精锐与巨龙。算清每回合进化与技能冷却，在终末波次前站稳阵脚。',
    tip: '合理衔接技能爆发与连斩收割，先清高威胁辅兵再集火巨龙。',
    victoryLine: '龙谷告捷。循着山路，就能望见石关。',
    defeatLine: '合理分配每回合赏金与走位，避免在终末波次到来前陷入重围。',
  },
  'level:musou-stonefall': {
    levelId: 'level:musou-stonefall',
    theme: 'musou',
    code: '无双战令 · 06',
    commander: '守关校尉',
    quote: '山上备了两堆滚石。等他们挤进来。',
    victoryLine: '石关的尘土散了。山下有盏灯，正等着人来接。',
    defeatLine: '落石只砸峡道中段。派一人留在城边接应。',
  },
  'level:musou-lantern': {
    levelId: 'level:musou-lantern',
    theme: 'musou',
    code: '无双战令 · 07',
    commander: '渡口船娘',
    quote: '岸上认钟，海上认灯。天亮以前，别让这盏灯灭了。',
    victoryLine: '东港亮了。山那边也传来钟声，听着却不对劲。',
    defeatLine: '护航舰也能去敲钟，灯船可以走南线。',
  },
  'level:musou-eclipse': {
    levelId: 'level:musou-eclipse',
    theme: 'musou',
    code: '无双战令 · 08',
    commander: '守夜人',
    quote: '北岭有两顶王冠。只落下一顶，钟就会把它唤回去。',
    victoryLine: '两顶王冠并排躺在草里。这一次，天真的亮了。',
    defeatLine: '先分头削弱双王，留好两次出手。',
  },

  'level:musou-drum': {
    levelId: 'level:musou-drum',
    theme: 'musou',
    code: '无双战令 · 09',
    commander: '破阵校尉',
    quote: '鼓声一停，我们就从正门走进去。',
    victoryLine: '最后一面鼓滚下了山坡。江上有人接过鼓槌，敲响船舷。',
    defeatLine: '撕开盾垒后，留一人看住两侧山道。',
  },
  'level:musou-whale': {
    levelId: 'level:musou-whale',
    theme: 'musou',
    code: '无双战令 · 10',
    commander: '老舵手',
    quote: '海面上有两条白线。那是锚缆，顺着找。',
    victoryLine: '白鲸沉到了港底。岸上的铁轨却还在震。',
    defeatLine: '先选好火船的去路。留下弩兵，岸上的敌人会直扑望潮台。',
  },
  'level:musou-steel': {
    levelId: 'level:musou-steel',
    theme: 'musou',
    code: '无双战令 · 11',
    commander: '南站调度员',
    quote: '三条轨道，听起来却像同一台机器。',
    victoryLine: '铁轨终于安静下来。南站亮起了通行的绿灯。',
    defeatLine: '重壳在中路，炮架在东，炉心在西。拆一层，向下一条路转移火力。',
  },

  /* ── 收容章节（C-1 ～ C-5b） ── */
  'level:containment-01-evac': {
    levelId: 'level:containment-01-evac',
    theme: 'containment',
    code: 'Site-19 密电 · C-1',
    commander: 'O5-简报员',
    quote: '站点发生收容失效，高危异常正在逼近。不要按常规交火硬拼——优先护送人员撤出。',
    tip: '先读清异常体的触发规则，规避致命机制，尽快护送目标抵达撤离区。',
    victoryLine: '撤离窗口已关闭，现场观测数据安全回传。',
    defeatLine: '异常体不遵循常规战损逻辑，核对触发条件后再规划撤离路径。',
  },
  'level:containment-02-wax': {
    levelId: 'level:containment-02-wax',
    theme: 'containment',
    code: 'Site-19 密电 · C-2',
    commander: 'O5-简报员',
    quote: '增殖蜡像会自我复制并同化破防单位，且场上仅剩 1 只时彻底锁血——挨打、毒烧都不掉血。地图东北角有一把东西，也许能破它。',
    tip: '先控数量、把局面做成只剩一只，再去拿法棍，用它补最后一刀。',
    victoryLine: '全部增殖蜡像已被杀光，站点收容状态恢复稳定。',
    defeatLine: '别让受伤的守军落单，否则会被蜡像化变成新的蜡像。最后一只蜡像锁血，普通手段打不动它。',
  },
  'level:containment-03-aircandy': {
    levelId: 'level:containment-03-aircandy',
    theme: 'containment',
    code: 'Site-19 密电 · C-3',
    commander: 'O5-简报员',
    quote: '城边有两样东西：一颗糖，一个瓶子。它们不是摆设——捡起来，用起来。奇想的兵正从东北方向压过来，靠普通兵硬扛扛不住。',
    tip: '把糖和药瓶拿在手里，别让它们在地上放着。',
    victoryLine: '守住了。站点收容状态恢复稳定。',
    defeatLine: '收容物摆在你手边，不用它，就只能硬扛奇想兵。',
  },
  'level:containment-04-pool': {
    levelId: 'level:containment-04-pool',
    theme: 'containment',
    code: 'Site-19 密电 · C-4',
    commander: 'O5-简报员',
    quote: '城东多了一片血红色的池子。它在自己往外长——别让你的兵在池子上过夜，也看着它别长到城下来。',
    tip: '站在池子上的地面单位，回合结束会死；走过再走出来就没事。池子没人喂就会变多。',
    victoryLine: '守住了。血池没有吞掉这座城。',
    defeatLine: '池子会自己长，没人喂它就一圈一圈往外扩。别把自己的兵留在池子上过夜。',
  },
  'level:containment-05a-halving': {
    levelId: 'level:containment-05a-halving',
    theme: 'containment',
    code: 'Site-19 密电 · C-5a',
    commander: 'O5-简报员',
    /* 2026-12-31 用户：简报只描述现状，不教怎么处理（「攒着不花会被砍半」这类提示删掉） */
    quote: '世界换了一套规矩：每方回合开始、收入结算之后，手里的资源会减半。敌我两边都一样。',
    victoryLine: '守住了。',
    defeatLine: '城没守住。',
  },
  'level:containment-05b-dawntime': {
    levelId: 'level:containment-05b-dawntime',
    theme: 'containment',
    code: 'Site-19 密电 · C-5b',
    commander: 'O5-简报员',
    /* 照 C-5a：简报只描述现状，不教怎么处理 */
    quote: '太阳升起来了。不在城里、不在建筑上的兵，每回合都会被晒掉一半。晒死的会就地变成凝胶团块，去拆城。',
    victoryLine: '太阳落山了',
    defeatLine: '城没了。',
  },
  'level:containment-07-eel': {
    levelId: 'level:containment-07-eel',
    theme: 'containment',
    code: 'Site-19 密电 · C-7',
    commander: 'O5-简报员',
    quote: '把密钥运载器送到右上角的小岛。浅滩贴着巨型海鳗过——别让运载器离开现实稳定锚的光环。',
    victoryLine: '送到了。海鳗还在海里，但没拦住我们。',
    defeatLine: '运载器没送到。',
  },
  'level:containment-08-lizard': {
    levelId: 'level:containment-08-lizard',
    theme: 'containment',
    code: 'Site-19 密电 · C-8',
    commander: 'O5-简报员',
    quote: '红蓝两方夹着一只不灭孽蜥。蓝方就在它边上，会去打它；它每死一次就翻倍复活、被打得越多越耐打。别让它一直打下去——守到第 30 轮。',
    victoryLine: '守住了。孽蜥还在，但它没把我们拖垮。',
    defeatLine: '没守住。',
  },
  'level:containment-06-chicken': {
    levelId: 'level:containment-06-chicken',
    theme: 'containment',
    code: 'Site-19 密电 · C-6',
    commander: 'O5-简报员',
    quote: '两只否决人类在东北角扎了窝。它们会下卵，卵会孵出来，死了也会留下卵。',
    victoryLine: '否决人类清干净了。',
    defeatLine: '没压住，否决人类还在。',
  },
};

export function briefingForLevel(levelId?: string | null): CampaignBriefing | null {
  if (!levelId) return null;
  return BRIEFINGS[levelId] ?? null;
}

/** 章末救援和强攻留下不同的证词。结算页直接显示，避免剧情卡被结算遮住。 */
export function briefingVictoryLine(briefing: CampaignBriefing, fired?: readonly string[]): string {
  if (briefing.levelId === 'level:fantasy-nests' && fired?.includes('slain')) {
    return '两枚爪印落在签收单上。信封里还多了一柄断剑。';
  }
  if (briefing.levelId === 'level:main-ch5-ring' && fired?.includes('silence')) {
    return '第二声汽笛没有响。车长推开舱盖。“我见过另一边。他们开动最后一间工厂的那天，也响过两声。”车里的报话机还在叫他的名字。';
  }
  if (briefing.levelId === 'level:main-ch6-factory' && fired?.includes('full-shutdown')) {
    return '东西双频同步熄灭，总厂一盏盏暗了下来。主控台吐出最后一份完整档案：原来两声汽笛从来不是进攻号，而是有人在另一边按下的停机锁。';
  }
  return briefing.victoryLine;
}

export function allCampaignBriefings(): readonly CampaignBriefing[] {
  return Object.values(BRIEFINGS);
}

export interface BriefingOverlayController {
  show(briefing: CampaignBriefing, levelName: string, onDismiss?: () => void): void;
  hide(silent?: boolean): void;
  isOpen(): boolean;
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

export function createCampaignBriefingOverlay(host: HTMLElement): BriefingOverlayController {
  const doc = host.ownerDocument;
  let el: HTMLElement | null = null;
  let dismissCb: (() => void) | undefined;

  function hide(silent = false): void {
    if (!el) return;
    el.remove();
    el = null;
    const cb = dismissCb;
    dismissCb = undefined;
    if (!silent) cb?.();
  }

  function show(briefing: CampaignBriefing, levelName: string, onDismiss?: () => void): void {
    if (el) el.remove();
    dismissCb = onDismiss;
    const card = doc.createElement('aside');
    card.className = `campaign-briefing theme-${briefing.theme}`;
    card.setAttribute('role', 'region');
    card.setAttribute('aria-label', '战前军情简报');
    card.dataset.levelId = briefing.levelId;
    card.innerHTML = `
      <div class="cb-portrait">${portraitSvgOf(briefing.theme)}</div>
      <div class="cb-main">
        <div class="cb-top">
          <span class="cb-code">${esc(briefing.code)}</span>
          <strong class="cb-name">${esc(levelName)}</strong>
          <span class="cb-who">· ${esc(briefing.commander)}</span>
        </div>
        <p class="cb-quote">“${esc(briefing.quote)}”</p>
        <div class="cb-foot">
          ${briefing.tip ? `<span class="cb-tip">战术提点：${esc(briefing.tip)}</span>` : ''}
          <button class="btn btn-sm btn-primary cb-go" type="button" data-briefing="dismiss">受命出征</button>
        </div>
      </div>
      <button class="cb-close" type="button" data-briefing="dismiss" title="收起简报" aria-label="收起简报">×</button>
    `;
    card.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('[data-briefing="dismiss"]')) {
        ev.stopPropagation();
        hide();
      }
    });
    host.appendChild(card);
    el = card;
  }

  return {
    show,
    hide,
    isOpen: () => Boolean(el && el.isConnected),
  };
}
