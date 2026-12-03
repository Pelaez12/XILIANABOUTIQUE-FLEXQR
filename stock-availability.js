// Disponibilidad y sincronización pública automática desde stock.comunidadfortaleza.com (sin SKU internos).
const ORIGIN = 'https://stock.comunidadfortaleza.com';
const feedEndpoint = `${ORIGIN}/public/catalog-feed`;
const legacyEndpoint = `${ORIGIN}/public/catalog-availability`;
const WHATSAPP_NUMBER = '51930527248';
const PENDING_IMAGE = '/images/foto-pendiente.svg';

const COLLECTION_BY_SLUG = new Map([
  ['/colecciones/gala', 'Vestidos largos de gala'],
  ['/colecciones/largos', 'Vestidos largos'],
  ['/colecciones/cortos-con-brillo', 'Vestidos cortos con brillo'],
  ['/colecciones/cortos', 'Vestidos cortos'],
  ['/colecciones/bandage', 'Bandage'],
  ['/colecciones/accesorios', 'Accesorios'],
  ['/colecciones/brallete', 'Brallete'],
  ['/colecciones/faldas', 'Faldas'],
  ['/colecciones/enterizos', 'Enterizos'],
  ['/colecciones/liquidacion', 'Liquidación'],
]);

const CATALOG_CATEGORY_ALIASES = new Map([
  ['gala', 'Vestidos largos de gala'],
  ['vestidos de gala', 'Vestidos largos de gala'],
  ['vestidos largos de gala', 'Vestidos largos de gala'],
  ['largos', 'Vestidos largos'],
  ['vestidos largos', 'Vestidos largos'],
  ['cortos con brillo', 'Vestidos cortos con brillo'],
  ['vestido cortos brillos', 'Vestidos cortos con brillo'],
  ['vestidos cortos brillos', 'Vestidos cortos con brillo'],
  ['vestidos cortos con brillo', 'Vestidos cortos con brillo'],
  ['cortos', 'Vestidos cortos'],
  ['vestidos cortos', 'Vestidos cortos'],
  ['bandage', 'Bandage'],
  ['vestidos bandages', 'Bandage'],
  ['accesorios', 'Accesorios'],
  ['brallete', 'Brallete'],
  ['brallette', 'Brallete'],
  ['brallett', 'Brallete'],
  ['bralette', 'Brallete'],
  ['bralet', 'Brallete'],
  ['faldas', 'Faldas'],
  ['falda', 'Faldas'],
  ['enterizos', 'Enterizos'],
  ['enterizo', 'Enterizos'],
  ['jumpsuit', 'Enterizos'],
  ['jumpsuits', 'Enterizos'],
  ['liquidacion', 'Liquidación'],
  ['liquidación', 'Liquidación'],
]);

export function normalizeCatalogCategory(rawCategory) {
  const clean = String(rawCategory || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  return CATALOG_CATEGORY_ALIASES.get(clean.toLowerCase()) || clean;
}

const SLUG_BY_COLLECTION = new Map(
  [...COLLECTION_BY_SLUG.entries()].map(([slugPath, name]) => [name, `${slugPath}/`]),
);

let allLiveCatalogItems = [];
let savedCollectionNodes = null;
let savedCollectionTitle = '';
let hashListenerBound = false;
let lastCatalogPayload = null;
let lastPayloadSignature = '';
let lastFallbackLocations = [];
let liveRefreshBound = false;
let lastRefreshAt = 0;
let syncPromise = null;
let rumInitialized = false;

function syncPictureSource(imgEl, nextSrc) {
  const parent = imgEl?.parentNode;
  if (!parent || parent.tagName !== 'PICTURE' || typeof parent.querySelectorAll !== 'function') return;
  const sources = parent.querySelectorAll('source');
  for (const srcEl of sources) {
    if (/^\/images\/.+\.(png|jpe?g)$/i.test(nextSrc)) {
      srcEl.setAttribute?.('srcset', nextSrc.replace(/\.(png|jpe?g)$/i, '.webp'));
    } else if (typeof srcEl.remove === 'function') {
      srcEl.remove();
    } else if (parent.children) {
      const idx = parent.children.indexOf(srcEl);
      if (idx !== -1) parent.children.splice(idx, 1);
    }
  }
}

export function renderCollectionSkeletons(rootDoc = document, count = 3) {
  const grid = rootDoc?.querySelector?.('.collection-products');
  if (!grid || grid.querySelectorAll?.('.product-card')?.length) return 0;
  let added = 0;
  for (let i = 0; i < count; i++) {
    const card = rootDoc.createElement('div');
    card.className = 'xl-skeleton-card';
    card.setAttribute('aria-hidden', 'true');
    const box = rootDoc.createElement('span');
    box.className = 'xl-skeleton-box';
    const l1 = rootDoc.createElement('span');
    l1.className = 'xl-skeleton-line xl-skeleton-line--short';
    const l2 = rootDoc.createElement('span');
    l2.className = 'xl-skeleton-line xl-skeleton-line--title';
    const l3 = rootDoc.createElement('span');
    l3.className = 'xl-skeleton-line xl-skeleton-line--price';
    card.append(box, l1, l2, l3);
    grid.appendChild(card);
    added++;
  }
  return added;
}

function clearCollectionSkeletons(grid) {
  if (!grid || typeof grid.querySelectorAll !== 'function') return;
  for (const sk of grid.querySelectorAll('.xl-skeleton-card')) {
    if (typeof sk.remove === 'function') sk.remove();
    else if (grid.children) {
      const idx = grid.children.indexOf(sk);
      if (idx !== -1) grid.children.splice(idx, 1);
    }
  }
}

export function normalizeGarmentCode(rawCode) {
  const raw = String(rawCode || '').trim();
  if (!raw) return '';
  if (/^ACC:/i.test(raw)) return raw.slice(4).trim();
  const customMatch = raw.match(/^CUSTOM-([a-z0-9]+)/i);
  if (customMatch) return `MOD-${customMatch[1].slice(0, 6).toUpperCase()}`;
  return raw;
}

export function garmentCodeLabel(rawCode) {
  const code = normalizeGarmentCode(rawCode);
  return code ? `Cód. ${code}` : '';
}

export function resolveDisplayCode(itemOrStatus, fallbackCatalogId = '') {
  const explicit = String(itemOrStatus?.display_code || '').trim();
  if (explicit) return explicit;
  const cid = String(itemOrStatus?.catalog_id || fallbackCatalogId || '').trim();
  if (cid && typeof window !== 'undefined' && window.__xlDisplayCodesById?.has(cid)) {
    const mapped = String(window.__xlDisplayCodesById.get(cid) || '').trim();
    if (mapped) return mapped;
  }
  return normalizeGarmentCode(cid);
}

function identity(path) {
  const dress = String(path || '').match(/^\/vestidos\/(\d+)-/i);
  if (dress) return `XL-${dress[1].padStart(3, '0')}`;
  const accessory = String(path || '').match(/^\/accesorios\/((?:acc-)?\d+)-/i);
  return accessory ? `ACC:${accessory[1].toUpperCase()}` : null;
}

function normalizeCollectionPath(pathname) {
  return String(pathname || '/').replace(/\/index\.html$/i, '').replace(/\/+$/, '') || '/';
}

function resolveImageUrl(src) {
  const raw = String(src || '').trim();
  if (!raw) return PENDING_IMAGE;
  if (raw.startsWith('/public/media/')) return `${ORIGIN}${raw}`;
  if (raw.startsWith('public/media/')) return `${ORIGIN}/${raw}`;
  if (raw.startsWith('uploads/') || raw.startsWith('/uploads/')) {
    const clean = raw.replace(/^\/?uploads\//, '');
    return `${ORIGIN}/public/media/${clean}`;
  }
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('./')) return '/' + raw.slice(2);
  if (raw.startsWith('images/')) return '/' + raw;
  return raw;
}

function formatPen(priceCents) {
  const value = Number(priceCents || 0) / 100;
  return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(value);
}

function toggleElementClass(el, cls, active) {
  if (!el) return;
  if (el.classList?.toggle) {
    el.classList.toggle(cls, active);
  } else if ('className' in el) {
    const classes = new Set(String(el.className || '').split(/\s+/).filter(Boolean));
    if (active) classes.add(cls);
    else classes.delete(cls);
    el.className = [...classes].join(' ');
  }
}

export function renderPriceElement(priceEl, item, options = {}) {
  if (!priceEl || !item) return;
  const isSaleCat = normalizeCatalogCategory(item.category) === 'Liquidación';
  const priceCents = Number(item.price_cents || 0);
  const origCents = Number(item.original_price_cents || 0);
  const hasRealOrig = origCents > priceCents && priceCents > 0;
  const isSale = isSaleCat || hasRealOrig;
  toggleElementClass(priceEl, 'price--sale', isSale);
  priceEl.replaceChildren();
  priceEl.appendChild(
    document.createTextNode(priceCents > 0 ? formatPen(priceCents) : 'Precio por confirmar'),
  );
  if (hasRealOrig) {
    const delEl = document.createElement('del');
    delEl.textContent = formatPen(origCents);
    priceEl.appendChild(delEl);
    if (options.showDiscount && priceCents > 0) {
      const pct = Math.round((1 - priceCents / origCents) * 100);
      if (pct > 0) {
        const disc = document.createElement('span');
        disc.className = 'discount-label';
        disc.textContent = `Ahorras ${pct}%`;
        priceEl.appendChild(disc);
      }
    }
  }
}

function syncSaleCardClass(card, item) {
  if (!card || !item) return;
  const priceCents = Number(item.price_cents || 0);
  const origCents = Number(item.original_price_cents || 0);
  const isSale =
    normalizeCatalogCategory(item.category) === 'Liquidación' ||
    (origCents > priceCents && priceCents > 0);
  toggleElementClass(card, 'is-sale', isSale);
}

function appendInlineFormatted(parent, line) {
  const str = String(line ?? '');
  let idx = 0;
  while (idx < str.length) {
    const start = str.indexOf('**', idx);
    if (start === -1) {
      parent.appendChild(document.createTextNode(str.slice(idx)));
      break;
    }
    const end = str.indexOf('**', start + 2);
    if (end === -1) {
      parent.appendChild(document.createTextNode(str.slice(idx)));
      break;
    }
    if (start > idx) {
      parent.appendChild(document.createTextNode(str.slice(idx, start)));
    }
    const boldText = str.slice(start + 2, end);
    if (boldText) {
      const strong = document.createElement('strong');
      strong.textContent = boldText;
      parent.appendChild(strong);
    }
    idx = end + 2;
  }
}

export function appendFormattedDescription(container, rawText, fallbackText = '') {
  container.replaceChildren();
  const cleaned = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
  const source = cleaned || String(fallbackText || '').trim();
  if (!source) return false;
  let list = null;
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      list = null;
      continue;
    }
    if (/^(?:[•\-\*])\s+/.test(line)) {
      if (!list) {
        list = document.createElement('ul');
        container.appendChild(list);
      }
      const li = document.createElement('li');
      appendInlineFormatted(li, line.replace(/^(?:[•\-\*])\s+/, ''));
      list.appendChild(li);
      continue;
    }
    list = null;
    const p = document.createElement('p');
    appendInlineFormatted(p, line);
    container.appendChild(p);
  }
  return true;
}

