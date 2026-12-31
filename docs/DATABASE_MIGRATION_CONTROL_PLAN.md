# OFH V3 database migration control plan

**Status:** Design and read-only Preview evidence only. No migration ledger has been created and no schema has been changed by this plan.

## 1. Current evidence

Target inspected read-only:

- Neon project: `odd-field-47093538`
- Isolated branch: `cloudflare-preview` (`br-autumn-rain-bgtzmfh8`)
- Database: `oxford_finance_hub`
- Parent branch: `br-noisy-dream-bgrmei47`

The branch contains 44 application tables in the `public` schema, plus database functions and triggers. It includes the expected Cloudflare authentication tables and the finance, partner, referral, settlement, permission and audit domains.

The tracked read-only query `scripts/db/preview-schema-fingerprint.sql` was executed against this exact branch. All 25 sentinel checks passed. They cover the expected structural/selected seed markers from M2, M4, M5, M8–M27, including:

- core application and account tables;
- reusable referral codes and append-only history triggers;
- partner self-service permissions;
- finance catalogue seeds and asset catalogue;
- office applicant intake;
- immutable settlements, adjustments and validation;
- concurrent document cap enforcement;
- credit assessment reports, transaction evidence and configurable rules;
- encrypted applicant identity envelope;
- restricted directory permissions and identity index;
- support phone search;
- Cloudflare-native credentials, sessions and challenges.

A read-only search of the non-system database tables found no table whose name indicates a migration journal, migration ledger or Drizzle history. The repository also has no tracked Drizzle journal or Cloudflare migration runner. The historical M2–M27 SQL files are still present under `netlify/database/migrations`; the folder is historical source lineage, not an instruction to use Netlify.

An aggregate-only Preview query found zero rows in `partner_registrations`, `referrals`, `partner_commercial_terms`, `settlement_records`, `settlement_adjustments`, and partner-linked `application_intakes`. It also found no partner registration linked to a user and no duplicate registration-user mappings. These are facts about this isolated Preview branch only; they do not describe production. The Preview branch therefore cannot validate a historical partner-data backfill with representative live records.

### What this proves — and what it does not

The fingerprint proves the expected sentinels exist in the isolated Preview schema at the time of inspection. It does **not** prove:

- that every historical migration was applied in the exact file order;
- that every historical SQL file has the same checksum as the file originally applied;
- that every data-seeding statement ran or that current seed rows have never been edited;
- that the live schema is an exact match for all of `db/schema.ts`;
- that production has the same schema.

Do not invent migration history or label an unverified migration as applied.

## 2. Historical migration preservation

1. Treat the M2–M27 SQL files and the separate private-storage migration as immutable historical artefacts.
2. Generate a SHA-256 manifest from the exact tracked files and commit it alongside the migration-control work.
3. Do not rewrite, reorder, delete or bulk-relocate the historical SQL files as part of the first implementation.
4. Keep the old folder name only as a legacy archive path. No Netlify runtime, CLI, hosting or deployment is to be used.
5. For a genuinely empty database, replay the historical bootstrap sequence in documented dependency order, with per-migration transactional recording. Existing non-empty databases require a separately verified baseline-adoption process instead.

## 3. Target migration ledger

Introduce an Oxford-owned migration ledger in the database, separate from customer and application tables. It must record at least:

- immutable migration identifier;
- SHA-256 checksum of the exact SQL payload;
- migration format/version;
- application timestamp;
- deployment/environment identifier;
- source Git commit;
- execution duration and result;
- optional baseline attestation metadata.

Required invariants:

- unique migration identifier;
- checksum mismatch for an already-applied identifier is a hard failure;
- a transaction-scoped PostgreSQL advisory lock serialises migration runners;
- schema DDL and the success ledger row commit in the same transaction where PostgreSQL supports transactional DDL;
- failed migrations roll back without a success row;
- migration application is forward-only; recovery uses a reviewed corrective migration, not destructive automatic down-migrations;
- runner refuses an unrecognised database/environment and never targets production by default;
- logs contain migration IDs and outcomes, never connection strings, credentials, applicant PII or row payloads.

## 4. Baseline adoption for the existing Preview database

The Preview database is not empty. It must not replay M2–M27 over its existing schema.

Before recording a baseline:

1. Produce a canonical schema-only inventory of tables, columns, types, nullability, defaults, constraints, indexes, enum labels, functions and triggers.
2. Compare that inventory with the expected M2–M27 result and current Drizzle schema. Investigate every unexplained difference.
3. Generate and review SHA-256 checksums for the tracked historical migration files.
4. Confirm the Preview branch identity and that it is not the production branch.
5. Obtain an explicit review of the baseline evidence.

