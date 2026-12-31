# OFH V3 partner organisation and assisted-origination data model

**Status:** Additive Drizzle source model and pure access-policy prototype drafted. No SQL migration or data backfill has been created or applied.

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

### 2.7 Source implementation status — 31 December 2026

The following eight additive Drizzle definitions now exist in `db/schema.ts`:

- `partner_organisations`, `partner_branches`, `partner_memberships`;
- `partner_membership_branches`, `partner_invitations`, `partner_invitation_branches`;
- `partner_assisted_sessions`, `partner_assisted_session_events`.

Nullable attribution columns have also been added to the source model for `partner_registrations`, `referrals`, `application_intakes` and `settlement_records`. The settlement record stores organisation/branch/agent identity snapshots in addition to nullable relational IDs. Existing partner user, registration, referral and settlement ownership fields remain intact.

The pure policy module `src/lib/partner-organisation-access.ts` implements two tested boundaries:

- `resolvePartnerAccess` requires an active account, approved organisation, active membership and current branch grants. Organisation administrators have organisation scope; all other roles require active assigned branches. Suspended/closed branches and organisations block access.
- `canPartnerInviteMember` prevents cross-organisation invitations, self-invitations, partner-appointed organisation administrators, invitations to branches outside the organisation, and branch-manager elevation beyond assigned branches.

A customer's primary account type is not rewritten when they receive a separate partner membership. This permits a person to use customer self-service and an explicitly granted organisation role without granting the customer global partner or office permissions. New organisation-scoped server actions must use the membership policy on every request; they must not treat UI state or client-supplied IDs as authorisation.

Invitation records reference the existing one-time `auth_challenges` table by a composite user/challenge key; the challenge itself stores only a token hash. Acceptance code verifies the challenge user, invitation membership user, organisation, role, branch grants, purpose and expiry, and only activates branch scope after the invited user accepts. Bearer tokens are never copied into invitation or audit records.

The following source-level service and routes are now drafted:

- `src/lib/partner-organisation-actions.ts`: Office organisation directory/create/branch/lifecycle/first-admin invitation actions; partner member invitations; invitation preview/acceptance; and membership-scoped workspace data. Mutations use permission checks, same-origin checks, version checks/row locks where appropriate, and central audit events.
- `src/lib/partner-organisation-member-actions.ts`: suspend, reinstate, revoke and branch-scope reassignment for subordinate members. Operations lock and re-read the actor, target, organisation and current branch grants; they preserve branch-grant history, invalidate outstanding invitation challenges on revocation and audit the change. Branch managers receive a distinct `members.manage_branch` capability, limited to sales agents/read-only members inside their assigned branches.
- `src/lib/partner-organisation-intake-actions.ts`: partner-assisted starter intake creation, invitation reissue and cancellation. It re-resolves the active organisation, membership, role and branch scope in the transaction, stores applicant contact data encrypted, rotates the single-use invitation token on reissue, queues a customer-only invitation and writes session/audit events. It never returns the bearer token to the agent.
- `src/lib/partner-assisted-intake.ts`: tested session transition policy. Only the invited customer can verify and submit; an authorised partner may cancel before customer verification, but cannot cancel a customer-verified session; invitation expiry and terminal states are enforced.
- `src/lib/office-intake-actions.ts` and `src/lib/application-actions.ts`: connect customer invitation claim and customer-owned submission to the assisted-session lifecycle. Customer submission records the existing consent rows with Cloudflare client IP/user-agent evidence and the assisted-session submission event.
- `src/routes/office.partner-organisations.tsx`: separate Office screen for organisation creation/review, branch creation, first/additional organisation-admin invitations, and current member/branch overview. The existing legacy Partner Registrations screen remains separate.
- `src/routes/partner-organisation.tsx`: membership-scoped partner workspace showing only permitted branches; role-limited team roster/invitation UI, starter-intake form and status-only assisted-application timeline.
- `src/routes/partner-invitation.tsx`: one-time invitation preview/acceptance for a new customer-base Oxford account or a person signing into their existing Oxford account.
- `src/lib/cloudflare-auth-email.ts`: partner invitation email purpose/template, with Preview recipient and same-host link controls.

Partner member invitations re-resolve the inviter's current organisation, membership, account and branch permissions inside the database transaction. Organisation administrators can invite subordinate roles; branch managers can invite only sales agents/read-only users within their current branch scope. Member invitation branch scope is held separately from active membership scope and is copied to the membership only after the invitee accepts. A customer account is not globally promoted to the legacy partner account type.

**Release gate:** every new organisation server function checks `OXFORD_PARTNER_ORGANISATIONS_ENABLED === 'true'` before querying the eight new tables or their new attribution columns. The variable is not set in Preview or Production. The eight tables and attribution columns therefore remain source-only; all new organisation screens/actions are non-operational until the additive M28 schema has been reviewed and applied to the isolated Preview database and acceptance has passed. No M28 SQL file, SQL execution, schema migration or data backfill has been created or applied. The 43-table Preview baseline was measured before these eight new source definitions were introduced.

**Assisted-intake boundary:** the current source flow is an invitation-backed starter, not yet a live shared form. The partner records only applicant name/email/phone, applicant type, finance category and catalogue asset. The customer opens the single-use invitation, signs in with the matching verified email, claims the draft, completes the full application and personally accepts the declarations/consents. The partner workspace receives status-only session summaries, not applicant contact details, application PII or documents. The partner cannot submit or consent for the customer.

