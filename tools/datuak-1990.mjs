// 1990-1999 eszenatoki pilotuaren datuak sortzen ditu: src/data/series.csv eta src/data/macro.csv.
//
// INDIZEA (IBEX 35): datu errealak, fila bakoitzean iturria eta fidagarritasuna.
//   - Urteko txandek aurreko saioko itxiera erabiltzen dute (urte amaierako itxiera ofiziala).
//     Horrela urteko errentagarritasuna argitaratutako urteko errentagarritasunaren berdina da.
//   - Txanda bereziek (1992-09-17, 1998-10-08) eta 1998-07-17ko erreferentziak egun horretako itxiera.
//   - Dibidenduak barne dituen seriea (tr): IESEk argitaratutako urteko errentagarritasunetik (dibidenduekin)
//     kalkulatua 1992-1999 urteetarako; urte barruko datetan dibidendu-proportzioa denboran banatzen da.
// SEKTOREAK: enpresa errealen saskiak (ikus beheko «Sektoreak» atala).
// MAKROA: KPIa INEren serie ofiziala (hilekoa, IPC oinarria 1992). Gordailu-tasa: Espainiako Bankuaren
//   urteko batez bestekoa, bankuen 1-2 urteko gordailuak (CBE 8/90) 1992-1999; 1990-1991 hurbilekoak.
//
// Erabilera: node tools/datuak-1990.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const dates = ['1990-01-02', '1991-01-02', '1992-01-02', '1992-09-17', '1993-01-04', '1994-01-03',
  '1995-01-02', '1996-01-02', '1997-01-02', '1998-01-02', '1998-10-08', '1999-01-04', '1999-12-31'];
const PEAK_DATE = '1998-07-17';

// ---------- IBEX 35: puntuak data bakoitzean ----------
// [data, puntuak, fidagarritasuna, iturria, oharra]
const ibex = {
  '1990-01-02': [3000.00, 'egiaztatua', 'IBEX-OINARRIA', '1989-12-29: oinarria, 3.000 puntu'],
  '1991-01-02': [2248.80, 'egiaztatua', 'INVESTING-IBEX', '1990-12-28ko itxiera'],
  '1992-01-02': [2603.30, 'egiaztatua', 'IESE', '1991-12-31ko itxiera'],
  '1992-09-17': [2249.80, 'egiaztatua', 'INVESTING-IBEX', 'egun horretako itxiera'],
  '1993-01-04': [2344.57, 'egiaztatua', 'WIKI-IBEX', '1992-12-31ko itxiera'],
  '1994-01-03': [3615.22, 'egiaztatua', 'WIKI-IBEX', '1993-12-31ko itxiera'],
  '1995-01-02': [3087.68, 'egiaztatua', 'WIKI-IBEX', '1994-12-30eko itxiera'],
  '1996-01-02': [3630.76, 'egiaztatua', 'WIKI-IBEX', '1995-12-29ko itxiera'],
  '1997-01-02': [5154.77, 'egiaztatua', 'WIKI-IBEX', '1996-12-31ko itxiera'],
  '1998-01-02': [7255.40, 'egiaztatua', 'WIKI-IBEX', '1997-12-31ko itxiera'],
  [PEAK_DATE]:  [10952.50, 'egiaztatua', 'YAHOO-IBEX', '1998-07-17: goia (itxiera)'],
  '1998-10-08': [7195.20, 'egiaztatua', 'YAHOO-IBEX', 'egun horretako itxiera'],
  '1999-01-04': [9836.60, 'egiaztatua', 'WIKI-IBEX', '1998-12-30eko itxiera'],
  '1999-12-31': [11641.40, 'egiaztatua', 'WIKI-IBEX', '1999-12-30eko itxiera']
};
// Urteko errentagarritasuna dibidenduekin (biderkatzailea), urteko txanden artean.
// 1992-1999: IESE (DI-587, 3. taula; 1992 DI-890, 2. taula, %-ra biribildua). 1990-1991: prezioa + % 4,5 (hurbilekoa).
const trYear = {
  '1990-01-02': null, '1991-01-02': null,
  '1992-01-02': 0.95, '1993-01-04': 1.610, '1994-01-03': 0.883, '1995-01-02': 1.224,
  '1996-01-02': 1.471, '1997-01-02': 1.445, '1998-01-02': 1.383, '1999-01-04': 1.204
};
const APPROX_YIELD = 0.045;

