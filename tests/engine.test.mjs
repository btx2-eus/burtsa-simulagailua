// Motorraren proba minimoak. Exekutatu: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../src/engine.js');
const read = (p) => readFileSync(new URL(`../src/data/${p}`, import.meta.url), 'utf8');

const cat = JSON.parse(read('scenarios.json'));
const sc0 = cat.scenarios.find((s) => s.id === '1990');
const series = E.parseCSV(read('series.csv'));
const macro = E.parseCSV(read('macro.csv'));
const data = E.buildData(sc0, series, macro);
const n = data.dates.length - 1;

test('indizea erosi eta ez ukitzeak indizea dibidenduekin erreproduzitzen du (komisiorik gabe)', () => {
  const sc = { ...sc0, commission: { rate: 0, min: 0 } };
  const s = E.simulate(sc, data, [{ asset: 'indizea', side: 'buy', pct: 100 }]);
  const expected = sc.capital * data.tr.indizea[n] / data.tr.indizea[0];
  // Dibidenduak pezeta osotara biribiltzen dira txanda bakoitzean: errorea < 1 pta txandako.
  assert.ok(Math.abs(s.history[n].total - expected) <= n, `${s.history[n].total} vs ${expected}`);
  // Komisioarekin, erreferentziak motor bera erabiltzen du.
  const bm = E.benchmarks(sc0, data);
  const withComm = (sc0.capital - E.commissionFor(sc0, sc0.capital)) * data.tr.indizea[n] / data.tr.indizea[0];
  assert.ok(Math.abs(bm.buyHold[n] - withComm) <= n);
});

test('errentagarritasun errealak KPIarekin bat egiten du', () => {
  const s = E.newGame(sc0, data, {});
  const v = 1_000_000;
  assert.equal(E.realValue(v, data, 0), v);
  const r = E.realValue(Math.round(v * data.cpi[n] / data.cpi[0]), data, n);
  assert.ok(Math.abs(r - v) <= 1);
  // Inflazioaren erreferentziak balio erreal konstantea du.
  const bm = E.benchmarks(sc0, data);
  for (let i = 0; i <= n; i++) assert.ok(Math.abs(E.realValue(bm.inflation[i], data, i) - sc0.capital) <= 1);
  assert.equal(s.cash, sc0.capital);
});

test('euroetarako bihurketa truke finkoarekin', () => {
  assert.equal(E.EUR_PTA, 166.386);
  assert.equal(Math.round(E.ptaToEur(166386) * 100) / 100, 1000);
  assert.equal(Math.round(E.ptaToEur(1_000_000) * 100) / 100, 6010.12);
  assert.ok(E.isEuro(sc0, '1999-01-04'));
  assert.ok(!E.isEuro(sc0, '1998-10-08'));
});

test('dena gordailuan: interesak bakarrik', () => {
  const s = E.simulate(sc0, data, []);
  let v = sc0.capital;
  for (let i = 0; i < n; i++) v += Math.round(v * data.rate[i] / 100 * E.yearFrac(data.dates[i], data.dates[i + 1]));
  assert.equal(s.history[n].total, v);
});

test('komisioak eta aginduak', () => {
  let s = E.newGame(sc0, data, {});
  s = E.applyDecisions(s, sc0, data, [{ asset: 'bankuak', side: 'buy', pct: 50 }, { asset: 'indizea', side: 'buy', pct: 50 }], 'proba');
  assert.equal(s.ops.length, 2);
  assert.equal(s.ops[0].commission, 2500);
  assert.equal(s.cash, 0);
  assert.equal(E.totalValue(s, data, 0), 1_000_000 - 5000);
  assert.throws(() => E.applyDecisions(E.newGame(sc0, data, {}), sc0, data, [{ asset: 'bankuak', side: 'buy', pct: 70 }, { asset: 'indizea', side: 'buy', pct: 40 }]), /buyOver/);
  // Salmenta erdia
  s = E.closeTurn(s, sc0, data);
  const before = s.units.bankuak;
  s = E.applyDecisions(s, sc0, data, [{ asset: 'bankuak', side: 'sell', pct: 50 }], '');
  assert.ok(Math.abs(s.units.bankuak - before / 2) < 1e-9);
  // Komisio minimoa
  assert.equal(E.commissionFor(sc0, 10_000), 500);
});

