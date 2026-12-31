import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { and, desc, eq, gt, inArray, isNull, ne } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../../db'
import {
  applicationIntakes,
  assetCategories,
  assetIndustries,
  assetTypes,
  auditEvents,
  authChallenges,
  authCredentials,
  partnerAssistedSessions,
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
  canPartnerInviteMember,
  getPartnerCapabilities,
  isPartnerOrganisationFeatureEnabled,
  isPartnerInvitationAcceptableState,
} from './partner-organisation-access'
import { createOpaqueToken, hashOpaqueToken, hashPassword } from './cloudflare-auth-crypto'
import { correlatePartnerInvitationEvents } from './partner-invitation-provider-events'
import {
  OxfordAuthEmailDeliveryError,
  assertOxfordAuthEmailConfigured,
  assertOxfordAuthEmailRecipientAllowed,
  sendOxfordAuthEmail,
} from './cloudflare-auth-email'

function assertPartnerOrganisationFeatureEnabled() {
  if (!isPartnerOrganisationFeatureEnabled(getServerEnv('OXFORD_PARTNER_ORGANISATIONS_ENABLED'))) {
    throw new Error('Partner organisation management is not enabled in this environment. Complete the reviewed M28 Preview migration and acceptance first.')
  }
}

const organisationTypeSchema = z.enum([
  'company',
  'sole_proprietor',
  'partnership',
  'trust',
  'non_profit',
  'other',
])

const officePermission = async (permission: 'partners.view' | 'partners.create' | 'partners.edit' | 'partners.approve') => {
  const session = await getAuthorizationSnapshot()
  if (!session.authenticated || !session.provisioned || session.blocked ||
      session.user.accountType !== 'office' ||
      (!session.isSuperAdmin && !session.permissions.includes(permission))) {
    throw new Error('An authorised Oxford Office account is required for this partner-management action.')
  }
  return session
}

function verifySameOrigin(request: Request) {
  const origin = request.headers.get('origin')
  if (!origin || new URL(origin).origin !== new URL(request.url).origin ||
      request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new Error('This request could not be verified. Refresh the page and try again.')
  }
}

type PartnerInvitationDeliveryInput = {
  invitationId: string
  membershipId: string
  invitedUserId: string
  organisationId: string
  actorUserId: string
  role: string
  token: string
  email: string
  name: string
  url: string
  auditResource: 'partner_organisation' | 'partner_membership'
  auditResourceId: string
  sentEvent: string
  failedEvent: string
  unknownEvent: string
}

async function recordPartnerInvitationDeliveryOutcome(
  input: PartnerInvitationDeliveryInput,
  outcome: 'sent' | 'failed' | 'unknown',
  providerMessageId?: string | null,
) {
  const now = new Date()
  await db.transaction(async (tx) => {
    if (outcome === 'sent') {
      const [sent] = await tx.update(partnerInvitations).set({
        status: 'sent',
        deliveryStatus: 'sent',
        providerMessageId: providerMessageId ?? null,
        sentAt: now,
        updatedAt: now,
      }).where(and(
        eq(partnerInvitations.id, input.invitationId),
        eq(partnerInvitations.status, 'pending_delivery'),
      )).returning({ id: partnerInvitations.id })
      if (!sent) {
        const [current] = await tx.select({
          status: partnerInvitations.status,
          deliveryStatus: partnerInvitations.deliveryStatus,
          providerMessageId: partnerInvitations.providerMessageId,
        }).from(partnerInvitations)
          .where(eq(partnerInvitations.id, input.invitationId))
          .limit(1)
          .for('update')
        if (current?.deliveryStatus === 'sent' && (current.status === 'sent' || current.status === 'accepted')) {
          if (providerMessageId && !current.providerMessageId) {
            await tx.update(partnerInvitations).set({ providerMessageId, updatedAt: now })
              .where(eq(partnerInvitations.id, input.invitationId))
          }
          return
        }
        throw new Error('The invitation changed before its delivery status could be recorded.')
      }
      await tx.insert(auditEvents).values({
        actorUserId: input.actorUserId,
        event: input.sentEvent,
        resource: input.auditResource,
        resourceId: input.auditResourceId,
        details: { invitationId: input.invitationId, organisationId: input.organisationId, invitedUserId: input.invitedUserId, role: input.role },
      })
      return
    }

    if (outcome === 'unknown') {
      const [pending] = await tx.update(partnerInvitations).set({
        deliveryStatus: 'unknown',
        ...(providerMessageId ? { providerMessageId } : {}),
        updatedAt: now,
      }).where(and(
        eq(partnerInvitations.id, input.invitationId),
        eq(partnerInvitations.status, 'pending_delivery'),
      )).returning({ id: partnerInvitations.id })
      if (!pending) return
      await tx.insert(auditEvents).values({
        actorUserId: input.actorUserId,
        event: input.unknownEvent,
        resource: input.auditResource,
        resourceId: input.auditResourceId,
        details: { invitationId: input.invitationId, organisationId: input.organisationId, invitedUserId: input.invitedUserId, role: input.role },
      })
      return
    }

    const [revoked] = await tx.update(partnerInvitations).set({
      status: 'revoked',
      deliveryStatus: 'failed',
      revokedAt: now,
      revokedBy: input.actorUserId,
      updatedAt: now,
    }).where(and(
      eq(partnerInvitations.id, input.invitationId),
      eq(partnerInvitations.status, 'pending_delivery'),
    )).returning({ id: partnerInvitations.id })
    if (!revoked) return
    await tx.update(authChallenges).set({ consumedAt: now }).where(and(
      eq(authChallenges.userId, input.invitedUserId),
      eq(authChallenges.purpose, 'account_invitation'),
      eq(authChallenges.tokenHash, await hashOpaqueToken(input.token)),
      isNull(authChallenges.consumedAt),
    ))
    await tx.update(partnerMemberships).set({
      status: 'revoked',
      revokedAt: now,
      revokedBy: input.actorUserId,
      revocationReason: 'Invitation email delivery failed.',
      version: 2,
      updatedAt: now,
    }).where(and(
      eq(partnerMemberships.id, input.membershipId),
      eq(partnerMemberships.status, 'invited'),
    ))
    await tx.insert(auditEvents).values({
      actorUserId: input.actorUserId,
      event: input.failedEvent,
      resource: input.auditResource,
      resourceId: input.auditResourceId,
      details: { invitationId: input.invitationId, organisationId: input.organisationId, invitedUserId: input.invitedUserId, role: input.role },
    })
  })
}

