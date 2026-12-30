/**
 * services/sheet-layout.js — Finds the data in the sheets by their labels
 *
 * Nothing here depends on fixed row or column numbers: rows and columns may be added or
 * moved in the sheets as long as the labels stay. Capitals and spaces in a label do not matter.
 * A label that is really needed but missing throws, so the page shows an error message
 * instead of silently leaving out matches.
 *
 * All functions expect the rows of a CSV as arrays of trimmed cells and return 0-based indexes.
 */

const norm = cell => (cell ?? '').replace(/\s+/g, '').toUpperCase();

function required(index, label) {
    if (index === -1) throw new Error(`Label "${label}" not found in the sheet`);
    return index;
}

/** Index of the first cell with this label in a row, from column `from` on (-1: none). */
function findCol(row, label, from = 0) {
    const wanted = norm(label);
    return (row ?? []).findIndex((cell, i) => i >= from && norm(cell) === wanted);
}

/** Index of the first row with this label in column `col`, from row `from` on (-1: none). */
function findRow(rows, col, label, from = 0) {
    const wanted = norm(label);
    return rows.findIndex((row, i) => i >= from && norm(row[col]) === wanted);
}

const findRowWith = (rows, ...labels) => rows.findIndex(row => labels.every(label => findCol(row, label) !== -1));

/* Season sheets ("SZN '26-'27") */

/**
 * Where everything is in a season sheet:
 *   matchCols   first and last column that can hold a match
 *   matchRows   rows of the match details; sponsor rows are -1 in seasons without sponsors
 *   playerRows  first and last row of the regular players (guest players come after them)
 *   playerCols  columns of the player table; the last three are -1 when the sheet lacks them
 *   stats       { played, wins, draws, losses, goalsAgainst } as [row, column] of the value
 *   goldenShoe  [row, column] of the winner (second and third are below it), or null
 */
export function locateSeasonSheet(rows) {
    const header   = required(findRowWith(rows, 'NAT', 'POS'), 'NAT / POS');
    const nat      = findCol(rows[header], 'NAT');
    const position = findCol(rows[header], 'POS');
    const name     = nat - 1;   // its own header is "SPELERS (33)"

    const goals = rows[header].findIndex((cell, i, row) => i > position && norm(cell) === 'D' && norm(row[i + 1]) === 'M');
    required(goals, 'D / M');

    const date     = required(findRowWith(rows, 'DATUM'), 'DATUM');
    const labelCol = findCol(rows[date], 'DATUM');
    const detail   = label => required(findRow(rows, labelCol, label), label);
    const total    = label => required(findRow(rows, name, label), label);
    const result   = total('GEBEURTENIS');

    const endOfPlayers = rows.findIndex((row, i) => i > header && /^(EXTERNEN|TOTAAL|GEBEURTENIS)/.test(norm(row[name])));

    const allTime = findCol(rows[header], 'ALL TIME');

    // Season totals: small table with the label left of the value, right of the matches
    const statCell = label => {
        for (let r = result; r < rows.length; r++) {
            const c = findCol(rows[r], label, goals);
            if (c !== -1) return [r, c + 1];
        }
        throw new Error(`Label "${label}" not found in the sheet`);
    };
    const played = statCell('M');

    return {
        matchCols: { first: labelCol + 1, last: goals - 1 },
        matchRows: {
            opponent: header, date,
            time: detail('TIJD'), stadium: detail('STADION'), homeAway: detail('H/A'),
            result,
            goalsFor:     total('DOELPUNTEN VOOR'),
            goalsAgainst: total('DOELPUNTEN TEGEN'),
            goalscorers:  total('DOELPUNTENMAKERS'),
            sponsorName:  findRow(rows, name, 'MATCHBAL SPONSOR'),
            sponsorLogo:  findRow(rows, name, 'LOGO URL'),
            sponsorUrl:   findRow(rows, name, 'URL SPONSOR'),
        },
        playerRows: { first: header + 1, last: endOfPlayers - 1 },
        playerCols: {
            name, nationality: nat, position, goals, matches: goals + 1,
            birthday:       findCol(rows[header], 'VERJAARDAG'),
            allTimeGoals:   allTime === -1 ? -1 : findCol(rows[header], 'D', allTime),
            allTimeMatches: allTime === -1 ? -1 : findCol(rows[header], 'M', allTime),
        },
        stats: {
            played, wins: statCell('M+'), draws: statCell('M='), losses: statCell('M-'),
            goalsAgainst: statCell('D-'),
        },
        goldenShoe: locateGoldenShoe(rows, goals, played[0]),
    };
}

