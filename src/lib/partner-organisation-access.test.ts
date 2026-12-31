import { describe, expect, it } from 'vitest'
import {
  canPartnerInviteMember,
  canPartnerManageMember,
  getPartnerCapabilities,
  hasPartnerCapability,
  isPartnerOrganisationFeatureEnabled,
  isPartnerInvitationAcceptableState,
  resolvePartnerAccess,
  type PartnerAccessInput,
  type PartnerInvitationPolicyInput,
  type PartnerMemberManagementInput,
} from './partner-organisation-access'

describe('partner invitation delivery state', () => {
  it('accepts confirmed delivery and token-bearing pending or unknown delivery states only', () => {
    expect(isPartnerInvitationAcceptableState('sent', 'sent')).toBe(true)
    expect(isPartnerInvitationAcceptableState('sent', 'unknown')).toBe(false)
    expect(isPartnerInvitationAcceptableState('pending_delivery', 'queued')).toBe(true)
    expect(isPartnerInvitationAcceptableState('pending_delivery', 'unknown')).toBe(true)
    expect(isPartnerInvitationAcceptableState('pending_delivery', 'failed')).toBe(false)
    expect(isPartnerInvitationAcceptableState('revoked', 'unknown')).toBe(false)
    expect(isPartnerInvitationAcceptableState('accepted', 'sent')).toBe(false)
  })
})
describe('partner organisation feature gate', () => {
  it('requires the explicit string true and otherwise remains disabled', () => {
    expect(isPartnerOrganisationFeatureEnabled('true')).toBe(true)
    for (const value of [undefined, '', 'false', 'TRUE', '1', 'yes']) {
      expect(isPartnerOrganisationFeatureEnabled(value)).toBe(false)
    }
  })
})

const baseAccess = (overrides: Partial<PartnerAccessInput> = {}): PartnerAccessInput => ({
  userId: 'agent-user',
  accountType: 'partner',
  accountStatus: 'active',
  organisationId: 'org-a',
  organisationStatus: 'approved',
  membershipId: 'membership-a',
  membershipUserId: 'agent-user',
  membershipOrganisationId: 'org-a',
  membershipRole: 'sales_agent',
  membershipStatus: 'active',
  branchGrants: [
    {
      membershipId: 'membership-a',
      branchId: 'branch-a',
      organisationId: 'org-a',
      branchStatus: 'active',
    },
  ],
  ...overrides,
})

const baseMemberManagement = (overrides: Partial<PartnerMemberManagementInput> = {}): PartnerMemberManagementInput => ({
  actorUserId: 'admin-user',
  targetUserId: 'agent-user',
  actorOrganisationId: 'org-a',
  targetOrganisationId: 'org-a',
  actorRole: 'organisation_admin',
  targetRole: 'sales_agent',
  targetStatus: 'active',
  action: 'suspend',
  actorBranchIds: ['branch-a', 'branch-b'],
  targetBranchIds: ['branch-a'],
  ...overrides,
})

const baseInvite = (overrides: Partial<PartnerInvitationPolicyInput> = {}): PartnerInvitationPolicyInput => ({
  actorUserId: 'manager-user',
  targetUserId: 'new-agent-user',
  actorEmail: 'manager@example.com',
  targetEmail: 'agent@example.com',
  actorOrganisationId: 'org-a',
  targetOrganisationId: 'org-a',
  actorRole: 'organisation_admin',
  targetRole: 'sales_agent',
  organisationBranchIds: ['branch-a', 'branch-b'],
  actorBranchIds: ['branch-a', 'branch-b'],
  targetBranchIds: ['branch-a'],
  ...overrides,
})

