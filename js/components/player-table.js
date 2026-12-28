/**
 * components/player-table.js — Player table component
 *
 * Handles DOM construction, toggle buttons, sorting, and row building
 * for player and top-scorer tables used in statistics and archive pages.
 */

import { clickOnKeys } from '../core/a11y.js';
import { escapeHtml, POSITION_ICON_MAP, POSITION_LABEL_MAP } from '../core/helpers.js';

/* Table Header */

export const PLAYER_TABLE_HEADER_HTML = `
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

/** The table is built with divs: tell screen readers it is one. */
export function setTableRole(container) {
    container.setAttribute('role', 'table');
    container.setAttribute('aria-label', 'Spelersstatistieken');
}

/* Table Toggle Manager */

export const tableStates = {};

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

/* Table Sorting Manager */

export function bindSortableHeaders(tableSelector, dropdownSelector, renderFn) {
    const keyMap = { 3: 'goals', 4: 'matches', 5: 'avg-goals' };
    const lblMap = {
        'goals':     'Totaal Doelpunten',
        'matches':   'Gespeelde Wedstrijden',
        'avg-goals': 'Gemiddelde Doelpunten per Wedstrijd'
    };

    document.querySelectorAll(`${tableSelector} .table-header .table-cell`).forEach((cell, index) => {
        const key = keyMap[index];
        if (!key) return;

        const current = document.querySelector(`${dropdownSelector} .selected`)?.dataset.value;
        if (key === current) cell.setAttribute('aria-sort', 'descending');
        cell.tabIndex = 0;
        cell.title    = `Sorteer op ${cell.getAttribute('aria-label').toLowerCase()}`;
        clickOnKeys(cell);

        cell.style.cursor = 'pointer';
        cell.addEventListener('click', () => {
            const selected = document.querySelector(`${dropdownSelector} .selected`);
            if (selected) {
                selected.dataset.value = key;
                selected.innerHTML = lblMap[key];
            }
            renderFn(key);
            // The header was built again: keep the focus on the same column
            document.querySelector(`${tableSelector} [data-column="${key}"]`)?.focus({ preventScroll: true });
        });
    });
}

/* Table Row Builder */

export function buildPlayerRow(player, index, rowClass, prefix = 'player') {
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
        <div role="cell" class="table-cell ${prefix}-name">${escapeHtml(player.name)}</div>
        <div role="cell" class="table-cell ${prefix}-goals">${player.goals}</div>
        <div role="cell" class="table-cell ${prefix}-matches">${player.matches}</div>
        <div role="cell" class="table-cell ${prefix}-avg-goals">${avg}</div>
    `;

    return row;
}