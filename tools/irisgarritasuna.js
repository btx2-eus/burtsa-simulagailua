// Irisgarritasun-ikuskapen automatikoa (WCAG 2.2 AA, zati automatizagarria). Orrian exekutatzen da:
// (irisgarritasuna)() → [{ rule, el, detail }]. tools/proba-nabigatzailea.mjs-ek pantaila bakoitzean erabiltzen du.
// Ez du ordezkatzen pantaila-irakurgailuarekin eta teklatuarekin egindako proba: docs/irisgarritasuna.md.
(function irisgarritasuna() {
  const out = [];
  const desc = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : '';
    const txt = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${id}${cls}${txt ? ` «${txt}»` : ''}`;
  };
  const add = (rule, el, detail = '') => out.push({ rule, el: el ? desc(el) : '', detail });
  const visible = (el) => {
    if (el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  // Elementu batzuk (adibidez «saltatu» estekak) ikusezinak dira fokua hartu arte: horiek ere aztertu.
  const srOnly = (el) => /\b(skip|sr-only|visually-hidden)\b/.test(el.className || '');

  // Izen irisgarria (sinplifikatua: aria-labelledby, aria-label, label, title, testua, alt).
  const name = (el) => {
    const lb = el.getAttribute('aria-labelledby');
    if (lb) return lb.split(/\s+/).map((i) => document.getElementById(i)?.textContent || '').join(' ').trim();
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label').trim();
    if (el.labels && el.labels.length) return [...el.labels].map((l) => l.textContent).join(' ').trim();
    if (el.title) return el.title.trim();
    if (el.tagName === 'IMG') return (el.getAttribute('alt') || '').trim();
    if (el.tagName === 'INPUT' && ['submit', 'button'].includes(el.type)) return el.value;
    const imgAlt = [...el.querySelectorAll('img[alt], svg[aria-label]')].map((x) => x.getAttribute('alt') || x.getAttribute('aria-label')).join(' ');
    return ((el.textContent || '') + ' ' + imgAlt).trim();
  };

  // 1. Elementu interaktiboek izena behar dute.
  const interactive = [...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [tabindex]:not([tabindex="-1"]), summary')];
  for (const el of interactive) {
    if (!visible(el) && !srOnly(el)) continue;
    if (!name(el)) add('izenik-ez', el);
    const ti = +el.getAttribute('tabindex');
    if (ti > 0) add('tabindex-positiboa', el, String(ti));
  }
  // 2. Irudiak: alt atributua (apaingarria bada, hutsik).
  for (const img of document.querySelectorAll('img')) if (!img.hasAttribute('alt')) add('alt-falta', img);
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.closest('[aria-hidden="true"]') || !visible(svg)) continue;
    if (!svg.getAttribute('aria-label') && !svg.getAttribute('aria-labelledby') && svg.getAttribute('role') !== 'img' && svg.getAttribute('role') !== 'presentation' && !svg.closest('a, button, label')) add('svg-izenik-ez', svg);
  }
  // 3. Id bikoiztuak eta erreferentzia hautsiak.
  const ids = {};
  for (const el of document.querySelectorAll('[id]')) ids[el.id] = (ids[el.id] || 0) + 1;
  for (const [id, n] of Object.entries(ids)) if (n > 1) add('id-bikoiztua', document.getElementById(id), id);
  for (const at of ['aria-labelledby', 'aria-describedby', 'aria-controls', 'for']) {
    for (const el of document.querySelectorAll(`[${at}]`)) {
      for (const id of el.getAttribute(at).split(/\s+/).filter(Boolean)) if (!document.getElementById(id)) add('erreferentzia-hautsia', el, `${at}=${id}`);
    }
  }
  // 4. Izenburuak: h1 bakarra eta mailarik ez saltatu.
  const hs = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible);
  const h1 = hs.filter((h) => h.tagName === 'H1').length;
  if (h1 !== 1) add('h1-kopurua', null, String(h1));
  let prev = 0;
  for (const h of hs) { const l = +h.tagName[1]; if (prev && l > prev + 1) add('izenburu-jauzia', h, `h${prev} → h${l}`); prev = l; }
  // 5. Inprimakiak: radio taldeak fieldset/radiogroup barruan.
  for (const r of document.querySelectorAll('input[type="radio"]')) if (visible(r) || visible(r.parentElement)) {
    if (!r.closest('fieldset, [role="radiogroup"]')) add('radio-talderik-ez', r, r.name);
  }
  // 6. Kolore-kontrastea (testu ikusgaiak). Atzealdea: lehen arbaso opakua; irudi edo gradienteen gainean, ez da ebaluatzen.
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const st = getComputedStyle(e);
      if (st.backgroundImage && st.backgroundImage !== 'none') return null;
      const c = parse(st.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (const l of layers.reverse()) bg = blend(l, bg);
    return bg;
  };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || seen.has(el) || !visible(el) || el.closest('svg, option')) continue;
    seen.add(el);
    const st = getComputedStyle(el);
    if (+st.opacity === 0) continue;
    const fg0 = parse(st.color), bg = bgOf(el);
    if (!fg0 || !bg) continue;
    const fg = fg0.a < 1 ? blend(fg0, bg) : fg0;
    const L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(st.fontSize), bold = +st.fontWeight >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    // Desgaitutako kontrolak salbuetsita daude (WCAG 1.4.3).
    if (el.closest(':disabled, .dis')) continue;
    if (ratio < need - 0.01) add('kontrastea', el, `${ratio.toFixed(2)} < ${need} (${st.color} / rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)}))`);
  }
  // 7. Klik egin daitekeen elementu orok teklatuz ere erabilgarria izan behar du.
  for (const el of document.querySelectorAll('[data-act]')) {
    if (!visible(el)) continue;
    if (!el.matches('a[href], button, input, select, textarea, summary, [tabindex]')) add('teklatuz-ezin', el);
  }
  // 8. Helburuaren tamaina (WCAG 2.5.8): botoiak eta kontrolak gutxienez 24 × 24 px (testu barruko estekak salbuetsita).
  for (const el of document.querySelectorAll('button, input[type="checkbox"], input[type="radio"], select, summary, a.btn')) {
    if (!visible(el)) continue;
    const t = el.closest('label') || el;
    const r = t.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) add('helburu-txikia', el, `${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  // 9. Hizkuntza.
  if (!document.documentElement.lang) add('hizkuntzarik-ez', null);
  return out;
})
