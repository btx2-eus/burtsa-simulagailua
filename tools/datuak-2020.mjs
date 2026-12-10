// 2020-2025 eszenatokiaren datuak sortzen ditu eta src/data/series.csv eta src/data/macro.csv fitxategietan
// gehitzen ditu (beste eszenatokien errenkadak bere horretan geratzen dira).
//
// Datu gordinak tools/raw karpetan daude:
//   - yahoo-2020.csv: Yahoo Finance, eguneko itxierak (close) eta dibidenduekin doitutakoak (adjclose).
//     Prezioak zatiketekin, scrip dibidenduekin eta kapital-handitzeekin doituta daude (IAG 2020).
//   - bde-2020.csv: Espainiako Bankua, Boletín Estadístico: 25.1 (INEren KPIa, oinarria 2025 = 100) eta
//     19.7 (etxeen epe-gordailuak, urtebete arte, eragiketa berriak, TEDR, hilekoa).
//
// Irizpideak:
//   - Urteko txandek aurreko urteko azken saioko itxiera erabiltzen dute; txanda bereziek egun horretakoa.
//   - Indizea: IBEX 35aren puntuak (egiaztatuak). Dibidenduak barne dituen seriea: IBEX 35 ETF baten
//     (Amundi IBEX 35, LYXIB) dibidendu-ekarpena gehituta (kalkulatua).
//   - Sektoreak: hiru enpresako saskiak, pisu berdinekoak, txanda bakoitzean orekatuak.
//   - KPIa: urtarrileko txandetan aurreko abenduko indizea; besteetan hilabete horretakoa.
//   - Gordailu-tasa: txanda batetik hurrengora bitarteko hilabeteen batez bestekoa.
//
// Erabilera: node tools/datuak-2020.mjs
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
  ['2020-01-02', '2019-12-31'],
  ['2020-03-16', '2020-03-16'],
  ['2020-11-06', '2020-11-06'],
  ['2021-01-04', '2020-12-31'],
  ['2022-01-03', '2021-12-30'],
  ['2022-03-07', '2022-03-07'],
  ['2023-01-02', '2022-12-30'],
  ['2024-01-02', '2023-12-29'],
  ['2025-01-02', '2024-12-31'],
  ['2025-04-07', '2025-04-07'],
  ['2025-12-31', '2025-12-31']
];
// Erreferentzia-datak (txanda berezien aurreko goiak). Aurreko txandatik kalkulatzen dira.
const refs = ['2020-02-19', '2022-02-10', '2025-03-25'];

const Y = {};
for (const r of csv('tools/raw/yahoo-2020.csv')) (Y[r.ticker] ||= {})[r.date] = { p: +r.close, t: +r.adjclose };

const baskets = {
  indizea: null,
  bankuak: ['SAN.MC', 'BBVA.MC', 'CABK.MC'],
  elektrikoak: ['IBE.MC', 'ELE.MC', 'NTGY.MC'],
  turismoa: ['IAG.MC', 'AMS.MC', 'MEL.MC'],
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
      const etfDiv = (Y['LYXIB.MC'][b].t / Y['LYXIB.MC'][a].t) / (Y['LYXIB.MC'][b].p / Y['LYXIB.MC'][a].p);
      return { p: ip, t: ip * etfDiv };
    }
    const n = members.length;
    return {
      p: members.reduce((s, m) => s + Y[m][b].p / Y[m][a].p, 0) / n,
      t: members.reduce((s, m) => s + Y[m][b].t / Y[m][a].t, 0) / n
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
  const src = members ? 'YAHOO-2020' : 'YAHOO-2020;YAHOO-ETF';
  for (const d of Object.keys(level).sort()) {
    rows.push(`${asset},${d},${(level[d].p * scale).toFixed(4)},${(level[d].t * scale).toFixed(4)},kalkulatua,${src}`);
  }
}

// ---------- Makroa ----------
const B = Object.fromEntries(csv('tools/raw/bde-2020.csv').map((r) => [r.month, r]));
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
const mine = (date) => date >= '2020-01-01' && date <= '2026-12-31';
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
console.log('2020-2025: series.csv eta macro.csv eguneratuta.');
