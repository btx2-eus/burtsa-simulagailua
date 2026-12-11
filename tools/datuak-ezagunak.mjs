// Txanda bakoitzean EZAGUNA zen azken datua (KPIa eta gordailu-tasa) sortzen du: src/data/known.csv.
// macro.csv-k emaitza kalkulatzeko datuak ditu (txandaren hilabeteko KPIa, hurrengo aldiko batez besteko tasa);
// erabaki-pantailak, ordea, data horretan argitaratuta zegoena bakarrik erakutsi behar du.
//
// Arauak:
//  - KPIa: INEk hilabete baten KPI behin betikoa hurrengo hilabetearen erdialdean argitaratzen du. Beraz, txandaren
//    eguna 15 edo geroagokoa bada, aurreko hilabetekoa da azken datua; bestela, bi hilabete lehenagokoa.
//  - Gordailu-tasa, hileko serieak (2010-2025, Espainiako Bankua): bi hilabete lehenagoko tasa (argitalpen-tartea).
//  - Gordailu-tasa, urteko serieak (1980-1999): aurreko urteko batez bestekoa. Aurreko urterik ez badago,
//    txandakoa bera (1980ko urtarrila).
// Exekutatu macro.csv aldatzen den bakoitzean: node tools/datuak-ezagunak.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const csv = (p) => {
  const [h, ...ls] = readFileSync(join(root, p), 'utf8').trim().split('\n');
  const k = h.split(',');
  return ls.map((l) => Object.fromEntries(l.split(',').map((v, i) => [k[i], v])));
};
const addMonths = (ym, n) => {
  let y = +ym.slice(0, 4), m = +ym.slice(5, 7) + n;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${String(m).padStart(2, '0')}`;
};

// Hileko KPIa: 1978-1999 (IPC oinarria 1992) eta 2009-2025 (oinarria 2025). Ez dira nahasten: aro bakoitzak berea.
const cpi92 = Object.fromEntries(csv('tools/raw/ipc92-hilekoa.csv').map((r) => [r.month, +r.cpi_1992]));
const bde = {};
for (const f of ['tools/raw/bde-2010.csv', 'tools/raw/bde-2020.csv']) for (const r of csv(f)) bde[r.month] = r;

// Urteko gordailu-tasak, eszenatokien sorgailuetan erabilitako berberak (datuak-1980.mjs eta datuak-1990.mjs).
const yearRate = {
  1980: 15.84 * 0.76, 1981: 16.86 * 0.76, 1982: 16.59 * 0.76, 1983: 18.51 * 0.76, 1984: 16.03 * 0.76, 1985: 13.10 * 0.76,
  1986: 9.68, 1987: 9.26, 1988: 9.42, 1989: 9.78,
  1990: 10.5, 1991: 10.0, 1992: 10.1, 1993: 9.3, 1994: 6.8, 1995: 8.3, 1996: 6.1, 1997: 3.9, 1998: 2.9, 1999: 2.0
};

const macro = csv('src/data/macro.csv');
const out = ['date,cpi_known,cpi_known_month,rate_known,rate_known_period'];
for (const r of macro) {
  const d = r.date, ym = d.slice(0, 7), day = +d.slice(8, 10), y = +d.slice(0, 4);
  const cm = addMonths(ym, day >= 15 ? -1 : -2);
  const modern = y >= 2009;
  const c = modern ? +bde[cm]?.cpi_2025 : cpi92[cm];
  if (!(c > 0)) throw new Error(`KPIrik ez ${cm} hilabeterako (${d})`);
  let rate, period;
  if (modern) {
    period = addMonths(ym, -2);
    rate = +bde[period]?.deposit_hh_upto1y;
    if (!isFinite(rate)) throw new Error(`Tasarik ez ${period} hilabeterako (${d})`);
  } else if (yearRate[y - 1] != null) { period = String(y - 1); rate = yearRate[y - 1]; }
  else { period = ''; rate = +r.deposit_rate; }
  out.push(`${d},${c.toFixed(3)},${cm},${rate.toFixed(2)},${period}`);
}
writeFileSync(join(root, 'src/data/known.csv'), out.join('\n') + '\n');
console.log(out.join('\n'));
