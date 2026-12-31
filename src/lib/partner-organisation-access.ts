/** New partner tables are inaccessible unless the environment explicitly enables the reviewed schema. */
export const isPartnerOrganisationFeatureEnabled = (value: string | undefined): boolean => value === 'true'

export const partnerOrganisationStatuses = [
  'draft',
  'pending_review',
  'approved',
  'suspended',
  'declined',
  'closed',
] as const

export type PartnerOrganisationStatus = (typeof partnerOrganisationStatuses)[number]

export const partnerBranchStatuses = ['active', 'suspended', 'closed'] as const
export type PartnerBranchStatus = (typeof partnerBranchStatuses)[number]

export const partnerMembershipRoles = [
  'organisation_admin',
  'branch_manager',
  'sales_agent',
  'finance_coordinator',
  'read_only',
] as const

export type PartnerMembershipRole = (typeof partnerMembershipRoles)[number]

export const partnerMembershipStatuses = ['invited', 'active', 'suspended', 'revoked'] as const
export type PartnerMembershipStatus = (typeof partnerMembershipStatuses)[number]
/** A pending delivery may be accepted only with its opaque one-time token; possession proves the link reached the invitee. */
export function isPartnerInvitationAcceptableState(status: string, deliveryStatus: string): boolean {
  return (status === 'sent' && deliveryStatus === 'sent') || (status === 'pending_delivery' && (deliveryStatus === 'queued' || deliveryStatus === 'unknown'))
}

export interface PartnerBranchGrant {
  membershipId: string
  branchId: string
  organisationId: string
  branchStatus: PartnerBranchStatus
  revokedAt?: Date | null
}

export interface PartnerBranchChoice {
  id: string
  organisationId: string
  status: PartnerBranchStatus
}

export interface PartnerAccessInput {
  userId: string
  accountType: string
  accountStatus: string
  organisationId: string
  organisationStatus: PartnerOrganisationStatus
  membershipId: string
  membershipUserId: string
  membershipOrganisationId: string
  membershipRole: PartnerMembershipRole
  membershipStatus: PartnerMembershipStatus
  branchGrants: readonly PartnerBranchGrant[]
  requestedBranch?: PartnerBranchChoice | null
}

export type PartnerAccessDenial =
  | 'account_type_mismatch'
  | 'account_inactive'
  | 'organisation_not_approved'
  | 'membership_identity_mismatch'
  | 'membership_inactive'
  | 'branch_assignment_required'
  | 'branch_not_in_organisation'
  | 'branch_inactive'
  | 'branch_not_assigned'

export type PartnerAccessDecision =
  | {
      allowed: true
      organisationId: string
      membershipId: string
      role: PartnerMembershipRole
      scope: 'organisation' | 'branches'
      branchIds: readonly string[]
    }
  | { allowed: false; reason: PartnerAccessDenial }

/**
 * Resolve current organisation and branch scope for every protected partner request.
 * Callers must load these records from the database on the server; client-supplied
 * organisation and branch IDs are selectors only, never evidence of membership.
 */
export function resolvePartnerAccess(input: PartnerAccessInput): PartnerAccessDecision {
  // A customer may also hold an explicitly granted partner membership.
  // Office and service principals are excluded; this does not widen the global
  // customer role ceiling or change the user's primary account type.
  if (input.accountType !== 'partner' && input.accountType !== 'customer') {
    return { allowed: false, reason: 'account_type_mismatch' }
  }
  if (input.accountStatus !== 'active') return { allowed: false, reason: 'account_inactive' }
  if (input.organisationStatus !== 'approved') return { allowed: false, reason: 'organisation_not_approved' }

  if (
    input.membershipUserId !== input.userId ||
    input.membershipOrganisationId !== input.organisationId
  ) {
    return { allowed: false, reason: 'membership_identity_mismatch' }
  }
  if (input.membershipStatus !== 'active') return { allowed: false, reason: 'membership_inactive' }

  const activeGrants = input.branchGrants.filter(
    (grant) =>
      grant.membershipId === input.membershipId &&
      grant.organisationId === input.organisationId &&
      grant.branchStatus === 'active' &&
      !grant.revokedAt,
  )
  const branchIds = [...new Set(activeGrants.map((grant) => grant.branchId))]

  if (input.requestedBranch) {
    if (input.requestedBranch.organisationId !== input.organisationId) {
      return { allowed: false, reason: 'branch_not_in_organisation' }
    }
    if (input.requestedBranch.status !== 'active') {
      return { allowed: false, reason: 'branch_inactive' }
    }
    if (
      input.membershipRole !== 'organisation_admin' &&
      !branchIds.includes(input.requestedBranch.id)
    ) {
      return { allowed: false, reason: 'branch_not_assigned' }
    }
    return {
      allowed: true,
      organisationId: input.organisationId,
      membershipId: input.membershipId,
      role: input.membershipRole,
      scope: input.membershipRole === 'organisation_admin' ? 'organisation' : 'branches',
      branchIds: input.membershipRole === 'organisation_admin' ? [] : [input.requestedBranch.id],
    }
  }

  if (input.membershipRole === 'organisation_admin') {
    return {
      allowed: true,
      organisationId: input.organisationId,
      membershipId: input.membershipId,
      role: input.membershipRole,
      scope: 'organisation',
      branchIds: [],
    }
  }

  if (branchIds.length === 0) return { allowed: false, reason: 'branch_assignment_required' }

  return {
    allowed: true,
    organisationId: input.organisationId,
    membershipId: input.membershipId,
    role: input.membershipRole,
    scope: 'branches',
    branchIds,
  }
}

