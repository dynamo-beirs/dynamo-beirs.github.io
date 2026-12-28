/**
 * archive.js — Archive page
 *
 * Handles the archive page with season selection, historical data loading,
 * comparison graphs, player tables, match results, and golden shoe display.
 */

/* Imports */

import { makeButton, matchLabel } from '../core/a11y.js';
import { animateOnScroll } from '../core/animations.js';
import { LineGraph } from '../components/line-graph.js';
import { fetchSeasonOverview, parseCsvRows, seasonSheetUrl } from '../services/data-service.js';
import { SEASONS, shortSeason } from '../services/seasons.js';
import { locateSeasonSheet } from '../services/sheet-layout.js';
import { fetchCsvCached } from '../services/fetch-csv.js';
import { FootballLoader } from '../components/loader.js';
import { POSITION_CODE_MAP, escapeHtml, formatDisplayDate, parseGoalscorers, parseDate, resultToClass, resultToIcon, calcWinMargin, calcLossMargin, getOpponent, formatName, getDynamoGoals, getOpponentGoals, goalsConcededByTeam } from '../core/helpers.js';
import { PLAYER_TABLE_HEADER_HTML, sliceForTable, resetTableState, buildPlayerRow, appendTableToggle, bindSortableHeaders, setTableRole } from '../components/player-table.js';
import { initDropdown, bindDropdownClose } from '../components/dropdown.js';
import { animateMatchCards } from '../components/match-card.js';

/* Animation Elements Registry */

const animationElements = [
    { selector: '.page-hero h1',                          containerSelector: 'section' },
    { selector: '.section-title',                         containerSelector: 'section' },
    { selector: '.section-subtitle',                      containerSelector: 'section' },
    { selector: '.picker-section .season-picker',         containerSelector: 'section' },
    { selector: '.podium-step',                           containerSelector: '.podium-container' }
];

/* Module State */

const _parsedSeasonCache = new Map();
let archivePlayers = [];
let archiveMatches = [];
let statCardsBound = false;

/* Tooltip Template */

const getTooltipHTML = (d) => `
    <div class="archive-graph-tooltip">
        <h4 class="archive-graph-tooltip-title">${d.matches}</h4>
        <div class="archive-graph-tooltip-row">
            <span class="result-icon win"><i class="icon-check-solid"></i></span>
            <span class="archive-graph-tooltip-value">${d.winst}</span>
        </div>
        <div class="archive-graph-tooltip-row">
            <span class="result-icon draw"><i class="icon-minus-solid"></i></span>
            <span class="archive-graph-tooltip-value">${d.gelijk}</span>
        </div>
        <div class="archive-graph-tooltip-row">
            <span class="result-icon loss"><i class="icon-xmark-solid"></i></span>
            <span class="archive-graph-tooltip-value">${d.verlies}</span>
        </div>
    </div>
`;

/* Page Initialization */

document.addEventListener('DOMContentLoaded', () => {
    renderSeasonOptions();
    initDropdown(
        document.getElementById('season-select'),
        (value) => loadSeason(value)
    );
    initDropdown(
        document.getElementById('archive-player-sort'),
        (value) => { resetTableState('archive-players'); renderArchivePlayers(value); }
    );
    initDropdown(
        document.getElementById('archive-match-sort'),
        (value) => renderSortedMatches(value)
    );

    bindDropdownClose();

    initSortHeaders();
    animateOnScroll(animationElements);

    const initialSeason = document.querySelector('#season-select .selected').dataset.value;
    loadSeason(initialSeason);
});

/* Season Picker */

function renderSeasonOptions() {
    document.querySelector('#season-select .options')?.append(...SEASONS.map(({ season }) => {
        const li = document.createElement('li');
        li.dataset.value = season;
        li.textContent   = season;
        return li;
    }));
}

/* Season Loading */

