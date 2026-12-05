# Owner-authorized synthetic Profile Chat test — 17 November 2026

Stage 1 was attempted once and failed closed. Stage 2 was **not activated**.

## Exact request and result

- Model: `gpt-6-luna`; provider: `https://api.openai.com/v1/responses`.
- Original request SHA-256: `9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0`.
- Original manifest SHA-256: `ce76a1d14a127a7b6e5a141f81bb4a0eab0db1d38ff3dacc599417bb29f31a67`.
- Both hashes matched before dispatch and remained unchanged afterward.
- Synthetic owner: `profile-chat-one-shot-synthetic-20261116-01`, in demo Auth/Firestore only.
- Synthetic fact: Active Recall Lab, 13/20 correct (65%); legacy individual practice, no known completion date, not accepted V2 evidence.
- Start: `2026-11-16T23:20:13.167Z` (17 November, 06:20 Bangkok).
- Exactly one input-token preflight: **563 tokens**.
- Exactly one inference dispatch: provider returned **HTTP 400**, code **`invalid_parameter`**.
- Existing backend returned HTTP 503 `chat_unavailable`. No model response or usage was returned.
- No retry, fallback, second inference, parallel dispatch or interactive conversation was attempted.

The initial execution receipt retained the status/code but did not retain the rejected parameter or provider error text. The exact offending parameter is therefore **not established**. Do not infer it or send another request to discover it under the exhausted one-shot authorization. The runner now retains structured parameter/type/request-ID diagnostics for a separately authorized future attempt; this did not repeat the request.

## Spending and durable closure

The full **US$0.01** Stage 1 reservation remains consumed in the local guard, without an uncertainty refund. It is a safety reservation, not a claim of an actual charge. Actual billed cost cannot be confirmed because the rejected inference returned no usage.

With the measured input and the 800-output-token cap, the pre-dispatch estimate was at most **US$0.00045630** at standard input/output pricing, or **US$0.00054075** using the conservative input allowance. Pricing reference: <https://developers.openai.com/api/docs/pricing> (checked 17 November).

The exclusive, fsynced attempt record remains under `%LOCALAPPDATA%/Temp/edulience-profile-chat-one-shot/`, together with the original owner approval and `stage1-result.json`. Do not delete/reset the consumed marker. Emulator-only sign-in credentials are kept separately there and must not be published or sent to the model.

No Stage 2 budget, five-turn session, 18086 live listener or frontend live flag was activated. The US$0.05 combined cap was not exceeded. There are zero interactive paid turns. A further inference requires a corrected request preview and fresh owner authorization.

## Isolation and QA

- Local Auth and Firestore Emulators used the existing demo configuration on 9099/18787.
- Synthetic authentication reached the real existing chat endpoint on temporary port 18085. That listener was closed after the test.
- Training remains separate on 18084: authenticated `/api/profile-chat/access` returns `available:false`, `acceptedEvidence:"not-enabled"`.
- No real student records or accepted evidence were accessed. No scoring, quotas, production configuration, database rules or existing frontend files were changed by this execution.
- Browser QA: **NOT VERIFIED**. Computer Use reported `The browser access host is unavailable`. No unsafe native control of the signed-in Chrome session was attempted.
- Verification run now: 30 existing chat/one-shot tests and six synthetic Auth/Firestore connection tests passed (36 total; model responses mocked in the integration suite).
- A fresh guard instance rejected the real consumed attempt with `EEXIST` and zero additional provider calls. Exact synthetic documents remained unchanged.
- The existing `http://localhost:5173/` frontend still returned HTTP 200. No frontend configuration was changed.
- Runner syntax and tracked-file whitespace checks passed; Git emitted existing line-ending notices only.

This is a failed live request, not a successful model explanation or an enabled conversational chat service.
