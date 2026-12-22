import destinations from '../data/destinations.json' with { type: 'json' };
import { read, write } from './storage.js';
import { initLandingMotion } from './animations.js';
import { saveFavorite, subscribeNewsletter } from './runtime.js';

const $$ = (q, root = document) => [...root.querySelectorAll(q)], one = (q, root = document) => root.querySelector(q);
const page = (name, query = '') => `pages/${name}${query}`;
const normalizePlaceName = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let transitionDark = read().theme === 'dark', oceanThemeController = null;

function playBackgroundVideo(video) {
    video.play().catch(error => {
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') {
            console.warn(`Background video could not start (${video.className}).`, error);
        }
    });
}

function initOceanScene(startDark) {
    const hero = one('.ocean-hero'), day = one('.ocean-video'), moon = one('.moon-video');
    const stars = one('.night-sky-video'), meteors = one('.meteor-video');
    if (!hero || !day || !moon || !stars || !meteors) return;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let isVisible = false;
    const pauseNightVideos = () => {
        stars.pause();
        meteors.pause();
        moon.pause();
    };
    const syncPlayback = () => {
        const shouldPlay = isVisible && !document.hidden && !reducedMotion.matches;
        day.autoplay = shouldPlay;
        if (!shouldPlay) {
            day.pause();
            pauseNightVideos();
            return;
        }
        playBackgroundVideo(day);
        if (hero.classList.contains('is-night')) {
            stars.playbackRate = 1;
            meteors.playbackRate = 1;
            playBackgroundVideo(stars);
            playBackgroundVideo(meteors);
            playBackgroundVideo(moon);
        } else {
            pauseNightVideos();
        }
    };
    const observer = new IntersectionObserver(([entry]) => {
        isVisible = entry.isIntersecting;
        syncPlayback();
    });
    observer.observe(hero);
    reducedMotion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    if (startDark) hero.classList.add('is-night');
    return dark => {
        hero.classList.toggle('is-night', dark);
        syncPlayback();
    };
}

function initSignatureBackground() {
    const video = one('.signature-video');
    if (!video) return;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const section = video.closest('.signature-journey');
    if (!section) return;
    let isVisible = false;
    const syncPlayback = () => {
        video.autoplay = !reducedMotion.matches && !document.hidden && isVisible;
        if (video.autoplay) playBackgroundVideo(video);
        else video.pause();
    };
    const observer = new IntersectionObserver(([entry]) => {
        isVisible = entry.isIntersecting;
        syncPlayback();
    }, { rootMargin: '160px 0px' });
    observer.observe(section);
    syncPlayback();
    reducedMotion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
}

function initWhyCarousel() {
    const section = one('.why-section');
    const track = one('.benefit-list', section);
    const slides = $$('.benefit', track);
    if (!section || !track || !slides.length) return;

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let active = 0;
    let timer;
    let isVisible = false;
    const renderSlide = index => {
        if (index === active) return;
        const previous = active;
        active = (index + slides.length) % slides.length;
        slides.forEach((slide, slideIndex) => {
            slide.setAttribute('aria-hidden', String(slideIndex !== active));
            slide.classList.remove('is-entering', 'is-leaving');
        });
        slides[previous].classList.add('is-leaving');
        slides[active].classList.add('is-entering');
    };
    const stopAutoplay = () => {
        clearInterval(timer);
        timer = undefined;
    };
    const syncAutoplay = () => {
        stopAutoplay();
        if (!isVisible || document.hidden || reducedMotion.matches) return;
        timer = setInterval(() => renderSlide(active + 1), 4200);
    };

    slides.forEach(slide => slide.addEventListener('animationend', () => {
        slide.classList.remove('is-entering', 'is-leaving');
    }));
    document.addEventListener('visibilitychange', syncAutoplay);
    reducedMotion.addEventListener('change', syncAutoplay);

    const observer = new IntersectionObserver(([entry]) => {
        const becameVisible = entry.isIntersecting && !isVisible;
        isVisible = entry.isIntersecting;
        if (becameVisible && !reducedMotion.matches) renderSlide(active + 1);
        syncAutoplay();
    });
    observer.observe(section);
}