export function normalizeBranchList(availableLocations) {
  if (!Array.isArray(availableLocations)) return [];
  return availableLocations
    .map(b => ({
      id: String(b?.id || ''),
      name: String(b?.name || '').trim(),
      address: String(b?.address || '').trim(),
      is_default: Boolean(b?.is_default),
      in_stock: Boolean(b?.in_stock),
    }))
    .filter(b => b.name);
}

function createPinSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '15');
  svg.setAttribute('height', '15');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'xl-store-finder-pin');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', 'M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z');
  const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('cx', '12');
  c.setAttribute('cy', '11');
  c.setAttribute('r', '2.2');
  svg.append(p, c);
  return svg;
}

export function buildStoreFinderElement(availableLocations) {
  const branches = normalizeBranchList(availableLocations);
  if (!branches.length) return null;

  const box = document.createElement('section');
  box.className = 'xl-store-finder';
  box.setAttribute('aria-label', 'Disponibilidad en tiendas');

  const head = document.createElement('div');
  head.className = 'xl-store-finder-head';

  const title = document.createElement('h3');
  title.className = 'xl-store-finder-title';
  title.append(createPinSvg(), document.createTextNode('Buscar en qué tiendas hay'));

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'xl-store-finder-toggle';
  toggleBtn.setAttribute('aria-expanded', 'true');
  toggleBtn.textContent = 'Ocultar tiendas';

  head.append(title, toggleBtn);
  box.appendChild(head);

  const panel = document.createElement('div');
  panel.className = 'xl-store-finder-panel';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'xl-store-search-input';
  searchInput.placeholder = 'Busca por tienda o dirección…';
  searchInput.setAttribute('aria-label', 'Buscar en qué tiendas hay');
  panel.appendChild(searchInput);

  const list = document.createElement('div');
  list.className = 'xl-store-list';

  const rowEntries = branches.map(branch => {
    const row = document.createElement('div');
    row.className = 'xl-store-row';

    const meta = document.createElement('div');
    meta.className = 'xl-store-meta';
    const nameEl = document.createElement('span');
    nameEl.className = 'xl-store-name';
    nameEl.textContent = branch.name;
    meta.appendChild(nameEl);
    if (branch.address) {
      const addrEl = document.createElement('span');
      addrEl.className = 'xl-store-addr';
      addrEl.textContent = branch.address;
      meta.appendChild(addrEl);
    }

    const statusPill = document.createElement('span');
    statusPill.className = `xl-store-pill ${branch.in_stock ? 'is-available' : 'is-empty'}`;
    statusPill.textContent = branch.in_stock ? 'Con stock' : 'Sin stock';

    row.append(meta, statusPill);
    list.appendChild(row);
    return {
      row,
      haystack: `${branch.name} ${branch.address}`.toLowerCase(),
    };
  });

  panel.appendChild(list);

  const emptyMsg = document.createElement('p');
  emptyMsg.className = 'xl-store-footnote';
  emptyMsg.hidden = true;
  emptyMsg.textContent = 'No encontramos una tienda con ese nombre.';
  panel.appendChild(emptyMsg);

  const foot = document.createElement('p');
  foot.className = 'xl-store-footnote';
  foot.textContent = 'Mostramos únicamente si hay stock disponible en cada sede.';
  panel.appendChild(foot);

  box.appendChild(panel);

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim().toLowerCase();
    let visibleCount = 0;
    for (const entry of rowEntries) {
      const match = !q || entry.haystack.includes(q);
      entry.row.hidden = !match;
      if (match) visibleCount++;
    }
    emptyMsg.hidden = visibleCount > 0;
  });

  toggleBtn.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    toggleBtn.setAttribute('aria-expanded', String(open));
    toggleBtn.textContent = open ? 'Ocultar tiendas' : 'Ver tiendas';
  });

  return box;
}

