// Nabigatzaileko proba: dist/index.html Chrome-n (leihorik gabe) irekitzen du eta benetako erabiltzaile batek bezala jokatzen du.
//  1. Garai bakoitzean partida oso bat: lehen txandan indizea erosi, gero mantendu, txostena ireki eta esportatu.
//  2. Irakaslearen panela: esportatutako fitxategia bi aldiz inportatu → errenkada bakarra.
//  4. Ikasleentzako aurkezpena (aurkezpena.html): teklatua, oharrak, gainezkatzerik ez, irisgarritasuna.
//  3. Kronometroa (txanda berezietan): aginduak gehiegizkoak direnean denbora amaitzen bada, txanda eragiketarik gabe ixten da,
//     baita orria berriz kargatu ondoren ere.
// Mendekotasunik gabe: Chrome-ren DevTools protokoloa Node-ren WebSocket-arekin.
// Exekutatu: node tools/build.mjs && node tools/proba-nabigatzailea.mjs  (minutu erdi inguru)   (CHROME=/bidea/chrome aukeran)
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(ROOT, 'dist/index.html'));
const slidesHtml = readFileSync(join(ROOT, 'dist/aurkezpena.html'));
const SHOTS = process.argv.includes('--irudiak') ? process.argv[process.argv.indexOf('--irudiak') + 1] : null;
const scenarios = JSON.parse(readFileSync(join(ROOT, 'src/data/scenarios.json'), 'utf8')).scenarios.filter((s) => s.available);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (existsSync(mac)) return mac;
  for (const c of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { return execSync(`command -v ${c}`, { encoding: 'utf8' }).trim(); } catch { /* hurrengoa */ }
  }
  throw new Error('Ez da Chrome aurkitu. Adierazi bidea CHROME aldagaiarekin.');
}

// ---------- Zerbitzaria eta Chrome ----------
const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(req.url.startsWith('/aurkezpena.html') ? slidesHtml : html); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'burtsa-proba-'));
const chrome = spawn(findChrome(), ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });

let port = null;
for (let k = 0; k < 100 && !port; k++) {
  await sleep(100);
  try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* oraindik ez */ }
}
if (!port) throw new Error('Chrome ez da abiatu');
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

let seq = 0;
const waiting = new Map();
const pageErrors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waiting.has(m.id)) { const { res, rej } = waiting.get(m.id); waiting.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') pageErrors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
};
const cdp = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
await cdp('Runtime.enable');
await cdp('Page.enable');
// Denbora aurreratzeko (kronometroa): localStorage-ko __proba_dt milisegundoak gehitzen zaizkio Date.now()-i.
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const off = +localStorage.getItem('__proba_dt') || 0; if (off) { const n = Date.now; Date.now = () => n() + off; } })();` });

/** Orrian funtzio bat exekutatu (async izan daiteke) eta emaitza itzuli. */
async function run(fn, ...args) {
  const r = await cdp('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function load(hash = '', page = '') {
  await cdp('Page.navigate', { url: BASE + page + (hash ? '#' + hash : '') });
  await sleep(150);
  await run(async () => { for (let k = 0; k < 100 && !document.querySelector('main'); k++) await new Promise((r) => setTimeout(r, 50)); });
}

// Orrian erabiltzen diren laguntzaileak (funtzio bakoitzaren barruan berriz definitzen dira, orrian exekutatzen baitira).
const HELPERS = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, what, ms = 5000) => { for (let k = 0; k < ms / 50; k++) { const v = fn(); if (v) return v; await sleep(50); } throw new Error('Ez da iritsi: ' + what); };
  const click = async (sel, what) => { const el = await until(() => document.querySelector(sel), what || sel); el.click(); await sleep(60); return el; };
  const bad = (txt) => (txt.match(/NaN|undefined|Infinity|\\{[a-zA-Z]+\\}/) || [null])[0];
  const setOrder = async (a, side, pct) => {
    await click('input[name="side-' + a + '"][value="' + side + '"]');
    const rg = document.querySelector('input[type="range"][data-asset="' + a + '"]');
    if (rg && pct != null) { rg.value = pct; rg.dispatchEvent(new Event('input', { bubbles: true })); await sleep(60); }
  };
  const startGame = async (sid, alias, countdown) => {
    await click('[data-act="pick"][data-id="' + sid + '"]', 'garaia ' + sid);
    const f = await until(() => document.getElementById('start-form'), 'hasierako formularioa');
    f.alias.value = alias;
    for (const [id, on] of [['o-scene', false], ['o-guided', false], ['o-reason', true], ['o-countdown', countdown]]) document.getElementById(id).checked = on;
    f.requestSubmit(); await sleep(150);
    document.querySelector('[data-act="overwrite-yes"]')?.click(); await sleep(150);
    await click('[data-act="begin"]', 'hasi botoia');
  };
  // Arrazoiaren autoegiaztapena (datua + arriskua): lehenetsiz bi laukiak markatzen dira, abisurik gabe berresteko.
  const tickAll = () => { for (const c of document.querySelectorAll('#rcheck input:not(:checked)')) c.click(); };
  const reason = (txt, tick = true) => { const r = document.getElementById('f-reason'); r.value = txt; r.dispatchEvent(new Event('input', { bubbles: true })); if (tick) tickAll(); };
`;
const inPage = (body) => `async (arg) => { ${HELPERS}\n${body}\n}`;

