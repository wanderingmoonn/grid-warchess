import { guard, place } from './level-tools.ts';
import {
  mission,
  zone,
  escort,
  protect,
  event,
  lost,
  none,
  enter,
  active,
  rush,
  reinforcements,
  avoid,
  challenge,
} from './fantasy-common.ts';

const north = zone('D3', 'E5'),
  south = zone('E10', 'F12'),
  exit = zone('O6', 'P9');
export const fantasyKnights = mission({
  key: 'knights',
  volume: '王冠借我一天',
  name: '借来的骑士',
  era: 4,
  rows: [
    'ffh..^^^.h..^^^f',
    '.f....h....f..^.',
    '...f.....h....f.',
    'h...........^..h',
    '......^^^^^..h..',
    'f....^^^^^^^....',
    '.f..^^^^^h^.....',
    '....^^^h^^^.....',
    'h....^^^^^...h..',
    '......^^^..f...f',
    '..f.........h...',
    '.f...h...h....^.',
    '..h....f...h.^^^',
    'ff..h^^^^.fff^^^',
  ],
  brief: '我方回合开始时，国王身边 2 格的精英骑兵晋升。送一名皇家骑兵到东关，保护国王。',
  deploy: {
    A: [
      place('royal-king', 'B6'),
      place('elite-cavalry', 'E4'),
      place('elite-cavalry', 'F11'),
      place('ranger', 'D7'),
      place('swordsman', 'G11'),
    ],
    B: [
      guard('swordsman', 'I4', 2, { patrolTo: 'G3' }),
      guard('ranger', 'L4', 2, { patrolTo: 'J4' }),
      place('wolf-rider', 'K11', 'chaser'),
      guard('orc-grunt', 'M10', 3, { patrolTo: 'J10' }),
      guard('minotaur', 'N7', 3, { patrolTo: 'L8' }),
      guard('elf-archer', 'O8', 2),
    ],
  },
  goals: [escort('royal-cavalry', exit, '皇家骑兵'), protect('royal-king', '国王')],
  challenges: [
    challenge('camps', '两营都到', '皇家骑兵出关前，国王须亲自到过南北两营。', '国王巡两营', {
      kind: 'requireEvents',
      ids: ['north', 'south'],
    }),
    challenge(
      'vets',
      '不失老兵',
      '精英骑兵和皇家骑兵均不可阵亡。',
      '两骑都要活',
      avoid('fallen', '骑兵无损', '骑兵已阵亡'),
    ),
    challenge('ambush', '山隘伏击', '首次晋升时，两条山道各出现一队伏兵。', '授勋触发伏兵', {
      kind: 'clearWithModifier',
    }),
  ],
  events: [
    event('north', enter('A', north, 'royal-king'), '国王巡视了北营。'),
    event('south', enter('A', south, 'royal-king'), '国王巡视了南营。'),
    event(
      'fallen',
      { all: [active('vets'), { any: [lost('A', 'elite-cavalry'), lost('A', 'royal-cavalry')] }] },
      '有一副马鞍空了。',
    ),
    event(
      'ambush',
      { all: [active('ambush'), { not: none('A', 'royal-cavalry') }] },
      '山隘中传来两声号响。',
      reinforcements(rush('wolf-rider', 'J3'), rush('elite-cavalry', 'J12')),
    ),
    event('no-riders', { all: [none('A', 'elite-cavalry'), none('A', 'royal-cavalry')] }, '两名骑兵都已阵亡。', {
      kind: 'win',
      seat: 'B',
    }),
  ],
});
