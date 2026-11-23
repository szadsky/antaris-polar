// Limpieza de las capas pintadas (fuera del navegador; la usa scripts/preparar-assets.mjs).
//
// Las capas del zip vienen separadas por IA y no quedaron limpias:
//  - cumbres (02) y laderas (03) conservan restos de los barcos (mástiles y cascos a medio borrar). En el hero los
//    barcos son un plano aparte que se mueve con el parallax, así que esos restos quedaban corridos detrás del barco
//    («desfase»). Se rellenan con el paisaje de alrededor.
//  - los barcos (06) traen en el borde semitransparente el color del fondo original (bruma clara): al moverse sobre
//    otro fondo se veía un halo. Se limpia el color del borde y se ajusta un poco el alfa.

/**
 * Máscara (1 = barco) a partir del alfa de la capa de barcos, ensanchada `radio` px (cubre también el resto borroso) y
 * con las muescas de hasta 2·`cierre` px rellenas: la separación por IA dejó algunas piezas del barco (un mástil entre
 * la cabina y la grúa) en el fondo y no en la capa de barcos; quedaban en un hueco de la silueta, quietas detrás.
 */
export function mascaraBarcos(rgba, W, H, radio = 6, umbral = 6, cierre = 12) {
  const solido = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) solido[i] = rgba[i * 4 + 3] > umbral ? 1 : 0;
  const m = dilatar(solido, W, H, radio);
  if (!cierre) return m;
  // Cierre morfológico: dilatar y después erosionar (= dilatar el complemento) la misma medida.
  const d = dilatar(m, W, H, cierre), comp = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) comp[i] = d[i] ? 0 : 1;
  const e = dilatar(comp, W, H, cierre);
  for (let i = 0; i < W * H; i++) e[i] = e[i] ? 0 : 1;
  return e;
}

/** Dilatación separable (primero horizontal, después vertical) con un cuadrado de lado 2·radio + 1. */
function dilatar(solido, W, H, radio) {
  const h = new Uint8Array(W * H), out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let cuenta = 0;
    for (let x = -radio; x < W; x++) {
      if (x + radio < W && solido[y * W + x + radio]) cuenta++;
      if (x - radio - 1 >= 0 && solido[y * W + x - radio - 1]) cuenta--;
      if (x >= 0) h[y * W + x] = cuenta > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < W; x++) {
    let cuenta = 0;
    for (let y = -radio; y < H; y++) {
      if (y + radio < H && h[(y + radio) * W + x]) cuenta++;
      if (y - radio - 1 >= 0 && h[(y - radio - 1) * W + x]) cuenta--;
      if (y >= 0) out[y * W + x] = cuenta > 0 ? 1 : 0;
    }
  }
  return out;
}

/**
 * Rellena los píxeles de `mascara` (1 = rellenar) de una imagen RGBA con el paisaje de alrededor: primero una
 * interpolación por fila entre los vecinos sin máscara (bandas horizontales: costa, bruma, agua). El suavizado armónico
 * (promedio de los 4 vecinos) es opcional y por defecto no se usa: mezclaba en vertical y donde un mástil cruzaba la
 * silueta de los cerros dejaba una loma borrosa semitransparente. Trabaja con color premultiplicado: el alfa también se
 * rellena (un mástil que subía al cielo transparente queda transparente).
 */