test('zero balio duen aktiboa, trukea eta kanporatzea', () => {
  const sc = { id: 'x', capital: 1000, commission: { rate: 0, min: 0 }, assets: ['a', 'b'], turns: [{ date: '2000-01-01' }, { date: '2001-01-01' }, { date: '2002-01-01', final: true }],
    events: [{ turn: 2, type: 'swap', from: 'a', to: 'b', ratio: 0.5 }] };
  const d = { dates: ['2000-01-01', '2001-01-01', '2002-01-01'], price: { a: [100, 50, 0], b: [100, 100, 100] }, tr: { a: [100, 50, 0], b: [100, 100, 100] }, cpi: [100, 100, 100], rate: [0, 0, 0] };
  let s = E.newGame(sc, d, {});
  s = E.applyDecisions(s, sc, d, [{ asset: 'a', side: 'buy', pct: 100 }], '');
  s = E.closeTurn(s, sc, d);
  assert.equal(E.totalValue(s, d, 1), 500);
  s = E.closeTurn(s, sc, d);
  assert.equal(s.units.a, 0);
  assert.equal(s.units.b, 5);
  // Kanporatzea, ordainik gabe: balioa zero.
  const sc2 = { ...sc, events: [{ turn: 2, type: 'delist', asset: 'a', payout: 0 }] };
  let s2 = E.applyDecisions(E.newGame(sc2, d, {}), sc2, d, [{ asset: 'a', side: 'buy', pct: 100 }], '');
  s2 = E.closeTurn(E.closeTurn(s2, sc2, d), sc2, d);
  assert.equal(s2.history[2].total, 0);
});

test('txostena: jokabidea eta beherakada handiena', () => {
  let s = E.newGame(sc0, data, { reinvest: false });
  s = E.applyDecisions(s, sc0, data, [{ asset: 'eraikuntza', side: 'buy', pct: 100 }], 'Expo');
  s = E.closeTurn(s, sc0, data);
  s = E.applyDecisions(s, sc0, data, [{ asset: 'eraikuntza', side: 'sell', pct: 100 }], 'izua');
  while (!s.finished) s = E.closeTurn(s, sc0, data);
  const r = E.report(s, sc0, data);
  assert.equal(r.behaviour.ops, 2);
  assert.equal(r.behaviour.sellsAfterDrop.length, 1);
  assert.ok(r.behaviour.maxConc.share > 0.99);
  // 1990: IBEX 35a −% 25; eraikuntzako saskiak indizeari jarraitzen dio urte horretan.
  assert.ok(r.drawdown.value < -0.2);
  assert.equal(r.justifications.length, 2);
});

test('desblokeo-kodeak deterministak dira eta lau zifrakoak', () => {
  const a = E.unlockCode('1990', 3), b = E.unlockCode('1990', 3);
  assert.equal(a, b);
  assert.match(a, /^\d{4}$/);
  assert.notEqual(E.unlockCode('1990', 3), E.unlockCode('1990', 4));
});

test('euskarazko datak eta ehunekoak', () => {
  const ex = { 1987: '1987ko', 1990: '1990eko', 1975: '1975eko', 2008: '2008ko', 2010: '2010eko', 2020: '2020ko', 2001: '2001eko', 2000: '2000ko', 1900: '1900eko', 1992: '1992ko', 1995: '1995eko' };
  for (const [y, s] of Object.entries(ex)) assert.equal(`${y}${E.yearSuffix(+y)}`, s);
  const months = ['urtarrila', 'otsaila', 'martxoa', 'apirila', 'maiatza', 'ekaina', 'uztaila', 'abuztua', 'iraila', 'urria', 'azaroa', 'abendua'];
  assert.equal(E.formatDate('1987-10-19', 'day', months), '1987ko urriaren 19a');
  assert.equal(E.formatDate('1990-01-02', 'month', months), '1990eko urtarrila');
  assert.equal(E.formatPct(0.2, 0), '% 20');
  assert.equal(E.formatPct(-0.043, 1, true), '−% 4,3');
  assert.equal(E.formatPct(-0.0001, 1, true), '% 0,0');
  assert.equal(E.formatPct(-0.0004, 0), '% 0');
  assert.equal(E.formatNumber(1234567), '1.234.567');
});

