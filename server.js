const crypto = require('node:crypto');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const ROOT = __dirname;
const USERS_FILE = path.join(ROOT, 'Front-end', 'data', 'users.json');
const PORT = Number(process.env.PORT) || 3002;
const PASSWORD_ITERATIONS = 210000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TEMP_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const sessions = new Map();
const resetTokens = new Map();
let userWrites = Promise.resolve();

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function sendJson(response, status, value, headers = {}) {
    response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...headers
    });
    response.end(JSON.stringify(value));
}

async function readJsonBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
        chunks.push(chunk);
    }
    try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'A JSON object is required.');
        }
        return body;
    } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(400, 'Request body must be valid JSON.');
    }
}

async function readUsers() {
    const value = JSON.parse(await fs.readFile(USERS_FILE, 'utf8'));
    if (!Array.isArray(value)) throw new Error('Front-end/data/users.json must contain a JSON array.');
    return value;
}

async function writeUsers(users) {
    const temporaryFile = `${USERS_FILE}.${process.pid}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(temporaryFile, `${JSON.stringify(users, null, 2)}\n`, { encoding: 'utf8' });
    try {
        await fs.rename(temporaryFile, USERS_FILE);
    } catch (error) {
        try {
            await fs.unlink(temporaryFile);
        } catch (cleanupError) {
            if (cleanupError.code !== 'ENOENT') console.error('Could not remove temporary user data file:', cleanupError);
        }
        throw error;
    }
}

function updateUsers(update) {
    const operation = userWrites.then(async () => {
        const users = await readUsers();
        const result = await update(users);
        await writeUsers(users);
        return result;
    });
    userWrites = operation.catch(() => {});
    return operation;
}

function normalizeEmail(value) {
    return String(value || '').trim().toLowerCase();
}

function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function passwordRecord(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    return new Promise((resolve, reject) => {
        crypto.pbkdf2(password, salt, PASSWORD_ITERATIONS, 32, 'sha256', (error, derivedKey) => {
            if (error) return reject(error);
            resolve({ passwordSalt: salt, passwordHash: derivedKey.toString('hex') });
        });
    });
}

function verifyPassword(password, salt, expectedHash) {
    return new Promise((resolve, reject) => {
        crypto.pbkdf2(password, salt, PASSWORD_ITERATIONS, 32, 'sha256', (error, derivedKey) => {
            if (error) return reject(error);
            const expected = Buffer.from(expectedHash, 'hex');
            resolve(expected.length === derivedKey.length && crypto.timingSafeEqual(derivedKey, expected));
        });
    });
}

function publicUser(user) {
    const safeUser = { ...user };
    delete safeUser.password;
    delete safeUser.passwordSalt;
    delete safeUser.passwordHash;
    delete safeUser.sessions;
    return safeUser;
}

function sessionToken(request) {
    return (request.headers.cookie || '')
        .split(';')
        .map(part => part.trim())
        .find(part => part.startsWith('travelx_session='))
        ?.slice('travelx_session='.length);
}

async function createSession(email, rememberMe = false) {
    const token = crypto.randomBytes(32).toString('hex');
    if (rememberMe) {
        await updateUsers(users => {
            const user = users.find(item => normalizeEmail(item.email) === email);
            if (!user) throw new HttpError(401, 'Please sign in again to continue.');
            const now = Date.now();
            user.sessions = (user.sessions || []).filter(item => item.expiresAt > now);
            user.sessions.push({
                tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
                expiresAt: now + SESSION_TTL_MS
            });
        });
        return `travelx_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`;
    }
    sessions.set(token, { email, expiresAt: Date.now() + TEMP_SESSION_TTL_MS });
    return `travelx_session=${token}; HttpOnly; SameSite=Strict; Path=/`;
}

async function sessionEmail(request) {
    const token = sessionToken(request);
    if (!token) return null;
    const session = token && sessions.get(token);
    if (session) {
        if (session.expiresAt > Date.now()) return session.email;
        sessions.delete(token);
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = (await readUsers()).find(item =>
        (item.sessions || []).some(saved => saved.tokenHash === tokenHash && saved.expiresAt > Date.now())
    );
    return user ? normalizeEmail(user.email) : null;
}

async function register(body, response) {
    const name = String(body.name || '').trim();
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!name || name.length > 150) throw new HttpError(400, 'Enter a name of 1 to 150 characters.');
    if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
    if (password.length < 8) throw new HttpError(400, 'Choose a password with at least 8 characters.');

    const credentials = await passwordRecord(password);
    const user = await updateUsers(users => {
        if (users.some(item => normalizeEmail(item.email) === email)) {
            throw new HttpError(409, 'An account with this email already exists.');
        }
        const created = {
            id: crypto.randomUUID(),
            name,
            email,
            ...credentials,
            country: '',
            phone: '',
            avatar: 'photo-1534528741775-53994a69daeb',
            favorites: [],
            bookings: []
        };
        users.push(created);
        return publicUser(created);
    });
    sendJson(response, 201, { user }, { 'Set-Cookie': await createSession(email) });
}

async function login(body, response) {
    const email = normalizeEmail(body.email);
    const password = String(body.password || '');
    if (!validEmail(email) || !password) throw new HttpError(400, 'Enter your email and password.');

    const user = await updateUsers(async users => {
        const found = users.find(item => normalizeEmail(item.email) === email);
        let matches = false;
        if (found && typeof found.passwordSalt === 'string' && typeof found.passwordHash === 'string') {
            matches = await verifyPassword(password, found.passwordSalt, found.passwordHash);
        } else if (found && typeof found.password === 'string') {
            matches = found.password === password;
            if (matches) {
                Object.assign(found, await passwordRecord(password));
                delete found.password;
            }
        }
        if (!matches) throw new HttpError(401, 'Email or password is incorrect.');
        return publicUser(found);
    });
    sendJson(response, 200, { user }, { 'Set-Cookie': await createSession(email, body.rememberMe === true) });
}

async function requestPasswordReset(body, response) {
    const email = normalizeEmail(body.email);
    if (!validEmail(email)) throw new HttpError(400, 'Enter a valid email address.');
    const users = await readUsers();
    if (!users.some(user => normalizeEmail(user.email) === email)) {
        sendJson(response, 200, { token: null });
        return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    resetTokens.set(token, { email, expiresAt: Date.now() + RESET_TTL_MS });
    sendJson(response, 200, { token });
}

async function resetPassword(body, response) {
    const token = String(body.token || '');
    const password = String(body.password || '');
    const reset = resetTokens.get(token);
    if (!reset || reset.expiresAt <= Date.now()) {
        resetTokens.delete(token);
        throw new HttpError(400, 'This reset link is invalid or expired.');
    }
    if (password.length < 8) throw new HttpError(400, 'Choose a password with at least 8 characters.');
    const credentials = await passwordRecord(password);
    await updateUsers(users => {
        const user = users.find(item => normalizeEmail(item.email) === reset.email);
        if (!user) throw new HttpError(400, 'This reset link is invalid or expired.');
        Object.assign(user, credentials);
        delete user.password;
    });
    resetTokens.delete(token);
    sendJson(response, 200, { success: true });
}

async function updateProfile(body, email, response) {
    const name = String(body.name || '').trim();
    const phone = String(body.phone || '').trim();
    const country = String(body.country || '').trim();
    const avatar = String(body.avatar || '');
    if (!name || name.length > 150) throw new HttpError(400, 'Enter a name of 1 to 150 characters.');
    if (phone.length > 40 || country.length > 100) throw new HttpError(400, 'Profile details exceed the allowed length.');
    if (avatar.length > 6 * 1024 * 1024 || (avatar && !/^data:image\/(?:jpeg|png|webp);base64,/.test(avatar) && !/^[a-zA-Z0-9-]+$/.test(avatar))) {
        throw new HttpError(400, 'Choose a supported profile image.');
    }
    const user = await updateUsers(users => {
        const found = users.find(item => normalizeEmail(item.email) === email);
        if (!found) throw new HttpError(401, 'Please sign in again to continue.');
        Object.assign(found, { name, phone, country, avatar });
        return publicUser(found);
    });
    sendJson(response, 200, { user });
}

async function syncAccount(body, email, response) {
    const favorites = body.favorites;
    const bookings = body.bookings;
    if (!Array.isArray(favorites) || favorites.length > 1000 || !favorites.every(item => typeof item === 'string' && item.length <= 100)) {
        throw new HttpError(400, 'Favorites data is invalid.');
    }
    if (!Array.isArray(bookings) || bookings.length > 1000 || !bookings.every(item => item && typeof item === 'object' && !Array.isArray(item))) {
        throw new HttpError(400, 'Bookings data is invalid.');
    }
    await updateUsers(users => {
        const user = users.find(item => normalizeEmail(item.email) === email);
        if (!user) throw new HttpError(401, 'Please sign in again to continue.');
        user.favorites = [...new Set(favorites)];
        user.bookings = bookings;
    });
    sendJson(response, 200, { success: true });
}

async function handleApi(request, response, pathname) {
    if (request.method !== 'POST') {
        sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'POST' });
        return;
    }
    const body = await readJsonBody(request);
    if (pathname === '/api/auth/register') return register(body, response);
    if (pathname === '/api/auth/login') return login(body, response);
    if (pathname === '/api/auth/forgot-password') return requestPasswordReset(body, response);
    if (pathname === '/api/auth/reset-password') return resetPassword(body, response);
    if (pathname === '/api/auth/logout') {
        const token = sessionToken(request);
        if (token && !sessions.delete(token)) {
            const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
            await updateUsers(users => {
                for (const user of users) {
                    if (Array.isArray(user.sessions)) {
                        user.sessions = user.sessions.filter(saved => saved.tokenHash !== tokenHash);
                    }
                }
            });
        }
        sendJson(response, 200, { success: true }, { 'Set-Cookie': 'travelx_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
        return;
    }
    if (pathname === '/api/auth/session') {
        const email = await sessionEmail(request);
        const user = email && (await readUsers()).find(item => normalizeEmail(item.email) === email);
        if (!user) throw new HttpError(401, 'Please sign in again to continue.');
        sendJson(response, 200, { user: publicUser(user) });
        return;
    }
    const email = await sessionEmail(request);
    if (!email) throw new HttpError(401, 'Please sign in again to continue.');
    if (pathname === '/api/account/profile') return updateProfile(body, email, response);
    if (pathname === '/api/account/sync') return syncAccount(body, email, response);
    sendJson(response, 404, { error: 'API route not found.' });
}

function contentType(filePath) {
    const types = {
        '.css': 'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.jpeg': 'image/jpeg',
        '.jpg': 'image/jpeg',
        '.js': 'text/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.mp4': 'video/mp4',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp'
    };
    return types[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
}

async function serveStatic(request, response, pathname) {
    let decodedPath;
    try {
        decodedPath = decodeURIComponent(pathname);
    } catch {
        sendJson(response, 400, { error: 'Invalid URL path.' });
        return;
    }
    const relativePath = decodedPath.replace(/^[/\\]+/, '') || 'index.html';
    const filePath = path.resolve(ROOT, relativePath);
    const relativeToRoot = path.relative(ROOT, filePath);
    if (relativeToRoot.startsWith('..') || path.isAbsolute(relativeToRoot)) {
        sendJson(response, 403, { error: 'Forbidden.' });
        return;
    }
    if (relativeToRoot.toLowerCase() === path.join('Front-end', 'data', 'users.json').toLowerCase()) {
        sendJson(response, 404, { error: 'Not found.' });
        return;
    }
    try {
        const stat = await fs.stat(filePath);
        if (!stat.isFile()) {
            sendJson(response, 404, { error: 'Not found.' });
            return;
        }
        response.writeHead(200, {
            'Content-Type': contentType(filePath),
            'Content-Length': stat.size,
            'Cache-Control': ['.html', '.css', '.js', '.json'].includes(path.extname(filePath).toLowerCase())
                ? 'no-cache, no-store, must-revalidate'
                : 'public, max-age=300'
        });
        if (request.method === 'HEAD') response.end();
        else fsSync.createReadStream(filePath).pipe(response);
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
            sendJson(response, 404, { error: 'Not found.' });
            return;
        }
        throw error;
    }
}

const server = http.createServer(async (request, response) => {
    try {
        const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
        if (pathname.startsWith('/api/')) {
            await handleApi(request, response, pathname);
            return;
        }
        if (request.method !== 'GET' && request.method !== 'HEAD') {
            sendJson(response, 405, { error: 'Method not allowed.' }, { Allow: 'GET, HEAD' });
            return;
        }
        await serveStatic(request, response, pathname);
    } catch (error) {
        const status = error instanceof HttpError ? error.status : 500;
        if (status === 500) console.error('TravelX local server error:', error);
        if (!response.headersSent) sendJson(response, status, { error: status === 500 ? 'The local data server could not complete the request.' : error.message });
        else response.destroy(error);
    }
});

async function initializeUserStore() {
    await fs.mkdir(path.dirname(USERS_FILE), { recursive: true });
    try {
        await fs.writeFile(USERS_FILE, '[]\n', { encoding: 'utf8', flag: 'wx' });
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
    }
}

initializeUserStore().then(() => {
    server.listen(PORT, '127.0.0.1', () => {
        console.log(`TravelX is running at http://127.0.0.1:${PORT}/`);
        console.log('Account data is stored in Front-end/data/users.json and mirrored in browser localStorage.');
    });
}).catch(error => {
    console.error('Could not initialize the local account data file:', error);
    process.exitCode = 1;
});
