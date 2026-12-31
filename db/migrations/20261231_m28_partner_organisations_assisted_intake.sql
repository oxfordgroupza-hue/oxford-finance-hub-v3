-- M28: partner organisations, invitations, assisted intake and immutable lifecycle events.
-- Forward-only. Designed against the isolated cloudflare-preview catalogue on 2026-12-31.
-- Do not apply to shared Preview or Production without the approved migration process.

-- The composite FK from partner invitations binds the challenge to the invited user.
-- Fail closed unless this is the expected pre-M28 schema and runtime role/function exist.
SELECT 1 / CASE WHEN
  to_regclass('public.application_intakes') IS NOT NULL
  AND to_regclass('public.auth_challenges') IS NOT NULL
  AND to_regclass('public.users') IS NOT NULL
  AND to_regclass('public.partner_organisations') IS NULL
  AND to_regclass('public.partner_branches') IS NULL
  AND to_regclass('public.partner_memberships') IS NULL
  AND to_regclass('public.partner_membership_branches') IS NULL
  AND to_regclass('public.partner_invitations') IS NULL
  AND to_regclass('public.partner_invitation_branches') IS NULL
  AND to_regclass('public.partner_assisted_sessions') IS NULL
  AND to_regclass('public.partner_assisted_session_events') IS NULL
  AND to_regclass('public.auth_challenges_user_id_id_uq') IS NULL
  AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='application_intakes' AND column_name='partner_organisation_id')
  AND to_regprocedure('public.reject_oxford_history_mutation()') IS NOT NULL
  AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname='oxford_hub_runtime')
  THEN 1 ELSE 0 END AS m28_preconditions_pass;
CREATE UNIQUE INDEX auth_challenges_user_id_id_uq ON public.auth_challenges (user_id, id);

CREATE TABLE public.partner_organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  trading_name text,
  organisation_type text NOT NULL,
  registration_number text,
  status text NOT NULL DEFAULT 'draft',
  relationship_manager_user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  approved_at timestamptz,
  suspended_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  suspended_at timestamptz,
  suspension_reason text,
  declined_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  declined_at timestamptz,
  decline_reason text,
  closed_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  closed_at timestamptz,
  closure_reason text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_organisations_type_check CHECK (organisation_type IN ('company', 'sole_proprietor', 'partnership', 'trust', 'non_profit', 'other')),
  CONSTRAINT partner_organisations_status_check CHECK (status IN ('draft', 'pending_review', 'approved', 'suspended', 'declined', 'closed')),
  CONSTRAINT partner_organisations_version_check CHECK (version > 0),
  CONSTRAINT partner_organisations_legal_name_check CHECK (length(btrim(legal_name)) >= 2),
  CONSTRAINT partner_organisations_approved_state_check CHECK (status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CONSTRAINT partner_organisations_suspended_state_check CHECK (status <> 'suspended' OR (suspended_by IS NOT NULL AND suspended_at IS NOT NULL AND length(btrim(coalesce(suspension_reason, ''))) >= 10)),
  CONSTRAINT partner_organisations_declined_state_check CHECK (status <> 'declined' OR (declined_by IS NOT NULL AND declined_at IS NOT NULL AND length(btrim(coalesce(decline_reason, ''))) >= 10)),
  CONSTRAINT partner_organisations_closed_state_check CHECK (status <> 'closed' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL AND length(btrim(coalesce(closure_reason, ''))) >= 10))
);
CREATE UNIQUE INDEX partner_organisations_registration_number_ci_uq ON public.partner_organisations (lower(btrim(registration_number))) WHERE registration_number IS NOT NULL;
CREATE INDEX partner_organisations_status_idx ON public.partner_organisations (status, created_at);
CREATE INDEX partner_organisations_manager_idx ON public.partner_organisations (relationship_manager_user_id, status);

