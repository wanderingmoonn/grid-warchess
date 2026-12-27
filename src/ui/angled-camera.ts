export interface AngledCamera {
  topDown?: boolean;
  /** 水平方位角（弧度），默认 π/4 (45°)，支持全 360° 自由旋转 [0, 2π) */
  yaw: number;
  /** 俯仰压扁比（sin(pitch)），默认 11.3/19 ≈ 0.595，范围 [0.36, 0.92] */
  tilt: number;
}

export const halfWidth = 19;
export const halfHeight = 12.6;
export const BASE_SCALE = Math.hypot(halfWidth, halfWidth);
const DEFAULT_TILT = halfHeight / halfWidth;
const DEFAULT_Z_COS = Math.sqrt(Math.max(0.1, 1 - DEFAULT_TILT * DEFAULT_TILT));
const TAU = Math.PI * 2;
/** 战术长焦透视焦距系数：近大远小约 1.28:1，彻底消除平行边正交“近小远大”错觉，同时避免广角畸变 */
const PERSP_FOCAL_RATIO = 3.2;
const BOARD_FLOOR_REF = -13;
// High mountain groups can rise 54 units above their 25-unit base.
const BOARD_CEIL_REF = 80;

export interface PerspectiveMetrics {
  w: number;
  h: number;
  originX: number;
  originY: number;
  cx: number;
  cy: number;
  cosY: number;
  sinY: number;
  sinP: number;
  cosP: number;
  focal: number;
  camWorldX: number;
  camWorldY: number;
}

export function projectRaw(
  x: number,
  y: number,
  lift: number,
  cx: number,
  cy: number,
  cosY: number,
  sinY: number,
  sinP: number,
  cosP: number,
  focal: number,
): readonly [number, number, number] {
  const dx = x - cx;
  const dy = y - cy;
  const rx = (dx * cosY - dy * sinY) * BASE_SCALE;
  const ry = (dx * sinY + dy * cosY) * BASE_SCALE;
  const wz = lift / DEFAULT_Z_COS;
  const camDown = ry * sinP - wz * cosP;
  const camDepth = -ry * cosP - wz * sinP;
  const persp = focal === Infinity ? 1 : focal / Math.max(focal * 0.25, focal + camDepth);
  return [rx * persp, camDown * persp, persp];
}

export function computePerspectiveMetrics(cols: number, rows: number, cam: AngledCamera): PerspectiveMetrics {
  if (cam.topDown) {
    return {
      w: cols * BASE_SCALE, h: rows * BASE_SCALE,
      originX: 0, originY: 0, cx: 0, cy: 0,
      cosY: 1, sinY: 0, sinP: 1, cosP: 0, focal: Infinity,
      camWorldX: cols / 2, camWorldY: rows / 2,
    };
  }
  const cx = cols * 0.5;
  const cy = rows * 0.5;
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  const sinP = cam.tilt;
  const cosP = Math.sqrt(Math.max(0.14, 1 - sinP * sinP));
  const focal = Math.max(10, Math.max(cols, rows)) * BASE_SCALE * PERSP_FOCAL_RATIO;
  const distXY = (focal / BASE_SCALE) * cosP;
  const camWorldX = cx + distXY * sinY;
  const camWorldY = cy + distXY * cosY;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const gx of [0, cols]) {
    for (const gy of [0, rows]) {
      for (const gz of [BOARD_FLOOR_REF, BOARD_CEIL_REF]) {
        const [px, py] = projectRaw(gx, gy, gz, cx, cy, cosY, sinY, sinP, cosP, focal);
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
    }
  }
  const padX = 28;
  const padTop = 26;
  const padBot = 30;
  return {
    w: Math.ceil(maxX - minX + padX * 2),
    h: Math.ceil(maxY - minY + padTop + padBot),
    originX: padX - minX,
    originY: padTop - minY,
    cx,
    cy,
    cosY,
    sinY,
    sinP,
    cosP,
    focal,
    camWorldX,
    camWorldY,
  };
}

/** 棋盘中央一格投影到画布上的横向宽度。 */
export function angledCenterCellWidth(metrics: PerspectiveMetrics): number {
  const { cx, cy, cosY, sinY, sinP, cosP, focal } = metrics;
  const projectX = (x: number, y: number) => projectRaw(x, y, 0, cx, cy, cosY, sinY, sinP, cosP, focal)[0];
  const corners = [projectX(cx - 0.5, cy - 0.5), projectX(cx + 0.5, cy - 0.5),
    projectX(cx - 0.5, cy + 0.5), projectX(cx + 0.5, cy + 0.5)];
  return Math.max(...corners) - Math.min(...corners);
}

export const DEFAULT_ANGLED_CAMERA: Readonly<AngledCamera> = {
  yaw: Math.PI / 4,
  tilt: DEFAULT_TILT,
};

export const TOP_DOWN_CAMERA: Readonly<AngledCamera> = { yaw: 0, tilt: 1, topDown: true };

export const ANGLED_YAW_MIN = 0;
export const ANGLED_YAW_MAX = TAU;
export const ANGLED_TILT_MIN = 0.36;
export const ANGLED_TILT_MAX = 0.92;

function normalizeYaw(yaw: number): number {
  const m = yaw % TAU;
  return m < 0 ? m + TAU : m;
}

export function yawDiff(a: number, b: number): number {
  const d = Math.abs(normalizeYaw(a) - normalizeYaw(b));
  return d > Math.PI ? TAU - d : d;
}

export function clampAngledCamera(cam: Partial<AngledCamera>): AngledCamera {
  if (cam.topDown) return { ...TOP_DOWN_CAMERA };
  const yaw = typeof cam.yaw === 'number' && Number.isFinite(cam.yaw)
    ? normalizeYaw(cam.yaw)
    : DEFAULT_ANGLED_CAMERA.yaw;
  const tilt = typeof cam.tilt === 'number' && Number.isFinite(cam.tilt)
    ? Math.min(ANGLED_TILT_MAX, Math.max(ANGLED_TILT_MIN, cam.tilt))
    : DEFAULT_ANGLED_CAMERA.tilt;
  return { yaw, tilt };
}

export function angledBoardSize(cols: number, rows: number, camera?: Partial<AngledCamera>): { w: number; h: number } {
  const cam = camera ? clampAngledCamera(camera) : DEFAULT_ANGLED_CAMERA;
  const m = computePerspectiveMetrics(cols, rows, cam);
  return { w: m.w, h: m.h };
}
