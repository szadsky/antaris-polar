import { mountSiteNav } from '../../../../compartido/navbar/navbar';
import '@fontsource/geist/300.css';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist-mono/500.css';
import './secciones.css';
import './mascara-modelo.css';
import { PAGINAS, type Pagina, type Paper, type Tarjeta } from './contenido';
import { mountModelo } from './modelo';

/**
 * Páginas interiores Noticias e Investigaciones (Figma «Gamezone · david», nodo 2529:5): hero con el título a la
 * izquierda y el modelo 3D a la derecha, y secciones con carrusel de tarjetas. El HTML de cada página trae
 * <main data-pagina="noticias|investigaciones">; acá se arma el contenido a partir de src/secciones/contenido.ts.
 */
const main = document.querySelector<HTMLElement>('main[data-pagina]');
const id = (main?.dataset.pagina ?? 'noticias') as keyof typeof PAGINAS;
// Página actual en la barra común (compartido/navbar: 'noticias' | 'investigaciones').
mountSiteNav({ actual: id });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, txt?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}

function armar(main: HTMLElement, p: Pagina) {
  // Hero
  const hero = el('section', 'sec-hero');
  hero.setAttribute('aria-labelledby', 'sec-titulo');
  const texto = el('div', 'sec-hero__texto');
  const h1 = el('h1', 'sec-hero__titulo', p.titulo); h1.id = 'sec-titulo';
  texto.append(h1, el('p', 'sec-hero__bajada', p.bajada));
  if (p.ejemplo) texto.append(el('p', 'sec-aviso', 'Contenido de ejemplo: todavía no hay publicaciones verificadas cargadas.'));
  const modelo = el('div', 'sec-modelo');
  modelo.append(el('p', 'sec-modelo__estado', 'Escaneando modelo…'));
  hero.append(texto, modelo);
  main.append(hero);
  mountModelo(modelo, { url: p.modelo.url, giro: p.modelo.giro, elevacion: p.modelo.elevacion });

  if (p.introduccion) {
    const intro = el('section', 'sec-intro');
    intro.setAttribute('aria-labelledby', 'sec-intro-titulo');
    const titulo = el('h2', 'sec-carrusel__titulo', p.introduccion.titulo);
    titulo.id = 'sec-intro-titulo';
    const logo = el('img', 'sec-intro__logo');
    logo.src = '/secciones/conicet-logo.png';
    logo.alt = 'CONICET';
    logo.loading = 'lazy';
    const cuerpo = el('div', 'sec-intro__cuerpo');
    cuerpo.append(titulo, el('p', 'sec-intro__texto', p.introduccion.texto));
    intro.append(logo, cuerpo);
    main.append(intro);
  }

  // Secciones con carrusel
  p.secciones.forEach((s, i) => main.append(seccion(s.titulo, s.tarjetas, i)));
  if (p.papers?.length) main.append(listaPapers(p.papers, '_Papers', 'papers'));
  if (p.papersRecientes) main.append(listaPapers(p.papersRecientes.lista, p.papersRecientes.titulo, 'papers-recientes', p.papersRecientes.descripcion));
  main.append(...creditosAgrupados(p.secciones.flatMap(s => s.tarjetas)));
}

/**
 * Créditos al pie, en un desplegable discreto y agrupados por fuente (no por tarjeta): crecen con la cantidad de
 * organismos, no de notas. Cumple la atribución de las licencias (CC BY: autor, licencia y enlace al material «de
 * cualquier manera razonable»; NASA y NSIDC: reconocerlos como fuente) porque cada tarjeta ya enlaza a su nota
 * original y acá figuran, por fuente, los autores de las imágenes y las licencias de imágenes y extractos.
 */
