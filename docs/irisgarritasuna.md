# Irisgarritasuna: zer egiaztatzen den automatikoki eta zer eskuz

## Automatikoki (`node tools/proba-nabigatzailea.mjs`)

Pantaila hauetan, ordenagailuan (1280 px) eta mugikorrean (375 px): hasiera, hasierako formularioa, eszena,
sarrera, txanda gidatua, ebazpena, txanda berezia (kronometroarekin), txostena, esportazioa, irakaslearen
panela, gida, saio baten orria, hiztegia, laguntza eta «Nola egin dugu».

- **Teklatua.** Tab teklarekin orri osoa zeharkatzen da: fokuak beti ikusgai egon behar du, ez du pantailatik
  kanpo edo goiburuaren azpian geratu behar, eta klik egin daitekeen guztia teklatuz iristen da.
  Gainera, partida oso bat jokatzen da teklatua bakarrik erabilita (geziak, zuriunea, Enter).
- **Izenak.** Botoi, esteka, kontrol eta testu-eremu guztiek izen irisgarria dute; irudiek `alt` dute.
- **Egitura.** `h1` bakarra pantaila bakoitzean, izenburu-mailarik ez da saltatzen, radio taldeak
  `fieldset` edo `radiogroup` barruan, ez dago id bikoizturik ez `aria-*` erreferentzia hautsirik.
- **Kontrastea.** Testu ikusgai guztiak gutxienez 4,5:1 (testu handiak 3:1), atzealde lauen gainean.
  Irudi edo gradienteen gaineko testuak ez dira automatikoki neurtzen.
- **Helburuaren tamaina.** Botoiak eta kontrolak gutxienez 24 × 24 px.

Ikuskapen-arauak: `tools/irisgarritasuna.js`.

## Eskuz: VoiceOver (10 minutu)

Automatikoki ezin da egiaztatu nola *entzuten* den. Egin proba hau Safari-n, macOS-en.

**Prestatu.** Aktibatu VoiceOver (⌘ F5). Ireki aplikazioa eta hasi 2020-2025 partida bat, eszenarekin eta
txanda gidatuarekin. Nabigatzeko: VO = Ktrl + Aukera; VO + U errotorea (izenburuak, estekak, kontrolak).

| # | Non | Zer egin | Zer entzun behar da |
|---|-----|----------|----------------------|
| 1 | Hasiera | VO + U → Izenburuak | Izenburu-zerrenda ordenatua, «Zer egingo zenuke zure diruarekin?» lehena (h1). |
| 2 | Hasiera | Tab lehen aldiz | «Joan eduki nagusira» esteka ikusgai eta irakurrita. |
| 3 | Hasierako formularioa | Tab ezizenera, gero mailara | Eremuaren izena eta laguntza; «Maila» taldea eta aukera bakoitzaren deskribapena. |
| 4 | Eszena | Erantzun bat aukeratu | Erantzuna zuzena den ala ez, automatikoki irakurrita (eskatu gabe). |
| 5 | Txanda | Pantaila irekitzean | Fokua egunkariaren goiburuan; txanda zenbakia eta data. |
| 6 | Txanda | Aktibo baten «Erosi» aukeratu eta ehunekoa aldatu | Ehunekoa eta zenbatekoa irakurrita; «Berretsi aurretik» laburpena eguneratzen dela iragarrita. |
| 7 | Txanda | Erosketak % 100 baino gehiago eta «Erabakiak berretsi» | Errore-mezua berehala irakurrita. |
| 8 | Txanda | Albisteetako hiztegi-hitz bat aktibatu; gero goiburuko «Hiztegia» botoia | Hitzaren azalpena irakurrita; panela izenburuarekin irekitzen da; Esc-ek biak ixten ditu eta fokua lehengo lekura itzultzen da. |
| 9 | Ebazpena | Pantaila irekitzean | Izenburua; gero «Nola aldatu da zure dirua?» atala izenburuen artean. |
| 10 | Ebazpena | Grafikoa | Grafikoaren deskribapena edo «Ikusi datuak taula gisa»; taulan errenkada eta zutabe izenburuak. |
| 11 | Txanda berezia | Kronometroa martxan | Kronometroak ez du segundoro hitz egiten (ez du eteten); araua testu gisa irakurgarri. |
| 12 | Txostena | VO + U → Izenburuak | Atal guztiak zerrendan; «Aztertu berriro zure bi erabaki» atalaren kontrolak izenarekin. |
| 13 | Irakaslearen panela | Taula | Zutabe-izenburuak irakurrita gelaxka bakoitzarekin. |

Aurkitutako arazo bakoitzeko, idatzi: pantaila, zer egin duzun, zer entzun duzun eta zer espero zenuen.

## Eskuz: beste egiaztapen batzuk

- **Zooma % 200.** Nabigatzailean ⌘ + lau aldiz: testurik ez da moztu, eta ez da horizontalki korritu behar (salbu taula handietan).
- **Mugimendu murriztua.** macOS-en «Murriztu mugimendua» aktibatuta, animaziorik ez.
- **Kolore-itsutasuna.** Irabaziak eta galerak ez dira kolorez bakarrik bereizten: zeinua (+/−) eta gezia (▲/▼) beti agertzen dira.
