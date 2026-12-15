# BURTSA LAB · Erabaki ekonomikoen laborategia

*Diru birtuala. Ikaskuntza erreala.*

**Web-orria:** https://btx2-eus.github.io/burtsa-simulagailua/

DBHko 4. mailako eta Batxilergoko ikasleentzako burtsa-simulagailua, euskaraz. Ikasleak zorro bat kudeatzen du Espainiako burtsaren
benetako aldi batean zehar: garai hartako albisteak irakurri, erosi, saldu edo mantendu, eta ikusi zer gertatu zen benetan.

- **1980-1989 · Hondotik euforiara** (pezetak; krisi bankarioa, Europako Erkidegoa eta 1987ko kraska).
- **1990-1999 · Europa, pribatizazioak eta euroa** (pezetak, gero euroak).
- **2010-2019 · Zorraren eta bankuen krisia** (euroak; Banco Popularren desagerpena).
- **2020-2025 · Talka eta berreskuratzea** (euroak).

Fitxategi bakarra da (`dist/index.html`): konexiorik gabe dabil, zerbitzaririk, cookierik eta sare-eskaerarik gabe.

Ikasleentzako aurkezpena (10 diapositiba, 14 urterako hizkuntzan) `dist/aurkezpena.html` orrian dago, hasierako orriaren oinean estekatuta. Teklatuarekin aurkezten da (geziak, Home/End, N: irakaslearen oharrak, F: pantaila osoa), mugikorrean irakurtzeko moduan ikusten da, eta orri bakoitzeko diapositiba bat inprimatzen du. Iturria: `src/aurkezpena.template.html`.
Partida gailuan bertan gordetzen da. Diseinua eta erabilera-esperientzia (BURTSA LAB):
[docs/burtsa-lab.md](docs/burtsa-lab.md).

## Ikasteko diseinua

Kontzeptu bakoitza erabaki bat hartzeko behar denean agertzen da:

1. **Hasierako eszena.** Akzio bat, bi pertsona: nork jasotzen du dirua, noiz lortzen du enpresak dirua,
   zerk mugitzen du prezioa, zer ematen du akzio batek, eta indizea eta gordailua.
2. **Lehen txanda gidatua.** Iragarri (indizea eta erosteko ahalmena), erabaki eta arrazoitu, eta azaldu
   gertatutakoa: zorroaren aldaketa nominala, prezioen aldaketa eta erosteko ahalmena, zenbakiekin.
3. **Txanda bakoitzean.** «Zer datutan oinarritu zara? Zer arrisku hartzen ari zara?», erosteko ahalmena saldoaren
   ondoan, eta «Nondik dator aldaketa?»: prezioa, dibidenduak, interesak eta komisioak aktiboz aktibo.
   Arrazoiaren **autoegiaztapena**: bi lauki («Datu bat aipatu dut», «Zer atera daitekeen gaizki idatzi dut»). Biak
   markatu gabe berresten bada, behin gogorarazten da (bigarren sakaketan berresten da; ez du blokeatzen, ezta kalifikatzen ere).
4. **Txostena.** Erreferentziekin alderaketa (erosi eta mantendu, gordailua, inflazioa), jokabidearen analisia,
   arrazoiak eta gero gertatu zena, eta **bi erabakiren hausnarketa** (orduko informazioarekin, mantendu ala aldatu).
5. **Irakaslearen panela** (`#irakaslea`): txandak irekitzeko kodeak, ikasleen JSONak inportatzea, emaitzen banaketa,
   ikasle bakoitzaren idatziak, «Datua + arriskua» zutabea (bi laukiak markatu zituen arrazoiak / guztiak) eta
   **errubrika** (4 irizpide, 3 maila).
6. **Irakaslearen gida** (`#gida`, inprimagarria): hiru saioko plana, une gakoak garai bakoitzean,
   ebaluazioa eta bi adibide-partida errubrikarekin ebaluatzen praktikatzeko (`src/data/guide.json`).
