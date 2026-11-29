# Oxford Project Operating Standard

Version: 2.1
Created: 2026-11-27

This document defines the working method to be copied into every Oxford project repository. It is a project-management and continuity document; it must not change application behaviour, production configuration, secrets, databases, DNS, or deployment settings.

## Purpose

Prevent project confusion, repeated work, unsupported claims, accidental production changes, and loss of progress between work sessions.

## Mandatory Cloudflare platform policy

**Cloudflare is the mandatory default platform for Oxford Business Group projects. Netlify is not to be used.**

1. All new Oxford projects, services, websites, APIs, scheduled jobs, deployment workflows and infrastructure decisions must use Cloudflare services wherever technically suitable.
2. Any function previously performed by Netlify—including hosting, builds/deployments, previews, serverless functions, scheduled functions, forms, identity/authentication, database-related features or edge routing—must be evaluated for a Cloudflare-native replacement. Do not assume that every Netlify product has a direct one-to-one Cloudflare equivalent; identify the exact function and choose the appropriate Cloudflare architecture.
3. **Netlify must never be selected, recommended, introduced, configured, or used by default.** It may only be considered where a documented, genuinely imperative requirement cannot reasonably be met with Cloudflare or another already-approved platform, and only after the user explicitly authorises that specific use or directly asks for Netlify.
4. Convenience, familiarity, an existing README, a template default, or a previous project decision is not sufficient justification to use Netlify. This prohibition remains in force unless the user changes it.
5. Use Cloudflare services according to their actual roles: Workers for server-side logic, APIs and edge execution; Pages for suitable website hosting and builds; D1 for suitable relational data; R2 for object/file storage; and Cloudflare-native routing, security and scheduled execution where appropriate. Validate product capabilities, plan limits, compatibility, backup, data residency, security and cost before committing to an architecture.
6. This is **Cloudflare-first, not Cloudflare-only**. Existing approved non-Netlify services may remain where they provide a required capability and replacing them would create unnecessary risk. Do not force migrations or substitute services without technical assessment and user approval.
7. Existing Netlify-dependent code, configuration, documentation or production systems are legacy dependencies to be assessed and replaced—not permission to continue using Netlify. Until an approved replacement is implemented and verified, do not remove or disrupt the existing dependency.
8. Do not migrate, deploy, change DNS/routes, alter authentication, move databases/files, change secrets, or modify production merely because this policy has been adopted. Such changes require separate, explicit approval.
9. Before any migration, map the current function, data, integrations, authentication/session behaviour, notifications, security controls, costs and rollback path. Verify the replacement in a non-production environment and obtain approval before production cutover.
10. Repository documentation and project state must state the actual provider and distinguish verified live infrastructure from intended architecture. If documentation conflicts with live evidence or this policy, record the discrepancy and resolve it safely; never silently assume a migration has occurred.

### Project-specific Cloudflare status rules

- Oxford Finance Hub V3: Cloudflare Workers production hostname routing has been verified. The exact Git branch/commit behind the active Worker version remains unresolved. Existing Netlify references in V3 documentation are legacy documentation and do not override this policy. Do not alter the live Worker or remove dependencies until provenance and replacement requirements are established.
- Oxford Business Group corporate website: Cloudflare Pages is the documented hosting target. The exact deployed production commit must be verified independently.
- Oxford Payload CMS: Cloudflare Workers/OpenNext with D1/R2 is the documented target. No Cloudflare resources or production deployment are confirmed; Free-plan compatibility and staging workflows must be proven first.
- Other Oxford projects: apply this policy after discovering their actual repositories, services and requirements. Do not invent deployment status.

## Source-of-truth order

When information conflicts, use this order:

1. The current repository and its actual files.
2. The exact branch and commit being discussed or deployed.
3. Current provider configuration and deployment records.
4. Test reports, CI results, logs, and dated acceptance evidence.
5. The project's `PROJECT_STATE.md` record.
6. Conversation history and remembered context.

