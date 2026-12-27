/**
 * 测试服同源 `localStorage` 命名空间隔离。
 *
 * 当正式服（`/`）与测试服（`/<beta-slug>/`）部署在同一 IP / 域名下时，
 * 浏览器会共享同一份 `window.localStorage`。若不隔离，测试服里开启的
 * 装甲时代 / 城郭与物料 / 肉鸽 2.0 存档或设置会直接覆盖正式服玩家档案。
 *
 * 做法：在测试服启动最早期，仅对 `window.localStorage` 实例代理
 * `getItem / setItem / removeItem / key / clear / length`，自动读写
 * `warchess-beta::` 前缀键；`clear()` 只清理测试服前缀键，绝不触碰正式服数据。
 */

import { isBetaChannel } from './channel.ts';

export const BETA_STORAGE_PREFIX = 'warchess-beta::';

const INSTALLED = Symbol.for('warchess.betaStorageIsolated');

/**
 * 为指定窗口安装测试服 `localStorage` 前缀隔离（幂等）。
 * 正式服下为空操作；传入 `force = true` 供单测在无编译常量环境下验证隔离逻辑。
 */
export function installBetaStorageIsolation(
  win: (Window & Record<PropertyKey, unknown>) | undefined = typeof window !== 'undefined'
    ? (window as unknown as Window & Record<PropertyKey, unknown>)
    : undefined,
  force = false,
): boolean {
  if (!force && !isBetaChannel()) return false;
  if (!win) return false;
  if (win[INSTALLED]) return true;

  let target: Storage;
  try {
    target = win.localStorage;
    if (!target) return false;
  } catch {
    return false;
  }

  const proto = Object.getPrototypeOf(target) as Storage | null;
  if (!proto) return false;

  const origGet = proto.getItem;
  const origSet = proto.setItem;
  const origRemove = proto.removeItem;
  const origKey = proto.key;
  const origClear = proto.clear;
  const origLengthDesc = Object.getOwnPropertyDescriptor(proto, 'length');

  if (typeof origGet !== 'function' || typeof origSet !== 'function' || typeof origRemove !== 'function') {
    return false;
  }

  const listBetaRawKeys = (store: Storage): string[] => {
    const n = origLengthDesc?.get ? Number(origLengthDesc.get.call(store)) : 0;
    const out: string[] = [];
    for (let i = 0; i < n; i++) {
      const k = origKey.call(store, i);
      if (typeof k === 'string' && k.startsWith(BETA_STORAGE_PREFIX)) out.push(k);
    }
    return out;
  };

  Object.defineProperty(proto, 'getItem', {
    configurable: true,
    writable: true,
    value(this: Storage, key: string): string | null {
      if (this === target) return origGet.call(this, `${BETA_STORAGE_PREFIX}${String(key)}`);
      return origGet.call(this, key);
    },
  });

  Object.defineProperty(proto, 'setItem', {
    configurable: true,
    writable: true,
    value(this: Storage, key: string, value: string): void {
      if (this === target) {
        origSet.call(this, `${BETA_STORAGE_PREFIX}${String(key)}`, String(value));
        return;
      }
      origSet.call(this, key, value);
    },
  });

  Object.defineProperty(proto, 'removeItem', {
    configurable: true,
    writable: true,
    value(this: Storage, key: string): void {
      if (this === target) {
        origRemove.call(this, `${BETA_STORAGE_PREFIX}${String(key)}`);
        return;
      }
      origRemove.call(this, key);
    },
  });

  if (typeof origKey === 'function') {
    Object.defineProperty(proto, 'key', {
      configurable: true,
      writable: true,
      value(this: Storage, index: number): string | null {
        if (this === target) {
          const keys = listBetaRawKeys(this);
          const hit = keys[index];
          return hit ? hit.slice(BETA_STORAGE_PREFIX.length) : null;
        }
        return origKey.call(this, index);
      },
    });
  }

  if (typeof origClear === 'function') {
    Object.defineProperty(proto, 'clear', {
      configurable: true,
      writable: true,
      value(this: Storage): void {
        if (this === target) {
          for (const raw of listBetaRawKeys(this)) origRemove.call(this, raw);
          return;
        }
        origClear.call(this);
      },
    });
  }

  if (origLengthDesc?.get) {
    const rawLen = origLengthDesc.get;
    Object.defineProperty(proto, 'length', {
      configurable: true,
      get(this: Storage): number {
        if (this === target) return listBetaRawKeys(this).length;
        return Number(rawLen.call(this));
      },
    });
  }

  win[INSTALLED] = true;
  return true;
}
