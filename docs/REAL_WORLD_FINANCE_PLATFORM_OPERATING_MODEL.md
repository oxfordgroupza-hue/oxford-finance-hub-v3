# OFH Real-World Finance Platform Operating Model

**Status:** Implementation baseline and acceptance specification  
**Date:** 30 December 2026  
**Target:** Oxford Finance Hub V3  
**Hosting constraint:** Cloudflare-first. Netlify is prohibited.  
**Data rule:** Synthetic data only in development and Preview. No production data is to be copied into test environments.

## 1. Purpose

Oxford Finance Hub (OFH) must operate as a finance-origination, partner-distribution and case-management platform. It is not merely a web application form, lead register or document upload page. It must support the complete lifecycle from partner relationship creation and customer enquiry through application preparation, customer authorisation, assessment support, funder engagement, outcome, fulfilment, settlement, aftercare and audit.

The platform facilitates finance. It is not itself the lender, does not promise approval, and must not represent an internal readiness indicator as a funder's credit decision.

This document is the operating-model baseline against which source code, data model, user journeys and tests must be audited. A capability is not considered implemented merely because a database field, route or screen exists. It must be usable end-to-end with server-side authorisation, durable records, error handling, audit events and tests.

## 2. Core operating principles

1. **One central case record:** customer, partner, branch, agent, application, documents, communications, funder events, conditions and settlement must resolve to a single authoritative case history.
2. **Multiple legitimate application channels:** customer self-service, office-assisted capture, dealer/partner-assisted onsite capture and mobile-agent capture.
3. **Customer control and transparency:** an agent may capture information with the customer's participation, but must not impersonate the customer or silently accept declarations. Customer review, consent and submission authorisation must be explicit and recorded.
4. **Organisation-based partner model:** a partner is an organisation with branches, users, roles, commercial terms and lifecycle; it is not merely an individual user account.
5. **Least privilege and scope isolation:** every operation is authorised server-side against account status, effective permissions, organisation, branch, case assignment and record relationship.
6. **Traceability:** important events are timestamped, attributable, append-only where appropriate, and exportable for review.
7. **No silent loss:** failed requests, interrupted uploads, retries, duplicate submissions and ambiguous provider responses must be recoverable without creating duplicate business events.
8. **Human decision ownership:** OFH staff and funders remain accountable for decisions. Automation may route, validate and remind; it must not fabricate a funder outcome or make an unauthorised credit decision.
9. **Privacy by design:** collect only necessary personal information, restrict access, encrypt sensitive fields and files, define retention and deletion rules, and record lawful purpose and consent wording versions.
10. **Cloud and desktop parity:** Windows desktop and browser clients use the same secure APIs and central records. The desktop app is not a second database or a privileged bypass.

## 3. Actors and operating boundaries

### Customer / applicant
- Individual, sole proprietor or business applicant, including authorised representatives where applicable.
- Can start an application, save and resume, provide information, upload documents, review captured details, accept relevant notices and declarations, submit, track permitted status updates, respond to information requests and raise a complaint.
- Can see only their own cases and information they are authorised to access.

### Partner organisation
- Dealer, supplier, introducer or commercial partner.
- Has an office-managed organisation record, approved status, commercial terms and one or more branches.
- May have partner administrators, branch managers, sales agents and read-only or finance-support users.
- Can originate and monitor only cases within its authorised organisation/branch scope.

### Partner agent
- Uses a responsive cloud portal on a mobile device or the Windows desktop client where appropriate.
- Can create a draft for a customer, capture information in the customer's presence, attach supporting evidence, invite the customer to review, and see the case progress permitted by role.
- Cannot accept customer declarations, sign for a customer, change customer consent, see another partner's cases, or bypass required customer confirmation.

### OFH office staff
- Own intake operations, case triage, customer support, document review, assessment coordination, funder liaison, decision recording, fulfilment, settlement and complaints according to permissions.
- Can create and provision partner organisations without waiting for a partner self-registration.
- Can invite, activate, suspend, reinstate and offboard partner administrators and agents.
- Can reassign work and manage service queues with full audit.

### OFH administrators / compliance / finance
- Administrators manage access and configuration, not business decisions outside their authority.
- Compliance users review consent, privacy, complaints, access and audit evidence.
- Finance users reconcile fees, commissions, settlements and adjustments using controlled approval and immutable ledger-style records.
- Separation of duties must be configurable and enforced for sensitive actions.

### Funder
- External institution. OFH records communications, submission evidence and outcomes supplied by the funder.
- Funder approval, decline, pricing, terms and payout remain external decisions unless a documented integration provides authenticated data.

