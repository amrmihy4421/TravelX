import destinations from '../data/destinations.json' with { type: 'json' }; import trips from '../data/trips.json' with { type: 'json' }; import { read, write, activeUser } from './storage.js';
import { authenticate, bootstrapTravelX, calculateBookingTotals, cancelBooking, completePasswordReset, createBooking, deleteBooking, formatCurrency, refreshAccountSnapshot, saveFavorite, sendPasswordReset, subscribeNewsletter, updateAccountProfile, updateBooking } from './runtime.js';
import { initJourneyGlobe } from './globe.js?v=earth-3d-20261114-v2';

let initBookingsInteractions, revealObserver;
bootstrapTravelX().catch(error => {
    if (location.pathname.split('/').pop() !== 'destinations.html') throw error;
    console.error('TravelX account bootstrap failed; destination filters remain available:', error);
    return read();
}).then(() => {
    initBookingsInteractions = initEditableBookingsInteractions;
    const path = location.pathname, inPages = /\/pages\//.test(path), root = inPages ? '../' : './', pageName = path.split('/').pop() || 'index.html';
    const img = (id, w = 900) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=82`;
    const iconSprite = inPages ? '../assets/icons.svg' : 'assets/icons.svg';
    const icon = name => `<svg class="icon" aria-hidden="true" focusable="false"><use href="${iconSprite}#${name}"></use></svg>`;
    const link = (p) => p === 'index.html' || p.startsWith('index.html#') ? root + '../' + p : root + 'pages/' + p;
    const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
    const data = read(); document.body.classList.toggle('dark', data.theme === 'dark');
    function avatarSource(value) { return String(value || '').startsWith('data:image/') ? value : img(value || 'photo-1534528741775-53994a69daeb', 180) }
    function configureImageFallbacks() {
        const fallback = inPages ? '../assets/images/travelx-difference-sunset.png' : 'assets/images/travelx-difference-sunset.png';
        $$('img').forEach(image => {
            image.removeAttribute('onerror');
            image.style.removeProperty('display');
            image.classList.remove('image-failed');
            if (!image.getAttribute('data-fallback-ready')) {
                image.setAttribute('data-fallback-ready', 'true');
                image.addEventListener('load', () => {
                    image.closest('.card-image, .trip-gallery, .gallery, .booking-row, .place-image')?.classList.remove('image-loading');
                });
                image.addEventListener('error', () => {
                    image.closest('.card-image, .trip-gallery, .gallery, .booking-row, .place-image')?.classList.remove('image-loading');
                    if (image.getAttribute('src') !== fallback) {
                        image.src = fallback;
                    } else {
                        image.classList.add('image-failed');
                    }
                });
                if (!image.complete) image.closest('.card-image, .trip-gallery, .gallery, .booking-row, .place-image')?.classList.add('image-loading');
            }
        });
    }
    function initializePageInteractions() {
        document.body.classList.toggle('account-shell', ['dashboard.html', 'bookings.html', 'favorites.html', 'journeys.html', 'profile.html'].includes(pageName));
        const user = activeUser();
        if (user) {
            $$('.account-identity strong').forEach(node => { node.textContent = user.name || 'My account'; });
            $$('.account-avatar').forEach(node => { node.src = avatarSource(user.avatar); node.hidden = false; });
        }
        $$('.account-chip').forEach(account => {
            account.href = link(user ? 'profile.html' : 'login.html');
            account.setAttribute('aria-label', user ? `Profile for ${user.name || 'My account'}` : 'Log in');
            const label = account.querySelector('span');
            if (label) label.textContent = user ? user.name || 'My account' : 'Log in';
            const avatar = account.querySelector('.account-avatar');
            if (avatar) {
                avatar.hidden = !user;
                if (!user) avatar.removeAttribute('src');
            }
            const guestIcon = account.querySelector('.guest-login-icon');
            if (guestIcon) guestIcon.hidden = Boolean(user);
        });
        wireShared();
        wireNavigation();
        configureImageFallbacks();
    }
    function toast(msg, type = 'success') { const t = $('.toast'); if (!t) return; t.textContent = msg; t.classList.toggle('is-error', type === 'error'); t.classList.add('show'); clearTimeout(t.dismissTimer); t.dismissTimer = setTimeout(() => t.classList.remove('show'), 3200) }
    function clearToast() { const t = $('.toast'); if (!t) return; clearTimeout(t.dismissTimer); t.dismissTimer = null; t.textContent = ''; t.classList.remove('show', 'is-error'); }
    function formFeedback(element, message, type = 'success') { if (!element) return; element.textContent = message; element.classList.toggle('is-success', Boolean(message) && type === 'success'); element.classList.toggle('is-error', Boolean(message) && type === 'error') }
    function validateForm(form, { confirmPasswords = false } = {}) {
        form.querySelectorAll('[aria-invalid="true"]').forEach(field => field.removeAttribute('aria-invalid'));
        form.querySelectorAll('.form-validation-error').forEach(message => message.remove());

        const fields = [...form.elements].filter(field =>
            field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement
        );
        for (const field of fields) {
            if (field.disabled || ['button', 'submit', 'reset', 'file'].includes(field.type)) continue;
            const value = String(field.value || '').trim();
            if (field.required && !value) {
                const messages = {
                    email: 'Enter your email address.',
                    name: 'Enter your name.',
                    password: 'Enter your password.',
                    date: 'Choose a travel date.',
                    phone: 'Enter a phone number.',
                    guests: 'Choose the number of travellers.'
                };
                return { field, message: messages[field.name] || 'Complete this field.' };
            }
            if (!value) continue;
            if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                return { field, message: 'Enter a valid email address.' };
            }
            if (field.minLength > 0 && value.length < field.minLength) {
                return { field, message: `Use at least ${field.minLength} characters.` };
            }
            if (field.maxLength > 0 && value.length > field.maxLength) {
                return { field, message: `Use no more than ${field.maxLength} characters.` };
            }
            if (field.type === 'number') {
                const number = Number(value);
                if (!Number.isFinite(number) || (field.min !== '' && number < Number(field.min)) || (field.max !== '' && number > Number(field.max))) {
                    return { field, message: `Enter a number between ${field.min || 'the minimum'} and ${field.max || 'the maximum'}.` };
                }
            }
            if (field.type === 'date') {
                if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return { field, message: 'Enter a valid date.' };
                if (field.min && value < field.min) return { field, message: 'Choose a date that is not in the past.' };
                if (field.max && value > field.max) return { field, message: 'Choose a date that is not in the future.' };
            }
        }

        if (confirmPasswords && form.elements.password?.value !== form.elements.confirm?.value) {
            return { field: form.elements.confirm, message: 'The passwords do not match.' };
        }
        return null;
    }
    function showFormValidation(form, validation, feedback) {
        if (!validation) return;
        clearToast();
        validation.field?.setAttribute('aria-invalid', 'true');
        if (feedback) {
            feedback.hidden = false;
            formFeedback(feedback, validation.message, 'error');
        } else {
            const message = document.createElement('p');
            message.className = 'form-validation-error';
            message.setAttribute('role', 'alert');
            message.setAttribute('aria-live', 'assertive');
            message.textContent = validation.message;
            form.prepend(message);
        }
        validation.field?.focus();
    }
    function cloneTemplate(id) { const template = document.getElementById(id); return template?.content.firstElementChild.cloneNode(true) || null; }
    function cards(items) { return items.map(destination => { const card = cloneTemplate('destination-card-template'); if (!card) return null; const url = `${link('destination-details.html')}?id=${encodeURIComponent(destination.id)}`; const anchor = card.querySelector('.card-image a'); anchor.href = url; const image = anchor.querySelector('img'); image.src = img(destination.image, 900); image.alt = `${destination.name} landscape`; image.loading = 'lazy'; const favorite = card.querySelector('[data-fav]'); favorite.dataset.fav = destination.id; favorite.setAttribute('aria-label', `Save ${destination.name}`); const meta = card.querySelectorAll('.card-meta span'); meta[0].textContent = `${destination.country} · ${destination.category}`; meta[1].textContent = `★ ${destination.rating}`; card.querySelector('h3').textContent = destination.name; card.querySelector('.card-body > .muted').textContent = destination.description; card.querySelector('.price').textContent = `$${Number(destination.price).toLocaleString()}`; card.querySelector('.card-foot a').href = url; return card; }).filter(Boolean); }
    function home() { initializePageInteractions(); const form=$('.search-form'); form?.addEventListener('submit',event=>{event.preventDefault();const query=new URLSearchParams(new FormData(form));location.href=link('search-results.html')+'?'+query;}); }
    function initDestinationsInteractions() { initializePageInteractions(); $('#dest-search').addEventListener('input', filterDest); $('#max-price').addEventListener('input', filterDest); $('#category').addEventListener('change', filterDest); $('#sort').addEventListener('change', filterDest); filterDest(); }
    function filterDest() { const term = $('#dest-search').value.trim().toLocaleLowerCase(), cat = $('#category').value, maxText = $('#max-price').value.trim(), max = maxText === '' ? null : Number(maxText), sort = $('#sort').value; let list = destinations.filter(d => (d.name.toLocaleLowerCase().includes(term) || d.country.toLocaleLowerCase().includes(term)) && (!cat || d.category === cat) && (max === null || (Number.isFinite(max) && max >= 0 && Number(d.price) <= max))); if (sort === 'low') list.sort((a, b) => Number(a.price) - Number(b.price)); else if (sort === 'high') list.sort((a, b) => Number(b.price) - Number(a.price)); else list.sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0) || Number(b.reviews || 0) - Number(a.reviews || 0)); const nodes = list.length ? cards(list) : [cloneTemplate('destination-empty-template')].filter(Boolean); const grid = $('#dest-grid'); if (revealObserver) $$('.reveal', grid).forEach(node => revealObserver.unobserve(node)); grid.replaceChildren(...nodes); if (revealObserver) $$('.reveal', grid).forEach(node => revealObserver.observe(node)); configureImageFallbacks(); bindFavs(); }
    function initDestinationDetailsInteractions() {
        const destination = destinations.find(item => item.id === new URLSearchParams(location.search).get('id')) || destinations[0];
        const related = trips.filter(item => item.destinationId === destination.id);
        initializePageInteractions();
        const hero = $('.detail-hero');
        if (hero) {
            const fallback = inPages ? '../assets/images/travelx-difference-sunset.png' : 'assets/images/travelx-difference-sunset.png';
            hero.style.backgroundImage = `linear-gradient(0deg,#101a16aa,transparent),url('${img(destination.image, 1700)}'),url('${fallback}')`;
            hero.querySelector('.eyebrow').textContent = `${destination.country} · ${destination.category}`;
            hero.querySelector('h1').textContent = destination.name;
            hero.querySelector('p').textContent = `★ ${destination.rating} · ${destination.reviews} thoughtful traveller reviews`;
        }
        const content = $('.content-section');
        const headings = [...content.querySelectorAll('h2')];
        headings[0].textContent = `Discover ${destination.name}`;
        content.querySelector('.detail-layout > div > .muted').textContent = destination.description;
        const gallery = content.querySelector('.gallery');
        const galleryImages = [destination.image, related[0]?.image || destination.image, 'photo-1470770841072-f978cf4d019e'];
        gallery.replaceChildren(...galleryImages.map((id, index) => {
            const image = document.createElement('img');
            image.src = img(id, 800);
            image.alt = `${destination.name} view ${index + 1}`;
            image.loading = 'lazy';
            return image;
        }));
        configureImageFallbacks();
        const attractions = content.querySelector('ul');
        const attractionTemplate = document.getElementById('attraction-template');
        attractions.replaceChildren(...destination.attractions.map(text => {
            const item = attractionTemplate.content.firstElementChild.cloneNode(true);
            item.textContent = text;
            return item;
        }));
        const journeyHeading = headings.find(node => node.textContent.trim() === 'Journeys here');
        const mapHeading = headings.find(node => node.textContent.trim() === 'Find it on the map');
        let sibling = journeyHeading.nextElementSibling;
        while (sibling && sibling !== mapHeading) {
            const next = sibling.nextElementSibling;
            sibling.remove();
            sibling = next;
        }
        const journeyRows = related.map(tripRow).filter(Boolean);
        if (journeyRows.length) {
            journeyHeading.after(...journeyRows);
        } else {
            const emptyState = document.createElement('div');
            emptyState.className = 'empty';
            const title = document.createElement('h3');
            title.textContent = 'Journeys coming soon';
            const message = document.createElement('p');
            message.className = 'muted';
            message.textContent = `No journeys are currently available for ${destination.name}. Explore other destinations to find your next trip.`;
            const exploreLink = document.createElement('a');
            exploreLink.className = 'btn btn-outline';
            exploreLink.href = link('destinations.html');
            exploreLink.innerHTML = `Explore destinations ${icon('arrow-right')}`;
            emptyState.append(title, message, exploreLink);
            journeyHeading.after(emptyState);
        }
        const aside = content.querySelector('.detail-layout aside');
        const priceHeading = aside.querySelector('h3');
        const rating = aside.querySelector('p:not(.muted)');
        priceHeading.textContent = `From $${Number(destination.price).toLocaleString()}`;
        rating.textContent = `★★★★★  ${destination.rating} (${destination.reviews} reviews)`;
        aside.querySelector('[data-destination-search]').addEventListener('click', () => {
            location.href = `${link('search-results.html')}?destination=${encodeURIComponent(destination.name)}`;
        });
        const favorite = aside.querySelector('[data-fav]');
        favorite.dataset.fav = destination.id;
        favorite.textContent = read().favorites.includes(destination.id) ? '♥' : '♡';
        const map = $('#map');
        map.dataset.lat = destination.lat;
        map.dataset.lng = destination.lng;
        map.dataset.name = destination.name;
        bindFavs();
    }
    function tripRow(trip) { const row = cloneTemplate('trip-row-template'); if (!row) return null; const url = `${link('trip-details.html')}?id=${encodeURIComponent(trip.id)}`; const imageLink = row.querySelector('a'); imageLink.href = url; const image = row.querySelector('img'); image.src = img(trip.image, 400); image.alt = trip.title; image.loading = 'lazy'; row.querySelectorAll('a').forEach(anchor => { anchor.href = url; }); row.querySelector('strong').textContent = trip.title; row.querySelector('.muted').textContent = `${trip.duration} days · from $${Number(trip.price).toLocaleString()}`; return row; }
    function initSearchResultsInteractions() { const params = new URLSearchParams(location.search), rawTerm=(params.get('destination')||'').trim(), term = rawTerm.toLocaleLowerCase(), matched = destinations.filter(d => !term || d.name.toLocaleLowerCase().includes(term) || d.country.toLocaleLowerCase().includes(term)), tripList = trips.filter(t => matched.some(d => d.id === t.destinationId)); initializePageInteractions(); const pageHeading=$('.page-head h1'); if(pageHeading)pageHeading.textContent=rawTerm?`Journeys for ${rawTerm}`:'Experiences'; const countLabel=$('.page-head .muted'); if(countLabel)countLabel.textContent=`${tripList.length} considered journeys · ${params.get('guests')||2} travellers`; const apply = () => { const minDuration = Number($('#duration-filter').value), maxPrice = Number($('#price-filter').value), sort = $('#trip-sort').value; let results = tripList.filter(trip => (!minDuration || Number(trip.duration) >= minDuration) && (!maxPrice || Number(trip.price) <= maxPrice)); if (sort === 'low') results.sort((a, b) => Number(a.price) - Number(b.price)); else if (sort === 'high') results.sort((a, b) => Number(b.price) - Number(a.price)); else results.sort((a, b) => Number(destinations.find(d => d.id === b.destinationId)?.rating || 0) - Number(destinations.find(d => d.id === a.destinationId)?.rating || 0)); $('#trip-results').replaceChildren(...(results.length ? results.map(tripRow).filter(Boolean) : [cloneTemplate('trip-empty-template')].filter(Boolean))); configureImageFallbacks(); }; $$('#duration-filter,#price-filter,#trip-sort').forEach(el => el.addEventListener('change', apply)); apply(); }
    function initTripsInteractions() {
        initializePageInteractions();
        const apply = () => {
            const type = $('#trip-type-filter').value;
            const minDuration = Number($('#trip-duration-filter').value);
            const maxPrice = Number($('#trip-price-filter').value);
            const sort = $('#trip-sort').value;
            let results = trips.filter(trip =>
                (!type || trip.type === type) &&
                (!minDuration || Number(trip.duration) >= minDuration) &&
                (!maxPrice || Number(trip.price) <= maxPrice)
            );
            if (sort === 'low') results.sort((a, b) => Number(a.price) - Number(b.price));
            else if (sort === 'high') results.sort((a, b) => Number(b.price) - Number(a.price));
            const nodes = results.map(trip => {
                const card = cloneTemplate('trip-card-template');
                if (!card) return null;
                const destination = destinations.find(item => item.id === trip.destinationId);
                const url = `${link('trip-details.html')}?id=${encodeURIComponent(trip.id)}`;
                const image = card.querySelector('.card-image img');
                image.src = img(trip.image, 900);
                image.alt = `${trip.title} landscape`;
                image.loading = 'lazy';
                card.querySelectorAll('a').forEach(anchor => { anchor.href = url; });
                const meta = card.querySelectorAll('.card-meta span');
                meta[0].textContent = `${destination?.country || 'Travel'} · ${trip.type}`;
                meta[1].textContent = `${trip.duration} days`;
                card.querySelector('h3').textContent = trip.title;
                card.querySelector('.card-body > .muted').textContent = destination?.description || 'A considered journey selected by TravelX.';
                card.querySelector('.price').textContent = `$${Number(trip.price).toLocaleString()}`;
                return card;
            }).filter(Boolean);
            $('#trips-grid').replaceChildren(...(nodes.length ? nodes : [cloneTemplate('trip-empty-template')].filter(Boolean)));
            configureImageFallbacks();
        };
        $$('#trip-type-filter,#trip-duration-filter,#trip-price-filter,#trip-sort').forEach(element => element.addEventListener('change', apply));
        apply();
    }
    function initTripDetailsInteractions() {
        const tripId = new URLSearchParams(location.search).get('id');
        const trip = trips.find(item => item.id === tripId);
        initializePageInteractions();
        if (!trip) {
            const header = $('.page-head');
            header.querySelector('.eyebrow').textContent = 'Journey unavailable';
            header.querySelector('h1').textContent = 'This trip could not be found';
            header.querySelector('.muted').textContent = 'Choose one of the available journeys from the Trips page.';
            $$('.trip-content, .trip-booking-panel').forEach(element => element.remove());
            const explore = document.createElement('a');
            explore.className = 'btn btn-gold';
            explore.href = link('trips.html');
            explore.textContent = 'Browse trips';
            header.append(explore);
            configureImageFallbacks();
            return;
        }
        const destination = destinations.find(item => item.id === trip.destinationId);
        const header = $('.page-head');
        header.querySelector('.eyebrow').textContent = `${destination.name} · ${trip.duration} days`;
        header.querySelector('h1').textContent = trip.title;
        header.querySelector('.muted').textContent = `A carefully considered journey in ${destination.country}.`;
        const images = $$('.trip-gallery img');
        [trip.image, destination.image, 'photo-1500530855697-b586d89ba3ee'].forEach((id, index) => {
            images[index].src = img(id, 900);
            images[index].alt = `${trip.title} scene ${index + 1}`;
        });
        $('.trip-overview .muted').textContent = destination.description;
        $('.trip-duration').textContent = `${trip.duration} days`;
        // const itineraryTemplate = document.getElementById('itinerary-item-template');
        // $('.itinerary').replaceChildren(...trip.itinerary.map((copy, index) => {
        //     const item = itineraryTemplate.content.firstElementChild.cloneNode(true);
        //     item.querySelector('.itinerary-day').textContent = `Highlight ${String(index + 1).padStart(2, '0')}`;
        //     item.querySelectorAll('span')[1].textContent = copy;
        //     return item;
        // }));
        const lists = $$('.trip-inclusion-card ul');
        for (const [index, items] of [trip.included, trip.excluded].entries()) {
            const template = document.getElementById('trip-list-item-template');
            lists[index].replaceChildren(...items.map(copy => {
                const item = template.content.firstElementChild.cloneNode(true);
                item.textContent = copy;
                return item;
            }));
        }
        const panel = $('.trip-booking-panel');
        panel.querySelector('h2').textContent = `From ${formatCurrency(trip.price)}`;
        panel.querySelector('.muted').textContent = `per person · ${trip.dates}`;
        const review = panel.querySelector('p:not(.muted)');
        if (review) review.textContent = `★ ${destination.rating} · ${destination.reviews} reviews`;
        const date = $('#travel-date');
        const today = new Date();
        today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
        date.min = today.toISOString().slice(0, 10);
        $('#reserve-trip').addEventListener('click', () => {
            const query = new URLSearchParams({ trip: trip.id, guests: $('#guest-count').value });
            if (date.value) query.set('date', date.value);
            location.href = `${link('checkout.html')}?${query}`;
        });
        configureImageFallbacks();
    }
    function initAuthInteractions(register = false) {
        initializePageInteractions();

        const form = $('#auth-form');
        const errorMessage = $('#auth-error');
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            errorMessage.hidden = true;
            const validation = validateForm(form, { confirmPasswords: register });
            if (validation) {
                showFormValidation(form, validation, errorMessage);
                return;
            }

            const formData = new FormData(form);
            const submitButton = form.querySelector('button[type="submit"]');
            submitButton.disabled = true;
            try {
                const result = await authenticate(formData, register);
                location.href = link('dashboard.html');
            } catch (error) {
                errorMessage.textContent = error.message || 'Authentication failed. Please try again.';
                errorMessage.hidden = false;
            } finally {
                submitButton.disabled = false;
            }
        });

        $('.show-password').addEventListener('click', (event) => {
            const input = event.currentTarget.closest('label')?.querySelector('[name="password"]') || $('[name="password"]');
            input.type = input.type === 'password' ? 'text' : 'password';
            event.currentTarget.textContent = input.type === 'password' ? 'Show' : 'Hide';
        });
    }

    function initForgotPasswordInteractions() {
        initializePageInteractions();
        const form = $('#forgot-form'), message = $('#forgot-message'), resetLink = $('#local-reset-link');
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const validation = validateForm(form);
            if (validation) {
                showFormValidation(form, validation, message);
                return;
            }
            const button = form.querySelector('[type="submit"]');
            button.disabled = true;
            message.hidden = true;
            if (resetLink) resetLink.hidden = true;
            formFeedback(message, 'Preparing a local password reset link…', 'neutral');
            message.hidden = false;
            try {
                const result = await sendPasswordReset(new FormData(form).get('email'));
                if (result && resetLink) {
                    resetLink.href = link('reset-password.html') + '?token=' + encodeURIComponent(result.token);
                    resetLink.hidden = false;
                    formFeedback(message, 'Your local password reset link is ready.', 'success');
                } else {
                    formFeedback(message, 'No local account matches this email address.', 'error');
                }
            } catch (error) {
                formFeedback(message, error.message, 'error');
            } finally {
                button.disabled = false;
            }
        });
    }

    function initResetPasswordInteractions() {
        const token = new URLSearchParams(location.search).get('token');
        initializePageInteractions();
        const form = $('#reset-form'), message = $('#reset-message'), submit = form.querySelector('[type="submit"]');
        submit.disabled = !token;
        if (!token) {
            formFeedback(message, 'This reset link is missing or invalid. Request a new one.', 'error');
            message.hidden = false;
        }
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (!token) return;
            const validation = validateForm(form, { confirmPasswords: true });
            if (validation) {
                showFormValidation(form, validation, message);
                return;
            }
            const button = form.querySelector('[type="submit"]');
            button.disabled = true;
            formFeedback(message, 'Updating your password…', 'neutral');
            message.hidden = false;
            try {
                await completePasswordReset(token, form.elements.password.value);
                formFeedback(message, 'Your password has been updated. You can now log in.');
                form.reset();
                button.disabled = true;
            } catch (error) {
                formFeedback(message, error.message, 'error');
                button.disabled = false;
            }
        });
    }
    function currentGuard() { if (!window.__TRAVELX_AUTHENTICATED__) { location.href = link('login.html'); return false } return true }
    function initCheckoutInteractions() {
        const trip = trips.find(item => item.id === new URLSearchParams(location.search).get('trip')) || trips[0];
        const destination = destinations.find(item => item.id === trip.destinationId);
        const user = activeUser();
        const params = new URLSearchParams(location.search);
        const form = $('#checkout-form');
        const nameField = form.elements.name;
        const emailField = form.elements.email;
        const phoneField = form.elements.phone;
        const dateField = form.elements.date;
        nameField.value = user?.name || '';
        emailField.value = user?.email || '';
        phoneField.value = user?.phone || '';
        const today = new Date();
        today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
        dateField.min = today.toISOString().slice(0, 10);
        if (params.get('date')) dateField.value = params.get('date');
        $('#checkout-guests').value = String(Math.min(20, Math.max(1, Number(params.get('guests')) || 2)));
        const titleNode = $('.booking-row strong');
        const detailNode = $('.booking-row .muted');
        const tripImage = $('.booking-row img');
        if (titleNode) titleNode.textContent = trip.title;
        if (detailNode) detailNode.textContent = `${destination.name} · ${trip.duration} days`;
        if (tripImage) {
            tripImage.src = img(trip.image, 400);
            tripImage.alt = trip.title;
        }
        const couponField = $('#coupon-code');
        const couponFeedback = $('#coupon-feedback');
        const calc = () => {
            const guests = Number($('#checkout-guests').value) || 1;
            const coupon = couponField.value.trim().toUpperCase();
            const validCoupon = coupon === 'TRAVELX10';
            const totals = calculateBookingTotals(trip.price, guests, coupon);
            $('#subtotal').textContent = formatCurrency(totals.subtotal);
            $('#tax').textContent = formatCurrency(totals.tax);
            $('#discount').textContent = `−${formatCurrency(totals.discount)}`;
            $('#total').textContent = formatCurrency(totals.total);
            if (!coupon) {
                couponField.removeAttribute('aria-invalid');
                formFeedback(couponFeedback, '');
            } else if (validCoupon) {
                couponField.removeAttribute('aria-invalid');
                formFeedback(couponFeedback, `TRAVELX10 applied: ${formatCurrency(totals.discount)} off.`);
            } else {
                couponField.setAttribute('aria-invalid', 'true');
                formFeedback(couponFeedback, 'That coupon code is not valid. No discount was applied.', 'error');
            }
        };
        initializePageInteractions();
        $('#checkout-guests').addEventListener('change', calc);
        $('#coupon-code').addEventListener('input', calc);
        calc();
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const validation = validateForm(form);
            if (validation) {
                showFormValidation(form, validation, $('#checkout-status'));
                return;
            }
            const fields = new FormData(form);
            const button = $('#checkout-submit');
            const status = $('#checkout-status');
            button.disabled = true;
            formFeedback(status, 'Saving your booking…', 'neutral');
            try {
                const booking = await createBooking({
                    tripId: trip.id,
                    date: String(fields.get('date')),
                    guests: Number(fields.get('guests')),
                    traveller: String(fields.get('name')).trim(),
                    phone: String(fields.get('phone')).trim(),
                    couponCode: $('#coupon-code').value
                });
                location.href = `${link('confirmation.html')}?ref=${encodeURIComponent(booking.ref)}`;
            } catch (error) {
                formFeedback(status, error.message, 'error');
                button.disabled = false;
            }
        });
    }

    function initConfirmationInteractions() {
        const reference = new URLSearchParams(location.search).get('ref');
        const bookings = read().bookings;
        const booking = bookings.find(item => item.ref === reference) || bookings.at(-1);
        initializePageInteractions();
        if (booking) {
            const trip = trips.find(item => item.id === booking.tripId) || trips[0];
            const destination = destinations.find(item => item.id === trip.destinationId);
            $('[data-confirm=reference]').textContent = booking.ref;
            $('[data-confirm=journey]').textContent = `${trip.title} · ${destination.name}`;
            $('[data-confirm=date]').textContent = booking.date;
            $('[data-confirm=guests]').textContent = String(booking.guests);
            $('[data-confirm=total]').textContent = formatCurrency(booking.total);
        } else {
            const message = document.querySelector('.form-feedback');
            if (message) message.textContent = 'No booking was found. Your saved bookings remain available from the dashboard.';
        }
        $('#print-confirm').addEventListener('click', () => window.print());
    }

    function fillBookingRow(row, booking, editable = false) { const trip=trips.find(item=>item.id===booking.tripId)||trips[0], destination=destinations.find(item=>item.id===trip.destinationId); const image=row.querySelector('[data-booking-image]'); image.src=img(trip.image,300); image.alt=trip.title; row.querySelector('[data-booking-title]').textContent=trip.title; row.querySelector('[data-booking-destination]').textContent=destination?.name||'Destination'; row.querySelector('[data-booking-date]').textContent=booking.date||'Date not set'; row.querySelector('[data-booking-guests]').textContent=String(Number(booking.guests)||0); const status=row.querySelector('[data-booking-status]'); status.textContent=booking.status; status.classList.toggle('is-cancelled',booking.status==='Cancelled'); status.classList.toggle('is-completed',booking.status==='Completed'); row.querySelector('[data-booking-total]').textContent=formatCurrency(booking.total||0); const cancel=row.querySelector('.cancel-booking'),remove=row.querySelector('.booking-delete'); cancel.dataset.ref=booking.ref; cancel.hidden=['Cancelled','Completed'].includes(booking.status); remove.dataset.ref=booking.ref; remove.hidden=!['Cancelled','Completed'].includes(booking.status); remove.setAttribute('aria-label', booking.status==='Completed'?'Delete completed booking':'Delete cancelled booking'); remove.title=booking.status==='Completed'?'Delete completed booking':'Delete cancelled booking'; if(editable){const edit=row.querySelector('.edit-booking'),panel=row.querySelector('.booking-edit-panel'),form=row.querySelector('.booking-edit-form'); edit.hidden=booking.status!=='Upcoming'; form.dataset.ref=booking.ref; form.elements.date.value=booking.date||new Date().toISOString().slice(0,10); form.elements.date.min=new Date().toISOString().slice(0,10); form.elements.guests.value=Number(booking.guests)||1; form.elements.traveller.value=booking.traveller||''; form.elements.phone.value=booking.phone||''; panel.hidden=true;} return row; }
    function bookingRowsWithEditor(bookings) { const template=document.getElementById('booking-editor-template'); return bookings.map(booking=>{const row=template.content.firstElementChild.cloneNode(true);return fillBookingRow(row,booking,true);}); }

    function initEditableBookingsInteractions() {
        if (!currentGuard()) return;
        const initial = read().bookings;
        initializePageInteractions();

        const list = $('#booking-list');
        const render = (bookings, error = '') => {
            if (error) {
                const state = cloneTemplate('bookings-error-template'); if (state) { state.querySelector('[data-error]').textContent = error; list.replaceChildren(state); }
                $('#retry-bookings')?.addEventListener('click', load);
                return;
            }

            const filter = $('#booking-filter').value;
            const filtered = bookings.filter(booking => filter === 'all' || booking.status === filter);
            if (filtered.length) list.replaceChildren(...bookingRowsWithEditor(filtered));
            else { const state=cloneTemplate(bookings.length?'booking-filter-empty-template':'bookings-empty-template'); if(state) list.replaceChildren(state); }
            bindCancels();
            bindDeleteButtons();
            bindBookingEditors();
        };
        const load = async () => {
            try {
                const snapshot = await refreshAccountSnapshot();
                render(snapshot.bookings || []);
            } catch (error) {
                render(initial, error.message);
            }
        };

        $('#booking-filter').addEventListener('change', () => render(read().bookings));
        load();
    }

    function bindBookingEditors() {
        $$('.edit-booking').forEach(button => {
            button.addEventListener('click', () => {
                const panel = button.closest('.booking-row')?.querySelector('.booking-edit-panel');
                if (!panel) return;
                const willOpen = panel.hidden;
                $$('.booking-edit-panel').forEach(item => { item.hidden = true; });
                $$('.edit-booking').forEach(item => item.setAttribute('aria-expanded', 'false'));
                panel.hidden = !willOpen;
                button.setAttribute('aria-expanded', String(willOpen));
            });
        });

        $$('.close-booking-edit').forEach(button => {
            button.addEventListener('click', () => {
                const row = button.closest('.booking-row');
                const panel = row?.querySelector('.booking-edit-panel');
                if (panel) panel.hidden = true;
                row?.querySelector('.edit-booking')?.setAttribute('aria-expanded', 'false');
            });
        });

        $$('.booking-edit-form').forEach(form => {
            form.addEventListener('submit', async event => {
                event.preventDefault();
                const validation = validateForm(form);
                if (validation) {
                    showFormValidation(form, validation);
                    return;
                }
                const submit = form.querySelector('[type="submit"]');
                const fields = new FormData(form);
                submit.disabled = true;
                try {
                    await updateBooking(form.dataset.ref, {
                        date: String(fields.get('date')),
                        guests: Number(fields.get('guests')),
                        traveller: String(fields.get('traveller')).trim(),
                        phone: String(fields.get('phone')).trim()
                    });
                    toast('Booking updated successfully.');
                    const currentFilter = $('#booking-filter').value;
                    const refreshed = read().bookings.filter(booking => currentFilter === 'all' || booking.status === currentFilter);
                    if(refreshed.length) $('#booking-list').replaceChildren(...bookingRowsWithEditor(refreshed));
                    bindCancels();
                    bindDeleteButtons();
                    bindBookingEditors();
                } catch (error) {
                    submit.disabled = false;
                    toast(error.message, 'error');
                }
            });
        });
    }

    function initDashboardInteractions() {
        if (!currentGuard()) return;
        const user = activeUser();
        initializePageInteractions();
        $('.overview-recent')?.remove();
        const heading = $('.overview-heading h1');
        if (heading) heading.textContent = `Welcome back, ${String(user.name || 'traveller').trim().split(/\s+/)[0]}.`;
        const identity = $('.account-identity strong');
        if (identity) identity.textContent = user.name || 'My account';
        $$('.account-avatar').forEach(node => { node.src = avatarSource(user.avatar); });
        const accountName = document.querySelector('.account-chip span');
        if (accountName) accountName.textContent = user.name || 'My account';
        refreshAccountSnapshot().then(snapshot => {
            const bookings = snapshot.bookings || [];
            const upcoming = bookings.filter(item => item.status === 'Upcoming')
                .sort((a, b) => String(a.date).localeCompare(String(b.date)));
            const completed = bookings.filter(item => item.status === 'Completed');
            const setText = (selector, value) => {
                const node = $(selector);
                if (node) node.textContent = String(value);
            };
            setText('.overview-stat:nth-child(1) strong', bookings.length);
            setText('.overview-stat:nth-child(2) strong', upcoming.length);
            setText('.overview-stat:nth-child(3) strong', completed.length);
            setText('.overview-stat:nth-child(4) strong', read().favorites.length);
            const recent = bookings.slice(0, 6);
            if (recent.length) {
                let list = $('.overview-booking-list');
                if (!list) {
                    const empty = $('.overview-no-bookings');
                    const template = cloneTemplate('overview-booking-list-template');
                    if (empty && template) {
                        empty.replaceWith(template);
                        list = template;
                    }
                }
                if (list) list.replaceChildren(...bookingRows(recent));
            } else {
                $('.overview-no-bookings')?.setAttribute('data-empty-ready', 'true');
            }
            const next = upcoming[0];
            const trip = trips.find(item => item.id === next?.tripId);
            const destination = destinations.find(item => item.id === trip?.destinationId);
            const empty = $('.overview-empty');
            if (next && trip && destination && empty) {
                const card = cloneTemplate('next-journey-template');
                if (card) {
                    const image = card.querySelector('[data-next-image]');
                    image.src = img(trip.image, 800);
                    image.alt = trip.title;
                    card.querySelector('[data-next-status]').textContent = next.status;
                    card.querySelector('[data-next-country]').textContent = destination.country;
                    card.querySelector('[data-next-duration]').textContent = String(trip.duration);
                    card.querySelector('[data-next-title]').textContent = trip.title;
                    card.querySelector('[data-next-date]').textContent = next.date;
                    card.querySelector('[data-next-guests]').textContent = String(next.guests);
                    card.querySelector('[data-next-total]').textContent = formatCurrency(next.total);
                    empty.replaceWith(card);
                }
            }
        }).catch(error => toast(`Could not refresh bookings: ${error.message}`, 'error'));
    }
    function bookingRows(list) { const template=document.getElementById('booking-row-template'); return list.map(booking=>fillBookingRow(template.content.firstElementChild.cloneNode(true),booking,false)); } function initBookingsInteractions() { if (!currentGuard()) return; const initial = read().bookings; const draw = (bookings, error = '') => { const mine = bookings; const list = $('#booking-list'); if (!list) return; if (error) { const state=cloneTemplate('bookings-error-template'); if(state){state.querySelector('[data-error]').textContent=error;list.replaceChildren(state);} } else if(mine.length) list.replaceChildren(...bookingRows(mine)); else { const state=cloneTemplate('bookings-empty-template'); if(state) list.replaceChildren(state); } if (error) $('#retry-bookings')?.addEventListener('click', load); else { bindCancels(); bindDeleteButtons() } }; const load = async () => { const list = $('#booking-list'); if (list) try { const snapshot = await refreshAccountSnapshot(); draw(snapshot.bookings || []) } catch (error) { draw(initial, error.message) } }; initializePageInteractions(); $('#booking-filter').addEventListener('change', () => { const val = $('#booking-filter').value; const list = read().bookings.filter(b => val === 'all' || b.status === val); if(list.length) $('#booking-list').replaceChildren(...bookingRows(list)); bindCancels(); bindDeleteButtons() }); load() } function initFavoritesInteractions() { if (!currentGuard()) return; const fav=read().favorites,list=destinations.filter(d=>fav.includes(d.id));initializePageInteractions();const grid=document.querySelector(".account-dashboard .grid");if(grid){if(list.length)grid.replaceChildren(...cards(list));else{const empty=cloneTemplate('destination-empty-template');if(empty){empty.querySelector('h3').textContent='Your list is waiting';empty.querySelector('p').textContent='Save the places that call to you.';grid.replaceChildren(empty);}}}bindFavs(); }
    function ensureAvatarCropper() { return $('#avatar-cropper'); }

    function compressAvatar(file) {
        return new Promise((resolve, reject) => {
            openAvatarCropper(file, resolve, reject);
        });
    }

    function openAvatarCropper(file, onCrop, onError) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
            onError(new Error('Choose a JPEG, PNG, or WebP image.'));
            return () => { };
        }
        if (file.size > 8 * 1024 * 1024) {
            onError(new Error('Choose an image smaller than 8 MB.'));
            return () => { };
        }

        const cropper = ensureAvatarCropper();
        const canvas = $('#avatar-crop-canvas');
        const selection = document.createElement('canvas');
        selection.width = 480;
        selection.height = 480;
        const preview = $('#avatar-crop-preview');
        const zoomControl = $('#avatar-crop-zoom');
        const image = new Image();
        const objectUrl = URL.createObjectURL(file);
        let zoom = 1;
        let offsetX = 0;
        let offsetY = 0;
        let drag = null;
        let closed = false;

        const close = () => {
            if (closed) return;
            closed = true;
            image.onload = null;
            URL.revokeObjectURL(objectUrl);
            cropper.hidden = true;
            canvas.removeEventListener('pointerdown', handlePointerDown);
            canvas.removeEventListener('pointermove', handlePointerMove);
            canvas.removeEventListener('pointerup', handlePointerUp);
            canvas.removeEventListener('pointercancel', handlePointerUp);
            zoomControl.removeEventListener('input', handleZoom);
            $('#avatar-crop-use').removeEventListener('click', handleUse);
            $('#avatar-crop-cancel').removeEventListener('click', handleCancel);
            window.removeEventListener('resize', drawCrop);
        };

        const drawCrop = () => {
            if (!image.complete || !image.naturalWidth || closed) return;
            const context = canvas.getContext('2d');
            const size = canvas.width;
            const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight) * zoom;
            const displayedWidth = image.naturalWidth * scale;
            const displayedHeight = image.naturalHeight * scale;
            const maxX = Math.max(0, (displayedWidth - size) / 2);
            const maxY = Math.max(0, (displayedHeight - size) / 2);
            offsetX = Math.max(-maxX, Math.min(maxX, offsetX));
            offsetY = Math.max(-maxY, Math.min(maxY, offsetY));
            const cropSize = size * 0.76;
            const sourceSize = cropSize / scale;
            const sourceX = Math.max(0, Math.min(image.naturalWidth - sourceSize,
                image.naturalWidth / 2 - offsetX / scale - sourceSize / 2));
            const sourceY = Math.max(0, Math.min(image.naturalHeight - sourceSize,
                image.naturalHeight / 2 - offsetY / scale - sourceSize / 2));
            const selectionContext = selection.getContext('2d');
            selectionContext.clearRect(0, 0, selection.width, selection.height);
            selectionContext.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, selection.width, selection.height);
            context.clearRect(0, 0, size, size);
            context.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight,
                size / 2 - displayedWidth / 2 + offsetX,
                size / 2 - displayedHeight / 2 + offsetY, displayedWidth, displayedHeight);
            const previewContext = preview.getContext('2d');
            previewContext.clearRect(0, 0, preview.width, preview.height);
            previewContext.drawImage(selection, 0, 0, preview.width, preview.height);
        };

        const handlePointerDown = event => {
            drag = { x: event.clientX, y: event.clientY, offsetX, offsetY };
            canvas.setPointerCapture(event.pointerId);
        };
        const handlePointerMove = event => {
            if (!drag) return;
            const bounds = canvas.getBoundingClientRect();
            const ratio = canvas.width / bounds.width;
            offsetX = drag.offsetX + (event.clientX - drag.x) * ratio;
            offsetY = drag.offsetY + (event.clientY - drag.y) * ratio;
            drawCrop();
        };
        const handlePointerUp = () => { drag = null; };
        const handleZoom = () => {
            zoom = Number(zoomControl.value);
            offsetX = 0;
            offsetY = 0;
            drawCrop();
        };
        const handleUse = () => {
            drawCrop();
            onCrop(selection.toDataURL('image/jpeg', 0.84));
            close();
        };
        const handleCancel = () => {
            close();
            onError(new Error('Photo cropping cancelled. Your current photo was not changed.'));
        };

        image.onload = () => {
            cropper.hidden = false;
            zoom = 1;
            offsetX = 0;
            offsetY = 0;
            zoomControl.value = '1';
            drawCrop();
            $('#avatar-crop-use').addEventListener('click', handleUse);
            $('#avatar-crop-cancel').addEventListener('click', handleCancel);
            canvas.addEventListener('pointerdown', handlePointerDown);
            canvas.addEventListener('pointermove', handlePointerMove);
            canvas.addEventListener('pointerup', handlePointerUp);
            canvas.addEventListener('pointercancel', handlePointerUp);
            zoomControl.addEventListener('input', handleZoom);
            window.addEventListener('resize', drawCrop);
        };
        image.onerror = () => {
            close();
            onError(new Error('The selected image could not be opened.'));
        };
        image.src = objectUrl;
        return close;
    }
    function initJourneysInteractions() {
        if (!currentGuard()) return;
        initializePageInteractions();
        refreshAccountSnapshot()
            .then(snapshot => initJourneyGlobe(snapshot.bookings || []))
            .catch(error => {
                console.error('Could not refresh bookings for the travel globe:', error);
                initJourneyGlobe(read().bookings, error.message);
            });
    }
    function initProfileInteractions() {
        if (!currentGuard()) return;
        const user = activeUser(), defaultAvatar = 'photo-1534528741775-53994a69daeb';
        let selectedAvatar = user.avatar || defaultAvatar;
        initializePageInteractions();
        const identity = document.querySelector('.account-identity strong');
        if (identity) identity.textContent = user.name || 'My account';
        const form = $('#profile-form'), status = $('#profile-status'), preview = $('#avatar-preview'), fileInput = $('#avatar-file');
        form.elements.name.value = user.name || '';
        form.querySelector('[type=email]').value = user.email || '';
        form.elements.phone.value = user.phone || '';
        form.elements.country.value = user.country || '';
        preview.src = avatarSource(selectedAvatar);
        fileInput.addEventListener('change', async () => {
            const file = fileInput.files?.[0];
            if (!file) return;
            formFeedback(status, 'Preparing your photo…', 'neutral');
            try {
                selectedAvatar = await compressAvatar(file);
                preview.src = selectedAvatar;
                formFeedback(status, 'Photo ready. Save your profile to keep it.', 'neutral');
            } catch (error) {
                formFeedback(status, error.message, 'error');
                fileInput.value = '';
            }
        });
        $('#remove-photo').addEventListener('click', () => {
            selectedAvatar = defaultAvatar;
            preview.src = avatarSource(defaultAvatar);
            fileInput.value = '';
            formFeedback(status, 'Default portrait selected.', 'neutral');
        });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const validation = validateForm(form);
            if (validation) {
                showFormValidation(form, validation, status);
                return;
            }
            const button = form.querySelector('button[type="submit"]');
            button.disabled = true;
            formFeedback(status, 'Saving your profile…', 'neutral');
            const fields = new FormData(form);
            try {
                await updateAccountProfile({
                    name: String(fields.get('name')).trim(),
                    phone: String(fields.get('phone')).trim(),
                    country: String(fields.get('country')).trim(),
                    avatar: selectedAvatar
                });
                if (identity) identity.textContent = String(fields.get('name')).trim();
                $$('.account-avatar').forEach(node => { node.src = avatarSource(selectedAvatar); });
                formFeedback(status, 'Your profile is saved to your TravelX account.');
            } catch (error) {
                formFeedback(status, error.message, 'error');
            } finally {
                button.disabled = false;
            }
        });
        $('#profile-reset-password').addEventListener('click', async event => {
            const button = event.currentTarget, message = $('#password-reset-status');
            button.disabled = true;
            formFeedback(message, 'Sending reset link…', 'neutral');
            try {
                const result = await sendPasswordReset(user.email);
                formFeedback(message, result ? 'Your local password reset link is ready.' : 'If an account exists for this email, a reset link is on its way.');
                const resetLink = $('#profile-reset-link');
                if (result && resetLink) {
                    resetLink.href = link('reset-password.html') + '?token=' + encodeURIComponent(result.token);
                    resetLink.hidden = false;
                }
            } catch (error) {
                formFeedback(message, error.message, 'error');
            } finally {
                button.disabled = false;
            }
        });
    }
    function wireShared() {
        $$('.theme-toggle').forEach(button => {
            button.classList.toggle('is-on', document.body.classList.contains('dark'));
            button.addEventListener('click', () => {
                const on = !document.body.classList.contains('dark');
                document.body.classList.toggle('dark', on);
                $$('.theme-toggle').forEach(toggle => toggle.classList.toggle('is-on', on));
                write({ theme: on ? 'dark' : 'light' });
            });
        });
        $('.mobile-toggle')?.addEventListener('click', () => $('.nav-links').classList.toggle('open'));
        window.addEventListener('scroll', () => $('.topbar')?.classList.toggle('scrolled', scrollY > 12), { passive: true });
        $$('.newsletter-form:not(.landing-newsletter)').forEach(form => form.addEventListener('submit', async event => {
            event.preventDefault();
            const validation = validateForm(form);
            if (validation) {
                showFormValidation(form, validation);
                return;
            }
            const email = String(new FormData(form).get('email') || '').trim().toLowerCase();
            try {
                await subscribeNewsletter(email);
                form.reset();
                toast('You’re on the list. Thank you!');
            } catch (error) {
                toast(error.message, 'error');
            }
        }));
        bindFavs();
        bindCancels();
    }
    function wireNavigation() { const nav = $('.topbar .nav-links'), toggle = $('.topbar .mobile-toggle'); if (!nav || !toggle) return; toggle.addEventListener('click', () => toggle.setAttribute('aria-expanded', String(nav.classList.contains('open')))); nav.addEventListener('click', event => { if (event.target.closest('a')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false') } }) }
    function bindFavs() {
        $$('[data-fav]').forEach(button => {
            const id = button.dataset.fav;
            button.textContent = read().favorites.includes(id) ? '♥' : '♡';
            button.onclick = async () => {
                const saved = !read().favorites.includes(id);
                try {
                    await saveFavorite(id, saved);
                    button.textContent = saved ? '♥' : '♡';
                    if (!saved && location.pathname.endsWith('/favorites.html')) {
                        button.closest('.card')?.remove();
                        const grid = document.querySelector('.account-dashboard .grid');
                        if (grid && !grid.querySelector('[data-fav]')) {
                            const empty = cloneTemplate('destination-empty-template');
                            if (empty) {
                                empty.querySelector('h3').textContent = 'Your list is waiting';
                                empty.querySelector('p').textContent = 'Save the places that call to you.';
                                grid.replaceChildren(empty);
                            }
                        }
                    }
                    toast(saved ? 'Saved to favourites.' : 'Removed from favourites.');
                } catch (error) {
                    toast(error.message, 'error');
                }
            };
        });
    }
    function bindCancels() { $$('.cancel-booking').forEach(button => button.onclick = async () => { button.disabled = true; try { await cancelBooking(button.dataset.ref); const row = button.closest('.booking-row'), status = row?.querySelector('.tag'), edit = row?.querySelector('.edit-booking'), remove = row?.querySelector('.booking-delete'); button.hidden = true; if (edit) edit.hidden = true; if (status) { status.textContent = 'Cancelled'; status.classList.add('is-cancelled'); status.classList.remove('is-completed'); } if (remove) { remove.hidden = false; remove.setAttribute('aria-label', 'Delete cancelled booking'); remove.title = 'Delete cancelled booking'; } bindDeleteButtons(); toast('Booking cancelled.') } catch (error) { button.disabled = false; toast(error.message, 'error') } }); bindDeleteButtons() }
    function bindDeleteButtons() { $$('.booking-delete').forEach(button => button.onclick = async () => { if (!confirm('Permanently delete this cancelled or completed booking?')) return; button.disabled = true; try { await deleteBooking(button.dataset.ref); button.closest('.booking-row')?.remove(); toast('Booking removed from your history.') } catch (error) { button.disabled = false; toast(error.message, 'error') } }) } function maps() { const el = $('#map'); if (!el) return; const { lat, lng, name } = el.dataset; const css = document.querySelector('link[href*="leaflet.css"]') || document.createElement('link'); if(!css.parentNode){css.rel='stylesheet';css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';} css.onload = () => import('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js').then(() => { const map = L.map(el).setView([Number(lat), Number(lng)], 6); L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(map); L.marker([Number(lat), Number(lng)]).addTo(map).bindPopup(name).openPopup() }).catch(() => { el.textContent='Map unavailable. Please check your connection.'; el.classList.add('panel'); }); document.head.append(css) }
    const routes = { 'index.html': home, 'destinations.html': initDestinationsInteractions, 'destination-details.html': initDestinationDetailsInteractions, 'trips.html': initTripsInteractions, 'search-results.html': initSearchResultsInteractions, 'trip-details.html': initTripDetailsInteractions, 'login.html': () => initAuthInteractions(false), 'register.html': () => initAuthInteractions(true), 'forgot-password.html': initForgotPasswordInteractions, 'reset-password.html': initResetPasswordInteractions, 'checkout.html': initCheckoutInteractions, 'confirmation.html': initConfirmationInteractions, 'dashboard.html': initDashboardInteractions, 'bookings.html': initBookingsInteractions, 'favorites.html': initFavoritesInteractions, 'journeys.html': initJourneysInteractions, 'profile.html': initProfileInteractions };
    if (pageName === 'index.html') import('./home.js').then(module => module.initHomeInteractions());
    else (routes[pageName] || home)();
    document.documentElement.classList.add('js-motion');
    revealObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('visible'); revealObserver.unobserve(entry.target); } }), { threshold: .08 });
    $$('.reveal').forEach(element => revealObserver.observe(element));
    maps();
}).catch(error => console.error('TravelX startup failed:', error));
