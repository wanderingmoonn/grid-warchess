import { PROFILE_KEY, emptyProfile, parseProfile, type RogueProfile } from '../core/roguelike/profile.ts';
import { RUN_KEY, parseRun, type RunState } from '../core/roguelike/run-state.ts';
import { canonicalGearId, isPermitItem } from '../core/roguelike/items.ts';

export const ROGUE_PROGRESS_KEY = 'warchess:rogue:progress:v1';
export const ROGUE_BACKUP_KEY = 'warchess:rogue:backup:v1';

export interface RogueProgress {
  profile: RogueProfile;
  run: RunState | null;
}

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

function decode(profileRaw: string | null, runRaw: string | null): RogueProgress {
  const profile = parseProfile(profileRaw);
  const run = parseRun(runRaw, profile.nextSerial, [...profile.barracks, ...profile.fallen]);
  // 老战中档只剩两份独立队列，沿用留守者在前的旧布局，分别保留原顺序。
  if (run?.zoneId && !profile.raidOrder) {
    profile.raidOrder = [...profile.barracks, ...run.roster].map(u => u.uid!);
  }
  if (run?.nextSerial) profile.nextSerial = Math.max(profile.nextSerial, run.nextSerial);
  return { profile, run };
}

// 不经普通写档的备份步骤，存储已满时也能清档。最后移除主档，避免回落到旧键。
export function clearRogueProgress(storage: Pick<Storage, 'removeItem'>): void {
  for (const key of [ROGUE_BACKUP_KEY, PROFILE_KEY, RUN_KEY, ROGUE_PROGRESS_KEY]) storage.removeItem(key);
}

export function loadRogueProgress(storage: StorageAccess): RogueProgress {
  const raw = storage.getItem(ROGUE_PROGRESS_KEY);
  if (raw === null) return decode(storage.getItem(PROFILE_KEY), storage.getItem(RUN_KEY));
  try {
    const saved = JSON.parse(raw);
    return decode(JSON.stringify(saved?.profile), JSON.stringify(saved?.run));
  } catch {
    return { profile: emptyProfile(), run: null };
  }
}

// 本地读档允许逐字段修复。备份和外部导入必须保证清洗不会悄悄丢数据。
function sameFields(input: unknown, clean: unknown): boolean {
  if (input === clean) return true;
  if (!input || !clean || typeof input !== 'object' || typeof clean !== 'object' ||
    Array.isArray(input) !== Array.isArray(clean)) return false;
  return Object.entries(input).every(([key, value]) =>
    Object.hasOwn(clean, key) && sameFields(value, (clean as Record<string, unknown>)[key]));
}

// 只在新解析出的副本上迁移已发布的旧格式。物品、委托和出勤仍逐项核对，
// 不能直接拿容错读档的结果导出，否则坏兵员、坏装备可能无声消失。
function migrateTransferFields(input: RogueProgress, clean: RogueProgress): void {
  const { profile, run } = input;
  const migrateGear = (gear?: (string | null)[]) => {
    if (!Array.isArray(gear)) return;
    gear.forEach((id, i) => { if (typeof id === 'string') gear[i] = canonicalGearId(id); });
  };
  migrateGear(profile.stash);
  migrateGear(profile.discoveredItems);
  for (const list of [profile.barracks, profile.fallen, run?.roster]) {
    for (const unit of list ?? []) migrateGear(unit.gear);
  }
  for (const gear of Object.values(run?.activeRaid?.unitGear ?? {})) migrateGear(gear);

  for (const contract of profile.contracts ?? []) {
    const current = clean.profile.contracts.find(c => c.id === contract.id && c.kind === contract.kind);
    if (!current || !contract.reward) continue;
    if (contract.kind === 'recon' && !contract.minEra && contract.title === '古道侦察')
      contract.title = current.title;
    // 旧采购单的三级经验，以及旧版未完成的越档许可，按游戏读档时的同一模板升级。
    const oldExp = !contract.minEra ? 10 : contract.minEra === 3 ? 25 : 50;
    if (contract.reward.exp === undefined || (contract.kind === 'procure' && contract.reward.exp === oldExp))
      contract.reward.exp = current.reward.exp;
    if (!contract.completed && typeof contract.reward.permit === 'string' &&
        isPermitItem(contract.reward.permit) && current.reward.permit)
      contract.reward.permit = current.reward.permit;
  }
}