CREATE TABLE public.partner_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES public.partner_organisations(id) ON DELETE RESTRICT,
  branch_code text NOT NULL,
  display_name text NOT NULL,
  contact_name text,
  contact_email text,
  contact_phone text,
  address_line_1 text,
  address_line_2 text,
  suburb text,
  city text,
  province text,
  postal_code text,
  country text NOT NULL DEFAULT 'South Africa',
  status text NOT NULL DEFAULT 'active',
  suspended_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  suspended_at timestamptz,
  suspension_reason text,
  closed_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  closed_at timestamptz,
  closure_reason text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_branches_status_check CHECK (status IN ('active', 'suspended', 'closed')),
  CONSTRAINT partner_branches_version_check CHECK (version > 0),
  CONSTRAINT partner_branches_suspension_state_check CHECK (status <> 'suspended' OR (suspended_by IS NOT NULL AND suspended_at IS NOT NULL AND length(btrim(coalesce(suspension_reason, ''))) >= 10)),
  CONSTRAINT partner_branches_closed_state_check CHECK (status <> 'closed' OR (closed_by IS NOT NULL AND closed_at IS NOT NULL AND length(btrim(coalesce(closure_reason, ''))) >= 10)),
  CONSTRAINT partner_branches_code_check CHECK (length(btrim(branch_code)) BETWEEN 1 AND 40),
  CONSTRAINT partner_branches_name_check CHECK (length(btrim(display_name)) >= 2),
  CONSTRAINT partner_branches_organisation_id_uq UNIQUE (organisation_id, id)
);
CREATE UNIQUE INDEX partner_branches_organisation_code_ci_uq ON public.partner_branches (organisation_id, lower(btrim(branch_code)));
CREATE INDEX partner_branches_organisation_status_idx ON public.partner_branches (organisation_id, status);

CREATE TABLE public.partner_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES public.partner_organisations(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  role text NOT NULL,
  status text NOT NULL DEFAULT 'invited',
  invited_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  activated_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  activated_at timestamptz,
  suspended_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  suspended_at timestamptz,
  suspension_reason text,
  revoked_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  revocation_reason text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_memberships_role_check CHECK (role IN ('organisation_admin', 'branch_manager', 'sales_agent', 'finance_coordinator', 'read_only')),
  CONSTRAINT partner_memberships_status_check CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),
  CONSTRAINT partner_memberships_version_check CHECK (version > 0),
  CONSTRAINT partner_memberships_invited_actor_check CHECK (status <> 'invited' OR invited_by IS NOT NULL),
  CONSTRAINT partner_memberships_active_timestamp_check CHECK (status <> 'active' OR (activated_at IS NOT NULL AND activated_by IS NOT NULL)),
  CONSTRAINT partner_memberships_suspension_timestamp_check CHECK (status <> 'suspended' OR (suspended_at IS NOT NULL AND suspended_by IS NOT NULL AND length(btrim(coalesce(suspension_reason, ''))) >= 10)),
  CONSTRAINT partner_memberships_revocation_timestamp_check CHECK (status <> 'revoked' OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(btrim(coalesce(revocation_reason, ''))) >= 10)),
  CONSTRAINT partner_memberships_organisation_id_uq UNIQUE (organisation_id, id),
  CONSTRAINT partner_memberships_organisation_id_user_uq UNIQUE (organisation_id, id, user_id)
);
CREATE UNIQUE INDEX partner_memberships_organisation_user_uq ON public.partner_memberships (organisation_id, user_id) WHERE status <> 'revoked';
CREATE INDEX partner_memberships_user_status_idx ON public.partner_memberships (user_id, status);
CREATE INDEX partner_memberships_organisation_status_idx ON public.partner_memberships (organisation_id, status);

CREATE TABLE public.partner_membership_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  assigned_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  revoked_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  revocation_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_membership_branches_membership_fk FOREIGN KEY (organisation_id, membership_id) REFERENCES public.partner_memberships(organisation_id, id) ON DELETE CASCADE,
  CONSTRAINT partner_membership_branches_branch_fk FOREIGN KEY (organisation_id, branch_id) REFERENCES public.partner_branches(organisation_id, id) ON DELETE RESTRICT,
  CONSTRAINT partner_membership_branches_revocation_check CHECK ((revoked_at IS NULL AND revoked_by IS NULL AND revocation_reason IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND length(btrim(coalesce(revocation_reason, ''))) >= 10))
);
CREATE UNIQUE INDEX partner_membership_branches_active_uq ON public.partner_membership_branches (organisation_id, membership_id, branch_id) WHERE revoked_at IS NULL;
CREATE INDEX partner_membership_branches_branch_active_idx ON public.partner_membership_branches (organisation_id, branch_id, revoked_at);