export function rellenar(rgba, W, H, mascara, iteraciones = 0) {
  const n = W * H, P = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = rgba[i * 4 + 3] / 255;
    P[i * 4] = rgba[i * 4] * a; P[i * 4 + 1] = rgba[i * 4 + 1] * a; P[i * 4 + 2] = rgba[i * 4 + 2] * a; P[i * 4 + 3] = rgba[i * 4 + 3];
  }
  // 1. Por fila: interpolación lineal entre el último píxel libre a la izquierda y el primero a la derecha.
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!mascara[y * W + x]) { x++; continue; }
      const x0 = x - 1; while (x < W && mascara[y * W + x]) x++;
      const x1 = x; // primer libre a la derecha (o W)
      for (let k = x0 + 1; k < x1; k++) {
        const t = x0 < 0 ? 1 : x1 >= W ? 0 : (k - x0) / (x1 - x0);
        for (let c = 0; c < 4; c++) {
          const a = x0 < 0 ? P[(y * W + x1) * 4 + c] : P[(y * W + x0) * 4 + c];
          const b = x1 >= W ? P[(y * W + x0) * 4 + c] : P[(y * W + x1) * 4 + c];
          P[(y * W + k) * 4 + c] = a + (b - a) * t;
        }
      }
    }
  }
  // 2. Suavizado armónico solo dentro de la máscara (Gauss-Seidel).
  const idx = []; for (let i = 0; i < n; i++) if (mascara[i]) idx.push(i);
  for (let it = 0; it < iteraciones; it++) {
    for (const i of idx) {
      const x = i % W, y = (i / W) | 0;
      const vs = [x > 0 ? i - 1 : i + 1, x < W - 1 ? i + 1 : i - 1, y > 0 ? i - W : i + W, y < H - 1 ? i + W : i - W];
      for (let c = 0; c < 4; c++) P[i * 4 + c] = (P[vs[0] * 4 + c] + P[vs[1] * 4 + c] + P[vs[2] * 4 + c] + P[vs[3] * 4 + c]) / 4;
    }
  }
  const out = Buffer.from(rgba);
  for (const i of idx) {
    const a = Math.max(0, Math.min(255, P[i * 4 + 3])), f = a > 0.5 ? 255 / a : 0;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.max(0, Math.min(255, Math.round(P[i * 4 + c] * f)));
    out[i * 4 + 3] = Math.round(a);
  }
  return out;
}

/**
 * Borde limpio para sprites con alfa: el color de cada píxel semitransparente se toma del interior opaco más cercano
 * (radio 3), el alfa se ajusta un poco (el borde casi transparente traía la bruma del fondo) y el color se extiende
 * 2 px hacia los píxeles transparentes, así el filtrado de la textura no mezcla negro en el borde.
 */
export function limpiarBordes(rgba, W, H, { opaco = 245, piso = 28, extender = 2, decontaminar = true } = {}) {
  const out = Buffer.from(rgba);
  if (decontaminar) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, a = rgba[i * 4 + 3];
    if (a === 0 || a >= opaco) continue;
    let s0 = 0, s1 = 0, s2 = 0, sw = 0;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const j = yy * W + xx; if (rgba[j * 4 + 3] < opaco) continue;
      const w = 1 / (1 + dx * dx + dy * dy); s0 += rgba[j * 4] * w; s1 += rgba[j * 4 + 1] * w; s2 += rgba[j * 4 + 2] * w; sw += w;
    }
    if (sw > 0) { out[i * 4] = Math.round(s0 / sw); out[i * 4 + 1] = Math.round(s1 / sw); out[i * 4 + 2] = Math.round(s2 / sw); }
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round(((a - piso) * 255) / (255 - piso))));
  }
  // pintado = el píxel ya tiene un color válido (visible o extendido en un paso anterior)
  let pintado = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) pintado[i] = out[i * 4 + 3] > 0 ? 1 : 0;
  for (let paso = 0; paso < extender; paso++) {
    const prev = Buffer.from(out), nuevo = Uint8Array.from(pintado);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (pintado[i]) continue;
      let s0 = 0, s1 = 0, s2 = 0, k = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx; if (!pintado[j]) continue;
        s0 += prev[j * 4]; s1 += prev[j * 4 + 1]; s2 += prev[j * 4 + 2]; k++;
      }
      if (k) { out[i * 4] = Math.round(s0 / k); out[i * 4 + 1] = Math.round(s1 / k); out[i * 4 + 2] = Math.round(s2 / k); nuevo[i] = 1; }
    }
    pintado = nuevo;
  }
  return out;
}
