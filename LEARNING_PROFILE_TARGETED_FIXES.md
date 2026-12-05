# Learning Profile: three targeted fixes

Local implementation only. No deployment, rule changes, migration, real-student
data access or paid inference was performed. Production admission remains
NOT VERIFIED and production publication remains disabled.

## Individual Training handoff

The existing `/#/training/profile` strategy action now opens
`/#/training/choose?economics=…&studyMethod=…&studyObjective=…`.
No owner identifier or evidence travels in the URL. A ten-minute, exact Firebase
User-bound memory hint is required to confirm a recommendation. The destination
re-reads current owner evidence and recomputes the unchanged deterministic
engine result. Changed, missing, malformed, expired or foreign-owner suggestions
cannot select a method. Curriculum-only suggestions remain explicitly labelled.

The student confirms **Use suggested topic and method**, can edit the normal
selection, then uses the unchanged **Start training** reservation path. No
reservation occurs on navigation or confirmation. The objective remains advisory:
the existing allocation does not lock one objective. Reloading loses the memory
hint; the public topic can still be chosen normally. No saved draft is rewritten.
Existing Test Me entry points and guidance logic are unchanged.

## One explanation

The strategy has one coral exclamation and an evidence-appropriate explanation.
Curriculum copy is exactly:

> This suggestion is based on curriculum compatibility, not verified personal method effectiveness.

Qualified recorded answers use different copy. Important provenance, post-study
Baseline, repeated-question, joint-objective and uncertainty disclosures are in
the expandable **Evidence and important limitations** section. Reader setup
diagnostics go to the developer console without owner data. Calculations and
accepted-evidence gates are unchanged.

## Conversational AI connection

- Existing server-side OpenAI client and approved Standard model are reused.
- New authenticated GET `/api/profile-chat/access` checks availability without
  inference. POST `/api/profile-chat` accepts a question, bounded prior user
  questions and optional opaque checkpoint hint. Client owner IDs/facts are
  rejected. Firebase token verification, including revocation checks, precedes
  both endpoints.
- The server reads only `users/{authenticatedUID}` and bounded subqueries of its
  existing `manualTrainingSessions` and `assessments`. At most five records from
  each source supply facts. This is not lifetime coverage. A missing root rejects.
- It projects canonical-method task ratios, recorded numerator/denominator where
  consistent, source labels, known completion dates and definitions. Snapshot
  counts/dates remain unknown. Assessments without a completion date do not use
  save time as a substitute. Raw payloads, reflections, answers, email and biography
  are not model context. Legacy records are never labelled verified V2 evidence.
- Client facts are not transmitted. Only the authenticated server projection
  becomes model context. Prompts prohibit mastery, causal/best-method and
  unsupported learning-history claims. Output requires known fact references;
  unsupported numerical claims fail closed. These checks are not a mathematical
  proof of arbitrary natural-language factuality; model evaluation remains needed.
- No model tools or record-writing path exists. Calls use `store:false`, bounded
  input/output, a timeout and no automatic retries. This does not imply zero
  provider retention; student privacy/data-processing review is still required.
- A separate in-memory budget allows 5 attempts/minute and 20/day per owner,
  with 200/day per process. Failures also consume this budget. Training and AI
  recommendation quotas are untouched. These limits reset on process restart
  and are not a production fleet-wide spending cap.
- Chat clears on profile/owner changes and discards late results. It remains
  collapsible and uses the existing mobile dialog/focus handling. Failures offer
  retry; disabled services cannot submit a question.

### Deliberately not activated

The default frontend/backend connection remains **unavailable**, not a mock chat.
No environment files or running production services were changed.

For a separately approved local synthetic live test, existing emulator setup
must work and the following non-secret settings must agree:

```text
Frontend (Vite development server, loopback only):
VITE_PROFILE_CHAT=owner-approved-local
VITE_TRAINING_COMPLETION_PHASE2B=emulator-only
VITE_TRAINING_COMPLETION_PROJECT_ID=demo-edulience-phase2a
VITE_API_BASE_URL=http://127.0.0.1:18084

Backend (non-production):
PROFILE_CHAT_MODE=owner-approved-local
GCLOUD_PROJECT=demo-edulience-phase2a
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:18787
```

