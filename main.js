import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from '@studio-freight/lenis';
import { initAuthNav } from './src/lib/auth.js';

gsap.registerPlugin(ScrollTrigger);

// Insert the auth controls synchronously so the nav queries below find them.
initAuthNav();

const TRANSITION_KEY = 'iait-transition-active';
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let isNavigating = false;

function setSessionValue(key, value) {
    try {
        sessionStorage.setItem(key, value);
    } catch {
        // Storage can be blocked in private browsing; navigate normally.
    }
}

function removeSessionValue(key) {
    try {
        sessionStorage.removeItem(key);
    } catch {
        // Storage can be blocked in private browsing.
    }
}

/* --------------------------------------------------------------------------
   Smooth scrolling
   -------------------------------------------------------------------------- */

const lenis = new Lenis({
    duration: 1.15,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    direction: 'vertical',
    gestureDirection: 'vertical',
    smooth: true,
    mouseMultiplier: 1,
    smoothTouch: false,
    touchMultiplier: 2,
});

function raf(time) {
    lenis.raf(time);
    requestAnimationFrame(raf);
}

requestAnimationFrame(raf);

// Anchor links (same page) glide instead of jumping.
document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    anchor.addEventListener('click', function (e) {
        const targetId = this.getAttribute('href');
        if (!targetId || targetId === '#') return;

        let targetElement = null;
        try {
            targetElement = document.querySelector(targetId);
        } catch {
            return;
        }
        if (!targetElement) return;

        e.preventDefault();
        lenis.scrollTo(targetElement, {
            offset: 0,
            duration: 1.4,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        });
    });
});

/* --------------------------------------------------------------------------
   Custom cursor + magnetic elements
   -------------------------------------------------------------------------- */

let cursor = null;
let follower = null;

if (window.matchMedia('(hover: hover)').matches && !prefersReducedMotion) {
    cursor = document.querySelector('.cursor');
    follower = document.querySelector('.cursor-follower');
    const interactiveElements = document.querySelectorAll('a, button, .magnetic');

    let posX = 0;
    let posY = 0;
    let mouseX = 0;
    let mouseY = 0;

    gsap.ticker.add(() => {
        posX += (mouseX - posX) / 9;
        posY += (mouseY - posY) / 9;

        if (follower) {
            follower.style.transform = `translate3d(${posX}px, ${posY}px, 0) translate(-50%, -50%)`;
        }
        if (cursor) {
            cursor.style.transform = `translate3d(${mouseX}px, ${mouseY}px, 0) translate(-50%, -50%)`;
        }
    });

    document.addEventListener('mousemove', (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
    });

    // Keep the cursor out of the first frame until the pointer actually moves.
    if (cursor) cursor.style.opacity = '0';
    if (follower) follower.style.opacity = '0';
    document.addEventListener('mousemove', () => {
        if (cursor) cursor.style.opacity = '1';
        if (follower) follower.style.opacity = '1';
    }, { once: true });

    const addCursorActive = () => {
        if (cursor) cursor.classList.add('active');
        if (follower) follower.classList.add('active');
    };
    const removeCursorActive = () => {
        if (cursor) cursor.classList.remove('active');
        if (follower) follower.classList.remove('active');
    };

    interactiveElements.forEach((el) => {
        el.addEventListener('mouseenter', addCursorActive);
        el.addEventListener('mouseleave', removeCursorActive);
    });
} else {
    const cursorEl = document.querySelector('.cursor');
    const followerEl = document.querySelector('.cursor-follower');
    if (cursorEl) cursorEl.style.display = 'none';
    if (followerEl) followerEl.style.display = 'none';
}

if (!prefersReducedMotion) {
    document.querySelectorAll('.magnetic').forEach((magnetic) => {
        magnetic.addEventListener('mousemove', (e) => {
            const rect = magnetic.getBoundingClientRect();
            const x = e.clientX - rect.left - rect.width / 2;
            const y = e.clientY - rect.top - rect.height / 2;

            gsap.to(magnetic, {
                x: x * 0.08,
                y: y * 0.08,
                duration: 0.5,
                ease: 'power2.out',
            });
        });

        magnetic.addEventListener('mouseleave', () => {
            gsap.to(magnetic, {
                x: 0,
                y: 0,
                duration: 0.8,
                ease: 'elastic.out(1, 0.3)',
            });
        });
    });
}