test('balidatzaileak datu pilotoak onartzen ditu', () => {
  const errors = E.validate({
    scenarios: cat.scenarios, assets: cat.assets, series, macro,
    news: JSON.parse(read('news.json')), sources: JSON.parse(read('sources.json')), glossary: JSON.parse(read('glossary.json'))
  });
  assert.deepEqual(errors, []);
});

test('datu errealak: IBEX 35aren urteko itxierak eta INEren inflazioa', () => {
  const raw = (d) => +series.find((r) => r.asset === 'indizea' && r.date === d).price;
  // Argitaratutako urteko aldaketak (Wikipedia / IESE): 1993 % 54,20; 1994 −% 14,59; 1999 % 18,35.
  assert.ok(Math.abs(raw('1994-01-03') / raw('1993-01-04') - 1.5420) < 0.0005);
  assert.ok(Math.abs(raw('1995-01-02') / raw('1994-01-03') - 0.8541) < 0.0005);
  assert.ok(Math.abs(raw('1999-12-31') / raw('1999-01-04') - 1.1835) < 0.0005);
  // 1998ko udako jaitsiera: uztailaren 17ko goitik urriaren 8ra.
  assert.ok(Math.abs(raw('1998-10-08') / raw('1998-07-17') - 0.6569) < 0.0005);
  // INE: abendutik abendurako inflazioa 1990ean % 6,5 eta 1999an % 2,9.
  const cpi = (d) => +macro.find((r) => r.date === d).cpi;
  assert.equal((cpi('1991-01-02') / cpi('1990-01-02') - 1).toFixed(3), '0.065');
  assert.equal((cpi('1999-12-31') / cpi('1999-01-04') - 1).toFixed(3), '0.029');
});

test('datuen hatz-marka aldatzen da datuak aldatzean', () => {
  const fp = E.dataFingerprint(data);
  assert.equal(fp, E.dataFingerprint(E.buildData(sc0, series, macro)));
  const changed = macro.map((r) => (r.date === '1995-01-02' ? { ...r, deposit_rate: '8.40' } : r));
  assert.notEqual(fp, E.dataFingerprint(E.buildData(sc0, series, changed)));
});

test('sektore-saskiek IESEren urteko errentagarritasunak erreproduzitzen dituzte', () => {
  const tr = (a, d) => +series.find((r) => r.asset === a && r.date === d).tr;
  const avg = (...xs) => xs.reduce((s, x) => s + 1 + x / 100, 0) / xs.length;
  // 1997: Santander % 88,0; BBV % 114,6; Popular % 71,6.
  assert.ok(Math.abs(tr('bankuak', '1998-01-02') / tr('bankuak', '1997-01-02') - avg(88.0, 114.6, 71.6)) < 1e-6);
  // 1999: Telefónica % 104,3.
  assert.ok(Math.abs(tr('telefonica', '1999-12-31') / tr('telefonica', '1999-01-04') - 2.043) < 1e-6);
  // Sektore-serieetan ez dago proba-daturik.
  assert.equal(series.filter((r) => r.reliability === 'proba').length, 0);
});

test('2020-2025: datu errealak, saskiak eta euro-zentimoak', () => {
  const sc = cat.scenarios.find((s) => s.id === '2020');
  const d = E.buildData(sc, series, macro);
  const at = (date) => d.dates.indexOf(date);
  // IBEX 35: 2019-12-31 (9.549,2) -> 2020-12-31 (8.073,7) eta 2025eko urtea (+% 49,3).
  assert.ok(Math.abs(d.price.indizea[at('2021-01-04')] / 100 - 8073.7 / 9549.2) < 1e-5);
  assert.ok(Math.abs(d.price.indizea[at('2025-12-31')] / d.price.indizea[at('2025-01-02')] - 17307.8 / 11595.0) < 1e-5);
  // Dibidenduekin indizeak gehiago ematen du.
  assert.ok(d.tr.indizea.at(-1) > d.price.indizea.at(-1));
  // INEren KPIa: 2021 % 6,5 eta 2022 % 5,7 (abendutik abendura).
  assert.ok(Math.abs(d.cpi[at('2022-01-03')] / d.cpi[at('2021-01-04')] - 1.0655) < 0.001);
  assert.ok(Math.abs(d.cpi[at('2023-01-02')] / d.cpi[at('2022-01-03')] - 1.0571) < 0.001);
  // Datu guztiak daude eta ez dago proba-daturik.
  for (const a of sc.assets) assert.ok(d.price[a].every(Number.isFinite), a);
  assert.equal(E.validate({ scenarios: [sc], assets: cat.assets, series, macro, news: JSON.parse(read('news.json')), sources: JSON.parse(read('sources.json')), glossary: JSON.parse(read('glossary.json')) }).length, 0);
  // Kapitala euro-zentimotan: 10.000 € = 1.000.000; komisioa gutxienez 5 €.
  assert.equal(sc.capital, 1000000);
  assert.equal(E.commissionFor(sc, 50000), 500);
  // Izua: 2020-03-16an dena saldu eta gordailuan utzi < ezer ez ukitu.
  const panic = E.simulate(sc, d, [{ asset: 'indizea', side: 'buy', pct: 100 }]);
  let s = E.newGame(sc, d, {});
  s = E.applyDecisions(s, sc, d, [{ asset: 'indizea', side: 'buy', pct: 100 }], 'hasiera');
  s = E.closeTurn(s, sc, d);
  s = E.applyDecisions(s, sc, d, [{ asset: 'indizea', side: 'sell', pct: 100 }], 'izua');
  while (!s.finished) s = E.closeTurn(s, sc, d);
  assert.ok(s.history.at(-1).total < panic.history.at(-1).total / 1.5);
});