export function whatsappInquiryUrl(item, branches = []) {
  const priceText = Number(item.price_cents) > 0 ? ` (${formatPen(item.price_cents)})` : '';
  const specs = [
    item.size ? `talla ${item.size}` : '',
    item.color ? `color ${item.color}` : '',
  ].filter(Boolean);
  const specText = specs.length ? ` en ${specs.join(', ')}` : '';
  const availableNames = normalizeBranchList(branches)
    .filter(b => b.in_stock)
    .map(b => b.name);
  const branchText = availableNames.length
    ? ` Vi que aparece con stock en ${availableNames.join(' / ')}.`
    : '';
  const code = resolveDisplayCode(item);
  const codeText = code ? ` (Cód. ${code})` : '';
  const message = `Hola Xiliana Boutique, me interesa consultar por "${item.name}"${codeText} de la colección ${item.category}${specText}${priceText}.${branchText} ¿Tienen disponibilidad?`;
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

const BOUTIQUE_COLOR_HEX = [
  ['negro', '#141414'],
  ['blanco', '#ffffff'],
  ['perla', '#f4efe6'],
  ['marfil', '#f5f0e1'],
  ['hueso', '#efeadd'],
  ['crema', '#f2e8cf'],
  ['champan', '#e6d5b8'],
  ['champagne', '#e6d5b8'],
  ['dorado', '#c89d42'],
  ['oro', '#c89d42'],
  ['plateado', '#aeb6bf'],
  ['plata', '#aeb6bf'],
  ['rojo', '#c81e2b'],
  ['rubi', '#9b111e'],
  ['vino', '#6d1323'],
  ['borgona', '#621427'],
  ['guinda', '#6b1426'],
  ['esmeralda', '#057a55'],
  ['verde', '#198754'],
  ['oliva', '#5f6f3a'],
  ['menta', '#6ee7b7'],
  ['azul noche', '#172554'],
  ['marino', '#1e3a8a'],
  ['azul', '#1d4ed8'],
  ['celeste', '#60a5fa'],
  ['turquesa', '#14b8a6'],
  ['palo rosa', '#d48b99'],
  ['rosa', '#ec4899'],
  ['fucsia', '#db2777'],
  ['lila', '#a855f7'],
  ['morado', '#6b21a8'],
  ['camel', '#a47148'],
  ['nude', '#d9b59c'],
  ['beige', '#dfd0b8'],
  ['marron', '#6b3e26'],
  ['canela', '#8b5a2b'],
  ['tabaco', '#5c3a21'],
  ['chocolate', '#4a2c1d'],
  ['cafe', '#5c3a21'],
  ['mostaza', '#d4a017'],
  ['amarillo', '#eab308'],
  ['naranja', '#ea580c'],
  ['coral', '#f97373'],
  ['terracota', '#b4533c'],
  ['plomo', '#64748b'],
  ['gris', '#858e99'],
  ['multicolor', 'conic-gradient(#d8344c,#eab308,#10b981,#2563eb,#9333ea,#d8344c)'],
];

export function resolveBoutiqueColorHex(colorName) {
  const clean = String(colorName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!clean) return '#d6d1c8';
  if (/^#[0-9a-f]{3,6}$/i.test(clean)) return clean;
  for (const [token, hex] of BOUTIQUE_COLOR_HEX) {
    if (clean === token || clean.includes(token)) return hex;
  }
  return '#7c7366';
}

export function splitBoutiqueSpecTokens(raw) {
  const seen = new Set();
  const out = [];
  for (const part of String(raw || '').split(/[,;/|·]+/)) {
    const clean = part.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function normalizeBoutiqueModelKey(name, category = '') {
  const cleanName = String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  const cleanCat = normalizeCatalogCategory(category).toLowerCase();
  return cleanName ? `${cleanCat}::${cleanName}` : '';
}

export function extractVariantOptions(item, pool = []) {
  const variantsRaw = [];
  const seenVarKey = new Set();
  const pushVariant = (v) => {
    if (!v) return;
    const key = `${String(v.catalog_id || '')}::${String(v.color || '').toLowerCase()}::${String(v.size || '').toLowerCase()}`;
    if (seenVarKey.has(key)) return;
    seenVarKey.add(key);
    variantsRaw.push(v);
  };

  if (Array.isArray(item?.variants) && item.variants.length) {
    for (const v of item.variants) pushVariant(v);
  }
  const targetKey = normalizeBoutiqueModelKey(item?.name, item?.category);
  if (targetKey && Array.isArray(pool) && pool.length) {
    for (const sib of pool) {
      if (normalizeBoutiqueModelKey(sib?.name, sib?.category) === targetKey) {
        pushVariant({
          catalog_id: sib.catalog_id,
          display_code: sib.display_code || '',
          size: sib.size || '',
          color: sib.color || '',
          price_cents: sib.price_cents,
          original_price_cents: sib.original_price_cents,
          status: sib.status || 'available',
          image: sib.image || '',
          images: Array.isArray(sib.images) ? sib.images : sib.image ? [sib.image] : [],
          available_locations: sib.available_locations || [],
        });
      }
    }
  }
  if (!variantsRaw.length && item) {
    pushVariant({
      catalog_id: item.catalog_id || '',
      display_code: item.display_code || '',
      size: item.size || '',
      color: item.color || '',
      price_cents: item.price_cents,
      original_price_cents: item.original_price_cents,
      status: item.status || 'available',
      image: item.image || '',
      images: Array.isArray(item.images) ? item.images : item.image ? [item.image] : [],
      available_locations: item.available_locations || [],
    });
  }

  const colorMap = new Map();
  const addColorEntry = (rawCol, v) => {
    for (const tok of splitBoutiqueSpecTokens(rawCol)) {
      const k = tok.toLowerCase();
      const avail = v?.status !== 'sold_out';
      const existing = colorMap.get(k);
      if (!existing) {
        colorMap.set(k, {
          name: tok,
          hex: resolveBoutiqueColorHex(tok),
          variant: v,
          inStock: avail,
        });
      } else if (avail && !existing.inStock) {
        existing.inStock = true;
        existing.variant = v;
      }
    }
  };
  const sizeMap = new Map();
  const addSizeEntry = (rawSz, v) => {
    for (const tok of splitBoutiqueSpecTokens(rawSz)) {
      const k = tok.toLowerCase();
      const avail = v?.status !== 'sold_out';
      const existing = sizeMap.get(k);
      if (!existing) {
        sizeMap.set(k, { name: tok, variant: v, inStock: avail });
      } else if (avail && !existing.inStock) {
        existing.inStock = true;
        existing.variant = v;
      }
    }
  };

  if (Array.isArray(item?.colors)) {
    for (const c of item.colors) addColorEntry(c, variantsRaw[0] || item);
  }
  addColorEntry(item?.color, variantsRaw[0] || item);
  if (Array.isArray(item?.sizes)) {
    for (const s of item.sizes) addSizeEntry(s, variantsRaw[0] || item);
  }
  addSizeEntry(item?.size, variantsRaw[0] || item);
  for (const v of variantsRaw) {
    addColorEntry(v.color, v);
    addSizeEntry(v.size, v);
  }

  return {
    variants: variantsRaw,
    colors: [...colorMap.values()],
    sizes: [...sizeMap.values()],
  };
}

function pickBestVariant(opts, selectedColor, selectedSize) {
  const cLower = String(selectedColor || '').toLowerCase();
  const sLower = String(selectedSize || '').toLowerCase();
  const list = opts?.variants || [];
  if (!list.length) return null;
  const hasToken = (raw, needle) =>
    needle && splitBoutiqueSpecTokens(raw).some(t => t.toLowerCase() === needle);
  return (
    list.find(v => hasToken(v.color, cLower) && hasToken(v.size, sLower) && v.status !== 'sold_out') ||
    list.find(v => hasToken(v.color, cLower) && hasToken(v.size, sLower)) ||
    list.find(v => hasToken(v.color, cLower) && v.status !== 'sold_out') ||
    list.find(v => hasToken(v.color, cLower)) ||
    list.find(v => hasToken(v.size, sLower) && v.status !== 'sold_out') ||
    list.find(v => hasToken(v.size, sLower)) ||
    list.find(v => v.status !== 'sold_out') ||
    list[0]
  );
}

function buildVariantSelectorBox(baseItem, initialSelection = {}, onChangeVariant = null, pool = []) {
  const opts = extractVariantOptions(baseItem, pool);
  if (!opts.colors.length && !opts.sizes.length) return null;

  let curColor = String(initialSelection.color || opts.colors[0]?.name || '').trim();
  let curSize = String(initialSelection.size || opts.sizes[0]?.name || '').trim();

  const box = document.createElement('div');
  box.className = 'xl-variant-selector';

  let colorLabelStrong = null;
  const colorBtns = [];
  if (opts.colors.length) {
    const group = document.createElement('div');
    group.className = 'xl-variant-group';
    const label = document.createElement('p');
    label.className = 'xl-variant-label';
    colorLabelStrong = document.createElement('strong');
    colorLabelStrong.textContent = curColor;
    label.append(document.createTextNode('Color: '), colorLabelStrong);

    const row = document.createElement('div');
    row.className = 'xl-color-tiles';
    for (const cOpt of opts.colors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = cOpt.name.toLowerCase() === curColor.toLowerCase();
      btn.className = `xl-color-tile${active ? ' is-selected' : ''}${cOpt.inStock ? '' : ' is-out'}`;
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', `Color ${cOpt.name}${cOpt.inStock ? '' : ' (Agotado)'}`);
      btn.dataset.variantColor = cOpt.name;

      const dot = document.createElement('span');
      dot.className = 'xl-color-square';
      if (dot.style) dot.style.background = cOpt.hex;

      const txt = document.createElement('span');
      txt.textContent = cOpt.name;

      btn.append(dot, txt);
      btn.addEventListener('click', () => {
        curColor = cOpt.name;
        if (colorLabelStrong) colorLabelStrong.textContent = curColor;
        for (const b of colorBtns) {
          const on = b.dataset.variantColor?.toLowerCase() === curColor.toLowerCase();
          toggleElementClass(b, 'is-selected', on);
          b.setAttribute('aria-pressed', String(on));
        }
        const matched = pickBestVariant(opts, curColor, curSize);
        if (matched && matched.size) {
          const matchedSizes = splitBoutiqueSpecTokens(matched.size);
          if (matchedSizes.length && !matchedSizes.some(s => s.toLowerCase() === curSize.toLowerCase())) {
            curSize = matchedSizes[0];
            if (sizeLabelStrong) sizeLabelStrong.textContent = curSize;
            for (const sb of sizeBtns) {
              const on = sb.dataset.variantSize?.toLowerCase() === curSize.toLowerCase();
              toggleElementClass(sb, 'is-selected', on);
              sb.setAttribute('aria-pressed', String(on));
            }
          }
        }
        onChangeVariant?.({ color: curColor, size: curSize, variant: matched, options: opts });
      });
      colorBtns.push(btn);
      row.appendChild(btn);
    }
    group.append(label, row);
    box.appendChild(group);
  }

  let sizeLabelStrong = null;
  const sizeBtns = [];
  if (opts.sizes.length) {
    const group = document.createElement('div');
    group.className = 'xl-variant-group';
    const label = document.createElement('p');
    label.className = 'xl-variant-label';
    sizeLabelStrong = document.createElement('strong');
    sizeLabelStrong.textContent = curSize;
    label.append(document.createTextNode('Talla: '), sizeLabelStrong);

    const row = document.createElement('div');
    row.className = 'xl-size-tiles';
    for (const sOpt of opts.sizes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = sOpt.name.toLowerCase() === curSize.toLowerCase();
      btn.className = `xl-size-tile${active ? ' is-selected' : ''}${sOpt.inStock ? '' : ' is-out'}`;
      btn.setAttribute('aria-pressed', String(active));
      btn.setAttribute('aria-label', `Talla ${sOpt.name}`);
      btn.dataset.variantSize = sOpt.name;
      btn.textContent = sOpt.name;
      btn.addEventListener('click', () => {
        curSize = sOpt.name;
        if (sizeLabelStrong) sizeLabelStrong.textContent = curSize;
        for (const sb of sizeBtns) {
          const on = sb.dataset.variantSize?.toLowerCase() === curSize.toLowerCase();
          toggleElementClass(sb, 'is-selected', on);
          sb.setAttribute('aria-pressed', String(on));
        }
        const matched = pickBestVariant(opts, curColor, curSize);
        onChangeVariant?.({ color: curColor, size: curSize, variant: matched, options: opts });
      });
      sizeBtns.push(btn);
      row.appendChild(btn);
    }
    group.append(label, row);
    box.appendChild(group);
  }

  return box;
}

function attachCardVariantStrip(card, item, pool, fallbackLocations) {
  if (!card || !item) return;
  const opts = extractVariantOptions(item, pool);
  if (card.dataset) {
    card.dataset.colors = opts.colors.map(c => c.name).join(' ');
    card.dataset.sizes = opts.sizes.map(s => s.name).join(' ');
  }
  const existingStrip = card.querySelector('.xl-card-variants');
  if (!opts.colors.length && !opts.sizes.length) {
    if (existingStrip && typeof existingStrip.remove === 'function') existingStrip.remove();
    return;
  }

  const strip = document.createElement('div');
  strip.className = 'xl-card-variants';

  let curColor = card.dataset?.selectedColor || opts.colors[0]?.name || '';
  let curSize = card.dataset?.selectedSize || opts.sizes[0]?.name || '';

  const applySelectionToCard = (selColor, selSize) => {
    curColor = selColor;
    curSize = selSize;
    if (card.dataset) {
      if (curColor) card.dataset.selectedColor = curColor;
      if (curSize) card.dataset.selectedSize = curSize;
    }
    const matched = pickBestVariant(opts, curColor, curSize);
    if (!matched) return;
    if (card.dataset && matched.catalog_id) card.dataset.activeCatalogId = matched.catalog_id;
    const imgEl = card.querySelector('.product-image img');
    if (imgEl && matched.image) {
      const nextSrc = resolveImageUrl(matched.image);
      if (imgEl.getAttribute?.('src') !== nextSrc && imgEl.src !== nextSrc) {
        imgEl.src = nextSrc;
        syncPictureSource(imgEl, nextSrc);
      }
    }
    const priceEl = card.querySelector('.price');
    if (priceEl && Number(matched.price_cents) > 0) {
      renderPriceElement(priceEl, { ...item, ...matched }, { showDiscount: false });
      syncSaleCardClass(card, { ...item, ...matched });
    }
    const codeEl = card.querySelector('.product-code');
    const nextCode = garmentCodeLabel(resolveDisplayCode(matched, item.catalog_id));
    if (codeEl && nextCode) codeEl.textContent = nextCode;
  };

  if (opts.colors.length) {
    const cRow = document.createElement('div');
    cRow.className = 'xl-card-swatches';
    cRow.setAttribute('aria-label', `Colores disponibles para ${item.name || 'este modelo'}`);
    const swatchBtns = [];
    for (const cOpt of opts.colors.slice(0, 7)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = cOpt.name.toLowerCase() === curColor.toLowerCase();
      btn.className = `xl-color-swatch${active ? ' is-selected' : ''}${cOpt.inStock ? '' : ' is-out'}`;
      btn.setAttribute('title', cOpt.name);
      btn.setAttribute('aria-label', `Color ${cOpt.name}`);
      btn.setAttribute('aria-pressed', String(active));
      if (btn.style) btn.style.background = cOpt.hex;
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        for (const sb of swatchBtns) {
          const on = sb === btn;
          toggleElementClass(sb, 'is-selected', on);
          sb.setAttribute('aria-pressed', String(on));
        }
        applySelectionToCard(cOpt.name, curSize);
      });
      swatchBtns.push(btn);
      cRow.appendChild(btn);
    }
    if (opts.colors.length > 1) {
      const lbl = document.createElement('span');
      lbl.className = 'xl-card-swatch-count';
      lbl.textContent = `${opts.colors.length} colores`;
      cRow.appendChild(lbl);
    }
    strip.appendChild(cRow);
  }

  if (opts.sizes.length) {
    const sRow = document.createElement('div');
    sRow.className = 'xl-card-sizes';
    sRow.setAttribute('aria-label', 'Tallas disponibles');
    const sizeBtns = [];
    for (const sOpt of opts.sizes.slice(0, 5)) {
      const sBtn = document.createElement('button');
      sBtn.type = 'button';
      const active = sOpt.name.toLowerCase() === curSize.toLowerCase();
      sBtn.className = `xl-size-pill${active ? ' is-selected' : ''}${sOpt.inStock ? '' : ' is-out'}`;
      sBtn.setAttribute('aria-pressed', String(active));
      sBtn.textContent = sOpt.name;
      sBtn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        for (const b of sizeBtns) {
          const on = b === sBtn;
          toggleElementClass(b, 'is-selected', on);
          b.setAttribute('aria-pressed', String(on));
        }
        applySelectionToCard(curColor, sOpt.name);
      });
      sizeBtns.push(sBtn);
      sRow.appendChild(sBtn);
    }
    strip.appendChild(sRow);
  }

  if (existingStrip && typeof existingStrip.replaceWith === 'function') {
    existingStrip.replaceWith(strip);
  } else if (existingStrip && existingStrip.parentNode?.replaceChild) {
    existingStrip.parentNode.replaceChild(strip, existingStrip);
  } else {
    card.appendChild(strip);
  }
}

