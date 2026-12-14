// Eraikuntza: datuak balidatu eta dist/index.html fitxategi bakarra sortu.
// Erabilera: node tools/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, 'src', p), 'utf8');
const require = createRequire(import.meta.url);
const E = require(join(root, 'src/engine.js'));

const catalog = JSON.parse(src('data/scenarios.json'));
const series = E.parseCSV(src('data/series.csv'));
const macro = E.parseCSV(src('data/macro.csv'));
const known = E.parseCSV(src('data/known.csv'));
const news = JSON.parse(src('data/news.json'));
const sources = JSON.parse(src('data/sources.json'));
const glossary = JSON.parse(src('data/glossary.json'));
const eu = JSON.parse(src('data/eu.json'));
const guide = JSON.parse(src('data/guide.json'));
const appJs = src('app.js');

// 1. Datuen balidazioa
const errors = E.validate({ scenarios: catalog.scenarios, assets: catalog.assets, series, macro, known, news, sources, glossary });

// 2. Interfazeko testu guztiak eu.json-en daude?
// Gidako adibide-partidak: eszenatokiko aktiboak eta txanda kopurua.
for (const L of guide.lessons || []) {
  const sc = catalog.scenarios.find((x) => x.id === L.scenario);
  if (!sc || (L.plan.until !== 'end' && sc.turns.length <= L.plan.until)) { errors.push(`guide.json: ${L.route} eszenatokia (${L.scenario}) ez dago edo txanda gutxiegi ditu`); continue; }
  for (const [a] of [...L.plan.alloc, ...Object.values(L.plan.options).flat(), ...Object.values(L.plan.fixed || {}).flat()]) if (!sc.assets.includes(a)) errors.push(`guide.json: ${L.route} ${a} aktiboa ez dago`);
  const lastT = L.plan.until === 'end' ? sc.turns.length - 1 : L.plan.until;
  if ((L.plan.at ?? 1) >= lastT) errors.push(`guide.json: ${L.route} aukeraren txanda (${L.plan.at ?? 1}) planaren barruan egon behar da`);
  for (const R of L.refs || []) for (const c of R.cols) for (const i of [c.t, ...(c.d || []), c.m?.[0], c.dm?.[0], c.dm?.[1], c.a?.[1]]) if (i != null && i > lastT) errors.push(`guide.json: ${L.route} ${i}. txanda ez da kalkulatzen`);
  for (const c of (L.refs || []).flatMap((R) => R.cols)) if (c.a && !sc.assets.includes(c.a[0])) errors.push(`guide.json: ${L.route} ${c.a[0]} aktiboa ez dago`);
  for (const [k, d] of Object.entries(L.vars || {})) {
    const tt = d.v ? [d.v[1]] : d.av ? [d.av[1]] : (d.chg || d.trchg || d.cpi || []).filter((x) => typeof x === 'number');
    if (tt.some((i) => i > sc.turns.length - 1 || ((d.v || d.av) && i > lastT))) errors.push(`guide.json: ${L.route} {${k}} aldagaiaren txanda`);
  }
}
for (const [sid, ex] of Object.entries(guide.examples)) {
  const sc = catalog.scenarios.find((x) => x.id === sid);
  if (!sc) { errors.push(`guide.json: ${sid} eszenatokia ez dago`); continue; }
  if (ex.turns.length !== sc.turns.length - 1) errors.push(`guide.json: ${sid} adibideak ${ex.turns.length} txanda ditu, ${sc.turns.length - 1} behar dira`);
  for (const tu of ex.turns) for (const [a] of tu.orders) if (!sc.assets.includes(a)) errors.push(`guide.json: ${sid} ${a} aktiboa ez dago`);
  for (const m of guide.moments[sid] || []) if (!(m.turn < sc.turns.length - 1)) errors.push(`guide.json: ${sid} une gakoa ${m.turn}`);
}
const used = new Set([...appJs.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]).concat([...appJs.matchAll(/T\['([^']+)'\]/g)].map((m) => m[1])));
for (const k of used) if (!k.endsWith('.') && !(k in eu)) errors.push(`eu.json: "${k}" gakoa falta da`);
// Gako dinamikoak: ntype.*, side.*, rel.*, status.*, err.*
for (const type of E.NEWS_TYPES) if (!eu[`ntype.${type}`]) errors.push(`eu.json: ntype.${type} falta da`);
for (const s of ['hold', 'buy', 'sell']) if (!eu[`side.${s}`]) errors.push(`eu.json: side.${s} falta da`);
for (const r of new Set(series.map((x) => x.reliability).concat(macro.flatMap((x) => [x.reliability, x.cpi_reliability, x.rate_reliability]).filter(Boolean)))) if (!eu[`rel.${r}`]) errors.push(`eu.json: rel.${r} falta da`);
for (const s of new Set(sources.map((x) => x.status))) if (!eu[`status.${s}`]) errors.push(`eu.json: status.${s} falta da`);
for (const k of ['nothingToSell', 'tooSmall', 'buyOver']) if (!eu[`err.${k}`]) errors.push(`eu.json: err.${k} falta da`);

if (errors.length) {
  console.error('Balidazio-akatsak:\n - ' + errors.join('\n - '));
  process.exit(1);
}

// 3. Fitxategi bakarra
// Inter (OFL 1.1), latindar azpimultzoa, lineaz kanpo erabiltzeko txertatuta.
const fontFace = `@font-face { font-family: "Inter"; font-style: normal; font-weight: 100 900; font-display: swap; src: url(data:font/woff2;base64,${readFileSync(join(root, 'src/fonts/inter-latin.woff2')).toString('base64')}) format("woff2"); }`;
const logo = 'data:image/png;base64,' + readFileSync(join(root, 'src/img/lasalle-donostia.png')).toString('base64');
// Fabikonoa: SVG nabigatzaile berrientzat, PNG (180 px) Safarirentzat, eta ertz zuzeneko PNG iPhoneko hasierako pantailarentzat.
const favSvg = 'data:image/svg+xml,' + encodeURIComponent(src('img/favicon.svg').trim());
const favPng = 'data:image/png;base64,' + readFileSync(join(root, 'src/img/favicon-180.png')).toString('base64');
const favApple = 'data:image/png;base64,' + readFileSync(join(root, 'src/img/apple-touch-icon.png')).toString('base64');
const favicon = `<link rel="icon" type="image/svg+xml" href="${favSvg}">\n<link rel="icon" type="image/png" sizes="180x180" href="${favPng}">\n<link rel="apple-touch-icon" href="${favApple}">`;
const data = { catalog, series, macro, known, news, sources, glossary, eu, guide, logo, testData: series.some((r) => r.reliability === 'proba' || r.reliability === 'hurbilekoa') };
const json = JSON.stringify(data).replace(/</g, '\\u003c');
const html = src('index.template.html')
  .replace('<!--FAVICON-->', () => favicon)
  .replace('/*STYLE*/', () => src('style.css').replace('/*FONT*/', () => fontFace))
  .replace('/*DATA*/', () => json)
  .replace('/*ENGINE*/', () => src('engine.js'))
  .replace('/*APP*/', () => appJs);
mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist/index.html'), html);
// 4. Ikasleentzako aurkezpena: orri bereizia, letra-tipo eta fabikono berberekin. "Nu" = N × var(--u).
const slidesSrc = src('aurkezpena.template.html').replace(/([\s:(])(-?\d+(?:\.\d+)?)u\b/g, (m, pre, n) => `${pre}calc(${n} * var(--u))`);
if (/\d+u\b/.test(slidesSrc)) { console.error('aurkezpena: "u" unitate bat bihurtu gabe geratu da'); process.exit(1); }
const slides = slidesSrc.replace('<!--FAVICON-->', () => favicon).replace('/*FONT*/', () => fontFace);
writeFileSync(join(root, 'dist/aurkezpena.html'), slides);
console.log(`dist/aurkezpena.html sortuta (${(slides.length / 1024).toFixed(0)} KB).`);
console.log(`dist/index.html sortuta (${(html.length / 1024).toFixed(0)} KB). Balidazioa: ados.`);
