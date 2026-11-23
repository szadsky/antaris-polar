// Descarga la foto de una nota APROBADA y la deja como WebP local para su card.
// Usar solo después de confirmar el permiso de reutilización (licencia en el pie de la nota o términos del sitio).
//
//   node scripts/imagen-noticia.mjs <url-de-la-imagen> <id-de-la-nota>
//   → exploraciones/hero/public/secciones/noticias/<id>.webp  (máx. 1100 px de ancho, WebP calidad 80)
//
// Requiere las dependencias de desarrollo del hero (sharp): npm --prefix exploraciones/hero ci
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const sharp = createRequire(`${ROOT}exploraciones/hero/package.json`)('sharp');
const [url, id] = process.argv.slice(2);
if (!url || !/^[a-z0-9-]+$/.test(id ?? '')) {
  console.error('Uso: node scripts/imagen-noticia.mjs <url-de-la-imagen> <id-en-minúsculas-con-guiones>');
  process.exit(1);
}

const res = await fetch(url, { headers: { 'User-Agent': 'AntarisPolarBot/1.0 (+https://github.com/szadsky/antaris-polar)' } });
if (!res.ok) throw new Error(`HTTP ${res.status} al descargar ${url}`);
const dir = `${ROOT}exploraciones/hero/public/secciones/noticias/`;
await mkdir(dir, { recursive: true });
const info = await sharp(Buffer.from(await res.arrayBuffer()))
  .rotate()
  .resize({ width: 1100, withoutEnlargement: true })
  .webp({ quality: 80 })
  .toFile(`${dir}${id}.webp`);
console.log(`/secciones/noticias/${id}.webp · ${info.width}×${info.height} · ${(info.size / 1024).toFixed(0)} KB`);
console.log('Completar en noticias.json: imagen.src, original, credito, licencia, licenciaUrl, permisoUrl y modificaciones.');