function attachPhotoFallback(img) {
  img.addEventListener('error', () => {
    if (!img.dataset.fallback) {
      img.dataset.fallback = '1';
      img.src = PENDING_IMAGE;
    }
  });
}

function buildLiveProductGallery(itemName, photos) {
  const gallery = document.createElement('div');
  gallery.className = 'product-gallery';
  gallery.setAttribute('data-gallery', '');

  const zoomBtn = document.createElement('button');
  zoomBtn.type = 'button';
  zoomBtn.className = 'gallery-zoom';
  zoomBtn.setAttribute('aria-label', `Ampliar foto de ${itemName}`);

  const mainImg = document.createElement('img');
  mainImg.className = 'gallery-main';
  mainImg.src = photos[0];
  mainImg.alt = `${itemName}, Foto 1`;
  attachPhotoFallback(mainImg);

  const hint = document.createElement('span');
  hint.className = 'gallery-zoom-hint';
  hint.textContent = 'Ampliar ⤢';

  zoomBtn.append(mainImg, hint);
  gallery.appendChild(zoomBtn);

  if (photos.length > 1) {
    const thumbs = document.createElement('div');
    thumbs.className = 'gallery-thumbs';
    thumbs.setAttribute('aria-label', `Fotos de ${itemName}`);
    photos.forEach((src, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.galleryPhoto = src;
      btn.dataset.photoAlt = `${itemName}, Foto ${index + 1}`;
      btn.dataset.photoNumber = String(index + 1);
      btn.dataset.photoView = `Foto ${index + 1}`;
      btn.setAttribute('aria-label', `Ver foto ${index + 1} de ${photos.length}`);
      btn.setAttribute('aria-pressed', String(index === 0));

      const tImg = document.createElement('img');
      tImg.src = src;
      tImg.alt = '';
      tImg.loading = 'lazy';
      attachPhotoFallback(tImg);

      const label = document.createElement('span');
      label.textContent = `Foto ${index + 1}`;
      btn.append(tImg, label);
      thumbs.appendChild(btn);
    });
    const countP = document.createElement('p');
    countP.className = 'gallery-count';
    countP.setAttribute('aria-live', 'polite');
    countP.textContent = `Foto 1 · Foto 1 de ${photos.length}`;
    gallery.append(thumbs, countP);
  }
  return gallery;
}

function buildLiveRecommendationsSection(currentItem, fallbackLocations, itemsPool) {
  const normCurrentCat = normalizeCatalogCategory(currentItem.category);
  const isAcc = normCurrentCat === 'Accesorios';
  if (isAcc || !Array.isArray(itemsPool) || !itemsPool.length) return null;
  const suggestions = itemsPool
    .filter(c => normalizeCatalogCategory(c.category) === normCurrentCat && c.catalog_id !== currentItem.catalog_id && c.name)
    .slice(0, 4);
  if (!suggestions.length) return null;

  const catHref = SLUG_BY_COLLECTION.get(normCurrentCat) || '/#coleccion';
  const sec = document.createElement('section');
  sec.className = 'product-recommendations';
  sec.setAttribute('aria-labelledby', 'recommendations-title');

  const headingWrap = document.createElement('div');
  headingWrap.className = 'recommendations-heading';
  const isClothingPiece = normCurrentCat === 'Brallete' || normCurrentCat === 'Faldas' || normCurrentCat === 'Enterizos';
  const titleDiv = document.createElement('div');
  const h2 = document.createElement('h2');
  h2.id = 'recommendations-title';
  h2.textContent = isClothingPiece ? 'Si te gustó esta prenda…' : 'Si te gustó este vestido…';
  const sub = document.createElement('p');
  sub.textContent = 'Estos también te pueden encantar. Encuentra otro look que vaya contigo.';
  titleDiv.append(h2, sub);

  const exploreA = document.createElement('a');
  exploreA.href = catHref;
  exploreA.textContent = `Explorar ${currentItem.category.toLowerCase()} ↗`;
  exploreA.addEventListener('click', e => {
    if (savedCollectionNodes && normalizeCollectionPath(location.pathname) === normalizeCollectionPath(catHref)) {
      e.preventDefault();
      restoreCollectionView(true);
    }
  });
  headingWrap.append(titleDiv, exploreA);

  const track = document.createElement('div');
  track.className = 'recommendations-grid';
  track.id = 'recommendations-track';
  track.setAttribute('role', 'region');
  track.setAttribute('aria-label', isClothingPiece ? 'Modelos recomendados' : 'Vestidos recomendados');

  for (const rec of suggestions) {
    const recCard = document.createElement('article');
    recCard.className = 'product-card recommendation-card';
    const a = document.createElement('a');
    a.className = 'product-open';
    a.href = `#modelo-${encodeURIComponent(rec.catalog_id || rec.name)}`;
    a.setAttribute('aria-label', `Ver ${rec.name}`);
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openLiveProductPage(rec, fallbackLocations);
    });

    const imgWrap = document.createElement('span');
    imgWrap.className = 'product-image';
    const img = document.createElement('img');
    img.src = resolveImageUrl(rec.image);
    img.alt = `${rec.name}, vista de frente`;
    img.loading = 'lazy';
    img.decoding = 'async';
    attachPhotoFallback(img);
    imgWrap.appendChild(img);

    const reason = document.createElement('span');
    reason.className = 'recommendation-reason';
    reason.textContent = `Más de ${currentItem.category.toLowerCase()}`;

    const nameH3 = document.createElement('h3');
    nameH3.className = 'product-name';
    nameH3.textContent = rec.name;

    const priceSpan = document.createElement('span');
    priceSpan.className = 'price';
    renderPriceElement(priceSpan, rec, { showDiscount: false });
    syncSaleCardClass(recCard, rec);

    const linkSpan = document.createElement('span');
    linkSpan.className = 'recommendation-link';
    linkSpan.textContent = isClothingPiece ? 'Descubrir modelo ↗' : 'Descubrir vestido ↗';

    const codeText = garmentCodeLabel(resolveDisplayCode(rec));
    if (codeText) {
      const codeSpan = document.createElement('span');
      codeSpan.className = 'product-code';
      codeSpan.textContent = codeText;
      a.append(imgWrap, reason, nameH3, priceSpan, codeSpan, linkSpan);
    } else {
      a.append(imgWrap, reason, nameH3, priceSpan, linkSpan);
    }
    recCard.appendChild(a);
    track.appendChild(recCard);
  }

  sec.append(headingWrap, track);
  return sec;
}

function restoreCollectionView(pushCleanUrl = false) {
  const mainEl = document.querySelector('main.seo-product');
  if (!mainEl || !savedCollectionNodes) return false;
  mainEl.replaceChildren(...savedCollectionNodes);
  if (savedCollectionTitle) document.title = savedCollectionTitle;
  savedCollectionNodes = null;
  if (pushCleanUrl && location.hash.startsWith('#modelo-')) {
    history.pushState(null, '', location.pathname + location.search);
  }
  if (lastCatalogPayload) {
    applyCatalogPayload(lastCatalogPayload, document);
  }
  window.scrollTo?.(0, 0);
  return true;
}

function insertNodeBefore(refNode, newNode) {
  if (!refNode || !newNode) return;
  if (typeof refNode.before === 'function') {
    refNode.before(newNode);
    return;
  }
  const parent = refNode.parentNode;
  if (parent?.children) {
    newNode.parentNode = parent;
    const idx = parent.children.indexOf(refNode);
    if (idx !== -1) parent.children.splice(idx, 0, newNode);
    else parent.children.push(newNode);
  }
}