const t = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const yearFrac = (a, b) => (t(b) - t(a)) / (365.25 * 864e5);
const RANK = { egiaztatua: 0, kalkulatua: 1, hurbilekoa: 2, proba: 3 };
const weakest = (...r) => r.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));

// Urteko txandak (urtarrilekoak + amaiera) eta tarteko datak.
const annual = Object.keys(trYear).concat('1999-12-31');
const idxRows = [];
let tr = ibex['1990-01-02'][0];
const trAt = { '1990-01-02': tr };
const relAt = { '1990-01-02': 'egiaztatua' };
for (let k = 0; k < annual.length - 1; k++) {
  const a = annual[k], b = annual[k + 1];
  const pa = ibex[a][0], pb = ibex[b][0];
  const f = trYear[a] ?? (pb / pa + APPROX_YIELD);
  const trB = trAt[a] * f;
  // Dibidenduak barne dituen seriearen eta prezioaren arteko ratioa, denboran geometrikoki banatua.
  const ra = trAt[a] / pa, rb = trB / pb;
  for (const d of [...dates, PEAK_DATE]) {
    if (t(d) > t(a) && t(d) < t(b)) {
      const x = yearFrac(a, d) / yearFrac(a, b);
      trAt[d] = ibex[d][0] * ra * Math.pow(rb / ra, x);
      relAt[d] = weakest(ibex[d][1], trYear[a] ? 'kalkulatua' : 'hurbilekoa');
    }
  }
  trAt[b] = trB;
  relAt[b] = weakest(ibex[b][1], trYear[a] ? 'kalkulatua' : 'hurbilekoa');
}
for (const d of [...dates.slice(0, 10), PEAK_DATE, ...dates.slice(10)]) {
  const [p, , src] = ibex[d];
  // Dibidenduen seriea IESEren datuetatik dator (lehen data izan ezik, definizioz prezioaren berdina).
  // 1990-1991 urteetan dibidenduak hurbilekoak dira (IBEX-HURB), ez IESErenak.
  const trSrc = d === '1990-01-02' ? [] : t(d) <= t('1992-01-02') ? ['IBEX-HURB'] : ['IESE'];
  const srcs = [...new Set([src, ...trSrc])].join(';');
  idxRows.push(`indizea,${d},${p.toFixed(2)},${trAt[d].toFixed(4)},${relAt[d]},${srcs}`);
}

