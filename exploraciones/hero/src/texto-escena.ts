import * as THREE from 'three';

/**
 * Textos del hero dibujados dentro del cuadro WebGL, para que la escarcha de la transición (src/frost.ts) los tape igual
 * que tapa la escena: el frente los cubre, la franja los esmerila y al final quedan bajo el color de la sección.
 *
 * La copia del texto solo se usa durante la transición. En reposo se ve el HTML (nítido, seleccionable y accesible); al
 * empezar el scroll, main.ts deja el HTML transparente (sigue en el DOM para lectores de pantalla) y dibuja esta copia
 * entre la escena y la escarcha. La copia sale del propio HTML: cada palabra se ubica con su rectángulo real (Range), con
 * la tipografía, el color, el interletrado y las sombras calculados por el navegador, así el cambio no se nota.
 *
 * Los velos oscuros (`fondo`) van en una capa aparte que se dibuja siempre, también en reposo: así quedan siempre bajo la
 * escarcha. Si en reposo fueran CSS, quedarían encima del borde esmerilado y lo oscurecerían, y al volver al principio
 * el borde cambiaba de tono de golpe.
 */
export interface TextoEscena {
  /**
   * Dibuja los velos y, con `conTexto`, la copia de los textos sobre lo que ya hay en el framebuffer (llamar después de la
   * escena y antes de la escarcha).
   */
  render(conTexto: boolean): void;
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

/** Divide por comas de primer nivel (las de rgba(…) no cuentan). */
function partir(s: string): string[] {
  const out: string[] = []; let nivel = 0, desde = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(') nivel++; else if (s[i] === ')') nivel--;
    else if (s[i] === ',' && nivel === 0) { out.push(s.slice(desde, i).trim()); desde = i + 1; }
  }
  out.push(s.slice(desde).trim());
  return out;
}

/**
 * Pinta en el canvas un `background-image` tal como lo devuelve getComputedStyle, para los dos casos que usa el hero:
 * `radial-gradient(<rx> <ry> [at <x> <y>], …)` y `linear-gradient([to top|to bottom], …)`. Leerlo del CSS evita copiar los
 * colores a mano (una copia desactualizada corría el velo al empezar la transición). Devuelve false si no lo entiende.
 */