const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '  ✔' : '  ✖'} ${msg}`); };

// ---------- 0. Irisgarritasuna: pantaila guztiak ikuskatu ----------
const AUDIT = readFileSync(join(ROOT, 'tools/irisgarritasuna.js'), 'utf8');
const VERBOSE = process.argv.includes('--xehe');
const a11y = new Map();
async function audit(label) {
  await tabWalk(label);
  const issues = await run(`async () => { ${AUDIT.replace(/^\/\/.*$/gm, '')}; await new Promise((r) => setTimeout(r, 50)); return (${AUDIT.replace(/^\/\/.*$/gm, '').trim()})(); }`);
  for (const x of issues) {
    const k = `${x.rule} · ${x.el}`;
    if (!a11y.has(k)) a11y.set(k, { ...x, where: [] });
    a11y.get(k).where.push(label);
  }
}
const step = (body, arg) => run(inPage(body), arg);
/** Tab teklarekin orrian zehar ibili: foku bakoitza ikusgai dagoen, eta tranparik ez dagoen. */
async function tabWalk(label, max = 120) {
  await run(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  const seen = [];
  for (let k = 0; k < max; k++) {
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const f = await run(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const d = `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''} «${(el.innerText || el.value || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 30)}»`;
      const ring = (s) => (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
      const hosts = [el, el.closest('.seg-o, label, .slider')].filter(Boolean);
      const r = el.getBoundingClientRect();
      const onScreen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      // Fokuak ez du ezkutatuta geratu behar goiburu finkoaren azpian (WCAG 2.4.11).
      const vy = (Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2, vx = (Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2;
      const top = document.elementFromPoint(Math.min(innerWidth - 1, vx), Math.min(innerHeight - 1, vy));
      const covered = onScreen && top && !el.contains(top) && !top.contains(el) && !(el.labels && [...el.labels].some((l) => l.contains(top)));
      return { d, ring: hosts.some((h) => ring(getComputedStyle(h))), onScreen, covered, key: el.id || d };
    });
    if (!f) continue;
    if (seen.length && f.key === seen[0]) break;
    seen.push(f.key);
    const issue = (rule) => { const k = `${rule} · ${f.d}`; if (!a11y.has(k)) a11y.set(k, { rule, el: f.d, detail: '', where: [] }); a11y.get(k).where.push(label); };
    if (!f.ring) issue('fokua-ikusezina');
    if (!f.onScreen) issue('fokua-pantailatik-kanpo');
    else if (f.covered) issue('fokua-estalita');
  }
  return seen.length;
}
async function auditWalk(mobile) {
  const tag = mobile ? ' (mugikorra)' : '';
  await cdp('Emulation.setDeviceMetricsOverride', mobile ? { width: 375, height: 812, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await load();
  await run(() => { localStorage.clear(); });
  await load();
  await audit('hasiera' + tag);
  await step(`await click('[data-act="pick"][data-id="2010"]'); document.querySelector('details.adv')?.setAttribute('open', '');`);
  await audit('hasierako formularioa' + tag);
  await step(`const f = document.getElementById('start-form'); f.alias.value = 'Irisgarri'; for (const [id, on] of [['o-scene', true], ['o-guided', true], ['o-countdown', true]]) document.getElementById(id).checked = on; f.requestSubmit(); await sleep(200);`);
  await audit('eszena' + tag);
  await step(`(await until(() => document.querySelector('[data-act="scene-ans"]'), 'eszenako aukera')).click(); await sleep(100);`);
  await audit('eszena, erantzunda' + tag);
  await step(`for (let k = 0; k < 6; k++) { const o = document.querySelector('[data-act="scene-ans"]:not([disabled])'); if (o) { o.click(); await sleep(80); } const nx = document.querySelector('[data-act="scene-next"]'); if (!nx) break; nx.click(); await sleep(150); }`);
  await audit('sarrera' + tag);
  await step(`(await until(() => document.querySelector('[data-act="begin"]'), 'hasi botoia')).click(); await sleep(200);`);
  await step(`await until(() => document.getElementById('submit-btn'), 'lehen txanda'); await setOrder('indizea', 'buy', 50);`);
  await audit('txanda (gidatua)' + tag);
  // Gidatutako txandako iragarpenak eta azalpena bete, eta jarraitu txanda berezi batera arte.
  await step(`
    for (const g of document.querySelectorAll('[role="radiogroup"][aria-labelledby^="pred-l"]')) g.querySelector('input')?.click();
    for (const ta of document.querySelectorAll('textarea')) { ta.value = 'Proba arrazoia, datu batekin.'; ta.dispatchEvent(new Event('input', { bubbles: true })); }
    tickAll(); document.getElementById('submit-btn').click(); await sleep(150);
    await until(() => document.querySelector('[data-act="next"]'), 'ebazpena');`).catch((e) => console.log('   (urratsa: ' + e.message + ')'));
  await audit('ebazpena' + tag);
  await step(`
    for (let k = 0; k < 30; k++) {
      for (const ta of document.querySelectorAll('textarea')) if (!ta.value) { ta.value = 'Zorroa jaitsi da, eta prezioak igo dira.'; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      document.querySelector('[data-act="next"]')?.click(); await sleep(150);
      if (document.querySelector('[data-act="export-json"]')) return;
      await until(() => document.getElementById('submit-btn'), 'txanda');
      for (const ta of document.querySelectorAll('textarea')) if (!ta.value) { ta.value = 'Mantendu, datuak ikusita.'; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      if (document.getElementById('count')) return;
      tickAll(); document.getElementById('submit-btn').click(); await sleep(120);
      await until(() => document.querySelector('[data-act="next"]'), 'ebazpena');
    }`);
  await audit('txanda berezia (kronometroa)' + tag);
  await step(`
    for (let k = 0; k < 30; k++) {
      if (document.querySelector('[data-act="export-json"]')) break;
      const sb = document.getElementById('submit-btn');
      if (sb) { for (const ta of document.querySelectorAll('textarea')) if (!ta.value) { ta.value = 'Mantendu.'; ta.dispatchEvent(new Event('input', { bubbles: true })); } tickAll(); sb.click(); await sleep(120); }
      for (const ta of document.querySelectorAll('textarea')) if (!ta.value) { ta.value = 'Mantendu.'; ta.dispatchEvent(new Event('input', { bubbles: true })); }
      (await until(() => document.querySelector('[data-act="next"]'), 'ebazpena')).click(); await sleep(150);
    }
    await until(() => document.querySelector('[data-act="export-json"]'), 'txostena');
    for (const d of document.querySelectorAll('main details')) d.open = true;`);
  await audit('txostena' + tag);
  await step(`document.querySelector('[data-act="export-json"]').click(); await until(() => document.getElementById('export-text'), 'esportazioa'); document.querySelector('#export-box details')?.setAttribute('open', '');`);
  await audit('txostena + esportazioa' + tag);
  await load('irakaslea');
  await step(`(await until(() => document.querySelector('[data-act="add-examples"]'), 'adibideak')).click(); await sleep(400); for (const d of document.querySelectorAll('main details')) d.open = true;`);
  await audit('irakaslearen panela' + tag);
  for (const h of ['gida', 'saioa-2010', 'hiztegia', 'laguntza', 'nola-egin-dugu']) {
    await load(h);
    await step(`await sleep(200); for (const d of document.querySelectorAll('main details')) d.open = true;`);
    await audit(h + tag);
  }
}
if (!process.argv.includes('--azkar')) {
  console.log('\nIrisgarritasuna');
  await auditWalk(false);
  await auditWalk(true);
  await cdp('Emulation.clearDeviceMetricsOverride');
  const list = [...a11y.values()];
  const byRule = {};
  for (const x of list) byRule[x.rule] = (byRule[x.rule] || 0) + 1;
  check(list.length === 0, `irisgarritasun-arazoak: ${list.length}${list.length ? ' → ' + Object.entries(byRule).map(([r, n]) => `${r} ${n}`).join(', ') : ''}`);
  for (const x of list.slice(0, VERBOSE ? 500 : 15)) console.log(`     · ${x.rule}: ${x.el}${x.detail ? ` [${x.detail}]` : ''} — ${[...new Set(x.where)].slice(0, 3).join(', ')}`);
  if (!VERBOSE && list.length > 15) console.log(`     … eta beste ${list.length - 15} (ikusi guztiak: --xehe)`);
}

// ---------- Teklatua: partida bat sagurik gabe ----------
const KEYS = { Tab: 9, Enter: 13, ' ': 32, ArrowRight: 39, ArrowLeft: 37, ArrowUp: 38, ArrowDown: 40, End: 35 };
async function press(key, n = 1) {
  for (let k = 0; k < n; k++) {
    for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: KEYS[key], ...(key === ' ' && type === 'keyDown' ? { text: ' ' } : {}), ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
    await sleep(30);
  }
}
const activeMatches = (sel) => run((q) => !!document.activeElement?.matches(q), sel);
async function tabTo(sel, what, max = 150) {
  for (let k = 0; k < max; k++) { if (await activeMatches(sel)) return; await press('Tab'); }
  throw new Error(`teklatuz ezin iritsi: ${what}`);
}
async function keyboardGame(sid) {
  await load(); await run(() => { localStorage.clear(); }); await load();
  await tabTo(`[data-act="pick"][data-id="${sid}"]`, 'garaia aukeratu'); await press('Enter'); await sleep(200);
  await tabTo('#f-alias', 'ezizena'); await cdp('Input.insertText', { text: 'Teklatua' });
  // Aukera aurreratuak: eszena eta txanda gidatua kendu (laster amaitzeko).
  await tabTo('details.adv summary', 'aukera aurreratuak'); await press('Enter'); await sleep(100);
  for (const id of ['o-scene', 'o-guided']) { await tabTo('#' + id, id); if (await run((i) => document.getElementById(i).checked, id)) await press(' '); }
  await tabTo('#start-form button[type="submit"]', 'hasi'); await press('Enter'); await sleep(250);
  await tabTo('[data-act="begin"]', 'lehen txanda'); await press('Enter'); await sleep(250);
  let turns = 0, startPct = null, nudged = false;
  for (; turns < 30; turns++) {
    if (turns === 0) {
      // Indizea erosi: alde-hautatzailea geziekin, ehunekoa geziekin.
      await tabTo('input[name="side-indizea"]', 'indizearen aukera');
      await press('ArrowRight'); await sleep(80);
      if (!(await run(() => document.querySelector('input[name="side-indizea"]:checked')?.value === 'buy'))) throw new Error('geziekin ez da «Erosi» hautatu');
      await tabTo('input[type="range"][data-asset="indizea"]', 'ehunekoa');
      startPct = +(await run(() => document.querySelector('input[type="range"][data-asset="indizea"]').value));
      await press('ArrowRight', 6); await sleep(80);
    }
    await tabTo('#f-reason', 'arrazoia'); await cdp('Input.insertText', { text: turns === 0 ? 'Indizea erosi, arriskua banatzeko.' : 'Mantendu.' });
    // Autoegiaztapena teklatuz (zuriunearekin). 2. txandan ez: abisua agertu behar da, eta berriro sakatzean berretsi.
    if (turns !== 1) for (const k of ['data', 'risk']) { await tabTo(`#rcheck input[data-k="${k}"]`, 'laukia ' + k); await press(' '); }
    await tabTo('#submit-btn', 'berretsi'); await press('Enter'); await sleep(200);
    if (turns === 1) {
      const n = await run(() => ({ k: document.getElementById('turn-err')?.dataset.k, focus: !!document.activeElement?.closest('#rcheck') }));
      if (n.k !== 'check' || !n.focus) throw new Error('autoegiaztapenaren abisua ez da agertu (edo fokua ez da laukira joan)');
      nudged = true;
      if (SHOTS) { await run(() => document.getElementById('f-reason').scrollIntoView({ block: 'start' })); const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(SHOTS, 'autoegiaztapena.png'), Buffer.from(data, 'base64')); }
      await tabTo('#submit-btn', 'berretsi berriro'); await press('Enter'); await sleep(200);
    }
    const err = await run(() => document.getElementById('turn-err')?.textContent || '');
    if (err) throw new Error(`${turns}. txandan: ${err}`);
    await tabTo('[data-act="next"]', 'hurrengoa'); await press('Enter'); await sleep(250);
    if (await run(() => !!document.querySelector('[data-act="export-json"]'))) break;
  }
  const s = await run(() => JSON.parse(localStorage.getItem('burtsa-sim/partida')).state);
  return { turns: turns + 1, finished: s.finished, want: `indizea:buy:${startPct + 30}`, firstOrder: s.decisions[0].orders.map((o) => `${o.asset}:${o.side}:${o.pct}`).join(','), nudged, checks: s.decisions.slice(0, 3).map((d) => `${+!!d.check?.data}${+!!d.check?.risk}`).join(' ') };
}
{
  console.log('\nTeklatua');
  const sc = scenarios[scenarios.length - 1];
  const r = await keyboardGame(sc.id).catch((e) => ({ error: e.message }));
  if (r.error) check(false, `teklatua: ${r.error}`);
  else {
    check(r.finished && r.turns === sc.turns.length - 1, `${sc.label}: ${r.turns} txanda teklatuz bakarrik, txostenera arte`);
    check(r.firstOrder === r.want, `lehen agindua geziekin (Erosi, +6 urrats): ${r.firstOrder}`);
    check(r.nudged && r.checks === '11 00 11', `autoegiaztapena teklatuz: abisua behin, gero berretsi (${r.checks})`);
  }
}

