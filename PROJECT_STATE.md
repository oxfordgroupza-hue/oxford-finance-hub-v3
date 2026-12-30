# Oxford Finance Hub V3 — Project State

Last verified: 2026-12-30

## Production source and runtime

- Production Worker: `oxford-finance-hub-v3-production`
- Public application host: `https://finance.oxfordbusinessgroup.co.za`
- Production source branch: `release/v3-production-2026-11-25`
- Active application Worker: version 41, version ID `07272223-d105-45a2-8957-d8fb4cf361fd`, deployment `274407e5-e226-4848-b655-d41593ae1acf`, 100% traffic; deployed 2026-12-04 10:50 UTC.
- Deployed application source fingerprint: commit `4ca4d2078fab8eadefec52cb8b1e36d8e0eb2b4e`.
- Current production branch head: `3e4057cc29e76a98afc439099806a7dfa1cce389` (nine commits ahead of the deployed source fingerprint at the last comparison).
- Separate SEO endpoints Worker: version 6, version ID `63566561-d8cf-45ea-8c2c-b67aee580ce4`, deployment `fe4f8424-a3ed-4cd7-99cb-ef45c911af54`, 100% traffic; deployed 2026-12-30 10:06 UTC.
- Operating standard: version 2.2, SHA `3fc2dc295f0fec425b7050ff73267b56d9ba7a53`. The referenced `PROJECT_OPERATING_STANDARD.md` file is not present at the repository root on this branch (GitHub returned 404); confirm the canonical copy/location and restore a project copy.

## Confirmed production intake blockers and corrections

1. **Application page gate — VERIFIED IN SOURCE AND DEPLOYED**
   - The old page gate accepted only `CONTEXT=cloudflare-preview`, so production always rendered the paused state.
   - PR #37 changed the page loader, application submission/draft guards and health response to use the shared canonical Cloudflare runtime gate.
   - Production is accepted only on the canonical HTTPS Finance Hub hostname, with `OXFORD_APPLICATIONS_ENABLED=true` and the PII encryption secret configured.
   - PR #37 merge commit: `4ca4d2078fab8eadefec52cb8b1e36d8e0eb2b4e`.
   - Cloudflare Workers Build `641bf549-a2d3-43a5-aeeb-c1f6c4a36a4e` completed successfully.
   - Worker version 41 is currently deployed at 100% traffic; version ID `07272223-d105-45a2-8957-d8fb4cf361fd`, deployment ID `274407e5-e226-4848-b655-d41593ae1acf`.

2. **Customer registration gate — SOURCE CORRECTED; PRODUCTION DEPLOYMENT PENDING**
   - The one-time Super Administrator bootstrap flag was still enabled. Registration code therefore restricted all new registrations to the designated administrator mailbox.
   - A read-only aggregate query confirmed exactly one active Super Administrator assignment.
   - PR #38 sets `OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED=false` in production configuration while preserving the existing administrator account and all other feature switches.
   - PR #38 merge commit: `50eafbe8371493514b3ec050a3c5dca5c6b304a6`.
   - The active version 41 production binding `OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED=false` was independently verified on 2026-12-30.
   - Customer registration gate configuration is therefore verified in the active Worker; this does not establish end-to-end registration or email verification.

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
- Ordinary customer registration source/config correction: **MERGED; active production binding verified false**.
- Fresh public-browser verification of the application page after deployment: **PENDING** (the previously inspected browser tab still held the pre-deployment page content).
- Full synthetic production journey (registration, email verification, draft/resume, submission, private upload/download, notification delivery): **PENDING**. Do not create synthetic customer records or send test emails in production without a separately approved test plan.
- User-reported engineering acceptance tests remain recorded as **USER-REPORTED PASS**; do not ask the user to repeat them without a specific regression.

## Safety and change boundaries

- Keep Preview isolated and disabled for real customer data.
- Keep all customer documents private; never use public storage links.
- Preserve existing auth, permissions, database, document workflows and integrations.
- Never expose secrets or customer PII in state files.
- Do not change the production bootstrap flag back on after normal customer registration is enabled.

## Dual-site SEO and application runtime audit — 2026-12-30