function creditosAgrupados(tarjetas: Tarjeta[]): HTMLElement[] {
  interface Grupo { imagenes: number; extractos: number; autores: Set<string>; licencias: Map<string, string | undefined> }
  const grupos = new Map<string, Grupo>();
  const vistas = new Set<string>();
  for (const t of tarjetas) {
    if (!(t.credito || t.textoCredito) || vistas.has(t.enlace ?? t.titulo)) continue;
    vistas.add(t.enlace ?? t.titulo);
    const fuente = t.autor.replace(/ \(inglés\)$/, '');
    const g = grupos.get(fuente) ?? { imagenes: 0, extractos: 0, autores: new Set(), licencias: new Map() };
    grupos.set(fuente, g);
    if (t.credito) {
      g.imagenes++;
      if (t.licencia) g.licencias.set(t.licencia, t.licenciaUrl);
      // «NASA Earth Observatory / Lauren Dauphin», «Lu Chiberry / CADIC-CONICET»: el autor es la parte que no es la fuente.
      for (const parte of t.credito.split(' / ')) if (!parte.includes(fuente) && !fuente.includes(parte)) g.autores.add(parte.trim());
    }
    if (t.textoCredito) {
      g.extractos++;
      if (t.textoLicencia) g.licencias.set(t.textoLicencia, t.textoLicenciaUrl);
    }
  }
  if (!grupos.size) return [];

  const creditos = el('details', 'sec-creditos');
  creditos.append(el('summary', 'sec-creditos__titulo', 'Créditos de imágenes y textos'));
  creditos.append(el('p', 'sec-creditos__nota', 'Cada tarjeta enlaza a su nota original. Imágenes redimensionadas y recortadas para la tarjeta; extractos recortados del texto original.'));
  const lista = el('ul', 'sec-creditos__lista');
  for (const [fuente, g] of grupos) {
    const li = el('li');
    const que = [g.imagenes && 'imágenes', g.extractos && 'extractos'].filter(Boolean).join(' y ');
    li.append(el('strong', '', fuente), ` — ${que} · `);
    [...g.licencias].forEach(([nombre, url], i) => {
      if (i) li.append(', ');
      const a = el('a', '', nombre); if (url) a.href = url; li.append(a);
    });
    li.append('.');
    if (g.autores.size) li.append(` Autoría de las imágenes: ${[...g.autores].join(', ')}.`);
    lista.append(li);
  }
  creditos.append(lista);
  return [creditos];
}

const CHEVRON_ATRAS = 'M14 17.6538L8.3463 12L14 6.3463L15.0538 7.4L10.4538 12L15.0538 16.6L14 17.6538Z';
const CHEVRON_ADELANTE = 'M12.9463 12L8.3463 7.4L9.4 6.3463L15.0538 12L9.4 17.6538L8.3463 16.6L12.9463 12Z';
const icono = (d: string) => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;

function seccion(titulo: string, tarjetas: Tarjeta[], n: number) {
  const s = el('section', 'sec-carrusel');
  const hId = `sec-car-${n}`;
  s.setAttribute('aria-labelledby', hId);
  const cab = el('div', 'sec-carrusel__cab');
  const h2 = el('h2', 'sec-carrusel__titulo', titulo); h2.id = hId;
  const flechas = el('div', 'sec-flechas');
  const atras = el('button', 'sec-flecha'); atras.type = 'button'; atras.innerHTML = icono(CHEVRON_ATRAS); atras.setAttribute('aria-label', `Anteriores de ${titulo}`);
  const adelante = el('button', 'sec-flecha'); adelante.type = 'button'; adelante.innerHTML = icono(CHEVRON_ADELANTE); adelante.setAttribute('aria-label', `Siguientes de ${titulo}`);
  flechas.append(atras, el('span', 'sec-flechas__sep'), adelante);
  cab.append(h2, flechas);

  const pista = el('ul', 'sec-pista');
  pista.setAttribute('aria-label', titulo);
  for (const t of tarjetas) pista.append(tarjeta(t));
  const contador = el('p', 'sec-contador');
  contador.setAttribute('aria-live', 'polite');
  s.append(cab, pista, contador);

  const items = [...pista.children] as HTMLElement[];
  const pad = (v: number, d: number) => String(v).padStart(d, '0');
  const actualizar = () => {
    const r = pista.getBoundingClientRect();
    let primero = 0;
    items.forEach((it, i) => {
      const b = it.getBoundingClientRect();
      const completa = b.left >= r.left - 2 && b.right <= r.right + 2;
      it.classList.toggle('es-parcial', !completa);
      if (b.left < r.left + 4) primero = i;
    });
    contador.textContent = `${pad(Math.min(items.length, primero + 1), 2)}/${pad(items.length, 2)}`;
    atras.disabled = pista.scrollLeft <= 2;
    adelante.disabled = pista.scrollLeft + pista.clientWidth >= pista.scrollWidth - 2;
  };
  const paso = () => (items[1]?.getBoundingClientRect().left ?? 0) - (items[0]?.getBoundingClientRect().left ?? 0) || pista.clientWidth;
  atras.addEventListener('click', () => pista.scrollBy({ left: -paso(), behavior: 'smooth' }));
  adelante.addEventListener('click', () => pista.scrollBy({ left: paso(), behavior: 'smooth' }));
  pista.addEventListener('scroll', actualizar, { passive: true });
  new ResizeObserver(actualizar).observe(pista);
  requestAnimationFrame(actualizar);
  return s;
}

