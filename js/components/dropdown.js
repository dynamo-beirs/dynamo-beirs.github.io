/**
 * components/dropdown.js — Custom dropdown manager
 *
 * Provides reusable functions to initialise custom dropdowns and handle
 * global outside-click closing.
 */

/* Single Dropdown Init */

let dropdownCount = 0;

/**
 * Keyboard: Enter, Space or the down arrow opens the list; arrows, Home and End move;
 * Enter or Space chooses; Escape or Tab closes.
 */
export function initDropdown(dropdownEl, onSelect) {
    if (!dropdownEl) return;

    const selected = dropdownEl.querySelector('.selected');
    const options  = dropdownEl.querySelector('.options');
    if (!selected || !options) return;

    const items = [...options.querySelectorAll('li')];
    const id    = dropdownEl.id || `dropdown-${++dropdownCount}`;

    options.id  = `${id}-options`;
    selected.id = `${id}-selected`;
    options.setAttribute('role', 'listbox');
    selected.setAttribute('role', 'button');
    selected.setAttribute('aria-haspopup', 'listbox');
    selected.setAttribute('aria-expanded', 'false');
    selected.setAttribute('aria-controls', options.id);
    selected.tabIndex = 0;

    // "Sorteren op:" next to the dropdown is its name
    const label = dropdownEl.previousElementSibling;
    if (label?.tagName === 'SPAN') {
        label.id = `${id}-label`;
        selected.setAttribute('aria-labelledby', `${label.id} ${selected.id}`);
        options.setAttribute('aria-labelledby', label.id);
    }

    items.forEach(li => {
        li.setAttribute('role', 'option');
        li.tabIndex = -1;
    });

    const open = () => {
        closeAllDropdowns();
        dropdownEl.classList.add('active');
        options.style.display = 'block';
        selected.setAttribute('aria-expanded', 'true');
        items.forEach(li => li.setAttribute('aria-selected', li.dataset.value === selected.dataset.value));
    };

    const choose = li => {
        // Preserve any icon markup inside the selected item
        selected.innerHTML     = li.innerHTML;
        selected.dataset.value = li.dataset.value;
        closeDropdown(dropdownEl);
        onSelect?.(li.dataset.value, li);
    };

    selected.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dropdownEl.classList.contains('active')) closeDropdown(dropdownEl);
        else open();
    });

    selected.addEventListener('keydown', (e) => {
        if (!['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        open();
        (items.find(li => li.dataset.value === selected.dataset.value) ?? items[0])?.focus();
    });

    options.addEventListener('keydown', (e) => {
        const index = items.indexOf(document.activeElement);
        const move  = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 }[e.key];

        if (move !== undefined) {
            e.preventDefault();
            items[Math.min(Math.max(move, 0), items.length - 1)].focus();
        } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selected.focus();
            if (items[index]) choose(items[index]);
        } else if (e.key === 'Escape' || e.key === 'Tab') {
            selected.focus();   // Tab then goes on from here
            closeDropdown(dropdownEl);
        }
    });

    items.forEach(li => {
        li.addEventListener('click', (e) => {
            e.stopPropagation();
            choose(li);
        });
    });
}

/* Closing */

function closeDropdown(dropdownEl) {
    dropdownEl.classList.remove('active');
    const options = dropdownEl.querySelector('.options');
    if (options) options.style.display = 'none';
    dropdownEl.querySelector('.selected')?.setAttribute('aria-expanded', 'false');
}

const closeAllDropdowns = () => document.querySelectorAll('.dropdown').forEach(closeDropdown);

let _globalCloseRegistered = false;

export function bindDropdownClose() {
    if (_globalCloseRegistered) return;
    _globalCloseRegistered = true;

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.dropdown')) closeAllDropdowns();
    });
}