export function checkedRogueProgress(raw: string | null, external = false): RogueProgress | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw);
    const p = obj?.profile;
    if (!p || (p.v !== 1 && p.v !== 2) || !Object.hasOwn(obj, 'run')) return null;
    if (!['gold', 'keys', 'bestStage', 'runs', 'clears'].every(k => Number.isSafeInteger(p[k]) && p[k] >= 0)) return null;
    const progress = decode(JSON.stringify(p), JSON.stringify(obj.run));
    if (obj.run !== null && !progress.run) return null;
    migrateTransferFields(obj, progress);
    // 为旧 WRE2 补齐新增字段后仍逐字段双向校验。
    if (!Object.hasOwn(p, 'raidOrder') && progress.profile.raidOrder) p.raidOrder = progress.profile.raidOrder;
    if (!Object.hasOwn(p, 'contractRefreshes')) p.contractRefreshes = 0;
    if (!Object.hasOwn(p, 'discoveredItems')) p.discoveredItems = progress.profile.discoveredItems;
    if (!Object.hasOwn(p, 'expansions')) p.expansions = progress.profile.expansions;
    if (!sameFields({ ...obj, profile: { ...p, v: 2 } }, progress)) return null;
    if (external && (p.v !== 2 || !sameFields(progress, obj))) return null;
    return progress;
  } catch {
    return null;
  }
}

function previousSnapshot(storage: Pick<Storage, 'getItem'>) {
  const raw = storage.getItem(ROGUE_PROGRESS_KEY);
  if (raw !== null) return checkedRogueProgress(raw);
  const profile = storage.getItem(PROFILE_KEY);
  const run = storage.getItem(RUN_KEY);
  if (!profile && !run) return null;
  return checkedRogueProgress('{"profile":' + (profile ?? JSON.stringify(emptyProfile())) + ',"run":' + (run ?? 'null') + '}');
}

/** 区分没有远征档与原始数据受损，导入时不能把后者视为空档。 */
export function rogueForTransfer(storage: Pick<Storage, 'getItem'>): RogueProgress | undefined {
  const saved = previousSnapshot(storage);
  if (saved) return saved;
  if ([ROGUE_PROGRESS_KEY, PROFILE_KEY, RUN_KEY].some(k => storage.getItem(k) !== null))
    throw new Error('本机远征档无法完整读取，已保留原档');
  return undefined;
}

export function storeRogueProgress(storage: StorageAccess, progress: RogueProgress): void {
  const raw = JSON.stringify(decode(JSON.stringify(progress.profile), JSON.stringify(progress.run)));
  const previous = previousSnapshot(storage);
  if (previous) storage.setItem(ROGUE_BACKUP_KEY, JSON.stringify(previous));
  storage.setItem(ROGUE_PROGRESS_KEY, raw);
}

export function restoreRogueBackup(storage: StorageAccess): RogueProgress | null {
  const progress = checkedRogueProgress(storage.getItem(ROGUE_BACKUP_KEY));
  if (progress) storeRogueProgress(storage, progress);
  return progress;
}

function crc32(bytes: Uint8Array): string {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

function base64url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function exportRogueCode(progress: RogueProgress): string {
  const normalized = decode(JSON.stringify(progress.profile), JSON.stringify(progress.run));
  const bytes = new TextEncoder().encode(JSON.stringify(normalized));
  return 'WRE2:' + base64url(bytes) + ':' + crc32(bytes);
}

export function importRogueCode(code: string): { ok: true; progress: RogueProgress } | { ok: false; reason: string } {
  try {
    const match = /^WRE2:([\w-]+):([\da-fA-F]{8})$/.exec(code.trim());
    if (!match) return { ok: false, reason: '存档码格式或版本错误' };
    const binary = atob(match[1].replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    if (base64url(bytes) !== match[1] || crc32(bytes) !== match[2].toLowerCase()) {
      return { ok: false, reason: '存档校验失败，请检查复制是否完整' };
    }
    const progress = checkedRogueProgress(new TextDecoder('utf-8', { fatal: true }).decode(bytes), true);
    if (progress) return { ok: true, progress };
  } catch {
    // 非法 base64、UTF-8 或 JSON 均不进入写档流程。
  }
  return { ok: false, reason: '存档内容损坏或字段不完整' };
}
