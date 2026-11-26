/**
 * Versión simplificada de una estructura para el reflejo del agua: los vértices se agrupan en una grilla de `cells`
 * celdas por lado (promedio de posición y del color de la textura, en lineal) y quedan los triángulos que unen celdas
 * distintas. Cálculo puro (sin three ni DOM): lo usa reflejo-worker.ts y, si no hay worker, island-base.ts.
 */
export interface EntradaReflejo {
  /** Posiciones x, y, z por vértice, ya convertidas a número (como las lee three, también si vienen cuantizadas). */
  pos: Float64Array;
  /** u, v por vértice (o null). */
  uv: Float64Array | null;
  index: Uint32Array;
  /** Píxeles RGBA de la textura (o null) y su tamaño. */
  pixeles: Uint8ClampedArray | null; W: number; H: number;
  /** Caja de la geometría: min x, y, z. */
  min: [number, number, number];
  step: number;
}
export interface SalidaReflejo { P: Float32Array; C: Float32Array; idx: Uint32Array }

export function datosReflejo(e: EntradaReflejo): SalidaReflejo {
  const { pos, uv, index, pixeles: data, W, H, min, step } = e;
  const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const cellOf = new Map<string, number>(), acc: number[] = [], col: number[] = [], count: number[] = [];
  const id = (i: number) => {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const k = Math.floor((x - min[0]) / step) + ',' + Math.floor((y - min[1]) / step) + ',' + Math.floor((z - min[2]) / step);
    let c = cellOf.get(k);
    if (c === undefined) { c = count.length; cellOf.set(k, c); count.push(0); acc.push(0, 0, 0); col.push(0, 0, 0); }
    acc[c * 3] += x; acc[c * 3 + 1] += y; acc[c * 3 + 2] += z; count[c]++;
    if (data && uv) {
      const o = (Math.min(H - 1, Math.max(0, Math.floor(uv[i * 2 + 1] * H))) * W + Math.min(W - 1, Math.max(0, Math.floor(uv[i * 2] * W)))) * 4;
      col[c * 3] += lin(data[o]); col[c * 3 + 1] += lin(data[o + 1]); col[c * 3 + 2] += lin(data[o + 2]);
    } else { col[c * 3] += 0.8; col[c * 3 + 1] += 0.8; col[c * 3 + 2] += 0.8; }
    return c;
  };
  const seen = new Set<string>(), idx: number[] = [];
  for (let t = 0; t < index.length / 3; t++) {
    const a = id(index[t * 3]), b = id(index[t * 3 + 1]), c = id(index[t * 3 + 2]);
    if (a === b || b === c || a === c) continue;
    const key = [a, b, c].sort((p, q) => p - q).join(',');
    if (seen.has(key)) continue;
    seen.add(key); idx.push(a, b, c);
  }
  const P = new Float32Array(count.length * 3), C = new Float32Array(count.length * 3);
  for (let c = 0; c < count.length; c++) { const n = count[c]; for (let k = 0; k < 3; k++) { P[c * 3 + k] = acc[c * 3 + k] / n; C[c * 3 + k] = col[c * 3 + k] / n; } }
  return { P, C, idx: Uint32Array.from(idx) };
}
