import * as THREE from 'three';
import type { PedidoBordes, RespuestaBordes } from './edges-worker';

/**
 * `new THREE.EdgesGeometry(geometria, angulo)`, pero calculado en un worker (src/island/edges-worker.ts) para no bloquear
 * el hilo principal. Las posiciones se pasan ya convertidas a números (como las lee EdgesGeometry, también si vienen
 * cuantizadas o intercaladas), así que el resultado es el mismo. Si el worker no está disponible, se calcula acá.
 */
let trabajador: Worker | null | undefined;
let siguiente = 0;
const pendientes = new Map<number, { ok: (p: Float32Array) => void; mal: () => void }>();

function obtener(): Worker | null {
  if (trabajador !== undefined) return trabajador;
  try {
    trabajador = new Worker(new URL('./edges-worker.ts', import.meta.url), { type: 'module' });
    trabajador.onmessage = (e: MessageEvent<RespuestaBordes>) => { pendientes.get(e.data.id)?.ok(e.data.posiciones); pendientes.delete(e.data.id); };
    trabajador.onerror = () => { for (const p of pendientes.values()) p.mal(); pendientes.clear(); trabajador?.terminate(); trabajador = null; };
  } catch { trabajador = null; }
  return trabajador;
}

export function bordesEnSegundoPlano(geometria: THREE.BufferGeometry, angulo: number): Promise<THREE.BufferGeometry> {
  const enEsteHilo = () => new THREE.EdgesGeometry(geometria, angulo) as THREE.BufferGeometry;
  const w = obtener();
  if (!w) return Promise.resolve(enEsteHilo());
  const pos = geometria.getAttribute('position');
  // En 64 bits: con posiciones cuantizadas (Int16 normalizado) getX da un número doble; guardarlo en 32 bits corría el
  // redondeo de EdgesGeometry y cambiaba unos pocos segmentos (≈ 20 de 90 000, medido).
  const posiciones = new Float64Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { posiciones[i * 3] = pos.getX(i); posiciones[i * 3 + 1] = pos.getY(i); posiciones[i * 3 + 2] = pos.getZ(i); }
  const idx = geometria.getIndex();
  const indices = idx ? (idx.array instanceof Uint32Array ? new Uint32Array(idx.array) : Uint32Array.from(idx.array as ArrayLike<number>)) : null;
  const id = ++siguiente;
  return new Promise((resolver) => {
    pendientes.set(id, {
      ok: (p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); resolver(g); },
      mal: () => resolver(enEsteHilo()),
    });
    const transferir: Transferable[] = [posiciones.buffer];
    if (indices) transferir.push(indices.buffer);
    w.postMessage({ id, posiciones, indices, angulo } satisfies PedidoBordes, transferir);
  });
}
