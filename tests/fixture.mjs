/** Small made-up sheets with the same titles as the real ones. All names are invented. */

export const NOW = new Date(2026, 9, 20).getTime();

export const OPTIONS = { seasons: [{ season: '2026-2027' }], seasonKeys: ['season'], now: NOW };

/** Rows of a season sheet: three played matches (3-1, 0-2, 1-1 with an own goal) and one to come. */
export function seasonRows() {
    const row = (name, nat, pos, label, matches = [], rest = []) => ['', name, nat, pos, label, ...matches, ...Array(5 - matches.length).fill(''), ...rest];
    return [
        row('', '', '', ''),
        row('SPELERS (3)', 'NAT', 'POS', '', ['FC Alfa', 'FC Beta', 'VK Gamma', 'FC Alfa'], ['D', 'M', 'D/M', '🧱']),
        row('', '', '', 'DATUM', ['13 Sep 2026', '20 Sep 2026', '4 Oct 2026', '15 May 2027']),
        row('', '', '', 'TIJD', ['10:00', '10:00', '11:00', '19:30']),
        row('', '', '', 'STADION', ['Parkstadion', 'Bosveld', 'Parkstadion', 'Weidehof']),
        row('', '', '', 'H/A', ['Thuis', 'Uit', 'Thuis', 'Uit']),
        row('KEEPER (1)', '', '', ''),
        row('Jan Test', 'BEL', 'GK', '', ['TRUE', 'TRUE', 'TRUE', 'FALSE'], ['0', '3']),
        row('AANVALLERS (2)', '', '', ''),
        row('Piet Proef', 'BEL', 'AAN', '', ['TRUE', 'TRUE', 'TRUE', 'FALSE'], ['2', '3']),
        row('/', '', 'AAN', '', [], ['0', '0']),
        row('EXTERNEN (1)', '', '', ''),
        row('Gast Speler', '', '', '', ['TRUE', 'FALSE', 'FALSE', 'FALSE'], ['1', '1']),
        row('TOTAAL (3)', '', '', '', ['11', '11', '11', '0'], ['3', '7']),
        row('GEBEURTENIS', '', '', '', ['Winst', 'Verlies', 'Gelijk', ''], ['OG', '1', 'D+/M', '1.33']),
        row('DOELPUNTEN VOOR', '', '', '', ['3', '0', '1', ''], ['D+', '3', 'D-/M', '1.33']),
        row('DOELPUNTEN TEGEN', '', '', '', ['1', '2', '1', ''], ['D-', '4', 'M+', '1']),
        row('', '', '', '', [], ['D±', '0', 'M=', '1']),
        row('DOELPUNTENMAKERS', '', '', '', ['Piet Proef (x2);\nGast Speler', '/', 'Eigen doelpunt', ''], ['M', '3', 'M-', '1']),
        row('', '', '', '', [], ['🧱', '0']),
        row('', '', '', ''),
        row('', '', '', '', [], ['?']),
        row('', '', '', '', [], ['?']),
        row('', '', '', '', [], ['?']),
    ];
}

export const statRows = () => [
    ['', '', '', ''],
    ...[['M', '3'], ['M+', '1'], ['M=', '1'], ['M-', '1'], ['D+', '4'], ['D-', '4'], ['D±', '0'], ['PTN', '4'], ['%', '44'], ['D+/M', '1.33'],
        ['D-/M', '1.33'], ['🧱', '0'], ['🧱/M', '0'], ['W', '3 - 1'], ['VS', 'FC Alfa'], ['L', '0 - 2'], ['VS', 'FC Beta']].map(([a, b]) => ['', '', a, b]),
];

export const allTimeRows = () => [
    ...statRows().slice(0, 14),
    ['', 'Langste Winstreak', '', '1'], ['', 'Langste Ongeslagen reeks', '', '1'], ['', 'Goalscorers', '', '2'],
];

export const overviewRows = () => [
    ['', '', 'M', 'M+', 'M=', 'M-', 'D+', 'D-', 'D+/-', 'PTN', '%', 'D+/M', 'D-/M', 'CS'],
    ['', "'26-'27", '3', '1', '1', '-1', '4', '-4', '0', '4', '44', '1.33', '-1.33', '0'],
    ['', 'MAX', '3', '1', '1', '-1', '4', '-4', '0', '4', '44', '1.33', '-1.33', '0'],
    ['', 'SZN', ...Array(12).fill("'26-'27")],
];

/** Goals and matches in total, per season (closed with "D") and per season (closed with "W") */
export const allTimePlayerRows = () => [
    ['', 'SPELERS (3)', '', '', 'D', 'M', 'D/M', "'26 - '27", 'D', '', "'26 - '27", 'W'],
    ['', 'KEEPER (1)'],
    ['', 'JAN TEST', 'GK', '', '0', '3', '0.00', '0', '0', '', '3', '3'],
    ['', 'PIET PROEF', 'AAN', '', '2', '3', '0.67', '2', '2', '', '3', '3'],
    ['', 'EXTERNEN (1)'],
    ['', 'GAST SPELER', '', '', '1', '1', '1.00', '1', '1', '', '1', '1'],
    ['', 'TOTAAL (3)', '', '', '3', '7', '0.43', '3', '3', '', '7', '7'],
];

export const matchRows = () => [
    ['', 'Tegenstander', 'I', 'Column 6', 'Datum', 'Tijd', 'Stadion', 'Home/Away', 'D +', 'D -', 'Doelpuntenmakers'],
    ['', 'FC Alfa', '', 'W', '13-09-2026', '10:00', 'Parkstadion', 'Thuis', '3', '1', 'Piet Proef (x2);\nGast Speler'],
    ['', 'FC Beta', '', 'L', '20-09-2026', '10:00', 'Bosveld', 'Uit', '0', '2', '/'],
    ['', 'VK Gamma', '', 'D', '04-10-2026', '11:00', 'Parkstadion', 'Thuis', '1', '1', 'Eigen doelpunt'],
];

const toCsv = rows => rows.map(r => r.map(c => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n');

/** CSV texts of all sheets, after edit({ season, stat, allTime, players, overview, matches }) changed the rows. */
export function sheets(edit = () => {}) {
    const rows = { season: seasonRows(), stat: statRows(), allTime: allTimeRows(), players: allTimePlayerRows(), overview: overviewRows(), matches: matchRows() };
    edit(rows);
    return {
        season: toCsv(rows.season), teamSeasonStats: toCsv(rows.stat), teamAllTime: toCsv(rows.allTime),
        seasonRecords: toCsv(rows.overview), searchAll: toCsv(rows.matches),
        allTimePlayers: toCsv(rows.players),
    };
}