CREATE TABLE public.partner_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  invited_user_id uuid NOT NULL,
  invited_role text NOT NULL,
  auth_challenge_id uuid,
  invited_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  delivery_status text NOT NULL DEFAULT 'not_queued',
  provider_message_id text,
  expires_at timestamptz NOT NULL,
  sent_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_invitations_membership_user_fk FOREIGN KEY (organisation_id, membership_id, invited_user_id) REFERENCES public.partner_memberships(organisation_id, id, user_id) ON DELETE CASCADE,
  CONSTRAINT partner_invitations_challenge_user_fk FOREIGN KEY (invited_user_id, auth_challenge_id) REFERENCES public.auth_challenges(user_id, id) ON DELETE RESTRICT,
  CONSTRAINT partner_invitations_role_check CHECK (invited_role IN ('organisation_admin', 'branch_manager', 'sales_agent', 'finance_coordinator', 'read_only')),
  CONSTRAINT partner_invitations_status_check CHECK (status IN ('draft', 'pending_delivery', 'sent', 'accepted', 'expired', 'revoked')),
  CONSTRAINT partner_invitations_delivery_status_check CHECK (delivery_status IN ('not_queued', 'queued', 'sent', 'failed', 'unknown')),
  CONSTRAINT partner_invitations_acceptance_check CHECK ((status = 'accepted' AND accepted_at IS NOT NULL AND auth_challenge_id IS NOT NULL) OR (status <> 'accepted' AND accepted_at IS NULL)),
  CONSTRAINT partner_invitations_sent_timestamp_check CHECK (status <> 'sent' OR sent_at IS NOT NULL),
  CONSTRAINT partner_invitations_delivery_timestamp_check CHECK (delivery_status <> 'sent' OR sent_at IS NOT NULL),
  CONSTRAINT partner_invitations_revocation_check CHECK ((status = 'revoked' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL) OR (status <> 'revoked' AND revoked_at IS NULL AND revoked_by IS NULL)),
  CONSTRAINT partner_invitations_organisation_id_uq UNIQUE (organisation_id, id)
);
CREATE UNIQUE INDEX partner_invitations_challenge_uq ON public.partner_invitations (auth_challenge_id) WHERE auth_challenge_id IS NOT NULL;
CREATE UNIQUE INDEX partner_invitations_one_pending_per_membership_uq ON public.partner_invitations (membership_id) WHERE status IN ('draft', 'pending_delivery', 'sent');
CREATE INDEX partner_invitations_organisation_status_idx ON public.partner_invitations (organisation_id, status, created_at);

