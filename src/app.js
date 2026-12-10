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
    if (!dataCache[sc.id]) dataCache[sc.id] = E.buildData(sc, D.series, D.macro);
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
    store.set(SAVE_KEY, { state: G.state, view: G.view, unlocked: G.unlocked, dv: E.dataFingerprint(G.data) });
  }
  function startGame(sc, opts) {
    const data = dataFor(sc);
    G = { sc, data, state: E.newGame(sc, data, opts), view: opts.scene === false ? 'sarrera' : 'eszena', pending: { orders: {}, reason: '' }, unlocked: 0 };
    save();
  }
  function resumeGame() {
    const s = store.get(SAVE_KEY);
    if (!s?.state) return false;
    const sc = scenario(s.state.scenarioId);
    if (!sc?.available || isStale(s, sc)) return false;
    G = { sc, data: dataFor(sc), state: s.state, view: s.view && s.view !== 'hasiera' ? s.view : 'txanda', pending: { orders: {}, reason: '' }, unlocked: s.unlocked || 0 };
    if (G.view === 'blokeoa' || G.view === 'txanda') G.view = needsLock() ? 'blokeoa' : 'txanda';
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

  // ---------- Oinarrizko egitura ----------
  function shell(inner, opts) {
    opts = opts || {};
    const sc = G?.sc;
    const sub = opts.sub ?? (sc ? `${esc(sc.label)} · ${esc(sc.title)}` : '');
    return `<header class="top">
      <button class="brand" data-act="home" aria-label="${esc(t('nav.home'))}">${D.logo ? `<img class="logo" src="${D.logo}" alt="La Salle Donostia" width="109" height="50"><span class="brand-sep" aria-hidden="true"></span>` : ''}${esc(t('app.title'))}</button>
      <span class="sub">${sub}</span>
      <nav>
        <a href="#glosarioa">${esc(t('nav.glossary'))}</a>
        <a href="#nola-egin-dugu">${esc(t('nav.how'))}</a>
      </nav>
    </header>
    ${D.testData ? `<div class="testflag" role="note">${esc(t('flag.testdata'))} <a href="#nola-egin-dugu">${esc(t('flag.more'))}</a></div>` : ''}
    <main>${inner}</main>`;
  }

  function render() {
    clearTimer();
    const h = location.hash.slice(1);
    document.body.classList.toggle('proj', G?.state?.mode === 'proiektorea' && !h);
    let html;
    if (h === 'irakaslea') html = renderTeacher();
    else if (h === 'glosarioa') html = renderGlossary();
    else if (h === 'nola-egin-dugu') html = renderHow();
    else if (h === 'gida') html = renderGuide();
    else if (!G || G.view === 'hasiera') html = renderHome();
    else html = { eszena: renderScene, sarrera: renderIntro, blokeoa: renderLock, txanda: renderTurn, ebazpena: renderResolution, txostena: renderReport }[G.view]();
    app.innerHTML = html;
    mountCharts();
    afterRender();
    window.scrollTo(0, 0);
  }

  let afterHooks = [];
  function afterRender() { const hs = afterHooks; afterHooks = []; hs.forEach((f) => f()); }

  // ---------- Hasiera ----------
  function renderHome() {
    const saved = store.get(SAVE_KEY);
    const savedSc = saved?.state ? scenario(saved.state.scenarioId) : null;
    const stale = saved?.state && savedSc ? isStale(saved, savedSc) : false;
    const resume = stale ? `<div class="resume" role="region" aria-label="${esc(t('home.resume.title'))}">
        <div><strong>${esc(t('home.resume.title'))}</strong><br>${esc(t('home.resume.stale'))}</div>
        <div class="row"><button class="btn ghost" data-act="discard">${esc(t('home.resume.discard'))}</button></div>
      </div>` : saved?.state && savedSc ? `<div class="resume" role="region" aria-label="${esc(t('home.resume.title'))}">
        <div><strong>${esc(t('home.resume.title'))}</strong><br>${esc(saved.state.finished ? t('home.resume.done', { alias: saved.state.alias, scen: savedSc.label }) : t('home.resume.text', { alias: saved.state.alias, scen: savedSc.label, turn: String(saved.state.turn + 1), total: String(savedSc.turns.length - 1) }))}</div>
        <div class="row"><button class="btn primary" data-act="resume">${esc(t('home.resume.go'))}</button><button class="btn ghost" data-act="discard">${esc(t('home.resume.discard'))}</button></div>
      </div>` : '';
    const cards = CAT.scenarios.map((s) => `<label class="scen${s.available ? '' : ' off'}">
        <input type="radio" name="scen" value="${esc(s.id)}" ${s.available ? '' : 'disabled'} ${s.id === '1990' ? 'checked' : ''}>
        <span class="scen-y">${esc(s.label)}</span>
        <span class="scen-t">${esc(s.title)}</span>
        <span class="scen-l">${esc(s.lesson)}</span>
        ${s.available ? `<span class="tag ok">${esc(t('home.pilot'))}</span>` : `<span class="tag">${esc(t('home.soon'))}</span>`}
      </label>`).join('');
    const radio = (name, val, label, desc, checked) => `<label class="opt"><input type="radio" name="${name}" value="${val}" ${checked ? 'checked' : ''}><span><strong>${esc(label)}</strong>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
    const check = (id, label, desc, checked) => `<label class="opt"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><span><strong>${esc(label)}</strong>${desc ? `<small>${esc(desc)}</small>` : ''}</span></label>`;
    return shell(`<section class="band home">
      <div class="home-head">
        <h1>${esc(t('home.title'))}</h1>
        <p class="lead">${esc(t('home.lead'))}</p>
      </div>
      ${resume}
      <form id="start-form" class="home-grid" novalidate>
        <fieldset class="scen-list"><legend>${esc(t('home.scenarios'))}</legend>${cards}</fieldset>
        <div class="setup">
          <label class="field" for="f-alias"><span>${esc(t('home.alias'))}</span>
            <input id="f-alias" name="alias" maxlength="20" autocomplete="off" required placeholder="${esc(t('home.alias.ph'))}">
            <small>${esc(t('home.alias.help'))}</small></label>
          <fieldset><legend>${esc(t('home.level'))}</legend>
            ${radio('level', 'erraza', t('level.erraza'), t('level.erraza.desc'), true)}
            ${radio('level', 'zaila', t('level.zaila'), t('level.zaila.desc'))}
          </fieldset>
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
          <p class="err" id="start-err" role="alert"></p>
          <button class="btn primary big" type="submit">${esc(t('home.start'))}</button>
        </div>
      </form>
      <p class="foot"><a href="#irakaslea">${esc(t('nav.teacher'))}</a> · <a href="#gida">${esc(t('nav.guide'))}</a> · ${esc(t('home.privacy'))}</p>
    </section>`, { sub: '' });
  }

  // ---------- Sarrera ----------
  function renderIntro() {
    const sc = G.sc;
    const m = sc.masthead;
    const list = sc.assets.concat(['gordailua']).map((a) => `<li><span class="dot" style="background:${assetColor(a)}"></span><strong>${esc(assetName(a))}</strong><span>${esc(sc.assetDesc?.[a] || CAT.assets[a].desc)}</span></li>`).join('');
    return shell(`<section class="band intro">
      <article class="paper" style="--paper:${m.paper};--paper-d:${m.paperDark};--mast:${m.color};--mastfont:${m.font}">
        <div class="mast"><span class="mast-name">${esc(m.name)}</span><span class="mast-date">${esc(fdate(sc.turns[0].date))}</span></div>
        <h1 class="paper-h">${esc(sc.title)}</h1>
        <p class="paper-lead">${esc(sc.context)}</p>
      </article>
      <div class="intro-side">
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
    </section>`);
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
      <div class="scene-card">
        <div class="scene-top"><span class="sdots" aria-hidden="true">${dots}</span><span class="small muted">${esc(t('scene.step', { n: String(n), total: String(SCENE_N) }))}</span></div>
        <h2>${esc(t(`scene.${n}.title`))}</h2>
        <p class="scene-text">${esc(t(`scene.${n}.text`, vars))}</p>
        ${note}
        <p class="scene-q">${esc(t(`scene.${n}.q`, vars))}</p>
        <div class="opts">${opts}</div>
        <div class="scene-fb" aria-live="polite">${ans != null ? `<p><strong class="${ans === ok ? 'up' : 'down'}">${esc(t(ans === ok ? 'scene.ok' : 'scene.no'))}</strong> ${esc(t(`scene.${n}.fb`))}</p>` : ''}</div>
        <p class="err" id="scene-err" role="alert"></p>
        <div class="row">
          <button class="btn primary" data-act="scene-next">${esc(t(n === SCENE_N ? 'scene.end' : 'scene.next'))}</button>
          <button class="btn ghost" data-act="scene-skip">${esc(t('scene.skip'))}</button>
        </div>
      </div>
    </section>`);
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
        <button class="btn primary" type="submit">${esc(t('lock.go'))}</button>
      </form>
      <p class="err" role="alert">${G.lockError ? esc(t('lock.error')) : ''}</p>
    </section>`);
  }

  // ---------- Txanda ----------
  function newsHTML(n, level) {
    let body = esc(n.body);
    if (level === 'erraza') body = linkGlossary(body);
    return `<article class="news t-${esc(n.type)}">
      <div class="news-meta"><span class="ntype">${esc(t('ntype.' + n.type))}</span></div>
      <h3>${esc(n.title)}</h3>
      <p>${body}</p>
    </article>`;
  }

  function linkGlossary(escapedText) {
    const used = new Set();
    return escapedText.replace(/[\p{L}-]+/gu, (w) => {
      const lw = w.toLowerCase();
      const gi = D.glossary.findIndex((g, k) => !used.has(k) && g.forms.some((f) => lw.startsWith(f)));
      if (gi < 0) return w;
      used.add(gi);
      return `<button type="button" class="gl" data-act="gloss" data-g="${gi}">${w}</button>`;
    });
  }

  function currentOrders() {
    return Object.entries(G.pending.orders).filter(([, o]) => o.side !== 'hold' && o.pct > 0).map(([asset, o]) => ({ asset, side: o.side, pct: o.pct }));
  }

  function renderTurn() {
    const { sc, data, state } = G;
    const i = state.turn;
    const date = data.dates[i];
    const turnCfg = sc.turns[i];
    const tn = (D.news[sc.id] || []).find((x) => x.turn === i) || { news: [] };
    const m = sc.masthead;
    const values = E.assetValues(state, data, i);
    const total = E.totalValue(state, data, i);
    const real = E.realValue(total, data, i);
    const prevTotal = i > 0 ? state.history[i - 1]?.total : null;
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
        ${state.options.countdown ? `<span class="count" id="count" aria-live="off" role="timer">60</span>` : ''}</div>`;
    }

    const rows = sc.assets.map((a) => {
      const o = G.pending.orders[a] || { side: 'hold', pct: 0 };
      const v = values[a];
      const dead = !(data.price[a][i] > 0);
      const ch = i > 0 && data.price[a][i - 1] > 0 ? data.price[a][i] / data.price[a][i - 1] - 1 : null;
      const share = total > 0 ? v / total : 0;
      const seg = ['hold', 'buy', 'sell'].map((sd) => {
        const dis = (dead && sd !== 'hold') || (sd === 'sell' && !(state.units[a] > 0)) || (sd === 'buy' && state.cash <= 0 && !sc.assets.some((b) => (G.pending.orders[b]?.side === 'sell')));
        return `<label class="seg-o${o.side === sd ? ' on' : ''}${dis ? ' dis' : ''}"><input type="radio" name="side-${a}" value="${sd}" data-asset="${a}" data-field="side" ${o.side === sd ? 'checked' : ''} ${dis ? 'disabled' : ''}>${esc(t('side.' + sd))}</label>`;
      }).join('');
      return `<div class="arow">
        <div class="aname"><span class="dot" style="background:${assetColor(a)}"></span><span>${esc(assetName(a))}</span>${dead ? ` <span class="tag">${esc(t('asset.dead'))}</span>` : ''}</div>
        <div class="aval"><strong>${esc(money(v, date))}</strong><small>${esc(pctU(share))}${ch != null ? ` · <span class="${ch >= 0 ? 'up' : 'down'}">${esc(pct(ch))}</span>` : ''}</small></div>
        <div class="adec">
          <div class="seg" role="radiogroup" aria-label="${esc(t('turn.decisionFor', { asset: assetName(a) }))}">${seg}</div>
          <div class="pct${o.side === 'hold' ? ' hide' : ''}">
            <input type="range" min="0" max="100" step="5" value="${o.pct}" data-asset="${a}" data-field="pct" aria-label="${esc(t('turn.pctFor', { asset: assetName(a) }))}">
            <output id="pct-${a}">${esc(pctU(o.pct / 100))}</output>
          </div>
          <div class="est" id="est-${a}" aria-live="polite"></div>
        </div>
      </div>`;
    }).join('');

    // Lehen txanda gidatua: 1. iragarri, 2. erabaki (3. azaldu ebazpenean).
    const guided = state.options.guided && i === 0;
    const pred = G.pending.pred || {};
    const predQ = (key, label) => `<fieldset class="pred-q"><legend>${esc(label)}</legend>
      <div class="seg" role="radiogroup">${['up', 'flat', 'down'].map((v) => `<label class="seg-o${pred[key] === v ? ' on' : ''}"><input type="radio" name="pred-${key}" value="${v}" data-field="pred" data-q="${key}" ${pred[key] === v ? 'checked' : ''}>${esc(t('dir.' + v + '.cap'))}</label>`).join('')}</div></fieldset>`;
    const guideTop = guided ? `<div class="guide">
        <p class="step"><span>1</span>${esc(t('guide.s1'))}</p>
        <p class="note">${esc(t('guide.s1.lead'))}</p>
        ${predQ('index', t('pred.index', { asset: assetName(idx), date: fdate(data.dates[1]) }))}
        ${predQ('real', t('pred.real', { date: fdate(data.dates[1]) }))}
      </div>
      <p class="step"><span>2</span>${esc(t('guide.s2'))}</p>` : '';

    const hints = easy ? `<ul class="hints">
        <li>${esc(t('hint.deposit', { rate: E.formatPct(data.rate[i] / 100, 1) }))}</li>
        ${i > 0 ? `<li>${esc(t('hint.inflation', { change: pct(data.cpi[i] / data.cpi[i - 1] - 1) }))}</li>` : ''}
        <li>${esc(t('hint.buybase'))}</li>
      </ul>` : '';

    afterHooks.push(updateEstimates);
    if (turnCfg.extra && state.options.countdown) afterHooks.push(startCountdown);

    return shell(`<div class="turn">
      <section class="paper" style="--paper:${m.paper};--paper-d:${m.paperDark};--mast:${m.color};--mastfont:${m.font}" aria-label="${esc(t('turn.news'))}">
        <div class="mast"><span class="mast-name">${esc(m.name)}</span><span class="mast-date">${esc(fdate(date))}</span></div>
        <div class="mast-sub">${esc(t('turn.counter', { n: String(i + 1), total: String(data.dates.length - 1) }))}${turnCfg.extra ? ` · <strong>${esc(t('extra.badge'))}</strong>` : ''}</div>
        ${alert}
        <div class="news-grid">${tn.news.map((n) => newsHTML(n, state.level)).join('')}</div>
      </section>
      <section class="desk" aria-label="${esc(t('turn.portfolio'))}">
        <div class="totals">
          <div class="big"><span>${esc(t('turn.total'))}</span><strong>${esc(money(total, date))}</strong>
            ${prevTotal ? `<small class="${total >= prevTotal ? 'up' : 'down'}">${esc(t('turn.sinceLast', { change: pct(total / prevTotal - 1) }))}</small>` : ''}</div>
          <div class="small"><span>${esc(t('turn.real'))}</span><strong>${esc(realMoney(real, sc))}</strong><small>${esc(t('turn.real.expl', { nominal: money(total, date), unit: realUnit(sc), real: realMoney(real, sc) }))} · ${esc(t('turn.vsStart', { change: pct(real / sc.capital - 1) }))}</small></div>
        </div>
        ${guideTop}
        <div class="arows">
          ${rows}
          <div class="arow cash">
            <div class="aname"><span class="dot" style="background:${assetColor('gordailua')}"></span><span>${esc(assetName('gordailua'))}</span></div>
            <div class="aval"><strong id="cash-now">${esc(money(state.cash, date))}</strong><small>${esc(t('turn.rate', { rate: E.formatPct(data.rate[i] / 100, 1) }))}</small></div>
            <div class="adec"><div class="est" id="cash-after" aria-live="polite"></div></div>
          </div>
        </div>
        ${hints}
        ${guided ? `<p class="step"><span>✎</span>${esc(t('guide.s2b'))}</p>` : ''}
        <label class="field reason" for="f-reason"><span>${esc(dec ? t('turn.reason.group') : t('turn.reason'))}${state.options.reasonRequired || guided ? ' *' : ''}</span>
          <small>${esc(t('turn.reason.q'))}</small>
          <textarea id="f-reason" rows="3" maxlength="400" data-field="reason" placeholder="${esc(t('turn.reason.ph'))}">${esc(G.pending.reason)}</textarea></label>
        <p class="err" id="turn-err" role="alert"></p>
        <button class="btn primary big" data-act="submit">${esc(t(i === data.dates.length - 2 ? 'turn.submit.last' : 'turn.submit'))}</button>
      </section>
    </div>`);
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
      el.textContent = !l ? '' : l.error ? t('err.' + l.error) : t('turn.estimate', { amount: money(l.amount, date), commission: money(l.commission, date) });
      el.classList.toggle('bad', !!l?.error);
    }
    const ca = document.getElementById('cash-after');
    if (ca) ca.textContent = t('turn.cashAfter', { amount: money(Math.max(0, pv.cash), date) });
    const err = document.getElementById('turn-err');
    if (err) err.textContent = pv.error === 'buyOver' ? t('err.buyOver') : '';
  }

  function submitTurn(timeout) {
    const { sc, data } = G;
    const err = document.getElementById('turn-err');
    let reason = G.pending.reason.trim();
    if (timeout && !reason) reason = t('extra.timeout.reason');
    const guided = G.state.options.guided && G.state.turn === 0;
    const pred = G.pending.pred || {};
    if (guided && (!pred.index || !pred.real)) { err.textContent = t('err.pred'); document.querySelector('.guide input')?.focus(); return; }
    if ((G.state.options.reasonRequired || guided) && !reason) { err.textContent = t('err.reason'); document.getElementById('f-reason')?.focus(); return; }
    const pv = E.previewOrders(G.state, sc, data, currentOrders());
    if (pv.error === 'buyOver') { err.textContent = t('err.buyOver'); return; }
    let s = E.applyDecisions(G.state, sc, data, currentOrders(), reason);
    if (guided) s.decisions[s.decisions.length - 1].prediction = { index: pred.index, real: pred.real };
    s = E.closeTurn(s, sc, data);
    G.state = s;
    G.pending = { orders: {}, reason: '' };
    G.view = 'ebazpena';
    save();
    render();
  }

  let timerId = null;
  function clearTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
  function startCountdown() {
    if (!G.deadline || G.deadlineTurn !== G.state.turn) { G.deadline = Date.now() + 60000; G.deadlineTurn = G.state.turn; }
    const el = document.getElementById('count');
    const tick = () => {
      const left = Math.max(0, Math.ceil((G.deadline - Date.now()) / 1000));
      if (el) el.textContent = String(left);
      if (left <= 0) { clearTimer(); submitTurn(true); }
    };
    tick();
    timerId = setInterval(tick, 500);
  }

  // ---------- Ebazpena ----------
  function renderResolution() {
    const { sc, data, state } = G;
    const j = state.turn, i = j - 1;
    const h0 = state.decisions[state.decisions.length - 1];
    const h1 = state.history[j];
    const tn = (D.news[sc.id] || []).find((x) => x.turn === i);
    const chNom = h1.total / h0.after.total - 1;
    const real0 = E.realValue(h0.after.total, data, i), real1 = E.realValue(h1.total, data, j);
    const chReal = real1 / real0 - 1;
    const changes = sc.assets.filter((a) => data.price[a][i] > 0).map((a) => ({ a, c: data.price[a][j] / data.price[a][i] - 1 }));
    const maxAbs = Math.max(...changes.map((x) => Math.abs(x.c)), 0.01);
    const bars = changes.map(({ a, c }) => `<div class="brow"><span class="bname">${esc(assetName(a))}</span>
      <span class="btrack"><span class="bar ${c >= 0 ? 'pos' : 'neg'}" style="width:${(Math.abs(c) / maxAbs * 50).toFixed(2)}%"></span></span>
      <span class="bval ${c >= 0 ? 'up' : 'down'}">${esc(pct(c))}</span></div>`).join('');
    const dates = data.dates.slice(0, j + 1);
    const series = sc.assets.map((a) => ({ name: assetName(a), color: assetColor(a), values: data.price[a].slice(0, j + 1), width: 1.5 }));
    series.push({ name: t('chart.portfolio'), color: 'var(--ink)', values: state.history.slice(0, j + 1).map((h) => h.total / sc.capital * 100), width: 3 });
    CHARTS.period = lineChart(dates, series, { base: 100, extra: sc.turns.map((x) => !!x.extra) });
    const isEnd = state.finished;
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
    return shell(`<section class="band reso">
      <div class="reso-head">
        <h1>${esc(t('reso.title', { from: fdate(data.dates[i], 'month'), to: fdate(data.dates[j], 'month') }))}</h1>
        <p class="reveal"><strong>${esc(t('reso.reveal'))}</strong> ${esc(tn?.reveal || '')}</p>
      </div>
      ${guide3}
      <div class="reso-grid">
        <div class="fig-wrap">
          <h2>${esc(t('reso.chart'))}</h2>
          <div class="fig" data-chart="period"><svg role="img" aria-label="${esc(t('reso.chart'))}"></svg></div>
          <ul class="legend">${series.map((s) => `<li><span class="dot" style="background:${s.color}"></span>${esc(s.name)}</li>`).join('')}</ul>
          <p class="note">${esc(t('reso.chart.note'))}</p>
          ${bdHTML}
        </div>
        <div class="reso-side">
          <div class="kpis">
            <div class="kpi"><span>${esc(t('reso.value'))}</span><strong>${esc(money(h1.total, data.dates[j]))}</strong><small class="${chNom >= 0 ? 'up' : 'down'}">${esc(t('reso.nominal', { change: pct(chNom) }))}</small></div>
            <div class="kpi"><span>${esc(t('reso.realchange'))}</span><strong class="${chReal >= 0 ? 'up' : 'down'}">${esc(pct(chReal))}</strong><small>${esc(t('reso.realexpl'))}</small></div>
          </div>
          <h2>${esc(t('reso.assets'))}</h2>
          <div class="bars">${bars}</div>
          ${euroNow ? `<p class="euro">${esc(t('reso.euro'))}</p>` : ''}
          <button class="btn primary big" data-act="next">${esc(isEnd ? t('reso.toReport') : t('reso.next'))}</button>
        </div>
      </div>
    </section>`);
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
      { k: 'you', name: t('rep.you'), v: r.final, real: r.realAnnual, nom: r.nominalAnnual, color: 'var(--ink)' },
      { k: 'bh', name: t('rep.buyhold'), v: r.benchmarks.buyHold.final, real: r.benchmarks.buyHold.realAnnual, nom: r.benchmarks.buyHold.nominalAnnual, color: assetColor(sc.assets[0]) },
      { k: 'dep', name: t('rep.deposit'), v: r.benchmarks.deposit.final, real: r.benchmarks.deposit.realAnnual, nom: r.benchmarks.deposit.nominalAnnual, color: assetColor('gordailua') },
      { k: 'inf', name: t('rep.inflation'), v: r.benchmarks.inflation.final, real: 0, nom: r.benchmarks.inflation.nominalAnnual, color: 'var(--down)' }
    ];
    const maxV = Math.max(...rows.map((x) => x.v));
    const cmp = rows.map((x) => `<div class="crow${x.k === 'you' ? ' me' : ''}"><span class="cname">${esc(x.name)}</span>
      <span class="ctrack"><span class="cbar" style="width:${(x.v / maxV * 100).toFixed(1)}%;background:${x.color}"></span></span>
      <span class="cval">${esc(money(x.v, end))}</span><span class="creal ${x.real >= 0 ? 'up' : 'down'}">${esc(pct(x.real))}</span></div>`).join('');
    CHARTS.report = lineChart(data.dates, [
      { name: t('rep.buyhold'), color: assetColor(sc.assets[0]), values: r.series.buyHold.map((v) => v / sc.capital * 100), width: 2 },
      { name: t('rep.deposit'), color: assetColor('gordailua'), values: r.series.deposit.map((v) => v / sc.capital * 100), width: 2 },
      { name: t('rep.inflation'), color: 'var(--down)', values: r.series.inflation.map((v) => v / sc.capital * 100), width: 2, dash: true },
      { name: t('div.spread'), color: SPREAD_COLOR, values: dv.spread.series.map((v) => v / sc.capital * 100), width: 2, dash: true },
      { name: t('rep.you'), color: 'var(--ink)', values: r.series.portfolio.map((v) => v / sc.capital * 100), width: 3.5 }
    ], { base: 100, extra: sc.turns.map((x) => !!x.extra) });

    // Eta dirua banatu izan bazenu? Zure zorroa, zorro banatua eta aktibo bakarreko muturrak.
    const pp = (x) => t('div.pp', { n: E.formatNumber(Math.abs(x) * 100, 1) });
    const ddRow = (name, x, cls) => `<tr class="${cls || ''}"><td>${name}</td><td class="num">${esc(money(x.final, end))}</td><td class="num ${x.realAnnual >= 0 ? 'up' : 'down'}">${esc(pct(x.realAnnual))}</td><td class="num down">${esc(pct(x.drawdown.value))}</td></tr>`;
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
      <p class="note">${esc(t('div.note'))}</p>`;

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
      <td>${j.portfolioChange != null ? `<span class="${j.portfolioChange >= 0 ? 'up' : 'down'}">${esc(t('rep.after.portfolio', { change: pct(j.portfolioChange) }))}</span>` : ''}
        ${Object.entries(j.assetChanges).map(([a, c]) => `<br><small>${esc(assetName(a))}: <span class="${c >= 0 ? 'up' : 'down'}">${esc(pct(c))}</span></small>`).join('')}</td>
    </tr>`).join('');

    // Hausnarketa: bi erabaki, orduko informazioarekin epaituta.
    if (!state.reflection) { state.reflection = E.suggestReflection(state, sc, data).map((turn) => ({ turn, verdict: '', why: '' })); save(); }
    const jByTurn = Object.fromEntries(r.justifications.map((j) => [j.turn, j]));
    const short = (j) => { const x = j.orders.length ? j.orders.map((o) => orderText(o, j.date)).join('; ') : t('rep.hold'); return x.length > 70 ? x.slice(0, 68) + '…' : x; };
    const reflSlot = (x, k) => {
      const j = jByTurn[x.turn];
      if (!j) return '';
      const opts = r.justifications.filter((y) => y.portfolioChange != null).map((y) => `<option value="${y.turn}" ${y.turn === x.turn ? 'selected' : ''}>${esc(fdate(y.date, 'month'))} · ${esc(short(y))}</option>`).join('');
      const v = (val, label) => `<label class="seg-o${x.verdict === val ? ' on' : ''}"><input type="radio" name="refl-v-${k}" value="${val}" data-field="refl-verdict" data-k="${k}" ${x.verdict === val ? 'checked' : ''}>${esc(label)}</label>`;
      return `<div class="refl">
        <label class="field" for="refl-turn-${k}"><span>${esc(t('refl.pick', { n: String(k + 1) }))}</span><select id="refl-turn-${k}" data-field="refl-turn" data-k="${k}">${opts}</select></label>
        <div class="refl-card">
          <p><strong>${esc(t('rep.col.orders'))}:</strong> ${j.orders.length ? j.orders.map((o) => esc(orderText(o, j.date))).join('<br>') : esc(t('rep.hold'))}</p>
          <p><strong>${esc(t('rep.col.reason'))}:</strong> ${j.reason ? `«${esc(j.reason)}»` : `<span class="muted">${esc(t('rep.noreason'))}</span>`}</p>
          <p><strong>${esc(t('rep.col.after'))}:</strong> <span class="${j.portfolioChange >= 0 ? 'up' : 'down'}">${esc(t('rep.after.portfolio', { change: pct(j.portfolioChange) }))}</span></p>
        </div>
        <fieldset class="pred-q"><legend>${esc(t('refl.q'))}</legend><div class="seg" role="radiogroup">${v('keep', t('refl.keep'))}${v('change', t('refl.change'))}</div></fieldset>
        <label class="field" for="refl-why-${k}"><span>${esc(t('refl.why'))}</span>
          <textarea id="refl-why-${k}" rows="3" maxlength="500" data-field="refl-why" data-k="${k}" placeholder="${esc(t('refl.why.ph'))}">${esc(x.why)}</textarea></label>
      </div>`;
    };
    const reflHTML = state.reflection.length ? `<h2>${esc(t('refl.title'))}</h2>
      <p class="lead small">${esc(t('refl.lead'))}</p>
      <div class="refl-grid">${state.reflection.map(reflSlot).join('')}</div>` : '';
    const reflStatus = () => state.reflection.length && E.reflectionsDone(state) < state.reflection.length ? t('refl.todo') : '';
    const rubric = `<details class="rubric-d"><summary>${esc(t('rub.student'))}</summary>${rubricTable()}</details>`;

    return shell(`<section class="band report">
      <div class="rep-head">
        <div>
          <h1>${esc(t('rep.title', { value: money(r.final, end) }))}</h1>
          <p class="lead">${esc(t('rep.lead', { alias: state.alias, nom: pct(r.nominalAnnual), real: pct(r.realAnnual), bh: pct(r.benchmarks.buyHold.realAnnual) }))}</p>
        </div>
        <div class="rep-kpis">
          <div class="kpi"><span>${esc(t('rep.nomAnnual'))}</span><strong class="${r.nominalAnnual >= 0 ? 'up' : 'down'}">${esc(pct(r.nominalAnnual))}</strong></div>
          <div class="kpi"><span>${esc(t('rep.realAnnual'))}</span><strong class="${r.realAnnual >= 0 ? 'up' : 'down'}">${esc(pct(r.realAnnual))}</strong></div>
          <div class="kpi"><span>${esc(t('rep.drawdown'))}</span><strong class="down">${esc(pct(r.drawdown.value))}</strong>${r.drawdown.at != null ? `<small>${esc(fdate(data.dates[r.drawdown.at], 'month'))}</small>` : ''}</div>
        </div>
      </div>
      <div class="rep-grid">
        <div>
          <h2>${esc(t('rep.chart'))}</h2>
          <div class="fig" data-chart="report"><svg role="img" aria-label="${esc(t('rep.chart'))}"></svg></div>
          <p class="note">${esc(t('rep.chart.note'))}</p>
        </div>
        <div>
          <h2>${esc(t('rep.compare'))}</h2>
          <div class="cmp"><div class="crow head"><span></span><span></span><span>${esc(t('rep.col.final'))}</span><span>${esc(t('rep.col.real'))}</span></div>${cmp}</div>
          <p class="note">${esc(t('rep.inflation.note'))}</p>
        </div>
      </div>
      ${divHTML}
      <h2>${esc(t('rep.behaviour'))}</h2>
      <ul class="beh">${beh.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <h2>${esc(t('rep.just'))}</h2>
      <p class="lead small">${esc(t('rep.just.lead'))}</p>
      <div class="scroll"><table class="just stack"><thead><tr><th>${esc(t('rep.col.date'))}</th><th>${esc(t('rep.col.orders'))}</th><th>${esc(t('rep.col.reason'))}</th><th>${esc(t('rep.col.after'))}</th></tr></thead><tbody>${just}</tbody></table></div>
      <p class="note">${esc(t('rep.taxes'))}</p>
      ${reflHTML}
      ${rubric}
      <p class="err no-print" id="refl-status" role="status">${esc(reflStatus())}</p>
      <div class="actions no-print">
        <button class="btn primary" data-act="export-json">${esc(t('rep.export.json'))}</button>
        <button class="btn" data-act="export-csv">${esc(t('rep.export.csv'))}</button>
        <button class="btn" data-act="print">${esc(t('rep.print'))}</button>
        <button class="btn ghost" data-act="new">${esc(t('rep.new'))}</button>
      </div>
      <div id="export-box" class="no-print"></div>
    </section>`);
  }

  function exportPayload() {
    const { sc, data, state } = G;
    return { format: 'burtsa-sim/1', scenarioId: sc.id, alias: state.alias, savedAt: new Date().toLocaleString('eu'), summary: E.summary(state, sc, data), state };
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

  // ---------- Glosarioa ----------
  function renderGlossary() {
    const items = D.glossary.slice().sort((a, b) => a.term.localeCompare(b.term, 'eu')).map((g) => `<div class="gitem"><dt>${esc(g.term)}</dt><dd>${esc(g.def)}</dd></div>`).join('');
    return shell(`<section class="band doc">
      <button class="btn ghost back" data-act="back">${esc(t('nav.back'))}</button>
      <h1>${esc(t('gloss.title'))}</h1>
      <p class="lead">${esc(t('gloss.lead'))}</p>
      <dl class="gloss">${items}</dl>
    </section>`, { sub: G ? undefined : '' });
  }

  // ---------- Irakaslearen panela ----------
  let classRows = store.get(CLASS_KEY) || [];
  let teacherScen = '1990';

  function addImported(objs) {
    let added = 0, bad = 0;
    for (const o of objs) {
      if (!o || o.format !== 'burtsa-sim/1' || !o.state) { bad++; continue; }
      const sc = scenario(o.scenarioId);
      if (!sc?.available) { bad++; continue; }
      let sum = o.summary;
      try { if (o.state.finished) sum = E.summary(o.state, sc, dataFor(sc)); } catch { /* fitxategiaren laburpena erabili */ }
      const row = { id: `${o.alias}|${o.savedAt || ''}`, alias: String(o.alias || '?').slice(0, 30), scenarioId: o.scenarioId, finished: !!o.state.finished, sim: !!o.sim, example: !!o.example, summary: sum, scene: Array.isArray(o.state.scene?.answers) ? o.state.scene.answers.slice(0, SCENE_N).map((x) => (Number.isInteger(x) ? x : null)) : null,
        decisions: (o.state.decisions || []).map((d) => ({ turn: d.turn, date: d.date, reason: String(d.reason || '').slice(0, 400), prediction: d.prediction || null, explanation: String(d.explanation || '').slice(0, 400) })),
        reflection: (o.state.reflection || []).map((x) => ({ turn: x.turn, verdict: x.verdict === 'keep' || x.verdict === 'change' ? x.verdict : '', why: String(x.why || '').slice(0, 500) })) };
      classRows = classRows.filter((r) => r.id !== row.id).concat(row);
      added++;
    }
    store.set(CLASS_KEY, classRows);
    return { added, bad };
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
    if (!ds.length && !(r.reflection || []).length && !r.scene) return '';
    const sceneOk = r.scene ? r.scene.filter((x, i) => x === +t(`scene.${i + 1}.ok`)).length : 0;
    const d0 = ds.find((d) => d.prediction);
    const fd = (turn) => { const d = (r.decisions || []).find((x) => x.turn === turn); return d ? fdate(d.date, 'month') : ''; };
    return `<details class="writing"><summary>${esc(t('teach.writing.open', { alias: r.alias }))}</summary>
      ${r.scene ? `<p><strong>${esc(t('teach.writing.scene'))}</strong> ${esc(t('teach.writing.scene.v', { ok: String(sceneOk), n: String(r.scene.filter((x) => x != null).length) }))}</p>` : ''}
      ${d0 ? `<p><strong>${esc(t('teach.writing.first'))}</strong> ${esc(t('rep.pred', { index: t('dir.' + d0.prediction.index), real: t('dir.' + d0.prediction.real) }))}${d0.explanation ? ` ${esc(t('rep.explain'))}: «${esc(d0.explanation)}»` : ''}</p>` : ''}
      ${(r.reflection || []).length ? `<p><strong>${esc(t('teach.writing.refl'))}</strong></p><ul>${r.reflection.map((x) => `<li>${esc(fd(x.turn))}: ${x.verdict ? esc(t('refl.' + x.verdict)) : '–'}${x.why ? ` · «${esc(x.why)}»` : ''}</li>`).join('')}</ul>` : ''}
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
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)].summary.realAnnual : null;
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
  function showGloss(gi, anchor) {
    const g = D.glossary[gi];
    let tip = document.getElementById('tip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'dialog'); document.body.appendChild(tip); }
    tip.innerHTML = `<strong>${esc(g.term)}</strong><p>${esc(g.def)}</p><button class="btn ghost" data-act="close-tip">${esc(t('nav.close'))}</button>`;
    tip.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = Math.min(320, window.innerWidth - 32);
    tip.style.width = w + 'px';
    tip.style.left = Math.max(16, Math.min(window.innerWidth - w - 16, r.left)) + 'px';
    tip.style.top = (r.bottom + window.scrollY + 8) + 'px';
    tip.querySelector('button').focus();
  }
  function hideTip() { const tip = document.getElementById('tip'); if (tip) tip.hidden = true; }

  // ---------- Gertaerak ----------
  const ACTIONS = {
    home() { hideTip(); if (G) G.view = 'hasiera'; if (location.hash) location.hash = ''; else render(); },
    resume() { if (resumeGame()) render(); },
    discard() { store.del(SAVE_KEY); G = null; render(); },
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
    'close-tip'() { hideTip(); },
    back() { if (location.hash) location.hash = ''; else render(); },
    'export-json'() { offerFile(`burtsa-${G.state.alias || 'partida'}-${G.sc.id}.json`, JSON.stringify(exportPayload()), 'application/json'); },
    'export-csv'() { offerFile(`burtsa-${G.state.alias || 'partida'}-${G.sc.id}.csv`, opsCSV(), 'text/csv'); },
    async 'copy-export'() {
      const msg = document.getElementById('copy-msg');
      try { await navigator.clipboard.writeText(document.getElementById('export-text').value); msg.textContent = t('export.copied'); }
      catch { document.getElementById('export-text').select(); msg.textContent = t('export.copyManual'); }
    },
    print() { try { window.print(); } catch { /* */ } },
    new() { store.del(SAVE_KEY); G = null; render(); },
    'add-examples'() {
      const r = addExamples();
      if (location.hash === '#gida') location.hash = '#irakaslea'; else render();
      setTimeout(() => setMsg(t('teach.examples.added', { n: String(r.added) })), 0);
    },
    'sim-class'() { const r = addImported(simulateClass(scenario(teacherScen), 30)); render(); setMsg(t('teach.added', { n: String(r.added) })); },
    'clear-class'() { classRows = classRows.filter((r) => r.scenarioId !== teacherScen); store.set(CLASS_KEY, classRows); render(); },
    'paste-import'() {
      const txt = document.getElementById('t-paste').value.trim();
      const objs = [];
      try { const v = JSON.parse(txt); (Array.isArray(v) ? v : [v]).forEach((x) => objs.push(x)); }
      catch { txt.split(/\n+/).forEach((l) => { try { objs.push(JSON.parse(l)); } catch { objs.push(null); } }); }
      const r = addImported(objs); render(); setMsg(t('teach.imported', { n: String(r.added), bad: String(r.bad) }));
    }
  };
  function setMsg(s) { const el = document.getElementById('t-msg'); if (el) el.textContent = s; }

  app.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const f = ACTIONS[el.dataset.act];
    if (f) { ev.preventDefault(); f(el); }
  });
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('#tip [data-act="close-tip"]');
    if (el) hideTip();
    else if (!ev.target.closest('#tip') && !ev.target.closest('.gl')) hideTip();
  });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') hideTip(); });

  function reflStatusUpdate() {
    const e = document.getElementById('refl-status');
    if (e) e.textContent = G.state.reflection.length && E.reflectionsDone(G.state) < G.state.reflection.length ? t('refl.todo') : t('refl.done');
  }
  app.addEventListener('input', (ev) => {
    const el = ev.target;
    const f = el.dataset?.field;
    if (f === 'pct') {
      const a = el.dataset.asset;
      G.pending.orders[a] = G.pending.orders[a] || { side: 'hold', pct: 0 };
      G.pending.orders[a].pct = +el.value;
      const out = document.getElementById(`pct-${a}`);
      if (out) out.textContent = pctU(+el.value / 100);
      updateEstimates();
    } else if (f === 'reason') {
      G.pending.reason = el.value;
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
      G.pending.orders[a] = { side: el.value, pct: el.value === 'hold' ? 0 : (prev.pct || (el.value === 'sell' ? 100 : 20)) };
      const y = window.scrollY;
      const focusName = el.name;
      render();
      window.scrollTo(0, y);
      document.querySelector(`input[name="${focusName}"]:checked`)?.focus();
    } else if (el.dataset?.field === 'refl-verdict') {
      const x = G.state.reflection?.[+el.dataset.k];
      if (x) { x.verdict = el.value; save(); reflStatusUpdate(); }
      for (const o of document.querySelectorAll(`input[name="${el.name}"]`)) o.closest('.seg-o')?.classList.toggle('on', o.checked);
    } else if (el.dataset?.field === 'refl-turn') {
      const x = G.state.reflection?.[+el.dataset.k];
      if (x) { x.turn = +el.value; x.verdict = ''; x.why = ''; save(); const y = window.scrollY; render(); window.scrollTo(0, y); }
    } else if (el.dataset?.field === 'pred') {
      G.pending.pred = { ...(G.pending.pred || {}), [el.dataset.q]: el.value };
      for (const o of document.querySelectorAll(`input[name="${el.name}"]`)) o.closest('.seg-o')?.classList.toggle('on', o.checked);
    } else if (el.dataset?.field === 'tscen') {
      teacherScen = el.value; render();
    } else if (el.id === 't-files') {
      const objs = [];
      for (const f of el.files) { try { objs.push(JSON.parse(await f.text())); } catch { objs.push(null); } }
      const r = addImported(objs); render(); setMsg(t('teach.imported', { n: String(r.added), bad: String(r.bad) }));
    }
  });
  app.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.id === 'start-form') {
      const f = ev.target;
      const alias = f.alias.value.trim();
      const err = document.getElementById('start-err');
      if (!alias) { err.textContent = t('err.alias'); f.alias.focus(); return; }
      const sc = scenario(f.scen.value);
      if (!sc?.available) return;
      startGame(sc, {
        alias, level: f.level.value, mode: f.mode.value,
        reasonRequired: document.getElementById('o-reason').checked,
        guided: document.getElementById('o-guided').checked,
        scene: document.getElementById('o-scene').checked,
        countdown: document.getElementById('o-countdown').checked,
        reinvest: document.getElementById('o-reinvest').checked
      });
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
  window.addEventListener('hashchange', () => { hideTip(); render(); });

  // Abiaraztea: gordetako partida badago, hasierako pantailan eskaintzen da.
  render();
}
