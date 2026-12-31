import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { and, eq, gt, inArray, isNull, lte, ne, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../../db'
import {
  applicationIntakes,
  assetCategories,
  assetIndustries,
  assetTypes,
  auditEvents,
  notifications,
  partnerAssistedSessionEvents,
  partnerAssistedSessions,
  partnerBranches,
  partnerMembershipBranches,
  partnerMemberships,
  partnerOrganisations,
  users,
} from '../../db/schema'
import { getAuthorizationSnapshot } from './auth'
import { getServerEnv } from './server-runtime-env'
import {
  getPartnerCapabilities,
  isPartnerOrganisationFeatureEnabled,
  resolvePartnerAccess,
} from './partner-organisation-access'
import { createApplicationReference } from './application-reference'
import { decryptApplicantData, encryptApplicantData, fingerprintApplicantData } from './pii-crypto.server'
import { createOfficeInvitationToken } from './office-intake-security'
import { getApprovedOfficeIntakeOrigin } from './office-intake-validation'
import {
  resolvePartnerAssistedSessionTransition,
  type PartnerAssistedSessionStatus,
} from './partner-assisted-intake'

const createAssistedIntakeInput = z.object({
  organisationId: z.string().uuid(),
  branchId: z.string().uuid(),
  applicantEmail: z.string().trim().email().max(254),
  applicantType: z.enum(['individual', 'business']),
  applicantName: z.string().trim().min(2).max(160),
  phone: z.string().trim().max(40).optional(),
  category: z.enum(['vehicle', 'equipment', 'commercial-asset', 'other']),
  assetTypeId: z.string().uuid(),
}).strict()

function assertFeatureEnabled() {
  if (!isPartnerOrganisationFeatureEnabled(getServerEnv('OXFORD_PARTNER_ORGANISATIONS_ENABLED'))) {
    throw new Error('Partner organisation management is not enabled in this environment. Complete the reviewed M28 Preview migration and acceptance first.')
  }
}

function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).origin !== new URL(request.url).origin ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new Error('This request could not be verified. Refresh the page and try again.')
  }
}

function invitationUrl(token: string, origin: string) {
  const url = new URL('/invitation', origin)
  url.searchParams.set('token', token)
  return url.toString()
}

/**
 * Partner agents may prepare a starter intake, but the applicant must open the
 * invitation, sign in with the invited email, verify ownership and submit their
 * own complete application and declarations. The bearer token is never returned
 * to the agent or written to logs/audit records.
 */
