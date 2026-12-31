# OFH V3 — Functional Audit and Defect Register

**Assessment date:** 30 December 2026  
**Repository:** `oxfordgroupza-hue/oxford-finance-hub-v3`  
**Assessment ref:** `feature/partner-assisted-intake-desktop-client-2026-12-30`  
**Status:** Initial source-level audit; not a runtime or end-to-end acceptance report.  
**Production impact:** None. This document records findings only; no application code, database, secrets, DNS, deployment or production settings were changed.

## 1. Audit rules

- Preserve the current V3 product and Cloudflare Workers + Neon PostgreSQL + Drizzle + private Supabase Storage architecture.
- Never use Netlify. Any remaining Netlify package, plugin, adapter, migration path or build default is a defect to resolve safely.
- Do not migrate core identity, application, partner, permission or audit data to Supabase.
- No production deployment, production migration, live submission, real upload, external communication, settlement or payout during this audit.
- A route or server function existing in source is not proof that the end-to-end feature works.
- Every item must be classified as **working and accepted**, **implemented but unverified**, **defective**, **missing**, or **not yet inspected**. Do not upgrade a status without test evidence.

## 2. Confirmed findings

### F-001 — Office cannot create and provision a partner from scratch
**Severity:** Critical functional gap  
**Status:** Confirmed source gap

Evidence:
- `src/components/office/OfficeWorkspaceLive.tsx` has a Partner registrations view that lists registrations and offers approve/decline/suspend/reinstate actions. It has no office-side create-partner form or provisioning workflow.
- `src/lib/partner-actions.ts` exports `decidePartnerRegistration`, but no office-side create-partner action was found in the inspected module.
- Approval explicitly rejects a registration without `userId`, requiring the applicant to sign in and submit a registration again.
- The `partners` permission catalogue includes `partners.create`, but the inspected UI/action flow does not implement office partner creation.

Required correction:
- Office-authorised staff must create a partner organisation/registration without requiring the partner to self-register first.
- The office must invite/provision the first partner administrator through a secure, one-time, expiring invitation. Never set or send a default password.
- The partner administrator must verify control of the invited email and establish their own credentials.
- The operation must be transactional and auditable; retries must be idempotent and must not create duplicate partner accounts or organisations.
- Preserve self-service partner applications as a separate onboarding path.
- Do not grant a partner account office roles or office permissions.

### F-002 — Partner model has no organisation / branch / agent hierarchy
**Severity:** Critical functional gap  
**Status:** Confirmed from inspected schema and partner workspace actions

Evidence:
- Existing `partner_registrations` associates one registration with at most one `userId`.
- `referrals` attributes referrals to one `partnerUserId`.
- `getPartnerWorkspaceData` looks up a registration by the current user's ID and filters referrals by that same user ID.
- No organisation, branch, membership or partner invitation tables were found in the inspected schema.

Required correction:
- Add organisation, branch, membership and invitation entities additively.
- Support partner owner/admin, branch manager and individual agent roles.
- Permit one organisation to have multiple branches and many individually authenticated agents.
- Attribute every referral and assisted application to organisation, optional branch and individual agent.
- Preserve legacy registrations and referral history; do not guess mappings where the original relationship is ambiguous.

### F-003 — Current partner referral starter is not onsite assisted completion
**Severity:** Critical functional gap  
**Status:** Confirmed source/specification gap

Evidence:
- Existing partner portal uses `PartnerReferralStarter` and minimal intake creation.
- The partner starter intake is claimed by a verified applicant, who completes the protected application through their own account.
- Existing flow does not let the partner agent capture and complete the application with the customer present, while preserving separate customer review, authorisation and declarations.
- The design baseline explicitly records this limitation.

Required correction:
- Implement a distinct partner-assisted channel with customer authorisation, field-level actor attribution, customer review and customer-confirmed declarations before submission.
- Partner must never impersonate the customer or self-certify the customer's declarations.
- Customer self-service, partner referral invitation and onsite assisted application remain distinct channels.

### F-004 — Default Vite configuration still invokes Netlify
**Severity:** Critical architecture/build-control defect  
**Status:** Confirmed source configuration

Evidence:
- `package.json` default `dev` and `build` scripts invoke plain `vite`.
- `vite.config.ts` imports and installs `@netlify/vite-plugin-tanstack-start`.
- `package.json` includes Netlify Identity, Database and Vite plugin packages.
- `drizzle.config.ts` writes generated migrations to `./netlify/database/migrations`.
- A separate `vite.cloudflare.config.ts` exists and the Cloudflare-specific scripts use it.

Required correction:
- Make the normal development, build, test and migration workflow Cloudflare/Neon-native.
- Remove Netlify runtime/plugin/identity/database references and legacy migration output paths only after a dependency/reference audit and a verified Cloudflare build.
- Preserve any required historical migration SQL by relocating it through a reviewed, non-destructive migration-baseline process. Do not delete history.
- Add CI checks that fail if new Netlify references or deployment paths are introduced.
- No Netlify tool, deployment, account or runtime is to be used.

### F-005 — Partner administration UI is registration-centric, not lifecycle administration
**Severity:** High functional gap  
**Status:** Confirmed source/UI limitation

Evidence:
- The office partner panel exposes registration status and referral code, with approve/decline/suspend/reinstate controls.
- No branch, agent, organisation-admin, invitation, membership or partner-account transfer management is present in the inspected panel.
- Document-upload permission is separately restricted to Super Administrator.

Required correction:
- Build an office partner detail/workspace with organisation profile, administrators, branches, agents, invitations, commercial terms, permissions, referrals, applications, activity and audit history.
- Keep privileged actions server-authorised, not merely hidden in the UI.

### F-006 — Existing partner registration approval cannot complete an unlinked registration
**Severity:** High workflow defect  
**Status:** Confirmed source behaviour

Evidence:
- `decidePartnerRegistration` throws when `registration.userId` is null.
- It requires the linked account to be active and of customer/partner account type, and requires email equality.
- This is appropriate for a self-service registration linked to an existing user but blocks office-originated partner creation.

Required correction:
- Separate office-created partner provisioning from approval of a self-service registration.
- Do not weaken the existing identity/email checks. Introduce a secure invitation and acceptance path.

### F-007 — Partner permissions and actual scope require a full authorisation matrix
**Severity:** High security/functional verification item  
**Status:** Not yet accepted

Evidence:
- The permission catalogue defines partner self-service permissions, while partner queries currently scope referrals by `partnerUserId`.
- Organisation-wide and branch-scoped access cannot be implemented reliably until membership and hierarchy exist.
- Source presence alone does not prove every route and server function is protected.

Required correction:
- Build a direct-route and direct-server-function test matrix for all seven roles and account statuses.
- Test guessed IDs, changed URL parameters, cross-organisation access, suspended/revoked agents, stale sessions and document download endpoints.
- Derive partner organisation/branch scope from authenticated server-side membership, never from browser-supplied organisation IDs alone.

### F-008 — Production readiness is not established by current documentation
**Severity:** Critical release blocker  
**Status:** Confirmed in repository documentation; current state must be refreshed

Evidence:
- `README.md`, `PLAN.md`, `docs/RELEASE_READINESS.md`, `docs/KNOWN_ISSUES.md` and `docs/TESTING.md` report that the platform is not ready for real submissions.
- They record outstanding end-to-end authentication, application, document, notification, permissions, migration-baseline, backup/restore and recovery tests.
- These documents have a November 2026 assessment date and refer to an older active branch/commit. They are not proof of the live state on 30 December.

Required correction:
- Reconcile the release evidence against the current branch, latest Cloudflare Preview build/deployment, Neon Preview, feature flags and actual test runs.
- Do not enable public applications, uploads or communications until their acceptance gates pass.

## 3. Broader functional audit matrix

The following is the required audit coverage. Items not explicitly confirmed above remain **not yet inspected** or **not yet accepted**, not assumed missing.

| Domain | Required audit and acceptance coverage |
|---|---|
| Public website and discovery | Public routes, content accuracy, finance product pages, accessibility, SEO metadata, robots/sitemap, contact forms, mobile rendering and dead links. |
| Customer identity | Registration, email verification, login, recovery, password change, session expiry/revocation, account suspension, duplicate email and account lifecycle. |
| Customer profile | Individual/business/sole proprietor, profile edit, duplicate detection, data minimisation, identity matching and customer ownership. |
| Application origination | All applicant types and finance categories; validation; drafts; resume; idempotent submission; referral attribution; customer confirmation. |
| Office intake | Create/edit/revoke/resend intake; invitation expiry; claim races; duplicate customer matching; conversion to owned application. |
| Partner lifecycle | Office-created partners, self-service applications, approval, invitations, first admin, branches, agents, roles, permissions, suspension, reinstatement and offboarding. |
| Assisted application | Onsite capture, customer authorisation, actor attribution, review, declarations, customer confirmation, interruption/resume and final submission. |
| Application operations | Queue, filtering, assignment, reassignment, status transition rules, notes, outstanding-information requests, escalation, history and closure. |
| Funder workflow | Funder/product catalogue, eligibility criteria, secure submission pack, submission evidence, decision capture, conditions, offers and customer response. |
| Documents | Private storage, upload/download authorisation, MIME/signature checks, size/count limits, checksum, duplicate handling, expiry, verification, rejection, replacement, retries and orphan cleanup. |
| Consent and privacy | Wording/version control, purpose limitation, proof of authorisation, data access/export/correction/deletion workflows, retention and incident handling. |
| Communications | Verification/recovery/invitation emails, customer/partner notifications, templates, delivery status, retries, bounce/failure handling and recipient restrictions. |
| Partner commercial terms | Versioning, draft/approval/activation, effective dates, historical snapshots, visibility controls and no confidential rates in public code. |
| Settlements and payouts | Eligibility, reconciliation, adjustments, duplicate prevention, approval segregation, audit, statements and payout execution gates. |
| Credit assessment | Human-review controls, ruleset versioning, evidence, reviewer attribution, reproducibility and no automated lending decision. |
| Support and complaints | Intake, assignment, response, escalation, resolution, complaint categorisation, service-level monitoring and privacy controls. |
| Reporting | Role-scoped dashboards, partner/branch/agent attribution, operational queues, exports, date filters, reconciliations and accurate definitions. |
| Office administration | User provisioning, staff invitations, roles, permission overrides, suspension, audit review, settings and separation of duties. |
| Desktop client | Windows x64 installer/EXE, signed/reproducible builds, secure auth, session revocation, updates, uninstall, diagnostics, printing and shared cloud records. |
| Mobile experience | Responsive agent and customer flows, upload usability, session handling, interrupted connection recovery and accessibility. |
| Security | Threat model, CSRF/origin, XSS, rate limits, brute-force controls, session security, secrets, dependency vulnerabilities, tenant isolation and audit integrity. |
| Reliability and operations | Cloudflare deployment, health checks, logs/alerts, Neon migrations, backups, restore drills, idempotency, retries, incident runbooks and rollback. |
| Compliance and governance | Qualified review of applicable South African privacy/financial obligations, notices, retention, complaints and actual operating procedures. No code-only compliance claim. |