function initSaleCountdown() {
    const countdown = one('.sale-countdown');
    if (!countdown) return;

    const expiresAt = Date.parse(countdown.dataset.expiresAt);
    const label = one('.sale-countdown-label', countdown);
    const values = $$('.sale-countdown-value', countdown);
    let timer;
    const updateCountdown = () => {
        const remaining = expiresAt - Date.now();
        if (remaining <= 0) {
            label.textContent = 'OFFER ENDED';
            values.forEach(value => { value.textContent = '00' });
            clearInterval(timer);
            return;
        }
        const units = [
            Math.floor(remaining / 86400000),
            Math.floor(remaining / 3600000) % 24,
            Math.floor(remaining / 60000) % 60,
            Math.floor(remaining / 1000) % 60,
        ];
        values.forEach((value, index) => {
            value.textContent = String(units[index]).padStart(index === 0 ? 1 : 2, '0');
        });
    };

    updateCountdown();
    if (expiresAt > Date.now()) timer = setInterval(updateCountdown, 1000);
}

function initExperienceRoad() {
    const section = one('.experience-section');
    const video = one('.experience-road-video');
    const source = one('.experience-road-video source');
    if (!section || !video || !source) return;

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let isVisible = false;
    let sourceLoaded = false;
    const syncPlayback = () => {
        if (reducedMotion.matches || !isVisible || document.hidden) {
            video.pause();
            return;
        }
        if (!sourceLoaded) {
            source.src = source.dataset.src;
            sourceLoaded = true;
            video.load();
        }
        playBackgroundVideo(video);
    };
    const observer = new IntersectionObserver(([entry]) => {
        isVisible = entry.isIntersecting;
        syncPlayback();
    }, {rootMargin: '240px 0px'});

    observer.observe(section);
    reducedMotion.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
}

function initExperienceConnectors() {
    const route = one('.journey-route');
    const stops = $$('.journey-stop', route);
    if (!route || stops.length < 2) return;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('journey-connectors');
    svg.setAttribute('aria-hidden', 'true');

    const arrows = [];
    const paths = stops.slice(0, -1).map((_, index) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.classList.add('journey-connector');
        path.setAttribute('pathLength', '1');
        svg.append(path);
        const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        arrow.classList.add('journey-connector-arrow');
        arrow.setAttribute('d', 'M -7 -5 L 0 0 L -7 5');
        arrow.style.opacity = '0';
        svg.append(arrow);
        arrows.push(arrow);
        return path;
    });
    route.prepend(svg);

    let scrollFrame = 0;
    const updateProgress = () => {
        scrollFrame = 0;
        const scrollY = window.scrollY;
        const viewportHeight = window.innerHeight;
        stops.slice(0, -1).forEach((stop, index) => {
            const next = stops[index + 1];
            const startY = stop.getBoundingClientRect().top + scrollY + stop.offsetHeight * .42;
            const endY = next.getBoundingClientRect().top + scrollY - 8;
            const startScroll = startY - viewportHeight * .75;
            const endScroll = endY - viewportHeight * .45;
            const progress = Math.max(0, Math.min(1, (scrollY - startScroll) / (endScroll - startScroll)));
            paths[index].style.strokeDashoffset = String(1 - progress);
            const length = paths[index].getTotalLength();
            const point = paths[index].getPointAtLength(length * progress);
            const previous = paths[index].getPointAtLength(Math.max(0, length * progress - 1));
            const angle = Math.atan2(point.y - previous.y, point.x - previous.x) * 180 / Math.PI;
            arrows[index].setAttribute('transform', `translate(${point.x} ${point.y}) rotate(${angle})`);
            arrows[index].style.opacity = progress > 0 ? '1' : '0';
        });
    };
    const requestProgressUpdate = () => {
        if (!scrollFrame) scrollFrame = window.requestAnimationFrame(updateProgress);
    };

    const updatePaths = () => {
        const routeRect = route.getBoundingClientRect();
        svg.setAttribute('viewBox', `0 0 ${route.clientWidth} ${route.scrollHeight}`);
        svg.setAttribute('width', route.clientWidth);
        svg.setAttribute('height', route.scrollHeight);
        stops.slice(0, -1).forEach((stop, index) => {
            const next = stops[index + 1];
            const currentRect = stop.getBoundingClientRect();
            const nextRect = next.getBoundingClientRect();
            const direction = index % 2 === 0 ? -1 : 1;
            const startX = (direction < 0 ? currentRect.left : currentRect.right) - routeRect.left;
            const startY = currentRect.top - routeRect.top + currentRect.height * .42;
            const endX = (nextRect.left + nextRect.width * .5) - routeRect.left;
            const endY = nextRect.top - routeRect.top - 8;
            const curve = Math.min(110, route.clientWidth * .22);
            paths[index].setAttribute('d', `M ${startX} ${startY} C ${startX + direction * curve} ${startY + 36}, ${endX - direction * curve} ${endY - 90}, ${endX} ${endY}`);
        });
        requestProgressUpdate();
    };

    const resizeObserver = new ResizeObserver(updatePaths);
    resizeObserver.observe(route);
    stops.forEach(stop => resizeObserver.observe(stop));
    window.addEventListener('resize', updatePaths);
    window.addEventListener('scroll', requestProgressUpdate, { passive: true });
    updatePaths();
}