Only after those checks may a one-time baseline attestation be written. It must identify itself as a **verified legacy baseline**, retain the fingerprint and manifest digest, and must not fabricate individual historical applied timestamps. This operation has not been performed.

## 5. New migrations

- New schema changes must be generated and stored in a Cloudflare/Neon-native path, separate from the legacy archive.
- The Drizzle schema, generated migration, migration ledger and Preview database must be reviewed together.
- Every migration needs a deterministic identifier, immutable checksum, preconditions, postconditions and a safe failure/retry story.
- Test new DDL first on a disposable child branch of the isolated Preview branch. Discard the temporary branch after tests; do not merge it into the Preview parent until the migration has been reviewed.
- Validate forward application, repeat application refusal, checksum mismatch refusal, rollback on failure, lock contention and schema postconditions.
- No M28 has been created or applied.

## 6. Release controls

The migration runner and all new schema migrations must pass automated tests and a successful Cloudflare build before any Preview schema change. The earlier GitHub Actions runner-allocation failure is historical; Cloudflare Workers Builds is now the active CI/CD path. The successful Preview build evidence is recorded in section 13.

Production schema changes, production deployment, DNS changes, secrets changes and live customer data migration remain separate actions requiring explicit approval after Preview acceptance. This document authorises none of them.

## 7. Source inventory and transaction semantics update

The exact 28-file inventory and Git blob object IDs are recorded in [LEGACY_SQL_MIGRATION_INVENTORY.md](LEGACY_SQL_MIGRATION_INVENTORY.md). These Git blob IDs are SHA-1 object identifiers, **not** the required SHA-256 manifest and not proof of database application.

Source inspection has confirmed materially different transaction structures:
- the first M2 core file has no explicit top-level transaction wrapper;
- M27 contains its own `BEGIN` and `COMMIT`;
- M16 contains a dollar-quoted PL/pgSQL function body with internal semicolons.

Consequently, a regex-based semicolon splitter is invalid, and blindly wrapping every historical file in a transaction is unsafe. The migration-runner design must use a PostgreSQL-aware execution strategy and explicitly account for embedded transaction control. No runner has been implemented and no historical SQL has been replayed.

## 8. CI runner allocation evidence

The push validation for source commit `ba8dec74e3cda992e7ec1867aafc7c3390b85255` completed with failure. GitHub created one job, but the job reported `runner_id: 0`, an empty runner name, zero execution steps and a 17-second lifetime. This is an infrastructure/runner allocation failure before dependency installation or application validation; it is not a failing test result. The branch therefore still has no successful Cloudflare build, typecheck, test or lint evidence.



## 9. Read-only Preview catalogue verification — 2026-12-31

Target: Neon project `odd-field-47093538`, isolated branch `cloudflare-preview` (`br-autumn-rain-bgtzmfh8`), database `oxford_finance_hub`.

- [VERIFIED] PostgreSQL 17 Preview branch is ready and is not the default branch.
- [VERIFIED] The public schema contains 43 distinct application tables. The 43 table names declared by `db/schema.ts` match the 43 Preview table names exactly; no table-name-only differences were found.
- [VERIFIED] The Preview catalogue reports 180 constraints, 127 indexes, 20 triggers, 8 public functions and 11 public enum types. These are inventory counts, not proof that every column, index predicate, constraint expression, function and default matches the source declarations.
- [VERIFIED] Key security/application tables were inspected read-only. `application_intakes` has 26 columns including the applicant email fingerprint and encrypted PII envelope; `finance_applications` has 21 columns; `auth_sessions` has 7 columns including `last_seen_at`.
- [VERIFIED] The M16 application-document cap trigger and function are present in Preview. The function locks the parent application row with `FOR UPDATE`, then counts existing documents and rejects inserts at 20.
- [NOT VERIFIED] The Preview branch has no migration ledger table. The presence of M16's trigger does not prove a migration ledger records it or establish Production parity.
- [VERIFIED] A read-only column-name comparison was completed across all 43 tables and 432 columns. The comparison expanded the shared Drizzle `timestamps()` mixin into `created_at` and `updated_at`; there were zero missing or extra column names in Preview relative to `db/schema.ts`.
- [NOT VERIFIED] A complete data-type/nullability/default/constraint-expression/index-definition/function/trigger comparison between all 43 Preview tables and Drizzle source has not yet been completed.
- [NO CHANGE] All queries in this verification were read-only. No migration, DDL, row mutation or Production inspection was performed.

### Migration tooling constraint discovered

