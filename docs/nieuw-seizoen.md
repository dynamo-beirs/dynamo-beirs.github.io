# Een nieuw seizoen starten

De site heeft één lijst met seizoenen: `js/services/seasons.js`. Meer hoef je in de code niet aan te passen.

## 1. In Google Sheets

1. Kopieer het tabblad **SZN** van het vorige seizoen, geef het de nieuwe naam (bijvoorbeeld `SZN '27-'28`) en vul de nieuwe wedstrijden en spelers in.
2. Doe hetzelfde met het tabblad **STAT**.
3. Voeg in **VGL** een rij toe voor het nieuwe seizoen, boven de rij MAX. De grafieken in het archief nemen die rij vanzelf mee.
4. Kijk na of de nieuwe tabbladen gepubliceerd zijn: Bestand > Delen > Publiceren op internet > Gepubliceerde content en instellingen. Klik daar **niet** op "Publiceren stoppen", want dan werkt de hele site niet meer.

Hernoem de titels in de sheets niet (DATUM, TIJD, STADION, DOELPUNTEN VOOR ...): de site zoekt daarop. Rijen en kolommen toevoegen mag.

Schrijf een datum met het jaartal erbij, zoals `13 Sep 2027`. De site leidt het seizoen in de titels daaruit af.

De verjaardagen hoef je niet over te nemen: het verjaardagsscript vult de kolom VERJAARDAG op elk SZN-tabblad zelf in. De titel VERJAARDAG moet in rij 2 blijven staan en de namen in kolom B.

## 2. In de code

1. Open elk nieuw tabblad in Google Sheets en noteer het nummer achter `#gid=` in de adresbalk.
2. Open `js/services/seasons.js` op GitHub, klik op het potlood en zet het nieuwe seizoen **bovenaan** in de lijst:

   ```js
   { season: '2027-2028', sheet: 'GID_VAN_SZN', stats: 'GID_VAN_STAT' },
   ```

   De andere regels blijven staan. Het vorige seizoen staat daarna vanzelf in het archief.
3. Bewaar de wijziging in een nieuwe branch en maak een pull request. Merge hem op het moment dat de site naar het nieuwe seizoen mag overschakelen.

## 3. Na het mergen

1. Wacht tot **Build** klaar is op het tabblad Actions. Een rood kruisje? Open de melding: een fout in de lijst staat er in gewone taal bij.
2. Kies op het tabblad Actions **Snapshot > Run workflow**, zodat de snelle kopie van de nieuwe tabbladen meteen klaarstaat.
3. Bekijk de site: de volgende wedstrijd, de titels op de statistiekenpagina en de seizoenskeuze in het archief.