export const createPartnerOrganisationAssistedIntake = createServerFn({ method: 'POST' })
  .validator((input: unknown) => createAssistedIntakeInput.parse(input))
  .handler(async ({ data }) => {
    assertFeatureEnabled()
    const request = getRequest()
    assertSameOrigin(request)
    const invitationOrigin = getApprovedOfficeIntakeOrigin({
      context: getServerEnv('CONTEXT'),
      requestUrl: request.url,
      applicationsEnabled: getServerEnv('OXFORD_APPLICATIONS_ENABLED'),
    })

    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.status !== 'active' ||
        (session.user.accountType !== 'customer' && session.user.accountType !== 'partner')) {
      throw new Error('Sign in to an active Oxford account with an approved partner membership.')
    }

    const email = data.applicantEmail.toLowerCase()
    const now = new Date()
    const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000)
    const applicantEmailFingerprint = fingerprintApplicantData({ email })
    const applicantPiiCiphertext = encryptApplicantData({
      email,
      applicantName: data.applicantName,
      phone: data.phone?.trim() || '',
    })
    const { token, hash } = createOfficeInvitationToken()
    const reference = createApplicationReference().replace('OBG-APP-', 'OBG-ASSIST-')

    const result = await db.transaction(async (tx) => {
      const [account] = await tx.select({
        id: users.id,
        accountType: users.accountType,
        status: users.status,
      }).from(users).where(eq(users.id, session.user.id)).limit(1).for('update')
      if (!account || account.status !== 'active' ||
          (account.accountType !== 'customer' && account.accountType !== 'partner')) {
        throw new Error('Your Oxford account is no longer active.')
      }

      const [organisation] = await tx.select({
        id: partnerOrganisations.id,
        legalName: partnerOrganisations.legalName,
        tradingName: partnerOrganisations.tradingName,
        status: partnerOrganisations.status,
      }).from(partnerOrganisations).where(eq(partnerOrganisations.id, data.organisationId))
        .limit(1).for('update')
      if (!organisation || organisation.status !== 'approved') {
        throw new Error('This partner organisation is not approved for assisted applications.')
      }

      const [membership] = await tx.select({
        id: partnerMemberships.id,
        role: partnerMemberships.role,
        status: partnerMemberships.status,
      }).from(partnerMemberships).where(and(
        eq(partnerMemberships.organisationId, organisation.id),
        eq(partnerMemberships.userId, account.id),
        eq(partnerMemberships.status, 'active'),
      )).limit(1).for('update')
      if (!membership || !getPartnerCapabilities(membership.role).includes('assisted_intakes.create')) {
        throw new Error('Your active partner role does not permit assisted application intake.')
      }

      const [branch] = await tx.select({
        id: partnerBranches.id,
        branchCode: partnerBranches.branchCode,
        displayName: partnerBranches.displayName,
        status: partnerBranches.status,
      }).from(partnerBranches).where(and(
        eq(partnerBranches.id, data.branchId),
        eq(partnerBranches.organisationId, organisation.id),
        eq(partnerBranches.status, 'active'),
      )).limit(1).for('update')
      if (!branch) throw new Error('Choose an active branch belonging to this partner organisation.')

      const grantRows = membership.role === 'organisation_admin'
        ? []
        : await tx.select({ branchId: partnerMembershipBranches.branchId })
            .from(partnerMembershipBranches)
            .where(and(
              eq(partnerMembershipBranches.organisationId, organisation.id),
              eq(partnerMembershipBranches.membershipId, membership.id),
              eq(partnerMembershipBranches.branchId, branch.id),
              isNull(partnerMembershipBranches.revokedAt),
            )).for('update')

      const access = resolvePartnerAccess({
        userId: account.id,
        accountType: account.accountType,
        accountStatus: account.status,
        organisationId: organisation.id,
        organisationStatus: 'approved',
        membershipId: membership.id,
        membershipUserId: account.id,
        membershipOrganisationId: organisation.id,
        membershipRole: membership.role,
        membershipStatus: 'active',
        branchGrants: grantRows.map((grant) => ({
          membershipId: membership.id,
          branchId: grant.branchId,
          organisationId: organisation.id,
          branchStatus: 'active' as const,
          revokedAt: null,
        })),
        requestedBranch: {
          id: branch.id,
          organisationId: organisation.id,
          status: 'active',
        },
      })
      if (!access.allowed) {
        throw new Error('Your current partner branch access does not permit this assisted application.')
      }

      const [asset] = await tx.select({
        id: assetTypes.id,
        name: assetTypes.name,
        categoryName: assetCategories.name,
        financeCategory: assetCategories.financeCategory,
        industryName: assetIndustries.name,
      }).from(assetTypes)
        .innerJoin(assetCategories, eq(assetTypes.categoryId, assetCategories.id))
        .innerJoin(assetIndustries, eq(assetCategories.industryId, assetIndustries.id))
        .where(and(
          eq(assetTypes.id, data.assetTypeId),
          eq(assetTypes.isActive, true),
          eq(assetCategories.isActive, true),
          eq(assetIndustries.isActive, true),
          eq(assetCategories.financeCategory, data.category),
        )).limit(1)
      if (!asset) throw new Error('Select an active asset from the approved catalogue for this finance category.')

      const expiredIntakes = await tx.select({
        id: applicationIntakes.id,
        reference: applicationIntakes.reference,
      }).from(applicationIntakes).where(and(
        eq(applicationIntakes.partnerOrganisationId, organisation.id),
        eq(applicationIntakes.applicantEmailFingerprint, applicantEmailFingerprint),
        inArray(applicationIntakes.status, ['pending_invitation', 'invitation_sent']),
        isNull(applicationIntakes.claimedAt),
        isNull(applicationIntakes.revokedAt),
        lte(applicationIntakes.tokenExpiresAt, now),
      )).for('update')

      for (const expiredIntake of expiredIntakes) {
        await tx.update(applicationIntakes).set({
          status: 'expired',
          updatedAt: now,
        }).where(and(
          eq(applicationIntakes.id, expiredIntake.id),
          inArray(applicationIntakes.status, ['pending_invitation', 'invitation_sent']),
          isNull(applicationIntakes.claimedAt),
          isNull(applicationIntakes.revokedAt),
        ))
        const [expiredSession] = await tx.select().from(partnerAssistedSessions)
          .where(eq(partnerAssistedSessions.intakeId, expiredIntake.id))
          .limit(1)
          .for('update')
        if (expiredSession && expiredSession.status === 'awaiting_customer') {
          const transition = resolvePartnerAssistedSessionTransition({
            status: 'awaiting_customer',
            action: 'expire',
            actorType: 'system',
            actorUserId: null,
            agentUserId: expiredSession.agentUserId,
            customerUserId: null,
            expiresAt: expiredSession.expiresAt,
            now,
          })
          if (transition.allowed) {
            const [markedExpired] = await tx.update(partnerAssistedSessions).set({
              status: 'expired',
              expiredAt: now,
              version: expiredSession.version + 1,
              updatedAt: now,
            }).where(and(
              eq(partnerAssistedSessions.id, expiredSession.id),
              eq(partnerAssistedSessions.status, 'awaiting_customer'),
              eq(partnerAssistedSessions.version, expiredSession.version),
            )).returning({ id: partnerAssistedSessions.id })
            if (markedExpired) {
              await tx.insert(partnerAssistedSessionEvents).values({
                organisationId: organisation.id,
                sessionId: expiredSession.id,
                eventType: 'expired',
                actorType: 'system',
                actorUserId: null,
                details: { reference: expiredSession.reference },
                occurredAt: now,
              })
            }
          }
        }
      }

      const [existingOpen] = await tx.select({
        reference: applicationIntakes.reference,
        tokenExpiresAt: applicationIntakes.tokenExpiresAt,
      }).from(applicationIntakes).where(and(
        eq(applicationIntakes.partnerOrganisationId, organisation.id),
        eq(applicationIntakes.applicantEmailFingerprint, applicantEmailFingerprint),
        inArray(applicationIntakes.status, ['pending_invitation', 'invitation_sent']),
        isNull(applicationIntakes.claimedAt),
        isNull(applicationIntakes.revokedAt),
        gt(applicationIntakes.tokenExpiresAt, now),
      )).limit(1).for('update')
      if (existingOpen) {
        throw new Error(`An open assisted application already exists for this email (reference ${existingOpen.reference}). Use the existing invitation or ask the Oxford office to reissue it.`)
      }

      const [intake] = await tx.insert(applicationIntakes).values({
        reference,
        applicantEmail: null,
        applicantEmailFingerprint,
        applicantPiiCiphertext,
        applicantType: data.applicantType,
        applicantName: null,
        phone: null,
        category: data.category,
        assetTypeId: asset.id,
        partnerOrganisationId: organisation.id,
        partnerBranchId: branch.id,
        partnerAgentUserId: account.id,
        industryNameSnapshot: asset.industryName,
        assetCategoryNameSnapshot: asset.categoryName,
        assetTypeNameSnapshot: asset.name,
        financeAmount: null,
        partnerRegistrationId: null,
        creatorUserId: account.id,
        tokenHash: hash,
        tokenExpiresAt: expiresAt,
        status: 'pending_invitation',
        createdAt: now,
        updatedAt: now,
      }).returning({ id: applicationIntakes.id })
      if (!intake) throw new Error('The assisted application starter could not be created.')

      const [assistedSession] = await tx.insert(partnerAssistedSessions).values({
        reference,
        organisationId: organisation.id,
        branchId: branch.id,
        membershipId: membership.id,
        agentUserId: account.id,
        intakeId: intake.id,
        status: 'awaiting_customer',
        expiresAt,
        version: 1,
        createdAt: now,
        updatedAt: now,
      }).returning({ id: partnerAssistedSessions.id })

      await tx.insert(notifications).values({
        channel: 'email',
        template: 'partner_assisted_application_invitation',
        status: 'queued',
        payload: {
          applicantPiiEnvelope: encryptApplicantData({
            recipient: email,
            applicantName: data.applicantName,
          }),
          reference,
          sessionVersion: 1,
          assetDescription: asset.name,
          partnerBusinessName: organisation.tradingName || organisation.legalName,
          partnerBranchName: branch.displayName,
          invitationEnvelope: encryptApplicantData({
            invitationUrl: invitationUrl(token, invitationOrigin),
          }),
          expiresAt: expiresAt.toISOString(),
        },
      })

      await tx.insert(partnerAssistedSessionEvents).values([
        {
          organisationId: organisation.id,
          sessionId: assistedSession.id,
          eventType: 'created',
          actorType: 'partner',
          actorUserId: account.id,
          details: {
            reference,
            branchId: branch.id,
            membershipId: membership.id,
            applicantType: data.applicantType,
            category: data.category,
            assetTypeId: asset.id,
            recipientDomain: email.split('@')[1] ?? '',
          },
          occurredAt: now,
        },
        {
          organisationId: organisation.id,
          sessionId: assistedSession.id,
          eventType: 'invitation_queued',
          actorType: 'system',
          actorUserId: null,
          details: { expiresAt: expiresAt.toISOString() },
          occurredAt: now,
        },
      ])

      await tx.insert(auditEvents).values({
        actorUserId: account.id,
        event: 'partner.assisted_application_created',
        resource: 'partner_assisted_session',
        resourceId: assistedSession.id,
        details: {
          reference,
          organisationId: organisation.id,
          branchId: branch.id,
          applicantType: data.applicantType,
          category: data.category,
          recipientDomain: email.split('@')[1] ?? '',
          customerSensitiveDetailsStoredEncrypted: true,
        },
      })

      return {
        reference,
        status: 'awaiting_customer' as const,
        expiresAt: expiresAt.toISOString(),
      }
    })

    return { success: true as const, session: result }
  })

