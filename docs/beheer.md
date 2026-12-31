# De site beheren

Voor wie de site beheert of overneemt. Je hebt geen technische kennis nodig, behalve waar dat erbij staat.

> Deze pagina is publiek. Zet hier **geen** wachtwoorden, namen of telefoonnummers van beheerders.

## Hoe het werkt

1. Alle uitslagen en cijfers staan in **Google Sheets**. Daar doe je het gewone werk.
2. **GitHub** bewaart de site zelf, een kopie van de sheets en de agenda. De kopie wordt automatisch vernieuwd: 10 tot 20 minuten na een wijziging als het [script voor snel vernieuwen](snel-vernieuwen.md) geïnstalleerd is, anders om de paar uur.
3. Een bezoeker ziet eerst die kopie. Staat er in de sheets iets nieuwers, dan verschijnt de melding dat er nieuwe gegevens zijn.

Heeft het haast? Ga op GitHub naar **Actions > Snapshot > Run workflow**. Binnen enkele minuten staat alles op de site.

## Na elke wedstrijd

Je vult alleen het SZN-tabblad van dit seizoen in, in de kolom van de wedstrijd. Alle andere tabbladen nemen het vanzelf over.

- [ ] **GEBEURTENIS**: `Winst`, `Gelijk` of `Verlies`. Ging de wedstrijd niet door: `Afgelast` of `Uitgesteld`.
- [ ] **DOELPUNTEN VOOR** en **DOELPUNTEN TEGEN**.
- [ ] **DOELPUNTENMAKERS**, met een puntkomma ertussen: `Jan Test (x2); Piet Proef`. Een doelpunt van de tegenstander in eigen doel: `Eigen doelpunt`. Niet gescoord: `/`.
- [ ] De **vinkjes** van wie meespeelde. Wie scoorde, moet ook aangevinkt zijn.

Zolang de uitslag ontbreekt, toont de site "Uitslag volgt", hoogstens 14 dagen.

Wordt een wedstrijd verplaatst? Pas DATUM en TIJD (zoals `09:30`) aan op het SZN-tabblad. De agenda en gedeelde links volgen vanzelf.

## Andere taken

| Taak | Hoe |
|---|---|
| Matchbalsponsor | Op het SZN-tabblad: naam, LOGO URL en URL SPONSOR. Alle drie zijn nodig, anders toont de site hem niet. |
| Gouden schoen | Op het SZN-tabblad de drie namen invullen, geschreven zoals in de spelerslijst. `?` zolang er niet gestemd is. |
| Verjaardag van een nieuwe speler | Eén keer invullen (dd/mm) in de kolom VERJAARDAG. Het script verplaatst hem 's nachts naar de privélijst. |
| Nieuw seizoen | [Stappenplan](nieuw-seizoen.md) |

## Als er iets misgaat

| Wat je ziet | Wat je doet |
|---|---|
| Mail of issue **Controle van de sheets** | Er staat bij welke cel je nakijkt. Het issue sluit zichzelf als alles klopt. Klopt een punt toch? Sluit het issue zelf: het gaat pas weer open bij iets nieuws. |
| In dat issue: **Dit tabblad is niet meer bereikbaar** | Bestaat het tabblad nog? Publiceer het dan opnieuw via Bestand > Delen > Publiceren op internet > Gepubliceerde content en instellingen. Ondertussen toont de site de laatste kopie. |
| "... konden niet worden geladen" op de site | Kijk of de sheet nog gepubliceerd is en of er een titel hernoemd is (DATUM, TIJD, GEBEURTENIS ...). |
| Nieuwe uitslag komt niet op de site | Voer Snapshot uit, zoals hierboven. |
| Snapshot draait niet meer vanzelf | GitHub kan de planning stopzetten als er 60 dagen niets verandert, bijvoorbeeld in de zomer. Zet ze weer aan via Actions > Snapshot. |
| Het duurt weer uren voor een wijziging op de site staat | De sleutel van het [script voor snel vernieuwen](snel-vernieuwen.md) is waarschijnlijk verlopen. |
| Niemand meer jarig op de site | Open het privébestand met de verjaardagen: Extensies > Apps Script > Uitvoeringen. Daar staat of het script werkt. |
| De site is stuk na een wijziging | Open op GitHub de laatste pull request en kies **Revert**. Merge de pull request die dan klaarstaat. |

## De site overdragen

Zorg dat altijd **minstens twee mensen** overal bij kunnen. Bewaar de lijst van wie waar toegang heeft op een privéplek van de club.

| Wat | Waarvoor | Overdragen |
|---|---|---|
| Google Sheet | Alle gegevens van de site | De nieuwe beheerder bewerkrechten geven, daarna het eigendom overdragen. Niet kopiëren: een kopie heeft een ander adres. |
| Privébestand met verjaardagen | Volledige lijst en het verjaardagsscript | Alleen met de beheerder delen. Het script draait op naam van wie het installeerde: de nieuwe beheerder voert `installeer` opnieuw uit, daarna verwijdert de vorige zijn eigen trigger. |
| Script voor snel vernieuwen | Zet wijzigingen snel op de site | De nieuwe beheerder [installeert het opnieuw](snel-vernieuwen.md) met een nieuwe sleutel van het account `dynamo-beirs`. De vorige verwijdert zijn script en sleutel. |
| GitHub, `dynamo-beirs` | De site zelf | Toegang geven aan het account van de nieuwe beheerder. Zie hieronder. |
| Mailbox van de club | Staat als contactadres op de site | Wachtwoord, hersteladres en tweestapsverificatie overzetten |
| Google Analytics | Bezoekcijfers | De nieuwe beheerder toevoegen als beheerder |
| Google Search Console | Hoe de site in Google verschijnt | De nieuwe beheerder toevoegen als eigenaar. Het bestand `google7117a3b3c19a24de.html` moet blijven staan. |
| Facebook en Instagram | Links onderaan de site | Beheerders toevoegen |

**GitHub:** wijzig de naam `dynamo-beirs` niet. Het adres van de site hangt eraan vast.

Controleer na de overdracht samen:

- [ ] De nieuwe beheerder past iets kleins aan in de sheet en ziet het op de site.
- [ ] De nieuwe beheerder kan Snapshot uitvoeren.
- [ ] De nieuwe beheerder krijgt een mail als er een nieuw issue komt (op GitHub: **Watch**).
- [ ] Pas daarna gaat de toegang van de vorige beheerder weg.

Wijzigingen aan de code zelf vragen wel wat technische kennis. Daarvoor dient de [README](../README.md).
