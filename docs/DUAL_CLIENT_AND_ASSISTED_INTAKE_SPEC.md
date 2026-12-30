# OFH dual-client and partner-assisted application specification

Status: DESIGN BASELINE — NOT IMPLEMENTED
Date: 2026-12-30
Target: Oxford Finance Hub V3
Branch: `feature/partner-assisted-intake-desktop-client-2026-12-30`

## Objective

Extend the existing Cloudflare-hosted Oxford Finance Hub into one shared finance-origination system with:
- Customer self-service through the browser.
- Dealer/partner-assisted applications completed onsite with the customer participating.
- Partner mobile sales-agent access through the responsive cloud application.
- A Windows desktop EXE for partner staff and Oxford office staff.
- One authoritative cloud API, identity system, relational database and private document store. Desktop and browser clients must never maintain separate application databases or require manual record synchronisation.

DigiFi is excluded. Netlify must not be used, selected, recommended, configured or deployed.

## Required application channels

### Customer self-service
A customer can register, verify their account, start/save/resume an application, complete declarations and consent, upload their own documents through the approved private upload flow, submit, track status, answer information requests and access permitted correspondence.

### Partner-assisted onsite application
An approved partner employee may start and capture an application while physically assisting the customer. The workflow must support the customer being present and participating throughout the process.

Minimum controls:
1. Record the partner organisation, branch (when available), staff member and customer account/applicant involved.
2. Capture the customer's explicit authorisation for the partner to assist and record the wording/version, timestamp and method.
3. Distinguish information entered by the partner from information entered or confirmed by the customer.
4. Require the customer to review the completed information and personally confirm declarations and required consents before submission. A partner must not impersonate the customer or make declarations on the customer's behalf.
5. Keep identity, income, banking and other sensitive applicant data protected. Partner access must be purpose-limited and must not grant general access to applicant private documents.
6. Record changes, confirmations, document events and submission actions in an immutable/auditable event history.
7. Permit the customer to continue later through their own account, without losing the partner referral attribution.

### Partner-originated invitation
A partner may create a minimal referral/intake record and invite a customer to complete the application independently. This remains a separate channel from assisted onsite completion.

### Mobile sales agents
Partner agents must be able to use the responsive cloud portal from a phone or tablet. Each agent must have an individual account; shared logins are not acceptable.

## Partner organisation and access model

Support:
- Partner organisation and registration.
- Branches or operating locations.
- Partner administrator/manager.
- Individual sales agents.
- Activation, suspension and revocation of individual agents.
- Assignment of agents to branches.
- Partner-level and branch-level reporting where authorised.

Enforce all access restrictions server-side. A partner may only access its own permitted referrals and operational records. One partner must never see another partner's records. Partner roles must not gain Office or Super Administrator capabilities.

## Windows desktop client

Deliver a signed, installable Windows x64 EXE for partners and Oxford office staff. The desktop client must use the same authenticated cloud services and records as the browser application.

The implementation technology is not yet selected. Evaluate a lightweight desktop shell (including Tauri) against:
- Free/open-source licensing and no per-seat or compulsory subscription fees.
- Secure authentication/session handling and account revocation.
- Compatibility with the existing Cloudflare Worker application and cookie/session model.
- Secure file selection/upload without exposing local files or secrets.
- Automatic updates with integrity/signature verification and a practical R0 distribution path.
- Windows 10/11 compatibility and installation/uninstallation behaviour.
- Accessibility, printing/PDF workflows and support diagnostics.
- Build reproducibility and a maintainable release process.

Do not store applicant PII, identity numbers, financial information or access tokens in localStorage or unencrypted desktop files. Do not promise offline application capture until a separate threat model and encrypted local-storage design are approved. Initial desktop scope may require an internet connection.

## Shared-system acceptance tests

1. Start an application in the browser and continue it in the desktop client.
2. Start an application in the desktop client and continue it in the browser.
3. Open the same record concurrently and verify safe conflict handling.
4. Revoke a user/agent and verify access is removed from both clients.
5. Verify customer self-service and assisted onsite flows remain distinct and correctly attributed.
6. Verify customer authorisation, customer review, declarations and consent are mandatory before assisted submission.
7. Verify a partner cannot submit declarations on behalf of the customer.
8. Verify partner A cannot access partner B's records through UI, direct URL, API or guessed identifiers.
9. Verify partner agents cannot access applicant identity, income or banking documents unless an explicitly approved, narrowly scoped business rule allows a particular document type.
10. Verify desktop and mobile clients enforce the same server-side permissions as the browser.
11. Verify document uploads use private storage, ownership checks, MIME/signature validation, size limits and audit events.
12. Verify desktop installation, upgrade, rollback and uninstall on supported Windows versions.
13. Verify no duplicate database, manual sync process, paid licence or compulsory per-seat subscription is introduced.

## Existing platform boundaries

- Preserve Cloudflare Workers as the application runtime.
- Preserve Neon PostgreSQL via Drizzle and Cloudflare Hyperdrive as the authoritative relational data layer.
- Preserve Supabase Storage for private files only.
- Preserve the existing Cloudflare-native authentication, role and permission system.
- Do not migrate application data, identity, roles, permissions or audit history to a different provider as part of this work.
- Do not expose service credentials or secrets to the desktop/browser client.
- Do not change production flags, routes, DNS, secrets, database, storage policies or deploy production from this feature branch.

## Release gates and work order

1. Map the existing application-intake, referral, customer-claim, consent, permissions and audit flows.
2. Design and test the assisted-on-site workflow using synthetic identities in isolated Preview.
3. Design partner organisation/branch/agent data and server-side scoping tests.
4. Prototype the desktop shell against the existing Preview application without production credentials or real customer data.
5. Run full build, typecheck, unit/integration tests, lint, security review and Windows install/upgrade tests.
6. Complete authenticated Preview acceptance and backup/restore rehearsal.
7. Resolve all production release-gate mismatches and obtain separate explicit production approval before any production change.

## Known current gap

The existing partner referral starter UI instructs the applicant to use their own account and complete the protected application themselves. That supports invitation/referral, but it does not satisfy the required partner-assisted onsite completion workflow. The repository tree also contains no current Tauri, Electron, Wails or other desktop-client implementation. These are confirmed source-level gaps, not proof that no external desktop package exists.

## Non-goals

- Replacing the existing OFH platform with a generic ERP.
- Replacing Cloudflare, Neon or private Supabase Storage without a separately approved technical case.
- Partner access to applicant private documents by default.
- Automated credit decisions, automatic approval/decline, or AI execution of payouts.
- Production deployment or activation of real application/document workflows as part of this design phase.
