# Profile Chat HTTP 400 — offline compatibility review

17 November 2026. No provider API calls, token-count calls, live retries, credentials, Firebase reads or interactive-chat activation were used in this review.

## Finding and uncertainty

**Confirmed incompatibility:** the original exact request contains `prompt_cache_retention: "in_memory"`. The current Responses reference states that only `24h` is supported for GPT-5.5 and later models when using this legacy field. The current caching guide uses `prompt_cache_options` for GPT-5.6 and later, including GPT-6 Luna.

**Historical cause remains partly uncertain:** the only saved error fields are `name:"Error"`, `status:400`, `code:"invalid_parameter"`. The initial runner discarded `error.message`, `error.param`, `error.type`, and request ID. The ledger contains the approval, consumed marker, receipt and separate Emulator-only login file; no richer provider-error artifact was found. The SDK was configured at its default warning level, which does not persist the debug response body. Missing fields cannot be reconstructed from the status/code. The incompatibility is documented, but its identity as the *first field rejected by that particular request* is not proven.

The provider's original error message, rejected parameter and request ID are therefore **NOT RECOVERED**. No new call was made to obtain them.

Official sources checked:

- [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna): Responses API, structured outputs, and `reasoning.effort:"none"` supported.
- [Responses create reference](https://developers.openai.com/api/reference/resources/responses/methods/create): parameter types and model restrictions, including legacy cache retention and standard service tier.
- [Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching): current model controls; explicit mode without breakpoints does not use prompt caching.

## Narrow correction

Only this inference-payload setting changes:

```diff
- "prompt_cache_retention": "in_memory"
+ "prompt_cache_options": { "mode": "explicit" }
```

The original request has string `input` and `instructions` and no explicit cache breakpoints. Explicit-only mode therefore avoids implicit prompt-cache writes; this does not claim provider-wide Zero Data Retention or override organizational retention policies. `store:false` remains unchanged. We did not switch to 24-hour caching or merely remove the invalid field and rely on implicit caching defaults.

| Parameter | Offline review |
| --- | --- |
| `model: "gpt-6-luna"` | Correct model ID and Responses endpoint. |
| `reasoning: {effort:"none"}` | Explicitly supported by Luna; unchanged. |
| `service_tier:"default"` | Standard pricing/performance; unchanged. |
| `text.format` | Responses-style strict JSON schema, not Chat Completions `response_format`. Root object, all properties required, no additional properties. Unchanged. |
| `max_output_tokens:800` | Integer under the model output maximum; unchanged. No minimum incompatibility found. |
| `input`, `instructions` | Supported string forms; exact synthetic context and question unchanged. |
| `tools:[]`, `tool_choice:"none"`, `parallel_tool_calls:false` | No tools or parallel tool calls; unchanged. |
| `store:false`, `stream:false`, `background:false` | Remain disabled; unchanged. |
| `truncation:"disabled"` | Required context is not silently discarded; unchanged. |
| Sampling | No `temperature`, `top_p`, or Chat Completions reasoning fields supplied. |

These checks do not prove that the provider will accept or successfully answer a future request.

## Middleware, SDK and diagnostics

Installed OpenAI Node SDK: **6.46.0**. The app constructs its server-owned context, the one-shot adapter adds the reviewed controls and checks the canonical request hash, and the SDK serializes the body with `JSON.stringify`. No third-party provider adapter or custom body transformer is configured in the runner. The development `no-dotenv` preload prevents dotenv loading; its test-only external-fetch block is inactive in that development child.

Offline transport interception exercised the **installed SDK** for both original and revised payloads. The captured URL was `/v1/responses`, method POST, and body bytes equaled `JSON.stringify(providerRequest)` exactly. The SDK added transport/authentication headers, not model-body fields. This is a serialization check, not a replay to OpenAI.

The previous live run did not retain an actual wire-packet/body capture. Its serialized body is reconstructed from the saved preview and the same installed SDK/adapter; no historical packet capture is being claimed.

SDK 6.46.0's type declarations do not list the newer `prompt_cache_options` field. The existing adapter is JavaScript; runtime serialization demonstrably preserves it. No dependency upgrade or unsafe type cast was introduced.

The original diagnostics also used `request_id`, whereas SDK API errors expose **`requestID`**. The new operator-only helper captures sanitized message, parameter, code, type, status and request ID (including a header fallback), without dumping headers, SDK internals or request bodies. It redacts the credential, known prompt strings, bearer tokens, API keys, JWTs and email addresses before truncation. Public student errors remain the existing generic failure. Missing provider details remain null, rather than being invented.

## Revised request for review — not authorized

Full context, instructions, schema and body: [PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json](./PROFILE_CHAT_ONE_SHOT_REVISED_PREVIEW.json).

- New proposed run: `edulience-profile-chat-live-2026-11-17-02`.
- Request SHA-256 (recursively sorted JSON): `e2d18787122c36548d7b700a68bd786d411cbe09c5d99387ef5d711e1dced394`.
- Exact compact serialized-body SHA-256: `776ec427f9c4ed26ff49a01f75f3bbfdda28db4ae71becaa8afdca56d86df05b`.
- Approval-manifest SHA-256: `806560d78bbb5eac8fed9e9ba5c17122860402799eb4ee37d39aa379e5b6e3ab`.
- Body size: 3,229 UTF-8 bytes.
- Synthetic question and 13/20 (65%) legacy-practice fact: unchanged.
- Token-count request: unchanged; not sent.
- Proposed reservation: US$0.01 before tax; 4,096 input-token ceiling, 800 output tokens, at most one inference, no retry/fallback. No new reservation or attempt was created.

The revised artifact has `approvalStatus:"pending"` and `liveEnabled:false`. The original executor remains bound to the original consumed run and cannot execute the revised run. A fresh owner approval and explicit binding of that new run are required before execution. This task does not authorize either.

The original preview and consumed attempt are preserved. Consumed marker SHA-256: `4d273dcdfdd03a558c1cecdfe36e7723d6b453835d9f39ec958c85c05d5ba400`. No marker was removed, reset, refunded or reused. Profile Chat gates, owner authentication, legacy-only projection, Training quotas and production settings are unchanged.

## Verification

**55 tests passed** across:

- `backend/profileChatCompatibility.test.js` — 9 new offline cases, including original/revised SDK byte equality, schema/settings checks, actual SDK error parsing from a mocked 400, redaction, generic student failures and new-preview authorization separation.
- `backend/profileChatOneShot.test.js` — 10 tests, including expiry, hash/budget checks, errors, restarts and a two-process race.
- `backend/profileChat.test.js` — 20 existing authorization, privacy, rate-limit and response-grounding tests.
- `src/services/profileChat.test.ts` — 12 routing/current-owner/client tests.
- `src/components/ProfileChatConnection.test.tsx` — 4 UI connection tests with mocked inference.

All SDK transport in these tests was intercepted; token-count functions in guard tests were local mocks. No real provider calls occurred. Browser and successful live inference were not tested in this task.

Frontend and backend TypeScript checks completed with zero errors. Changed-file whitespace and runner/diagnostic syntax checks passed.

Another separately authorized synthetic paid test is necessary to establish provider acceptance and response quality. It must use the newly reviewed request and a fresh durable authorization; the consumed attempt is permanently unavailable.