## 4. End-to-end lifecycle

### Stage A — Partner acquisition and onboarding
Required workflow:
1. Office creates a prospective partner organisation directly.
2. Capture legal/trading names, registration identifiers where applicable, business type, addresses, contacts, product categories, territories, due-diligence checklist and source.
3. Record due-diligence status and reviewer; support requested information and resubmission.
4. Approve, decline or hold with reason and audit event.
5. Configure commercial terms, effective dates, commission rules, referral attribution and permitted finance categories.
6. Create the first partner administrator invitation, with expiring single-use token and verified recipient.
7. First administrator accepts, establishes credentials and MFA where enabled, then manages branch and agent invitations within delegated authority.
8. Office can override, suspend, reinstate or offboard with reason, effective time and impact preview.
9. Existing cases and financial history remain retained and attributable after partner offboarding.

Acceptance: office can onboard a partner end-to-end without partner self-registration; invitation retries are idempotent; suspended/offboarded organisations cannot originate new cases; permitted historical access follows policy.

### Stage B — Partner organisation and user administration
Required data relationships:
- Partner organisation → branches → memberships/users → roles and scoped permissions.
- A user may belong to more than one organisation only if explicitly supported and clearly selected per session/action.
- Branch-level scope must be enforced in server queries and mutations, not merely hidden in UI.
- Commercial terms are versioned and effective-dated; historic cases retain the terms applicable at the time of referral.
- Agent transfers, branch changes and role changes are audited and must not rewrite historic attribution.

Acceptance: organisation A cannot read or mutate organisation B records; branch A1 cannot access branch A2 records unless an explicit permission grants it; revoked agents lose access immediately, including active sessions.

### Stage C — Customer lead and application origination
Support these entry paths:
- Customer applies independently.
- Office staff creates an application with customer participation.
- Partner staff creates an application onsite with customer participation.
- Mobile sales agent starts a draft and hands it to the customer to complete.
- Customer receives a secure continuation link to review and complete an assisted draft.

Capture source and attribution separately: originating partner, branch, agent, office user, channel, campaign/referral code and timestamps. Never infer a referral partner from an untrusted client field.

Before creating a new case, detect likely duplicates using privacy-safe matching and authorised review. Do not automatically merge records solely on matching names or contact details.

### Stage D — Customer identity, authority and consent
The platform must distinguish:
- Applicant identity and contact details.
- Business entity and registration information.
- Representative identity and authority to act for a business.
- Customer consent to processing and sharing with relevant funders.
- Customer declarations about correctness and completeness.
- Permission for an agent to assist with data capture.
- Electronic signature or other legally reviewed acceptance mechanism, where required.

Store the exact wording/version, purpose, accepted/rejected state, actor, subject, timestamp and relevant evidence. A staff or agent account must never be able to create a customer acceptance event on the customer's behalf. A customer may review and correct assisted data before submission.

Identity verification status must be explicit (not started, pending, verified, failed, waived with authorised reason). Do not label a customer as verified merely because an ID number was entered.

### Stage E — Application completeness and assessment preparation
Provide a configurable checklist by applicant type, product/finance category and funder. Examples include identity, business registration, bank statements, proof of address, quotations/invoices, asset details and supporting financial information. Requirements must be configurable and versioned.

The system should:
- Save drafts safely and show missing fields/documents.
- Validate formats and cross-field consistency.
- Detect duplicate or stale documents.
- Track document owner, source, upload time, review status, reviewer, rejection reason and replacement chain.
- Distinguish customer-supplied evidence from OFH-verified evidence.
- Support a manual review queue and clear reasons for pending/declined verification.
- Preserve the submitted snapshot so later edits do not silently alter what was sent to a funder.

Any affordability or credit-assessment assistance must be explainable, versioned and subject to human review. It is not a funder decision and must not imply approval.

### Stage F — Document management
Required controls:
- Private storage only; no public bucket or permanent public URL.
- Server-side authorisation on every upload, list, view, download, replace and delete operation.
- Strict file size, count, extension, MIME and file-signature validation; reject mismatches.
- Safe random storage keys; never trust client-supplied paths or filenames for access control.
- Malware scanning/quarantine before staff or funder use where the chosen infrastructure supports it; otherwise files remain explicitly unverified and restricted.
- Short-lived signed access after authorisation, with expiry and no leakage into logs or analytics.
- Encryption in transit and at rest, access audit, checksum/integrity verification and retention policy.
- Upload state machine: initiated, uploading, quarantined, available, rejected, expired, deleted under policy.
- Interrupted upload recovery and duplicate suppression.
- Document access must be scoped to the customer, case, partner, branch and staff role as appropriate.

