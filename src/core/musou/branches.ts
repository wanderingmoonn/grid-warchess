/**
 * 无双守城的进化树。每个节点只列亲自设计的下一阶，空子树就是终点。
 * 不同开局可以复用整条路线，但同一棵树内不能合流。
 * 因而兵种 ID 就能确定剩余选择，撤回和读档无需额外维护分支锁。
 */
export interface EvolutionBranch {
  type: string;
  role: string;
  children: EvolutionBranch[];
}

function branch(type: string, role: string, ...children: EvolutionBranch[]): EvolutionBranch {
  return { type, role, children };
}

const pursuit = branch('ind_trenchraider', '潜行突袭',
  branch('mod_paratrooper', '快速穿插',
    branch('cnt_specops', '潜行连射')));
const precision = branch('gp_culverin', '远射破甲',
  branch('ind_railwaygun', '远程压制',
    branch('mod_atgun', '先攻破甲',
      branch('cnt_atgm', '直线破甲'))));
const rapid = branch('musketeer', '连射路线',
  branch('mg', '三连射',
    branch('hmg', '四连射',
      branch('musou_gatling', '密集扫射'))));

const knight = branch('knight', '骑兵突击',
  branch('hussar', '装甲路线',
    branch('armoredcar', '机动连射',
      branch('tank', '重甲推进', branch('ct_tank', '重甲推进')),
      branch('musou_raider', '游击连射', branch('musou_recon', '高速连射')))),
  branch('gp_dragoon', '机动远攻', pursuit));

const scout = branch('scout', '侦察',
  knight,
  branch('med_horsearcher', '远程火力',
    branch('gp_rocket', '范围轰击',
      branch('ind_howitzer', '远程轰击',
        branch('artillery', '远程轰击',
          branch('cnt_mlrs', '广域轰击')))),
    precision));

const archer = branch('archer', '射击',
  branch('longbow', '远距牵制',
    branch('mortar', '范围轰击',
      branch('ind_trenchmortar', '远程溅射',
        branch('mod_heavy_mortar', '重炮溅射',
          branch('ct_howitzer', '范围轰击')))),
    branch('gp_sharpshooter', '潜行游击', pursuit)),
  branch('crossbow', '破甲射击', rapid, precision));

const spearman = branch('spearman', '守备',
  branch('halberdier', '前线守备',
    branch('rifleman', '步兵突击',
      branch('commando', '潜行突袭',
        branch('ct_infantry', '远射突击'))),
    branch('ind_flamethrower', '近距溅射',
      branch('mod_spg', '机动轰击',
        branch('cnt_sph', '重炮轰击')))),
  rapid);

const nodes = new Map<string, EvolutionBranch>();
function index(node: EvolutionBranch): void {
  if (nodes.get(node.type) === node) return;
  if (nodes.has(node.type)) throw new Error(`无双进化树重复定义：${node.type}`);
  nodes.set(node.type, node);
  node.children.forEach(index);
}
[scout, archer, spearman].forEach(index);

export function defenseBranch(type: string): EvolutionBranch | undefined {
  return nodes.get(type);
}
