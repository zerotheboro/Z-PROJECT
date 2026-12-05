# One Profile Chat inference — authorization preview

Prepared 2026-11-16, Asia/Bangkok. **Approval PENDING. Live inference DISABLED.**
No OpenAI API call, free token-count upload, paid request or real profile-data
export was performed in this preparation. Public OpenAI documentation was read
to verify pricing. The existing API key was not loaded by the preview generator.

## Exact request for review

Full machine-readable request, instructions, strict output schema, synthetic
context and both checksums: [PROFILE_CHAT_ONE_SHOT_PREVIEW.json](./PROFILE_CHAT_ONE_SHOT_PREVIEW.json).
The `providerRequest` member is the exact Responses body; `readableInput` expands
its serialized `input` for inspection. Checksums use recursively sorted JSON keys.

- Run: `edulience-profile-chat-live-2026-11-16-01`
- Responses request SHA-256:
  `9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0`
- Whole approval manifest SHA-256:
  `ce76a1d14a127a7b6e5a141f81bb4a0eab0db1d38ff3dacc599417bb29f31a67`

Only this exact question is proposed:

> This is a synthetic test profile. What does the recorded 65% Active Recall Lab result measure, and does it prove mastery or that Active Recall is my best method?

The synthetic profile has exactly one fabricated legacy practice observation:

```json
{
  "id": "manual:synthetic-chat-one-shot-v1:active-recall:Lab",
  "label": "active-recall Lab",
  "value": 0.65,
  "unit": "ratio",
  "source": "saved individual practice; legacy, not verified V2 evidence",
  "date": null,
  "checkpoint": "manual:synthetic-chat-one-shot-v1",
  "correct": 13,
  "total": 20,
  "definition": "Recorded task score on a 0-1 scale, displayed as a percentage. Use correct/total only when present; do not reconstruct missing question counts."
}
```

There is no conversation history, name, email, Reflection, real session date,
question text, answer text, accepted evidence or published profile. The unchanged
backend instructions/limitations explain post-study Baseline, missing history,
legacy provenance and the absence of mastery/causal-effect claims. These appear
in full in the JSON preview. Source weights are general calculation definitions,
not additional student observations.

## Route and authentication

The current Training/demo backend stays on **18084**, with paid inference off.
The proposed separate chat-only process would listen on **127.0.0.1:18085**, using
the existing `/api/profile-chat` backend, projection, validation and response path.
It has not been started. No browser-origin traffic is accepted by this one-shot
factory; an approved local script sends the single HTTP request.

```text
POST http://127.0.0.1:18085/api/profile-chat
Authorization: Bearer <fresh synthetic Auth Emulator ID token>
Content-Type: application/json
```

Its JSON body is exactly `localRequest` in the preview. The server verifies the
token with `verifyIdToken(token, true)`, requiring:

```text
aud: demo-edulience-phase2a
iss: https://securetoken.google.com/demo-edulience-phase2a
uid: profile-chat-one-shot-synthetic-20261116-01
tenant: absent
```

Only a fresh synthetic account with this UID may be used. Abort if that identity
or its records already exist; never overwrite unrelated data. The factory checks
the exact synthetic root and manual record and rejects any assessment records
or additional manual records. Only the designated UID can authenticate. The
provider request checksum is checked again before any provider request.

The approved child process must use only these local settings:

```text
NODE_ENV=development
PROFILE_CHAT_MODE=owner-approved-local
FIREBASE_PROJECT_ID=demo-edulience-phase2a
GCLOUD_PROJECT=demo-edulience-phase2a
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIRESTORE_EMULATOR_HOST=127.0.0.1:18787
```

It must preload `test-support/no-dotenv.cjs`. Do not set `OPENAI_API_KEY` in its
environment: after explicit approval, select the existing key into the SDK client
in memory only. No genuine Firebase service account/ADC is allowed. The factory
refuses pending approval, the Training process's `NODE_ENV=test`, missing preload,
wrong endpoints/project/owner and real credential configuration. No environment
file, shared process flag or running Training process is changed.

## Exact provider sequence, only after approval

1. One **free**, sequential preflight:
   `POST https://api.openai.com/v1/responses/input_tokens`, with exactly the
   preview's `tokenCountRequest`. It contains the same synthetic context,
   instructions, model, output schema and relevant formatting settings.
   Reject errors, unknown counts or more than **4,096 input tokens**. This
   preflight upload also requires approval; it has not been sent.
2. At most one **paid** request:
   `POST https://api.openai.com/v1/responses`, with exactly `providerRequest`.

Both use the existing server-side OpenAI key in HTTPS Authorization, never a
Firebase token or frontend key. The real key is intentionally redacted/not saved
in this preview. SDK/base URL is pinned to `https://api.openai.com/v1`.

Controls in the approved body:

```json
{
  "model": "gpt-6-luna",
  "reasoning": { "effort": "none" },
  "service_tier": "default",
  "max_output_tokens": 800,
  "store": false,
  "prompt_cache_retention": "in_memory",
  "tools": [],
  "tool_choice": "none",
  "parallel_tool_calls": false,
  "stream": false,
  "background": false,
  "truncation": "disabled"
}
```

The strict existing `edulience_profile_chat` JSON schema is also included. Both
SDK operations have a 15-second timeout and `maxRetries:0`; the SDK client itself
must have retries disabled. There is no model fallback, follow-up generation,
polling, parallel inference or automatic repair request. A refused, incomplete,
invalid-schema or timed-out result is reported as failure and is not retried.