test('txanda gidatua: iragarpenak gertatutakoarekin alderatzen dira', () => {
  let s = E.newGame(sc0, data, {});
  assert.equal(s.options.guided, true);
  s = E.applyDecisions(s, sc0, data, [], 'Gordailuak % 10 ematen du eta arriskurik ez');
  s.decisions[0].prediction = { index: 'up', real: 'up' };
  s = E.closeTurn(s, sc0, data);
  const cp = E.checkPrediction(s, sc0, data);
  // 1990: IBEX 35a −% 25 (behera); dena gordailuan: % 10,5 interesa, % 6,5 inflazioa -> erosteko ahalmena gora.
  assert.equal(cp.index.actual, 'down');
  assert.equal(cp.real.actual, 'up');
  assert.ok(Math.abs((1 + cp.nominalChange) / (1 + cp.priceChange) - 1 - cp.realChange) < 1e-3);
  assert.ok(cp.needed > cp.start);
  const r = E.report(s, sc0, data);
  assert.equal(r.justifications[0].prediction.index, 'up');
  assert.equal(E.direction(0.03, 0.05), 'flat');
});

test('irabaziaren deskonposizioa: prezioa + dibidenduak + interesak − komisioak = aldaketa', () => {
  for (const reinvest of [false, true]) {
    let s = E.newGame(sc0, data, { reinvest });
    s = E.applyDecisions(s, sc0, data, [{ asset: 'elektrikoak', side: 'buy', pct: 50 }, { asset: 'telefonica', side: 'buy', pct: 30 }], 'a');
    s = E.closeTurn(s, sc0, data);
    s = E.applyDecisions(s, sc0, data, [{ asset: 'telefonica', side: 'sell', pct: 100 }, { asset: 'bankuak', side: 'buy', pct: 40 }], 'b');
    s = E.closeTurn(s, sc0, data);
    for (const i of [0, 1]) {
      const b = E.periodBreakdown(s, sc0, data, i);
      const change = b.after - b.before;
      // Biribiltzeak: pezeta bat edo bi aktibo bakoitzeko.
      assert.ok(Math.abs(b.totals.net - change) <= 6, `${reinvest} ${i}: ${b.totals.net} vs ${change}`);
      assert.ok(b.totals.commission > 0);
    }
    const g = E.gameBreakdown(s, sc0, data);
    assert.ok(Math.abs(g.net - (s.history[2].total - sc0.capital)) <= 12);
  }
});

test('hausnarketa: emaitzarik onena eta txarrena proposatzen dira', () => {
  let s = E.newGame(sc0, data, {});
  let k = 0;
  while (!s.finished) {
    const side = k % 2 ? 'sell' : 'buy';
    s = E.applyDecisions(s, sc0, data, [{ asset: 'telefonica', side, pct: side === 'buy' ? 60 : 100 }], 'arrazoia ' + k++);
    s = E.closeTurn(s, sc0, data);
  }
  const turns = E.suggestReflection(s, sc0, data);
  assert.equal(turns.length, 2);
  const js = E.report(s, sc0, data).justifications;
  const ch = (t) => js.find((j) => j.turn === t).portfolioChange;
  assert.equal(ch(turns[0]), Math.max(...js.map((j) => j.portfolioChange)));
  assert.equal(ch(turns[1]), Math.min(...js.map((j) => j.portfolioChange)));
  s.reflection = [{ turn: turns[0], verdict: 'keep', why: 'Datuak' }, { turn: turns[1], verdict: 'change', why: '  ' }];
  assert.equal(E.reflectionsDone(s), 1);
  assert.equal(E.summary(s, sc0, data).reflections, 1);
});

