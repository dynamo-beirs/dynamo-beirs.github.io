/**
 * search.js — Search page
 *
 * Handles search functionality, autocomplete, match filtering, sorting,
 * and rendering of search results with loader and error states.
 */

/* Imports */

import { animateOnScroll } from '../core/animations.js';
import { fetchAllMatches, parseDDMMYYYY } from '../services/data-service.js';
import { FootballLoader } from '../components/loader.js';
import { calcWinMargin, calcLossMargin, slug } from '../core/helpers.js';
import { buildResultCard, animateMatchCards, bindMatchCardClicks } from '../components/match-card.js';
import { initDropdown, bindDropdownClose } from '../components/dropdown.js';

/* Animation Elements Registry */

const animationElements = [
    { selector: '.section-title',    containerSelector: 'section' },
    { selector: '.page-hero h1',     containerSelector: 'section' },
    { selector: '.search-container', containerSelector: 'section' }
];

/* Page Initialization */

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await loadMatches();
        initSearch();
        bindDropdownClose();
        animateOnScroll(animationElements);

        if (window.matchModal?.init) await window.matchModal.init();
    } catch (error) {
        console.error('Error during page initialization:', error);
    }
});

/* Data Loading */

async function loadMatches() {
    const loaderId      = 'search-loading';
    const errorId       = 'search-error';
    const loadingEl     = document.getElementById(loaderId);
    const contentEl     = document.getElementById('search-results-content');
    const searchMsg     = document.getElementById('search-message');
    const resultsHeader = document.getElementById('search-results-header');

    if (loadingEl) {
        loadingEl.classList.remove('hidden');
        FootballLoader.show(loaderId, 'Wedstrijden worden geladen ...');
    }

    document.getElementById(errorId)?.classList.add('hidden');
    contentEl?.classList.add('hidden');
    searchMsg?.classList.add('hidden');
    resultsHeader?.classList.add('hidden');

    try {
        window.allMatches = await fetchAllMatches();

        if (loadingEl) loadingEl.classList.add('hidden');
        contentEl?.classList.remove('hidden');

        renderSearchResults(window.allMatches);
        resultsHeader?.classList.remove('hidden');

        const dropdownEl = document.getElementById('results-sort');
        if (dropdownEl) {
            initDropdown(dropdownEl, (value) => { sortKey = value; renderSearchResults(shownMatches); });
        }
    } catch (error) {
        console.error('Error fetching matches:', error);

        if (loadingEl) loadingEl.classList.add('hidden');
        FootballLoader.showError(errorId, 'Wedstrijden konden niet worden geladen.');

        contentEl?.classList.add('hidden');
        resultsHeader?.classList.add('hidden');
    }
}

/* Rendering */

const PAGE_SIZE = 20;   // cards per click on "Toon meer wedstrijden"

let shownMatches = [];
let sortKey      = 'date-desc';

function renderSearchResults(matches) {
    shownMatches = matches;

    const grid           = document.getElementById('search-results-grid');
    const searchMessage  = document.getElementById('search-message');
    const resultsHeader  = document.getElementById('search-results-header');
    const resultsContent = document.getElementById('search-results-content');

    if (!grid) {
        console.error('Grid element not found');
        return;
    }

    grid.innerHTML = '';

    if (matches.length === 0) {
        if (searchMessage) {
            searchMessage.textContent = 'Geen wedstrijden gevonden.';
            searchMessage.classList.remove('hidden');
        }
        resultsHeader?.classList.add('hidden');
        resultsContent?.classList.add('hidden');
        return;
    }

    searchMessage?.classList.add('hidden');
    resultsHeader?.classList.remove('hidden');
    resultsContent?.classList.remove('hidden');

    const sorted = sortMatches(matches);
    const more   = document.getElementById('search-more');

    const showNext = () => {
        const start = grid.children.length;
        // buildResultCard with showSeason:true renders the trophy season badge
        sorted.slice(start, start + PAGE_SIZE).forEach(match => {
            grid.appendChild(buildResultCard(match, { showSeason: true }));
        });
        more.classList.toggle('hidden', grid.children.length >= sorted.length);

        bindMatchCardClicks(`#search-results-grid .match-card:nth-child(n + ${start + 1})`);   // only the new ones
        animateMatchCards('.match-card', '#search-results-grid');
        return grid.children[start];
    };

    showNext();
    more.onclick = () => showNext().focus({ preventScroll: true });   // the keyboard goes on at the first new card
}