// ---------- 1. Partida osoak ----------
const exports = {};
for (const sc of scenarios) {
  console.log(`\n${sc.label}`);
  await load();
  await run(() => { localStorage.clear(); });
  await load();
  const r = await run(inPage(`
    await startGame(arg.sid, 'Proba' + arg.sid, false);
    let turns = 0;
    for (; turns < 30; turns++) {
      await until(() => document.getElementById('submit-btn'), 'txanda ' + turns);
      const head = document.querySelector('header')?.innerText || '';
      if (bad(head)) throw new Error(turns + '. txandako goiburuan: ' + bad(head));
      if (turns === 0) await setOrder('indizea', 'buy', 50);
      reason(turns === 0 ? 'Indizea erosi, dirua banatzeko.' : 'Mantendu.', turns !== 1);
      document.getElementById('submit-btn').click(); await sleep(100);
      if (turns === 1) {
        // Laukirik gabe: lehen sakaketak abisua erakusten du eta txanda ez da ixten; bigarrenak berresten du.
        const e = document.getElementById('turn-err');
        if (e?.dataset.k !== 'check' || document.querySelector('[data-act="next"]')) throw new Error('autoegiaztapenaren abisua ez da agertu');
        document.getElementById('submit-btn').click(); await sleep(100);
      }
      const err = document.getElementById('turn-err')?.textContent;
      if (err) throw new Error(turns + '. txandan errorea: ' + err);
      const next = await until(() => document.querySelector('[data-act="next"]'), 'ebazpena ' + turns);
      const tx = document.querySelector('main').innerText;
      if (bad(tx)) throw new Error(turns + '. ebazpenean: ' + bad(tx));
      next.click(); await sleep(150);
      if (document.querySelector('[data-act="export-json"]')) break;
    }
    await until(() => document.querySelector('[data-act="export-json"]'), 'txostena');
    const rep = document.querySelector('main').innerText;
    document.querySelector('[data-act="export-json"]').click();
    const text = await until(() => document.getElementById('export-text')?.value, 'esportazioa');
    return { turns: turns + 1, bad: bad(rep), len: rep.length, text };
  `), { sid: sc.id }).catch((e) => ({ error: e.message }));
  if (r.error) { check(false, `partida: ${r.error}`); continue; }
  check(r.turns === sc.turns.length - 1, `${r.turns} txanda jokatuta, txostenera iritsita`);
  check(!r.bad && r.len > 2000, `txostena osorik, akatsik gabe${r.bad ? ` (${r.bad})` : ''}`);
  let o = null; try { o = JSON.parse(r.text); } catch { /* */ }
  check(o && o.format === 'burtsa-sim/1' && o.state.finished && o.state.gameId && !isNaN(Date.parse(o.exportedAt)), 'esportazioa: formatua, identifikatzailea eta data');
  check(o && o.state.decisions[0].check?.data === true && o.state.decisions[1].check?.data === false && o.state.decisions[1].check?.risk === false, 'autoegiaztapena: abisua behin, eta esportazioan gordeta');
  if (o) exports[sc.id] = o;
}