## 4. Release-blocking acceptance suites

1. **Identity and account lifecycle:** synthetic end-to-end tests for customer, office, partner admin and agent.
2. **Office partner provisioning:** create organisation, invite first administrator, accept invite, create branch, invite agent, revoke agent and verify audit events.
3. **Self-service partner onboarding:** submit, review, request information, approve/decline, invite/link account and activate.
4. **Partner isolation:** organisation A, organisation B, branch A1, agent A1; attempt every cross-scope read/write through UI, route and direct server function.
5. **Customer origination:** all supported applicant-type × finance-category combinations, including save/resume and duplicate submission.
6. **Assisted onsite origination:** agent capture, customer authorisation, customer review, customer declarations and confirmation, submission and audit replay.
7. **Office operations:** assignment, status transitions, notes, documents, funder outcome and customer communication.
8. **Documents:** dummy files only; MIME/signature/size/count checks, private access, expiry, retry, interrupted upload and recovery.
9. **Notifications:** Preview recipient allowlist, successful delivery, provider failure, retries, duplicate suppression and dead-letter handling.
10. **Desktop/browser parity:** same record opened and edited in both clients, concurrent edit conflict, agent revocation and update/rollback.
11. **Resilience:** isolated Neon migration rehearsal, backup/restore, deployment rollback and feature-flag fail-closed behaviour.
12. **Security regression:** all role/account-state combinations, session revocation, IDOR, CSRF/origin, rate limiting and audit completeness.

## 5. Immediate implementation order

1. Establish the exact current branch, commit, CI status, Preview deployment and environment gates. Reconcile stale release documentation.
2. Resolve the Cloudflare-only build/configuration path without deleting historical migration evidence.
3. Complete the existing admin/office lifecycle audit and partner provisioning design.
4. Implement additive partner organisation/branch/membership/invitation model and office-created partner provisioning on an isolated feature branch.
5. Implement customer-authorised assisted intake and end-to-end attribution.
6. Repair and accept existing customer, office, partner, document and notification workflows.
7. Build the Windows desktop client against the same Cloudflare API and Neon records.
8. Complete all release-blocking test suites and operational recovery gates.
9. Obtain separate approval before any production release.

## 6. Explicit exclusions

- No Netlify use, deployment, plugin invocation or new dependency.
- No production change or migration in this audit.
- No real customer/partner data or documents in Preview.
- No automatic finance approval/decline, automated payouts or AI permission grants.
- No assumption that a passing build proves workflow acceptance.
- No claim of legal/regulatory compliance without qualified review.


## 7. Additional source-audit findings — 30 December 2026

These findings were identified by inspecting the office application actions, office workspace, authentication snapshot, notification worker and database constraints on this feature branch. They are source-level findings; runtime reproduction and end-to-end acceptance are still outstanding.

### F-009 — Closing an application erases its current provider decision
**Severity:** High  
**Status:** Fixed in source and unit tests; end-to-end settlement/reporting verification outstanding

Evidence:
- `src/lib/domain.ts` now uses `resolveProviderDecision` to retain an existing provider outcome when an application moves to an operational status such as `Closed`.
- `src/lib/office-actions.ts`, `updateApplicationStatus`, uses the resolver when updating the application record.
- `src/lib/application-status-transitions.test.ts` verifies that approved, declined and withdrawn provider outcomes survive closure, that an existing outcome is not erased at the decision stage, and that earlier operational statuses do not create a provider decision.

Remaining controls:
- A correction to a previously recorded provider outcome must remain a separate, explicitly authorised and audited operation.
- Confirm the retained outcome is reflected correctly in the live Office views, reporting and settlement eligibility before this item is accepted end-to-end.
- No Preview application data was changed for this source-level verification.

### F-010 — Application assignment can target an actively suspended staff account
**Severity:** High  
**Status:** Fixed in source and unit tests; Preview query/integration acceptance outstanding

Evidence:
- `src/lib/office-actions.ts`, `getAssignableStaff`, now reads suspension rows and uses the shared `isSuspended` predicate from `src/lib/access-control.ts`, keeping suspension timing consistent with authentication.
- Eligibility requires the active Office role and the required application view/edit permissions. Active deny overrides are applied; revoked role assignments are excluded by the existing join predicate.
- `assignApplication` now calls `getAssignableStaff(tx)` inside the assignment transaction. Role, permission-override and suspension data are re-read through the same transaction immediately before a new assignment is written.
- `src/lib/office-assignment.test.ts` covers eligible staff, denied view/edit permissions, active suspension, lifted suspension, expired suspension, and an active suspension on a Super Administrator account.
- Local verification: the full suite passed with 259 tests; TypeScript and the Cloudflare build passed; full ESLint reported zero errors and two existing generated-type warnings.

Remaining verification:
- Exercise assignment through the deployed isolated Preview using synthetic Office accounts, including suspended, lifted and expired-suspension cases.
- Confirm a revoked role or inactive role cannot appear in the assignment selector and cannot be accepted by the server action.
- No database migration, Preview deployment or Production change was performed as part of this source change.

### F-011 — Notification retry is at-least-once and can send duplicate emails after an ambiguous provider response
**Severity:** Medium / operational  
**Status:** Confirmed retry-window risk; runtime reproduction outstanding

Evidence:
- `src/lib/notification-actions.ts` sends the Brevo request first and only afterwards changes the notification row to `sent`.
- If Brevo accepts the message but the request times out, the function crashes, or the database update fails, the row can remain `processing`.
- After 15 minutes, the worker changes stale `processing` rows to `failed`; eligible failed rows can then be sent again.
- The database schema has no provider message ID or delivery reconciliation field on `notifications`, and the send operation does not use a persisted provider idempotency key.

Impact:
- Customers or partners may receive duplicate application, status or invitation emails in ambiguous failure cases. Repeated invitation messages are particularly confusing, even if the underlying token is single-use.

Required correction:
- Persist a stable outbound operation/idempotency key and provider message identifier where supported.
- Reconcile ambiguous sends with provider delivery events/status before retrying; otherwise explicitly document and test the at-least-once delivery guarantee.
- Add failure-injection tests for provider acceptance followed by network timeout, process interruption and database-write failure.

### F-012 — Office notification screen still directs operators to Netlify
**Severity:** Medium (operational/configuration confusion)  
**Status:** Confirmed in source

Evidence:
- `src/components/office/OfficeWorkspaceLive.tsx`, Notifications view, tells operators to add Brevo credentials and the office notification address “in Netlify”.
- OFH's required hosting standard is Cloudflare-first and Netlify must not be used.

Impact:
- The interface gives operators an incorrect deployment/configuration instruction and can cause credentials to be configured in the wrong platform, leaving email delivery unavailable or misconfigured.

Required correction:
- Replace the stale instruction with the approved Cloudflare environment/secret configuration guidance.
- Search all user-facing UI, runbooks and scripts for remaining Netlify setup instructions; retain only clearly labelled historical migration evidence where necessary.
- Add a repository check preventing new Netlify deployment/configuration instructions.



### F-013 — Application consent records omit available request-context evidence
**Severity:** Medium (privacy, dispute and auditability)  
**Status:** Confirmed in source

Evidence:
- `db/schema.ts` defines nullable `ip_address` and `user_agent` fields on `consent_records`.
- `src/lib/application-actions.ts`, `submitFinanceApplication`, inserts the five consent rows with application ID, customer ID, consent type, accepted value and wording version only. It does not populate either request-context field.
- The same server function has access to the incoming request, but no request-context evidence is attached to the consent event.

Impact:
- OFH retains evidence of which consent types were accepted and which wording version was used, but loses two available context fields that may help investigate disputed or unauthorised submissions. IP and user-agent are not proof of identity or legal consent by themselves, and should be collected only under an approved privacy/retention policy.

Required correction:
- Decide with the privacy owner whether IP and user-agent should be collected for each consent event.
- If approved, capture them server-side from trusted request headers, validate/normalise them, and apply documented retention and access controls.
- Record a distinct consent wording version and effective date for each materially changed declaration; do not silently reuse a version when wording changes.
- Add tests proving all required consent rows are recorded against the correct application/customer and that rejected or absent required consent blocks submission.