test('dibertsifikazioa: zorro banatua eta aktibo bakarreko muturrak', () => {
  // Dena gordailuan: zorro banatua = gordailua.
  let s = E.simulate(sc0, data, []);
  let dv = E.diversification(s, sc0, data);
  const dep = E.report(s, sc0, data).benchmarks.deposit.final;
  assert.ok(Math.abs(dv.spread.final / dep - 1) < 0.002, `${dv.spread.final} vs ${dep}`);
  assert.equal(dv.avgEquity, 0);
  // Dena burtsan: aktibo guztien batez bestekoa, eta muturrak ordenatuta.
  s = E.simulate(sc0, data, [{ asset: 'telefonica', side: 'buy', pct: 100 }]);
  dv = E.diversification(s, sc0, data);
  assert.ok(dv.avgEquity > 0.97);
  assert.ok(dv.best.final >= dv.spread.final && dv.spread.final >= dv.worst.final);
  assert.equal(dv.best.asset, 'telefonica');
  assert.ok(dv.spread.drawdown.value > dv.best.drawdown.value - 0.5);
});

test('2010-2019: Popular zerora iristen da, burtsatik kanpo geratzen da eta kalkuluek ez dute NaN ematen', () => {
  const sc = cat.scenarios.find((s) => s.id === '2010');
  const d = E.buildData(sc, series, macro);
  const last = d.dates.length - 1;
  assert.equal(d.dates.length, 13);
  // IBEX 35: 11.940 (2009-12-30) -> 9.549,2 (2019-12-31); 2012ko uztailaren 24a: 5.956,3.
  assert.ok(Math.abs(d.price.indizea[last] / d.price.indizea[0] - 9549.2 / 11940) < 1e-5);
  assert.ok(Math.abs(d.price.indizea[3] / d.price.indizea[0] - 5956.3 / 11940) < 1e-5);
  const k = d.dates.indexOf('2018-01-02');
  assert.equal(d.price.popular[k], 0);
  // Dena Popularren 2017ko ekainean: dena galtzen da.
  let s = E.newGame(sc, d, { reinvest: false });
  while (!s.finished) {
    const o = s.turn === 9 ? [{ asset: 'popular', side: 'buy', pct: 100 }] : [];
    s = E.applyDecisions(s, sc, d, o, 'x');
    s = E.closeTurn(s, sc, d);
  }
  assert.equal(s.units.popular, 0);
  assert.ok(s.history[k].total < 1000, `${s.history[k].total}`);
  // Prezioa 0 denean ezin da erosi.
  const g = { ...s, turn: k, finished: false };
  const pv = E.previewOrders(g, sc, d, [{ asset: 'popular', side: 'buy', pct: 50 }]);
  assert.equal(pv.lines[0].error, 'tooSmall');
  // Ez dago NaN txostenean, deskonposizioan eta dibertsifikazioan.
  const finite = (x) => JSON.stringify(x, (key, v) => { assert.ok(typeof v !== 'number' || Number.isFinite(v), `${key}=${v}`); return v; });
  const sim = E.simulate(sc, d, sc.assets.map((a) => ({ asset: a, side: 'buy', pct: 14 })));
  finite(E.report(sim, sc, d));
  finite(E.diversification(sim, sc, d));
  for (let i = 0; i < last; i++) finite(E.periodBreakdown(sim, sc, d, i));
  const dv = E.diversification(sim, sc, d);
  assert.equal(dv.worst.asset, 'popular');
  assert.equal(dv.worst.final, 0);
});

test('erregresioa: erabaki berdinek emaitza berdinak ematen dituzte (tests/golden.json)', async () => {
  const { goldenRuns } = await import('./golden.mjs');
  const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url), 'utf8'));
  assert.deepEqual(goldenRuns(), golden);
});