7. **Saio zehatzak**, hiru saio garai bakoitzeko (50 min), bikoteka:
   - 2020-2025 (`#saioa-2020`, `#saioa-2020-2`, `#saioa-2020-3`): 1) martxoko erabakia eta azaroa; 2) txertoa eta 2022ko inflazioa;
     3) azken erabakia eta txostena (0-6 errubrika).
   - 2010-2019 (`#saioa-2010`, `#saioa-2010-2`, `#saioa-2010-3`): 1) 2012ko uztaileko erabakia (bankuak) eta Draghiren hitzaldia;
     2) Popularren kasua eta dibertsifikazioa; 3) azken erabakia, dibidenduak eta txostena (0-6 errubrika).
   - 1980-1989 (`#saioa-1980`, `#saioa-1980-2`, `#saioa-1980-3`): 1) 1983ko urtarrileko erabakia, burtsa hondoan;
     2) 1986ko euforia eta 1987ko kraska; 3) azken erabakia, urrea, inflazioa eta txostena (0-6 errubrika).

   Irakaslearen gida minutuz minutu, erreferentziako balioak (motorrarekin kalkulatuak) eta ikasleen fitxa inprimagarria
   (bi orrialde). Saio berriak `src/data/guide.json`-eko `lessons` zerrendan; `plan.at` aukeraren txanda da (lehenetsia 1).

## Datuak

Datu-iturri eta fidagarritasun guztiak aplikazioko «Nola egin dugu» orrian eta `src/data/sources.json`-en daude.

- **1980-1989:** Madrilgo Burtsaren Indize Orokorra (IGBM). 1985etik hilabete-amaierako balioak (Espainiako Bankua,
  be2225); 1979-1984ko urte-amaierako mailak gutxi gorabeherakoak dira (`hurbilekoa`): urteko aldaketak (IESE DI-755,
  JST Macrohistory) eta argitaratutako zenbait maila konbinatuta. Dibidenduak JST Macrohistory-ko etekinetik. Urrea:
  Munduko Bankuaren hileko batez besteko prezioa dolarretan, pezetara aldatuta (FRED). KPIa (INE). Gordailuaren interesa
  `hurbilekoa`: 1986tik CECAren pasibo-tasa + 1 puntu; 1980-1985ean urtebeteko interbankario-tasaren % 76.
- **1990-1999:** IBEX 35aren itxierak (Espainiako Bankua, Investing.com, Yahoo Finance) eta dibidenduekin
  errentagarritasuna 1992-1999 (IESE, DI-587 eta DI-890). Sektoreak: hiru enpresako saskiak, pisu berarekin,
  IESEk argitaratutako urteko errentagarritasunetik. Hileko KPIa (INE) eta 1-2 urteko gordailuen interes-tasa
  (Espainiako Bankua). 1990-1991n eta 1992-09-17an, bankuak (Santander, BBV) eta industria (Repsol) haien AEBetako
  ADRetatik kalkulatuta, pezetatan (Yahoo Finance + BISen eguneko truke-tasa; metodoa IESErekin egiaztatua 1992-1999).
  Gutxi gorabeherako datuak (`hurbilekoa`): 1990-1991n saskietako gainerako kideak (elektrikoak, eraikuntza eta
  Telefónica IBEXari jarraitzen diote), IBEXaren dibidenduak eta gordailu-tasa 1990-1991n, eta urte barruko zenbait maila.
- **2010-2019:** Yahoo Finance-ren eguneko itxierak (IBEX 35 eta hamaika enpresa). Banco Popular (`hurbilekoa`):
  Investing.com-eko serie historikoa, kapital-handitzeekin eta contrasplitarekin doitua, dibidendurik gabe; 2017ko
  ekainetik 0. IBEXaren dibidenduak ETFtik 2013tik aurrera; 2010-2012an gutxi gorabehera urteko % 5eko etekina.
