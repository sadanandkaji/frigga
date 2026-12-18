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
