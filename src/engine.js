/* Burtsa-simulagailua: motorra.
 * Funtzio puruak: ez dute DOMik ukitzen eta ez dute egoera aldatzen (beti kopia berria itzultzen dute).
 * Zenbatekoak unitate osotan gordetzen dira (zenbaki osoak): pezetak edo euro-zentimoak, eszenatokiaren arabera.
 */
(function (root, factory) {
  const E = factory();
  if (typeof module === 'object' && module.exports) module.exports = E;
  else root.Engine = E;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const EUR_PTA = 166.386;
  const NEWS_TYPES = ['makro', 'politika', 'sektorea', 'enpresa', 'nazioartekoa', 'zurrumurrua', 'zarata'];

  // ---------- Datuak ----------
  function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    const head = lines.shift().split(',').map((s) => s.trim());
    return lines.filter((l) => l.trim()).map((l) => {
      const cells = l.split(',');
      const o = {};
      head.forEach((h, i) => { o[h] = (cells[i] ?? '').trim(); });
      return o;
    });
  }

  const ms = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const yearFrac = (a, b) => (ms(b) - ms(a)) / (365.25 * 864e5);

  /** Eszenatoki baterako datu-taula: data bakoitzeko prezioa, TR indizea, KPI eta gordailu-tasa. */
  const REL_ORDER = ['egiaztatua', 'kalkulatua', 'hurbilekoa', 'proba'];
  /** Errenkada-multzo baten metadatuak: fidagarritasun ahulena eta iturri guztiak. */
  function aggMeta(rows, relKey, srcKey) {
    if (!rows.length) return null;
    const rel = rows.map((r) => r[relKey]).reduce((a, b) => (REL_ORDER.indexOf(b) > REL_ORDER.indexOf(a) ? b : a));
    const counts = {};
    rows.forEach((r) => { counts[r[relKey]] = (counts[r[relKey]] || 0) + 1; });
    const source = [...new Set(rows.flatMap((r) => String(r[srcKey] || '').split(';')).filter(Boolean))].join(';');
    return { reliability: rel, mixed: Object.keys(counts).length > 1, counts, source };
  }

  function buildData(sc, seriesRows, macroRows, knownRows) {
    const dates = sc.turns.map((t) => t.date);
    const price = {}, tr = {}, meta = {};
    for (const a of sc.assets) {
      price[a] = []; tr[a] = [];
      const used = [];
      dates.forEach((d, i) => {
        const r = seriesRows.find((x) => x.asset === a && x.date === d);
        price[a][i] = r ? +r.price : NaN;
        tr[a][i] = r ? +r.tr : NaN;
        if (r) used.push(r);
      });
      meta[a] = aggMeta(used, 'reliability', 'source');
      // 100era normalizatu eszenatokiaren hasieran.
      const p0 = price[a][0], t0 = tr[a][0];
      price[a] = price[a].map((v) => v / p0 * 100);
      tr[a] = tr[a].map((v) => v / t0 * 100);
    }
    const cpi = [], rate = [];
    const usedM = [];
    dates.forEach((d, i) => {
      const r = macroRows.find((x) => x.date === d);
      cpi[i] = r ? +r.cpi : NaN;
      rate[i] = r ? +r.deposit_rate : NaN;
      if (r) usedM.push(r);
    });
    // Erabakitzeko unean argitaratuta zegoen azken datua (known.csv). Emaitzak cpi eta rate-rekin kalkulatzen dira;
    // hauek erakusteko bakarrik dira. Daturik ez badago, emaitzakoak erabiltzen dira.
    const known = dates.map((d, i) => {
      const k = (knownRows || []).find((x) => x.date === d);
      return k ? { cpi: +k.cpi_known, cpiMonth: k.cpi_known_month, rate: +k.rate_known, ratePeriod: k.rate_known_period || '' } : { cpi: cpi[i], cpiMonth: '', rate: rate[i], ratePeriod: '' };
    });
    const macroMeta = {
      cpi: aggMeta(usedM, usedM[0] && 'cpi_reliability' in usedM[0] ? 'cpi_reliability' : 'reliability', usedM[0] && 'cpi_source' in usedM[0] ? 'cpi_source' : 'source'),
      rate: aggMeta(usedM, usedM[0] && 'rate_reliability' in usedM[0] ? 'rate_reliability' : 'reliability', usedM[0] && 'rate_source' in usedM[0] ? 'rate_source' : 'source')
    };
    return { dates, price, tr, cpi, rate, known, meta, macroMeta };
  }

  // ---------- Kalkulu-laguntzak ----------
  function commissionFor(sc, amount) {
    if (amount <= 0) return 0;
    return Math.max(sc.commission.min, Math.round(amount * sc.commission.rate));
  }

  function assetValues(state, data, i) {
    const out = {};
    for (const a of Object.keys(state.units)) out[a] = Math.round(state.units[a] * data.price[a][i]);
    return out;
  }

  function totalValue(state, data, i) {
    const v = assetValues(state, data, i);
    return state.cash + Object.values(v).reduce((s, x) => s + x, 0);
  }

  function realValue(value, data, i) {
    return Math.round(value * data.cpi[0] / data.cpi[i]);
  }

  function isEuro(sc, date) {
    return !!sc.euroFrom && date >= sc.euroFrom;
  }

  function ptaToEur(pta) {
    return pta / EUR_PTA;
  }

  function snapshot(state, data, i, extra) {
    const values = assetValues(state, data, i);
    const total = state.cash + Object.values(values).reduce((s, x) => s + x, 0);
    return Object.assign({ turn: i, date: data.dates[i], cash: state.cash, values, total, real: realValue(total, data, i) }, extra || {});
  }

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  // ---------- Partida ----------
  function newGame(sc, data, opts) {
    opts = opts || {};
    const state = {
      format: 'burtsa-sim/1',
      scenarioId: sc.id,
      alias: opts.alias || '',
      level: opts.level || 'erraza',
      mode: opts.mode || 'librea',
      options: {
        reinvest: !!opts.reinvest,
        reasonRequired: opts.reasonRequired !== false,
        countdown: !!opts.countdown,
        guided: opts.guided !== false,
        scene: opts.scene !== false
      },
      turn: 0,
      cash: sc.capital,
      units: Object.fromEntries(sc.assets.map((a) => [a, 0])),
      ops: [],
      decisions: [],
      history: [],
      finished: false
    };
    state.history.push(snapshot(state, data, 0, { dividends: 0, interest: 0 }));
    return state;
  }

  /**
   * Aginduak aurreikusi (ezer aldatu gabe). orders: [{asset, side:'buy'|'sell', pct}]
   * Salmentak lehenengo; erosketen % salmenten ondoren gordailuan dagoen diruaren gainean da.
   */
  function previewOrders(state, sc, data, orders) {
    const i = state.turn;
    let cash = state.cash;
    const units = Object.assign({}, state.units);
    const lines = [];
    const active = (orders || []).filter((o) => o && o.pct > 0 && (o.side === 'buy' || o.side === 'sell'));
    for (const o of active.filter((x) => x.side === 'sell')) {
      const p = data.price[o.asset][i];
      const pct = Math.min(100, o.pct);
      const u = pct >= 100 ? units[o.asset] : units[o.asset] * pct / 100;
      const amount = Math.round(u * p);
      if (amount <= 0) { lines.push({ asset: o.asset, side: 'sell', pct, amount: 0, commission: 0, error: 'nothingToSell' }); continue; }
      const commission = commissionFor(sc, amount);
      // Salmentak ezin du komisioa ordaindu: ez da egiten (bestela gordailua negatibo gera liteke).
      if (amount <= commission) { lines.push({ asset: o.asset, side: 'sell', pct, amount: 0, commission: 0, error: 'tooSmall' }); continue; }
      units[o.asset] -= u;
      if (pct >= 100) units[o.asset] = 0;
      cash += amount - commission;
      lines.push({ asset: o.asset, side: 'sell', pct, amount, commission });
    }
    const buys = active.filter((x) => x.side === 'buy');
    const buyPct = buys.reduce((s, o) => s + o.pct, 0);
    if (buyPct > 100) return { ok: false, error: 'buyOver', lines, cash, units };
    const base = cash;
    for (const o of buys) {
      const p = data.price[o.asset][i];
      const amount = Math.floor(base * o.pct / 100);
      const commission = commissionFor(sc, amount);
      if (amount <= commission || !(p > 0)) { lines.push({ asset: o.asset, side: 'buy', pct: o.pct, amount: 0, commission: 0, error: 'tooSmall' }); continue; }
      units[o.asset] += (amount - commission) / p;
      cash -= amount;
      lines.push({ asset: o.asset, side: 'buy', pct: o.pct, amount, commission });
    }
    return { ok: !lines.some((l) => l.error === 'tooSmall'), error: lines.find((l) => l.error)?.error, lines, cash, units };
  }

  function applyDecisions(state, sc, data, orders, reason) {
    const pv = previewOrders(state, sc, data, orders);
    if (pv.error === 'buyOver') throw new Error('buyOver');
    const s = clone(state);
    const i = s.turn;
    const before = snapshot(s, data, i);
    const done = pv.lines.filter((l) => !l.error);
    s.cash = pv.cash;
    s.units = pv.units;
    for (const l of done) s.ops.push(Object.assign({ turn: i, date: data.dates[i] }, l));
    const after = snapshot(s, data, i);
    s.decisions.push({ turn: i, date: data.dates[i], reason: (reason || '').trim(), orders: done, before: before.total, after: { values: after.values, cash: after.cash, total: after.total } });
    return s;
  }

  /** Txanda itxi: i datatik i+1 datara. Dibidenduak eta interesak kobratu. */
  function closeTurn(state, sc, data) {
    const s = clone(state);
    const i = s.turn, j = i + 1;
    if (j >= data.dates.length) throw new Error('noMoreTurns');
    const yf = yearFrac(data.dates[i], data.dates[j]);
    const interest = Math.round(s.cash * data.rate[i] / 100 * yf);
    let dividends = 0;
    const divBy = {};
    for (const a of Object.keys(s.units)) {
      const p0 = data.price[a][i], p1 = data.price[a][j];
      if (!(p0 > 0) || !(s.units[a] > 0)) { divBy[a] = 0; continue; }
      const perUnit = p0 * (data.tr[a][j] / data.tr[a][i]) - p1;
      const d = Math.round(s.units[a] * perUnit);
      divBy[a] = d;
      if (d <= 0) continue;
      if (s.options.reinvest && p1 > 0) s.units[a] += d / p1;
      else s.cash += d;
      dividends += d;
    }
    s.cash += interest;
    // Gertaera bereziak: trukea (canje) edo burtsatik kanporatzea.
    for (const ev of (sc.events || []).filter((e) => e.turn === j)) {
      if (ev.type === 'swap' && s.units[ev.from] != null) {
        s.units[ev.to] = (s.units[ev.to] || 0) + s.units[ev.from] * ev.ratio;
        s.units[ev.from] = 0;
      } else if (ev.type === 'delist' && s.units[ev.asset] != null) {
        s.cash += Math.round(s.units[ev.asset] * (ev.payout ?? 0));
        s.units[ev.asset] = 0;
      }
    }
    s.turn = j;
    s.history.push(snapshot(s, data, j, { dividends, interest, divBy, reinvested: s.options.reinvest }));
    if (j === data.dates.length - 1) s.finished = true;
    return s;
  }

  // ---------- Erreferentziak ----------
  function simulate(sc, data, ordersAtStart, opts) {
    let s = newGame(sc, data, Object.assign({ reinvest: true }, opts || {}));
    if (ordersAtStart && ordersAtStart.length) s = applyDecisions(s, sc, data, ordersAtStart, '');
    while (!s.finished) s = closeTurn(s, sc, data);
    return s;
  }

  function benchmarks(sc, data) {
    const idx = sc.assets[0];
    const bh = simulate(sc, data, [{ asset: idx, side: 'buy', pct: 100 }]);
    const dep = simulate(sc, data, []);
    const infl = data.dates.map((_, i) => Math.round(sc.capital * data.cpi[i] / data.cpi[0]));
    return {
      buyHold: bh.history.map((h) => h.total),
      deposit: dep.history.map((h) => h.total),
      inflation: infl
    };
  }

  // ---------- Dibertsifikazioa: zorro banatua eta muturrak ----------
  /**
   * Zorro banatua: txanda bakoitzean ikasleak burtsan zuen zati bera, aktibo guztien artean berdin banatuta
   * (dibidenduekin), eta gainerakoa gordailuan. Komisiorik gabe. Gainera, dena aktibo bakarrean: onena eta txarrena.
   */
  function diversification(state, sc, data) {
    const n = data.dates.length - 1;
    const years = yearFrac(data.dates[0], data.dates[n]);
    const cap = sc.capital;
    const stats = (series) => ({ series, final: series[n], realAnnual: annualized(cap, realValue(series[n], data, n), years), drawdown: maxDrawdown(series) });
    const V = [cap];
    let w = 0, wSum = 0;
    for (let i = 0; i < n; i++) {
      const d = state.decisions.find((x) => x.turn === i);
      if (d && d.after.total > 0) w = (d.after.total - d.after.cash) / d.after.total;
      wSum += w;
      // Burtsatik kanpo dauden aktiboak (prezioa 0) ez dira sartzen.
      const live = sc.assets.filter((a) => data.tr[a][i] > 0);
      const gEq = live.reduce((x, a) => x + data.tr[a][i + 1] / data.tr[a][i], 0) / live.length;
      const gCash = 1 + data.rate[i] / 100 * yearFrac(data.dates[i], data.dates[i + 1]);
      V.push(V[i] * (w * gEq + (1 - w) * gCash));
    }
    const single = sc.assets.map((a) => Object.assign({ asset: a }, stats(data.tr[a].map((v) => cap * v / data.tr[a][0]))));
    single.sort((a, b) => b.final - a.final);
    return { spread: stats(V), best: single[0], worst: single[single.length - 1], avgEquity: n ? wSum / n : 0 };
  }

  // ---------- Txostena ----------
  function annualized(v0, v1, years) {
    if (!(years > 0) || v0 <= 0) return 0;
    return Math.pow(v1 / v0, 1 / years) - 1;
  }

  function maxDrawdown(values) {
    let peak = -Infinity, worst = 0, at = null;
    values.forEach((v, k) => {
      if (v > peak) peak = v;
      const dd = peak > 0 ? v / peak - 1 : 0;
      if (dd < worst) { worst = dd; at = k; }
    });
    return { value: worst, at };
  }

  function report(state, sc, data) {
    const n = data.dates.length - 1;
    const years = yearFrac(data.dates[0], data.dates[n]);
    const cap = sc.capital;
    const totals = state.history.map((h) => h.total);
    const final = totals[totals.length - 1];
    const finalReal = realValue(final, data, n);
    const bm = benchmarks(sc, data);
    const th = sc.thresholds || { drop: 15, rise: 20, concentration: 60 };

    const pctChange = (a, i) => (i > 0 && data.price[a][i - 1] > 0 ? data.price[a][i] / data.price[a][i - 1] - 1 : null);
    const sellsAfterDrop = state.ops.filter((o) => o.side === 'sell' && o.turn > 0 && pctChange(o.asset, o.turn) <= -th.drop / 100)
      .map((o) => ({ turn: o.turn, date: o.date, asset: o.asset, change: pctChange(o.asset, o.turn) }));
    const buysAfterRise = state.ops.filter((o) => o.side === 'buy' && o.turn > 0 && pctChange(o.asset, o.turn) >= th.rise / 100)
      .map((o) => ({ turn: o.turn, date: o.date, asset: o.asset, change: pctChange(o.asset, o.turn) }));

    let maxConc = { share: 0, asset: null, turn: null };
    const consider = (values, total, turn) => {
      if (total <= 0) return;
      for (const [a, v] of Object.entries(values)) {
        const sh = v / total;
        if (sh > maxConc.share) maxConc = { share: sh, asset: a, turn };
      }
    };
    state.history.forEach((h) => consider(h.values, h.total, h.turn));
    state.decisions.forEach((d) => consider(d.after.values, d.after.total, d.turn));

    const justifications = state.decisions.filter((d) => d.reason || d.orders.length || d.prediction).map((d) => {
      const nextH = state.history.find((h) => h.turn === d.turn + 1);
      return {
        turn: d.turn, date: d.date, reason: d.reason, orders: d.orders, prediction: d.prediction || null, explanation: d.explanation || '', check: d.check || null,
        // Erabakiaren ondoren zorroak 0 balio badu, hurrengo aldiaren aldaketa ezin da kalkulatu.
        portfolioChange: nextH && d.after.total > 0 ? nextH.total / d.after.total - 1 : null,
        portfolioNA: !!nextH && !(d.after.total > 0),
        assetChanges: Object.fromEntries(d.orders.map((o) => [o.asset, data.price[o.asset][d.turn + 1] / data.price[o.asset][d.turn] - 1]))
      };
    });

    const bmFinal = (arr) => ({ final: arr[n], real: realValue(arr[n], data, n), nominalAnnual: annualized(cap, arr[n], years), realAnnual: annualized(cap, realValue(arr[n], data, n), years) });

    return {
      years,
      capital: cap,
      final, finalReal,
      nominalAnnual: annualized(cap, final, years),
      realAnnual: annualized(cap, finalReal, years),
      drawdown: maxDrawdown(totals),
      benchmarks: { buyHold: bmFinal(bm.buyHold), deposit: bmFinal(bm.deposit), inflation: bmFinal(bm.inflation) },
      series: { portfolio: totals, buyHold: bm.buyHold, deposit: bm.deposit, inflation: bm.inflation },
      behaviour: {
        ops: state.ops.length,
        commissions: state.ops.reduce((s, o) => s + o.commission, 0),
        dividends: state.history.reduce((s, h) => s + (h.dividends || 0), 0),
        interest: state.history.reduce((s, h) => s + (h.interest || 0), 0),
        sellsAfterDrop, buysAfterRise, maxConc, thresholds: th
      },
      justifications
    };
  }

  /** Irakaslearen panelerako laburpena (esportatutako fitxategian doa). */
  function summary(state, sc, data) {
    const r = report(state, sc, data);
    return {
      final: r.final, finalReal: r.finalReal, nominalAnnual: r.nominalAnnual, realAnnual: r.realAnnual,
      drawdown: r.drawdown.value, ops: r.behaviour.ops, commissions: r.behaviour.commissions,
      maxConc: r.behaviour.maxConc.share, reasons: state.decisions.filter((d) => d.reason).length, reflections: reflectionsDone(state),
      buyHoldRealAnnual: r.benchmarks.buyHold.realAnnual, depositRealAnnual: r.benchmarks.deposit.realAnnual
    };
  }

  // ---------- Irabaziaren deskonposizioa ----------
  /**
   * i txandatik i+1era: aktibo bakoitzean prezioaren aldaketa, dibidenduak eta komisioak; gordailuan interesak.
   * Guztien batura = zorroaren balioa txandaren amaieran − erabakien aurreko balioa.
   */
  function periodBreakdown(state, sc, data, i) {
    const d = state.decisions.find((x) => x.turn === i);
    const h1 = state.history.find((h) => h.turn === i + 1);
    if (!d || !h1) return null;
    const rows = [];
    for (const a of sc.assets) {
      const start = d.after.values[a] || 0;
      const price = Math.round(start * (data.price[a][i + 1] / data.price[a][i] - 1));
      const dividends = (h1.divBy && h1.divBy[a]) || 0;
      const commission = state.ops.filter((o) => o.turn === i && o.asset === a).reduce((x, o) => x + o.commission, 0);
      if (!start && !commission) continue;
      rows.push({ asset: a, start, price, dividends, commission, net: price + dividends - commission });
    }
    const sum = (k) => rows.reduce((x, r) => x + r[k], 0);
    const interest = h1.interest || 0;
    const totals = { price: sum('price'), dividends: sum('dividends'), commission: sum('commission'), interest };
    totals.net = totals.price + totals.dividends + totals.interest - totals.commission;
    return { rows, cash: d.after.cash, interest, totals, before: d.before, after: h1.total };
  }
  /** Partida osoa: kategoria bakoitzaren batura. */
  function gameBreakdown(state, sc, data) {
    const out = { price: 0, dividends: 0, interest: 0, commission: 0, net: 0 };
    for (const d of state.decisions) {
      const b = periodBreakdown(state, sc, data, d.turn);
      if (!b) continue;
      for (const k of Object.keys(out)) out[k] += b.totals[k];
    }
    return out;
  }

  // ---------- Hausnarketa: bi erabaki ----------
  /** Hausnartzeko bi erabaki proposatu: ondoren emaitzarik onena eta txarrena izan zutenak. */
  function suggestReflection(state, sc, data) {
    const all = report(state, sc, data).justifications.filter((j) => j.portfolioChange != null);
    const active = all.filter((j) => j.orders.length);
    const js = active.length >= 2 ? active : all;
    if (!js.length) return [];
    const sorted = js.slice().sort((a, b) => b.portfolioChange - a.portfolioChange);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    return best === worst ? [best.turn] : [best.turn, worst.turn];
  }
  /** Osatutako hausnarketak: erabakia (mantendu/aldatu) eta zergatia idatzita. */
  function reflectionsDone(state) {
    // Erabaki bera bi aldiz hausnartuta, behin bakarrik zenbatzen da.
    const seen = new Set();
    return (state.reflection || []).filter((x) => {
      if (!x || !x.verdict || !String(x.why || '').trim() || seen.has(x.turn)) return false;
      seen.add(x.turn); return true;
    }).length;
  }

  // ---------- Txanda gidatua: iragarpenak ----------
  /** Aldaketa bat hiru kategoriatan: 'up', 'flat' edo 'down' (atalasea: ±band). */
  function direction(change, band) {
    return change > band ? 'up' : change < -band ? 'down' : 'flat';
  }
  /** Lehen txandako iragarpenak eta gertatutakoa: indizea (±% 5) eta erosteko ahalmena (±% 1). */
  function checkPrediction(state, sc, data) {
    const d = state.decisions.find((x) => x.turn === 0);
    const h1 = state.history.find((h) => h.turn === 1);
    if (!d?.prediction || !h1) return null;
    const idx = sc.assets[0];
    const indexChange = data.price[idx][1] / data.price[idx][0] - 1;
    const start = state.history[0].total;
    const nominalChange = h1.total / start - 1;
    const priceChange = data.cpi[1] / data.cpi[0] - 1;
    const realChange = realValue(h1.total, data, 1) / start - 1;
    return {
      index: { said: d.prediction.index, actual: direction(indexChange, 0.05), change: indexChange },
      real: { said: d.prediction.real, actual: direction(realChange, 0.01), change: realChange },
      start, end: h1.total, nominalChange, priceChange, realChange,
      needed: Math.round(start * data.cpi[1] / data.cpi[0]), endReal: realValue(h1.total, data, 1)
    };
  }

  // ---------- Desblokeo-kodeak ----------
  function unlockCode(scenarioId, turn) {
    let h = 0x811c9dc5;
    const str = `burtsa|${scenarioId}|${turn}`;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
    return String(h % 10000).padStart(4, '0');
  }

  /** Datuen hatz-marka: datuak aldatzen badira, datu zaharrekin gordetako partidak ez dira nahasten. */
  function dataFingerprint(data) {
    const parts = [data.dates.join(',')];
    for (const a of Object.keys(data.price).sort()) parts.push(a, data.price[a].map((v) => v.toFixed(4)).join(','), data.tr[a].map((v) => v.toFixed(4)).join(','));
    parts.push(data.cpi.map((v) => v.toFixed(3)).join(','), data.rate.map((v) => v.toFixed(2)).join(','));
    const str = parts.join('|');
    let h = 0x811c9dc5;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(36);
  }

  // ---------- Euskarazko formatuak ----------
  /** -ko ala -eko: zenbakia nola irakurtzen den (bokalez ala kontsonantez amaitzen den). */
  function yearSuffix(year) {
    const n = year % 100;
    if (n === 0) return year % 1000 === 0 ? 'ko' : 'eko'; // mila → ko; ehun → eko
    const r = n % 20;
    if (r === 0) return 'ko';                              // hogei, berrogei, hirurogei, laurogei
    return [1, 5, 10, 15].includes(r) ? 'eko' : 'ko';      // bat, bost, hamar, hamabost
  }

  function formatNumber(x, decimals) {
    decimals = decimals || 0;
    const neg = x < 0;
    const fixed = Math.abs(x).toFixed(decimals);
    const [int, dec] = fixed.split('.');
    const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '−' : '') + withDots + (dec ? ',' + dec : '');
  }

  /** % 20 ; aldaketetan zeinua aurretik: +% 4,3 / −% 4,3 */
  function formatPct(ratio, decimals, signed) {
    const v = ratio * 100;
    const d = decimals == null ? 1 : decimals;
    const body = formatNumber(Math.abs(v), d);
    // Zerora biribiltzen den balioak ez du zeinurik: «% 0,0», ez «−% 0,0».
    const zero = +Math.abs(v).toFixed(d) === 0;
    const sign = zero ? '' : signed ? (v > 0 ? '+' : '−') : (v < 0 ? '−' : '');
    return `${sign}% ${body}`;
  }

  function formatDate(date, mode, months) {
    const y = +date.slice(0, 4), m = +date.slice(5, 7), d = +date.slice(8, 10);
    const yr = `${y}${yearSuffix(y)}`;
    if (mode === 'year') return yr;
    if (mode === 'month') return `${yr} ${months[m - 1]}`;
    return `${yr} ${months[m - 1]}ren ${d}a`;
  }

  // ---------- Balidatzailea ----------
  function validate(bundle) {
    const errors = [];
    const { scenarios, assets, series, macro, known, news, sources, glossary } = bundle;
    const srcIds = new Set(sources.map((s) => s.id));
    for (const sc of scenarios.filter((x) => x.available)) {
      const dates = sc.turns.map((t) => t.date);
      for (let k = 1; k < dates.length; k++) if (!(dates[k] > dates[k - 1])) errors.push(`${sc.id}: datak ez daude ordenan (${dates[k]})`);
      if (!sc.turns[sc.turns.length - 1].final) errors.push(`${sc.id}: azken txandak "final" izan behar du`);
      for (const a of sc.assets) {
        if (!assets[a]) errors.push(`${sc.id}: ${a} aktiboa ez dago katalogoan`);
        for (const d of dates) {
          const r = series.find((x) => x.asset === a && x.date === d);
          if (!r || !isFinite(+r.price) || !isFinite(+r.tr)) errors.push(`${sc.id}: ${a} aktiboak ez du baliorik ${d} datan`);
          else {
            for (const s of r.source.split(';')) if (!srcIds.has(s)) errors.push(`${sc.id}: ${a} ${d}: "${s}" iturria ez da existitzen`);
            if (!['egiaztatua', 'kalkulatua', 'hurbilekoa', 'proba'].includes(r.reliability)) errors.push(`${sc.id}: ${a} ${d}: fidagarritasun-etiketa okerra`);
          }
        }
      }
      for (const d of dates) {
        if (known) {
          const k = known.find((x) => x.date === d);
          if (!k || !isFinite(+k.cpi_known) || !isFinite(+k.rate_known)) errors.push(`${sc.id}: known.csv: daturik ez ${d} datan`);
          else if (!(k.cpi_known_month < d.slice(0, 7)) || (/^\d{4}-\d\d$/.test(k.rate_known_period) && !(k.rate_known_period < d.slice(0, 7))) || (/^\d{4}$/.test(k.rate_known_period) && !(k.rate_known_period < d.slice(0, 4)))) errors.push(`${sc.id}: known.csv: ${d} datako datua ez da aurretik argitaratutakoa`);
        }
        const r = macro.find((x) => x.date === d);
        if (!r || !isFinite(+r.cpi) || !isFinite(+r.deposit_rate)) errors.push(`${sc.id}: makro-daturik ez ${d} datan`);
        else {
          const srcs = [r.source, r.cpi_source, r.rate_source].filter(Boolean).join(';').split(';');
          for (const s of srcs) if (!srcIds.has(s)) errors.push(`${sc.id}: makro ${d}: "${s}" iturria ez da existitzen`);
          for (const rel of [r.reliability, r.cpi_reliability, r.rate_reliability].filter(Boolean)) {
            if (!REL_ORDER.includes(rel)) errors.push(`${sc.id}: makro ${d}: fidagarritasun-etiketa okerra`);
          }
        }
      }
      const nn = news[sc.id] || [];
      for (let t = 0; t < dates.length - 1; t++) {
        const tn = nn.find((x) => x.turn === t);
        if (!tn) { errors.push(`${sc.id}: ${t}. txandak ez du berririk`); continue; }
        if (tn.news.length < 3) errors.push(`${sc.id}: ${t}. txandak 3 berri baino gutxiago ditu`);
        if (!tn.news.some((x) => x.type === 'zarata')) errors.push(`${sc.id}: ${t}. txandak ez du zarata-berririk`);
        if (!tn.reveal) errors.push(`${sc.id}: ${t}. txandak ez du «Zer gertatu zen» testurik`);
        for (const x of tn.news) {
          if (!NEWS_TYPES.includes(x.type)) errors.push(`${sc.id}: ${t}. txanda: "${x.type}" mota ezezaguna`);
          if (!x.note || !x.note.source) errors.push(`${sc.id}: ${t}. txanda: "${x.title}" berriak ez du iturririk irakaslearen oharrean`);
        }
      }
    }
    if (!Array.isArray(glossary) || !glossary.length) errors.push('Glosarioa hutsik dago');
    return errors;
  }

  // ---------- Irakaslearen panela: inportatutako partidak ----------
  /** Inportatutako partidaren gakoa: partidaren identifikatzailea; fitxategi zaharretan, edukiaren hatz-marka. */
  function importKey(o) {
    if (o.sim || o.example) return `${o.alias}|${o.savedAt || ''}`;
    if (o.state.gameId) return `g:${o.state.gameId}`;
    const str = [o.alias, o.scenarioId, JSON.stringify((o.state.decisions || []).map((d) => [d.turn, d.reason, (d.orders || []).map((x) => [x.asset, x.side, x.pct])]))].join('|');
    let h = 0x811c9dc5;
    for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
    return `c:${o.scenarioId}:${h.toString(36)}`;
  }
  function rowGameId(r) { return r.gameId || (typeof r.id === 'string' && r.id.startsWith('g:') ? r.id.slice(2) : null); }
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
    return da.slice(0, n).some((d) => String(d.reason || '').trim());
  }
  /** a hobea den b baino: aurrerapena, gero esportazio berriena (bi datak badaude), gero lan idatzi gehiena. */
  function betterRow(a, b) {
    const work = (r) => [reflectionsDone(r), Object.keys(r.selfEval || {}).length, (r.decisions || []).filter((d) => d.explanation).length, (r.decisions || []).reduce((x, d) => x + String(d.reason || '').length, 0)];
    const cmp = (x, y) => { for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
    let c = cmp([a.finished ? 1 : 0, (a.decisions || []).length], [b.finished ? 1 : 0, (b.decisions || []).length]);
    if (c) return c > 0;
    if (a.exportedAt && b.exportedAt && a.exportedAt !== b.exportedAt) return a.exportedAt > b.exportedAt;
    return cmp(work(a), work(b)) > 0;
  }
  /** Errenkada berria panelean sartu: partida bera bada, errenkada bakarra geratzen da (onena), identifikatzaile berriarekin. */
  function mergeImported(rows, row) {
    const same = rows.filter((r) => sameGame(r, row));
    if (!same.length) return { rows: rows.concat(row), dup: false };
    const keep = [row, ...same].reduce((a, b) => (betterRow(b, a) ? b : a));
    const gid = [row, ...same].map(rowGameId).find(Boolean) || null;
    const merged = Object.assign({}, keep, { gameId: gid, id: gid ? `g:${gid}` : keep.id });
    const at = rows.indexOf(same[0]);
    const out = rows.filter((r) => !same.includes(r));
    out.splice(at, 0, merged);
    return { rows: out, dup: true };
  }
  /** Mediana; zenbaki ez direnak baztertuta. */
  function median(values) {
    const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    const n = v.length, mid = Math.floor(n / 2);
    return !n ? null : n % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  }

  return {
    EUR_PTA, NEWS_TYPES, parseCSV, buildData, yearFrac, commissionFor, assetValues, totalValue, realValue,
    isEuro, ptaToEur, newGame, previewOrders, applyDecisions, closeTurn, simulate, benchmarks, annualized,
    maxDrawdown, report, summary, direction, checkPrediction, periodBreakdown, gameBreakdown, suggestReflection, reflectionsDone, diversification, unlockCode, dataFingerprint, importKey, sameGame, betterRow, mergeImported, median, yearSuffix, formatNumber, formatPct, formatDate, validate
  };
});
