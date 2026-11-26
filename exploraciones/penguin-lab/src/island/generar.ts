import { IslandTerrain, type IslandSpec } from './island-terrain';
import { buildIslandMaps, type IslandMaps } from './island-maps';
import { detailTextureData } from '../snow/materials';
import { detailTextureCorrectedData } from '../snow/detail-corrected';
import type { PedidoIsla, RespuestaIsla } from './island-worker';
import type { IslandGroundPre } from './island-scene';

export interface DetalleIsla { detalle: Uint8Array; corregido: Uint8Array }

export interface MapasIsla { mapas: IslandMaps; pre?: IslandGroundPre }

/**
 * Genera el relieve, los mapas de detalle del material y los mapas de la isla en un worker (island-worker.ts) y devuelve
 * una promesa por cada uno, en el orden en que llegan: `terreno` (la precarga ya puede armar la malla), `detalle` y
 * `mapas` (con lo precalculado del suelo, `pre`). Si el worker no está disponible o falla, lo que falte se calcula
 * acá, como antes.
 */
export function generarIsla(spec: IslandSpec, sol: [number, number, number], escalaAgua: number): { terreno: Promise<IslandTerrain>; detalle: Promise<DetalleIsla>; mapas: Promise<MapasIsla> } {
  const local = () => {
    const t = new IslandTerrain(spec);
    return { terreno: Promise.resolve(t), detalle: Promise.resolve().then(() => ({ detalle: detailTextureData(), corregido: detailTextureCorrectedData() })), mapas: Promise.resolve().then(() => ({ mapas: buildIslandMaps(t, sol) })) };
  };
  let w: Worker;
  try { w = new Worker(new URL('./island-worker.ts', import.meta.url), { type: 'module' }); } catch { return local(); }
  let okT!: (t: IslandTerrain) => void, okD!: (d: DetalleIsla) => void, okM!: (m: MapasIsla) => void, mal!: (e: unknown) => void;
  const terreno = new Promise<IslandTerrain>((a, b) => { okT = a; mal = b; });
  const detalle = new Promise<DetalleIsla>((a) => { okD = a; });
  const mapas = new Promise<MapasIsla>((a) => { okM = a; });
  let t: IslandTerrain | null = null, d: DetalleIsla | null = null;
  w.onmessage = (e: MessageEvent<RespuestaIsla>) => {
    const r = e.data;
    if (r.tipo === 'terreno') { t = IslandTerrain.fromData(spec, r.datos); okT(t); }
    else if (r.tipo === 'detalle') { d = { detalle: r.detalle, corregido: r.corregido }; okD(d); }
    else { okM({ mapas: r.mapas, pre: r.pre }); w.terminate(); }
  };
  // Si falla, se resuelve en este hilo lo que falte (no se deja la isla sin armar).
  w.onerror = (ev) => {
    ev.preventDefault(); w.terminate();
    if (!t) { try { t = new IslandTerrain(spec); okT(t); } catch (err) { mal(err); return; } }
    if (!d) okD({ detalle: detailTextureData(), corregido: detailTextureCorrectedData() });
    okM({ mapas: buildIslandMaps(t, sol) });
  };
  w.postMessage({ id: 1, terreno: spec.id, sol, escalaAgua } satisfies PedidoIsla);
  return { terreno, detalle, mapas };
}