The available Neon `prepare_database_migration` helper explicitly splits migration SQL at every semicolon, including semicolons inside strings and function bodies. It is therefore unsafe for the legacy M2–M27 SQL archive, which includes PL/pgSQL bodies and files with their own transaction boundaries. Do not use that helper to apply the legacy migration archive. Use a disposable branch plus a migration executor that preserves SQL file boundaries and understands PostgreSQL transaction semantics, or execute each vetted file as a complete script through a verified PostgreSQL client.


## 10. Preview index and constraint-definition drift — 2026-12-31

A further read-only comparison of the Preview PostgreSQL catalogue with named declarations in `db/schema.ts` found naming and representation differences that must be resolved before using Drizzle-generated migrations as a deployment plan.

### Index observations

- Preview contains 127 indexes in total, including primary-key indexes.
- Four declared Drizzle index names are absent under those exact names in Preview, but corresponding unique indexes exist with different names and the same indexed column: `settlement_records_reference_uq` vs `settlement_records_settlement_reference_key`; `settlement_adjustments_reference_uq` vs `settlement_adjustments_adjustment_reference_key`; `auth_sessions_token_hash_uq` vs `auth_sessions_token_hash_key`; and `auth_challenges_token_hash_uq` vs `auth_challenges_token_hash_key`.
- Three additional Preview indexes were found that are not declared by name in `db/schema.ts`: `finance_applications_asset_type_idx`, `finance_applications_creator_idx` and `settlement_adjustments_settlement_idx`. Their definitions are ordinary btree indexes on `asset_type_id`, `creator_user_id`, and `(settlement_id, created_at)` respectively.
- These are not automatically defects: the renamed unique indexes appear equivalent by key columns, and the additional indexes may support production query patterns. But schema generation could propose unnecessary replacements or omit performance-critical indexes unless the intended source of truth is reconciled.

### Constraint observations

- Several source-declared check constraints exist in Preview under different names but equivalent expressions. Examples include the PBKDF2 algorithm/iteration checks, the two credit-assessment transaction evidence classification checks, and the settlement-adjustment type check.
- The Drizzle source groups several settlement amount validations into one combined check, while Preview has separate per-column checks for the same amount boundaries. Constraint names and granularity therefore differ even where the effective validation appears equivalent.
- Preview also contains checks whose complete source equivalence has not yet been established. No constraints were added, dropped or altered during this review.

### Required migration gate

1. Compare normalized index definitions (table, access method, uniqueness, key columns, expressions and predicates), not just names.
2. Compare check expressions semantically and include foreign-key actions, defaults, nullability, enum labels and function/trigger bodies.
3. Preserve useful Preview-only indexes and stricter constraints unless an explicit, reviewed decision says otherwise.
4. Run Drizzle generation only in a disposable local/Preview worktree and inspect the generated SQL for destructive or redundant index/constraint operations. Do not apply it to the shared Preview branch or Production.

## 11. Complete read-only Drizzle/Preview structural comparison — 2026-12-31

Target: Neon project `odd-field-47093538`, isolated branch `br-autumn-rain-bgtzmfh8`, database `oxford_finance_hub`. The comparison used read-only catalogue queries and a temporary local Vitest exporter for the current `db/schema.ts` metadata.

### Verified source/Preview parity

- [VERIFIED] **Tables and columns:** 43 unique Drizzle tables match the 43 Preview application tables. All 432 columns match by name, SQL type, nullability, default-presence and primary-key membership. The compatibility export alias `financeApplication` is the reason the Drizzle module exposes 44 table-like exports for 43 unique tables.
- [VERIFIED] **Default values:** all 162 defaulted columns in source correspond to 162 Preview defaults. All 162 literal, JSON and SQL-expression defaults were compared; zero mismatches were found.
- [VERIFIED] **Enums:** all 11 Preview enum types and their 43 ordered labels match the domain value lists in `src/lib/domain.ts`.
- [VERIFIED] **Foreign keys:** all 78 source foreign keys match Preview by table, local columns, referenced table/columns, and `ON DELETE` / `ON UPDATE` action. No missing or extra relationships were found.
- [VERIFIED] **Indexes:** the source declares 85 non-primary indexes and Preview has 85 non-primary indexes. All 85 match by table, access method, uniqueness, key columns and partial-index predicate. Four index names differ, but their definitions are equivalent: `settlement_adjustments_reference_uq` / `settlement_adjustments_adjustment_reference_key`; `settlement_records_reference_uq` / `settlement_records_settlement_reference_key`; `auth_sessions_token_hash_uq` / `auth_sessions_token_hash_key`; and `auth_challenges_token_hash_uq` / `auth_challenges_token_hash_key`. Preview has 42 primary-key indexes, giving 127 indexes in total.
- [VERIFIED] **Check constraints:** the source and Preview each now contain 49 checks. A semantic comparison found no missing, extra or different check expressions. Five names differ because the original PostgreSQL names were shortened or renamed; their expressions match. The Drizzle source declarations have been updated to represent the existing Preview checks, including credit-assessment report status/version guards, settlement-adjustment reason length, and the settlement admin-rate non-negative guard. The grouped settlement amount check was modelled as the same individual per-column checks used by Preview.
- [VERIFIED] **Triggers and functions:** Preview has 19 non-internal triggers and 8 public trigger functions. The exact trigger and function name sets are present in the tracked M2–M18 historical SQL archive: no missing or extra names were found. This is name/existence parity; a byte-for-byte function-body checksum comparison has not been completed.