export const partnerCapabilities = [
  'organisation.view',
  'organisation.edit',
  'branches.view',
  'branches.manage',
  'members.view',
  'members.invite',
  'members.manage',
  'members.manage_branch',
  'referrals.view_all',
  'referrals.view_branch',
  'referrals.view_own',
  'referrals.create',
  'assisted_intakes.create',
  'assisted_intakes.view_all',
  'assisted_intakes.view_branch',
  'assisted_intakes.view_own',
  'application_status.view_all',
  'application_status.view_branch',
  'application_status.view_own',
  'settlements.view_net_payouts',
  'profile.view',
  'profile.edit',
  'support.create',
  'support.view_own',
] as const

export type PartnerCapability = (typeof partnerCapabilities)[number]

const capabilitiesByPartnerRole: Record<PartnerMembershipRole, readonly PartnerCapability[]> = {
  organisation_admin: [
    'organisation.view', 'organisation.edit',
    'branches.view', 'branches.manage',
    'members.view', 'members.invite', 'members.manage',
    'referrals.view_all', 'referrals.create',
    'assisted_intakes.create', 'assisted_intakes.view_all',
    'application_status.view_all', 'settlements.view_net_payouts',
    'profile.view', 'profile.edit', 'support.create', 'support.view_own',
  ],
  branch_manager: [
    'organisation.view', 'branches.view', 'members.view', 'members.invite', 'members.manage_branch',
    'referrals.view_branch', 'referrals.create',
    'assisted_intakes.create', 'assisted_intakes.view_branch',
    'application_status.view_branch', 'profile.view', 'support.create', 'support.view_own',
  ],
  sales_agent: [
    'referrals.view_own', 'referrals.create',
    'assisted_intakes.create', 'assisted_intakes.view_own',
    'application_status.view_own', 'profile.view', 'profile.edit',
    'support.create', 'support.view_own',
  ],
  finance_coordinator: [
    'organisation.view', 'branches.view', 'referrals.view_branch',
    'assisted_intakes.view_branch', 'application_status.view_branch',
    'settlements.view_net_payouts', 'profile.view', 'support.create', 'support.view_own',
  ],
  read_only: [
    'organisation.view', 'branches.view', 'referrals.view_branch',
    'assisted_intakes.view_branch', 'application_status.view_branch',
    'profile.view', 'support.view_own',
  ],
}

/** Role capabilities never include private customer documents or lender-decision powers. */
export function getPartnerCapabilities(role: PartnerMembershipRole): readonly PartnerCapability[] {
  return capabilitiesByPartnerRole[role]
}

export function hasPartnerCapability(
  role: PartnerMembershipRole,
  capability: PartnerCapability,
): boolean {
  return capabilitiesByPartnerRole[role].includes(capability)
}

export type PartnerMemberManagementAction = 'suspend' | 'reinstate' | 'revoke' | 'change_branches'

export type PartnerMemberManagementDenial =
  | 'organisation_mismatch'
  | 'self_modification'
  | 'role_escalation'
  | 'target_status_invalid'
  | 'branch_scope_required'
  | 'branch_scope_escalation'

export interface PartnerMemberManagementInput {
  actorUserId: string
  targetUserId: string
  actorOrganisationId: string
  targetOrganisationId: string
  actorRole: PartnerMembershipRole
  targetRole: PartnerMembershipRole
  targetStatus: PartnerMembershipStatus
  action: PartnerMemberManagementAction
  actorBranchIds: readonly string[]
  targetBranchIds: readonly string[]
  requestedBranchIds?: readonly string[]
}

