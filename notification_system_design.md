# Notification System — Final Design

Author: Submission-ready (no personal names or Affordmed in repo/README/commits)

This document is the complete system design and implementation guide for the Campus Notification system (final submission). It contains the API contracts, architecture decisions, data model, logging middleware spec, stage-by-stage deliverables, operational runbook and submission checklist.

---

## Goals & Constraints

- Small full-stack app that exposes REST APIs and a simple React frontend (Material UI).
- Mandatory: reusable logging middleware that posts structured logs to the evaluator `/logs` endpoint using a bearer token.
- Follow strict lowercase enums for logging payloads.
- Do not commit secrets (clientSecret, tokens). Keep repo public and free of personal names.

---

## High-level Architecture

- Frontend: React + Material UI. Runs on `http://localhost:3000` in dev.
- Backend: Node.js + Express proxy at `http://localhost:4000` that implements API endpoints and integrates `middleware/logging.middleware.js`.
- Test/Evaluator: external evaluation endpoints (registration, auth, logs, notifications) reachable at `http://4.224.186.213`.
- Data store: PostgreSQL (recommended) for production; for the evaluation, storing minimal state in-memory is acceptable but DB schemas are provided.

Diagram (conceptual):

Frontend <--> Backend (Express + logging middleware) --> Evaluator APIs
|
--> Persistent DB (Postgres)

---

## Folder Layout (repo)

- `middleware/logging.middleware.js` — reusable logger package used by both apps
- `notification_app_be/` — backend (server.js, package.json, test_flow.js, README)
- `notification_app_fe/` — frontend (Vite + React + MUI)
- `notification_system_design.md` — this document
- `.gitignore`, `.env.sample`

---

## API Contracts (important endpoints)

### Registration (POST)

- Path (evaluator): `POST /evaluation-service/register`
- Local proxy: `POST /register` -> forwards to evaluator
- Request body (JSON):

```json
{
  "email": "saaransh1621m@gmail.com",
  "name": "Saaransh Mehta",
  "mobileNo": "9999999999",
  "githubUsername": "Saaransh-Mehta",
  "rollNo": "2330192",
  "accessCode": "nwwsKx"
}
```

- Response: contains `clientID` and `clientSecret` when successful. If the email already exists the evaluator returns `409` with message `email already exists`.

### Authorization (POST)

- Path (evaluator): `POST /evaluation-service/auth`
- Local proxy: `POST /auth` -> forwards to evaluator
- Request body (JSON): include credentials

```json
{
  "email": "...",
  "name": "...",
  "rollNo": "...",
  "accessCode": "...",
  "clientID": "<returned>",
  "clientSecret": "<returned>"
}
```

- Response: `token_type` and `access_token` (Bearer JWT). Store token securely on backend and do NOT expose clientSecret in frontend commits.

### Log API (POST)

- Path (evaluator): `POST /evaluation-service/logs`
- Local usage: call from middleware as a protected request with `Authorization: Bearer <access_token>`.
- Required shape (exact lowercase values):

```json
{
  "stack": "backend", // or "frontend"
  "level": "error", // debug, info, warn, error, fatal
  "package": "handler", // allowed packages (see list below)
  "message": "received string, expected bool"
}
```

- Allowed `stack` values: `backend`, `frontend`
- Allowed `level` values: `debug`, `info`, `warn`, `error`, `fatal`
- Allowed backend `package` values: `cache`, `controller`, `cron_job`, `db`, `domain`, `handler`, `repository`, `route`, `service`
- Allowed frontend `package` values: `api`, `component`, `hook`, `page`, `state`, `style`
- Shared package values: `auth`, `config`, `middleware`, `utils`

Logging behavior:

- Logging is non-blocking for normal app flow. The middleware sends logs asynchronously and redacts sensitive strings (emails, JWTs, clientSecret). For verification, our logger exposes a `logAndWait()` method used by the `/trigger-log` endpoint to return the evaluator response.

---

## Logging Middleware — Implementation Notes

- Location: `middleware/logging.middleware.js`
- Responsibilities:
  - Validate `stack`, `level`, `package` against allowed values.
  - Sanitize `message` to redact emails, JWT-like tokens, UUIDs and any configured secrets.
  - Attach `Authorization: Bearer <access_token>` header using a token getter.
  - Send `POST` to evaluator log endpoint and optionally return the response.
  - Never throw; log errors internally and keep the app running.

Usage example:

```js
const { createLogger } = require("./middleware/logging.middleware");
const logger = createLogger({
  getToken: async () => tokenStore.accessToken,
  secrets: async () => [tokenStore.clientSecret],
});
await logger.log("backend", "info", "handler", "registration_received");
// or for test: const result = await logger.logAndWait(...)
```

---

## Backend Design (Node + Express)