### F-014 — Office and partner invitation creation is not atomic with notification queuing
**Severity:** Medium (workflow integrity)  
**Status:** Confirmed in source

Evidence:
- `src/lib/office-intake-actions.ts`, `createOfficeApplicantIntake`, first inserts an intake row, then separately inserts/queues its invitation notification. If notification queuing fails, the intake is left in `pending_invitation` and the server function throws.
- The partner intake creation path follows the same insert-then-queue pattern.
- The creation endpoints do not accept a caller idempotency key, and the schema does not enforce uniqueness for an active intake by applicant/creator/partner context.

Impact:
- The operator can receive a failure response even though an intake record has already been created. Retrying can create a second intake and a second invitation workflow for the same applicant, while the first pending record remains in the register.
- This can create duplicate customer invitations and confusing parallel application references.

Required correction:
- Create the intake and its queued notification in one database transaction, with notification delivery handled asynchronously after commit.
- Add an idempotency key for each create request and a safe duplicate-detection policy that does not expose applicant existence to unauthorised callers.
- Add failure-injection tests for database/queue errors and retry tests proving a single logical intake and invitation are created.



### F-015 — Netlify preview trust code and tests remain in the active Cloudflare security module
**Severity:** Medium (configuration drift and security-maintenance risk)  
**Status:** Corrected on the isolated feature branch; build and test verification pending

Evidence:
- Removed `NetlifyRuntimeContext` and `isApprovedDeployPreviewRequest` from `src/lib/document-storage-security.ts`; Cloudflare preview and production gates remain.
- Removed the obsolete Netlify preview tests and fixtures from `src/lib/document-storage-security.test.ts`.
- Deleted the obsolete Netlify preview helper and its standalone test, plus the two legacy Netlify Function entry points and `netlify.toml`. The historical SQL migration archive remains untouched.
- Caller review confirmed the removed preview helpers were referenced by the deleted Netlify Function entry points; the Cloudflare document API continues to use the shared Cloudflare security gates.

Impact:
- The deleted legacy Function entry points no longer provide an alternate Netlify runtime path in this feature branch. Remaining Netlify package dependencies and the legacy database adapter are tracked separately under F-016.

Required correction:
- Add a repository-level CI guard for active Netlify runtime/deployment dependencies while allowing the preserved historical SQL migration archive and migration inventory documentation.
- Run the full test suite and Cloudflare build after removal. This remains unverified because GitHub Actions has not allocated a runner. Do not alter production configuration as part of this source change.


### F-016 — Legacy database adapter, dependencies and migration output remain in the repository
**Severity:** High (release architecture / reproducibility)  
**Status:** Partially corrected: Cloudflare is the default; new migration output and legacy Netlify runtime files are corrected/removed; adapter and package dependencies remain

Evidence:
- `package.json` now routes `dev` and `build` explicitly through `vite.cloudflare.config.ts`; `preview` now uses `wrangler dev`.
- Root `vite.config.ts` now re-exports the Cloudflare configuration, so ordinary Vite commands no longer select the Netlify Vite plugin.
- `vite.cloudflare.config.ts` registers `@cloudflare/vite-plugin` and the database resolution boundary.
- `drizzle.config.ts` now writes newly generated migrations to `./db/migrations`; historical M2–M27 files remain under `netlify/database/migrations` and have not been moved.
- `db/index.ts` still imports `drizzle-orm/netlify-db`; Cloudflare server imports are intended to be redirected to `db/cloudflare.ts` by the Vite boundary. The inspected `src/lib/auth.ts` imports `../../db/index` dynamically, so the redirect is part of the authentication runtime path and must be proven in the generated Worker bundle.
- The current `package.json` still declares `@netlify/database` and `@netlify/identity` as runtime dependencies and `@netlify/vite-plugin-tanstack-start` as a development dependency; `pnpm-lock.yaml` contains matching importer entries. These packages are not evidence that the Cloudflare runtime uses them, but they are unnecessary platform coupling until a caller is identified.
- Deleted `netlify.toml`, `netlify/functions/identity.mts`, `netlify/functions/oxford-api.ts`, `src/lib/netlify-preview.ts` and its test. Safe package removal still requires a complete import inventory and lockfile regeneration with the pinned pnpm toolchain.

Impact:
- Default development/build/preview commands now select Cloudflare, but the legacy adapter remains in source and dependency metadata. The Vite resolution boundary is a critical build-time dependency and has not been validated by a successful Worker build.
- New Drizzle generation now targets `./db/migrations`. The historical SQL archive remains under `netlify/database/migrations`; its directory name is historical evidence, not an active Netlify deployment configuration. Moving or rewriting those files without reconciling applied migration history could break database lineage.

Required correction:
- Complete a repository-wide import/runtime inventory, remove all active Netlify adapter references and dead packages, and regenerate the lockfile using the project's pinned pnpm version.
- Establish a Cloudflare-native migration output and execution path only after confirming the live database's applied migration history; preserve the historical M2–M27 SQL files unchanged.
- Select a platform-neutral or Cloudflare-appropriate migration directory only after comparing the full migration history with the live/preview database migration ledger. Preserve immutable migration contents and identifiers.
- Add a static CI guard that rejects active Netlify build plugins, runtime imports, deployment configuration and package dependencies, with a narrow allowlist for historical migration evidence and documentation.
- Verify clean install, default dev/build, Cloudflare preview build, typecheck, lint and tests on the isolated branch. No production migration or deployment is authorised by this finding.

### F-017 — Automated repository validation cannot yet complete on the available GitHub runner
**Severity:** High (release assurance)  
**Status:** Push/PR triggers implemented; latest push run conclusively failed before any runner or workflow step started

Evidence:
- `.github/workflows/validate.yml` now declares `push`, `pull_request` and `workflow_dispatch` triggers.
- The workflow runs the default `pnpm build`, which now selects the Cloudflare Vite configuration, followed by typecheck, tests and lint.
- Push-triggered runs `52892897973` (commit `7e91f1b`), `52895497240` (commit `2de67e2`), `52898486594` (commit `ba8dec74e3cda992e7ec1867aafc7c3390b85255`), `52899859013` (commit `0ac5551adbf037376c5a20d4c857120cfbacf6d3`) and `52900158956` (commit `767eae7ab49def961c7c361402aaf2fea02646e1`) failed before any job step started. For run `52900158956`, the job record is `completed/failure`, but its step list is empty; no build or test step executed. Earlier runs also reported runner allocation/startup failures (`runner_id: 0` or null). This is runner/workflow startup failure, not a failed build or test.
- Newest run `52902441218` for commit `376d0676df07161fac07d13c95659164ad527cd5` also completed with failure. Its job `163780188315` has no step list (`steps: null`); the job log endpoint returned 404 because no log artifact was available. No build, typecheck, test or lint step is evidenced by this run.
- Latest run `52903371690` for the access-seed mitigation commit `23c03055b2b865396909cb82607d6ee83902aa8e` also completed with failure. Its job `163783241289` has `steps: null` and no log URL. No build, typecheck, test or lint step is evidenced by this run.

Impact:
- Push and pull-request events now request automated validation, but the available runner did not start the first run. There is therefore still no completed build, typecheck, test or lint evidence.

Required correction:
- Restore GitHub Actions runner availability or configure a genuinely available alternative CI runner/provider that is not Netlify.
- Add a static guard that prevents active Netlify runtime imports/configuration from returning.
- Do not mark checks as passing without a completed run.
- Require successful automated checks and Cloudflare Preview acceptance before production release.


### F-018 — Private document object keys expose applicant names in the storage namespace
**Severity:** High (personal-information minimisation and data exposure)  
**Status:** Code correction implemented on the isolated feature branch; automated/runtime acceptance remains outstanding

Evidence:
- `src/lib/application-document-storage.ts`, `applicantStoragePrefix`, constructs object keys as `Individual/<applicant name> - <application reference>` or `Business/<business name> - <application reference>`.
- `src/lib/cloudflare-document-api.ts`, upload handler, decrypts applicant PII and passes the applicant's first/last name or business name into `applicationDocumentStoragePath`.
- `docs/supabase-private-storage-setup.md` explicitly requires opaque object paths and says names, email addresses, ID numbers and other PII must never appear in them.

Impact:
- Applicant names and business names are copied into storage object keys. Even with a private bucket, these values can appear in storage administration screens, operational logs, backups, support diagnostics and metadata exports. This is unnecessary duplication of personal information and conflicts with the documented minimisation rule.
- The current filename/path layout therefore does not meet the platform's own privacy design standard.

Required correction:
- Implemented in `src/lib/application-document-storage.ts` and `src/lib/cloudflare-document-api.ts`: new uploads use `applications/<application UUID>/<document category>/<random object UUID>.<extension>`. Applicant names, business names, application references and submitted filenames are not inputs to the path helper.
- The path is generated server-side. The original filename remains in access-controlled Neon document metadata.
- Existing document rows retain their existing `storagePath`; download continues to resolve the stored path, so this code change does not rename, copy or delete existing objects.
- Added unit tests for opaque keys, identifier validation and exclusion of representative PII values. Full typecheck, test suite and isolated storage integration verification remain outstanding.
- Do not migrate existing object keys until inventory, copy-and-verify, rollback and reconciliation are approved.

### F-019 — Per-application document limit: earlier audit conclusion corrected
**Severity:** Resolved by existing database migration; schema representation needs alignment  
**Status:** The earlier finding that no atomic enforcement exists was incorrect and is withdrawn.

