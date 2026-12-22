# TravelX

TravelX is a multi-page travel discovery and booking demo. Page markup is stored in the HTML files, styles in `Front-end/css/`, and the destination/trip catalogs in `Front-end/data/destinations.json` and `Front-end/data/trips.json`.

## Run locally with JSON-backed accounts

Install Node.js, open a terminal in this project directory, and run:

```text
npm start
```

Then open `http://127.0.0.1:3002/`. Use this local server instead of VS Code Live Preview or Python's static server for registration and login: static file servers cannot write to project JSON files.

The Node server exposes the local authentication API and serves the website. It writes user accounts, salted PBKDF2 password verifiers, profile details, favorites, and bookings to `Front-end/data/users.json`, while mirroring the active account and page state in browser LocalStorage. The server does not expose `users.json` as a public static file. Other mutable demo data, including theme and newsletter subscriptions, remains in LocalStorage.

## Data files

The destination and trip catalogs are read from JSON files in `Front-end/data/`. `users.json` is the writable account store for the local server. Account-dependent data is synchronized to it when the server is running; browser LocalStorage acts as the local UI/session mirror. Newsletter subscriptions and theme preferences remain in LocalStorage.

This is a local presentation/demo server, not production authentication. It is bound to the local machine, does not send password-reset emails, and does not process payments. Do not expose it to the public internet or use real credentials.
