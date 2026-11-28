/**
 * Íconos del sitio: Heroicons 2.2.0 (Tailwind Labs, licencia MIT, compartido/iconos/LICENSE-heroicons.txt) —
 * https://github.com/tailwindlabs/heroicons
 *
 * Los SVG usados están copiados en compartido/iconos/ (sin modificar, 24 px de contorno, trazo de 1,5 px): así los usan
 * todas las páginas, también las que no tienen el paquete instalado (la barra de navegación es común). Se importan como
 * texto (`?raw`), solo los que se usan. Para sumar uno: buscarlo en https://heroicons.com, copiar su SVG de
 * `heroicons/24/outline/<nombre>.svg` a compartido/iconos/, importarlo acá y agregarlo a ICONOS.
 *
 * Todos usan `currentColor`: toman el color del texto (y el hover azulado de los enlaces).
 */
import chevronDown from './iconos/chevron-down.svg?raw';
import chevronLeft from './iconos/chevron-left.svg?raw';
import chevronRight from './iconos/chevron-right.svg?raw';
import bars3 from './iconos/bars-3.svg?raw';
import xMark from './iconos/x-mark.svg?raw';

export const ICONOS = {
  'chevron-down': chevronDown, // «Explorar con sonido» (hero) · submenú de la barra
  'chevron-left': chevronLeft, // flecha «anteriores» de los carruseles
  'chevron-right': chevronRight, // flecha «siguientes» de los carruseles y de cada paper
  'bars-3': bars3, // botón «Menú» de la barra en pantallas angostas
  'x-mark': xMark, // el mismo botón con el menú abierto
} as const;

export type NombreIcono = keyof typeof ICONOS;

/** SVG del ícono como texto, decorativo (aria-hidden) y sin foco, con el tamaño en px y una clase opcional. */
export function icono(nombre: NombreIcono, { tam = 24, clase = '' }: { tam?: number; clase?: string } = {}): string {
  return ICONOS[nombre].replace('<svg ', `<svg width="${tam}" height="${tam}" focusable="false"${clase ? ` class="${clase}"` : ''} `);
}

/** Reemplaza cada `<span data-icono="nombre" data-tam="16" class="…">` del documento por su SVG (para el HTML estático). */
export function montarIconos(raiz: ParentNode = document): void {
  for (const el of raiz.querySelectorAll<HTMLElement>('[data-icono]')) {
    const nombre = el.dataset.icono as NombreIcono;
    if (!(nombre in ICONOS)) continue;
    el.outerHTML = icono(nombre, { tam: Number(el.dataset.tam) || 24, clase: el.className });
  }
}