async function loadSeason(seasonString) {
    const loadingId      = 'archive-loading';
    const errorId        = 'archive-error';
    const loadingEl      = document.getElementById(loadingId);
    const contentEl      = document.getElementById('archive-content');
    const errorEl        = document.getElementById(errorId);
    const titleEl        = document.getElementById('archive-season-title');
    const comparisonView = document.getElementById('archive-comparison-view');
    const seasonView     = document.getElementById('archive-season-view');

    titleEl.textContent = seasonString === 'Vergelijking'
        ? 'Seizoenen vergelijken'
        : `Seizoensoverzicht ${shortSeason(seasonString)}`;
    titleEl.classList.remove('animate-in');

    contentEl.style.display = 'none';
    errorEl.classList.add('hidden');

    if (loadingEl) {
        loadingEl.classList.remove('hidden');
        FootballLoader.show(loadingId, 'Gegevens worden geladen ...');
    }

    try {
        if (seasonString === 'Vergelijking') {
            seasonView.classList.add('hidden');
            comparisonView.classList.remove('hidden');

            const allData = await fetchSeasonOverview();
            loadingEl?.classList.add('hidden');
            contentEl.style.display = 'block';

            const graphConfigs = [
                {
                    id: '#matches-graph', title: 'Aantal gespeelde wedstrijden',
                    color: '#7B96B7', dotColor: '#3D5A80', hideLine: true,
                    legend: [
                        { label: 'Winst', color: '#648F5F' },
                        { label: 'Gelijk', color: '#E8B04B' },
                        { label: 'Verlies', color: '#E07A5F' }
                    ],
                    mapFn: d => ({
                        label: d.seasonLabel, value: d.matches, tooltipHTML: getTooltipHTML(d),
                        stacked: [
                            { value: d.winst,   color: '#648F5F' },
                            { value: d.gelijk,  color: '#E8B04B' },
                            { value: d.verlies, color: '#E07A5F' }
                        ]
                    })
                },
                { id: '#total-voor-graph',  title: 'Aantal gescoorde doelpunten',                        color: '#84B281', dotColor: '#648F5F', mapFn: d => ({ label: d.seasonLabel, value: d.totalVoor  }) },
                { id: '#total-tegen-graph', title: 'Aantal tegendoelpunten',                              color: '#E07A5F', dotColor: '#B90A0A', mapFn: d => ({ label: d.seasonLabel, value: d.totalTegen }) },
                { id: '#avg-voor-graph',    title: 'Gemiddeld aantal gescoorde doelpunten per wedstrijd', color: '#84B281', dotColor: '#648F5F', mapFn: d => ({ label: d.seasonLabel, value: d.avgVoor    }) },
                { id: '#avg-tegen-graph',   title: 'Gemiddeld aantal tegendoelpunten per wedstrijd',     color: '#E07A5F', dotColor: '#B90A0A', mapFn: d => ({ label: d.seasonLabel, value: d.avgTegen   }) }
            ];

            graphConfigs.forEach(({ id, title, color, dotColor, hideLine, legend, mapFn }) => {
                const el = document.querySelector(id);
                if (el) {
                    el.innerHTML = '';
                    new LineGraph(id, {
                        title, color, dotColor,
                        hideLineAndDots: hideLine || false,
                        legend: legend || null,
                        data: allData.map(mapFn)
                    });
                }
            });
        } else {
            comparisonView.classList.add('hidden');
            seasonView.classList.remove('hidden');
            loadingEl?.classList.add('hidden');
            contentEl.style.display = 'block';
            await loadSeasonData(seasonString);
        }

        setTimeout(() => titleEl.classList.add('animate-in'), 100);
    } catch (err) {
        console.error('Error loading data:', err);
        if (loadingEl) loadingEl.classList.add('hidden');
        FootballLoader.showError(errorId, 'Gegevens konden niet worden geladen.', { retry: () => loadSeason(seasonString) });
    }
}

