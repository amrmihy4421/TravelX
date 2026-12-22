import destinations from '../data/destinations.json' with { type: 'json' };
import trips from '../data/trips.json' with { type: 'json' };
import { read, write } from './storage.js';

const currentUser = () => { const data=read(); return data.users.find(user=>user.email===data.currentUser)||null; };
const localDateText = () => {
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    return today.toISOString().slice(0, 10);
};
const accountData = () => {
    const data = read();
    const today = localDateText();
    let changed = false;
    data.bookings = (data.bookings || []).map(booking => {
        if (String(booking.date || '') < today &&
            ['Upcoming', 'Confirmed', 'pending', 'confirmed'].includes(booking.status)) {
            changed = true;
            return { ...booking, status: 'Completed' };
        }
        return booking;
    });
    if (changed) {
        const user = data.users.find(item => item.email === data.currentUser);
        if (user) user.bookings = [...data.bookings];
        write(data);
    }
    return { user: currentUser(), favorites: data.favorites || [], bookings: data.bookings || [] };
};
const local = (fn) => { const data=read(),userBefore=data.users?.find(item=>item.email===data.currentUser); if(userBefore){userBefore.favorites=[...(data.favorites||[])];userBefore.bookings=[...(data.bookings||[])];} const result=fn(data); const user=data.users?.find(item=>item.email===data.currentUser); if(user){user.favorites=[...(data.favorites||[])];user.bookings=[...(data.bookings||[])];} write(data); return result; };
const go = (file) => { const base=location.pathname.includes('/pages/')?'':'pages/'; location.assign(new URL(base+file,document.baseURI)); };

async function apiRequest(endpoint, payload) {
    let response;
    try {
        response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
    } catch (error) {
        if (error instanceof TypeError) {
            throw new Error('The local data server is unavailable. Run `node server.js` and open http://127.0.0.1:3002/.');
        }
        throw error;
    }
    if (!response.headers.get('content-type')?.includes('application/json')) {
        throw new Error('The local data server is not serving this page. Run `node server.js` and open http://127.0.0.1:3002/.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'The local data server could not complete the request.');
    return result;
}

async function syncAccountData() {
    const data = read();
    if (!data.currentUser) return;
    await apiRequest('/api/account/sync', {
        favorites: data.favorites || [],
        bookings: data.bookings || []
    });
}

export function calculateBookingTotals(price, guests, couponCode = '') {
    const amount = Number(price);
    const guestCount = Number(guests);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(guestCount) || guestCount < 1) {
        throw new Error('Booking price and guest count must be valid.');
    }
    const subtotal = Math.round(amount * guestCount * 100) / 100;
    const tax = Math.round(subtotal * 0.08 * 100) / 100;
    const discount = String(couponCode).trim().toUpperCase() === 'TRAVELX10'
        ? Math.round(subtotal * 0.1 * 100) / 100
        : 0;
    return { subtotal, tax, discount, total: Math.round((subtotal + tax - discount) * 100) / 100 };
}

export function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
        .format(Math.round(Number(amount) * 100) / 100);
}

export async function saveFavorite(id, saved) {
    local(data => {
        data.favorites ||= [];
        data.favorites = saved
            ? [...new Set([...data.favorites, id])]
            : data.favorites.filter(item => item !== id);
    });
    await syncAccountData();
}

export async function createBooking(details) {
    const booking = local(data => {
        const trip = trips.find(item => item.id === details.tripId);
        if (!trip) throw new Error('This journey is unavailable.');
        const guests = Number(details.guests), date = String(details.date || '').slice(0, 10), today = new Date();
        today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
        const todayText = today.toISOString().slice(0, 10);
        if (!Number.isInteger(guests) || guests < 1 || guests > 20 || !date || date < todayText
            || !String(details.traveller || '').trim() || !String(details.phone || '').trim()) {
            throw new Error('Enter a valid future date, traveller, phone number, and guest count.');
        }
        const coupon = String(details.couponCode || '').trim().toUpperCase() === 'TRAVELX10';
        const totals = calculateBookingTotals(trip.price, guests, coupon ? 'TRAVELX10' : '');
        const user = currentUser();
        const created = {
            ref: `TX-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`,
            tripId: trip.id,
            destinationId: trip.destinationId,
            date,
            guests,
            total: totals.total,
            status: 'Upcoming',
            created: new Date().toISOString(),
            traveller: String(details.traveller).trim(),
            email: user?.email || '',
            phone: String(details.phone).trim(),
            user: user?.email || '',
            couponCode: coupon ? 'TRAVELX10' : null
        };
        data.bookings ||= [];
        data.bookings.unshift(created);
        return created;
    });
    await syncAccountData();
    return booking;
}

export async function cancelBooking(ref) {
    local(data => {
        data.bookings = (data.bookings || []).map(item => item.ref === ref ? { ...item, status: 'Cancelled' } : item);
    });
    await syncAccountData();
}