An existing authorized server-side provider credential is also required; never
put one in Vite variables. Production bundles, non-demo projects, missing emulator
hosts and absent flags do not enable this connection. Do not enable or send a
paid request until the owner explicitly approves the live inference test.

The chat reader does **not** enable the gated accepted-evidence reader or consume
published generations. The existing study-strategy reader remains limited to
its previously approved development/emulator configuration. Production use needs
separate privacy/provider approval, durable distributed budgets, accepted-reader
authority review where applicable, and live model/Firestore/browser verification.

## Verification

Automated checks use synthetic fixtures, mock Firestore/auth/provider responses,
and real loopback HTTP for the Express authentication boundary. No live model
answer or real Firestore data was used. Frontend and backend typechecks and
production builds are run separately. The active backend bundle is checked for
zero scalability imports.

Browser visual QA is **NOT VERIFIED**: the current Computer Use inventory call
failed because the native pipe was unavailable (OS error 2, file not found).
No fallback browser control was attempted. Automated jsdom mobile-dialog and
focus checks are not claimed as desktop/mobile visual inspection.

Final combined run: **214 tests passed across 15 files; zero failures/skips**.
Coverage includes the new server/auth/reader/grounding and client chat tests,
actual Profile-to-Individual-Training navigation, existing Test Me guidance,
follow-through, chooser, owner privacy, profile consistency, dashboard,
deterministic Economics engine, existing recommendation server and billing
server regressions. Four initial regression failures expected the superseded
generic Training link; they were updated to exercise the requested manual
destination, with unchanged normal reservation/draft assertions. Follow-through
now records arrival at the real chooser, without inferring a method attempt.

Frontend `tsc --noEmit`: **PASS, zero errors**. Backend typecheck/bundle via
`scripts/build-backend.mjs`: **PASS**. Frontend production build: **PASS**
(existing large-chunk warning remains). Root server/chat syntax checks and
changed-file whitespace checks: **PASS**. Backend metafile scalability inputs:
**0**. No live provider or real Auth/Firestore integration result is claimed.

Changed source files for this task:

- `server.js`, `profileChat.js`
- `src/services/profileChat.ts`, `src/services/profileAssistantContext.ts`,
  `src/services/individualStudyHandoff.ts`
- `src/components/ProfileAssistantLayout.tsx`,
  `src/components/IndividualStudyGuidance.tsx`,
  `src/components/YourStudyStrategy.tsx`,
  `src/components/YourStudyStrategy.scss`
- `src/quiz/ChooseMethods.tsx`

Added/updated focused tests:

- `backend/profileChat.test.js`
- `src/services/profileChat.test.ts`
- `src/components/ProfileChatConnection.test.tsx`
- `src/components/IndividualStudyGuidance.test.tsx`
- `src/pages/LearningProfileStrategy.test.tsx`
- `src/pages/StudyTrainingGuidance.test.tsx`
- `src/pages/StudyFollowThroughJourney.test.tsx`

Unrelated working-tree changes, including global branding, Economics reading,
methods, timers, scoring and existing profile-history work, are preserved.

## Local connection readiness — 2026-11-16

### Why the interface was unavailable

1. The ordinary local `.env` had none of the chat/demo routing flags. Chat does
   not use the recommendation API's Render fallback: its base is null until
   the explicit development/demo configuration passes.
2. No backend, frontend or Emulator was listening on the expected loopback ports
   at the initial check. Both restricted and unrestricted loopback probes agreed.
3. The documented Stage 4G backend on 18084 was a separate synthetic Training app
   and did not mount `server.js`'s chat endpoints. Setting frontend flags alone
   could not make that server handle chat.
4. The general `firebaseAdmin.js` manager requires a production-style credential
   and defaults to the genuine project. It must not be used as a demo credential
   workaround. The local connection now uses the existing credential-free
   `createCompletionEmulatorFirestore` transport and a separately named demo Auth
   app. No changes were made to the production Admin manager.

### Minimal local configuration repair

- `scripts/run-stage4g-frontend.mjs` now sets the existing `VITE_PROFILE_CHAT`
  routing opt-in, in addition to its existing isolated configuration.
