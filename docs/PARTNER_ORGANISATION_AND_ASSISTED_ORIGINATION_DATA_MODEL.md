# OFH V3 partner organisation and assisted-origination data model

**Status:** Implementation blueprint. No schema migration or data backfill has been created or applied.

## 1. Design constraints

The partner model must support a real dealer/distributor organisation, not merely a partner login. A single organisation may have multiple branches, administrators, managers and mobile sales agents. A person may work across more than one branch. Office staff remain the authority for partner approval, first-administrator appointment, commercial terms, suspension and reinstatement.

The cloud application and Windows desktop client must use the same Cloudflare API and Neon records. A desktop installation must never create a second partner database or bypass server-side authorisation.

The existing partner registration, referral and settlement records are historical business records. New organisation relationships are additive. Do not replace existing user IDs, partner registration IDs, referral ownership, settlement payees or commercial-term snapshots.

## 2. Proposed relational entities

### 2.1 `partner_organisations`

One durable row per approved or prospective legal/trading partner organisation.

Core fields:
- `id` UUID primary key;
- legal name, trading name and organisation type;
- company/registration identifier where applicable (optional for sole proprietors);
- onboarding status: draft, pending_review, approved, suspended, declined, closed;
- internal owner/relationship manager;
- approval, suspension and closure actor/timestamps/reasons;
- created/updated timestamps and optimistic version.

Organisation status is authoritative for access. A suspended or closed organisation blocks all memberships, branches, referrals and new intake regardless of a user's own account status.

### 2.2 `partner_branches`

A partner organisation can have zero or more branches.

Core fields:
- `id`, `organisation_id`, branch code and display name;
- branch contact and physical location fields;
- status: active, suspended, closed;
- created/updated timestamps.

Branch codes are unique within an organisation. A default/head-office branch is optional; do not fabricate a branch when the partner is genuinely single-site.

### 2.3 `partner_memberships`

Connects an Oxford user to a partner organisation.

Core fields:
- `id`, `organisation_id`, `user_id`;
- organisation role: organisation_admin, branch_manager, sales_agent, finance_coordinator, read_only;
- status: invited, active, suspended, revoked;
- invited/activated/suspended/revoked actor and timestamps;
- membership version and audit metadata.

A user may belong to more than one organisation. Enforce one current membership per organisation/user pair while retaining revoked membership history or a dedicated history table. Never use the global office `staff_roles` table to grant partner permissions.

### 2.4 `partner_membership_branches`

Many-to-many assignment between a membership and permitted branches. This allows a mobile agent to cover several branches without giving them organisation-wide access. Organisation administrators may have explicit organisation-wide scope; all other memberships must have one or more assigned branches.

The API must resolve effective scope on every request from current database state. A client-supplied organisation, branch or agent ID is a filter, never proof of access.

### 2.5 `partner_invitations`

A durable invitation record for office-created first administrators and later partner staff.

Core fields:
- organisation and optional branch;
- invited email/account reference;
- target partner role;
- opaque challenge reference (token hash only; no bearer token stored);
- created by, expiry, accepted, revoked and delivery status/timestamps;
- single-use state and audit trail.

The first organisation administrator is appointed by Oxford office staff. A partner administrator may invite permitted subordinate roles only within their own organisation and branch scope. They cannot grant office roles, reserved roles, organisation-admin status to themselves, or access to another organisation. Organisation-admin elevation remains an office-controlled action.

The existing generic `auth_challenges` table may be used for the one-time account challenge, but it is not itself the invitation business record. The partner invitation record must bind the challenge to the organisation, membership, target role and branch scope.

### 2.6 Partner lifecycle and audit history

Record onboarding evidence, due-diligence checks, approved partner terms, status transitions, suspension reasons, reinstatement, branch changes, invitations and membership changes. Keep immutable audit events for privileged transitions. Do not place applicant/customer PII or invitation tokens in audit JSON.

## 3. Existing-record compatibility and attribution

Add nullable organisation/branch/agent references to new business records while retaining existing identifiers:

