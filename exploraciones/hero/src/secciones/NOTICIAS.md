# Noticias e investigaciones

El sitio **no aloja las notas ni los papers**: los promociona con una tarjeta que enlaza al original. Hay dos capas:

| Capa | Archivo | Quién la mantiene | Qué muestra |
|---|---|---|---|
| **Automática** | `automaticas.json` + fotos en `public/secciones/noticias/auto/` | GitHub Actions, todos los días | Franja «_Lo último de las fuentes» en `/noticias/`, con la **misma tarjeta que las curadas**: foto de la nota, organismo y fecha, título y extracto citado entre comillas. Los créditos van al pie de la página, agrupados por fuente. En `/investigaciones/`, «_Publicaciones recientes · CADIC e IAA» |
| **Curada** (opcional) | `noticias.json`, `investigaciones.json` | Una persona | Tarjetas por tema con resumen propio |

```
08:00 todos los días ─► GitHub Actions corre scripts/actualizar-noticias.mjs
   ├─ hay novedades → baja y convierte las fotos, commitea en main → Vercel reconstruye y publica
   └─ no hay        → no hace nada (no hay build)
```

Costo: **cero**. GitHub Actions es gratis en repos públicos; los portales y OpenAlex son públicos y no requieren clave; no se usa IA ni ningún servicio pago. Vercel reconstruye solo los días con novedades.

## Fuentes y qué se publica de cada una

