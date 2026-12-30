/**
 * components/player-table.js — Player table component
 *
 * Handles DOM construction, toggle buttons, sorting, and row building
 * for player and top-scorer tables used in statistics and archive pages.
 */

import { clickOnKeys } from '../core/a11y.js';
import { escapeHtml, POSITION_ICON_MAP, POSITION_LABEL_MAP } from '../core/helpers.js';
import { playerLink } from '../core/share.js';

/* Table Header */

const TABLE_HEADER_HTML = `
    <div class="table-header" role="row">
        <div class="table-cell" role="columnheader">Rang</div>
        <div class="table-cell" role="columnheader">Positie</div>
        <div class="table-cell" role="columnheader">Speler</div>
        <div class="table-cell sort-header" data-column="goals" role="columnheader" aria-label="Doelpunten">
            <span class="desktop-only">Doelpunten</span>
            <i class="icon-futbol-solid mobile-only"></i>
        </div>
        <div class="table-cell sort-header" data-column="matches" role="columnheader" aria-label="Wedstrijden">
            <span class="desktop-only">Wedstrijden</span>
            <i class="icon-shirt-solid mobile-only"></i>
        </div>
        <div class="table-cell sort-header" data-column="avg-goals" role="columnheader" aria-label="Gemiddelde doelpunten per wedstrijd">
            <span class="desktop-only">Gem. D/W</span>
            <span class="mobile-only"><i class="icon-futbol-solid"></i> / <i class="icon-shirt-solid"></i></span>
        </div>
    </div>
`;

/* Table Toggle Manager */

const tableStates = {};

/** Resets a specific table back to its collapsed state. */
export function resetTableState(tableId) {
    tableStates[tableId] = false;
}

/** Returns either the sliced 10-item array or the full array based on current state. */
export function sliceForTable(items, tableId, limit = 10) {
    if (!(tableId in tableStates)) tableStates[tableId] = false;
    return tableStates[tableId] ? items : items.slice(0, limit);
}

