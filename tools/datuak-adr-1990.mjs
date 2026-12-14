// 1990-1999 eszenatokirako enpresa-datu gordinak deskargatzen ditu: tools/raw/adr-1990.csv.
//
// Madrilgo kotizazio historikoak (1990-1992) ez daude sarean eskuragarri. Hiru enpresak, ordea, AEBetan ere
// kotizatzen zuten ADR gisa (American Depositary Receipts), eta haien eguneko itxierak publikoak dira:
//   - Banco Santander (SAN), BBV (gaur BBVA) eta Repsol (REPYY): Yahoo Finance, eguneko itxiera (close) eta
//     dibidenduekin eta zatiketekin doitutakoa (adjclose), dolarretan.
//   - Pezeta/dolarra: BIS (Nazioarteko Ordainketen Bankua), WS_XRU, D.ES.EUR.A eguneko seriea. BISek pezeta
//     euro baliokidetan ematen du; × 166,386 pezeta/dolarra da.
// Pezetatan: close × truke-tasa (prezioa) eta adjclose × truke-tasa (dibidenduekin). Kalkulu erlatiboak bakarrik
// egiten dira (data biren arteko ratioak), beraz ADR bakoitzeko akzio kopuruak ez du eraginik.
// Egiaztapena: 1992-1999ko urteko errentagarritasuna IESEk argitaratutakoarekin bat dator (BBV eta Repsol,
// ±1 puntu urte gehienetan; Santander ±4). Ikus `node tools/datuak-adr-1990.mjs --alderatu`.
//
// Erabilera: node tools/datuak-adr-1990.mjs   (sarea behar du; emaitza tools/raw/adr-1990.csv)
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'tools/raw/adr-1990.csv');
const TICKERS = { SAN: 'SAN', BBV: 'BBVA', REP: 'REPYY' };
// Behar diren datak: urte amaierak (urteko txandak aurreko saioko itxiera erabiltzen dute) eta txanda bereziak.
const TARGETS = ['1989-12-29', '1990-12-31', '1991-12-31', '1992-09-17', '1992-12-31', '1993-12-31', '1994-12-31',
  '1995-12-31', '1996-12-31', '1997-12-31', '1998-07-17', '1998-10-08', '1998-12-31', '1999-12-31'];
const IESE = { // akziodunen urteko errentagarritasuna, %, 1992-1999 (datuak-1990.mjs-ko TR taula)
  SAN: [12.4, 59.1, -6.7, 25.8, 41.5, 88.0, 14.2, 34.1], BBV: [-9.0, 41.3, 7.4, 39.3, 65.4, 114.6, 36.4, 7.5],
  REP: [13.8, 65.2, -18.1, 14.6, 29.1, 33.5, 18.8, 54.6]
};

if (!process.argv.includes('--alderatu')) {
  const UA = { 'user-agent': 'Mozilla/5.0' };
  const fxRes = await fetch('https://stats.bis.org/api/v1/data/WS_XRU/D.ES.EUR.A?startPeriod=1989-12-01&endPeriod=1999-12-31', { headers: { accept: 'application/vnd.sdmx.data+csv;version=1.0.0', ...UA } });
  if (!fxRes.ok) throw new Error(`BIS: ${fxRes.status}`);
  const fx = {};
  const [h, ...ls] = (await fxRes.text()).trim().split('\n');
  const ci = h.split(','), iD = ci.indexOf('TIME_PERIOD'), iV = ci.indexOf('OBS_VALUE');
  for (const l of ls) { const c = l.split(','); if (c[iV] !== 'NaN' && c[iV]) fx[c[iD]] = +c[iV] * 166.386; }
  let csv = 'date,target,company,close_usd,adjclose_usd,esp_per_usd\n';
  for (const [co, tk] of Object.entries(TICKERS)) {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${tk}?period1=628300800&period2=946944000&interval=1d&events=div,split`, { headers: UA });
    if (!r.ok) throw new Error(`Yahoo ${tk}: ${r.status}`);
    const res = (await r.json()).chart.result[0];
    const q = res.indicators.quote[0].close, a = res.indicators.adjclose[0].adjclose;
    const days = res.timestamp.map((ts, i) => [new Date(ts * 1000).toISOString().slice(0, 10), q[i], a[i]]).filter(([d, c, x]) => c && x && fx[d]);
    for (const target of TARGETS) {
      const day = days.filter(([d]) => d <= target).pop();
      if (!day || (Date.parse(target) - Date.parse(day[0])) > 7 * 864e5) throw new Error(`${tk}: ez dago daturik ${target} inguruan`);
      csv += `${day[0]},${target},${co},${day[1].toFixed(4)},${day[2].toFixed(6)},${fx[day[0]].toFixed(3)}\n`;
    }
  }
  writeFileSync(OUT, csv);
  console.log(`${OUT.slice(root.length + 1)} idatzita (${csv.trim().split('\n').length - 1} errenkada).`);
}

// Alderaketa IESErekin (beti erakusten da).
if (!existsSync(OUT)) process.exit(0);
const rows = readFileSync(OUT, 'utf8').trim().split('\n').slice(1).map((l) => l.split(','));
const val = (co, target, k) => { const r = rows.find((x) => x[2] === co && x[1] === target); return +r[k] * +r[5]; };
console.log('Urteko errentagarritasuna dibidenduekin (%), ADR + BIS vs IESE:');
for (const co of Object.keys(TICKERS)) {
  const line = [];
  for (let y = 1990; y <= 1999; y++) {
    const a = `${y - 1}-12-${y === 1990 ? 29 : 31}`, b = `${y}-12-31`;
    const tr = (val(co, b, 4) / val(co, a, 4) - 1) * 100;
    line.push(`${y} ${tr.toFixed(1)}${y >= 1992 ? ` (${IESE[co][y - 1992]})` : ''}`);
  }
  console.log(`  ${co}: ${line.join(' · ')}`);
}