/**
 * The golden shoe has no label: it is the first name below the season totals, in the same column.
 * The form strip in between (label "VORM", W/L letters in the row below it) is skipped.
 */
function locateGoldenShoe(rows, col, totalsRow) {
    let start = totalsRow;
    while (rows[start]?.[col]) start++;   // end of the block with totals

    const form = rows.findIndex((row, i) => i >= start && findCol(row, 'VORM') !== -1);
    if (form !== -1) start = form + 2;

    const row = rows.findIndex((r, i) => i >= start && r[col]);
    return row === -1 ? null : [row, col];
}

/* Team statistics ("STAT '26-'27", "ALL TIME STAT") */

/**
 * Reader for the block of totals: get('M+') gives the value next to that label. For the
 * best win and defeat, get('VS', 'W') gives the row labelled VS below the row labelled W.
 */
export function readTotals(rows) {
    const top = rows.findIndex(row => {
        const c = findCol(row, 'M');
        return c !== -1 && rows.some(r => norm(r[c]) === 'M+') && rows.some(r => norm(r[c]) === 'PTN');
    });
    const col = findCol(rows[required(top, 'M / PTN')], 'M');

    return (label, below = null) => {
        const from  = below === null ? top : required(findRow(rows, col, below, top), below);
        let   index = findRow(rows, col, label, from);
        if (index === -1) index = findRow(rows, col - 1, label, from);   // long labels stand one column to the left
        return rows[required(index, label)][col + 1];
    };
}

/* Tables with a header row */

/** { row, cols } of the header that has all these labels; cols maps each label to its column. */
export function locateHeader(rows, labels) {
    const row = required(findRowWith(rows, ...labels), labels.join(' / '));
    return { row, cols: Object.fromEntries(labels.map(label => [label, findCol(rows[row], label)])) };
}

/** All-time player table: "SPELERS (51)" | position (no label) | ... | D | M */
export function locateAllTimePlayers(rows) {
    const row  = required(rows.findIndex(r => r.some(cell => norm(cell).startsWith('SPELERS')) && findCol(r, 'D') !== -1), 'SPELERS');
    const name = rows[row].findIndex(cell => norm(cell).startsWith('SPELERS'));
    return { row, name, position: name + 1, goals: findCol(rows[row], 'D', name), matches: findCol(rows[row], 'M', name) };
}

/**
 * Columns per season in the all-time list, as a Map "'26-'27" -> column (newest first). The header has a block
 * of seasons for the goals, closed with "D", and one for the matches, closed with "W".
 */
export function locateSeasonBlock(headerRow, end) {
    const header   = headerRow.map(norm);
    const isSeason = cell => /^'\d\d-'\d\d$/.test(cell ?? '');
    const block    = new Map();
    const close    = header.findIndex((cell, i) => cell === end && isSeason(header[i - 1]));
    for (let i = close - 1; isSeason(header[i]); i--) block.set(header[i], i);
    return block;
}

/** Rows of the season overview ("VGL"): the seasons in order, the records and the season of each record. */
export function locateSeasonOverview(rows) {
    const { row, cols } = locateHeader(rows, ['M', 'M+', 'M=', 'M-', 'D+', 'D-', 'D+/-', 'D+/M', 'D-/M', 'CS']);
    const labelCol = cols['M'] - 1;
    return {
        cols,
        labelCol,
        seasons: rows.filter((r, i) => i > row && /'?\d{2}-'?\d{2}/.test(r[labelCol] ?? '')),
        records: rows[required(findRow(rows, labelCol, 'MAX', row), 'MAX')],
        recordSeasons: rows[required(findRow(rows, labelCol, 'SZN', row), 'SZN')],
    };
}