Conversation history is useful for intent and decisions, but it must not override newer technical evidence. If the evidence conflicts or cannot be established, stop and label the item unresolved rather than guessing.

## Mandatory start-of-session checks

Before proposing work, changing files, or asking the user to perform a task:

1. Confirm the exact project and repository.
2. Confirm the branch being inspected and its current commit.
3. Identify the actual deployment source branch/commit and production target, where applicable.
4. Read this standard and the project's `PROJECT_STATE.md`.
5. Check relevant recent commits, test evidence, deployment records, and known issues.
6. State what is already complete and what remains unresolved.
7. Select the smallest next action that addresses a verified outstanding item.

Do not assume the default branch is the production branch. Do not assume the most recently mentioned branch is still active.

## Rules against repeated work

- Never ask the user to repeat a test recorded as passed unless a specific change, regression, expiry, or mismatch makes a retest necessary.
- Before requesting a retest, identify what changed since the successful test and why that change affects the result.
- Preserve prior test evidence with its date, commit, environment, result, and source.
- Do not describe a test as independently verified unless its evidence was actually inspected in the current work.
- If the user reports a test passed but its evidence is not accessible, record it as user-reported passed, not as newly independently verified.

## Evidence and status labels

Use only these labels:

- **VERIFIED** — supported by current, inspected technical evidence.
- **USER-REPORTED PASS** — the user explicitly reported success, but the underlying evidence was not independently inspected.
- **PENDING** — not yet tested or not yet confirmed.
- **FAILED** — a failure is supported by evidence.
- **BLOCKED** — progress requires an identified dependency or permission.
- **NOT APPLICABLE** — the item does not apply to this project.

A successful build or deployment does not, by itself, prove that the live user journey works. Distinguish build, deployment, browser behaviour, integration delivery, data persistence, and end-to-end acceptance.

## Search Console reporting and SEO monitoring data integrity (mandatory)

This section applies to Oxford Business Group corporate, Oxford Finance Hub, and any combined-domain Search Console monitoring or SEO Intelligence workflow.

1. **Never silently exclude data.** Include all relevant Search Console observations in the section where they belong, including incomplete, unsettled, delayed, fragmented, anomalous, inconsistent, partial, or otherwise questionable data. Do not omit newer dates merely because they may be incomplete.
2. Preserve the requested reporting windows and comparisons. Report the complete requested window and label each date or aggregate as settled, provisional/incomplete, delayed, fragmented, missing, or invalid as applicable. If a comparison is not like-for-like, show the available values and explain the limitation; do not silently shorten or replace the window.
3. Distinguish explicitly between: (a) true zero performance; (b) missing/unavailable data; (c) incomplete or delayed reporting; (d) privacy-filtered/hidden query rows; (e) unconfigured or unavailable trackers; (f) collection/API/query errors; and (g) a valid empty result. These states are not interchangeable.
4. Respect Search Console's typical reporting latency (often approximately 2–3 days, which can vary). Treat recent dates as provisional where appropriate, but still display them. Never infer zero from a date that has not finished processing.
5. For each URL-prefix property and the sc-domain portfolio cross-check, retain property scope and search intent separately. Do not add domain-property totals to URL-prefix totals as if they were independent traffic.
6. Daily monitoring must inspect clicks and impressions over the latest 28 days, sustained changes over 60 days, the latest 7 settled days versus the preceding 7 settled days, and lost tracked URLs wherever a tracker exists. Show provisional daily observations alongside settled observations, clearly labelled.
7. When a meaningful signal fires, cross-check confirmed Google Search ranking updates and relevant technical/site changes before attributing cause. Do not claim an algorithm impact from temporal coincidence alone.
8. Query/page change classifications (new, lost, improved, declined) must use comparable periods and state the comparison basis. If the prior period has no data or insufficient observations, label classifications as unassessable rather than manufacturing zero changes.
9. Indexing and sitemap reporting must distinguish tracker coverage from Google's indexed counts, sitemap submitted/discovered counts, sitemap download status, and URL performance. Null/unavailable fields must not be reported as zero.
10. Every SEO report must finish with an evidence-based technical assessment: what is established, what remains uncertain, plausible causes ranked by evidence, the recommended development/debugging fix, and explicit verification/acceptance criteria. Recommendations must be practical and free where possible; do not recommend paid SEO tools, artificial traffic, spam backlinks, or bulk low-quality content.
11. Search Console and SEO monitoring tasks are read-only unless the user separately authorises a specific change. Do not change site content, submit sitemaps, request indexing, alter Search Console settings, create annotations, or publish material under a read-only instruction.
12. Record the extraction timestamp, timezone, exact property, dimensions, filters, date windows, row limits/pagination status, and data completeness where the integration permits. Preserve raw response or query evidence so future comparisons can be reproduced.

