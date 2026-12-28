/**
 * services/seasons.js — De seizoenen van de site
 *
 * Dit is de ENIGE plaats die je aanpast voor een nieuw seizoen. Zet het nieuwe seizoen bovenaan:
 * de bovenste regel is het huidige seizoen op de hele site, de andere staan in het archief.
 * Stappenplan: docs/nieuw-seizoen.md
 *
 *   season  het seizoen, voluit geschreven
 *   sheet   nummer (gid) van het tabblad SZN
 *   stats   nummer (gid) van het tabblad STAT; alleen nodig voor het huidige seizoen
 *
 * Het gid staat in de adresbalk als je het tabblad opent in Google Sheets: ...#gid=227845182
 */

export const SEASONS = [
    { season: '2026-2027', sheet: '227845182', stats: '1823179258' },
    { season: '2025-2026', sheet: '300017481' },
    { season: '2024-2025', sheet: '560088310' },
    { season: '2023-2024', sheet: '183840910' },
    { season: '2022-2023', sheet: '49161181' },
    { season: '2021-2022', sheet: '1020713465' },
];

/** '2026-2027' -> "'26-'27", as the sheets write it */
export const shortSeason = season => season.replace(/^\d\d(\d\d)-\d\d(\d\d)$/, "'$1-'$2");

/** Problems in the list above, in plain words (scripts/build.mjs stops when there are any). */
export function checkSeasons(seasons = SEASONS) {
    const problems = [];
    const seen     = new Set();

    seasons.forEach(({ season, sheet, stats }, i) => {
        const [start, end] = String(season).split('-').map(Number);
        if (!/^\d{4}-\d{4}$/.test(season) || end !== start + 1) problems.push(`"${season}" is geen geldig seizoen (voorbeeld: 2026-2027)`);
        if (i > 0 && !(season < seasons[i - 1].season)) problems.push(`${season} staat niet op de juiste plaats: het nieuwste seizoen hoort bovenaan`);
        if (i === 0 && !stats) problems.push(`${season}: "stats" ontbreekt voor het huidige seizoen`);

        [sheet, stats].filter((gid, j) => j === 0 || gid !== undefined).forEach(gid => {
            if (!/^\d+$/.test(gid)) problems.push(`${season}: "${gid}" is geen geldig gid (alleen cijfers)`);
            else if (seen.has(gid)) problems.push(`${season}: gid ${gid} staat er twee keer in`);
            seen.add(gid);
        });
    });
    return problems;
}
