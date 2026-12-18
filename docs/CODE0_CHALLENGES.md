# Challenges with Code0

These are problems I ran into with the Code0 extension itself (not with my
application), how I worked out the cause, and how I worked around them.

---

## Challenge 1: Chat history broken by a truncated tool call

**What happened**
In a long Code0 chat session, every new message failed with:

```
OpenRouter refused the request: Provider returned error
({"message":"Validation: `messages[87].tool_calls[0].function.arguments`
must be a valid JSON object string: EOF while parsing an object at line 1
column 38","type":"Bad Request","code":400})
```

Retrying the same message gave the same error every time.

**Cause**
Code0 re-sends the full chat history to OpenRouter with each request. Earlier
in the session, the model (OpenRouter "Auto (free)") had produced a tool call
whose JSON arguments were cut off partway through ("EOF while parsing" at
column 38). That broken message stayed in the history, so OpenRouter rejected
every later request that included it. The problem was in the saved
conversation, not in my new prompt.

**Workaround**
- Started a new chat session in Code0.
- Instead of relying on chat history for context, I pointed Code0 to files in
  the repository: `docs/PLAN.md` (project plan) and `docs/CODE0_LOG.md`
  (agreed API and schema design with my corrections).
- Code0 read both files and correctly summarised the agreed design in the new
  session.

**Lesson**
Keep important decisions in repository files rather than only in the AI chat.
Files are versioned, shareable, and can give any new session the context it
needs, so a corrupted chat doesn't mean lost work.

📸 `screenshots/code0-challenge-1-openrouter-error.png`

---

## Challenge 2: Plan verification step that could never pass

**What happened**
When I asked Code0 to build the backend scaffold and models, it wrote a plan
whose verification steps included plain-language descriptions such as:

```
Confirm app listens and prints logs
Inspect model indexes manually or via mongo shell
```

CodeZero then ran these as terminal commands after every task:

```
$ Confirm app listens and prints logs  (exit 1)
'Confirm' is not recognized as an internal or external command,
operable program or batch file.
```

Because this "verification" always failed, **none of the tasks were
committed**, even though the files had been written. While trying to satisfy
the check, the agent also rewrote the same files several times (for example,
`User.js`, `Monitor.js` and `Check.js` were each rewritten 3–4 times), and
some intermediate versions contained mistakes (an invalid model name
`'Incident, '`, a malformed nested `monitor` field, leftover unused imports).

Finally the agent ran `node src/server.js` as a check. A server keeps running
until it is stopped, so the command never finished and the agent waited
indefinitely (88+ seconds) until I stopped it.

**Cause**
- The plan mixed real shell commands (`cd backend && npm install`) with
  instructions meant for a human, and the tool treated all of them as
  commands.
- Starting a long-running server is not a suitable automated check, because
  it never exits.

**Workaround**
- Stopped the running command in the Code0 panel.
- Ran and tested the server myself in the terminal (`npm run dev`, then
  checked `GET /api/health` in the browser).
- Reviewed the final version of every generated file by hand instead of
  trusting the agent's "task finished" status. This review found real bugs in
  the models (see Activity 2 in `CODE0_LOG.md`), which I sent back to Code0
  for fixing.
- Committed the changes myself after reviewing them.

**Lesson**
An agent marking a task "finished" is not verification. I check the final
files, run the app myself, and only then commit. For automated verification,
use commands that finish on their own (for example a test suite or a syntax
check), not a server that runs forever.

📸 `screenshots/code0-challenge-2-verification-loop.png`

---

## Overall

Code0 was useful for design discussion and for generating the first version
of files quickly, but both problems showed that the output and the process
need human checking. In each case, the fix was to understand the cause and
keep control of verification and commits myself.