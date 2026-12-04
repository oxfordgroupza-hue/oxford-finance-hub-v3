# Oxford Finance Hub V3 — Project State

Last verified: 2026-12-04

## Production source and runtime

- Production Worker: `oxford-finance-hub-v3-production`
- Public application host: `https://finance.oxfordbusinessgroup.co.za`
- Production source branch: `release/v3-production-2026-11-25`
- Production source head after the customer-registration configuration change: `50eafbe8371493514b3ec050a3c5dca5c6b304a6`
- Operating standard: `PROJECT_OPERATING_STANDARD.md`, version 2.2, SHA `3fc2dc295f0fec425b7050ff73267b56d9ba7a53`

## Confirmed production intake blockers and corrections

1. **Application page gate — VERIFIED IN SOURCE AND DEPLOYED**
   - The old page gate accepted only `CONTEXT=cloudflare-preview`, so production always rendered the paused state.
   - PR #37 changed the page loader, application submission/draft guards and health response to use the shared canonical Cloudflare runtime gate.
   - Production is accepted only on the canonical HTTPS Finance Hub hostname, with `OXFORD_APPLICATIONS_ENABLED=true` and the PII encryption secret configured.
   - PR #37 merge commit: `4ca4d2078fab8eadefec52cb8b1e36d8e0eb2b4e`.
   - Cloudflare Workers Build `641bf549-a2d3-43a5-aeeb-c1f6c4a36a4e` completed successfully.
   - Worker version 37 is deployed at 100% traffic; version ID `be59a5d9-082b-4f66-ad95-71c68ce11176`.

2. **Customer registration gate — SOURCE CORRECTED; PRODUCTION DEPLOYMENT PENDING**
   - The one-time Super Administrator bootstrap flag was still enabled. Registration code therefore restricted all new registrations to the designated administrator mailbox.
   - A read-only aggregate query confirmed exactly one active Super Administrator assignment.
   - PR #38 sets `OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED=false` in production configuration while preserving the existing administrator account and all other feature switches.
   - PR #38 merge commit: `50eafbe8371493514b3ec050a3c5dca5c6b304a6`.
   - A production build was queued: `9581cd7f-c2b6-4afd-8819-5cf09f31d7e7`.
   - Do not mark customer registration fully live until the build succeeds and the live Worker binding is independently confirmed false.

## Read-only readiness checks

- Production Worker bindings were confirmed to include:
  - `CONTEXT=cloudflare-production`
  - `OXFORD_APPLICATIONS_ENABLED=true`
  - `OXFORD_DOCUMENT_UPLOADS_ENABLED=true`
  - `OXFORD_EMAIL_DELIVERY_ENABLED=true`
  - `OXFORD_NOTIFICATION_DELIVERY_ENABLED=true`
  - PII encryption, Supabase secret, Brevo secret and Hyperdrive bindings present.
- The production Supabase bucket `oxford-customer-documents` was verified read-only as private, 10 MiB bucket limit, PDF/JPEG/PNG only. Application upload validation enforces a 4 MiB per-file limit.
- Neon production database aggregate checks: 8 active industries, 30 active asset categories, 75 active asset types and 4 active finance products.
- Neon aggregate check confirmed one active Super Administrator assignment.
- No customer PII, documents, credentials or secret values were read.
- No customer records, database schema, DNS, Worker routes, Access policies or secret values were changed.

## Verification status

- Application gate source and production deployment: **VERIFIED**.
- Production build/typecheck/tests/lint for PR #37: **BUILD SUCCESS**.
- Private storage bucket metadata and catalogue readiness: **VERIFIED**.
- Ordinary customer registration source/config correction: **MERGED; DEPLOYMENT PENDING**.
- Fresh public-browser verification of the application page after deployment: **PENDING** (the previously inspected browser tab still held the pre-deployment page content).
- Full synthetic production journey (registration, email verification, draft/resume, submission, private upload/download, notification delivery): **PENDING**. Do not create synthetic customer records or send test emails in production without a separately approved test plan.
- User-reported engineering acceptance tests remain recorded as **USER-REPORTED PASS**; do not ask the user to repeat them without a specific regression.

## Safety and change boundaries

- Keep Preview isolated and disabled for real customer data.
- Keep all customer documents private; never use public storage links.
- Preserve existing auth, permissions, database, document workflows and integrations.
- Never expose secrets or customer PII in state files.
- Do not change the production bootstrap flag back on after normal customer registration is enabled.