/** Partner-controlled lifecycle changes can never cross an organisation or elevate the manager. */
export function canPartnerManageMember(
  input: PartnerMemberManagementInput,
): { allowed: true } | { allowed: false; reason: PartnerMemberManagementDenial } {
  if (input.actorOrganisationId !== input.targetOrganisationId) {
    return { allowed: false, reason: 'organisation_mismatch' }
  }
  if (input.actorUserId === input.targetUserId) {
    return { allowed: false, reason: 'self_modification' }
  }
  if (input.targetRole === 'organisation_admin') {
    return { allowed: false, reason: 'role_escalation' }
  }
  if (
    input.action === 'suspend' && input.targetStatus !== 'active' ||
    input.action === 'reinstate' && input.targetStatus !== 'suspended' ||
    input.action === 'revoke' && input.targetStatus === 'revoked' ||
    input.action === 'change_branches' && input.targetStatus !== 'active'
  ) {
    return { allowed: false, reason: 'target_status_invalid' }
  }

  if (input.actorRole === 'organisation_admin') {
    if (input.action === 'change_branches') {
      const requested = input.requestedBranchIds ?? []
      if (requested.length === 0) return { allowed: false, reason: 'branch_scope_required' }
      const organisationBranches = new Set(input.actorBranchIds)
      if (requested.some((branchId) => !organisationBranches.has(branchId))) {
        return { allowed: false, reason: 'branch_scope_escalation' }
      }
    }
    return { allowed: true }
  }

  if (input.actorRole !== 'branch_manager' ||
      (input.targetRole !== 'sales_agent' && input.targetRole !== 'read_only')) {
    return { allowed: false, reason: 'role_escalation' }
  }

  const actorBranches = new Set(input.actorBranchIds)
  const targetBranches = input.targetBranchIds
  if (targetBranches.length === 0) return { allowed: false, reason: 'branch_scope_required' }
  if (targetBranches.some((branchId) => !actorBranches.has(branchId))) {
    return { allowed: false, reason: 'branch_scope_escalation' }
  }

  if (input.action === 'change_branches') {
    const requested = input.requestedBranchIds ?? []
    if (requested.length === 0) return { allowed: false, reason: 'branch_scope_required' }
    if (requested.some((branchId) => !actorBranches.has(branchId))) {
      return { allowed: false, reason: 'branch_scope_escalation' }
    }
  }

  return { allowed: true }
}

export type PartnerInvitationDenial =
  | 'organisation_mismatch'
  | 'self_invitation'
  | 'role_escalation'
  | 'branch_scope_required'
  | 'branch_scope_escalation'

export interface PartnerInvitationPolicyInput {
  actorUserId: string
  targetUserId: string | null
  actorEmail: string
  targetEmail: string
  actorOrganisationId: string
  targetOrganisationId: string
  actorRole: PartnerMembershipRole
  targetRole: PartnerMembershipRole
  organisationBranchIds: readonly string[]
  actorBranchIds: readonly string[]
  targetBranchIds: readonly string[]
}

/**
 * Partner administrators may invite subordinate roles only within their own
 * organisation. Branch managers are limited to agents/read-only users in the
 * branches they themselves can administer. Initial organisation-admin
 * appointment remains an Office-only workflow.
 */
export function canPartnerInviteMember(
  input: PartnerInvitationPolicyInput,
): { allowed: true } | { allowed: false; reason: PartnerInvitationDenial } {
  if (input.actorOrganisationId !== input.targetOrganisationId) {
    return { allowed: false, reason: 'organisation_mismatch' }
  }
  const actorEmail = input.actorEmail.trim().toLowerCase()
  const targetEmail = input.targetEmail.trim().toLowerCase()
  if (
    (input.targetUserId && input.actorUserId === input.targetUserId) ||
    (actorEmail.length > 0 && actorEmail === targetEmail)
  ) {
    return { allowed: false, reason: 'self_invitation' }
  }
  if (input.targetRole === 'organisation_admin') {
    return { allowed: false, reason: 'role_escalation' }
  }
  if (input.targetBranchIds.length === 0) {
    return { allowed: false, reason: 'branch_scope_required' }
  }

  const organisationBranches = new Set(input.organisationBranchIds)
  if (input.targetBranchIds.some((branchId) => !organisationBranches.has(branchId))) {
    return { allowed: false, reason: 'branch_scope_escalation' }
  }

  const actorBranches = new Set(input.actorBranchIds)
  if (input.actorRole === 'organisation_admin') return { allowed: true }

  if (input.actorRole !== 'branch_manager') {
    return { allowed: false, reason: 'role_escalation' }
  }
  if (input.targetRole !== 'sales_agent' && input.targetRole !== 'read_only') {
    return { allowed: false, reason: 'role_escalation' }
  }
  if (input.targetBranchIds.some((branchId) => !actorBranches.has(branchId))) {
    return { allowed: false, reason: 'branch_scope_escalation' }
  }
  return { allowed: true }
}
