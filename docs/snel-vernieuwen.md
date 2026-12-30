# Wijzigingen sneller op de site

GitHub kopieert de sheets uit zichzelf maar om de paar uur. Met dit script gebeurt dat na elke wijziging. Reken op **10 tot 20 minuten** nadat je klaar bent met invullen: Google heeft zelf enkele minuten nodig om een wijziging te publiceren.

Het is gratis en je installeert het één keer. Werkt het ooit niet meer, dan blijft de site gewoon werken op het oude tempo.

## 1. Een sleutel maken op GitHub

De sleutel mag maar één ding: automatische taken van deze site bedienen. De site zelf aanpassen kan hij niet.

1. Meld je op GitHub aan met het account `dynamo-beirs`.
2. Klik op je profielfoto en kies **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
3. Vul in:

   | Veld | Waarde |
   |---|---|
   | Token name | `Snel vernieuwen` |
   | Expiration | Een jaar (kies zelf een datum) |
   | Repository access | **Only select repositories**, en dan `dynamo-beirs.github.io` |
   | Permissions, onder Repository | **Actions: Read and write**. Metadata komt er vanzelf bij. Verder niets. |

4. Klik op **Generate token** en kopieer de sleutel. Je ziet hem maar één keer.

> De sleutel is als een wachtwoord. Plak hem alleen in stap 2. Zet hem niet in de sheet, niet op GitHub en niet in een mail of chat.

## 2. Het script installeren bij Google

Gebruik het Google-account dat de clubsheet mag bewerken.

1. Ga naar [script.google.com](https://script.google.com) en kies **Nieuw project**. Neem een nieuw project, niet dat van de verjaardagen.
2. Wis wat er staat en plak de inhoud van [scripts/snel-vernieuwen.gs](../scripts/snel-vernieuwen.gs).
3. Vervang `VUL_HIER_IN` door het stuk tussen `/d/` en `/edit` in de link waarmee je de clubsheet bewerkt. Bewaar.
4. Open **Projectinstellingen** (het tandwiel). Voeg onder **Scripteigenschappen** een eigenschap toe met de naam `GITHUB_SLEUTEL` en als waarde de sleutel. Bewaar.
5. Ga terug naar de **Editor**, kies bovenaan de functie `installeer` en klik op **Uitvoeren**.
6. Google vraagt toestemming en kan waarschuwen dat de app niet geverifieerd is. Dat is normaal voor een eigen script: kies **Geavanceerd** en ga verder.

## 3. Nakijken

- [ ] Op GitHub, tabblad **Actions**: er is net een nieuwe **Snapshot** gestart.
- [ ] Pas iets kleins aan in de sheet. Binnen het kwartier start er weer een Snapshot, en iets later nog één ter controle.

## Als het niet werkt

Google stuurt een mail als het script mislukt. Je kunt ook in het project onder **Uitvoeringen** kijken.

| Melding | Oplossing |
|---|---|
| GitHub aanvaardt de sleutel niet | Waarschijnlijk is hij verlopen. Maak een nieuwe (deel 1) en vervang de waarde van `GITHUB_SLEUTEL`. Voer `installeer` opnieuw uit. |
| De sleutel heeft niet de juiste rechten | Kijk na of de juiste site gekozen is en **Actions** op *Read and write* staat. |
| De scripteigenschap ontbreekt | De naam moet exact `GITHUB_SLEUTEL` zijn. |

Zet de vervaldatum van de sleutel in je agenda. Kreeg iemand anders de sleutel in handen? Verwijder hem op GitHub, op dezelfde pagina waar je hem maakte.