- `scripts/run-stage4g-training.mjs` now attaches only the two existing chat
  endpoints through `scripts/local-profile-chat.mjs`. Other root-server endpoints
  are not exposed by this adapter. No chat engine or UI was rebuilt.
- The adapter pins demo project, Auth and Firestore hosts; rejects production
  mode and real Firebase credential configuration; checks token audience/issuer,
  tenant and revocation/disablement; and adds `Cache-Control: no-store`.
- The initial adapter startup exposed the Admin SDK's rejection of a dummy
  credential for `getFirestore(app)`. Reusing the existing credential-free
  Firestore transport fixed that concrete local initialization issue. No real
  Firebase credential or unsafe fallback was added.

The current served frontend module was inspected over HTTP. Its effective values
are:

```text
DEV=true
PROD=false
VITE_PROFILE_CHAT=owner-approved-local
VITE_API_BASE_URL=http://127.0.0.1:18084
VITE_TRAINING_COMPLETION_PHASE2B=emulator-only
VITE_TRAINING_COMPLETION_PROJECT_ID=demo-edulience-phase2a
```

Backend demo settings supplied by the existing launcher:

```text
NODE_ENV=test
FIREBASE_PROJECT_ID=demo-edulience-phase2a
GCLOUD_PROJECT=demo-edulience-phase2a
GOOGLE_CLOUD_PROJECT=demo-edulience-phase2a
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:18787
PROFILE_CHAT_MODE=<unset; paid inference remains disabled>
```

`FIREBASE_PROJECT_ID` is required in addition to `GCLOUD_PROJECT`. Do not provide
a genuine Firebase service account for this local test. Frontend variables are
public build configuration; never place an OpenAI secret in a `VITE_*` variable.
The existing sanitized launchers intentionally exclude `.env`, real credentials
and external model requests. They do not become a paid live process just by
changing the frontend routing flag.

Current local services were started using cached Firebase CLI **15.34.0** and
Java **21.0.13**. Auth and Firestore health endpoints responded successfully.
The demo frontend is `http://127.0.0.1:5174/#/training/profile`; 5173 was untouched.
The running 18084 endpoint returned 401 without authentication and, with a real
synthetic Emulator token, 200 with `available:false` and
`acceptedEvidence:not-enabled`. Keeping the UI unavailable while that server
gate is closed is intentional. No mock answer is installed in the running UI.

### Existing provider configuration

- The server-side `.env` already contains a non-placeholder `OPENAI_API_KEY`.
  Its value was not printed, copied to a frontend setting or changed.
- The configured profile-chat model is the existing Standard model
  **`gpt-6-luna`**, fixed in `server.js`; client questions cannot select a model.
- One read-only OpenAI model-metadata request succeeded and returned
  `gpt-6-luna`. This verifies key/model metadata access, not a paid Responses
  result, output-schema behavior or production readiness. No inference prompt
  or profile record was sent in that request.

### Owner isolation, limits and verification

The new opt-in `backend/profileChatConnection.emulator.test.js` exercises the
actual React chat/client, real loopback HTTP, real Auth token verification and
real owner-scoped Firestore reads. Only the provider is mocked. It creates and
deletes its own synthetic accounts/records. It verifies the cited 65% metric,
unknown counts, wrong-token and forged-owner rejection, prompt-based cross-owner
attempts, account disablement, unchanged source data, disabled live gate, existing
route preservation and the authenticated endpoint on the running 18084 server.
This is jsdom integration QA, not real-browser visual QA or live AI evidence.

The unchanged server controls include a 16 KiB HTTP body limit, 1,200-character
questions, at most four prior user messages, 240-character checkpoint hints,
12 model facts, 14,000-byte serialized context, 800 output tokens, 15-second
provider timeout and zero automatic retries. Queries return at most 13 Firestore
documents (one root and two bounded six-document queries); at most five records
from each history source supply facts. Reflections, raw answers and biography
are excluded. Missing or inconsistent facts do not become invented counts.

