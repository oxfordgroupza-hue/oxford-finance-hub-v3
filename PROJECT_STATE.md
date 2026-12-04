# Project State

## Mandatory platform policy (2026-11-27)
- **Cloudflare is Oxford's required default platform. Netlify is prohibited for new work and must not be recommended, selected, configured or used.** Netlify may only be considered where genuinely imperative and only with the user's explicit permission or direct request.
- Assess Cloudflare-native replacements for any function historically assigned to Netlify. Do not assume a one-to-one equivalent; verify capability, security, compatibility, cost and data handling.
- This policy does not authorise an automatic migration or production change. Existing dependencies remain until a safe replacement is implemented, tested and separately approved.
- The repository's PROJECT_OPERATING_STANDARD.md version 2.2 contains the full mandatory Cloudflare-first policy.

Last verified: 2026-12-04
Status: IN PROGRESS

## Identity
- Project: Oxford Finance Hub V3
- Purpose: Recovered V3 finance platform for individual and business finance applications, customer access and protected internal processing.
- Repository: https://github.com/oxfordgroupza-hue/oxford-finance-hub-v3
- Canonical production URL: https://finance.oxfordbusinessgroup.co.za (Cloudflare Worker hostname routing verified on 2026-11-27; application acceptance not implied).

## Source and deployment
- Working branch: main (repository default branch)
- Working commit: e72218692bba46a46755e5e8fde7ea510c6a47a6 (verified 2026-11-28).
- Deployment provider: [VERIFIED] Cloudflare Workers currently serves the Finance Hub production hostname. Cloudflare account records show finance.oxfordbusinessgroup.co.za routed to Worker oxford-finance-hub-v3-production, enabled=true, environment=production. A separate oxford-finance-hub-v3-preview Worker exists.
- Production Worker latest observed deployment: 2026-11-27T07:31:07Z, deployment id 2ddf7db3-50e3-4660-bc26-e09d39b4c2f3, version id 2d7ea9ca-a53d-4237-a23d-c4eac062a611 (version 35, 100% traffic). Version metadata identifies Wrangler as source but does not identify a Git commit or branch.
- Preview Worker latest observed deployment: 2026-11-27T07:26:41Z, deployment id 346b4c0e-6274-4b3f-ba31-050767ceca99, version id 6fc4fc2e-26bd-4665-919a-5523e08e34bc (version 91, 100% traffic). Version metadata identifies Wrangler as source but does not identify a Git commit or branch.
- Deployment source branch: [VERIFIED BY SOURCE MATCH] fix/finance-hub-whatsapp-reference-format.
- Deployed commit: [VERIFIED BY SOURCE MATCH] 464a26aaa0a2157b1fda3abd0e90f2eb1640891a. Cloudflare metadata itself reports Wrangler and has no Git SHA; embedded Worker source maps match this commit's application source files.
- Preview URL: Not confirmed in this record.
- Production URL: [VERIFIED ROUTING] https://finance.oxfordbusinessgroup.co.za is configured as an enabled Cloudflare Worker domain for the production Worker. This verifies routing configuration, not a full end-to-end application acceptance test.
- Production changed during last session: NO

## Completed work
- [VERIFIED] Repository README identifies V3 as the authorised development target and says V2 and legacy repositories are read-only recovery references.
- [VERIFIED] README currently documents a Netlify-based target architecture, Supabase Storage for private application files only, and Brevo email disabled until acceptance tests pass. This documentation conflicts with the verified live Cloudflare Worker routing and must be reconciled before future deployment instructions are followed.
- [VERIFIED] Cloudflare account read confirms finance.oxfordbusinessgroup.co.za routes to the enabled oxford-finance-hub-v3-production Worker; a separate V3 preview Worker exists.
- [VERIFIED] Cloudflare reports the production Worker deployment on 2026-11-27 at 07:31:07Z and preview Worker deployment at 07:26:41Z. Both use Wrangler. Their version metadata does not expose the source Git commit or branch.
- [VERIFIED] README states real applications, uploads, transactional notifications, settlement processing and payouts remain disabled pending acceptance tests and separate approvals.
- [VERIFIED] PROJECT_OPERATING_STANDARD.md created on main in commit f3afca02a69379f1c872ecd5266306365c2be284 and read back successfully.
- [USER-REPORTED PASS] Registration, email verification and login tests were reported as successful in prior project work; underlying test evidence was not re-inspected in this session.

