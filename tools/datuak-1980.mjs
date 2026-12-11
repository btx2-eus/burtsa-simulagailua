// 1980-1989 eszenatokiaren datuak sortzen ditu eta src/data/series.csv eta src/data/macro.csv fitxategietan
// gehitzen ditu (beste eszenatokien errenkadak bere horretan geratzen dira).
//
// INDIZEA: Bolsa de Madrideko Indize Orokorra (IGBM), oinarria 1985-12-31 = 100.
//   - 1985etik aurrera: Espainiako Bankua, Boletín Estadístico 22.25 (hilabete amaierako balioak). Egiaztatua.
//   - 1984ko abendua: 1985eko urtarrileko balioa (84,61) / 1,142 (IESE DI-755: 1985eko urtarrilean +% 14,2). Kalkulatua.
//   - 1981 eta 1982ko abenduak: 55,08 eta 45,08 (bigarren mailako iturria, Espainiako Bankuaren datuak). Hurbilekoak.
//   - 1979, 1980 eta 1983ko abenduak: ondoko urteko balio ezagunetik atzera, JSTren urteko prezio-aldaketarekin
//     (urteko batez bestekoetan oinarritua, ez urte amaierakoetan). Hurbilekoak.
//   - Dibidenduak: JSTren dibidendu-errentagarritasuna (eq_dp) urte bakoitzean; urte barruko datetan
//     dibidendu-proportzioa denboran geometrikoki banatzen da.
// URREA: urrearen ontza pezetatan = Munduko Bankuaren hileko batez besteko prezioa (USD) × pezeta/dolarra hileko
//   batez bestekoa (FRED, EXSPUS). Urtarrileko txandek aurreko abenduko batez bestekoa; besteek hilabete horretakoa.
//   Ez du dibidendurik ematen. Datu gordinak: tools/raw/urrea-1980.csv.
// MAKROA: KPIa INEren serie ofiziala (IPC oinarria 1992). Gordailu-tasa hurbilekoa: 1986-1989 aurrezki-kutxen
//   tipo pasiboa (CECA adierazlea) + 1 puntu; 1980-1985 urtebeteko interbankario-tasa × 0,76. Bi doikuntzak 1992ko
//   datuekin kalibratuta (1-2 urteko gordailuak % 10,1; CECA % 9,13; interbankarioa % 13,31).
//
// Erabilera: node tools/datuak-1980.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Txandak: urtarrilekoak, 1986ko apirila, 1987ko urria (txanda berezia) eta amaiera. REF: urriko jaitsieraren erreferentzia.
const dates = ['1980-01-02', '1981-01-02', '1982-01-04', '1983-01-03', '1984-01-02', '1985-01-02', '1986-01-02',
  '1986-04-30', '1987-01-02', '1987-10-30', '1988-01-04', '1989-01-02', '1989-12-29'];
const REF = '1987-08-31';
const annual = dates.filter((d) => !['1986-04-30', '1987-10-30'].includes(d));
const all = [...dates.slice(0, 9), REF, ...dates.slice(9)];

// ---------- JST (Jordà-Schularick-Taylor Macrohistory Database, R6), Espainia ----------
// eq_capgain: urteko prezio-aldaketa (batez bestekoetan); eq_dp: dibidendu-errentagarritasuna.
const jstCap = { 1980: -0.082320, 1981: 0.306443, 1984: 0.347746 };
const jstDp = { 1980: 0.10018, 1981: 0.09014, 1982: 0.09070, 1983: 0.11144, 1984: 0.08855,
  1985: 0.06066, 1986: 0.04515, 1987: 0.02551, 1988: 0.03162, 1989: 0.03672 };

// ---------- IGBM: [balioa, fidagarritasuna, iturriak, oharra] ----------
const dec84 = 84.61 / 1.142;
const dec83 = dec84 / (1 + jstCap[1984]);
const dec80 = 55.08 / (1 + jstCap[1981]);
const dec79 = dec80 / (1 + jstCap[1980]);
const igbm = {
  '1980-01-02': [dec79, 'hurbilekoa', 'IGBM-HURB;JST', '1979ko abendua (kalkulatua)'],
  '1981-01-02': [dec80, 'hurbilekoa', 'IGBM-HURB;JST', '1980ko abendua (kalkulatua)'],
  '1982-01-04': [55.08, 'hurbilekoa', 'IGBM-HURB', '1981eko abendua'],
  '1983-01-03': [45.08, 'hurbilekoa', 'IGBM-HURB', '1982ko abendua'],
  '1984-01-02': [dec83, 'hurbilekoa', 'IGBM-HURB;JST', '1983ko abendua (kalkulatua)'],
  '1985-01-02': [dec84, 'kalkulatua', 'BDE-IGBM;IESE-DI755', '1984ko abendua'],
  '1986-01-02': [100.00, 'egiaztatua', 'BDE-IGBM', '1985ko abendua (oinarria)'],
  '1986-04-30': [180.43, 'egiaztatua', 'BDE-IGBM', '1986ko apirila'],
  '1987-01-02': [208.31, 'egiaztatua', 'BDE-IGBM', '1986ko abendua'],
  [REF]: [312.96, 'egiaztatua', 'BDE-IGBM', '1987ko abuztua'],
  '1987-10-30': [222.68, 'egiaztatua', 'BDE-IGBM;IESE-DI755', '1987ko urria'],
  '1988-01-04': [227.18, 'egiaztatua', 'BDE-IGBM', '1987ko abendua'],
  '1989-01-02': [274.43, 'egiaztatua', 'BDE-IGBM', '1988ko abendua'],
  '1989-12-29': [296.60, 'egiaztatua', 'BDE-IGBM', '1989ko abendua']
};

