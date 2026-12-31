# Legacy SQL migration inventory

- **Repository:** `oxfordgroupza-hue/oxford-finance-hub-v3`
- **Branch at inventory:** `feature/partner-assisted-intake-desktop-client-2026-12-30`
- **Source commit:** `ba8dec74e3cda992e7ec1867aafc7c3390b85255`
- **Archive path:** `netlify/database/migrations/`
- **Inventory scope:** 28 tracked SQL files, M2–M27 plus one asset-catalogue seed file.
- **Purpose:** establish exact tracked source-file identities before migration-runner design.

> The identifiers below are Git blob object IDs (SHA-1), not SHA-256 checksums and not evidence that a migration was applied to any database. A separate SHA-256 manifest and provenance reconciliation are still required. The historical files are preserved as read-only source artefacts; the legacy folder name does not authorise use of Netlify.

| File | Git blob ID |
|---|---|
| 20261107143000_m2_core.sql | 5ca4b45528b25de132930652cb0c7d20d5c06cb7 |
| 20261107143100_m2_business_tables.sql | c478187007b9cfa913c2a4acf7a766b235f4083f |
| 20261108130000_m4_reusable_referral_codes.sql | 1cfafe8bbc3580a1567cb43ba7ba2f3aec847d89 |
| 20261108140000_m4_append_only_application_history.sql | 92c568046a22a08860014ff5286100b085997043 |
| 20261108150000_m5_least_privilege_office_roles.sql | e9f3f190df3d717818b33ecfce8c22f0d76b8006 |
| 20261108160000_m5_partner_self_service_permissions.sql | 36a1d75c5c654ed31599be0eae8640a21ecd50e0 |
| 20261109100000_m8_seed_catalogue_and_content.sql | fd870deb7f34d9dfc198bd8152371fd738801f99 |
| 20261110100000_m9_industry_asset_catalogue.sql | a28a2ed9c3579e9aac7bd6ff45b0834c4165cc9d |
| 20261110120000_m10_partner_document_upload_control.sql | ff927b5ea529467b53d6fd14c03f019ca40b9b3e |
| 20261110150000_seed_initial_oxford_asset_catalogue.sql | 378b752d206a553e68e87b63bed69750813dbd46 |
| 20261110170000_m11_secure_office_applicant_intakes.sql | 2fddcd96a9685df68416ba739341bbeb37f07f09 |
| 20261110190000_m12_immutable_settlement_records.sql | 3e9fbc49fcc42d80fb4a5ae56b2ba1d003ae39c3 |
| 20261110200000_m13_settlement_uniqueness.sql | 7b3762e849317ece13d4ab5276656b8c03f29787 |
| 20261110210000_m14_settlement_adjustments.sql | 8eaf1651c2a0dc68d65f679a4ad193afe54bc1dc |
| 20261110220000_m15_settlement_adjustment_validation.sql | ac0e51699776b688ed4f51f6f580b841c9a695af |
| 20261110230000_m16_document_upload_limit.sql | d6a8ae7dffeecc790acb372d2d59143281cec51b |
| 20261111090000_m17_credit_assessment_reports.sql | 74a86f66fb0e035e5ca0e2f67ac6235859a77de4 |
| 20261111110000_m18_verified_bank_transaction_evidence.sql | 203763a4df1300adea3fd254ca19719ffc6a2c40 |
| 20261111130000_m19_statement_period_and_explicit_pending_review.sql | f46d82267048cb7bcde018e59031d9f356db75c3 |
| 20261111150000_m20_configurable_credit_assessment_rules.sql | 180159f85010650804133c8426c03e372d9a0814 |
| 20261111170000_m21_partner_commercial_terms.sql | 4992f0b319a5acfe6f5de80b374ede140a5ba548 |
| 20261111190000_m22_applicant_identity_encryption.sql | 300018d0a7619c05e504ac17a2cc02190642d305 |
| 20261111200000_m23_seed_access_control.sql | c625ad0d8ed41ec597155c7efa856373c9689b54 |
| 20261111210000_m23_initial_super_admin_provisioning.sql | f7a4ba094d44a6cff4c6b4c993977f428cf58e3c |
| 20261111230000_m24_restricted_directory_identity_index.sql | 44997aa27b9526bba5b8cd75a0e006c15164f5da |
| 20261111231500_m25_restricted_directory_permissions.sql | 10d0caf5047dd06c6fdfa37ba1f9315508a0726d |
| 20261111233000_m26_support_request_phone_directory_search.sql | 5a0c105a20fba9ad41e2fcccc5daab452c7b3f86 |
| 20261124190000_m27_cloudflare_native_auth.sql | cb895767cf4477c1f2a33e8f5bdda67410ddb94c |

## Runner-design observations

A source sample confirms that these files cannot safely be executed by naively splitting on semicolons:

- The first M2 core file has no explicit top-level `BEGIN`/`COMMIT` wrapper.
- M27 contains its own explicit `BEGIN` and `COMMIT`.
- M16 contains a PL/pgSQL function body with internal semicolons and a dollar-quoted block.
- Other files include multi-statement DDL and data seeding.

A migration runner must therefore preserve PostgreSQL statement parsing and transaction semantics. It must explicitly handle files with their own transaction control, files without it, and non-transactional PostgreSQL operations if any are found in the complete inventory. Do not wrap every file blindly, strip transaction statements blindly, or split SQL with a regular expression.

## Gaps and cautions

- The historical sequence skips labels M3, M6 and M7; this inventory does not infer that those migrations ever existed.
- M23 has two separate files; their ordering is determined by the timestamped filenames, not by the shared label alone.
- The seed file is not assigned an M-number and must remain in the verified dependency order.
- The inventory does not prove application to Preview or production, exact historical application times, or current schema equivalence.
- No migration runner, baseline attestation, SHA-256 manifest, M28 or production migration is created by this inventory.