Evidence:
- `netlify/database/migrations/20261110230000_m16_document_upload_limit.sql` creates `enforce_application_document_limit()` and a `BEFORE INSERT` trigger on `application_documents`.
- The trigger locks the parent `finance_applications` row using `SELECT ... FOR UPDATE`, counts existing documents for that application after acquiring the lock, and rejects an insert when the count is already 20.
- `db/schema.ts` does not represent this trigger because Drizzle's table declaration does not encode the custom trigger. The migration remains the authoritative evidence that the database-level guard was designed and added.
- The API's preflight count is therefore an early user-facing rejection, not the concurrency control.

Required follow-up:
- Preserve the M16 trigger and migration unchanged.
- Add a migration/schema verification test or documented schema invariant so future schema regeneration cannot silently omit the trigger.
- Verify the M16 migration is present in the target database's migration ledger and run a concurrent insert test against an isolated preview database before release. The isolated Neon Preview branch `cloudflare-preview` (`br-autumn-rain-bgtzmfh8`, project `odd-field-47093538`) was subsequently inspected read-only on 2026-12-31. It contains the `application_documents_limit_before_insert` trigger and the exact M16 function body, including the parent-row `FOR UPDATE` lock and 20-document rejection. This confirms the guard is present in that Preview branch; it does not establish that the Production database has the trigger or that the migration is recorded in a ledger. No database rows or schema were changed by this inspection.
- Do not add a second competing limit mechanism unless the existing trigger is proven absent or defective.

### F-020 — Stale upload recovery can overlap an earlier upload and delete its object
**Severity:** Medium (document availability / retry integrity)  
**Status:** Code correction implemented on the isolated feature branch; concurrency/failure-injection acceptance remains outstanding

Evidence:
- `src/lib/cloudflare-document-api.ts` uses a deterministic object path derived from application reference, document type and content hash; the integration operation idempotency key is also deterministic for the same application, document type and hash.
- An operation left in `pending` can be reclaimed when its `updatedAt` is older than 15 minutes. The reclaim update checks the stored status and timestamp but does not prove the original worker has stopped.
- Both the original worker and the reclaimed worker can therefore continue against the same object key. The upload uses `x-upsert: true`.
- If one worker subsequently fails metadata persistence, its catch block unconditionally deletes that shared object key. It can delete the object successfully uploaded by the other worker, even if the other worker has completed or is about to complete metadata persistence.
- The unique `integration_operations.idempotency_key` index prevents ordinary duplicate operation creation, but the stale-recovery path deliberately permits a second attempt after the timeout; it is not a fencing mechanism.

Impact:
- A successful retry can lose its stored document object if an earlier, delayed attempt later enters cleanup. Depending on timing, Neon metadata may point to a missing object.

Required correction:
- Implemented in `src/lib/cloudflare-document-api.ts`: each claim records its attempt generation; stale recovery increments the generation and returns it to the worker. Finalisation conditionally changes the operation from `pending` to `completed` only when the worker's generation still matches, inside the same transaction as document metadata insertion.
- Each worker writes to a fresh random object key. A failed worker deletes only its own key; it cannot overwrite or delete a later worker's object. Failure-state updates are also conditional on the worker's generation and pending status.
- Added opaque path unit tests, but deterministic database/storage failure-injection tests for stale reclaim, late completion, transaction rollback and cleanup ordering remain outstanding. Runtime reproduction is also outstanding.
- Existing stored objects and metadata paths are untouched; abandoned per-attempt objects require a future safe orphan-reconciliation process.

### F-021 — Authentication and recovery endpoints lack application-level rate limiting
**Severity:** High (account security / service abuse)  
**Status:** Confirmed in the inspected authentication server functions; edge-level protection not verified

Evidence:
- `src/lib/auth.ts` implements `loginWithPassword`, `registerCustomer`, `requestPasswordRecovery`, `completePasswordRecovery` and `verifyCustomerEmail`.
- Login increments `auth_credentials.failed_attempts` and applies a 15-minute account lock after eight failed attempts. This is useful per-account protection, but the check-then-increment flow is not an IP/device/network rate limiter and concurrent requests can race around the threshold.
- Recovery and verification requests create or replace one-time challenges and can trigger Brevo delivery. The inspected handlers contain no per-account, per-IP, per-device or global request throttling, nor a cooldown or abuse budget.
- No application-level request-rate limiter is visible in these handlers. Cloudflare WAF/rate-limiting rules may exist outside the repository; their configuration and effective coverage were not available in this source audit.

Impact:
- Attackers can distribute password guesses across accounts, create repeated recovery/verification email traffic, and impose avoidable load or delivery costs. Per-account lockout alone does not adequately constrain distributed abuse and can also be abused to temporarily lock a targeted account.

Required correction:
- Add server-enforced rate limits for login, registration, recovery and verification, using trusted Cloudflare request metadata and privacy-minimised identifiers. Combine IP/network and account-keyed buckets; do not trust client-supplied forwarding headers unless set by the platform.
- Add recovery/verification resend cooldowns, bounded challenge issuance and alerting for abnormal patterns. Preserve generic public responses to avoid account enumeration.
- Ensure counters are atomic and shared across Worker instances (for example, a suitable Cloudflare-native coordination/storage primitive); an in-memory Map is not sufficient.
- Confirm Cloudflare edge rules and application limits complement rather than replace each other. Add tests for distributed attempts, concurrent requests, cooldowns, expiry and generic responses.
- Do not introduce a paid dependency; assess R0-compatible Cloudflare capabilities and their current account limits before implementation.

### F-022 — Session lifecycle is not device-aware and session activity is not maintained
**Severity:** Medium (multi-client usability, session governance and security operations)  
**Status:** Login-wide revocation removed on the feature branch; device-aware session management and tests remain outstanding

Evidence:
- `src/lib/auth.ts`, `loginWithPassword`, previously revoked every unrevoked, unexpired session for the user before creating a new 12-hour session. This login-wide revocation was removed in commit `22e3b10a14cfeac07edd14d3697a94301944fb40`; each login now creates its own opaque session without invalidating other devices.
- `auth_sessions` has a `last_seen_at` column, but the inspected authentication/session code only sets it at session creation; no request path updates it.
- The session table has no device/client label or session metadata, and no user-facing active-session list or selective session-revocation workflow was found in the inspected authentication routes.
- The current 12-hour expiry is an absolute lifetime. There is no separate idle timeout based on actual activity because `last_seen_at` is not maintained.

Impact:
- A partner or office user moving between the Windows desktop client, cloud portal and mobile browser can unexpectedly invalidate another active session. This conflicts with the planned multi-client operating model unless the single-session rule is intentional and clearly communicated.
- Operators and users cannot inspect which devices are signed in or selectively revoke a lost device. The unused activity timestamp gives misleading session telemetry and cannot support idle-expiry decisions.

Required correction:
- Concurrent sessions are now permitted at login. Complete and test the session policy before desktop rollout: per-device limits, absolute lifetime, idle timeout, and reauthentication requirements for sensitive actions.
- Still required: add per-session opaque device identifiers and safe display metadata (client type, created time, last active time, approximate sign-in context only where privacy-approved); never store raw session tokens.
- Update activity using a throttled, concurrency-safe server-side mechanism. Avoid a database write on every request; define an appropriate refresh interval.
- Still required: provide a session-management screen and selective revocation, including revoke-all-other-sessions and immediate invalidation after password reset, account disablement or security incident.
- Add tests for simultaneous desktop/browser sessions, selective revocation, absolute expiry, idle expiry and suspension. Do not weaken account suspension or permission checks to achieve multi-session support.


Implementation note: this is a source change only. Automated tests and browser/desktop cross-client acceptance have not yet run because GitHub Actions continues to fail before runner allocation.

### F-023 — Document download endpoint did not validate the signed URL origin
**Severity:** Medium (trusted navigation boundary / document delivery integrity)  
**Status:** Code correction implemented on the isolated feature branch; automated and storage-integration acceptance outstanding

Evidence:
- `src/lib/cloudflare-document-api.ts`, `download-document`, previously returned an absolute URL from the storage response unchanged whenever it began with `http`. It did not verify that the returned URL used HTTPS or belonged to the configured Supabase project origin.
- The endpoint is responsible for returning a short-lived signed link to a browser or desktop client. The storage service is trusted infrastructure, but its response should still be validated at the application boundary.

Impact:
- A malformed response or storage configuration error could cause the client to navigate to an unexpected host or an insecure URL instead of the configured private-storage project. This weakens the trust boundary around a sensitive document-download flow.

Required correction:
- Implemented `src/lib/signed-document-url.ts`: signed URLs must resolve to HTTPS on the configured project origin, contain no embedded credentials, use the expected private bucket's signed-object path, and include a token.
- Integrated validation into `download-document`; invalid responses now fail closed with HTTP 502 and a generic message.
- Added unit tests for relative Supabase paths, valid same-origin absolute paths, and rejection of foreign origins, HTTP, embedded credentials, wrong buckets and missing tokens.
- Full test execution and an isolated Preview storage download test remain outstanding. No production storage configuration or objects were changed.

### F-024 — Concurrent partner approval, decline and suspension decisions can overwrite one another
**Severity:** Medium (partner lifecycle integrity / audit correctness)  
**Status:** Conditional-update correction implemented on the isolated feature branch; concurrency tests outstanding

Evidence:
- `src/lib/partner-actions.ts`, `decidePartnerRegistration`, originally read a partner registration's status before the transaction, then updated the row by registration ID alone.
- Two office users could therefore make decisions from the same stale status. For example, approval and decline could both pass the pending-status checks, with the last write determining the final registration state even though the first action may already have changed the linked user account and role.
- Audit events recorded the decision but did not prevent a stale decision from overwriting a newer one.