function listaPapers(papers: Paper[], textoTitulo: string, id: string, descripcion?: string) {
  const section = el('section', 'sec-papers');
  section.setAttribute('aria-labelledby', `${id}-titulo`);
  const titulo = el('h2', 'sec-carrusel__titulo', textoTitulo); titulo.id = `${id}-titulo`;
  const lista = el('ul', 'sec-papers__lista');
  // sort estable: los automáticos ya vienen por fecha de publicación descendente.
  for (const paper of [...papers].sort((a, b) => b.anio - a.anio)) {
    const li = el('li');
    const link = el('a', 'sec-paper'); link.href = paper.url; link.setAttribute('aria-label', paper.titulo);
    const principal = el('div', 'sec-paper__principal');
    principal.append(el('h3', 'sec-paper__titulo', paper.titulo), el('p', 'sec-paper__doi js-trunca', 'DOI · ' + paper.doi));
    const autores = el('div', 'sec-paper__autores');
    autores.append(el('span', 'sec-paper__etiqueta', 'Autores'), el('p', '', paper.autores.join(', ')));
    const publicacion = el('div', 'sec-paper__publicacion');
    const fecha = el('time', '', String(paper.anio)); fecha.dateTime = String(paper.anio);
    publicacion.append(el('span', 'sec-paper__etiqueta', 'Publicación'), el('p', '', paper.revista), fecha);
    const flecha = el('span', 'sec-paper__flecha'); flecha.setAttribute('aria-hidden', 'true'); flecha.innerHTML = icono(CHEVRON_ADELANTE);
    link.append(principal, autores, publicacion, flecha); li.append(link); lista.append(li);
  }
  section.append(titulo);
  if (descripcion) section.append(el('p', 'sec-carrusel__desc', descripcion));
  section.append(lista); return section;
}

function tarjeta(t: Tarjeta) {
  const li = el('li', 'sec-tarjeta');
  const a = el(t.enlace ? 'a' : 'div', 'sec-tarjeta__marco') as HTMLElement;
  if (t.enlace) { (a as HTMLAnchorElement).href = t.enlace; (a as HTMLAnchorElement).rel = 'noopener'; a.setAttribute('aria-label', t.titulo); }
  const img = el('img', 'sec-tarjeta__img');
  img.src = t.imagen; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.width = 706; img.height = 386;
  img.addEventListener('error', () => { img.src = '/secciones/tarjeta-ejemplo.webp'; }, { once: true });
  const cuerpo = el('div', 'sec-tarjeta__cuerpo');
  // Fuente y fecha en una sola línea: si la fuente no entra se trunca (la fecha nunca) y el hover la revela.
  const meta = el('p', 'sec-tarjeta__meta');
  const fecha = el('time', '', t.fecha);
  if (t.fechaISO) fecha.dateTime = t.fechaISO;
  meta.append(el('span', 'sec-tarjeta__fuente js-trunca', t.autor), el('span', 'sec-tarjeta__sep'), fecha);
  const h3 = el('h3', 'sec-tarjeta__titulo js-clamp', t.titulo);
  if (t.categoria) cuerpo.append(el('p', 'sec-tarjeta__categoria js-trunca', t.categoria));
  cuerpo.append(meta, h3, el('p', 'sec-tarjeta__bajada js-clamp', t.bajada));
  // Figma: borde exterior blanco de 8 px (marco) y borde interior de 1 px con radio 16 (interior).
  const interior = el('div', 'sec-tarjeta__interior');
  interior.append(img, cuerpo);
  a.append(interior);
  li.append(a);
  return li;
}

/**
 * Textos que respetan la composición:
 * · .js-trunca (una línea): si no entra se corta con «…»; al pasar el mouse o enfocar su tarjeta o fila, una copia
 *   del texto (.js-trunca__movil, aria-hidden) reemplaza a la truncada y hace un loop de ida y vuelta (deslizar hasta
 *   el final, pausa, volver, pausa) mientras dure el hover, para poder leerlo entero. Solo se anima transform con la
 *   Web Animations API (compositor): animar text-indent recalculaba el layout en cada cuadro y se trababa.
 *   Con «reducir movimiento» no hay loop: el texto completo queda en el atributo title.
 * · .js-clamp (varias líneas, con line-clamp en CSS): si se corta, el texto completo queda en el atributo title.
 * Se vuelve a medir al cambiar el tamaño y cuando terminan de cargar las fuentes.
 */