async function loadSeasonData(seasonString) {
    const innerLoadId  = 'archive-season-loader';
    const innerErrorId = 'archive-season-error';
    const innerLoader  = document.getElementById(innerLoadId);
    const innerContent = document.getElementById('archive-season-content');

    if (innerLoader) {
        innerLoader.classList.remove('hidden');
        FootballLoader.show(innerLoadId, 'Seizoensgegevens worden geladen ...');
    }

    document.getElementById(innerErrorId)?.classList.add('hidden');
    innerContent?.classList.add('hidden');

    // Reset dropdown labels to defaults
    const sortSel = document.querySelector('#archive-player-sort .selected');
    if (sortSel) { sortSel.innerHTML = 'Totaal doelpunten'; sortSel.dataset.value = 'goals'; }

    const matchSortSel = document.querySelector('#archive-match-sort .selected');
    if (matchSortSel) {
        matchSortSel.innerHTML    = 'Datum (oud <i class="icon-arrow-right-long-solid"></i> nieuw)';
        matchSortSel.dataset.value = 'date-asc';
    }

    try {
        if (_parsedSeasonCache.has(seasonString)) {
            const cached = _parsedSeasonCache.get(seasonString);

            renderGoldenShoe(cached.shoeData);
            renderSeasonStats(cached.stats);
            archivePlayers = cached.players;
            resetTableState('archive-players');
            renderArchivePlayers('goals');
            archiveMatches = cached.matches;
            renderSortedMatches('date-asc');
            setupStatCardInteractions();

            if (innerLoader)  innerLoader.classList.add('hidden');
            if (innerContent) innerContent.classList.remove('hidden');

            animateMatchCards('.match-card', '#archive-matches-grid');
            animateOnScroll([
                { selector: '.stat-card',                         containerSelector: 'section' },
                { selector: '.archive-player-row',                containerSelector: 'section' },
                { selector: '.archive-subsection .section-title', containerSelector: 'section' }
            ]);
            return;
        }

        const csvText = await fetchCsvCached(seasonSheetUrl(seasonString));
        const rows    = parseCsvRows(csvText);
        const layout  = locateSeasonSheet(rows);

        const players  = parseSeasonPlayers(rows, layout);
        const matches  = parseSeasonMatches(rows, layout, shortSeason(seasonString));
        const stats    = parseSeasonStats(rows, layout, matches);
        const shoeData = parseGoldenShoe(rows, layout);

        _parsedSeasonCache.set(seasonString, { stats, players, matches, shoeData });

        renderGoldenShoe(shoeData);
        renderSeasonStats(stats);
        archivePlayers = players;
        resetTableState('archive-players');
        renderArchivePlayers('goals');
        archiveMatches = matches;
        renderSortedMatches('date-asc');
        setupStatCardInteractions();

        if (innerLoader)  innerLoader.classList.add('hidden');
        if (innerContent) innerContent.classList.remove('hidden');

        animateMatchCards('.match-card', '#archive-matches-grid');
        animateOnScroll([
            { selector: '.stat-card',                         containerSelector: 'section' },
            { selector: '.archive-player-row',                containerSelector: 'section' },
            { selector: '.archive-subsection .section-title', containerSelector: 'section' }
        ]);
    } catch (err) {
        console.error('Error loading season data:', err);
        if (innerLoader) innerLoader.classList.add('hidden');
        FootballLoader.showError(innerErrorId, 'Seizoensgegevens konden niet worden geladen.', { retry: () => loadSeason(seasonString) });
    }
}

/* Cell Helpers */

function cellText(rows, rowIdx, colIdx) {
    return rows[rowIdx]?.[colIdx]?.toString().trim().replace(/^[="]+|["+$]/g, '') || '';
}

function cellInt(rows, [rowIdx, colIdx]) {
    return Math.abs(parseInt(cellText(rows, rowIdx, colIdx), 10)) || 0;
}

/* Parsing */

function parseSeasonStats(rows, { stats }, matches) {
    return {
        matches:      cellInt(rows, stats.played),
        wins:         cellInt(rows, stats.wins),
        draws:        cellInt(rows, stats.draws),
        losses:       cellInt(rows, stats.losses),
        // Summed from the scores: the total in the sheet leaves out own goals by opponents
        goalsFor:     matches.reduce((sum, m) => sum + getDynamoGoals(m), 0),
        goalsAgainst: cellInt(rows, stats.goalsAgainst),
    };
}

function parseSeasonPlayers(rows, layout) {
    const { first, last } = layout.playerRows;
    const pc        = layout.playerCols;
    const titleRows = ['keeper', 'verdedigers', 'middenvelders', 'aanvallers'];
    const players   = [];

    for (let r = first; r <= last; r++) {
        const name    = cellText(rows, r, pc.name);
        const posCode = cellText(rows, r, pc.position);
        const goals   = parseInt(cellText(rows, r, pc.goals),   10);
        const matches = parseInt(cellText(rows, r, pc.matches), 10);

        if (!name || titleRows.includes(name.toLowerCase())) continue;
        const position = POSITION_CODE_MAP[posCode];
        if (!position || isNaN(goals) || isNaN(matches)) continue;

        players.push({ name, position, goals, matches });
    }
    return players.sort((a, b) => b.goals - a.goals);
}