test('komisioa ordaindu ezin duen salmenta ez da egiten eta gordailua ez da inoiz negatibo geratzen', () => {
  const sc = cat.scenarios.find((s) => s.id === '2010');
  const d = E.buildData(sc, series, macro);
  // Berrikuspeneko kasua: % 5 Popular, % 95 indizea, dibidenduak berrinbertituta; 2017ko ekainean Popularren % 5 saldu.
  let s = E.newGame(sc, d, { reinvest: true });
  while (s.turn < 9) {
    const o = s.turn === 0 ? [{ asset: 'popular', side: 'buy', pct: 5 }, { asset: 'indizea', side: 'buy', pct: 95 }] : [];
    s = E.applyDecisions(s, sc, d, o, 'x');
    s = E.closeTurn(s, sc, d);
  }
  const order = [{ asset: 'popular', side: 'sell', pct: 5 }];
  const pv = E.previewOrders(s, sc, d, order);
  assert.equal(pv.lines[0].error, 'tooSmall');
  assert.ok(pv.cash >= 0, `${pv.cash}`);
  const s2 = E.applyDecisions(s, sc, d, order, 'x');
  assert.ok(s2.cash >= 0, `${s2.cash}`);
  assert.equal(s2.units.popular, s.units.popular);
  assert.equal(s2.decisions.at(-1).orders.length, 0);
});

test('known.csv: erabaki-pantailako KPIa eta tasa txandaren data baino lehen argitaratutakoak dira', () => {
  const known = E.parseCSV(read('known.csv'));
  for (const sc of cat.scenarios.filter((x) => x.available)) {
    const d = E.buildData(sc, series, macro, known);
    d.dates.forEach((date, i) => {
      const k = d.known[i];
      assert.ok(k.cpiMonth && k.cpiMonth < date.slice(0, 7), `${sc.id} ${date} KPIa ${k.cpiMonth}`);
      assert.ok(Number.isFinite(k.cpi) && Number.isFinite(k.rate), `${sc.id} ${date}`);
      if (/^\d{4}-\d\d$/.test(k.ratePeriod)) assert.ok(k.ratePeriod < date.slice(0, 7), `${sc.id} ${date} tasa ${k.ratePeriod}`);
      if (/^\d{4}$/.test(k.ratePeriod)) assert.ok(k.ratePeriod < date.slice(0, 4), `${sc.id} ${date} tasa ${k.ratePeriod}`);
    });
    // Emaitzen datuak ez dira aldatzen (hatz-marka berdina known.csv-rekin eta gabe).
    assert.equal(E.dataFingerprint(d), E.dataFingerprint(E.buildData(sc, series, macro)));
  }
  // 2020ko martxoaren 16an, azken KPI argitaratua otsailekoa da (martxokoa martxoaren 30ean argitaratu zen).
  const sc20 = cat.scenarios.find((s) => s.id === '2020');
  const d20 = E.buildData(sc20, series, macro, known);
  assert.equal(d20.known[d20.dates.indexOf('2020-03-16')].cpiMonth, '2020-02');
});

test('hausnarketak: erabaki bera bi aldiz behin bakarrik zenbatzen da', () => {
  const st = { reflection: [{ turn: 3, verdict: 'keep', why: 'a' }, { turn: 3, verdict: 'change', why: 'b' }] };
  assert.equal(E.reflectionsDone(st), 1);
  st.reflection[1].turn = 5;
  assert.equal(E.reflectionsDone(st), 2);
});

test('dena galduta (100 % Popularren): txostenean ez dago NaN-ik', () => {
  const sc = cat.scenarios.find((s) => s.id === '2010');
  const d = E.buildData(sc, series, macro);
  let s = E.newGame(sc, d, {});
  while (!s.finished) {
    s = E.applyDecisions(s, sc, d, s.turn === 0 ? [{ asset: 'popular', side: 'buy', pct: 100 }] : [], 'arrazoia');
    s = E.closeTurn(s, sc, d);
  }
  assert.ok(s.history.at(-1).total < 100);
  const finite = (x) => JSON.stringify(x, (key, v) => { assert.ok(typeof v !== 'number' || Number.isFinite(v), `${key}=${v}`); return v; });
  const r = E.report(s, sc, d);
  finite(r); finite(E.diversification(s, sc, d)); finite(E.summary ? E.summary(s, sc, d) : {});
  for (let i = 0; i < d.dates.length - 1; i++) finite(E.periodBreakdown(s, sc, d, i));
  assert.ok(r.justifications.some((j) => j.portfolioNA && j.portfolioChange === null));
  assert.ok(E.suggestReflection(s, sc, d).every((t) => r.justifications.find((j) => j.turn === t).portfolioChange != null));
});