// ---------- 2. Irakaslearen panela ----------
console.log('\nIrakaslearen panela');
{
  const sid = Object.keys(exports)[0];
  await run(() => { localStorage.clear(); });
  await load('irakaslea');
  const r = await run(inPage(`
    const sel = await until(() => document.querySelector('[data-field="tscen"]'), 'eszenatoki-hautatzailea');
    sel.value = arg.sid; sel.dispatchEvent(new Event('change', { bubbles: true })); await sleep(300);
    const imp = async (name, o) => {
      const inp = document.getElementById('t-files'); const dt = new DataTransfer();
      dt.items.add(new File([JSON.stringify(o)], name, { type: 'application/json' }));
      inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(500);
      return JSON.parse(localStorage.getItem('burtsa-sim/irakaslea') || '[]').length;
    };
    const a = await imp('a.json', arg.o);
    const b = await imp('b.json', arg.o);
    const tx = document.querySelector('main').innerText;
    const ths = [...document.querySelectorAll('table.res thead th')].map((x) => x.textContent);
    const ci = ths.indexOf('Datua + arriskua');
    const cell = ci >= 0 ? document.querySelector('table.res tbody tr').children[ci].textContent : null;
    return { a, b, dupMsg: /lehendik zeuden/.test(tx), bad: bad(tx), row: !!document.querySelector('table.res tbody tr'), cell, n: arg.o.state.decisions.filter((d) => d.reason).length };
  `), { sid, o: exports[sid] }).catch((e) => ({ error: e.message }));
  if (r.error) check(false, `panela: ${r.error}`);
  else {
    check(r.a === 1 && r.b === 1, `fitxategi bera bi aldiz → errenkada ${r.b}`);
    check(r.dupMsg && r.row && !r.bad, 'mezua eta taula akatsik gabe');
    check(r.cell === `${r.n - 1}/${r.n}`, `«Datua + arriskua» zutabea: ${r.cell} (espero: ${r.n - 1}/${r.n})`);
  }
}

