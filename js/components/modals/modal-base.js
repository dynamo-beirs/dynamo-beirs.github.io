/**
 * components/modals/modal-base.js — Modal base class
 *
 * Abstract base class for FLIP-animated overlay modals.
 * Provides loading, shared open/close animations, event binding, and cleanup logic.
 *
 * An open modal is a step in the browser history, so the back button (or the back gesture
 * on a phone) closes it instead of leaving the page. A link in a window opens the next window on the
 * same page; back then returns to the previous window, and the close button closes them all.
 */

import { partialUrl } from '../../core/helpers.js';
import { forgetSharedKey, share, sharedTarget, showNotice, withoutSharedKey } from '../../core/share.js';
import { loadLinked } from './linked-window.js';

const windows   = [];     // the windows behind each other: { modal, data, originEl, scrollTop, isWhole, link }
let openWindow  = null;   // the one on the screen
let lastRequest = 0;      // goes up with everything that opens or closes, so that a slow one can tell it is too late

const historyDepth = () => history.state?.modal || 0;

function rememberPosition() {
    if (openWindow) openWindow.scrollTop = openWindow.modal.modal.querySelector('.modal-content').scrollTop;
}

function closeOpenWindow() {
    lastRequest++;
    rememberPosition();
    const { modal } = openWindow ?? {};
    openWindow = null;
    modal?._animateClose();
}

/* A reload with an open window: the window is gone, so go back to the step before it. Otherwise the
   back button would do nothing the first time. */
let isRewinding = historyDepth() > 0;
const rewound   = isRewinding && new Promise(done => {
    const finish = () => { isRewinding = false; done(); };
    window.addEventListener('popstate', () => setTimeout(finish), { once: true });
    setTimeout(finish, 1000);
    history.go(-historyDepth());
});

const LIST_SHOWN = 5;     // lines of a list before "Toon alle"
const EXTRA_WAIT = 250;   // ms a window waits for its extra data, so that it does not grow while it opens

export class ModalBase {

    /** name: 'match' for match-modal.html and #match-modal-placeholder */
    constructor(name) {
        this.name          = name;
        this.modal         = null;
        this.isInitialized = false;
        this.originEl      = null;
        this._initPromise  = null;
        this.current       = null;   // what is in the window, the data of the last show()
        this.shared        = null;   // { text, url } for the share button, set by show()
    }

    /* Initialization
       init() is safe to call any number of times, also concurrently (the modal modules
       init themselves on DOMContentLoaded and page scripts may call init() as well):
       all callers share a single load instead of fetching the partial twice. */

    init() {
        if (this.isInitialized) return Promise.resolve();

        if (!this._initPromise) {
            this._initPromise = this._load().finally(() => {
                if (!this.isInitialized) this._initPromise = null;   // allow a retry after a failure
            });
        }
        return this._initPromise;
    }

    async _load() {
        let placeholder = document.getElementById(`${this.name}-modal-placeholder`);
        if (!placeholder) {   // a page that only needs this window for a link
            placeholder    = document.createElement('div');
            placeholder.id = `${this.name}-modal-placeholder`;
            document.body.appendChild(placeholder);
        }

        try {
            const response = await fetch(partialUrl(`/html/components/modals/${this.name}-modal.html`));
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            placeholder.innerHTML = await response.text();

            this.modal = placeholder.querySelector('.modal-overlay');
            this.bindEvents();
            this.isInitialized = true;
        } catch (error) {
            console.error(`Failed to load ${this.name} modal:`, error);
        }
    }

    /* Open and Close
       Subclasses implement _fill(data): put the data in the modal. When it also shows something from
       another sheet, _loadExtra() gets that and _fillExtra(data, extra) puts it in the modal. Extra is
       null as long as it is not there; a window that is already open gets it later. */

    async _loadExtra() { return null; }
    _fillExtra() {}

    /** Opens the window: on top of the page, or in place of the window that is open (back returns to that one). */
    async show(data = {}, originEl = null) {
        await rewound;
        const depth = openWindow ? historyDepth() + 1 : historyDepth() || 1;
        const entry = { modal: this, data, originEl: openWindow ? openWindow.originEl : originEl, scrollTop: 0, isWhole: false, link: null };
        if (!await this._display(entry, openWindow ? null : originEl)) return;

        windows.length    = depth - 1;
        windows[depth - 1] = entry;
        if (depth !== historyDepth()) history.pushState({ modal: depth }, '', depth > 1 ? withoutSharedKey() : undefined);
    }