/* --------------------------------------------------------------------------
   Loader + first-load reveal
   -------------------------------------------------------------------------- */

const hasLoader = document.querySelector('.loader');
const isTransitionMode = document.documentElement.classList.contains('transition-mode');
const statNumbers = document.querySelectorAll('.stat-number');

function setStatsImmediately() {
    statNumbers.forEach((el) => {
        const target = el.getAttribute('data-target');
        if (target) el.textContent = target;
    });
}

window.addEventListener('load', () => {
    if (isTransitionMode) {
        gsap.set('.page-transition', { y: 0 });
        if (hasLoader) gsap.set('.loader', { y: '-100%' });
        gsap.set('.hero-title span', { y: 0, opacity: 1 });
        setStatsImmediately();

        document.documentElement.classList.remove('transition-mode');

        gsap.to('.page-transition', {
            y: '-100%',
            duration: 0.9,
            ease: 'power4.inOut',
            delay: 0.08,
        });

        removeSessionValue(TRANSITION_KEY);
        return;
    }

    if (prefersReducedMotion) {
        if (hasLoader) gsap.set('.loader', { y: '-100%' });
        gsap.set('.hero-title span', { y: 0, opacity: 1 });
        setStatsImmediately();
        return;
    }

    const tl = gsap.timeline();
    if (hasLoader) {
        tl.to('.loader-path', {
            attr: { 'stroke-dashoffset': 0 },
            duration: 1.5,
            ease: 'power2.inOut',
            stagger: 0.12,
        })
            .to('.loader-emblem__type', {
                opacity: 1,
                duration: 0.9,
                ease: 'power2.inOut',
            }, '-=0.35')
            .to('.loader-emblem__fill', {
                fillOpacity: 1,
                duration: 0.7,
                ease: 'power2.inOut',
            }, '-=0.25')
            .to('.loader', {
                y: '-100%',
                duration: 1.05,
                ease: 'power4.inOut',
                delay: 0.2,
            });
    }

    tl.to('.hero-title span', {
        y: 0,
        opacity: 1,
        duration: 1.15,
        stagger: 0.08,
        ease: 'power3.out',
    }, hasLoader ? '-=0.55' : 0);

    if (statNumbers.length) {
        tl.to('.stat-number', {
            innerHTML: (i, el) => el.getAttribute('data-target'),
            duration: 1.8,
            snap: { innerHTML: 1 },
            ease: 'power1.out',
            stagger: 0.12,
        }, '-=0.9');
    }
});

/* --------------------------------------------------------------------------
   Page transitions
   -------------------------------------------------------------------------- */

// Use delegation so links injected after page load (such as the sign-in
// button and account menu) also get the transition.
document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const link = e.target.closest('a[href]');
    if (!link) return;

    const href = link.getAttribute('href');
    if (!href) return;
    if (href.startsWith('#')) return;
    if (/^(mailto|tel|javascript):/i.test(href)) return;
    if (link.target && link.target !== '_self') return;
    if (link.hasAttribute('data-lightbox') || link.hasAttribute('download')) return;

    // Leave external destinations alone.
    let url;
    try {
        url = new URL(href, window.location.href);
    } catch {
        return;
    }
    if (url.origin !== window.location.origin) return;

    e.preventDefault();
    if (isNavigating) return;
    isNavigating = true;
    setSessionValue(TRANSITION_KEY, 'true');
    gsap.set('.page-transition', { y: '100%' });
    gsap.to('.page-transition', {
        y: 0,
        duration: 0.7,
        ease: 'power4.inOut',
        onComplete: () => {
            window.location.href = href;
        },
    });
});

// When arriving with an in-page hash (e.g. index.html#what-we-do), wait for
// the loader/transition before gliding to the target.
window.addEventListener('load', () => {
    const hash = window.location.hash;
    if (!hash || hash === '#' || document.querySelector('.gallery-masonry')) return;

    let target = null;
    try {
        target = document.querySelector(hash);
    } catch {
        return;
    }
    if (!target) return;

    const delay = isTransitionMode ? 1000 : prefersReducedMotion ? 0 : 2400;
    window.setTimeout(() => {
        lenis.scrollTo(target, { duration: 1.2 });
    }, delay);
});

window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;

    isNavigating = false;
    document.documentElement.classList.remove('transition-mode');
    gsap.set('.page-transition', { y: 0 });
    if (hasLoader) gsap.set('.loader', { y: '-100%' });
    gsap.set('.hero-title span', { y: 0, opacity: 1 });
    setStatsImmediately();

    gsap.to('.page-transition', {
        y: '-100%',
        duration: 0.9,
        ease: 'power4.inOut',
        delay: 0.08,
    });
});