// ---------- 3. Kronometroa ----------
console.log('\nKronometroa');
{
  const sc = scenarios[scenarios.length - 1];
  await run(() => { localStorage.clear(); });
  await load();
  const r1 = await run(inPage(`
    await startGame(arg.sid, 'Kronometroa', true);
    // Kronometroa txanda berezietan bakarrik dago: lehenengora arte mantendu.
    let turn = 0;
    for (; turn < 30; turn++) {
      await until(() => document.getElementById('submit-btn'), 'txanda ' + turn);
      if (document.getElementById('count')) break;
      reason('Mantendu.'); document.getElementById('submit-btn').click();
      (await until(() => document.querySelector('[data-act="next"]'), 'ebazpena ' + turn)).click(); await sleep(150);
    }
    await until(() => document.getElementById('count'), 'kronometroa');
    const assets = [...document.querySelectorAll('input[type="range"][data-asset]')].map((x) => x.dataset.asset);
    await setOrder(assets[0], 'buy', 60); await setOrder(assets[1], 'buy', 60);
    reason('Gehiegi erosi.');
    return { turn, left: +document.getElementById('count').textContent };
  `), { sid: sc.id }).catch((e) => ({ error: e.message }));
  if (r1.error) check(false, `kronometroa: ${r1.error}`);
  else {
    check(r1.left > 50 && r1.left <= 60, `kronometroa martxan (${r1.left} s)`);
    // Denbora 70 s aurreratu eta orria berriz kargatu: zirriborroa eta epemuga gordeta egon behar dute.
    await run(() => { localStorage.setItem('__proba_dt', '70000'); });
    await load();
    const r2 = await run(inPage(`
      await click('[data-act="resume"]', 'jarraitu botoia');
      await until(() => document.querySelector('[data-act="next"]'), 'txanda itxita');
      const s = JSON.parse(localStorage.getItem('burtsa-sim/partida')).state;
      const d = s.decisions[s.decisions.length - 1];
      return { turn: s.turn, orders: d.orders.length, reason: d.reason };
    `)).catch((e) => ({ error: e.message }));
    await run(() => { localStorage.removeItem('__proba_dt'); localStorage.removeItem('burtsa-sim/partida'); });
    if (r2.error) check(false, `kronometroa: ${r2.error}`);
    else {
      check(r2.turn === r1.turn + 1 && r2.orders === 0, `${r1.turn + 1}. txandan denbora amaituta: txanda itxita, ${r2.orders} eragiketa`);
      check(/Gehiegi erosi/.test(r2.reason) && r2.reason.length > 'Gehiegi erosi.'.length, 'arrazoia gordeta, oharrarekin');
    }
  }
}

