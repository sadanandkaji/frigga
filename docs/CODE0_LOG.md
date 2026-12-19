# Code0 Usage Log

## Activity 1: Reviewing the plan and designing the API & schema

- **Prompt:**
  > Read docs/PLAN.md. Based on it, suggest (1) the REST API endpoints with
  > methods, paths, request body and responses, and (2) Mongoose schemas for
  > User, Monitor, Check and Incident with field types, indexes and
  > relationships. Explain any design decisions.

- **What Code0 suggested:**
  - Read `PLAN.md` and summarised the scope correctly (auth, monitors,
    background checks, incidents, uptime stats, validation).
  - A full REST API under `/api`: auth (register, login, me), monitor CRUD +
    pause, checks, incidents (including manual resolve) and stats endpoints,
    with request bodies, success responses and error codes.
  - Four Mongoose schemas (User, Monitor, Check, Incident) with indexes and
    relationships: User 1→N Monitor 1→N Check, Monitor 1→N Incident.
  - Design decisions: stateless JWT auth, append-only system-written checks,
    `user` denormalised on Incident for faster dashboard queries, nullable
    `statusCode` for network errors, uptime computed from checks rather than
    stored.

- **What I verified and changed:**
  I reviewed every schema and endpoint against the plan and MongoDB/Mongoose
  behaviour, and found these issues:
  1. **Duplicate indexes:** `unique: true` on email/username already creates an
     index, so the extra `schema.index()` calls would cause Mongoose
     "duplicate index" warnings. Removed them, along with single-field
     indexes already covered by compound indexes.
  2. **Missing `isUp` on Check:** without it, uptime would need status-code
     range logic inside every aggregation. Added `isUp: Boolean` so uptime %
     is a simple average.
  3. **TTL index mentioned but not implemented:** checks would grow forever.
     Added a TTL index on `Check.timestamp` (30 days).
  4. **Monitor couldn't know when it was due:** the cron design needs to know
     when a monitor was last checked. Added `lastCheckedAt` and `lastStatus`
     (`up` | `down` | `pending`), which also powers the dashboard status badge.
  5. **Duplicate open incidents possible:** nothing prevented two open
     incidents for the same monitor. Added a partial unique index on
     `{ monitor: 1 }` where `status: 'open'`, so the database enforces the rule.
  6. **`minlength` on the hashed password does nothing:** a bcrypt hash is
     always ~60 characters. Moved password length validation to
     express-validator on the plain password.
  7. **403 vs 404:** returning 403 for another user's monitor reveals that the
     ID exists. Changed to query by `{ _id, user }` and return 404.
  8. **Scope:** dropped `GET /api/checks/:id`, `GET /api/incidents/:id` and
     `PATCH /api/incidents/:id/resolve`, since the UI doesn't need them and
     manual resolve conflicts with automatic incident closing.

- **Outcome:**
  A reviewed and corrected API and schema design that became the base for
  the Mongoose models in `backend/src/models`. Code0 gave a strong starting
  point and saved time on boilerplate, but the data-integrity issues (duplicate
  open incidents, missing TTL, unused indexes) only showed up when I checked
  the design against how the app would actually run.

- **Screenshots:**

  ![Prompt](screenshots/code0-1-prompt.png)
  ![Understanding of the plan](screenshots/code0-1a-understanding.png)
  ![Suggested endpoints](screenshots/code0-1b-endpoints.png)
  ![User schema with duplicate indexes](screenshots/code0-1c-user-schema.png)
  ![Check and Incident schemas](screenshots/code0-1d-check-incident.png)
  ![Design decisions](screenshots/code0-1e-decisions.png)
  ![New session reading my corrected design from CODE0_LOG.md](screenshots/code0-1f-corrections.png)

---

## Activity 2: Backend scaffold and Mongoose models

- **Prompt:**
  > Build the backend scaffold and models (no routes yet) using ES modules:
  > package.json scripts, `src/config/db.js`, `src/app.js` (helmet, cors, JSON
  > parser, morgan, `GET /api/health`, 404 handler, central error handler),
  > `src/server.js`, `src/middleware/errorHandler.js`, the four models
  > following the corrected design in CODE0_LOG.md, and `.env.example`.

- **What Code0 produced:**
  - A working Express setup: `app.js` exported separately from `server.js`
    (so it can be tested with Supertest), MongoDB connection, health route,
    404 handler and central error handler.
  - First versions of the User, Monitor, Check and Incident models.