    /** Puts an entry of `windows` on the screen. False when something else was opened or closed in the meantime. */
    async _display(entry, fromEl = null) {
        const thisRequest = ++lastRequest;
        const { data }    = entry;
        if (!this.isInitialized) await this.init();
        if (!this.isInitialized) { showNotice('Het venster kon niet worden geladen. Probeer het opnieuw.'); return false; }

        const loading = this._loadExtra().catch(error => {
            console.warn(`Part of the ${this.name} modal could not be loaded:`, error);
            return null;
        });
        const extra = await Promise.race([loading, new Promise(done => setTimeout(done, EXTRA_WAIT))]) ?? null;
        if (thisRequest !== lastRequest) return false;

        rememberPosition();
        const previous = openWindow?.modal;
        this.current   = data;
        this._fill(data);
        this._fillExtra(data, extra);
        if (previous && previous !== this) previous._replaceBy(this);
        this._animateOpen(fromEl);
        this.originEl = entry.originEl;   // closing goes back to where the first window came from
        this._restorePosition(entry);
        openWindow = entry;
        if (!extra) loading.then(late => { if (late && this.current === data) this._fillExtra(data, late); });
        return true;
    }

    /** Closes the window, and the ones before it that the back button would return to. */
    close() {
        if (!this.modal?.classList.contains('show')) return;
        closeOpenWindow();
        if (historyDepth()) history.go(-historyDepth());   // popstate below does the rest
        else forgetSharedKey();
    }

    /** Another window takes over at once: the dark background stays as it is. */
    _replaceBy(next) {
        [this.modal, next.modal].forEach(modal => { modal.style.transition = 'none'; });
        this._clearAnimations();
        this.modal.classList.remove('show');
        next.modal.classList.add('show');
        next.modal.getBoundingClientRect();   // apply it before the transitions are back
        [this.modal, next.modal].forEach(modal => { modal.style.transition = ''; });
    }

    /** Back in a window: where the visitor was, with the focus on the link that was followed. */
    _restorePosition({ scrollTop, isWhole, link }) {
        if (isWhole) this.modal.querySelectorAll('.modal-list-more').forEach(button => this._showWholeList(button));
        const followed = link && [...this.modal.querySelectorAll('a[href]')].find(a => a.href === link);
        followed?.focus({ preventScroll: true });
        this.modal.querySelector('.modal-content').scrollTop = scrollTop;
    }

    /* Lists in a window: the first ones, and a button for the rest */

    /** HTML of a list of <li> lines; `label` is the text of the button that shows all of them. */
    _listHtml(items, label) {
        const lines = items.map((item, i) => (i < LIST_SHOWN ? item : item.replace('<li', '<li hidden')));
        return `<ul class="modal-list">${lines.join('')}</ul>`
            + (items.length > LIST_SHOWN ? `<button type="button" class="modal-btn modal-list-more">${label}</button>` : '');
    }

    _showWholeList(button) {
        const rest = button.previousElementSibling.querySelectorAll('[hidden]');
        rest.forEach(item => { item.hidden = false; });
        button.remove();
        rest[0].tabIndex = -1;
        rest[0].focus({ preventScroll: true });
    }

    /* Shared Event Binding */

    bindEvents() {
        if (!this.modal) return;

        const closeBtn = this.modal.querySelector('.close-modal');
        if (closeBtn) closeBtn.addEventListener('click', () => this.close());

        this.modal.querySelector('.share-modal')?.addEventListener('click', () => share(this.shared.text, this.shared.url));

        const content = this.modal.querySelector('.modal-content');
        content.tabIndex = -1;   // gets the focus when the modal opens
        content.setAttribute('role', 'dialog');
        content.setAttribute('aria-modal', 'true');

        this.modal.addEventListener('click', (e) => {
            if (e.target.matches('.modal-list-more')) {
                openWindow.isWhole = true;
                this._showWholeList(e.target);
            }
            if (e.target === e.currentTarget) this.close();
        });

        document.addEventListener('keydown', (e) => {
            if (!this.modal.classList.contains('show')) return;
            if (e.key === 'Escape') this.close();
            if (e.key === 'Tab')    this._keepFocusInside(e);
        });
    }

    /* Focus: Tab goes round inside the open modal instead of to the page behind it */

    _keepFocusInside(e) {
        const content   = this.modal.querySelector('.modal-content');
        const focusable = [...content.querySelectorAll('a[href], button')].filter(el => el.offsetParent !== null);
        const first     = focusable[0];
        const last      = focusable[focusable.length - 1];
        const active    = document.activeElement;
        const isInside  = focusable.includes(active);

        if (!first) e.preventDefault();
        else if (e.shiftKey ? active === first || !isInside : active === last || !content.contains(active)) {
            e.preventDefault();
            (e.shiftKey ? last : first).focus();
        }
    }