export async function updateBooking(ref, details) {
    const booking = local(data => {
        const existing = (data.bookings || []).find(item => item.ref === ref);
        if (!existing) throw new Error('Booking not found.');
        const date = String(details.date || existing.date).slice(0, 10), guests = Number(details.guests), today = new Date();
        today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
        if (!date || date < today.toISOString().slice(0, 10) || !Number.isInteger(guests) || guests < 1 || guests > 20
            || !String(details.traveller || '').trim() || !String(details.phone || '').trim()) {
            throw new Error('Enter a valid future date, traveller, phone number, and guest count.');
        }
        Object.assign(existing, { ...details, date, guests });
        const trip = trips.find(item => item.id === existing.tripId);
        existing.total = calculateBookingTotals(trip.price, guests, existing.couponCode).total;
        return existing;
    });
    await syncAccountData();
    return booking;
}

export async function deleteBooking(ref) {
    local(data => {
        data.bookings = (data.bookings || []).filter(item => item.ref !== ref);
    });
    await syncAccountData();
}
export async function refreshAccountSnapshot() {
    const snapshot = accountData();
    if (snapshot.user) await syncAccountData();
    return accountData();
}
export async function updateAccountProfile(profile) {
    const { user } = await apiRequest('/api/account/profile', profile);
    return local(data => {
        const account = data.users.find(item => item.email === data.currentUser);
        if (!account) throw new Error('Please sign in again to continue.');
        Object.assign(account, user);
        return account;
    });
}
export async function subscribeNewsletter(email){const value=String(email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw new Error('Enter a valid email address.');local(data=>{data.newsletter||=[];if(!data.newsletter.some(item=>(typeof item==='string'?item:item.email)===value))data.newsletter.push({email:value,subscribedAt:new Date().toISOString()});});}
export async function bootstrapTravelX() {
    const name = location.pathname.split('/').pop();
    let user = currentUser();
    if (user) {
        try {
            const result = await apiRequest('/api/auth/session', {});
            user = local(data => {
                const index = data.users.findIndex(item => item.email === data.currentUser);
                if (index < 0) throw new Error('Please sign in again to continue.');
                const updated = {
                    ...result.user,
                    favorites: [...(result.user.favorites || [])],
                    bookings: [...(result.user.bookings || [])]
                };
                data.users[index] = updated;
                data.favorites = [...updated.favorites];
                data.bookings = [...updated.bookings];
                return updated;
            });
        } catch (error) {
            if (error.message !== 'Please sign in again to continue.') throw error;
            local(data => { data.currentUser = null; });
            user = null;
        }
    }
    window.__TRAVELX_AUTHENTICATED__ = Boolean(user);
    const protectedPages = new Set(['dashboard.html', 'checkout.html', 'confirmation.html', 'bookings.html', 'favorites.html', 'journeys.html', 'profile.html']);
    if (protectedPages.has(name) && !user) go('login.html');
    if (user && ['login.html', 'register.html'].includes(name)) go('dashboard.html');
    return read();
}
export async function authenticate(form, register) {
    const email = String(form.get('email') || '').trim().toLowerCase();
    const password = String(form.get('password') || '');
    if (!email || password.length < (register ? 8 : 1)) {
        throw new Error(register
            ? 'Enter a valid email and password of at least 8 characters.'
            : 'Enter your email and password.');
    }

    const name = String(form.get('name') || '').trim();
    if (register && !name) throw new Error('Enter your full name.');
    const { user: serverUser } = await apiRequest(`/api/auth/${register ? 'register' : 'login'}`, {
        name,
        email,
        password,
        rememberMe: !register && form.get('rememberMe') === 'on'
    });

    return local(data => {
        data.users ||= [];
        data.users = data.users.filter(item => String(item.email || '').toLowerCase() !== serverUser.email.toLowerCase());
        const user = {
            ...serverUser,
            favorites: [...(serverUser.favorites || [])],
            bookings: [...(serverUser.bookings || [])]
        };
        data.users.push(user);
        data.favorites = [...user.favorites];
        data.bookings = [...user.bookings];
        data.currentUser = user.email;
        window.__TRAVELX_AUTHENTICATED__ = true;
        return { user };
    });
}

export async function sendPasswordReset(email) {
    const result = await apiRequest('/api/auth/forgot-password', { email });
    return result.token ? { token: result.token } : null;
}

export async function completePasswordReset(token, password) {
    if (String(password || '').length < 8) throw new Error('Choose a password with at least 8 characters.');
    await apiRequest('/api/auth/reset-password', { token, password });
}

export async function signOutTravelX() {
    try {
        await apiRequest('/api/auth/logout', {});
    } catch (error) {
        console.error('Could not end the local data server session:', error);
    }
    local(data => { data.currentUser = null; });
    window.__TRAVELX_AUTHENTICATED__ = false;
    location.assign(new URL('/', location.origin).href);
}
document.addEventListener('click',event=>{const logout=event.target instanceof Element?event.target.closest('.logout'):null;if(!logout)return;event.preventDefault();signOutTravelX();});