/* --------------------------------------------------------------------------
   Scroll reveals
   -------------------------------------------------------------------------- */

document.querySelectorAll('.reveal-paragraph').forEach((p) => {
    gsap.to(p, {
        opacity: 0.78,
        y: 0,
        duration: 1,
        ease: 'power3.out',
        scrollTrigger: {
            trigger: p,
            start: 'top 88%',
            toggleActions: 'play none none reverse',
        },
    });
});

document.querySelectorAll('.reveal-up').forEach((el) => {
    gsap.from(el, {
        y: 48,
        opacity: 0,
        duration: 0.9,
        ease: 'power3.out',
        scrollTrigger: {
            trigger: el,
            start: 'top 90%',
            toggleActions: 'play none none reverse',
        },
    });
});

if (document.querySelector('.about-milestones')) {
    gsap.from('.milestone-card', {
        y: 40,
        opacity: 0,
        duration: 0.8,
        stagger: 0.12,
        scrollTrigger: {
            trigger: '.about-milestones',
            start: 'top 84%',
        },
    });
}

if (document.querySelector('.moderator-img')) {
    gsap.from('.moderator-img', {
        scale: 1.15,
        filter: 'blur(10px)',
        duration: 1.4,
        ease: 'power2.out',
        scrollTrigger: {
            trigger: '.moderator-section',
            start: 'top 72%',
        },
    });
}

if (document.querySelector('.manifesto-visual img')) {
    gsap.from('.manifesto-visual img', {
        y: 60,
        opacity: 0,
        duration: 1.2,
        ease: 'power3.out',
        scrollTrigger: {
            trigger: '.manifesto-section',
            start: 'top 70%',
        },
    });
}

/* --------------------------------------------------------------------------
   Horizontal rail (What We Do)
   -------------------------------------------------------------------------- */

const rail = document.querySelector('.pin-wrap');
if (rail && window.innerWidth > 768 && !prefersReducedMotion) {
    const getScrollAmount = () => -(rail.scrollWidth - window.innerWidth + 100);

    const tween = gsap.to(rail, {
        x: getScrollAmount,
        duration: 3,
        ease: 'none',
    });

    ScrollTrigger.create({
        trigger: '.pin-wrap-container',
        start: 'top top',
        end: () => `+=${Math.abs(getScrollAmount())}`,
        pin: true,
        animation: tween,
        scrub: 1,
        invalidateOnRefresh: true,
    });
}

/* --------------------------------------------------------------------------
   Navigation behaviour
   -------------------------------------------------------------------------- */

const nav = document.querySelector('.nav');
if (nav) {
    window.addEventListener('scroll', () => {
        nav.classList.toggle('scrolled', window.scrollY > 50);
    }, { passive: true });
}

const menuToggle = document.querySelector('.menu-toggle');
const mobileMenu = document.querySelector('.mobile-menu');
const getMobileLinks = () =>
    document.querySelectorAll(
        '.mobile-nav-links > li > a, .mobile-auth-item > a, .mobile-auth__signout, .mobile-auth__profile'
    );