export function pintarGradienteCss(ctx: CanvasRenderingContext2D, valor: string, w: number, h: number): boolean {
  const m = /^(radial|linear)-gradient\((.*)\)$/.exec(valor.trim());
  if (!m) return valor === 'none';
  const partes = partir(m[2]);
  const esColor = (p: string) => /^(rgba?\(|#|transparent)/.test(p);
  const forma = esColor(partes[0]) ? '' : partes.shift()!;
  // Paradas: color y posición opcional; las que faltan se reparten como en CSS.
  const paradas = partes.map((p) => {
    const c = /^(rgba?\([^)]*\)|#[0-9a-f]{3,8}|transparent)\s*(?:(-?[\d.]+)%)?$/i.exec(p);
    if (!c) return null;
    const n = c[1] === 'transparent' ? [0, 0, 0, 0] : (c[1].match(/[\d.]+/g) ?? []).map(Number);
    return { rgb: n.slice(0, 3), a: n[3] ?? 1, pos: c[2] === undefined ? NaN : +c[2] / 100 };
  });
  if (paradas.some((p) => !p) || paradas.length < 2) return false;
  const ps = paradas as { rgb: number[]; a: number; pos: number }[];
  if (Number.isNaN(ps[0].pos)) ps[0].pos = 0;
  if (Number.isNaN(ps[ps.length - 1].pos)) ps[ps.length - 1].pos = 1;
  for (let i = 1; i < ps.length - 1; i++) if (Number.isNaN(ps[i].pos)) {
    let j = i; while (Number.isNaN(ps[j].pos)) j++;
    ps[i].pos = ps[i - 1].pos + (ps[j].pos - ps[i - 1].pos) / (j - i + 1);
  }
  // CSS interpola premultiplicado: una parada transparente no oscurece. El canvas no, así que toma el color vecino.
  ps.forEach((p, i) => { if (p.a === 0) p.rgb = (ps[i - 1]?.a ? ps[i - 1] : ps[i + 1] ?? p).rgb; });
  const agregar = (g: CanvasGradient) => ps.forEach((p) => g.addColorStop(Math.min(1, Math.max(0, p.pos)), `rgb(${p.rgb.join(' ')} / ${p.a})`));
  const largo = (v: string, base: number) => v.endsWith('%') ? (parseFloat(v) / 100) * base : parseFloat(v);
  ctx.save();
  if (m[1] === 'radial') {
    const r = /^([\d.]+(?:%|px))\s+([\d.]+(?:%|px))(?:\s+at\s+([\d.]+(?:%|px))\s+([\d.]+(?:%|px)))?$/.exec(forma);
    if (!r) { ctx.restore(); return false; }
    const rx = largo(r[1], w), ry = largo(r[2], h), cx = r[3] ? largo(r[3], w) : w / 2, cy = r[4] ? largo(r[4], h) : h / 2;
    ctx.translate(cx, cy); ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); agregar(g);
    ctx.fillStyle = g; ctx.fillRect(-cx / rx, -cy / ry, w / rx, h / ry);
  } else {
    if (forma && forma !== 'to top' && forma !== 'to bottom' && forma !== '180deg' && forma !== '0deg') { ctx.restore(); return false; }
    const g = forma === 'to top' || forma === '0deg' ? ctx.createLinearGradient(0, h, 0, 0) : ctx.createLinearGradient(0, 0, 0, h);
    agregar(g); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
  return true;
}

/**
 * `fondo` dibuja lo que en HTML va entre la escena y los textos (los velos oscuros de style.css), en píxeles CSS con el
 * origen en la esquina del lienzo. Tiene que ir en la misma capa: si el velo CSS quedara encima de la copia, la
 * oscurecería y el texto cambiaría de tono al empezar la transición.
 */
export function createTextoEscena(
  renderer: THREE.WebGLRenderer, lienzo: HTMLCanvasElement, elementos: HTMLElement[],
  fondo?: (ctx: CanvasRenderingContext2D, ancho: number, alto: number) => void,
): TextoEscena {
  const geometria = new THREE.PlaneGeometry(2, 2);
  const escena = new THREE.Scene();
  /** Un lienzo 2D a pantalla completa como capa WebGL (velos o textos). */
  const crearCapa = (orden: number) => {
    const lienzo2d = document.createElement('canvas');
    const textura = new THREE.CanvasTexture(lienzo2d);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.minFilter = textura.magFilter = THREE.LinearFilter;
    textura.generateMipmaps = false;
    // El canvas 2D guarda el color premultiplicado: subirlo así y mezclar con (1, 1 − α), igual que compone el
    // navegador, evita «despremultiplicar» en 8 bits, que dejaba los bordes de las letras serruchados y con halo sobre
    // la sombra. (No se usa material.premultipliedAlpha: volvería a multiplicar por α en el shader.)
    textura.premultiplyAlpha = true;
    const material = new THREE.MeshBasicMaterial({
      map: textura, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    const plano = new THREE.Mesh(geometria, material);
    plano.frustumCulled = false;
    plano.renderOrder = orden;
    escena.add(plano);
    return { lienzo2d, ctx: lienzo2d.getContext('2d')!, textura, material, plano };
  };
  const velos = crearCapa(0);
  const textos = crearCapa(1);
  const capa = textos.lienzo2d, ctx = textos.ctx, textura = textos.textura;
  const camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const tam = new THREE.Vector2();
  let sucio = true;

  /**
   * Sombras solas (sin la letra), debajo del texto. Repetir el relleno en cada pasada engordaba el texto, así que cada
   * sombra se pinta en un lienzo auxiliar del doble de ancho: la letra queda en la mitad izquierda y su sombra, corrida
   * un ancho, en la derecha, que es la que se copia. Todo se dibuja dentro de los bordes: la versión anterior dibujaba la
   * letra 20 000 px afuera, y con el canvas acelerado por GPU el navegador puede descartar ese dibujo y la sombra
   * desaparecía al empezar el scroll. (Las sombras del canvas no escalan con la transformación: van en píxeles del buffer.)
   */
  const aux = document.createElement('canvas');
  const actx = aux.getContext('2d')!;
  const dibujarSombras = (el: HTMLElement, cs: CSSStyleDeclaration, palabras: { texto: string; x: number; y: number }[], caja: DOMRect, escala: number) => {
    const sombras = leerSombras(cs.textShadow).reverse();
    if (!sombras.length || !palabras.length) return;
    const margen = Math.max(...sombras.map((s) => Math.max(Math.abs(s.x), Math.abs(s.y)) + s.blur * 1.5));
    const b = el.getBoundingClientRect();
    // Origen en un píxel entero del buffer, para que la copia caiga exacta sobre el lienzo principal.
    const dx = Math.floor((b.left - margen - caja.left) * escala), dy = Math.floor((b.top - margen - caja.top) * escala);
    const ancho = Math.ceil((b.width + 2 * margen) * escala) + 2, alto = Math.ceil((b.height + 2 * margen) * escala) + 2;
    aux.width = ancho * 2; aux.height = alto; // asignar el tamaño también limpia el lienzo y su estado
    actx.font = ctx.font;
    (actx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing;
    actx.textBaseline = 'alphabetic';
    actx.fillStyle = '#000';
    actx.setTransform(escala, 0, 0, escala, -(caja.left * escala + dx), -(caja.top * escala + dy));
    for (const s of sombras) {
      actx.shadowColor = s.color;
      actx.shadowOffsetX = s.x * escala + ancho;
      actx.shadowOffsetY = s.y * escala;
      actx.shadowBlur = s.blur * escala;
      for (const p of palabras) actx.fillText(p.texto, p.x, p.y);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(aux, ancho, 0, ancho, alto, dx, dy, ancho, alto);
  };

  const componer = () => {
    renderer.getDrawingBufferSize(tam);
    const caja = lienzo.getBoundingClientRect();
    const escala = caja.width ? tam.x / caja.width : 1;
    for (const c of [velos, textos]) {
      if (c.lienzo2d.width !== tam.x || c.lienzo2d.height !== tam.y) { c.lienzo2d.width = tam.x; c.lienzo2d.height = tam.y; }
      c.ctx.setTransform(1, 0, 0, 1, 0, 0);
      c.ctx.clearRect(0, 0, tam.x, tam.y);
    }
    if (fondo) { velos.ctx.setTransform(escala, 0, 0, escala, 0, 0); fondo(velos.ctx, caja.width, caja.height); }
    velos.plano.visible = !!fondo;
    velos.textura.needsUpdate = true;
    ctx.setTransform(escala, 0, 0, escala, -caja.left * escala, -caja.top * escala);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const rango = document.createRange();
    let faltaFuente = false;
    for (const el of elementos) {
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      // El canvas no espera a la tipografía: si Geist todavía no cargó dibuja con la de reserva (otro ancho y otras
      // posiciones) y la copia aparecía «rota» al empezar el scroll. Se pide la fuente y se vuelve a componer al llegar.
      if (document.fonts && !document.fonts.check(ctx.font, el.textContent ?? '')) {
        faltaFuente = true;
        void document.fonts.load(ctx.font, el.textContent ?? '').then(prepararLuego, prepararLuego);
      }
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing;
      ctx.fillStyle = cs.color;
      // Palabras con su rectángulo real: respeta los cortes de línea, el centrado y el balanceo que hizo el navegador.
      // Línea base: el canvas redondea ascendente y descendente por separado; la caja de texto de Chrome no siempre mide
      // lo mismo. Si la caja es más alta, el sobrante va arriba de la base; si es más baja, manda el ascendente. (Medido
      // contra el HTML sobre fondo negro, título y bajada, en dos anchos de ventana: sin esto se corrían casi 1 px.)
      const met = ctx.measureText('Hg');
      const base = (alto: number) => met.fontBoundingBoxAscent + Math.max(0, alto - met.fontBoundingBoxAscent - met.fontBoundingBoxDescent);
      const palabras: { texto: string; x: number; y: number }[] = [];
      const recorrido = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let nodo = recorrido.nextNode() as Text | null; nodo; nodo = recorrido.nextNode() as Text | null) {
        for (const m of nodo.data.matchAll(/\S+/g)) {
          rango.setStart(nodo, m.index!);
          rango.setEnd(nodo, m.index! + m[0].length);
          const r = rango.getClientRects()[0];
          if (!r) continue;
          palabras.push({ texto: m[0], x: r.left, y: r.top + base(r.height) });
        }
      }
      // Como en CSS: primero las sombras (la primera de la lista queda arriba) y después el relleno, una sola vez.
      dibujarSombras(el, cs, palabras, caja, escala);
      ctx.setTransform(escala, 0, 0, escala, -caja.left * escala, -caja.top * escala);
      for (const p of palabras) ctx.fillText(p.texto, p.x, p.y);
    }
    textura.needsUpdate = true;
    sucio = false;
    return !faltaFuente;
  };

  // Componer el canvas, subirlo a la GPU y compilar el shader cuesta un cuadro largo: se hace antes, en un momento libre,
  // y no en el primer cuadro del scroll (ahí se notaba un tirón justo al arrancar la animación).
  // Los avisos (cambio de tamaño, fuentes que terminan de cargar, también las de secciones de más abajo mientras se
  // scrollea) no marcan la copia como sucia: si no, render() la recomponía en medio de la animación y daba un tirón. Se
  // recompone en el próximo momento libre; render() solo compone si nunca se compuso.
  let pendiente = 0;
  const preparar = () => {
    pendiente = 0;
    componer();
    renderer.initTexture(textura);
    renderer.initTexture(velos.textura);
    renderer.compile(escena, camara);
  };
  const prepararLuego = () => {
    if (pendiente) return;
    pendiente = 1;
    const ric = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    if (ric) ric(preparar, { timeout: 800 }); else setTimeout(preparar, 200);
  };
  const ro = new ResizeObserver(prepararLuego);
  ro.observe(lienzo);
  void document.fonts?.ready.then(prepararLuego);
  document.fonts?.addEventListener('loadingdone', prepararLuego);

  return {
    render(conTexto) {
      if (sucio) componer();
      textos.plano.visible = conTexto;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.render(escena, camara);
      renderer.autoClear = autoClear;
    },
    invalidar: prepararLuego,
    dispose() {
      ro.disconnect(); document.fonts?.removeEventListener('loadingdone', prepararLuego);
      for (const c of [velos, textos]) { c.textura.dispose(); c.material.dispose(); }
      geometria.dispose();
    },
  };
}
