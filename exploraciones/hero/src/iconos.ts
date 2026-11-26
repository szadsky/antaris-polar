/**
 * Íconos del sitio: Heroicons (Tailwind Labs, licencia MIT) — https://github.com/tailwindlabs/heroicons
 *
 * Se importan como texto SVG (`?raw`) solo los que se usan, así el paquete no suma al build los ~300 restantes. Para
 * sumar uno: buscarlo en https://heroicons.com, importarlo acá desde `heroicons/24/outline/<nombre>.svg?raw` (trazo de
 * 1,5 px, el estilo del sitio) o `heroicons/20/solid/…` (relleno) y agregarlo a ICONOS.
 *
 * Todos usan `currentColor`: toman el color del texto (y el hover azulado de los enlaces).
 */
import chevronDown from 'heroicons/24/outline/chevron-down.svg?raw';
import chevronLeft from 'heroicons/24/outline/chevron-left.svg?raw';
import chevronRight from 'heroicons/24/outline/chevron-right.svg?raw';

export const ICONOS = {
  'chevron-down': chevronDown, // «Explorar con sonido» (hero)
  'chevron-left': chevronLeft, // flecha «anteriores» de los carruseles
  'chevron-right': chevronRight, // flecha «siguientes» de los carruseles y de cada paper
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