if (menuToggle && mobileMenu) {
    menuToggle.setAttribute('aria-expanded', 'false');

    const closeMobileMenu = () => {
        menuToggle.classList.remove('active');
        mobileMenu.classList.remove('active');
        menuToggle.setAttribute('aria-expanded', 'false');
        gsap.killTweensOf(getMobileLinks());
        gsap.to(getMobileLinks(), {
            y: '100%',
            duration: 0.3,
            ease: 'power3.in',
        });
        document.querySelectorAll('.mobile-dropdown.active').forEach((d) => d.classList.remove('active'));
        document.querySelectorAll('.mobile-nav-links.dropdown-open').forEach((ul) => ul.classList.remove('dropdown-open'));
    };

    menuToggle.addEventListener('click', () => {
        if (!mobileMenu.classList.contains('active')) {
            menuToggle.classList.add('active');
            mobileMenu.classList.add('active');
            menuToggle.setAttribute('aria-expanded', 'true');
            gsap.killTweensOf(getMobileLinks());
            gsap.to(getMobileLinks(), {
                y: 0,
                duration: 0.5,
                stagger: 0.08,
                ease: 'power3.out',
                delay: 0.15,
            });
        } else {
            closeMobileMenu();
        }
    });

    document.querySelectorAll('.mobile-nav-links > .mobile-dropdown > .mobile-dropdown-trigger').forEach((trigger) => {
        trigger.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const parentDropdown = trigger.closest('.mobile-dropdown');
            const navLinks = trigger.closest('.mobile-nav-links');
            if (!parentDropdown || !navLinks) return;

            const isOpening = !parentDropdown.classList.contains('active');
            parentDropdown.classList.toggle('active');
            if (isOpening) {
                navLinks.classList.add('dropdown-open');
            } else {
                navLinks.classList.remove('dropdown-open');
                parentDropdown.querySelectorAll('.mobile-dropdown.active').forEach((d) => d.classList.remove('active'));
            }
        });
    });

    document.querySelectorAll('.mobile-subdropdown > .mobile-dropdown-trigger').forEach((trigger) => {
        trigger.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const parentDropdown = trigger.closest('.mobile-dropdown');
            if (parentDropdown) parentDropdown.classList.toggle('active');
        });
    });

    mobileMenu.addEventListener('click', (e) => {
        if (e.target === mobileMenu || e.target.classList.contains('mobile-nav-links')) {
            document.querySelectorAll('.mobile-dropdown.active').forEach((d) => d.classList.remove('active'));
            document.querySelectorAll('.mobile-nav-links.dropdown-open').forEach((ul) => ul.classList.remove('dropdown-open'));
        }
    });

    // Delegate so auth links/buttons injected after load also close the menu.
    const mobileNavLinks = document.querySelector('.mobile-nav-links');
    mobileNavLinks?.addEventListener('click', (event) => {
        const target = event.target.closest('a:not(.mobile-dropdown-trigger), button[data-signout]');
        if (!target || !mobileNavLinks.contains(target)) return;
        closeMobileMenu();
    });

    window.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && mobileMenu.classList.contains('active')) closeMobileMenu();
    });
}

/* --------------------------------------------------------------------------
   Testimonial tabs
   -------------------------------------------------------------------------- */

document.querySelectorAll('[data-voices]').forEach((group) => {
    const people = group.querySelectorAll('[data-voice-target]');
    const panels = group.querySelectorAll('[data-voice-panel]');

    people.forEach((person) => {
        person.addEventListener('click', () => {
            const index = person.getAttribute('data-voice-target');
            people.forEach((p) => p.classList.toggle('active', p === person));
            panels.forEach((panel) => {
                panel.hidden = panel.getAttribute('data-voice-panel') !== index;
            });
        });
    });
});

/* --------------------------------------------------------------------------
   Committee tabs (former executives)
   -------------------------------------------------------------------------- */

document.querySelectorAll('[data-committee-tabs]').forEach((group) => {
    const buttons = group.querySelectorAll('[data-committee-target]');
    const panels = document.querySelectorAll('[data-committee-panel]');

    buttons.forEach((button) => {
        button.addEventListener('click', () => {
            const target = button.getAttribute('data-committee-target');
            buttons.forEach((b) => b.classList.toggle('active', b === button));
            panels.forEach((panel) => {
                panel.hidden = panel.getAttribute('data-committee-panel') !== target;
            });
        });
    });
});

/* --------------------------------------------------------------------------
   Filters (gallery + events)
   -------------------------------------------------------------------------- */

