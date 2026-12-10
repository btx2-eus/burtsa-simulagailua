# BURTSA LAB · Erabaki ekonomikoen laborategia

*Diru birtuala. Ikaskuntza erreala.*

**Web-orria:** https://btx2-eus.github.io/burtsa-simulagailua/

DBHko 4. mailako eta Batxilergoko ikasleentzako burtsa-simulagailua, euskaraz. Ikasleak zorro bat kudeatzen du Espainiako burtsaren
benetako aldi batean zehar: garaiko berriak irakurri, erosi, saldu edo mantendu, eta ikusi zer gertatu zen benetan.

- **1990-1999 · Europa, pribatizazioak eta euroa** (pezetak, gero euroak).
- **2010-2019 · Zorraren eta bankuen krisia** (euroak; Banco Popularren desagerpena).
- **2020-2025 · Talka eta berreskuratzea** (euroak).

Fitxategi bakarra da (`dist/index.html`): konexiorik gabe dabil, zerbitzaririk, cookierik eta sare-eskaerarik gabe.
Partida ordenagailuan bertan gordetzen da. Diseinua eta erabilera-esperientzia (BURTSA LAB):
[docs/burtsa-lab.md](docs/burtsa-lab.md).

## Ikasteko diseinua

Kontzeptu bakoitza erabaki bat hartzeko behar denean agertzen da:

1. **Hasierako eszena.** Akzio bat, bi pertsona: nork jasotzen du dirua, noiz lortzen du enpresak dirua,
   zerk mugitzen du prezioa, zer ematen du akzio batek, eta indizea eta gordailua.
2. **Lehen txanda gidatua.** Iragarri (indizea eta erosteko ahalmena), erabaki eta arrazoitu, eta azaldu
   gertatutakoa: zorroaren aldaketa nominala, prezioen aldaketa eta erosteko ahalmena, zenbakiekin.
3. **Txanda bakoitzean.** «Zer datutan oinarritu zara? Zer arrisku hartzen ari zara?», erosteko ahalmena saldoaren
   ondoan, eta «Nondik dator aldaketa?»: prezioa, dibidenduak, interesak eta komisioak aktiboz aktibo.
4. **Txostena.** Erreferentziekin alderaketa (erosi eta mantendu, gordailua, inflazioa), jokabidearen analisia,
   arrazoiak eta gero gertatu zena, eta **bi erabakiren hausnarketa** (orduko informazioarekin, mantendu ala aldatu).
5. **Irakaslearen panela** (`#irakaslea`): desblokeo-kodeak, ikasleen JSONak inportatzea, emaitzen banaketa,
   ikasle bakoitzaren idatziak eta **errubrika** (4 irizpide, 3 maila).
6. **Irakaslearen gida** (`#gida`, inprimagarria): hiru saioko plana, une gakoak eszenatoki bakoitzean,
   ebaluazioa eta bi adibide-partida errubrikarekin ebaluatzen praktikatzeko (`src/data/guide.json`).
7. **Saio zehatzak** (`#saioa-2020`, `#saioa-2020-2`, `#saioa-2020-3`): 2020-2025eko hiru saio (50 min), bikoteka:
   1) martxoko erabakia eta azaroa; 2) txertoa eta 2022ko inflazioa; 3) azken erabakia eta txostena (0-6 errubrika). Irakaslearen gida minutuz minutu, erreferentziako balioak (motorrarekin
   kalkulatuak) eta ikasleen fitxa inprimagarria (bi orrialde). Saio berriak `src/data/guide.json`-eko `lessons` zerrendan.

## Datuak

Datu-iturri eta fidagarritasun guztiak aplikazioko «Nola egin dugu» orrian eta `src/data/sources.json`-en daude.

- **1990-1999:** IBEX 35aren itxierak (Espainiako Bankua, Investing.com, Yahoo Finance) eta dibidenduekin
  errentagarritasuna 1992-1999 (IESE, DI-587 eta DI-890). Sektoreak: hiru enpresako saskiak, pisu berdinarekin,
  IESEk argitaratutako urteko errentagarritasunetik. Hileko KPIa (INE) eta 1-2 urteko gordailuen interes-tasa
  (Espainiako Bankua). Hurbilketak (`hurbilekoa`): sektoreak 1990-1991n (IBEXari jarraitzen diote) eta urte
  barruko zenbait maila.
- **2010-2019:** Yahoo Finance-ren eguneko itxierak (IBEX 35 eta hamaika enpresa). Banco Popular (`hurbilekoa`):
  Investing.com-eko serie historikoa, kapital-handitzeekin eta contrasplitarekin doitua, dibidendurik gabe; 2017ko
  ekainetik 0. IBEXaren dibidenduak ETFtik 2013tik aurrera; 2010-2012an urteko % 5 inguruko etekin hurbildua.
- **2020-2025:** Yahoo Finance-ren eguneko itxierak (IBEX 35 eta hamaika enpresa, doitutako prezioak), IBEXaren
  dibidenduak Amundi IBEX 35 ETFtik, KPIa (INE, 2025 oinarria) eta etxeen epe-gordailuen tasa urtebetera arte
  (Espainiako Bankua).
- **Berriak** garaiko gertaeretan oinarrituta idatzi dira; ohar bakoitzak iturria du. Txanda bakoitzean berri
  bat «zarata» da, nahita asmatua. Zifren berrikuspena: [docs/berrien-berrikuspena.md](docs/berrien-berrikuspena.md).

Sinplifikazioak: ez dago zergarik, maileguz inbertitzerik ezta saltze motzik ere; saskiak txanda bakoitzean
orekatzen dira; 1990ean Espainian ez zegoen indizea erosteko produktu errazik (lehen ETFa 2006koa da), baina
jokoan eros daiteke.

## Garapena

```bash
node tools/build.mjs                # datuak balidatu eta dist/index.html sortu
node --test tests/engine.test.mjs   # motorraren probak (erregresioa: tests/golden.json)
node tools/datuak-1990.mjs          # series.csv eta macro.csv: 1990-1999ko errenkadak
node tools/datuak-2010.mjs          # 2010-2019ko errenkadak (tools/raw/*.csv irakurtzen ditu)
node tools/datuak-2020.mjs          # 2020-2025eko errenkadak
```

| Bidea | Edukia |
| --- | --- |
| `src/engine.js` | Funtzio puruen motorra: erabakiak, txanda ixtea, balorazioa, deflatorea, erreferentziak, txostena, deskonposizioa, iragarpenak |
| `src/app.js` | Interfazea: hasiera, eszena, sarrera, txanda, ebazpena, txostena, hiztegia, laguntza, «Nola egin dugu», irakasleen gunea |
| `src/style.css` | BURTSA LAB sistema bisuala: aldagaiak, osagaiak, garaien itxura, mugikorra, inprimatzea |
| `src/fonts/` | Inter letra-tipoa (OFL), latindar azpimultzoa |
| `src/data/scenarios.json` | Aktiboak, eszenatokiak, txandak, komisioak eta egunkariaren goiburua |
| `src/data/series.csv`, `macro.csv` | Prezioak eta dibidenduekin indizea; KPIa eta gordailuaren tasa (fidagarritasuna eta iturria) |
| `src/data/news.json` | Berriak txandaka, irakaslearentzako oharrarekin eta «Zer gertatu zen» atalarekin |
| `src/data/eu.json`, `glossary.json`, `sources.json` | Interfazeko testuak, glosarioa eta iturriak |

Zenbatekoak unitate osoetan gordetzen dira: pezetak edo euro-zentimoak. 1999tik aurrera pezetak euroetan
erakusten dira (166,386).
