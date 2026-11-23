import * as THREE from 'three';

/**
 * Textos del hero dibujados dentro del cuadro WebGL, para que la escarcha de la transición (src/frost.ts) los tape igual
 * que tapa la escena: el frente los cubre, la franja los esmerila y al final quedan bajo el color de la sección.
 *
 * Solo se usa durante la transición. En reposo se ve el HTML (nítido, seleccionable y accesible); al empezar el scroll,
 * main.ts deja el HTML transparente (sigue en el DOM para lectores de pantalla) y dibuja esta copia entre la escena y la
 * escarcha. La copia sale del propio HTML: cada palabra se ubica con su rectángulo real (Range), con la tipografía,
 * el color, el interletrado y las sombras calculados por el navegador, así el cambio no se nota.
 */
export interface TextoEscena {
  /** Dibuja los textos sobre lo que ya hay en el framebuffer (llamar después de la escena y antes de la escarcha). */
  render(): void;
  /** Volver a componer los textos (cambió el tamaño, la tipografía o el contenido). */
  invalidar(): void;
  dispose(): void;
}

interface Sombra { color: string; x: number; y: number; blur: number }

/** «rgba(6, 18, 34, 0.35) 0px 1px 2px, …» → lista de sombras (formato de getComputedStyle). */
function leerSombras(valor: string): Sombra[] {
  if (!valor || valor === 'none') return [];
  return [...valor.matchAll(/(rgba?\([^)]*\)|#[0-9a-f]{3,8})\s+(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+([\d.]+)px)?/gi)]
    .map(([, color, x, y, blur]) => ({ color, x: +x, y: +y, blur: +(blur ?? 0) }));
}

export function createTextoEscena(renderer: THREE.WebGLRenderer, lienzo: HTMLCanvasElement, elementos: HTMLElement[]): TextoEscena {
  const capa = document.createElement('canvas');
  const ctx = capa.getContext('2d')!;
  const textura = new THREE.CanvasTexture(capa);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.minFilter = textura.magFilter = THREE.LinearFilter;
  textura.generateMipmaps = false;
  const material = new THREE.MeshBasicMaterial({ map: textura, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const plano = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plano.frustumCulled = false;
  const escena = new THREE.Scene();
  escena.add(plano);
  const camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tam = new THREE.Vector2();
  let sucio = true;

  const componer = () => {
    renderer.getDrawingBufferSize(tam);
    if (capa.width !== tam.x || capa.height !== tam.y) { capa.width = tam.x; capa.height = tam.y; }
    const caja = lienzo.getBoundingClientRect();
    const escala = caja.width ? tam.x / caja.width : 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, capa.width, capa.height);
    ctx.setTransform(escala, 0, 0, escala, -caja.left * escala, -caja.top * escala);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const rango = document.createRange();
    for (const el of elementos) {
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      ctx.fillStyle = cs.color;
      // Palabras con su rectángulo real: respeta los cortes de línea, el centrado y el balanceo que hizo el navegador.
      const palabras: { texto: string; x: number; y: number }[] = [];
      const recorrido = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let nodo = recorrido.nextNode() as Text | null; nodo; nodo = recorrido.nextNode() as Text | null) {
        for (const m of nodo.data.matchAll(/\S+/g)) {
          rango.setStart(nodo, m.index!);
          rango.setEnd(nodo, m.index! + m[0].length);
          const r = rango.getClientRects()[0];
          if (!r) continue;
          const alto = ctx.measureText(m[0]).fontBoundingBoxAscent;
          palabras.push({ texto: m[0], x: r.left, y: r.top + alto });
        }
      }
      // Una pasada por sombra (las sombras del canvas no escalan con la transformación: van en píxeles del buffer).
      const sombras = leerSombras(cs.textShadow);
      for (const s of sombras.length ? sombras : [null]) {
        ctx.shadowColor = s?.color ?? 'transparent';
        ctx.shadowOffsetX = (s?.x ?? 0) * escala;
        ctx.shadowOffsetY = (s?.y ?? 0) * escala;
        ctx.shadowBlur = (s?.blur ?? 0) * escala;
        for (const p of palabras) ctx.fillText(p.texto, p.x, p.y);
      }
      ctx.shadowColor = 'transparent';
    }
    textura.needsUpdate = true;
    sucio = false;
  };

  const ro = new ResizeObserver(() => { sucio = true; });
  ro.observe(lienzo);
  void document.fonts?.ready.then(() => { sucio = true; });

  return {
    render() {
      if (sucio) componer();
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(escena, camara);
      renderer.autoClear = autoClear;
    },
    invalidar() { sucio = true; },
    dispose() { ro.disconnect(); textura.dispose(); material.dispose(); plano.geometry.dispose(); },
  };
}
