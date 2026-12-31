# Een nieuw seizoen starten

Hieronder gaat het van seizoen 2026-2027 naar 2027-2028. Pas de jaartallen aan voor latere seizoenen.

Het meeste werk zit in Google Sheets. In de code verandert één regel. Bezoekers merken pas iets als je die regel merget (deel 3), dus je kunt de sheets rustig voorbereiden.

**Wanneer?** Na de laatste wedstrijd van het oude seizoen, als alle uitslagen ingevuld zijn. Wedstrijden zonder uitslag blijven anders als fout gemeld worden. Ging een wedstrijd niet door, zet dan `Afgelast` bij GEBEURTENIS.

## 1. De twee nieuwe tabbladen

### SZN

Maak een kopie van het tabblad `SZN '26-'27` en noem ze `SZN '27-'28`. Maak de kopie daarna leeg. Wat je vergeet, verschijnt op de site als een echt resultaat van het nieuwe seizoen.

- [ ] Rijen **GEBEURTENIS**, **DOELPUNTEN VOOR**, **DOELPUNTEN TEGEN** en **DOELPUNTENMAKERS**: leegmaken.
- [ ] Alle **vinkjes** van de aanwezigheden: uitzetten, niet verwijderen.
- [ ] **EXTERNEN**: de namen vervangen door `/`.
- [ ] **MATCHBAL SPONSOR**: overal `Beschikbaar`. **LOGO URL** en **URL SPONSOR**: leegmaken.
- [ ] **Gouden schoen**: de drie namen vervangen door `?`.
- [ ] Laat de totalen staan: die rekenen zichzelf uit. Ze horen nu op 0 te staan. `#DIV/0!` is normaal zolang er niet gespeeld is.

Vul daarna de nieuwe gegevens in.

- [ ] **Wedstrijden**: tegenstander, DATUM, TIJD, STADION en H/A (`Thuis` of `Uit`). Ontbreekt een van de vijf, dan staat de wedstrijd niet op de site.
- [ ] Schrijf een datum met het jaartal erbij, zoals `13 Sep 2027`. De site leidt het seizoen daaruit af.
- [ ] Schrijf ploegen en stadions net als vorige jaren.
- [ ] **Spelers**: vertrokken spelers weg, nieuwe erbij, elk met een positie (GK, VER, MID of AAN) en nationaliteit (`BEL` of `NLD`; de site kent geen andere vlaggen).
- [ ] Verjaardagen hoef je niet over te nemen: het verjaardagsscript doet dat. Alleen voor een nieuwe speler vul je hem één keer in (dd/mm). Het script bewaart hem en wist hem die nacht.

Is de kalender nog niet bekend? Dan mogen de wedstrijden leeg blijven. De site toont dan "Geen wedstrijden gepland".

### STAT

Maak een kopie van `STAT '26-'27`, noem ze `STAT '27-'28` en laat ze rekenen met het nieuwe SZN-tabblad. Kijk na dat alles op 0 staat.

## 2. De gezamenlijke tabbladen

Tijdens het seizoen vullen deze tabbladen zichzelf aan vanuit de SZN-tabbladen. Bij een nieuw seizoen moet je ze één keer naar het nieuwe tabblad `SZN '27-'28` laten verwijzen.

| Tabblad | Wat je doet | Wat er misgaat als je het vergeet |
|---|---|---|
| **VGL** | Een rij `'27-'28` toevoegen, boven de rij MAX | Het seizoen ontbreekt in de grafieken van het archief |
| **WEDSTRIJDEN** | De formules onderaan doortrekken voor de nieuwe wedstrijden, met een verwijzing naar `SZN '27-'28` | Ze staan niet op de zoekpagina. Een jaar later, als het seizoen in het archief zit, werken hun gedeelde links ook niet meer |
| **ALL TIME** | Kolommen voor `'27 - '28` toevoegen in elk blok, ze meetellen in de totalen en nieuwe spelers toevoegen | De totalen van de spelers blijven stilstaan |
| **ALL TIME STAT** | Nakijken dat het nieuwe seizoen meetelt | De all-timecijfers van de ploeg blijven stilstaan |
| **HOME** | De verwijzingen naar het nieuwe seizoen aanpassen | Niets op de site: dit tabblad is alleen voor jezelf |

Test het meteen: zet in `SZN '27-'28` even één verzonnen uitslag met een doelpuntenmaker en een vinkje. Verandert het totaal in STAT, VGL, ALL TIME en ALL TIME STAT mee, en staat de uitslag op WEDSTRIJDEN? Haal de proef daarna meteen weer weg: zolang ze erin staat, kan ze meetellen in de all-timecijfers op de site.

Titels in de sheets niet hernoemen (DATUM, TIJD, STADION, DOELPUNTEN VOOR ...): de site zoekt daarop. Rijen en kolommen toevoegen mag.

**Publiceren:** kijk na of de nieuwe tabbladen gepubliceerd zijn via Bestand > Delen > Publiceren op internet > Gepubliceerde content en instellingen. Klik daar **niet** op "Publiceren stoppen", want dan werkt de hele site niet meer.

## 3. In de code

1. Open elk nieuw tabblad in Google Sheets en noteer het nummer achter `#gid=` in de adresbalk.
2. Open `js/services/seasons.js` op GitHub, klik op het potlood en zet het nieuwe seizoen **bovenaan** in de lijst:

   ```js
   { season: '2027-2028', sheet: 'GID_VAN_SZN', stats: 'GID_VAN_STAT' },
   ```

   De andere regels blijven staan. Het vorige seizoen staat daarna vanzelf in het archief.
3. Bewaar de wijziging in een nieuwe branch en maak een pull request. Merge hem op het moment dat de site naar het nieuwe seizoen mag overschakelen.

   De controle **Tests** kan rood kleuren in de stap **Check that the generated files are up to date** (`out of date: index.html ...`). Is dat de enige fout, dan mag je mergen: **Build** werkt ze daarna zelf bij.

## 4. Na het mergen

1. Wacht tot **Build** klaar is op het tabblad Actions. Een rood kruisje? Open de melding: een fout in de lijst staat er in gewone taal bij.
2. Kies op het tabblad Actions **Snapshot > Run workflow**, zodat de snelle kopie van de nieuwe tabbladen meteen klaarstaat.
3. Bekijk de site:
   - [ ] Home: de juiste volgende wedstrijd, en 0 bij de statistieken.
   - [ ] Wedstrijden: alle nieuwe wedstrijden, nog geen recente resultaten.
   - [ ] Spelers: de nieuwe ploeg.
   - [ ] Statistieken: `'27-'28` in de titels.
   - [ ] Archief: 2026-2027 is te kiezen en klopt.
4. Kijk op het tabblad Issues of **Controle van de sheets** iets meldt.

Gaat er iets mis? Haal de nieuwe regel weer weg uit `seasons.js`. De site toont dan opnieuw het vorige seizoen; in de sheets hoef je niets terug te draaien.

## Wat er vanzelf verandert

- De **agenda** krijgt er de wedstrijden van het nieuwe seizoen bij. De vorige, vanaf 2026-2027, blijven erin staan met hun uitslag. Wie geabonneerd is, hoeft niets te doen.
- **Gedeelde links** naar oude wedstrijden en spelers blijven werken. Van een speler die er niet meer bij is, toont de site de all-timecijfers, de cijfers per seizoen en de wedstrijden waarin die scoorde.
- De **vorm** (laatste 5 wedstrijden) toont nog resultaten van het vorige seizoen, tot er vijf nieuwe zijn.