    /* FLIP: Open */

    _animateOpen(originEl) {
        if (!this.modal) return;

        document.body.classList.add('modal-open');
        this._clearAnimations();
        this.originEl = originEl;

        this.modal.classList.add('show');

        const modalContent = this.modal.querySelector('.modal-content');
        if (!modalContent) return;
        modalContent.focus({ preventScroll: true });

        const contentRect = modalContent.getBoundingClientRect();
        const toRadius    = getComputedStyle(modalContent).borderRadius;
        let fromKF;

        if (originEl) {
            const cardRect = originEl.getBoundingClientRect();
            const dx     = cardRect.left + cardRect.width  / 2 - (contentRect.left + contentRect.width  / 2);
            const dy     = cardRect.top  + cardRect.height / 2 - (contentRect.top  + contentRect.height / 2);
            const scaleX = cardRect.width  / contentRect.width;
            const scaleY = cardRect.height / contentRect.height;

            fromKF = {
                transform:    `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
                opacity:      '0',
                borderRadius: getComputedStyle(originEl).borderRadius
            };
        } else {
            fromKF = { transform: 'scale(0.92) translateY(14px)', opacity: '0', borderRadius: toRadius };
        }

        modalContent.animate(
            [fromKF, { transform: 'none', opacity: '1', borderRadius: toRadius }],
            {
                duration: originEl ? 480 : 280,
                easing:   originEl
                    ? 'cubic-bezier(0.34, 1.56, 0.64, 1)'
                    : 'cubic-bezier(0.16, 1, 0.3, 1)',
                fill: 'backwards'
            }
        );
    }

    /* FLIP: Close */

    _animateClose() {
        if (!this.modal || !this.modal.classList.contains('show')) return;

        const modalContent = this.modal.querySelector('.modal-content');
        if (!modalContent) return;

        this._clearAnimations();

        const fromRadius = getComputedStyle(modalContent).borderRadius;
        const originEl   = this.originEl;
        let toKF;
        let duration = 280;

        if (originEl) {
            const cardRect    = originEl.getBoundingClientRect();
            const contentRect = modalContent.getBoundingClientRect();
            const dx     = cardRect.left + cardRect.width  / 2 - (contentRect.left + contentRect.width  / 2);
            const dy     = cardRect.top  + cardRect.height / 2 - (contentRect.top  + contentRect.height / 2);
            const scaleX = cardRect.width  / contentRect.width;
            const scaleY = cardRect.height / contentRect.height;

            toKF = {
                transform:    `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
                opacity:      '0',
                borderRadius: getComputedStyle(originEl).borderRadius
            };
            duration = 360;
        } else {
            toKF = { transform: 'scale(0.92) translateY(14px)', opacity: '0', borderRadius: fromRadius };
        }

        this.modal.classList.remove('show');
        if (originEl?.isConnected) originEl.focus({ preventScroll: true });

        const anim = modalContent.animate(
            [{ transform: 'none', opacity: '1', borderRadius: fromRadius }, toKF],
            { duration, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
        );

        anim.onfinish = () => {
            if (!openWindow) document.body.classList.remove('modal-open');
            this._clearAnimations();
            this.originEl = null;
        };
    }

    /* Animation Cleanup */
    _clearAnimations() {
        if (!this.modal) return;
        this.modal.getAnimations().forEach(a => a.cancel());
        const content = this.modal.querySelector('.modal-content');
        if (content) content.getAnimations().forEach(a => a.cancel());
    }
}

/* Back and forward: every open window is a step, history.state.modal says which one of `windows` */

window.addEventListener('popstate', () => {
    if (isRewinding) return;
    const entry = windows[historyDepth() - 1];
    if (entry) { entry.modal._display(entry); return; }
    closeOpenWindow();
    forgetSharedKey();   // a reload must not open the modal again
});

/* Links to a match or player open here, on top of the page, instead of on another page */

document.addEventListener('click', async event => {
    const link   = event.target.closest?.('a[href]');
    const target = link && !link.target && sharedTarget(link.href);
    if (!target || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();

    const thisRequest = ++lastRequest;
    if (openWindow) openWindow.link = link.href;
    try {
        const { data, modal } = await loadLinked(target);
        if (thisRequest !== lastRequest) return;   // something else was clicked in the meantime
        if (data) modal.show(data, link);
        else      showNotice(target.type === 'wedstrijd' ? 'Deze wedstrijd is niet gevonden' : 'Deze speler is niet gevonden');
    } catch (error) {
        console.error('Could not open the link on this page:', error);
        if (thisRequest === lastRequest) window.location.href = link.href;
    }
});