document.querySelectorAll('[data-filter-group]').forEach((group) => {
    const buttons = group.querySelectorAll('[data-filter]');
    const targetSelector = group.getAttribute('data-filter-target');
    const items = document.querySelectorAll(targetSelector);
    let run = 0;

    buttons.forEach((button) => {
        button.addEventListener('click', () => {
            const filter = button.getAttribute('data-filter');
            const matches = (item) =>
                filter === 'all' ||
                item.getAttribute('data-album') === filter ||
                item.getAttribute('data-category') === filter;

            buttons.forEach((b) => b.classList.toggle('active', b === button));

            // Events: fade the old set out, then bring the new set in with a
            // short stagger so the grid reflow is never a hard snap.
            if (targetSelector === '.event-card' && !prefersReducedMotion) {
                const current = ++run;
                const visible = Array.from(items).filter((item) => !item.hidden);

                gsap.killTweensOf(items);
                const swapEvents = () => {
                    items.forEach((item) => {
                        item.hidden = !matches(item);
                    });

                    const shown = Array.from(items).filter((item) => !item.hidden);
                    gsap.set(items, { clearProps: 'opacity,transform' });
                    if (!shown.length) return;
                    gsap.fromTo(
                        shown,
                        { opacity: 0, y: 14, scale: 0.985 },
                        {
                            opacity: 1,
                            y: 0,
                            scale: 1,
                            duration: 0.4,
                            ease: 'power3.out',
                            stagger: 0.045,
                            overwrite: true,
                            clearProps: 'opacity,transform',
                        },
                    );
                };

                if (!visible.length) {
                    swapEvents();
                } else {
                    gsap.to(visible, {
                        opacity: 0,
                        y: 10,
                        duration: 0.16,
                        ease: 'power2.in',
                        stagger: 0.012,
                        overwrite: true,
                        onComplete: () => {
                            if (current !== run) return;
                            swapEvents();
                        },
                    });
                }
            } else if (targetSelector === '.gallery-tile' && !prefersReducedMotion) {
                // Gallery: fade the masonry as one block, swap the set while it
                // is invisible, then ease it back in. Animating individual
                // column items makes the masonry jump, so the container moves.
                const current = ++run;
                const grid = items[0]?.closest('.gallery-masonry');

                if (grid) {
                    gsap.killTweensOf(grid);
                    gsap.to(grid, {
                        opacity: 0,
                        y: 8,
                        duration: 0.18,
                        ease: 'power2.in',
                        overwrite: true,
                        onComplete: () => {
                            if (current !== run) return;

                            items.forEach((item) => {
                                item.hidden = !matches(item);
                            });

                            gsap.fromTo(
                                grid,
                                { opacity: 0, y: 12 },
                                {
                                    opacity: 1,
                                    y: 0,
                                    duration: 0.45,
                                    ease: 'power3.out',
                                    overwrite: true,
                                    clearProps: 'opacity,transform',
                                },
                            );
                        },
                    });
                } else {
                    items.forEach((item) => {
                        item.hidden = !matches(item);
                    });
                }
            } else {
                items.forEach((item) => {
                    item.hidden = !matches(item);
                });
            }

            if (targetSelector === '.gallery-tile') {
                lenis.scrollTo(group, { offset: -20, duration: 0.8 });
            }
        });
    });
});

// Deep links from the home page (gallery.html#2nd-inif) open the matching album.
let initialFilter = '';
try {
    initialFilter = decodeURIComponent(window.location.hash.replace('#', ''));
} catch {
    initialFilter = '';
}
if (initialFilter) {
    const filterButton = document.querySelector(
        `[data-filter-group] [data-filter="${CSS.escape(initialFilter)}"]`,
    );
    if (filterButton) filterButton.click();
}

/* --------------------------------------------------------------------------
   Lightbox
   -------------------------------------------------------------------------- */

const lightbox = document.querySelector('[data-lightbox-root]');