| Fuente | Método | Filtro | ¿Se publica sola? Foto y extracto |
|---|---|---|---|
| CONICET | HTML de la [etiqueta Antártida](https://www.conicet.gov.ar/tag/antartida/) (sin feed) | Todo lo etiquetado | Sí. CC BY 2.5 AR, si el pie de la nota muestra la licencia |
| CADIC-CONICET | RSS de la [etiqueta Antártida](https://cadic.conicet.gov.ar/tag/antartida/feed/) | Todo lo etiquetado | Sí, con el mismo control |
| Armada Argentina | HTML del [listado de noticias](https://www.argentina.gob.ar/defensa/armada/noticias) (sin RSS), 4 páginas (`?page=0..3`, unos 3 meses) | Solo menciones antárticas (Irízar, bases, campaña, Drake…) | Sí. CC BY 4.0 ([términos de Argentina.gob.ar](https://www.argentina.gob.ar/terminos-y-condiciones)), si la nota muestra la licencia |
| NSIDC | HTML de [Sea Ice Today](https://nsidc.org/sea-ice-today/analyses) | Área «Antarctica» y mención antártica en título o bajada | Sí: su [política de uso](https://nsidc.org/about/data-use-and-copyright) permite usar texto e imágenes con crédito, salvo indicación en contrario |
| Australian Antarctic Program | [RSS](https://www.antarctica.gov.au/news/rss/) | Todo | **No**: su [página de copyright](https://www.antarctica.gov.au/about-us/copyright/) reserva todos los derechos y exige permiso escrito para redistribuir (verificado el 22/11/2026). Sus notas quedan en `candidatas.json` |
| British Antarctic Survey | [RSS](https://www.bas.ac.uk/feed/) | Menciones antárticas | **No**: bloquea pedidos automatizados (`202` vacío). No se evade el bloqueo; [revisar a mano](https://www.bas.ac.uk/news/) |
| NASA Earth Observatory | [API de WordPress](https://science.nasa.gov/wp-json/wp/v2/posts?search=antarctica&orderby=date&order=desc) de science.nasa.gov, búsqueda «antarctica» (50 resultados), solo notas de `/earth/earth-observatory/` | Mención antártica en título o bajada (incluye agujero de ozono y pingüino emperador) | Sí. Según sus [pautas de uso](https://www.nasa.gov/nasa-brand-center/images-and-media/), el material de la NASA en general no tiene copyright en EE. UU. y puede usarse con fines educativos e informativos citando a la NASA. Las imágenes de terceros llevan ©: la nota se publica sola solo si muestra el crédito «NASA Earth Observatory image by …» y ninguna marca de copyright. El crédito incluye al autor de la imagen |
| Cancillería Argentina (DNA) | HTML del [listado de noticias](https://www.cancilleria.gob.ar/es/actualidad/noticias) (la DNA depende de Cancillería y no tiene feed propio) | Solo menciones antárticas | **No**: cancilleria.gob.ar no declara licencia en sus notas ni en el pie (verificado el 22/11/2026). Sus notas quedan en `candidatas.json` |
| OpenAlex (papers) | [API](https://api.openalex.org/) por institución: CADIC-CONICET (`I4405287184`, ROR 04bpvs643) e IAA (`I4210125239`, ROR 02vyk6z19) | Antártida, Tierra del Fuego, Beagle, océano Austral o subantártico en título o resumen | Sí. Solo metadatos bibliográficos (CC0): título, autores, revista, año y DOI |

Si el Australian Antarctic Program otorga permiso por escrito (Copyright enquiries, Australian Antarctic Division), alcanza con completar `texto` y `foto` en su entrada de `FUENTES`, en `scripts/actualizar-noticias.mjs`.

**Controles antes de publicar sola una tarjeta**
- La nota **abre**: si falla la red, no se registra y se reintenta al día siguiente.
- La **fecha** es la de la página de la nota (`article:published_time`) cuando existe; si no, la del listado.
- **Foto obligatoria y con permiso.** Se usa la foto principal de la nota (`og:image`; en NSIDC, la primera imagen del artículo), solo si la fuente tiene permiso documentado y, en las Creative Commons, si el pie de la nota muestra esa licencia. Se descarta si mide menos de 600 × 300 px (suele ser un logo). Se baja a 1100 px de ancho en WebP, igual que las curadas. El crédito («Imagen: organismo · licencia»; dice «Imagen» porque algunas son satelitales o visualizaciones de datos, no fotos) va al pie de la página, agrupado por fuente. Si la nota no cumple, no se publica sola y va a `candidatas.json` con su motivo. Las fotos de notas que salen de la lista se borran.
- **Riesgo conocido.** Algunos portales publican fotos de terceros bajo su licencia general. Por ejemplo, la nota de Armada sobre el Neptune usa una foto tomada en el Senado. Si una foto tiene un autor distinto del organismo, quitar la tarjeta (ver abajo) o curarla con el crédito correcto.
- El **extracto** se publica solo con el mismo control de licencia. Se recorta a 280 caracteres, se muestra entre comillas como bajada y se acredita al pie de la página, agrupado por fuente.
- **Papers**: solo artículos, revisiones y cartas con revista identificada. Preprints y datasets van a `candidatas.json`; erratas y editoriales se ignoran.
- **Duplicados**: si CONICET y CADIC publican la misma nota, queda una tarjeta con el otro enlace en `tambienEn`. Lo que ya está curado no se repite en la franja automática.
- **Balance**: se guardan las 20 notas más recientes y la página muestra hasta 12, con un máximo de 4 por organismo. Papers: los 20 más recientes.
- **Ventanas**: notas y papers de los últimos 120 días (`--dias` y `--dias-papers` cambian ese valor en una corrida a mano).
- **Robots**: el script se identifica como `AntarisPolarBot` y respeta el `Crawl-delay` de `robots.txt` (10 s en argentina.gob.ar, 5 s en nsidc.org).

**Lo que queda a revisión humana (`candidatas.json`, no se publica)**: notas sin foto con permiso (todas las del Australian Antarctic Program y las de Cancillería), notas del feed general de CADIC que solo coinciden por palabras clave, preprints y datasets. Cada una trae su `motivo`.

## Correr el script a mano

```bash
node scripts/actualizar-noticias.mjs --seco      # muestra qué publicaría, sin escribir
node scripts/actualizar-noticias.mjs             # actualiza automaticas.json y candidatas.json
node scripts/actualizar-noticias.mjs --dias 90 --dias-papers 90
```

Desde GitHub: **Actions → Actualizar noticias e investigaciones → Run workflow**. Cada corrida deja un resumen con el estado de cada fuente. Requiere Node ≥ 22 y `sharp` (instalado con `npm --prefix exploraciones/hero ci`) para convertir las fotos. `OPENALEX_API_KEY` es opcional: sin clave, OpenAlex usa un cupo gratuito compartido que alcanza de sobra.

Si un portal cambia su HTML, el resumen de la corrida va a mostrar «0 nuevas» o un error en esa fuente. Los lectores están en `scripts/actualizar-noticias.mjs` (`leerConicet`, `leerArmada`, `leerNsidc`, `leerRss`).

## Quitar una tarjeta automática

Si se coló una nota que no corresponde, o una foto con un autor distinto del organismo:

1. Borrarla de `automaticas.json → notas`.
2. Agregarla a `candidatas.json → noticias` con `"estado": "descartada"` y un `motivo`, para que no vuelva a aparecer.
3. Hacer commit y push a `main`. La foto sin uso se borra en la corrida siguiente.

## Destacar una nota (opcional)

Para convertir una nota en tarjeta curada, con foto y resumen propio:

1. Abrir el artículo y verificar fecha y contenido. Confirmar que no presente una proyección o un modelo como observación.
2. Agregarla a `noticias.json` con el formato de abajo y un **resumen propio** de dos frases. Al curarla, sale sola de la franja automática.
3. Foto, solo con permiso documentado en la nota o en los términos del sitio:
   ```bash
   node scripts/imagen-noticia.mjs <url-de-la-imagen> <id>
   ```
   Completar `imagen` con `src`, `original`, `credito`, `licencia`, `licenciaUrl`, `permisoUrl` y `modificaciones`. Sin permiso: `"imagen": null` y `motivoRespaldo`.
4. Papers curados: confirmar en el DOI o en Crossref y agregarlos a `investigaciones.json → papers` con `fuenteMetadatos`.
5. Mantener hasta seis notas curadas, actualizar `verificadoEl` y hacer commit y push a `main`.

## Formato de `noticias.json`

- `fecha`: fecha de publicación verificada, formato `YYYY-MM-DD`.
- `categoria`: Ciencia, Campañas o Monitoreo. `tema` conserva la clasificación temática (Glaciología, Biodiversidad, etc.).
- `url`: artículo individual. `estudioUrl`: estudio enlazado, si existe; no se muestra como otro enlace en la card.
- `imagen`: archivo local, original, crédito, licencia y URL que documenta el permiso. Usar `null` cuando no se pueda verificar el permiso; se usa la imagen de respaldo.
- Las notas se ordenan por fecha descendente dentro de cada tema; los temas se ordenan por su nota más reciente.

## Registro

- **18/11/2026 · revisión inicial.** Se consultaron los seis portales autorizados; se incluyeron cinco artículos verificables. Las fotografías de CONICET y CADIC se reutilizan bajo la licencia del pie de sus artículos (CC BY 2.5 AR); la de Armada, bajo los términos de Argentina.gob.ar (CC BY 4.0). Las otras dos notas conservan el respaldo al no haberse confirmado permiso para una fotografía. Los créditos y enlaces de licencia se muestran fuera de las cards, además del crédito breve en cada fotografía (ver el cambio del 22/11).
- **22/11/2026 · actualización automática diaria.** Se agregaron `scripts/actualizar-noticias.mjs`, `scripts/imagen-noticia.mjs` y `.github/workflows/actualizar-noticias.yml`.
  - Primera corrida: 4 notas con foto (3 de Armada y 1 de CONICET) y 10 papers publicados automáticamente.
  - Ese mismo día se sumaron NASA Earth Observatory (4 notas con imagen) y Cancillería (1 nota a revisión).
  - Quedaron a revisión 6 notas (5 del Australian Antarctic Program, que reserva todos los derechos, y 1 del feed general de CADIC) y 2 trabajos (un preprint y un dataset).
  - Se verificó la política de NSIDC, que permite reutilizar texto e imágenes con crédito.
- **22/11/2026 · créditos al pie.** Se quitó la línea de crédito de las tarjetas para respetar la composición. Los créditos quedan al pie de cada página, en un desplegable discreto («Créditos de imágenes y textos») y **agrupados por fuente, no por tarjeta**, para que crezcan con la cantidad de organismos y no de notas. Cada línea indica la fuente, si aporta imágenes o extractos, sus licencias con enlace y los autores de las imágenes cuando el crédito los nombra. El enlace a cada material lo da la propia tarjeta, que lleva a la nota original. Las licencias CC BY 2.5 AR y 4.0 admiten atribuir «de cualquier manera razonable según el medio»; la NASA y el NSIDC piden reconocerlos como fuente, sin indicar ubicación.
- **23/11/2026 · más notas y papers.** Se amplió la cantidad visible: hasta 12 tarjetas automáticas (máx. 4 por organismo) y 20 papers. La Armada se lee en 4 páginas del listado (antes 1, unas 2 semanas) y la NASA con 50 resultados (antes 20). Las ventanas por defecto pasaron de 45 a 120 días. La descarga de fotos y las páginas siguientes de la Armada ahora tienen reintento o se omiten sin hacer fallar la fuente, porque argentina.gob.ar a veces corta conexiones. Carga inicial con 180 días: +2 notas (NASA «A Changing World for Emperor Penguins», Armada «Importante avance en la construcción de la Base Antártica Conjunta Petrel») y papers de 10 a 20. Se descartó a mano «"Stranger Things" in the 2026 Arctic» (NSIDC): pasa el filtro, pero trata casi por completo del Ártico. Las noticias no crecen más porque CONICET, CADIC y NSIDC publican pocas notas antárticas por mes, y Australian Antarctic Program, Cancillería y BAS no se publican solas.