describe('partner organisation access', () => {
  it('allows an active partner member within an approved organisation and assigned branch', () => {
    expect(resolvePartnerAccess(baseAccess({ requestedBranch: {
      id: 'branch-a',
      organisationId: 'org-a',
      status: 'active',
    } }))).toMatchObject({
      allowed: true,
      scope: 'branches',
      branchIds: ['branch-a'],
    })
  })

  it('allows a customer to hold a separate partner membership without changing the primary account type', () => {
    expect(resolvePartnerAccess(baseAccess({ accountType: 'customer' }))).toMatchObject({
      allowed: true,
      role: 'sales_agent',
      scope: 'branches',
      branchIds: ['branch-a'],
    })
  })

  it('blocks office and service principals from using partner memberships', () => {
    for (const accountType of ['office', 'service']) {
      expect(resolvePartnerAccess(baseAccess({ accountType }))).toEqual({
        allowed: false,
        reason: 'account_type_mismatch',
      })
    }
  })

  it('blocks disabled accounts and suspended, declined, draft or closed organisations', () => {
    expect(resolvePartnerAccess(baseAccess({ accountStatus: 'disabled' }))).toMatchObject({
      allowed: false,
      reason: 'account_inactive',
    })
    for (const status of ['suspended', 'declined', 'draft', 'closed'] as const) {
      expect(resolvePartnerAccess(baseAccess({ organisationStatus: status }))).toMatchObject({
        allowed: false,
        reason: 'organisation_not_approved',
      })
    }
  })

  it('prevents a valid membership record from being reused across users or organisations', () => {
    expect(resolvePartnerAccess(baseAccess({ membershipUserId: 'another-user' }))).toMatchObject({
      allowed: false,
      reason: 'membership_identity_mismatch',
    })
    expect(resolvePartnerAccess(baseAccess({ membershipOrganisationId: 'org-b' }))).toMatchObject({
      allowed: false,
      reason: 'membership_identity_mismatch',
    })
  })

  it('blocks invited, suspended and revoked memberships', () => {
    for (const membershipStatus of ['invited', 'suspended', 'revoked'] as const) {
      expect(resolvePartnerAccess(baseAccess({ membershipStatus }))).toMatchObject({
        allowed: false,
        reason: 'membership_inactive',
      })
    }
  })

  it('requires at least one active branch grant for every non-admin membership', () => {
    expect(resolvePartnerAccess(baseAccess({ branchGrants: [] }))).toMatchObject({
      allowed: false,
      reason: 'branch_assignment_required',
    })
  })

  it('ignores revoked, suspended and cross-organisation branch grants', () => {
    expect(resolvePartnerAccess(baseAccess({
      branchGrants: [
        { membershipId: 'membership-a', branchId: 'revoked', organisationId: 'org-a', branchStatus: 'active', revokedAt: new Date() },
        { membershipId: 'membership-a', branchId: 'suspended', organisationId: 'org-a', branchStatus: 'suspended' },
        { membershipId: 'membership-a', branchId: 'foreign', organisationId: 'org-b', branchStatus: 'active' },
      ],
    }))).toMatchObject({ allowed: false, reason: 'branch_assignment_required' })
  })

  it('never accepts branch grants belonging to a different membership', () => {
    expect(resolvePartnerAccess(baseAccess({
      branchGrants: [{
        membershipId: 'another-membership',
        branchId: 'branch-a',
        organisationId: 'org-a',
        branchStatus: 'active',
      }],
    }))).toMatchObject({ allowed: false, reason: 'branch_assignment_required' })
  })

  it('prevents branch managers and agents from reading branches outside their grants', () => {
    expect(resolvePartnerAccess(baseAccess({
      requestedBranch: { id: 'branch-b', organisationId: 'org-a', status: 'active' },
    }))).toMatchObject({ allowed: false, reason: 'branch_not_assigned' })
  })

  it('rejects a foreign or inactive branch even for an organisation administrator', () => {
    const admin = baseAccess({ membershipRole: 'organisation_admin', branchGrants: [] })
    expect(resolvePartnerAccess({
      ...admin,
      requestedBranch: { id: 'branch-x', organisationId: 'org-b', status: 'active' },
    })).toMatchObject({ allowed: false, reason: 'branch_not_in_organisation' })
    expect(resolvePartnerAccess({
      ...admin,
      requestedBranch: { id: 'branch-a', organisationId: 'org-a', status: 'suspended' },
    })).toMatchObject({ allowed: false, reason: 'branch_inactive' })
  })

  it('gives an organisation administrator organisation-wide scope without fabricated branch membership', () => {
    expect(resolvePartnerAccess(baseAccess({
      membershipRole: 'organisation_admin',
      branchGrants: [],
    }))).toMatchObject({
      allowed: true,
      scope: 'organisation',
      branchIds: [],
    })
  })

  it('returns every active assigned branch for a multi-branch mobile agent', () => {
    expect(resolvePartnerAccess(baseAccess({
      branchGrants: [
        { membershipId: 'membership-a', branchId: 'branch-a', organisationId: 'org-a', branchStatus: 'active' },
        { membershipId: 'membership-a', branchId: 'branch-b', organisationId: 'org-a', branchStatus: 'active' },
        { membershipId: 'membership-a', branchId: 'branch-b', organisationId: 'org-a', branchStatus: 'active' },
      ],
    }))).toMatchObject({
      allowed: true,
      scope: 'branches',
      branchIds: ['branch-a', 'branch-b'],
    })
  })
})

