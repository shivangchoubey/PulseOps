# PulseOps

PulseOps is a deployment-aware infrastructure health and incident monitoring platform. It is a modular monolith with a React/Vite client and an Express/MongoDB server.

## Backend setup

Requirements: Node.js 20.19 or newer and npm. MongoDB is optional for the Phase 1 health route. A valid MongoDB connection string is required to verify database connectivity.

```powershell
cd server
Copy-Item .env.example .env
npm install
npm run dev
```

The API listens on port `5000` by default. Request `http://localhost:5000/api/health`; the response reports whether MongoDB is connected, disconnected, or not configured. Set `MONGODB_URI` in `server/.env` to connect to MongoDB. Do not commit `.env` files or credentials.

To check JavaScript syntax from `server/`, run:

```powershell
npm run check
```

## Repository layout

- `client/` — reserved for the React/Vite frontend in a later phase.
- `server/src/config/` — environment and database configuration.
- `server/src/middleware/` — shared Express middleware, including error handling.
- `server/src/` — application and process entry points.
- `docs/architecture.md` — approved architecture, lifecycle, and security scope.

## Current milestone

Phase 1 implements the Express foundation, Zod-validated environment configuration, optional MongoDB startup connection, Helmet/CORS setup, and the health route. Authentication, monitor CRUD, scheduled checks, incident management, and the frontend are deferred to later phases.