Separate budgets remain 5 attempts/minute and 20/day/owner, with 200/day/process;
failures count. Additional tests cover oversized inputs and the 200-attempt
process ceiling. These are in-memory limits, not a durable distributed budget or
a hard currency cap. Training/recommendation quotas and evidence gates were not
changed. Errors are redacted, and no chat path writes learning records.

### Before one approved low-cost synthetic live test

The transport and provider metadata checks are ready; **live Responses inference
remains NOT VERIFIED and disabled**. Explicit owner approval is still required
for exactly one billable, synthetic-only request. No new API key is needed if
the existing authorized key remains valid.

Use a separately controlled chat-only test process, with the demo project and
hosts pinned, a newly created synthetic profile, and the existing key passed
only to the server-side SDK client. The existing Training sanitizer intentionally
blocks real credentials/external inference; do not weaken it or place the real
key in the Training process. The approved invocation must explicitly enable
`PROFILE_CHAT_MODE=owner-approved-local` (or inject the enabled local chat service
and approved SDK client), enforce a single provider call, retain zero retries
and the token limits, and stop after recording success/failure. No real student
data, accepted-reader activation or production credential is needed.

Production still needs separate privacy/provider approval, durable spending
controls, genuine authority/IAM review and live response evaluation. Admission
remains NOT VERIFIED and production publication remains disabled.

Files changed for this readiness task: the two existing Stage 4G launchers,
`scripts/local-profile-chat.mjs`, `backend/profileChat.test.js`,
`backend/profileChatConnection.emulator.test.js`, and this report. Existing chat
service, frontend component, scoring, quotas, rules and profile contracts were
preserved.

Final checks for this readiness task: **91 focused tests passed, plus five
opt-in real Auth/Firestore Emulator integration tests passed; zero failures or
skips in either run.** Frontend typecheck: zero errors. Backend typecheck/build:
PASS. Frontend production build: PASS (existing chunk-size warning). Script
syntax and whitespace checks: PASS. Active backend scalability imports: **0**.
The ordinary demo services remain running on loopback 5174/18084/9099/18787,
with paid inference disabled. No synthetic QA account/record was retained, and
no production access, paid inference, commit, push or deployment occurred.

## Unavailable-message diagnosis — 2026-11-16

The initial HTTP probes found only `http://localhost:5173` serving Vite, on the
localhost interface; `127.0.0.1:5173`, demo frontend 5174 and backends 18084/18085
were not listening. The repository's HashRouter Profile URL for that server is
`http://localhost:5173/#/training/profile`. The **active Chrome address/query was
not verified**: Computer Use stopped because it could not establish the browser
URL safely. No further browser control was attempted. The owner was asked for
the address-bar URL; the HTTP observations do not prove which tab is active.

The served 5173 module had `DEV=true`, `PROD=false`, but no `VITE_PROFILE_CHAT`,
`VITE_API_BASE_URL`, `VITE_TRAINING_COMPLETION_PHASE2B` or demo project flag.
Consequently `profileChatBase()` returns null and the UI does not call any chat
endpoint. The recommendation API's Render fallback does not activate chat.
The normal frontend's authentication/project configuration was preserved.

The isolated frontend/backend and cached Auth/Firestore Emulators were restarted.
The served `http://127.0.0.1:5174/#/training/profile` configuration now has the
documented demo flags and targets `http://127.0.0.1:18084`. Backend startup output:

```text
Profile chat endpoints mounted; paid inference disabled. Accepted chat reader remains disabled.
```

`GET /api/profile-chat/access` returned 401 without a token and 200 with a real
synthetic Emulator token, with `available:false`, `scope:legacy-profile-only`
and `acceptedEvidence:not-enabled`. `PROFILE_CHAT_MODE` is unset in this sanitized
backend; `localProfileChatEnabled()` therefore keeps paid inference off. Auth and
Firestore health probes succeeded. A stopped backend had no current server log
to inspect; these startup/status results are from the newly started process.

### Small corrections, no replacement chatbot

- The existing panel now distinguishes a frontend where chat is not enabled,
  a verified local connection whose live gate is closed, and a service that
  could not be reached/verified. The misleading universal “not connected yet”
  message was removed.
- **Retry connection** performs only a new authenticated GET availability check.
  It does not send a question, spend a model allowance or enable the server.