// ---------- 4. Ikasleentzako aurkezpena ----------
console.log('\nAurkezpena');
{
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await load();
  check(await run(() => !!document.querySelector('.foot a[href="aurkezpena.html"]')), 'hasierako orrian aurkezpenerako esteka');
  await load('', 'aurkezpena.html');
  const state = () => run(() => ({ n: document.querySelectorAll('.slide').length, vis: [...document.querySelectorAll('.slide')].filter((x) => !x.hidden).length, count: document.getElementById('count').textContent, hash: location.hash, nextOff: document.getElementById('next').disabled, prevOff: document.getElementById('prev').disabled, note: document.getElementById('note').hidden ? null : document.getElementById('note-t').textContent }));
  let st = await state();
  check(st.n === 10 && st.vis === 1 && st.count === '1 / 10' && st.prevOff, `10 diapositiba, bat ikusgai (${st.count})`);
  await press('ArrowRight', 3);
  st = await state();
  check(st.count === '4 / 10' && st.hash === '#4', `geziekin aurrera: ${st.count} ${st.hash}`);
  await press('End');
  st = await state();
  check(st.count === '10 / 10' && st.nextOff, `End: azkena (${st.count}), «Hurrengoa» desgaituta`);
  for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key: 'n', code: 'KeyN', windowsVirtualKeyCode: 78, ...(type === 'keyDown' ? { text: 'n' } : {}) });
  st = await state();
  check(!!st.note && st.note.length > 20, 'N: irakaslearen oharra ikusgai');
  await load('7', 'aurkezpena.html');
  st = await state();
  check(st.count === '7 / 10', `#7 helbidea zuzenean: ${st.count}`);
  // Edukia diapositiba barruan: ordenagailuan (16:9 eta 4:3) eta mugikorrean (zutik, horizontalki gainezkatu gabe).
  for (const [w, h, mobile] of [[1280, 720, false], [1024, 768, false], [375, 812, true]]) {
    await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile });
    await load('', 'aurkezpena.html');
    const bad = [];
    for (let k = 1; k <= 10; k++) {
      if (k > 1) await press('ArrowRight');
      const r = await run(async () => {
        await new Promise((res) => setTimeout(res, 50));
        for (const a of document.getAnimations()) a.finish();
        const sl = [...document.querySelectorAll('.slide')].find((x) => !x.hidden);
        const b = sl.getBoundingClientRect();
        const out = [...sl.querySelectorAll('h2, h3, p, .card, .row')].filter((e) => { const r = e.getBoundingClientRect(); return r.bottom > b.bottom + 1 || r.right > b.right + 1 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className || e.tagName);
        for (const c of document.querySelectorAll('.ctl a, .ctl button')) { const r = c.getBoundingClientRect(); if (r.width && (r.left < 0 || r.right > innerWidth || c.scrollWidth > c.clientWidth + 1)) out.push('kontrola: ' + c.textContent.trim()); }
        return { out, hscroll: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      if (r.out.length || r.hscroll) bad.push(`${k}: ${r.hscroll ? 'horizontal-scroll ' : ''}${r.out.slice(0, 3).join(', ')}`);
      if (SHOTS) { const { data } = await cdp('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(SHOTS, `aurk-${w}-${k}.png`), Buffer.from(data, 'base64')); }
    }
    check(bad.length === 0, `${w}×${h}: edukia diapositiben barruan${bad.length ? ' → ' + bad.join(' | ') : ''}`);
    if (!process.argv.includes('--azkar')) { a11y.clear(); await load('', 'aurkezpena.html'); await audit(`aurkezpena ${w}`); await press('ArrowRight', 4); await audit(`aurkezpena ${w} (5)`); }
    if (!process.argv.includes('--azkar')) check(a11y.size === 0, `${w}×${h}: irisgarritasun-arazoak ${a11y.size}${a11y.size ? ' → ' + [...a11y.values()].slice(0, 3).map((x) => `${x.rule}: ${x.el} ${x.detail || ''}`).join(' | ') : ''}`);
  }
  await cdp('Emulation.clearDeviceMetricsOverride');
}

check(pageErrors.length === 0, `orriko erroreak: ${pageErrors.length}${pageErrors.length ? ' → ' + pageErrors.slice(0, 3).join(' | ') : ''}`);

ws.close();
chrome.kill();
server.close();
await sleep(200);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* */ }
console.log(fails.length ? `\n✖ ${fails.length} akats` : '\n✔ Dena ondo');
process.exit(fails.length ? 1 : 0);