/* Search & Autocomplete */

function initSearch() {
    const input        = document.getElementById('search-input');
    const autocomplete = document.getElementById('autocomplete-list');
    const wrapper      = document.querySelector('.search-wrapper');

    if (!input || !autocomplete) return;

    const performSearch = (query) => {
        if (!window.allMatches) return;   // the error message is already on the page
        const filtered = window.allMatches.filter(m =>
            slug(m.title).includes(slug(query))   // "fam maes" also finds "Fam. Maes"
        );
        renderSearchResults(filtered);
    };

    /* Suggestions: the arrow keys move through the list, Enter chooses, Escape closes */
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', autocomplete.id);
    input.setAttribute('autocomplete', 'off');
    autocomplete.setAttribute('role', 'listbox');
    autocomplete.setAttribute('aria-label', 'Tegenstanders');

    const items = () => [...autocomplete.children];

    const setActive = (active) => {
        items().forEach(li => {
            li.classList.toggle('active', li === active);
            li.setAttribute('aria-selected', li === active);
        });
        if (active) input.setAttribute('aria-activedescendant', active.id);
        else input.removeAttribute('aria-activedescendant');
        active?.scrollIntoView({ block: 'nearest' });
    };

    const closeAutocomplete = () => {
        autocomplete.innerHTML     = '';
        autocomplete.style.display = 'none';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
    };
    closeAutocomplete();

    const renderAutocomplete = (query) => {
        closeAutocomplete();
        if (!window.allMatches || query.length < 1) return;

        const unique = [...new Set(window.allMatches.map(m => m.opponent))];
        const hits   = unique.filter(o => slug(o).includes(slug(query))).slice(0, 5);

        if (hits.length === 0) return;

        hits.forEach((opponent, i) => {
            const li       = document.createElement('li');
            li.textContent = opponent;
            li.className   = 'autocomplete-item';
            li.id          = `autocomplete-${i}`;
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', 'false');
            li.addEventListener('click', () => {
                input.value = opponent;
                closeAutocomplete();
                performSearch(opponent);
            });
            autocomplete.appendChild(li);
        });

        autocomplete.style.display = 'block';
        input.setAttribute('aria-expanded', 'true');
    };

    input.addEventListener('input', (e) => {
        const query = e.target.value.trim();
        renderAutocomplete(query);
        performSearch(query);
    });

    input.addEventListener('keydown', (e) => {
        const list  = items();
        const index = list.findIndex(li => li.classList.contains('active'));

        if (e.key === 'Enter') {
            if (index !== -1) { list[index].click(); return; }
            performSearch(input.value.trim());
            closeAutocomplete();
        } else if (e.key === 'Escape' || e.key === 'Tab') {
            closeAutocomplete();
        } else if (list.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? index + 1 : (index === -1 ? list.length : index) - 1;
            setActive(list[(step + list.length) % list.length]);
        }
    });

    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !autocomplete.contains(e.target)) closeAutocomplete();
    });

    if (wrapper) wrapper.addEventListener('click', () => input.focus());
}

/* Sorting */

/** The matches in the order chosen in the dropdown, which also holds for the next search. */
function sortMatches(matches) {
    const time = match => parseDDMMYYYY(match.dateTime.date);

    return [...matches].sort((a, b) => {
        switch (sortKey) {
            case 'date-asc':     return time(a) - time(b);
            case 'biggest-win':  return calcWinMargin(b)  - calcWinMargin(a);
            case 'biggest-loss': return calcLossMargin(b) - calcLossMargin(a);
            default:             return time(b) - time(a);
        }
    });
}
