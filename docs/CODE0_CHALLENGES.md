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

![OpenRouter 400 error](screenshots/code0-challenge-1-openrouter-error_1.png)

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
- In later prompts I asked for verification with commands that finish on
  their own (`node --check`), and Code0 followed this.

**Lesson**
An agent marking a task "finished" is not verification. I check the final
files, run the app myself, and only then commit. For automated verification,
use commands that finish on their own (for example a test suite or a syntax
check), not a server that runs forever.

![Verification loop](screenshots/code0-challenge-2-verification-loop_1.png)
![Every task marked "not committed"](screenshots/code0-challenge-2-not-committed.png)

---

## Challenge 3: Plan built on a branch without my code, then files recreated from memory

**What happened**
For the authentication plan, Code0 asked where to build it. I chose **New
branch** (cut from `main`) and ticked "Use this branch for every plan in this
chat". At that point my scaffold and models were only on the
`code0/backend-scaffold-and-models` branch and had not been merged into
`main` yet, so the new branch had no `backend/src` folder at all. This part
was my mistake: I created the feature branch before merging the previous one.

Instead of stopping, the agent searched the filesystem, then **recreated the
missing files from memory**: models, `config/db.js`, `app.js` and
`server.js`. My prompt had said "Don't change the models". The run took about
42 minutes and 1.5M tokens. The recreated code had regressions compared with
my verified versions:
- Monitor went back to `checkInterval`; Check lost its TTL index and gained a
  `status` enum with `isUp` defaulting to `true`.
- Incident went back to `open/pending/closed`, with a non-partial unique index
  `{ monitor: 1, status: 2 }` that would block a monitor's second *resolved*
  incident.
- The auth controller hashed the password before `User.create()`, and the
  model's pre-save hook hashed it again, so login could never succeed.
- `AppError.js` had no `export`, so the server would crash on start, but
  `node --check` passed because it only checks syntax.

The agent also committed these files on its branch, so when I tried to merge
my real scaffold in, Git reported add/add conflicts in all eight files.

**Cause**
- My mistake: I created the new branch from `main` before merging my previous
  feature branch into it.
- The tool's mistake: the agent filled the gap by inventing files rather than
  reporting that they were missing, even though the prompt said not to change
  the models.