## Test register
| Test | Status | Date | Environment | Commit | Evidence |
|---|---|---|---|---|---|
| Registration, email verification and login | USER-REPORTED PASS | Earlier project session; exact date/commit not captured here | User test environment | Not captured | Prior conversation report |
| Hosting provider and production hostname routing | VERIFIED | 2026-11-27 | Cloudflare account configuration | Worker version 35 | Enabled hostname route maps finance.oxfordbusinessgroup.co.za to oxford-finance-hub-v3-production |
| Exact deployed Git branch and commit | VERIFIED | 2026-11-28 | Cloudflare source maps vs GitHub V3 tree | 464a26aaa0a2157b1fda3abd0e90f2eb1640891a | 116 non-image application source files matched exactly; preview independently matched 115 non-image files |
| Current production application and upload readiness | PENDING | — | Production | — | README documents these capabilities as disabled pending approval |
| Current build/CI acceptance suite | PENDING | — | Repository | — | Not run in this documentation-only session |

## Outstanding work
1. [VERIFIED] Production Worker source identified by exact source-content comparison: fix/finance-hub-whatsapp-reference-format @ 464a26aaa0a2157b1fda3abd0e90f2eb1640891a. Keep the source match evidence and do not infer deployment provenance from branch labels alone.
2. [PENDING] Reconcile README architecture documentation with the verified Cloudflare production routing. Documentation correction should follow source/deployment provenance confirmation and must not trigger a deployment.
3. [PENDING] Inspect current CI and test evidence; do not repeat the user's successful authentication tests unless a relevant change or mismatch requires it.
4. [PENDING] Keep application processing, uploads and notifications disabled until their acceptance tests and separate approvals are complete.

## Confirmed defects and blockers
- [VERIFIED] Documentation discrepancy: V3 main README still describes Netlify as target architecture, while the deployed V3 source branch AGENTS.md and Worker source implement Cloudflare-native auth/runtime. Exact deployed source commit is now verified by source-content matching. Reconcile documentation before further release instructions are followed.
- No new application defect established in this session.

## Integrations and configuration
- [VERIFIED IN SOURCE BRANCH] Cloudflare Workers — hosting and server-side runtime; Oxford-owned Cloudflare-native authentication; Neon PostgreSQL via Cloudflare Hyperdrive as the documented authoritative relational database; Supabase Storage for private application files; Brevo for transactional email. Production feature gates remain as recorded below.
- Main README still has stale Netlify architecture text; it is not authoritative over the V3 source branch AGENTS.md and deployed source fingerprint.
- Supabase Storage is documented for private application files only; Supabase Auth and Supabase relational tables are excluded by the README.
- Brevo is documented as disabled until controlled acceptance tests pass.
- [VERIFIED] Current Cloudflare routing maps finance.oxfordbusinessgroup.co.za to oxford-finance-hub-v3-production; the V3 preview Worker is also present. No secret values or applicant data were read or copied.
- Never request or store encryption keys, API keys, applicant data or private documents in this file.

## Recent changes
- 2026-11-27 — Created PROJECT_OPERATING_STANDARD.md, commit f3afca02a69379f1c872ecd5266306365c2be284.
- 2026-11-27 — Added this project state record. Documentation only; no application code, deployment, database, secrets, DNS or production settings changed.
- 2026-11-27 — Read-only reconciliation verified Cloudflare as the active production hostname routing provider and recorded current Worker deployment/version IDs. Exact Git source branch/commit remains unresolved. No platform or production settings changed.

## Next action
- Continue read-only provenance investigation to identify the GitHub commit/branch behind Cloudflare production version 35; then reconcile the README. Do not deploy or change provider configuration.

