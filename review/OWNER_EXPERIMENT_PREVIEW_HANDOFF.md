# Local development 21-day experiment walkthrough

Status: local implementation candidate. Not deployed or approved for participant enrollment.

The Home and Training pages ask the local Vite development server whether the
synthetic preview is available. The preview reuses the current three-topic
synthetic research catalog, group schedules, passages and candidate forms.
Question answers remain in a server-only catalog bundle; submitted answers
return a preview count and are not saved as Training or Profile evidence.
Group/day and incomplete answers are browser-tab session data scoped to the
local preview. No participant, reward, entitlement, quota or credit write
is performed.

The new page is a walkthrough, not an enrolled participant session. It shows
Group A's existing curriculum-based suggestion and canonical method HOW, and
Group B's independent study path. The Method Lab itself is not scored in this
walkthrough because its existing client scoring receives answer keys. The
older synthetic app remains isolated and unchanged for full 21-day rehearsals.

## Local preview

1. Run the normal Vite development frontend (`npm run dev`) on localhost:5173.
2. On Home, open **21-Day Experiment Preview**, or use the existing Training entry.
3. The preview API runs in the same Vite process, only accepts loopback requests,
   and never writes student, Training, credit or reward data.
4. The production frontend build omits the entry and route. The normal backend
   does not mount any experiment-preview endpoints.

## Before real student enrollment

- **Draft participant wording for owner review:** “This voluntary study lasts
  21 days. You would complete an initial check, scheduled study activities,
  an immediate check and a delayed check. You can stop participating. The
  proposed full-completion reward is 25,000₫ and three months of Premium,
  after the delayed check. Results do not determine the reward.” This is
  preview copy, not a consent form or a promise of an active study.
- **Eligibility preparation:** the intended accounts are verified
  `@royal.edu.vn` addresses and `the.edulience@gmail.com`. Before enrollment,
  the backend must verify the Firebase ID token for the configured project,
  reject anonymous or unverified-email claims, then check the normalized
  token email against that exact domain or owner address on every protected
  enrollment and participant route. The current frontend display and the
  existing `req.auth.email` alone are insufficient because the middleware
  does not propagate `email_verified`. The DEV preview does not enforce this.
- **Still to decide:** what account identifiers, answers, activity times and
  study choices may be collected; who may inspect them; retention and deletion
  periods; withdrawal handling; school approval; parent/guardian consent and
  student assent where required; make-up windows and partial compensation.
  The rehearsal records missed windows and permits one documented Day-14
  extension, but this is not an approved real-participant rule.
- Independently review candidate assessment wording, prior exposure,
  comparability and outcome validity. The current questions remain drafts.
- Replace client-keyed Method Lab scoring with a reviewed key-free assessment
  boundary; this walkthrough deliberately does not expose those keys.
- Design account-linked enrollment, consent/assent, withdrawal, staff access,
  participant restrictions and durable activity recovery. The old local
  synthetic server's shared fixture password and file state are not suitable.
- Approve research data retention, real reward fulfillment and Premium grants.
- Verify real-browser owner/other-account isolation, desktop/mobile layout and
  the full participant lifecycle. Automated tests do not provide this proof.

Academic audit: `review/PRIVATE_EXPERIMENT_FINAL_ACADEMIC_AUDIT.json` and `.html`.
