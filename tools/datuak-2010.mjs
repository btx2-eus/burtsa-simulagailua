// 2010-2019 eszenatokiaren datuak sortzen ditu eta src/data/series.csv eta src/data/macro.csv fitxategietan
// gehitzen ditu (beste eszenatokien errenkadak bere horretan geratzen dira).
//
// Datu gordinak tools/raw karpetan daude:
//   - yahoo-2010.csv: Yahoo Finance, eguneko itxierak (close) eta dibidenduekin doitutakoak (adjclose).
//   - popular-2010.csv: Banco Popular, Investing.com-eko serie historikoa (Yahoo-k ez du). Hileko itxierak
//     kapital-handitzeekin eta 2013ko contrasplitarekin doituta daude; hilabete barruko datetan eguneko
//     itxiera hileko seriearen eskalara eraman da (faktorea fitxategian). Dibidenduak ez daude barne. 2017ko
//     ekainaren 7an bankua ebatzi zen eta akzioek zero balio zuten: hortik aurrera 0.
//   - bde-2010.csv: Espainiako Bankua, Boletín Estadístico: 25.1 (KPIa, 2025 = 100) eta 19.7 (gordailuak).
//
// Irizpideak 2020-2025 eszenatokiaren berberak dira (ikus tools/datuak-2020.mjs).
//
// Erabilera: node tools/datuak-2010.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const csv = (p) => {
  const [head, ...rows] = readFileSync(join(root, p), 'utf8').trim().split('\n');
  const h = head.split(',');
  return rows.map((l) => Object.fromEntries(l.split(',').map((v, i) => [h[i], v])));
};

// Txanda-data -> prezio-data
const turns = [
  ['2010-01-04', '2009-12-30'],
  ['2011-01-03', '2010-12-30'],
  ['2012-01-02', '2011-12-30'],
  ['2012-07-24', '2012-07-24'],
  ['2013-01-02', '2012-12-31'],
  ['2014-01-02', '2013-12-31'],
  ['2015-01-02', '2014-12-31'],
  ['2016-01-04', '2015-12-31'],
  ['2017-01-02', '2016-12-30'],
  ['2017-06-02', '2017-06-02'],
  ['2018-01-02', '2017-12-29'],
  ['2019-01-02', '2018-12-31'],
  ['2019-12-31', '2019-12-31']
];
// Erreferentzia-datak (txanda berezien aurreko goiak). Aurreko txandatik kalkulatzen dira.
const refs = ['2012-02-09', '2017-05-10'];

const Y = {};
for (const r of csv('tools/raw/yahoo-2010.csv')) (Y[r.ticker] ||= {})[r.date] = { p: +r.close, t: +r.adjclose };
// Popular: dibidendurik gabe (t = p).
Y['POP'] = {};
for (const r of csv('tools/raw/popular-2010.csv')) Y['POP'][r.date] = { p: +r.close, t: +r.close };

const baskets = {
  indizea: null,
  bankuak: ['SAN.MC', 'BBVA.MC', 'SAB.MC'],
  popular: ['POP'],
  eraikuntza: ['ACS.MC', 'FCC.MC', 'FER.MC'],
  elektrikoak: ['IBE.MC', 'ELE.MC', 'NTGY.MC'],
  inditex: ['ITX.MC'],
  telefonica: ['TEF.MC']
};

