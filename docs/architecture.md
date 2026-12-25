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
- **HealthCheck** — monitor and owner references, check time, success, HTTP status, response time, safe error category/message, and attempt count. Index monitor plus descending check time and owner plus descending check time.
- **Incident** — monitor and owner references, open/resolved state, start and resolution times, failure/success timestamps, and acknowledgement fields. Index owner plus status plus start time; enforce at most one open incident per monitor with a partial unique index.

References link checks and incidents to their monitor and owner. Every user-facing query must include the authenticated owner ID, including lookups by record ID. A chosen detail-history retention period (initial proposal: 30 days) can use a TTL index on `HealthCheck.checkedAt`; TTL removal is eventual, and the period should remain configurable.

## Deployment-aware monitoring policy

`MonitoringPolicyService` is the sole place that derives policy. The current defaults are **300 seconds for free tiers** and **60 seconds for paid tiers**. Monitor creation and provider/tier changes ask the backend policy service to resolve settings; clients never choose the interval. Store the result as a policy snapshot on each monitor. It includes interval, timeout, and policy version. Provider override maps are reserved for future differentiation; all current providers share tier defaults.

Keep provider-specific overrides possible, even if Render, Vercel, Railway, and Other initially share the tier defaults. Future policy values can include request timeout, bounded retry count, and a policy version. A five-minute cadence does not guarantee a free hosting service remains warm or avoids cold starts; providers have different sleep and resource behavior.

## Check and incident lifecycle

The future scheduler runs in the continuously running backend process, independent of the browser. It selects active monitors due for a check and atomically claims each monitor with a short lease so a slow or overlapping scheduler tick cannot run the same monitor concurrently. Work should be bounded by HTTP timeouts and a small retry limit. A crashed process leaves a lease that expires.

The future `HealthCheckService` performs the initial GET request, validates the returned HTTP status against the monitor’s configured expected status codes, records elapsed time and a sanitized outcome, and updates monitor state. A successful but slow response can be `DEGRADED`; it is still a success and does not increment the failure streak. A failed request or unexpected status is a failure. Two consecutive failures open an incident; two consecutive successful checks resolve it. `UNKNOWN` is the initial state, and paused monitors use `PAUSED`. A concrete latency threshold for `DEGRADED` is a policy setting to define when the check service is implemented.

The scheduler coordinates due work, `HealthCheckService` records each check, and `IncidentService` applies the failure/recovery transitions. GET is the only executed method in the first monitoring phase. POST, PUT, and PATCH can be added after GET monitoring works; DELETE is not a monitoring method. Advanced JSON-path response validation is deferred.

## Security and reliability requirements

The following controls are required across the project:

- **SSRF:** permit only HTTP/HTTPS; reject localhost, private, loopback, link-local, multicast, and cloud metadata destinations; resolve DNS and validate all returned addresses before connecting; disable redirects or validate every redirect target. Address pinning is needed to mitigate DNS rebinding.
- **Authentication and ownership:** hash passwords with bcrypt, validate JWT signature and expiry, and enforce owner-scoped queries for monitors, checks, and incidents.
- **Credentials:** encrypt API credential values at rest with an environment-held key; never return them to the client or include them in logs, check records, or error messages.
- **Validation and abuse controls:** use Zod for request bodies, parameters, and query values; whitelist fields; bound payloads and pagination; add login and general API rate limits and a per-user monitor cap.
- **Scheduler and HTTP safety:** use atomic leases, bounded worker concurrency, finite HTTP timeouts, and a small retry policy.
- **Data retention:** define and apply a check-history retention period and report its effect on uptime analytics.
- **Hosting:** the scheduler requires an always-running backend process. Free hosts may sleep or restart and cause checks to be delayed; a continuously running small instance is the practical demo option.

### Implemented by the end of Phase 2

- Helmet security headers and a configured CORS origin.
- Zod validation for `NODE_ENV`, `PORT`, `CORS_ORIGIN`, optional `MONGODB_URI`, and required `JWT_SECRET` (at least 32 characters).
- A generic centralized error response and logs limited to request method, path, and status (no body, headers, or raw error).
- A 100 KB JSON request-body limit.
- bcryptjs password hashing with 12 rounds and an enforced 72-byte password limit; hashes are excluded from normal model selection and public responses.
- JWT bearer authentication with HS256 verification and a one-day expiry; protected operations scope records by authenticated user ID.
- Zod request validation, duplicate-email conflict handling, and generic invalid-credential errors.
- URL input checks for HTTP/HTTPS, no URL credentials, local names, private/loopback/link-local/reserved IPs and common cloud metadata targets. DNS results are checked and a mixed public/private answer is rejected.
- Provider/tier policy snapshot generation; API clients cannot set monitoring intervals.

### Still planned or limited after Phase 2

Authentication rate limiting, general API rate limiting, API credential encryption (credentials are not collected in Phase 2), atomic scheduler leases, bounded request retries, redirect target validation, address pinning against DNS rebinding, monitoring-data retention cleanup, HealthCheck and Incident models, the scheduler, HTTP health-check execution, incident lifecycle, analytics, and the frontend are not implemented yet. URL DNS checks happen on monitor create/update only; because no check executor exists, runtime DNS pinning and redirect enforcement must be added before making outbound requests. The server does not yet perform health checks against user targets.
