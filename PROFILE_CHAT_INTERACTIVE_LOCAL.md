# Limited local Profile Assistant — Stage 2

Activated 17 November 2026, **10:36:38 Bangkok time**. Fixed expiry: **11:06:38 Bangkok time today**, or the fifth reserved turn, whichever comes first. Restarting does not renew the window or budget.

## Open the existing assistant

**URL:** <http://127.0.0.1:5174/#/training/profile?view=latest>

1. Use the top **Sign in to synthetic chat account** test control, rather than the ordinary Google sign-in button.
2. Enter only the synthetic Emulator password from the private local file:
   `C:/Users/Admin/AppData/Local/Temp/edulience-profile-chat-one-shot/edulience-profile-chat-live-2026-11-17-03.synthetic-local-login.json`.
3. Open **AI chat**, enter a question about the synthetic result, and press **Send**.

The email is fixed to the designated synthetic account. No credential is embedded in the frontend or sent to OpenAI. The login control exists only in the dedicated dev launcher; the regular localhost:5173 frontend and production bundles do not import it. A different Emulator owner is signed out in this dedicated frontend and rejected by the chat backend.

The small test banner shows remaining turns and expiry. Only this synthetic owner is permitted:
`profile-chat-one-shot-synthetic-20261116-01`, in `demo-edulience-phase2a`.

The approved fixture is a minimal legacy chat observation (13/20 = 65%), not a complete Training completion payload. The full history reader may flag its missing session fields; those fields were not fabricated to improve the display. The assistant reads the explicitly approved metric through its existing bounded legacy projection.

## Live verification performed

**PASS — two real conversational turns** using the existing React ProfileAssistantLayout/client, real localhost HTTP, Firebase Auth/Firestore Emulators and the genuine GPT-6 Luna provider. This used **jsdom**, not an actual browser. Both responses were rendered by the existing chat component; source citations remained visible and signing out cleared the conversation.

Real-browser visual/interaction QA: **NOT VERIFIED**. Computer Use returned `The browser access host is unavailable`. No unsafe native control of the signed-in browser was attempted. The dedicated frontend and injected login module independently returned HTTP 200.

### Turn 1

Question: “Explain the recorded 65% Active Recall Lab result and its limitations.”

> Your saved Active Recall Lab record shows 13 correct out of 20 (65%) on a recorded task. Its source is saved individual practice, marked legacy and not verified V2 evidence. No date is recorded, so when you completed it is unknown. This is a task score, not proof of mastery, improvement, retention, or how effective the method is for you. The reader does not include accepted objective evidence, and the available profile is limited to the latest snapshot and at most five records per legacy source, so it may not represent all your activity.

Provider HTTP 200; request `req_6038c8d399824cf483bdcc3265764275`; 557 input, 150 output, 707 total tokens.

### Turn 2

Question: “Does that result prove mastery or that Active Recall is my best method? Explain why.”

> Your Active Recall Lab record shows 13 correct out of 20, or 65%. It is a saved individual practice record labeled legacy and not verified V2 evidence; no date is recorded. This is a task score, not proof of mastery. The profile does not establish what you knew before studying, whether you retained the material, or whether you improved. It also cannot show that Active Recall is your best method: a single practice result does not compare methods, and curriculum suitability does not establish personal effectiveness. Accepted objective evidence is unavailable in this reader.

Provider HTTP 200; request `req_6270102fc7304b7dab40c8059cad1579`; 577 input, 149 output, 726 total tokens.

Both answers accurately distinguish task accuracy, legacy provenance, unknown dates and absence of mastery/causal/best-method evidence. The second request carried two user questions versus one in the first. The existing contract carries at most four user questions plus fresh server facts; it does not send prior assistant replies as evidence.

The actual UI completed both responses without the earlier V2 numerical-validation failure. No one-shot test was repeated.

## Budget and durable controls

Session: `edulience-profile-chat-interactive-2026-11-17-01`.