function observarTextos(raiz: HTMLElement) {
  const truncables = [...raiz.querySelectorAll<HTMLElement>('.js-trunca')];
  const recortables = [...raiz.querySelectorAll<HTMLElement>('.js-clamp')];
  const fijos = new Map<HTMLElement, HTMLElement>();
  for (const e of truncables) {
    const contenido = e.textContent ?? '';
    const fijo = el('span', 'js-trunca__fijo', contenido);
    const movil = el('span', 'js-trunca__movil', contenido);
    movil.setAttribute('aria-hidden', 'true');
    e.replaceChildren(fijo, movil);
    fijos.set(e, fijo);
  }
  const medir = () => {
    const rango = document.createRange();
    for (const e of truncables) {
      // Ancho real del texto con subpíxeles (scrollWidth redondea y dejaba 1–2 letras sin revelar).
      rango.selectNodeContents(fijos.get(e)!);
      const desborde = Math.ceil(rango.getBoundingClientRect().width - e.clientWidth);
      e.classList.toggle('es-truncado', desborde > 1);
      e.dataset.desborde = String(Math.max(0, desborde));
      if (movimientoReducido.matches && desborde > 1) e.title = fijos.get(e)!.textContent ?? '';
      else e.removeAttribute('title');
    }
    for (const e of recortables) {
      if (e.scrollHeight - e.clientHeight > 1) e.title = e.textContent ?? '';
      else e.removeAttribute('title');
    }
  };
  let pendiente = 0;
  const programar = () => { cancelAnimationFrame(pendiente); pendiente = requestAnimationFrame(medir); };
  const ro = new ResizeObserver(programar);
  for (const e of [...truncables, ...recortables]) ro.observe(e);
  document.fonts?.ready.then(programar);
  programar();

  // Loop de lectura: ida a ~30 px/s (mín. 1,2 s), pausa de 1,4 s en el final, vuelta, pausa en el inicio, y repite.
  const VELOCIDAD = 30; // px/s
  const PAUSA = 1400; // ms
  const SUAVE = 'cubic-bezier(.4, 0, .3, 1)';
  const enCurso = new Map<HTMLElement, Animation[]>();
  const detener = (zona: HTMLElement) => { enCurso.get(zona)?.forEach(a => a.cancel()); enCurso.delete(zona); };
  const iniciar = (zona: HTMLElement) => {
    detener(zona);
    if (movimientoReducido.matches) return;
    const loops = [...zona.querySelectorAll<HTMLElement>('.es-truncado > .js-trunca__movil')].map(movil => {
      const d = Number(movil.parentElement!.dataset.desborde) || 0;
      const ida = Math.max(1200, (d / VELOCIDAD) * 1000);
      const total = 2 * ida + 2 * PAUSA;
      const a = ida / total, b = (ida + PAUSA) / total, c = (2 * ida + PAUSA) / total;
      return movil.animate([
        { transform: 'translateX(0)', offset: 0, easing: SUAVE },
        { transform: `translateX(${-d}px)`, offset: a },
        { transform: `translateX(${-d}px)`, offset: b, easing: SUAVE },
        { transform: 'translateX(0)', offset: c },
        { transform: 'translateX(0)', offset: 1 },
      ], { duration: total, delay: 350, iterations: Infinity });
    });
    enCurso.set(zona, loops);
  };
  // Zona de hover: la tarjeta o fila (el <a>) que contiene los textos truncables.
  const zonas = new Set(truncables.map(e => e.closest('a')).filter((a): a is HTMLAnchorElement => !!a));
  for (const zona of zonas) {
    zona.addEventListener('pointerenter', () => iniciar(zona));
    zona.addEventListener('pointerleave', () => detener(zona));
    zona.addEventListener('focusin', () => { if (zona.matches(':focus-visible')) iniciar(zona); });
    zona.addEventListener('focusout', () => detener(zona));
  }
}
const movimientoReducido = matchMedia('(prefers-reduced-motion: reduce)');

// Al final: armar() usa las constantes de arriba (icono, CHEVRON_*), que recién existen después de declararse.
if (main) { armar(main, PAGINAS[id]); observarTextos(main); }