async function deliverPartnerInvitation(input: PartnerInvitationDeliveryInput) {
  let providerMessageId: string | null
  try {
    const delivery = await sendOxfordAuthEmail({ to: input.email, name: input.name, url: input.url, purpose: 'partner_invitation' })
    providerMessageId = delivery.messageId
  } catch (error) {
    const outcome = error instanceof OxfordAuthEmailDeliveryError ? error.deliveryStatus : 'failed'
    await recordPartnerInvitationDeliveryOutcome(input, outcome)
    if (outcome === 'unknown') {
      throw new Error('The email provider could not confirm delivery. The invitation remains pending and its link may still be valid; reconcile its delivery before issuing a replacement.', { cause: error })
    }
    throw error
  }

  try {
    await recordPartnerInvitationDeliveryOutcome(input, 'sent', providerMessageId)
  } catch {
    try {
      await recordPartnerInvitationDeliveryOutcome(input, 'unknown', providerMessageId)
    } catch {
      // Keep the original pending invitation and challenge intact if the database is unavailable.
    }
    throw new Error('The email provider accepted the invitation, but the delivery status could not be saved. The invitation link remains valid if delivered; reconcile before issuing a replacement.')
  }
}
export const getPartnerOrganisationDirectory = createServerFn({ method: 'GET' }).handler(async () => {
  assertPartnerOrganisationFeatureEnabled()
  const session = await officePermission('partners.view')
  const organisations = await db.select({
    id: partnerOrganisations.id,
    legalName: partnerOrganisations.legalName,
    tradingName: partnerOrganisations.tradingName,
    organisationType: partnerOrganisations.organisationType,
    registrationNumber: partnerOrganisations.registrationNumber,
    status: partnerOrganisations.status,
    relationshipManagerUserId: partnerOrganisations.relationshipManagerUserId,
    version: partnerOrganisations.version,
    createdAt: partnerOrganisations.createdAt,
    updatedAt: partnerOrganisations.updatedAt,
  }).from(partnerOrganisations).orderBy(desc(partnerOrganisations.createdAt))

  const branches = await db.select({
    id: partnerBranches.id,
    organisationId: partnerBranches.organisationId,
    branchCode: partnerBranches.branchCode,
    displayName: partnerBranches.displayName,
    city: partnerBranches.city,
    province: partnerBranches.province,
    status: partnerBranches.status,
  }).from(partnerBranches).orderBy(partnerBranches.displayName)

  const memberships = await db.select({
    id: partnerMemberships.id,
    organisationId: partnerMemberships.organisationId,
    userId: partnerMemberships.userId,
    role: partnerMemberships.role,
    status: partnerMemberships.status,
    displayName: users.displayName,
    email: users.email,
  }).from(partnerMemberships)
    .innerJoin(users, eq(partnerMemberships.userId, users.id))
    .orderBy(partnerMemberships.createdAt)

  const unknownInvitationDeliveries = await db.select({
    id: partnerInvitations.id,
    organisationId: partnerInvitations.organisationId,
    organisationTradingName: partnerOrganisations.tradingName,
    organisationLegalName: partnerOrganisations.legalName,
    invitedName: users.displayName,
    email: users.email,
    role: partnerInvitations.invitedRole,
    providerMessageId: partnerInvitations.providerMessageId,
    createdAt: partnerInvitations.createdAt,
    expiresAt: partnerInvitations.expiresAt,
  }).from(partnerInvitations)
    .innerJoin(partnerOrganisations, eq(partnerInvitations.organisationId, partnerOrganisations.id))
    .innerJoin(users, eq(partnerInvitations.invitedUserId, users.id))
    .where(and(
      eq(partnerInvitations.status, 'pending_delivery'),
      eq(partnerInvitations.deliveryStatus, 'unknown'),
    ))
    .orderBy(desc(partnerInvitations.createdAt))

  return {
    organisations,
    branches,
    memberships,
    unknownInvitationDeliveries,
    permissions: session.permissions,
    isSuperAdmin: session.isSuperAdmin,
  }
})

const inspectPartnerInvitationDeliveryInput = z.object({ invitationId: z.string().uuid() })

