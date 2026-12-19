# PulseWatch

PulseWatch is a website uptime monitor built with the MERN stack. You add the
URLs you care about, and a background job checks each one on its own
interval. It records the status code and response time, opens an incident when
a site goes down, closes it automatically when the site recovers, and shows
uptime and response-time history on a dashboard.

It is aimed at freelancers and small teams who host sites on their own servers
and currently find out about downtime only when a client complains.

Built as the take-home assessment for the Software Developer Intern role at
Frigga Cloud Labs, using the **Code0** VS Code extension. The full record of
how Code0 was used is in [`docs/CODE0_LOG.md`](docs/CODE0_LOG.md) and
[`docs/CODE0_CHALLENGES.md`](docs/CODE0_CHALLENGES.md).

---

## Contents

1. [Features](#features)
2. [Technologies](#technologies)
3. [Architecture](#architecture)
4. [Setup and installation](#setup-and-installation)
5. [Running the app](#running-the-app)
6. [Testing](#testing)
7. [Screenshots](#screenshots)
8. [AI development experience (Code0)](#ai-development-experience-code0)
9. [Specific tasks done with Code0](#specific-tasks-done-with-code0)
10. [Known limitations](#known-limitations)

---

## Features

**Accounts**
- Register and log in with JWT authentication (token valid for 7 days).
- Passwords hashed with bcrypt and never returned by the API.
- Each user sees only their own monitors. Requests for another user's data
  return 404, so the API doesn't reveal that the record exists.

**Monitors**
- Add, edit, pause/resume and delete monitors (name, URL, check interval from
  60 seconds to 24 hours).
- Validation on both sides: the form checks the same rules as the API before
  sending, and the API validates every request with express-validator.
- Deleting a monitor also deletes its checks and incidents.

**Background checks**
- A scheduler runs every minute and checks every active monitor that is due,
  in batches of 10 at a time.
- A check counts as **up** for HTTP 200–399, and **down** for any other status,
  a timeout (10 s), a DNS failure or a refused connection.
- Each check stores the status code, response time and error reason. Checks
  older than 30 days are removed automatically (MongoDB TTL index).

**Incidents**
- The first failed check opens an incident with the reason (for example
  "DNS lookup failed" or "HTTP 503").
- The next successful check resolves it and records how long it lasted.
- A partial unique index guarantees at most one open incident per monitor.

**Dashboard and detail page**
- Summary counts: total, up, down, paused and pending.
- One card per monitor with status badge, interval, 24-hour uptime and time
  of the last check. A monitor that has been down all day shows **0%**, not
  "no data".
- Detail page with uptime (24 h and 7 days), average response time, a
  response-time chart (failed checks shown as red dots), the open incident and
  the incident history.
- Both pages refresh every 30 seconds. If a refresh fails, a dismissible
  error banner appears and the data already loaded stays on screen.

---

## Technologies

| Layer | Technology |
|---|---|
| Database | MongoDB with Mongoose 9 |
| Backend | Node.js 22, Express 5 (ES modules) |
| Validation | express-validator 7 |
| Auth | jsonwebtoken, bcryptjs |
| Scheduling and checks | node-cron 4, axios |
| Security middleware | helmet, cors |
| Logging | morgan |
| Frontend | React 19, Vite 8, React Router 7 |
| HTTP client | axios (with interceptors) |
| Charts | Recharts 3 |
| Linting | ESLint with the React Hooks rules |

---

## Architecture

```
friga/
├── backend/
│   ├── src/
│   │   ├── server.js            # connect to MongoDB, start scheduler, listen
│   │   ├── app.js               # Express app: middleware, routes, 404, error handler
│   │   ├── config/db.js
│   │   ├── models/              # User, Monitor, Check, Incident
│   │   ├── routes/              # auth, monitors (+ stats), dashboard
│   │   ├── controllers/         # request handling, no business logic in routes
│   │   ├── middleware/          # auth (JWT), validate, errorHandler
│   │   ├── services/
│   │   │   ├── checker.js       # performs one HTTP check
│   │   │   └── incidentService.js # saves the check, opens/resolves incidents
│   │   ├── jobs/scheduler.js    # node-cron job, runs due checks every minute
│   │   └── utils/AppError.js
│   └── scripts/                 # test scripts (see Testing)
├── frontend/
│   └── src/
│       ├── api/                 # axios client + API functions
│       ├── context/             # AuthContext, useAuth hook
│       ├── components/          # Layout, ProtectedRoute, MonitorForm
│       └── pages/               # Login, Register, Dashboard, MonitorDetail
└── docs/                        # plan, Code0 log, Code0 challenges, screenshots
```

**How a check flows through the system**

1. Every minute, `scheduler.js` loads active monitors and keeps the ones that
   are due (`lastCheckedAt` older than the interval, with 5 s of tolerance so a
   60-second monitor isn't skipped because the cron fired a moment early).
2. `checker.js` requests the URL and returns `{ isUp, statusCode,
   responseTimeMs, error }`.
3. `incidentService.js` saves the check, opens or resolves an incident, and
   updates the monitor's `lastStatus` and `lastCheckedAt`.
4. The dashboard and detail endpoints aggregate the checks into uptime
   percentages and averages when they are requested; nothing is pre-computed.

**Data model**

```
User 1──N Monitor 1──N Check      (TTL 30 days)
                  1──N Incident   (at most one with status "open")
```

**API** (all under `/api`; everything except register/login needs
`Authorization: Bearer <token>`)

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create account, returns token and user |
| POST | `/auth/login` | Log in, returns token and user |
| GET | `/auth/me` | Current user |
| GET | `/monitors` | List my monitors |
| POST | `/monitors` | Create a monitor |
| GET | `/monitors/:id` | One monitor |
| PUT | `/monitors/:id` | Update name / URL / interval |
| PATCH | `/monitors/:id/active` | Pause or resume (`{ isActive }`) |
| DELETE | `/monitors/:id` | Delete monitor with its checks and incidents |
| GET | `/monitors/:id/checks?limit=` | Recent checks, newest first (1–500, default 100) |
| GET | `/monitors/:id/incidents` | Incident history, newest first |
| GET | `/monitors/:id/stats` | Uptime 24h/7d, average response time, open incident |
| GET | `/dashboard` | Summary counts and all monitors with 24h uptime |

**Error handling.** Express 5 forwards errors from async handlers to one error
handler, so controllers have no try/catch. The handler turns validation errors
into 400 with a `details` list, duplicate keys into 409, invalid IDs into 404,
and anything unexpected into a 500 with a generic message (the stack trace is
logged on the server only).

---

## Setup and installation

**Requirements:** Node.js 20 or newer (developed on 22) and MongoDB running
locally or a MongoDB Atlas connection string.

```bash
git clone https://github.com/sadanandkaji/frigga.git
cd frigga

# Backend
cd backend
npm install
cp .env.example .env        # on Windows PowerShell: Copy-Item .env.example .env

# Frontend
cd ../frontend
npm install
```

Edit `backend/.env`:

```
PORT=5000
MONGO_URI=mongodb://localhost:27017/pulsewatch
JWT_SECRET=<a long random string>
```

The frontend needs no configuration: in development, Vite forwards `/api` to
`http://localhost:5000` (see `frontend/vite.config.js`). If you change `PORT`,
change the proxy target too.

---

## Running the app

Use two terminals:

```bash
# Terminal 1
cd backend
npm run dev        # nodemon; use "npm start" for plain node
```

```bash
# Terminal 2
cd frontend
npm run dev
```

Open http://localhost:5173, register an account and add a monitor, for example
`https://example.com` with an interval of 60 seconds. The first check runs
within a minute.

Production build of the frontend: `cd frontend && npm run build`.

---

## Testing

The backend is tested with standalone scripts in `backend/scripts/` that run
against a real MongoDB and, except `verifyModels.js` and `testChecker.js`, a
running server. Each prints ✅/❌ per check and cleans up the data it creates.
Use a development database, not one with real data.

| Script | What it checks | Result |
|---|---|---|
| `verifyModels.js` | Indexes, password hashing, password hidden from JSON, email normalisation, interval limits, one open incident per monitor | all pass |
| `testAuth.js` | Register, duplicate registration, login with correct and wrong password, `/me` with no token and an invalid token | 9/9 |
| `testMonitors.js` | CRUD, validation messages, fields that must not be set from the request body, pause/resume, ownership (another user gets 404 on every route), invalid IDs, cascade delete | 29/29 |
| `testChecker.js` | Up/down detection, redirects, timeout, DNS failure, refused connection, incident open/resolve, due-time logic, paused monitors skipped | 25/25 |
| `testStats.js` | Exact uptime, average response time and dashboard counts from known data, including the 0% case | 27/27 |

```bash
cd backend
node scripts/verifyModels.js
node scripts/testChecker.js

# with the server running (npm run dev):
node scripts/testMonitors.js
node scripts/testStats.js
# testAuth.js defaults to port 3000, so pass the URL:
#   PowerShell:  $env:API_URL="http://localhost:5000/api/auth"; node scripts/testAuth.js
#   bash:        API_URL=http://localhost:5000/api/auth node scripts/testAuth.js
```

The frontend was tested by hand in the browser after each feature (login,
dashboard, add/edit/pause/delete, error banner with the backend stopped,
detail page, incident opening and resolving). The steps and results are in
Activities 7–9 of [`docs/CODE0_LOG.md`](docs/CODE0_LOG.md). `npm run lint`
and `npm run build` pass for the frontend.

---

## Screenshots

**Dashboard** with one monitor up and one down (0% uptime):

![Dashboard](docs/screenshots/code0-8-browser-dashboard.png)

**Monitor detail** with the response-time chart:

![Healthy monitor](docs/screenshots/code0-9-browser-up.png)

**A monitor that is down**: open incident banner and a failed check on the chart:

![Down monitor](docs/screenshots/code0-9-browser-down.png)

**The same monitor after recovery**: the incident is resolved with its duration:

![Resolved incident](docs/screenshots/code0-9-browser-resolved.png)

**Edit form** and **error banner** when the backend is unreachable:

![Edit form](docs/screenshots/code0-8-browser-edit.png)
![Error banner](docs/screenshots/code0-8-browser-error-banner.png)

All screenshots, including the Code0 prompts and results for every activity,
are in [`docs/screenshots/`](docs/screenshots/).

---

## AI development experience (Code0)

I used Code0 for every part of the project: reviewing the plan, designing the
schema and API, writing the backend in five feature steps and the frontend in
three. I worked feature by feature on separate Git branches and merged each
one into `main` only after testing it.

**How I worked with it.** For each feature I wrote a specific prompt that named
the files to read first, the exact behaviour and the verification commands. I
then reviewed every file it changed, ran my own test scripts or browser checks,
and sent a follow-up prompt for anything wrong. I committed the code myself
once I had checked it.

**What it did well.** Code0 was fast at producing a complete first version
that followed the existing structure: models, controllers, routes, React pages
and styles. It usually read the backend first when asked, so the frontend
matched the real response shapes. Several times it also caught or reasoned
about problems itself, such as moving `useAuth` into its own file to satisfy a
lint rule.

**What needed my attention.** Lint and build passing never told me whether
the code was right. The most important bugs all passed both and were found by
reading the code or testing the behaviour. Some examples:
- Auth routes that never called their controllers.
- A password hash leaking through `toJSON`.
- A 60-second monitor that was checked every 2 minutes.
- `|| null` that turned 0% uptime into "no data".
- A dashboard that rendered nothing.
- One failed refresh hiding every monitor.
- A chart with zero height.
- A stale closure in a `setInterval`.

Its summaries were sometimes wrong too: "3 consecutive clean runs" when the
plan's own verification had failed, or "already had all required functions"
when it had in fact added them.

**Problems with the tool itself** are documented in
[`docs/CODE0_CHALLENGES.md`](docs/CODE0_CHALLENGES.md):
1. A chat history broken by a truncated tool call.
2. Verification steps that could never pass.
3. A plan built on the wrong branch.
4. Long reasoning with no edits.
5. The monthly allowance running out (support request FRG-0076).
6. Its own planning tool rejecting a plan.
7. A `git checkout` that discarded my uncommitted work.

The habits that came out of this are short, scoped prompts in a fresh chat for
each feature, committing before every agent run, explicit "do not run git
commands / do not rewrite whole files" rules, and checking the files rather
than the summary.

---

## Specific tasks done with Code0

Nine activities are logged in full in [`docs/CODE0_LOG.md`](docs/CODE0_LOG.md).
Five representative ones:

**1. Schema and API design (Activity 1).**
- *Code0's part:* proposed the REST API and four Mongoose schemas.
- *What I checked:* the design against the plan and Mongoose behaviour. I
  found duplicate indexes, a missing `isUp` field, a TTL index that was
  mentioned but not defined, no `lastCheckedAt` for scheduling, and nothing
  preventing two open incidents.
- *Outcome:* a corrected design with a partial unique index for open
  incidents and a 30-day TTL on checks.

**2. Authentication (Activity 3).**
- *Code0's part:* wrote register, login, `/me` and the JWT middleware.
- *What I checked:* the routes, by reading them and with `testAuth.js`. The
  routes ran validation but never called the controllers, the validator used
  `error.param` (renamed `error.path` in v7), and emails were not lowercased
  before saving.
- *Outcome:* fixed and passing 9/9.

**3. Background checker and incidents (Activity 5).**
- *Code0's part:* built the cron scheduler, the HTTP checker and the incident
  logic.
- *What I checked:* the logic, with `testChecker.js`. I found an unhandled
  promise rejection, an empty `stopScheduler`, a `return` inside `finally`,
  and a timing bug: a 60-second monitor whose check finished 59 seconds ago
  was "not due", so it was really checked every 2 minutes.
- *Outcome:* a 5-second tolerance in `isDue`, with 25/25 tests passing.

**4. Stats and dashboard endpoints (Activity 6).**
- *Code0's part:* wrote the aggregations for uptime, averages and the
  dashboard summary.
- *What I checked:* the numbers, by inserting checks with known timestamps
  so every expected value was exact. `uptimeMap.get(id) || null` turned 0%
  into `null`, hiding exactly the monitor in the worst state.
- *Outcome:* changed to `?? null`, with 27/27 tests passing.

**5. Monitor detail page (Activity 9).**
- *Code0's part:* built the page with a Recharts chart, stats and incidents,
  and fixed the error message from Activity 8.
- *What I checked:* the code, before testing in the browser. The chart had
  no height and hidden axis labels, the red dots used a component that doesn't
  render inside a `LineChart`, and a stale closure in the 30-second refresh
  brought back an error-handling bug fixed in the previous step.
- *Outcome:* a scoped fix prompt corrected all of them, and the browser test
  showed an incident opening and resolving with the right duration.

---

## Known limitations

- **No notifications.** Downtime is only visible on the dashboard; there are no
  email or Slack alerts yet.
- **Checks run inside the API process.** The scheduler is in-process (node-cron),
  so it supports one server instance; running two would check every monitor
  twice. A separate worker with a job queue would be needed to scale. Timing
  granularity is one minute.
- **No SSRF protection.** The server will request any http/https URL a user
  enters, including `localhost` and private network addresses. A public
  deployment should block private IP ranges.
- **Session handling is basic.** The JWT is stored in `localStorage` (readable by
  any script on the page if there were an XSS bug), lasts 7 days, and cannot
  be revoked. There is no rate limiting on login.
- **Email normalisation.** `normalizeEmail()` follows express-validator's
  defaults, which remove dots from Gmail addresses, so `a.b@gmail.com` and
  `ab@gmail.com` are treated as the same account.
- **Check history is kept for 30 days.** Older checks are deleted by the TTL
  index; incidents are kept.
- **The chart's time axis is not to scale.** Checks are spaced evenly, so a gap
  (for example while the server was stopped) looks the same as one minute.
- **Browser URL validation runs first.** The URL field is `type="url"`, so for
  input like `example.com` the browser's own message appears instead of the
  form's message. Nothing is sent either way, and the API validates again.
- **Tests are scripts, not a test suite.** `npm test` is not set up. Jest and
  Supertest are installed but the tests are standalone scripts that need
  MongoDB (and the running server for three of them). There are no automated
  frontend tests.
- **`useEffect` dependency warning.** Lint reports one intentional warning in
  `MonitorDetail.jsx`: the effect runs once to create a single 30-second
  interval, and a ref holds the value that changes.