- Malformed/wrong-scope availability responses fail closed as a connection
  verification error rather than being misreported as an intentional disable.
- Optional `VITE_PROFILE_CHAT_API_BASE_URL` can target a separately approved chat
  process, while `VITE_API_BASE_URL` continues serving Training. It accepts only
  root HTTP loopback origins and still requires the existing development/demo
  Auth configuration. It is unset now and never enables production chat.

### One-shot history and real inference status

`PROFILE_CHAT_ONE_SHOT_PREVIEW.json` remains `approvalStatus:pending` and
`liveEnabled:false`. Its fixed durable attempt marker was absent. No real
one-shot execution/result was found, and none was executed in this recorded
workflow. Previous real-provider verification was model metadata access only.
All generated answers in the integration checks are explicitly mocked.

The one-shot preview concerns one fixed synthetic question and a proposed
$0.01 pre-tax reservation. It is not an approval for ongoing conversations.
Even a successful one-shot run would not flip the ordinary UI or Training
process to paid interactive mode; its factory deliberately rejects web origins.

### What is still required for local interactive chat

Use the synthetic frontend/owner, never the genuine signed-in account. Approval
must specify the allowed synthetic UID(s), model, maximum turns, session expiry
and total spending reservation. The normal in-memory 5/minute, 20/day counters
are not a durable interactive-session spending authorization; the one-shot guard
is intentionally limited to a single fixed request. Bound that approved session's
total attempts/spend before enabling ongoing inference.

Then run the existing chat backend in a separate approved process with the
provider client/key held server-side, `PROFILE_CHAT_MODE=owner-approved-local`
and the pinned demo project/Emulator hosts. An example separate interactive port
is 18086 (not started or enabled). The demo frontend would use:

```text
VITE_PROFILE_CHAT=owner-approved-local
VITE_TRAINING_COMPLETION_PHASE2B=emulator-only
VITE_TRAINING_COMPLETION_PROJECT_ID=demo-edulience-phase2a
VITE_API_BASE_URL=http://127.0.0.1:18084
VITE_PROFILE_CHAT_API_BASE_URL=http://127.0.0.1:18086
```

Do not weaken the Training sanitizer or put the real key in its environment.
No accepted-evidence reader, genuine admission, publication, scoring, Training
quota or recommendation logic was enabled/changed by this diagnosis.

Current checks: **56 focused tests passed**, plus **six real Auth/Firestore
Emulator integration tests passed with mocked model responses**. These include
the actual React/client/HTTP/auth/owner-read/cited-answer path, account isolation,
disablement and the real 18084 availability gate. Frontend/backend typechecks and
builds passed; the existing frontend chunk warning remains. Active backend
scalability imports: **0**. Browser visual QA remains **NOT VERIFIED**.

Files changed in this diagnosis: `src/components/ProfileAssistantLayout.tsx`,
`src/services/profileAssistantContext.ts`, `src/services/profileChat.ts`,
`src/components/ProfileChatConnection.test.tsx`, `src/services/profileChat.test.ts`
and this report. Existing working-tree changes were preserved. No paid inference,
real student record transfer, commit, push or deployment occurred.

### Owner-confirmed URL correction

The owner subsequently confirmed the exact address:
`http://localhost:5173/learning-profile`. This is a legacy pathname, not a
registered route in the current HashRouter. Vite's HTTP 200 fallback serves the
SPA entry but does not make that pathname a Profile route.

Added a narrow development-only bootstrap compatibility redirect from
`/learning-profile` (also with trailing slash/query) to
`/#/training/profile`. It preserves history state/query options and leaves any
existing hash route untouched. Production paths, sign-in storage, chat flags
and paid-inference gates are unchanged. The owner can reload the old URL or open
`http://localhost:5173/#/training/profile` directly. No browser-control workaround
was used; actual visual rendering remains unverified.

Changed `src/AppRouter.jsx`, `src/main.jsx`, and `src/AppRouter.test.tsx`.
The actual HashRouter/configuration regression run passed **33 tests** and the
frontend typecheck passed with zero errors. This routing correction does not
activate paid chat or execute the pending one-shot test.