export function openLiveProductPage(item, fallbackLocations = [], options = {}) {
  const mainEl = document.querySelector('main.seo-product');
  if (!mainEl) return openLiveProductModalFallback(item, fallbackLocations);

  if (!savedCollectionNodes) {
    savedCollectionNodes = [...mainEl.childNodes];
    savedCollectionTitle = document.title;
  }

  const variantPool = allLiveCatalogItems || [];
  const variantOpts = extractVariantOptions(item, variantPool);
  let activeColor = String(options.selectedColor || splitBoutiqueSpecTokens(item.color)[0] || variantOpts.colors[0]?.name || '').trim();
  let activeSize = String(options.selectedSize || splitBoutiqueSpecTokens(item.size)[0] || variantOpts.sizes[0]?.name || '').trim();
  let currentItem = pickBestVariant(variantOpts, activeColor, activeSize)
    ? { ...item, ...pickBestVariant(variantOpts, activeColor, activeSize), size: activeSize || item.size || '', color: activeColor || item.color || '' }
    : item;

  const getBranchesFor = (targetIt) =>
    normalizeBranchList(targetIt.available_locations?.length ? targetIt.available_locations : fallbackLocations);
  const getPhotosFor = (targetIt) => {
    const raw = Array.isArray(targetIt.images) && targetIt.images.length
      ? targetIt.images
      : targetIt.image
        ? [targetIt.image]
        : Array.isArray(item.images) && item.images.length
          ? item.images
          : item.image
            ? [item.image]
            : [];
    const list = [];
    for (const src of raw) {
      const r = resolveImageUrl(src);
      if (r && !list.includes(r)) list.push(r);
    }
    if (!list.length) list.push(PENDING_IMAGE);
    return list;
  };

  let branches = getBranchesFor(currentItem);
  let photos = getPhotosFor(currentItem);

  const catLabel = normalizeCatalogCategory(item.category) || 'Colección';
  const isAcc = catLabel === 'Accesorios';
  const catHref = SLUG_BY_COLLECTION.get(catLabel) || '/#coleccion';

  const crumbs = document.createElement('nav');
  crumbs.className = 'breadcrumbs';
  crumbs.setAttribute('aria-label', 'Ruta');
  const homeA = document.createElement('a');
  homeA.href = '/';
  homeA.textContent = 'Inicio';
  const catA = document.createElement('a');
  catA.href = catHref;
  catA.textContent = catLabel;
  catA.addEventListener('click', e => {
    if (normalizeCollectionPath(location.pathname) === normalizeCollectionPath(catHref)) {
      e.preventDefault();
      restoreCollectionView(true);
    }
  });
  crumbs.append(
    homeA,
    document.createTextNode(' / '),
    catA,
    document.createTextNode(` / ${item.name || 'Modelo'}`),
  );

  const article = document.createElement('article');
  article.className = isAcc ? 'product-detail accessory-detail' : 'product-detail';
  let galleryEl = buildLiveProductGallery(item.name || 'Modelo Xiliana Boutique', photos);
  article.appendChild(galleryEl);

  const copyCol = document.createElement('div');
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = `Xiliana Boutique · ${catLabel}`;

  const h1 = document.createElement('h1');
  h1.textContent = item.name || 'Modelo en colección';

  const priceP = document.createElement('p');
  priceP.className = 'price';
  renderPriceElement(priceP, currentItem, { showDiscount: true });

  copyCol.append(eyebrow, h1);
  let resolvedCode = resolveDisplayCode(currentItem);
  const codeP = document.createElement('p');
  codeP.className = 'product-code product-code--detail';
  const syncDetailCode = (codeVal) => {
    const lbl = garmentCodeLabel(codeVal);
    codeP.textContent = lbl;
    codeP.hidden = !lbl;
  };
  syncDetailCode(resolvedCode);
  if (garmentCodeLabel(resolvedCode)) copyCol.appendChild(codeP);
  copyCol.appendChild(priceP);

  let sizeChipEl = null;
  let colorChipEl = null;
  if (activeSize || activeColor || item.size || item.color) {
    const chips = document.createElement('div');
    chips.className = 'xl-detail-chips';
    if (activeSize || item.size) {
      sizeChipEl = document.createElement('span');
      sizeChipEl.className = 'xl-detail-chip';
      sizeChipEl.textContent = `Talla: ${activeSize || item.size}`;
      chips.appendChild(sizeChipEl);
    }
    if (activeColor || item.color) {
      colorChipEl = document.createElement('span');
      colorChipEl.className = 'xl-detail-chip';
      colorChipEl.textContent = `Color: ${activeColor || item.color}`;
      chips.appendChild(colorChipEl);
    }
    copyCol.appendChild(chips);
  }

  let availBox = null;
  let waBtnRef = null;
  let consultBtnRef = null;
  let visitBtnRef = null;

  const applyVariantSelection = ({ color, size, variant }) => {
    activeColor = color || activeColor;
    activeSize = size || activeSize;
    const nextItem = variant
      ? {
          ...item,
          ...variant,
          name: item.name,
          category: item.category,
          size: activeSize || variant.size || item.size || '',
          color: activeColor || variant.color || item.color || '',
        }
      : {
          ...currentItem,
          size: activeSize || currentItem.size || '',
          color: activeColor || currentItem.color || '',
        };
    currentItem = nextItem;
    resolvedCode = resolveDisplayCode(currentItem);
    syncDetailCode(resolvedCode);
    renderPriceElement(priceP, currentItem, { showDiscount: true });
    if (sizeChipEl && currentItem.size) sizeChipEl.textContent = `Talla: ${currentItem.size}`;
    if (colorChipEl && currentItem.color) colorChipEl.textContent = `Color: ${currentItem.color}`;

    const nextPhotos = getPhotosFor(currentItem);
    if (nextPhotos.join('|') !== photos.join('|')) {
      photos = nextPhotos;
      const nextGal = buildLiveProductGallery(item.name || 'Modelo Xiliana Boutique', photos);
      if (typeof galleryEl.replaceWith === 'function') galleryEl.replaceWith(nextGal);
      else galleryEl.parentNode?.replaceChild?.(nextGal, galleryEl);
      galleryEl = nextGal;
    }
    branches = getBranchesFor(currentItem);
    if (availBox) {
      const oldFinder = availBox.querySelector('.xl-store-finder');
      const nextFinder = buildStoreFinderElement(branches);
      if (oldFinder && nextFinder && typeof oldFinder.replaceWith === 'function') {
        oldFinder.replaceWith(nextFinder);
      } else if (oldFinder && typeof oldFinder.remove === 'function') {
        oldFinder.remove();
        if (nextFinder) availBox.appendChild(nextFinder);
      }
    }
    if (waBtnRef) waBtnRef.href = whatsappInquiryUrl(currentItem, branches);
    for (const btn of [consultBtnRef, visitBtnRef]) {
      if (!btn?.dataset) continue;
      btn.dataset.orderId = currentItem.catalog_id || '';
      if (resolvedCode) btn.dataset.productCode = resolvedCode;
      if (activeColor) btn.dataset.selectedColor = activeColor;
      if (activeSize) btn.dataset.selectedSize = activeSize;
    }
  };

  const selectorBox = buildVariantSelectorBox(
    item,
    { color: activeColor, size: activeSize },
    applyVariantSelection,
    variantPool,
  );
  if (selectorBox) copyCol.appendChild(selectorBox);

  availBox = document.createElement('div');
  availBox.className = 'product-availability';
  const pAvail = document.createElement('p');
  const strongAvail = document.createElement('strong');
  strongAvail.textContent = 'Disponibilidad: ';
  pAvail.append(strongAvail, 'disponible en tienda.');
  availBox.appendChild(pAvail);

  if (isAcc) {
    const pEnt = document.createElement('p');
    const strongEnt = document.createElement('strong');
    strongEnt.textContent = 'Entrega: ';
    pEnt.append(strongEnt, 'coordinamos recojo en boutique o envío a Lima y provincia por WhatsApp.');
    availBox.appendChild(pEnt);
  } else {
    const pMed = document.createElement('p');
    const strongMed = document.createElement('strong');
    strongMed.textContent = 'Medidas y ajustes: ';
    pMed.append(strongMed, 'te asesoramos antes de comprar. Confirma con la boutique las medidas disponibles y si admite ajustes.');
    const pShip = document.createElement('p');
    pShip.textContent = 'Envíos a Lima y provincia. Entrega y costo se confirman por WhatsApp.';
    availBox.append(pMed, pShip);
  }

  const finder = buildStoreFinderElement(branches);
  if (finder) availBox.appendChild(finder);
  copyCol.appendChild(availBox);

  if (item.note && String(item.note).trim()) {
    const richNote = document.createElement('div');
    richNote.className = 'xl-live-rich-note';
    appendFormattedDescription(richNote, item.note);
    copyCol.appendChild(richNote);
  }

  if (isAcc) {
    const waBtn = document.createElement('a');
    waBtn.className = 'button button-dark accessory-whatsapp';
    waBtn.href = whatsappInquiryUrl(currentItem, branches);
    waBtn.target = '_blank';
    waBtn.rel = 'noopener noreferrer';
    waBtn.textContent = 'Consultar por WhatsApp ↗';
    waBtnRef = waBtn;
    copyCol.appendChild(waBtn);
  } else {
    const shortcuts = document.createElement('div');
    shortcuts.className = 'order-shortcuts';
    const consultBtn = document.createElement('button');
    consultBtn.type = 'button';
    consultBtn.className = 'button button-dark';
    consultBtn.dataset.orderId = currentItem.catalog_id || '';
    if (resolvedCode) consultBtn.dataset.productCode = resolvedCode;
    if (activeColor) consultBtn.dataset.selectedColor = activeColor;
    if (activeSize) consultBtn.dataset.selectedSize = activeSize;
    consultBtn.textContent = 'Consultar disponibilidad ↗';
    const visitBtn = document.createElement('button');
    visitBtn.type = 'button';
    visitBtn.className = 'button order-visit';
    visitBtn.dataset.orderId = currentItem.catalog_id || '';
    if (resolvedCode) visitBtn.dataset.productCode = resolvedCode;
    if (activeColor) visitBtn.dataset.selectedColor = activeColor;
    if (activeSize) visitBtn.dataset.selectedSize = activeSize;
    visitBtn.setAttribute('data-order-visit', '');
    visitBtn.textContent = 'Ver en tienda ↗';
    consultBtnRef = consultBtn;
    visitBtnRef = visitBtn;
    shortcuts.append(consultBtn, visitBtn);
    copyCol.appendChild(shortcuts);
  }

  const pAddr = document.createElement('p');
  pAddr.textContent = 'Visítanos en Avenida Horacio Urteaga 1438, Tienda 166, Centro Comercial El Rey, Jesús María, Lima, Perú.';
  const pHours = document.createElement('p');
  pHours.className = 'business-hours';
  const hoursLine2 = document.createTextNode('Domingos: previa cita');
  pHours.append('Lunes a sábado: 11:00 a. m. – 8:00 p. m.', document.createElement('br'), hoursLine2);

  const exploreBottom = document.createElement('a');
  exploreBottom.href = catHref;
  exploreBottom.textContent = isAcc ? 'Ver todos los accesorios ↗' : `Explorar ${catLabel.toLowerCase()} ↗`;
  exploreBottom.addEventListener('click', e => {
    if (normalizeCollectionPath(location.pathname) === normalizeCollectionPath(catHref)) {
      e.preventDefault();
      restoreCollectionView(true);
    }
  });

  copyCol.append(pAddr, pHours, exploreBottom);
  article.appendChild(copyCol);

  const nodes = [crumbs, article];
  const recs = buildLiveRecommendationsSection(item, fallbackLocations, allLiveCatalogItems);
  if (recs) nodes.push(recs);

  mainEl.replaceChildren(...nodes);
  document.title = `${item.name || 'Modelo'} | Xiliana Boutique, Lima`;

  if (item.catalog_id && !options.skipHistoryPush) {
    const targetHash = `#modelo-${encodeURIComponent(item.catalog_id)}`;
    if (location.hash !== targetHash) {
      history.pushState({ xlLiveModel: item.catalog_id }, '', location.pathname + location.search + targetHash);
    }
  }
  window.scrollTo?.(0, 0);
}

