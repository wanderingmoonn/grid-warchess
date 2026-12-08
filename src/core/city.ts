import { eraDef } from './config.ts';
import { setBoardTile, type BoardGrid } from './board.ts';
import type { City, GameState, MatchConfig } from './types.ts';

export function neutralFacilities(config: MatchConfig): boolean {
  return config.facilityRules === 'neutral';
}

/** 读入旧城址时保留返场资格和原 ID。 */
export function migrateRuins(s: GameState): GameState {
  if (!neutralFacilities(s.config)) return s;
  for (const city of s.cities) {
    if (city.ruined && city.owner != null) {
      city.formerOwner ??= city.owner;
      city.owner = null;
    }
  }
  for (const memory of Object.values(s.memory)) {
    for (const city of memory.cities ?? []) {
      if (city.ruined) city.owner = null;
    }
  }
  return s;
}

export function cityTiles(city: Pick<City, 'x' | 'y' | 'size'>): Array<{ x: number; y: number }> {
  const cells: Array<{ x: number; y: number }> = [];
  for (let dy = 0; dy < city.size; dy++) {
    for (let dx = 0; dx < city.size; dx++) cells.push({ x: city.x + dx, y: city.y + dy });
  }
  return cells;
}

/** 落下固定单位，并把城址的每一格指向同一个 ID。 */
export function placeCityUnit(
  board: Pick<BoardGrid, 'w' | 'tiles'>,
  site: Pick<City, 'id' | 'owner' | 'x' | 'y' | 'size' | 'era'> & { maxHp?: number; hp?: number },
): City {
  const { cityMaxHp, cityArmor } = eraDef(site.era);
  /*
   * ⚠️ **顺序有讲究**（2026-12-08）：先把 `site` 铺开、再写默认血量，
   * 但**传入的 `maxHp` 要盖住默认值**——否则关卡里写的"这座城特别硬"会被
   * 这一行的 `cityMaxHp` 冲掉，表现是"写了不生效"。
   *
   * 用户反馈 3-3「光用开局的兵冲击时代3的城市就赢了」，用逐城血量调平衡，
   * 第一次写成 `{ ...site, hp: cityMaxHp, ... }` —— 传入的 hp 被吃掉了。
   */
  const maxHp = site.maxHp ?? cityMaxHp;
  const city: City = {
    ...site,
    kind: 'city',
    hp: site.hp ?? maxHp,
    maxHp,
    armor: cityArmor,
  };
  for (const { x, y } of cityTiles(city)) {
    const index = y * board.w + x;
    const tile = board.tiles[index];
    if (tile) setBoardTile(board, index, { ...tile, terrain: 'city', cityId: city.id });
  }
  return city;
}

/** 提高城防上限时保留已结算的损伤，废墟耐久仍是零。 */
export function increaseCityMaxHp(city: City, added: number): void {
  city.maxHp += added;
  if (!city.ruined) city.hp += added;
}