Correction:
- The approval, decline and suspension updates now include the previously read status in the database `WHERE` clause and require a returned row. If another decision has changed the registration first, the transaction fails and rolls back related account/role changes.
- The user receives a refresh-and-retry message rather than a false success.
- Add concurrent decision tests covering approve-vs-decline, approve-vs-suspend, duplicate approval and stale status handling. Run against an isolated test database; no production partner records were changed.

### F-025 — Partner suspension was not enforced consistently across authenticated endpoints
**Severity:** High (partner access-control enforcement)  
**Status:** Central authorization correction implemented on the isolated feature branch; route and integration tests outstanding

Evidence:
- `src/lib/partner-actions.ts`, `getPartnerWorkspaceData`, checks that the user is a partner with the referral-view permission, but did not require the latest partner registration to remain Approved before returning the workspace. It hid referral rows for non-Approved registrations but still returned other partner workspace data.
- `src/lib/directory-actions.ts`, `searchMyRecords`, authorises partner searches by account type and permission and does not independently check the partner registration lifecycle status.
- `decidePartnerRegistration`, when suspending a partner, changes the registration status but leaves the Oxford user account active. Consequently, endpoint-specific checks were inconsistent: intake creation and partner document upload required an Approved registration, while other authenticated partner endpoints relied only on the active account and role.
- The source review found no single central partner-registration gate in the authorization snapshot before this correction.

Impact:
- A suspended partner could retain access to some authenticated partner features and referral-related information even though new intake creation and document uploads were blocked. The effective suspension boundary depended on which endpoint was called.

Correction:
- `src/lib/auth.ts` now checks the latest partner registration for partner accounts and marks the authorization snapshot blocked unless that registration is Approved. Protected routes and server functions that rely on this authoritative snapshot therefore fail closed consistently.
- `src/lib/enquiry-actions.ts` now prevents an already registered account from creating another pending/approved/suspended partner registration. A declined registration may be resubmitted, consistent with the existing approval workflow.
- `src/lib/partner-actions.ts` already has compare-and-swap status updates from F-024, preventing concurrent lifecycle decisions from silently overwriting one another.
- Add tests for approved, pending, declined, suspended and reinstated partner accounts across the workspace, search, intake and document endpoints. Confirm a declined customer account can submit a fresh registration and an approved partner cannot create a duplicate. Full test execution remains outstanding.

### F-026 — Partner referral attribution is not protected by a database uniqueness constraint
**Severity:** High (partner attribution and commission integrity)  
**Status:** Application-level serialization added for office linking; database invariant and duplicate-data preflight remain outstanding

Evidence:
- `db/schema.ts`, `referrals`, defines ordinary indexes on referral code and partner user but no unique index on non-null `application_id`.
- Three source paths create referral rows: customer application submission, office-intake claim, and `src/lib/partner-link-actions.ts` for linking an existing application to a merchant partner.
- `linkMerchantPartnerToApplication` previously checked for an existing referral and then inserted one without locking the parent application row. Concurrent office requests could both observe no referral and assign different partners to the same application.
- The referral is used for partner reporting and commercial attribution, so duplicate rows can make ownership and downstream commission reconciliation ambiguous.

Correction and required follow-up:
- `src/lib/partner-link-actions.ts` now locks the target `finance_applications` row with `FOR UPDATE` before checking and inserting the referral. Concurrent office-link requests for the same application are serialised.
- Add a partial unique index on non-null `referrals.application_id` after checking the existing database for duplicates. The migration must fail safely with a clear diagnostic if duplicate rows exist; do not arbitrarily delete or reassign historical partner attribution.
- Verify all referral creation paths remain in the same transaction as application creation/claim and that they cannot create a second referral for an existing application.
- Add concurrency tests for two different partners linking the same application and verify exactly one referral wins. Validate commission/reporting queries against duplicate-free preview data before release.



### F-027 — Partner administration is individual-account-centric; office cannot provision a partner organisation and its users
**Severity:** Critical (partner onboarding, operational scalability and access governance)  
**Status:** Confirmed by source inspection; implementation not started

Evidence:
- `db/schema.ts`, `partner_registrations`, contains one nullable `user_id` foreign key and no first-class partner organisation, branch, membership or partner-user invitation entities.
- `src/lib/partner-actions.ts`, `decidePartnerRegistration`, can approve only a registration already linked to a signed-in user. Approval explicitly fails when `registration.userId` is null; it then converts that individual customer account to the partner account type and assigns the single `partner` role.
- `src/lib/enquiry-actions.ts` requires a verified signed-in Oxford account whose email matches the submitted partner enquiry. The existing public partner intake is therefore not an office-created organisation onboarding workflow.
- `src/components/office/OfficeWorkspaceLive.tsx`, Partners view, exposes approval only for registrations with a linked user. For an unlinked registration it tells staff that the applicant must sign in and submit again. The view has no office action to create a partner organisation, nominate and invite its first administrator, add branches, invite additional partner users or manage their organisation-scoped roles.
- `db/schema.ts` already has generic `auth_challenges` with an `account_invitation` purpose, but source inspection of `src/lib/auth.ts` shows the implemented invitation/activation flow is not yet available for partner accounts. The existing email-verification activation endpoint explicitly activates only invited customer accounts.

Impact:
- OFH cannot onboard a dealer or supplier as an organisation independently of an individual registering themselves.
- A dealer cannot reliably have multiple branches, administrators, sales agents or mobile users operating under one organisation with separate permissions and a common audit trail.
- Staff turnover and role changes are difficult to govern because the partner relationship is effectively tied to one person's account.
- The present design does not satisfy the approved requirement for office-created partner onboarding and partner-assisted customer applications completed onsite.

Required correction:
1. Introduce a first-class partner organisation entity while preserving existing `partner_registrations` rows and referral attribution. Existing registrations need a controlled compatibility mapping; do not repurpose or bulk-rewrite their user IDs.
2. Add partner branches and explicit user-to-organisation memberships, with a nominated organisation administrator and branch-scoped membership where appropriate.
3. Implement an office-controlled create/onboard workflow: create organisation record, capture legal/trading identity and primary contact, select partner type, assign internal owner, record due-diligence checklist/status, create first administrator invitation and audit every action.
4. Implement secure, single-use, time-limited partner invitation acceptance using the existing challenge foundation, with explicit account-type and organisation-membership binding. Never email a password or activate an account merely because an invitation was created.
5. Add partner administrator functions for inviting, disabling and assigning branch/role access to additional staff and mobile sales agents, subject to organisation-scoped permissions. Prevent partner administrators from granting office permissions or crossing organisation boundaries.
6. Keep self-registration as an optional lead/application channel, but make it converge on the same organisation onboarding and approval lifecycle rather than remaining a separate account-conversion path.
7. Support suspension, reinstatement and offboarding at both organisation and individual membership level. Revoke affected sessions and invitations as appropriate; preserve audit history and historical application/referral attribution.
8. Add tests for cross-organisation isolation, first-admin bootstrap, duplicate invitations, expired/replayed invitations, branch access, role escalation, user departure, organisation suspension and legacy partner compatibility.
9. Deliver the office workflow and partner workspace on the responsive cloud application first. The Windows desktop client must use the same central APIs, identity, permissions and records; it must not create a separate local partner database.

Release gate:
- No production schema migration or partner-account conversion until a reviewed migration plan has been tested against a copy of production data and all legacy referral and commercial-terms relationships have been reconciled.
- Do not treat an office-created pending organisation as an approved partner or permit referral, customer-data or document access until the applicable checks and approvals are complete.



The relational design and safe legacy-attribution policy are specified in [`docs/PARTNER_ORGANISATION_AND_ASSISTED_ORIGINATION_DATA_MODEL.md`](PARTNER_ORGANISATION_AND_ASSISTED_ORIGINATION_DATA_MODEL.md).
### F-028 — Partner-assisted intake cannot complete a customer application onsite
**Severity:** Critical (core partner sales workflow / application origination)  
**Status:** Confirmed source gap; implementation not started

Evidence:
- `src/lib/office-intake-actions.ts`, `createPartnerApplicantIntake`, creates an `application_intakes` row containing only the applicant contact envelope, applicant type, finance category and catalogue asset, then queues an email invitation for the applicant to claim the intake.
- The same module's `requireIntakePartner` authorises only an approved partner account and `createPartnerApplicantIntake` is explicitly documented as creating a minimal starter intake.
- `src/components/partner/PartnerReferralStarter.tsx` describes the process as a starter record and explicitly tells the partner that the applicant must use their own account, verify their email and complete the protected application themselves. The UI does not offer a partner-assisted full application mode.
- `src/lib/application-actions.ts`, `submitFinanceApplication`, requires an active authenticated customer account with `own_applications.create`, verifies the session identity, requires the form email to match that identity, and records the submission against the authenticated customer. A partner user cannot use this endpoint to complete an application on behalf of a customer.
- `db/schema.ts`, `application_intakes`, currently constrains intake status to `pending_invitation`, `invitation_sent`, `claimed`, `expired` or `revoked`; a claimed row must already have a customer and application ID. There is no assisted-draft/awaiting-customer-confirmation state in this existing intake lifecycle. The separate `finance_applications` table is customer-owned (`customer_id` is required) and has no explicit origin-channel, partner-organisation, branch or agent-membership columns in its current definition.
- The full application wizard collects identity, address, employment or business, financial, asset and consent information, but the current partner portal has no delegated customer session, customer co-sign/confirmation stage, onsite identity/authority verification workflow or separate partner-agent actor attribution.