// ---------- Irakaslearen panela: inportazioak ----------
const dec = (k, reason = `arrazoia ${k}`) => ({ turn: k, date: sc0.turns[k].date, reason, prediction: null, explanation: '' });
const row = (o) => Object.assign({ alias: 'Ane', scenarioId: '1990', finished: false, sim: false, example: false, summary: null, decisions: [dec(0), dec(1)], reflection: [], selfEval: null, gameId: null, exportedAt: null }, o);
const refl = (n) => [{ turn: 0, verdict: 'keep', why: 'bai' }, { turn: 1, verdict: 'change', why: 'ez' }].slice(0, n);

test('panela: partida bera bi aldiz inportatuta, errenkada bakarra', () => {
  let rows = [];
  rows = E.mergeImported(rows, row({ id: 'g:x', gameId: 'x' })).rows;
  const m = E.mergeImported(rows, row({ id: 'g:x', gameId: 'x' }));
  assert.equal(m.dup, true);
  assert.equal(m.rows.length, 1);
});

test('panela: esportazio zaharrago batek ez ditu hausnarketak ezabatzen', () => {
  const t1 = '2026-12-11T10:00:00.000Z', t2 = '2026-12-11T11:00:00.000Z';
  const full = row({ id: 'g:x', gameId: 'x', finished: true, reflection: refl(2), exportedAt: t2 });
  const early = row({ id: 'g:x', gameId: 'x', finished: true, reflection: [], exportedAt: t1 });
  let rows = E.mergeImported([], full).rows;
  rows = E.mergeImported(rows, early).rows;
  assert.equal(E.reflectionsDone(rows[0]), 2);
  // Ordena aldatuta ere bai: berriena gordetzen da.
  rows = E.mergeImported(E.mergeImported([], early).rows, full).rows;
  assert.equal(E.reflectionsDone(rows[0]), 2);
  // Datarik gabeko fitxategi zaharrak: lan gehien duena.
  const a = row({ id: 'c:1', finished: true, reflection: refl(1) }), b = row({ id: 'c:2', finished: true, reflection: [] });
  rows = E.mergeImported(E.mergeImported([], a).rows, b).rows;
  assert.equal(rows.length, 1);
  assert.equal(E.reflectionsDone(rows[0]), 1);
});

test('panela: aurrerapena data baino garrantzitsuagoa da', () => {
  const late = row({ id: 'g:x', gameId: 'x', decisions: [dec(0)], exportedAt: '2026-12-11T12:00:00.000Z' });
  const more = row({ id: 'g:x', gameId: 'x', decisions: [dec(0), dec(1), dec(2)], exportedAt: '2026-12-11T09:00:00.000Z' });
  const rows = E.mergeImported(E.mergeImported([], more).rows, late).rows;
  assert.equal(rows[0].decisions.length, 3);
});

test('panela: aurreko bertsioko errenkadak partida berarekin bateratzen dira', () => {
  const legacy = row({ id: 'Ane|09:00', decisions: [dec(0)] });
  const fresh = row({ id: 'g:x', gameId: 'x', decisions: [dec(0), dec(1)] });
  const m = E.mergeImported([legacy], fresh);
  assert.equal(m.dup, true);
  assert.equal(m.rows.length, 1);
  assert.equal(m.rows[0].id, 'g:x');
  // Bi errenkada zahar eta berri bat: denak bat.
  const m2 = E.mergeImported([legacy, row({ id: 'c:zz', decisions: [dec(0), dec(1)] })], fresh);
  assert.equal(m2.rows.length, 1);
});

