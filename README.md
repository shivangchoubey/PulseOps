# PulseOps

PulseOps is a deployment-aware infrastructure health and incident monitoring platform. It is a modular monolith with a React/Vite client and an Express/MongoDB server.

## Backend setup

Requirements: Node.js 20.19 or newer, npm, and MongoDB for authentication and monitor APIs.

```powershell
cd server
Copy-Item .env.example .env
npm install
npm run dev
```

Set `JWT_SECRET` to a private random value of at least 32 characters and `MONGODB_URI` to your MongoDB database in `server/.env`. The API listens on port `5000` by default. Request `http://localhost:5000/api/health`; the response reports whether MongoDB is connected. Do not commit `.env` files or credentials.

To check JavaScript syntax from `server/`, run:

```powershell
npm run check
npm test
```

Integration tests use a dedicated database named `pulseops_test`. Set `MONGODB_TEST_URI` to that isolated database and run `npm run test:integration`. Integration tests do not run against `MONGODB_URI` and clean up only the uniquely created test users and monitors.

## Phase 2 API

- `POST /api/auth/register` — create an account and return a bearer token.
- `POST /api/auth/login` — authenticate and return a bearer token.
- `GET /api/auth/me` — return the authenticated user's public profile.
- `GET /api/monitors` and `POST /api/monitors` — list or create owned monitors.
- `GET /api/monitors/:id` and `PATCH /api/monitors/:id` — inspect or edit an owned monitor.
- `DELETE /api/monitors/:id`, `POST /api/monitors/:id/pause`, and `POST /api/monitors/:id/resume` — manage an owned monitor.

Monitor creation takes provider (`render`, `vercel`, `railway`, `other`) and tier (`free`, `paid`). The server saves a policy snapshot: 300 seconds for free and 60 seconds for paid, with a 10-second timeout setting. `intervalSeconds` is not accepted from clients. API and website monitors currently use GET only; no HTTP checks run yet.

## Repository layout

- `client/` — reserved for the React/Vite frontend in a later phase.
- `server/src/config/` — environment and database configuration.
- `server/src/middleware/` — shared Express middleware, including error handling.
- `server/src/` — application and process entry points.
- `docs/architecture.md` — approved architecture, lifecycle, and security scope.

## Current milestone

Phase 1 provides the Express foundation and health route. Phase 2 adds authentication, owner-scoped monitor CRUD, provider/tier policy snapshots, and URL validation. The scheduler, actual target checks, incidents, frontend, rate limiting, credentials encryption, and advanced response validation remain deferred.
