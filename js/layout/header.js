/**
 * layout/header.js — Header partial loader
 *
 * Loads the header HTML partial, sets the active navigation link,
 * and initialises all header interactions (mobile menu, scroll progress bar,
 * and hide-on-scroll effect).
 */

document.addEventListener('DOMContentLoaded', () => {
    initHeader();
});

/* Header Loading */

async function initHeader() {
    // Normal case: scripts/build.mjs has already inlined the header into the page,
    // so there is nothing to fetch, only the interactions to attach.
    if (document.getElementById('header')) {
        setActiveNavLink();
        initMobileMenu();
        initScrollProgress();
        initScrollEffect();
        return;
    }

    // Fallback (a page that was not built): load the partial at runtime.
    const headerPath = '/html/layout/header.html';

    try {
        const response = await fetch(headerPath);
        if (!response.ok) {
            console.error(`Failed to load header from ${headerPath}: ${response.status} ${response.statusText}`);
            renderFallbackHeader();
            return;
        }

        const headerHTML = await response.text();
        if (!headerHTML.trim()) {
            console.error('Header file is empty');
            renderFallbackHeader();
            return;
        }

        const placeholder = document.getElementById('header-placeholder');
        if (placeholder) {
            placeholder.outerHTML = headerHTML;
        } else {
            document.body.insertAdjacentHTML('afterbegin', headerHTML);
        }

        setActiveNavLink();
        initMobileMenu();
        initScrollProgress();
        initScrollEffect();
    } catch (error) {
        console.error('Error loading header:', error);
        renderFallbackHeader();
    }
}

function renderFallbackHeader() {
    const fallbackHeader = `
        <header class="header" id="header">
            <nav class="nav-container">
                <div class="mobile-menu-toggle" id="mobile-menu-toggle" tabindex="0" role="button" aria-label="Menu" aria-expanded="false" aria-controls="nav-links">
                    <span></span><span></span><span></span>
                </div>
                <div class="header-logo-container" id="header-logo-container">
                    <a href="/index.html" aria-label="Dynamo Beirs Homepage" class="header-logo-link" id="header-logo-link">
                        <div class="logo-container">
                            <img src="/img/logos/red-outlined-logo.png" alt="Red Outlined Dynamo Beirs Logo" class="header-logo header-logo-red" id="header-logo-red">
                        </div>
                    </a>
                </div>
                <ul class="nav-links" id="nav-links">
                    <li><a href="/index.html" class="nav-link" data-page="home"><i class="icon-house-solid"></i><span class="nav-text">Home</span></a></li>
                    <li><a href="/html/players.html" class="nav-link" data-page="players">Spelers</a></li>
                    <li><a href="/html/statistics.html" class="nav-link" data-page="statistics">Statistieken</a></li>
                    <li><a href="/html/matches.html" class="nav-link" data-page="matches">Wedstrijden</a></li>
                    <li><a href="/html/archive.html" class="nav-link" data-page="archive">Archief</a></li>
                    <li><a href="/html/search.html" class="nav-link search-link" data-page="search"><i class="icon-magnifying-glass-solid"></i></a></li>
                </ul>
                <div class="mobile-search-container">
                    <a href="/html/search.html" class="mobile-search-link" aria-label="Zoeken">
                        <i class="icon-magnifying-glass-solid"></i>
                    </a>
                </div>
            </nav>
        </header>
        <div class="scroll-progress-container">
            <div class="scroll-progress-bar"></div>
        </div>
    `;

    const placeholder = document.getElementById('header-placeholder');
    if (placeholder) {
        placeholder.outerHTML = fallbackHeader;
    } else {
        document.body.insertAdjacentHTML('afterbegin', fallbackHeader);
    }

    setActiveNavLink();
    initMobileMenu();
    initScrollProgress();
    initScrollEffect();
}

/* Active Nav Link */

function setActiveNavLink() {
    const currentPath = window.location.pathname;
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active');
        link.removeAttribute('aria-current');
        const page = link.getAttribute('data-page');
        const isHome = (currentPath === '/' || currentPath === '/index.html') && page === 'home';
        if (isHome || currentPath.endsWith(page + '.html')) {
            link.classList.add('active');
            link.setAttribute('aria-current', 'page');
        }
    });
}

/* Mobile Menu */

function initMobileMenu() {
    const toggle   = document.querySelector('.mobile-menu-toggle');
    const navLinks = document.querySelector('.nav-links');

    if (toggle && navLinks) {
        const setOpen = open => {
            navLinks.classList.toggle('active', open);
            toggle.classList.toggle('active', open);
            toggle.setAttribute('aria-expanded', open);
        };
        const isOpen = () => toggle.classList.contains('active');

        toggle.addEventListener('click', () => setOpen(!isOpen()));
        toggle.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            setOpen(!isOpen());
        });
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape' || !isOpen()) return;
            if (navLinks.contains(document.activeElement)) toggle.focus();
            setOpen(false);
        });
    }
}

/* Scroll Progress Bar */

function initScrollProgress() {
    const progressBar = document.querySelector('.scroll-progress-bar');
    if (!progressBar) {
        console.warn('Scroll progress bar element not found');
        return;
    }

    let cachedMaxScroll = 0;

    function setProgress(fraction) {
        progressBar.style.transform = `scaleX(${fraction})`;
        progressBar.parentElement.style.setProperty('--scroll-progress', fraction);
    }

    function calcScrollMax() {
        const docHeight = Math.max(
            document.body.scrollHeight, document.body.offsetHeight,
            document.documentElement.clientHeight, document.documentElement.scrollHeight,
            document.documentElement.offsetHeight
        );
        cachedMaxScroll = docHeight - window.innerHeight;
    }

    function updateProgress() {
        if (cachedMaxScroll <= 0) {
            setProgress(0);
            return;
        }
        const scrollTop = window.scrollY;
        const pct       = Math.min(100, Math.max(0, (scrollTop / cachedMaxScroll) * 100));
        setProgress(pct / 100);
    }

    let ticking = false;
    function onScroll() {
        if (!ticking) {
            requestAnimationFrame(() => {
                updateProgress();
                ticking = false;
            });
            ticking = true;
        }
    }

    calcScrollMax();
    updateProgress();

    if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => {
            calcScrollMax();
            updateProgress();
        });
        ro.observe(document.body);
    } else {
        window.addEventListener('resize', () => {
            calcScrollMax();
            updateProgress();
        });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
}

/* Header Scroll Effect */

function initScrollEffect() {
    const header = document.querySelector('.header');
    if (!header) {
        console.warn('Header element not found for scroll effect');
        return;
    }

    const SCROLL_THRESHOLD = 100;
    let lastScrollTop = 0;
    let ticking = false;

    function onHeaderScroll() {
        const currentScroll = window.scrollY;

        if (!ticking) {
            window.requestAnimationFrame(() => {
                const shouldHide = currentScroll > SCROLL_THRESHOLD && currentScroll > lastScrollTop;
                header.classList.toggle('header-hidden', shouldHide);
                lastScrollTop = currentScroll <= 0 ? 0 : currentScroll;
                ticking = false;
            });
            ticking = true;
        }
    }

    window.addEventListener('scroll', onHeaderScroll, { passive: true });
}