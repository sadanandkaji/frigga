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
  ![My corrections sent to Code0](screenshots/code0-1f-corrections.png)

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
  ![User.js fix: toJSON transform and hook without next](screenshots/code0-2a-user-fix.png)
  ![Monitor.js fix: name, interval limits, isActive, indexes](screenshots/code0-2b-monitor-fix.png)
  ![Check.js fix: fields, TTL and monitor/timestamp indexes](screenshots/code0-2c-check-fix.png)
  ![Incident.js fix: open/resolved, startedAt, reason](screenshots/code0-2d-incident-fix.png)
  ![Code0's summary (wrongly calls the hook "synchronous")](screenshots/code0-2e-summary.png)
  ![Model verification script output](screenshots/code0-2-verified.png)