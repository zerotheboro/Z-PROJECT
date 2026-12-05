# Revised one-shot Profile Chat test — 17 November 2026

**Provider inference succeeded; the local application rejected the answer because of a numeric-validation false positive. Interactive chat remains disabled.**

## Approved request and execution

- Run: `edulience-profile-chat-live-2026-11-17-02`.
- Request SHA-256 verified: `e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394`.
- Manifest SHA-256 verified: `806560d78bbb5eac8fed9e9ba5c17122860402799eb4ee37d39aa379e5b6e3ab`.
- Compact serialized-body SHA-256 verified: `776ec427f9c4ed26ff49a01f75f3bbfdda28db4ae71becaa8afdca56d86df05b`.
- Existing synthetic owner and exact synthetic profile/question were reused in the demo Auth/Firestore Emulators. No real student data was used.
- One input-token preflight and one inference dispatch. No retries, fallback models or parallel inference.
- Start: `2026-11-16T23:46:45.604Z` (17 November, 06:46 Bangkok).
- Finish: `2026-11-16T23:46:53.271Z`.
- Fresh, exclusive, fsynced authorization and attempt marker for this run. US$0.01 reservation consumed; original consumed attempt unchanged.

## Actual provider result

- Model: `gpt-6-luna`.
- HTTP **200**, status `completed`.
- Response ID: `resp_033f50479d98f81b016afb95e9847c87d2878cf6571e6a9524`.
- Request ID: `req_3f0d2dd4c073416a95a6f226881ca15b`.
- Input: **563 tokens**.
- Output: **132 tokens**.
- Total: **695 tokens**.
- Cached input, cache writes and reasoning tokens: **0**.

Exact generated answer:

> The 65% is the recorded score for the Active Recall Lab practice task: 13 correct out of 20 questions. It comes from a saved individual practice record marked legacy and not verified V2 evidence. No date is recorded. This is a task score, not proof of mastery, and it does not show that Active Recall is your best method. The profile reader does not provide accepted objective evidence, and a task score cannot establish personal effectiveness or compare methods reliably.

The model returned `supported:true` and cited only `manual:synthetic-chat-one-shot-v1:active-recall:Lab`.

**Explanation quality: PASS for this response.** It correctly explains 13/20 = 65%, preserves the legacy provenance and unknown date, and rejects mastery, best-method and personal-effectiveness conclusions. One successful response does not establish ongoing reliability.

Estimated standard pre-tax cost: `(563 × $0.10 + 132 × $0.50) / 1,000,000 = $0.00012230`. Conservative input-rate allowance yields **$0.00020675**. Both are below the US$0.01 reservation. These are usage-based estimates, not an invoice. Rates: [official model pricing](https://developers.openai.com/api/docs/models/gpt-6-luna).

## Confirmed local application blocker

The real localhost `/api/profile-chat` response was HTTP **503**, `chat_unavailable`.

`profileChat.js:100–101` extracts all digit sequences from the answer. It interprets the `2` in **V2 evidence** as a personal numerical claim, then rejects it because 2 is not among the cited score/count values.

Offline replay of the saved response reproduced HTTP 503. An offline control changing only `V2 evidence` to `version-two evidence` returned HTTP 200. Neither replay contacted the provider. The original model response and live receipt were preserved; the control was not substituted into the application or saved as a live answer.

No validator change was made after this test. The smallest next repair is to distinguish provenance/version identifiers from personal numeric claims while preserving rejection of fabricated scores/counts, with focused regression tests. A further paid inference is not needed to reproduce that local bug.

## Closure and checks

- Forty offline tests passed before execution, including new-run separation, durable retries/races, request compatibility, authentication and privacy.
- A fresh guard instance rejected reuse of this run with `EEXIST`, making zero additional provider calls.
- The old marker SHA-256 remains `4d273dcdfdd03a558c1cecdfe36e7723d6b453835d9f39ec958c85c05d5ba400`.
- No ongoing interactive chat was activated. The temporary one-shot backend closed when the child process exited.
- Raw result and fresh approval/attempt records are in the fixed local temporary ledger directory, named with this run ID. Emulator credentials are not included in this report.
- Only the one-shot guard/runner, its regression test and this report were changed for the execution. No production endpoints, scoring, quotas, rules, frontend activation, commits, pushes or deployments.

The approved single test is complete. Its authorization is consumed.