function openLiveProductModalFallback(item, fallbackLocations = []) {
  let dialog = document.getElementById('xl-live-product-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'xl-live-product-dialog';
    dialog.className = 'xl-live-dialog';
    dialog.setAttribute('aria-labelledby', 'xl-live-dialog-title');
    document.body.appendChild(dialog);
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  }
  const branches = normalizeBranchList(item.available_locations?.length ? item.available_locations : fallbackLocations);
  const rawImages = Array.isArray(item.images) && item.images.length ? item.images : item.image ? [item.image] : [];
  const photos = rawImages.map(resolveImageUrl);
  if (!photos.length) photos.push(PENDING_IMAGE);
  const wrap = document.createElement('div');
  wrap.className = 'xl-live-dialog-wrap';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'xl-live-close';
  closeBtn.setAttribute('aria-label', 'Cerrar detalle');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => dialog.close());
  wrap.appendChild(closeBtn);
  const article = document.createElement('article');
  article.className = 'product-detail';
  const h2 = document.createElement('h2');
  h2.id = 'xl-live-dialog-title';
  h2.textContent = item.name || 'Modelo en colección';
  const finder = buildStoreFinderElement(branches);
  article.appendChild(buildLiveProductGallery(item.name || 'Modelo', photos));
  const box = document.createElement('div');
  box.appendChild(h2);
  const modalCodeText = garmentCodeLabel(resolveDisplayCode(item));
  if (modalCodeText) {
    const codeP = document.createElement('p');
    codeP.className = 'product-code product-code--detail';
    codeP.textContent = modalCodeText;
    box.appendChild(codeP);
  }
  if (finder) box.appendChild(finder);
  article.appendChild(box);
  wrap.appendChild(article);
  dialog.replaceChildren(wrap);
  if (!dialog.open) dialog.showModal();
}

export const openLiveProductDialog = openLiveProductPage;

export function buildLiveCard(item, fallbackLocations = [], pool = null) {
  const isAcc = item.category === 'Accesorios';
  const article = document.createElement('article');
  article.className = isAcc ? 'product-card accessory-card' : 'product-card';
  article.dataset.name = item.name || '';
  article.dataset.catalogId = item.catalog_id || '';
  article.dataset.liveSync = 'true';

  const anchor = document.createElement('a');
  anchor.className = 'product-open';
  anchor.href = `#modelo-${encodeURIComponent(item.catalog_id || item.name || '')}`;
  anchor.setAttribute('aria-label', `Ver ${item.name || 'producto'}`);
  anchor.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const targetPool = pool || allLiveCatalogItems || [];
    const activeCid = article.dataset?.activeCatalogId;
    const openTarget = (activeCid && targetPool.find(x => x.catalog_id === activeCid)) || item;
    openLiveProductPage(openTarget, fallbackLocations, {
      selectedColor: article.dataset?.selectedColor || '',
      selectedSize: article.dataset?.selectedSize || '',
    });
  });

  const imgWrap = document.createElement('span');
  imgWrap.className = isAcc ? 'product-image accessory-image' : 'product-image';
  const img = document.createElement('img');
  img.src = resolveImageUrl(item.image);
  img.alt = item.name || '';
  img.loading = 'lazy';
  img.decoding = 'async';
  attachPhotoFallback(img);
  imgWrap.append(img);

  const meta = document.createElement('span');
  meta.className = 'product-meta';
  const catSpan = document.createElement('span');
  catSpan.className = 'category';
  catSpan.textContent = item.category || '';
  const viewSpan = document.createElement('span');
  viewSpan.className = 'view-link';
  viewSpan.textContent = isAcc ? 'Ver accesorio ↗' : 'Ver producto ↗';
  meta.append(catSpan, viewSpan);

  const heading = document.createElement('h2');
  heading.className = 'product-name';
  heading.textContent = item.name || '';

  const priceSpan = document.createElement('span');
  priceSpan.className = 'price';
  renderPriceElement(priceSpan, item, { showDiscount: false });
  syncSaleCardClass(article, item);

  const codeText = garmentCodeLabel(resolveDisplayCode(item));
  if (codeText) {
    const codeSpan = document.createElement('span');
    codeSpan.className = 'product-code';
    codeSpan.textContent = codeText;
    anchor.append(imgWrap, meta, heading, priceSpan, codeSpan);
  } else {
    anchor.append(imgWrap, meta, heading, priceSpan);
  }
  article.append(anchor);
  attachCardVariantStrip(article, item, pool || allLiveCatalogItems || [], fallbackLocations);
  return article;
}

async function fetchCatalogState() {
  try {
    const response = await fetch(feedEndpoint, { credentials: 'omit', cache: 'no-store' });
    if (response.ok) return await response.json();
  } catch {
    // Fallback al endpoint clásico si catalog-feed no respondiera
  }
  const fallback = await fetch(legacyEndpoint, { credentials: 'omit', cache: 'no-store' });
  if (!fallback.ok) throw new Error('Disponibilidad no disponible');
  return await fallback.json();
}