**Not yet implemented:** live co-completion of the full application while the customer is present; material-draft version confirmation/reconfirmation; branch suspension/closure and branch reactivation UI/actions; organisation-level commercial terms and settlement/payout attribution for the new partner model; legacy registration backfill/reconciliation; Office-side member lifecycle override controls; desktop/mobile parity acceptance. These remain explicit follow-on work, not completed capabilities.

## 3. Existing-record compatibility and attribution

Add nullable organisation/branch/agent references to new business records while retaining existing identifiers:

- `partner_registrations`: nullable `organisation_id` is present in the source model; the registration remains the onboarding/application record.
- `referrals`: nullable `organisation_id`, `branch_id` and `agent_user_id` are present in the source model; retain `partner_user_id` for historical attribution and compatibility.
- `application_intakes`: retain `partner_registration_id`; nullable organisation/branch/agent references are present for new assisted-origin records.
- `partner_commercial_terms`: retain its registration reference and immutable versions; organisation-level terms for new agreements remain a separate future table and must not rewrite old terms.
- `settlement_records`: retain all existing user, registration and financial snapshots; nullable organisation/branch/agent identifiers and organisation/branch/agent name snapshots are present in the source model. Settlement adjustments remain tied to their immutable settlement record, so they inherit that settlement's origin snapshot. Never recalculate historical settlements from current partner data.

### Legacy backfill policy

- Create a distinct organisation for each existing `partner_registrations` row as the initial safe mapping. Do not merge records by similar business name, email or phone.
- If a registration has a linked partner user, create a corresponding membership only after verifying the user account type, registration status and any conflicting registration rows.
- Preserve pending, declined and suspended registrations as their own lifecycle records. A declined registration does not become an approved organisation merely because an account exists.
- Where one user has multiple registration rows, where referral ownership is ambiguous, or where settlement data does not reconcile, leave the new organisation link unset and create a manual reconciliation task.
- Do not update historical referral or settlement owner IDs during the initial backfill.

## 4. Partner-assisted application origination

Partner-assisted capture must be a distinct origin mode, not a partner pretending to be the customer.

### Implemented source records

`partner_assisted_sessions`:
- organisation, branch, active membership, authenticated agent and unique intake reference;
- link to the existing encrypted `application_intakes` starter;
- verified customer user/customer IDs and application ID, populated only after customer claim;
- status: `awaiting_customer`, `customer_verified`, `submitted`, `expired`, `cancelled`;
- invitation expiry, customer verification, customer confirmation and submission timestamps;
- optimistic lifecycle version and cancellation actor/reason.

`partner_assisted_session_events`:
- organisation/session IDs, event type, actor type/user;
- sanitised non-PII event metadata;
- request IP/user-agent evidence fields and event timestamp.

The M28 migration must add database-level update/delete protection to the event table. The source model currently defines the table and constraints; no DDL or immutability trigger has been applied. The invitation token remains hashed in `application_intakes`; the raw token is only placed inside the encrypted notification payload and is never returned to the partner agent or written to audit metadata.

### Implemented customer-confirmation flow

1. The partner agent signs in and selects an organisation and branch inside their current membership scope.
2. The agent creates a minimal starter containing applicant name/email/phone, applicant type, finance category and catalogue asset. The server derives the agent and active membership from the authenticated session and checks branch grants inside the transaction.
3. Oxford queues a single-use customer invitation. The invitation expires after 72 hours and is bound to the supplied email fingerprint. An authorised partner user can reissue an unclaimed invitation, which rotates the token and invalidates the previous link.
4. The customer opens the invitation, signs in or creates their own Oxford customer account, and must match the invited verified email. The claim transaction creates the customer's application draft and moves the assisted session to `customer_verified`.
5. The customer completes the full application through their own account. The submission transaction records the existing consent rows and moves the assisted session to `submitted`; only the customer session can perform this transition.
6. The partner workspace exposes only reference, branch, asset/category, status and lifecycle timestamps. It does not return applicant email, name, financial data, application PII or documents.

A partner agent must never set a customer password, create a customer session, accept consent on the customer's behalf or submit an unconfirmed application. Live shared-form completion and exact draft-version reconfirmation remain future work.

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

1. Complete the remaining migration-control evidence for isolated Preview: historical SQL checksums, full trigger/function-body review, database roles/grants/RLS inventory and reviewed baseline attestation. The read-only 43-table source/Preview comparison itself is complete.
2. Review the eight-table additive Drizzle source model and nullable attribution columns, including append-only protection for assisted-session events. Draft M28 SQL separately only after the remaining baseline controls have been accepted; do not apply it without explicit approval.
3. Add an idempotent, reviewable legacy registration-to-organisation backfill, with ambiguity reporting and no automatic merges.
4. Implement office-created organisation onboarding and first-administrator invitation, including exact user/challenge/membership binding.
5. Implement partner staff/branch management and server-side scope enforcement for every request.
6. Migrate referral, terms and settlement write paths to include organisation/branch/agent attribution while retaining historical snapshots.
7. Extend the invitation-backed starter into live onsite co-completion with customer-controlled review, material-change reconfirmation and immutable event evidence.
8. Add browser/desktop parity tests and end-to-end acceptance before any production rollout.

The eight new tables and attribution columns currently exist only in the local Drizzle source model. No M28 SQL migration, database DDL, data backfill, Preview schema change or Production change has been created or applied.