Acceptance: attempt cross-customer, cross-partner, guessed-key, expired-link and unauthorised-role access through direct API calls, not only the UI.

### Stage G — OFH review and case management
Each case requires:
- Unique human-readable reference and immutable internal ID.
- Owner/queue, priority, due date, next action and escalation status.
- Structured timeline of events, notes, tasks, contacts and decisions.
- Assignment and reassignment with reason and effective permissions.
- Internal notes separated from customer-visible messages.
- Document deficiency requests with due dates and reminders.
- Status transitions controlled by a documented state machine.
- Pause reasons and reopen rules.
- Duplicate, withdrawn, declined, cancelled and closed outcomes that preserve history.
- Search and filtering that respect permissions.

A status label must describe a real operational state. "Submitted to funder" requires a recorded submission event and evidence; "approved" requires a recorded funder outcome; "paid" requires payout evidence/reconciliation.

### Stage H — Funder packaging and submission
The platform must support multiple funders and multiple submission attempts where policy permits. Each submission record should include:
- Funder and product/channel.
- Package version or immutable document manifest.
- Data snapshot/version submitted.
- Submitted by, submitted at, channel and reference.
- Supporting files and checksum/manifest.
- Funder acknowledgement/reference.
- Follow-up dates, contact history and response evidence.
- Resubmission reason and relationship to prior attempts.

Do not overwrite one funder's outcome with another. Do not treat an email notification as proof of funder receipt unless the delivery evidence is sufficient and recorded.

### Stage I — Funder decision and conditions
Record each decision as a distinct event with funder, decision date, outcome, terms, expiry, conditions, evidence/source and staff recorder. Support approved, declined, withdrawn, referred, more-information-required and pending outcomes where relevant.

Conditional approval must create trackable conditions with owner, due date, evidence requirement, review and satisfaction/rejection status. An approval with outstanding conditions is not a fulfilled or paid case.

Corrections to a funder decision must be separately authorised, reasoned and audited. Closing a case must never erase the decision.

### Stage J — Fulfilment and payout
Where applicable, track:
- Customer acceptance of funder offer and terms.
- Supplier/dealer invoice or pro-forma and asset identification.
- Delivery/installation/registration evidence as applicable.
- Funder fulfilment conditions and completion.
- Payout request, payout evidence, beneficiary and amount.
- Reconciliation against expected funder payment and supplier settlement.
- Exceptions, short/over payments, reversals and adjustments.
- Customer and partner communication.

A payout or settlement record must be immutable once posted; corrections use linked adjustments with authorisation and reasons. No automated payout without an approved, separately governed payment integration.

### Stage K — Fees, commissions and partner statements
Support effective-dated partner commercial terms, case-level commission calculation, fee breakdown, VAT treatment as configured by finance, expected vs received amounts, approval, disputes, adjustments and statements.

Keep customer charges, funder payments, Oxford fees, partner commissions and internal revenue conceptually separate. No calculation may be presented as final where source terms or receipt evidence are missing. Finance reconciliation must be traceable to the underlying case and source evidence.

### Stage L — Customer service, complaints and aftercare
Provide:
- Customer-visible case status and next required action.
- Secure communication history and templates.
- Complaints with reference, category, severity, owner, acknowledgement, due dates, investigation, outcome, remedy and escalation.
- Privacy/data access or correction requests with identity and authority checks.
- Dispute and incident linking to the relevant application, user, document and event.
- Closure confirmation and reopening/escalation route.
- Retention and deletion handling that preserves records legally required to remain.

### Stage M — Reporting and operational control
Role-scoped dashboards and exports should cover:
- Pipeline by stage, channel, partner, branch, agent, category and funder.
- Ageing, SLA breaches, queue load, stalled cases and next actions.
- Conversion and decline reasons, clearly distinguishing funder outcomes from OFH workflow outcomes.
- Document completeness and review backlog.
- Partner productivity and quality, without exposing other partners' confidential data.
- Funder turnaround and outstanding conditions.
- Settlements, commissions, reconciliation exceptions and aged balances.
- Complaints, incidents, access reviews and audit exceptions.
- Notification delivery, dead-letter items and retry status.

Metrics require definitions, time windows, source fields and access controls. Exports must be audited and protect personal data.

## 5. Cross-cutting platform requirements

