/**
 * 战役指挥官战前简报与过关评语演出（覆盖新手教学 / 主线 1~4 章 / 无双 / 收容全 28 关）。
 *
 * 设计原则：
 * - 非阻塞羊皮纸军情电报浮条，挂在棋盘上方偏左，**绝不加整屏遮罩**，玩家可边读边观察棋盘布阵；
 * - 玩家执行第一步操作或点击关闭后自动优雅收起，不打扰中局，不阻断自动化测试；
 * - 内置 6 套矢量指挥官徽章肖像（青铜 / 铁器 / 火器 / 蒸汽 / 无双 / 收容），零外链图片体积。
 */

import { FIRST_CAPTURE, FORD_OBJECTIVE } from '../core/level-objective.ts';
export type BriefingTheme = 'bronze' | 'iron' | 'gunpowder' | 'steam' | 'musou' | 'containment';

export interface CampaignBriefing {
  levelId: string;
  theme: BriefingTheme;
  code: string;
  commander: string;
  quote: string;
  tip: string;
  victoryLine: string;
  defeatLine: string;
}

const PORTRAITS: Record<BriefingTheme, string> = {
  bronze: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-b" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#d4a359"/><stop offset="100%" stop-color="#7c5324"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#2d2419" stroke="url(#cb-b)" stroke-width="2"/><path d="M13 15 L22 10 L31 15 V25 C31 31 22 35 22 35 C22 35 13 31 13 25 Z" fill="url(#cb-b)" opacity=".92"/><path d="M22 12 V33 M15 20 H29" stroke="#2d2419" stroke-width="1.8"/></svg>`,
  iron: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-i" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#475569"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#1e2430" stroke="url(#cb-i)" stroke-width="2"/><path d="M14 25 C14 15 17 11 22 10 C27 11 30 15 30 25 L27 32 H17 Z" fill="url(#cb-i)"/><path d="M16 22 H28 M22 13 V29" stroke="#1e2430" stroke-width="2"/><path d="M22 6 L24.5 11 H19.5 Z" fill="#dc2626"/></svg>`,
  gunpowder: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#9a3412"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#261c17" stroke="url(#cb-g)" stroke-width="2"/><path d="M12 30 L30 12 M32 30 L14 12" stroke="#e2e8f0" stroke-width="2.6" stroke-linecap="round"/><circle cx="22" cy="22" r="6" fill="url(#cb-g)"/><circle cx="22" cy="22" r="2.2" fill="#fff7ed"/></svg>`,
  steam: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-s" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#78350f"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#1e2229" stroke="url(#cb-s)" stroke-width="2"/><circle cx="22" cy="22" r="9.5" fill="none" stroke="url(#cb-s)" stroke-width="3.2" stroke-dasharray="4 3"/><circle cx="22" cy="22" r="4.5" fill="#94a3b8"/></svg>`,
  musou: `<svg viewBox="0 0 44 44" aria-hidden="true"><defs><linearGradient id="cb-m" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f87171"/><stop offset="100%" stop-color="#991b1b"/></linearGradient></defs><circle cx="22" cy="22" r="20" fill="#291214" stroke="#f59e0b" stroke-width="2"/><path d="M22 9 L26 20 L35 22 L26 25 L22 35 L18 25 L9 22 L18 20 Z" fill="url(#cb-m)" stroke="#fde68a" stroke-width="1"/></svg>`,
  containment: `<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" fill="#111318" stroke="#eab308" stroke-width="2"/><circle cx="22" cy="22" r="11" fill="none" stroke="#eab308" stroke-width="1.8" stroke-dasharray="10 5"/><circle cx="22" cy="22" r="4.2" fill="#ef4444"/><path d="M22 10 V16 M12 28 L17 25 M32 28 L27 25" stroke="#eab308" stroke-width="2" stroke-linecap="round"/></svg>`,
};

export function portraitSvgOf(theme: BriefingTheme): string {
  return PORTRAITS[theme];
}

