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

## Frontend setup

The Vite client lives in `client/` and uses the same API origin by default. Set `VITE_API_URL` only when the API is hosted separately.

```powershell
cd client
npm install
npm run dev
```

The public landing page is available at `/`; authenticated pages are under `/app`. The client stores only the JWT returned by the existing auth API in browser local storage and clears it on an unauthorized response.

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

Monitor creation takes provider (`render`, `vercel`, `railway`, `other`) and tier (`free`, `paid`). The server saves a policy snapshot: 300 seconds for free and 60 seconds for paid, with a 10-second timeout setting. `intervalSeconds` is not accepted from clients. API and website monitors use GET checks.

## Monitoring engine

The backend process runs a scheduler every five seconds. It atomically leases active due monitors, with a bounded concurrency of five. Each health check re-resolves and validates its target immediately before the request, pins the HTTP or HTTPS agent lookup to those validated addresses, keeps the original hostname for the Host header and TLS SNI, disables Axios proxy discovery and redirects, and applies the saved timeout (capped at 10 seconds) and a 64 KiB response limit. The tier cadence remains 300 seconds for free and 60 seconds for paid. Expected HTTP statuses count as successful; responses at or above the policy's configurable 3-second threshold are DEGRADED but remain successful.

After the HTTP request completes, a short MongoDB transaction verifies the lease token, records the result, updates the monitor and clears the lease. History is available at `GET /api/monitors/:id/checks?limit=25&before=<ISO timestamp>` and remains owner-scoped. Checks expire after 30 days by default; MongoDB TTL deletion is eventual. Set `HEALTH_CHECK_RETENTION_DAYS` to an integer from 1 to 365 to adjust it. Monitor deletion also removes its stored checks in a short transaction.

The scheduler starts only when `MONGODB_URI` is configured and connected. Use an always-running backend process for timely checks; sleeping or restarting free hosts delay monitoring. MongoDB transactions require a replica set or sharded deployment, as provided by MongoDB Atlas. The health-check tests mock outbound HTTP, so test execution does not contact arbitrary public websites.

## Incident management

An incident represents a sustained monitor outage. PulseOps opens one after two consecutive `DOWN` checks, keeps the same incident open during further failures, and resolves it after two consecutive successful checks. `DEGRADED` is successful for incident purposes; `UNKNOWN` and `PAUSED` do not advance either streak. A later outage can create a new incident after the previous one is resolved. Incident records contain only safe categories and summaries, never credentials, headers, or response bodies.

Authenticated incident endpoints are `GET /api/incidents?status=OPEN|RESOLVED&monitorId=<id>&page=1&limit=25`, `GET /api/incidents/:id`, and `GET /api/monitors/:id/incidents`. All queries are owner-scoped and paginated. Deleting a monitor removes its health checks and incidents in the same short transaction.

## Repository layout

- `client/` — reserved for the React/Vite frontend in a later phase.
- `server/src/config/` — environment and database configuration.
- `server/src/middleware/` — shared Express middleware, including error handling.
- `server/src/` — application and process entry points.
- `docs/architecture.md` — approved architecture, lifecycle, and security scope.

## Current milestone

Phase 1 provides the Express foundation and health route. Phase 2 adds authentication, owner-scoped monitor CRUD, provider/tier policy snapshots, and URL validation. Phase 3 adds the monitoring scheduler, pinned GET health checks, persisted check history, and the owner-scoped history endpoint. Phase 4 adds automatic incident lifecycle tracking and owner-scoped incident APIs. Phase 5 adds the React/Vite landing page, authenticated dashboard, monitor and incident views, Recharts response-time visualization, and five-second frontend polling. Rate limiting, API credentials, notifications and advanced response validation remain future enhancements.

## Deployment guide

For a demonstration deployment, host the backend on an always-running Render web service and the client on Vercel. Use MongoDB Atlas for the database. Render should use `server` as its root directory and run the backend start command, while Vercel should use `client` as the root directory and run `npm run build`. Set Vercel `VITE_API_URL` to the deployed backend origin plus `/api`, and set backend `CORS_ORIGIN` to the exact Vercel origin.

The scheduler is process-local. Run one continuously running backend instance for the demonstration; multiple backend instances require a deliberate scheduler ownership strategy before production scale-out.

## AI-Assisted Development — Code0

Code0, the AI coding assistant integrated into VS Code, was used throughout the development of PulseOps as a development and debugging assistant.

It supported implementation, code analysis, troubleshooting, testing, and deployment configuration. AI-generated suggestions were reviewed, modified where necessary, and verified through local testing and live application workflows.

### Key Code0-Assisted Activities

**1. Backend Architecture and REST API Development**
- Assisted in structuring the Express.js backend into modular components.
- Helped implement authentication, monitor management, and incident-related API endpoints.
- Supported request validation, middleware, and centralized error handling.
- Verified through API testing and authenticated application workflows.

**2. Frontend Development and API Integration**
- Assisted in developing the React dashboard and application pages.
- Helped integrate frontend components with backend REST APIs using Axios.
- Supported authentication state handling, monitor management, and dashboard data presentation.
- Verified by testing registration, login, and authenticated dashboard operations.

**3. Monitoring Scheduler and Health-Check Engine**
- Assisted in implementing scheduled health checks for registered monitors.
- Helped with monitoring policies, request validation, response-time tracking, and health-check persistence.
- Supported debugging of monitoring-related logic.
- Verified through automated tests and monitor health-check history.

**4. Automated Incident Lifecycle Management**
- Assisted in implementing incident creation and resolution logic.
- Helped establish the consecutive-failure and recovery rules.
- Supported handling of repeated failures and successful recovery scenarios.
- Independently verified by triggering monitor failures and restoring the expected HTTP response.

**5. Testing, Debugging, and Deployment**
- Assisted in identifying and resolving frontend/backend integration issues.
- Supported test execution, code checks, and production deployment configuration.
- Helped troubleshoot deployment environment variables and cross-origin resource sharing (CORS).
- Verified through passing test suites, frontend production build, and live application testing.

### Independent Verification

The final implementation was independently checked through:
- Backend syntax and validation checks.
- Unit and integration tests.
- Frontend production build.
- Authentication and monitor-management workflows.
- Incident creation and recovery scenarios.
- Live frontend-to-backend communication after deployment.

**Development approach:** Code0 was used as an assistance tool, not as a replacement for understanding or verification. Implementation decisions, debugging, testing, and final validation were reviewed during development.
