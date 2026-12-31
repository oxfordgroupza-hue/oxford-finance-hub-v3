import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../../db'
import {
  auditEvents,
  authChallenges,
  partnerBranches,
  partnerInvitationBranches,
  partnerInvitations,
  partnerMembershipBranches,
  partnerMemberships,
  partnerOrganisations,
  users,
} from '../../db/schema'
import { getAuthorizationSnapshot } from './auth'
import { getServerEnv } from './server-runtime-env'
import {
  canPartnerManageMember,
  hasPartnerCapability,
  isPartnerOrganisationFeatureEnabled,
  type PartnerMembershipStatus,
} from './partner-organisation-access'

const managementInput = z.object({
  organisationId: z.string().uuid(),
  membershipId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
  action: z.enum(['suspend', 'reinstate', 'revoke', 'change_branches']),
  reason: z.string().trim().min(10).max(1000),
  branchIds: z.array(z.string().uuid()).max(50).optional(),
}).superRefine((input, ctx) => {
  if (input.action === 'change_branches') {
    if (!input.branchIds?.length) {
      ctx.addIssue({ code: 'custom', path: ['branchIds'], message: 'Choose at least one active branch.' })
    } else if (new Set(input.branchIds).size !== input.branchIds.length) {
      ctx.addIssue({ code: 'custom', path: ['branchIds'], message: 'Each branch can be selected only once.' })
    }
  } else if (input.branchIds?.length) {
    ctx.addIssue({ code: 'custom', path: ['branchIds'], message: 'Branch IDs are only accepted for branch-scope changes.' })
  }
})

function assertFeatureEnabled() {
  if (!isPartnerOrganisationFeatureEnabled(getServerEnv('OXFORD_PARTNER_ORGANISATIONS_ENABLED'))) {
    throw new Error('Partner organisation management is not enabled in this environment.')
  }
}

function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).origin !== new URL(request.url).origin ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new Error('This request could not be verified. Refresh the page and try again.')
  }
}