const BRIEFINGS: Record<string, CampaignBriefing> = {
  /* ── 新手教学（4 关） ── */
  'level:tutorial-basics': {
    levelId: 'level:tutorial-basics',
    theme: 'bronze',
    code: '军校课目 · 0-1',
    commander: '陈教头',
    quote: '别怕阵仗大。先把你手下的民兵推过中线，敲开对面城门，战场规矩一战便懂。',
    tip: FIRST_CAPTURE,
    victoryLine: '干得漂亮！走位与攻城已得要领，下一课见识地形与弓手。',
    defeatLine: '先稳住阵脚，把兵力集中打同一目标，再试一次就能拿下。',
  },
  'level:tutorial-crossing': {
    levelId: 'level:tutorial-crossing',
    theme: 'bronze',
    code: '军校课目 · 0-2',
    commander: '陈教头',
    quote: '莽夫只在平地硬撞，良将先抢林丘再架弓弦。把弓手护在后面，敌人连边都摸不到。',
    tip: '树林与丘陵能提供高额减伤，远程单位隔格输出不吃近战反击。',
    victoryLine: '进退有度！借地势以少胜多，你已经摸到战棋的精髓了。',
    defeatLine: '别让弓手孤身冲在最前面，前排卡住地形就能轻松过关。',
  },
  'level:tutorial-build': {
    levelId: 'level:tutorial-build',
    theme: 'bronze',
    code: '军校课目 · 0-3',
    commander: '陈教头',
    quote: '光靠老本打不远，战线拉长就得就地起营垒。带工兵在要道立起前线据点吧。',
    tip: '选中建造单位点选空地起建筑，把补给与火力直接压到前线。',
    victoryLine: '前线据点一立，整片战局就活了。最后一课教你算经济账。',
    defeatLine: '注意给工兵留出保护空间，筑好工事再稳步推进。',
  },
  'level:tutorial-supply': {
    levelId: 'level:tutorial-supply',
    theme: 'bronze',
    code: '军校课目 · 0-4',
    commander: '陈教头',
    quote: '兵马未动，粮草先行。把会干活的单位派到富饶地块上，源源不断的金币就是胜机。',
    tip: '城池与采集单位每回合自动产金，先攒经济再暴兵压垮对手。',
    victoryLine: '结业合格！四课全通，从现在起这支大军正式交给你统率。',
    defeatLine: '先把经济采集铺开，资金跟上之后兵力优势自然碾压对面。',
  },

  /* ── 主线第 1 章：青铜（1-1 ~ 1-2） ── */
  'level:main-ford': {
    levelId: 'level:main-ford',
    theme: 'bronze',
    code: '边关急报 · 1-1',
    commander: '林校尉',
    quote: '一伙来路不明的武装占了渡口，封死了商路。守住桥头别让他们长驱直入！',
    tip: FORD_OBJECTIVE + '。让民兵堵住桥口，弓手留在后排。',
    victoryLine: '渡口夺回来了！但这伙人的兵器规制绝非寻常流寇。',
    defeatLine: '切忌在开阔地分兵迎敌，紧守桥头逐个消耗对方。',
  },
  'level:main-counter': {
    levelId: 'level:main-counter',
    theme: 'bronze',
    code: '战地简报 · 1-2',
    commander: '林校尉',
    quote: '对面甲厚兵精，拿民兵往上硬怼只会白白送命。算清克制与交换比，打七寸！',
    tip: '攻击前留意战损预览：先远程削血、再用高攻单位补刀可免受反击。',
    victoryLine: '漂亮的换血与集火！前沿斥候已在东面发现了他们的铁甲主力。',
    defeatLine: '多看攻击预览里的反击伤害，避免残血单位被对面一刀反杀。',
  },

  /* ── 主线第 2 章：铁器（2-1 ~ 2-4） ── */
  'level:main-ch2-recon': {
    levelId: 'level:main-ch2-recon',
    theme: 'iron',
    code: '军情急电 · 2-1',
    commander: '周参将',
    quote: '雾里藏着重甲铁骑与未知旗号。前出侦察摸清敌情，莫中了伏兵的口袋阵。',
    tip: '善用高视野轻骑探雾，发现主力前保持阵型紧凑以便互相照应。',
    victoryLine: '敌踪已明！前方分出城关强攻与城门固守两条战线，由你定夺。',
    defeatLine: '探雾切忌冒进太深，步步为营拉出视野再接战。',
  },
  'level:main-ch2-assault': {
    levelId: 'level:main-ch2-assault',
    theme: 'iron',
    code: '攻坚令 · 2-2a',
    commander: '周参将',
    quote: '城关易守难攻，但只要敲掉城头火力、推上重甲与攻城器，铁壁也能撕开缺口！',
    tip: '优先清除城周护卫，集中攻城单位连续打击同一城墙面。',
    victoryLine: '城关易手！我军士气大振，直逼敌方双城防线。',
    defeatLine: '攻城忌讳添油战术，攒足一波完整编队同时压上城下。',
  },
  'level:main-ch2-hold': {
    levelId: 'level:main-ch2-hold',
    theme: 'iron',
    code: '死守令 · 2-2b',
    commander: '周参将',
    quote: '敌军精锐倾巢来扑，城门后就是补给线。哪怕只剩最后一座箭楼，也绝不能退半步！',
    tip: '依托城防与有利地形轮换前排，残血单位退后补给，拖垮敌军攻势。',
    victoryLine: '城门巍然不动！敌军锋芒已挫，轮到我们吹响反攻号角。',
    defeatLine: '守城重在保住核心主力与产兵节奏，别追出掩体太远。',
  },
  'level:main-ch2-duel': {
    levelId: 'level:main-ch2-duel',
    theme: 'iron',
    code: '决战前奏 · 2-3',
    commander: '周参将',
    quote: '两座重镇隔野相望，谁先控住中线财源、抢先升阶兵种，谁就握住战局命脉。',
    tip: '兼顾产兵节奏与城市升级，形成兵种代差就能一举奠定胜势。',
    victoryLine: '双城之争大获全胜！敌酋退守老巢，铁器篇章最后一战就在眼前。',
    defeatLine: '稳住前几回合经济产出，不要在无把握的拉锯战中耗光兵力。',
  },
  'level:main-ch2-stronghold': {
    levelId: 'level:main-ch2-stronghold',
    theme: 'iron',
    code: '总攻密电 · 2-4',
    commander: '周参将',
    quote: '那就是他们的大本营！全军合围，彻底拔除这股盘踞边疆的铁甲势力！',
    tip: '多路并进牵制守军，保护高价值重装与远程输出持续消耗堡垒。',
    victoryLine: '大本营告破！然而战利品里竟出现了闻所未闻的黑火药火铳……',
    defeatLine: '大本营守备森严，先拔除外围据点断其援兵再合围主城。',
  },

  /* ── 主线第 3 章：火器（3-1 ~ 3-4） ── */
  'level:main-ch3-contact': {
    levelId: 'level:main-ch3-contact',
    theme: 'gunpowder',
    code: '火线急电 · 3-1',
    commander: '沈提督',
    quote: '硝烟四起！对面列出了齐射火铳与铜炮，旧式冷兵器正面对冲会瞬间被打穿！',
    tip: '善用掩体与高机动单位贴近火器阵线，同时尽早升级我方火药兵种。',
    victoryLine: '顶住了第一轮硝烟齐射！前方再度出现强攻与断桥两条战路。',
    defeatLine: '别在平地上排着队吃火枪齐射，利用树林丘陵拉近接战距离。',
  },
  'level:main-ch3-assault': {
    levelId: 'level:main-ch3-assault',
    theme: 'gunpowder',
    code: '破阵密令 · 3-2a',
    commander: '沈提督',
    quote: '正面防线密布火炮交叉火力，硬冲必损折惨重。找准侧翼空档，敲掉炮阵再破城！',
    tip: '用高机动部队绕侧切入炮兵盲区，瓦解远程火力网。',
    victoryLine: '铜炮阵地化作焦土！正面防线已被我军彻底撕裂。',
    defeatLine: '切勿放任敌方火炮白嫖，优先集火或绕后处理远程炮位。',
  },
  'level:main-ch3-hold-bridge': {
    levelId: 'level:main-ch3-hold-bridge',
    theme: 'gunpowder',
    code: '扼守急电 · 3-2b',
    commander: '沈提督',
    quote: '石桥是敌军重炮过河的唯一通路。把防线钉死在河岸，绝不放一门敌炮过河！',
    tip: '在河岸架设远程交叉火力，让过桥敌军在狭窄通道内进退维谷。',
    victoryLine: '敌军被死死摁在河对岸！全军已做好两路夹击准备。',
    defeatLine: '守住桥头两侧掩体，优先点杀准备登岸的破阵单位。',
  },
  'level:main-ch3-two-cities': {
    levelId: 'level:main-ch3-two-cities',
    theme: 'gunpowder',
    code: '双线军报 · 3-3',
    commander: '沈提督',
    quote: '两张嘴同时吃兵吞饷，顾此失彼必遭反噬。稳住一翼、重拳凿穿另一翼！',
    tip: '避免两线平均用力，一翼依托地形节俭防守，另一翼集中火力速战速决。',
    victoryLine: '双线皆捷！溃逃的敌方指挥部正往海港方向撤离，全速追击！',
    defeatLine: '先集中兵力拔掉其中一座城，就能瞬间扭转经济与兵力劣势。',
  },
  'level:main-ch3-chase': {
    levelId: 'level:main-ch3-chase',
    theme: 'gunpowder',
    code: '追击电报 · 3-4',
    commander: '沈提督',
    quote: '敌军残部企图携火器图纸撤离！快马加鞭截断退路，别让他们跑进蒸汽铁厂！',
    tip: '高移速骑兵与轻装部队抢占前路隘口，主力紧随其后完成合围。',
    victoryLine: '火器篇章圆满收官！远处烟囱林立，钢铁与蒸汽的时代正滚滚而来。',
    defeatLine: '留意敌军撤离动向，优先派快兵卡位拖住核心目标。',
  },

  /* ── 主线第 4 章：蒸汽（4-1 ~ 4-4） ── */
  'level:main-ch4-contact': {
    levelId: 'level:main-ch4-contact',
    theme: 'steam',
    code: '蒸汽前哨 · 4-1',
    commander: '顾总督',
    quote: '铁甲轰鸣，蒸汽机车与重炮已开上战场！旧式木盾挡不住钢板，以铁还铁！',
    tip: '高甲单位减伤惊人，善用穿甲重炮与协同集火撕开装甲防线。',
    victoryLine: '铁甲来潮已被击退！前方铁骑突袭与护厂守卫两条战线亟待支援。',
    defeatLine: '不要用低攻轻步兵硬刮高甲目标，优先调配破甲主力。',
  },
  'level:main-ch4-iron-riders': {
    levelId: 'level:main-ch4-iron-riders',
    theme: 'steam',
    code: '突袭密令 · 4-2a',
    commander: '顾总督',
    quote: '敌方装甲纵队机动极快。以快打快、抢占制高点，把这群鞍上铁骑拦腰截断！',
    tip: '预判高移速单位的突进路线，提前布好反骑/反甲火力带。',
    victoryLine: '铁骑纵队全线溃散！通往油港的陆上走廊已经打通。',
    defeatLine: '保护好后排远程不被高速单位直接贴脸偷袭。',
  },
  'level:main-ch4-hold-iron': {
    levelId: 'level:main-ch4-hold-iron',
    theme: 'steam',
    code: '固防令 · 4-2b',
    commander: '顾总督',
    quote: '铁厂日夜不停铸造军械，绝不能落入敌手！顶住这波机械化强攻，援军就在路上。',
    tip: '依托要塞工事构建纵深防线，优先点杀威胁建筑的攻城火力。',
    victoryLine: '铁厂炉火不熄！充足的钢铁军械将支持我们直取油港。',
    defeatLine: '切忌把所有防线都压在最外圈，留好预备队及时补缺口。',
  },
  'level:main-ch4-oil-port': {
    levelId: 'level:main-ch4-oil-port',
    theme: 'steam',
    code: '港湾作战 · 4-3',
    commander: '顾总督',
    quote: '油港掌控着整支铁甲舰队的燃料命脉！水陆协同拿下港口，彻底断绝敌军补给！',
    tip: '留意岸防炮与水陆衔接要道，先夺取岸上枢纽再压制港湾。',
    victoryLine: '油港升起我方旗帜！敌方旗舰正试图逃出铁坞，最后的追捕开始了！',
    defeatLine: '切莫忽视水上或岸边远程单位的跨岸压制，先清理视野再推进。',
  },
  'level:main-ch4-iron-dock': {
    levelId: 'level:main-ch4-iron-dock',
    theme: 'steam',
    code: '决战电报 · 4-4',
    commander: '顾总督',
    quote: '敌方钢铁巨舰就在铁坞深处！集中全军最猛烈的炮火，绝不让它驶入公海！',
    tip: '抢占封锁航道的关键据点，持续集火核心目标，别被护卫杂兵拖住脚步。',
    victoryLine: '钢铁巨舰沉没于铁坞！四章主线全部克复，你的威名响彻大陆！',
    defeatLine: '盯紧旗舰路线，用重炮与主力编队提前封锁出港通道。',
  },

  /* ── 无双章节（5 关） ── */
  'level:musou-lone-scout': {
    levelId: 'level:musou-lone-scout',
    theme: 'musou',
    code: '无双战令 · 01',
    commander: '骁骑校尉',
    quote: '孤骑入万军！每一次斩敌都能累积战意进化，打穿敌阵、一路升阶成神！',
    tip: '无双单位击杀可获金币与进化链，优先收割残血触发连斩滚雪球。',
    victoryLine: '孤骑破阵，初露无双锋芒！下一战双渡口敌军更加汹涌。',
    defeatLine: '别贪刀深入敌群中心，利用地形卡位逐个收割进化。',
  },
  'level:musou-twin-crossings': {
    levelId: 'level:musou-twin-crossings',
    theme: 'musou',
    code: '无双战令 · 02',
    commander: '骁骑校尉',
    quote: '双渡口敌军如潮涌来，正是练兵刷阶的绝佳猎场！卡住渡口，一夫当关！',
    tip: '尽早点出进化节点，属性质变后就能在桥头大杀四方。',
    victoryLine: '双桥染赤，无人能挡你一合之威！',
    defeatLine: '控制好血线与进化时机，及时利用升级补强生存能力。',
  },
  'level:musou-desert-command': {
    levelId: 'level:musou-desert-command',
    theme: 'musou',
    code: '无双战令 · 03',
    commander: '骁骑校尉',
    quote: '黄沙百战，敌军在沙丘后建起了指挥大营。顶住围攻，斩将夺旗！',
    tip: '优先清理高威胁远程，保住无双主力血量直取中军。',
    victoryLine: '大漠挥戈，敌营土崩瓦解！',
    defeatLine: '多利用沙丘掩体规避远程齐射，攒够资金尽快进化高阶形态。',
  },
  'level:musou-stone-harbor': {
    levelId: 'level:musou-stone-harbor',
    theme: 'musou',
    code: '无双战令 · 04',
    commander: '骁骑校尉',
    quote: '石港重兵云集，最后一波强敌更是倾巢而出。挺过狂澜，方称真无双！',
    tip: '为终末波次预留血量与走位空间，善用满级连斩清场。',
    victoryLine: '石港血战竟被你一人镇压！龙谷终极试炼已在前方等待。',
    defeatLine: '中段注意控血，终末波次到来前先抢占易守难攻的有利地形。',
  },
  'level:musou-dragon-vale': {
    levelId: 'level:musou-dragon-vale',
    theme: 'musou',
    code: '无双终章 · 05',
    commander: '骁骑校尉',
    quote: '龙谷绝境，群雄与巨龙皆在此候战。亮出你的终极形态，写下不朽战歌！',
    tip: '把握进化与技能爆发窗口，连斩清杂同时集火核心强敌。',
    victoryLine: '龙谷封神！五关无双全部登顶，天下再无敌手！',
    defeatLine: '合理分配每回合进化资源，切忌在终末波次前过早陷入重围。',
  },

  /* ── 收容章节（2 关） ── */
  'level:containment-01-evac': {
    levelId: 'level:containment-01-evac',
    theme: 'containment',
    code: 'Site-19 密电 · 容-1',
    commander: 'O5-简报员',
    quote: '站点发生收容失效，高危异常正在逼近。不要逞强硬拼——把幸存人员活着撤出去！',
    tip: '仔细阅读异常体规则，避开致命机制，优先护送核心单位抵达撤离区。',
    victoryLine: '撤离窗口顺利关闭，珍贵的现场观测数据已传回基金会总部。',
    defeatLine: '面对收容物切忌按常规战棋硬换血，看清它的触发条件再规划路线。',
  },
  'level:containment-02-wax': {
    levelId: 'level:containment-02-wax',
    theme: 'containment',
    code: 'Site-19 密电 · 容-2',
    commander: 'O5-简报员',
    quote: '只剩一只时它会免疫伤害。守住距离，别让它同化值守人员。',
    tip: '交接前先清理复制体，值守结束后还可以亲自收尾。',
    victoryLine: '异常扩散已被彻底遏制，收容状态恢复为 Safe。干得非常冷静。',
    defeatLine: '切勿让残血单位落单被同化，集火逐个点杀阻止滚雪球。',
  },
};

export function briefingForLevel(levelId?: string | null): CampaignBriefing | null {
  if (!levelId) return null;
  return BRIEFINGS[levelId] ?? null;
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
          <span class="cb-tip">战术提点：${esc(briefing.tip)}</span>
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