function scrollLandingTarget(hash, behavior = 'smooth') {
    const section = document.getElementById(hash.replace(/^#/, ''));
    if (!section) return;
    const scrollBehavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : behavior;
    if (section.id === 'top' || section.id === 'hero') {
        window.scrollTo({ top: 0, behavior: scrollBehavior });
        return;
    }

    const targetSelector = {
        about: '.feeling-copy',
        experiences: '.experience-section',
        testimonials: '.testimonial-lead',
    }[section.id] || '.section-heading';
    const target = section.id === 'search' || section.id === 'contact' ? section : section.querySelector(targetSelector) || section;
    if (target.classList.contains('reveal')) target.classList.add('is-visible');
    const navOffset = innerWidth <= 760 ? 64 : 72;
    const targetGap = section.id === 'search' || section.id === 'contact' || section.id === 'experiences' ? 0 : 18;
    const top = window.scrollY + target.getBoundingClientRect().top - navOffset - targetGap;
    window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
}

function initHomeInteractions() {
    document.body.classList.toggle('dark', transitionDark);
    const localData = read();
    const signedInUser = localData.users.find(user => user.email === localData.currentUser);
    if (signedInUser) {
        const accountLink = one('.landing-nav .login-link');
        if (accountLink) { accountLink.href = page('dashboard.html'); accountLink.textContent = 'My account'; }
        const mobileAccount = one('.mobile-account-links');
        const mobileLogin = one('.mobile-login-link');
        const mobileSignup = one('.mobile-signup-link');
        if (mobileLogin) { mobileLogin.href = page('dashboard.html'); mobileLogin.textContent = 'My account'; mobileLogin.classList.remove('mobile-login-link'); }
        if (mobileSignup) mobileSignup.remove();
        const joinLink = one('.landing-footer .footer-links a[href$="register.html"]');
        if (joinLink) { joinLink.href = page('profile.html'); joinLink.textContent = 'Your profile'; }
    }
    bindLanding();
    initLandingMotion();
    if (location.hash) requestAnimationFrame(() => scrollLandingTarget(location.hash, 'instant'));
}
function bindLanding() {
    const menu = one('#landing-menu'), toggle = one('.mobile-toggle');
    const closeMenu = restoreFocus => {
        if (!menu || !toggle) return;
        menu.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-label', 'Open menu');
        if (restoreFocus) toggle.focus();
    };
    toggle?.addEventListener('click', () => {
        const open = menu.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && menu?.classList.contains('open')) closeMenu(true);
    });
    document.addEventListener('pointerdown', event => {
        if (menu?.classList.contains('open') && !menu.contains(event.target) && !toggle.contains(event.target)) closeMenu(false);
    });
    $$('a[href*="#"]').forEach(a => a.addEventListener('click', event => {
        const href = a.getAttribute('href');
        let hash = href;
        if (!href?.startsWith('#')) {
            const target = new URL(a.href, location.href);
            if (target.origin !== location.origin || target.pathname !== location.pathname || !target.hash) {
                closeMenu(false);
                return;
            }
            hash = target.hash;
        }
        if (!hash) {
            closeMenu(false);
            return;
        }
        event.preventDefault();
        closeMenu(false);
        history.pushState(null, '', `${location.pathname}${hash}`);
        scrollLandingTarget(hash, 'smooth');
    }));
    window.addEventListener('popstate', () => scrollLandingTarget(location.hash, 'instant'));
    initWhyCarousel();
    initSaleCountdown();
    initExperienceRoad();
    initExperienceConnectors();
    initSignatureBackground();
    oceanThemeController = initOceanScene(transitionDark);
    $$('.theme-toggle').forEach(b => b.addEventListener('click', () => { transitionDark = !transitionDark; document.body.classList.toggle('dark', transitionDark); write({ theme: transitionDark ? 'dark' : 'light' }); oceanThemeController?.(transitionDark) }));
    const form = one('.landing-search');
    const checkIn = one('#landing-start', form), checkOut = one('#landing-end', form);
    const searchFeedback = one('#landing-search-feedback', form);
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    checkIn.min = today.toISOString().slice(0, 10);
    const syncDateConstraints = () => {
        checkOut.min = checkIn.value;
    };
    const validateSearchDates = () => {
        [checkIn, checkOut].forEach(field => field.removeAttribute('aria-invalid'));
        searchFeedback.hidden = true;
        searchFeedback.textContent = '';
        let invalidField = null, message = '';
        if (checkOut.value && !checkIn.value) {
            invalidField = checkIn;
            message = 'Choose a check-in date as well.';
        } else if (checkIn.value && !checkOut.value) {
            invalidField = checkOut;
            message = 'Choose a check-out date as well.';
        } else if (checkIn.value && checkIn.value < checkIn.min) {
            invalidField = checkIn;
            message = 'Check-in cannot be in the past.';
        } else if (checkIn.value && checkOut.value && checkOut.value <= checkIn.value) {
            invalidField = checkOut;
            message = 'Check-out must be after check-in.';
        }
        if (invalidField) {
            invalidField.setAttribute('aria-invalid', 'true');
            searchFeedback.textContent = message;
            searchFeedback.hidden = false;
            invalidField.focus();
            return false;
        }
        return true;
    };
    checkIn.addEventListener('change', syncDateConstraints);
    checkOut.addEventListener('change', syncDateConstraints);
    form.addEventListener('submit', event => {
        event.preventDefault();
        syncDateConstraints();
        if (!validateSearchDates()) return;
        const searchData = new FormData(form);
        const query = normalizePlaceName(searchData.get('destination'));
        const destination = destinations.find(item => [item.name, item.country]
            .some(name => normalizePlaceName(name) === query));
        if (destination) searchData.set('destination', destination.name);
        location.href = page('search-results.html', '?' + new URLSearchParams(searchData));
    });
    $$('.place-favorite').forEach(b => { const id = b.dataset.fav; const paint = () => { const yes = read().favorites.includes(id); b.textContent = yes ? '♥' : '♡'; b.setAttribute('aria-pressed', String(yes)) }; paint(); b.addEventListener('click', async () => { const saved = !read().favorites.includes(id); try { await saveFavorite(id, saved); paint(); toast(saved ? 'Saved to favourites.' : 'Removed from favourites.') } catch (error) { toast(error.message,'error') } }) });
    $$('.landing-newsletter').forEach(f => f.addEventListener('submit', async e => { e.preventDefault(); const feedback = f.parentElement.querySelector('.newsletter-feedback'), button = f.querySelector('button'), email = String(new FormData(f).get('email') || '').trim().toLowerCase(); button.disabled = true; feedback.classList.remove('is-success', 'is-error'); feedback.textContent = 'Saving your subscription…'; try { await subscribeNewsletter(email); feedback.textContent = 'Thank you — your subscription has been saved.'; feedback.classList.add('is-success'); f.reset() } catch (error) { feedback.textContent = error.message; feedback.classList.add('is-error') } finally { button.disabled = false } }));
    one('.back-top').addEventListener('click', () => window.scrollTo({
        top: 0,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    }));
    const backTop = one('.back-top');
    const footerAction = one('.landing-footer .footer-bottom a');
    let backTopFrame = 0;
    const updateBackTop = () => {
        backTopFrame = 0;
        const beforeFooterAction = !footerAction || footerAction.getBoundingClientRect().top > window.innerHeight + 80;
        backTop.classList.toggle('visible', window.scrollY > 650 && beforeFooterAction);
    };
    window.addEventListener('scroll', () => {
        if (!backTopFrame) backTopFrame = requestAnimationFrame(updateBackTop);
    }, { passive: true });
    updateBackTop();
    if (footerAction) {
        const footerObserver = new IntersectionObserver(([entry]) => {
            backTop.classList.toggle('near-footer', entry.isIntersecting);
        }, { rootMargin: '0px 0px 80px 0px' });
        footerObserver.observe(footerAction);
    }
    const slides = $$('.testimonial-slide'), dots = $$('.slider-dot'), stage = one('.testimonial-stage');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let active = 0, autoplayTimer, resumeTimer, wheelEndTimer, wheelDeltaX = 0, wheelGestureLocked = false, isPointerDown = false, activePointerId = null, pointerStartX = null, stageVisible = false;
    const renderSlide = n => {
        active = (n + slides.length) % slides.length;
        slides.forEach((slide, index) => {
            slide.classList.toggle('active', index === active);
            slide.setAttribute('aria-hidden', String(index !== active));
        });
        dots.forEach((dot, index) => {
            dot.classList.toggle('active', index === active);
            dot.setAttribute('aria-pressed', String(index === active));
        });
    };
    const canAutoplay = () => stageVisible && !document.hidden && !reducedMotion.matches;
    const clearAutoplay = () => {
        clearTimeout(autoplayTimer);
        clearInterval(autoplayTimer);
        clearTimeout(resumeTimer);
        autoplayTimer = resumeTimer = undefined;
    };
    const scheduleAutoplay = (delay = 3000) => {
        clearAutoplay();
        if (!canAutoplay()) return;
        resumeTimer = setTimeout(() => {
            resumeTimer = undefined;
            if (!canAutoplay()) return;
            renderSlide(active + 1);
            autoplayTimer = setInterval(() => renderSlide(active + 1), 4500);
        }, Math.max(delay, 1));
    };
    const moveSlide = step => { renderSlide(active + step); scheduleAutoplay() };
    dots.forEach((dot, index) => dot.addEventListener('click', () => {
        renderSlide(index);
        scheduleAutoplay();
    }));
    stage.addEventListener('wheel', event => {
        if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
        if (event.cancelable) event.preventDefault();
        clearAutoplay();
        wheelDeltaX += event.deltaX * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? stage.clientWidth : 1);
        if (!wheelGestureLocked && Math.abs(wheelDeltaX) >= 40) {
            renderSlide(active + (wheelDeltaX > 0 ? 1 : -1));
            wheelGestureLocked = true;
        }
        clearTimeout(wheelEndTimer);
        wheelEndTimer = setTimeout(() => {
            wheelDeltaX = 0;
            wheelGestureLocked = false;
            scheduleAutoplay();
        }, 220);
    }, { passive: false });
    stage.addEventListener('pointerdown', event => {
        if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)
            || (event.target instanceof Element && event.target.closest('.slider-dot'))) return;
        isPointerDown = true;
        activePointerId = event.pointerId;
        pointerStartX = event.clientX;
        clearAutoplay();
        if (stage.setPointerCapture) stage.setPointerCapture(event.pointerId);
    });
    const releasePointer = (event, cancelled = false) => {
        if (!isPointerDown || event.pointerId !== activePointerId) return;
        if (pointerStartX !== null && !cancelled) {
            const distance = event.clientX - pointerStartX;
            if (Math.abs(distance) > 45) renderSlide(active + (distance < 0 ? 1 : -1));
        }
        pointerStartX = null;
        isPointerDown = false;
        activePointerId = null;
        scheduleAutoplay();
    };
    window.addEventListener('pointerup', event => releasePointer(event));
    window.addEventListener('pointercancel', event => releasePointer(event, true));
    stage.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); moveSlide(-1) }
        if (event.key === 'ArrowRight') { event.preventDefault(); moveSlide(1) }
    });
    document.addEventListener('visibilitychange', () => scheduleAutoplay());
    reducedMotion.addEventListener('change', () => scheduleAutoplay());
    const stageObserver = new IntersectionObserver(([entry]) => {
        stageVisible = entry.isIntersecting;
        scheduleAutoplay();
    }, { threshold: .2 });
    stageObserver.observe(stage);
    stage.setAttribute('tabindex', '0');
}
function toast(text, type = 'success') { const el = one('.toast'); el.textContent = text; el.classList.toggle('is-error', type === 'error'); el.classList.add('show'); clearTimeout(el.dismissTimer); el.dismissTimer = setTimeout(() => el.classList.remove('show'), 3200) }
export { initHomeInteractions };