/** Handles cleanup, creation, and event binding of the toggle button. */
export function appendTableToggle(tableContainer, tableId, totalItems, limit, renderCallback, entityName = 'spelers', themeColor = null) {
    // Clean up any existing toggle button
    const nextEl = tableContainer.nextElementSibling;
    if (nextEl && nextEl.classList.contains('table-toggle-container')) {
        nextEl.remove();
    }

    // No toggle needed for small tables
    if (totalItems <= limit) return;

    const isExpanded = tableStates[tableId];

    const toggleContainer = document.createElement('div');
    toggleContainer.className = 'table-toggle-container';

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'btn-toggle-table';
    toggleBtn.setAttribute('aria-expanded', Boolean(isExpanded));

    if (themeColor) {
        toggleBtn.style.setProperty('--toggle-color', themeColor);
    }

    toggleBtn.innerHTML = isExpanded
        ? 'Toon minder <i class="icon-caret-up-solid"></i>'
        : `Toon alle ${totalItems} ${entityName} <i class="icon-caret-down-solid"></i>`;

    toggleBtn.addEventListener('click', () => {
        tableStates[tableId] = !isExpanded;
        renderCallback();

        // The button was built again: keep the focus on it
        const next = tableContainer.nextElementSibling?.querySelector('.btn-toggle-table');
        next?.focus({ preventScroll: true });

        if (isExpanded) {
            tableContainer.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
    });

    toggleContainer.appendChild(toggleBtn);
    tableContainer.insertAdjacentElement('afterend', toggleContainer);
}

/* Sorting */

/** Sorts by the chosen column. Equal? Then by the other columns, and by name last. */
function sortPlayers(players, sortBy) {
    const average = p => (p.matches === 0 ? 0 : p.goals / p.matches);
    const by = {
        goals:       (a, b) => b.goals - a.goals,
        matches:     (a, b) => b.matches - a.matches,
        'avg-goals': (a, b) => average(b) - average(a)
    };
    return [...players].sort((a, b) =>
        by[sortBy](a, b) || by.goals(a, b) || by['avg-goals'](a, b) || by.matches(a, b) || a.name.localeCompare(b.name));
}

/** Clicking a column title sorts by it, just like the dropdown above the table. */
function bindSortableHeaders(container, selected, render) {
    const labels = {
        'goals':     'Totaal doelpunten',
        'matches':   'Gespeelde wedstrijden',
        'avg-goals': 'Gemiddelde doelpunten per wedstrijd'
    };

    container.querySelectorAll('.sort-header').forEach(cell => {
        const key = cell.dataset.column;

        if (key === selected.dataset.value) cell.setAttribute('aria-sort', 'descending');
        cell.tabIndex = 0;
        cell.title    = `Sorteer op ${cell.getAttribute('aria-label').toLowerCase()}`;
        clickOnKeys(cell);

        cell.style.cursor = 'pointer';
        cell.addEventListener('click', () => {
            selected.dataset.value = key;
            selected.textContent   = labels[key];
            render();
            // The header was built again: keep the focus on the same column
            container.querySelector(`[data-column="${key}"]`)?.focus({ preventScroll: true });
        });
    });
}

/* Rows */

function buildPlayerRow(player, index, rowClass, prefix, hasProfile) {
    const name = escapeHtml(player.name);
    const avg = player.matches === 0 ? '0.00' : (player.goals / player.matches).toFixed(2);

    const row = document.createElement('div');
    row.className = rowClass;
    row.setAttribute('role', 'row');

    row.innerHTML = `
        <div role="cell" class="table-cell ${prefix}-rank">${index + 1}</div>
        <div role="cell" class="table-cell ${prefix}-position">
            ${POSITION_ICON_MAP[player.position] || ''}
            <span class="tooltip">${POSITION_LABEL_MAP[player.position] || ''}</span>
        </div>
        <div role="cell" class="table-cell ${prefix}-name">${hasProfile(player) ? `<a class="player-link" href="${escapeHtml(playerLink(player))}">${name}</a>` : name}</div>
        <div role="cell" class="table-cell ${prefix}-goals">${player.goals}</div>
        <div role="cell" class="table-cell ${prefix}-matches">${player.matches}</div>
        <div role="cell" class="table-cell ${prefix}-avg-goals">${avg}</div>
    `;

    return row;
}

/* The Table */

/**
 * Fills a player table, sorted by the choice in its dropdown.
 *   id         name for the "Toon alle" state (resetTableState)
 *   container  element the table is built in
 *   dropdown   the sort dropdown that belongs to it
 *   rowClass   class of the rows; its first word is also used in the cell classes
 *   players    { name, position, goals, matches }
 *   hasProfile whose name is a link. The players page knows this season's team, and of the others
 *              only who has played a match.
 */
export function renderPlayerTable({ id, container, dropdown, rowClass, players, hasProfile = player => player.matches > 0 }) {
    const render   = () => renderPlayerTable({ id, container, dropdown, rowClass, players, hasProfile });
    const selected = dropdown.querySelector('.selected');
    const sorted   = sortPlayers(players, selected.dataset.value);

    // The table is built with divs: tell screen readers it is one
    container.setAttribute('role', 'table');
    container.setAttribute('aria-label', 'Spelersstatistieken');
    container.innerHTML = `${TABLE_HEADER_HTML}<div role="rowgroup"></div>`;

    const list = container.lastElementChild;
    if (sorted.length === 0) list.innerHTML = '<div class="empty-state-message">Geen data beschikbaar.</div>';
    sliceForTable(sorted, id).forEach((player, i) => list.appendChild(buildPlayerRow(player, i, rowClass, rowClass.split('-')[0], hasProfile)));

    appendTableToggle(container, id, sorted.length, 10, render);
    bindSortableHeaders(container, selected, render);
}
