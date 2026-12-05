# Profile Chat one-shot after numerical-validation repair

17 November 2026, 09:57 Bangkok. **PASS for this single synthetic request.**

## Authorization and scope

The approved preview was preserved unchanged:

- Request SHA-256: `e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394`.
- Manifest SHA-256: `806560d78bbb5eac8fed9e9ba5c17122860402799eb4ee37d39aa379e5b6e3ab`.
- Preview run ID: `edulience-profile-chat-live-2026-11-17-02`.
- Fresh execution authorization: `edulience-profile-chat-live-2026-11-17-03`.

The new owner approval binds the existing preview to its own exclusive, fsynced attempt marker. Neither prior consumed marker was reset, replaced or reused. Maximum reservation: US$0.01 before tax; limits: 4,096 input tokens, 800 output tokens, one attempt, zero retries/fallbacks/parallel inference. The only data used was the previously approved synthetic profile and question in the isolated demo Auth/Firestore Emulators. No interactive chat was authorized or activated.

## Actual result

- Provider: `gpt-6-luna`, HTTP **200**, status `completed`.
- Local authenticated `/api/profile-chat`: HTTP **200**.
- Start: `2026-11-17T02:57:40.109Z`; finish: `2026-11-17T02:57:50.251Z`.
- Exactly **one token-count preflight and one inference**.
- Input **563**, output **126**, total **689** tokens.
- Cached input, cache writes and reasoning tokens: **0**.
- Response ID: `resp_00c176fac6f703ca016afbc2acd3bc87d282d2049434342bf4`.
- Request ID: `req_5b8b8133c3fb4d759fb4a047b7bc0133`.

Exact model-generated answer, returned unchanged by the backend:

> The recorded result is a score of 13 correct out of 20 questions on a saved individual Active Recall Lab practice task, displayed as 65%. It comes from a legacy, owner-editable record and is not verified V2 evidence. No date is recorded. This score describes accuracy on that task; by itself, it does not prove mastery or that Active Recall is your best method. Accepted objective evidence is not available in this reader.

The answer cited only `manual:synthetic-chat-one-shot-v1:active-recall:Lab`, with `supported:true`. The server response preserved the original 0.65 score, 13/20 counts, null date and legacy provenance.

**Explanation check: PASS.** The response distinguishes recorded task accuracy from mastery or proven personal method superiority. It honestly identifies the unverified legacy source, unknown date and unavailable accepted objective evidence. The repaired validator accepted the version identifier `V2` without rewriting the answer.

## Usage-based cost estimate

At the checked standard [official Luna rates](https://developers.openai.com/api/docs/models/gpt-6-luna) of US$0.10/million input and US$0.50/million output tokens:

`(563 × 0.10 + 126 × 0.50) / 1,000,000 = US$0.00011930` before tax.

Using the conservative input allowance of US$0.25/million gives US$0.00020375. Both are below the US$0.01 reservation. These are usage estimates, not a billing invoice. The one-shot authorization remains consumed.

## Verification and closure

- Seventy-three focused offline tests passed before dispatch, including the fresh-authorization binding, durable races/retries, numerical repair, compatibility, authentication and privacy.
- Both historical marker hashes remained unchanged.
- A fresh guard instance rejected reuse with `EEXIST` and zero additional provider calls.
- The approved preview/request hashes remained unchanged.
- The temporary one-shot backend closed; neither 18085 nor 18086 is listening.
- No ongoing chat, accepted-evidence reader, real student use, commits, pushes or deployment was activated.
- The raw receipt is in the fixed temporary ledger as `edulience-profile-chat-live-2026-11-17-03.result.json`; the fresh approval and consumed marker use the same authorization prefix. Credentials are not included in this report.

This verifies one genuine model-generated answer through the authenticated local backend. It does not establish ongoing conversational reliability, browser UI behavior or production readiness. No further inference was attempted.
