const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const output = path.join(__dirname, 'public');
const wrangler = JSON.parse(fs.readFileSync(path.join(__dirname, 'wrangler.jsonc'), 'utf8'));
assert.equal(path.resolve(__dirname, wrangler.assets.directory), output, 'Wrangler debe publicar solo public/');
assert.equal(wrangler.assets.not_found_handling, '404-page');
assert.equal(wrangler.assets.html_handling, 'auto-trailing-slash');
const origin = require('./site-config.json').url;
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file); else files.push(file);
  }
}
walk(output);
const reviewPage = path.join(output, 'ordenar', 'index.html');
const pages = files.filter(file => file.endsWith('index.html') && file !== reviewPage);
assert(fs.existsSync(reviewPage), 'Falta la herramienta de clasificación');
assert(fs.readFileSync(reviewPage, 'utf8').includes('noindex,nofollow'), 'La herramienta del dueño debe excluirse de indexación');
for (const asset of ['style.css', 'app.js', 'model.js']) {
  assert(fs.existsSync(path.join(output, 'ordenar', asset)), `Falta recurso de clasificación: ${asset}`);
}
const productSource = fs.readFileSync(path.join(__dirname, 'products.js'), 'utf8');
const products = JSON.parse(productSource.match(/export const products = ([\s\S]*?);\s*export const categories/)[1]);
const categories = JSON.parse(productSource.match(/export const categories = ([\s\S]*?);/)[1]);
const accessories = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/accessories.json'), 'utf8'));
const expectedPages = 2 + categories.filter(category => category !== 'Todos').length + 3 + products.length + accessories.length;
assert.equal(pages.length, expectedPages);
let schemas = 0;
let galleryPhotos = 0;
for (const file of files) {
  assert(fs.statSync(file).size <= 25 * 1024 * 1024, `Archivo grande: ${file}`);
  assert(!path.relative(output, file).split(path.sep).includes('.git'), 'Se incluyó .git');
  assert(!/\.(?:cjs|jsonc?|md|xlsx|pdf)$/i.test(file), `Archivo de trabajo en publicación: ${file}`);
  assert(!/^catalog-\d+-(ai|model|faithful[^.]*)\.png$/i.test(path.basename(file)), `Recreación retirada en publicación: ${file}`);
}
for (const file of pages) {
  const html = fs.readFileSync(file, 'utf8');
  assert.equal((html.match(/<h1\b/g) || []).length, 1, `H1: ${file}`);
  assert.equal((html.match(/rel="canonical"/g) || []).length, 1, `Canonical: ${file}`);
  const route = '/' + path.relative(output, path.dirname(file)).split(path.sep).filter(Boolean).join('/');
  const expected = origin + (route === '/' ? '/' : route + '/');
  assert(html.includes(`rel="canonical" href="${expected}"`), `Dominio/ruta: ${file}`);
  for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    const data = JSON.parse(match[1]);
    assert.equal(data['@context'], 'https://schema.org');
    schemas++;
    for (const product of data['@graph'].filter(item => item['@type'] === 'Product')) {
      if (!product.image) continue;
      assert(Array.isArray(product.image) && product.image.length > 0);
      galleryPhotos += product.image.length;
      for (const photo of product.image) {
        const target = path.join(output, decodeURIComponent(new URL(photo).pathname));
        assert(fs.existsSync(target), `Foto de galería ausente: ${photo}`);
      }
    }
  }
  for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const value = match[1].replace(/&amp;/g, '&');
    if (/^(https?:|tel:|mailto:)/.test(value)) continue;
    const url = new URL(value, expected);
    let target = path.join(output, decodeURIComponent(url.pathname));
    if (url.pathname.endsWith('/')) target = path.join(target, 'index.html');
    assert(fs.existsSync(target), `Enlace/imagen ausente: ${value} en ${file}`);
  }
}
const sitemap = fs.readFileSync(path.join(output, 'sitemap.xml'), 'utf8');
assert(fs.readFileSync(path.join(output, '404.html'), 'utf8').includes('noindex'), '404 debe excluirse de indexación');
assert(!fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('xilianaboutiqueoficial.com'), 'Dominio antiguo en portada');
assert.equal((sitemap.match(/<loc>/g) || []).length, expectedPages);
assert.equal((sitemap.match(/<image:loc>/g) || []).length, galleryPhotos);
assert(fs.readFileSync(path.join(output, 'robots.txt'), 'utf8').includes(origin + '/sitemap.xml'));
assert.equal(schemas, expectedPages);
for (const product of products) {
  assert(product.photos[0].view.startsWith('Frente'), `Portada de espalda: ${product.name}`);
  assert.equal(product.image, product.photos[0].src, `Portada distinta a foto 1: ${product.name}`);
  assert.equal(new Set(product.photos.map(photo => photo.sha256)).size, product.photos.length, `Fotos idénticas repetidas: ${product.name}`);
  const directory = fs.readdirSync(path.join(output, 'vestidos')).find(name => name.startsWith(product.id + '-'));
  const html = fs.readFileSync(path.join(output, 'vestidos', directory, 'index.html'), 'utf8');
  if (product.price == null) {
    assert(html.includes('Precio por confirmar'), `Precio pendiente omitido: ${product.name}`);
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert(!schema['@graph'].find(item => item['@type'] === 'Product').offers, `Oferta inventada: ${product.name}`);
  }
  assert(html.includes(`<img class="gallery-main" src="${product.image.replace(/^\.\//, '/')}"`), `Primera foto incorrecta: ${product.name}`);
  assert.equal((html.match(/data-gallery-photo=/g) || []).length, product.photos.length > 1 ? product.photos.length : 0, `Miniaturas incorrectas: ${product.name}`);
  if (product.photos.length === 1) assert(!html.includes('class="gallery-count"'), `Contador innecesario: ${product.name}`);
}
for (const accessory of accessories) {
  const directory = fs.readdirSync(path.join(output, 'accesorios')).find(name => name.startsWith(accessory.numero_visible + '-'));
  assert(directory, `Ficha ausente: ${accessory.nombre}`);
  const html = fs.readFileSync(path.join(output, 'accesorios', directory, 'index.html'), 'utf8');
  assert(html.includes('Consultar por WhatsApp'), `WhatsApp ausente: ${accessory.nombre}`);
  assert(html.includes(`<img class="gallery-main" src="${accessory.fotos_web[0].replace(/^\.\//, '/')}"`), `Primera foto incorrecta: ${accessory.nombre}`);
  assert.equal((html.match(/data-gallery-photo=/g) || []).length, accessory.fotos_web.length > 1 ? accessory.fotos_web.length : 0, `Miniaturas incorrectas: ${accessory.nombre}`);
}
assert(fs.readFileSync(path.join(output, 'colecciones/cortos-con-brillo/index.html'), 'utf8').includes('data-id="57"'));
assert(fs.existsSync(path.join(output, 'colecciones/brallete/index.html')));
assert(fs.existsSync(path.join(output, 'colecciones/faldas/index.html')));
assert(fs.existsSync(path.join(output, 'colecciones/enterizos/index.html')));
assert(fs.existsSync(path.join(output, 'images/colecciones/bandage.jpg')));
assert(fs.existsSync(path.join(output, 'images/colecciones/brallete.jpg')));
assert(fs.existsSync(path.join(output, 'images/colecciones/faldas.jpg')));
assert(fs.existsSync(path.join(output, 'images/colecciones/enterizos.jpg')));
assert(fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('/images/colecciones/bandage.jpg'));
assert(fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('/colecciones/brallete/'));
assert(fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('/colecciones/faldas/'));
assert(fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('/colecciones/enterizos/'));
assert(!fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('data-id="58"'));
assert(fs.readFileSync(path.join(output, 'robots.txt'), 'utf8').includes('Disallow: /ordenar/'));
assert(sitemap.includes('<lastmod>') && sitemap.includes('<priority>1.0</priority>') && sitemap.includes('<image:title>'));
assert(fs.existsSync(path.join(output, 'llms.txt')), 'Falta llms.txt para buscadores de IA');
const cfg = require('./site-config.json');
if (cfg.indexNowKey) {
  assert(fs.existsSync(path.join(output, `${cfg.indexNowKey}.txt`)), 'Falta archivo llave IndexNow');
}
assert(fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('"@type":"FAQPage"'));
assert(fs.readFileSync(path.join(output, 'index.html'), 'utf8').includes('"@type":"GeoCoordinates"'));
console.log(`SEO validado: ${expectedPages} páginas, ${expectedPages} bloques JSON-LD, ${galleryPhotos} imágenes de sitemap, robots.txt, llms.txt e IndexNow.`);