describe('partner member lifecycle and branch management', () => {
  it('allows an organisation administrator to suspend, reinstate or revoke subordinate members', () => {
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'suspend',
      targetStatus: 'active',
    }))).toEqual({ allowed: true })
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'reinstate',
      targetStatus: 'suspended',
    }))).toEqual({ allowed: true })
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'revoke',
      targetStatus: 'invited',
    }))).toEqual({ allowed: true })
  })

  it('prevents self-management, cross-organisation management and org-admin management', () => {
    expect(canPartnerManageMember(baseMemberManagement({
      targetUserId: 'admin-user',
    }))).toMatchObject({ allowed: false, reason: 'self_modification' })
    expect(canPartnerManageMember(baseMemberManagement({
      targetOrganisationId: 'org-b',
    }))).toMatchObject({ allowed: false, reason: 'organisation_mismatch' })
    expect(canPartnerManageMember(baseMemberManagement({
      targetRole: 'organisation_admin',
    }))).toMatchObject({ allowed: false, reason: 'role_escalation' })
  })

  it('limits branch managers to assigned sales-agent and read-only members', () => {
    expect(canPartnerManageMember(baseMemberManagement({
      actorRole: 'branch_manager',
      targetRole: 'sales_agent',
      actorBranchIds: ['branch-a'],
      targetBranchIds: ['branch-a'],
    }))).toEqual({ allowed: true })
    expect(canPartnerManageMember(baseMemberManagement({
      actorRole: 'branch_manager',
      targetRole: 'finance_coordinator',
      actorBranchIds: ['branch-a'],
      targetBranchIds: ['branch-a'],
    }))).toMatchObject({ allowed: false, reason: 'role_escalation' })
    expect(canPartnerManageMember(baseMemberManagement({
      actorRole: 'branch_manager',
      targetRole: 'read_only',
      actorBranchIds: ['branch-a'],
      targetBranchIds: ['branch-b'],
    }))).toMatchObject({ allowed: false, reason: 'branch_scope_escalation' })
  })

  it('prevents branch managers from moving members into unassigned branches', () => {
    expect(canPartnerManageMember(baseMemberManagement({
      actorRole: 'branch_manager',
      targetRole: 'sales_agent',
      action: 'change_branches',
      actorBranchIds: ['branch-a'],
      targetBranchIds: ['branch-a'],
      requestedBranchIds: ['branch-a', 'branch-b'],
    }))).toMatchObject({ allowed: false, reason: 'branch_scope_escalation' })
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'change_branches',
      requestedBranchIds: [],
    }))).toMatchObject({ allowed: false, reason: 'branch_scope_required' })
  })

  it('rejects invalid lifecycle transitions', () => {
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'reinstate',
      targetStatus: 'active',
    }))).toMatchObject({ allowed: false, reason: 'target_status_invalid' })
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'suspend',
      targetStatus: 'invited',
    }))).toMatchObject({ allowed: false, reason: 'target_status_invalid' })
    expect(canPartnerManageMember(baseMemberManagement({
      action: 'revoke',
      targetStatus: 'revoked',
    }))).toMatchObject({ allowed: false, reason: 'target_status_invalid' })
  })
})

