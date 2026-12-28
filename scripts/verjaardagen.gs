/**
 * scripts/verjaardagen.gs: houdt de verjaardagen privé (Google Apps Script, draait bij Google)
 *
 * De seizoenssheet is publiek. Dit script hoort bij een APART, niet-gepubliceerd Google-bestand
 * dat de volledige lijst bewaart. Elke nacht zet het in de kolom VERJAARDAG van de seizoenssheet
 * alleen de spelers die vandaag jarig zijn; de rest van die kolom is leeg.
 *
 * Een nieuwe speler? Vul zijn verjaardag (dd/mm) gewoon in de seizoenssheet in. Het script
 * verplaatst hem 's nachts naar de privélijst. Een foute datum verbeter je in de privélijst.
 *
 * Installeren:
 *   1. Maak een nieuw, leeg Google-spreadsheet. Deel of publiceer het niet.
 *   2. Kies Extensies > Apps Script, plak dit bestand en vul SPREADSHEET_ID in: het stuk tussen
 *      /d/ en /edit in de link waarmee je de clubsheet bewerkt (niet de publicatielink).
 *   3. Kies bovenaan de functie "installeer", klik op Uitvoeren en geef toestemming.
 */

const SPREADSHEET_ID = 'VUL_HIER_IN';
const TIJDZONE       = 'Europe/Brussels';
const NAAM_KOLOM     = 2;               // kolom B
const DATUM          = /^\d{1,2}\/\d{1,2}$/;

function installeer() {
  werkBij();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('werkBij').timeBased().inTimezone(TIJDZONE).everyDays(1).atHour(0).create();
}

function werkBij() {
  const lijst   = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  const bekend  = new Map();
  lijst.getDataRange().getDisplayValues().forEach(([naam, datum]) => {
    if (naam && DATUM.test((datum || '').trim())) bekend.set(sleutel(naam), datum.trim());
  });
  const vandaag = Utilities.formatDate(new Date(), TIJDZONE, 'dd/MM');

  SpreadsheetApp.openById(SPREADSHEET_ID).getSheets().forEach(tab => {
    const rijen = tab.getDataRange().getDisplayValues();
    const kolom = (rijen[1] || []).findIndex(kop => kop.trim().toUpperCase() === 'VERJAARDAG');
    if (kolom === -1) return;

    rijen.forEach((rij, i) => {
      const naam  = rij[NAAM_KOLOM - 1].trim();
      const datum = rij[kolom].trim();
      if (!naam || (datum && !DATUM.test(datum))) return;

      // Eerst bewaren, dan pas wissen
      if (datum && !bekend.has(sleutel(naam))) {
        lijst.getRange(lijst.getLastRow() + 1, 1, 1, 2).setNumberFormat('@').setValues([[naam, datum]]);
        SpreadsheetApp.flush();
        bekend.set(sleutel(naam), datum);
      }

      const nieuw = zelfdeDag(bekend.get(sleutel(naam)), vandaag) ? vandaag : '';
      if (nieuw === datum) return;
      const cel = tab.getRange(i + 1, kolom + 1);
      if (nieuw) cel.setNumberFormat('@').setValue(nieuw);
      else cel.clearContent();
    });
  });
}

function sleutel(naam) {
  return naam.trim().toUpperCase();
}

function zelfdeDag(a, b) {
  return !!a && a.split('/').map(Number).join() === b.split('/').map(Number).join();
}
