/**
 * archive.js — Archive page
 *
 * Handles the archive page with season selection, historical data loading,
 * comparison graphs, player tables, match results, and golden shoe display.
 */

/* Imports */

import { animateOnScroll } from '../core/animations.js';
import { calcWinMargin, calcLossMargin, escapeHtml, parseDate, slug } from '../core/helpers.js';
import { findPlayer, playerLink } from '../core/share.js';
import { LineGraph } from '../components/line-graph.js';
import { fetchSeason, fetchSeasonOverview } from '../services/data-service.js';
import { SEASONS, shortSeason } from '../services/seasons.js';
import { FootballLoader } from '../components/loader.js';
import { renderPlayerTable, resetTableState } from '../components/player-table.js';
import { initDropdown, bindDropdownClose } from '../components/dropdown.js';
import { animateMatchCards, bindMatchCardClicks, buildResultCard } from '../components/match-card.js';
import { bindStatCards } from '../components/stat-cards.js';

/* Animation Elements Registry */

const animationElements = [
    { selector: '.page-hero h1',                          containerSelector: 'section' },
    { selector: '.section-title',                         containerSelector: 'section' },
    { selector: '.section-subtitle',                      containerSelector: 'section' },
    { selector: '.picker-section .season-picker',         containerSelector: 'section' },
    { selector: '.podium-step',                           containerSelector: '.podium-container' }
];

/* Module State */

let archivePlayers = [];
let archiveMatches = [];
let graphs         = [];
let chosenSeason   = null;   // the last choice: a slower earlier one must not overwrite it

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
        () => { resetTableState('archive-players'); renderArchivePlayers(); }
    );
    initDropdown(
        document.getElementById('archive-match-sort'),
        (value) => renderSortedMatches(value)
    );

    bindDropdownClose();

    bindStatCards(
        '#archive-season-content .stat-card',
        ['matches', 'wins', 'draws', 'losses', 'goals', 'conceded'],
        () => ({ matches: archiveMatches, players: archivePlayers }),
        { showYear: true }
    );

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

function destroyGraphs() {
    graphs.forEach(graph => graph.destroy());
    graphs = [];
}

async function loadSeason(seasonString) {
    chosenSeason = seasonString;
    destroyGraphs();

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
            if (chosenSeason !== seasonString) return;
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

            destroyGraphs();
            graphs = graphConfigs.map(({ id, title, color, dotColor, hideLine, legend, mapFn }) => new LineGraph(id, {
                title, color, dotColor,
                hideLineAndDots: hideLine || false,
                legend: legend || null,
                data: allData.map(mapFn)
            }));
        } else {
            comparisonView.classList.add('hidden');
            seasonView.classList.remove('hidden');
            loadingEl?.classList.add('hidden');
            contentEl.style.display = 'block';
            await loadSeasonData(seasonString);
        }

        setTimeout(() => titleEl.classList.add('animate-in'), 100);
    } catch (err) {
        if (chosenSeason !== seasonString) return;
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
        const season = await fetchSeason(seasonString);
        if (chosenSeason !== seasonString) return;

        archivePlayers = season.players;
        archiveMatches = season.matches;

        renderGoldenShoe(season.goldenShoe, season.players);
        renderSeasonStats(season.stats);
        resetTableState('archive-players');
        renderArchivePlayers();
        renderSortedMatches('date-asc');

        if (innerLoader)  innerLoader.classList.add('hidden');
        if (innerContent) innerContent.classList.remove('hidden');

        animateMatchCards('.match-card', '#archive-matches-grid');
        animateOnScroll([
            { selector: '.stat-card',                         containerSelector: 'section' },
            { selector: '.archive-player-row',                containerSelector: 'section' },
            { selector: '.archive-subsection .section-title', containerSelector: 'section' }
        ]);
    } catch (err) {
        if (chosenSeason !== seasonString) return;
        console.error('Error loading season data:', err);
        if (innerLoader) innerLoader.classList.add('hidden');
        FootballLoader.showError(innerErrorId, 'Seizoensgegevens konden niet worden geladen.', { retry: () => loadSeason(seasonString) });
    }
}

/* Rendering */

function renderGoldenShoe(shoeData, players) {
    const section = document.getElementById('archive-golden-shoe-section');
    if (!section) return;

    if (!shoeData) { section.classList.add('hidden'); return; }

    section.classList.remove('hidden');
    for (const shoe of ['gold', 'silver', 'bronze']) {
        const name   = shoeData[shoe];
        const player = findPlayer(players, slug(name));   // none as long as it is "?"
        document.getElementById(`shoe-${shoe}-name`).innerHTML = player?.matches > 0
            ? `<a class="podium-link" href="${escapeHtml(playerLink(player))}">${escapeHtml(name)}</a>`
            : escapeHtml(name);
    }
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

function renderArchivePlayers() {
    renderPlayerTable({
        id:        'archive-players',
        container: document.querySelector('.player-stats-table'),
        dropdown:  document.getElementById('archive-player-sort'),
        rowClass:  'player-row archive-player-row',
        players:   archivePlayers
    });
}

function renderSeasonMatches(matches) {
    const grid = document.getElementById('archive-matches-grid');

    if (matches.length === 0) {
        grid.innerHTML = '<div class="empty-state-message">Geen wedstrijden beschikbaar voor dit seizoen.</div>';
        return;
    }

    grid.replaceChildren(...matches.map(match => buildResultCard(match)));
    bindMatchCardClicks('#archive-matches-grid .match-card');
}

/* Match Sorting */

function renderSortedMatches(sortKey = 'date-asc') {
    const sorted = [...archiveMatches].sort((a, b) => {
        if (sortKey === 'date-desc') return parseDate(b.dateTime.date) - parseDate(a.dateTime.date);
        if (sortKey === 'date-asc')  return parseDate(a.dateTime.date) - parseDate(b.dateTime.date);

        if (sortKey === 'biggest-win')
            return calcWinMargin(b)  - calcWinMargin(a)  || parseDate(b.dateTime.date) - parseDate(a.dateTime.date);
        if (sortKey === 'biggest-loss')
            return calcLossMargin(b) - calcLossMargin(a) || parseDate(b.dateTime.date) - parseDate(a.dateTime.date);

        return 0;
    });

    renderSeasonMatches(sorted);

    if (!document.getElementById('archive-season-content').classList.contains('hidden')) {
        animateMatchCards('.match-card', '#archive-matches-grid');
    }
}