if (lightbox) {
    const image = lightbox.querySelector('.lightbox__image');
    const caption = lightbox.querySelector('.lightbox__caption');
    const counter = lightbox.querySelector('.lightbox__counter');
    const closeButton = lightbox.querySelector('.lightbox__close');
    const prevButton = lightbox.querySelector('.lightbox__nav--prev');
    const nextButton = lightbox.querySelector('.lightbox__nav--next');

    let items = [];
    let current = 0;
    let navToken = 0;
    let isOpen = false;
    let opener = null;
    let motionTimeline = null;
    let stepTimeline = null;

    const isVisible = (el) => {
        if (!el) return false;
        if (el.hidden) return false;
        if (el.closest('[hidden]')) return false;
        return true;
    };

    const render = (item) => {
        image.src = item.getAttribute('data-full') || item.getAttribute('href');
        image.alt = item.getAttribute('data-caption') || '';
        caption.textContent = item.getAttribute('data-caption') || '';
        counter.textContent = `${String(current + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    };

    const preload = (src) =>
        new Promise((resolve) => {
            const preloaded = new Image();
            const done = () => {
                if (preloaded.decode) {
                    preloaded.decode().catch(() => {}).then(resolve);
                } else {
                    resolve();
                }
            };
            preloaded.onload = done;
            preloaded.onerror = resolve;
            preloaded.src = src;
        });

    const open = (element) => {
        items = Array.from(document.querySelectorAll('[data-lightbox]')).filter(isVisible);
        const index = items.indexOf(element);
        if (index === -1) return;
        current = index;
        isOpen = true;
        opener = element;
        navToken += 1;
        if (motionTimeline) {
            motionTimeline.kill();
            motionTimeline = null;
        }
        if (stepTimeline) {
            stepTimeline.kill();
            stepTimeline = null;
        }
        gsap.killTweensOf([lightbox, image, caption, counter, closeButton, prevButton, nextButton]);
        render(items[current]);
        lightbox.hidden = false;
        document.body.style.overflow = 'hidden';
        lenis.stop();
        closeButton.focus({ preventScroll: true });

        if (prefersReducedMotion) {
            motionTimeline = null;
            gsap.set([lightbox, image, caption, counter, closeButton, prevButton, nextButton], {
                clearProps: 'opacity,transform',
            });
            return;
        }

        motionTimeline = gsap.timeline({ defaults: { ease: 'power3.out' } })
            .fromTo(lightbox, { opacity: 0 }, { opacity: 1, duration: 0.4 })
            .fromTo(
                image,
                { opacity: 0, scale: 0.93, y: 26 },
                { opacity: 1, scale: 1, y: 0, duration: 0.65, clearProps: 'opacity,transform' },
                0.06,
            )
            .fromTo(
                [caption, counter],
                { opacity: 0, y: 10 },
                { opacity: 1, y: 0, duration: 0.45, stagger: 0.05, clearProps: 'opacity,transform' },
                0.26,
            )
            .fromTo(
                [closeButton, prevButton, nextButton],
                { opacity: 0 },
                { opacity: 1, duration: 0.4, stagger: 0.05, clearProps: 'opacity' },
                0.18,
            );
    };

    const hide = () => {
        motionTimeline = null;
        stepTimeline = null;
        lightbox.hidden = true;
        document.body.style.overflow = '';
        lenis.start();
        gsap.set([lightbox, image, caption, counter, closeButton, prevButton, nextButton], {
            clearProps: 'opacity,transform',
        });
        const returnTo = opener;
        opener = null;
        if (returnTo && document.contains(returnTo)) returnTo.focus({ preventScroll: true });
    };

    const close = () => {
        if (!isOpen) return;
        isOpen = false;
        navToken += 1;

        if (prefersReducedMotion) {
            hide();
            return;
        }

        if (motionTimeline) {
            motionTimeline.kill();
            motionTimeline = null;
        }
        if (stepTimeline) {
            stepTimeline.kill();
            stepTimeline = null;
        }
        gsap.killTweensOf([image, caption, counter]);
        motionTimeline = gsap.timeline({
            onComplete: () => {
                motionTimeline = null;
                hide();
            },
        })
            .to(lightbox, { opacity: 0, duration: 0.32, ease: 'power2.in' }, 0)
            .to(image, { opacity: 0, scale: 0.96, y: 12, duration: 0.3, ease: 'power2.in' }, 0);
    };

    const step = async (direction) => {
        if (!items.length || !isOpen) return;

        const token = ++navToken;
        const nextIndex = (current + direction + items.length) % items.length;
        const item = items[nextIndex];
        const src = item.getAttribute('data-full') || item.getAttribute('href');

        if (prefersReducedMotion) {
            current = nextIndex;
            render(item);
            return;
        }

        await preload(src);
        if (token !== navToken || !isOpen) return;
        current = nextIndex;

        const shift = direction * 54;
        if (stepTimeline) {
            stepTimeline.kill();
            stepTimeline = null;
        }
        gsap.killTweensOf([image, caption, counter]);
        stepTimeline = gsap.timeline({ defaults: { ease: 'power2.out' } })
            .to(image, { opacity: 0, x: -shift * 0.55, duration: 0.2, ease: 'power2.in' }, 0)
            .to(caption, { opacity: 0, y: -6, duration: 0.18, ease: 'power2.in' }, 0)
            .add(() => render(item))
            .fromTo(image, { opacity: 0, x: shift }, { opacity: 1, x: 0, duration: 0.45 }, 0.18)
            .fromTo(caption, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.35 }, 0.28)
            .fromTo(counter, { opacity: 0.2 }, { opacity: 1, duration: 0.35 }, 0.2)
            .set([image, caption], { clearProps: 'transform,opacity' });
    };

    document.querySelectorAll('[data-lightbox]').forEach((item) => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            open(item);
        });
    });

    closeButton.addEventListener('click', close);
    prevButton.addEventListener('click', () => step(-1));
    nextButton.addEventListener('click', () => step(1));
    lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) close();
    });

    window.addEventListener('keydown', (e) => {
        if (!isOpen) return;
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowLeft') step(-1);
        if (e.key === 'ArrowRight') step(1);
    });
}

/* --------------------------------------------------------------------------
   Mailto forms
   -------------------------------------------------------------------------- */

document.querySelectorAll('[data-mailto-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
        e.preventDefault();

        if (!form.reportValidity()) return;

        const data = new FormData(form);
        const lines = [];
        const status = form.querySelector('.form-status');

        if (form.hasAttribute('data-require-interests') && data.getAll('interests').length === 0) {
            if (status) status.textContent = 'Pick at least one discipline you are curious about.';
            return;
        }

        data.forEach((value, key) => {
            if (key === 'interests') return;
            if (typeof value === 'string' && value.trim()) {
                lines.push(`${key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}: ${value.trim()}`);
            }
        });

        const interests = data.getAll('interests');
        if (interests.length) lines.push(`Interests: ${interests.join(', ')}`);

        const subject = form.getAttribute('data-subject') || data.get('subject') || 'IAIT website enquiry';
        const body = `${lines.join('\n')}\n\nSent from the IAIT website.`;
        const mailto = `mailto:contact@iaitorg.info?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

        if (status) status.textContent = 'Opening your email app. Press send there to deliver the message.';
        window.location.href = mailto;
    });
});