const rows = [];
for (const [asset, members] of Object.entries(baskets)) {
  const level = {}; // data -> {p, t}
  // Urrats bakoitzaren aldaketa: (prezioa, TR) bi prezio-dataren artean.
  const step = (a, b) => {
    if (!members) {
      const ip = Y.IBEX[b].p / Y.IBEX[a].p;
      // ETFaren dibidenduak Yahoo-n 2013tik aurrera bakarrik daude. 2010-2012: urteko etekin hurbildua
      // (2010: IESE, IBEX 35 dibidenduekin −% 12,9 eta prezioa −% 17,4 → % 5,5; 2011-2012: % 5 inguru).
      const etfDiv = b <= '2012-12-31'
        ? Math.pow(1 + (b <= '2010-12-31' ? 0.055 : 0.05), (Date.parse(b) - Date.parse(a)) / 864e5 / 365.25)
        : (Y['LYXIB.MC'][b].t / Y['LYXIB.MC'][a].t) / (Y['LYXIB.MC'][b].p / Y['LYXIB.MC'][a].p);
      return { p: ip, t: ip * etfDiv };
    }
    const n = members.length;
    const r = (x, y) => (y > 0 ? x / y : 0);
    return {
      p: members.reduce((s, m) => s + r(Y[m][b].p, Y[m][a].p), 0) / n,
      t: members.reduce((s, m) => s + r(Y[m][b].t, Y[m][a].t), 0) / n
    };
  };
  let prev = null;
  for (const [td, pd] of turns) {
    if (!prev) level[td] = { p: 100, t: 100 };
    else {
      const s = step(prev[1], pd);
      level[td] = { p: level[prev[0]].p * s.p, t: level[prev[0]].t * s.t };
      for (const rd of refs) {
        if (rd > prev[1] && rd < pd) {
          const r = step(prev[1], rd);
          level[rd] = { p: level[prev[0]].p * r.p, t: level[prev[0]].t * r.t };
        }
      }
    }
    prev = [td, pd];
  }
  // Indizearen puntuak benetakoak dira (100 oinarria ez): prezio-zutabean puntuak jartzen dira.
  const scale = members ? 1 : Y.IBEX[turns[0][1]].p / 100;
  const src = !members ? 'YAHOO-2010;YAHOO-ETF;IBEX-DIV-HURB' : asset === 'popular' ? 'INVESTING-POP' : 'YAHOO-2010';
  const rel = asset === 'popular' ? 'hurbilekoa' : 'kalkulatua';
  for (const d of Object.keys(level).sort()) {
    rows.push(`${asset},${d},${(level[d].p * scale).toFixed(4)},${(level[d].t * scale).toFixed(4)},${rel},${src}`);
  }
}

// ---------- Makroa ----------
const B = Object.fromEntries(csv('tools/raw/bde-2010.csv').map((r) => [r.month, r]));
const prevMonth = (d) => {
  const y = +d.slice(0, 4), m = +d.slice(5, 7);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};
const cpiMonth = (d) => (d.slice(5, 7) === '01' ? prevMonth(d) : d.slice(0, 7));
const monthsBetween = (a, b) => {
  const out = [];
  let y = +a.slice(0, 4), m = +a.slice(5, 7);
  const end = b.slice(0, 7);
  for (;;) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    if (k >= end && out.length) break;
    out.push(k);
    if (k >= end) break;
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
};
const macroRows = [];
const allDates = [...turns.map((x) => x[0]), ...refs].sort();
for (const d of allDates) {
  const mth = cpiMonth(d);
  // Gordailu-tasa: data honetatik hurrengo txandara bitarteko hilabeteen batez bestekoa.
  const k = turns.findIndex((x) => x[0] > d);
  const next = k >= 0 ? turns[k][0] : null;
  const ms = next ? monthsBetween(d, next).filter((x) => B[x]) : [d.slice(0, 7)];
  const rate = ms.reduce((s, x) => s + +B[x].deposit_hh_upto1y, 0) / ms.length;
  macroRows.push(`${d},${(+B[mth].cpi_2025).toFixed(3)},${rate.toFixed(2)},${mth},egiaztatua,INE-IPC25,kalkulatua,BDE-TEDR`);
}

// ---------- Idatzi (beste eszenatokien errenkadak gorde) ----------
const mine = (date) => date >= '2010-01-01' && date <= '2019-12-31';
function merge(file, newRows) {
  const [head, ...old] = readFileSync(join(root, file), 'utf8').trim().split('\n');
  const keep = old.filter((l) => {
    const c = l.split(',');
    const date = /^\d{4}-\d\d-\d\d$/.test(c[0]) ? c[0] : c[1];
    return !mine(date);
  });
  writeFileSync(join(root, file), [head, ...keep, ...newRows].join('\n') + '\n');
}
merge('src/data/series.csv', rows);
merge('src/data/macro.csv', macroRows);
console.log(rows.filter((r) => r.startsWith('indizea')).join('\n'));
console.log(macroRows.join('\n'));
console.log(rows.filter((r) => !r.startsWith('indizea')).join('\n'));
console.log('2010-2019: series.csv eta macro.csv eguneratuta.');
