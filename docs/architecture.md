# PulseOps architecture

## Scope and structure

PulseOps uses a modular monolith: one Node.js/Express backend and one React/Vite frontend, with MongoDB accessed through Mongoose. The initial repository layout is:

```text
client/
server/
  src/
    config/
    controllers/
    middleware/
    models/
    routes/
    services/
    validators/
    jobs/
    utils/
    app.js
    server.js
  .env.example
  package.json
docs/
  architecture.md
```

The backend configures Express with Helmet, CORS, and a bounded JSON parser; validates environment settings with Zod; connects to MongoDB with Mongoose when configured; serves `GET /api/health`; and handles errors centrally. Phase 2 adds the User and Monitor models, JWT authentication, owner-scoped CRUD, a policy service, and URL validation. The scheduler and actual target checks remain future work.

## Planned data model

The four primary Mongoose models are planned as follows:

- **User** — normalized unique email, bcrypt password hash, and timestamps. Password hashes are never serialized.
- **Monitor** — owner `userId`, name, URL, website/API type, provider, tier, GET method for the initial release, expected status codes, computed policy snapshot, active/current state, consecutive result counters, last-check data, next due time, and lease expiry. Index owner plus creation time and active plus next-check time.
- **HealthCheck** — monitor and owner references, check time, success/failure outcome, resulting monitor status, HTTP status, response time, safe error category/message, and expiration time. Index monitor plus descending check time and owner plus descending check time. A TTL index on `expiresAt` removes expired rows eventually.
- **Incident** — monitor and owner references, safe title/severity, open/resolved state, failure and recovery summaries/timestamps. Index owner plus status plus start time; enforce at most one open incident per monitor with a partial unique index.

References link checks and incidents to their monitor and owner. Every user-facing query must include the authenticated owner ID, including lookups by record ID. Health-check history defaults to 30 days and is controlled by `HEALTH_CHECK_RETENTION_DAYS` (1–365). The service writes `expiresAt`; MongoDB TTL removal is eventual, so records can remain visible for a short period past expiry. Deleting a monitor removes its check records in a short transaction.

## Deployment-aware monitoring policy

`MonitoringPolicyService` is the sole place that derives policy. The current defaults are **300 seconds for free tiers** and **60 seconds for paid tiers**. Monitor creation and provider/tier changes ask the backend policy service to resolve settings; clients never choose the interval. Store the result as a policy snapshot on each monitor. It includes interval, timeout, and policy version. Provider override maps are reserved for future differentiation; all current providers share tier defaults.

Keep provider-specific overrides possible, even if Render, Vercel, Railway, and Other initially share the tier defaults. Future policy values can include request timeout, bounded retry count, and a policy version. A five-minute cadence does not guarantee a free hosting service remains warm or avoids cold starts; providers have different sleep and resource behavior.

## Check and incident lifecycle

The scheduler is part of the continuously running backend process and is independent of the browser. It polls every five seconds, claims only active, non-paused monitors whose `nextCheckAt` is due, and uses an atomic `findOneAndUpdate` lease claim. The lease lasts 30 seconds; a crashed process leaves a lease that expires. In-process check concurrency is capped at five and node-cron prevents overlapping scheduler ticks. The saved provider/tier policy still sets the monitor cadence to 300 seconds for free or 60 seconds for paid.

`HealthCheckService` re-resolves the host immediately before each outbound GET, validates every DNS address, and pins Node's HTTP/HTTPS agent lookup to those validated answers. It retains the hostname for Host and TLS SNI, sets Axios `proxy: false`, disables redirects, bounds the response to 64 KiB, and uses the monitor policy timeout capped at 10 seconds. Expected status codes count as success. A successful response at or above the policy's configurable 3-second `degradedThresholdMs` sets status to `DEGRADED` but remains a success; a request failure or unexpected status is a failure. Errors stored in history use fixed safe categories and messages without upstream response text, headers, credentials, or raw exception details.

The HTTP request finishes before MongoDB session creation. A short transaction then verifies the current lease token, writes the HealthCheck row, updates monitor status/counters/last-result/next-check data, and clears the lease. A stale token cannot persist or overwrite a later check. If a monitor was paused while a request was in flight, the result is recorded and the lease is cleared, while `PAUSED` state is preserved. Health history is owner-scoped through `GET /api/monitors/:id/checks`, bounded to 1–100 records, and retained for 30 days by default (`HEALTH_CHECK_RETENTION_DAYS`, 1–365); MongoDB TTL cleanup is eventual.

The scheduler coordinates due work and `HealthCheckService` records each check. `IncidentService` runs inside the same short, post-request transaction after lease verification. It opens one incident after two consecutive `DOWN` results, leaves it open through further failures, and resolves it after two consecutive successful (`UP` or `DEGRADED`) results. `UNKNOWN` and `PAUSED` do not alter streaks, pausing does not resolve an incident, and monitor deletion removes incidents with checks. A partial unique index permits only one `OPEN` incident per monitor, including under competing scheduler attempts. Incident APIs are `GET /api/incidents`, `GET /api/incidents/:id`, and `GET /api/monitors/:id/incidents`; all require authentication and owner-scoped filters. GET is the only executed method; POST, PUT, and PATCH can follow once the GET engine is stable. DELETE is not a monitoring method. Advanced JSON-path response validation is deferred.

