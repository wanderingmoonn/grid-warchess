import { guard, place } from './level-tools.ts';
import { mission, zone, escort, protect, event, none, enter, fired, recede, challenge } from './fantasy-common.ts';

const north = zone('F3', 'G3'),
  south = zone('F11', 'G11'),
  exit = zone('P6', 'Q8');
export const fantasyBells = mission({
  key: 'bells',
  volume: '恶龙的急件',
  name: '分头签收',
  era: 3,
  rows: [
    'ff.h..f.~~~.hh.^^',
    '.f....f.===...f..',
    '...h....~~~.f..ff',
    '......h.~~~...h..',
    'h..^^^..~~~h...f.',
    '.f......~~~.fh...',
    '........~~~......',
    '......f.~~~...h..',
    '...^^^..~~~..f.f.',
    '.f......~~~.fh...',
    '..h.....~~~...hf.',
    '......f.~~~..^..f',
    'hff.h..~~~~ff.^^.',
  ],
  brief: '把吟游诗人送到东岸。南北两铃都响过，河心的石路就会升起。',
  deploy: {
    A: [place('slime-boss', 'C7'), place('bard', 'A7'), place('ranger', 'B5'), place('wolf-rider', 'B9')],
    B: [
      guard('swordsman', 'H2', 2, { patrolTo: 'M2' }),
      guard('goblin-spearthrower', 'H10', 2, { patrolTo: 'H8' }),
      guard('ranger', 'M7', 2, { patrolTo: 'M5' }),
      guard('swordsman', 'O8', 2, { patrolTo: 'N9' }),
      guard('orc-grunt', 'N3', 2, { patrolTo: 'P5' }),
    ],
  },
  goals: [escort('bard', exit, '诗人'), protect('bard', '吟游诗人')],
  challenges: [
    challenge('chime', '双铃齐响', '在我方同一回合首次敲响南北两铃。', '同轮', {
      kind: 'sameTurnEvents',
      first: 'first-bell',
      last: 'causeway',
    }),
    challenge('whole', '分合自如', '让史莱姆牢大完成一次裂殖和聚合，再送诗人进终点。', '聚合后再抵达', {
      kind: 'requireEvents',
      ids: ['merged'],
    }),
    challenge(
      'duet',
      '二人上路',
      '仅史莱姆牢大和诗人出发，7 轮内送达。',
      '双人 · 7 轮内',
      { kind: 'maxRounds', max: 7 },
      { removePlayerUnits: [{ type: 'ranger' }, { type: 'wolf-rider' }] },
    ),
  ],
  events: [
    event('north', enter('A', north), '北铃响了。'),
    event('south', enter('A', south), '南铃响了。'),
    event('first-bell', { any: [fired('north'), fired('south')] }, '水下传来一声闷响。'),
    event(
      'causeway',
      { all: [fired('north'), fired('south')] },
      recede(zone('I7', 'K7'), 'plain'),
      '石路升起，能过河了。',
    ),
    event('split', { not: none('A', 'slime-giant') }, '一张签收单递到四只手里。'),
    event('merged', { all: [fired('split'), { not: none('A', 'slime-boss') }] }, '人齐了。签收单也齐了。'),
  ],
});