### Source reconciliation applied locally

The following changes were made to `db/schema.ts` so future schema generation does not omit existing Preview protections or indexes:

- Added the three existing Preview indexes on finance application asset type, finance application creator, and settlement-adjustment chronology.
- Added the existing report/report-version status and positive-version checks.
- Added the existing settlement-adjustment reason-length and settlement admin-rate non-negative checks.
- Aligned the settlement amount checks with Preview's individual constraints.

These are **source-model corrections only**. No SQL was executed, no database schema or rows were changed, and no M28 migration was generated or applied.

### Remaining migration controls

1. The database still has no Oxford-owned migration ledger. Do not invent M2–M27 applied timestamps or create a verified legacy baseline record until the historical SQL SHA-256 manifest and a reviewed baseline-attestation procedure are ready.
2. Function-body comparison, complete constraint/index semantics outside the compared declarations, permissions/grants/RLS inventory and historical migration checksums remain separate evidence tasks.
3. The legacy archive still has PostgreSQL function bodies and embedded transaction-control statements. Never feed those files to a semicolon-splitting migration helper.
4. The six partner organisation/branch/membership/invitation table definitions and nullable attribution columns have since been added to the local Drizzle source model only. They are not present in Preview; no M28 SQL file, migration execution or data backfill has been created or applied. Review the source model and remaining baseline evidence before drafting M28.
5. Source-only Office/partner routes and server actions are now drafted in `src/lib/partner-organisation-actions.ts`, `src/routes/office.partner-organisations.tsx`, `src/routes/partner-organisation.tsx` and `src/routes/partner-invitation.tsx`. Every new organisation server function checks `OXFORD_PARTNER_ORGANISATIONS_ENABLED === 'true'` before querying the new tables. This variable is not set in Preview or Production; new routes are intentionally non-operational until M28 schema review and Preview acceptance. Invitation email content is tested with mocked fetch only; no email was sent.

## 12. Preview database grants and row-level-security audit — 2026-12-31

Target: the same isolated Neon Preview branch and database identified in section 11. All queries were read-only catalogue inspections.

### Observed controls

- [VERIFIED] None of the 43 existing public tables has PostgreSQL row-level security enabled or forced.
- [VERIFIED] No PostgreSQL policies are defined in the public schema.
- [VERIFIED] `oxford_hub_runtime` has SELECT, INSERT, UPDATE and DELETE privileges on all 43 public tables. It has no table-level TRUNCATE, REFERENCES or TRIGGER grants in the inspected table-grant inventory. It does not have `BYPASSRLS`, superuser, create-role or create-database attributes.
- [VERIFIED] `oxford_finance_hub_owner` owns all 43 inspected application tables. It has the full table privilege set including TRUNCATE, REFERENCES and TRIGGER with grant option. Its role attributes include role/database creation and replication privileges, and it is a member of the Neon-managed `neon_superuser` role. This is a highly privileged migration/owner identity and must not be used by request-handling code.
- [VERIFIED] Default privileges for objects created by `oxford_finance_hub_owner` grant `oxford_hub_runtime` SELECT, INSERT, UPDATE and DELETE on future tables, and SELECT/USAGE on future sequences. Any new table created by M28 will therefore inherit broad runtime CRUD grants unless the migration explicitly changes that default or revokes individual privileges.
- [VERIFIED] The existing `audit_events` table has database triggers rejecting UPDATE, DELETE and TRUNCATE. `permission_audit_log` has the same protections. `settlement_records` and `settlement_adjustments` also have database-level mutation-prevention triggers. Partner lifecycle changes should use the protected central `audit_events` stream; their trigger-function bodies still need inclusion in the historical SQL checksum/function-body review.

### Security assessment

The current application relies on Cloudflare server-side authorisation as the primary row and object access boundary. The runtime role's lack of `BYPASSRLS` does not help while RLS is disabled on every table. A query defect or injection in a server route could therefore expose or alter rows outside the requesting person's intended scope, subject to application query construction and the runtime role's grants.