const cancelAssistedIntakeInput = z.object({
  organisationId: z.string().uuid(),
  sessionId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
  reason: z.string().trim().min(10).max(1000),
}).strict()

/** Cancel an unsubmitted assisted intake within the agent's current branch authority. */
export const cancelPartnerOrganisationAssistedIntake = createServerFn({ method: 'POST' })
  .validator((input: unknown) => cancelAssistedIntakeInput.parse(input))
  .handler(async ({ data }) => {
    assertFeatureEnabled()
    assertSameOrigin(getRequest())
    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.status !== 'active' ||
        (session.user.accountType !== 'customer' && session.user.accountType !== 'partner')) {
      throw new Error('Sign in to an active Oxford partner account.')
    }

    const now = new Date()
    const result = await db.transaction(async (tx) => {
      const [organisation] = await tx.select({
        id: partnerOrganisations.id,
        status: partnerOrganisations.status,
      }).from(partnerOrganisations).where(eq(partnerOrganisations.id, data.organisationId))
        .limit(1).for('update')
      if (!organisation || organisation.status !== 'approved') {
        throw new Error('The partner organisation is not currently approved for member operations.')
      }

      const [actorAccount] = await tx.select({
        id: users.id,
        accountType: users.accountType,
        status: users.status,
      }).from(users).where(eq(users.id, session.user.id)).limit(1).for('update')
      if (!actorAccount || actorAccount.status !== 'active' ||
          (actorAccount.accountType !== 'customer' && actorAccount.accountType !== 'partner')) {
        throw new Error('Your Oxford account is no longer active.')
      }

      const [actorMembership] = await tx.select({
        id: partnerMemberships.id,
        role: partnerMemberships.role,
      }).from(partnerMemberships).where(and(
        eq(partnerMemberships.organisationId, organisation.id),
        eq(partnerMemberships.userId, actorAccount.id),
        eq(partnerMemberships.status, 'active'),
      )).limit(1).for('update')
      if (!actorMembership || !getPartnerCapabilities(actorMembership.role).includes('assisted_intakes.create')) {
        throw new Error('Your active partner role cannot manage assisted application invitations.')
      }

      const [sessionPreview] = await tx.select({
        intakeId: partnerAssistedSessions.intakeId,
      }).from(partnerAssistedSessions).where(and(
        eq(partnerAssistedSessions.id, data.sessionId),
        eq(partnerAssistedSessions.organisationId, organisation.id),
      )).limit(1)
      if (!sessionPreview) throw new Error('The assisted application session could not be found.')

      // Match customer claim and invitation reissue lock order: intake first, session second.
      const [intake] = await tx.select({
        id: applicationIntakes.id,
        claimedAt: applicationIntakes.claimedAt,
        revokedAt: applicationIntakes.revokedAt,
      }).from(applicationIntakes).where(and(
        eq(applicationIntakes.id, sessionPreview.intakeId),
        eq(applicationIntakes.partnerOrganisationId, organisation.id),
      )).limit(1).for('update')
      if (!intake) throw new Error('The assisted application intake could not be found.')

      const [assistedSession] = await tx.select().from(partnerAssistedSessions).where(and(
        eq(partnerAssistedSessions.id, data.sessionId),
        eq(partnerAssistedSessions.organisationId, organisation.id),
      )).limit(1).for('update')
      if (!assistedSession) throw new Error('The assisted application session could not be found.')
      if (assistedSession.intakeId !== intake.id) {
        throw new Error('The assisted application session changed while it was being cancelled.')
      }
      if (assistedSession.status === 'awaiting_customer' && (intake.claimedAt || intake.revokedAt)) {
        throw new Error('The customer has already claimed this intake or the invitation was revoked.')
      }
      if (assistedSession.version !== data.expectedVersion) {
        throw new Error('This assisted application changed while you were reviewing it. Refresh and try again.')
      }

      let actorCanManageBranch = actorMembership.role === 'organisation_admin'
      if (actorMembership.role === 'branch_manager') {
        const [grant] = await tx.select({ id: partnerMembershipBranches.id })
          .from(partnerMembershipBranches).where(and(
            eq(partnerMembershipBranches.organisationId, organisation.id),
            eq(partnerMembershipBranches.membershipId, actorMembership.id),
            eq(partnerMembershipBranches.branchId, assistedSession.branchId),
            isNull(partnerMembershipBranches.revokedAt),
          )).limit(1).for('update')
        actorCanManageBranch = Boolean(grant)
      }

      const transition = resolvePartnerAssistedSessionTransition({
        status: assistedSession.status as PartnerAssistedSessionStatus,
        action: 'cancel',
        actorType: 'partner',
        actorUserId: session.user.id,
        agentUserId: assistedSession.agentUserId,
        customerUserId: assistedSession.customerUserId,
        actorCanManageBranch,
        reason: data.reason,
        expiresAt: assistedSession.expiresAt,
        now,
      })
      if (!transition.allowed) {
        throw new Error('Your current partner role does not permit cancelling this assisted application session.')
      }

      const [updated] = await tx.update(partnerAssistedSessions).set({
        status: 'cancelled',
        cancelledBy: session.user.id,
        cancelledAt: now,
        cancellationReason: data.reason.trim(),
        version: assistedSession.version + 1,
        updatedAt: now,
      }).where(and(
        eq(partnerAssistedSessions.id, assistedSession.id),
        eq(partnerAssistedSessions.version, data.expectedVersion),
        inArray(partnerAssistedSessions.status, ['awaiting_customer', 'customer_verified']),
      )).returning({ id: partnerAssistedSessions.id })
      if (!updated) throw new Error('This assisted application session changed before cancellation could be saved.')

      if (assistedSession.status === 'awaiting_customer') {
        await tx.update(applicationIntakes).set({
          status: 'revoked',
          revokedAt: now,
          updatedAt: now,
        }).where(and(
          eq(applicationIntakes.id, assistedSession.intakeId),
          isNull(applicationIntakes.claimedAt),
          isNull(applicationIntakes.revokedAt),
        ))
      }

      await tx.insert(partnerAssistedSessionEvents).values({
        organisationId: organisation.id,
        sessionId: assistedSession.id,
        eventType: 'cancelled',
        actorType: 'partner',
        actorUserId: session.user.id,
        details: {
          reference: assistedSession.reference,
          reason: data.reason.trim(),
        },
        occurredAt: now,
      })
      await tx.insert(auditEvents).values({
        actorUserId: session.user.id,
        event: 'partner.assisted_application_cancelled',
        resource: 'partner_assisted_session',
        resourceId: assistedSession.id,
        details: {
          reference: assistedSession.reference,
          previousStatus: assistedSession.status,
          reason: data.reason.trim(),
          version: assistedSession.version + 1,
        },
      })
      return { reference: assistedSession.reference, status: 'cancelled' as const }
    })

    return { success: true as const, session: result }
  })