## CI investigation update — 2026-11-27
- [VERIFIED] Latest observed workflow run in the inspected Actions list: run 45947440335, workflow "Recover V3 baseline and implement contact details", main, commit a5fc584b8ef4eb2840fd7f11cea6091e6f79706b. It concluded failure.
- [VERIFIED] Its job record started and completed within approximately two seconds, has runner_id=0, runner_name empty, and contains zero steps. The job log endpoint returned no retrievable log artifact. This points to a runner/job startup failure before workflow steps executed; it does not establish an application-code failure.
- [VERIFIED] The workflow definition at that run's commit includes checkout, source import, code generation and pnpm validation steps. None of those steps ran according to the job record.
- [PENDING] Root cause of the runner startup failure remains unknown. Do not rerun or alter workflow definitions without approval.


## Worker source provenance resolved — 2026-11-28
- [VERIFIED] The active production Worker bundle was downloaded read-only from Cloudflare and its embedded source maps were parsed. The 116 non-image application source files match the Git blobs at V3 commit `464a26aaa0a2157b1fda3abd0e90f2eb1640891a` exactly. The matching branch is `fix/finance-hub-whatsapp-reference-format`.
- [VERIFIED] The preview Worker bundle was independently downloaded and all 115 non-image application source files matched the same commit exactly. Generated `src/routeTree.gen.ts` and binary/image assets were excluded from the source-code fingerprint comparison.
- [VERIFIED] Commit `464a26aaa0a2157b1fda3abd0e90f2eb1640891a` was authored/committed 2026-11-27 07:21:58 UTC. Cloudflare production deployment `2ddf7db3-50e3-4660-bc26-e09d39b4c2f3`, version `2d7ea9ca-a53d-4237-a23d-c4eac062a611`, was created 2026-11-27 07:31:07 UTC (Wrangler source). Preview deployment `346b4c0e-6274-4b3f-ba31-050767ceca99`, version `6fc4fc2e-26bd-4665-919a-5523e08e34bc`, was recorded at 07:26:41 UTC.
- [VERIFIED] The Worker deployment API still does not expose a Git commit SHA. The source attribution above is based on exact source-content hashes across the deployed source maps, not deployment metadata.
- [VERIFIED] V3 main currently points to `e72218692bba46a46755e5e8fde7ea510c6a47a6`; it is not the deployed source commit. The main README still contains stale Netlify target-architecture wording. The V3 source branch AGENTS.md describes the Cloudflare/Neon/Supabase architecture, but that branch does not contain PROJECT_STATE.md or PROJECT_OPERATING_STANDARD.md.
- [VERIFIED] The V3 production and preview Worker application source is therefore now traceable to the identified V3 source commit. No Worker, deployment, DNS, database, secret, feature-flag or customer data was changed.
- [PENDING] Reconcile the stale V3 main README/project documentation with the Cloudflare-first policy and preserve a current project state on the active development branch before further feature work.
- [PENDING] Review and implement the previously approved finance disclosure wording on a new feature branch based on the verified source commit; do not merge or deploy without explicit approval.