Impact:
- A dealer or partner sales agent can introduce a lead but cannot start and complete the customer's full application onsite as required.
- The customer must independently create an account, verify email and complete the application later. This adds friction and excludes assisted applicants who need help or do not have immediate access to email or a suitable device.
- Simply allowing a partner to call the customer-only submission endpoint or reusing partner credentials would undermine customer ownership, consent and audit integrity.

Required correction:
1. Add an explicit application-origin mode: customer self-service, office-assisted, or partner-assisted. Persist the originating organisation, branch, partner user/agent and channel separately from the customer/applicant identity.
2. Provide a partner-assisted application workspace that can capture the full application with the customer present, without granting the partner unrestricted access to customer accounts or allowing the partner to impersonate the customer.
3. Implement an applicant authority and confirmation stage. The customer must review the information, receive clear privacy/credit-check/provider-sharing disclosures, give the required consents, and personally confirm/sign the application using an independently verifiable method appropriate to the final legal/compliance design. A partner checkbox alone is not customer consent.
4. Separate the partner agent's authenticated identity and actions from the applicant's identity and declarations. Record who entered each section, who reviewed it, what the customer confirmed, consent wording/version, timestamps, and relevant request/session evidence. Do not treat IP address or user-agent as proof of identity.
5. Support a safe save-and-resume process when customer confirmation is not immediately available. Until customer confirmation is complete, the record must remain a clearly marked assisted draft and must not be treated as a submitted application or sent to a funder.
6. Enforce organisation, branch and agent scope server-side for every read, edit, upload and submit operation. A partner must not view other partners' applications or access private customer documents unless explicitly authorised for that application and purpose.
7. Preserve the existing customer self-service flow and office intake flow. Reuse shared validation and application services where appropriate, but do not weaken the customer-only submission boundary to make partner-assisted intake work.
8. Add end-to-end tests for customer present/absent, consent declined, expired confirmation, agent switching, branch boundary, organisation boundary, duplicate submission, document access, audit attribution and customer withdrawal/correction.
9. Implement the cloud assisted flow first; the Windows desktop client must consume the same secure server APIs and central application records.

Release gate:
- The partner may prepare and assist with an application, but cannot assert customer consent or submit on the customer's behalf without the approved customer confirmation mechanism.
- No live customer PII collection or production submission should be enabled until the workflow, security model, consent wording and South African compliance requirements have been reviewed and tested.



The relational design and safe legacy-attribution policy are specified in [`docs/PARTNER_ORGANISATION_AND_ASSISTED_ORIGINATION_DATA_MODEL.md`](PARTNER_ORGANISATION_AND_ASSISTED_ORIGINATION_DATA_MODEL.md).
### F-029 — Partner attribution and commercial records are anchored to individual users or registrations, not a durable partner organisation
**Severity:** High (partner scale, attribution integrity, finance and commission administration)  
**Status:** Confirmed by schema inspection; migration design required

Evidence:
- `db/schema.ts`, `referrals`, stores `partner_user_id` as the required partner identity and has no partner organisation or branch reference.
- `db/schema.ts`, `settlement_records` and `settlement_adjustments`, store `partner_user_id` as the payee/attribution identity. Settlement records also snapshot the partner business name and retain a `partner_registration_id`.
- `db/schema.ts`, `partner_commercial_terms`, attaches each version of commercial terms to one `partner_registration_id`, rather than to a durable organisation identity.
- `application_intakes` links to `partner_registration_id`, while the current partner workspace and referral queries use the individual authenticated user.
- This is consistent with the existing single-user partner design, but it is not sufficient for the required multi-branch organisation with multiple administrators and sales agents.

Impact:
- A single dealership or supplier with several agents can be represented as several individual partner identities rather than one organisation with accountable users and branches.
- Attribution, commercial terms, payout visibility, adjustments and reporting can become fragmented when the primary contact changes or when additional agents are added.
- A future organisation model cannot safely be implemented by changing existing foreign keys in place: historical settlements and referral attribution must remain auditable and must not silently move to a different person or entity.
- Partner-level reporting and payout controls need a clear distinction between the organisation that earned the referral, the branch/agent who originated it, the authorised payee, and the individual who performed each action.

Required correction:
1. Introduce a durable partner organisation identity and explicit branch and membership identities.
2. Add organisation and, where relevant, branch/agent attribution to new referrals, assisted intakes, applications and future settlement records. Keep the originating agent as a separate audit dimension.
3. Define one approved commercial-terms owner (normally the organisation), with versioned terms and explicit effective dates; do not infer terms from whichever agent happens to be logged in.
4. Define the payee model explicitly: organisation payee by default, with any exceptional individual payee requiring separately authorised and documented configuration.
5. Preserve existing `partner_user_id`, `partner_registration_id`, referral codes, settlement snapshots and adjustment links for historical records. Backfill an organisation mapping only after data-quality checks and reconciliation; never rewrite historical payee snapshots or silently reassign a settlement.
6. Make partner statements and reporting organisation-scoped while retaining agent/branch drill-down for authorised office staff.
7. Add tests covering multiple agents, multiple branches, staff departure, primary-admin replacement, referral attribution, commercial-terms versioning, settlement ownership, corrections and historical reporting.

Release gate:
- Do not change or reinterpret historical referral, settlement or adjustment ownership during the migration.
- No new organisation-level payout or commercial-terms processing until the payee model, permissions, reconciliation and audit trail have been tested against isolated representative data.



The relational design and safe legacy-attribution policy are specified in [`docs/PARTNER_ORGANISATION_AND_ASSISTED_ORIGINATION_DATA_MODEL.md`](PARTNER_ORGANISATION_AND_ASSISTED_ORIGINATION_DATA_MODEL.md).
### F-030 — Legacy database entry point remains adapter-bound; Cloudflare runtime relies on a Vite resolution boundary
**Severity:** High (build reproducibility and database-adapter isolation)  
**Status:** Default build selection corrected; Cloudflare database bundle still requires build-artifact verification

Evidence:
- `db/index.ts` imports `drizzle-orm/netlify-db` and exports a database client created with the Netlify Database adapter.
- `db/cloudflare.ts` defines the Cloudflare Hyperdrive-backed PostgreSQL connection using the `HYPERDRIVE` Worker binding.
- `src/lib/auth.ts` dynamically imports `../../db/index` for authentication operations.
- Unlike the root Vite configuration, `vite.cloudflare.config.ts` defines a pre-resolution plugin named `cloudflare-database-runtime-boundary`. For server-side imports of `../../db` and `../../db/index`, it redirects resolution to `db/cloudflare.ts`; for client-side imports it redirects to `src/lib/db-client-stub.ts`.
- Therefore, the inspected Cloudflare-specific build has an explicit mechanism intended to prevent the legacy Netlify adapter from entering its runtime graph. The prior claim that Cloudflare authentication necessarily uses the Netlify adapter was too strong and is corrected here.
- The default `dev` and `build` scripts now explicitly invoke `vite.cloudflare.config.ts`; root `vite.config.ts` re-exports that same Cloudflare configuration. The Netlify Vite plugin is no longer imported by the default build path.
- Drizzle's root configuration previously directed generated migrations to `./netlify/database/migrations`; this feature-branch correction now directs new generation to `./db/migrations`. The historical `netlify/database/migrations` SQL archive remains untouched.

Impact:
- The Cloudflare configuration may route imports correctly, but this has not yet been proven by a successful build and inspection of the generated Worker bundle.
- The legacy database adapter remains present in `db/index.ts` and dependency metadata; static and bundle-level guards are still required.
- The current Vite plugin boundary is a critical compatibility mechanism: changing import paths or plugin order without tests could bypass it.
- The output-path coupling is corrected on this feature branch. Migration execution, baseline reconciliation and CI verification remain separate unresolved controls.

Required correction:
1. Keep Cloudflare as the explicit default on this feature branch, then prove it with a successful build and isolated Preview runtime acceptance before treating the default as release-ready.
2. Preserve and test the Cloudflare database-resolution boundary, or replace it with explicit imports and a static architecture guard.
3. Inspect the generated Cloudflare Worker bundle to verify that `drizzle-orm/netlify-db` is absent and Hyperdrive-backed `db/cloudflare.ts` is present.
4. Inventory all database import forms and verify client-side imports resolve to the safe stub.
5. Keep new Drizzle generation under `./db/migrations`; preserve the historical M2–M27 SQL files under their existing archive path. Do not run a migration generator or apply SQL until the baseline and runner controls are accepted.
6. Add CI checks for the Cloudflare build, import-boundary integrity and migration-path policy.
7. Test against isolated Preview infrastructure; do not change production bindings or database URLs as part of this work.


### F-031 — No Windows desktop client or installer pipeline exists in the repository
**Severity:** High (required partner and office delivery channel)  
**Status:** Confirmed source-tree gap; no desktop implementation or packaging has been built

Evidence:
- A recursive inventory of the current feature-branch tree found no Tauri, Electron, Wails or other desktop shell configuration, source tree, Windows packaging configuration, installer workflow or EXE artefact.
- `docs/DUAL_CLIENT_AND_ASSISTED_INTAKE_SPEC.md` explicitly records the desktop client as a design requirement and states that the implementation technology has not yet been selected.
- The required shared-system acceptance tests (browser-to-desktop continuation, desktop-to-browser continuation, cross-client revocation and shared-record conflict handling) have no desktop implementation to execute.

Impact:
- Partners and Oxford office staff currently have no repository-backed Windows desktop application. The responsive cloud portal alone does not satisfy the requested desktop EXE requirement.
- Selecting a desktop shell without checking the existing cookie/session model, Cloudflare Worker API, Windows signing and update distribution could introduce a second identity store, insecure token persistence or unnecessary paid dependencies.