const resendAssistedIntakeInput = z.object({
  organisationId: z.string().uuid(),
  sessionId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
}).strict()

/** Rotate the single-use customer invitation without exposing its bearer token to partner staff. */
export const resendPartnerOrganisationAssistedIntake = createServerFn({ method: 'POST' })
  .validator((input: unknown) => resendAssistedIntakeInput.parse(input))
  .handler(async ({ data }) => {
    assertFeatureEnabled()
    const request = getRequest()
    assertSameOrigin(request)
    const invitationOrigin = getApprovedOfficeIntakeOrigin({
      context: getServerEnv('CONTEXT'),
      requestUrl: request.url,
      applicationsEnabled: getServerEnv('OXFORD_APPLICATIONS_ENABLED'),
    })
    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.status !== 'active' ||
        (session.user.accountType !== 'customer' && session.user.accountType !== 'partner')) {
      throw new Error('Sign in to an active Oxford partner account.')
    }

    const now = new Date()
    const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000)
    const { token, hash } = createOfficeInvitationToken()

    const result = await db.transaction(async (tx) => {
      const [organisation] = await tx.select({
        id: partnerOrganisations.id,
        legalName: partnerOrganisations.legalName,
        tradingName: partnerOrganisations.tradingName,
        status: partnerOrganisations.status,
      }).from(partnerOrganisations).where(eq(partnerOrganisations.id, data.organisationId))
        .limit(1).for('update')
      if (!organisation || organisation.status !== 'approved') {
        throw new Error('The partner organisation is not currently approved for assisted applications.')
      }

      const [account] = await tx.select({
        id: users.id,
        accountType: users.accountType,
        status: users.status,
      }).from(users).where(eq(users.id, session.user.id)).limit(1).for('update')
      if (!account || account.status !== 'active' ||
          (account.accountType !== 'customer' && account.accountType !== 'partner')) {
        throw new Error('Your Oxford account is no longer active.')
      }

      const [membership] = await tx.select({
        id: partnerMemberships.id,
        role: partnerMemberships.role,
      }).from(partnerMemberships).where(and(
        eq(partnerMemberships.organisationId, organisation.id),
        eq(partnerMemberships.userId, account.id),
        eq(partnerMemberships.status, 'active'),
      )).limit(1).for('update')
      if (!membership || !getPartnerCapabilities(membership.role).includes('assisted_intakes.create')) {
        throw new Error('Your active partner role cannot resend assisted application invitations.')
      }

      const [sessionPreview] = await tx.select({
        intakeId: partnerAssistedSessions.intakeId,
      }).from(partnerAssistedSessions).where(and(
        eq(partnerAssistedSessions.id, data.sessionId),
        eq(partnerAssistedSessions.organisationId, organisation.id),
      )).limit(1)
      if (!sessionPreview) throw new Error('The assisted application session could not be found.')

      // Keep the shared lock order consistent with customer claim: intake first, session second.
      const [intake] = await tx.select().from(applicationIntakes).where(and(
        eq(applicationIntakes.id, sessionPreview.intakeId),
        eq(applicationIntakes.partnerOrganisationId, organisation.id),
      )).limit(1).for('update')
      if (!intake) throw new Error('The assisted application intake could not be found.')

      const [assistedSession] = await tx.select().from(partnerAssistedSessions).where(and(
        eq(partnerAssistedSessions.id, data.sessionId),
        eq(partnerAssistedSessions.organisationId, organisation.id),
      )).limit(1).for('update')
      if (!assistedSession) throw new Error('The assisted application session could not be found.')
      if (assistedSession.intakeId !== intake.id) {
        throw new Error('The assisted application session changed while it was being reissued.')
      }
      if (assistedSession.version !== data.expectedVersion) {
        throw new Error('This assisted application changed while you were reviewing it. Refresh and try again.')
      }
      if (assistedSession.status !== 'awaiting_customer' && assistedSession.status !== 'expired') {
        throw new Error('Only an unverified customer invitation can be reissued.')
      }

      const [branch] = await tx.select({
        id: partnerBranches.id,
        displayName: partnerBranches.displayName,
        status: partnerBranches.status,
      }).from(partnerBranches).where(and(
        eq(partnerBranches.id, assistedSession.branchId),
        eq(partnerBranches.organisationId, organisation.id),
      )).limit(1).for('update')
      if (!branch || branch.status !== 'active') {
        throw new Error('The original branch is not active. Ask an organisation administrator to review the branch before reissuing this invitation.')
      }

      let authorised = membership.role === 'organisation_admin' ||
        (membership.role === 'sales_agent' && assistedSession.agentUserId === account.id)
      if (membership.role === 'branch_manager') {
        const [grant] = await tx.select({ id: partnerMembershipBranches.id })
          .from(partnerMembershipBranches).where(and(
            eq(partnerMembershipBranches.organisationId, organisation.id),
            eq(partnerMembershipBranches.membershipId, membership.id),
            eq(partnerMembershipBranches.branchId, assistedSession.branchId),
            isNull(partnerMembershipBranches.revokedAt),
          )).limit(1).for('update')
        authorised = Boolean(grant)
      }
      if (!authorised) {
        throw new Error('Your current role or branch scope does not permit reissuing this invitation.')
      }

      if (intake.claimedAt || intake.revokedAt ||
          intake.partnerBranchId !== assistedSession.branchId ||
          intake.partnerAgentUserId !== assistedSession.agentUserId) {
        throw new Error('This assisted intake has already been claimed, revoked or no longer matches its session.')
      }
      if (!intake.applicantPiiCiphertext || !intake.applicantEmailFingerprint) {
        throw new Error('The encrypted customer contact record is unavailable. Ask the Oxford office to review this intake.')
      }

      const [otherOpen] = await tx.select({ id: applicationIntakes.id })
        .from(applicationIntakes).where(and(
          eq(applicationIntakes.partnerOrganisationId, organisation.id),
          eq(applicationIntakes.applicantEmailFingerprint, intake.applicantEmailFingerprint),
          ne(applicationIntakes.id, intake.id),
          inArray(applicationIntakes.status, ['pending_invitation', 'invitation_sent']),
          isNull(applicationIntakes.claimedAt),
          isNull(applicationIntakes.revokedAt),
          gt(applicationIntakes.tokenExpiresAt, now),
        )).limit(1).for('update')
      if (otherOpen) throw new Error('Another open assisted application already exists for this customer email.')

      const currentVersion = String(assistedSession.version)
      const [inFlightInvitation] = await tx.select({ id: notifications.id }).from(notifications).where(and(
        eq(notifications.template, 'partner_assisted_application_invitation'),
        inArray(notifications.status, ['processing', 'delivery_unknown']),
        sql`${notifications.payload}->>'reference' = ${assistedSession.reference}`,
        sql`${notifications.payload}->>'sessionVersion' = ${currentVersion}`,
      )).limit(1).for('update')
      if (inFlightInvitation) {
        throw new Error('The previous invitation is currently being delivered or has an uncertain provider outcome. Reconcile it before issuing a replacement.')
      }

      await tx.update(notifications).set({
        status: 'skipped',
        lastError: 'Superseded by a newer assisted invitation generation before dispatch.',
        updatedAt: now,
      }).where(and(
        eq(notifications.template, 'partner_assisted_application_invitation'),
        inArray(notifications.status, ['queued', 'failed']),
        sql`${notifications.payload}->>'reference' = ${assistedSession.reference}`,
        sql`${notifications.payload}->>'sessionVersion' = ${currentVersion}`,
      ))
      const applicant = decryptApplicantData(intake.applicantPiiCiphertext)
      const email = typeof applicant.email === 'string' ? applicant.email.trim().toLowerCase() : ''
      const applicantName = typeof applicant.applicantName === 'string' ? applicant.applicantName : ''
      if (!email || !email.includes('@')) {
        throw new Error('The encrypted customer email could not be verified. Ask the Oxford office to review this intake.')
      }

      await tx.update(applicationIntakes).set({
        tokenHash: hash,
        tokenExpiresAt: expiresAt,
        status: 'pending_invitation',
        invitationSentAt: null,
        updatedAt: now,
      }).where(and(
        eq(applicationIntakes.id, intake.id),
        isNull(applicationIntakes.claimedAt),
        isNull(applicationIntakes.revokedAt),
      ))

      const [updated] = await tx.update(partnerAssistedSessions).set({
        status: 'awaiting_customer',
        expiresAt,
        expiredAt: null,
        version: assistedSession.version + 1,
        updatedAt: now,
      }).where(and(
        eq(partnerAssistedSessions.id, assistedSession.id),
        eq(partnerAssistedSessions.version, data.expectedVersion),
        inArray(partnerAssistedSessions.status, ['awaiting_customer', 'expired']),
      )).returning({ id: partnerAssistedSessions.id })
      if (!updated) throw new Error('This assisted application changed before the invitation could be reissued.')

      await tx.insert(notifications).values({
        channel: 'email',
        template: 'partner_assisted_application_invitation',
        status: 'queued',
        payload: {
          applicantPiiEnvelope: encryptApplicantData({
            recipient: email,
            applicantName,
          }),
          reference: assistedSession.reference,
          sessionVersion: assistedSession.version + 1,
          assetDescription: intake.assetTypeNameSnapshot || 'your selected finance asset',
          partnerBusinessName: organisation.tradingName || organisation.legalName,
          partnerBranchName: branch.displayName,
          invitationEnvelope: encryptApplicantData({
            invitationUrl: invitationUrl(token, invitationOrigin),
          }),
          expiresAt: expiresAt.toISOString(),
        },
      })

      await tx.insert(partnerAssistedSessionEvents).values({
        organisationId: organisation.id,
        sessionId: assistedSession.id,
        eventType: 'invitation_queued',
        actorType: 'partner',
        actorUserId: account.id,
        details: {
          reference: assistedSession.reference,
          reissued: true,
          expiresAt: expiresAt.toISOString(),
        },
        occurredAt: now,
      })
      await tx.insert(auditEvents).values({
        actorUserId: account.id,
        event: 'partner.assisted_application_invitation_reissued',
        resource: 'partner_assisted_session',
        resourceId: assistedSession.id,
        details: {
          reference: assistedSession.reference,
          previousStatus: assistedSession.status,
          version: assistedSession.version + 1,
        },
      })

      return { reference: assistedSession.reference, status: 'awaiting_customer' as const, expiresAt: expiresAt.toISOString() }
    })

    return { success: true as const, session: result }
  })