This is a release-hardening gap, not proof that a customer-facing vulnerability is currently exploitable. No unauthenticated database access or injection was tested. The catalogue inspection cannot establish whether every application query is safe.

### Required remediation before public finance production use

1. Complete a route-by-route inventory of data access, transactions, connection pooling and every write/query that handles customer, partner, office or service principals.
2. Design database-enforced tenant/branch isolation for partner data and appropriate customer/office controls. Do not use a client-supplied identifier or an unsigned custom session variable as database identity evidence.
3. Prove transaction-scoped identity context cannot leak across pooled Hyperdrive connections. Test rollback, exception, timeout and concurrent-request paths.
4. Implement and test RLS policies and narrowly scoped grants in an isolated migration branch. Include both positive and negative cross-tenant tests under the actual `oxford_hub_runtime` role, not the owner role.
5. Re-evaluate whether runtime DELETE is required. Prefer append-only lifecycle/audit records and explicit soft-revocation for records requiring historical evidence.
6. Review default privileges so new tables do not silently inherit access broader than their data classification requires.
7. Keep the owner credential out of application runtime and restrict it to controlled migrations and recovery.

No RLS, role, privilege, grant, default-privilege or database setting was changed during this inspection. Do not apply a blanket RLS migration: current server code has not yet been proven to set a reliable per-request database identity context.


## 13. Cloudflare Workers Builds CI/CD validation — 2026-12-31

The active CI/CD provider is Cloudflare Workers Builds, not GitHub Actions. The Preview branch push for commit `79a62d9cd4149174a0f71d651b4572271d22c9d7` (`feat: add gated partner organisation management`) completed successfully.

- [VERIFIED] Workers Builds build UUID: `16ec21bc-b694-4ceb-9107-b18583a65df0`; outcome `success`.
- [VERIFIED] Trigger: `Oxford Finance Hub V3 - Preview Branches`.
- [VERIFIED] Build command ran Cloudflare Worker type generation, Cloudflare build, TypeScript, full Vitest suite and lint.
- [VERIFIED] Deploy command completed against `oxford-finance-hub-v3-preview`, not the Production Worker.
- [VERIFIED] Preview deployment ID: `47102d92-72da-47b8-b198-023885bee009`; deployed version `dfb20078-88b8-48e7-aaf4-2a774099a6e7`, version number 128, 100% traffic.
- [VERIFIED] The deployed Preview version contains `CONTEXT=cloudflare-preview` and does not contain `OXFORD_PARTNER_ORGANISATIONS_ENABLED`. The new partner organisation feature therefore remains disabled.
- [VERIFIED] Anonymous smoke requests to the Preview home, login, apply, partner workspace, partner invitation and Office partner-organisation paths completed with expected public responses/redirects. The API route returned 401 without authentication. Private routes remain noindex.
- [NO CHANGE] Production Worker, Production database, secrets and DNS were not changed.

The follow-on partner-assisted intake implementation and its validation are recorded in section 14. Neither successful build authorises a database migration or feature-flag change.


## 14. Partner-assisted intake source implementation and Preview validation - 2026-12-31

The customer-controlled partner-assisted intake source implementation was committed and pushed on branch `feature/partner-assisted-intake-desktop-client-2026-12-30`.

- [VERIFIED] Commit: `f5220060f859f1b00f28a039a0e7466698bbb76f` - `feat: add customer-controlled partner assisted intake`.
- [VERIFIED] Cloudflare Workers Builds build UUID: `ea7ade0a-0155-44d8-969b-ed40fb1d561f`; outcome `success`.
- [VERIFIED] Full CI ran Wrangler type generation, Cloudflare build, TypeScript, 46 Vitest files / 313 tests and ESLint. All tests passed; lint reported zero errors and two generated `worker-configuration.d.ts` warnings.
- [VERIFIED] Preview deployment: `41eb3b58-833f-48db-8086-2f5b356e2438`; version `0bf9e284-3546-4746-9f2c-e9a03ed56214`, version number 129, 100% traffic.
- [VERIFIED] Preview smoke responses: `/` 200, `/login` 200, `/apply` 200, `/partner-organisation` 307, `/partner-invitation` 307, `/office/partner-organisations` 307, and unauthenticated `/api/oxford-api` 401.
- [VERIFIED] The Preview version contains `CONTEXT=cloudflare-preview` and `OXFORD_APPLICATIONS_ENABLED=true`. It does not contain `OXFORD_PARTNER_ORGANISATIONS_ENABLED`; the new partner organisation and assisted-intake functionality remains disabled.
- [VERIFIED] `OXFORD_NOTIFICATION_DELIVERY_ENABLED=false` and `OXFORD_DOCUMENT_UPLOADS_ENABLED=false` in this Preview version. Therefore customer invitation emails will not dispatch and document uploads remain unavailable. The invitation workflow is not ready for end-to-end acceptance until notification delivery is deliberately enabled and tested.
- [NO CHANGE] No M28 SQL migration, database DDL, data backfill, Preview database change, feature-flag change, Production Worker change, Production database change, secret change or DNS change was made.