/* --------------------------------------------------------------------------
   Discipline flip cards
   -------------------------------------------------------------------------- */

document.querySelectorAll('.discipline-card[role="button"]').forEach((card) => {
    const inner = card.querySelector('.discipline-card__inner');
    const front = card.querySelector('.discipline-card__face--front');
    const back = card.querySelector('.discipline-card__face--back');
    const title = card.querySelector('.discipline-card__copy h3')?.textContent.trim() || 'Discipline';

    if (!inner || !front || !back) return;

    let flipped = false;
    let animating = false;

    back.hidden = true;

    const swap = (next) => {
        flipped = next;
        front.hidden = next;
        back.hidden = !next;
        card.classList.toggle('is-flipped', next);
        card.setAttribute('aria-expanded', String(next));
        card.setAttribute('aria-label', `${title}: ${next ? 'hide' : 'show'} details`);
        front.setAttribute('aria-hidden', String(next));
        back.setAttribute('aria-hidden', String(!next));
    };

    const flip = (next) => {
        if (animating || next === flipped) return;

        if (prefersReducedMotion) {
            swap(next);
            return;
        }

        animating = true;
        const outgoing = next ? front : back;
        const incoming = next ? back : front;

        outgoing.hidden = false;
        incoming.hidden = true;

        gsap.timeline({
            defaults: { duration: 0.28, ease: 'power2.in' },
            onComplete: () => {
                gsap.set(inner, { clearProps: 'transform' });
                animating = false;
            },
        })
            .fromTo(inner, { rotationY: 0 }, { rotationY: 90 })
            .add(() => {
                swap(next);
                gsap.set(inner, { rotationY: -90 });
            })
            .to(inner, { rotationY: 0, duration: 0.32, ease: 'power2.out' });
    };

    card.addEventListener('click', () => flip(!flipped));

    card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            flip(!flipped);
        } else if (event.key === 'Escape') {
            flip(false);
        }
    });
});

/* --------------------------------------------------------------------------
   Map
   -------------------------------------------------------------------------- */

const mapSection = document.querySelector('.location-section');
const mapOverlay = document.querySelector('.location-overlay');
const mapIframe = mapSection ? mapSection.querySelector('iframe') : null;

if (mapSection && mapOverlay && mapIframe) {
    const loadMap = () => {
        if (!mapIframe.src || mapIframe.src === 'about:blank' || mapIframe.src === window.location.href) {
            const dataSrc = mapIframe.getAttribute('data-src');
            if (dataSrc) mapIframe.src = dataSrc;
        }
    };

    const mapObserver = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting) {
            loadMap();
            mapObserver.disconnect();
        }
    }, { rootMargin: '800px 0px' });

    mapObserver.observe(mapSection);

    mapOverlay.addEventListener('click', () => {
        loadMap();
        mapOverlay.classList.add('hidden');
        if (cursor) cursor.style.opacity = '0';
        if (follower) follower.style.opacity = '0';
    });

    mapSection.addEventListener('mouseleave', () => {
        mapOverlay.classList.remove('hidden');
        if (cursor) cursor.style.opacity = '1';
        if (follower) follower.style.opacity = '1';
    });
}

