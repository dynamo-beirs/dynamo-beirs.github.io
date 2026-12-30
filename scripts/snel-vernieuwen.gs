/**
 * scripts/snel-vernieuwen.gs: zet een wijziging in de sheet snel op de site (Google Apps Script)
 *
 * GitHub vernieuwt de kopie van de sheets uit zichzelf maar om de paar uur. Dit script draait bij
 * Google, ziet dat er iets in de clubsheet veranderd is en start dan de taak "Snapshot" op GitHub.
 * Installeren: docs/snel-vernieuwen.md. Zonder dit script werkt de site ook, alleen trager.
 *
 * De sleutel van GitHub staat NOOIT in dit bestand (het is publiek), maar in de scripteigenschappen.
 */

const SPREADSHEET_ID = 'VUL_HIER_IN';   // het stuk tussen /d/ en /edit in de link van de clubsheet
const TAAK           = 'https://api.github.com/repos/dynamo-beirs/dynamo-beirs.github.io/actions/workflows/snapshot.yml/dispatches';
const SLEUTEL        = 'GITHUB_SLEUTEL';   // naam van de scripteigenschap

/**
 * Minuten na de laatste wijziging. Google zet een wijziging pas na enkele minuten in de gepubliceerde
 * versie, dus meteen kopiëren heeft geen zin. De tweede keer vangt op dat Google soms trager is.
 */
const RONDES = [6, 20];

const MINUUT = 60 * 1000;

/** Eén keer zelf uitvoeren. Probeert meteen of de sleutel werkt. */
function installeer() {
  startSnapshot();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));   // alleen die van dit project
  ScriptApp.newTrigger('bijWijziging').forSpreadsheet(SPREADSHEET_ID).onEdit().create();
  ScriptApp.newTrigger('kijkNa').timeBased().everyMinutes(5).create();
}

/** Bij elke wijziging in de sheet, door wie dan ook: alleen het tijdstip onthouden. */
function bijWijziging() {
  PropertiesService.getScriptProperties().setProperties({ WIJZIGING: String(Date.now()), RONDE: '0' });
}

/** Elke 5 minuten: is er iets gewijzigd en is het intussen even stil? */
function kijkNa() {
  const bewaard   = PropertiesService.getScriptProperties();
  const wijziging = bewaard.getProperty('WIJZIGING');
  const ronde     = Number(bewaard.getProperty('RONDE'));
  if (!wijziging || ronde >= RONDES.length) return;

  const nu = Date.now();
  if (nu - Number(wijziging) < RONDES[ronde] * MINUUT) return;
  if (nu < Number(bewaard.getProperty('NIET_VOOR'))) return;

  try {
    startSnapshot();
  } catch (fout) {
    bewaard.setProperty('NIET_VOOR', String(nu + 60 * MINUUT));   // niet elke 5 minuten opnieuw proberen
    throw fout;   // Google mailt mislukte uitvoeringen
  }

  // Intussen weer iets gewijzigd? Dan begint het voor die wijziging opnieuw.
  if (bewaard.getProperty('WIJZIGING') === wijziging) bewaard.setProperty('RONDE', String(ronde + 1));
}

function startSnapshot() {
  const sleutel = PropertiesService.getScriptProperties().getProperty(SLEUTEL);
  if (!sleutel) throw new Error(`De scripteigenschap ${SLEUTEL} ontbreekt.`);

  const code = UrlFetchApp.fetch(TAAK, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: `Bearer ${sleutel.trim()}`, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'master' }),
    muteHttpExceptions: true
  }).getResponseCode();

  if (code === 401) throw new Error('GitHub aanvaardt de sleutel niet: verlopen of fout gekopieerd. Maak een nieuwe, zie docs/snel-vernieuwen.md.');
  if (code === 403 || code === 404) throw new Error(`De sleutel heeft niet de juiste rechten (${code}). Zie docs/snel-vernieuwen.md.`);
  if (code < 200 || code > 299) throw new Error(`GitHub antwoordde met fout ${code}.`);
}
