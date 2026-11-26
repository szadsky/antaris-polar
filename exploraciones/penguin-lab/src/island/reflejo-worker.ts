/**
 * Reflejo simplificado de las estructuras (reflejo-datos.ts) fuera del hilo principal. En la página costaba ≈ 60 ms
 * por estructura (medido): leer los píxeles de la textura y agrupar los vértices congelaba la animación del armado del
 * terreno. La textura llega como ImageBitmap y se lee acá con un OffscreenCanvas.
 */
import { datosReflejo, type EntradaReflejo, type SalidaReflejo } from './reflejo-datos';

export interface PedidoReflejo { id: number; entrada: Omit<EntradaReflejo, 'pixeles' | 'W' | 'H'>; imagen: ImageBitmap | null }
export interface RespuestaReflejo { id: number; salida: SalidaReflejo }

self.onmessage = (e: MessageEvent<PedidoReflejo>) => {
  const { id, entrada, imagen } = e.data;
  let pixeles: Uint8ClampedArray | null = null, W = 0, H = 0;
  if (imagen) {
    const c = new OffscreenCanvas(imagen.width, imagen.height); W = c.width; H = c.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!; ctx.drawImage(imagen, 0, 0); pixeles = ctx.getImageData(0, 0, W, H).data;
    imagen.close();
  }
  const salida = datosReflejo({ ...entrada, pixeles, W, H });
  (self as unknown as Worker).postMessage({ id, salida } satisfies RespuestaReflejo, [salida.P.buffer, salida.C.buffer, salida.idx.buffer]);
};