- Prior reservations retained: **US$0.03**, including the rejected first request. No uncertainty refunds.
- New maximum: **US$0.02**; cumulative maximum **US$0.05**, before tax.
- Each attempted turn reserves **US$0.004** before any provider request. Maximum five turns. Errors retain their reservation.
- Verification consumed two turns / **US$0.008** in new reservations. Cumulative reservations after QA: **US$0.038**.
- **Three turns remain** for the owner, within the original deadline. Their maximum remaining reservation is US$0.012.
- Actual Stage 2 usage after QA: **1,134 input + 299 output = 1,433 tokens**. Cache writes, cached input and reasoning tokens: zero.
- Estimated Stage 2 cost: **US$0.00026290 before tax**, at [current standard Luna rates](https://developers.openai.com/api/docs/models/gpt-6-luna). Conservative input allowance: US$0.00043300. These are usage estimates, not invoice amounts.

The ledger is under `%LOCALAPPDATA%/Temp/edulience-profile-chat-one-shot/edulience-profile-chat-interactive-2026-11-17-01/`. An independent immutable issuance anchor lives alongside the prior reservations. All claims use exclusive files and fsync before dispatch; the fixed mutex prevents parallel inference across reconstructed processes. Tickets, receipts, original deadline and reservations survive ordinary process restarts.

A free preflight enforces at most 4,096 input tokens, followed by at most one inference with 800 output tokens. Model/endpoint, standard tier, no tools, no prompt caching, no storage, timeout and zero retries are pinned. Input profile facts must exactly equal the approved synthetic context. A changed context fails before reserving or dispatching. The backend uses only its authenticated UID and never accepts client-supplied facts or owner authority.

Corrupt/missing records, lost session storage, changed prior reservations or ambiguous paid timeouts close the guard. An ambiguous dispatch retains its mutex; no automatic takeover or retry occurs. The runtime rejects new inference at expiry and closes its listener on the fixed timer. A session cannot silently reissue itself or extend its deadline.

These controls bound this single-host test application, not independent programs using the same provider key. They assume the local filesystem/OS/key holder is trusted. Emulators do not establish production identity or IAM guarantees. No provider-wide billing setting or key permissions were changed.

## Isolation, negative checks and builds

- Chat process: loopback **18086**, with `PROFILE_CHAT_MODE=owner-approved-local` only in that filtered child. The provider key is loaded into its SDK object in memory, not environment/frontend output.
- Training: separate **18084**, inference still disabled, verified by authenticated `/api/profile-chat/access` (`available:false`, accepted reader not enabled).
- Frontend: separate **127.0.0.1:5174**. Chat API 18086; Training API 18084. No `.env` edits; the real signed-in localhost:5173 session was untouched.
- Wrong-owner Emulator token: HTTP **401**; unauthenticated POST: **401**; wrong Origin: **403**; valid owner body with a forged UID: **400**. None consumed a paid turn.
- A reconstructed guard read two used / three remaining turns without making a provider call or changing expiry.
- Frontend/backend typechecks and builds passed. Production backend metafile has **zero scalability imports**. The frontend build retains an existing large-chunk warning.
- Focused offline suite passed (100 tests before the final error-copy case; 101 after it); the live opt-in UI test passed separately and used exactly two bounded paid turns.
- No changes to Training quotas, scoring, billing policy, historical records, Firestore rules or accepted-evidence gates. No commits, pushes or deployment.

## Files changed

- `scripts/profile-chat-interactive-guard.mjs`: durable reservations, issuance anchor, mutex, request validation and receipts.
- `scripts/run-limited-profile-chat.mjs`: separate explicitly activated SDK/server process and expiry shutdown.
- `scripts/run-limited-profile-chat-frontend.mjs`: dedicated dev configuration and synthetic login injection.
- `scripts/local-profile-chat.mjs`: optional authenticated limited-session availability hook; existing callers retain their defaults.
- `src/services/localProfileChatLogin.ts`: dev-launcher-only synthetic login/status control, without embedded credentials.
- `src/components/ProfileAssistantLayout.tsx`: bounded-session availability refresh and accurate closed-session messages; existing assistant retained.
- `src/components/ProfileChatConnection.test.tsx`: bounded UI state/error regressions.
- `backend/profileChatInteractiveGuard.test.js`: offline durable-boundary tests.
- `backend/profileChatInteractiveUI.test.js`: default-skipped, explicit live opt-in test of the existing assistant.
- This report.

## Before using the actual Learning Profile

Real records remain blocked. Enabling them requires separate explicit authorization for which records/fields may be sent to the provider, review of the actual owner-scoped production reader and provenance/lifecycle checks, real Firebase authentication/IAM boundaries, privacy/retention/consent requirements, and durable per-user abuse/spending controls suitable for production. The local demo flag must not be reused as production authority. Provider/project-level billing controls and properly scoped credentials are also separate from this file-backed local allowance.

The accepted-evidence reader is still not enabled; genuine admission remains NOT VERIFIED and production profile publication remains disabled. One synthetic conversation does not establish general semantic accuracy or production readiness. No real-account activation was performed.