/* --------------------------------------------------------------------------
   Image fade-in
   -------------------------------------------------------------------------- */

function initGalleryProgressiveLoad() {
    const images = Array.from(document.querySelectorAll('.gallery-masonry img[data-src]'));
    if (!images.length) return;

    const MAX_PARALLEL = 4;
    const queue = [];
    let active = 0;

    const pump = () => {
        while (active < MAX_PARALLEL && queue.length) {
            const img = queue.shift();
            const tile = img.closest('.gallery-tile');
            active += 1;

            const finish = () => {
                active -= 1;
                pump();
            };
            const reveal = () => {
                tile?.classList.add('is-loaded');
                finish();
            };

            img.addEventListener(
                'load',
                () => {
                    if (img.decode) {
                        img.decode().catch(() => {}).then(reveal);
                    } else {
                        reveal();
                    }
                },
                { once: true },
            );
            img.addEventListener('error', reveal, { once: true });

            img.src = img.dataset.src;
            img.removeAttribute('data-src');
        }
    };

    const enqueue = (img) => {
        if (img.dataset.queued) return;
        img.dataset.queued = 'true';
        queue.push(img);
        pump();
    };

    if (!('IntersectionObserver' in window)) {
        images.forEach(enqueue);
        return;
    }

    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                observer.unobserve(entry.target);
                enqueue(entry.target);
            });
        },
        { rootMargin: '600px 0px' },
    );

    images.forEach((img) => observer.observe(img));
}

function initImageFadeIn() {
    document.querySelectorAll('img').forEach((img) => {
        if (img.complete && !img.hasAttribute('data-src')) img.classList.add('loaded');
    });

    document.addEventListener('load', (e) => {
        if (e.target.tagName === 'IMG') e.target.classList.add('loaded');
    }, true);
}

initGalleryProgressiveLoad();
initImageFadeIn();

/* Acid motion: hazard strips crawl and the hollow word flickers on GSAP. */
function initAcidMotion() {
    if (prefersReducedMotion) return;

    const strips = [...document.querySelectorAll('.section-separator')];
    const plate = document.querySelector('.hero.home-hero .hero-title');

    // Each rail is a full period wider than the screen, so a plain
    // background-position loop has no visible seam and no cut first stripe.
    strips.forEach((strip) => {
        gsap.fromTo(
            strip,
            { backgroundPosition: '0px 0' },
            {
                backgroundPosition: '73.54px 0',
                duration: 1.15,
                ease: 'none',
                repeat: -1,
            },
        );
    });

    if (plate) {
        const state = { x: 0 };
        gsap.to(state, {
            x: 28.28,
            duration: 0.5,
            ease: 'none',
            repeat: -1,
            onUpdate: () => {
                plate.style.setProperty('--hazard-x', `${state.x}px`);
            },
        });
    }

    const glyphs = [...document.querySelectorAll('.hero-title .highlight i')];
    if (!glyphs.length) return;

    const flicker = () => {
        const count = 1 + Math.floor(Math.random() * 3);
        const pool = [...glyphs].sort(() => Math.random() - 0.5).slice(0, count);
        const fill = () => pool.forEach((glyph) => glyph.classList.add('is-filled'));
        const clear = () => pool.forEach((glyph) => glyph.classList.remove('is-filled'));

        fill();

        if (Math.random() < 0.65) {
            // A quick double blink reads more like a failing illuminated sign.
            gsap.delayedCall(0.06 + Math.random() * 0.04, () => {
                clear();
                gsap.delayedCall(0.035 + Math.random() * 0.03, () => {
                    fill();
                    gsap.delayedCall(0.1 + Math.random() * 0.08, () => {
                        clear();
                        if (Math.random() < 0.45) {
                            gsap.delayedCall(0.04, () => {
                                fill();
                                gsap.delayedCall(0.07 + Math.random() * 0.05, clear);
                            });
                        }
                    });
                });
            });
        } else {
            gsap.delayedCall(0.09 + Math.random() * 0.07, clear);
        }

        gsap.delayedCall(0.75 + Math.random() * 2.2, flicker);
    };

    gsap.delayedCall(2.2, flicker);
}

initAcidMotion();
