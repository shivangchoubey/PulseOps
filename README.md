# PulseOps

**Deployment-aware infrastructure health monitoring and incident management platform.**

PulseOps helps developers monitor deployed applications, track health-check history, and automatically identify and resolve incidents based on consecutive health-check failures and recoveries.

## Live Demo

- **Frontend:** https://pulseops-monitoring-five.vercel.app
- **Backend API:** https://pulseops-w31l.onrender.com
- **Health Check:** https://pulseops-w31l.onrender.com/api/health
- **GitHub Repository:** https://github.com/shivangchoubey/PulseOps
- **Screenshots & Demo Video:** [Add Google Drive link]

## Features

- User registration and login with JWT authentication.
- Create, view, update, pause, resume, and delete monitors.
- Monitor deployed applications through HTTP health checks.
- Provider and hosting-tier-based monitoring policies.
- Automatic monitoring scheduler and persistent health-check history.
- Response-time tracking and visualization.
- Automatic incident creation after consecutive failures.
- Automatic incident resolution after consecutive successful checks.
- Owner-scoped monitor and incident data.
- Input validation, centralized error handling, and security middleware.
- Responsive React dashboard with periodic data refresh.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS, Recharts |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcryptjs |
| Validation | Zod |
| Monitoring | Axios, node-cron |
| Deployment | Vercel, Render |
| Development | Git, GitHub, Code0 |

## Architecture

PulseOps follows a modular monolith architecture.

- **Client:** React application responsible for authentication, dashboard views, monitor management, and incident visualization.
- **API:** Express REST API handles authentication, validation, monitor operations, and incident management.
- **Database:** MongoDB stores users, monitors, health-check records, and incidents.
- **Monitoring scheduler:** Periodically checks active monitors and persists their results.
- **Incident engine:** Tracks consecutive failures and recoveries to manage incident states.

## Repository Structure

```text
PulseOps/
├── client/
│   ├── src/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── api.js
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── jobs/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/
│   └── package.json
├── docs/
│   └── architecture.md
└── README.md
```

## Local Setup

### Prerequisites

- Node.js 20.19 or newer
- npm
- MongoDB database

### 1. Clone the repository

```bash
git clone https://github.com/shivangchoubey/PulseOps.git
cd PulseOps
```

### 2. Configure the backend

```bash
cd server
npm install
```

Create a `.env` file using `.env.example` and configure:

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_of_at_least_32_characters
CORS_ORIGIN=http://localhost:5173
HEALTH_CHECK_RETENTION_DAYS=30
```

Start the backend:

```bash
npm run dev
```

Backend health endpoint:

```text
http://localhost:5000/api/health
```

### 3. Configure the frontend

Open another terminal:

```bash
cd client
npm install
```

Create a `.env` file:

```env
VITE_API_URL=http://localhost:5000/api
```

Start the frontend:

```bash
npm run dev
```

Open `http://localhost:5173`.

**Security:** Never commit `.env` files, database credentials, or JWT secrets.

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a user |
| POST | `/api/auth/login` | Authenticate a user |
| GET | `/api/auth/me` | Get authenticated user |
| GET | `/api/monitors` | List monitors |
| POST | `/api/monitors` | Create monitor |
| GET | `/api/monitors/:id` | Get monitor details |
| PATCH | `/api/monitors/:id` | Update monitor |
| DELETE | `/api/monitors/:id` | Delete monitor |
| POST | `/api/monitors/:id/pause` | Pause monitor |
| POST | `/api/monitors/:id/resume` | Resume monitor |
| GET | `/api/monitors/:id/checks` | Get health-check history |
| GET | `/api/incidents` | List incidents |
| GET | `/api/incidents/:id` | Get incident details |

## Monitoring and Incident Lifecycle

- The scheduler runs periodically and processes active monitors that are due for checking.
- Free-tier monitors use a 300-second interval; paid-tier monitors use a 60-second interval.
- Health-check results and response times are stored in MongoDB.
- Two consecutive `DOWN` checks open an incident.
- Further failures keep the same incident open.
- Two consecutive successful checks resolve the incident.
- `DEGRADED` checks count as successful for incident resolution.
- Health-check history is retained for 30 days by default.

The monitoring scheduler runs within the backend process. A sleeping or restarting hosting instance can delay checks. MongoDB transactions require a replica set or sharded deployment.

## Testing

The following test results were obtained during development:

| Test | Result |
|---|---|
| `npm run check` | Passed |
| `npm test` | 32 passed, 1 skipped |
| `npm run test:integration` | 9 passed |
| Frontend `npm run build` | Passed |
| `git diff --check` | Passed |

Integration tests use a separate test database configured through `MONGODB_TEST_URI`.

## Deployment

PulseOps is deployed using:

- **Frontend:** Vercel
- **Backend:** Render
- **Database:** MongoDB Atlas

Important deployment environment variables:

**Vercel**

```env
VITE_API_URL=https://pulseops-w31l.onrender.com/api
```

**Render**

```env
NODE_ENV=production
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_secure_secret
CORS_ORIGIN=https://pulseops-monitoring-five.vercel.app
HEALTH_CHECK_RETENTION_DAYS=30
```

The backend should run as a continuously available service for timely monitoring. The current free hosting plan may sleep during inactivity.

## AI-Assisted Development — Code0

Code0, the VS Code AI coding assistant, was used during development to support implementation, debugging, testing, and code review.

Document the following activities with the actual prompts/tasks used and the outcomes independently verified:

1. **[Code0 activity 1]** — Describe the implementation task and what was independently tested.
2. **[Code0 activity 2]** — Describe the debugging or issue-resolution task and its verified result.
3. **[Code0 activity 3]** — Describe the testing or validation task and its result.
4. **[Optional activity 4]** — Add another genuine Code0 contribution.
5. **[Optional activity 5]** — Add another genuine Code0 contribution.

AI-generated suggestions were reviewed and tested before being accepted into the application.

## Current Limitations

- The monitoring scheduler is process-local and requires an available backend instance.
- Free hosting may introduce delays when the service sleeps.
- Notifications and advanced response validation are not currently implemented.
- The current application is designed as a demonstration project, not a fully distributed monitoring service.

## Screenshots

See the [PulseOps screenshots and demonstration folder](ADD_GOOGLE_DRIVE_LINK_HERE).

## Author

**Shivang Choubey**

- GitHub: https://github.com/shivangchoubey/
- LinkedIn: https://www.linkedin.com/in/shivangchoubey01

---

*Built as a practical MERN stack application demonstrating authentication, infrastructure monitoring, health-check persistence, and automated incident management.*