describe('partner invitation privilege boundaries', () => {
  it('keeps partner capabilities least-privilege by role', () => {
    expect(hasPartnerCapability('organisation_admin', 'members.manage')).toBe(true)
    expect(hasPartnerCapability('branch_manager', 'members.invite')).toBe(true)
    expect(hasPartnerCapability('branch_manager', 'members.manage')).toBe(false)
    expect(hasPartnerCapability('branch_manager', 'members.manage_branch')).toBe(true)
    expect(hasPartnerCapability('sales_agent', 'assisted_intakes.create')).toBe(true)
    expect(hasPartnerCapability('sales_agent', 'application_status.view_all')).toBe(false)
    expect(hasPartnerCapability('finance_coordinator', 'settlements.view_net_payouts')).toBe(true)
    expect(hasPartnerCapability('read_only', 'referrals.create')).toBe(false)

    for (const role of ['organisation_admin', 'branch_manager', 'sales_agent', 'finance_coordinator', 'read_only'] as const) {
      const capabilities = getPartnerCapabilities(role)
      expect(capabilities).not.toContain('documents.view')
      expect(capabilities).not.toContain('documents.download')
      expect(capabilities).not.toContain('applications.approve')
      expect(capabilities).not.toContain('settlements.create')
      expect(capabilities).not.toContain('settlements.edit')
    }
  })

  it('allows an organisation administrator to invite subordinate roles within the same organisation', () => {
    expect(canPartnerInviteMember(baseInvite())).toEqual({ allowed: true })
  })

  it('never allows a partner to appoint another organisation administrator', () => {
    expect(canPartnerInviteMember(baseInvite({
      targetRole: 'organisation_admin',
    }))).toMatchObject({ allowed: false, reason: 'role_escalation' })
  })

  it('prevents self-invitation and cross-organisation invitation', () => {
    expect(canPartnerInviteMember(baseInvite({
      targetUserId: 'manager-user',
    }))).toMatchObject({ allowed: false, reason: 'self_invitation' })
    expect(canPartnerInviteMember(baseInvite({
      targetUserId: null,
      targetEmail: 'MANAGER@example.com',
    }))).toMatchObject({ allowed: false, reason: 'self_invitation' })
    expect(canPartnerInviteMember(baseInvite({
      targetOrganisationId: 'org-b',
    }))).toMatchObject({ allowed: false, reason: 'organisation_mismatch' })
  })

  it('requires explicit branch scope for all partner invitations', () => {
    expect(canPartnerInviteMember(baseInvite({
      targetBranchIds: [],
    }))).toMatchObject({ allowed: false, reason: 'branch_scope_required' })
  })

  it('prevents an organisation administrator from granting a branch outside their organisation', () => {
    expect(canPartnerInviteMember(baseInvite({
      targetBranchIds: ['foreign-branch'],
    }))).toMatchObject({ allowed: false, reason: 'branch_scope_escalation' })
  })

  it('limits a branch manager to sales agents and read-only users in their own branches', () => {
    expect(canPartnerInviteMember(baseInvite({
      actorRole: 'branch_manager',
      actorBranchIds: ['branch-a'],
      targetRole: 'sales_agent',
      targetBranchIds: ['branch-a'],
    }))).toEqual({ allowed: true })
    expect(canPartnerInviteMember(baseInvite({
      actorRole: 'branch_manager',
      actorBranchIds: ['branch-a'],
      targetRole: 'branch_manager',
      targetBranchIds: ['branch-a'],
    }))).toMatchObject({ allowed: false, reason: 'role_escalation' })
    expect(canPartnerInviteMember(baseInvite({
      actorRole: 'branch_manager',
      actorBranchIds: ['branch-a'],
      targetRole: 'read_only',
      targetBranchIds: ['branch-a', 'branch-b'],
    }))).toMatchObject({ allowed: false, reason: 'branch_scope_escalation' })
  })

  it('does not allow sales agents or finance coordinators to invite staff', () => {
    for (const actorRole of ['sales_agent', 'finance_coordinator', 'read_only'] as const) {
      expect(canPartnerInviteMember(baseInvite({ actorRole }))).toMatchObject({
        allowed: false,
        reason: 'role_escalation',
      })
    }
  })
})