function parseSeasonMatches(rows, layout, seasonLabel) {
    const mc      = layout.matchCols;
    const mr      = layout.matchRows;
    const matches = [];

    for (let c = mc.first; c <= mc.last; c++) {
        const opponent = cellText(rows, mr.opponent,     c);
        const dateRaw  = cellText(rows, mr.date,         c);
        const time     = cellText(rows, mr.time,         c);
        const stadium  = cellText(rows, mr.stadium,      c);
        const homeAway = cellText(rows, mr.homeAway,     c).toLowerCase();
        const gfRaw    = cellText(rows, mr.goalsFor,     c);
        const gaRaw    = cellText(rows, mr.goalsAgainst, c);
        const gsRaw    = cellText(rows, mr.goalscorers,  c);

        if (!opponent || !dateRaw) continue;

        const isHome      = homeAway === 'thuis';
        const displayDate = formatDisplayDate(dateRaw);
        const title       = isHome ? `Dynamo Beirs vs ${opponent}` : `${opponent} vs Dynamo Beirs`;

        const gf = parseInt(gfRaw, 10);
        const ga = parseInt(gaRaw, 10);
        if (isNaN(gf) || isNaN(ga)) continue;

        const score  = isHome ? `${gf}-${ga}` : `${ga}-${gf}`;
        const result = gf > ga ? 'winst' : gf < ga ? 'verlies' : 'gelijk';

        matches.push({
            title, displayDate, dateRaw, score, result, stadium, time,
            goalscorers: parseGoalscorers(gsRaw),
            season: seasonLabel,
            isHome
        });
    }

    return matches.sort((a, b) => parseDate(a.dateRaw) - parseDate(b.dateRaw));
}

function parseGoldenShoe(rows, { goldenShoe }) {
    if (!goldenShoe) return null;
    const [row, col] = goldenShoe;
    const gold = cellText(rows, row, col);

    if (!gold || gold === '0') return null;

    return {
        gold,
        silver: cellText(rows, row + 1, col) || '-',
        bronze: cellText(rows, row + 2, col) || '-'
    };
}

/* Rendering */

function renderGoldenShoe(shoeData) {
    const section = document.getElementById('archive-golden-shoe-section');
    if (!section) return;

    if (!shoeData) { section.classList.add('hidden'); return; }

    section.classList.remove('hidden');
    document.getElementById('shoe-gold-name').textContent   = shoeData.gold;
    document.getElementById('shoe-silver-name').textContent = shoeData.silver;
    document.getElementById('shoe-bronze-name').textContent = shoeData.bronze;
}

function renderSeasonStats(stats) {
    const map = {
        'arch-stat-matches':       stats.matches,
        'arch-stat-wins':          stats.wins,
        'arch-stat-draws':         stats.draws,
        'arch-stat-losses':        stats.losses,
        'arch-stat-goals-for':     stats.goalsFor,
        'arch-stat-goals-against': stats.goalsAgainst,
    };
    Object.entries(map).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    });
}

function renderArchivePlayers(sortBy = 'goals') {
    const tableContainer = document.querySelector('.player-stats-table');
    if (!tableContainer) return;

    const sorted = [...archivePlayers].sort((a, b) => {
        const aR = a.matches === 0 ? 0 : a.goals / a.matches;
        const bR = b.matches === 0 ? 0 : b.goals / b.matches;
        if (sortBy === 'goals')   return b.goals - a.goals || bR - aR || b.matches - a.matches;
        if (sortBy === 'matches') return b.matches - a.matches || b.goals - a.goals;
        return bR - aR || b.goals - a.goals;
    });

    setTableRole(tableContainer);
    tableContainer.innerHTML = `${PLAYER_TABLE_HEADER_HTML}<div id="archive-player-list" role="rowgroup"></div>`;
    const list = document.getElementById('archive-player-list');

    if (sorted.length === 0) {
        list.innerHTML = '<div class="empty-state-message">Geen data beschikbaar.</div>';
        return;
    }

    const visiblePlayers = sliceForTable(sorted, 'archive-players', 10);

    visiblePlayers.forEach((player, index) => {
        const row = buildPlayerRow(player, index, 'player-row archive-player-row', 'player');
        list.appendChild(row);
    });

    appendTableToggle(tableContainer, 'archive-players', sorted.length, 10, () => renderArchivePlayers(sortBy));
    initSortHeaders();
}