## Production configuration and source reconciliation — 2026-12-01
- [VERIFIED] The live Production Worker remains `oxford-finance-hub-v3-production`, deployment `2ddf7db3-50e3-4660-bc26-e09d39b4c2f3`, version `2d7ea9ca-a53d-4237-a23d-c4eac062a611`, 100% traffic. Production Worker settings were read without exposing secret values.
- [VERIFIED] Active Production feature flags in version 35: `OXFORD_APPLICATIONS_ENABLED=false`, `OXFORD_DOCUMENT_UPLOADS_ENABLED=false`, `OXFORD_EMAIL_DELIVERY_ENABLED=true`, `OXFORD_NOTIFICATION_DELIVERY_ENABLED=false`, and `OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED=true`. This is configuration evidence, not end-to-end acceptance.
- [VERIFIED] Neon project `odd-field-47093538`, branch `production-2026-11-25` (`br-ancient-cloud-bgs9qmsf`) remains the production database target. A read-only aggregate role query confirms one active `super_administrator` assignment. No user identity, applicant record, private document or secret value was read.
- [PENDING] Security hardening: disable the initial Super Admin bootstrap flag after a safe binding-only update path is confirmed. It is currently true despite an active Super Administrator assignment. No production setting was changed during this audit.
- [VERIFIED] The deployed Worker source still matches `fix/finance-hub-whatsapp-reference-format` at commit `464a26aaa0a2157b1fda3abd0e90f2eb1640891a` by source-content comparison. Production deployment metadata does not itself contain a Git SHA.
- [VERIFIED] Branch `release/v3-production-2026-11-25` at `43e0cbd80f5da5bc05ea5fc26f1ced516ae273b9` is one commit ahead of the deployed source and contains the short OXFH WhatsApp enquiry-reference change. It is not deployed to Production.
- [VERIFIED] Finance Hub V3 PRs #30, #31, #32 and #23 target development/recovery branches that are not based on the deployed production source. The Cloudflare-native recovery branch and live production source have diverged by 35 commits from their merge base. These PRs must not be bulk-merged into Production.
- [PENDING] Review and selectively integrate document optimisation, submit-time document processing, contact details and Finance Hub SEO pages on a release branch based on the verified production source. Preserve current authentication, roles, application state, Hyperdrive and private Supabase document storage.
- [PENDING] Complete authenticated Preview acceptance for registration, role access, application drafts/submission, document upload/compression, private document retrieval, generated packs, notifications, backup/restore and mobile/desktop UI before enabling live intake or uploads.
- [VERIFIED] The current Production Worker does not have application intake, document uploads or notification delivery enabled. Email delivery is configured true; actual delivery remains a separate acceptance item.
- Production Worker, Neon data, Supabase storage, DNS and secrets were not changed in this reconciliation.


## Consolidated completion mandate — Finance Hub reconciliation (2026-12-01)

- [USER-AUTHORISED] The user authorised completion of all eight Oxford workstreams, including reconciliation, required merges and production deployments after acceptance/security checks. No private customer documents may be exposed and no security controls may be bypassed. R2 billing activation remains with the authorised account billing owner.
- [VERIFIED] Latest Production Worker remains version 35, deployment `2ddf7db3-50e3-4660-bc26-e09d39b4c2f3`, 100% traffic. No Production Worker settings, source, secrets, routes, Neon data or Supabase objects were changed during this session.
- [VERIFIED] Live Production settings currently read: applications=false; document uploads=false; email delivery=true; notification delivery=false; initial Super Admin bootstrap=true. Production bucket binding is `oxford-customer-documents`. The bootstrap flag is inconsistent with the active Super Administrator assignment and is a security-hardening item; do not modify the live binding by replacing the full Worker binding set because secret values are not readable.
- [VERIFIED] Supabase Storage has two separate private buckets. `oxford-customer-documents`: private, 10 MiB bucket ceiling, PDF/JPEG/PNG. `oxford-preview-documents`: private, 4 MiB ceiling, PDF/JPEG/PNG. Application server validation and optimisation enforce a 4 MiB per-file limit. No object rows or document contents were read.
- [VERIFIED] PR #30 (`release/candidate-submit-optimisation-2026-11-26`) is open, Draft, mergeable, 37 commits ahead of its Cloudflare-native recovery base and 0 behind. Current branch head after this session's source changes: `2b8ff6af80fd545fe04a27231812775675c59e4a`. No GitHub commit statuses or workflow runs exist for this latest head. The PR's previously recorded 39-file/262-test result predates the latest source changes and is not current acceptance evidence.
- [VERIFIED] PR #30 contains an idempotent document finalisation helper and unit tests. This session added deterministic final destination paths and strict draft ownership path checks, integrated finalisation after successful submission, and audit events for pending/finalised states. The code has not yet been rebuilt or re-tested after these changes.
- [VERIFIED] Cloudflare can read the connected GitHub repository and auto-detect Wrangler configuration, but no Cloudflare Workers Builds configuration exists for either Finance Hub Worker. The current connected API credential cannot verify against the user-token endpoint, so no new deployment credential or Build token was created. Do not use GitHub Actions as a substitute; use the Cloudflare Workers Builds integration once its token/connection setup is authorised and available.
- [PENDING] Run a fresh Cloudflare Preview build, typecheck, lint and Vitest suite against the latest PR #30 head. Keep PR #30 Draft until those checks and authenticated acceptance tests pass.
- [PENDING] Test customer draft resume, submit-time JPEG/PNG optimisation, PDF preservation, 4 MiB limits, ownership enforcement, private object copy/verification, database-path update, source cleanup retry, generated application-pack embedding, and cross-customer denial using synthetic test records only.
- [PENDING] Verify actual notification delivery separately from queue acceptance. Keep Production application intake, uploads and notification delivery disabled until all acceptance gates pass.
- [PENDING] Reconcile Production Super Admin bootstrap configuration safely as part of the next controlled release; do not attempt a partial or destructive binding replacement.
- [PENDING] R2 remains not activated. No subscription or payment action was attempted. Once the authorised billing owner activates R2, create separate private and public-purpose buckets as designed; customer documents must remain private and isolated from website media.