## Change safety

- Read before writing. Inspect the target file and branch before editing.
- Do not change production, deployment routing, DNS, secrets, access controls, databases, storage, or customer-facing workflows unless the user has authorised that specific change.
- Prefer a feature or documentation branch and a reviewable pull request for code changes.
- Documentation-only changes must be kept separate from application changes where practical.
- Never place secrets, private keys, credentials, personal customer data, or sensitive tokens in project records.
- Never invent environment values. Record secret names and whether they are configured; never record secret values.
- Before a change, state its intended scope and possible impact. After a change, record the exact commit and verification result.
- If a change fails, stop, preserve the error, and assess rollback rather than stacking speculative fixes.

## Required project record

Every repository using this standard should contain a `PROJECT_STATE.md` with:

1. Project identity and purpose.
2. Canonical repository URL.
3. Current working branch and commit (dated).
4. Production and preview targets, if applicable.
5. Deployment source branch and deployed commit, if applicable.
6. Completed features and decisions.
7. Test register: test, status label, date, environment, commit, evidence location.
8. Outstanding work, ordered by priority.
9. Confirmed defects and blockers.
10. Integrations and configuration status, recording names only—not secret values.
11. Recent change log with commit links.
12. Last verified date and next precise action.

Each project must have its own project-specific state. Never copy one project's URLs, branches, secrets, test results, architecture, or outstanding tasks into another project's state.

## Session close-out

At the end of meaningful work:

1. Update `PROJECT_STATE.md` with what changed and what did not change.
2. Record exact commit IDs and evidence links.
3. Mark tests with the correct evidence status.
4. List only genuinely outstanding work.
5. State whether production was affected.
6. Give one clear next action for the next session.

## Resume shorthand

If the user sends a recognised continuation shorthand (such as `.` or `>`), resume from the latest project record and verify the current repository state. Do not restart the project or ask the user to repeat known information. If the repository or state record is unavailable, explain the exact limitation and use available evidence before asking for anything.

## Project-specific status template

Use this structure in each project's `PROJECT_STATE.md`:

```md
# Project State

Last verified: YYYY-MM-DD
Status: IN PROGRESS | BLOCKED | MAINTENANCE | COMPLETE

## Identity
- Project:
- Purpose:
- Repository:
- Canonical production URL:

## Source and deployment
- Working branch:
- Working commit:
- Deployment provider:
- Deployment source branch:
- Deployed commit:
- Preview URL:
- Production URL:
- Production changed during last session: YES | NO

## Completed work
- [VERIFIED / USER-REPORTED PASS] Item — date, commit, evidence

## Test register
| Test | Status | Date | Environment | Commit | Evidence |
|---|---|---|---|---|---|

## Outstanding work
1. [PENDING] Specific task and why it remains outstanding.

## Confirmed defects and blockers
- None, or list evidence-backed items.

## Integrations and configuration
- Integration name — configured status; no secret values.

## Recent changes
- Date — change — commit — verification.

## Next action
- One specific, evidence-based next action.
```

This standard is a working control, not proof that any particular feature is complete. Project-specific facts must be verified and maintained separately.
