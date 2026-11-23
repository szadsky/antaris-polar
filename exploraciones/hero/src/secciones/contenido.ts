import automaticasJson from './automaticas.json';
import investigaciones from './investigaciones.json';
import noticias from './noticias.json';

export interface Tarjeta {
  autor: string;
  fecha: string;
  titulo: string;
  bajada: string;
  imagen: string;
  enlace?: string;
  fechaISO?: string;
  categoria?: string;
  credito?: string;
  licencia?: string;
  licenciaUrl?: string;
  /** Atribución del extracto citado (franja automática); se lista en «Créditos de textos y fotografías». */
  textoCredito?: string;
  textoLicencia?: string;
  textoLicenciaUrl?: string;
}
export interface Seccion { titulo: string; tarjetas: Tarjeta[] }
export interface Paper { titulo: string; autores: string[]; revista: string; anio: number; doi: string; url: string }
export interface Pagina {
  titulo: string;
  bajada: string;
  modelo: { url: string; nombre: string; giro?: number; elevacion?: number };
  ejemplo: boolean;
  secciones: Seccion[];
  papers?: Paper[];
  papersRecientes?: { titulo: string; descripcion: string; lista: Paper[] };
  introduccion?: { titulo: string; texto: string };
}

// automaticas.json lo genera scripts/actualizar-noticias.mjs (GitHub Actions, diario). No se edita a mano.
interface NotaAutomatica {
  id: string; titulo: string; organismo: string; fecha: string; idioma: string; url: string;
  extracto: string; licenciaTexto: { nombre: string; url: string };
  imagen: { src: string; credito: string; licencia: string; licenciaUrl: string };
}
const automaticas = automaticasJson as unknown as { actualizadoEl: string; notas: NotaAutomatica[]; papers: (Paper & { fecha: string })[] };

const IMG = '/secciones/tarjeta-ejemplo.webp';
const fechaCorta = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T12:00:00Z'));
// Orden global por publicación; las secciones temáticas siguen la primera aparición.
const seccionesNoticias: Seccion[] = [];
const tarjetaNoticia = (n: typeof noticias.notas[number] | typeof investigaciones.noticias[number]): Tarjeta => ({
  autor: n.organismo + (n.idioma === 'en' ? ' (inglés)' : ''),
  fecha: fechaCorta(n.fecha),
  fechaISO: n.fecha, titulo: n.titulo, bajada: n.resumen, categoria: n.categoria,
  imagen: n.imagen?.src ?? IMG, enlace: n.url,
  credito: n.imagen?.credito, licencia: n.imagen?.licencia, licenciaUrl: n.imagen?.licenciaUrl,
});
for (const n of [...noticias.notas].sort((a, b) => b.fecha.localeCompare(a.fecha))) {
  let seccion = seccionesNoticias.find(s => s.titulo === '_' + n.tema);
  if (!seccion) { seccion = { titulo: '_' + n.tema, tarjetas: [] }; seccionesNoticias.push(seccion); }
  seccion.tarjetas.push(tarjetaNoticia(n));
}

// Franja automática: el sitio no aloja la nota, la promociona y enlaza al original. Muestra las 12 más recientes,
// con un máximo de 4 por organismo para que ninguna fuente tape a las demás.
const POR_ORGANISMO = 4;
const VISIBLES = 12;
const cuenta = new Map<string, number>();
const notasAutomaticas = [...automaticas.notas].sort((a, b) => b.fecha.localeCompare(a.fecha)).filter(n => {
  const c = cuenta.get(n.organismo) ?? 0;
  cuenta.set(n.organismo, c + 1);
  return c < POR_ORGANISMO;
}).slice(0, VISIBLES);
// Misma estructura que las tarjetas curadas: foto, organismo y fecha, título y bajada (extracto citado del organismo).
const tarjetaAutomatica = (n: NotaAutomatica): Tarjeta => ({
  autor: n.organismo + (n.idioma === 'en' ? ' (inglés)' : ''),
  fecha: fechaCorta(n.fecha), fechaISO: n.fecha, titulo: n.titulo, bajada: `«${n.extracto}»`,
  imagen: n.imagen.src, enlace: n.url,
  credito: n.imagen.credito, licencia: n.imagen.licencia, licenciaUrl: n.imagen.licenciaUrl,
  textoCredito: n.organismo, textoLicencia: n.licenciaTexto.nombre, textoLicenciaUrl: n.licenciaTexto.url,
});
const seccionAutomatica: Seccion[] = notasAutomaticas.length
  ? [{ titulo: '_Lo último de las fuentes', tarjetas: notasAutomaticas.map(tarjetaAutomatica) }]
  : [];

export const PAGINAS: Record<'noticias' | 'investigaciones', Pagina> = {
  noticias: {
    titulo: 'Noticias y Novedades',
    bajada: 'Actualidad antártica, ciencia y expediciones.',
    modelo: { url: '/assets/models/antena-parabolica-web.glb', nombre: 'antena parabólica', giro: -0.6, elevacion: 0.22 },
    ejemplo: false, // plantilla sin rótulo visible (ver arriba)
    secciones: [...seccionAutomatica, ...seccionesNoticias],
  },
  investigaciones: {
    titulo: 'Investigaciones',
    bajada: 'Ciencia y papers de la Antártida y Tierra del Fuego.',
    modelo: { url: '/assets/models/estacion-comunicaciones-web.glb', nombre: 'estación de comunicaciones', giro: -0.5, elevacion: 0.2 },
    ejemplo: false, // plantilla sin rótulo visible (ver arriba)
    papers: investigaciones.papers,
    papersRecientes: automaticas.papers.length ? {
      titulo: '_Publicaciones recientes · CADIC e IAA',
      descripcion: 'Artículos de CADIC-CONICET y del Instituto Antártico Argentino, actualizados a diario desde OpenAlex.',
      lista: automaticas.papers,
    } : undefined,
    introduccion: {
      titulo: 'CADIC-CONICET: ciencia desde el sur',
      texto: 'El Centro Austral de Investigaciones Científicas (CADIC) es el centro de investigación multidisciplinario más austral del CONICET. Ubicado en Ushuaia, genera ciencia y tecnología sobre Tierra del Fuego, la Antártida y el Atlántico Sur.',
    },
    secciones: [
      { titulo: '_Ciencia antártica · CONICET / CADIC', tarjetas: [...noticias.notas.filter(n => /CONICET/.test(n.organismo)), ...investigaciones.noticias].sort((a, b) => b.fecha.localeCompare(a.fecha)).map(tarjetaNoticia) },
    ],
  },
};