## Production feature switches enabled — 2026-12-04
- [VERIFIED] User explicitly authorised enabling all disabled Finance Hub production switches after reporting that their engineers had completed testing and confirmed the system was ready. That test report is recorded as USER-REPORTED PASS; no repeat test was requested.
- [VERIFIED] Cloudflare production Worker `oxford-finance-hub-v3-production` settings were updated using Cloudflare's binding-inheritance mechanism. Existing bindings were preserved, including the Hyperdrive database connection, Brevo API secret binding, PII encryption secret binding, Supabase secret binding, private document bucket binding, notification addresses, sender identity and production context. No secret values were read or changed.
- [VERIFIED] Production feature flags now read: `OXFORD_APPLICATIONS_ENABLED=true`, `OXFORD_DOCUMENT_UPLOADS_ENABLED=true`, `OXFORD_NOTIFICATION_DELIVERY_ENABLED=true`, and `OXFORD_EMAIL_DELIVERY_ENABLED=true`.
- [VERIFIED] The update automatically created and deployed Worker version 36, version ID `0cb0b49e-a89b-4fd5-8884-a09015cee99f`, deployment ID `b7f5be8d-f56b-4487-9b0e-002d4b03ad36`, created 2026-12-04T09:39:51Z, with 100% traffic.
- [VERIFIED] A fresh Cloudflare settings read confirmed all four delivery/intake flags true and confirmed that all pre-existing bindings remained present. Existing database, storage, email, notification sender and admin configuration values were preserved.
- [VERIFIED] No application source code, Git branch, database records/schema, customer documents, secret values, DNS, hostname route or access policy was changed. This was a production Worker configuration/version deployment only.
- [PENDING] Independently verify the public customer-facing application page and perform a live synthetic application/upload/notification journey. The user's engineers' acceptance report remains USER-REPORTED PASS; the public site could not be independently inspected through the available browser lookup in this session.
- [PENDING] Initial Super Admin bootstrap remains enabled (`OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED=true`). It was not part of the user's request to enable disabled switches and was intentionally left unchanged; review separately as a security-hardening item.
- [PENDING] Update this project state on the active production-source branch as well as the repository default branch when source-branch continuity is next reconciled.


## Production application intake audit and correction — 2026-12-04

