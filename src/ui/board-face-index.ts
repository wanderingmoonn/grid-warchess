export interface FaceBounds {
  l: number;
  r: number;
  t: number;
  b: number;
}

const BUCKET_SIZE = 64;

/** 同一投影场景内静态的遮挡面。编号沿用画家算法的绘制顺序。 */
export function createBoardFaceIndex(faces: readonly FaceBounds[], width: number, height: number) {
  const cols = Math.max(1, Math.ceil(width / BUCKET_SIZE));
  const rows = Math.max(1, Math.ceil(height / BUCKET_SIZE));
  const buckets: Array<number[] | undefined> = new Array(cols * rows);
  const colOf = (x: number) => Math.max(0, Math.min(cols - 1, Math.floor(x / BUCKET_SIZE)));
  const rowOf = (y: number) => Math.max(0, Math.min(rows - 1, Math.floor(y / BUCKET_SIZE)));

  for (const [order, face] of faces.entries()) {
    const firstCol = colOf(face.l);
    const lastCol = colOf(face.r);
    const lastRow = rowOf(face.b);
    for (let row = rowOf(face.t); row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        const i = row * cols + col;
        (buckets[i] ??= []).push(order);
      }
    }
  }

  return {
    overlappingAfter(box: FaceBounds, order: number): number[] {
      const firstCol = colOf(box.l);
      const lastCol = colOf(box.r);
      const lastRow = rowOf(box.b);
      const hits = new Set<number>();
      for (let row = rowOf(box.t); row <= lastRow; row++) {
        for (let col = firstCol; col <= lastCol; col++) {
          const bucket = buckets[row * cols + col];
          if (!bucket) continue;
          for (const candidate of bucket) {
            if (candidate <= order || hits.has(candidate)) continue;
            const face = faces[candidate]!;
            if (face.l < box.r && face.r > box.l && face.t < box.b && face.b > box.t) hits.add(candidate);
          }
        }
      }
      return Array.from(hits).sort((a, b) => a - b);
    },
  };
}