The current implementation is deployed as gated source only. The next release gate is to prepare and review the additive M28 SQL, including composite foreign keys, unique open-intake protection, all status constraints and append-only protection for `partner_assisted_session_events`. Do not apply it or enable the feature flag without explicit approval. After an approved Preview migration, enable notification delivery only with approval and test customer email delivery before end-to-end acceptance.

The current starter flow is not yet live shared-form co-completion. The partner captures limited starter details; the customer verifies their invited email, claims the draft, completes the application and personally submits the declarations and consents. Live onsite co-completion with customer-controlled review and material-change reconfirmation remains a separate implementation phase.


## 15. Assisted invitation delivery-state correction - 2026-12-31

A source review found that assisted-intake creation and reissue marked an application intake as invitation_sent immediately after inserting a notification with status queued. This misrepresented delivery, particularly in Preview where notification delivery is disabled.

The source correction now:

- leaves the intake in pending_invitation while its email notification is queued, failed, skipped or awaiting reconciliation;
- marks it invitation_sent only after Brevo accepts the email and the notification row, intake state and lifecycle event are committed in one database transaction;
- performs the same intake-state reconciliation when an operator confirms provider delivery for a delivery_unknown notification;
- records a distinct invitation_sent lifecycle event without applicant PII or bearer tokens;
- resets reissued invitations to pending_invitation until the newly queued message is actually accepted.

Source files: db/schema.ts, src/lib/partner-organisation-intake-actions.ts, src/lib/notification-actions.ts; schema test updated in src/lib/partner-organisation-schema.test.ts.

Validation: 313 tests across 46 files passed; TypeScript passed; ESLint passed with zero errors and the two existing generated declaration warnings; Cloudflare client and SSR build passed; git diff --check passed.

Migration requirement: M28 must include invitation_sent in the allowed event-type check for partner_assisted_session_events and database-level UPDATE/DELETE/TRUNCATE prevention for that event table. The source schema change is not proof that Preview or Production has this constraint. No SQL migration has been generated or applied, and the partner feature remains disabled.

M28 event-table protection must also make the actor-user foreign key non-mutating (`ON DELETE RESTRICT`): the current `SET NULL` action would attempt to update an immutable event row when an actor account is deleted. Hard deletion must be blocked while an event references that actor; account deactivation remains the normal lifecycle operation. The Drizzle source and schema regression test now express this rule. This is source-only and does not change any database.
M28 must implement the append-only control as a self-contained database boundary:

- create a dedicated trigger function for `partner_assisted_session_events` that raises an exception for `UPDATE`, `DELETE` and statement-level `TRUNCATE`; do not assume the historical shared trigger function body is unchanged merely because its name exists;
- create one `BEFORE UPDATE`, one `BEFORE DELETE` and one `BEFORE TRUNCATE` trigger on the event table;
- explicitly revoke `UPDATE`, `DELETE` and `TRUNCATE` from `oxford_hub_runtime` on this table. The inspected owner default privileges grant future tables broad CRUD, so the migration must not rely on defaults; retain only the minimum required `SELECT` and `INSERT` access for the runtime role;
- retain `ON DELETE RESTRICT` for both the session relationship and actor-user relationship, and test that actor-account deletion cannot rewrite evidence;
- test insert success and update/delete/truncate rejection using the actual `oxford_hub_runtime` role on a disposable Preview child branch, then verify that a failed mutation leaves the original event unchanged;
- keep the migration transaction atomic and include preconditions/postconditions for the exact table, constraints, trigger names, function and grants. No shared Preview or Production migration is authorised by this design note.

Stale invitation generation protection is now implemented in source. Each queued invitation carries its session version; dispatch verifies that the version is still current and the session remains awaiting the customer. Reissue locks the session, blocks while the previous notification is processing or delivery-unknown, and marks older queued/failed messages skipped before rotating the token and incrementing the session version. Focused tests cover current, superseded, terminal and invalid generations. The queue and session locks prevent a reissue/dispatch race from sending a stale link.
## 16. M28 source-to-Preview gap inventory - 2026-12-31

A fresh read-only comparison was made against Neon project `odd-field-47093538`, isolated Preview branch `br-autumn-rain-bgtzmfh8`, database `oxford_finance_hub`.