- **What I verified and changed:**
  I ran the server myself (`npm run dev`: "MongoDB connected", `GET
  /api/health` returned `{ "status": "ok" }`) and reviewed every model by hand.
  I found these problems:
  1. **Password would leak:** `User` used `schema.set('toJSON', fn)`, which
     doesn't work. `toJSON` expects an options object with `transform`, so
     password hashes would have been returned in API responses.
  2. **Pre-save hook could crash:** the async hook still called `next()`,
     which newer Mongoose versions don't pass to async middleware.
  3. **Monitor missing fields:** no `name` and no `isActive` (so pausing a
     monitor couldn't work), and `checkInterval` in milliseconds with no
     limits instead of `interval` in seconds (60–86400).
  4. **Needed indexes removed:** while removing duplicate indexes, Code0 also
     removed the compound indexes the dashboard and chart queries need.
  5. **Check model:** unneeded `user`/`url` copied onto every check,
     `timestamps: true` duplicating `timestamp`, and no `error` field for
     timeout/DNS messages.
  6. **Incident model:** status `open/pending/closed` instead of
     `open/resolved`, missing `startedAt` and `reason`, and `createdAt`
     defined twice.

  I sent all of these back to Code0 in a new session, and it fixed them. Its
  summary described the hook as "synchronous", which is wrong (it is still
  `async`, just without `next`), so I checked the code itself rather than
  trusting the summary.

  `node --check` only validates syntax, so I wrote
  `backend/scripts/verifyModels.js` to test the rules against a real MongoDB
  database. Result:

  ```
  User indexes: _id_, email_1, username_1
  Monitor indexes: _id_, user_1_createdAt_-1, isActive_1_lastCheckedAt_1
  Check indexes: _id_, timestamp_1, monitor_1_timestamp_-1
  Incident indexes: _id_, monitor_1, user_1_status_1_startedAt_-1
  ✅ password is hashed
  ✅ password hidden in JSON
  ✅ email lowercased + trimmed
  ✅ interval below 60 rejected
  ✅ second open incident blocked
  ```

  `timestamp_1` is the 30-day TTL index and `monitor_1` on Incident is the
  partial unique index, confirmed working by the blocked duplicate incident.
  No duplicate indexes were created.

- **Outcome:**
  A working Express backend and four verified models with the correct fields,
  validation and indexes. The review caught a security bug (password hash
  exposure) that a syntax check would never have found.

- **Screenshots:**

  ![Prompt with my review fixes](screenshots/code0-2-prompt.png)
  ![Prompt rules: only edit models, node --check only](screenshots/code0-2-prompt-rules.png)
  ![User.js fix: toJSON transform and hook without next](screenshots/code0-2a-user-fix.png)
  ![Monitor.js fix: name, interval limits, isActive, indexes](screenshots/code0-2b-monitor-fix.png)
  ![Check.js fix: fields, TTL and monitor/timestamp indexes](screenshots/code0-2c-check-fix.png)
  ![Incident.js fix: open/resolved, startedAt, reason](screenshots/code0-2d-incident-fix.png)
  ![Code0's summary (wrongly calls the hook "synchronous")](screenshots/code0-2e-summary.png)
  ![Model verification script output](screenshots/code0-2-verified.png)

---

## Activity 3: Authentication (register, login, JWT)

- **Prompt:**
  > Read docs/PLAN.md, docs/CODE0_LOG.md and every file in backend/src first.
  > The models are final and verified: do NOT create, rewrite or edit them, and
  > do NOT edit server.js or config/db.js. If any file you expect is missing,
  > STOP and tell me instead of recreating it. Implement authentication:
  > AppError, error handler additions (400 / 409 / 404), validate middleware,
  > JWT auth middleware, register / login / me controller (no hashing in the
  > controller, same 401 for unknown email or wrong password, 7-day tokens),
  > express-validator routes, and mount them at `/api/auth`.

  I added the "do not edit / STOP if missing" rules because in an earlier
  attempt Code0 recreated the models from memory when it couldn't find them
  (see Challenge 3 in `CODE0_CHALLENGES.md`).

- **What Code0 produced:**
  `utils/AppError.js`, `middleware/validate.js`, `middleware/auth.js`,
  `controllers/authController.js`, `routes/authRoutes.js`, an extended
  `middleware/errorHandler.js`, and two lines in `app.js` mounting the routes.

- **What I verified and changed:**
  - Checked with `git diff` that the models, `server.js` and `config/db.js`
    were untouched this time (zero changes). ✅
  - `AppError.js` and `auth.js` were correct.
  - **Register and login never reached the controller.** In the final
    `authRoutes.js`, both routes ended with an inline validation function that
    called `next()`, and `register` / `login` were imported but never used. So
    `POST /api/auth/register` and `/login` would fall through to the 404
    handler. Code0 had first written a version that called the controllers,
    then replaced it while adding validation rules.
  - **The summary didn't match the code.** Code0's final summary said the
    routes handled register and login, but the file didn't. I checked the
    actual files instead of relying on the summary.
  - `validate.js` was written but never used; the same code was duplicated
    inline in the routes.
  - Validation errors used `error.param`, but express-validator v7 uses
    `error.path`, so every `field` would have been `undefined`.
  - Login used `User.findOne({ email })` without lowercasing, although the
    prompt asked for it (Code0 mentioned this itself in its summary).
  - Smaller issues: an unused `mongoose` import in the error handler, stack
    traces logged for every expected 401, and validation duplicated in the
    controller.

  I sent these back to Code0 with a list of exact fixes.

- **Fixes and test results:**
  Code0 applied all five fixes. While doing so it first over-simplified
  `errorHandler.js` and dropped the 400 / 409 / 404 branches, then noticed and
  restored them itself. I checked the final files: routes now use
  `registerRules, validate, register` (and the same for login), `error.path`,
  `normalizeEmail()`, no duplicated validation, and the stack is only logged
  for 500 errors. The models were still untouched, and
  `node scripts/verifyModels.js` still passed.

  `node --check` couldn't show whether the endpoints behave correctly, so I
  wrote `backend/scripts/testAuth.js`, which sends real requests to the
  running API:

  ```
  ✅ Register new user: got 201 (token, no password in user)
  ✅ Register duplicate: got 409
  ✅ Register with weak password: got 400 (details name the password field)
  ✅ Login with correct password: got 200
  ✅ Login with wrong password: got 401
  ✅ Login with unknown email: got 401 (same message as wrong password)
  ✅ GET /me with token: got 200 (no password in response)
  ✅ GET /me without token: got 401
  ✅ GET /me with invalid token: got 401
  ```

  The first test run failed with 404s and a dropped connection. The code was
  correct; another process on my machine was answering on port 3000. I moved
  the API to port 5000 (`.env` and `.env.example`), and all checks passed.

  Known behaviour: `normalizeEmail()` also removes dots from Gmail addresses
  (`a.b@gmail.com` is stored as `ab@gmail.com`). Login still works because both
  register and login normalise the same way. The validation messages are the
  default `"Invalid value"`; I plan to add clearer messages for the frontend.

- **Outcome:**
  Working JWT authentication (register, login, `/me`) with validation,
  consistent error responses (400 / 401 / 404 / 409, no stack traces) and
  passwords never returned. Code0 wrote most of the code, but the critical
  bug (routes never reaching the controllers) was hidden behind a summary
  that said everything was done. Only reading the files and testing real
  requests showed it.

- **Screenshots:**

  ![Prompt with "don't touch the models" rules](screenshots/code0-3-prompt.png)
  ![authRoutes.js: /register ends in next(), controller never called](screenshots/code0-3-routes-before-1.png)
  ![authRoutes.js: /login also ends in next(); only /me uses a controller](screenshots/code0-3-routes-before-2.png)
  ![Code0's summary claiming the routes were done](screenshots/code0-3-summary.png)
  ![My fix request sent to Code0](screenshots/code0-3-review.png)
  ![Code0's summary of the fixes](screenshots/code0-3-fix-summary.png)
  ![Auth test script: all 9 checks passing](screenshots/code0-3-tests.png)

---

## Activity 4: Monitor CRUD (create, list, edit, pause, delete)

- **Prompt:**
  > Read docs/PLAN.md, docs/CODE0_LOG.md and every file in backend/src first.
  > Do NOT edit the models, server.js, config/db.js or any auth file. Implement
  > monitor CRUD: every route requires auth and a user can only see or change
  > their own monitors (`{ _id, user }` in every query). Create only from
  > `name`, `url`, `interval` (never `user`, `isActive`, `lastStatus` or
  > `lastCheckedAt` from the body); a URL change resets the status to pending;
  > delete also removes the monitor's checks and incidents. Validation with
  > clear messages (http/https URL, interval 60–86400, name 1–100).

  The "only take these fields from the body" rule was deliberate: it blocks
  **mass assignment**, where a client sends `"user": "<someone else's id>"` to
  attach a monitor to another account.

- **What Code0 produced:**
  `controllers/monitorController.js`, `routes/monitorRoutes.js`, and two lines
  in `app.js` mounting the routes at `/api/monitors`. This time it planned
  first, waited for approval, and checked with `git diff` showed no changes to
  any protected file.

- **What I verified and changed:**
  - Read both files: every query is scoped with `{ _id, user }`, create/update
    whitelist the fields, delete cascades, and every rule has a message.
  - **Code0 found a bug in its own reasoning but didn't fix it.** It spent
    about two minutes reasoning that `optional({ checkFalsy: true })` in the
    update rules was wrong (it skips validation for `""` and `0`), decided to
    switch to `.optional()`, and then finished without changing the file. Its
    summary still listed `checkFalsy`. I only noticed by comparing the summary
    with the file.
  - I wrote `backend/scripts/testMonitors.js`, which registers two users
    (Alice and Bob) and checks 29 rules against the running API, including
    cascade delete (it inserts a check and an incident directly, then
    confirms they're gone after deleting the monitor).
  - My first version of the test **passed** despite the bug, because the
    Mongoose model rejected `""` and `0` as a fallback, so the status code and
    field were still right. I made the test check *which layer* rejected the
    request (the route's message vs the model's), and it then failed as
    expected:

    ```
    ❌ PUT with empty name → got 400: "Path `name` is required."
    ❌ PUT with interval 0 → got 400: "Path `interval` (0) is less than minimum allowed value (60)."
    ```

  - I asked Code0 to replace `checkFalsy` with plain `.optional()`. It changed
    exactly those three lines and nothing else.

- **Test results after the fix:**

  ```
  ✅ List without token → 401
  ✅ Create valid monitor → 201
  ✅ Owner comes from the token, not the body
  ✅ lastStatus / isActive from body ignored
  ✅ ftp:// URL, URL without protocol, interval 10, blank name → 400
  ✅ Bob sees none of Alice's monitors
  ✅ Bob GET / PUT / PATCH / DELETE Alice's monitor → 404, monitor unchanged
  ✅ Invalid id → 404
  ✅ PUT with no fields → 400
  ✅ PUT with empty name → 400 "Name must be between 1 and 100 characters"
  ✅ PUT with interval 0 → 400 "Interval must be an integer between 60 and 86400 seconds"
  ✅ Changing URL resets status to pending
  ✅ Pause / resume work, isActive "maybe" → 400
  ✅ Delete → 204, then 404, and its checks and incidents are deleted
  All monitor checks passed.
  ```

- **Outcome:**
  A secure monitor API with per-user ownership, mass-assignment protection,
  validation and cascade delete, all verified against the running server. The
  main lesson: a test that only checks status codes can pass while one layer
  of validation is broken, because another layer is covering for it.

- **Screenshots:**

  ![Prompt with ownership and mass-assignment rules](screenshots/code0-4-prompt.png)
  ![Code0's summary, still listing checkFalsy](screenshots/code0-4-summary.png)
  ![My fix request to Code0 and its 3-line change](screenshots/code0-4-review.png)
  ![Code0's confirmation of the fix](screenshots/code0-4-fix-summary.png)
  ![All monitor checks passing](screenshots/code0-4-tests.png)

---

## Activity 5: Background checker and automatic incidents

- **Prompt:**
  > Implement the background checker without touching the models, app.js,
  > auth or monitor files (server.js: only the scheduler import and one call):
  > `services/checker.js` (`checkUrl` with timeout, redirects, status 200–399
  > = up, clear error names for timeout / DNS / connection refused, never
  > throws), `services/incidentService.js` (`recordResult` saves a Check,
  > opens an incident when down — relying on the partial unique index —
  > resolves it with a duration on recovery, updates the monitor; plus
  > `isDue`), and `jobs/scheduler.js` (`runDueChecks` in batches of 10 with an
  > `isRunning` guard, `startScheduler` / `stopScheduler` with node-cron).

- **What Code0 produced:**
  All three files plus the two allowed lines in `server.js`. No protected file
  was changed. The core logic was right: error mapping, one open incident per
  monitor through the partial unique index, recovery with `resolvedAt` and
  `durationMs`, the `isRunning` guard and batching with `Promise.allSettled`.

- **What I verified and changed:**
  Reading the code, I found four problems:
  1. **A database hiccup could crash the whole server.** `runDueChecks()` was
     called without `.catch()` at start-up and in the cron callback. If
     `Monitor.find()` failed, the unhandled promise rejection would make Node 22
     exit, taking the API down with it.
  2. **60-second monitors were only checked every 2 minutes.**
     `lastCheckedAt` is saved when a check *finishes* (about 1 s after the cron
     tick), so on the next tick only ~59 s had passed and `isDue` said "not yet".
  3. **`stopScheduler()` was empty**: the cron task was never stored.
  4. **`return` inside `finally`** in `checker.js` (`no-unsafe-finally`), which
     silently swallows errors.

  To test this properly I wrote `backend/scripts/testChecker.js`. It starts a
  small fake website on my machine (200, 500, slow, redirect, and a page I can
  switch between up and down) and runs 25 checks against `checkUrl`, the full
  incident lifecycle, `isDue` and `runDueChecks`. Before the fix, 24 passed and
  bug 2 failed:

  ```
  ❌ 60 s monitor finished 59 s ago → due on the next minute tick
  ```

  Getting the fix applied took three attempts:
  - My first fix request made Code0 reason for a long time and end the turn
    **without editing anything** (see Challenge 4).
  - Its reasoning also showed a plan that would have made things worse: moving
    `const startTime` inside the `try` (so every failed check would throw a
    `ReferenceError`), and removing `finally { isRunning = false }`, which
    would leave the scheduler stuck forever after one error. It treated
    "finally also runs on error" as a bug, when resetting on error is exactly
    what's needed.
  - I sent a precise request in a new chat explaining both mistakes and giving
    the exact code. Code0's first edit corrupted the catch block (a stray
    `} }`), but it noticed and rewrote the file correctly.

  I then checked all three files by hand (fixes applied, `runDueChecks` kept its
  `finally`, no protected files changed) and re-ran the test.

- **Test results after the fix:**

  ```
  ✅ 200 site → up · 500 site → down · redirect followed → up
  ✅ Slow site → "Timeout" (~300 ms) · unknown domain → "DNS lookup failed"
  ✅ Closed port → "Connection refused"
  ✅ 3 failed checks → 3 Check records, exactly 1 open incident ("HTTP 503")
  ✅ Recovery → incident resolved with a duration, monitor marked up
  ✅ Staying up opens no new incident · going down again opens a second one
  ✅ isDue: never checked / 10 s / 61 s / 10 min cases
  ✅ 60 s monitor finished 59 s ago → due on the next minute tick
  ✅ runDueChecks: due monitor checked, paused and recently checked skipped
  All checker checks passed.
  ```

- **Outcome:**
  Automatic monitoring that checks each site on its own interval, records
  every result, and opens and closes incidents without duplicates. The two
  serious bugs (a server crash on a database error and half-speed checking)
  would never have shown up in a syntax check or a quick manual test; they
  came from reading the code and testing the timing on purpose.

- **Screenshots:**

  ![Checker prompt](screenshots/code0-5-prompt.png)
  ![Code0's summary (part 1)](screenshots/code0-5-summary-1.png)
  ![Code0's summary (part 2)](screenshots/code0-5-summary-2.png)
  ![Test before the fix: 24 passed, timing bug failed](screenshots/code0-5-tests-before.png)
  ![First fix request: Code0 thought and made no changes](screenshots/code0-5-no-change.png)
  ![Precise fix request with the exact code](screenshots/code0-5-review.png)
  ![Fix request (continued)](screenshots/code0-5-review-2.png)
  ![Code0's summary of the applied fix](screenshots/code0-5-fix-summary.png)
  ![All 25 checker checks passing](screenshots/code0-5-tests.png)

---

## Activity 6: Stats, history and dashboard endpoints

- **Prompt:**
  > Add read-only endpoints for the frontend, without touching the models,
  > services, jobs, auth or middleware: a monitor's checks (`?limit`, max 500),
  > its incidents, its stats (uptime % for 24 h and 7 days, average response
  > time, open incident) and a dashboard summary with uptime for every monitor.
  > Use `Check.aggregate`, and match on `new mongoose.Types.ObjectId(id)`
  > because `aggregate()` does not cast types. Compute the dashboard uptime
  > with ONE grouped aggregation, not one query per monitor.

- **What Code0 produced:**
  `controllers/statsController.js`, `routes/dashboardRoutes.js`, three routes
  in `monitorRoutes.js` and the dashboard mount in `app.js`. Ownership is
  checked by a shared `loadMonitor` middleware, the aggregation casts the id
  correctly, and the dashboard uses a single grouped aggregation. No
  protected file was changed.

- **What I verified and changed:**
  - Code0's first rewrite of `monitorRoutes.js` broke existing routes (it
    renamed `POST /` to `/create` and used an undefined `limitRules`); it
    noticed and rewrote the file correctly. I checked with `git diff` that only
    the new imports and routes were added.
  - `app.js` showed every line as changed in Git, because Code0 rewrote the
    file with different line endings. The actual change was the two lines
    mounting `/api/dashboard`.
  - **0% uptime shown as "no data".** In `getDashboard`,
    `uptimeMap.get(id) || null` treats `0` as missing, so a monitor that was
    down all day would show `null` instead of `0` — hiding exactly the monitor
    in the worst state. The fix is `?? null`, which only replaces
    `undefined`/`null`. Code0's monthly allowance ran out at this point (see
    Challenge 5), so I made this one-character fix myself.
  - I wrote `backend/scripts/testStats.js`, which inserts checks with known
    timestamps and response times so every expected value is exact, and runs
    27 checks against the API.

- **Test results:**

  ```
  ✅ uptime24h = 75 (3 of 4 up) · uptime7d = 50 (3 of 6 up)
  ✅ avgResponseTime24h = 250 · checks24h = 4 · openIncident is the open one
  ✅ All-down monitor → uptime24h = 0 · no checks → nulls and 0
  ✅ /checks: newest first, only the requested fields, ?limit=2 → 2
  ✅ ?limit=0, 501, abc → 400
  ✅ /incidents: newest first
  ✅ Bob GET Alice's /stats, /checks, /incidents → 404 · invalid id → 404
  ✅ Dashboard summary: total 4, up 1, down 1, paused 1, pending 1
  ✅ B (all down) uptime24h = 0, not null · no-check monitors → null
  All stats checks passed.
  ```

- **Outcome:**
  All the data the frontend needs (chart points, incident history, uptime
  figures and a dashboard summary), verified with exact numbers. The `||`
  versus `??` bug is a good example of something that looks fine in a quick
  manual test (most monitors aren't at 0%) and only shows up when you test
  the edge case on purpose.

- **Screenshots:**

  ![Stats prompt](screenshots/code0-6-prompt.png)
  ![Code0's summary](screenshots/code0-6-summary.png)
  ![All 27 stats checks passing](screenshots/code0-6-tests.png)

---

## Activity 7: Frontend foundation (routing, auth context, login/register)

- **What I asked Code0 to do:**
  Set up the React frontend: an axios client with the JWT in localStorage and
  a global 401 handler, an `AuthContext` (login, register, logout, restore the
  session from `/auth/me`), protected and public-only routes, a layout with a
  top bar, and the Login, Register and placeholder Dashboard pages.

- **How Code0 helped:**
  It produced the whole skeleton in one run: the API client, the auth
  context, the route guards, the layout, both forms with error messages, and
  the base styles. Its own `cd frontend && npm run build` passed.

- **What I verified independently:**
  - **The Dashboard was never rendered.** `/` rendered `<Layout />`, but
    Layout's `<Outlet />` had no child route, so a logged-in user saw an empty
    page under the top bar. A passing build can't catch this; only reading
    the routes or opening the app shows it. Fixed with a nested route:
    `<Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>` with
    `<Route path="/" element={<Dashboard />} />` inside it.
  - **Two separate auth states.** `main.jsx` and `App.jsx` both wrapped the
    app in `<AuthProvider>`. Code0 noticed this itself and removed one, then
    put it back in its final rewrite of `App.jsx`.
  - Code0's plan submission failed once with an MCP error and it recovered
    on its own (see Challenge 6).
  - **Side effect during render.** `setUnauthorizedHandler(...)` ran on every
    render of `AuthProvider`; moved into a `useEffect` with `[]` so it runs once.
  - `StrictMode` had been removed from `main.jsx`, and there were unused
    imports (`useContext`, `useLocation`) in `ProtectedRoute.jsx`.
  - **Verification ran from the wrong folder.** The plan's check ran
    `npm run build` from the repo root, where there's no `package.json`, so
    every task failed verification and nothing was committed, while Code0's
    summary reported "clean runs". I added `cd frontend` to the verification
    in my follow-up prompt.
  - **One change beyond the prompt, for a real reason.** The lint rule
    `react-refresh/only-export-components` rejects a file that exports both
    a component and a hook, so Code0 moved `useAuth` into
    `context/useAuth.js` and updated the imports. I checked that Layout,
    ProtectedRoute, Login and Register all import from the new file.
  - During the fix Code0 broke `AuthContext.jsx` more than once (a missing
    `useState` import, a duplicated `tokenStore`) and needed about eight lint
    runs before lint and build both passed. I re-read the final files rather
    than trusting the summary.

- **Test results:**

  ```
  ✅ npm run lint: 0 errors · npm run build: passes
  ✅ Register → lands on the Dashboard with the username in the top bar
  ```

- **Outcome:**
  A working frontend base: sign-up and login go through the real backend,
  the session is restored from the token, and the Dashboard renders inside
  the protected layout. The main lesson: "build passes" and "lint passes"
  say nothing about whether the right page is shown. The missing child
  route was only visible by reading `App.jsx` or opening the app.

- **Screenshots:**

  ![Frontend prompt (part 1)](screenshots/code0-7-prompt.png)
  ![Frontend prompt (part 2)](screenshots/code0-7-prompt-2.png)
  ![Code0's first summary: "3 consecutive clean runs"](screenshots/code0-7-summary.png)
  ![Fix prompt](screenshots/code0-7-fix-prompt.png)
  ![Code0's summary after the fix](screenshots/code0-7-fix-summary.png)
  ![Dashboard after registering](screenshots/code0-7-browser.png)

---

## Activity 8: Dashboard (summary, monitor cards, add/edit/pause/delete)

- **What I asked Code0 to do:**
  Replace the placeholder Dashboard with the real page: an API module for the
  monitor endpoints, a summary row (total/up/down/paused/pending), one card per
  monitor (status badge, URL, readable interval, 24h uptime, last checked,
  Edit/Pause/Delete), a shared Add/Edit form with the same validation rules as
  the backend, loading/error/empty states, and a 30-second auto-refresh.

- **How Code0 helped:**
  It read the backend routes and controllers first, so the API calls, the
  response shape (`{ summary, monitors }`) and the validation rules matched
  the backend. It produced the page, the form and the styles in one run, and
  made the form initialise from `initialData` on mount instead of syncing it
  in an effect, which satisfied the React 19 lint rules.

- **What I verified independently:**
  - Checked every API call against `monitorRoutes.js` and the controllers
    (methods, paths, `{ isActive }` body, 204 on delete).
  - Confirmed `uptime24h === null` is what decides "No data yet", so a
    monitor at 0% shows **0%**, matching the `?? null` fix in the backend
    (visible in the browser for the monitor that is down).
  - **Bug found in review: one error hid the whole dashboard.** The page had
    `if (error) return <error box>`, which ran even when data was already
    loaded, so a failed 30-second refresh or a failed Pause/Delete replaced
    all monitors with an error box. Fixed: the full-page error + Retry is
    shown only when there is no data yet; otherwise the error appears as a
    banner with a Dismiss button above the summary row.
  - Smaller fixes: the badge text had no colour (dark text on green/red in
    light mode), the `field-hint` class had no CSS, and the form's state
    setter was named `setInterval`, hiding the browser's own `setInterval`.
  - Code0 turned off one lint rule with
    `// eslint-disable-next-line react-hooks/set-state-in-effect`. I kept it:
    the state updates happen after an `await` in the data load, not
    synchronously in the effect, so the warning doesn't point to a real
    problem here.
  - Getting the fixes in took three runs (see Challenges 4 and 7): one run
    reasoned for its whole reply and changed nothing, one made the fixes but
    discarded the uncommitted CSS with `git checkout`, and a final tightly
    scoped run restored the missing modal styles in 27 seconds. After each
    run I checked that every `className` used in the JSX has a CSS rule;
    that check is what found the lost modal styles.

- **Test results (browser):**

  ```
  ✅ Summary row matches the cards: 3 total, 2 up, 1 down, 0 paused, 0 pending
  ✅ https://example.com → up, uptime 100%
  ✅ Non-existent domain → down, uptime 0% (not "No data yet")
  ✅ Interval shown as "every 1 min"; last checked "Just now" / "1 min ago"
  ✅ Edit opens as an overlay, pre-filled with the monitor's values
  ✅ URL "example.com" (no https://) is rejected before anything is sent
  ✅ Pause → grey "Paused" badge and Resume button; Resume → back to checking
  ✅ Delete asks for confirmation first; Cancel keeps the monitor, OK removes it
  ✅ Backend stopped → red banner with Dismiss above the summary; cards stay visible
  ✅ npm run lint and npm run build pass
  ```

  Found while testing: with the backend stopped, the banner said
  "Request failed" instead of "Cannot reach the server. Is the backend
  running?". In development the Vite proxy answers on the backend's behalf
  with an error response, so `getErrorMessage` sees `error.response` and never
  reaches its "cannot reach the server" branch. Our Express error handler
  always returns JSON with an `error` field, so a response without one means
  the request never got to our backend.

  Note on the URL check: the input is `type="url"`, so the browser's own
  validation ("Please enter a URL.") blocks the submit before the form's
  JavaScript check runs. The request is still never sent, and the backend
  validates the URL again in any case, but the custom message
  ("URL must start with http:// or https://") is only reached for values the
  browser accepts, such as `ftp://...`.

- **Outcome:**
  A working dashboard on real data from the checker. The two bugs that
  mattered (the error hiding all monitors, and the lost modal styles) both
  passed lint and build; they were found only by reading the code and by
  checking the CSS against the JSX.

- **Screenshots:**

  ![Dashboard prompt (part 1)](screenshots/code0-8-prompt.png)
  ![Dashboard prompt (part 2)](screenshots/code0-8-prompt-2.png)
  ![Code0's summary](screenshots/code0-8-summary.png)
  ![Code0's summary (continued)](screenshots/code0-8-summary-2.png)
  ![Fix prompt](screenshots/code0-8-fix-prompt.png)
  ![Fix summary](screenshots/code0-8-fix-summary.png)
  ![Dashboard with an up and a down monitor](screenshots/code0-8-browser-dashboard.png)
  ![Edit form as an overlay](screenshots/code0-8-browser-edit.png)
  ![Invalid URL blocked](screenshots/code0-8-browser-url-check.png)
  ![Paused monitor](screenshots/code0-8-browser-paused.png)
  ![Delete confirmation](screenshots/code0-8-browser-delete-confirm.png)
  ![Error banner with the backend stopped](screenshots/code0-8-browser-error-banner.png)

---

## Activity 9: Monitor detail page (response-time chart, stats, incidents)

- **What I asked Code0 to do:**
  Add a detail page at `/monitors/:id` with the monitor's status, four stats
  cards (uptime 24h/7d, average response time, checks in 24h), a red banner
  for an open incident, a Recharts response-time chart with failed checks as
  red dots, and an incidents table. In the same run: fix `getErrorMessage`
  (the "Request failed" issue found in Activity 8) and the oversized form hint.

- **How Code0 helped:**
  It read the stats/checks/incidents controllers and matched the response
  shapes, added the four API functions, loaded everything with `Promise.all`,
  and applied the `getErrorMessage` and `.field-hint` fixes exactly as asked.

- **What I verified independently:**
  Lint and build passed after the first run, but reading the code showed the
  page would not work properly:
  - **The chart would be invisible.** `<ResponsiveContainer>` had no height
    (the `height` on `LineChart` is ignored inside it), and a new CSS rule
    `.recharts-wrapper { font-size: 0 !important; }` hid all axis labels.
  - **Red dots for failed checks would never appear.** `<Scatter>` only
    renders inside a `ScatterChart`/`ComposedChart`, not a `LineChart`.
    Replaced with a custom `dot` function on the `<Line>` that draws a red
    circle only where `isUp` is false.
  - **A stale closure brought back the Activity 8 bug.** The effect has `[]`
    dependencies, so the `fetchData` inside `setInterval` always saw
    `loaded = false`, and a failed refresh would replace the page with the
    full-page error. Fixed with a `useRef` (`loadedRef.current`), which the
    interval callback reads at call time.
  - The back link pointed to `/dashboard`, a route that doesn't exist (it only
    worked through the catch-all redirect); the "Resolved" column showed the
    status instead of the resolved time; the incidents table had no styles.
  - The run's summary said `monitors.js` "already had all required
    functions", but the diff shows it added them (+22 lines). Another case
    where the summary and the actual change didn't match.
  - The fix run used only small find-and-replace edits, as the prompt
    required, and changed only the two files named.
  - Lint now reports one warning (`useEffect` missing the `fetchData`
    dependency). It is intentional: the effect should run once on mount and
    create a single interval; the ref handles the value that changes.

- **Test results (browser):**

  ```
  ✅ example.com: 100% uptime 24h/7d, avg 788 ms, 10 checks, green chart with time axis
  ✅ Non-existent domain: "Down since … — DNS lookup failed" banner, 0% uptime, red dot on the chart
  ✅ Changed its URL to example.com: banner gone, badge up, uptime 25% (1 of 4 checks up),
     earlier checks still shown as red dots, incident resolved after 3 min
  ✅ /monitors/123 (invalid id) → error box with "← Back to dashboard"
  ✅ Back link returns to the dashboard
  ✅ npm run lint (0 errors) and npm run build pass
  ```

  Notes: for an invalid id the message is the generic "Not found" from the
  backend's CastError handling; a valid id that belongs to another user gives
  "Monitor not found". The chart's x-axis is categorical, so a gap in checks
  (for example while the backend was stopped, 20:49 → 22:21) is drawn with the
  same spacing as one minute.

- **Outcome:**
  The last frontend piece works end to end: a monitor going down opens an
  incident that shows on the detail page, and fixing the URL resolves it with
  the right duration. The two most important bugs (an invisible chart and the
  stale closure) passed lint and build and were found by reading the code.

- **Screenshots:**

  ![Detail page prompt (part 1)](screenshots/code0-9-prompt.png)
  ![Detail page prompt (part 2)](screenshots/code0-9-prompt-2.png)
  ![Code0's summary](screenshots/code0-9-summary.png)
  ![Code0's summary (continued)](screenshots/code0-9-summary-2.png)
  ![Fix prompt](screenshots/code0-9-fix-prompt.png)
  ![Fix summary](screenshots/code0-9-fix-summary.png)
  ![Healthy monitor with chart](screenshots/code0-9-browser-up.png)
  ![Down monitor with open incident](screenshots/code0-9-browser-down.png)
  ![Incident resolved after fixing the URL](screenshots/code0-9-browser-resolved.png)
  ![Invalid id](screenshots/code0-9-browser-not-found.png)
