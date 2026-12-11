/* Burtsa-simulagailua: interfazea. Testu ikusgai guztiak eu.json-etik edo eduki-fitxategietatik datoz. */
{
  const D = window.BURTSA_DATA;
  const E = window.Engine;
  const T = D.eu;
  const CAT = D.catalog;
  const SAVE_KEY = 'burtsa-sim/partida';
  const CLASS_KEY = 'burtsa-sim/irakaslea';

  const t = (k, vars) => {
    let s = T[k];
    if (s == null) { console.warn('eu.json: falta da', k); s = k; }
    if (vars) for (const [a, b] of Object.entries(vars)) s = s.split(`{${a}}`).join(b);
    return s;
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = document.getElementById('app');
  const months = T['months'].split(',');
  const fdate = (d, mode) => E.formatDate(d, mode || 'day', months);
  const yr = (y) => `${y}${E.yearSuffix(y)}`;
  const pct = (r, d) => E.formatPct(r, d == null ? 1 : d, true);
  const pctU = (r, d) => E.formatPct(r, d == null ? 0 : d, false);
  const assetName = (a) => CAT.assets[a]?.name || a;
  const assetColor = (a) => CAT.assets[a]?.color || '#888';
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* nabigatzaileak ez du uzten */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* */ } }
  };

  // ---------- Egoera ----------
  let G = null; // { sc, data, state, view, pending, unlocked, lockError, timer }
  const dataCache = {};
  function scenario(id) { return CAT.scenarios.find((s) => s.id === id); }
  function dataFor(sc) {
    if (!dataCache[sc.id]) dataCache[sc.id] = E.buildData(sc, D.series, D.macro, D.known);
    return dataCache[sc.id];
  }
  // Zenbatekoak unitate osotan daude: pezetak (PTA eszenatokiak) edo euro-zentimoak (EUR eszenatokiak).
  function money(v, date, sc) {
    sc = sc || G.sc;
    if (sc.currency === 'EUR') return `${E.formatNumber(v / 100, 2)} €`;
    if (E.isEuro(sc, date)) return `${E.formatNumber(E.ptaToEur(v), 2)} €`;
    return `${E.formatNumber(v)} pta`;
  }
  const realMoney = (v, sc) => (sc.currency === 'EUR' ? `${E.formatNumber(v / 100, 2)} €` : `${E.formatNumber(v)} pta`);
  /** Zeinudun zenbatekoa: +1.000 pta / −1.000 pta (zero: 0 pta). */
  const smoney = (v, date) => (v > 0 ? '+' : '') + money(v, date);
  const realUnit = (sc) => t('real.unit', { year: yr(+sc.turns[0].date.slice(0, 4)) });
  /** Gordetako partida datu zaharrekin hasi zen (datuak eguneratu dira geroztik). */
  function isStale(saved, sc) { return saved.dv !== E.dataFingerprint(dataFor(sc)); }
  function save() {
    if (!G) return;
    // pending: txanda honetako zirriborroa (aukerakoa; bertsio zaharrek ez dute behar).
    const draft = G.view === 'txanda' && (Object.keys(G.pending.orders).length || G.pending.reason || G.pending.pred) ? { turn: G.state.turn, orders: G.pending.orders, reason: G.pending.reason, pred: G.pending.pred || null } : null;
    // Kontaketaren muga partidarekin gordetzen da: orria berriz kargatzeak ez du denbora berrabiarazten.
    const deadline = G.deadline && G.deadlineTurn === G.state.turn ? { turn: G.deadlineTurn, at: G.deadline } : null;
    store.set(SAVE_KEY, { state: G.state, view: G.view, unlocked: G.unlocked, dv: E.dataFingerprint(G.data), pending: draft, deadline });
  }
  // Partidaren identifikatzaile iraunkorra: esportazio guztietan berdina, irakaslearen panelak bikoiztuak bereizteko.
  function newGameId() {
    try { if (crypto?.randomUUID) return crypto.randomUUID(); } catch { /* */ }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  }
  function startGame(sc, opts) {
    const data = dataFor(sc);
    const state = E.newGame(sc, data, opts);
    state.gameId = newGameId();
    G = { sc, data, state, view: opts.scene === false ? 'sarrera' : 'eszena', pending: { orders: {}, reason: '' }, unlocked: 0 };
    atHome = false;
    save();
  }
  function resumeGame() {
    const s = store.get(SAVE_KEY);
    if (!s?.state) return false;
    const sc = scenario(s.state.scenarioId);
    if (!sc?.available || isStale(s, sc)) return false;
    const draft = s.pending && s.pending.turn === s.state.turn ? { orders: s.pending.orders || {}, reason: s.pending.reason || '', pred: s.pending.pred || undefined } : null;
    G = { sc, data: dataFor(sc), state: s.state, view: s.view && s.view !== 'hasiera' ? s.view : 'txanda', pending: draft || { orders: {}, reason: '' }, unlocked: s.unlocked || 0 };
    if (s.deadline && s.deadline.turn === s.state.turn && Number.isFinite(s.deadline.at)) { G.deadline = s.deadline.at; G.deadlineTurn = s.deadline.turn; }
    // Identifikatzailerik gabeko partida zaharrak: orain esleitu, hurrengo esportazioetan berdina izan dadin.
    if (!G.state.gameId) { G.state.gameId = newGameId(); save(); }
    if (G.view === 'blokeoa' || G.view === 'txanda') G.view = needsLock() ? 'blokeoa' : 'txanda';
    atHome = false;
    return true;
  }
  const needsLock = () => G.state.mode === 'sinkronizatua' && G.state.turn > 0 && G.unlocked < G.state.turn;

  // ---------- Grafikoak ----------
  let observers = [];
  function mountCharts() {
    observers.forEach((o) => o.disconnect());
    observers = [];
    for (const el of app.querySelectorAll('[data-chart]')) {
      const fn = CHARTS[el.dataset.chart];
      if (!fn) continue;
      const svg = el.querySelector('svg');
      const draw = () => { const W = svg.clientWidth, H = svg.clientHeight; if (W > 0 && H > 0) svg.innerHTML = fn(W, H); };
      const ro = new ResizeObserver(draw);
      ro.observe(svg);
      observers.push(ro);
    }
  }
  const CHARTS = {};

  function niceTicks(min, max, count) {
    const span = max - min || 1;
    const step0 = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) || 10 * mag;
    const ticks = [];
    for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) ticks.push(+v.toFixed(6));
    return ticks;
  }

  /** Lerro-grafikoa, denbora-eskala errealean. series: [{name,color,values,width,dash}] */
  function lineChart(dates, series, opts) {
    return (W, H) => {
      const narrow = W < 520;
      const m = { l: 44, r: narrow ? 12 : 150, t: 14, b: 28 };
      const xs = dates.map((d) => Date.parse(d));
      const x0 = xs[0], x1 = xs[xs.length - 1];
      const all = series.flatMap((s) => s.values.filter((v) => v != null));
      let lo = Math.min(...all, opts?.base ?? Infinity), hi = Math.max(...all, opts?.base ?? -Infinity);
      const pad = (hi - lo) * 0.08 || 5; lo -= pad; hi += pad;
      const ticks = niceTicks(lo, hi, H < 300 ? 4 : 6);
      lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
      const X = (v) => m.l + (v - x0) / (x1 - x0 || 1) * (W - m.l - m.r);
      const Y = (v) => m.t + (hi - v) / (hi - lo) * (H - m.t - m.b);
      let s = '';
      for (const tk of ticks) s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(tk)}" y2="${Y(tk)}"/><text class="tick" x="${m.l - 6}" y="${Y(tk) + 4}" text-anchor="end">${E.formatNumber(tk)}</text>`;
      if (opts?.base != null) s += `<line class="base" x1="${m.l}" x2="${W - m.r}" y1="${Y(opts.base)}" y2="${Y(opts.base)}"/>`;
      const years = [...new Set(dates.map((d) => +d.slice(0, 4)))];
      years.forEach((y, k) => {
        if (narrow && k % 2) return;
        const tx = Date.UTC(y, 0, 1);
        if (tx < x0 - 7 * 864e5 || tx > x1) return;
        const xv = Math.max(m.l, X(tx));
        s += `<text class="tick" x="${xv}" y="${H - 8}" text-anchor="middle">${narrow ? "'" + String(y).slice(2) : y}</text>`;
      });
      dates.forEach((d, i) => { if (opts?.extra?.[i]) s += `<line class="extra" x1="${X(xs[i])}" x2="${X(xs[i])}" y1="${m.t}" y2="${H - m.b}"/>`; });
      const ends = [];
      for (const se of series) {
        const pts = se.values.map((v, i) => (v == null ? null : [X(xs[i]), Y(v)])).filter(Boolean);
        if (!pts.length) continue;
        s += `<polyline fill="none" stroke="${se.color}" stroke-width="${se.width || 2}" ${se.dash ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round" points="${pts.map((p) => p.join(',')).join(' ')}"/>`;
        const last = pts[pts.length - 1];
        s += `<circle cx="${last[0]}" cy="${last[1]}" r="${se.width > 2 ? 4 : 3}" fill="${se.color}"/>`;
        ends.push({ y: last[1], x: last[0], name: se.name, color: se.color, bold: se.width > 2 });
      }
      if (!narrow) {
        ends.sort((a, b) => a.y - b.y);
        for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 15) ends[k].y = ends[k - 1].y + 15;
        for (const e of ends) s += `<text class="end${e.bold ? ' b' : ''}" x="${e.x + 8}" y="${e.y + 4}" fill="${e.color}">${esc(e.name)}</text>`;
      }
      return s;
    };
  }

  // ---------- Ikonoak eta ilustrazioak (SVG lokalak) ----------
  const ICON = {
    logo: '<svg viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="8" fill="#253b68"/><path d="M7 26h20" stroke="#b9c4d8" stroke-width="1.5"/><rect x="9" y="18" width="3.5" height="8" rx="1" fill="#fff"/><rect x="15.25" y="14" width="3.5" height="12" rx="1" fill="#fff"/><rect x="21.5" y="16" width="3.5" height="10" rx="1" fill="#fff"/><path d="M8 13.5l6.5-4.5 5 3 7-5" fill="none" stroke="#e9b220" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="26.5" cy="7" r="2" fill="#e9b220"/></svg>',
    teacher: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>'
  };
  const HERO_BG = (() => {
    let s = '<svg class="hero-bg" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><g stroke="#2a3d61" stroke-width="1">';
    for (let x = 0; x <= 1200; x += 60) s += `<line x1="${x}" y1="0" x2="${x}" y2="420"/>`;
    for (let y = 0; y <= 420; y += 60) s += `<line x1="0" y1="${y}" x2="1200" y2="${y}"/>`;
    s += '</g><g fill="#2a3d61">';
    const hs = [40, 64, 52, 80, 70, 96, 88, 120, 104, 140, 128, 150, 170, 158, 190, 176, 210, 230, 214, 250];
    hs.forEach((h, k) => { s += `<rect x="${620 + k * 28}" y="${400 - h}" width="14" height="${h}" rx="2"/>`; });
    s += '</g><polyline fill="none" stroke="#e9b220" stroke-opacity=".55" stroke-width="2.5" stroke-linejoin="round" points="560,330 640,300 700,318 760,262 820,280 880,214 940,236 1000,170 1060,186 1120,120 1180,96"/></svg>';
    return s;
  })();
  /** Eszenatoki-txartelen ilustrazioak: motibo abstraktuak, gertaerarik aurreratu gabe. */
  function scenArt(id) {
    const grid = '<g stroke="#22355a" stroke-width="1">' + [35, 70, 105].map((y) => `<line x1="0" y1="${y}" x2="320" y2="${y}"/>`).join('') + [64, 128, 192, 256].map((x) => `<line x1="${x}" y1="0" x2="${x}" y2="140"/>`).join('') + '</g>';
    const wrap = (inner) => `<svg viewBox="0 0 320 140" role="img" aria-hidden="true"><rect width="320" height="140" fill="#111d31"/>${grid}${inner}</svg>`;
    if (id === '1980') {
      // Arbel bat (garai hartako burtsako kotizazio-taula) eta hondotik gora doan lerroa.
      const rows = [44, 58, 72, 86, 100].map((y, k) => `<rect x="42" y="${y}" width="${[44, 30, 52, 38, 26][k]}" height="3" rx="1.5" fill="#e8e4d8" fill-opacity=".75"/><rect x="104" y="${y}" width="${[34, 46, 28, 40, 36][k]}" height="3" rx="1.5" fill="#e8e4d8" fill-opacity=".75"/>`).join('');
      return wrap(`<rect x="28" y="24" width="132" height="96" rx="3" fill="#24402f" stroke="#8a6a3c" stroke-width="5"/><rect x="42" y="32" width="58" height="4" rx="2" fill="#e9b220" fill-opacity=".85"/>${rows}<polyline fill="none" stroke="#e9b220" stroke-width="2.5" stroke-linejoin="round" points="180,92 198,100 214,112 230,104 246,108 262,84 278,60 290,40 302,64 312,56"/>`);
    }
    if (id === '1990') {
      const stars = Array.from({ length: 12 }, (_, k) => { const a = k / 12 * Math.PI * 2; return `<circle cx="${(262 + Math.cos(a) * 30).toFixed(1)}" cy="${(52 + Math.sin(a) * 30).toFixed(1)}" r="3" fill="#e9b220"/>`; }).join('');
      return wrap(`<g transform="rotate(-6 90 80)"><rect x="28" y="26" width="128" height="96" rx="3" fill="#fbf6ee"/><rect x="38" y="36" width="108" height="10" fill="#172033"/>${[54, 62, 70, 78, 86, 94, 102, 110].map((y) => `<rect x="38" y="${y}" width="50" height="3" fill="#b8ab96"/><rect x="96" y="${y}" width="50" height="3" fill="#b8ab96"/>`).join('')}</g>${stars}<polyline fill="none" stroke="#e9b220" stroke-width="2.5" points="170,122 200,112 222,116 246,98 270,104 300,84"/>`);
    }
    if (id === '2010') {
      const cols = [0, 1, 2, 3, 4].map((k) => `<rect x="${44 + k * 22}" y="62" width="10" height="46" fill="#b9c4d8"/>`).join('');
      return wrap(`<path d="M34 58 L100 30 L166 58 Z" fill="#b9c4d8"/><rect x="34" y="58" width="132" height="5" fill="#b9c4d8"/>${cols}<rect x="30" y="108" width="140" height="6" fill="#b9c4d8"/>${[0, 1, 2, 3, 4, 5].map((k) => `<rect x="${190 + k * 20}" y="${120 - [40, 52, 30, 64, 48, 36][k]}" width="12" height="${[40, 52, 30, 64, 48, 36][k]}" rx="2" fill="#253b68"/>`).join('')}<polyline fill="none" stroke="#e9b220" stroke-width="2.5" points="186,44 212,58 236,52 258,76 282,64 306,70"/>`);
    }
    if (id === '2020') {
      const mer = [0.35, 0.7].map((f) => `<ellipse cx="250" cy="70" rx="${(44 * f).toFixed(1)}" ry="44" fill="none" stroke="#3b5689" stroke-width="1.5"/>`).join('');
      return wrap(`<rect x="40" y="22" width="150" height="98" rx="8" fill="#1a2a47" stroke="#b9c4d8" stroke-width="2"/><rect x="52" y="34" width="60" height="6" rx="3" fill="#b9c4d8"/><polyline fill="none" stroke="#e9b220" stroke-width="2.5" stroke-linejoin="round" points="54,96 78,88 98,92 118,70 140,78 160,56 178,60"/><rect x="52" y="104" width="126" height="2" fill="#3b5689"/><circle cx="250" cy="70" r="44" fill="none" stroke="#b9c4d8" stroke-width="2"/>${mer}<line x1="206" y1="70" x2="294" y2="70" stroke="#3b5689" stroke-width="1.5"/><line x1="214" y1="48" x2="286" y2="48" stroke="#3b5689" stroke-width="1.5"/><line x1="214" y1="92" x2="286" y2="92" stroke="#3b5689" stroke-width="1.5"/>`);
    }
    return wrap('<polyline fill="none" stroke="#b9c4d8" stroke-width="2" points="20,110 70,96 120,102 170,80 220,88 270,62 300,66"/>');
  }

  // ---------- Oinarrizko egitura ----------
  let atHome = true; // hasierako pantaila erakutsi, partida bat memorian egon arren
  function route() {
    const h = location.hash.slice(1);
    if (h) return { glosarioa: 'hiztegia' }[h] || h;
    return !G || atHome || G.view === 'hasiera' ? 'hasiera' : 'simulazioa';
  }
  const TEACHER_ROUTES = ['irakaslea', 'gida', ...(D.guide.lessons || []).map((l) => l.route), 'nola-egin-dugu'];
  function shell(inner, opts) {
    opts = opts || {};
    const r = route();
    const cur = (k) => (r === k ? ' aria-current="page"' : '');
    const game = G && !atHome && !location.hash && G.view !== 'hasiera';
    const tz = TEACHER_ROUTES.includes(r);
    return `<a class="skip" href="#main" data-act="skip">${esc(t('nav.skip'))}</a>
    <header class="top">
      <button class="brand" data-act="home" aria-label="${esc(t('nav.home.aria'))}">${ICON.logo}<span class="wm"><b>BURTSA <span>LAB</span></b><small>${esc(t('app.subtitle'))}</small></span></button>
      <nav class="mainnav" aria-label="${esc(t('nav.main'))}">
        <a href="#" data-act="home"${cur('hasiera')}>${esc(t('nav.home'))}</a>
        <a href="#" data-act="sim"${cur('simulazioa')}>${esc(t('nav.sim'))}</a>
        <a href="#hiztegia"${cur('hiztegia')}>${esc(t('nav.glossary'))}</a>
        <a href="#laguntza"${cur('laguntza')}>${esc(t('nav.help'))}</a>
      </nav>
      <a class="tlink" href="#irakaslea"${tz ? ' aria-current="page"' : ''}>${ICON.teacher}<span>${esc(t('nav.teacher'))}</span></a>
      ${D.logo ? `<span class="ls"><img src="${D.logo}" alt="La Salle Donostia" width="57" height="26"></span>` : ''}
    </header>
    ${tz ? teacherBar(r) : ''}
    ${game && opts.finbar !== false ? finbar() : ''}
    ${D.testData && !game ? `<div class="testflag" role="note">${esc(t('flag.testdata'))} <a href="#nola-egin-dugu">${esc(t('flag.more'))}</a></div>` : ''}
    ${game && opts.flow ? flowSteps(opts.flow) : ''}
    <main id="main" tabindex="-1">${inner}</main>
    ${game ? glossDrawer() : ''}
    <footer class="foot">
      <nav aria-label="${esc(t('nav.secondary'))}"><a href="#nola-egin-dugu">${esc(t('nav.how'))}</a><a href="#gida">${esc(t('nav.guide'))}</a><a href="#laguntza">${esc(t('nav.help'))}</a></nav>
      <span>${esc(t('home.privacy'))}</span>
      <span class="slogan">${esc(t('app.slogan'))}</span>
    </footer>`;
  }
  function teacherBar(r) {
    const cur = (k) => (r === k ? ' aria-current="page"' : '');
    return `<div class="tzone-bar"><div class="in"><strong>${esc(t('nav.teacher'))}</strong>
      <nav aria-label="${esc(t('nav.teacher'))}"><a href="#irakaslea"${cur('irakaslea')}>${esc(t('teach.nav.panel'))}</a><a href="#gida"${cur('gida')}>${esc(t('nav.guide'))}</a><a href="#saioa-2020"${r.startsWith('saioa-') ? ' aria-current="page"' : ''}>${esc(t('nav.lesson'))}</a><a href="#nola-egin-dugu"${cur('nola-egin-dugu')}>${esc(t('nav.how'))}</a></nav>
      <span class="local">${esc(t('teach.local'))}</span></div></div>`;
  }

  /** Partidako finantza-barra: beti egoera errealetik kalkulatua. */
  function finbar() {
    const { sc, data, state } = G;
    const i = state.turn;
    const date = data.dates[i];
    const n = data.dates.length - 1;
    const total = E.totalValue(state, data, i);
    // Erabakitzen ari den bitartean, data horretan argitaratutako azken KPIarekin; ebazpenean eta txostenean, aldiko benetakoarekin.
    const deciding = G.view === 'txanda' || G.view === 'blokeoa';
    const kn = data.known[i];
    // Oinarria (hasierako KPIa) txanda honetan argitaratuta dago jada; zatitzailea, argitaratutako azkena.
    const real = deciding && i > 0 && kn?.cpiMonth ? Math.round(total * data.cpi[0] / kn.cpi) : E.realValue(total, data, i);
    const ret = total / sc.capital - 1;
    const doneTurns = G.view === 'txanda' || G.view === 'blokeoa' ? i : Math.min(i, n);
    const turnTxt = state.finished ? t('fb.finished') : t('turn.counter', { n: String(i + 1), total: String(n) });
    return `<section class="finbar" aria-label="${esc(t('fb.aria'))}"><div class="fb-in">
      <div class="fb-where"><strong>${esc(sc.label)} · ${esc(cardTitle(sc))}</strong><span>${esc(fdate(date))} · ${esc(turnTxt)}</span>
        <div class="progress" role="progressbar" aria-label="${esc(t('fb.progress'))}" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="${doneTurns}" aria-valuetext="${esc(t('fb.progress.v', { n: String(doneTurns), total: String(n) }))}"><span style="width:${(doneTurns / n * 100).toFixed(1)}%"></span></div></div>
      <dl class="fb-kpis">
        <div><dt>${esc(t('turn.total'))}</dt><dd>${esc(money(total, date))}</dd></div>
        <div><dt>${esc(t('fb.cash'))}</dt><dd>${esc(money(state.cash, date))}</dd></div>
        <div><dt>${esc(t('fb.return'))}</dt><dd class="${sgnCls(ret)}">${esc(arrowPct(ret))}</dd></div>
        <div><dt>${esc(t('turn.real'))}</dt><dd title="${esc(t(deciding && i > 0 && kn?.cpiMonth ? 'fb.real.title.known' : 'fb.real.title', { unit: realUnit(sc), month: kn?.cpiMonth ? fdate(kn.cpiMonth + '-01', 'month') : '' }))}">${esc(realMoney(real, sc))}</dd></div>
      </dl>
      <div class="fb-tools"><button class="btn onnavy" data-act="drawer" aria-controls="drawer" aria-expanded="false">${esc(t('nav.glossary'))}</button></div>
    </div></section>`;
  }
  const sgnCls = (x) => (x > 0.00005 ? 'up' : x < -0.00005 ? 'down' : '');
  /** Ehunekoa zeinu, gezi eta testuarekin (ez kolorearekin bakarrik). */
  const arrowPct = (x, d) => `${x > 0.00005 ? '▲' : x < -0.00005 ? '▼' : '■'} ${pct(x, d)}`;
  const cardTitle = (sc) => sc.card?.title || sc.title;

  const FLOW = ['flow.1', 'flow.2', 'flow.3', 'flow.4', 'flow.5', 'flow.6'];
  function flowSteps(cur) {
    const c = Array.isArray(cur) ? cur : [cur];
    const first = Math.min(...c);
    return `<ol class="flow" aria-label="${esc(t('flow.aria'))}">${FLOW.map((k, n) => `<li class="${n + 1 < first ? 'done' : ''}"${c.includes(n + 1) ? ' aria-current="step"' : ''}><span>${esc(t(k))}</span></li>`).join('')}</ol>`;
  }

  function render() {
    clearTimer();
    const r = route();
    document.body.classList.toggle('proj', G?.state?.mode === 'proiektorea' && r === 'simulazioa');
    document.body.classList.toggle('tzone', TEACHER_ROUTES.includes(r));
    document.body.classList.remove('print-sheet', 'print-guide');
    let html;
    if (r === 'irakaslea') html = renderTeacher();
    else if (r === 'hiztegia') html = renderGlossary();
    else if (r === 'laguntza') html = renderHelp();
    else if (r === 'nola-egin-dugu') html = renderHow();
    else if (r === 'gida') html = renderGuide();
    else if (lessonByRoute(r)) html = renderLesson(lessonByRoute(r));
    else if (r === 'hasiera') html = renderHome();
    // Ezezaguna den helbide bat (#zerbait) partidarik gabe: hasiera.
    else html = G ? { eszena: renderScene, sarrera: renderIntro, blokeoa: renderLock, txanda: renderTurn, ebazpena: renderResolution, txostena: renderReport }[G.view]() : renderHome();
    app.innerHTML = html;
    const main = document.getElementById('main');
    const key = r + ':' + (G?.view || '');
    const changed = key !== lastRoute;
    if (main && changed) main.classList.add('enter');
    lastRoute = key;
    mountCharts();
    afterRender();
    window.scrollTo(0, 0);
    // Pantaila aldatzean fokua ez da <body>-n galtzen: pantaila berriaren izenburura eramaten da (teklatua eta irakurgailuak).
    const ae = document.activeElement;
    if (changed && (!ae || ae === document.body || !ae.isConnected)) {
      // Txandan ez dago h1-ik: egunkariaren goiburua (data eta txanda) da pantailaren izenburua.
      const h = main?.querySelector('h1') || main?.querySelector('.mast, h2') || main;
      if (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    }
  }
  let lastRoute = '';

  let afterHooks = [];
  function afterRender() { const hs = afterHooks; afterHooks = []; hs.forEach((f) => f()); }

  // ---------- Hasiera ----------
  let homeSel = null;      // aukeratutako eszenatokia
  let homeConfirm = null;  // 'discard' | 'overwrite'
  function savedInfo() {
    const saved = store.get(SAVE_KEY);
    const sc = saved?.state ? scenario(saved.state.scenarioId) : null;
    if (!saved?.state || !sc) return null;
    return { saved, sc, stale: isStale(saved, sc) };
  }
  function renderHome() {
    const si = savedInfo();
    const confirmBox = (kind) => `<div class="confirm" role="alert"><p>${esc(t(kind === 'discard' ? 'home.confirm.discard' : 'home.confirm.overwrite', si ? { alias: si.saved.state.alias, scen: si.sc.label } : {}))}</p>
      <div class="row"><button class="btn danger" data-act="${kind === 'discard' ? 'discard-yes' : 'overwrite-yes'}">${esc(t(kind === 'discard' ? 'home.confirm.discard.yes' : 'home.confirm.overwrite.yes'))}</button><button class="btn ghost" data-act="confirm-no">${esc(t('home.confirm.no'))}</button></div></div>`;
    let resume = '';
    if (si) {
      const st = si.saved.state;
      const txt = si.stale ? t('home.resume.stale') : st.finished ? t('home.resume.done', { alias: st.alias, scen: si.sc.label }) : t('home.resume.text', { alias: st.alias, scen: si.sc.label, turn: String(st.turn + 1), total: String(si.sc.turns.length - 1) });
      resume = `<div class="resume card" role="region" aria-label="${esc(t('home.resume.title'))}">
        <div><p><strong>${esc(t('home.resume.title'))}</strong></p><p class="muted">${esc(txt)}</p></div>
        <div class="row">${si.stale ? '' : `<button class="btn dark" data-act="resume">${esc(t('home.resume.go'))}</button>`}<button class="btn ghost danger" data-act="discard">${esc(t('home.resume.discard'))}</button></div>
        ${homeConfirm === 'discard' ? confirmBox('discard') : ''}
      </div>`;
    }
    const cards = CAT.scenarios.slice().sort((a, b) => (b.available - a.available) || a.id.localeCompare(b.id)).map((s) => {
      const on = s.available;
      const sel = homeSel === s.id;
      const tags = on ? [t('home.card.turns', { n: String(s.turns.length - 1) }), t(s.currency === 'EUR' ? 'home.card.eur' : s.euroFrom ? 'home.card.pta' : 'home.card.ptaOnly')] : [t('home.soon')];
      return `<article class="scard${on ? '' : ' off'}${sel ? ' sel' : ''}" aria-labelledby="sc-${esc(s.id)}">
        <span class="art">${scenArt(s.id)}</span>
        <div class="scard-b">
          <span class="scard-y">${esc(t('home.card.decade', { y: yr(+s.label.slice(0, 4)) }))} · ${esc(s.label)}</span>
          <h3 id="sc-${esc(s.id)}">${esc(on ? cardTitle(s) : s.title)}</h3>
          <p>${esc(on ? (s.card?.desc || s.lesson) : s.lesson)}</p>
          <div class="scard-meta">${tags.map((x, k) => `<span class="tag${on && k === 0 ? ' ok' : ''}">${esc(x)}</span>`).join('')}</div>
          ${on ? `<button class="btn ${sel ? 'dark' : ''}" data-act="pick" data-id="${esc(s.id)}" aria-pressed="${sel}">${esc(t(sel ? 'home.card.picked' : 'home.card.pick'))}</button>` : ''}
        </div>
      </article>`;
    }).join('');
    const radio = (name, val, label, desc, checked) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${checked ? 'checked' : ''}><span><strong>${esc(label)}</strong>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
    const check = (id, label, desc, checked) => `<label class="opt"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span><strong>${esc(label)}</strong>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
    const ss = homeSel ? scenario(homeSel) : null;
    const setup = ss ? `<form id="start-form" class="setup card" novalidate aria-labelledby="setup-h">
        <h2 id="setup-h" tabindex="-1">${esc(t('home.setup', { scen: `${ss.label} · ${cardTitle(ss)}` }))}</h2>
        <input type="hidden" name="scen" value="${esc(ss.id)}">
        <label class="field" for="f-alias"><span>${esc(t('home.alias'))}</span>
          <input id="f-alias" name="alias" maxlength="20" autocomplete="off" required placeholder="${esc(t('home.alias.ph'))}" aria-describedby="alias-help">
          <small id="alias-help">${esc(t('home.alias.help'))}</small></label>
        <fieldset><legend>${esc(t('home.level'))}</legend>
          ${radio('level', 'erraza', t('level.erraza'), t('level.erraza.desc'), true)}
          ${radio('level', 'zaila', t('level.zaila'), t('level.zaila.desc'))}
        </fieldset>
        <details class="adv"><summary>${esc(t('home.advanced'))}</summary>
          <div class="adv-grid">
            <fieldset><legend>${esc(t('home.mode'))}</legend>
              ${radio('mode', 'librea', t('mode.librea'), t('mode.librea.desc'), true)}
              ${radio('mode', 'sinkronizatua', t('mode.sinkronizatua'), t('mode.sinkronizatua.desc'))}
              ${radio('mode', 'proiektorea', t('mode.proiektorea'), t('mode.proiektorea.desc'))}
            </fieldset>
            <fieldset><legend>${esc(t('home.options'))}</legend>
              ${check('o-scene', t('opt.scene'), t('opt.scene.desc'), true)}
              ${check('o-guided', t('opt.guided'), t('opt.guided.desc'), true)}
              ${check('o-reason', t('opt.reason'), t('opt.reason.desc'), true)}
              ${check('o-countdown', t('opt.countdown'), t('opt.countdown.desc'), false)}
              ${check('o-reinvest', t('opt.reinvest'), t('opt.reinvest.desc'), false)}
            </fieldset>
          </div>
        </details>
        ${homeConfirm === 'overwrite' ? confirmBox('overwrite') : ''}
        <p class="err" id="start-err" role="alert"></p>
        <div class="go"><button class="btn primary big" type="submit">${esc(t('home.start'))}</button><button class="btn ghost" type="button" data-act="unpick">${esc(t('home.setup.back'))}</button></div>
      </form>` : '';
    return shell(`<section class="hero" aria-labelledby="hero-h">${HERO_BG}
      <div class="hero-in">
        <div>
          <p class="kicker">${esc(t('app.subtitle'))}</p>
          <h1 id="hero-h">${esc(t('home.title'))}</h1>
          <p class="lead">${esc(t('home.lead'))}</p>
          <div class="row">
            <a class="btn primary big" style="width:auto" href="#eszenatokiak" data-act="to-scen">${esc(t('home.cta'))}</a>
            ${si && !si.stale && !si.saved.state.finished ? `<button class="btn ghost" data-act="resume">${esc(t('home.cta.resume'))}</button>` : ''}
          </div>
        </div>
        <div class="pitch"><p>${esc(t('home.pitch.1'))}</p><p>${esc(t('home.pitch.2'))}</p><p class="slogan">${esc(t('app.slogan'))}</p></div>
      </div>
    </section>
    <section class="band" aria-labelledby="eszenatokiak">
      ${resume}
      <div class="sec-head"><div><p class="kicker">${esc(t('flow.1'))}</p><h2 id="eszenatokiak" tabindex="-1">${esc(t('home.scenarios'))}</h2></div><p class="note">${esc(t('home.scenarios.note'))}</p></div>
      <div class="scen-grid">${cards}</div>
      ${setup}
      <p class="privacy">${esc(t('home.alias.help'))}</p>
    </section>`, { finbar: false });
  }

  // ---------- Sarrera ----------
  function renderIntro() {
    const sc = G.sc;
    const m = sc.masthead;
    const list = sc.assets.concat(['gordailua']).map((a) => `<li><span class="dot" style="background:${assetColor(a)}"></span><strong>${esc(assetName(a))}</strong><span>${esc(sc.assetDesc?.[a] || CAT.assets[a].desc)}</span></li>`).join('');
    return shell(`<section class="band intro ${eraCls(sc)}">
      <article class="paper ${eraCls(sc)}">
        <div class="mast"><span class="mast-name">${esc(m.name)}</span><span class="mast-date">${esc(fdate(sc.turns[0].date))}</span></div>
        <h1 class="paper-h">${esc(sc.title)}</h1>
        <p class="paper-lead">${esc(sc.context)}</p>
      </article>
      <div class="intro-side">
        <p class="kicker">${esc(t('flow.2'))}</p>
        <div class="kpi"><span>${esc(t('intro.capital'))}</span><strong>${esc(money(sc.capital, sc.turns[0].date))}</strong></div>
        <h2>${esc(t('intro.assets'))}</h2>
        <ul class="assets">${list}</ul>
        <h2>${esc(t('intro.rules'))}</h2>
        <ul class="rules">
          <li>${esc(t('rule.pct'))}</li>
          <li>${esc(t('rule.commission', { rate: E.formatPct(sc.commission.rate, 1), min: money(sc.commission.min, sc.turns[0].date) }))}</li>
          <li>${esc(t('rule.deposit'))}</li>
          <li>${esc(G.state.options.reinvest ? t('rule.dividends.reinvest') : t('rule.dividends.cash'))}</li>
          <li>${esc(t('rule.nolev'))}</li>
          <li>${esc(G.state.options.reasonRequired ? t('rule.reason.req') : t('rule.reason.opt'))}</li>
        </ul>
        <button class="btn primary big" data-act="begin">${esc(t('intro.begin'))}</button>
      </div>
    </section>`, { flow: 2 });
  }

  // ---------- Hasierako eszena: akzio bat, bi pertsona ----------
  const SCENE_N = 5;
  function renderScene() {
    const { sc, state } = G;
    const sv = state.scene = state.scene || { step: 0, answers: [] };
    const k = Math.min(sv.step, SCENE_N - 1), n = k + 1;
    const d0 = sc.turns[0].date;
    const vars = { p: money(1000, d0), index: assetName(sc.assets[0]), year: d0.slice(0, 4) };
    const ans = sv.answers[k];
    const ok = +t(`scene.${n}.ok`);
    const opts = t(`scene.${n}.opts`, vars).split('|').map((o, i) => {
      const cls = ans == null ? '' : i === ok ? ' right' : i === ans ? ' wrong' : ' dim';
      return `<button type="button" class="opt${cls}" data-act="scene-ans" data-i="${i}" ${ans != null ? 'disabled' : ''} aria-pressed="${ans === i}">${esc(o)}</button>`;
    }).join('');
    const note = n === 5 && +vars.year < 2006 ? `<p class="note">${esc(t('scene.5.note', vars))}</p>` : '';
    const dots = Array.from({ length: SCENE_N }, (_, i) => `<span class="sdot${i < k ? ' done' : i === k ? ' on' : ''}"></span>`).join('');
    return shell(`<section class="band scene">
      <div class="scene-head"><h1>${esc(t('scene.title'))}</h1><p class="lead">${esc(t('scene.lead'))}</p></div>
      <div class="scene-card card">
        <div class="scene-top"><span class="sdots" aria-hidden="true">${dots}</span><span class="small muted">${esc(t('scene.step', { n: String(n), total: String(SCENE_N) }))}</span></div>
        <h2>${esc(t(`scene.${n}.title`))}</h2>
        <p class="scene-text">${esc(t(`scene.${n}.text`, vars))}</p>
        ${note}
        <p class="scene-q">${esc(t(`scene.${n}.q`, vars))}</p>
        <div class="opts">${opts}</div>
        <div class="scene-fb" aria-live="polite">${ans != null ? `<p><strong class="${ans === ok ? 'up' : 'down'}">${esc(t(ans === ok ? 'scene.ok' : 'scene.no'))}</strong> ${esc(t(`scene.${n}.fb`))}</p>` : ''}</div>
        <p class="err" id="scene-err" role="alert"></p>
        <div class="row">
          <button class="btn dark" data-act="scene-next">${esc(t(n === SCENE_N ? 'scene.end' : 'scene.next'))}</button>
          <button class="btn ghost" data-act="scene-skip">${esc(t('scene.skip'))}</button>
        </div>
      </div>
    </section>`, { flow: 2 });
  }

  // ---------- Blokeoa (modu sinkronizatua) ----------
  function renderLock() {
    const i = G.state.turn;
    return shell(`<section class="band lock">
      <h1>${esc(t('lock.title'))}</h1>
      <p class="lead">${esc(t('lock.text', { n: String(i + 1) }))}</p>
      <form id="lock-form" class="lock-form" novalidate>
        <label for="f-code" class="sr">${esc(t('lock.label'))}</label>
        <input id="f-code" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" placeholder="0000">
        <button class="btn dark" type="submit">${esc(t('lock.go'))}</button>
      </form>
      <p class="err" role="alert">${G.lockError ? esc(t('lock.error')) : ''}</p>
    </section>`, { flow: 3 });
  }

  // ---------- Txanda ----------
  const eraCls = (sc) => (+sc.id < 2000 ? 'era-print' : 'era-digital');
  function newsHTML(n, level, main) {
    let body = esc(n.body);
    if (level === 'erraza') body = linkGlossary(body);
    // Berri guztiek itxura bera dute eta ez dute kategoria-etiketarik: «Zarata» edo «Zurrumurrua» etiketek
    // aurretik esango liokete ikasleari zein berri ez den fidagarria. Kategoriak irakaslearen oharretan bakarrik.
    return `<article class="news${main ? ' main' : ''}">
      <h3>${esc(n.title)}</h3>
      <p>${body}</p>
    </article>`;
  }

  function linkGlossary(escapedText) {
    const used = new Set();
    return escapedText.replace(/[\p{L}-]+/gu, (w) => {
      const lw = w.toLowerCase();
      const gi = D.glossary.findIndex((g, k) => !used.has(k) && g.forms.some((f) => lw.startsWith(f.toLowerCase())));
      if (gi < 0) return w;
      used.add(gi);
      return `<button type="button" class="gl" data-act="gloss" data-g="${gi}" aria-haspopup="dialog">${w}</button>`;
    });
  }

  function currentOrders() {
    return Object.entries(G.pending.orders).filter(([, o]) => o.side !== 'hold' && o.pct > 0).map(([asset, o]) => ({ asset, side: o.side, pct: o.pct }));
  }

  /** Aktibo baten bilakaera txikia, txanda honetara arte bakarrik (etorkizuneko daturik ez). */
  function sparkline(vals, label) {
    const v = vals.filter((x) => x > 0 || x === 0);
    if (v.length < 2) return `<svg class="spark" viewBox="0 0 96 34" role="img" aria-label="${esc(label)}"><line x1="2" y1="17" x2="94" y2="17" stroke="#c5cfdd" stroke-width="1.5" stroke-dasharray="3 3"/></svg>`;
    const lo = Math.min(...v), hi = Math.max(...v);
    const X = (k) => 2 + k / (v.length - 1) * 92, Y = (x) => 31 - (x - lo) / (hi - lo || 1) * 28;
    const col = v[v.length - 1] >= v[0] ? 'var(--up)' : 'var(--down)';
    const pts = v.map((x, k) => `${X(k).toFixed(1)},${Y(x).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 96 34" preserveAspectRatio="none" role="img" aria-label="${esc(label)}"><line x1="2" y1="${Y(v[0]).toFixed(1)}" x2="94" y2="${Y(v[0]).toFixed(1)}" stroke="#c5cfdd" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/><polyline fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke" points="${pts}"/><circle cx="${X(v.length - 1).toFixed(1)}" cy="${Y(v[v.length - 1]).toFixed(1)}" r="2.5" fill="${col}"/></svg>`;
  }

  const QUICK = [10, 25, 50, 100];
  function assetCard(a) {
    const { sc, data, state } = G;
    const i = state.turn;
    const date = data.dates[i];
    const o = G.pending.orders[a] || { side: 'hold', pct: 0 };
    const v = E.assetValues(state, data, i)[a];
    const total = E.totalValue(state, data, i);
    const dead = !(data.price[a][i] > 0);
    const ch = i > 0 && data.price[a][i - 1] > 0 ? data.price[a][i] / data.price[a][i - 1] - 1 : null;
    const fromStart = data.price[a][i] / data.price[a][0] - 1;
    const share = total > 0 ? v / total : 0;
    const anySell = sc.assets.some((b) => G.pending.orders[b]?.side === 'sell');
    const seg = ['buy', 'hold', 'sell'].map((sd) => {
      const dis = (dead && sd !== 'hold') || (sd === 'sell' && !(state.units[a] > 0)) || (sd === 'buy' && state.cash <= 0 && !anySell);
      return `<label class="seg-o s-${sd}${o.side === sd ? ' on' : ''}${dis ? ' dis' : ''}"><input type="radio" name="side-${a}" value="${sd}" data-asset="${a}" data-field="side" ${o.side === sd ? 'checked' : ''} ${dis ? 'disabled' : ''}>${esc(t('side.' + sd))}</label>`;
    }).join('');
    const act = o.side !== 'hold';
    const basis = o.side === 'sell' ? t('turn.basis.sell') : t('turn.basis.buy');
    return `<div class="acard${act ? ' act-' + o.side : ''}${dead ? ' dead' : ''}" id="ac-${a}">
      <div class="ac-head">
        <div><div class="ac-name"><span class="dot" style="background:${assetColor(a)}" aria-hidden="true"></span><h3>${esc(assetName(a))}</h3>${dead ? ` <span class="tag dead">${esc(t('asset.dead'))}</span>` : ''}</div>
          <p class="ac-sub">${esc(sc.assetDesc?.[a] || CAT.assets[a].desc)}</p></div>
        ${sparkline(data.price[a].slice(0, i + 1), t('turn.spark', { asset: assetName(a), change: pct(fromStart) }))}
      </div>
      <dl class="ac-stats">
        <div><dt>${esc(t('turn.price'))}</dt><dd>${esc(E.formatNumber(data.price[a][i], 1))} <small>${esc(t('turn.price.base'))}</small></dd></div>
        <div><dt>${esc(t('turn.change'))}</dt><dd class="${ch == null ? '' : sgnCls(ch)}">${ch == null ? '–' : esc(arrowPct(ch))}</dd></div>
        <div><dt>${esc(t('turn.position'))}</dt><dd>${esc(money(v, date))} <small>· ${esc(pctU(share))}</small></dd></div>
      </dl>
      <div class="ac-ctl"><div class="seg" role="radiogroup" aria-label="${esc(t('turn.decisionFor', { asset: assetName(a) }))}">${seg}</div></div>
      <div class="ac-amt" ${act ? '' : 'hidden'}>
        <p class="basis" id="basis-${a}">${esc(basis)}</p>
        <div class="quick" role="group" aria-label="${esc(t('turn.quick', { asset: assetName(a) }))}">${QUICK.map((q) => `<button type="button" data-act="quick" data-asset="${a}" data-v="${q}" aria-pressed="${o.pct === q}">${esc(pctU(q / 100))}</button>`).join('')}</div>
        <div class="slider"><input type="range" min="0" max="100" step="5" value="${o.pct}" data-asset="${a}" data-field="pct" aria-label="${esc(t('turn.pctFor', { asset: assetName(a) }))}" aria-describedby="basis-${a} est-${a}"><output id="pct-${a}">${esc(pctU(o.pct / 100))}</output></div>
        <p class="est" id="est-${a}" aria-live="polite"></p>
      </div>
    </div>`;
  }

  /** Zorroaren banaketa (eraztun-grafikoa). Agindu zainetan badaude, berretsi aurreko aurreikuspena erakusten da. */
  function donutHTML() {
    const { sc, data, state } = G;
    const i = state.turn;
    const date = data.dates[i];
    const orders = currentOrders();
    const pv = orders.length ? E.previewOrders(state, sc, data, orders) : null;
    const preview = pv && pv.error !== 'buyOver' && pv.lines.some((l) => !l.error);
    const units = preview ? pv.units : state.units;
    const cash = preview ? pv.cash : state.cash;
    const parts = sc.assets.map((a) => ({ k: a, name: assetName(a), color: assetColor(a), v: Math.max(0, units[a] * (data.price[a][i] || 0)) }))
      .concat([{ k: 'gordailua', name: t('fb.cash'), color: assetColor('gordailua'), v: Math.max(0, cash) }]);
    const tot = parts.reduce((x, p) => x + p.v, 0) || 1;
    const R = 52, C = 2 * Math.PI * R;
    let acc = 0, arcs = '';
    for (const p of parts) {
      const f = p.v / tot;
      if (f > 0.0005) arcs += `<circle cx="66" cy="66" r="${R}" fill="none" stroke="${p.color}" stroke-width="20" stroke-dasharray="${(f * C).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-acc * C).toFixed(2)}" transform="rotate(-90 66 66)"/>`;
      acc += f;
    }
    const invested = parts.some((p) => p.v > 0) ? 1 - parts[parts.length - 1].v / tot : 0;
    const leg = parts.filter((p) => p.v > 0 || p.k === 'gordailua').map((p) => `<li><span class="dot" style="background:${p.color}" aria-hidden="true"></span><span>${esc(p.name)}</span><span class="num">${esc(money(p.v, date))}</span><span class="num">${esc(pctU(p.v / tot))}</span></li>`).join('');
    return `${preview ? `<span class="pv-flag">${esc(t('turn.donut.preview'))}</span>` : ''}
      <div class="donut-wrap"><svg class="donut" viewBox="0 0 132 132" role="img" aria-label="${esc(t('turn.donut.aria', { inv: pctU(invested) }))}"><circle cx="66" cy="66" r="${R}" fill="none" stroke="var(--tint)" stroke-width="20"/>${arcs}<text x="66" y="64" text-anchor="middle">${esc(pctU(invested))}</text><text class="dsub" x="66" y="79" text-anchor="middle">${esc(t('turn.donut.inv'))}</text></svg>
      <ul class="dleg">${leg}</ul></div>`;
  }

  function summaryHTML() {
    const { sc, data, state } = G;
    const date = data.dates[state.turn];
    const orders = currentOrders();
    const pv = E.previewOrders(state, sc, data, orders);
    if (!orders.length) return `<h3>${esc(t('turn.sum.title'))}</h3><p>${esc(t('turn.sum.none'))}</p>`;
    const items = pv.lines.map((l) => `<li>${esc(t(l.side === 'buy' ? 'turn.sum.buy' : 'turn.sum.sell', { asset: assetName(l.asset), pct: pctU(l.pct / 100), amount: money(l.amount, date), commission: money(l.commission, date) }))}${l.error ? ` <strong class="down">— ${esc(t('err.' + l.error))}</strong>` : ''}</li>`).join('');
    return `<h3>${esc(t('turn.sum.title'))}</h3><ul>${items}</ul>${pv.error === 'buyOver' ? `<p class="down"><strong>${esc(t('err.buyOver'))}</strong></p>` : `<p>${esc(t('turn.cashAfter', { amount: money(Math.max(0, pv.cash), date) }))}</p>`}`;
  }

  function renderTurn() {
    const { sc, data, state } = G;
    const i = state.turn;
    const date = data.dates[i];
    const turnCfg = sc.turns[i];
    const tn = (D.news[sc.id] || []).find((x) => x.turn === i) || { news: [] };
    const m = sc.masthead;
    const dec = state.mode === 'proiektorea';
    const easy = state.level === 'erraza';
    const idx = sc.assets[0];

    let alert = '';
    if (turnCfg.extra) {
      const al = turnCfg.alertAsset || idx;
      const raw = (d) => +(D.series.find((r) => r.asset === al && r.date === d)?.price);
      const ref = turnCfg.refDate && raw(turnCfg.refDate) ? turnCfg.refDate : null;
      const fall = ref ? raw(date) / raw(ref) - 1 : data.price[al][i] / data.price[al][i - 1] - 1;
      const txt = ref ? t('extra.textPeak', { asset: assetName(al), change: pct(fall), date: fdate(ref) }) : t('extra.text', { asset: assetName(al), change: pct(fall) });
      alert = `<div class="alert" role="alert"><strong>${esc(t('extra.title'))}</strong>
        <span>${esc(txt)}</span>
        ${state.options.countdown ? `<span class="count" id="count" aria-live="off" role="timer">60</span><small class="count-rule">${esc(t('extra.timeout.rule'))}</small>` : ''}</div>`;
    }

    // Lehen txanda gidatua: 1. iragarri, 2. erabaki (3. azaldu ebazpenean).
    const guided = state.options.guided && i === 0;
    const pred = G.pending.pred || {};
    const predQ = (key, label) => `<fieldset class="pred-q"><legend id="pred-l-${key}">${esc(label)}</legend>
      <div class="seg" role="radiogroup" aria-labelledby="pred-l-${key}">${['up', 'flat', 'down'].map((v) => `<label class="seg-o${pred[key] === v ? ' on' : ''}"><input type="radio" name="pred-${key}" value="${v}" data-field="pred" data-q="${key}" ${pred[key] === v ? 'checked' : ''}>${esc(t('dir.' + v + '.cap'))}</label>`).join('')}</div></fieldset>`;
    const guideTop = guided ? `<div class="guide">
        <p class="step"><span>1</span>${esc(t('guide.s1'))}</p>
        <p class="note">${esc(t('guide.s1.lead'))}</p>
        ${predQ('index', t('pred.index', { asset: assetName(idx), date: fdate(data.dates[1]) }))}
        ${predQ('real', t('pred.real', { date: fdate(data.dates[1]) }))}
      </div>
      <p class="step"><span>2</span>${esc(t('guide.s2'))}</p>` : '';

    const hints = easy ? `<ul class="hints">
        <li>${esc(t('hint.buybase'))}</li>
        <li>${esc(t('hint.sellbase'))}</li>
      </ul>` : '';
    // Informazio ekonomiko osagarria: txanda honetara arteko datuak bakarrik.
    const idxCh = i > 0 ? data.price[idx][i] / data.price[idx][i - 1] - 1 : null;
    // KPIa eta tasa: data honetan argitaratuta zegoen azken datua (data.known), ez gero kalkuluan erabiltzen dena.
    const kn = data.known[i], knPrev = i > 0 ? data.known[i - 1] : null;
    const knPeriod = (p) => (/^\d{4}$/.test(p) ? t('turn.data.yearAvg', { year: yr(p) }) : /^\d{4}-\d\d$/.test(p) ? fdate(p + '-01', 'month') : '');
    const cpiNew = knPrev && kn.cpiMonth !== knPrev.cpiMonth;
    const strip = `<aside class="datastrip" aria-labelledby="ds-h"><h3 id="ds-h">${esc(t('turn.data'))}</h3><dl>
        <div><dt>${esc(t('turn.data.rate'))}</dt><dd>${esc(E.formatPct(kn.rate / 100, 1))}</dd>${kn.ratePeriod ? `<small>${esc(t('turn.data.last', { period: knPeriod(kn.ratePeriod) }))}</small>` : ''}</div>
        ${idxCh != null ? `<div><dt>${esc(t('turn.data.index', { asset: assetName(idx) }))}</dt><dd class="${sgnCls(idxCh)}">${esc(arrowPct(idxCh))}</dd></div>` : ''}
        ${easy && knPrev ? `<div><dt>${esc(t('turn.data.cpi'))}</dt><dd>${cpiNew ? esc(pct(kn.cpi / knPrev.cpi - 1)) : '–'}</dd><small>${esc(cpiNew ? t('turn.data.cpiFrom', { from: knPeriod(knPrev.cpiMonth), to: knPeriod(kn.cpiMonth) }) : t('turn.data.cpiNone'))}</small></div>` : ''}
      </dl></aside>`;

    afterHooks.push(updateEstimates);
    if (turnCfg.extra && state.options.countdown) afterHooks.push(startCountdown);
    const [main, ...rest] = tn.news;

    return shell(`<div class="turn ${eraCls(sc)}">
      <section class="newsdesk" aria-labelledby="news-h">
        <div class="paper">
          <div class="mast"><span class="mast-name">${esc(m.name)}</span><span class="mast-date">${esc(fdate(date))}</span></div>
          <div class="mast-sub"><span>${esc(t('turn.counter', { n: String(i + 1), total: String(data.dates.length - 1) }))}${turnCfg.extra ? ` · <strong>${esc(t('extra.badge'))}</strong>` : ''}</span><span>${esc(t(easy ? 'turn.easy.note' : 'turn.hard.note'))}</span></div>
          <div class="news-h"><h2 id="news-h">${esc(t('turn.news'))}</h2></div>
          ${alert}
          ${main ? newsHTML(main, state.level, true) : ''}
          <div class="news-sec">${rest.map((n) => newsHTML(n, state.level)).join('')}</div>
          ${strip}
        </div>
      </section>
      <section class="desk" aria-labelledby="dec-h">
        <h2 id="dec-h">${esc(t('turn.decisions'))}</h2>
        ${guideTop}
        <div class="acards">
          ${sc.assets.map(assetCard).join('')}
        </div>
        <div class="desk-sec">
          <div class="cashrow"><h3 style="margin:0"><span class="dot" style="background:${assetColor('gordailua')}" aria-hidden="true"></span> ${esc(assetName('gordailua'))}</h3><strong id="cash-now">${esc(money(state.cash, date))}</strong></div>
          <p class="note" style="margin:0">${esc(t('turn.rate', { rate: E.formatPct(kn.rate / 100, 1) }))} · <span id="cash-after" aria-live="polite"></span></p>
        </div>
        <section class="desk-sec" aria-labelledby="pf-h"><h3 id="pf-h">${esc(t('turn.portfolio'))}</h3><div id="donut">${donutHTML()}</div></section>
        ${hints}
        ${guided ? `<p class="step"><span>✎</span>${esc(t('guide.s2b'))}</p>` : ''}
        <label class="field reason desk-sec" for="f-reason"><span>${esc(dec ? t('turn.reason.group') : t('turn.reason'))}${state.options.reasonRequired || guided ? ` <small>(${esc(t('turn.required'))})</small>` : ''}</span>
          <small id="reason-help">${esc(t('turn.reason.q'))}</small>
          <textarea id="f-reason" rows="4" maxlength="400" data-field="reason" aria-describedby="reason-help draft-msg" placeholder="${esc(t('turn.reason.ph'))}">${esc(G.pending.reason)}</textarea>
          <small id="draft-msg" aria-live="polite"></small></label>
        <section class="summary" aria-labelledby="sum-h">
          <div id="sum" aria-live="polite">${summaryHTML()}</div>
          <p class="err" id="turn-err" role="alert"></p>
          <button class="btn primary big" data-act="submit" id="submit-btn">${esc(t(i === data.dates.length - 2 ? 'turn.submit.last' : 'turn.submit'))}</button>
        </section>
      </section>
    </div>`, { flow: [3, 4] });
  }

  function updateEstimates() {
    if (!G || G.view !== 'txanda') return;
    const { sc, data, state } = G;
    const date = data.dates[state.turn];
    const pv = E.previewOrders(state, sc, data, currentOrders());
    for (const a of sc.assets) {
      const el = document.getElementById(`est-${a}`);
      if (!el) continue;
      const l = pv.lines.find((x) => x.asset === a);
      el.textContent = !l ? '' : l.error ? t('err.' + l.error) : t(l.side === 'buy' ? 'turn.estimate.buy' : 'turn.estimate.sell', { amount: money(l.amount, date), commission: money(l.commission, date) });
      el.classList.toggle('bad', !!l?.error);
    }
    const ca = document.getElementById('cash-after');
    if (ca) ca.textContent = currentOrders().length ? t('turn.cashAfter', { amount: money(Math.max(0, pv.cash), date) }) : '';
    const err = document.getElementById('turn-err');
    if (err && (pv.error === 'buyOver' || err.dataset.k === 'buyOver')) { err.textContent = pv.error === 'buyOver' ? t('err.buyOver') : ''; err.dataset.k = pv.error === 'buyOver' ? 'buyOver' : ''; }
    else if (err && err.dataset.k === 'orderFix' && !pv.lines.some((l) => l.error)) { err.textContent = ''; err.dataset.k = ''; }
    const dn = document.getElementById('donut');
    if (dn) dn.innerHTML = donutHTML();
    const sm = document.getElementById('sum');
    if (sm) sm.innerHTML = summaryHTML();
  }

  // Zirriborroa: txandako aginduak eta arrazoia gordetzen dira, glosarioa kontsultatu edo orria berriz kargatu arren ez galtzeko.
  let draftTimer = null;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      draftTimer = null;
      save();
      const m = document.getElementById('draft-msg');
      if (m && G.pending.reason) m.textContent = t('turn.draft.saved');
    }, 400);
  }
  // Orria itxi edo berriz kargatzen bada gordetze-tartean, zirriborroa berehala gorde.
  function flushDraft() { if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; if (G) save(); } }
  window.addEventListener('pagehide', flushDraft);
  window.addEventListener('beforeunload', flushDraft);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDraft(); });

  let submitting = false;
  function submitTurn(timeout) {
    if (submitting) return;
    const { sc, data } = G;
    const err = document.getElementById('turn-err');
    let reason = G.pending.reason.trim();
    if (timeout && !reason) reason = t('extra.timeout.reason');
    const guided = G.state.options.guided && G.state.turn === 0;
    const pred = G.pending.pred || {};
    if (!timeout && guided && (!pred.index || !pred.real)) { err.textContent = t('err.pred'); document.querySelector('.guide input')?.focus(); return; }
    if (!timeout && (G.state.options.reasonRequired || guided) && !reason) { err.textContent = t('err.reason'); document.getElementById('f-reason')?.focus(); return; }
    let orders = currentOrders();
    const pv = E.previewOrders(G.state, sc, data, orders);
    // Denbora amaitzean txanda beti ixten da: baliozko aginduak egiten dira; baliogabeak badira (erosketak % 100 baino gehiago), ezer ez.
    // Agindu bat ezin bada egin (komisioa ordaintzeko txikiegia, saltzeko ezer ez), ez berretsi: zati bat bakarrik egingo litzateke.
    const badLine = pv.lines.find((l) => l.error);
    if (!timeout && pv.error !== 'buyOver' && badLine) {
      err.textContent = t('err.orderFix', { asset: assetName(badLine.asset), why: t('err.' + badLine.error) }); err.dataset.k = 'orderFix';
      const c = document.getElementById(`ac-${badLine.asset}`);
      (c?.querySelector('input[type="range"]:not([hidden])') || c?.querySelector('input:checked'))?.focus();
      return;
    }
    if (pv.error === 'buyOver') {
      if (!timeout) { err.textContent = t('err.buyOver'); return; }
      orders = [];
      reason = `${G.pending.reason.trim()} ${t('extra.timeout.invalid')}`.trim();
    }
    submitting = true;
    const btn = document.getElementById('submit-btn');
    if (btn) { btn.disabled = true; btn.textContent = t('turn.submitting'); }
    try {
      let s = E.applyDecisions(G.state, sc, data, orders, reason);
      if (guided) s.decisions[s.decisions.length - 1].prediction = { index: pred.index, real: pred.real };
      s = E.closeTurn(s, sc, data);
      G.state = s;
      G.pending = { orders: {}, reason: '' };
      G.view = 'ebazpena';
      save();
      render();
    } finally { submitting = false; }
  }

  let timerId = null;
  function clearTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function startCountdown() {
    clearTimer();
    const turn = G.state.turn;
    if (!G.deadline || G.deadlineTurn !== turn) { G.deadline = Date.now() + 60000; G.deadlineTurn = turn; save(); }
    const el = document.getElementById('count');
    // true itzultzen du txanda itxi denean (edo jada ez gaudenean txanda horretan): orduan ez da tenporizadorerik programatzen.
    const tick = () => {
      if (G.view !== 'txanda' || G.state.turn !== turn || route() !== 'simulazioa') { clearTimer(); return true; }
      const left = Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000));
      if (el) el.textContent = String(left);
      if (left <= 0) { clearTimer(); submitTurn(true); return true; }
      return false;
    };
    if (tick()) return;
    timerId = setInterval(tick, 500);
  }

  // ---------- Ebazpena ----------
  const benchCache = {};
  const benchFor = (sc) => (benchCache[sc.id] = benchCache[sc.id] || E.benchmarks(sc, dataFor(sc)));
  /** Datuak taula gisa (grafikoen testu-baliokidea). */
  function chartTable(dates, series, fmt) {
    return `<details class="chart-table"><summary>${esc(t('chart.table'))}</summary><div class="scroll"><table><thead><tr><th>${esc(t('rep.col.date'))}</th>${series.map((x) => `<th class="num">${esc(x.name)}</th>`).join('')}</tr></thead><tbody>
      ${dates.map((d, k) => `<tr><td>${esc(fdate(d, 'month'))}</td>${series.map((x) => `<td class="num">${x.values[k] == null ? '–' : esc(fmt(x.values[k]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  }
  const legendHTML = (series) => `<ul class="legend">${series.map((x) => `<li><span class="ln${x.dash ? ' dash' : ''}" style="border-color:${x.color}" aria-hidden="true"></span>${esc(x.name)}</li>`).join('')}</ul>`;

  // «Indizea erosi eta mantendu», dibidenduak gordailura (ikaslearen lehenetsitako aukera).
  const bhCache = {};
  function bhNoReinvest(sc, data) {
    if (!bhCache[sc.id]) { const s = E.simulate(sc, data, [{ asset: sc.assets[0], side: 'buy', pct: 100 }], { reinvest: false }); bhCache[sc.id] = E.report(s, sc, data); }
    return bhCache[sc.id];
  }
  /** Jaitsiera txanden datetan bakarrik neurtzen da. Txanda berezi batek gailur bat erreferentzia badu, adibide zehatza. */
  function ddNote(sc, data) {
    const tu = sc.turns.find((x) => x.extra && x.refDate);
    if (tu) {
      const al = tu.alertAsset || sc.assets[0];
      const raw = (d) => +(D.series.find((x) => x.asset === al && x.date === d)?.price);
      const a = raw(tu.refDate), b = raw(tu.date);
      if (a > 0 && b > 0) return t('rep.dd.note.peak', { asset: assetName(al), change: pct(b / a - 1), from: fdate(tu.refDate), to: fdate(tu.date) });
    }
    return t('rep.dd.note');
  }
  function thinkQuestion(chNom, chReal, conc, j) {
    if (chNom == null) return 'think.risk';
    if (chNom > 0 && chReal <= 0) return 'think.richer';
    if (chNom < -0.02) return 'think.badresult';
    if (conc >= 0.6) return 'think.risk';
    if (chNom > 0.05) return 'think.luck';
    return ['think.info', 'think.diff'][j % 2];
  }

  function renderResolution() {
    const { sc, data, state } = G;
    const j = state.turn, i = j - 1;
    const h0 = state.decisions[state.decisions.length - 1];
    const h1 = state.history[j];
    const tn = (D.news[sc.id] || []).find((x) => x.turn === i);
    // Aldiaren hasieran zorroak 0 balio badu (dena galduta), aldiaren errentagarritasuna ezin da kalkulatu.
    const calc = h0.after.total > 0;
    const chNom = calc ? h1.total / h0.after.total - 1 : null;
    const real0 = E.realValue(h0.after.total, data, i), real1 = E.realValue(h1.total, data, j);
    const chReal = calc ? real1 / real0 - 1 : null;
    const cum = h1.total / sc.capital - 1;
    const cumReal = real1 / sc.capital - 1;
    const changes = sc.assets.filter((a) => data.price[a][i] > 0).map((a) => ({ a, c: data.price[a][j] / data.price[a][i] - 1 }));
    const maxAbs = Math.max(...changes.map((x) => Math.abs(x.c)), 0.01);
    const bars = changes.map(({ a, c }) => `<div class="brow"><span class="bname">${esc(assetName(a))}</span>
      <span class="btrack" aria-hidden="true"><span class="bar ${c >= 0 ? 'pos' : 'neg'}" style="width:${(Math.abs(c) / maxAbs * 50).toFixed(2)}%"></span></span>
      <span class="bval ${sgnCls(c)}">${esc(arrowPct(c))}</span></div>`).join('');
    // Konparazioa: zure zorroa, indizea erosi eta mantendu, gordailua eta inflazioa; denak hasierako kapital beretik, data berdinetan.
    const bm = benchFor(sc);
    const dates = data.dates.slice(0, j + 1);
    const b100 = (arr) => arr.slice(0, j + 1).map((v) => v / sc.capital * 100);
    const series = [
      { name: t('rep.buyhold'), color: assetColor(sc.assets[0]), values: b100(bm.buyHold), width: 2 },
      { name: t('rep.deposit'), color: '#7b8798', values: b100(bm.deposit), width: 2 },
      { name: t('rep.inflation'), color: 'var(--down)', values: b100(bm.inflation), width: 2, dash: true },
      { name: t('rep.you'), color: 'var(--navy)', values: state.history.slice(0, j + 1).map((h) => h.total / sc.capital * 100), width: 3.5 }
    ];
    CHARTS.period = lineChart(dates, series, { base: 100, extra: sc.turns.map((x) => !!x.extra) });
    const isEnd = state.finished;
    const conc = h0.after.total > 0 ? Math.max(0, ...Object.values(h0.after.values).map((v) => v / h0.after.total)) : 0;
    // Aldaketa zatika: prezioa, dibidenduak/interesak, komisioak.
    const bd = E.periodBreakdown(state, sc, data, i);
    const dj = data.dates[j];
    const sCell = (v, neg) => { const x = neg ? -v : v; return `<td class="num ${x > 0 ? 'up' : x < 0 ? 'down' : 'muted'}">${x ? esc(smoney(x, dj)) : '–'}</td>`; };
    const bdRows = bd ? bd.rows.map((r) => `<tr><td><span class="dot" style="background:${assetColor(r.asset)}"></span> ${esc(assetName(r.asset))}</td>${sCell(r.price)}${sCell(r.dividends)}${sCell(r.commission, true)}${sCell(r.net)}</tr>`).join('')
      + `<tr><td><span class="dot" style="background:${assetColor('gordailua')}"></span> ${esc(assetName('gordailua'))}</td><td class="num muted">–</td>${sCell(bd.interest)}<td class="num muted">–</td>${sCell(bd.interest)}</tr>`
      + `<tr class="tot"><td>${esc(t('reso.bd.total'))}</td>${sCell(bd.totals.price)}${sCell(bd.totals.dividends + bd.totals.interest)}${sCell(bd.totals.commission, true)}${sCell(bd.totals.net)}</tr>` : '';
    const bdHTML = bd ? `<div class="bd">
        <h2>${esc(t('reso.bd.title'))}</h2>
        <p class="note">${esc(t('reso.bd.lead'))}</p>
        <div class="scroll"><table class="stack bd-t"><thead><tr><th>${esc(t('reso.bd.col.asset'))}</th><th class="num">${esc(t('reso.bd.col.price'))}</th><th class="num">${esc(t('reso.bd.col.income'))}</th><th class="num">${esc(t('reso.bd.col.comm'))}</th><th class="num">${esc(t('reso.bd.col.net'))}</th></tr></thead><tbody>${bdRows}</tbody></table></div>
        <p class="bd-sum">${esc(bd.rows.length ? t('reso.bd.sum', { net: smoney(bd.totals.net, dj), price: smoney(bd.totals.price, dj), income: smoney(bd.totals.dividends + bd.totals.interest, dj), comm: smoney(-bd.totals.commission, dj) }) : t('reso.bd.empty'))}</p>
        ${bd.totals.dividends > 0 ? `<p class="note">${esc(t('reso.bd.divnote', { where: h1.reinvested ? t('reso.reinvested').toLowerCase() : t('reso.tocash').toLowerCase() }))}</p>` : ''}
      </div>` : '';
    // 3. urratsa: iragarpenak eta gertatutakoa, eta azalpena.
    const cp = j === 1 && state.options.guided ? E.checkPrediction(state, sc, data) : null;
    const d0 = state.decisions.find((x) => x.turn === 0);
    const predRow = (k, label) => {
      const x = cp[k]; const ok = x.said === x.actual;
      return `<li><span>${esc(t('res.' + k, { asset: label, said: t('dir.' + x.said), change: pct(x.change), actual: t('dir.' + x.actual) }))}</span>
        <span class="verdict ${ok ? 'ok' : 'no'}">${esc(t(ok ? 'res.ok' : 'res.no'))}</span></li>`;
    };
    const guide3 = cp ? `<div class="guide wide">
        <p class="step"><span>3</span>${esc(t('guide.s3'))}</p>
        <ul class="pred-res">${predRow('index', assetName(sc.assets[0]))}${predRow('real')}</ul>
        <p class="note">${esc(t('res.note'))}</p>
        <h3>${esc(t('calc.title'))}</h3>
        <ol class="calc">
          <li>${esc(t('calc.nominal', { start: money(cp.start, data.dates[0]), end: money(cp.end, data.dates[j]), change: pct(cp.nominalChange) }))}</li>
          <li>${esc(t('calc.prices', { change: pct(cp.priceChange), needed: money(cp.needed, data.dates[j]) }))}</li>
          <li><strong>${esc(t('calc.real', { change: pct(cp.realChange), end: money(cp.end, data.dates[j]), endReal: realMoney(cp.endReal, sc) }))}</strong></li>
        </ol>
        <label class="field" for="f-explain"><span>${esc(t('guide.explain'))} *</span>
          <textarea id="f-explain" rows="3" maxlength="400" data-field="explain" placeholder="${esc(t('guide.explain.ph'))}">${esc(d0?.explanation || '')}</textarea></label>
        <p class="err" id="reso-err" role="alert"></p>
      </div>` : '';
    const euroNow = E.isEuro(sc, data.dates[j]) && !E.isEuro(sc, data.dates[i]);
    const kpi = (cls, label, val, vcls, sub) => `<div class="kpi ${cls}"><span>${esc(label)}</span><strong class="${vcls || ''}">${esc(val)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    return shell(`<section class="band reso ${eraCls(sc)}">
      <header class="reso-head">
        <p class="kicker">${esc(t('reso.period', { from: fdate(data.dates[i], 'month'), to: fdate(data.dates[j], 'month') }))}</p>
        <h1>${esc(t('reso.title2'))}</h1>
      </header>
      ${guide3}
      <p class="kgroup">${esc(t('reso.k.turn'))}</p>
      <div class="kgrid">
        ${kpi('turnk', t('reso.k.before'), money(h0.after.total, data.dates[i]))}
        ${kpi('turnk', t('reso.k.after'), money(h1.total, dj))}
        ${kpi('turnk', t('reso.k.gain'), smoney(h1.total - h0.after.total, dj), sgnCls(chNom))}
        ${kpi('turnk', t('reso.k.ret'), calc ? arrowPct(chNom) : t('reso.k.na'), calc ? sgnCls(chNom) : 'muted', calc ? t('reso.k.ret.sub') : t('reso.k.na.sub'))}
        ${kpi('turnk', t('reso.k.real'), calc ? arrowPct(chReal) : t('reso.k.na'), calc ? sgnCls(chReal) : 'muted', calc ? t('reso.realexpl') : t('reso.k.na.sub'))}
      </div>
      <p class="kgroup">${esc(t('reso.k.cum'))}</p>
      <div class="kgrid">
        ${kpi('cumk', t('reso.k.cumret'), arrowPct(cum), sgnCls(cum), t('reso.k.cumret.sub', { cap: money(sc.capital, data.dates[0]) }))}
        ${kpi('cumk', t('reso.k.cumreal'), arrowPct(cumReal), sgnCls(cumReal), t('reso.k.cumreal.sub', { real: realMoney(real1, sc), unit: realUnit(sc) }))}
      </div>
      <div class="reso-grid">
        <div>
          <section class="card" aria-labelledby="cmp-h">
            <h2 id="cmp-h">${esc(t('reso.cmp'))}</h2>
            <div class="fig" data-chart="period"><svg role="img" aria-label="${esc(t('reso.cmp.aria'))}"></svg></div>
            ${legendHTML(series)}
            <p class="note">${esc(t('reso.cmp.note'))}</p>
            ${chartTable(dates, series, (v) => E.formatNumber(v, 1))}
          </section>
          ${bdHTML ? `<div class="card bd">${bdHTML.replace('<div class="bd">', '<div>')}</div>` : ''}
        </div>
        <div>
          <section class="story" aria-labelledby="story-h">
            <h2 id="story-h">${esc(t('reso.story'))}</h2>
            <p class="kicker">${esc(t('reso.story.facts'))}</p>
            <p class="reveal">${esc(tn?.reveal || '')}</p>
            <p class="note">${esc(t('reso.story.note'))}</p>
          </section>
          <h2>${esc(t('reso.assets'))}</h2>
          <div class="bars">${bars}</div>
          ${euroNow ? `<p class="euro">${esc(t('reso.euro'))}</p>` : ''}
          <aside class="think" aria-labelledby="think-h"><h2 id="think-h">${esc(t('think.title'))}</h2><p>${esc(t(thinkQuestion(chNom, chReal, conc, j)))}</p></aside>
          <button class="btn primary big next" data-act="next">${esc(isEnd ? t('reso.toReport') : t('reso.next'))}</button>
        </div>
      </div>
    </section>`, { flow: 5 });
  }

  // ---------- Txostena ----------
  function orderText(o, date) {
    return t(o.side === 'buy' ? 'order.buy' : 'order.sell', { asset: assetName(o.asset), pct: pctU(o.pct / 100), amount: money(o.amount, date) });
  }

  const SPREAD_COLOR = '#0ea5c6';
  /** Ebaluazio-errubrika: irizpide bakoitzeko hiru maila eta non begiratu. */
  function rubricTable() {
    const crit = ['data', 'infl', 'risk', 'refl'];
    const lv = ['1', '2', '3'];
    return `<div class="scroll"><table class="rubric stack"><thead><tr><th>${esc(t('rub.col.crit'))}</th>${lv.map((l) => `<th>${esc(t('rub.lv.' + l))}</th>`).join('')}</tr></thead><tbody>
      ${crit.map((c) => `<tr><td><strong>${esc(t('rub.' + c))}</strong><br><small>${esc(t('rub.' + c + '.where'))}</small></td>${lv.map((l) => `<td>${esc(t('rub.' + c + '.' + l))}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
  }

  function renderReport() {
    const { sc, data, state } = G;
    const r = E.report(state, sc, data);
    const n = data.dates.length - 1;
    const end = data.dates[n];
    const dv = E.diversification(state, sc, data);
    const rows = [
      { k: 'you', name: t('rep.you'), v: r.final, real: r.realAnnual, nom: r.nominalAnnual, color: 'var(--navy)' },
      { k: 'bh', name: t('rep.buyhold'), v: r.benchmarks.buyHold.final, real: r.benchmarks.buyHold.realAnnual, nom: r.benchmarks.buyHold.nominalAnnual, color: assetColor(sc.assets[0]) },
      // Erreferentziak dibidenduak berrinbertitzen ditu; ikasleak ez badu berrinbertitu, aldaera hori ere erakutsi.
      ...(state.options.reinvest ? [] : [(() => { const b2 = bhNoReinvest(sc, data); return { k: 'bh2', name: t('rep.buyhold.cash'), v: b2.final, real: b2.realAnnual, nom: b2.nominalAnnual, color: assetColor(sc.assets[0]) }; })()]),
      { k: 'dep', name: t('rep.deposit'), v: r.benchmarks.deposit.final, real: r.benchmarks.deposit.realAnnual, nom: r.benchmarks.deposit.nominalAnnual, color: '#7b8798' },
      { k: 'inf', name: t('rep.inflation'), v: r.benchmarks.inflation.final, real: 0, nom: r.benchmarks.inflation.nominalAnnual, color: 'var(--down)' }
    ];
    const maxV = Math.max(...rows.map((x) => x.v));
    const cmp = rows.map((x) => `<div class="crow${x.k === 'you' ? ' me' : ''}"><span class="cname">${esc(x.name)}</span>
      <span class="ctrack"><span class="cbar" style="width:${(x.v / maxV * 100).toFixed(1)}%;background:${x.color}"></span></span>
      <span class="cval">${esc(money(x.v, end))}</span><span class="creal ${sgnCls(x.real)}">${esc(arrowPct(x.real))}</span></div>`).join('');
    CHARTS.report = () => '';
    // Eta dirua banatu izan bazenu? Zure zorroa, zorro banatua eta aktibo bakarreko muturrak.
    const pp = (x) => t('div.pp', { n: E.formatNumber(Math.abs(x) * 100, 1) });
    const ddRow = (name, x, cls) => `<tr class="${cls || ''}"><td>${name}</td><td class="num">${esc(money(x.final, end))}</td><td class="num ${sgnCls(x.realAnnual)}">${esc(arrowPct(x.realAnnual))}</td><td class="num down">${esc(pct(x.drawdown.value))}</td></tr>`;
    const me = { final: r.final, realAnnual: r.realAnnual, drawdown: r.drawdown };
    const divRows = ddRow(esc(t('rep.you')), me, 'me')
      + ddRow(`<span class="dot" style="background:${SPREAD_COLOR}"></span> ${esc(t('div.spread'))}`, dv.spread)
      + ddRow(`<span class="dot" style="background:${assetColor(dv.best.asset)}"></span> ${esc(t('div.best', { asset: assetName(dv.best.asset) }))}`, dv.best)
      + ddRow(`<span class="dot" style="background:${assetColor(dv.worst.asset)}"></span> ${esc(t('div.worst', { asset: assetName(dv.worst.asset) }))}`, dv.worst);
    const noStocks = dv.avgEquity < 0.01;
    const concl = [];
    if (!noStocks) {
      const dDD = r.drawdown.value - dv.spread.drawdown.value, dR = r.realAnnual - dv.spread.realAnnual;
      concl.push(t(dDD < -0.02 ? 'div.dd.worse' : dDD > 0.02 ? 'div.dd.better' : 'div.dd.same', { you: pct(r.drawdown.value), spread: pct(dv.spread.drawdown.value) }));
      concl.push(t(dR > 0.005 ? 'div.ret.better' : dR < -0.005 ? 'div.ret.worse' : 'div.ret.same', { diff: pp(dR) }));
    }
    concl.push(t(dv.worst.final <= 0 ? 'div.extremes.zero' : 'div.extremes', { best: assetName(dv.best.asset), bestReal: pct(dv.best.realAnnual), worst: assetName(dv.worst.asset), worstReal: pct(dv.worst.realAnnual), worstDD: pct(dv.worst.drawdown.value) }));
    const divHTML = `<h2>${esc(t('div.title'))}</h2>
      <p class="lead small">${esc(noStocks ? t('div.lead.none') : t('div.lead', { eq: pctU(dv.avgEquity) }))}</p>
      <div class="scroll"><table class="stack div-t"><thead><tr><th>${esc(t('div.col.port'))}</th><th class="num">${esc(t('rep.col.final'))}</th><th class="num">${esc(t('rep.col.real'))}</th><th class="num">${esc(t('div.col.dd'))}</th></tr></thead><tbody>${divRows}</tbody></table></div>
      <ul class="beh">${concl.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="note">${esc(t('div.note'))}</p>
      <p class="note">${esc(ddNote(sc, data))}</p>`;

    const b = r.behaviour;
    const beh = [];
    beh.push(t('beh.ops', { n: String(b.ops), commissions: money(b.commissions, end) }));
    const gb = E.gameBreakdown(state, sc, data);
    beh.push(t('beh.breakdown', { net: smoney(gb.net, end), price: smoney(gb.price, end), dividends: smoney(gb.dividends, end), interest: smoney(gb.interest, end), comm: smoney(-gb.commission, end) }));
    if (b.maxConc.asset) beh.push(t('beh.conc', { pct: pctU(b.maxConc.share), asset: assetName(b.maxConc.asset), date: fdate(data.dates[b.maxConc.turn], 'month') }) + (b.maxConc.share * 100 >= b.thresholds.concentration ? ' ' + t('beh.conc.high') : ''));
    for (const x of b.sellsAfterDrop) beh.push(t('beh.sellAfterDrop', { date: fdate(x.date, 'month'), asset: assetName(x.asset), change: pctU(Math.abs(x.change)) }));
    for (const x of b.buysAfterRise) beh.push(t('beh.buyAfterRise', { date: fdate(x.date, 'month'), asset: assetName(x.asset), change: pctU(x.change) }));
    if (!b.sellsAfterDrop.length) beh.push(t('beh.noSellAfterDrop', { pct: pctU(b.thresholds.drop / 100) }));
    if (!b.buysAfterRise.length) beh.push(t('beh.noBuyAfterRise', { pct: pctU(b.thresholds.rise / 100) }));

    const just = r.justifications.map((j) => `<tr>
      <td>${esc(fdate(j.date, 'month'))}</td>
      <td>${j.orders.length ? j.orders.map((o) => esc(orderText(o, j.date))).join('<br>') : esc(t('rep.hold'))}</td>
      <td>${j.reason ? `«${esc(j.reason)}»` : `<span class="muted">${esc(t('rep.noreason'))}</span>`}${j.prediction ? `<br><small>${esc(t('rep.pred', { index: t('dir.' + j.prediction.index), real: t('dir.' + j.prediction.real) }))}</small>` : ''}${j.explanation ? `<br><small>${esc(t('rep.explain'))}: «${esc(j.explanation)}»</small>` : ''}</td>
      <td>${j.portfolioChange != null ? `<span class="${j.portfolioChange >= 0 ? 'up' : 'down'}">${esc(t('rep.after.portfolio', { change: pct(j.portfolioChange) }))}</span>` : j.portfolioNA ? `<span class="muted">${esc(t('rep.after.portfolio', { change: t('reso.k.na').toLowerCase() }))}</span>` : ''}
        ${Object.entries(j.assetChanges).map(([a, c]) => `<br><small>${esc(assetName(a))}: <span class="${c >= 0 ? 'up' : 'down'}">${esc(pct(c))}</span></small>`).join('')}</td>
    </tr>`).join('');

    // Hausnarketa: bi erabaki, orduko informazioarekin epaituta.
    if (!state.reflection) { state.reflection = E.suggestReflection(state, sc, data).map((turn) => ({ turn, verdict: '', why: '' })); save(); }
    // Gordetako partida zaharrak: hutsik dagoen hutsune batek hautagarri ez den erabakia edo bikoiztua badu, beste bat esleitu.
    {
      const eligible = r.justifications.filter((y) => y.portfolioChange != null).map((y) => y.turn);
      const used = new Set();
      let fixed = false;
      for (const x of state.reflection) {
        const empty = !x.verdict && !String(x.why || '').trim();
        if (empty && (!eligible.includes(x.turn) || used.has(x.turn))) {
          const alt = E.suggestReflection(state, sc, data).concat(eligible).find((tn) => !used.has(tn) && !state.reflection.some((z) => z !== x && z.turn === tn));
          if (alt != null) { x.turn = alt; fixed = true; }
        }
        used.add(x.turn);
      }
      if (fixed) save();
    }
    const jByTurn = Object.fromEntries(r.justifications.map((j) => [j.turn, j]));
    const short = (j) => { const x = j.orders.length ? j.orders.map((o) => orderText(o, j.date)).join('; ') : t('rep.hold'); return x.length > 70 ? x.slice(0, 68) + '…' : x; };
    const reflSlot = (x, k) => {
      const j = jByTurn[x.turn];
      if (!j) return '';
      // Beste hutsuneko erabakia ezin da hemen berriz hautatu.
      const taken = new Set(state.reflection.filter((_, m) => m !== k).map((z) => z.turn));
      const opts = r.justifications.filter((y) => y.portfolioChange != null || y.turn === x.turn).map((y) => `<option value="${y.turn}" ${y.turn === x.turn ? 'selected' : ''} ${taken.has(y.turn) ? 'disabled' : ''}>${esc(fdate(y.date, 'month'))} · ${esc(short(y))}</option>`).join('');
      const v = (val, label) => `<label class="seg-o${x.verdict === val ? ' on' : ''}"><input type="radio" name="refl-v-${k}" value="${val}" data-field="refl-verdict" data-k="${k}" ${x.verdict === val ? 'checked' : ''}>${esc(label)}</label>`;
      return `<div class="refl card">
        <label class="field" for="refl-turn-${k}"><span>${esc(t('refl.pick', { n: String(k + 1) }))}</span><select id="refl-turn-${k}" data-field="refl-turn" data-k="${k}">${opts}</select></label>
        <div class="refl-card">
          <p><strong>${esc(t('rep.col.orders'))}:</strong> ${j.orders.length ? j.orders.map((o) => esc(orderText(o, j.date))).join('<br>') : esc(t('rep.hold'))}</p>
          <p><strong>${esc(t('rep.col.reason'))}:</strong> ${j.reason ? `«${esc(j.reason)}»` : `<span class="muted">${esc(t('rep.noreason'))}</span>`}</p>
          <p><strong>${esc(t('rep.col.after'))}:</strong> <span class="${j.portfolioChange == null ? 'muted' : j.portfolioChange >= 0 ? 'up' : 'down'}">${esc(t('rep.after.portfolio', { change: j.portfolioChange == null ? t('reso.k.na').toLowerCase() : pct(j.portfolioChange) }))}</span></p>
        </div>
        <fieldset class="pred-q"><legend id="refl-l-${k}">${esc(t('refl.q'))}</legend><div class="seg" role="radiogroup" aria-labelledby="refl-l-${k}">${v('keep', t('refl.keep'))}${v('change', t('refl.change'))}</div></fieldset>
        <label class="field" for="refl-why-${k}"><span>${esc(t('refl.why'))}</span>
          <textarea id="refl-why-${k}" rows="3" maxlength="500" data-field="refl-why" data-k="${k}" placeholder="${esc(t('refl.why.ph'))}">${esc(x.why)}</textarea></label>
      </div>`;
    };
    const reflHTML = state.reflection.length ? `<h3>${esc(t('refl.title'))}</h3>
      <p class="lead small">${esc(t('refl.lead'))}</p>
      <div class="refl-grid">${state.reflection.map(reflSlot).join('')}</div>` : '';
    const reflStatus = () => state.reflection.length && E.reflectionsDone(state) < state.reflection.length ? t('refl.todo') : '';
    const rubric = `<details class="rubric-d"><summary>${esc(t('rub.student'))}</summary>${rubricTable()}</details>`;
    const kpi = (label, val, vcls, sub) => `<div class="kpi"><span>${esc(label)}</span><strong class="${vcls || ''}">${esc(val)}</strong>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
    const totNom = r.final / sc.capital - 1, totReal = r.finalReal / sc.capital - 1;
    const repSeries = [
      { name: t('rep.buyhold'), color: assetColor(sc.assets[0]), values: r.series.buyHold.map((v) => v / sc.capital * 100) },
      { name: t('rep.deposit'), color: '#7b8798', values: r.series.deposit.map((v) => v / sc.capital * 100) },
      { name: t('rep.inflation'), color: 'var(--down)', values: r.series.inflation.map((v) => v / sc.capital * 100), dash: true },
      { name: t('div.spread'), color: SPREAD_COLOR, values: dv.spread.series.map((v) => v / sc.capital * 100), dash: true },
      { name: t('rep.you'), color: 'var(--navy)', values: r.series.portfolio.map((v) => v / sc.capital * 100), width: 3.5 }
    ];
    CHARTS.report = lineChart(data.dates, repSeries, { base: 100, extra: sc.turns.map((x) => !!x.extra) });

    return shell(`<section class="band report">
      <header class="rep-hero">
        <p class="kicker">${esc(t('flow.6'))}</p>
        <h1>${esc(t('rep.title2'))}</h1>
        <p class="lead">${esc(t('rep.lead', { alias: state.alias, nom: pct(r.nominalAnnual), real: pct(r.realAnnual), bh: pct(r.benchmarks.buyHold.realAnnual) }))}</p>
        <div class="kgrid">
          ${kpi(t('rep.k.start'), money(sc.capital, data.dates[0]))}
          ${kpi(t('rep.k.end'), money(r.final, end), '', t('rep.k.end.sub', { real: realMoney(r.finalReal, sc), unit: realUnit(sc) }))}
          ${kpi(t('rep.k.nom'), arrowPct(totNom), sgnCls(totNom), t('rep.k.year', { v: pct(r.nominalAnnual) }))}
          ${kpi(t('rep.k.real'), arrowPct(totReal), sgnCls(totReal), t('rep.k.year', { v: pct(r.realAnnual) }))}
          ${kpi(t('rep.drawdown'), pct(r.drawdown.value), r.drawdown.value < 0 ? 'down' : '', r.drawdown.at != null ? fdate(data.dates[r.drawdown.at], 'month') : '')}
        </div>
      </header>

      <section class="part" aria-labelledby="p1-h">
        <h2 id="p1-h"><span class="pn" aria-hidden="true">1</span>${esc(t('rep.part.money'))}</h2>
        <div class="rep-grid">
          <div class="card">
            <h3>${esc(t('rep.chart'))}</h3>
            <div class="fig" data-chart="report"><svg role="img" aria-label="${esc(t('rep.chart'))}"></svg></div>
            ${legendHTML(repSeries)}
            <p class="note">${esc(t('rep.chart.note'))}</p>
            ${chartTable(data.dates, repSeries, (v) => E.formatNumber(v, 1))}
          </div>
          <div class="card">
            <h3>${esc(t('rep.compare'))}</h3>
            <div class="cmp"><div class="crow head"><span></span><span></span><span>${esc(t('rep.col.final'))}</span><span>${esc(t('rep.col.real'))}</span></div>${cmp}</div>
            <p class="note">${esc(t(state.options.reinvest ? 'rep.buyhold.note.re' : 'rep.buyhold.note'))}</p>
            <p class="note">${esc(t('rep.inflation.note'))}</p>
          </div>
        </div>
        <div class="card" style="margin-top:var(--s4)">${divHTML.replace('<h2>', '<h3 style="margin-top:0">').replace('</h2>', '</h3>')}</div>
        <div class="card" style="margin-top:var(--s4)"><h3>${esc(t('rep.behaviour'))}</h3><ul class="beh">${beh.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      </section>

      <section class="part" aria-labelledby="p2-h">
        <h2 id="p2-h"><span class="pn" aria-hidden="true">2</span>${esc(t('rep.just'))}</h2>
        <p class="lead small">${esc(t('rep.just.lead'))}</p>
        <div class="scroll card" style="padding:var(--s2)"><table class="just stack"><thead><tr><th>${esc(t('rep.col.date'))}</th><th>${esc(t('rep.col.orders'))}</th><th>${esc(t('rep.col.reason'))}</th><th>${esc(t('rep.col.after'))}</th></tr></thead><tbody>${just}</tbody></table></div>
        <p class="note">${esc(t('rep.taxes'))}</p>
      </section>

      <section class="part learn" aria-labelledby="p3-h">
        <h2 id="p3-h"><span class="pn" aria-hidden="true">3</span>${esc(t('rep.part.learn'))}</h2>
        <p class="principle">${esc(t('rep.principle'))}<small>${esc(t('rep.principle.sub'))}</small></p>
        ${reflHTML}
        <h3 style="margin-top:var(--s5)">${esc(t('self.title'))}</h3>
        <p class="lead small">${esc(t('self.lead'))}</p>
        <div class="self">${selfEvalHTML(r, dv)}</div>
        <h3 style="margin-top:var(--s5)">${esc(t('badge.title'))}</h3>
        <p class="lead small">${esc(t('badge.lead'))}</p>
        <div id="badges">${badgesHTML(r, dv)}</div>
        ${rubric}
      </section>
      <p class="err no-print" id="refl-status" role="status">${esc(reflStatus())}</p>
      <div class="actions no-print">
        <button class="btn primary" data-act="export-json">${esc(t('rep.export.json'))}</button>
        <button class="btn" data-act="export-csv">${esc(t('rep.export.csv'))}</button>
        <button class="btn" data-act="print">${esc(t('rep.print'))}</button>
        <button class="btn ghost" data-act="new">${esc(t('rep.new'))}</button>
      </div>
      <div id="export-box" class="no-print"></div>
    </section>`, { flow: 6 });
  }

  // ---------- Autoebaluazioa eta aitorpenak (adierazle objektiboak bakarrik) ----------
  const SELF_DIMS = ['info', 'risk', 'reason', 'interp'];
  const words = (x) => String(x || '').trim().split(/\s+/).filter(Boolean).length;
  function selfIndicators(r, dv) {
    const { state, data } = G;
    const n = data.dates.length - 1;
    const ds = state.decisions;
    const withReason = ds.filter((d) => d.reason).length;
    const avgW = withReason ? Math.round(ds.reduce((x, d) => x + words(d.reason), 0) / withReason) : 0;
    const b = r.behaviour;
    return {
      info: t('self.ind.info', { n: String(withReason), total: String(n), w: String(avgW) }),
      risk: t('self.ind.risk', { conc: pctU(b.maxConc.share), dd: pct(r.drawdown.value), dds: pct(dv.spread.drawdown.value) }),
      reason: t('self.ind.reason', { ops: String(b.ops), s: String(b.sellsAfterDrop.length), bu: String(b.buysAfterRise.length) }),
      interp: t('self.ind.interp', { d: String(E.reflectionsDone(state)), n: String((state.reflection || []).length) })
    };
  }
  function selfEvalHTML(r, dv) {
    const ind = selfIndicators(r, dv);
    const se = G.state.selfEval || {};
    return SELF_DIMS.map((k) => `<fieldset class="self-row card"><div><legend><h3>${esc(t('self.' + k))}</h3></legend><p class="ind">${esc(t('self.ind'))}: <strong id="self-ind-${k}">${esc(ind[k])}</strong></p></div>
      <div class="lvls">${[1, 2, 3].map((l) => `<label><input type="radio" name="self-${k}" value="${l}" data-field="self" data-k="${k}" ${se[k] === l ? 'checked' : ''}><span><b>${esc(t('rub.lv.' + l))}</b>${esc(t(`self.${k}.${l}`))}</span></label>`).join('')}</div></fieldset>`).join('');
  }
  /** Aitorpenak: baldintza egiaztagarriak, errentagarritasunarekin zerikusirik gabe (docs/burtsa-lab.md). */
  function badgeChecks(r, dv) {
    const { state, sc } = G;
    const b = r.behaviour;
    const ds = state.decisions;
    const bought = new Set(state.ops.filter((o) => o.side === 'buy').map((o) => o.asset));
    const bhDD = E.maxDrawdown(r.series.buyHold).value;
    const refl = state.reflection || [];
    return [
      { k: 'critic', ok: ds.length > 0 && ds.every((d) => words(d.reason) >= 8) },
      { k: 'risk', ok: dv.avgEquity >= 0.3 && r.drawdown.value > bhDD },
      { k: 'prudent', ok: b.ops > 0 && !b.sellsAfterDrop.length && !b.buysAfterRise.length, vars: { drop: String(sc.thresholds?.drop ?? 15), rise: String(sc.thresholds?.rise ?? 20) } },
      { k: 'divers', ok: b.maxConc.share < 0.5 && bought.size >= 3 },
      { k: 'learner', ok: refl.length > 0 && E.reflectionsDone(state) === refl.length && refl.some((x) => x.verdict === 'change' && words(x.why) >= 8) }
    ];
  }
  const BADGE_ICON = {
    critic: '<circle cx="17" cy="17" r="8" fill="none" stroke="#e9b220" stroke-width="2.5"/><path d="M23 23l7 7" stroke="#e9b220" stroke-width="2.5" stroke-linecap="round"/>',
    risk: '<path d="M20 7l10 4v8c0 7-5 11-10 13-5-2-10-6-10-13v-8z" fill="none" stroke="#e9b220" stroke-width="2.5" stroke-linejoin="round"/>',
    prudent: '<circle cx="20" cy="20" r="11" fill="none" stroke="#e9b220" stroke-width="2.5"/><path d="M20 12v8l5 4" stroke="#e9b220" stroke-width="2.5" stroke-linecap="round" fill="none"/>',
    divers: '<path d="M20 9a11 11 0 1 0 11 11H20z" fill="none" stroke="#e9b220" stroke-width="2.5" stroke-linejoin="round"/><path d="M23 6a11 11 0 0 1 11 11H23z" fill="#e9b220"/>',
    learner: '<path d="M30 15a11 11 0 1 0 1 9" fill="none" stroke="#e9b220" stroke-width="2.5" stroke-linecap="round"/><path d="M31 8v7h-7" fill="none" stroke="#e9b220" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  function badgesHTML(r, dv) {
    return `<ul class="badges">${badgeChecks(r, dv).map((x) => `<li class="badge ${x.ok ? 'on' : 'off'}"><svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#111d31"/>${BADGE_ICON[x.k]}</svg>
      <div><h3>${esc(t('badge.' + x.k))}</h3><p>${esc(t('badge.' + x.k + '.cond', x.vars))}</p><span class="st">${esc(t(x.ok ? 'badge.got' : 'badge.notyet'))}</span></div></li>`).join('')}</ul>`;
  }

  function exportPayload() {
    const { sc, data, state } = G;
    return { format: 'burtsa-sim/1', scenarioId: sc.id, alias: state.alias, savedAt: new Date().toLocaleString('eu'), exportedAt: new Date().toISOString(), summary: E.summary(state, sc, data), state };
  }
  function opsCSV() {
    const { state, sc } = G;
    const u = sc.currency === 'EUR' ? 'zentimo' : 'pta';
    const head = `alias,txanda,data,aktiboa,eragiketa,ehunekoa,zenbatekoa_${u},komisioa_${u},arrazoia,iragarpena_indizea,iragarpena_ahalmena,azalpena,hausnarketa,hausnarketa_zergatia`;
    const rf = (turn) => (state.reflection || []).find((x) => x.turn === turn);
    const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const lines = state.decisions.flatMap((d) => (d.orders.length ? d.orders : [{ asset: '', side: 'hold', pct: 0, amount: 0, commission: 0 }]).map((o) =>
      [q(state.alias), d.turn + 1, d.date, q(o.asset ? assetName(o.asset) : ''), o.side, o.pct, o.amount, o.commission, q(d.reason), d.prediction?.index || '', d.prediction?.real || '', q(d.explanation), rf(d.turn)?.verdict || '', q(rf(d.turn)?.why)].join(',')));
    return [head, ...lines].join('\n');
  }
  // Claude-ko artefaktu gisa argitaratuta, deskargak plataformaren bidez; fitxategi lokalean, esteka arruntarekin.
  let dl = null;
  try { window.claude?.use?.('downloads').then((x) => { dl = x; }).catch(() => {}); } catch { /* */ }
  async function offerFile(name, text, mime) {
    let ok = true;
    try {
      if (dl) await dl.save({ filename: name, data: text });
      else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([text], { type: mime }));
        a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        if (window.self !== window.top) ok = false;
      }
    } catch { ok = false; }
    const box = document.getElementById('export-box');
    if (box) {
      box.innerHTML = `<details ${ok ? '' : 'open'}><summary>${esc(t('export.fallback', { name }))}</summary>
        <textarea readonly rows="6" id="export-text"></textarea>
        <button class="btn" data-act="copy-export">${esc(t('export.copy'))}</button> <span id="copy-msg" aria-live="polite"></span></details>`;
      document.getElementById('export-text').value = text;
    }
  }

  // ---------- Nola egin dugu ----------
  function renderHow() {
    // Partida bat martxan badago, haren eszenatokia; bestela, eskuragarri dauden guztiak.
    const scs = G?.sc ? [G.sc] : CAT.scenarios.filter((x) => x.available);
    const relCell = (m) => {
      if (!m) return '';
      const levels = ['egiaztatua', 'kalkulatua', 'hurbilekoa', 'proba'].filter((k) => m.counts?.[k]);
      return levels.map((k) => `<span class="rel r-${esc(k)}">${esc(t('rel.' + k))}${m.mixed ? ` (${m.counts[k]})` : ''}</span>`).join(' ');
    };
    const block = (sc) => {
      const data = dataFor(sc);
      const relRows = sc.assets.map((a) => `<tr><td>${esc(assetName(a))}</td><td>${relCell(data.meta[a])}</td><td>${esc(data.meta[a]?.source)}</td></tr>`).join('')
        + `<tr><td>${esc(t('how.cpi'))}</td><td>${relCell(data.macroMeta?.cpi)}</td><td>${esc(data.macroMeta?.cpi?.source)}</td></tr>`
        + `<tr><td>${esc(t('how.rate'))}</td><td>${relCell(data.macroMeta?.rate)}</td><td>${esc(data.macroMeta?.rate?.source)}</td></tr>`;
      // Indizearen eta KPIaren datu gordinak data bakoitzean (txandak + erreferentzia-datak).
      const idx = sc.assets[0];
      const detDates = [...new Set([...sc.turns.map((x) => x.date), ...sc.turns.map((x) => x.refDate).filter(Boolean)])].sort();
      const detRows = detDates.map((d) => {
        const r = D.series.find((x) => x.asset === idx && x.date === d);
        const m = D.macro.find((x) => x.date === d);
        return `<tr><td>${esc(fdate(d))}</td><td class="num">${r ? esc(E.formatNumber(+r.price, 2)) : '–'}</td><td>${r ? `<span class="rel r-${esc(r.reliability)}">${esc(t('rel.' + r.reliability))}</span>` : ''}</td><td>${esc(r?.source || '')}</td><td class="num">${m ? esc(E.formatNumber(+m.cpi, 3)) : '–'}</td><td>${esc(m?.cpi_month || '')}</td></tr>`;
      }).join('');
      return `<h2>${esc(t('how.reliability', { scen: sc.label }))}</h2>
      <div class="scroll"><table class="stack"><thead><tr><th>${esc(t('how.col.series'))}</th><th>${esc(t('how.col.rel'))}</th><th>${esc(t('how.col.source'))}</th></tr></thead><tbody>${relRows}</tbody></table></div>
      <h3>${esc(t('how.detail', { asset: assetName(idx) }))} · ${esc(sc.label)}</h3>
      <p class="note">${esc(sc.howNote || '')}</p>
      <div class="scroll"><table class="stack"><thead><tr><th>${esc(t('how.col.date'))}</th><th>${esc(t('how.col.points', { asset: assetName(idx) }))}</th><th>${esc(t('how.col.rel'))}</th><th>${esc(t('how.col.source'))}</th><th>${esc(t('how.col.cpi'))}</th><th>${esc(t('how.col.cpimonth'))}</th></tr></thead><tbody>${detRows}</tbody></table></div>`;
    };
    const src = D.sources.map((s) => `<tr><td><code>${esc(s.id)}</code></td><td>${esc(s.label)}</td><td>${esc(t('status.' + s.status))}</td><td>${esc(s.planned)}</td></tr>`).join('');
    const simp = T['how.simplifications'].split('|').map((x) => `<li>${esc(x)}</li>`).join('');
    return shell(`<section class="band doc">
      <button class="btn ghost back" data-act="back">${esc(t('nav.back'))}</button>
      <h1>${esc(t('how.title'))}</h1>
      <p class="lead">${esc(t('how.lead'))}</p>
      ${scs.map(block).join('')}
      <p class="note">${esc(t('how.rel.legend'))}</p>
      <h2>${esc(t('how.sources'))}</h2>
      <div class="scroll"><table class="stack"><thead><tr><th>${esc(t('how.col.id'))}</th><th>${esc(t('how.col.desc'))}</th><th>${esc(t('how.col.status'))}</th><th>${esc(t('how.col.planned'))}</th></tr></thead><tbody>${src}</tbody></table></div>
      <h2>${esc(t('how.model'))}</h2>
      <ul class="beh">${simp}</ul>
    </section>`, { sub: G ? undefined : '' });
  }

  // ---------- Hiztegia ----------
  const GCATS = ['guztiak', 'burtsa', 'ekonomia', 'arriskua', 'inbertsioa', 'finantzak'];
  const norm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  function glossCards(idp) {
    return D.glossary.map((g, gi) => ({ g, gi })).sort((a, b) => a.g.term.localeCompare(b.g.term, 'eu')).map(({ g, gi }) => `<li class="gcard card" data-cat="${esc(g.cat || '')}" data-s="${esc(norm(g.term + ' ' + g.def + ' ' + (g.ex || '')))}" id="${idp}-${gi}">
      <span class="gcat">${esc(t('gcat.' + (g.cat || 'guztiak')))}</span>
      <h3>${esc(g.term)}</h3>
      <p>${esc(g.def)}</p>
      ${g.ex ? `<p class="gex"><b>${esc(t('gloss.example'))}:</b> ${esc(g.ex)}</p>` : ''}
      ${g.more ? `<details><summary>${esc(t('gloss.more'))}</summary><p>${esc(g.more)}</p></details>` : ''}
    </li>`).join('');
  }
  function glossTools(idp) {
    return `<div class="gl-tools" data-gl="${idp}">
      <label class="gl-search" for="${idp}-q"><span class="sr">${esc(t('gloss.search.label'))}</span>${ICON.search}<input type="search" id="${idp}-q" data-field="gq" data-gl="${idp}" placeholder="${esc(t('gloss.search'))}" autocomplete="off" aria-controls="${idp}-list"></label>
      <div class="chips" role="group" aria-label="${esc(t('gloss.cats'))}">${GCATS.map((c) => `<button type="button" data-act="gcat" data-gl="${idp}" data-c="${c}" aria-pressed="${c === 'guztiak'}">${esc(t('gcat.' + c))}</button>`).join('')}</div>
      <p class="gcount" id="${idp}-count" aria-live="polite">${esc(t('gloss.count', { n: String(D.glossary.length) }))}</p>
    </div>`;
  }
  /** Bilaketa eta kategoria: DOMean bakarrik iragazten da (ez da berriz marrazten; fokua ez da galtzen). */
  function filterGloss(idp) {
    const q = norm(document.getElementById(`${idp}-q`)?.value || '').trim();
    const cat = document.querySelector(`[data-act="gcat"][data-gl="${idp}"][aria-pressed="true"]`)?.dataset.c || 'guztiak';
    let n = 0;
    for (const li of document.querySelectorAll(`#${idp}-list .gcard`)) {
      const ok = (cat === 'guztiak' || li.dataset.cat === cat) && (!q || li.dataset.s.includes(q));
      li.hidden = !ok;
      if (ok) n++;
    }
    const c = document.getElementById(`${idp}-count`);
    if (c) c.textContent = n ? t('gloss.count', { n: String(n) }) : t('gloss.none');
  }
  function renderGlossary() {
    return shell(`<section class="band doc">
      <p class="kicker">${esc(t('nav.glossary'))}</p>
      <h1>${esc(t('gloss.title'))}</h1>
      <p class="lead">${esc(t('gloss.lead'))}</p>
      ${G && !G.state.finished ? `<p class="row"><button class="btn dark" data-act="sim">${esc(t('gloss.back.game'))}</button></p>` : ''}
      ${glossTools('gp')}
      <ul class="gcards" id="gp-list">${glossCards('gp')}</ul>
    </section>`);
  }
  /** Partidan: alboko panela, partida utzi gabe kontsultatzeko. */
  function glossDrawer() {
    return `<aside class="drawer" id="drawer" role="dialog" aria-modal="false" aria-labelledby="drawer-h" hidden>
      <div class="drawer-h"><h2 id="drawer-h">${esc(t('nav.glossary'))}</h2><button class="btn" data-act="drawer-close">${esc(t('nav.close'))}</button></div>
      ${glossTools('gd')}
      <ul class="gcards" id="gd-list">${glossCards('gd')}</ul>
    </aside>`;
  }
  let drawerOpener = null;
  function openDrawer(opener, gi) {
    const d = document.getElementById('drawer');
    if (!d) { location.hash = '#hiztegia'; return; }
    drawerOpener = opener || null;
    d.hidden = false;
    document.querySelectorAll('[data-act="drawer"]').forEach((b) => b.setAttribute('aria-expanded', 'true'));
    if (gi != null) {
      const q = document.getElementById('gd-q'); if (q) q.value = '';
      filterGloss('gd');
      const el = document.getElementById(`gd-${gi}`);
      el?.scrollIntoView({ block: 'start' });
    }
    document.getElementById('gd-q')?.focus();
  }
  function closeDrawer() {
    const d = document.getElementById('drawer');
    if (!d || d.hidden) return;
    d.hidden = true;
    document.querySelectorAll('[data-act="drawer"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    drawerOpener?.focus();
  }

  // ---------- Laguntza ----------
  function renderHelp() {
    const faq = T['help.faq'].split('||').map((x) => x.split('|')).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('');
    return shell(`<section class="band doc">
      <p class="kicker">${esc(t('nav.help'))}</p>
      <h1>${esc(t('help.title'))}</h1>
      <p class="lead">${esc(t('help.lead'))}</p>
      <h2>${esc(t('help.flow'))}</h2>
      <ol class="moments6">${FLOW.map((k, n) => `<li class="card"><h3>${esc(t(k))}</h3><p>${esc(t('help.flow.' + (n + 1)))}</p></li>`).join('')}</ol>
      <h2>${esc(t('help.controls'))}</h2>
      <ul class="beh">${T['help.controls.items'].split('|').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h2>${esc(t('help.faq.title'))}</h2>
      <div class="faq">${faq}</div>
      <h2>${esc(t('help.more'))}</h2>
      <div class="linkcards">
        <a class="card" href="#hiztegia"><strong>${esc(t('nav.glossary'))}</strong><span>${esc(t('help.more.gloss'))}</span></a>
        <a class="card" href="#nola-egin-dugu"><strong>${esc(t('nav.how'))}</strong><span>${esc(t('help.more.how'))}</span></a>
        <a class="card" href="#irakaslea"><strong>${esc(t('nav.teacher'))}</strong><span>${esc(t('help.more.teacher'))}</span></a>
      </div>
    </section>`);
  }

  // ---------- Irakaslearen panela ----------
  let classRows = store.get(CLASS_KEY) || [];
  let teacherScen = '1990';

  /** Inportatutako partidaren gakoa: partidaren identifikatzailea; fitxategi zaharretan, edukiaren hatz-marka. */
  function importKey(o) {
    if (o.sim || o.example) return `${o.alias}|${o.savedAt || ''}`;
    if (o.state.gameId) return `g:${o.state.gameId}`;
    const str = [o.alias, o.scenarioId, JSON.stringify((o.state.decisions || []).map((d) => [d.turn, d.reason, (d.orders || []).map((x) => [x.asset, x.side, x.pct])]))].join('|');
    let h = 0x811c9dc5;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
    return `c:${o.scenarioId}:${h.toString(36)}`;
  }
  const rowGameId = (r) => r.gameId || (typeof r.id === 'string' && r.id.startsWith('g:') ? r.id.slice(2) : null);
  /** Bi errenkada partida bera diren: identifikatzaile berarekin, edo (errenkada zaharretan) ezizen, eszenatoki eta erabaki berekin. */
  function sameGame(a, b) {
    if (a.sim || a.example || b.sim || b.example) return a.id === b.id;
    if (a.scenarioId !== b.scenarioId) return false;
    const ga = rowGameId(a), gb = rowGameId(b);
    if (ga && gb) return ga === gb;
    if (a.id === b.id) return true;
    if (a.alias !== b.alias) return false;
    // Esportazio zaharrago batek erabaki gutxiago ditu: laburrenaren erabaki guztiek bat etorri behar dute (data eta arrazoia).
    const da = a.decisions || [], db = b.decisions || [];
    const n = Math.min(da.length, db.length);
    if (!n) return false;
    for (let k = 0; k < n; k++) if (da[k].turn !== db[k].turn || da[k].date !== db[k].date || da[k].reason !== db[k].reason) return false;
    return da.slice(0, n).some((d) => d.reason.trim());
  }
  /** Ikaslearen lana ez galtzeko irizpidea: aurrerapena, gero esportazio berriena (bi datak badaude), gero lan idatzi gehiena. */
  function betterRow(a, b) {
    const reflDone = (r) => new Set((r.reflection || []).filter((x) => x.verdict && x.why.trim()).map((x) => x.turn)).size;
    const work = (r) => [reflDone(r), Object.keys(r.selfEval || {}).length, (r.decisions || []).filter((d) => d.explanation).length, (r.decisions || []).reduce((x, d) => x + d.reason.length, 0)];
    const cmp = (x, y) => { for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
    let c = cmp([a.finished ? 1 : 0, (a.decisions || []).length], [b.finished ? 1 : 0, (b.decisions || []).length]);
    if (c) return c > 0;
    if (a.exportedAt && b.exportedAt && a.exportedAt !== b.exportedAt) return a.exportedAt > b.exportedAt;
    c = cmp(work(a), work(b));
    return c > 0;
  }
  function addImported(objs) {
    let added = 0, bad = 0, dup = 0;
    for (const o of objs) {
      if (!o || o.format !== 'burtsa-sim/1' || !o.state) { bad++; continue; }
      const sc = scenario(o.scenarioId);
      if (!sc?.available) { bad++; continue; }
      let sum = o.summary;
      try { if (o.state.finished) sum = E.summary(o.state, sc, dataFor(sc)); } catch { /* fitxategiaren laburpena erabili */ }
      const row = { id: importKey(o), alias: String(o.alias || '?').slice(0, 30), scenarioId: o.scenarioId, finished: !!o.state.finished, sim: !!o.sim, example: !!o.example, summary: sum, scene: Array.isArray(o.state.scene?.answers) ? o.state.scene.answers.slice(0, SCENE_N).map((x) => (Number.isInteger(x) ? x : null)) : null,
        decisions: (o.state.decisions || []).map((d) => ({ turn: d.turn, date: d.date, reason: String(d.reason || '').slice(0, 400), prediction: d.prediction || null, explanation: String(d.explanation || '').slice(0, 400) })),
        reflection: (o.state.reflection || []).map((x) => ({ turn: x.turn, verdict: x.verdict === 'keep' || x.verdict === 'change' ? x.verdict : '', why: String(x.why || '').slice(0, 500) })),
        selfEval: o.state.selfEval && typeof o.state.selfEval === 'object' ? Object.fromEntries(SELF_DIMS.filter((k) => [1, 2, 3].includes(o.state.selfEval[k])).map((k) => [k, o.state.selfEval[k]])) : null,
        gameId: !o.sim && !o.example && o.state.gameId ? String(o.state.gameId) : null,
        exportedAt: typeof o.exportedAt === 'string' && !isNaN(Date.parse(o.exportedAt)) ? o.exportedAt : null };
      // Partida bera berriz bidaltzen bada (edo aurreko bertsioan inportatutako errenkada bat bada), errenkada bakarra geratzen da.
      const same = classRows.filter((r) => sameGame(r, row));
      if (same.length) {
        dup++;
        const keep = [row, ...same].reduce((a, b) => (betterRow(b, a) ? b : a));
        const gid = [row, ...same].map(rowGameId).find(Boolean) || null;
        const merged = { ...keep, gameId: gid, id: gid ? `g:${gid}` : keep.id };
        const at = classRows.indexOf(same[0]);
        classRows = classRows.filter((r) => !same.includes(r));
        classRows.splice(at, 0, merged);
      } else { classRows = classRows.concat(row); added++; }
    }
    store.set(CLASS_KEY, classRows);
    return { added, bad, dup };
  }

  /** Gidako adibide-partida: ikasle baten partida osoa, idatziekin, errubrikarekin ebaluatzeko praktikatzeko. */
  function exampleGame(sc) {
    const ex = D.guide.examples[sc.id];
    if (!ex) return null;
    const data = dataFor(sc);
    let s = E.newGame(sc, data, { alias: ex.alias });
    s.scene = { step: 4, answers: ex.scene.slice() };
    for (const tu of ex.turns) {
      s = E.applyDecisions(s, sc, data, tu.orders.map(([asset, side, pct]) => ({ asset, side, pct })), tu.reason);
      if (s.turn === 0) { const d = s.decisions[s.decisions.length - 1]; d.prediction = Object.assign({}, ex.prediction); d.explanation = ex.explanation; }
      s = E.closeTurn(s, sc, data);
    }
    s.reflection = ex.reflection.map((x) => Object.assign({}, x));
    return { format: 'burtsa-sim/1', scenarioId: sc.id, alias: ex.alias, savedAt: 'adibidea', example: true, state: s };
  }
  function addExamples() {
    const objs = CAT.scenarios.filter((x) => x.available && D.guide.examples[x.id]).map(exampleGame);
    return addImported(objs);
  }

  // ---------- Irakaslearen gida ----------
  function renderGuide() {
    const G0 = D.guide;
    const scs = CAT.scenarios.filter((x) => x.available);
    const lv = (n) => esc(t('rub.lv.' + n));
    const moments = scs.map((sc) => `<h3>${esc(sc.label)} · ${esc(sc.title)}</h3>
      <div class="scroll"><table class="stack moments"><tbody>${(G0.moments[sc.id] || []).map((m) => `<tr><td class="m-date">${esc(fdate(sc.turns[m.turn].date, 'month'))}${sc.turns[m.turn].extra ? ` <span class="tag">${esc(t('extra.badge'))}</span>` : ''}</td><td>${esc(m.text)}</td></tr>`).join('')}</tbody></table></div>`).join('');
    const examples = scs.filter((sc) => G0.examples[sc.id]).map((sc) => {
      const ex = G0.examples[sc.id];
      return `<h3>${esc(ex.alias)} · ${esc(sc.label)}</h3>
      <details class="rubric-d ex-d"><summary>${esc(t('guide.ex.show'))}</summary>
      <div class="scroll"><table class="stack rubric"><thead><tr><th>${esc(t('rub.col.crit'))}</th><th>${esc(t('guide.ex.level'))}</th><th>${esc(t('guide.ex.why'))}</th></tr></thead><tbody>
        ${['data', 'infl', 'risk', 'refl'].map((c) => `<tr><td><strong>${esc(t('rub.' + c))}</strong></td><td><span class="lvl l${ex.grading[c][0]}">${lv(ex.grading[c][0])}</span></td><td>${esc(ex.grading[c][1])}</td></tr>`).join('')}
      </tbody></table></div></details>`;
    }).join('');
    return shell(`<section class="band doc guide-doc">
      <div class="no-print row"><button class="btn ghost back" data-act="back">${esc(t('nav.back'))}</button>
        <a class="btn" href="#irakaslea">${esc(t('nav.teacher'))}</a>
        <button class="btn" data-act="print">${esc(t('guide.print'))}</button></div>
      <h1>${esc(G0.title)}</h1>
      <p class="lead">${esc(G0.lead)}</p>
      <h2>${esc(t('guide.before'))}</h2>
      <ul class="beh">${G0.before.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h2>${esc(t('guide.sessions'))}</h2>
      <p class="lesson-link no-print">${lessonGroups().map((g) => `<a class="btn" href="#${esc(g.lessons[0].route)}">${esc(t('guide.lesson.link', { label: g.sc.label }))} →</a>`).join(' ')}</p>
      <div class="sessions">${G0.sessions.map((x) => `<div class="session"><h3>${esc(x.title)} <small class="muted">${esc(x.time)}</small></h3><ol>${x.steps.map((y) => `<li>${esc(y)}</li>`).join('')}</ol></div>`).join('')}</div>
      <h2>${esc(t('guide.moments'))}</h2>
      <p class="note">${esc(t('guide.moments.lead'))}</p>
      ${moments}
      <h2>${esc(t('guide.grading'))}</h2>
      <ol class="beh">${G0.grading.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
      ${rubricTable()}
      <h2>${esc(t('guide.examples'))}</h2>
      <p class="lead small">${esc(t('guide.examples.lead'))}</p>
      <p class="no-print"><button class="btn primary" data-act="add-examples">${esc(t('guide.examples.add'))}</button> <span id="t-msg" aria-live="polite"></span></p>
      ${examples}
      <h2>${esc(t('guide.practical'))}</h2>
      <ul class="beh">${G0.practical.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </section>`, { sub: t('nav.guide') });
  }

  // ---------- Saio zehatzak (irakaslearen gida eta ikasleen fitxa), src/data/guide.json → lessons ----------
  // «% 40»: ehuneko ikurra eta zenbakia lerro berean (zuriune zatiezina).
  const nb = (str) => String(str).replace(/% (?=[\d−+-])/g, '% ');
  const fill = (str, v) => nb(String(str).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)));
  const lessonByRoute = (r) => (D.guide.lessons || []).find((l) => l.route === r);
  /** Saioak garai historikoaren arabera, katalogoko ordenan (berrienetik zaharrenera). */
  function lessonGroups() {
    const all = D.guide.lessons || [];
    return [...new Set(all.map((l) => l.scenario))].map((id) => ({ sc: scenario(id), lessons: all.filter((l) => l.scenario === id) }));
  }
  /**
   * Erreferentziako balioak motorrarekin: hasierako banaketa, aukera (A/B/C) plan.at txandan (lehenetsia 1),
   * plan.fixed-eko aginduak aukera guztietan, eta gainerako txandetan eragiketarik gabe.
   */
  function lessonRef(L, sc) {
    const data = dataFor(sc);
    const run = (opt) => {
      let s = E.newGame(sc, data, { reinvest: false });
      const vals = [s.history.length ? s.history[s.history.length - 1].total : null];
      vals.h = [s.history[s.history.length - 1]];
      const at = L.plan.at ?? 1;
      const ord = (xs) => (xs || []).map(([asset, side, p]) => ({ asset, side, pct: p }));
      const orders = (i) => i === 0 ? L.plan.alloc.map(([asset, p]) => ({ asset, side: 'buy', pct: p }))
        : i === at ? ord(L.plan.options[opt]) : ord((L.plan.fixed || {})[i]);
      const lim = L.plan.until === 'end' ? Infinity : L.plan.until;
      while (!s.finished && s.turn < lim) {
        const i = s.turn;
        s = E.closeTurn(E.applyDecisions(s, sc, data, orders(i), ''), sc, data);
        vals[i + 1] = s.history[s.history.length - 1].total;
        vals.h[i + 1] = s.history[s.history.length - 1];
      }
      if (s.finished) { vals.rep = E.report(s, sc, data); vals.dv = E.diversification(s, sc, data).spread; }
      return vals;
    };
    const opts = Object.keys(L.plan.options).map((k) => ({ k, vals: run(k) }));
    const date = sc.turns[L.plan.until === 'end' ? sc.turns.length - 1 : Math.min(L.plan.until, sc.turns.length - 1)].date;
    const m = (x) => money(Math.round(x), date, sc);
    const sm = (x) => (x > 0 ? '+' : '') + m(x);
    const v = {};
    for (const [k, d] of Object.entries(L.vars || {})) {
      if (d.v) v[k] = m(opts.find((o) => o.k === d.v[0]).vals[d.v[1]]);
      else if (d.av) v[k] = m(opts.find((o) => o.k === d.av[0]).vals.h[d.av[1]].values[d.av[2]] || 0);
      else if (d.chg || d.trchg) { const c = d.chg || d.trchg, ser = d.chg ? data.price : data.tr; const r = ser[c[0]][c[2]] / ser[c[0]][c[1]] - 1; v[k] = d.abs ? pctU(Math.abs(r)) : pct(r); }
      else if (d.bench) v[k] = m(opts[0].vals.rep.benchmarks[d.bench[0]][d.bench[1]]);
      else if (d.cpi) v[k] = pctU(data.cpi[d.cpi[1]] / data.cpi[d.cpi[0]] - 1, 1);
    }
    const cell = (c, vals) => {
      if (c.t != null) return { s: m(vals[c.t]) };
      if (c.a) return { s: m(vals.h[c.a[1]].values[c.a[0]] || 0) };
      if (c.r || c.dv) {
        const o = c.r ? vals.rep : vals.dv, f = c.r || c.dv;
        if (f === 'final') return { s: m(o.final) };
        if (f === 'realAnnual') return { s: pct(o.realAnnual), x: o.realAnnual };
        if (f === 'drawdown') return { s: pct(o.drawdown.value), x: o.drawdown.value };
      }
      if (c.d) { const x = vals[c.d[1]] - vals[c.d[0]]; return { s: sm(x), x }; }
      if (c.m) return { s: m(vals[c.m[0]] * c.m[1]) };
      if (c.dm) { const x = vals[c.dm[0]] - vals[c.dm[1]] * c.dm[2]; return { s: sm(x), x }; }
      return { s: '' };
    };
    const tables = (L.refs || []).map((R) => `<div class="ref-block"><h2>${esc(R.title)}</h2>
      ${R.lead ? `<p class="note">${esc(nb(R.lead))}</p>` : ''}
      <div class="scroll"><table class="ref-t"><thead><tr><th scope="col">${esc(L.optHead || t('lesson.ref.opt'))}</th>${R.cols.map((c) => `<th scope="col" class="num">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>
      ${opts.map((o) => `<tr><th scope="row">${esc(L.optLabels?.[o.k] || t('lesson.opt.' + o.k))}</th>${R.cols.map((c) => { const q = cell(c, o.vals); return `<td class="num${q.x != null ? ' ' + sgnCls(q.x) : ''}">${esc(q.s)}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>
      ${R.note ? `<p class="note">${esc(fill(R.note, v))}</p>` : ''}</div>`).join('');
    return { v, tables };
  }
  function sheetHTML(S) {
    const lines = (n) => (n ? `<div class="sh-lines" aria-hidden="true">${'<i></i>'.repeat(n)}</div>` : '');
    const block = (b) => {
      if (b.sub != null) return `<p class="sh-sub">${esc(b.sub)}</p>`;
      if (b.names) return `<div class="sh-names"><span>${esc(b.names[0])}</span><i></i><span>${esc(b.names[1])}</span><i></i></div>`;
      if (b.h != null) return `<h4>${esc(b.h)}</h4>`;
      if (b.p != null) return `<p>${esc(nb(b.p))}</p>`;
      if (b.small != null) return `<p class="sh-small">${esc(nb(b.small))}</p>`;
      if (b.note != null) return `<p class="sh-note">${esc(nb(b.note))}</p>`;
      if (b.q != null) return `<p class="sh-q">${esc(nb(b.q))}</p>${b.d ? `<p>${esc(nb(b.d))}</p>` : ''}${lines(b.n ?? 2)}`;
      if (b.lines) return lines(b.lines);
      if (b.checks) return `<ul class="sh-checks">${b.checks.map((x) => `<li><span class="sh-box" aria-hidden="true"></span>${esc(x)}</li>`).join('')}</ul>`;
      if (b.fields) return `<div class="sh-fields">${b.fields.map((x) => `<div><span>${esc(nb(x))}</span><i></i></div>`).join('')}</div>`;
      if (b.rubric) return `<table class="sh-table sh-rubric"><thead><tr>${b.rubric.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${b.rubric.rows.map(([c, ...lv]) => `<tr><th scope="row">${esc(c)}</th>${lv.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      if (b.total) return `<p class="sh-total"><b>${esc(b.total[0])}</b><i></i><b>${esc(b.total[1])}</b></p>`;
      if (b.alloc) return `<div class="sh-alloc" style="--n:${b.alloc.length}">${b.alloc.map(([n, w, x]) => `<div><b>${esc(n)}</b><span>${esc(nb(w))}</span><strong>${esc(x)}</strong></div>`).join('')}</div>`;
      if (b.data) return `<div class="sh-data" style="--n:${b.data.length}">${b.data.map((x) => `<div><b>${esc(x)}</b><i></i></div>`).join('')}</div>`;
      if (b.opts) return `<ul class="sh-opts">${b.opts.map((x) => `<li><span class="sh-box" aria-hidden="true"></span>${esc(nb(x))}</li>`).join('')}</ul>`;
      if (b.table) return `<table class="sh-table"><thead><tr>${b.table.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${b.table.rows.map((r) => `<tr><th scope="row">${esc(r)}</th>${'<td></td>'.repeat(b.table.cols.length - 1)}</tr>`).join('')}</tbody></table>`;
      return '';
    };
    const n = S.pages.length;
    return S.pages.map((pg, i) => `<article class="sheet-page">
        <p class="sh-brand">${esc(S.brand)}</p><h3 class="sh-title">${esc(pg.title)}</h3>
        ${pg.blocks.map(block).join('\n        ')}
        <footer class="sh-foot"><span>${esc(S.url)}</span><b>${i + 1} / ${n}</b></footer>
      </article>`).join('');
  }
  function renderLesson(L) {
    const sc = scenario(L.scenario);
    const R = lessonRef(L, sc);
    const groups = lessonGroups();
    const sw = (D.guide.lessons || []).length > 1 ? `<nav class="lesson-sw no-print" aria-label="${esc(t('lesson.sw'))}">${groups.map((g) => `<div class="lesson-sw-g"><span>${esc(g.sc.label)}</span>${g.lessons.map((x) => `<a href="#${esc(x.route)}"${x === L ? ' aria-current="page"' : ''}>${esc(x.short)}</a>`).join('')}</div>`).join('')}</nav>` : '';
    return shell(`<section class="band doc guide-doc lesson">
      <div class="no-print row">
        <a class="btn" href="#gida">${esc(t('nav.guide'))}</a>
        <button class="btn primary" data-act="print-part" data-part="sheet">${esc(t('lesson.print.sheet'))}</button>
        <button class="btn" data-act="print-part" data-part="guide">${esc(t('lesson.print.guide'))}</button></div>
      ${sw}
      <div class="lesson-guide">
        <p class="kicker">${esc(L.kicker)}</p>
        <h1>${esc(L.title)}</h1>
        ${L.question ? `<p class="lesson-q"><span>${esc(t('lesson.question'))}</span> ${esc(L.question)}</p>` : ''}
        <p class="lead">${esc(L.lead)}</p>
        <p class="note">${esc(L.sheetNote)}</p>
        <h2>${esc(t('guide.before'))}</h2>
        <ul class="beh">${L.before.map((x) => `<li>${esc(nb(x))}</li>`).join('')}</ul>
        <h2>${esc(t('lesson.plan'))}</h2>
        <div class="scroll"><table class="stack moments lesson-steps"><thead><tr><th scope="col">${esc(t('lesson.min'))}</th><th scope="col">${esc(t('lesson.do'))}</th></tr></thead>
          <tbody>${L.steps.map(([mn, x]) => `<tr><td class="m-date">${esc(mn)}</td><td>${esc(fill(x, R.v))}</td></tr>`).join('')}</tbody></table></div>
        <h2>${esc(L.debateTitle)}</h2>
        <ol class="lesson-debate">${L.debate.map(([q, d]) => `<li><strong>${esc(q)}</strong> ${esc(fill(d, R.v))}</li>`).join('')}</ol>
        <p class="principle-s">${esc(fill(L.collect, R.v))}</p>
        ${L.rubric ? `<h2>${esc(L.rubric.title)}</h2><div class="scroll"><table class="stack rubric"><thead><tr>${L.rubric.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
          <tbody>${L.rubric.rows.map(([c, ...lv]) => `<tr><td><strong>${esc(c)}</strong></td>${lv.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}
        ${R.tables}
        ${(L.sources || []).length ? `<h2>${esc(t('lesson.sources'))}</h2><ul class="beh">${L.sources.map(([l, u]) => `<li><a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a></li>`).join('')}</ul>` : ''}
      </div>
      <div class="sheet">
        <h2 class="no-print">${esc(t('lesson.sheet'))}</h2>
        <p class="note no-print">${esc(t('lesson.sheet.lead'))}</p>
        ${sheetHTML(L.sheet)}
      </div>
    </section>`, { sub: L.short });
  }

  function simulateClass(sc, count) {
    const data = dataFor(sc);
    let seed = 20250917;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const out = [];
    for (let k = 1; k <= count; k++) {
      const style = rnd();
      let s = E.newGame(sc, data, { alias: t('teach.sim.alias', { n: String(k).padStart(2, '0') }), reinvest: rnd() < 0.5 });
      while (!s.finished) {
        const orders = [];
        const i = s.turn;
        const act = i === 0 ? 1 : rnd();
        if (act > 0.45) {
          if (style < 0.25) {
            const a = sc.assets[Math.floor(rnd() * sc.assets.length)];
            for (const b of sc.assets) if (b !== a && s.units[b] > 0) orders.push({ asset: b, side: 'sell', pct: 100 });
            orders.push({ asset: a, side: 'buy', pct: 100 });
          } else if (style < 0.55 && i > 0) {
            const idx = sc.assets[0];
            const ch = data.price[idx][i] / data.price[idx][i - 1] - 1;
            for (const b of sc.assets) if (s.units[b] > 0 && ch < -0.1) orders.push({ asset: b, side: 'sell', pct: 50 });
            if (ch > 0.15) orders.push({ asset: sc.assets[Math.floor(rnd() * sc.assets.length)], side: 'buy', pct: 80 });
          } else {
            const picks = sc.assets.filter(() => rnd() < 0.4);
            if (picks.length) picks.forEach((a) => orders.push({ asset: a, side: 'buy', pct: Math.floor(90 / picks.length / 5) * 5 }));
          }
        }
        s = E.applyDecisions(s, sc, data, orders.filter((o) => o.pct > 0), '');
        s = E.closeTurn(s, sc, data);
      }
      out.push({ format: 'burtsa-sim/1', scenarioId: sc.id, alias: s.alias, savedAt: 'sim', sim: true, state: s });
    }
    return out;
  }

  /** Ikaslearen idatziak, errubrikarekin ebaluatzeko. */
  function writings(r) {
    const ds = (r.decisions || []).filter((d) => d.reason || d.explanation || d.prediction);
    if (!ds.length && !(r.reflection || []).length && !r.scene && !r.selfEval) return '';
    const sceneOk = r.scene ? r.scene.filter((x, i) => x === +t(`scene.${i + 1}.ok`)).length : 0;
    const d0 = ds.find((d) => d.prediction);
    const fd = (turn) => { const d = (r.decisions || []).find((x) => x.turn === turn); return d ? fdate(d.date, 'month') : ''; };
    return `<details class="writing"><summary>${esc(t('teach.writing.open', { alias: r.alias }))}</summary>
      ${r.scene ? `<p><strong>${esc(t('teach.writing.scene'))}</strong> ${esc(t('teach.writing.scene.v', { ok: String(sceneOk), n: String(r.scene.filter((x) => x != null).length) }))}</p>` : ''}
      ${d0 ? `<p><strong>${esc(t('teach.writing.first'))}</strong> ${esc(t('rep.pred', { index: t('dir.' + d0.prediction.index), real: t('dir.' + d0.prediction.real) }))}${d0.explanation ? ` ${esc(t('rep.explain'))}: «${esc(d0.explanation)}»` : ''}</p>` : ''}
      ${(r.reflection || []).length ? `<p><strong>${esc(t('teach.writing.refl'))}</strong></p><ul>${r.reflection.map((x) => `<li>${esc(fd(x.turn))}: ${x.verdict ? esc(t('refl.' + x.verdict)) : '–'}${x.why ? ` · «${esc(x.why)}»` : ''}</li>`).join('')}</ul>` : ''}
      ${r.selfEval && Object.keys(r.selfEval).length ? `<p><strong>${esc(t('self.title'))}:</strong> ${SELF_DIMS.filter((k) => r.selfEval[k]).map((k) => `${esc(t('self.' + k))}: ${esc(t('rub.lv.' + r.selfEval[k]))}`).join(' · ')}</p>` : ''}
      <p><strong>${esc(t('teach.writing.reasons'))}</strong></p><ul>${ds.filter((d) => d.reason).map((d) => `<li>${esc(fdate(d.date, 'month'))}: «${esc(d.reason)}»</li>`).join('')}</ul>
    </details>`;
  }

  function renderTeacher() {
    const sc = scenario(teacherScen) || scenario('1990');
    const data = dataFor(sc);
    const codes = sc.turns.map((tu, i) => i === 0 ? '' : `<tr><td>${i + 1}</td><td>${esc(fdate(tu.date))}${tu.extra ? ` <span class="tag">${esc(t('extra.badge'))}</span>` : ''}${tu.final ? ` <span class="tag">${esc(t('teach.final'))}</span>` : ''}</td><td class="code">${E.unlockCode(sc.id, i)}</td></tr>`).join('');
    const rows = classRows.filter((r) => r.scenarioId === sc.id && r.summary);
    const bm = E.report(E.simulate(sc, data, []), sc, data).benchmarks;
    const sorted = rows.slice().sort((a, b) => b.summary.realAnnual - a.summary.realAnnual);
    const n = sorted.length, mid = Math.floor(n / 2);
    const median = !n ? null : n % 2 ? sorted[mid].summary.realAnnual : (sorted[mid - 1].summary.realAnnual + sorted[mid].summary.realAnnual) / 2;
    const beat = rows.filter((r) => r.summary.realAnnual > bm.buyHold.realAnnual).length;
    const table = sorted.map((r) => `<tr>
      <td>${esc(r.alias)}${r.sim ? ` <span class="tag">${esc(t('teach.simtag'))}</span>` : ''}${r.example ? ` <span class="tag">${esc(t('teach.extag'))}</span>` : ''}${r.finished ? '' : ` <span class="tag">${esc(t('teach.unfinished'))}</span>`}</td>
      <td class="num ${r.summary.realAnnual >= 0 ? 'up' : 'down'}">${esc(pct(r.summary.realAnnual))}</td>
      <td class="num">${esc(pct(r.summary.nominalAnnual))}</td>
      <td class="num down">${esc(pct(r.summary.drawdown))}</td>
      <td class="num">${r.summary.ops}</td>
      <td class="num">${esc(pctU(r.summary.maxConc))}</td>
      <td class="num">${r.summary.reasons}</td>
      <td class="num">${r.reflection ? `${r.reflection.filter((x) => x.verdict && x.why.trim()).length}/${r.reflection.length}` : '–'}</td>
    </tr>${writings(r) ? `<tr class="wrow"><td colspan="8">${writings(r)}</td></tr>` : ''}`).join('');
    if (rows.length) {
      CHARTS.disp = (W, H) => {
        const m = { l: 16, r: 16, t: 40, b: 34 };
        const vals = rows.map((r) => r.summary.realAnnual);
        const marks = [{ v: bm.buyHold.realAnnual, label: t('teach.mark.bh'), cls: 'mk-bh' }, { v: bm.deposit.realAnnual, label: t('teach.mark.dep'), cls: 'mk-dep' }, { v: 0, label: t('teach.mark.inf'), cls: 'mk-inf' }];
        let lo = Math.min(...vals, ...marks.map((x) => x.v)), hi = Math.max(...vals, ...marks.map((x) => x.v));
        const pad = (hi - lo) * 0.08 || 0.01; lo -= pad; hi += pad;
        const X = (v) => m.l + (v - lo) / (hi - lo) * (W - m.l - m.r);
        let s = '';
        for (const tk of niceTicks(lo * 100, hi * 100, W < 520 ? 4 : 7)) s += `<line class="grid" x1="${X(tk / 100)}" x2="${X(tk / 100)}" y1="${m.t}" y2="${H - m.b}"/><text class="tick" x="${X(tk / 100)}" y="${H - 12}" text-anchor="middle">${esc(E.formatPct(tk / 100, 0, true))}</text>`;
        const r0 = 6, bins = {};
        const base = H - m.b - r0 - 2;
        for (const r of rows) {
          const v = r.summary.realAnnual;
          const bx = Math.round(X(v) / (r0 * 2));
          bins[bx] = (bins[bx] || 0) + 1;
          const cy = base - (bins[bx] - 1) * (r0 * 2 + 1);
          s += `<circle class="dot-s${r.sim ? ' sim' : ''}" cx="${X(v)}" cy="${Math.max(m.t + r0, cy)}" r="${r0}"><title>${esc(r.alias)}: ${esc(pct(v))}</title></circle>`;
        }
        marks.forEach((mk, k) => {
          s += `<line class="${mk.cls}" x1="${X(mk.v)}" x2="${X(mk.v)}" y1="${m.t - 4}" y2="${H - m.b}"/>`;
          const anchor = X(mk.v) > W * 0.75 ? 'end' : X(mk.v) < W * 0.25 ? 'start' : 'middle';
          s += `<text class="mk-l ${mk.cls}" x="${X(mk.v)}" y="${12 + k * 13}" text-anchor="${anchor}">${esc(mk.label)} ${esc(pct(mk.v))}</text>`;
        });
        return s;
      };
    }
    const tn = (D.news[sc.id] || []).map((x) => `<details class="tnote"><summary>${x.turn + 1}. ${esc(fdate(sc.turns[x.turn].date, 'month'))}</summary>
      ${x.news.map((n) => `<div class="tn"><strong>${esc(t('ntype.' + n.type))} · ${esc(n.title)}</strong>
        <p><em>${esc(t('teach.note.why'))}</em> ${esc(n.note.why)}<br><em>${esc(t('teach.note.after'))}</em> ${esc(n.note.after)}<br><em>${esc(t('teach.note.source'))}</em> ${esc(n.note.source)}</p></div>`).join('')}
      <p class="reveal"><strong>${esc(t('reso.reveal'))}</strong> ${esc(x.reveal)}</p></details>`).join('');
    const scenOpts = CAT.scenarios.filter((s) => s.available).map((s) => `<option value="${esc(s.id)}" ${s.id === sc.id ? 'selected' : ''}>${esc(s.label)} · ${esc(s.title)}</option>`).join('');
    return shell(`<section class="band teacher">
      <button class="btn ghost back" data-act="back">${esc(t('nav.back'))}</button>
      <div class="t-head">
        <h1>${esc(t('teach.title'))}</h1>
        <a class="btn" href="#gida">${esc(t('nav.guide'))}</a>
        <label class="field inline" for="t-scen"><span>${esc(t('teach.scen'))}</span><select id="t-scen" data-field="tscen">${scenOpts}</select></label>
      </div>
      <div class="t-grid">
        <div class="t-results">
          <h2>${esc(rows.length ? t('teach.disp.title', { n: String(rows.length), beat: String(beat) }) : t('teach.empty.title'))}</h2>
          ${rows.length ? `<div class="fig short" data-chart="disp"><svg role="img" aria-label="${esc(t('teach.disp.aria'))}"></svg></div>
            <p class="note">${esc(t('teach.disp.note', { median: pct(median) }))}</p>` : `<p class="lead small">${esc(t('teach.empty'))}</p>`}
          <div class="import">
            <label class="btn primary file"><input type="file" id="t-files" accept=".json,application/json" multiple>${esc(t('teach.import'))}</label>
            <button class="btn" data-act="add-examples">${esc(t('teach.examples'))}</button>
            <button class="btn" data-act="sim-class">${esc(t('teach.sim'))}</button>
            ${rows.length ? `<button class="btn ghost" data-act="clear-class">${esc(t('teach.clear'))}</button>` : ''}
            <span id="t-msg" aria-live="polite"></span>
          </div>
          <details class="paste"><summary>${esc(t('teach.paste'))}</summary><textarea id="t-paste" rows="4"></textarea><button class="btn" data-act="paste-import">${esc(t('teach.paste.go'))}</button></details>
          ${rows.length ? `<div class="scroll"><table class="res"><thead><tr><th>${esc(t('teach.col.alias'))}</th><th class="num">${esc(t('teach.col.real'))}</th><th class="num">${esc(t('teach.col.nom'))}</th><th class="num">${esc(t('teach.col.dd'))}</th><th class="num">${esc(t('teach.col.ops'))}</th><th class="num">${esc(t('teach.col.conc'))}</th><th class="num">${esc(t('teach.col.reasons'))}</th><th class="num">${esc(t('teach.col.refl'))}</th></tr></thead><tbody>${table}</tbody></table></div>` : ''}
          <h2>${esc(t('teach.eval'))}</h2>
          <ul class="beh">${T['teach.eval.items'].split('|').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
          <h3>${esc(t('rub.title'))}</h3>
          <p class="note">${esc(t('rub.lead'))}</p>
          ${rubricTable()}
        </div>
        <aside class="t-codes">
          <h2>${esc(t('teach.codes'))}</h2>
          <p class="note">${esc(t('teach.codes.note'))}</p>
          <table class="codes"><thead><tr><th>#</th><th>${esc(t('teach.col.date'))}</th><th>${esc(t('teach.col.code'))}</th></tr></thead><tbody>${codes}</tbody></table>
        </aside>
      </div>
      <h2>${esc(t('teach.news'))}</h2>
      <p class="note">${esc(t('teach.news.note'))}</p>
      ${tn}
    </section>`, { sub: t('teach.sub') });
  }

  // ---------- Glosario-txartela ----------
  let tipAnchor = null;
  function showGloss(gi, anchor) {
    const g = D.glossary[gi];
    let tip = document.getElementById('tip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'dialog'); document.body.appendChild(tip); }
    tip.setAttribute('aria-label', g.term);
    tip.innerHTML = `<strong>${esc(g.term)}</strong><p>${esc(g.def)}</p>${g.ex ? `<p class="ex"><b>${esc(t('gloss.example'))}:</b> ${esc(g.ex)}</p>` : ''}<div class="row"><button class="btn ghost" data-act="close-tip">${esc(t('nav.close'))}</button><button class="btn ghost" data-act="tip-more" data-g="${gi}">${esc(t('gloss.open'))}</button></div>`;
    tip.hidden = false;
    tipAnchor = anchor;
    const r = anchor.getBoundingClientRect();
    const w = Math.min(340, window.innerWidth - 32);
    tip.style.width = w + 'px';
    tip.style.left = Math.max(16, Math.min(window.innerWidth - w - 16, r.left)) + 'px';
    tip.style.top = (r.bottom + window.scrollY + 8) + 'px';
    tip.querySelector('button').focus();
  }
  function hideTip(refocus) {
    const tip = document.getElementById('tip');
    if (!tip || tip.hidden) return;
    tip.hidden = true;
    if (refocus && tipAnchor?.isConnected) tipAnchor.focus();
  }

  // ---------- Gertaerak ----------
  function goHome() { hideTip(); atHome = true; homeConfirm = null; if (location.hash) location.hash = ''; else render(); }
  const ACTIONS = {
    home() { goHome(); },
    sim() {
      hideTip();
      if (!G) resumeGame();
      if (G) { atHome = false; if (location.hash) location.hash = ''; else render(); }
      else { atHome = true; if (location.hash) location.hash = ''; else render(); setTimeout(() => ACTIONS['to-scen'](), 0); }
    },
    skip() { document.getElementById('main')?.focus(); },
    'to-scen'() { const h = document.getElementById('eszenatokiak'); h?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); h?.focus({ preventScroll: true }); },
    pick(el) { homeSel = el.dataset.id; homeConfirm = null; render(); const h = document.getElementById('setup-h'); h?.scrollIntoView({ block: 'start' }); h?.focus({ preventScroll: true }); },
    unpick() { homeSel = null; homeConfirm = null; render(); ACTIONS['to-scen'](); },
    resume() { if (resumeGame()) render(); },
    discard() { homeConfirm = 'discard'; render(); ACTIONS['to-scen'](); document.querySelector('.confirm .btn')?.focus(); },
    'discard-yes'() { store.del(SAVE_KEY); G = null; homeConfirm = null; render(); },
    'confirm-no'() { homeConfirm = null; render(); },
    'overwrite-yes'() { homeConfirm = 'ok'; document.getElementById('start-form')?.requestSubmit(); },
    begin() { G.view = 'txanda'; save(); render(); },
    'scene-ans'(el) {
      const sv = G.state.scene; const k = Math.min(sv.step, SCENE_N - 1);
      if (sv.answers[k] == null) { sv.answers[k] = +el.dataset.i; save(); }
      render(); document.querySelector('[data-act="scene-next"]')?.focus();
    },
    'scene-next'() {
      const sv = G.state.scene; const k = Math.min(sv.step, SCENE_N - 1);
      if (sv.answers[k] == null) { document.getElementById('scene-err').textContent = t('scene.pick'); return; }
      if (k === SCENE_N - 1) G.view = 'sarrera'; else sv.step = k + 1;
      save(); render();
    },
    'scene-skip'() { G.view = 'sarrera'; save(); render(); },
    submit() { submitTurn(false); },
    quick(el) {
      const a = el.dataset.asset;
      const o = G.pending.orders[a]; if (!o) return;
      o.pct = +el.dataset.v;
      syncAsset(a);
      updateEstimates(); saveDraft();
    },
    next() {
      const d0 = G.state.decisions.find((x) => x.turn === 0);
      if (G.state.turn === 1 && G.state.options.guided && d0?.prediction && !(d0.explanation || '').trim()) {
        const e = document.getElementById('reso-err'); if (e) e.textContent = t('err.explain');
        document.getElementById('f-explain')?.focus(); return;
      }
      if (G.state.finished) { G.view = G.state.mode === 'sinkronizatua' && G.unlocked < G.state.turn ? 'blokeoa' : 'txostena'; }
      else G.view = needsLock() ? 'blokeoa' : 'txanda';
      save(); render();
    },
    gloss(el) { showGloss(+el.dataset.g, el); },
    'close-tip'() { hideTip(true); },
    'tip-more'(el) { hideTip(); openDrawer(tipAnchor, +el.dataset.g); },
    drawer(el) { const d = document.getElementById('drawer'); if (d && !d.hidden) closeDrawer(); else openDrawer(el); },
    'drawer-close'() { closeDrawer(); },
    gcat(el) {
      for (const b of document.querySelectorAll(`[data-act="gcat"][data-gl="${el.dataset.gl}"]`)) b.setAttribute('aria-pressed', String(b === el));
      filterGloss(el.dataset.gl);
    },
    back() { if (location.hash) location.hash = ''; else render(); },
    'export-json'() { offerFile(`burtsa-${G.state.alias || 'partida'}-${G.sc.id}.json`, JSON.stringify(exportPayload()), 'application/json'); },
    'export-csv'() { offerFile(`burtsa-${G.state.alias || 'partida'}-${G.sc.id}.csv`, opsCSV(), 'text/csv'); },
    async 'copy-export'() {
      const msg = document.getElementById('copy-msg');
      try { await navigator.clipboard.writeText(document.getElementById('export-text').value); msg.textContent = t('export.copied'); }
      catch { document.getElementById('export-text').select(); msg.textContent = t('export.copyManual'); }
    },
    print() { try { window.print(); } catch { /* */ } },
    // Saioaren orria: gida edo ikasleen fitxa bakarrik inprimatu.
    'print-part'(el) {
      const cls = 'print-' + el.dataset.part;
      document.body.classList.remove('print-sheet', 'print-guide');
      document.body.classList.add(cls);
      window.addEventListener('afterprint', () => document.body.classList.remove(cls), { once: true });
      try { window.print(); } catch { document.body.classList.remove(cls); }
    },
    // Partida berria: amaitutako partida ez da ezabatzen; hasierako pantailan, berria hasteak baieztapena eskatzen du.
    new() { homeSel = null; goHome(); },
    'add-examples'() {
      const r = addExamples();
      if (location.hash === '#gida') location.hash = '#irakaslea'; else render();
      setTimeout(() => setMsg(t('teach.examples.added', { n: String(r.added) })), 0);
    },
    'sim-class'() { const r = addImported(simulateClass(scenario(teacherScen), 30)); render(); setMsg(t('teach.added', { n: String(r.added + r.dup) })); },
    'clear-class'(el) {
      if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = t('teach.clear.sure'); el.classList.add('danger'); return; }
      classRows = classRows.filter((r) => r.scenarioId !== teacherScen); store.set(CLASS_KEY, classRows); render();
    },
    'paste-import'() {
      const txt = document.getElementById('t-paste').value.trim();
      const objs = [];
      try { const v = JSON.parse(txt); (Array.isArray(v) ? v : [v]).forEach((x) => objs.push(x)); }
      catch { txt.split(/\n+/).forEach((l) => { try { objs.push(JSON.parse(l)); } catch { objs.push(null); } }); }
      const r = addImported(objs); render(); setMsg(t(r.dup ? 'teach.imported.dup' : 'teach.imported', { n: String(r.added), bad: String(r.bad), dup: String(r.dup) }));
    }
  };
  function setMsg(s) { const el = document.getElementById('t-msg'); if (el) el.textContent = s; }

  /** Aktibo-txartel baten kontrolak eguneratu, berriz marraztu gabe. */
  function syncAsset(a) {
    const o = G.pending.orders[a] || { side: 'hold', pct: 0 };
    const card = document.getElementById(`ac-${a}`);
    if (!card) return;
    const r = card.querySelector('input[type="range"]'); if (r) r.value = o.pct;
    const out = document.getElementById(`pct-${a}`); if (out) out.textContent = pctU(o.pct / 100);
    for (const b of card.querySelectorAll('[data-act="quick"]')) b.setAttribute('aria-pressed', String(+b.dataset.v === o.pct));
  }

  app.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const f = ACTIONS[el.dataset.act];
    if (f) { ev.preventDefault(); f(el); }
  });
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('#tip [data-act]');
    if (el) { const f = ACTIONS[el.dataset.act]; if (f) { ev.preventDefault(); f(el); } }
    else if (!ev.target.closest('#tip') && !ev.target.closest('.gl')) hideTip();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    const tip = document.getElementById('tip');
    if (tip && !tip.hidden) hideTip(true); else closeDrawer();
  });

  function reflStatusUpdate() {
    const e = document.getElementById('refl-status');
    if (e) e.textContent = G.state.reflection.length && E.reflectionsDone(G.state) < G.state.reflection.length ? t('refl.todo') : t('refl.done');
    const b = document.getElementById('badges');
    if (b) b.innerHTML = badgesHTML(E.report(G.state, G.sc, G.data), E.diversification(G.state, G.sc, G.data));
    const si = document.getElementById('self-ind-interp');
    if (si) si.textContent = t('self.ind.interp', { d: String(E.reflectionsDone(G.state)), n: String(G.state.reflection.length) });
  }
  app.addEventListener('input', (ev) => {
    const el = ev.target;
    const f = el.dataset?.field;
    if (f === 'pct') {
      const a = el.dataset.asset;
      G.pending.orders[a] = G.pending.orders[a] || { side: 'hold', pct: 0 };
      G.pending.orders[a].pct = +el.value;
      syncAsset(a);
      updateEstimates(); saveDraft();
    } else if (f === 'reason') {
      G.pending.reason = el.value; saveDraft();
    } else if (f === 'gq') {
      filterGloss(el.dataset.gl);
    } else if (f === 'refl-why') {
      const x = G.state.reflection?.[+el.dataset.k];
      if (x) { x.why = el.value; save(); reflStatusUpdate(); }
    } else if (f === 'explain') {
      const d0 = G.state.decisions.find((x) => x.turn === 0);
      if (d0) { d0.explanation = el.value; save(); }
    }
  });
  app.addEventListener('change', async (ev) => {
    const el = ev.target;
    if (el.dataset?.field === 'side') {
      const a = el.dataset.asset;
      const prev = G.pending.orders[a] || { side: 'hold', pct: 0 };
      G.pending.orders[a] = { side: el.value, pct: el.value === 'hold' ? 0 : (prev.side === el.value && prev.pct ? prev.pct : (el.value === 'sell' ? 100 : 25)) };
      // Txartela bakarrik ordezkatu: orriaren gainerakoa (arrazoia, posizioa, fokua) ez da mugitzen.
      const card = document.getElementById(`ac-${a}`);
      const tmp = document.createElement('div');
      tmp.innerHTML = assetCard(a);
      card.replaceWith(tmp.firstElementChild);
      // Beste aktiboen "Erosi" aukera saltzeko aginduen araberakoa da.
      for (const b of G.sc.assets) if (b !== a) { const c = document.getElementById(`ac-${b}`); const n2 = document.createElement('div'); n2.innerHTML = assetCard(b); const fresh = n2.firstElementChild; const segOld = c.querySelector('.ac-ctl'), segNew = fresh.querySelector('.ac-ctl'); if (segOld.innerHTML !== segNew.innerHTML) segOld.replaceWith(segNew); }
      document.querySelector(`input[name="side-${a}"]:checked`)?.focus();
      updateEstimates(); saveDraft();
    } else if (el.dataset?.field === 'refl-verdict') {
      const x = G.state.reflection?.[+el.dataset.k];
      if (x) { x.verdict = el.value; save(); reflStatusUpdate(); }
      for (const o of document.querySelectorAll(`input[name="${el.name}"]`)) o.closest('.seg-o')?.classList.toggle('on', o.checked);
    } else if (el.dataset?.field === 'refl-turn') {
      const x = G.state.reflection?.[+el.dataset.k];
      const dup = G.state.reflection.some((z, m) => m !== +el.dataset.k && z.turn === +el.value);
      if (x && !dup) { x.turn = +el.value; x.verdict = ''; x.why = ''; save(); const y = window.scrollY; render(); window.scrollTo(0, y); document.getElementById(el.id)?.focus({ preventScroll: true }); }
      else if (x) el.value = String(x.turn);
    } else if (el.dataset?.field === 'self') {
      G.state.selfEval = Object.assign({}, G.state.selfEval, { [el.dataset.k]: +el.value }); save();
    } else if (el.dataset?.field === 'pred') {
      G.pending.pred = { ...(G.pending.pred || {}), [el.dataset.q]: el.value };
      for (const o of document.querySelectorAll(`input[name="${el.name}"]`)) o.closest('.seg-o')?.classList.toggle('on', o.checked);
      saveDraft();
    } else if (el.dataset?.field === 'tscen') {
      teacherScen = el.value; render();
    } else if (el.id === 't-files') {
      const objs = [];
      for (const f of el.files) { try { objs.push(JSON.parse(await f.text())); } catch { objs.push(null); } }
      const r = addImported(objs); render(); setMsg(t(r.dup ? 'teach.imported.dup' : 'teach.imported', { n: String(r.added), bad: String(r.bad), dup: String(r.dup) }));
    }
  });
  const START_CHECKS = [['o-reason', 'reason'], ['o-guided', 'guided'], ['o-scene', 'scene'], ['o-countdown', 'countdown'], ['o-reinvest', 'reinvest']];
  function readStartOpts(f) {
    const o = { mode: f.mode.value };
    for (const [id, k] of START_CHECKS) o[k] = !!document.getElementById(id)?.checked;
    return o;
  }
  app.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.id === 'start-form') {
      const f = ev.target;
      const alias = f.alias.value.trim();
      const err = document.getElementById('start-err');
      if (!alias) { err.textContent = t('err.alias'); f.alias.focus(); return; }
      const sc = scenario(f.scen.value);
      if (!sc?.available) return;
      // Gordetako partida bat ez da ordezkatzen baieztapenik gabe.
      const si = savedInfo();
      if (si && !si.stale && homeConfirm !== 'ok') {
        // Formulario osoa gorde berriz marraztu AURRETIK: bestela aukera aurreratuak lehenetsitako balioekin irakurtzen dira.
        const keep = { alias, level: f.level.value, adv: !!f.querySelector('details.adv')?.open };
        pendingStart = readStartOpts(f);
        homeConfirm = 'overwrite'; render();
        const f2 = document.getElementById('start-form');
        if (f2) {
          f2.alias.value = keep.alias;
          for (const r of f2.querySelectorAll('input[name="level"]')) r.checked = r.value === keep.level;
          for (const r of f2.querySelectorAll('input[name="mode"]')) r.checked = r.value === pendingStart.mode;
          for (const [id, k] of START_CHECKS) { const c = document.getElementById(id); if (c) c.checked = pendingStart[k]; }
          const det = f2.querySelector('details.adv'); if (det && keep.adv) det.open = true;
        }
        document.querySelector('.confirm .btn')?.focus();
        return;
      }
      const o = readStartOpts(f);
      homeConfirm = null; pendingStart = null; homeSel = null;
      startGame(sc, { alias, level: f.level.value, mode: o.mode, reasonRequired: o.reason, guided: o.guided, scene: o.scene, countdown: o.countdown, reinvest: o.reinvest });
      render();
    } else if (ev.target.id === 'lock-form') {
      const code = document.getElementById('f-code').value.trim();
      if (code === E.unlockCode(G.sc.id, G.state.turn)) {
        G.unlocked = G.state.turn; G.lockError = false;
        G.view = G.state.finished ? 'txostena' : 'txanda';
        save();
      } else G.lockError = true;
      render();
      if (G.lockError) document.getElementById('f-code')?.focus();
    }
  });
  let pendingStart = null;
  window.addEventListener('hashchange', () => { hideTip(); render(); });

  // Abiaraztea: gordetako partida badago, hasierako pantailan eskaintzen da.
  render();
}