- [VERIFIED] The Preview database contains 43 public application tables. The current `db/schema.ts` declares 51 tables. The eight source-declared tables absent from Preview are `partner_organisations`, `partner_branches`, `partner_memberships`, `partner_membership_branches`, `partner_invitations`, `partner_invitation_branches`, `partner_assisted_sessions`, and `partner_assisted_session_events`.
- [VERIFIED] Existing `application_intakes` has the applicant PII envelope columns and existing intake constraints, but does not have `partner_organisation_id`, `partner_branch_id`, or `partner_agent_user_id`; it also lacks the source-declared composite branch FK, organisation/id unique index and partial unique index for one open partner intake per organisation/email fingerprint.
- [VERIFIED] Existing `auth_challenges` has its primary key on `id` and unique token hash, but lacks the source-declared unique index on `(user_id, id)`. M28's `partner_invitations_challenge_user_fk` cannot be created until that referenced key exists.
- [VERIFIED] No rows exist in the missing partner tables because those tables do not yet exist. No row-level backfill is implied by this structural gap.

M28 therefore has a broader schema-creation scope than append-only event protection alone. The migration must add the three intake columns, their organisation/branch/agent relationships, the open-intake uniqueness rule, the `auth_challenges(user_id,id)` referenced key, and all eight missing partner tables with their source-declared checks, composite foreign keys, indexes and delete actions. It must create the assisted-session event table with `invitation_sent` included in its event check, `ON DELETE RESTRICT` for its actor relationship, and database-level UPDATE/DELETE/TRUNCATE prevention.

This was a read-only inspection. No Preview database statement that changes data or schema was run; no migration was generated, applied or merged. The existing source schema is the design reference, but every proposed DDL statement still requires a source-to-catalogue comparison and disposable-branch test before approval.
- [VERIFIED] The inspected existing `application_intakes`, `auth_challenges`, `notifications`, `audit_events` and `permission_audit_log` tables have row-level security disabled. The runtime role has SELECT/INSERT/UPDATE/DELETE but not TRUNCATE on these existing tables. The established application architecture therefore relies on server-side authorization checks rather than PostgreSQL RLS. M28 must not imply that tenant isolation is database-enforced; acceptance must include negative cross-organisation and cross-branch tests for every partner action, and the event table must receive stronger table-specific database immutability controls than the current generic CRUD grants.
## 17. M28 migration draft and disposable-branch validation - 2026-12-31

Migration artefact: `db/migrations/20261231_m28_partner_organisations_assisted_intake.sql`.

SHA-256: `C06A59AD32EE65992B99BB5B4E07FD1A9D65DB2FE0216F5776F78D4D7423CD7A` (updated after adding the Brevo provider message correlation column).

The migration is forward-only and includes fail-closed preconditions and postconditions. It creates the eight missing partner tables, adds the partner attribution columns and constraints to `application_intakes`, adds the composite `auth_challenges(user_id,id)` key, and installs the assisted-session event constraints, triggers and runtime privilege revocations. It reuses the existing `public.reject_oxford_history_mutation()` trigger function, whose UPDATE/DELETE/TRUNCATE behavior was verified from the Preview catalogue.

### Test target and results

- [VERIFIED] Disposable child branch: `m28-validation-2026-12-31` (`br-empty-river-bgnyzvgk`), parent `cloudflare-preview` (`br-autumn-rain-bgtzmfh8`). A dedicated 0.25-CU read-write endpoint was created for the test branch.
- [VERIFIED] The migration's precondition query returned `m28_preconditions_pass = 1` on the original shared Preview branch. This was a read-only query.
- [VERIFIED] All 40 DDL statements completed successfully in one transaction on the disposable child branch. The precondition and postcondition queries were then executed separately against their respective branches.
- [VERIFIED] The database now has 51 public tables on the child branch, including all eight M28 tables.
- [VERIFIED] The migration postcondition query returned `m28_postconditions_pass = 1` on the child branch.
- [VERIFIED] The runtime role successfully inserted an `invitation_sent` event. Runtime UPDATE, DELETE and TRUNCATE attempts were rejected by table privileges.
- [VERIFIED] Owner-level UPDATE, DELETE and TRUNCATE attempts were rejected by the event-table triggers. The original event remained present and unchanged after all six attempts.
- [VERIFIED] Duplicate open intake for the same organisation/email fingerprint was rejected by `application_intakes_partner_open_email_uq`.
- [VERIFIED] Cross-organisation membership-branch, invitation-branch and intake-branch assignments were rejected by their composite foreign keys.
- [VERIFIED] The event actor FK and all lifecycle actor FKs whose corresponding state checks require retained attribution use `ON DELETE RESTRICT`.
- [VERIFIED] Local suite: 314 tests across 46 files passed; TypeScript passed; ESLint reported zero errors and two existing generated declaration warnings; Cloudflare client and SSR build passed; `git diff --check` passed.