// ---------- Sektoreak: enpresa errealen saskiak ----------
// Saski bakoitza pisu berdineko enpresa-multzoa da, urtero orekatua: saskiaren urteko errentagarritasuna
// (dibidenduekin) kideen errentagarritasunen batez bestekoa da.
// Iturria: IESE, P. Fernández et al., akziodunentzako urteko errentagarritasuna (dibidenduak barne), abendutik abendura:
//   DI-735 (Santander), DI-736 (BBVA), DI-680 (Popular), DI-743 (Endesa, Iberdrola, Unión Fenosa), DI-675 (Repsol),
//   DI-902 (Telefónica), DI-732 5. eranskina (Cepsa, Acerinox, FCC, Vallehermoso, Metrovacesa; 1993tik aurrera, %-ra biribildua).
// 1990-1991: Madrilgo kotizaziorik ez dago sarean. AEBetako ADRak dituzten kideak (Santander, BBV, Repsol) haien
//   eguneko itxieretatik (dibidenduekin) pezetatan (tools/raw/adr-1990.csv, ikus tools/datuak-adr-1990.mjs);
//   besteak -> IBEX 35aren mugimendua (hurbilekoa). Saskiko kide guztiak ez daudenez, hurbilekoak dira.
//   1992-09-17: ADRak dituzten kideen egun horretako balioa (besteetan, IBEX 35aren desbideratzea).
// 1992: Cepsa, Acerinox eta eraikuntzako enpresen daturik ez -> industria = Repsol; eraikuntza = IBEX (hurbilekoa).
const TR = {
  // urtea:       1992   1993   1994   1995   1996   1997   1998   1999
  SAN: [12.4, 59.1, -6.7, 25.8, 41.5, 88.0, 14.2, 34.1],
  BBV: [-9.0, 41.3, 7.4, 39.3, 65.4, 114.6, 36.4, 7.5],
  POP: [8.9, 55.0, 1.8, 48.4, 17.6, 71.6, 2.5, 3.0],
  ELE: [31.3, 87.1, -20.4, 30.9, 37.0, 19.3, 41.6, -11.2],
  IBE: [1.6, 61.5, -16.9, 44.1, 72.6, 12.2, 35.7, -11.8],
  UNF: [-22.3, 55.1, -3.7, 41.8, 101.0, 8.0, 72.4, 19.7],
  REP: [13.8, 65.2, -18.1, 14.6, 29.1, 33.5, 18.8, 54.6],
  CEP: [null, -1, 38, 3, 22, 19, 17, -5],
  ACX: [null, 76, 31, 0, 56, 21, -24, 104],
  FCC: [null, 128, -24, -27, 31, 93, 83, -36],
  VAL: [null, 154, -16, 0, 27, 68, 31, -42],
  MVC: [null, 86, -17, -4, 22, 54, 32, -29],
  TEF: [-2.5, 69.1, -14.6, 11.4, 84.4, 46.8, 54.0, 104.3]
};
// Dibidendu-errentagarritasuna (%), prezioaren eta dibidenduaren arteko banaketarako soilik:
// SAN, BBV, REP eta TEF: urteko dibidenduak / aurreko urte amaierako kapitalizazioa (IESE). Besteak: merkatuaren
// batez bestekoa (IBEX 35aren errentagarritasuna dibidenduekin ken dibidendurik gabe, IESE DI-587).
const DY = {
  SAN: [6.3, 5.6, 4.3, 5.3, 4.8, 4.1, 2.9, 3.1],
  BBV: [6.2, 7.2, 5.3, 5.4, 4.7, 3.5, 2.1, 2.3],
  REP: [4.2, 1.8, 2.7, 4.3, 4.5, 3.8, 3.2, 3.0],
  TEF: [4.8, 5.4, 3.4, 4.2, 4.5, 3.0, 2.6, 0.0],
  MKT: [4.9, 6.8, 2.9, 4.8, 5.4, 3.4, 2.7, 2.0]
};
// ADRak (tools/raw/adr-1990.csv): txandaren data -> ADRaren data (urteko txandak: aurreko saioko itxiera).
const ADR_DATE = { '1990-01-02': '1989-12-29', '1991-01-02': '1990-12-31', '1992-01-02': '1991-12-31', '1992-09-17': '1992-09-17' };
const adrRows = readFileSync(join(root, 'tools/raw/adr-1990.csv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
const adr = (m, d, adj) => {
  const r = adrRows.find((x) => x[2] === m && x[1] === ADR_DATE[d]);
  return r ? +r[adj ? 4 : 3] * +r[5] : null;
};
const hasAdr = (m) => adrRows.some((x) => x[2] === m);
const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const baskets = {
  bankuak: ['SAN', 'BBV', 'POP'],
  elektrikoak: ['ELE', 'IBE', 'UNF'],
  industria: ['REP', 'CEP', 'ACX'],
  eraikuntza: ['FCC', 'VAL', 'MVC'],
  telefonica: ['TEF']
};
// CNMV, Informe anual 1998, A.2.4: Bolsa de Madrideko sektore-indizeak 1998an, hiruhilekoko aldaketa (%).
const Q98 = {
  bankuak: [47.1, -1.9, -32.1], elektrikoak: [29.5, -3.1, -4.9], eraikuntza: [40.5, -0.3, -18.1],
  industria: [(26.9 + 26.4) / 2, (-6.8 + 3.3) / 2, (-32.0 - 27.2) / 2], telefonica: [53.4, 4.6, -24.5]
};
// IBEX 35: 1998-06-30 eta 1998-09-30eko itxierak (Yahoo Finance).
const IBEX_Q = { '1998-06-30': 10146.4, '1998-09-30': 7676.5 };

const ibexP = (d) => ibex[d][0];
const yearIdx = (d) => +d.slice(0, 4) - 1992; // urteko txandaren indizea TR/DY tauletan
const sectorRows = [];
for (const [asset, members] of Object.entries(baskets)) {
  // Urteko txandetako mailak (prezioa eta TR), 100 oinarria.
  const P = { '1990-01-02': 100 }, T = { '1990-01-02': 100 }, REL = { '1990-01-02': 'hurbilekoa' }, SRC = { '1990-01-02': 'IBEX-HURB' };
  for (let k = 0; k < annual.length - 1; k++) {
    const a = annual[k], b = annual[k + 1];
    const y = yearIdx(a);
    let trF, dy, rel, src;
    const known = y >= 0 ? members.filter((m) => TR[m][y] != null) : [];
    const adrM = members.filter(hasAdr);
    if (y < 0 && adrM.length) {
      // Kideen ADRak, pezetatan: prezioaren eta dibidenduekiko seriearen ratioen batez bestekoa.
      trF = avg(adrM.map((m) => adr(m, b, true) / adr(m, a, true)));
      dy = trF - avg(adrM.map((m) => adr(m, b, false) / adr(m, a, false)));
      rel = adrM.length < members.length ? 'hurbilekoa' : 'kalkulatua';
      src = adrM.length < members.length ? 'ADR-NYSE;IBEX-HURB' : 'ADR-NYSE';
    } else if (y < 0 || (known.length === 0)) {
      // IBEX 35aren mugimendua (prezioa) + merkatuko dibidendua (hurbilekoa).
      const pf = ibexP(b) / ibexP(a);
      dy = y < 0 ? APPROX_YIELD : DY.MKT[y] / 100;
      trF = pf + dy; rel = 'hurbilekoa'; src = 'IBEX-HURB';
    } else {
      trF = known.reduce((s, m) => s + 1 + TR[m][y] / 100, 0) / known.length;
      dy = known.reduce((s, m) => s + (DY[m] ? DY[m][y] : DY.MKT[y]), 0) / known.length / 100;
      rel = known.length < members.length ? 'hurbilekoa' : 'kalkulatua';
      src = 'IESE-ENPRESAK';
    }
    T[b] = T[a] * trF;
    P[b] = P[a] * (trF - dy);
    REL[b] = rel; SRC[b] = src;
    // Urte barruko datak: saskiaren joera geometrikoa x erreferentzia-indizearen desbideratzea.
    for (const d of [...dates, PEAK_DATE]) {
      if (!(t(d) > t(a) && t(d) < t(b))) continue;
      const x = (dd) => yearFrac(a, dd) / yearFrac(a, b);
      let dev;
      if (a === '1998-01-02') {
        // CNMV sektore-indizea hiruhileko amaieran + IBEXen mugimendua hiruhileko amaieratik datara.
        const q = Q98[asset];
        const qd = d < '1998-09-30' ? '1998-06-30' : '1998-09-30';
        const sQ = (1 + q[0] / 100) * (1 + q[1] / 100) * (qd === '1998-09-30' ? 1 + q[2] / 100 : 1);
        const sEnd = P[b] / P[a]; // urte osoko prezio-aldaketa (saskia)
        dev = sQ / Math.pow(sEnd, x(qd)) * (ibexP(d) / IBEX_Q[qd]) / Math.pow(sEnd, x(d) - x(qd));
      } else if (ADR_DATE[d] && adrM.length) {
        // ADRak dituzten kideen balioa egun horretan (urte hasieratik).
        P[d] = P[a] * avg(adrM.map((m) => adr(m, d, false) / adr(m, a, false)));
        T[d] = T[a] * avg(adrM.map((m) => adr(m, d, true) / adr(m, a, true)));
        REL[d] = adrM.length < members.length ? 'hurbilekoa' : 'kalkulatua';
        SRC[d] = `${src};ADR-NYSE`;
        continue;
      } else {
        // IBEX 35aren desbideratzea bere joera geometrikotik.
        const iEnd = ibexP(b) / ibexP(a);
        dev = (ibexP(d) / ibexP(a)) / Math.pow(iEnd, x(d));
      }
      P[d] = P[a] * Math.pow(P[b] / P[a], x(d)) * dev;
      const ra = T[a] / P[a], rb = T[b] / P[b];
      T[d] = P[d] * ra * Math.pow(rb / ra, x(d));
      REL[d] = 'hurbilekoa';
      SRC[d] = a === '1998-01-02' ? 'IESE-ENPRESAK;CNMV-SEKTOREAK;YAHOO-IBEX' : `${src};INVESTING-IBEX`;
    }
  }
  for (const d of [...dates.slice(0, 10), PEAK_DATE, ...dates.slice(10)]) {
    const srcs = [...new Set(SRC[d].split(';'))].join(';');
    sectorRows.push(`${asset},${d},${P[d].toFixed(4)},${T[d].toFixed(4)},${REL[d]},${srcs}`);
  }
}

let series = 'asset,date,price,tr,reliability,source\n' + idxRows.join('\n') + '\n' + sectorRows.join('\n') + '\n';

// ---------- Makroa ----------
// INE, Índice General Nacional, Sistema IPC base 1992 (serie enlazada, hilekoa).
// Urtarrileko txandek aurreko abenduko indizea erabiltzen dute (azken datu ezaguna; abendutik abendurako
// inflazio ofiziala ematen du); hilabete erdiko txandek hilabete horretakoa.
const cpi = {
  '1990-01-02': [86.304, '1989-12'], '1991-01-02': [91.955, '1990-12'], '1992-01-02': [97.038, '1991-12'],
  '1992-09-17': [101.795, '1992-09'], '1993-01-04': [102.227, '1992-12'], '1994-01-03': [107.262, '1993-12'],
  '1995-01-02': [111.914, '1994-12'], '1996-01-02': [116.748, '1995-12'], '1997-01-02': [120.497, '1996-12'],
  '1998-01-02': [122.925, '1997-12'], '1998-10-08': [124.421, '1998-10'], '1999-01-04': [124.653, '1998-12'],
  '1999-12-31': [128.290, '1999-12']
};
// Banco de España, Cuentas financieras, 3.3.a (serie 19.33/13): urteko batez bestekoa, %.
const depYear = { 1992: 10.1, 1993: 9.3, 1994: 6.8, 1995: 8.3, 1996: 6.1, 1997: 3.9, 1998: 2.9, 1999: 2.0 };
// 1990-1991: ez da aurkitu serie ofizialik sarean; hurbilekoak.
const depApprox = { 1990: 10.5, 1991: 10.0 };

let macro = 'date,cpi,deposit_rate,cpi_month,cpi_reliability,cpi_source,rate_reliability,rate_source\n';
cpi[PEAK_DATE] = [123.986, '1998-07'];
for (const d of [...dates.slice(0, 10), PEAK_DATE, ...dates.slice(10)]) {
  const [c, mth] = cpi[d];
  const y = +d.slice(0, 4);
  const [rate, rRel, rSrc] = y in depYear ? [depYear[y], 'egiaztatua', 'BDE-CBE890'] : [depApprox[y], 'hurbilekoa', 'BDE-TASAK'];
  macro += `${d},${c.toFixed(3)},${rate.toFixed(2)},${mth},egiaztatua,INE-IPC92,${rRel},${rSrc}\n`;
}

// Beste eszenatokien errenkadak (1990-1999 tartetik kanpokoak) gorde.
function merge(file, text) {
  const path = join(root, file);
  const [head, ...mineRows] = text.trim().split('\n');
  const old = existsSync(path) ? readFileSync(path, 'utf8').trim().split('\n').slice(1) : [];
  const keep = old.filter((l) => {
    const c = l.split(',');
    const date = /^\d{4}-\d\d-\d\d$/.test(c[0]) ? c[0] : c[1];
    return date < '1990-01-01' || date > '2000-12-31';
  });
  writeFileSync(path, [head, ...mineRows, ...keep].join('\n') + '\n');
}
merge('src/data/series.csv', series);
merge('src/data/macro.csv', macro);
console.log(idxRows.join('\n'));
console.log('series.csv eta macro.csv sortuta.');
