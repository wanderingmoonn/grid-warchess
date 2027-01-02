/**
 * 「借兵还将」地址直达入口：仅在 `?borrow` 或 `#borrow` 时接管页面，平时零开销。
 */
import { installBetaStorageIsolation } from '../core/beta-storage.ts';

installBetaStorageIsolation();

const params = new URLSearchParams(window.location.search);
const wantBorrow = params.has('borrow') || window.location.hash === '#borrow';

if (wantBorrow) {
  void import('./mount.ts').then((mod) => mod.openBorrowLoan());
}