CREATE TABLE public.partner_invitation_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL,
  invitation_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_invitation_branches_invitation_fk FOREIGN KEY (organisation_id, invitation_id) REFERENCES public.partner_invitations(organisation_id, id) ON DELETE CASCADE,
  CONSTRAINT partner_invitation_branches_branch_fk FOREIGN KEY (organisation_id, branch_id) REFERENCES public.partner_branches(organisation_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX partner_invitation_branches_invitation_branch_uq ON public.partner_invitation_branches (invitation_id, branch_id);

ALTER TABLE public.application_intakes
  ADD COLUMN partner_organisation_id uuid,
  ADD COLUMN partner_branch_id uuid,
  ADD COLUMN partner_agent_user_id uuid;
ALTER TABLE public.application_intakes
  ADD CONSTRAINT application_intakes_partner_organisation_id_fkey FOREIGN KEY (partner_organisation_id) REFERENCES public.partner_organisations(id) ON DELETE SET NULL,
  ADD CONSTRAINT application_intakes_partner_agent_user_id_fkey FOREIGN KEY (partner_agent_user_id) REFERENCES public.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT application_intakes_partner_branch_fk FOREIGN KEY (partner_organisation_id, partner_branch_id) REFERENCES public.partner_branches(organisation_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT application_intakes_partner_branch_consistency_check CHECK (partner_branch_id IS NULL OR partner_organisation_id IS NOT NULL);
CREATE UNIQUE INDEX application_intakes_partner_organisation_id_uq ON public.application_intakes (partner_organisation_id, id);
CREATE UNIQUE INDEX application_intakes_partner_open_email_uq ON public.application_intakes (partner_organisation_id, applicant_email_fingerprint)
  WHERE partner_organisation_id IS NOT NULL AND applicant_email_fingerprint IS NOT NULL AND claimed_at IS NULL AND revoked_at IS NULL AND status IN ('pending_invitation', 'invitation_sent');

CREATE TABLE public.partner_assisted_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL,
  organisation_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  agent_user_id uuid NOT NULL,
  intake_id uuid NOT NULL REFERENCES public.application_intakes(id) ON DELETE RESTRICT,
  customer_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  customer_id uuid REFERENCES public.customers(id) ON DELETE RESTRICT,
  application_id uuid REFERENCES public.finance_applications(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'awaiting_customer',
  verification_method text,
  customer_verified_at timestamptz,
  customer_confirmed_at timestamptz,
  submitted_at timestamptz,
  expires_at timestamptz NOT NULL,
  expired_at timestamptz,
  cancelled_by uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  cancellation_reason text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_assisted_sessions_branch_fk FOREIGN KEY (organisation_id, branch_id) REFERENCES public.partner_branches(organisation_id, id) ON DELETE RESTRICT,
  CONSTRAINT partner_assisted_sessions_intake_org_fk FOREIGN KEY (organisation_id, intake_id) REFERENCES public.application_intakes(partner_organisation_id, id) ON DELETE RESTRICT,
  CONSTRAINT partner_assisted_sessions_membership_agent_fk FOREIGN KEY (organisation_id, membership_id, agent_user_id) REFERENCES public.partner_memberships(organisation_id, id, user_id) ON DELETE RESTRICT,
  CONSTRAINT partner_assisted_sessions_status_check CHECK (status IN ('awaiting_customer', 'customer_verified', 'submitted', 'expired', 'cancelled')),
  CONSTRAINT partner_assisted_sessions_verification_method_check CHECK (verification_method IS NULL OR verification_method IN ('verified_oxford_account_email')),
  CONSTRAINT partner_assisted_sessions_customer_identity_check CHECK ((customer_user_id IS NULL AND customer_id IS NULL AND customer_verified_at IS NULL AND verification_method IS NULL) OR (customer_user_id IS NOT NULL AND customer_id IS NOT NULL AND customer_verified_at IS NOT NULL AND verification_method IS NOT NULL)),
  CONSTRAINT partner_assisted_sessions_application_check CHECK (status NOT IN ('customer_verified', 'submitted') OR (application_id IS NOT NULL AND customer_user_id IS NOT NULL AND customer_verified_at IS NOT NULL)),
  CONSTRAINT partner_assisted_sessions_submission_check CHECK ((status = 'submitted' AND customer_confirmed_at IS NOT NULL AND submitted_at IS NOT NULL AND application_id IS NOT NULL) OR (status <> 'submitted' AND customer_confirmed_at IS NULL AND submitted_at IS NULL)),
  CONSTRAINT partner_assisted_sessions_expiry_check CHECK ((status = 'expired' AND expired_at IS NOT NULL) OR (status <> 'expired' AND expired_at IS NULL)),
  CONSTRAINT partner_assisted_sessions_cancellation_check CHECK ((status = 'cancelled' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND length(btrim(coalesce(cancellation_reason, ''))) >= 10) OR (status <> 'cancelled' AND cancelled_by IS NULL AND cancelled_at IS NULL AND cancellation_reason IS NULL)),
  CONSTRAINT partner_assisted_sessions_version_check CHECK (version > 0)
);
CREATE UNIQUE INDEX partner_assisted_sessions_reference_uq ON public.partner_assisted_sessions (reference);
CREATE UNIQUE INDEX partner_assisted_sessions_intake_uq ON public.partner_assisted_sessions (intake_id);
CREATE UNIQUE INDEX partner_assisted_sessions_application_uq ON public.partner_assisted_sessions (application_id) WHERE application_id IS NOT NULL;
CREATE UNIQUE INDEX partner_assisted_sessions_organisation_id_uq ON public.partner_assisted_sessions (organisation_id, id);
CREATE INDEX partner_assisted_sessions_branch_status_idx ON public.partner_assisted_sessions (organisation_id, branch_id, status, created_at);
CREATE INDEX partner_assisted_sessions_agent_idx ON public.partner_assisted_sessions (agent_user_id, status, created_at);
CREATE INDEX partner_assisted_sessions_customer_idx ON public.partner_assisted_sessions (customer_user_id, status);

CREATE TABLE public.partner_assisted_session_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL,
  session_id uuid NOT NULL,
  event_type text NOT NULL,
  actor_type text NOT NULL,
  actor_user_id uuid REFERENCES public.users(id) ON DELETE RESTRICT,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  user_agent text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_assisted_session_events_session_fk FOREIGN KEY (organisation_id, session_id) REFERENCES public.partner_assisted_sessions(organisation_id, id) ON DELETE RESTRICT,
  CONSTRAINT partner_assisted_session_events_type_check CHECK (event_type IN ('created', 'invitation_queued', 'invitation_sent', 'customer_verified', 'application_submitted', 'cancelled', 'expired')),
  CONSTRAINT partner_assisted_session_events_actor_check CHECK (actor_type IN ('partner', 'customer', 'office', 'system'))
);
CREATE INDEX partner_assisted_session_events_session_time_idx ON public.partner_assisted_session_events (session_id, occurred_at);
CREATE INDEX partner_assisted_session_events_organisation_time_idx ON public.partner_assisted_session_events (organisation_id, occurred_at);
CREATE TRIGGER partner_assisted_session_events_no_update BEFORE UPDATE ON public.partner_assisted_session_events FOR EACH ROW EXECUTE FUNCTION public.reject_oxford_history_mutation();
CREATE TRIGGER partner_assisted_session_events_no_delete BEFORE DELETE ON public.partner_assisted_session_events FOR EACH ROW EXECUTE FUNCTION public.reject_oxford_history_mutation();
CREATE TRIGGER partner_assisted_session_events_no_truncate BEFORE TRUNCATE ON public.partner_assisted_session_events FOR EACH STATEMENT EXECUTE FUNCTION public.reject_oxford_history_mutation();
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.partner_assisted_session_events FROM oxford_hub_runtime;
-- Fail closed unless all expected objects and immutability controls are present.
SELECT 1 / CASE WHEN
  (SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('partner_organisations','partner_branches','partner_memberships','partner_membership_branches','partner_invitations','partner_invitation_branches','partner_assisted_sessions','partner_assisted_session_events')) = 8
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='partner_invitations' AND column_name='provider_message_id')
  AND to_regclass('public.auth_challenges_user_id_id_uq') IS NOT NULL
  AND to_regclass('public.application_intakes_partner_organisation_id_uq') IS NOT NULL
  AND to_regclass('public.application_intakes_partner_open_email_uq') IS NOT NULL
  AND (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='partner_assisted_session_events' AND NOT t.tgisinternal AND t.tgname IN ('partner_assisted_session_events_no_update','partner_assisted_session_events_no_delete','partner_assisted_session_events_no_truncate')) = 3
  AND NOT has_table_privilege('oxford_hub_runtime','public.partner_assisted_session_events','UPDATE')
  AND NOT has_table_privilege('oxford_hub_runtime','public.partner_assisted_session_events','DELETE')
  AND NOT has_table_privilege('oxford_hub_runtime','public.partner_assisted_session_events','TRUNCATE')
  AND has_table_privilege('oxford_hub_runtime','public.partner_assisted_session_events','SELECT')
  AND has_table_privilege('oxford_hub_runtime','public.partner_assisted_session_events','INSERT')
  AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.partner_assisted_session_events'::regclass AND conname='partner_assisted_session_events_type_check' AND position('invitation_sent' in pg_get_constraintdef(oid)) > 0)
  THEN 1 ELSE 0 END AS m28_postconditions_pass;
