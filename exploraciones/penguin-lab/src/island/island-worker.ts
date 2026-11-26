/**
 * Relieve y mapas de la isla calculados fuera del hilo principal (island/generar.ts los pide).
 *
 * Es el mismo código que antes corría en la página (IslandTerrain y buildIslandMaps), así que el resultado es idéntico.
 * En la página costaban ≈ 280 ms cada uno (medido) en tareas que congelaban la animación del armado del terreno y,
 * con las islas incrustadas en el home (mismo hilo), también su scroll. Se responde en tres mensajes: el relieve apenas
 * está (la precarga lo necesita para empezar a armar la malla), los mapas de detalle del material y los mapas de la isla
 * (con lo que el suelo calculaba al armarse: aparición, mipmaps y costa del agua).
 */
import { IslandTerrain, terrainSpec, findSpawn } from './island-terrain';
import { buildIslandMaps, mipChain } from './island-maps';
import { oceanShoreData } from '../snow/ocean';
import type { IslandGroundPre } from './island-scene';
import { detailTextureData } from '../snow/materials';
import { detailTextureCorrectedData } from '../snow/detail-corrected';

export interface PedidoIsla { id: number; terreno: string; sol: [number, number, number]; escalaAgua: number }
export type RespuestaIsla =
  | { id: number; tipo: 'terreno'; datos: ReturnType<IslandTerrain['toData']> }
  | { id: number; tipo: 'detalle'; detalle: Uint8Array; corregido: Uint8Array }
  | { id: number; tipo: 'mapas'; mapas: ReturnType<typeof buildIslandMaps>; pre: IslandGroundPre };

const enviar = (m: RespuestaIsla, t: Transferable[]) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = (e: MessageEvent<PedidoIsla>) => {
  const { id, terreno, sol, escalaAgua } = e.data;
  const t = new IslandTerrain(terrainSpec(terreno));
  // Copias para el hilo principal: las originales siguen acá para calcular los mapas.
  const datos = t.toData(), copia = { ...datos, heights: datos.heights.slice(), iceGrid: datos.iceGrid.slice(), coarse: datos.coarse.slice() };
  enviar({ id, tipo: 'terreno', datos: copia }, [copia.heights.buffer, copia.iceGrid.buffer, copia.coarse.buffer]);
  // Mapas de detalle del material (≈ 0,15 s en la página, medido): no dependen de la isla.
  const detalle = detailTextureData(), corregido = detailTextureCorrectedData();
  enviar({ id, tipo: 'detalle', detalle, corregido }, [detalle.buffer, corregido.buffer]);
  const mapas = buildIslandMaps(t, sol);
  // Lo que IslandGround calculaba al armarse (≈ 60 ms, medido): aparición, mipmaps en CPU y costa del agua.
  const chain = mipChain(mapas.surface, t.n), shore = oceanShoreData(mapas.sdf, t.n, t.half, escalaAgua);
  const pre: IslandGroundPre = { spawn: findSpawn(t), mips: chain.mips, mipSizes: chain.sizes, shore };
  enviar({ id, tipo: 'mapas', mapas, pre }, [mapas.surface.buffer, mapas.light.buffer, mapas.sdf.buffer, ...chain.mips.map((m) => m.buffer), shore.shore.buffer, shore.foam.buffer]);
};
