-- OFH V3 historical schema fingerprint.
-- READ ONLY: this query does not create tables, write migration history, or alter data.
-- Run against an isolated Cloudflare Preview database before adopting a migration baseline.
-- A passing fingerprint proves expected schema/seed sentinels exist; it does NOT prove
-- the historical migration files were applied in this exact order or that their bytes
-- match this database. Do not use it as a substitute for an authorised baseline attestation.

WITH checks(migration_id, check_name, passed) AS (
  SELECT 'M2', 'core application and role tables',
    to_regclass('public.users') IS NOT NULL
    AND to_regclass('public.finance_applications') IS NOT NULL
    AND to_regclass('public.roles') IS NOT NULL
  UNION ALL SELECT 'M4', 'reusable referral code index',
    to_regclass('public.referrals_code_idx') IS NOT NULL
    AND to_regclass('public.referrals_code_uq') IS NULL
  UNION ALL SELECT 'M4', 'append-only history triggers',
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'audit_events_no_update' AND NOT tgisinternal)
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'consent_records_no_delete' AND NOT tgisinternal)
  UNION ALL SELECT 'M5', 'partner self-service permission seed',
    EXISTS (SELECT 1 FROM public.permissions WHERE key = 'partner_referrals.create')
    AND EXISTS (SELECT 1 FROM public.roles WHERE key = 'partner')
  UNION ALL SELECT 'M8', 'finance product and site content seeds',
    EXISTS (SELECT 1 FROM public.finance_products WHERE category = 'vehicle')
    AND EXISTS (SELECT 1 FROM public.site_content WHERE key = 'home.hero.intro')
  UNION ALL SELECT 'M9', 'asset catalogue tables and application snapshots',
    to_regclass('public.asset_industries') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'finance_applications' AND column_name = 'asset_type_id')
  UNION ALL SELECT 'M10', 'partner upload permission flag',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'partner_registrations' AND column_name = 'can_upload_supporting_documents')
  UNION ALL SELECT 'M11', 'office intake and creator attribution',
    to_regclass('public.application_intakes') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'finance_applications' AND column_name = 'creator_user_id')
  UNION ALL SELECT 'M12', 'immutable settlement records',
    to_regclass('public.settlement_records') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'settlement_records_immutable' AND NOT tgisinternal)
  UNION ALL SELECT 'M13', 'one settlement per application',
    to_regclass('public.settlement_records_application_uq') IS NOT NULL
  UNION ALL SELECT 'M14', 'settlement adjustments',
    to_regclass('public.settlement_adjustments') IS NOT NULL
  UNION ALL SELECT 'M15', 'settlement adjustment validation',
    to_regprocedure('public.validate_settlement_adjustment_insert()') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'settlement_adjustments_validate_insert' AND NOT tgisinternal)
  UNION ALL SELECT 'M16', 'concurrent document cap enforcement',
    to_regprocedure('public.enforce_application_document_limit()') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'application_documents_limit_before_insert' AND NOT tgisinternal)
  UNION ALL SELECT 'M17', 'versioned credit assessments',
    to_regclass('public.credit_assessment_report_versions') IS NOT NULL
  UNION ALL SELECT 'M18', 'immutable transaction evidence',
    to_regclass('public.credit_assessment_transaction_evidence_reviews') IS NOT NULL
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'credit_assessment_transaction_evidence_immutable' AND NOT tgisinternal)
  UNION ALL SELECT 'M19', 'statement period and needs review',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'credit_assessment_transaction_evidence' AND column_name = 'statement_period_start')
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'credit_assessment_transaction_evidence' AND column_name = 'initial_classification')
  UNION ALL SELECT 'M20', 'versioned assessment rules',
    to_regclass('public.credit_assessment_rules') IS NOT NULL
  UNION ALL SELECT 'M21', 'partner commercial terms and settlement snapshots',
    to_regclass('public.partner_commercial_terms') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'settlement_records' AND column_name = 'partner_commercial_terms_id')
  UNION ALL SELECT 'M22', 'encrypted applicant identity envelope',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'application_intakes' AND column_name = 'applicant_pii_ciphertext')
    AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_pii_envelope_consistency_check')
  UNION ALL SELECT 'M23', 'system access-control catalogue',
    EXISTS (SELECT 1 FROM public.permissions WHERE key = 'directory.view')
    AND EXISTS (SELECT 1 FROM public.roles WHERE key = 'super_administrator' AND is_reserved)
  UNION ALL SELECT 'M23', 'reserved role invariant',
    EXISTS (SELECT 1 FROM public.roles WHERE key = 'super_administrator' AND audience = 'office' AND is_reserved AND is_active)
  UNION ALL SELECT 'M24', 'restricted identity fingerprint index',
    to_regclass('public.finance_applications_identity_fingerprint_idx') IS NOT NULL
  UNION ALL SELECT 'M25', 'separate identity-number permission',
    EXISTS (SELECT 1 FROM public.permissions WHERE key = 'identity_records.view')
  UNION ALL SELECT 'M26', 'support phone search',
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'support_requests' AND column_name = 'phone')
    AND to_regclass('public.support_requests_phone_idx') IS NOT NULL
  UNION ALL SELECT 'M27', 'Cloudflare-native authentication tables',
    to_regclass('public.auth_credentials') IS NOT NULL
    AND to_regclass('public.auth_sessions') IS NOT NULL
    AND to_regclass('public.auth_challenges') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'email_verified_at')
)
SELECT migration_id, check_name, passed
FROM checks
ORDER BY migration_id, check_name;
