// Motorraren erregresio-proba: erabaki-sorta finko batzuen emaitzak gordetzen ditu (tests/golden.json).
// Sortu edo eguneratu: node tests/golden.mjs --write   (motorra nahita aldatzen denean bakarrik)
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('../src/engine.js');
const read = (p) => readFileSync(new URL(`../src/data/${p}`, import.meta.url), 'utf8');

export function goldenRuns() {
  const cat = JSON.parse(read('scenarios.json'));
  const series = E.parseCSV(read('series.csv')), macro = E.parseCSV(read('macro.csv'));
  const out = {};
  for (const sc of cat.scenarios.filter((s) => s.available)) {
    const data = E.buildData(sc, series, macro);
    const plans = {
      indizea: () => [{ asset: 'indizea', side: 'buy', pct: 100 }],
      banatua: (i) => (i === 0 ? sc.assets.map((a) => ({ asset: a, side: 'buy', pct: Math.floor(100 / sc.assets.length) })) : []),
      txandakatua: (i, s) => {
        const a = sc.assets[i % sc.assets.length], b = sc.assets[(i + 3) % sc.assets.length];
        const o = [];
        if (s.units[b] > 0) o.push({ asset: b, side: 'sell', pct: 50 });
        if (data.price[a][i] > 0) o.push({ asset: a, side: 'buy', pct: 60 });
        return o;
      }
    };
    for (const reinvest of [true, false]) for (const [name, plan] of Object.entries(plans)) {
      let s = E.newGame(sc, data, { reinvest });
      while (!s.finished) { s = E.applyDecisions(s, sc, data, plan(s.turn, s), 'x'); s = E.closeTurn(s, sc, data); }
      const r = E.report(s, sc, data);
      out[`${sc.id}/${name}/${reinvest ? 'berrinbertitu' : 'kobratu'}`] = {
        totals: s.history.map((h) => h.total), dividends: s.history.map((h) => h.dividends ?? 0),
        realAnnual: +r.realAnnual.toFixed(10), ops: s.ops.length
      };
    }
  }
  return out;
}
if (process.argv.includes('--write')) {
  writeFileSync(new URL('./golden.json', import.meta.url), JSON.stringify(goldenRuns(), null, 1) + '\n');
  console.log('tests/golden.json idatzita');
}
