// Actualiza automáticamente las tarjetas que promocionan notas y papers de las fuentes autorizadas.
// El sitio no aloja el contenido: cada tarjeta muestra título, organismo, fecha y, si la licencia lo permite,
// un extracto citado del organismo, y enlaza a la nota original.
//
//   node scripts/actualizar-noticias.mjs          → actualiza automaticas.json (se publica) y candidatas.json (no se publica)
//   node scripts/actualizar-noticias.mjs --seco   → muestra lo que encontraría, sin escribir
//   node scripts/actualizar-noticias.mjs --dias 60 --dias-papers 60
//
// · automaticas.json: notas y papers que pasan todos los controles automáticos. Lo leen /noticias/ e /investigaciones/.
// · candidatas.json: lo que necesita una persona (CADIC fuera de la etiqueta Antártida, preprints, notas que no abren).
// Detalle y criterios: exploraciones/hero/src/secciones/NOTICIAS.md. Sin dependencias: Node ≥ 22. OPENALEX_API_KEY opcional.
import { readFile, writeFile, appendFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SECCIONES = `${ROOT}exploraciones/hero/src/secciones/`;
const AUTOMATICAS = `${SECCIONES}automaticas.json`;
const CANDIDATAS = `${SECCIONES}candidatas.json`;

const args = process.argv.slice(2);
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(`--${nombre}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : porDefecto;
};
const SECO = args.includes('--seco');
const DIAS_NOTICIAS = Number(opcion('dias', 120));
const DIAS_PAPERS = Number(opcion('dias-papers', 120));
const MAX_NOTAS = 20; // notas guardadas; la página muestra 12, con un máximo de 4 por organismo (contenido.ts)
const MAX_PAPERS = 20; // papers automáticos visibles en /investigaciones/
const MAX_EXTRACTO = 280;
const HOY = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }); // AAAA-MM-DD, hora argentina
const desde = (dias) => new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);

// ── Pertinencia ─────────────────────────────────────────────────────────────
// ANTARTIDA: para portales generalistas (Armada). BICONTINENTAL: suma Tierra del Fuego y el canal Beagle (CADIC, papers).
const ANTARTIDA = /ant[aá]rt|antarc|rompehielos|ir[ií]zar|marambio|carlini|jubany|orcadas|base esperanza|base san mart[ií]n|belgrano ii|base petrel|shetland|isla 25 de mayo|king george|oc[eé]ano austral|southern ocean|pasaje drake|drake passage|weddell|bellingshausen|amundsen sea|ross sea|ozone hole|agujero de ozono|emperor penguin|ping[uü]ino emperador/i;
const BICONTINENTAL = new RegExp(`${ANTARTIDA.source}|tierra del fuego|fueguin|fuegian|canal beagle|beagle channel|isla de los estados|staten island|ushuaia|subant[aá]rt|sub-antarc|south georgia|georgias del sur|malvinas|falkland|scotia`, 'i');

// ── Fuentes autorizadas (README.md · «Fuentes editoriales») ────────────────
// texto: licencia que permite citar el extracto. Si `pie` existe, la página de la nota tiene que mostrar ese enlace
// de licencia; si no aparece, la tarjeta sale sin extracto. Sin `texto`, solo título y enlace.
// foto: permiso para reutilizar la foto de la nota (crédito y licencia que se muestran). Sin `foto`, la nota no se
// publica sola: toda tarjeta automática lleva foto, y solo se usan fotos con permiso documentado.
const CC_BY_25_AR = { nombre: 'CC BY 2.5 AR', url: 'https://creativecommons.org/licenses/by/2.5/ar/', pie: /licenses\/by\/2\.5\/ar/i };
const CC_BY_40 = { nombre: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/', pie: /licenses\/by\/4\.0/i };
const NSIDC_USO = { nombre: 'uso con crédito', url: 'https://nsidc.org/about/data-use-and-copyright', pie: null };
const NASA_USO = { nombre: 'uso con crédito', url: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', pie: null };
const FUENTES = [
  { clave: 'conicet', organismo: 'CONICET', idioma: 'es', metodo: 'HTML (etiqueta Antártida; sin feed)', url: 'https://www.conicet.gov.ar/tag/antartida/', filtro: null, texto: CC_BY_25_AR, foto: { credito: 'CONICET', ...CC_BY_25_AR }, leer: leerConicet },
  { clave: 'cadic', organismo: 'CADIC-CONICET', idioma: 'es', metodo: 'RSS (etiqueta Antártida; feed general a revisión)', url: 'https://cadic.conicet.gov.ar/tag/antartida/feed/', extra: 'https://cadic.conicet.gov.ar/feed/', filtro: BICONTINENTAL, texto: CC_BY_25_AR, foto: { credito: 'CADIC-CONICET', ...CC_BY_25_AR }, leer: leerCadic },
  { clave: 'armada', organismo: 'Armada Argentina', idioma: 'es', metodo: 'HTML (listado de noticias; sin RSS)', url: 'https://www.argentina.gob.ar/defensa/armada/noticias', filtro: ANTARTIDA, texto: CC_BY_40, foto: { credito: 'Armada Argentina', ...CC_BY_40, permisoUrl: 'https://www.argentina.gob.ar/terminos-y-condiciones' }, leer: leerArmada },
  { clave: 'aad', organismo: 'Australian Antarctic Program', idioma: 'en', metodo: 'RSS', url: 'https://www.antarctica.gov.au/news/rss/', filtro: null, texto: null, foto: null, leer: leerRss }, // © Commonwealth, todos los derechos reservados (about-us/copyright, 22/11/2026)
  { clave: 'nsidc', organismo: 'NSIDC', idioma: 'en', metodo: 'HTML (Sea Ice Today · área «Antarctica»)', url: 'https://nsidc.org/sea-ice-today/analyses', filtro: ANTARTIDA, texto: NSIDC_USO, foto: { credito: 'NSIDC, Universidad de Colorado Boulder', ...NSIDC_USO }, leer: leerNsidc },
  { clave: 'bas', organismo: 'British Antarctic Survey', idioma: 'en', metodo: 'RSS (WordPress)', url: 'https://www.bas.ac.uk/feed/', manual: 'https://www.bas.ac.uk/news/', filtro: ANTARTIDA, texto: null, foto: null, leer: leerRss },
  // DNA / IAA: publica en cancilleria.gob.ar, que no declara licencia (verificado el 22/11/2026). Sus notas van a revisión.
  { clave: 'dna', organismo: 'Cancillería Argentina', idioma: 'es', metodo: 'HTML (noticias de Cancillería, de la que depende la DNA; sin RSS de noticias)', url: 'https://www.cancilleria.gob.ar/es/actualidad/noticias', filtro: ANTARTIDA, texto: null, foto: null, leer: leerCancilleria },
  // NASA: «generally not subject to copyright», uso educativo e informativo con crédito; las imágenes de terceros
  // llevan © y no se usan. Solo Earth Observatory, cuyas imágenes llevan «NASA Earth Observatory image by …».
  { clave: 'nasa', organismo: 'NASA Earth Observatory', idioma: 'en', metodo: 'API WordPress de science.nasa.gov (búsqueda «antarctica»)', url: 'https://science.nasa.gov/wp-json/wp/v2/posts?search=antarctica&orderby=date&order=desc&per_page=50&_fields=date,link,title,excerpt', filtro: ANTARTIDA,
    texto: NASA_USO, foto: { ...NASA_USO, pie: /NASA Earth Observatory (?:images?|maps?|animations?|data visualizations?) by/, excluir: /©|&copy;|copyright/i, credito: (html) => {
        const autor = html.match(/NASA Earth Observatory (?:images?|maps?|animations?|data visualizations?) by ([^,.<]+)/)?.[1];
        return autor ? `NASA Earth Observatory / ${texto(autor)}` : 'NASA Earth Observatory';
      } },
    leer: leerNasa },
];
const FOTOS_DIR = `${ROOT}exploraciones/hero/public/secciones/noticias/auto/`;
const FOTOS_URL = '/secciones/noticias/auto/';

// Instituciones para OpenAlex (verificadas en api.openalex.org/institutions el 22/11/2026).
const INSTITUCIONES = [
  { id: 'I4405287184', nombre: 'CADIC-CONICET', ror: 'https://ror.org/04bpvs643' },
  { id: 'I4210125239', nombre: 'Instituto Antártico Argentino', ror: 'https://ror.org/02vyk6z19' },
];
const TIPOS_PUBLICABLES = new Set(['article', 'review', 'letter']); // preprints y datasets van a revisión humana
const IGNORAR_TIPOS = new Set(['erratum', 'paratext', 'editorial', 'peer-review']);

// ── Red: User-Agent honesto, respeto de Crawl-delay por host ───────────────
const UA = 'AntarisPolarBot/1.0 (+https://github.com/szadsky/antaris-polar)';
const ESPERA_HOST = { 'www.argentina.gob.ar': 10_000, 'www.cancilleria.gob.ar': 10_000, 'nsidc.org': 5_000 }; // robots.txt
const ultimoPedido = new Map();
// Un reintento ante fallas de red o 5xx (no ante bloqueos explícitos como el 202 vacío de BAS).
async function pedir(url, opciones = {}) {
  try {
    return await pedirUnaVez(url, opciones);
  } catch (e) {
    if (!/fetch failed|timeout|aborted|HTTP 5\d\d/i.test(e.message)) throw e;
    await new Promise((r) => setTimeout(r, 15_000));
    return pedirUnaVez(url, opciones);
  }
}
async function pedirUnaVez(url, { json = false } = {}) {
  const host = new URL(url).host;
  const espera = (ultimoPedido.get(host) ?? 0) + (ESPERA_HOST[host] ?? 1_000) - Date.now();
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  ultimoPedido.set(host, Date.now());
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: json ? 'application/json' : '*/*' }, signal: AbortSignal.timeout(30_000), redirect: 'follow' });
  const cuerpo = await res.text();
  if (res.status !== 200 || !cuerpo.trim()) throw new Error(`HTTP ${res.status}${cuerpo.trim() ? '' : ' (respuesta vacía)'}`);
  return json ? JSON.parse(cuerpo) : cuerpo;
}

// ── Utilidades de texto ─────────────────────────────────────────────────────
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', laquo: '«', raquo: '»' };
const decodificar = (s = '') => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);?/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);?/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTIDADES[n.toLowerCase()] ?? m);
const texto = (s = '') => decodificar(decodificar(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const recortar = (s, n) => {
  const limpio = s.replace(/\s*(?:\.\.\.|…)\s*$/, '').trim();
  return limpio.length > n ? `${limpio.slice(0, n).replace(/\s+\S*$/, '')}…` : limpio + (limpio === s.trim() ? '' : '…');
};
const etiqueta = (xml, tag) => xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] ?? '';
const absoluta = (href, base) => new URL(decodificar(href), base).href;
const fechaIso = (s) => { const d = new Date(s); return Number.isNaN(+d) ? null : d.toISOString().slice(0, 10); };
// Fecha RSS («Thu, 19 Nov 2026 00:00:00 +1100») tal como la publica la fuente, sin pasarla a UTC (que la corre un día).
const MESES = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
const fechaRss = (s) => {
  const m = s.match(/(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})/);
  return m && MESES[m[2].toLowerCase()] ? `${m[3]}-${MESES[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}` : fechaIso(s);
};
const clave = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const slug = (t) => clave(t).split(' ').slice(0, 8).join('-');
const normalizarUrl = (u) => u.replace(/^http:/, 'https:').replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();

// ── Lectores por fuente: devuelven [{ titulo, url, fecha, extracto, soloRevision? }] ──
async function leerRss(f, url = f.url) {
  const xml = await pedir(url);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => ({
    titulo: texto(etiqueta(it, 'title')),
    url: decodificar(etiqueta(it, 'link')).trim(),
    fecha: fechaRss(texto(etiqueta(it, 'pubDate'))),
    extracto: texto(etiqueta(it, 'description')).replace(/\s*Sigue leyendo\s*→?$/, ''),
  }));
}

// La etiqueta Antártida de CADIC se publica sola; lo que solo coincide por palabras en el feed general va a revisión.
async function leerCadic(f) {
  const etiquetadas = await leerRss(f);
  const vistas = new Set(etiquetadas.map((n) => normalizarUrl(n.url)));
  const generales = (await leerRss(f, f.extra))
    .filter((n) => !vistas.has(normalizarUrl(n.url)) && f.filtro.test(`${n.titulo} ${n.extracto}`))
    .map((n) => ({ ...n, soloRevision: 'Coincide por palabras clave en el feed general de CADIC, fuera de la etiqueta Antártida.' }));
  return [...etiquetadas, ...generales];
}

async function leerConicet(f) {
  const html = await pedir(f.url);
  const re = /<div class="nota post-\d+"><a href="([^"]+)"[^>]*><div class="panel-body"><time>(\d{2})\/(\d{2})\/(\d{4})[^<]*<\/time><h2[^>]*>([\s\S]*?)<br\s*\/?>\s*<small>([\s\S]*?)<\/small>/g;
  return [...html.matchAll(re)].map(([, url, d, m, a, titulo, extracto]) => ({
    titulo: texto(titulo), url: absoluta(url, f.url), fecha: `${a}-${m}-${d}`, extracto: texto(extracto),
  }));
}

// La Armada publica muchas notas no antárticas: cada página del listado cubre ~2 semanas, así que se leen 4 páginas
// (?page=0..3, unos 3 meses) respetando el Crawl-delay de 10 s. Se corta antes si una página ya es más vieja que la ventana.
const PAGINAS_ARMADA = 4;
async function leerArmada(f) {
  const re = /<a href="(\/noticias\/[^"]+)" class="panel panel-default">(?:<div style="background-image:url\([^)]+\);"[^>]*><\/div>)?\s*<div class="panel-body">\s*<time datetime='(\d{4}-\d{2}-\d{2})[^']*'>[^<]*<\/time>\s*<h3>([\s\S]*?)<\/h3>\s*(?:<p class="text-muted">([\s\S]*?)<\/p>\s*<\/div>)?/g;
  const notas = [];
  for (let pagina = 0; pagina < PAGINAS_ARMADA; pagina++) {
    let html;
    try {
      html = await pedir(pagina ? `${f.url}?page=${pagina}` : f.url);
    } catch (e) {
      if (!pagina) throw e; // sin la primera página no hay nada; las siguientes son un extra
      console.log(`::notice title=Armada Argentina::Página ${pagina} sin respuesta (${e.message}); se usan las anteriores.`);
      break;
    }
    const lote = [...html.matchAll(re)].map(([, url, fecha, titulo, extracto = '']) => ({
      titulo: texto(titulo), url: absoluta(url, f.url), fecha, extracto: texto(extracto),
    }));
    notas.push(...lote);
    if (!lote.length || lote.every((n) => n.fecha < desde(DIAS_NOTICIAS))) break;
  }
  return notas;
}

async function leerNsidc(f) {
  const html = await pedir(f.url);
  const bloques = html.split(/<article data-history-node-id=/).slice(1).filter((b) => /node--type-article/.test(b.slice(0, 300)));
  return bloques.map((b) => ({
    areas: [...(b.match(/field--name-field-geographical-area[\s\S]*?<\/div><\/div>/)?.[0] ?? '').matchAll(/field__item">([^<]+)</g)].map((m) => m[1].trim()),
    titulo: texto(b.match(/field--name-extra-field-node-title[\s\S]*?<a [^>]*>([\s\S]*?)<\/a>/)?.[1]),
    url: absoluta(b.match(/about="([^"]+)"/)?.[1] ?? '', f.url),
    fecha: b.match(/<time datetime="(\d{4}-\d{2}-\d{2})/)?.[1] ?? null,
    extracto: texto(b.match(/field--name-body[^>]*>([\s\S]*?)<\/div>/)?.[1]),
  })).filter((n) => n.areas.includes('Antarctica')).map(({ areas, ...n }) => n);
}

async function leerCancilleria(f) {
  const html = await pedir(f.url);
  const re = /<a href="(\/es\/actualidad\/noticias\/[^"]+)" class="novedades-home-link">[\s\S]*?content="(\d{4}-\d{2}-\d{2})[^"]*"[\s\S]*?views-field-title-1[^>]*>\s*<span class="field-content">([\s\S]*?)<\/span>[\s\S]*?views-field-field-copete-com">\s*<div class="field-content">([\s\S]*?)<\/div>/g;
  return [...html.matchAll(re)].map(([, url, fecha, titulo, extracto]) => ({ titulo: texto(titulo), url: absoluta(url, f.url), fecha, extracto: texto(extracto) }));
}

// La búsqueda de WordPress también devuelve notas que solo nombran la Antártida al pasar: el filtro ANTARTIDA las limpia.
async function leerNasa(f) {
  const posts = await pedir(f.url, { json: true });
  return posts.filter((p) => p.link.includes('/earth/earth-observatory/')).map((p) => ({
    titulo: texto(p.title.rendered), url: p.link, fecha: p.date.slice(0, 10), extracto: texto(p.excerpt.rendered),
  }));
}

// Abre la nota: confirma que existe, toma la fecha publicada y comprueba el enlace de licencia del pie.
async function inspeccionarArticulo(url) {
  try {
    const html = await pedir(url);
    const meta = (prop) => decodificar(html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i'))?.[1]
      ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'))?.[1] ?? '') || null;
    const fecha = meta('article:published_time') ?? meta('dc.date') ?? meta('date') ?? html.match(/<time[^>]+datetime=["'](\d{4}-\d{2}-\d{2})/)?.[1] ?? null;
    // Foto principal: og:image; si no hay (NSIDC), la primera imagen de contenido de la nota (no logos ni íconos).
    const contenido = [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => m[1])
      .find((src) => /\/(wp-content\/uploads|sites\/default\/files|site\/assets\/files)\//.test(src) && !/logo|icon|avatar|sprite|banner/i.test(src));
    const foto = meta('og:image') ?? meta('twitter:image') ?? contenido ?? null;
    return { fechaArticulo: fecha ? fecha.slice(0, 10) : null, foto: foto ? absoluta(foto, url) : null, html };
  } catch (e) {
    return { error: e.message };
  }
}

// Descarga la foto y la deja como WebP local (máx. 1100 px de ancho), igual que las tarjetas curadas.
// sharp viene de las dependencias del hero (npm --prefix exploraciones/hero ci). Devuelve null si es muy chica (logo).
let sharp;
async function guardarFoto(url, id) {
  sharp ??= createRequire(`${ROOT}exploraciones/hero/package.json`)('sharp');
  const host = new URL(url).host;
  const espera = (ultimoPedido.get(host) ?? 0) + (ESPERA_HOST[host] ?? 1_000) - Date.now();
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
  ultimoPedido.set(host, Date.now());
  const bajar = () => fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60_000) });
  // Un reintento ante cortes de red (argentina.gob.ar a veces corta la conexión de Node en la primera descarga).
  const res = await bajar().catch(async () => { await new Promise((r) => setTimeout(r, 15_000)); return bajar(); });
  if (!res.ok) throw new Error(`HTTP ${res.status} al bajar la foto`);
  const imagen = sharp(Buffer.from(await res.arrayBuffer())).rotate();
  const { width = 0, height = 0 } = await imagen.metadata();
  if (width < 600 || height < 300) return null;
  if (SECO) return `${FOTOS_URL}${id}.webp`;
  await mkdir(FOTOS_DIR, { recursive: true });
  await imagen.resize({ width: 1100, withoutEnlargement: true }).webp({ quality: 80 }).toFile(`${FOTOS_DIR}${id}.webp`);
  return `${FOTOS_URL}${id}.webp`;
}

// ── Papers: OpenAlex ────────────────────────────────────────────────────────
const resumenOpenAlex = (inv) => {
  if (!inv) return '';
  const palabras = [];
  for (const [p, pos] of Object.entries(inv)) for (const i of pos) palabras[i] = p;
  return palabras.join(' ');
};
async function buscarPapers() {
  const ids = INSTITUCIONES.map((i) => i.id).join('|');
  const campos = 'id,doi,display_name,publication_date,publication_year,type,authorships,primary_location,abstract_inverted_index';
  const claveApi = process.env.OPENALEX_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY)}` : '';
  const consulta = `https://api.openalex.org/works?filter=authorships.institutions.lineage:${ids},from_publication_date:${desde(DIAS_PAPERS)}&sort=publication_date:desc&per_page=100&select=${campos}`;
  const datos = await pedir(consulta + claveApi, { json: true });
  const pertinentes = [];
  for (const w of datos.results) {
    if (!w.doi || IGNORAR_TIPOS.has(w.type)) continue;
    // El resumen se usa solo en memoria para decidir pertinencia; no se guarda.
    const coincidencia = `${w.display_name} ${resumenOpenAlex(w.abstract_inverted_index)}`.match(BICONTINENTAL)?.[0];
    if (!coincidencia) continue;
    const doi = w.doi.replace(/^https?:\/\/doi\.org\//i, '').toLowerCase();
    pertinentes.push({
      titulo: texto(w.display_name),
      autores: w.authorships.map((a) => a.author.display_name),
      revista: w.primary_location?.source?.display_name ?? null,
      anio: w.publication_year,
      fecha: w.publication_date,
      tipo: w.type,
      doi,
      url: `https://doi.org/${doi}`,
      fuenteMetadatos: `https://api.openalex.org/works/${w.id.split('/').pop()}`,
      instituciones: INSTITUCIONES.filter((i) => w.authorships.some((a) => a.institutions.some((x) => x.id.endsWith(i.id) || x.lineage?.some((l) => l.endsWith(i.id))))).map((i) => i.nombre),
      pertinencia: coincidencia,
    });
  }
  return { pertinentes, consulta, total: datos.meta?.count ?? datos.results.length };
}

// ── Estado previo y conjuntos de lo ya conocido ─────────────────────────────
const leerJson = async (f, porDefecto) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : porDefecto);
const noticias = await leerJson(`${SECCIONES}noticias.json`, { notas: [] });
const investigaciones = await leerJson(`${SECCIONES}investigaciones.json`, { noticias: [], papers: [] });
const automaticasPrevias = await leerJson(AUTOMATICAS, { notas: [], papers: [] });
const candidatasPrevias = await leerJson(CANDIDATAS, { noticias: [], papers: [] });

const urlsDe = (lista) => lista.flatMap((n) => [n.url, ...(n.tambienEn ?? []).map((t) => t.url)]).map(normalizarUrl);
const doiDe = (u) => u?.match(/10\.\d{4,9}\/\S+/)?.[0].toLowerCase() ?? null;
const urlsCuradas = new Set(urlsDe([...noticias.notas, ...investigaciones.noticias]));
const doisCurados = new Set([
  ...investigaciones.papers.map((p) => p.doi.toLowerCase()),
  ...[...noticias.notas, ...investigaciones.noticias].map((n) => doiDe(n.estudioUrl)).filter(Boolean),
]);
const urlsConocidas = new Set([...urlsCuradas, ...urlsDe(automaticasPrevias.notas), ...urlsDe(candidatasPrevias.noticias)]);
const doisConocidos = new Set([...doisCurados, ...automaticasPrevias.papers.map((p) => p.doi), ...candidatasPrevias.papers.map((p) => p.doi)]);

// Con la lista llena, no tiene sentido abrir notas más viejas que la última visible.
const porFecha = (a, b) => (b.fecha ?? '').localeCompare(a.fecha ?? '');
const piso = (lista, max) => (lista.length >= max ? [...lista].sort(porFecha)[max - 1].fecha : '0000-00-00');
const pisoNotas = [desde(DIAS_NOTICIAS), piso(automaticasPrevias.notas, MAX_NOTAS)].sort().at(-1);
const pisoPapers = piso(automaticasPrevias.papers, MAX_PAPERS);

// ── Noticias ────────────────────────────────────────────────────────────────
const estadoFuentes = [];
const reintentar = [];
const nuevasAuto = [];
const nuevasRevision = [];
for (const f of FUENTES) {
  const estado = { organismo: f.organismo, metodo: f.metodo, url: f.url };
  try {
    const todas = (await f.leer(f)).filter((n) => n.url && n.titulo);
    const pertinentes = todas.filter((n) => !f.filtro || n.soloRevision || f.filtro.test(`${n.titulo} ${n.extracto}`));
    const nuevas = pertinentes.filter((n) => n.fecha && n.fecha >= pisoNotas && !urlsConocidas.has(normalizarUrl(n.url)));
    let publicadas = 0;
    for (const n of nuevas) {
      // CONICET y CADIC suelen publicar la misma nota: una sola tarjeta, con el otro enlace en «tambienEn».
      const gemela = [...nuevasAuto, ...nuevasRevision].find((c) => clave(c.titulo) === clave(n.titulo));
      if (gemela) { gemela.tambienEn = [...(gemela.tambienEn ?? []), { organismo: f.organismo, url: n.url }]; urlsConocidas.add(normalizarUrl(n.url)); continue; }

      const art = await inspeccionarArticulo(n.url);
      // Falla de red al abrir la nota: no se registra, así la próxima corrida la vuelve a intentar.
      if (art.error) { reintentar.push(`${f.organismo}: ${n.titulo} (${art.error})`); continue; }
      const id = `${f.clave}-${slug(n.titulo)}`;
      // En las CC, el pie de la nota debe mostrar la licencia; en NASA, el crédito propio y ninguna marca de copyright.
      const licenciaOk = (l) => l && (!l.pie || l.pie.test(art.html)) && (!l.excluir || !l.excluir.test(art.html));
      const textoOk = licenciaOk(f.texto) && Boolean(n.extracto);
      const fotoPermitida = licenciaOk(f.foto) && art.foto;

      // Toda tarjeta automática lleva foto con permiso, extracto con permiso y no viene solo por palabras clave.
      let motivo = n.soloRevision
        ?? (!f.foto ? 'La fuente no tiene permiso documentado para reutilizar fotos.'
          : !licenciaOk(f.foto) ? 'La página de la nota no muestra la licencia esperada.'
            : !art.foto ? 'La nota no tiene foto principal.'
              : !textoOk ? 'La nota no tiene un extracto publicable.' : null);
      let src = null;
      if (!motivo && fotoPermitida) {
        try {
          src = await guardarFoto(art.foto, id);
          if (!src) motivo = 'La foto de la nota es muy chica (probablemente un logo).';
        } catch (e) {
          reintentar.push(`${f.organismo}: ${n.titulo} (foto: ${e.message})`); continue;
        }
      }
      urlsConocidas.add(normalizarUrl(n.url));
      const nota = {
        id,
        titulo: n.titulo,
        organismo: f.organismo,
        fecha: art.fechaArticulo ?? n.fecha,
        idioma: f.idioma,
        url: n.url,
        extracto: textoOk ? recortar(n.extracto, MAX_EXTRACTO) : null,
        licenciaTexto: textoOk ? { nombre: f.texto.nombre, url: f.texto.url } : null,
        imagen: src ? {
          src,
          original: art.foto,
          credito: typeof f.foto.credito === 'function' ? f.foto.credito(art.html) : f.foto.credito,
          licencia: f.foto.nombre,
          licenciaUrl: f.foto.url,
          permisoUrl: f.foto.permisoUrl ?? n.url,
          modificaciones: 'Redimensionada y convertida a WebP; recorte visual para la card.',
        } : null,
        detectadaEl: HOY,
      };
      if (motivo) nuevasRevision.push({ estado: 'pendiente', motivo, fotoOriginal: art.foto ?? null, ...nota });
      else { nuevasAuto.push(nota); publicadas++; }
    }
    Object.assign(estado, { estado: 'ok', leidas: todas.length, pertinentes: pertinentes.length, nuevas: nuevas.length, publicadas });
  } catch (e) {
    Object.assign(estado, { estado: 'error', error: e.message, ...(f.manual && { revisarAMano: f.manual }) });
    console.log(`::warning title=${f.organismo}::No se pudo leer ${f.url} (${e.message}).${f.manual ? ` Revisar a mano: ${f.manual}` : ''}`);
  }
  estadoFuentes.push(estado);
  console.log(`${estado.estado === 'ok' ? '✓' : '✗'} ${f.organismo}: ${estado.estado === 'ok' ? `${estado.leidas} leídas · ${estado.pertinentes} pertinentes · ${estado.nuevas} nuevas · ${estado.publicadas} publicables` : estado.error}`);
}

// ── Papers ──────────────────────────────────────────────────────────────────
let nuevosAuto = [];
let nuevosRevision = [];
try {
  const r = await buscarPapers();
  // Con la lista llena, «>» y no «>=»: un empate con el último guardado quedaría afuera por el tope y se volvería a anotar cada día.
  const papersLlenos = automaticasPrevias.papers.length >= MAX_PAPERS;
  const nuevos = r.pertinentes.filter((p) => !doisConocidos.has(p.doi) && (papersLlenos ? p.fecha > pisoPapers : p.fecha >= pisoPapers));
  for (const p of nuevos) {
    if (TIPOS_PUBLICABLES.has(p.tipo) && p.revista) nuevosAuto.push({ ...p, detectadaEl: HOY });
    else nuevosRevision.push({ estado: 'pendiente', motivo: p.revista ? `Tipo «${p.tipo}» (sin revisión por pares o no es artículo).` : 'Sin revista identificada en OpenAlex.', ...p, detectadaEl: HOY });
  }
  estadoFuentes.push({ organismo: 'OpenAlex', metodo: 'API (CADIC-CONICET e IAA)', url: r.consulta, estado: 'ok', leidas: r.total, pertinentes: r.pertinentes.length, nuevas: nuevos.length, publicadas: nuevosAuto.length });
  console.log(`✓ OpenAlex: ${r.total} trabajos desde ${desde(DIAS_PAPERS)} · ${r.pertinentes.length} pertinentes · ${nuevos.length} nuevos · ${nuevosAuto.length} publicables`);
} catch (e) {
  estadoFuentes.push({ organismo: 'OpenAlex', estado: 'error', error: e.message });
  console.log(`::warning title=OpenAlex::${e.message}`);
}

// ── Salida ──────────────────────────────────────────────────────────────────
const noCurada = (n) => !urlsCuradas.has(normalizarUrl(n.url)); // si una nota pasa a las curadas, deja la franja automática
const notas = [...nuevasAuto, ...automaticasPrevias.notas].filter(noCurada).sort(porFecha).slice(0, MAX_NOTAS);
const papers = [...nuevosAuto, ...automaticasPrevias.papers].filter((p) => !doisCurados.has(p.doi)).sort(porFecha).slice(0, MAX_PAPERS);
const cambiaAuto = JSON.stringify({ notas, papers }) !== JSON.stringify({ notas: automaticasPrevias.notas, papers: automaticasPrevias.papers });
const automaticas = {
  aviso: 'Generado por scripts/actualizar-noticias.mjs. No editar a mano: para destacar una nota, pasarla a noticias.json (ver NOTICIAS.md).',
  actualizadoEl: cambiaAuto ? HOY : automaticasPrevias.actualizadoEl ?? HOY,
  notas,
  papers,
};
const cambiaRevision = nuevasRevision.length + nuevosRevision.length > 0;
const candidatas = {
  aviso: 'Archivo de trabajo: el sitio NO lo importa. Son hallazgos que no pasaron los controles automáticos (ver «motivo»); una persona decide si los pasa a noticias.json o investigaciones.json.',
  actualizadoEl: cambiaRevision ? HOY : candidatasPrevias.actualizadoEl ?? HOY,
  noticias: [...nuevasRevision, ...candidatasPrevias.noticias].sort(porFecha),
  papers: [...nuevosRevision, ...candidatasPrevias.papers].sort(porFecha),
};

console.log(`\nPublicables: ${nuevasAuto.length} notas y ${nuevosAuto.length} papers · A revisión: ${nuevasRevision.length} notas y ${nuevosRevision.length} papers.`);
for (const r of reintentar) console.log(`::notice title=Se reintenta mañana::${r}`);
const linea = (x) => `  · ${x.fecha} [${x.organismo ?? x.revista}] ${x.titulo}${x.extracto === null ? ' (sin extracto)' : ''}\n    ${x.url}`;
if (SECO) {
  for (const x of [...nuevasAuto, ...nuevosAuto]) console.log(linea(x));
  if (nuevasRevision.length + nuevosRevision.length) console.log('A revisión:');
  for (const x of [...nuevasRevision, ...nuevosRevision]) console.log(`${linea(x)}\n    → ${x.motivo}`);
} else {
  if (cambiaAuto || !existsSync(AUTOMATICAS)) { await writeFile(AUTOMATICAS, `${JSON.stringify(automaticas, null, 2)}\n`); console.log('Escrito automaticas.json'); }
  // Fotos de notas que salieron de la lista: se borran para no acumular archivos en el repo.
  const enUso = new Set(notas.map((n) => n.imagen?.src.split('/').pop()));
  for (const archivo of existsSync(FOTOS_DIR) ? await readdir(FOTOS_DIR) : []) {
    if (!enUso.has(archivo)) { await unlink(`${FOTOS_DIR}${archivo}`); console.log(`Borrada foto sin uso: ${archivo}`); }
  }
  if (cambiaRevision || !existsSync(CANDIDATAS)) { await writeFile(CANDIDATAS, `${JSON.stringify(candidatas, null, 2)}\n`); console.log('Escrito candidatas.json'); }
}

// Resumen visible en la corrida de GitHub Actions.
if (process.env.GITHUB_STEP_SUMMARY) {
  const fila = (s) => `| ${s.organismo} | ${s.estado === 'ok' ? `${s.nuevas} nuevas · ${s.publicadas} publicadas` : `⚠️ ${s.error}${s.revisarAMano ? ` · [revisar a mano](${s.revisarAMano})` : ''}`} |`;
  await appendFile(process.env.GITHUB_STEP_SUMMARY, [
    `### Actualización automática · ${HOY}`, '', '| Fuente | Resultado |', '|---|---|', ...estadoFuentes.map(fila), '',
    ...[...nuevasAuto, ...nuevosAuto].map((x) => `- Publicada: [${x.titulo}](${x.url})`),
    ...[...nuevasRevision, ...nuevosRevision].map((x) => `- A revisión: [${x.titulo}](${x.url}) — ${x.motivo}`), '',
  ].join('\n'));
}
