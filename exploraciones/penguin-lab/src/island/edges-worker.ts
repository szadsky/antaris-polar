/**
 * Contornos de las estructuras (resaltado al pasar el mouse) calculados fuera del hilo principal.
 *
 * Es el mismo `EdgesGeometry` de three, con las mismas posiciones, índices y ángulo: el resultado es idéntico. Hacerlo en
 * la página costaba ≈ 150 ms por estructura (≈ 0,9 s en total, medido) en una sola tarea, y como las islas van en un
 * iframe del mismo origen dentro del home, ese bloqueo trababa también el scroll del home.
 */
import { BufferAttribute, BufferGeometry, EdgesGeometry } from 'three';

export interface PedidoBordes { id: number; posiciones: Float64Array; indices: Uint16Array | Uint32Array | null; angulo: number }
export interface RespuestaBordes { id: number; posiciones: Float32Array }

self.onmessage = (e: MessageEvent<PedidoBordes>) => {
  const { id, posiciones, indices, angulo } = e.data;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(posiciones, 3));
  if (indices) g.setIndex(new BufferAttribute(indices, 1));
  const bordes = new EdgesGeometry(g, angulo);
  const salida = bordes.getAttribute('position').array as Float32Array;
  (self as unknown as Worker).postMessage({ id, posiciones: salida } satisfies RespuestaBordes, [salida.buffer]);
};