function renderSeasonMatches(matches) {
    const grid = document.getElementById('archive-matches-grid');
    if (!grid) return;
    grid.innerHTML = '';

    if (matches.length === 0) {
        grid.innerHTML = '<div class="empty-state-message">Geen wedstrijden beschikbaar voor dit seizoen.</div>';
        return;
    }

    matches.forEach(match => {
        const cls  = resultToClass(match.result);
        const icon = resultToIcon(cls);

        const parts    = match.title.split(' vs ');
        const homeTeam = parts[0] || match.title;
        const awayTeam = parts[1] || '';

        const card = document.createElement('div');
        card.className = 'match-card result';

        card.setAttribute('data-match-title',  match.title);
        card.setAttribute('data-venue',        match.stadium);
        card.setAttribute('data-score',        match.score);
        card.setAttribute('data-match-date',   match.dateRaw);
        card.setAttribute('data-match-time',   match.time);
        card.setAttribute('data-match-season', match.season);
        card.setAttribute('data-goalscorers',  JSON.stringify(match.goalscorers));
        card.setAttribute('data-result',       match.result);
        makeButton(card, { label: matchLabel(match), opensDialog: true });

        card.innerHTML = `
            <div class="result-icon ${cls}"><span><i class="${icon}"></i></span></div>
            <div class="match-body">
                <div class="match-teams">
                    <div class="home-team">${escapeHtml(homeTeam)}</div>
                    <div class="vs-divider">vs</div>
                    <div class="away-team">${escapeHtml(awayTeam)}</div>
                </div>
                <div class="match-score">${escapeHtml(match.score)}</div>
                <div class="match-details">
                    <span class="match-date"><i class="icon-calendar-solid"></i> ${escapeHtml(match.displayDate)}</span>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
}

/* Match Sorting */

function renderSortedMatches(sortKey = 'date-asc') {
    const sorted = [...archiveMatches].sort((a, b) => {
        if (sortKey === 'date-desc') return parseDate(b.dateRaw) - parseDate(a.dateRaw);
        if (sortKey === 'date-asc')  return parseDate(a.dateRaw) - parseDate(b.dateRaw);

        if (sortKey === 'biggest-win')
            return calcWinMargin(b)  - calcWinMargin(a)  || parseDate(b.dateRaw) - parseDate(a.dateRaw);
        if (sortKey === 'biggest-loss')
            return calcLossMargin(b) - calcLossMargin(a) || parseDate(b.dateRaw) - parseDate(a.dateRaw);

        return 0;
    });

    renderSeasonMatches(sorted);
    bindArchiveMatchClicks();

    if (!document.getElementById('archive-season-content').classList.contains('hidden')) {
        animateMatchCards('.match-card', '#archive-matches-grid');
    }
}

/* Sortable Table Headers */

function initSortHeaders() {
    bindSortableHeaders('#archive-players-section', '#archive-player-sort', renderArchivePlayers);
}

/* Match Interactions */

function bindArchiveMatchClicks() {
    document.querySelectorAll('#archive-matches-grid .match-card').forEach(card => {
        card.style.cursor = 'pointer';

        card.addEventListener('click', () => {
            const matchDate = card.getAttribute('data-match-date') || '';
            const matchTime = card.getAttribute('data-match-time') || '';

            const displayDate = matchDate && formatDisplayDate(matchDate);

            let goalscorers = [];
            try { goalscorers = JSON.parse(card.getAttribute('data-goalscorers') || '[]'); } catch (e) {}

            const matchData = {
                title:       card.getAttribute('data-match-title') || 'Wedstrijddetails',
                stadium:     card.getAttribute('data-venue')        || 'Onbekend stadion',
                score:       card.getAttribute('data-score'),
                result:      card.getAttribute('data-result')       || null,
                season:      card.getAttribute('data-match-season') || '',
                isUpcoming:  false,
                goalscorers,
                dateTime: { date: matchDate, time: matchTime, displayDate }
            };

            if (window.matchModal) {
                window.matchModal.show(matchData, card);
            } else {
                console.error('MatchModal not initialized');
            }
        });
    });
}

/* Stat Card Interactions */

function setupStatCardInteractions() {
    if (statCardsBound || !window.statModal) return;

    // Haal de specifieke kaarten op via de unieke IDs in de archive pagina
    const cards = [
        document.getElementById('arch-stat-matches')?.closest('.stat-card'),
        document.getElementById('arch-stat-wins')?.closest('.stat-card'),
        document.getElementById('arch-stat-draws')?.closest('.stat-card'),
        document.getElementById('arch-stat-losses')?.closest('.stat-card'),
        document.getElementById('arch-stat-goals-for')?.closest('.stat-card'),
        document.getElementById('arch-stat-goals-against')?.closest('.stat-card')
    ];

    if (!cards[0]) return; // Veiligheidscheck
    cards.forEach(card => makeButton(card, { opensDialog: true }));

    // Helper: Haalt het actieve seizoen op voor in de titel
    const getSeasonLabel = () => archiveMatches.length > 0 ? ` (${archiveMatches[0].season})` : '';

    // Helper: Combineer de vertaalde displayDate ("15 mei") met het jaar uit dateRaw ("15 may 2023")
    const getFullDate = (m) => {
        const year = m.dateRaw.split(' ')[2] || '';
        return `${m.displayDate} ${year}`.trim();
    };

    // 0 — Wedstrijden
    cards[0]?.addEventListener('click', () => {
        const counts = {};
        archiveMatches.forEach(m => {
            const opp = getOpponent(m);
            counts[opp] = (counts[opp] || 0) + 1;
        });
        const data = Object.entries(counts)
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .map(([opp, count]) => ({ title: opp, badge: `${count}x` }));

        window.statModal.show({
            title: 'Tegenstanders',
            headerIconHtml: '<i class="icon-handshake-solid"></i>',
            theme: 'var(--dark-blue)',
            data
        }, cards[0]);
    });

    // 1 — Overwinningen
    cards[1]?.addEventListener('click', () => {
        const data = archiveMatches
            .filter(m => m.result === 'winst')
            .sort((a, b) => (getDynamoGoals(b) - getOpponentGoals(b)) - (getDynamoGoals(a) - getOpponentGoals(a)))
            .map(m => ({ title: getOpponent(m), subtitle: getFullDate(m), badge: m.score })); // <-- getFullDate toegepast

        window.statModal.show({
            title: 'Overwinningen',
            headerIconHtml: '<div class="result-icon win"><i class="icon-check-solid"></i></div>',
            theme: 'var(--light-green)',
            data
        }, cards[1]);
    });

    // 2 — Gelijkspelen
    cards[2]?.addEventListener('click', () => {
        const data = archiveMatches
            .filter(m => m.result === 'gelijk')
            .sort((a, b) => getDynamoGoals(b) - getDynamoGoals(a))
            .map(m => ({ title: getOpponent(m), subtitle: getFullDate(m), badge: m.score })); // <-- getFullDate toegepast

        window.statModal.show({
            title: 'Gelijkspelen',
            headerIconHtml: '<div class="result-icon draw"><i class="icon-minus-solid"></i></div>',
            theme: 'var(--golden-yellow)',
            data
        }, cards[2]);
    });

    // 3 — Nederlagen
    cards[3]?.addEventListener('click', () => {
        const data = archiveMatches
            .filter(m => m.result === 'verlies')
            .sort((a, b) => (getOpponentGoals(b) - getDynamoGoals(b)) - (getOpponentGoals(a) - getDynamoGoals(a)))
            .map(m => ({ title: getOpponent(m), subtitle: getFullDate(m), badge: m.score })); // <-- getFullDate toegepast

        window.statModal.show({
            title: 'Nederlagen',
            headerIconHtml: '<div class="result-icon loss"><i class="icon-xmark-solid"></i></div>',
            theme: 'var(--soft-coral)',
            data
        }, cards[3]);
    });

    // 4 — Doelpunten
    cards[4]?.addEventListener('click', () => {
        const data = archivePlayers
            .filter(p => p.goals > 0)
            .sort((a, b) => b.goals - a.goals)
            .map(p => ({ title: formatName(p.name), badge: p.goals }));

        window.statModal.show({
            title: 'Doelpunten',
            headerIconHtml: '<i class="icon-futbol-solid"></i>',
            theme: 'var(--dynamo-red)',
            data
        }, cards[4]);
    });

    // 5 — Tegendoelpunten
    cards[5]?.addEventListener('click', () => {
        const data = goalsConcededByTeam(archiveMatches);
        window.statModal.show({
            title: 'Tegendoelpunten',
            headerIconHtml: '<i class="icon-futbol-solid"></i>',
            theme: 'var(--dynamo-red)',
            data
        }, cards[5]);
    });

    statCardsBound = true;
}