- [VERIFIED] The production hostname is served by Cloudflare Worker oxford-finance-hub-v3-production, not Cloudflare Pages and not Netlify. The separate SEO Worker oxford-finance-hub-seo-endpoints remains distinct.
- [VERIFIED] Active application Worker version 41 is at 100% traffic. Its bindings show CONTEXT=cloudflare-production; OXFORD_APPLICATIONS_ENABLED=true; OXFORD_DOCUMENT_UPLOADS_ENABLED=true; OXFORD_EMAIL_DELIVERY_ENABLED=true; OXFORD_NOTIFICATION_DELIVERY_ENABLED=true; OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED=false; SUPABASE_BUCKET=oxford-customer-documents. Secret values were not read or recorded.
- [BLOCKED — RELEASE GATE MISMATCH] AGENTS.md says applications, uploads and email/WhatsApp delivery must remain disabled until specified tests and approvals are complete. The active production flags above are enabled while the full synthetic production journey remains pending. No production flags were changed in this audit; obtain explicit release approval and resolve the gate mismatch before enabling or relying on those workflows.
- [VERIFIED] The separate SEO Worker is version 6 at 100% traffic and includes the /llms.txt endpoint. From the connected Windows PC, /, /apply, /robots.txt, /sitemap.xml and /llms.txt returned HTTP 200. The live /apply HTML rendered the application wizard.
- [PENDING] No application was submitted; no documents were uploaded; no email, WhatsApp notification, or live transaction was triggered. HTTP 200 and a rendered wizard do not prove persistence, document storage or notification delivery.
- [VERIFIED DEFECT] OFH robots.txt disallows /partner/ while exact /partner redirects to the noindex login page. /support and /readiness return HTTP 200 but are absent from the nine-URL sitemap. Review the intended indexing policy before changing it.
- [VERIFIED SOURCE FIX] Draft PR #42 on branch fix/application-wizard-preview-notice-import-2026-12-30 adds the missing PreviewNotice import in ApplicationWizard.tsx. Commit `34fddc9ce86da4ace41da01ee9d68c8d2e3ae989` changes one source file. Local Cloudflare build, Wrangler type generation, TypeScript typecheck and all 246 tests across 42 files passed; ESLint reported 0 errors and 2 generated-file warnings. Repository-wide Prettier check failed on many pre-existing files. PR is not merged or deployed.
- [NO CHANGE] No production Worker deployment, DNS, route, binding, secret, database, storage policy, customer record or application flag was changed.
- [PENDING] Restore or locate the repository's project-specific PROJECT_OPERATING_STANDARD.md copy; the root path referenced by PROJECT_STATE returned 404 during this audit.

## Dual-client and partner-assisted intake work — 2026-12-30

- [VERIFIED] Created isolated feature branch `feature/partner-assisted-intake-desktop-client-2026-12-30` from PR #42 head `56247ee2219c67b27f8a894109e5a8b046b0be5a`. This branch includes the current one-line application wizard import fix and the project-state update from PR #42; PR #42 itself remains open and unmerged.
- [VERIFIED] Added `docs/DUAL_CLIENT_AND_ASSISTED_INTAKE_SPEC.md` at commit `e90ffce1832058d8c07ca34b180e33bf2c0af471`. It defines the customer self-service, partner-assisted onsite, partner-invitation and mobile-agent workflows; the shared cloud/Windows desktop requirement; R0 constraints; security controls; and acceptance tests.
- [VERIFIED SOURCE GAP] Current `PartnerReferralStarter` describes a minimal referral record and explicitly requires the applicant to use their own account and complete the protected application. It does not implement partner-assisted onsite completion with customer participation and consent.
- [VERIFIED SOURCE GAP] The inspected repository tree contains no Tauri, Electron, Wails or other desktop-client project. A Windows desktop EXE is not currently implemented in this source tree.
- [VERIFIED] The existing application uses Cloudflare Workers, Neon PostgreSQL via Hyperdrive/Drizzle, Cloudflare-native authentication and private Supabase Storage. These are to be preserved; no provider migration is part of this work.
- [BLOCKED — EXISTING RELEASE GATE MISMATCH] The 2026-12-30 production audit records application, document-upload, email and notification flags as enabled while the complete synthetic end-to-end acceptance journey remains pending and repository instructions still require release gates. Do not rely on or alter these live workflows until the mismatch is resolved through a controlled, separately approved release process.
- [NO CHANGE] This work created a feature branch and documentation only. No application source, production Worker, feature flag, DNS, database, storage policy, secret, customer record or partner record was changed. No deployment or live transaction was performed.
- [NEXT] Implement the assisted-on-site workflow in isolated Preview first, including explicit customer authorisation, customer review and personal consent, field-level actor attribution, partner/branch/agent scoping and server-side access-denial tests. Then prototype the Windows desktop shell against Preview using synthetic data only.