function syncStaticDetailPage(detailArticle, statusEntry, live, fallbackLocations, fallbackCid = '') {
  if (!detailArticle) return;
  const detailStatus = statusEntry?.status;
  const availBox = detailArticle.querySelector('.product-availability');
  const target = availBox?.querySelector('p');

  const liveDisplayCode = String(live?.display_code || statusEntry?.display_code || '').trim();
  const existingCodeEl = detailArticle.querySelector('.product-code--detail');
  const resolvedDetailCode = garmentCodeLabel(liveDisplayCode || live?.catalog_id || statusEntry?.catalog_id || fallbackCid);
  if (existingCodeEl && liveDisplayCode && resolvedDetailCode) {
    existingCodeEl.textContent = resolvedDetailCode;
  } else if (!existingCodeEl) {
    const h1 = detailArticle.querySelector('h1');
    if (resolvedDetailCode && h1 && typeof h1.after === 'function') {
      const codeP = document.createElement('p');
      codeP.className = 'product-code product-code--detail';
      codeP.textContent = resolvedDetailCode;
      h1.after(codeP);
    }
  }
  if (liveDisplayCode) {
    detailArticle.querySelectorAll('[data-order-id]').forEach(el => {
      if (el.dataset) el.dataset.productCode = liveDisplayCode;
    });
  }

  if (target && detailStatus && detailStatus !== 'unknown') {
    target.replaceChildren();
    const label = document.createElement('strong');
    label.textContent = 'Disponibilidad: ';
    const msg = detailStatus === 'available'
      ? 'disponible en tienda.'
      : detailStatus === 'sold_out'
        ? 'agotado por el momento.'
        : detailStatus === 'unpublished'
          ? 'fuera del catálogo web.'
          : 'modelo archivado.';
    target.append(label, msg);
    const isHidden = ['archived', 'unpublished', 'sold_out'].includes(detailStatus);
    detailArticle.querySelectorAll('[data-order-id],a.accessory-whatsapp').forEach(el => {
      el.hidden = isHidden;
    });
  }

  if (live) {
    if (live.name) {
      const h1 = detailArticle.querySelector('h1');
      if (h1) h1.textContent = live.name;
    }
    const priceEl = detailArticle.querySelector('.price');
    if (priceEl && (Number(live.price_cents) > 0 || normalizeCatalogCategory(live.category) === 'Liquidación')) {
      renderPriceElement(priceEl, live, { showDiscount: true });
    }
    const rawLiveImgs = Array.isArray(live.images) && live.images.length
      ? live.images
      : (live.image ? [live.image] : []);
    const livePhotos = [];
    for (const rawSrc of rawLiveImgs) {
      const resolved = resolveImageUrl(rawSrc);
      if (resolved && !livePhotos.includes(resolved)) livePhotos.push(resolved);
    }
    const existingGallery = detailArticle.querySelector('.product-gallery');
    if (existingGallery && livePhotos.length) {
      const normalizeCmp = (u) => {
        const s = String(u || '').trim();
        if (!s) return '';
        if (s.startsWith(ORIGIN + '/')) return s;
        if (s.startsWith('/public/media/')) return `${ORIGIN}${s}`;
        if (s.startsWith('http://') || s.startsWith('https://')) {
          try {
            const parsed = new URL(s);
            return parsed.origin === 'https://xilianaboutique.comunidadfortaleza.com'
              ? parsed.pathname
              : s;
          } catch {
            return s;
          }
        }
        return resolveImageUrl(s);
      };
      const currentMain = existingGallery.querySelector('.gallery-main');
      const galleryThumbs = existingGallery.querySelector('.gallery-thumbs');
      const thumbBtns = galleryThumbs
        ? [...galleryThumbs.querySelectorAll('button')]
        : [...existingGallery.querySelectorAll('[data-gallery-photo]')];
      const currentPhotos = thumbBtns.length
        ? thumbBtns.map(b => normalizeCmp(b.dataset?.galleryPhoto || b.getAttribute?.('data-gallery-photo')))
        : (currentMain ? [normalizeCmp(currentMain.getAttribute?.('src') || currentMain.src)] : []);
      const normalizedLive = livePhotos.map(normalizeCmp);
      const sameGallery =
        currentPhotos.length === normalizedLive.length &&
        currentPhotos.every((src, idx) => src === normalizedLive[idx]);
      if (!sameGallery) {
        const galleryName = live.name || detailArticle.querySelector('h1')?.textContent || 'Modelo Xiliana Boutique';
        const nextGallery = buildLiveProductGallery(galleryName, livePhotos);
        if (typeof existingGallery.replaceWith === 'function') {
          existingGallery.replaceWith(nextGallery);
        } else if (existingGallery.parentNode?.replaceChild) {
          existingGallery.parentNode.replaceChild(nextGallery, existingGallery);
        }
      }
    }
    if ((live.size || live.color) && availBox && !detailArticle.querySelector('.xl-detail-chips')) {
      const chips = document.createElement('div');
      chips.className = 'xl-detail-chips';
      const firstSize = splitBoutiqueSpecTokens(live.size)[0] || live.size;
      const firstColor = splitBoutiqueSpecTokens(live.color)[0] || live.color;
      if (firstSize) {
        const s = document.createElement('span');
        s.className = 'xl-detail-chip';
        s.textContent = `Talla: ${firstSize}`;
        chips.appendChild(s);
      }
      if (firstColor) {
        const c = document.createElement('span');
        c.className = 'xl-detail-chip';
        c.textContent = `Color: ${firstColor}`;
        chips.appendChild(c);
      }
      insertNodeBefore(availBox, chips);
    }
    const existingSelector = detailArticle.querySelector('.xl-variant-selector');
    const varOpts = extractVariantOptions(live, allLiveCatalogItems || []);
    if (availBox && !existingSelector && (varOpts.colors.length > 0 || varOpts.sizes.length > 0)) {
      const firstColor = splitBoutiqueSpecTokens(live.color)[0] || varOpts.colors[0]?.name || '';
      const firstSize = splitBoutiqueSpecTokens(live.size)[0] || varOpts.sizes[0]?.name || '';
      for (const btn of detailArticle.querySelectorAll('[data-order-id]')) {
        if (btn.dataset) {
          if (firstColor) btn.dataset.selectedColor = firstColor;
          if (firstSize) btn.dataset.selectedSize = firstSize;
        }
      }
      const selectorBox = buildVariantSelectorBox(
        live,
        { color: firstColor, size: firstSize },
        ({ color, size, variant }) => {
          const activeData = variant ? { ...live, ...variant, size: size || variant.size || live.size, color: color || variant.color || live.color } : { ...live, size: size || live.size, color: color || live.color };
          const nextCode = resolveDisplayCode(activeData, live.catalog_id || fallbackCid);
          const codeElNow = detailArticle.querySelector('.product-code--detail');
          if (codeElNow && nextCode) codeElNow.textContent = garmentCodeLabel(nextCode);
          if (priceEl && Number(activeData.price_cents) > 0) {
            renderPriceElement(priceEl, activeData, { showDiscount: true });
          }
          for (const chip of detailArticle.querySelectorAll('.xl-detail-chip')) {
            if (chip.textContent.startsWith('Talla:') && (size || activeData.size)) {
              chip.textContent = `Talla: ${size || activeData.size}`;
            } else if (chip.textContent.startsWith('Color:') && (color || activeData.color)) {
              chip.textContent = `Color: ${color || activeData.color}`;
            }
          }
          for (const btn of detailArticle.querySelectorAll('[data-order-id]')) {
            if (!btn.dataset) continue;
            if (activeData.catalog_id) btn.dataset.orderId = activeData.catalog_id;
            if (nextCode) btn.dataset.productCode = nextCode;
            if (color) btn.dataset.selectedColor = color;
            if (size) btn.dataset.selectedSize = size;
          }
          const rawVImgs = Array.isArray(activeData.images) && activeData.images.length
            ? activeData.images
            : activeData.image
              ? [activeData.image]
              : [];
          const vPhotos = rawVImgs.map(resolveImageUrl).filter(Boolean);
          const galNow = detailArticle.querySelector('.product-gallery');
          if (galNow && vPhotos.length) {
            const gName = live.name || detailArticle.querySelector('h1')?.textContent || 'Modelo Xiliana Boutique';
            const nextGal = buildLiveProductGallery(gName, vPhotos);
            if (typeof galNow.replaceWith === 'function') galNow.replaceWith(nextGal);
            else galNow.parentNode?.replaceChild?.(nextGal, galNow);
          }
          const waAnchor = detailArticle.querySelector('a.accessory-whatsapp');
          if (waAnchor) {
            const vBranches = normalizeBranchList(activeData.available_locations?.length ? activeData.available_locations : fallbackLocations);
            waAnchor.href = whatsappInquiryUrl(activeData, vBranches);
          }
        },
        allLiveCatalogItems || [],
      );
      if (selectorBox) insertNodeBefore(availBox, selectorBox);
    }
    if (availBox && live.note && String(live.note).trim()) {
      let noteHost = detailArticle.querySelector('.xl-live-rich-note');
      if (!noteHost) {
        noteHost = document.createElement('div');
        noteHost.className = 'xl-live-rich-note';
        const nextEl = availBox.nextElementSibling;
        if (
          nextEl &&
          nextEl.tagName === 'P' &&
          !nextEl.className &&
          !nextEl.textContent.trim().startsWith('Visítanos')
        ) {
          nextEl.replaceWith(noteHost);
        } else {
          availBox.after(noteHost);
        }
      }
      appendFormattedDescription(noteHost, live.note);
    }
  }

  const branchData = normalizeBranchList(
    live?.available_locations?.length
      ? live.available_locations
      : statusEntry?.available_locations?.length
        ? statusEntry.available_locations
        : detailStatus && detailStatus !== 'unknown'
          ? (fallbackLocations || []).map(l => ({ ...l, in_stock: false }))
          : [],
  );

  if (availBox && branchData.length) {
    const nextSig = JSON.stringify(branchData);
    if (availBox.dataset.branchSig !== nextSig) {
      availBox.querySelector('.xl-store-finder')?.remove();
      const finder = buildStoreFinderElement(branchData);
      if (finder) {
        availBox.appendChild(finder);
        availBox.dataset.branchSig = nextSig;
      }
    }
  }
}

export function computeCategoryCounts(payload) {
  const countsByCat = new Map();
  for (const cat of COLLECTION_BY_SLUG.values()) {
    countsByCat.set(cat, 0);
  }
  const explicit = payload?.category_counts;
  if (explicit && typeof explicit === 'object') {
    for (const [rawCat, rawVal] of Object.entries(explicit)) {
      const cat = normalizeCatalogCategory(rawCat);
      const n = Number(rawVal);
      if (cat && Number.isFinite(n) && n >= 0) {
        countsByCat.set(cat, Math.trunc(n));
      }
    }
    return countsByCat;
  }
  for (const item of payload?.live_items || []) {
    const cat = normalizeCatalogCategory(item?.category);
    if (cat) {
      countsByCat.set(cat, (countsByCat.get(cat) || 0) + 1);
    }
  }
  return countsByCat;
}

export function updateShowcaseCategoryCounts(rootDoc, countsByCat) {
  const grid = rootDoc?.getElementById?.('category-showcase-grid');
  if (!grid || !countsByCat) return;
  const baseHref = typeof location !== 'undefined' && location?.href
    ? location.href
    : 'https://xilianaboutique.comunidadfortaleza.com/';
  for (const tile of grid.querySelectorAll('.category-tile')) {
    const tileHref = tile.href || tile.getAttribute?.('href') || '';
    if (!tileHref) continue;
    const cat = COLLECTION_BY_SLUG.get(normalizeCollectionPath(new URL(tileHref, baseHref).pathname));
    if (!cat) continue;
    const count = Number(countsByCat.get(cat) || 0);
    tile.dataset.liveCount = String(count);
    const small = tile.querySelector('small');
    if (small) {
      const suffix = cat === 'Liquidación' ? 'Ver ofertas ' : 'Ver colección ';
      const arrow = rootDoc.createElement('b');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      small.replaceChildren(`${count} ${count === 1 ? 'modelo' : 'modelos'} · ${suffix}`, arrow);
    }
    const labelCat = cat === 'Liquidación' ? 'Vestidos en liquidación' : cat;
    tile.setAttribute('aria-label', `Explorar ${labelCat}, ${count} ${count === 1 ? 'modelo' : 'modelos'}`);
  }
}