test('panela: ezizen bera baina beste partida bat bada, ez dira bateratzen', () => {
  const a = row({ id: 'g:x', gameId: 'x' }), b = row({ id: 'g:y', gameId: 'y' });
  assert.equal(E.mergeImported([a], b).rows.length, 2);
  // Errenkada zaharra, erabaki desberdinekin.
  const legacy = row({ id: 'Ane|09:00', decisions: [dec(0, 'beste arrazoi bat')] });
  assert.equal(E.mergeImported([legacy], a).rows.length, 2);
  // Arrazoirik gabeko erabakiak: ez dago nahikoa daturik bateratzeko.
  const empty = row({ id: 'Ane|10:00', decisions: [dec(0, '')] });
  assert.equal(E.mergeImported([empty], row({ id: 'c:q', decisions: [dec(0, '')] })).rows.length, 2);
  // Beste eszenatoki bat edo beste ezizen bat.
  assert.equal(E.mergeImported([row({ id: 'Ane|1' })], row({ id: 'c:2', scenarioId: '2010' })).rows.length, 2);
  assert.equal(E.mergeImported([row({ id: 'Ane|1' })], row({ id: 'c:3', alias: 'Jon' })).rows.length, 2);
  // Simulatutako ikasleak ez dira benetakoekin nahasten.
  assert.equal(E.mergeImported([row({ id: 'Ane|1', sim: true })], row({ id: 'c:4' })).rows.length, 2);
});

test('panela: fitxategi zaharren gakoa edukiaren araberakoa da', () => {
  const o = { alias: 'Ane', scenarioId: '1990', state: { decisions: [{ turn: 0, reason: 'a', orders: [{ asset: 'indizea', side: 'buy', pct: 50 }] }] } };
  assert.equal(E.importKey(o), E.importKey(JSON.parse(JSON.stringify(o))));
  assert.notEqual(E.importKey(o), E.importKey({ ...o, alias: 'Jon' }));
  assert.equal(E.importKey({ ...o, state: { ...o.state, gameId: 'abc' } }), 'g:abc');
});

test('panela: mediana bikoitia eta zenbaki ez direnak', () => {
  assert.equal(E.median([]), null);
  assert.equal(E.median([3, 1, 2]), 2);
  assert.equal(E.median([4, 1, 3, 2]), 2.5);
  assert.equal(E.median([1, NaN, 3, null, undefined]), 2);
});

test('adibide-partidak: agindu guztiak baliozkoak, hausnarketak eta errubrika osorik', () => {
  const guide = JSON.parse(read('guide.json'));
  const known = E.parseCSV(read('known.csv'));
  assert.ok(Object.keys(guide.examples).length >= 4);
  for (const [sid, ex] of Object.entries(guide.examples)) {
    const sc = cat.scenarios.find((s) => s.id === sid);
    const d = E.buildData(sc, series, macro, known);
    let s = E.newGame(sc, d, { alias: ex.alias });
    for (const [k, tu] of ex.turns.entries()) {
      const orders = tu.orders.map(([asset, side, pct]) => ({ asset, side, pct }));
      const pv = E.previewOrders(s, sc, d, orders);
      assert.ok(!pv.error && !pv.lines.some((l) => l.error), `${sid}: ${k}. txandako agindu batek ez du balio`);
      assert.ok(tu.reason.trim(), `${sid}: ${k}. txandak arrazoirik ez`);
      s = E.closeTurn(E.applyDecisions(s, sc, d, orders, tu.reason), sc, d);
    }
    assert.ok(s.finished, `${sid}: partida ez da amaitu`);
    assert.equal(ex.scene.length, 5);
    assert.equal(ex.reflection.length, 2);
    for (const r of ex.reflection) assert.ok(r.turn < ex.turns.length && ['keep', 'change'].includes(r.verdict) && r.why.trim(), `${sid}: hausnarketa`);
    for (const c of ['data', 'infl', 'risk', 'refl']) assert.ok([1, 2, 3].includes(ex.grading[c][0]) && ex.grading[c][1].trim(), `${sid}: ${c} irizpidea`);
  }
});

test('arrazoiaren autoegiaztapena (datua + arriskua) txostenera iristen da, eta zaharrek ez dute', () => {
  let s = E.applyDecisions(E.newGame(sc0, data, {}), sc0, data, [{ asset: 'indizea', side: 'buy', pct: 50 }], 'Interesak jaisten ari dira. Arriskua: krisia.');
  s.decisions[0].check = { data: true, risk: true };
  s = E.closeTurn(s, sc0, data);
  s = E.closeTurn(E.applyDecisions(s, sc0, data, [], 'Mantendu.'), sc0, data);
  const j = E.report(s, sc0, data).justifications;
  assert.deepEqual(j.find((x) => x.turn === 0).check, { data: true, risk: true });
  assert.equal(j.find((x) => x.turn === 1).check, null);
});