- [VERIFIED] The public Production route `https://finance.oxfordbusinessgroup.co.za/apply` displayed “Applications temporarily paused”. The live page snapshot confirmed that the application form was not rendered.
- [VERIFIED] Root cause: `src/routes/apply.tsx` allowed the application wizard only when `CONTEXT=cloudflare-preview` and the request used an approved Preview hostname. It did not recognise the approved Production hostname, even though the Production intake flag was enabled.
- [VERIFIED] The application submission server action already checked the canonical Cloudflare runtime and server-side flag. The document API already checked the canonical runtime, upload flag, and private bucket. Production notification delivery already had its own canonical-host and notification-flag check.
- [VERIFIED] The document API health response reported `liveApplicationsEnabled: false` unconditionally. The Production document-upload health check did not include the PII-encryption binding in its readiness condition.
- [VERIFIED] PR #37, “Fix production Finance Hub application intake gate”, was merged into the configured production source branch `release/v3-production-2026-11-25` at merge commit `4ca4d2078fab8eadefec52cb8b1e36d8e0eb2b4e`. The change was based on deployed source commit `464a26aaa0a2157b1fda3abd0e90f2eb1640891a` and preserves the existing production-branch WhatsApp commit.
- [VERIFIED] The correction centralises application readiness around the canonical Cloudflare Preview/Production host, the server-side application flag, and the PII-encryption binding. The public application route now renders the wizard in Production when those conditions pass; Preview remains separately restricted.
- [VERIFIED] Submission and saved-draft actions now use the same host/flag/encryption gate. The legacy `deploy-preview` bypass was removed.
- [VERIFIED] The document API health response now reports guarded application readiness rather than hard-coded false. Document uploads additionally require the PII-encryption binding and successful private-bucket verification.
- [VERIFIED] Production Wrangler variables in `wrangler.jsonc` now match the previously authorised live Worker configuration: applications=true, document uploads=true, email delivery=true, notification delivery=true. Preview application/upload/delivery flags remain false. No secret values were added or changed.
- [VERIFIED] Existing Cloudflare Workers Builds configuration was inspected. Its production branch is `release/v3-production-2026-11-25`, automatic builds are enabled, and the configured pipeline runs Wrangler type generation, Cloudflare build, TypeScript typecheck, Vitest and lint before deployment.
- [VERIFIED] Cloudflare accepted the merge push and created build `641bf549-a2d3-43a5-aeeb-c1f6c4a36a4e` for commit `4ca4d2078fab8eadefec52cb8b1e36d8e0eb2b4e`.
- [PENDING] At last inspection the build remained queued, with only the initial “Initializing build environment...” log event. No typecheck, test, lint, or deployment result had been reported. The live Worker therefore remains on its prior deployed version until the build completes and deployment is independently confirmed.
- [VERIFIED] Cloudflare's build-minute limit reports that it has not been reached. Feedback about the stalled build was submitted to Cloudflare; reference `a622e797-36b0-44aa-9816-edb7b411b95a`.
- [PENDING] After the build succeeds, independently verify the new Production Worker deployment, refresh the public `/apply` page, confirm the application wizard is visible, and inspect the health response for application and document-upload readiness. Do not perform real customer submissions or uploads as a synthetic test.
- [USER-REPORTED PASS] The user previously reported that their engineers completed and passed the application, upload and notification tests. This report has not been repeated or independently re-run; the current production build and public-page verification remain separate release evidence.


## Analytics instrumentation verification — 2026-12-04
- [VERIFIED] Current production deployment list shows Worker `oxford-finance-hub-v3-production` deployment `274407e5-e226-4848-b655-d41593ae1acf`, created 2026-12-04 10:50:34 UTC, with version `07272223-d105-45a2-8957-d8fb4cf361fd` (version 41) at 100% traffic.
- [VERIFIED] The active deployed Worker bundle was inspected read-only. No GA4 Measurement ID, GTM container ID, `gtag()`, GTM loader, or Google Analytics collection endpoint was found.
- [VERIFIED] Finance Hub source branch `fix/finance-hub-whatsapp-reference-format` remains at commit `464a26aaa0a2157b1fda3abd0e90f2eb1640891a`. Cloudflare identifies the current deployed Worker source as Wrangler and does not report a Git SHA; the active version-41 bundle has not been newly mapped to a Git commit in this check.
- [VERIFIED] Cloudflare RUM page-load records exist for the Finance Hub hostname. The RUM dataset does not contain city or region dimensions and is subject to Cloudflare Free-plan EEA/UK/CH exclusions.
- [PENDING] Verify whether a GA4 property/web stream already exists for `finance.oxfordbusinessgroup.co.za`; source-code absence is not evidence that no Google property exists.
- [PENDING] Add direct Google Analytics Data API reporting only after a read-only Google identity is authorised and the Finance Hub privacy disclosure is reviewed.
- [NO CHANGE] This investigation did not deploy or alter the Finance Hub Worker, its bindings/secrets, routes, application behaviour, D1 database, document storage, or Google properties. All Cloudflare analytics/deployment inspection was read-only; only this repository state record was updated.