- Responsibility: implement registered API contract, forward evaluator requests, store credentials/tokens securely (env or in-memory for demo), expose local test helpers.
- Key routes in `server.js`:
  - `POST /register` — forwards to evaluator and stores clientID/clientSecret if returned
  - `POST /auth` — forwards to evaluator, stores access_token from response
  - `POST /trigger-log` — calls `logger.logAndWait()` and returns remote status/body (used to verify log delivery)
  - `GET /status` — minimal status indicating whether tokens exist (no secrets leaked)

Token handling:

- Store clientSecret in a runtime-only store (do not write to disk). For production use an encrypted secrets manager.
- Use token expiry from JWT `exp` claim; refresh or re-auth as needed (not required for the evaluation small flow).

Error handling & observability:

- All routes log important events with logger (levels: info/warn/error).
- Registration/auth failure responses are forwarded to the frontend to make debugging clear.

---

## Frontend Design (React + Material UI)

- Single-page demo with three sections: Register, Authenticate, Trigger Log.
- Uses Vite dev server proxy to forward API calls to backend (`/register`, `/auth`, `/trigger-log`).
- UX aims: clear input validation, helpful output area showing API responses, and a single-click log trigger to demonstrate logging behavior.

Security notes:

- Never store clientSecret or access_token in code or repo. For a shipped app use secure http-only cookies or secure storage.

---

## Data Model (Notifications)

Recommended Postgres schema for notifications (Stage 2/3 requirements):

```sql
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('Event','Result','Placement')),
  message TEXT NOT NULL,
  meta JSONB DEFAULT '{}'::jsonb,
  is_read BOOLEAN DEFAULT FALSE,
  priority INT DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

CREATE INDEX idx_notifications_userid_createdat ON notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_isread ON notifications(user_id, is_read);
```

Notes on queries & scaling:

- Stage 3 optimization: avoid `SELECT * FROM notifications WHERE studentID = X AND isRead = false ORDER BY createdAt ASC;` which scans many rows. Use indexed queries on `(user_id, is_read, created_at)` and limit/offset or keyset pagination.
- Use `LIMIT` and `ORDER BY created_at DESC` (most recent first) or keyset pagination using `created_at` or `id`.
- For very high volumes, consider partitioning by time or sharding by user bucket.

---

## Stage-by-stage Implementation Plan (what to deliver for each stage)

- **Stage 1 — API contract & design**
  - Deliver `notification_system_design.md` with REST endpoints, request/response specs and JSON schemas.
  - Provide `logging.middleware.js` with usage instructions.

- **Stage 2 — Storage & schema**
  - Provide DB schema (Postgres) and rationale. Include indexes and reasoning about growth.

- **Stage 3 — Query optimization**
  - Explain why naive query is slow and show revised query with indexes and complexity analysis.
  - Provide example optimized SQL to retrieve unread notifications with limits.

- **Stage 4 — Pagination & backend routes**
  - Implement `GET /notifications?limit=&page=&notification_type=` using keyset or offset pagination and return metadata (hasMore, nextCursor).

- **Stage 5 — Reliable notify_all**
  - Propose worker queue design: break `notify_all` into batches enqueued into a job queue (RabbitMQ/Redis Queue). Use worker concurrency, retries and backoff for external calls (email/SMS).

- **Stage 6 — Priority inbox**
  - Implement `priority` scoring (placement>result>event plus recency). Provide algorithm and efficient query to return top N.

- **Stage 7 — Frontend**
  - Implement React MUI app showing notifications, unread/new vs read, priority sorting and filters.

Each stage should be added as a new section in this same `notification_system_design.md` before final submission so the evaluator can follow your work incrementally.

---

## Operational Runbook (how to run locally)

1. Start backend:

```bash
cd notification_app_be
npm install
npm start
```

2. (Optional) Run automated test flow:

```bash
npm run test-flow
```

3. Start frontend:

```bash
cd ../notification_app_fe
npm install
npm run dev
```

4. If `register` returns `email already exists`, use the known `clientID`/`clientSecret` (from your registration email or prior response) and call the Auth form. Then trigger log.

---

## Submission Checklist (what to push to GitHub)

- Public repository (no names or Affordmed references in repo name, README or commits)
- `notification_system_design.md` (this file) containing stage-by-stage answers
- `middleware/logging.middleware.js` (reusable logging package)
- `notification_app_be/` and `notification_app_fe/` folders with code and `README.md` in each
- `.gitignore` excluding node_modules and `.env`
- Screenshots: registration success, auth token response, log trigger remote response, frontend UI showing notifications

Do NOT include: clientSecret, access_token, `.env` with credentials, or any private keys.

---

## Final notes and rationale

- The system prioritizes clarity, reproducibility, and observability. The logging middleware is reusable and enforces the exact payload contract required by the evaluator. The backend acts as a safe proxy for evaluator calls (keeps secrets server-side). The frontend demonstrates the minimum required interactions with clear UI and can be extended to production quality easily.

If you want, I will now:

- convert this doc into separate stage sections (Stage 1..7) with code examples per stage, or
- prepare a final submission README + commit message examples and push instructions.

Choose which next step you want and I will execute it.
