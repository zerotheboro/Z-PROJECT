# Owner-only 21-day experiment walkthrough

Status: local implementation candidate. Not deployed or approved for participant enrollment.

The Home and Training pages ask the existing Render backend whether the signed-in
Firebase UID may see a private Experiment entry. Direct route and API access use
the same server-side UID check. The preview reuses the current three-topic
synthetic research catalog, group schedules, passages and candidate forms.
Question answers remain in a server-only catalog bundle; submitted answers
return a preview count and are not saved as Training or Profile evidence.
Group/day and incomplete answers are browser-tab session data scoped to the
authenticated UID. No participant, reward, entitlement, quota or credit write
is performed.

The new page is a walkthrough, not an enrolled participant session. It shows
Group A's existing curriculum-based suggestion and canonical method HOW, and
Group B's independent study path. The Method Lab itself is not scored in this
walkthrough because its existing client scoring receives answer keys. The
older synthetic app remains isolated and unchanged for full 21-day rehearsals.

## Deployment choice

1. Review the diff and approve a backend/frontend release. Do not deploy the
   existing private research server or its fixture credentials.
2. In Render's server-side Environment, set
   `EDULIENCE_EXPERIMENT_PREVIEW_OWNER_UID` to the approved Firebase Auth UID.
   Keep it out of frontend variables and Git. Without it all preview endpoints
   fail closed. The local ignored `.env` has already been configured.
3. Deploy the backend patch. Its existing `npm start` command builds the
   server-only catalog when the owner UID is configured. Check server startup,
   then verify an authenticated owner `/api/experiment-preview/access` returns
   200, while another user gets 404 and a guest gets 401.
4. Deploy the corresponding frontend build to the existing website. Sign in
   with the owner account and open Home → 21-Day Experiment Preview, or use
   the existing Training entry.
   Check Group A/B, candidate assessments, refresh and mobile layout in a real
   browser. Confirm ordinary users see no entry and cannot open the direct URL.
5. To disable, remove the Render owner UID and restart/redeploy the backend.
   The frontend entry then disappears and the direct route has no data.

## Before real student enrollment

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