export const managePartnerOrganisationMember = createServerFn({ method: 'POST' })
  .validator((input: unknown) => managementInput.parse(input))
  .handler(async ({ data }) => {
    assertFeatureEnabled()
    const request = getRequest()
    assertSameOrigin(request)

    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.status !== 'active' ||
        (session.user.accountType !== 'customer' && session.user.accountType !== 'partner')) {
      throw new Error('Sign in to an active Oxford account with an organisation membership.')
    }

    const now = new Date()

    const result = await db.transaction(async (tx) => {
      const [organisation] = await tx.select({
        id: partnerOrganisations.id,
        status: partnerOrganisations.status,
      }).from(partnerOrganisations)
        .where(eq(partnerOrganisations.id, data.organisationId))
        .limit(1)
        .for('update')

      if (!organisation || organisation.status !== 'approved') {
        throw new Error('The partner organisation is not active. Member access cannot be changed.')
      }

      const [actorUser] = await tx.select({
        id: users.id,
        accountType: users.accountType,
        status: users.status,
      }).from(users).where(eq(users.id, session.user.id)).limit(1).for('update')

      if (!actorUser || actorUser.status !== 'active' ||
          (actorUser.accountType !== 'customer' && actorUser.accountType !== 'partner')) {
        throw new Error('Your Oxford account is no longer active.')
      }

      const [actorMembership] = await tx.select({
        id: partnerMemberships.id,
        role: partnerMemberships.role,
      }).from(partnerMemberships).where(and(
        eq(partnerMemberships.organisationId, organisation.id),
        eq(partnerMemberships.userId, session.user.id),
        eq(partnerMemberships.status, 'active'),
      )).limit(1).for('update')

      if (!actorMembership) throw new Error('An active membership in this organisation is required.')
      const requiredCapability = actorMembership.role === 'organisation_admin' ? 'members.manage' : 'members.manage_branch'
      if (!hasPartnerCapability(actorMembership.role, requiredCapability)) {
        throw new Error('Your partner role cannot manage team members.')
      }

      const [target] = await tx.select({
        id: partnerMemberships.id,
        userId: partnerMemberships.userId,
        role: partnerMemberships.role,
        status: partnerMemberships.status,
        version: partnerMemberships.version,
      }).from(partnerMemberships).where(and(
        eq(partnerMemberships.id, data.membershipId),
        eq(partnerMemberships.organisationId, organisation.id),
      )).limit(1).for('update')

      if (!target) throw new Error('The partner member could not be found.')
      const [targetUser] = await tx.select({
        accountType: users.accountType,
        status: users.status,
      }).from(users).where(eq(users.id, target.userId)).limit(1).for('update')
      if (!targetUser || (targetUser.accountType !== 'customer' && targetUser.accountType !== 'partner')) {
        throw new Error('The target membership is not linked to an eligible Oxford user account.')
      }
      if (data.action === 'reinstate' && targetUser.status !== 'active') {
        throw new Error('The Oxford user account is disabled or not active. Restore the account through the authorised account process before reinstating partner access.')
      }
      if (target.version !== data.expectedVersion) {
        throw new Error('This membership changed while you were reviewing it. Refresh and try again.')
      }

      const [allActiveBranches, actorGrantRows, targetGrantRows, targetInvitationRows] = await Promise.all([
        tx.select({ id: partnerBranches.id }).from(partnerBranches).where(and(
          eq(partnerBranches.organisationId, organisation.id),
          eq(partnerBranches.status, 'active'),
        )).for('update'),
        tx.select({ branchId: partnerMembershipBranches.branchId })
          .from(partnerMembershipBranches)
          .innerJoin(partnerBranches, and(
            eq(partnerBranches.id, partnerMembershipBranches.branchId),
            eq(partnerBranches.organisationId, partnerMembershipBranches.organisationId),
          ))
          .where(and(
            eq(partnerMembershipBranches.organisationId, organisation.id),
            eq(partnerMembershipBranches.membershipId, actorMembership.id),
            isNull(partnerMembershipBranches.revokedAt),
            eq(partnerBranches.status, 'active'),
          )).for('update'),
        tx.select({
          id: partnerMembershipBranches.id,
          branchId: partnerMembershipBranches.branchId,
        }).from(partnerMembershipBranches)
          .where(and(
            eq(partnerMembershipBranches.organisationId, organisation.id),
            eq(partnerMembershipBranches.membershipId, target.id),
            isNull(partnerMembershipBranches.revokedAt),
          )).for('update'),
        tx.select({
          id: partnerInvitations.id,
          authChallengeId: partnerInvitations.authChallengeId,
          status: partnerInvitations.status,
          expiresAt: partnerInvitations.expiresAt,
        }).from(partnerInvitations).where(and(
          eq(partnerInvitations.organisationId, organisation.id),
          eq(partnerInvitations.membershipId, target.id),
          inArray(partnerInvitations.status, ['pending_delivery', 'sent']),
        )).for('update'),
      ])

      const activeBranchIds = new Set(allActiveBranches.map((branch) => branch.id))
      const targetActiveGrantIds = targetGrantRows
        .filter((grant) => activeBranchIds.has(grant.branchId))
        .map((grant) => grant.branchId)
      const targetInvitationBranchRows = target.status === 'invited' && targetInvitationRows.length
        ? await tx.select({
            branchId: partnerInvitationBranches.branchId,
          }).from(partnerInvitationBranches).where(and(
            eq(partnerInvitationBranches.organisationId, organisation.id),
            inArray(partnerInvitationBranches.invitationId, targetInvitationRows.map((invitation) => invitation.id)),
          )).for('update')
        : []
      const targetBranchIds = target.status === 'invited'
        ? targetInvitationBranchRows.map((branch) => branch.branchId).filter((branchId) => activeBranchIds.has(branchId))
        : targetActiveGrantIds

      const actorBranchIds = actorMembership.role === 'organisation_admin'
        ? allActiveBranches.map((branch) => branch.id)
        : actorGrantRows.map((branch) => branch.branchId)

      const policy = canPartnerManageMember({
        actorUserId: session.user.id,
        targetUserId: target.userId,
        actorOrganisationId: organisation.id,
        targetOrganisationId: organisation.id,
        actorRole: actorMembership.role,
        targetRole: target.role,
        targetStatus: target.status as PartnerMembershipStatus,
        action: data.action,
        actorBranchIds,
        targetBranchIds,
        requestedBranchIds: data.branchIds,
      })
      if (!policy.allowed) {
        throw new Error(`This member-management action is not permitted (${policy.reason.replaceAll('_', ' ')}).`)
      }

      const updatedVersion = target.version + 1

      if (data.action === 'change_branches') {
        const requestedBranchIds = data.branchIds ?? []
        if (requestedBranchIds.some((branchId) => !activeBranchIds.has(branchId))) {
          throw new Error('One or more selected branches are no longer active in this organisation.')
        }

        const currentGrantIds = new Set(targetGrantRows.map((grant) => grant.branchId))
        const requestedIds = new Set(requestedBranchIds)
        const removed = targetGrantRows.filter((grant) => !requestedIds.has(grant.branchId))
        const added = requestedBranchIds.filter((branchId) => !currentGrantIds.has(branchId))

        for (const grant of removed) {
          await tx.update(partnerMembershipBranches).set({
            revokedBy: session.user.id,
            revokedAt: now,
            revocationReason: data.reason,
            updatedAt: now,
          }).where(and(
            eq(partnerMembershipBranches.id, grant.id),
            isNull(partnerMembershipBranches.revokedAt),
          ))
        }

        if (added.length) {
          await tx.insert(partnerMembershipBranches).values(added.map((branchId) => ({
            organisationId: organisation.id,
            membershipId: target.id,
            branchId,
            assignedBy: session.user.id,
            assignedAt: now,
            createdAt: now,
            updatedAt: now,
          })))
        }

        const [updated] = await tx.update(partnerMemberships).set({
          version: updatedVersion,
          updatedAt: now,
        }).where(and(
          eq(partnerMemberships.id, target.id),
          eq(partnerMemberships.version, data.expectedVersion),
          eq(partnerMemberships.status, 'active'),
        )).returning({ version: partnerMemberships.version })
        if (!updated) throw new Error('This membership changed while branch access was being updated.')

        await tx.insert(auditEvents).values({
          actorUserId: session.user.id,
          event: 'partner.member_branch_scope_changed',
          resource: 'partner_membership',
          resourceId: target.id,
          details: {
            organisationId: organisation.id,
            previousVersion: target.version,
            version: updated.version,
            addedBranchCount: added.length,
            removedBranchCount: removed.length,
            branchIds: requestedBranchIds,
            reasonProvided: true,
          },
        })
        return { action: data.action, membershipId: target.id, version: updated.version }
      }

      let membershipUpdate: Partial<typeof partnerMemberships.$inferInsert> = {
        version: updatedVersion,
        updatedAt: now,
      }
      if (data.action === 'suspend') {
        membershipUpdate = {
          ...membershipUpdate,
          status: 'suspended',
          suspendedBy: session.user.id,
          suspendedAt: now,
          suspensionReason: data.reason,
        }
      } else if (data.action === 'reinstate') {
        if (target.role !== 'organisation_admin' && targetBranchIds.length === 0) {
          throw new Error('Assign at least one active branch before reinstating this member.')
        }
        membershipUpdate = {
          ...membershipUpdate,
          status: 'active',
          activatedBy: session.user.id,
          activatedAt: now,
        }
      } else {
        membershipUpdate = {
          ...membershipUpdate,
          status: 'revoked',
          revokedBy: session.user.id,
          revokedAt: now,
          revocationReason: data.reason,
        }

        for (const invitation of targetInvitationRows) {
          if (invitation.authChallengeId) {
            await tx.update(authChallenges).set({ consumedAt: now }).where(and(
              eq(authChallenges.id, invitation.authChallengeId),
              isNull(authChallenges.consumedAt),
            ))
          }
          await tx.update(partnerInvitations).set({
            status: 'revoked',
            revokedBy: session.user.id,
            revokedAt: now,
            updatedAt: now,
          }).where(and(
            eq(partnerInvitations.id, invitation.id),
            inArray(partnerInvitations.status, ['pending_delivery', 'sent']),
          ))
        }

        for (const grant of targetGrantRows) {
          await tx.update(partnerMembershipBranches).set({
            revokedBy: session.user.id,
            revokedAt: now,
            revocationReason: data.reason,
            updatedAt: now,
          }).where(and(
            eq(partnerMembershipBranches.id, grant.id),
            isNull(partnerMembershipBranches.revokedAt),
          ))
        }
      }

      const [updated] = await tx.update(partnerMemberships).set(membershipUpdate).where(and(
        eq(partnerMemberships.id, target.id),
        eq(partnerMemberships.version, data.expectedVersion),
        eq(partnerMemberships.status, target.status),
      )).returning({
        status: partnerMemberships.status,
        version: partnerMemberships.version,
      })
      if (!updated) throw new Error('This membership changed while its status was being updated.')

      await tx.insert(auditEvents).values({
        actorUserId: session.user.id,
        event: `partner.member_${data.action === 'reinstate' ? 'reinstated' : data.action === 'revoke' ? 'revoked' : 'suspended'}`,
        resource: 'partner_membership',
        resourceId: target.id,
        details: {
          organisationId: organisation.id,
          previousStatus: target.status,
          status: updated.status,
          previousVersion: target.version,
          version: updated.version,
          reasonProvided: true,
        },
      })

      return { action: data.action, membershipId: target.id, status: updated.status, version: updated.version }
    })

    return { success: true as const, result }
  })
