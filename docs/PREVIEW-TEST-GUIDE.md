# Oxford Finance Hub V3 — Cloudflare Preview Test Guide

**Current Preview:** https://oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/
**Repository:** `oxfordgroupza-hue/oxford-finance-hub-v3`
**Working branch:** `feature/partner-assisted-intake-desktop-client-2026-12-30`
**Deployment platform:** Cloudflare Workers Builds (Preview only)
**Database:** isolated Neon Preview branch `br-autumn-rain-bgtzmfh8`
**Production:** unchanged; no production deployment or migration is authorised by this guide.

## Current verified baseline — 31 December 2026

- Latest Preview build: `a16b4a37-460f-46be-af0a-8d165fa6c627` — successful.
- Commit: `eb2b433055ec996708e4face9abaa280c4105d62`.
- Worker version: `a8d8f101-907c-451f-adf4-196d3896b154`.
- Vite Cloudflare build and TypeScript checks passed.
- Automated tests: 253 passed, 0 failed.
- ESLint completed with 0 errors; generated-type warnings may remain.
- Public homepage, `/apply`, `/partners` and `/login` returned HTTP 200.
- `/office/intakes` and `/admin` redirected unauthenticated visitors to `/login`.
- Unauthenticated `/api/oxford-api` returned HTTP 401.
- All tested Preview responses included `X-Robots-Tag: noindex, nofollow`.
- The application wizard renders on `/apply`; document upload inputs are absent.
- The Preview banner identifies the environment as testing-only on the public homepage and application page.
- Preview auth email delivery is enabled solely for the allowlisted Oxford test mailbox `oxfordbusinessgroup@outlook.com`. The Brevo key remains a secret binding and was not read.
- No auth/recovery email has been sent as part of this configuration change. Email sending is not proof of successful delivery until checked in the approved inbox.

## Current Preview safety controls

| Capability | Preview setting |
|---|---|
| Application wizard | Enabled for synthetic testing |
| Authentication email (verification/recovery) | Enabled; exact recipient allowlist enforced |
| General notification delivery | Disabled |
| Supporting document uploads | Disabled |
| Initial Super Administrator bootstrap | Disabled; an existing verified Super Administrator assignment is present |
| Production deployment/configuration | Not changed |

The Preview database currently contains one active, verified Office Super Administrator account. There are no partner registrations, application intakes, finance applications or notifications. Do not create a second Super Administrator or bypass the normal authentication flow.

## Controlled test sequence

1. **Recover and access the existing Preview Office account.** Use `/login` → account recovery for the approved Oxford test mailbox. Confirm the recovery message arrives in that mailbox, complete the one-time recovery link and sign in. Do not share the recovery link or password in chat.
2. **Verify Office access.** Confirm the Office workspace loads and the signed-in user has the expected Super Administrator permissions. Verify sign-out and that protected routes redirect again.
3. **Create a synthetic partner organisation.** Use the Office/Admin partner-management workflow. Use a clearly fictional business identity and a separately controlled test mailbox. Do not create a partner by direct SQL or by impersonating an applicant.
4. **Activate a partner user.** Complete the supported invitation/verification process. Check invitation expiry, token rotation, one-time claim, wrong-email rejection, revocation and audit trail.
5. **Partner-assisted application intake.** Sign in as the synthetic partner and start an application for a fictional customer. Keep partner identity, staff creator, applicant identity and eventual customer ownership distinct. Capture the customer's consent and authorisation through the supported flow.
6. **Office processing.** Confirm the intake appears in the Office queue with correct source/partner attribution. Test assignment, status transitions, notes, audit history and role boundaries.
7. **Applicant completion and claim.** Verify the applicant claims only their own invitation and completes their own application. Confirm that a partner cannot see applicant-private identity, bank or supporting documents.
8. **Negative tests.** Attempt unauthenticated, wrong-role, cross-partner and cross-customer access. All must be denied server-side, not merely hidden in the UI.

## Test data and prohibited actions

- Synthetic identities and fictional businesses only.
- No real customer identity, bank, income, address or financial documents.
- Do not enable document uploads until a separate Preview-only approval and upload-security test plan are in place.
- Do not enable general notification delivery, WhatsApp, lender integrations, settlements or payouts as part of account recovery.
- Do not insert users, roles, credentials, sessions, partner registrations or applications directly into the database to make a test pass.
- Never expose passwords, recovery tokens, invitation tokens, API keys or secret values in logs, screenshots or chat.
- No Production Worker, Production database, DNS, customer data or live application changes.

## Outstanding acceptance gates

- Controlled recovery email receipt and successful Office login.
- Authenticated Super Administrator route and server-action verification.
- A separately controlled second test mailbox for the synthetic partner account.
- Partner organisation creation, partner user activation and isolation.
- Partner-assisted intake, customer authorisation/claim and Office processing end-to-end.
- Full role/ownership matrix, including direct server-function calls.
- Document upload/download security, private-storage isolation, expiry, retries and cleanup (currently disabled).
- Controlled general notification delivery and provider retry/reconciliation (currently disabled).
- Neon backup/restore evidence, accessibility/responsive review, security review and qualified legal review.

**Release status: NOT RELEASE READY.** A successful Preview build and public-route smoke test do not constitute business-workflow acceptance. Keep Production unchanged until a separate release review and explicit approval.
