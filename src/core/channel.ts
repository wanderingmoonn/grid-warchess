/**
 * 站点渠道与未完工内容分流（正式服 `prod` vs 测试服 `beta`）。
 *
 * 设计目标：
 *   1. 单代码库双环境构建：通过 Vite 编译期常量 `__APP_CHANNEL__` 或 Node 环境变量
 *      `WARCHESS_CHANNEL` 区分正式服与测试服，避免长期维护分叉分支导致合并漂移；
 *   2. 正式服对一般玩家隐藏未完工/实验性内容（城郭与物料、装甲时代、聚变时代、肉鸽 2.0），
 *      但仍保留规则引擎注册，确保历史存档、回放与单元测试兼容；
 *   3. 测试服全量解禁上述内容，并通过 `__APP_API_PREFIX__` 将全部 `/api/*` 请求路由至
 *      独立测试后端（独立端口与数据目录），防止测试数据污染正式服。
 */

export type AppChannel = 'prod' | 'beta';

/** 仅在测试服向玩家开放的扩展 ID（正式服隐藏，旧存档/回放引擎仍可读取） */
export const BETA_ONLY_EXPANSION_IDS = [
  'city-works',
  'armor-era7',
  'armor-era8',
] as const;

const BETA_ONLY_EXP_SET = new Set<string>(BETA_ONLY_EXPANSION_IDS);

let testChannelOverride: AppChannel | null = null;
let testApiPrefixOverride: string | null = null;

function envVar(name: string): string | undefined {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  return g.process?.env?.[name];
}

/** 当前运行渠道：默认 `prod`，测试服构建或 `WARCHESS_CHANNEL=beta` 返回 `beta`。 */
export function appChannel(): AppChannel {
  if (testChannelOverride !== null) return testChannelOverride;
  if (typeof __APP_CHANNEL__ === 'string' && (__APP_CHANNEL__ === 'beta' || __APP_CHANNEL__ === 'prod')) {
    return __APP_CHANNEL__;
  }
  const g = globalThis as { __WARCHESS_TEST_CHANNEL__?: AppChannel };
  if (g.__WARCHESS_TEST_CHANNEL__ === 'beta' || g.__WARCHESS_TEST_CHANNEL__ === 'prod') {
    return g.__WARCHESS_TEST_CHANNEL__;
  }
  return envVar('WARCHESS_CHANNEL') === 'beta' ? 'beta' : 'prod';
}

export function isBetaChannel(): boolean {
  return appChannel() === 'beta';
}

/** 是否属于仅测试服开放的未完工扩展 */
export function isBetaOnlyExpansion(id: string): boolean {
  return BETA_ONLY_EXP_SET.has(id);
}

/**
 * 某扩展在当前渠道是否应对玩家隐藏：
 * - 测试服专属扩展：正式服隐藏，测试服开放；
 * - 其余扩展：沿用其自身的 `hidden` 标记（探针/内部规则始终隐藏）。
 */
export function isExpansionHidden(exp: { id: string; hidden?: boolean }): boolean {
  if (isBetaOnlyExpansion(exp.id)) return !isBetaChannel();
  return exp.hidden === true;
}

/** 肉鸽 2.0（if 线）仅在测试服开放入口（首页按钮 + `?rogue` 地址直达） */
export function isRogue2Enabled(): boolean {
  return isBetaChannel();
}

function normalizedPrefix(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed || trimmed === '/') return '';
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/** 当前站点的 API 路径前缀（正式服 `""`，测试服子路径如 `"/beta-xxxxxxxx"`）。 */
export function apiPrefix(): string {
  if (testApiPrefixOverride !== null) return normalizedPrefix(testApiPrefixOverride);
  if (typeof __APP_API_PREFIX__ === 'string') return normalizedPrefix(__APP_API_PREFIX__);
  return normalizedPrefix(envVar('WARCHESS_API_PREFIX'));
}

/** 将根相对 API 路径（如 `/api/rooms`）拼上当前渠道的子路径前缀。 */
export function apiPath(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${apiPrefix()}${p}`;
}

/** 仅供自动化测试切换渠道/前缀，业务代码禁止调用。 */
export function setChannelForTest(ch: AppChannel | null, prefix: string | null = null): void {
  testChannelOverride = ch;
  testApiPrefixOverride = prefix;
}