- `partner_registrations`: nullable `organisation_id`; the registration remains the onboarding/application record.
- `referrals`: nullable `organisation_id`, `branch_id` and `agent_user_id`; retain `partner_user_id` for historical attribution and compatibility.
- `application_intakes`: retain `partner_registration_id`; add organisation/branch/agent references only for new assisted-origin records.
- `partner_commercial_terms`: retain its registration reference and immutable versions; introduce organisation-level terms for new agreements without rewriting old terms.
- `settlement_records` and `settlement_adjustments`: retain all existing user, registration and financial snapshots. New organisation/branch/agent attribution must be snapshotted at settlement time. Never recalculate historical settlements from current partner data.

### Legacy backfill policy

- Create a distinct organisation for each existing `partner_registrations` row as the initial safe mapping. Do not merge records by similar business name, email or phone.
- If a registration has a linked partner user, create a corresponding membership only after verifying the user account type, registration status and any conflicting registration rows.
- Preserve pending, declined and suspended registrations as their own lifecycle records. A declined registration does not become an approved organisation merely because an account exists.
- Where one user has multiple registration rows, where referral ownership is ambiguous, or where settlement data does not reconcile, leave the new organisation link unset and create a manual reconciliation task.
- Do not update historical referral or settlement owner IDs during the initial backfill.

## 4. Partner-assisted application origination

Partner-assisted capture must be a distinct origin mode, not a partner pretending to be the customer.

### Proposed records

`assisted_application_sessions`:
- session ID and application/intake reference;
- partner organisation, branch and authenticated agent;
- customer contact fingerprint and encrypted draft payload;
- status: capturing, awaiting_customer_confirmation, customer_confirmed, submitted, expired, cancelled;
- expiry, confirmation and submission timestamps;
- current draft version and optimistic concurrency token.

`assisted_application_events`:
- append-only event ID and session ID;
- event type, actor type and actor user ID where applicable;
- draft version, consent wording version and non-sensitive event metadata;
- event timestamp and request correlation ID.

Do not store one-time customer confirmation codes or bearer tokens in plaintext. Keep them hashed, short-lived, purpose-bound and single-use.

### Required flow

1. The partner agent signs in and selects an organisation/branch they are authorised to use.
2. The agent creates a new assisted session. The server derives the agent, organisation and branch from the authenticated membership, not from trusted client fields.
3. The agent captures the application while the customer is present. Save/resume is permitted; submission is not.
4. The customer independently reviews the captured information, corrects it where necessary, receives the relevant privacy/credit-sharing notices and confirms the exact version being submitted.
5. Record the customer confirmation, consent wording/version, timestamp, confirmation method and the exact draft version. A change to material application data invalidates the previous confirmation and requires reconfirmation.
6. Only after valid customer confirmation may the application be submitted. The partner agent remains the recorded originator; the customer remains the applicant and consent-giver.
7. The customer can later access the application through their own account. The partner can see only permitted status/referral information, not private customer documents or unrestricted financial details.

A partner agent must never set a customer password, create a customer session, accept consent on the customer's behalf or submit an unconfirmed application.

## 5. Required authorization invariants

- Every partner API action resolves an active user, active membership, approved organisation and permitted branch.
- Organisation suspension immediately blocks all partner members and all new referrals/intake; membership suspension blocks only that person.
- Partner administrators cannot access office permissions, other organisations, private applicant documents or unrestricted settlement data.
- Branch managers and sales agents are limited to assigned branches.
- Customer confirmation is a separate identity/action from partner capture.
- Server-side checks apply equally to browser, mobile and Windows desktop clients.
- Revocation and suspension take effect on the next protected request; long-lived cached permissions are not authoritative.
- All organisation, branch, membership, invitation and customer-confirmation transitions are auditable.

## 6. Implementation order

1. Complete migration-control and schema-baseline acceptance for the isolated Preview database.
2. Add the organisation, branch, membership, branch-scope and invitation schema in an additive migration.
3. Add an idempotent, reviewable legacy registration-to-organisation backfill, with ambiguity reporting and no automatic merges.
4. Implement office-created organisation onboarding and first-administrator invitation.
5. Implement partner staff/branch management and server-side scope enforcement.
6. Migrate referral, terms and settlement write paths to include organisation/branch/agent attribution while retaining historical snapshots.
7. Implement assisted capture, customer confirmation and immutable event evidence.
8. Add browser/desktop parity tests and end-to-end acceptance before any production rollout.

No M28 SQL, schema change, data backfill or production change has been created or applied by this blueprint.