- **2020-2025:** Yahoo Finance-ren eguneko itxierak (IBEX 35 eta hamaika enpresa, doitutako prezioak), IBEXaren
  dibidenduak Amundi IBEX 35 ETFtik, KPIa (INE, 2025 oinarria) eta etxeen epe-gordailuen tasa urtebetera arte
  (Espainiako Bankua).
- **Albisteak** garai hartako gertaeretan oinarrituta idatzi dira; ohar bakoitzak iturria du. Txanda bakoitzean albiste
  bat informazio-zarata da, nahita asmatua. Zifren berrikuspena: [docs/berrien-berrikuspena.md](docs/berrien-berrikuspena.md).

Sinplifikazioak: ez dago zergarik; ezin da maileguan hartutako diruarekin inbertitu, ezta zure ez diren akzioak saldu ere; saskiak txanda bakoitzean
orekatzen dira; 1990ean Espainian ez zegoen indizea erosteko produktu errazik (lehen ETFa 2006koa da), baina
jokoan eros daiteke.

## Garapena

```bash
node tools/build.mjs                # datuak balidatu eta dist/index.html + dist/aurkezpena.html sortu
node --test tests/engine.test.mjs   # motorraren probak (erregresioa: tests/golden.json)
node tools/proba-nabigatzailea.mjs  # Chrome leihorik gabe: irisgarritasuna (docs/irisgarritasuna.md), teklatuz jokatutako partida, garai bakoitzeko partida osoa, esportazioa, panela, kronometroa eta aurkezpena (~1 min; --azkar: irisgarritasunik gabe; --xehe: arazo guztiak; CHROME=bidea aukeran)
node tools/datuak-1980.mjs          # 1980-1989ko errenkadak (tools/raw/urrea-1980.csv irakurtzen du)
node tools/datuak-adr-1990.mjs      # tools/raw/adr-1990.csv deskargatu (Santander, BBV, Repsol ADRak + BISen truke-tasa) eta IESErekin alderatu
node tools/datuak-1990.mjs          # series.csv eta macro.csv HUTSETIK: 1990-1999ko errenkadak (ondoren exekutatu 1980, 2010 eta 2020koak)
node tools/datuak-2010.mjs          # 2010-2019ko errenkadak (tools/raw/*.csv irakurtzen ditu)
node tools/datuak-2020.mjs          # 2020-2025eko errenkadak
node tools/datuak-ezagunak.mjs      # known.csv: txanda bakoitzean argitaratuta zegoen azken KPIa eta tasa (macro.csv aldatu ondoren)
```

| Bidea | Edukia |
| --- | --- |
| `src/engine.js` | Funtzio puruen motorra: erabakiak, txanda ixtea, balorazioa, deflatorea, erreferentziak, txostena, deskonposizioa, iragarpenak |
| `src/app.js` | Interfazea: hasiera, eszena, sarrera, txanda, ebazpena, txostena, hiztegia, laguntza, «Nola egin dugu», irakasleen gunea |
| `src/style.css` | BURTSA LAB sistema bisuala: aldagaiak, osagaiak, garaien itxura, mugikorra, inprimatzea |
| `src/fonts/` | Inter letra-tipoa (OFL), latindar azpimultzoa |
| `src/data/scenarios.json` | Aktiboak, garai historikoak, txandak, komisioak eta egunkariaren goiburua |
| `src/data/series.csv`, `macro.csv` | Prezioak eta dibidenduekin indizea; KPIa eta gordailuaren tasa (fidagarritasuna eta iturria) |
| `src/data/news.json` | Albisteak txandaka, irakaslearentzako oharrarekin eta «Zer gertatu zen» atalarekin |
| `src/data/eu.json`, `glossary.json`, `sources.json` | Interfazeko testuak, hiztegia eta iturriak |

Zenbatekoak unitate osoetan gordetzen dira: pezetak edo euro-zentimoak. 1999tik aurrera pezetak euroetan
erakusten dira (166,386).