## Security and reliability requirements

The following controls are required across the project:

- **SSRF:** permit only HTTP/HTTPS; reject localhost, private, loopback, link-local, multicast, and cloud metadata destinations; resolve DNS and validate all returned addresses before connecting; disable redirects or validate every redirect target. Address pinning is needed to mitigate DNS rebinding.
- **Authentication and ownership:** hash passwords with bcrypt, validate JWT signature and expiry, and enforce owner-scoped queries for monitors, checks, and incidents.
- **Credentials:** encrypt API credential values at rest with an environment-held key; never return them to the client or include them in logs, check records, or error messages.
- **Validation and abuse controls:** use Zod for request bodies, parameters, and query values; whitelist fields; bound payloads and pagination; add login and general API rate limits and a per-user monitor cap.
- **Scheduler and HTTP safety:** use atomic leases, bounded worker concurrency, finite HTTP timeouts, and a small retry policy.
- **Data retention:** define and apply a check-history retention period and report its effect on uptime analytics.
- **Hosting:** the scheduler requires an always-running backend process. Free hosts may sleep or restart and cause checks to be delayed; a continuously running small instance is the practical demo option.

### Implemented by the end of Phase 5

- Helmet security headers and a configured CORS origin.
- Zod validation for `NODE_ENV`, `PORT`, `CORS_ORIGIN`, optional `MONGODB_URI`, and required `JWT_SECRET` (at least 32 characters).
- A generic centralized error response and logs limited to request method, path, and status (no body, headers, or raw error).
- A 100 KB JSON request-body limit.
- bcryptjs password hashing with 12 rounds and an enforced 72-byte password limit; hashes are excluded from normal model selection and public responses.
- JWT bearer authentication with HS256 verification and a one-day expiry; protected operations scope records by authenticated user ID.
- Zod request validation, duplicate-email conflict handling, and generic invalid-credential errors.
- URL input checks for HTTP/HTTPS, no URL credentials, local names, private/loopback/link-local/reserved IPs and common cloud metadata targets. DNS results are checked and a mixed public/private answer is rejected.
- Provider/tier policy snapshot generation; API clients cannot set monitoring intervals.
- Runtime DNS revalidation and connection-level IP pinning with IPv4/IPv6 support, original Host/SNI, `proxy: false`, and no redirects.
- Five-second scheduler polling with atomic expiring leases, bounded concurrency, and active/non-paused/due filtering.
- Bounded HTTP GET checks (10-second maximum timeout and 64 KiB response ceiling), fixed safe error records, and a configurable 3-second DEGRADED threshold.
- HealthCheck persistence and monitor result updates in a short post-request transaction with lease-token verification; 30-day default TTL retention and an owner-scoped history endpoint.
- Incident persistence with a partial unique open-incident index, automatic two-failure opening and two-success resolution, safe failure details, owner-scoped incident APIs, and monitor deletion cleanup.
- A Vite/React client with centralized Axios integration, JWT-protected routes, warm editorial landing and workspace layouts, real monitor/check/incident views, Recharts response-time history, and five-second polling that pauses while the tab is hidden.

### Still planned or limited after Phase 3

Authentication and general API rate limiting remain outstanding. API credentials are not collected in the current GET-only release. Health checks do not retry requests; failures are recorded after one bounded attempt. Incident notifications and advanced analytics remain deferred. The scheduler requires a continuously running backend process, and transaction-backed result persistence requires MongoDB replica-set or sharded transaction support. TTL retention is eventual rather than an exact deletion deadline. The frontend polling interval is five seconds and is not a substitute for multi-instance scheduler coordination.

## Frontend architecture

The client is a Vite React single-page application. `src/api.js` is the centralized Axios client and attaches the stored JWT, maps safe backend error messages, and clears the session on a 401 response. `src/hooks/usePollingResource.js` provides guarded five-second polling with visibility pausing, interval cleanup, in-flight request protection and stale-response checks. Public pages are in `src/pages/Public.jsx`; authenticated workspace pages are in `src/pages/AppPages.jsx`; the warm beige/dark navigation visual system is in `src/styles.css`. Dashboard counts are derived from monitor and incident APIs rather than fabricated.

## Deployment notes

Use MongoDB Atlas, one continuously running Render backend instance, and a Vercel client build rooted at `client/`. Configure `VITE_API_URL` on Vercel and exact `CORS_ORIGIN` plus `MONGODB_URI` and `JWT_SECRET` on Render. React Router fallback behavior must be enabled by the frontend host for direct `/app` refreshes. Do not run multiple scheduler-bearing backend instances without a deployment-level ownership plan.