### Security and identity
- Secure password hashing, account verification, recovery, session expiry, revocation and device/session visibility.
- MFA or step-up authentication for privileged and sensitive actions, subject to approved implementation.
- Rate limits by account, IP/device and action; enumeration-resistant responses.
- CSRF/origin checks, secure cookies, strict transport, safe headers and XSS protection.
- Effective permission evaluation must include role, overrides, suspension, account status, organisation/branch scope and resource relationship.
- Re-authorise at mutation time and within transaction where race conditions matter.
- Audit privileged actions and sensitive reads/downloads.
- Secrets must be managed in Cloudflare secret bindings or approved secret manager; never committed or placed in client bundles.

### Reliability and integrity
- Idempotency keys for application creation, invitations, submissions, notifications and settlement operations.
- Transactional outbox for business events and notifications.
- Explicit processing states, bounded retries, dead-letter queue and operator replay.
- Concurrency controls and optimistic locking for case edits.
- Database constraints for uniqueness and referential integrity.
- Migration rehearsal, backups, point-in-time recovery where available and tested restore.
- Monitoring, health checks, structured logs, alerts and incident runbooks.

### Accessibility and usability
- Responsive customer and partner flows; mobile-first for sales agents.
- Keyboard operation, readable validation, clear progress and accessible labels.
- Save/resume and recovery after connectivity loss.
- Clear distinction between internal and customer-visible information.
- Plain-language customer notices and clear explanations of what happens next.

### Desktop Windows client
- Windows x64 installer and application, with code signing and reproducible build process.
- Secure OAuth/device or equivalent session flow; no embedded shared credentials or privileged API keys.
- Same central API, permissions, audit and records as cloud portal.
- Secure local token storage, logout/revocation, automatic update policy, rollback and uninstall.
- Local cache is encrypted and minimised; sensitive data is not retained indefinitely or exposed to other Windows users.
- Offline mode must be explicit and constrained. Queue only safe draft work; resolve conflicts and re-authorise before server commit.
- Printing/export controls, diagnostics and support bundle must not leak personal data.
- Desktop/browser parity and revocation tests are release blockers.

## 6. Data model domains to verify

The audit must verify whether the current schema has robust entities and constraints for:
- Partner organisations, branches, memberships, invitations and organisation lifecycle.
- Effective-dated partner terms, referral attribution and commission schedules.
- Customer profiles, business entities, representatives and authority evidence.
- Applications, immutable submission snapshots and application events.
- Consent/declaration records and wording versions.
- Documents, versions, access grants, scan status and retention state.
- Tasks, queues, assignments, notes, communications and SLA events.
- Funder records, submission attempts, acknowledgements, decisions and conditions.
- Fulfilment, payout evidence, settlements, ledger entries and adjustments.
- Complaints, disputes, privacy requests and incidents.
- Notifications, delivery attempts, provider IDs, idempotency and reconciliation.
- Audit events, exports, sessions, devices and access reviews.

Do not add duplicate tables simply to match this list. Reuse existing concepts where their semantics, constraints and access model are correct. Additive migrations only after schema parity, rollback and data-impact review.

## 7. Required implementation sequence

1. Map every existing route, server function, table, migration, permission and test to the lifecycle above.
2. Record each capability as implemented, partial, absent, defective, or not verified. Link source evidence and tests.
3. Fix release-blocking security and integrity defects first: tenant isolation, document access, auth/session controls, state transitions, idempotency and transactional workflows.
4. Implement partner organisation/branch/user provisioning and lifecycle.
5. Implement customer-authorised assisted intake and self-service parity.
6. Complete case work queues, funder submissions/decisions/conditions, fulfilment and settlement workflows.
7. Complete complaints, communications, reporting and audit operations.
8. Build and verify the Windows desktop client against the same central service.
9. Run synthetic end-to-end, security, resilience, migration and restore acceptance.
10. Only then prepare a production release candidate. Production deployment and migrations require a separate explicit approval.

## 8. Release gate

OFH is not ready for general live origination until every critical and high-risk test passes, no unresolved cross-tenant or unauthorised access issue remains, all customer consent and assisted-capture controls are proven, funder and settlement histories are durable, document access is private and audited, recovery is tested, and both cloud and desktop clients pass parity tests.

A green build, successful deployment or populated dashboard is not sufficient evidence of operational readiness.

## 9. South African operating and compliance review

The system must be reviewed by qualified South African legal/compliance professionals for applicability and implementation of POPIA, the National Credit Act and associated regulations, FICA obligations where applicable to the actual role and transaction, electronic communications and transactions requirements, consumer protection, record retention, complaints handling, and contractual obligations with funders and partners.

This document is an engineering and operating specification, not a legal opinion or a claim that OFH is a regulated credit provider. The actual legal obligations depend on the services performed, contractual relationships and transaction structure.