Required correction:
1. Evaluate an R0 desktop shell, including Tauri, against the existing Cloudflare session/API architecture and supported Windows versions.
2. Keep the Cloudflare application and Neon database authoritative; desktop must not introduce a separate application database or manual synchronisation.
3. Implement secure login/session handling, account revocation, file selection/upload, printing/PDF and support diagnostics without persisting applicant PII or tokens in unencrypted local storage.
4. Establish reproducible Windows x64 build, signing, installation, upgrade, rollback and uninstall procedures. Do not promise offline intake without a separate approved threat model.
5. Test the same customer, partner, branch, agent and office permissions through browser and desktop clients before release.

### F-032 — No tracked, reproducible Cloudflare migration execution and history mechanism identified
**Severity:** High (database change safety and recovery)  
**Status:** Schema fingerprint verified against isolated Preview; no migration ledger or repeatable runner exists

Control design and evidence are recorded in [`docs/DATABASE_MIGRATION_CONTROL_PLAN.md`](DATABASE_MIGRATION_CONTROL_PLAN.md). The tracked fingerprint is `scripts/db/preview-schema-fingerprint.sql`; all 25 checks passed on the isolated Preview branch.

Evidence:
- The repository contains historical SQL files M2–M27 under `netlify/database/migrations`, plus a separate Supabase private-storage migration.
- The root Drizzle configuration only defines schema generation output; no tracked Drizzle migration journal, Cloudflare migration runner, ordered migration manifest, checksum ledger or documented repeatable apply/rollback command was identified in the recursive feature-branch tree.
- The project scripts expose `db:generate` but no Cloudflare database migration apply/status/verify command.
- A read-only catalog query against the isolated Neon Preview branch `br-autumn-rain-bgtzmfh8` (`oxford_finance_hub`) returned no non-system tables with names matching migration, drizzle or journal. The M27 deployment note records a manually applied transaction to this isolated branch, but no corresponding migration ledger table was found.
- Added `scripts/db/preview-schema-fingerprint.sql`, a read-only schema sentinel check. Executed that exact tracked file against the isolated Preview branch: all 25 checks passed, covering M2, M4, M5, M8–M27. This confirms the expected structural and selected seed sentinels are present; it does not prove the historical files ran in order, prove their checksums, or provide a migration history.

Impact:
- Future partner-organisation, branch, membership and assisted-intake schema changes cannot safely rely on generated SQL alone. Without an authoritative applied-migration ledger and repeatable runner, operators may reapply, skip or misorder schema changes.
- Moving historical SQL files or generating new migrations into a different folder before reconciling the live database history could create drift or duplicate DDL.

Required correction:
1. Retain the verified schema fingerprint as the Preview baseline evidence, then reconcile historical SQL file checksums and migration provenance before creating an explicit baseline attestation; do not inspect or mutate production.
2. Define an ordered, checksummed Cloudflare/Neon migration manifest and a repeatable, transactional Preview-only apply/status/verify process.
3. Preserve the historical SQL files and record any legacy naming/path transition without changing their contents.
4. Add forward-only migration tests, schema-diff checks, duplicate-application protection and a documented backup/restore checkpoint before any new schema migration.
5. Do not create or apply M28, or any production migration, until the ledger is reconciled and the migration process passes isolated Preview acceptance.

### F-033 — Cloudflare database client lifecycle: source pattern aligns with current Hyperdrive guidance
**Severity:** Low (runtime load evidence remains outstanding)  
**Status:** The original source-level concern is withdrawn; implementation follows the documented request-scoped client pattern.

Evidence:
- `db/cloudflare.ts` creates a new `postgres()` client on the first database operation for each Request object and caches the Drizzle wrapper in a `WeakMap<Request, ...>`. The client is not shared across requests.
- Client options include `max: 5`, `fetch_types: false` and `prepare: true`.
- `wrangler.jsonc` enables `nodejs_compat` and sets compatibility date `2026-11-24`.
- Current Cloudflare Hyperdrive documentation recommends creating a new database client inside each Worker request handler, explains that the client is automatically garbage-collected when the request ends, and says explicit `client.end()` is not required. It warns against global clients reused across requests.
- Cloudflare's Postgres.js guidance specifically supports `max: 5`, `fetch_types: false` and prepared statements (`prepare: true`); Postgres.js 3.4.5 or later is required. The lockfile currently resolves `postgres@3.4.7`.
- The source therefore follows the documented lifecycle and driver settings. The prior concern that independent request-scoped clients necessarily create an unsafe persistent pool was not supported by the current Cloudflare guidance.

Remaining verification:
1. Run a Cloudflare Worker Preview smoke/load test with concurrent requests, slow queries, request completion and isolate reuse; capture errors and latency.
2. Confirm the built Worker uses the intended Hyperdrive binding and that the resolved Postgres.js version remains compatible.
3. Do not change production database bindings or production runtime as part of this investigation.

Migration-source inventory: `docs/LEGACY_SQL_MIGRATION_INVENTORY.md` records all 28 historical SQL files and Git blob object IDs. They are not SHA-256 checksums or evidence of database application. Representative inspection confirms mixed transaction styles and dollar-quoted SQL; naive semicolon splitting and blind transaction wrapping are unsafe.


### F-034 — Access-control seed command bypasses the Cloudflare database boundary
**Severity:** High (operational tooling can target the wrong adapter or fail at runtime)  
**Status:** Immediate fail-closed mitigation implemented on the isolated feature branch; no seed command or database connection executed. A safe replacement runner is not yet implemented.

Evidence:
- The former command used `pnpm dlx tsx scripts/seed-access-control.ts`. It has been replaced on this branch with a fail-closed Node guard that exits non-zero without opening a database connection.
- The former command used unpinned `pnpm dlx tsx`, outside the committed lockfile. That command is no longer exposed.
- The unsafe standalone seed implementation has been removed from the active script path. The fail-closed replacement is `scripts/seed-access-control-disabled.mjs`.
- `db/index.ts` instantiates Drizzle with `drizzle-orm/netlify-db`.
- The Cloudflare Vite plugin boundary redirects database imports only during Vite module resolution. The removed standalone script bypassed that boundary.
- The removed implementation was an operational write path: it upserted permissions, system roles and finance products, and replaced role-permission mappings for system roles. The replacement guard performs none of those operations.

Impact:
- The former advertised seed command did not use the Cloudflare Hyperdrive adapter and could fail under the current Cloudflare-first architecture.
- The former script's implicit database import did not establish or verify its target database.
- The app's Cloudflare build boundary does not make standalone Node scripts Cloudflare-compatible.

Required correction:
1. Implement a reviewed, explicit-target Preview-only seed runner or a dedicated Cloudflare-compatible administrative operation. The current guard is a temporary disablement, not a replacement seeding implementation.
2. Require an explicit target identifier and fail closed unless the target is an approved disposable/Preview database. Never infer Production from ambient credentials.
3. Add dry-run/status output, idempotency tests, role-permission preservation tests and a safety test proving the command cannot connect to Production without a separate explicit release procedure.
4. Do not run the existing seed command or change any database until its connection target and guardrails have been implemented and verified.
5. Inventory and retire the unused `src/types/netlify-identity.d.ts` declaration and `@netlify/identity` dependency only after confirming no runtime or type references remain.



## 31 December 2026 — targeted source reinspection

This note records a targeted reinspection of the active Cloudflare runtime boundary and the current partner-administration entry points. It is source evidence only; no build, test, database operation or deployment was performed in this pass.

### Cloudflare database resolution — F-030

- src/lib/auth.ts uses a literal dynamic import of ../../db/index for authentication database operations.
- src/lib/partner-actions.ts, src/lib/admin-actions.ts and src/lib/office-actions.ts import the database through ../../db.
- The Cloudflare Vite resolver explicitly handles both ../../db and ../../db/index. Its server branch targets db/cloudflare.ts and its client branch targets src/lib/db-client-stub.ts. The source forms inspected therefore match the resolver's two explicit patterns.
- db/index.ts still imports drizzle-orm/netlify-db. The package manifest still declares @netlify/database, @netlify/identity and @netlify/vite-plugin-tanstack-start. The latter is not imported by the default Cloudflare Vite config, but remains installed as a development dependency.
- src/types/netlify-identity.d.ts remains in the tree. Its declarations describe window.netlifyIdentity. A complete, authoritative reference inventory has not yet been established; GitHub code-search returned no matches, but its index completeness was not established. Do not remove the declaration or identity package solely on that search result.
- No generated Cloudflare Worker bundle was available in this source inspection. The absence of the Netlify adapter from the built runtime remains unverified.

### Office-created partner onboarding — F-027

- src/lib/partner-actions.ts currently exports partner workspace retrieval, registration decision, and supporting-document permission operations. It has no office action to create a partner organisation, branch, membership or first administrator.
- src/lib/office-actions.ts exposes the office workspace and application/case operations; the inspected partner list is read-only registration data.
- src/lib/admin-actions.ts manages users, role assignments, custom roles, permission overrides and suspensions. It does not create a partner organisation or bind an invited first administrator to one.
- The current approval path still requires a registration linked to an existing signed-in applicant account. It cannot satisfy the requested office-created partner organisation and first-admin invitation workflow.

### Verification boundary

This reinspection confirms the source-level gaps and the exact Cloudflare resolver patterns, but it does not establish successful resolution, build output, runtime database connectivity or end-to-end behaviour. The next safe technical gate remains a successful local/CI Cloudflare build plus a bundle assertion that the Worker contains the Hyperdrive adapter and excludes drizzle-orm/netlify-db, followed by isolated Preview smoke tests. No production database or deployment was touched.