**Workaround**
- Aborted the merge and discarded the agent's branch changes (`git merge
  --abort`, `git restore`), moving its recreated folder aside as evidence.
- Merged `code0/backend-scaffold-and-models` into `main`, then created a clean
  `feature/auth` branch from `main`.
- Re-ran `node scripts/verifyModels.js`, which confirmed my verified models
  were back (all checks passed).
- Re-ran the auth task with explicit rules: "the models are final: do NOT
  create, rewrite or edit them; if a file is missing, STOP and tell me". This
  time `git diff` showed zero changes to the models.
- I now merge each finished branch into `main` before starting the next
  plan, create the next feature branch myself (`feature/auth`), and pick
  "The branch you're on" in Code0's branch dialog.

**Lesson**
Merge each finished feature branch into `main` before starting the next plan,
and tell the agent what it must not touch and what to do if something is
missing. A syntax check is not enough: my own verification script caught what
`node --check` could not.

![Branch dialog: "New branch, cut from main"](screenshots/code0-challenge-3-branch.png)

---

## Challenge 4: Long reasoning with no edits, and a plan that would have broken the code

**What happened**
While fixing the checker, I sent Code0 a list of four fixes. It reasoned for
about 37 seconds, the reasoning was cut off mid-sentence, and the turn ended
with **no edits at all**: no "Edited" or "Ran" steps, only "Thought for 37s".
The chat was already very long (the previous turn alone used 361k tokens).

The partial reasoning also showed a plan that would have introduced new bugs:
- moving `const startTime = Date.now()` inside the `try`, while still using it
  in the `catch`, so every failed check would throw a `ReferenceError`;
- removing `finally { isRunning = false }` because "finally also runs on
  error", which would have left the scheduler stuck after a single error.

**Cause**
- Very long chat context with the free "Auto" model, so the turn ran out of
  room while still reasoning.
- My request described *what* to fix but left the *how* open, and the model
  went round in circles on the `isRunning` logic.

**Workaround**
- Started a new chat and told Code0 to read only the three relevant files.
- Explained both mistakes in its plan and gave the exact code to apply.
- Code0 applied it (after correcting a corrupted edit of its own), and I
  verified the files by hand and with `scripts/testChecker.js`.

**Lesson**
When an agent struggles with a small, well-understood change, give it the
exact code rather than another description, and start a fresh chat once the
context gets very long. Reading the agent's reasoning is useful too: here it
showed the mistakes before they reached the code.

![Code0 thought for 37 s and made no changes](screenshots/code0-5-no-change.png)

---

## Challenge 5: Monthly tool allowance used up

**What happened**
While asking Code0 to fix the last bug in the stats endpoints, it replied:

```
Tool limit reached — this organisation has used its Code0 allowance. It
refills each month; to keep going sooner, an admin can upgrade the plan in
the Code0 dashboard under Settings > Plan & Billing.
```

**Cause**
The free allowance was used up by the earlier work. Some turns were very
expensive: for example, the run that recreated the models from memory used
about 1.5M tokens, and several long chats were re-sent in full with every
message.

**Workaround**
- The remaining fix was one character (`|| null` → `?? null`), so I made it
  myself and confirmed it with `scripts/testStats.js` (all checks passed).
- I raised a support request (reference **FRG-0076**, 18 Dec 2026) asking for
  the allowance to be extended so I could keep using Code0 for the frontend,
  and continued working in the meantime.

**Lesson**
Keep chats short and focused, start a new chat for each feature, and give
precise instructions so the agent doesn't spend its budget reasoning in
circles or rebuilding files that already exist. Small, well-understood fixes
are often quicker to make by hand.

![Code0 tool limit reached](screenshots/code0-challenge-5-limit.png)
![Support request FRG-0076](screenshots/code0-challenge-5-support.png)

---

## Challenge 6: Plan rejected by Code0's own tool, and verification run from the wrong folder

**What happened**
While planning the frontend, Code0's call to its own planning tool failed:

```
MCP error -32602: Input validation error: Invalid arguments for tool
code0_plan_submit: Invalid input: expected array, received string at phases
```

Code0 retried and the plan went through. After the work was done, every task
was marked *"The plan's own verification did not pass, so this task's work
was NOT committed"*, with `npm error path ...\friga\package.json`, while
Code0's summary said the build had "3 consecutive clean runs".

**Cause**
- The MCP error: the agent sent the plan's `phases` as a single string
  instead of a list, so the tool's input check rejected it. This was a bug in
  the agent's own tool call, not in my code.
- The verification: the plan's check ran `npm run build` from the repo root.
  `package.json` is in `frontend/`, so it could never pass. Code0's own runs
  used `cd frontend && npm run build`, which is why its summary disagreed.

**Workaround**
- Nothing was needed for the MCP error; Code0 recovered, and I checked that
  the plan it saved matched my prompt.
- In the follow-up prompt I wrote the verification commands with the folder
  included (`cd frontend && npm run build`, `cd frontend && npm run lint`).
- As before, I reviewed the files myself and committed manually. The build
  passing also didn't prove the app worked: the Dashboard was never rendered
  (see Activity 7), which I only found by reading `App.jsx`.

**Lesson**
In a repo with separate `frontend/` and `backend/` folders, always say which
folder a command runs in. And when the agent's summary and the tool's own
report disagree, trust neither until you've checked the code and run the app.

![MCP error from code0_plan_submit](screenshots/code0-challenge-6-plan-submit.png)
![Code0's summary claiming clean runs](screenshots/code0-7-summary.png)

---

## Challenge 7: The agent discarded my uncommitted work with `git checkout`

**What happened**
I asked Code0 for three small find-and-replace fixes to the Dashboard (an
earlier attempt had ended with long reasoning and no edits at all). While
doing them, Code0 decided its own CSS edit looked wrong and ran
`git checkout -- src/index.css`, twice. That threw away every uncommitted
change in the file, including all the Dashboard styles it had written in the
previous step. It then rebuilt the file from memory over many attempts, and
a Windows `echo >>` command it used to add a newline wrote the text
`ECHO is on.` into `Dashboard.jsx` and `index.css`. The run took 26 minutes
and about 1.1M tokens for what were roughly ten lines of changes, and the
summary only reported the three requested edits.

**What I found when I checked**
- Lint and build passed, and the three requested edits were correct.
- The `ECHO is on.` lines had been removed again.
- **The modal styles were lost**: `.modal-overlay` and `.modal` were no
  longer in `index.css`, although `MonitorForm.jsx` still uses them, so the
  Add/Edit form would no longer open as an overlay. Nothing in the summary,
  the lint or the build pointed to this; I found it by checking that every
  `className` used in the JSX has a CSS rule.
- The last line of two files now had Windows line endings.

**Workaround**
- Committed the working state first, so another `git checkout` could only go
  back to that commit.
- Started a new chat with a tightly scoped prompt: edit only `index.css`, no
  git commands, no `echo`, no whole-file rewrite, and the exact CSS block to
  insert (the rules Code0 itself had written in the previous step, plus a
  `z-index` so the overlay sits above the sticky top bar). This time it took
  27 seconds and 51k tokens, and I confirmed that only `index.css` changed and
  every `className` used in the JSX now has a CSS rule.

![Scoped restore prompt](screenshots/code0-8-modal-prompt.png)
![Scoped restore prompt (part 2)](screenshots/code0-8-modal-prompt-2.png)
![Restore done in 27 s](screenshots/code0-8-modal-summary.png)

**Lesson**
Commit (or at least stage) working code before asking an agent for more
changes, so a destructive command can't wipe it out. An agent's summary
describes what it meant to do, not everything it did; comparing the files
against the previous version is what showed the damage.

![Fix prompt](screenshots/code0-8-fix-prompt.png)
![Code0's summary, which doesn't mention the revert](screenshots/code0-8-fix-summary.png)

---

## Overall

Code0 was useful for design discussion and for generating the first version
of files quickly, but these problems showed that the output and the process
need human checking. In each case, the fix was to understand the cause and
keep control of verification, branches and commits myself.