/** Read-only provider event lookup; an empty result is never proof that an invitation was not sent. */
export const inspectPartnerInvitationDelivery = createServerFn({ method: 'GET' })
  .validator((input: unknown) => inspectPartnerInvitationDeliveryInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    await officePermission('partners.approve')
    const [invitation] = await db.select({
      id: partnerInvitations.id,
      email: users.email,
      providerMessageId: partnerInvitations.providerMessageId,
      createdAt: partnerInvitations.createdAt,
    }).from(partnerInvitations)
      .innerJoin(users, eq(partnerInvitations.invitedUserId, users.id))
      .where(and(
        eq(partnerInvitations.id, data.invitationId),
        eq(partnerInvitations.status, 'pending_delivery'),
        eq(partnerInvitations.deliveryStatus, 'unknown'),
      ))
      .limit(1)
    if (!invitation) throw new Error('This invitation is no longer awaiting delivery reconciliation.')

    if (!invitation.providerMessageId) {
      return {
        status: 'manual_review_required' as const,
        email: invitation.email,
        createdAt: invitation.createdAt,
        events: [],
      }
    }

    const apiKey = getServerEnv('BREVO_API_KEY')?.trim()
    if (!apiKey) throw new Error('Provider event lookup is not configured in this environment.')
    const query = new URLSearchParams({ messageId: invitation.providerMessageId, days: '90', limit: '50', sort: 'desc' })
    const response = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?${query.toString()}`, {
      method: 'GET',
      headers: { 'api-key': apiKey, accept: 'application/json' },
    })
    if (!response.ok) {
      throw new Error(response.status === 401
        ? 'The provider rejected the configured credentials. No invitation state was changed.'
        : `The provider event lookup failed (HTTP ${response.status}). No invitation state was changed.`)
    }
    const payload = await response.json().catch(() => null) as {
      events?: Array<{ messageId?: unknown; email?: unknown; event?: unknown; date?: unknown; reason?: unknown }>
    } | null
    const correlated = correlatePartnerInvitationEvents(
      payload?.events,
      invitation.providerMessageId,
      invitation.email,
    )

    return {
      status: correlated.status,
      email: invitation.email,
      createdAt: invitation.createdAt,
      providerMessageId: invitation.providerMessageId,
      events: correlated.events,
    }
  })

const createOrganisationInput = z.object({
  legalName: z.string().trim().min(2).max(200),
  tradingName: z.string().trim().max(200).optional().default(''),
  organisationType: organisationTypeSchema,
  registrationNumber: z.string().trim().max(80).optional().default(''),
  relationshipManagerUserId: z.string().uuid().optional().nullable(),
})

export const createPartnerOrganisation = createServerFn({ method: 'POST' })
  .validator((input: unknown) => createOrganisationInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const actor = await officePermission('partners.create')
    verifySameOrigin(getRequest())
    const relationshipManagerUserId = data.relationshipManagerUserId ?? actor.user.id
    const [relationshipManager] = await db.select({
      id: users.id,
      accountType: users.accountType,
      status: users.status,
    }).from(users).where(eq(users.id, relationshipManagerUserId)).limit(1)
    if (!relationshipManager || relationshipManager.accountType !== 'office' || relationshipManager.status !== 'active') {
      throw new Error('Choose an active Oxford Office user as the relationship manager.')
    }
    const now = new Date()

    const [created] = await db.transaction(async (tx) => {
      const [organisation] = await tx.insert(partnerOrganisations).values({
        legalName: data.legalName,
        tradingName: data.tradingName || null,
        organisationType: data.organisationType,
        registrationNumber: data.registrationNumber || null,
        status: 'pending_review',
        relationshipManagerUserId,
        createdBy: actor.user.id,
        version: 1,
        createdAt: now,
        updatedAt: now,
      }).returning({
        id: partnerOrganisations.id,
        legalName: partnerOrganisations.legalName,
        status: partnerOrganisations.status,
        version: partnerOrganisations.version,
      })
      await tx.insert(auditEvents).values({
        actorUserId: actor.user.id,
        event: 'partner.organisation_created',
        resource: 'partner_organisation',
        resourceId: organisation.id,
        details: {
          organisationType: data.organisationType,
          registrationNumberProvided: Boolean(data.registrationNumber),
          version: 1,
        },
      })
      return [organisation]
    })

    return { success: true as const, organisation: created }
  })

const branchInput = z.object({
  organisationId: z.string().uuid(),
  branchCode: z.string().trim().min(1).max(40),
  displayName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().max(120).optional().default(''),
  contactEmail: z.string().trim().email().max(254).optional().or(z.literal('')).default(''),
  contactPhone: z.string().trim().max(40).optional().default(''),
  addressLine1: z.string().trim().max(180).optional().default(''),
  addressLine2: z.string().trim().max(180).optional().default(''),
  suburb: z.string().trim().max(100).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  province: z.string().trim().max(100).optional().default(''),
  postalCode: z.string().trim().max(20).optional().default(''),
  country: z.string().trim().min(2).max(100).optional().default('South Africa'),
})

export const createPartnerBranch = createServerFn({ method: 'POST' })
  .validator((input: unknown) => branchInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const actor = await officePermission('partners.edit')
    verifySameOrigin(getRequest())
    const [organisation] = await db.select({
      id: partnerOrganisations.id,
      status: partnerOrganisations.status,
    }).from(partnerOrganisations)
      .where(eq(partnerOrganisations.id, data.organisationId))
      .limit(1)
    if (!organisation || (organisation.status !== 'approved' && organisation.status !== 'pending_review')) {
      throw new Error('A branch can only be added to a partner organisation that is awaiting review or approved.')
    }

    const now = new Date()
    const [branch] = await db.transaction(async (tx) => {
      const [currentOrganisation] = await tx.select({
        status: partnerOrganisations.status,
      }).from(partnerOrganisations)
        .where(eq(partnerOrganisations.id, organisation.id))
        .limit(1)
        .for('update')
      if (!currentOrganisation || (currentOrganisation.status !== 'approved' && currentOrganisation.status !== 'pending_review')) {
        throw new Error('The organisation is no longer eligible to receive a branch.')
      }

      const [created] = await tx.insert(partnerBranches).values({
        organisationId: organisation.id,
        branchCode: data.branchCode,
        displayName: data.displayName,
        contactName: data.contactName || null,
        contactEmail: data.contactEmail || null,
        contactPhone: data.contactPhone || null,
        addressLine1: data.addressLine1 || null,
        addressLine2: data.addressLine2 || null,
        suburb: data.suburb || null,
        city: data.city || null,
        province: data.province || null,
        postalCode: data.postalCode || null,
        country: data.country,
        status: 'active',
        version: 1,
        createdAt: now,
        updatedAt: now,
      }).returning({
        id: partnerBranches.id,
        organisationId: partnerBranches.organisationId,
        branchCode: partnerBranches.branchCode,
        displayName: partnerBranches.displayName,
        status: partnerBranches.status,
      })
      await tx.insert(auditEvents).values({
        actorUserId: actor.user.id,
        event: 'partner.branch_created',
        resource: 'partner_branch',
        resourceId: created.id,
        details: { organisationId: organisation.id, version: 1 },
      })
      return [created]
    })
    return { success: true as const, branch }
  })

const organisationDecisionInput = z.object({
  organisationId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
  decision: z.enum(['approve', 'decline', 'suspend', 'reinstate', 'close']),
  reason: z.string().trim().max(1000).optional().default(''),
})

export const decidePartnerOrganisation = createServerFn({ method: 'POST' })
  .validator((input: unknown) => organisationDecisionInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const required = data.decision === 'approve' || data.decision === 'decline'
      ? 'partners.approve'
      : 'partners.edit'
    const actor = await officePermission(required)
    verifySameOrigin(getRequest())
    const now = new Date()

    const result = await db.transaction(async (tx) => {
      const [organisation] = await tx.select().from(partnerOrganisations)
        .where(eq(partnerOrganisations.id, data.organisationId))
        .limit(1)
        .for('update')
      if (!organisation) throw new Error('Partner organisation not found.')
      if (organisation.version !== data.expectedVersion) {
        throw new Error('This organisation changed while you were reviewing it. Refresh the record and try again.')
      }

      const reasonRequired = data.decision === 'decline' || data.decision === 'suspend' || data.decision === 'close'
      if (reasonRequired && data.reason.trim().length < 10) {
        throw new Error('Enter a reason of at least 10 characters for this decision.')
      }

      const update: Partial<typeof partnerOrganisations.$inferInsert> = {
        updatedAt: now,
        version: organisation.version + 1,
      }
      if (data.decision === 'approve') {
        if (organisation.status !== 'pending_review') {
          throw new Error('Only an organisation awaiting review can be approved. Use reinstate for a suspended organisation.')
        }
        update.status = 'approved'
        update.approvedBy = actor.user.id
        update.approvedAt = now
      } else if (data.decision === 'decline') {
        if (organisation.status !== 'pending_review') throw new Error('Only an organisation awaiting review can be declined.')
        update.status = 'declined'
        update.declinedBy = actor.user.id
        update.declinedAt = now
        update.declineReason = data.reason.trim()
      } else if (data.decision === 'suspend') {
        if (organisation.status !== 'approved') throw new Error('Only an approved organisation can be suspended.')
        update.status = 'suspended'
        update.suspendedBy = actor.user.id
        update.suspendedAt = now
        update.suspensionReason = data.reason.trim()
      } else if (data.decision === 'reinstate') {
        if (organisation.status !== 'suspended') throw new Error('Only a suspended organisation can be reinstated.')
        update.status = 'approved'
        update.approvedBy = actor.user.id
        update.approvedAt = now
      } else {
        if (organisation.status === 'closed') throw new Error('This organisation is already closed.')
        update.status = 'closed'
        update.closedBy = actor.user.id
        update.closedAt = now
        update.closureReason = data.reason.trim()
      }

      const [updated] = await tx.update(partnerOrganisations).set(update).where(and(
        eq(partnerOrganisations.id, organisation.id),
        eq(partnerOrganisations.version, data.expectedVersion),
      )).returning({
        id: partnerOrganisations.id,
        status: partnerOrganisations.status,
        version: partnerOrganisations.version,
      })
      if (!updated) throw new Error('This organisation changed while you were processing it. Refresh and try again.')

      const eventSuffix = {
        approve: 'approved',
        decline: 'declined',
        suspend: 'suspended',
        reinstate: 'reinstated',
        close: 'closed',
      }[data.decision]
      await tx.insert(auditEvents).values({
        actorUserId: actor.user.id,
        event: `partner.organisation_${eventSuffix}`,
        resource: 'partner_organisation',
        resourceId: organisation.id,
        details: {
          previousStatus: organisation.status,
          nextStatus: updated.status,
          previousVersion: organisation.version,
          version: updated.version,
          reasonProvided: Boolean(data.reason.trim()),
        },
      })
      return updated
    })

    return { success: true as const, organisation: result }
  })

const inviteFirstAdminInput = z.object({
  organisationId: z.string().uuid(),
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(2).max(120),
})

export const invitePartnerOrganisationAdmin = createServerFn({ method: 'POST' })
  .validator((input: unknown) => inviteFirstAdminInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const actor = await officePermission('partners.approve')
    const request = getRequest()
    verifySameOrigin(request)
    assertOxfordAuthEmailConfigured()

    const email = data.email.trim().toLowerCase()
    assertOxfordAuthEmailRecipientAllowed(email)
    const now = new Date()
    const token = createOpaqueToken()
    const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000)

    const invite = await db.transaction(async (tx) => {
      const [organisation] = await tx.select({
        id: partnerOrganisations.id,
        legalName: partnerOrganisations.legalName,
        status: partnerOrganisations.status,
      }).from(partnerOrganisations)
        .where(eq(partnerOrganisations.id, data.organisationId))
        .limit(1)
        .for('update')
      if (!organisation || organisation.status !== 'approved') {
        throw new Error('Approve the partner organisation before appointing its first administrator.')
      }

      const [existingUser] = await tx.select({
        id: users.id,
        accountType: users.accountType,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
      }).from(users).where(eq(users.email, email)).limit(1)

      let invitedUserId: string
      let createdNewAccount = false
      if (existingUser) {
        const activeVerifiedAccount = existingUser.status === 'active' && Boolean(existingUser.emailVerifiedAt) &&
          (existingUser.accountType === 'customer' || existingUser.accountType === 'partner')
        const pendingUnverifiedAccount = existingUser.status === 'invited' && !existingUser.emailVerifiedAt &&
          existingUser.accountType === 'customer'
        if (!activeVerifiedAccount && !pendingUnverifiedAccount) {
          throw new Error('This email is already associated with an Oxford account that cannot accept a partner membership.')
        }
        if (pendingUnverifiedAccount) {
          const [existingCredential] = await tx.select({ userId: authCredentials.userId })
            .from(authCredentials)
            .where(eq(authCredentials.userId, existingUser.id))
            .limit(1)
          if (existingCredential) {
            throw new Error('This account already has a password and must be activated through its original verification link before accepting the partner invitation.')
          }
        }
        invitedUserId = existingUser.id
        const [currentMembership] = await tx.select({ id: partnerMemberships.id })
          .from(partnerMemberships)
          .where(and(
            eq(partnerMemberships.organisationId, organisation.id),
            eq(partnerMemberships.userId, invitedUserId),
            ne(partnerMemberships.status, 'revoked'),
          )).limit(1)
        if (currentMembership) throw new Error('This person already has a current membership or invitation in the organisation.')
      } else {
        const [created] = await tx.insert(users).values({
          email,
          displayName: data.fullName.trim(),
          // Partner organisation access is a separate membership, not a
          // global account-type promotion. Start with the least-privilege
          // customer identity and grant only the approved membership scope.
          accountType: 'customer',
          status: 'invited',
        }).returning({ id: users.id })
        invitedUserId = created.id
        createdNewAccount = true
      }

      const [membership] = await tx.insert(partnerMemberships).values({
        organisationId: organisation.id,
        userId: invitedUserId,
        role: 'organisation_admin',
        status: 'invited',
        invitedBy: actor.user.id,
        version: 1,
        createdAt: now,
        updatedAt: now,
      }).returning({ id: partnerMemberships.id })

      const [challenge] = await tx.insert(authChallenges).values({
        userId: invitedUserId,
        purpose: 'account_invitation',
        tokenHash: await hashOpaqueToken(token),
        expiresAt,
      }).returning({ id: authChallenges.id })

      const [invitation] = await tx.insert(partnerInvitations).values({
        organisationId: organisation.id,
        membershipId: membership.id,
        invitedUserId,
        invitedRole: 'organisation_admin',
        authChallengeId: challenge.id,
        invitedBy: actor.user.id,
        status: 'pending_delivery',
        deliveryStatus: 'queued',
        expiresAt,
        createdAt: now,
        updatedAt: now,
      }).returning({ id: partnerInvitations.id })

      await tx.insert(auditEvents).values({
        actorUserId: actor.user.id,
        event: 'partner.organisation_admin_invitation_created',
        resource: 'partner_organisation',
        resourceId: organisation.id,
        details: {
          membershipId: membership.id,
          invitationId: invitation.id,
          invitedUserId,
          createdNewAccount,
          expiresAt: expiresAt.toISOString(),
        },
      })

      return {
        invitationId: invitation.id,
        membershipId: membership.id,
        invitedUserId,
        createdNewAccount,
        organisationName: organisation.legalName,
      }
    })

    const invitationUrl = new URL('/partner-invitation', request.url)
    invitationUrl.searchParams.set('token', token)
    await deliverPartnerInvitation({
      invitationId: invite.invitationId,
      membershipId: invite.membershipId,
      invitedUserId: invite.invitedUserId,
      organisationId: data.organisationId,
      actorUserId: actor.user.id,
      role: 'organisation_admin',
      token,
      email,
      name: data.fullName.trim(),
      url: invitationUrl.toString(),
      auditResource: 'partner_organisation',
      auditResourceId: data.organisationId,
      sentEvent: 'partner.organisation_admin_invitation_sent',
      failedEvent: 'partner.organisation_admin_invitation_delivery_failed',
      unknownEvent: 'partner.organisation_admin_invitation_delivery_unknown',
    })
    return {
      success: true as const,
      invitation: { id: invite.invitationId, email, expiresAt: expiresAt.toISOString() },
    }
  })

const invitePartnerMemberInput = z.object({
  organisationId: z.string().uuid(),
  email: z.string().trim().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(['branch_manager', 'sales_agent', 'finance_coordinator', 'read_only']),
  branchIds: z.array(z.string().uuid()).min(1).max(20)
    .refine((branchIds) => new Set(branchIds).size === branchIds.length, 'Choose each branch only once.'),
})

/** Partner administrators and branch managers may invite only delegated subordinate roles. */
export const invitePartnerOrganisationMember = createServerFn({ method: 'POST' })
  .validator((input: unknown) => invitePartnerMemberInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const request = getRequest()
    verifySameOrigin(request)
    assertOxfordAuthEmailConfigured()

    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.status !== 'active' ||
        (session.user.accountType !== 'customer' && session.user.accountType !== 'partner')) {
      throw new Error('Sign in to an active Oxford account before inviting partner members.')
    }

    const email = data.email.trim().toLowerCase()
    assertOxfordAuthEmailRecipientAllowed(email)
    const now = new Date()
    const [membership] = await db.select({
      id: partnerMemberships.id,
      organisationId: partnerMemberships.organisationId,
      role: partnerMemberships.role,
      legalName: partnerOrganisations.legalName,
    }).from(partnerMemberships)
      .innerJoin(partnerOrganisations, eq(partnerOrganisations.id, partnerMemberships.organisationId))
      .where(and(
        eq(partnerMemberships.userId, session.user.id),
        eq(partnerMemberships.organisationId, data.organisationId),
        eq(partnerMemberships.status, 'active'),
        eq(partnerOrganisations.status, 'approved'),
      )).limit(1)

    if (!membership) throw new Error('An active membership in an approved organisation is required.')

    const organisationBranches = await db.select({
      id: partnerBranches.id,
    }).from(partnerBranches).where(and(
      eq(partnerBranches.organisationId, membership.organisationId),
      eq(partnerBranches.status, 'active'),
    ))
    const actorBranches = membership.role === 'organisation_admin'
      ? organisationBranches.map((branch) => branch.id)
      : (await db.select({
          branchId: partnerMembershipBranches.branchId,
        }).from(partnerMembershipBranches)
          .innerJoin(partnerBranches, and(
            eq(partnerBranches.id, partnerMembershipBranches.branchId),
            eq(partnerBranches.organisationId, partnerMembershipBranches.organisationId),
          ))
          .where(and(
            eq(partnerMembershipBranches.membershipId, membership.id),
            eq(partnerMembershipBranches.organisationId, membership.organisationId),
            isNull(partnerMembershipBranches.revokedAt),
            eq(partnerBranches.status, 'active'),
          ))).map((branch) => branch.branchId)

    const [existingUser] = await db.select({
      id: users.id,
      accountType: users.accountType,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    }).from(users).where(eq(users.email, email)).limit(1)

    const policy = canPartnerInviteMember({
      actorUserId: session.user.id,
      targetUserId: existingUser?.id ?? null,
      actorEmail: session.user.email ?? '',
      targetEmail: email,
      actorOrganisationId: membership.organisationId,
      targetOrganisationId: membership.organisationId,
      actorRole: membership.role,
      targetRole: data.role,
      organisationBranchIds: organisationBranches.map((branch) => branch.id),
      actorBranchIds: actorBranches,
      targetBranchIds: data.branchIds,
    })
    if (!policy.allowed) {
      throw new Error(`This invitation is not permitted (${policy.reason.replaceAll('_', ' ')}).`)
    }

    if (data.branchIds.some((branchId) => !organisationBranches.some((branch) => branch.id === branchId))) {
      throw new Error('One or more selected branches are no longer active in this organisation.')
    }

    let invitedUserId: string
    let createdNewAccount = false
    if (existingUser) {
      const activeVerifiedAccount = existingUser.status === 'active' && Boolean(existingUser.emailVerifiedAt) &&
        (existingUser.accountType === 'customer' || existingUser.accountType === 'partner')
      const pendingUnverifiedCustomer = existingUser.status === 'invited' &&
        existingUser.accountType === 'customer' && !existingUser.emailVerifiedAt
      if (!activeVerifiedAccount && !pendingUnverifiedCustomer) {
        throw new Error('This email already belongs to an Oxford account that cannot accept this invitation.')
      }
      if (pendingUnverifiedCustomer) {
        const [credential] = await db.select({ userId: authCredentials.userId })
          .from(authCredentials).where(eq(authCredentials.userId, existingUser.id)).limit(1)
        if (credential) {
          throw new Error('This account must complete its existing email verification before accepting another invitation.')
        }
      }
      invitedUserId = existingUser.id
      const [currentMembership] = await db.select({ id: partnerMemberships.id })
        .from(partnerMemberships).where(and(
          eq(partnerMemberships.organisationId, membership.organisationId),
          eq(partnerMemberships.userId, invitedUserId),
          ne(partnerMemberships.status, 'revoked'),
        )).limit(1)
      if (currentMembership) throw new Error('This person already has a current membership or invitation in this organisation.')
    } else {
      const [created] = await db.insert(users).values({
        email,
        displayName: data.fullName.trim(),
        accountType: 'customer',
        status: 'invited',
      }).returning({ id: users.id })
      invitedUserId = created.id
      createdNewAccount = true
    }

    const token = createOpaqueToken()
    const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000)
    let invitationId: string
    let invitedMembershipId: string
    try {
      const createdInvitation = await db.transaction(async (tx) => {
        const [currentOrganisation] = await tx.select({
          status: partnerOrganisations.status,
        }).from(partnerOrganisations)
          .where(eq(partnerOrganisations.id, membership.organisationId))
          .limit(1)
          .for('update')
        const [currentActorMembership] = await tx.select({
          userId: partnerMemberships.userId,
          role: partnerMemberships.role,
          status: partnerMemberships.status,
        }).from(partnerMemberships)
          .where(and(
            eq(partnerMemberships.id, membership.id),
            eq(partnerMemberships.organisationId, membership.organisationId),
          ))
          .limit(1)
          .for('update')
        const [currentActorUser] = await tx.select({
          accountType: users.accountType,
          status: users.status,
        }).from(users)
          .where(eq(users.id, session.user.id))
          .limit(1)
          .for('update')
        if (!currentOrganisation || currentOrganisation.status !== 'approved' ||
            !currentActorMembership || currentActorMembership.userId !== session.user.id ||
            currentActorMembership.status !== 'active' || currentActorMembership.role !== membership.role ||
            !currentActorUser || currentActorUser.status !== 'active' ||
            (currentActorUser.accountType !== 'customer' && currentActorUser.accountType !== 'partner')) {
          throw new Error('Your organisation or membership access changed. Refresh the workspace before inviting a member.')
        }

        const currentOrganisationBranches = await tx.select({
          id: partnerBranches.id,
        }).from(partnerBranches).where(and(
          eq(partnerBranches.organisationId, membership.organisationId),
          eq(partnerBranches.status, 'active'),
        )).for('update')
        const currentActorBranches = membership.role === 'organisation_admin'
          ? currentOrganisationBranches.map((branch) => branch.id)
          : (await tx.select({
              branchId: partnerMembershipBranches.branchId,
            }).from(partnerMembershipBranches)
              .innerJoin(partnerBranches, and(
                eq(partnerBranches.id, partnerMembershipBranches.branchId),
                eq(partnerBranches.organisationId, partnerMembershipBranches.organisationId),
              ))
              .where(and(
                eq(partnerMembershipBranches.membershipId, membership.id),
                eq(partnerMembershipBranches.organisationId, membership.organisationId),
                isNull(partnerMembershipBranches.revokedAt),
                eq(partnerBranches.status, 'active'),
              )).for('update')).map((branch) => branch.branchId)
        const recheckedPolicy = canPartnerInviteMember({
          actorUserId: session.user.id,
          targetUserId: existingUser?.id ?? null,
          actorEmail: session.user.email ?? '',
          targetEmail: email,
          actorOrganisationId: membership.organisationId,
          targetOrganisationId: membership.organisationId,
          actorRole: currentActorMembership.role,
          targetRole: data.role,
          organisationBranchIds: currentOrganisationBranches.map((branch) => branch.id),
          actorBranchIds: currentActorBranches,
          targetBranchIds: data.branchIds,
        })
        if (!recheckedPolicy.allowed) {
          throw new Error(`This invitation is no longer permitted (${recheckedPolicy.reason.replaceAll('_', ' ')}).`)
        }
        if (data.branchIds.some((branchId) => !currentOrganisationBranches.some((branch) => branch.id === branchId))) {
          throw new Error('One or more selected branches are no longer active in this organisation.')
        }

        const [currentTargetUser] = await tx.select({
          id: users.id,
          accountType: users.accountType,
          status: users.status,
          emailVerifiedAt: users.emailVerifiedAt,
        }).from(users).where(eq(users.email, email)).limit(1).for('update')
        if (!currentTargetUser || currentTargetUser.id !== invitedUserId) {
          throw new Error('The invited Oxford account changed while the invitation was being prepared.')
        }
        {
          const targetStillEligible =
            (currentTargetUser.status === 'active' && Boolean(currentTargetUser.emailVerifiedAt) &&
              (currentTargetUser.accountType === 'customer' || currentTargetUser.accountType === 'partner')) ||
            (currentTargetUser.status === 'invited' && currentTargetUser.accountType === 'customer' && !currentTargetUser.emailVerifiedAt)
          if (!targetStillEligible) throw new Error('The invited Oxford account is no longer eligible to accept this invitation.')
        }

        const [newMembership] = await tx.insert(partnerMemberships).values({
          organisationId: membership.organisationId,
          userId: invitedUserId,
          role: data.role,
          status: 'invited',
          invitedBy: session.user.id,
          version: 1,
          createdAt: now,
          updatedAt: now,
        }).returning({ id: partnerMemberships.id })

        const [challenge] = await tx.insert(authChallenges).values({
          userId: invitedUserId,
          purpose: 'account_invitation',
          tokenHash: await hashOpaqueToken(token),
          expiresAt,
        }).returning({ id: authChallenges.id })

        const [invitation] = await tx.insert(partnerInvitations).values({
          organisationId: membership.organisationId,
          membershipId: newMembership.id,
          invitedUserId,
          invitedRole: data.role,
          authChallengeId: challenge.id,
          invitedBy: session.user.id,
          status: 'pending_delivery',
          deliveryStatus: 'queued',
          expiresAt,
          createdAt: now,
          updatedAt: now,
        }).returning({ id: partnerInvitations.id })

        await tx.insert(partnerInvitationBranches).values(data.branchIds.map((branchId) => ({
          organisationId: membership.organisationId,
          invitationId: invitation.id,
          branchId,
          createdBy: session.user.id,
          createdAt: now,
        })))

        await tx.insert(auditEvents).values({
          actorUserId: session.user.id,
          event: 'partner.member_invitation_created',
          resource: 'partner_membership',
          resourceId: newMembership.id,
          details: {
            organisationId: membership.organisationId,
            invitationId: invitation.id,
            invitedUserId,
            role: data.role,
            branchIds: data.branchIds,
            createdNewAccount,
            expiresAt: expiresAt.toISOString(),
          },
        })
        return { invitationId: invitation.id, membershipId: newMembership.id }
      })
      invitationId = createdInvitation.invitationId
      invitedMembershipId = createdInvitation.membershipId
    } catch (error) {
      if (createdNewAccount) {
        await db.delete(users).where(and(
          eq(users.id, invitedUserId),
          eq(users.status, 'invited'),
        ))
      }
      throw error
    }

    const invitationUrl = new URL('/partner-invitation', request.url)
    invitationUrl.searchParams.set('token', token)
    await deliverPartnerInvitation({
      invitationId,
      membershipId: invitedMembershipId,
      invitedUserId,
      organisationId: membership.organisationId,
      actorUserId: session.user.id,
      role: data.role,
      token,
      email,
      name: data.fullName.trim(),
      url: invitationUrl.toString(),
      auditResource: 'partner_membership',
      auditResourceId: invitedMembershipId,
      sentEvent: 'partner.member_invitation_sent',
      failedEvent: 'partner.member_invitation_delivery_failed',
      unknownEvent: 'partner.member_invitation_delivery_unknown',
    })
    return { success: true as const, invitationId, email, role: data.role, expiresAt: expiresAt.toISOString() }
  })

/**
 * Customer and legacy partner accounts can both hold explicit organisation
 * memberships. This workspace is membership-scoped and does not depend on
 * the legacy global partner account type or a legacy partner registration.
 */
export const getMyPartnerOrganisationWorkspaceData = createServerFn({ method: 'GET' }).handler(async () => {
  assertPartnerOrganisationFeatureEnabled()
  const session = await getAuthorizationSnapshot()
  if (!session.authenticated || !session.provisioned || session.blocked ||
      session.user.status !== 'active' ||
      (session.user.accountType !== 'customer' && session.user.accountType !== 'partner')) {
    throw new Error('Sign in to an active Oxford account to access partner organisation workspaces.')
  }

  const memberships = await db.select({
    membershipId: partnerMemberships.id,
    organisationId: partnerOrganisations.id,
    legalName: partnerOrganisations.legalName,
    tradingName: partnerOrganisations.tradingName,
    organisationType: partnerOrganisations.organisationType,
    role: partnerMemberships.role,
    membershipVersion: partnerMemberships.version,
  }).from(partnerMemberships)
    .innerJoin(partnerOrganisations, eq(partnerOrganisations.id, partnerMemberships.organisationId))
    .where(and(
      eq(partnerMemberships.userId, session.user.id),
      eq(partnerMemberships.status, 'active'),
      eq(partnerOrganisations.status, 'approved'),
    ))
    .orderBy(partnerOrganisations.legalName)

  const organisations = await Promise.all(memberships.map(async (membership) => {
    const branches = membership.role === 'organisation_admin'
      ? await db.select({
          id: partnerBranches.id,
          branchCode: partnerBranches.branchCode,
          displayName: partnerBranches.displayName,
          city: partnerBranches.city,
          province: partnerBranches.province,
          status: partnerBranches.status,
        }).from(partnerBranches).where(and(
          eq(partnerBranches.organisationId, membership.organisationId),
          eq(partnerBranches.status, 'active'),
        )).orderBy(partnerBranches.displayName)
      : await db.select({
          id: partnerBranches.id,
          branchCode: partnerBranches.branchCode,
          displayName: partnerBranches.displayName,
          city: partnerBranches.city,
          province: partnerBranches.province,
          status: partnerBranches.status,
        }).from(partnerMembershipBranches)
          .innerJoin(partnerBranches, and(
            eq(partnerBranches.id, partnerMembershipBranches.branchId),
            eq(partnerBranches.organisationId, partnerMembershipBranches.organisationId),
          ))
          .where(and(
            eq(partnerMembershipBranches.membershipId, membership.membershipId),
            eq(partnerMembershipBranches.organisationId, membership.organisationId),
            isNull(partnerMembershipBranches.revokedAt),
            eq(partnerBranches.status, 'active'),
          )).orderBy(partnerBranches.displayName)

    const capabilities = getPartnerCapabilities(membership.role)
    let members: Array<{
      id: string
      userId: string
      version: number
      displayName: string | null
      email: string
      role: typeof membership.role
      status: string
      branchIds: string[]
    }> = []

    if (capabilities.includes('members.view')) {
      const [memberRows, grantRows, invitationScopeRows] = await Promise.all([
        db.select({
          id: partnerMemberships.id,
          userId: partnerMemberships.userId,
          version: partnerMemberships.version,
          displayName: users.displayName,
          email: users.email,
          role: partnerMemberships.role,
          status: partnerMemberships.status,
        }).from(partnerMemberships)
          .innerJoin(users, eq(users.id, partnerMemberships.userId))
          .where(and(
            eq(partnerMemberships.organisationId, membership.organisationId),
            ne(partnerMemberships.status, 'revoked'),
          )),
        db.select({
          membershipId: partnerMembershipBranches.membershipId,
          branchId: partnerMembershipBranches.branchId,
        }).from(partnerMembershipBranches).where(and(
          eq(partnerMembershipBranches.organisationId, membership.organisationId),
          isNull(partnerMembershipBranches.revokedAt),
        )),
        db.select({
          membershipId: partnerInvitations.membershipId,
          branchId: partnerInvitationBranches.branchId,
        }).from(partnerInvitationBranches)
          .innerJoin(partnerInvitations, and(
            eq(partnerInvitations.id, partnerInvitationBranches.invitationId),
            eq(partnerInvitations.organisationId, partnerInvitationBranches.organisationId),
          ))
          .where(and(
            eq(partnerInvitationBranches.organisationId, membership.organisationId),
            inArray(partnerInvitations.status, ['pending_delivery', 'sent']),
          )),
      ])
      const branchMap = new Map<string, Set<string>>()
      for (const row of [...grantRows, ...invitationScopeRows]) {
        const existing = branchMap.get(row.membershipId) ?? new Set<string>()
        existing.add(row.branchId)
        branchMap.set(row.membershipId, existing)
      }
      const visibleBranchIds = new Set(branches.map((branch) => branch.id))
      members = memberRows
        .filter((member) => {
          if (membership.role === 'organisation_admin') return true
          const memberBranchIds = [...(branchMap.get(member.id) ?? [])]
          return memberBranchIds.length > 0 && memberBranchIds.every((branchId) => visibleBranchIds.has(branchId))
        })
        .map((member) => ({
          id: member.id,
          userId: member.userId,
          version: member.version,
          displayName: member.displayName,
          email: member.email,
          role: member.role,
          status: member.status,
          branchIds: [...(branchMap.get(member.id) ?? [])].filter((branchId) => visibleBranchIds.has(branchId)),
        }))
    }

    let assistedIntakes: Array<{
      id: string
      reference: string
      version: number
      status: string
      branchId: string
      branchCode: string
      branchName: string
      agentUserId: string
      applicantType: string
      category: string
      assetName: string | null
      createdAt: Date
      expiresAt: Date
      customerVerifiedAt: Date | null
      submittedAt: Date | null
    }> = []

    if (capabilities.includes('assisted_intakes.view_all')) {
      assistedIntakes = await db.select({
        id: partnerAssistedSessions.id,
        reference: partnerAssistedSessions.reference,
        version: partnerAssistedSessions.version,
        status: partnerAssistedSessions.status,
        branchId: partnerAssistedSessions.branchId,
        branchCode: partnerBranches.branchCode,
        branchName: partnerBranches.displayName,
        agentUserId: partnerAssistedSessions.agentUserId,
        applicantType: applicationIntakes.applicantType,
        category: applicationIntakes.category,
        assetName: applicationIntakes.assetTypeNameSnapshot,
        createdAt: partnerAssistedSessions.createdAt,
        expiresAt: partnerAssistedSessions.expiresAt,
        customerVerifiedAt: partnerAssistedSessions.customerVerifiedAt,
        submittedAt: partnerAssistedSessions.submittedAt,
      }).from(partnerAssistedSessions)
        .innerJoin(applicationIntakes, eq(applicationIntakes.id, partnerAssistedSessions.intakeId))
        .innerJoin(partnerBranches, and(
          eq(partnerBranches.id, partnerAssistedSessions.branchId),
          eq(partnerBranches.organisationId, partnerAssistedSessions.organisationId),
        ))
        .where(eq(partnerAssistedSessions.organisationId, membership.organisationId))
        .orderBy(desc(partnerAssistedSessions.createdAt))
        .limit(100)
    } else if (capabilities.includes('assisted_intakes.view_branch') && branches.length > 0) {
      assistedIntakes = await db.select({
        id: partnerAssistedSessions.id,
        reference: partnerAssistedSessions.reference,
        version: partnerAssistedSessions.version,
        status: partnerAssistedSessions.status,
        branchId: partnerAssistedSessions.branchId,
        branchCode: partnerBranches.branchCode,
        branchName: partnerBranches.displayName,
        agentUserId: partnerAssistedSessions.agentUserId,
        applicantType: applicationIntakes.applicantType,
        category: applicationIntakes.category,
        assetName: applicationIntakes.assetTypeNameSnapshot,
        createdAt: partnerAssistedSessions.createdAt,
        expiresAt: partnerAssistedSessions.expiresAt,
        customerVerifiedAt: partnerAssistedSessions.customerVerifiedAt,
        submittedAt: partnerAssistedSessions.submittedAt,
      }).from(partnerAssistedSessions)
        .innerJoin(applicationIntakes, eq(applicationIntakes.id, partnerAssistedSessions.intakeId))
        .innerJoin(partnerBranches, and(
          eq(partnerBranches.id, partnerAssistedSessions.branchId),
          eq(partnerBranches.organisationId, partnerAssistedSessions.organisationId),
        ))
        .where(and(
          eq(partnerAssistedSessions.organisationId, membership.organisationId),
          inArray(partnerAssistedSessions.branchId, branches.map((branch) => branch.id)),
        ))
        .orderBy(desc(partnerAssistedSessions.createdAt))
        .limit(100)
    } else if (capabilities.includes('assisted_intakes.view_own')) {
      assistedIntakes = await db.select({
        id: partnerAssistedSessions.id,
        reference: partnerAssistedSessions.reference,
        version: partnerAssistedSessions.version,
        status: partnerAssistedSessions.status,
        branchId: partnerAssistedSessions.branchId,
        branchCode: partnerBranches.branchCode,
        branchName: partnerBranches.displayName,
        agentUserId: partnerAssistedSessions.agentUserId,
        applicantType: applicationIntakes.applicantType,
        category: applicationIntakes.category,
        assetName: applicationIntakes.assetTypeNameSnapshot,
        createdAt: partnerAssistedSessions.createdAt,
        expiresAt: partnerAssistedSessions.expiresAt,
        customerVerifiedAt: partnerAssistedSessions.customerVerifiedAt,
        submittedAt: partnerAssistedSessions.submittedAt,
      }).from(partnerAssistedSessions)
        .innerJoin(applicationIntakes, eq(applicationIntakes.id, partnerAssistedSessions.intakeId))
        .innerJoin(partnerBranches, and(
          eq(partnerBranches.id, partnerAssistedSessions.branchId),
          eq(partnerBranches.organisationId, partnerAssistedSessions.organisationId),
        ))
        .where(and(
          eq(partnerAssistedSessions.organisationId, membership.organisationId),
          eq(partnerAssistedSessions.agentUserId, session.user.id),
        ))
        .orderBy(desc(partnerAssistedSessions.createdAt))
        .limit(100)
    }

    const now = new Date()
    assistedIntakes = assistedIntakes.map((assisted) => ({
      ...assisted,
      status: assisted.status === 'awaiting_customer' && assisted.expiresAt <= now
        ? 'expired'
        : assisted.status,
    }))

    return {
      ...membership,
      branches,
      members,
      assistedIntakes,
      capabilities,
    }
  }))

  if (organisations.length === 0) {
    throw new Error('This Oxford account does not currently have an active membership in an approved partner organisation.')
  }

  const assetOptions = await db.select({
    id: assetTypes.id,
    name: assetTypes.name,
    category: assetCategories.financeCategory,
    categoryName: assetCategories.name,
    industryName: assetIndustries.name,
  }).from(assetTypes)
    .innerJoin(assetCategories, eq(assetCategories.id, assetTypes.categoryId))
    .innerJoin(assetIndustries, eq(assetIndustries.id, assetCategories.industryId))
    .where(and(
      eq(assetTypes.isActive, true),
      eq(assetCategories.isActive, true),
      eq(assetIndustries.isActive, true),
    ))
    .orderBy(assetIndustries.name, assetCategories.name, assetTypes.name)

  return { userId: session.user.id, organisations, assetOptions }
})

const previewPartnerInvitationInput = z.object({
  token: z.string().min(32).max(128),
})

/** Reveal only the minimum invitation details to the holder of a valid one-time token. */
export const getPartnerInvitationPreview = createServerFn({ method: 'GET' })
  .validator((input: unknown) => previewPartnerInvitationInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const now = new Date()
    const [invitation] = await db.select({
      userId: authChallenges.userId,
      invitationId: partnerInvitations.id,
      invitationRole: partnerInvitations.invitedRole,
      invitationStatus: partnerInvitations.status,
      invitationDeliveryStatus: partnerInvitations.deliveryStatus,
      invitationExpiresAt: partnerInvitations.expiresAt,
      membershipUserId: partnerMemberships.userId,
      membershipRole: partnerMemberships.role,
      membershipStatus: partnerMemberships.status,
      organisationName: partnerOrganisations.legalName,
      organisationStatus: partnerOrganisations.status,
      email: users.email,
      userStatus: users.status,
      accountType: users.accountType,
      emailVerifiedAt: users.emailVerifiedAt,
    }).from(authChallenges)
      .innerJoin(partnerInvitations, and(
        eq(partnerInvitations.authChallengeId, authChallenges.id),
        eq(partnerInvitations.invitedUserId, authChallenges.userId),
      ))
      .innerJoin(partnerMemberships, and(
        eq(partnerMemberships.id, partnerInvitations.membershipId),
        eq(partnerMemberships.organisationId, partnerInvitations.organisationId),
        eq(partnerMemberships.userId, partnerInvitations.invitedUserId),
      ))
      .innerJoin(partnerOrganisations, eq(partnerOrganisations.id, partnerInvitations.organisationId))
      .innerJoin(users, eq(users.id, authChallenges.userId))
      .where(and(
        eq(authChallenges.tokenHash, await hashOpaqueToken(data.token)),
        eq(authChallenges.purpose, 'account_invitation'),
        isNull(authChallenges.consumedAt),
        gt(authChallenges.expiresAt, now),
      )).limit(1)

    if (!invitation || !isPartnerInvitationAcceptableState(invitation.invitationStatus, invitation.invitationDeliveryStatus) ||
        invitation.invitationExpiresAt <= now ||
        invitation.organisationStatus !== 'approved' ||
        invitation.membershipStatus !== 'invited' ||
        invitation.membershipUserId !== invitation.userId ||
        invitation.membershipRole !== invitation.invitationRole) {
      throw new Error('This partner invitation is invalid, expired or no longer active.')
    }

    const requiresPassword = invitation.userStatus === 'invited' &&
      invitation.accountType === 'customer' && !invitation.emailVerifiedAt
    const canUseExistingAccount = invitation.userStatus === 'active' &&
      Boolean(invitation.emailVerifiedAt) &&
      (invitation.accountType === 'customer' || invitation.accountType === 'partner')
    if (!requiresPassword && !canUseExistingAccount) {
      throw new Error('This invitation is linked to an Oxford account that cannot currently accept partner access.')
    }

    return {
      organisationName: invitation.organisationName,
      invitedEmail: invitation.email,
      role: invitation.invitationRole,
      expiresAt: invitation.invitationExpiresAt.toISOString(),
      requiresPassword,
    }
  })

const acceptInvitationInput = z.object({
  token: z.string().min(32).max(128),
  password: z.string().min(12).max(1024).optional(),
})

export const acceptPartnerOrganisationInvitation = createServerFn({ method: 'POST' })
  .validator((input: unknown) => acceptInvitationInput.parse(input))
  .handler(async ({ data }) => {
    assertPartnerOrganisationFeatureEnabled()
    const request = getRequest()
    verifySameOrigin(request)
    const now = new Date()
    const tokenHash = await hashOpaqueToken(data.token)
    const session = await getAuthorizationSnapshot()

    const [challenge] = await db.select({
      challengeId: authChallenges.id,
      userId: authChallenges.userId,
      invitationId: partnerInvitations.id,
      invitationStatus: partnerInvitations.status,
      invitationDeliveryStatus: partnerInvitations.deliveryStatus,
      invitationRole: partnerInvitations.invitedRole,
      invitationExpiresAt: partnerInvitations.expiresAt,
      membershipId: partnerMemberships.id,
      membershipRole: partnerMemberships.role,
      membershipStatus: partnerMemberships.status,
      organisationId: partnerOrganisations.id,
      organisationStatus: partnerOrganisations.status,
      userStatus: users.status,
      userAccountType: users.accountType,
      emailVerifiedAt: users.emailVerifiedAt,
    }).from(authChallenges)
      .innerJoin(partnerInvitations, and(
        eq(partnerInvitations.authChallengeId, authChallenges.id),
        eq(partnerInvitations.invitedUserId, authChallenges.userId),
      ))
      .innerJoin(partnerMemberships, and(
        eq(partnerMemberships.id, partnerInvitations.membershipId),
        eq(partnerMemberships.organisationId, partnerInvitations.organisationId),
        eq(partnerMemberships.userId, partnerInvitations.invitedUserId),
      ))
      .innerJoin(partnerOrganisations, eq(partnerOrganisations.id, partnerInvitations.organisationId))
      .innerJoin(users, eq(users.id, authChallenges.userId))
      .where(and(
        eq(authChallenges.tokenHash, tokenHash),
        eq(authChallenges.purpose, 'account_invitation'),
        isNull(authChallenges.consumedAt),
        gt(authChallenges.expiresAt, now),
      )).limit(1)

    if (!challenge || !isPartnerInvitationAcceptableState(challenge.invitationStatus, challenge.invitationDeliveryStatus) || challenge.invitationExpiresAt <= now ||
        challenge.organisationStatus !== 'approved' || challenge.membershipStatus !== 'invited' ||
        challenge.invitationRole !== challenge.membershipRole) {
      throw new Error('This partner invitation is invalid, expired or no longer active.')
    }

    const isNewAccount = challenge.userStatus === 'invited' &&
      challenge.userAccountType === 'customer' && !challenge.emailVerifiedAt

    if (isNewAccount && !data.password) {
      throw new Error('Set a password to activate your new Oxford partner account.')
    }
    if (!isNewAccount && (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.id !== challenge.userId ||
        (challenge.userAccountType !== 'customer' && challenge.userAccountType !== 'partner') ||
        challenge.userStatus !== 'active' || !challenge.emailVerifiedAt)) {
      throw new Error('Sign in to the invited Oxford account before accepting this organisation invitation.')
    }

    const credentials = isNewAccount && data.password ? await hashPassword(data.password) : null

    await db.transaction(async (tx) => {
      const [currentOrganisation] = await tx.select({
        status: partnerOrganisations.status,
      }).from(partnerOrganisations)
        .where(eq(partnerOrganisations.id, challenge.organisationId))
        .limit(1)
        .for('update')
      const [currentInvitation] = await tx.select({
        organisationId: partnerInvitations.organisationId,
        membershipId: partnerInvitations.membershipId,
        invitedUserId: partnerInvitations.invitedUserId,
        invitedRole: partnerInvitations.invitedRole,
        authChallengeId: partnerInvitations.authChallengeId,
        status: partnerInvitations.status,
        deliveryStatus: partnerInvitations.deliveryStatus,
        sentAt: partnerInvitations.sentAt,
        expiresAt: partnerInvitations.expiresAt,
      }).from(partnerInvitations)
        .where(eq(partnerInvitations.id, challenge.invitationId))
        .limit(1)
        .for('update')
      const [currentMembership] = await tx.select({
        organisationId: partnerMemberships.organisationId,
        userId: partnerMemberships.userId,
        role: partnerMemberships.role,
        status: partnerMemberships.status,
      }).from(partnerMemberships)
        .where(eq(partnerMemberships.id, challenge.membershipId))
        .limit(1)
        .for('update')
      const [currentUser] = await tx.select({
        accountType: users.accountType,
        status: users.status,
        emailVerifiedAt: users.emailVerifiedAt,
      }).from(users).where(eq(users.id, challenge.userId)).limit(1)
      const invitationBranches = await tx.select({
        branchId: partnerInvitationBranches.branchId,
        assignedBy: partnerInvitationBranches.createdBy,
        branchStatus: partnerBranches.status,
      }).from(partnerInvitationBranches)
        .innerJoin(partnerBranches, and(
          eq(partnerBranches.id, partnerInvitationBranches.branchId),
          eq(partnerBranches.organisationId, partnerInvitationBranches.organisationId),
        ))
        .where(and(
          eq(partnerInvitationBranches.organisationId, challenge.organisationId),
          eq(partnerInvitationBranches.invitationId, challenge.invitationId),
        ))
        .for('update')

      if (!currentOrganisation || currentOrganisation.status !== 'approved' ||
          !currentInvitation || !isPartnerInvitationAcceptableState(currentInvitation.status, currentInvitation.deliveryStatus) ||
          currentInvitation.organisationId !== challenge.organisationId ||
          currentInvitation.membershipId !== challenge.membershipId ||
          currentInvitation.invitedUserId !== challenge.userId ||
          currentInvitation.invitedRole !== challenge.invitationRole ||
          currentInvitation.authChallengeId !== challenge.challengeId ||
          currentInvitation.expiresAt <= now ||
          !currentMembership || currentMembership.status !== 'invited' ||
          currentMembership.organisationId !== challenge.organisationId ||
          currentMembership.userId !== challenge.userId ||
          currentMembership.role !== currentInvitation.invitedRole ||
          (currentInvitation.invitedRole !== 'organisation_admin' && invitationBranches.length === 0) ||
          invitationBranches.some((branch) => branch.branchStatus !== 'active') ||
          !currentUser ||
          (isNewAccount
            ? currentUser.status !== 'invited' || currentUser.accountType !== 'customer' || currentUser.emailVerifiedAt !== null
            : currentUser.status !== 'active' || !currentUser.emailVerifiedAt ||
              (currentUser.accountType !== 'customer' && currentUser.accountType !== 'partner'))) {
        throw new Error('This partner invitation or its account and organisation state changed. Refresh and verify the invitation again.')
      }

      const [consumed] = await tx.update(authChallenges).set({ consumedAt: now }).where(and(
        eq(authChallenges.id, challenge.challengeId),
        eq(authChallenges.tokenHash, tokenHash),
        isNull(authChallenges.consumedAt),
        gt(authChallenges.expiresAt, now),
      )).returning({ id: authChallenges.id })
      if (!consumed) throw new Error('This partner invitation has already been used.')

      const [membership] = await tx.update(partnerMemberships).set({
        status: 'active',
        activatedBy: challenge.userId,
        activatedAt: now,
        version: 2,
        updatedAt: now,
      }).where(and(
        eq(partnerMemberships.id, challenge.membershipId),
        eq(partnerMemberships.status, 'invited'),
      )).returning({ id: partnerMemberships.id })
      if (!membership) throw new Error('This partner membership is no longer pending.')

      if (invitationBranches.length) {
        await tx.insert(partnerMembershipBranches).values(invitationBranches.map((branch) => ({
          organisationId: challenge.organisationId,
          membershipId: challenge.membershipId,
          branchId: branch.branchId,
          assignedBy: branch.assignedBy,
          assignedAt: now,
          createdAt: now,
          updatedAt: now,
        })))
      }

      if (credentials) {
        await tx.insert(authCredentials).values({
          userId: challenge.userId,
          passwordHash: credentials.hash,
          passwordSalt: credentials.salt,
          passwordAlgorithm: credentials.algorithm,
          passwordIterations: credentials.iterations,
          passwordChangedAt: now,
        })
        await tx.update(users).set({
          status: 'active',
          emailVerifiedAt: now,
          updatedAt: now,
        }).where(and(eq(users.id, challenge.userId), eq(users.status, 'invited')))
      }

      const [accepted] = await tx.update(partnerInvitations).set({
        status: 'accepted',
        deliveryStatus: 'sent',
        sentAt: currentInvitation.sentAt ?? now,
        acceptedAt: now,
        updatedAt: now,
      }).where(and(
        eq(partnerInvitations.id, challenge.invitationId),
        inArray(partnerInvitations.status, ['sent', 'pending_delivery']),
      )).returning({ id: partnerInvitations.id })
      if (!accepted) throw new Error('This invitation changed while you were accepting it.')

      await tx.insert(auditEvents).values({
        actorUserId: challenge.userId,
        event: 'partner.organisation_invitation_accepted',
        resource: 'partner_organisation',
        resourceId: challenge.organisationId,
        details: {
          membershipId: challenge.membershipId,
          invitationId: challenge.invitationId,
          role: challenge.membershipRole,
          branchIds: invitationBranches.map((branch) => branch.branchId),
        },
      })
    })

    return { accepted: true as const, organisationId: challenge.organisationId }
  })