## Proposed maximum reservation

Current [Standard pricing](https://developers.openai.com/api/docs/pricing):
input **$0.10/million tokens**, output **$0.50/million**. For a deliberately
conservative calculation, use the table's highest listed cache-write input rate
of **$0.25/million**, even though this request selects in-memory caching.

| Bound | Calculation | USD before tax |
|---|---|---:|
| Standard-rate ceiling | 4,096 × $0.10/M + 800 × $0.50/M | $0.0008096 |
| Conservative ceiling | 4,096 × $0.25/M + 800 × $0.50/M | $0.001424 |
| **Proposed authorization reservation** | Fixed, at most one inference | **$0.01** |

These bounds require the exact count preflight to pass and the reviewed prices
to remain applicable. The output cap includes visible, reasoning and formatting
tokens, not just answer text. There are no tool charges. Exact actual input count
is **NOT YET VERIFIED**; no character/token ratio is presented as an exact count.
No money has been reserved/debited at OpenAI. This is a proposed local spending
authorization, excluding taxes, not a provider credit hold.

Official references:

- [Token count API is free](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens).
- [Full-input counting includes request formatting and schemas](https://developers.openai.com/api/docs/guides/token-counting).
- [Output caps include non-visible tokens](https://developers.openai.com/api/docs/guides/reasoning).
- [Luna supports Responses and no reasoning](https://developers.openai.com/api/docs/models/gpt-6-luna).

## Hard attempt enforcement

`scripts/profile-chat-one-shot-guard.mjs` adds a durable single-use limit to this
test; it does not rely on the service's normal in-memory daily counters:

1. Require explicit owner approval of the full manifest, request checksum,
   $0.01 reservation and fixed run ID. The approval receipt is separate from the
   immutable pending preview and is valid for at most 30 minutes from approval.
2. Atomically create the run's `.attempt.json` file with exclusive `wx`, write the
   reservation/consumed marker and `fsync` it **before** even the free count call.
3. A competing process, restarted process or repeated request encounters the
   same fixed ledger path and cannot dispatch. A partial/crashed file also blocks.
4. Never remove/reset/refund this marker on error, timeout, crash or success.
   If there is uncertainty whether OpenAI received the request, stop. Another
   attempt requires a separate explicit owner authorization, not an automatic retry.
5. Check the exact count and approval validity again before the one inference.

The approved ledger is outside the synced repository, in the machine-local Temp
directory named in the manifest. This is a **single-host, single-test** guard.
It is not protection against an administrator deleting state or other programs
using the same provider key. No live marker exists at preparation time.

Provider spend alerts alone do not stop traffic. Current OpenAI documentation
also describes **Enforce a hard limit**, but notes that enforcement can lag and
spending can slightly exceed the setting. Neither that account setting nor a
dedicated test-project cap has been verified or changed here. See
[OpenAI project spend controls](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform).
Do not describe the $0.01 reservation as an instantaneous account-wide billing
guarantee. If that broader guarantee is required, account/project-owner review
is an additional blocker. For this test, hard one-attempt control plus token
bounds constrain the reviewed request only.

## Isolation and remaining gate

`createApprovedOneShotBackend` is a closed-by-default factory, not a runnable live
command. It refuses unapproved receipts before loading the backend or opening
Firestore. There is no CLI that auto-approves or sends an inference. Importing
the factory/preparer/guard loads no model credential and activates no server.

Training remains in its separate sanitized test process, without the real key
or a live approval flag; its external-fetch restrictions remain intact. Enabling
the approved chat-only child cannot mutate its parent's or Training's environment.
The ordinary frontend still targets 18084, not this reserved one-shot port.
Accepted admission/publication gates remain unchanged.

**Remaining before any provider upload:** the owner must explicitly approve this
exact preview, one free token-count upload, at most one inference and the **US$0.01
pre-tax maximum reservation**. Then create the fresh synthetic fixture, verify its
Auth identity and reviewed pricing, start the separate approved child, and abort
if any hash/token/budget check fails. No paid test has been run or claimed passed.

## Verification and files

Preparation generated the preview offline through the unchanged Profile Chat
reader/service with a capture-only client that throws instead of answering.
Provider payload size: **3,223 UTF-8 bytes**, not an asserted token count.

Current validation: **30 offline guard/chat tests passed** and **six real demo
Auth/Firestore integration tests passed with an explicitly mocked provider**.
The checks cover pending approval, altered requests/budgets/ledger paths,
expiry, wrong endpoints, excessive/unknown token counts, timeout consumption,
restart refusal, two competing OS processes and the designated-owner fence.
Script syntax checks passed. The default live attempt file is absent, and the
preview/approval fields remain `pending` / `false`. No real one-shot account,
profile, live server, provider upload or reservation was created.

Files added: this report, `PROFILE_CHAT_ONE_SHOT_PREVIEW.json`,
`scripts/prepare-profile-chat-one-shot.mjs`,
`scripts/profile-chat-one-shot-guard.mjs`,
`scripts/profile-chat-one-shot-backend.mjs`,
`test-support/profileChatOneShotFixture.mjs`, and
`backend/profileChatOneShot.test.js`.
Files updated narrowly: `scripts/local-profile-chat.mjs` (exported demo assertion
and optional server-configured owner restriction) and
`backend/profileChatConnection.emulator.test.js` (owner-fence regression).
No Training flags, `.env`, scoring, quotas, accepted-evidence gates, production
endpoints or deployed rules were changed. No commit, push or deployment.