The disposable branch contains clearly labelled M28 test fixtures. It is not connected to the Preview Worker. It has not been merged into its parent. No statement that changes schema or data was run against the shared Preview branch or Production. The migration is a reviewed draft, not an approved deployment. Do not call `complete_database_migration` with `apply_changes=true`, merge the disposable branch, or run the SQL against shared Preview/Production without explicit approval.
## 18. Partner invitation delivery reconciliation - 2026-12-31

The assisted-intake security acceptance review found a delivery-state defect in both first-organisation-admin and ordinary partner-member invitation workflows: the provider send and the database `sent` transition were inside one catch boundary. If the provider accepted the email but the subsequent database transaction failed, the catch path consumed the challenge and revoked the membership, invalidating a link that may already have reached the customer.

The source correction now distinguishes:

- **Confirmed failure:** explicit provider 4xx rejection or pre-send configuration/validation failure. The invitation is revoked, the one-time challenge is consumed, the pending membership is revoked, and a failure audit event is written.
- **Unknown delivery:** network failure or provider 5xx, where acceptance cannot be established. The invitation remains `pending_delivery`, `delivery_status=unknown`, and its token is not consumed. An audit event records the uncertainty.
- **Provider accepted, database state update failed:** the system attempts to persist `delivery_status=unknown`; it never revokes or consumes the invitation merely because the status write failed. If the database is unavailable, the original pending state and token remain intact.
- **Customer possesses the valid one-time token:** invitation details and acceptance now permit `pending_delivery` with `queued` or `unknown` delivery status. Successful acceptance atomically records delivery as `sent`, sets `sent_at`, consumes the challenge and activates the membership. A revoked or failed invitation remains unusable.

Both partner invitation flows use the same delivery-state helper. The email transport now classifies network and 5xx outcomes as unknown, while explicit 4xx responses are failed. Tests cover these classifications and the acceptable invitation-state matrix.

[VERIFIED] Full local suite: 318 tests across 46 files passed. TypeScript passed. ESLint reported zero errors and the same two existing generated declaration warnings. Cloudflare client and SSR build passed. No real invitation emails were sent as part of this validation.

The delivery transition is also race-safe when a customer accepts the pending invitation before the sender records the provider response: the sender recognises the already accepted/sent state instead of reporting a false delivery failure. A dedicated office reconciliation/resend interface for `delivery_status=unknown` is not yet implemented. This remains a pre-activation operational release gate; staff must not blindly resend an invitation with an unknown provider outcome.

This is a source correction only. It does not activate partner organisation features or enable notification delivery in Preview or Production.

## 19. Provider message correlation for partner invitation reconciliation - 2026-12-31

A further operational gap was identified: the Brevo transactional-email send response contains a `messageId`, which is the provider's correlation key for transactional events, but the partner invitation sender discarded the response body. That prevented reliable provider-log lookup for invitations whose database status update failed after provider acceptance.

The source now parses the successful Brevo response and returns its `messageId`. `partner_invitations.provider_message_id` stores the ID alongside the invitation delivery state. The delivery-state transaction stores it when provider acceptance is recorded; if the status transaction fails after provider acceptance, the fallback `delivery_status=unknown` update retains the ID when the database is available. The acceptance-before-sender-recording race also backfills the ID without changing the accepted state.

The M28 draft now creates `provider_message_id` and its postcondition fails unless the column exists. The schema test asserts that the provider identifier exists and that no bearer-token column is introduced. The email transport test asserts that the provider message ID is returned from a successful response.

An office-only provider-event review panel is now implemented on the Office Partner Organisations page. It lists invitations with `status=pending_delivery` and `delivery_status=unknown`, queries Brevo transactional events by the exact stored message ID, filters the returned events to that ID, and verifies that every matching event belongs to the invited recipient. Returned event text is bounded before display. The panel is read-only: it does not change invitation state or send replacement email.

An empty provider-event response is explicitly treated as inconclusive, not as proof that no message was sent. If no provider message ID was captured, the panel directs staff to a manual provider-log review using recipient and creation time. A recipient mismatch is flagged and must not be reconciled automatically. The pure correlation helper has tests for exact message matching, case-insensitive recipient matching, mismatches, empty results and output bounds.

The final audited operator decision action (confirm provider acceptance or record verified non-acceptance and revoke the pending invitation) is still outstanding. Until that action, its audit trail and negative/race tests are implemented, partner invitation activation remains blocked. No email was sent during testing, and no database migration, feature flag or Production resource was changed.
