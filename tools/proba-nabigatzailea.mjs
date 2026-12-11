// Nabigatzaileko proba: dist/index.html Chrome-n (leihorik gabe) irekitzen du eta benetako erabiltzaile batek bezala jokatzen du.
//  1. Garai bakoitzean partida oso bat: lehen txandan indizea erosi, gero mantendu, txostena ireki eta esportatu.
//  2. Irakaslearen panela: esportatutako fitxategia bi aldiz inportatu → errenkada bakarra.
//  3. Kronometroa (txanda berezietan): aginduak gehiegizkoak direnean denbora amaitzen bada, txanda eragiketarik gabe ixten da,
//     baita orria berriz kargatu ondoren ere.
// Mendekotasunik gabe: Chrome-ren DevTools protokoloa Node-ren WebSocket-arekin.
// Exekutatu: node tools/build.mjs && node tools/proba-nabigatzailea.mjs  (minutu erdi inguru)   (CHROME=/bidea/chrome aukeran)
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(join(ROOT, 'dist/index.html'));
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
const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); });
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
async function load(hash = '') {
  await cdp('Page.navigate', { url: BASE + (hash ? '#' + hash : '') });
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
  const reason = (txt) => { const r = document.getElementById('f-reason'); r.value = txt; r.dispatchEvent(new Event('input', { bubbles: true })); };
`;
const inPage = (body) => `async (arg) => { ${HELPERS}\n${body}\n}`;

const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '  ✔' : '  ✖'} ${msg}`); };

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
      reason(turns === 0 ? 'Indizea erosi, dirua banatzeko.' : 'Mantendu.');
      document.getElementById('submit-btn').click(); await sleep(100);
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
    return { a, b, dupMsg: /lehendik zeuden/.test(tx), bad: bad(tx), row: !!document.querySelector('table.res tbody tr') };
  `), { sid, o: exports[sid] }).catch((e) => ({ error: e.message }));
  if (r.error) check(false, `panela: ${r.error}`);
  else {
    check(r.a === 1 && r.b === 1, `fitxategi bera bi aldiz → errenkada ${r.b}`);
    check(r.dupMsg && r.row && !r.bad, 'mezua eta taula akatsik gabe');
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

check(pageErrors.length === 0, `orriko erroreak: ${pageErrors.length}${pageErrors.length ? ' → ' + pageErrors.slice(0, 3).join(' | ') : ''}`);

ws.close();
chrome.kill();
server.close();
await sleep(200);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* */ }
console.log(fails.length ? `\n✖ ${fails.length} akats` : '\n✔ Dena ondo');
process.exit(fails.length ? 1 : 0);