const t = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const yearFrac = (a, b) => (t(b) - t(a)) / (365.25 * 864e5);
const RANK = { egiaztatua: 0, kalkulatua: 1, hurbilekoa: 2, proba: 3 };
const weakest = (...r) => r.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));

// Dibidenduak barne dituen seriea: urteko txanden artean f = prezio-aldaketa + dp × urte-zatikia.
const trAt = { [annual[0]]: igbm[annual[0]][0] };
const relAt = { [annual[0]]: igbm[annual[0]][1] };
for (let k = 0; k < annual.length - 1; k++) {
  const a = annual[k], b = annual[k + 1];
  const pa = igbm[a][0], pb = igbm[b][0];
  const dp = jstDp[+a.slice(0, 4)];
  trAt[b] = trAt[a] * (pb / pa + dp * yearFrac(a, b));
  const ra = trAt[a] / pa, rb = trAt[b] / pb;
  for (const d of all) {
    if (t(d) > t(a) && t(d) < t(b)) {
      trAt[d] = igbm[d][0] * ra * Math.pow(rb / ra, yearFrac(a, d) / yearFrac(a, b));
      relAt[d] = weakest(igbm[d][1], 'kalkulatua');
    }
  }
  relAt[b] = weakest(igbm[b][1], 'kalkulatua');
}
const rows = [];
for (const d of all) {
  const [p, , src] = igbm[d];
  const srcs = [...new Set([...src.split(';'), ...(d === annual[0] ? [] : ['JST'])])].join(';');
  rows.push(`indizea,${d},${p.toFixed(2)},${trAt[d].toFixed(4)},${relAt[d]},${srcs}`);
}

// ---------- Urrea ----------
const raw = Object.fromEntries(readFileSync(join(root, 'tools/raw/urrea-1980.csv'), 'utf8').trim().split('\n').slice(1)
  .map((l) => l.split(',')).map(([m, g, fx]) => [m, +g * +fx]));
const prevMonth = (d) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const goldMonth = (d) => (d.slice(5, 7) === '01' ? prevMonth(d) : d.slice(0, 7));
for (const d of all) {
  const v = raw[goldMonth(d)];
  rows.push(`urrea,${d},${v.toFixed(2)},${v.toFixed(4)},kalkulatua,WB-CMO;FRED-EXSPUS`);
}

// ---------- Makroa ----------
// INE, Índice General Nacional, IPC oinarria 1992 (serie lotua). Urtarrileko txandek aurreko abendukoa.
const cpi = {
  '1979-12': 33.872, '1980-12': 39.025, '1981-12': 44.647, '1982-12': 50.901, '1983-12': 57.122,
  '1984-12': 62.278, '1985-12': 67.371, '1986-04': 70.022, '1986-12': 72.930, '1987-08': 75.045,
  '1987-10': 76.187, '1987-12': 76.284, '1988-12': 80.742, '1989-12': 86.304
};
const cpiMonth = (d) => (d === '1989-12-29' ? '1989-12' : goldMonth(d));
// Gordailu-tasa (%, urtekoa), txandaren urtearen arabera.
const MIBOR = { 1980: 15.84, 1981: 16.86, 1982: 16.59, 1983: 18.51, 1984: 16.03, 1985: 13.10 };
const CECA = { 1986: 8.68, 1987: 8.26, 1988: 8.42, 1989: 8.78 };
let macro = [];
for (const d of all) {
  const y = +d.slice(0, 4);
  const [rate, src] = y in CECA ? [CECA[y] + 1, 'BDE-CECA'] : [MIBOR[y] * 0.76, 'BDE-MIBOR80'];
  const m = cpiMonth(d);
  macro.push(`${d},${cpi[m].toFixed(3)},${rate.toFixed(2)},${m},egiaztatua,INE-IPC92,hurbilekoa,${src}`);
}

// ---------- Idatzi (beste eszenatokien errenkadak gorde) ----------
const mine = (date) => date >= '1979-12-01' && date <= '1989-12-31';
function merge(file, newRows) {
  const [head, ...old] = readFileSync(join(root, file), 'utf8').trim().split('\n');
  const keep = old.filter((l) => {
    const c = l.split(',');
    const date = /^\d{4}-\d\d-\d\d$/.test(c[0]) ? c[0] : c[1];
    return !mine(date);
  });
  writeFileSync(join(root, file), [head, ...newRows, ...keep].join('\n') + '\n');
}
merge('src/data/series.csv', rows);
merge('src/data/macro.csv', macro);
console.log(rows.join('\n'));
console.log(macro.join('\n'));