## 31 December 2026 — provider decision retention reinspection

- Commit 1dfb0327971d69c8c9db44c4b442e363d5acf3b2 changes `updateApplicationStatus` so a recorded finance-provider decision is retained when the application moves to a later operational status, including closure. This corrects the prior behaviour that cleared the decision whenever the new status was not `Provider decision received`.
- The write remains guarded by the previously read application status in the UPDATE predicate and returns a conflict error if another update wins.
- The existing `application-status-transitions.test.ts` covers allowed and rejected status transitions only. It does not test persistence of `providerDecision`, notification side effects, or the audit-event payload. A regression test for decision retention is still required.
- GitHub Actions run 52904791675 for commit 1dfb0327971d69c8c9db44c4b442e363d5acf3b2 completed as failure, but its job record has no steps or log URL. The earlier run for commit 174fd8bf9b5b305ae554561dcbe4bdcc6ce846c5 likewise exposes no step summaries. These results do not establish that the test/build steps ran or failed; application validation remains unverified.
- Cloudflare's Workers Builds check for commit 174fd8bf9b5b305ae554561dcbe4bdcc6ce846c5 also reports failure without a diagnostic annotation in the retrieved check summary. Its cause is unknown and must not be attributed to application code without build logs.

Required follow-up:
1. Add regression coverage proving that an existing provider decision survives the transition from `Provider decision received` to `Closed` and is not overwritten by a missing optional input.
2. Add coverage proving that the provider decision is set on the initial `Provider decision received` transition and that the audit event records the preserved value.
3. Obtain actionable Cloudflare build and GitHub Actions logs before classifying either failure as an application defect.
4. Do not deploy or merge based on source inspection alone.


## 31 December 2026 — provider decision regression correction

- Added pure domain helper `resolveProviderDecision` in `src/lib/domain.ts` and routed `updateApplicationStatus` through it in `src/lib/office-actions.ts`.
- Added unit cases in `src/lib/application-status-transitions.test.ts` covering retention of approved, declined and withdrawn outcomes on closure; missing replacement input; recording a new outcome at the provider-decision stage; and not creating an outcome during earlier operational stages.
- Source files were fetched again after the changes. The helper exists, the office action uses it, and the previous inline decision expression is absent.
- These are source-level test additions only. The test suite has not been executed. They do not yet exercise the database transaction, notification queue or persisted audit-event payload; integration coverage for those effects remains outstanding.
- The earlier statement that no provider-decision regression test existed is superseded by these additions. Build/test execution and CI diagnostics remain release gates.


## 31 December 2026 — settlement adjustment concurrency correction

Finding:
- `recordSettlementAdjustment` previously read the immutable settlement and its existing adjustment rows before opening the transaction that inserted a new adjustment.
- Two concurrent requests could both calculate from the same pre-adjustment state. In particular, a correction and reversal could race: the reversal might calculate against the original settlement rather than the corrected effective balance.
- The unique indexes prevent duplicate correction or reversal types, but do not by themselves serialise a correction against a reversal because the two types have separate partial unique indexes.

Correction:
- The action now opens one transaction, locks the parent settlement row with `FOR UPDATE`, reads the adjustment history only after obtaining that lock, calculates the delta from the locked/current history, and inserts both the immutable adjustment and audit event in that same transaction.
- Added a unit test proving that a reversal after a correction offsets the corrected effective balance.
- The existing sequence tests continue to cover one correction followed by one reversal and reject duplicate or out-of-order adjustments.

Verification boundary:
- Source changes were fetched and committed. The tests have not been executed, and no concurrent database integration test has yet been run. Confirm Drizzle-generated SQL and transaction behaviour in a disposable Preview database before production release. No database schema or production data was changed.


## 31 December 2026 — partner payout adjustment scope correction

Finding:
- The partner payout loader previously fetched only the latest 500 adjustment rows for the partner, then aggregated those rows across all settlements.
- Confirmed payouts are independently limited to the latest 250 settlements. With sufficiently many older adjustments, the 500-row adjustment limit could exclude an adjustment belonging to a settlement still displayed in the 250-row payout list, causing the displayed net payout to be wrong.

Correction:
- The loader now fetches the 250 displayed confirmed settlements first.
- It then retrieves adjustments only for those settlement IDs and the signed-in partner, with no unrelated historical adjustment rows competing for the result limit.
- The empty-settlement case skips the adjustment query.
- This retains partner-level isolation and keeps Oxford fee components out of the partner response.

Verification boundary:
- The source update is committed. It has not been typechecked or exercised against Preview data. Add a regression/integration case with more than 500 older adjustment rows and a recent displayed settlement before release.


## 31 December 2026 — applicant invitation outbox atomicity correction

Finding:
- Office-created and partner-created applicant intakes previously inserted a queued email notification and then updated the intake status in separate database operations.
- If notification insertion succeeded but the status update failed, the catch path reset the intake to `pending_invitation` even though a queued notification already existed. A retry could queue a duplicate invitation. The audit event was also inserted separately, so the caller could receive an error after the invitation and status had already been committed.

Correction:
- Both creation paths now insert the encrypted notification payload, transition the intake to `invitation_sent`, and insert the corresponding audit event inside one database transaction.
- A failure rolls back all three operations together; the previously non-transactional helper and reset-to-pending catch path were removed.
- The existing resend path already performs its token rotation, notification insertion, status transition and audit event in one transaction.

Verification boundary:
- Source was fetched after the edits; the obsolete helper is absent and the create paths use transactional notification/audit writes.
- No automated tests or typecheck have run. Add a transaction rollback/failure-injection test and verify the notification worker's retry/idempotency behaviour before production release. Existing intake creation row is still created before the outbox transaction; if that transaction fails, it remains pending and can be safely retried/resubmitted by an office user.


## 31 December 2026 — transactional email duplicate-delivery protection

Finding:
- The notification worker previously included the Brevo API call, the notification `sent` update and the audit-event insert in one catch boundary. If Brevo accepted the email but the audit insert failed, the catch path could mark the row `failed`, allowing a duplicate send.
- A timed-out worker's stale `processing` row was automatically changed to `failed`, even though provider acceptance may have occurred before the timeout.
- A network exception after request dispatch has an ambiguous outcome; treating it as a normal retryable failure risks sending the same customer invitation or status email twice.

Correction:
- Every Brevo transactional email now carries a stable UUID idempotency key derived from its notification row ID. Brevo documents a 30-minute idempotency window for transactional email requests. <https://developers.brevo.com/docs/heterogenous-versions-batch-emails>
- A successful provider response is persisted as `sent` before audit logging. An audit failure no longer changes the notification delivery state.
- A provider/network outcome that cannot be confirmed, a 5xx response, or a stale `processing` row is marked `delivery_unknown`; this state is excluded from the automatic `queued`/`failed` retry query.
- Explicit 4xx provider rejections remain in the bounded retry path; the existing five-attempt backoff still applies.

Operational limitation:
- `delivery_unknown` currently requires provider-side reconciliation. The server-side queue data action returns the status, but the repository contains no dedicated notification-management route or controlled office reconciliation action. Both the operational UI and audited reconciliation workflow are still required. Do not manually reset these rows without checking Brevo.
- The provider's 30-minute idempotency window does not establish permanent exactly-once delivery. It is an additional duplicate guard, not a replacement for reconciliation.

Verification boundary:
- Updated source was fetched again and confirms the stable idempotency key, no automatic retry of `delivery_unknown`, separate sent-state persistence and isolated audit handling.
- No email was sent, no provider credentials were used, and no database rows were changed by this source edit.
- Automated tests, typecheck, and Preview failure-injection tests remain outstanding.


### F-035 — notification operations and ambiguous-delivery reconciliation (partially implemented)
- Severity: High for customer communication operations.
- Source correction: the repository already had a Notifications view inside `OfficeWorkspaceLive`, permission-gated by `notifications.view`, with a queue list and a `notifications.manage`-gated bulk processing action. The earlier statement that no notification-management interface existed was incorrect; this entry records the actual remaining defects.
- Original gaps: the existing view had no status filter, no row-level resolution for `delivery_unknown`, and no audited provider reconciliation path. The queue response intentionally omitted notification payloads and recipient addresses.
- Implementation on the feature branch:
  - Added a status filter and per-row notification UUID reference to the existing office Notifications view.
  - Added explicit `confirmed_delivered` and `confirmed_not_accepted` reconciliation actions. Both require a provider reference and a reason of at least 15 characters.
  - Server-side reconciliation requires `notifications.manage`, conditionally updates only an email row currently in `delivery_unknown`, and writes the operator, outcome, provider reference, reason, template and attempt count to the audit log in the same database transaction.
  - A confirmed delivery is marked `sent` and is not retried. A confirmed non-acceptance returns the original notification to `queued`; it is blocked when the automatic five-attempt limit has been reached. The original notification UUID is preserved.
- Remaining gaps: provider message IDs returned by Brevo are not yet persisted in a dedicated column or surfaced in the queue; queue history is still limited to the latest 100 records; there is no per-notification attempt timeline or provider webhook/status sync. The operator must check Brevo and enter a provider reference manually before reconciliation.
- Guardrails: queue listings do not return raw payloads, invitation tokens, decrypted applicant PII, document contents or API secrets. Never requeue an ambiguous outcome until Brevo has been checked and non-acceptance confirmed.
- Verification boundary: source edits are committed, but typecheck, tests, UI verification, permission tests, concurrency tests and Preview failure-injection tests have not yet been run. No email was sent and no database rows were changed by these edits.
- Status: initial UI and audited manual reconciliation implemented on the feature branch; verification and remaining provider integration work outstanding.