export function applyCatalogPayload(payload, rootDoc = document) {
  if (!payload || !rootDoc) return;
  lastCatalogPayload = payload;
  if (rootDoc.documentElement?.dataset) {
    rootDoc.documentElement.dataset.stockSync = 'connected';
  }

  const statusEntries = new Map((payload.products || []).map(p => [p.catalog_id, p]));
  const states = new Map((payload.products || []).map(p => [p.catalog_id, p.status]));
  const liveItems = Array.isArray(payload.live_items) ? payload.live_items : null;
  allLiveCatalogItems = liveItems || [];
  if (typeof window !== 'undefined') {
    const reg = new Map();
    const displayMap = new Map();
    for (const st of payload.products || []) {
      if (st?.catalog_id && st?.display_code) displayMap.set(st.catalog_id, st.display_code);
    }
    for (const it of allLiveCatalogItems) {
      if (it?.catalog_id) {
        reg.set(it.catalog_id, { ...it, resolvedImage: resolveImageUrl(it.image) });
        if (it?.display_code) displayMap.set(it.catalog_id, it.display_code);
      }
    }
    window.__xlLiveItemsById = reg;
    window.__xlDisplayCodesById = displayMap;
  }
  const liveMap = new Map((liveItems || []).map(item => [item.catalog_id, item]));
  const fallbackLocations = Array.isArray(payload.locations) ? payload.locations : [];
  lastFallbackLocations = fallbackLocations;
  const currentPath = typeof location !== 'undefined' && location?.pathname ? location.pathname : '/';
  const currentHash = typeof location !== 'undefined' && location?.hash ? location.hash : '';
  const currentHref = typeof location !== 'undefined' && location?.href
    ? location.href
    : 'https://xilianaboutique.comunidadfortaleza.com/';
  const currentCategory = COLLECTION_BY_SLUG.get(normalizeCollectionPath(currentPath)) || null;
  const seenStaticIds = new Set();
  const seenLiveIds = new Set();
  const seenModelKeys = new Set();

  for (const card of rootDoc.querySelectorAll('.product-card')) {
    const link = card.querySelector('a.product-open');
    if (!link) continue;
    const linkHref = link.href || link.getAttribute?.('href') || '';
    const cid = card.dataset?.catalogId || identity(new URL(linkHref, currentHref).pathname);
    const status = states.get(cid);
    const live = liveMap.get(cid);
    const liveCat = live?.category ? normalizeCatalogCategory(live.category) : '';
    const recategorizedAway = Boolean(currentCategory && liveCat && liveCat !== currentCategory);

    if (card.dataset?.liveSync === 'true') {
      if (!live || status !== 'available' || recategorizedAway) {
        card.remove?.();
        continue;
      }
      if (cid) seenLiveIds.add(cid);
      const mKey = normalizeBoutiqueModelKey(live.name, liveCat || currentCategory || live.category);
      if (mKey) seenModelKeys.add(mKey);
      if (live.name) {
        card.dataset.name = live.name;
        const nameEl = card.querySelector('.product-name');
        if (nameEl) nameEl.textContent = live.name;
      }
      const priceEl = card.querySelector('.price');
      if (priceEl && (Number(live.price_cents) > 0 || normalizeCatalogCategory(live.category) === 'Liquidación')) {
        renderPriceElement(priceEl, live, { showDiscount: false });
      }
      syncSaleCardClass(card, live);
      const imgEl = card.querySelector('.product-image img');
      if (imgEl && live.image) {
        const nextSrc = resolveImageUrl(live.image);
        if (imgEl.getAttribute?.('src') !== nextSrc && imgEl.src !== nextSrc) {
          imgEl.src = nextSrc;
          syncPictureSource(imgEl, nextSrc);
        }
      }
      const codeEl = card.querySelector('.product-code');
      const nextCode = garmentCodeLabel(resolveDisplayCode(live, cid));
      if (codeEl && nextCode) codeEl.textContent = nextCode;
      if (live.display_code && card.dataset) card.dataset.productCode = live.display_code;
      attachCardVariantStrip(card, live, liveItems || [], fallbackLocations);
      continue;
    }

    if (cid) seenStaticIds.add(cid);

    if (status === 'archived' || status === 'unpublished' || status === 'sold_out' || recategorizedAway) {
      if (card.dataset) card.dataset.stockArchived = 'true';
      card.hidden = true;
      continue;
    }

    if (card.dataset?.stockArchived === 'true') {
      delete card.dataset.stockArchived;
      card.hidden = false;
    }

    const staticDisplayCode = String(live?.display_code || statusEntries.get(cid)?.display_code || '').trim();
    if (staticDisplayCode) {
      if (card.dataset) card.dataset.productCode = staticDisplayCode;
      const codeEl = card.querySelector('.product-code');
      if (codeEl) codeEl.textContent = garmentCodeLabel(staticDisplayCode);
    }

    if (status === 'available' && live) {
      const mKey = normalizeBoutiqueModelKey(live.name, liveCat || currentCategory || live.category);
      if (mKey) seenModelKeys.add(mKey);
      if (live.name) {
        if (card.dataset) card.dataset.name = live.name;
        const nameEl = card.querySelector('.product-name');
        if (nameEl) nameEl.textContent = live.name;
      }
      const priceEl = card.querySelector('.price');
      if (priceEl && (Number(live.price_cents) > 0 || normalizeCatalogCategory(live.category) === 'Liquidación')) {
        renderPriceElement(priceEl, live, { showDiscount: false });
      }
      syncSaleCardClass(card, live);
      const imgEl = card.querySelector('.product-image img');
      if (imgEl && live.image) {
        const nextSrc = resolveImageUrl(live.image);
        const curAttr = imgEl.getAttribute?.('src') || '';
        if (curAttr !== nextSrc && imgEl.src !== nextSrc) {
          imgEl.removeAttribute?.('width');
          imgEl.removeAttribute?.('height');
          if (imgEl.dataset) delete imgEl.dataset.fallback;
          imgEl.src = nextSrc;
          syncPictureSource(imgEl, nextSrc);
          attachPhotoFallback(imgEl);
        }
      }
      attachCardVariantStrip(card, live, liveItems || [], fallbackLocations);
    }
  }

  const grid = rootDoc.querySelector('.collection-products');
  clearCollectionSkeletons(grid);
  if (currentCategory && grid && liveItems) {
    const newItems = liveItems.filter(item => {
      if (normalizeCatalogCategory(item.category) !== currentCategory) return false;
      if (seenStaticIds.has(item.catalog_id) || seenLiveIds.has(item.catalog_id)) return false;
      const mKey = normalizeBoutiqueModelKey(item.name, item.category);
      if (mKey && seenModelKeys.has(mKey)) return false;
      if (mKey) seenModelKeys.add(mKey);
      return true;
    });
    for (const item of newItems) {
      if (item.catalog_id) seenLiveIds.add(item.catalog_id);
      grid.appendChild(buildLiveCard(item, fallbackLocations, liveItems));
    }
    const standaloneCount = rootDoc.querySelector('.collection-count:not(#collection-count)');
    if (standaloneCount) {
      const visible = [...grid.querySelectorAll('.product-card')].filter(c => c.dataset?.stockArchived !== 'true').length;
      standaloneCount.textContent = `${visible} ${visible === 1 ? 'modelo' : 'modelos'} en esta colección`;
    }
    if (!hashListenerBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      hashListenerBound = true;
      const onHashOrPop = () => {
        if (location.hash.startsWith('#modelo-')) {
          const id = decodeURIComponent(location.hash.slice('#modelo-'.length));
          const match = allLiveCatalogItems.find(item => item.catalog_id === id);
          if (match) openLiveProductPage(match, lastFallbackLocations, { skipHistoryPush: true });
        } else {
          restoreCollectionView(false);
        }
      };
      window.addEventListener('popstate', onHashOrPop);
      window.addEventListener('hashchange', onHashOrPop);
    }
    if (!savedCollectionNodes && currentHash.startsWith('#modelo-')) {
      const targetId = decodeURIComponent(currentHash.slice('#modelo-'.length));
      const targetItem = liveItems.find(item => item.catalog_id === targetId);
      if (targetItem && !seenStaticIds.has(targetId)) {
        openLiveProductPage(targetItem, fallbackLocations, { skipHistoryPush: true });
      }
    }
  }

  if (liveItems) {
    updateShowcaseCategoryCounts(rootDoc, computeCategoryCounts(payload));
  }

  if (typeof Event !== 'undefined' && typeof rootDoc.dispatchEvent === 'function') {
    rootDoc.dispatchEvent(new Event('stock-availability-updated'));
  }

  const cid = identity(currentPath);
  syncStaticDetailPage(
    rootDoc.querySelector('.product-detail'),
    cid ? statusEntries.get(cid) : null,
    cid ? liveMap.get(cid) : null,
    fallbackLocations,
    cid || '',
  );
}

export async function refreshStockAvailability(force = false) {
  const now = Date.now();
  if (!force && syncPromise) return syncPromise;
  if (!force && lastRefreshAt && now - lastRefreshAt < 30000) return lastCatalogPayload;
  syncPromise = (async () => {
    try {
      const payload = await fetchCatalogState();
      lastRefreshAt = Date.now();
      const sig = JSON.stringify(payload);
      if (force || sig !== lastPayloadSignature) {
        lastPayloadSignature = sig;
        applyCatalogPayload(payload, document);
      }
      return payload;
    } catch {
      if (typeof document !== 'undefined') {
        clearCollectionSkeletons(document.querySelector?.('.collection-products'));
        if (document.documentElement?.dataset) {
          document.documentElement.dataset.stockSync = 'unavailable';
        }
      }
      return null;
    } finally {
      syncPromise = null;
    }
  })();
  return syncPromise;
}

function initRealUserMonitoring() {
  if (rumInitialized || typeof window === 'undefined' || typeof PerformanceObserver === 'undefined' || typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function') return;
  rumInitialized = true;
  const metrics = { app: 'xiliana-storefront', path: location?.pathname || '/', lcp_ms: null, cls: 0, inp_ms: null, ttfb_ms: null };
  try {
    const nav = performance?.getEntriesByType?.('navigation')?.[0];
    if (nav && nav.responseStart > 0) metrics.ttfb_ms = Math.round(nav.responseStart);
  } catch {}
  try {
    const lcpObs = new PerformanceObserver(list => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) metrics.lcp_ms = Math.round(last.startTime);
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {}
  try {
    const clsObs = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput && Number.isFinite(e.value)) metrics.cls = Math.round((metrics.cls + e.value) * 1000) / 1000;
      }
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
  } catch {}
  try {
    const inpObs = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (Number.isFinite(e.duration)) metrics.inp_ms = Math.max(metrics.inp_ms || 0, Math.round(e.duration));
      }
    });
    inpObs.observe({ type: 'event', buffered: true, durationThreshold: 40 });
  } catch {}
  let sent = false;
  const flush = () => {
    if (sent || (metrics.lcp_ms === null && metrics.ttfb_ms === null)) return;
    sent = true;
    try {
      const conn = navigator.connection;
      const body = JSON.stringify({
        ...metrics,
        effective_type: conn?.effectiveType || null,
        viewport_w: window.innerWidth || null,
      });
      navigator.sendBeacon(`${ORIGIN}/public/rum`, body);
    } catch {}
  };
  window.addEventListener('pagehide', flush, { once: true });
}

function initStockAvailability() {
  renderCollectionSkeletons(document, 3);
  refreshStockAvailability(true);
  initRealUserMonitoring();
  if (liveRefreshBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  liveRefreshBound = true;
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') refreshStockAvailability(false);
    });
  }
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('focus', () => refreshStockAvailability(false));
  }
  if (typeof setInterval === 'function') {
    setInterval(() => {
      if (document.visibilityState === 'visible') refreshStockAvailability(false);
    }, 180000);
  }
}

if (typeof document !== 'undefined' && typeof window !== 'undefined' && typeof fetch === 'function') {
  initStockAvailability();
}
