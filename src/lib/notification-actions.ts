import { getServerEnv } from './server-runtime-env'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { and, desc, eq, inArray, isNull, lt } from 'drizzle-orm'
import { db } from '../../db'
import { applicationIntakes, auditEvents, customerPreferences, customers, notifications, partnerAssistedSessionEvents, partnerAssistedSessions, users } from '../../db/schema'
import { getAuthorizationSnapshot } from './auth'
import { decryptApplicantData } from './pii-crypto.server'
import { isNotificationRetryEligible } from './notification-retry-policy'
import { isCurrentPartnerAssistedInvitation } from './partner-assisted-intake'
import { isNotificationDeliveryEnabled } from './notification-delivery-security'
import { z } from 'zod'

type AuthenticatedOfficeSession = Extract<Awaited<ReturnType<typeof getAuthorizationSnapshot>>, { authenticated: true; provisioned: true }>

function requireOfficeNotificationPermission(session: Awaited<ReturnType<typeof getAuthorizationSnapshot>>, permission: 'notifications.view' | 'notifications.manage'): AuthenticatedOfficeSession {
  if (!session.authenticated || !session.provisioned || session.blocked ||
      session.user.accountType !== 'office' ||
      (!session.isSuperAdmin && !session.permissions.includes(permission))) {
    throw new Error(`You do not have permission to ${permission === 'notifications.view' ? 'view' : 'manage'} notifications.`)
  }
  return session
}

function deliveryEnabled() {
  return isNotificationDeliveryEnabled({
    requestUrl: getRequest().url,
    context: getServerEnv('CONTEXT'),
    emailDeliveryEnabled: getServerEnv('OXFORD_EMAIL_DELIVERY_ENABLED'),
    notificationDeliveryEnabled: getServerEnv('OXFORD_NOTIFICATION_DELIVERY_ENABLED'),
  })
}

function configured() {
  return Boolean(getServerEnv('BREVO_API_KEY') && getServerEnv('OXFORD_NOTIFICATION_FROM_EMAIL') && getServerEnv('OXFORD_NOTIFICATION_ADMIN_EMAIL'))
}

export const getNotificationQueue = createServerFn({ method: 'GET' }).handler(async () => {
  const session = await getAuthorizationSnapshot()
  requireOfficeNotificationPermission(session, 'notifications.view')
  const rows = await db.select({
    id: notifications.id,
    channel: notifications.channel,
    template: notifications.template,
    status: notifications.status,
    attempts: notifications.attempts,
    lastError: notifications.lastError,
    createdAt: notifications.createdAt,
    sentAt: notifications.sentAt,
  }).from(notifications).orderBy(desc(notifications.createdAt)).limit(100)
  return { notifications: rows, providerConfigured: configured(), deliveryEnabled: deliveryEnabled() }
})

function escapeHtml(value: string) {
  const entities: Record<string, string> = {
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }
  return value.replace(/[&<>"']/g, (character) => entities[character] ?? character)
}

function validEmail(value: string | null | undefined) {
  const email = value?.trim() ?? ''
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

function notificationApplicantPii(payload: Record<string, unknown>) {
  const envelope = typeof payload.applicantPiiEnvelope === 'string' ? payload.applicantPiiEnvelope : ''
  const privateData = envelope
    ? decryptApplicantData(envelope)
    : {
        // Compatibility for notifications queued before encrypted payloads were introduced.
        recipient: payload.recipient,
        applicantName: payload.applicantName,
      }
  return {
    recipient: typeof privateData.recipient === 'string' ? privateData.recipient : '',
    applicantName: typeof privateData.applicantName === 'string' ? privateData.applicantName : '',
  }
}

async function resolveRecipient(item: typeof notifications.$inferSelect) {
  const payload = item.payload ?? {}
  if (item.template === 'new_support_request' || item.template === 'new_partner_registration') {
    return validEmail(getServerEnv('OXFORD_NOTIFICATION_ADMIN_EMAIL'))
  }
  if (item.userId) {
    const [account] = await db.select({ email: users.email }).from(users).where(eq(users.id, item.userId)).limit(1)
    const accountEmail = validEmail(account?.email)
    if (!accountEmail) return null
    if (item.template === 'application_status_updated') {
      const [customer] = await db.select({ id: customers.id }).from(customers).where(eq(customers.userId, item.userId)).limit(1)
      if (customer) {
        const [preferences] = await db.select({ value: customerPreferences.preferences })
          .from(customerPreferences).where(eq(customerPreferences.customerId, customer.id)).limit(1)
        if (preferences?.value?.statusEmails === false) return null
      }
    }
    return accountEmail
  }
  return validEmail(notificationApplicantPii(payload).recipient)
}

function emailContent(template: string, payload: Record<string, unknown>) {
  const reference = typeof payload.reference === 'string' ? payload.reference.replace(/[^A-Za-z0-9-]/g, '').slice(0, 40) || 'your application' : 'your application'
  const status = typeof payload.status === 'string' ? payload.status.replace(/[\r\n]/g, ' ').slice(0, 80) : ''
  const assetDescription = typeof payload.assetDescription === 'string'
    ? payload.assetDescription.replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
    : ''
  const partnerBusinessName = typeof payload.partnerBusinessName === 'string'
    ? payload.partnerBusinessName.replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
    : ''
  const applicantName = notificationApplicantPii(payload).applicantName
    .replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (template === 'application_received') {
    const applicationFor = assetDescription || 'your selected equipment or vehicle'
    const message = partnerBusinessName
      ? `${partnerBusinessName} has submitted your ${applicationFor} finance application to Oxford Business Group for review. Your application reference is ${reference}.`
      : `Oxford Business Group has received your ${applicationFor} finance application for review. Your application reference is ${reference}.`
    return {
      subject: `Oxford Finance Hub application received | ${reference}`,
      heading: applicantName ? `Thank you, ${applicantName}. Your application has been received` : 'Your application has been received',
      message,
    }
  }
  if (template === 'office_applicant_invitation' || template === 'partner_assisted_application_invitation') {
    const partnerAssisted = template === 'partner_assisted_application_invitation'
    const envelope = typeof payload.invitationEnvelope === 'string' ? payload.invitationEnvelope : ''
    const rawUrl = (() => {
      try {
        const secret = decryptApplicantData(envelope)
        return typeof secret.invitationUrl === 'string' ? secret.invitationUrl : ''
      } catch {
        throw new Error('The applicant invitation details could not be securely decrypted.')
      }
    })()
    let actionUrl = ''
    try {
      const expectedOrigin = new URL(getRequest().url).origin
      const parsed = new URL(rawUrl)
      if (parsed.origin === expectedOrigin && parsed.pathname === '/invitation') actionUrl = parsed.toString()
    } catch { actionUrl = '' }
    const expiresAt = typeof payload.expiresAt === 'string' ? new Date(payload.expiresAt) : null
    if (!actionUrl || !expiresAt || !Number.isFinite(expiresAt.getTime())) throw new Error('The applicant invitation details are invalid or expired.')
    const applicantName = notificationApplicantPii(payload).applicantName.replace(/[\r\n\t]/g, ' ').slice(0, 120)
    const asset = assetDescription || 'your selected finance asset'
    const partnerBranchName = typeof payload.partnerBranchName === 'string'
      ? payload.partnerBranchName.replace(/[\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      : ''
    const partnerLine = partnerAssisted
      ? ' An approved partner representative from ' + (partnerBusinessName || 'your partner organisation') +
        (partnerBranchName ? ' (' + partnerBranchName + ')' : '') + ' is assisting with the starter information.'
      : partnerBusinessName ? ' Your referring merchant partner is ' + partnerBusinessName + '.' : ''
    const initiatorLine = partnerAssisted
      ? 'An approved partner representative has prepared an application starter for '
      : 'An Office representative has prepared an application intake for '
    const expiry = expiresAt.toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', dateStyle: 'medium', timeStyle: 'short' })
    return {
      subject: 'Oxford Finance Hub | Complete your application | ' + reference,
      heading: applicantName ? 'Hello ' + applicantName + ', your application starter is ready' : 'Your application starter is ready',
      message: initiatorLine + asset + ' (reference ' + reference + ').' + partnerLine +
        ' Open the secure invitation link, sign in or create your own Oxford account, and verify the invited email address. You must review the information, complete the application and personally accept all required declarations and consents. The partner representative cannot accept declarations or consents on your behalf. This link expires on ' + expiry + '. Do not forward it to anyone.',
      actionUrl,
    }
  }
  if (template === 'application_status_updated') {
    return {
      subject: `Oxford Finance Hub update | ${reference}`,
      heading: 'There is an update to your application',
      message: `The status of application ${reference} is now: ${status}. Sign in to your Oxford Finance Hub dashboard to view the latest information.`,
    }
  }
  if (template === 'new_support_request') {
    return {
      subject: 'Oxford Finance Hub | New support request',
      heading: 'A new support request has been received',
      message: 'A new enquiry or support request has been saved to the office inbox. Sign in to the Oxford Finance Hub office workspace to review it.',
    }
  }
  if (template === 'new_partner_registration') {
    return {
      subject: 'Oxford Finance Hub | New partner registration',
      heading: 'A partner registration needs review',
      message: 'A new partner registration has been saved. Sign in to the Oxford Finance Hub office workspace to review and process it.',
    }
  }
  if (template === 'partner_referral_registered') {
    const applicationFor = assetDescription || 'the selected financed asset'
    return {
      subject: `Oxford Finance Hub | Referral registered | ${reference}`,
      heading: 'Your merchant referral has been registered',
      message: `Oxford Business Group has recorded your business as the referring merchant partner for ${applicationFor} (application reference ${reference}). This confirms referral registration only; it does not provide access to applicant documents or private information.`,
    }
  }
  throw new Error('This notification template is not supported.')
}

const notificationReconciliationInput = z.object({
  notificationId: z.string().uuid(),
  outcome: z.enum(['confirmed_delivered', 'confirmed_not_accepted']),
  providerReference: z.string().trim().min(3).max(160),
  reason: z.string().trim().min(15).max(1000),
})

/**
 * Resolve an ambiguous provider outcome only after an operator has checked Brevo.
 * The evidence/reference and reason are retained in the immutable audit log.
 * The row is conditionally updated so two operators cannot reconcile it twice.
 */
export const reconcileNotificationDelivery = createServerFn({ method: 'POST' })
  .validator((input: unknown) => notificationReconciliationInput.parse(input))
  .handler(async ({ data }) => {
    const session = requireOfficeNotificationPermission(await getAuthorizationSnapshot(), 'notifications.manage')
    return db.transaction(async (tx) => {
      const [updated] = await tx.update(notifications).set({
        status: data.outcome === 'confirmed_delivered' ? 'sent' : 'queued',
        sentAt: data.outcome === 'confirmed_delivered' ? new Date() : null,
        lastError: data.outcome === 'confirmed_delivered'
          ? null
          : 'Operator confirmed non-acceptance with the provider. Requeued after reconciliation.',
        updatedAt: new Date(),
      }).where(and(
        eq(notifications.id, data.notificationId),
        eq(notifications.channel, 'email'),
        eq(notifications.status, 'delivery_unknown'),
        ...(data.outcome === 'confirmed_not_accepted'
          ? [lt(notifications.attempts, 5)]
          : []),
      )).returning({ id: notifications.id, attempts: notifications.attempts, template: notifications.template, payload: notifications.payload })

      if (!updated) {
        throw new Error('This notification is no longer awaiting reconciliation, or it has reached the automatic attempt limit. Refresh the queue and review its current state.')
      }

      if (data.outcome === 'confirmed_delivered' && updated.template === 'partner_assisted_application_invitation') {
        const reference = typeof updated.payload?.reference === 'string' ? updated.payload.reference : ''
        if (!reference) throw new Error('The assisted invitation reference is missing; delivery cannot be reconciled safely.')
        const [intake] = await tx.update(applicationIntakes).set({ status: 'invitation_sent', invitationSentAt: new Date(), updatedAt: new Date() })
          .where(and(eq(applicationIntakes.reference, reference), eq(applicationIntakes.status, 'pending_invitation'), isNull(applicationIntakes.claimedAt), isNull(applicationIntakes.revokedAt)))
          .returning({ id: applicationIntakes.id })
        if (!intake) {
          const [alreadySent] = await tx.select({ id: applicationIntakes.id }).from(applicationIntakes)
            .where(and(eq(applicationIntakes.reference, reference), eq(applicationIntakes.status, 'invitation_sent'))).limit(1)
          if (!alreadySent) throw new Error('The assisted intake could not be synchronized after delivery reconciliation.')
        }
        if (intake) {
          const [assistedSession] = await tx.select({ id: partnerAssistedSessions.id, organisationId: partnerAssistedSessions.organisationId })
            .from(partnerAssistedSessions).where(eq(partnerAssistedSessions.intakeId, intake.id)).limit(1)
          if (!assistedSession) throw new Error('The assisted session could not be located for delivery reconciliation.')
          await tx.insert(partnerAssistedSessionEvents).values({
            organisationId: assistedSession.organisationId,
            sessionId: assistedSession.id,
            eventType: 'invitation_sent',
            actorType: 'system',
            actorUserId: null,
            details: { reference, notificationId: updated.id, reconciled: true },
          })
        }
      }

      await tx.insert(auditEvents).values({
        actorUserId: session.user.id,
        event: data.outcome === 'confirmed_delivered'
          ? 'notification.delivery_confirmed'
          : 'notification.delivery_requeued_after_reconciliation',
        resource: 'notification',
        resourceId: updated.id,
        details: {
          outcome: data.outcome,
          providerReference: data.providerReference,
          reason: data.reason,
          template: updated.template,
          attempts: updated.attempts,
        },
      })
      return { success: true, status: data.outcome === 'confirmed_delivered' ? 'sent' : 'queued' }
    })
  })

export const processNotificationQueue = createServerFn({ method: 'POST' }).handler(async () => {
  const session = requireOfficeNotificationPermission(await getAuthorizationSnapshot(), 'notifications.manage')
  if (!configured()) throw new Error('Brevo transactional email is not configured. Add the API key, verified sender and office notification address in the Cloudflare environment.')
  if (!deliveryEnabled()) {
    throw new Error('Email delivery is disabled. Enable it only after the sender and preview test have been verified.')
  }

  const apiKey = getServerEnv('BREVO_API_KEY')
  const senderEmail = getServerEnv('OXFORD_NOTIFICATION_FROM_EMAIL')
  const senderName = getServerEnv('OXFORD_NOTIFICATION_FROM_NAME') || 'Oxford Finance Hub'
  if (!apiKey || !senderEmail) throw new Error('Brevo sender configuration is incomplete.')

  // A timed-out provider request may already have been accepted. Never turn an
  // abandoned send into an automatic retry; it requires provider-side reconciliation.
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000)
  await db.update(notifications).set({
    status: 'delivery_unknown',
    lastError: 'Provider acceptance could not be confirmed after an interrupted attempt. Reconcile with Brevo before any manual retry.',
    updatedAt: new Date(),
  }).where(and(
    eq(notifications.channel, 'email'),
    eq(notifications.status, 'processing'),
    lt(notifications.updatedAt, staleBefore),
  ))

  const candidates = await db.select().from(notifications)
    .where(and(eq(notifications.channel, 'email'), inArray(notifications.status, ['queued', 'failed'])))
    .orderBy(notifications.createdAt)
    .limit(100)
  const now = Date.now()
  const pending = candidates.filter((item) => item.status === 'queued' ||
    isNotificationRetryEligible(item.attempts, item.updatedAt, now)).slice(0, 20)
  let sent = 0
  let failed = 0

  for (const item of pending) {
    if (item.attempts >= 5) continue
    const [claimed] = await db.update(notifications).set({
      status: 'processing',
      attempts: item.attempts + 1,
      updatedAt: new Date(),
    }).where(and(
      eq(notifications.id, item.id),
      eq(notifications.status, item.status),
    )).returning({ id: notifications.id })
    if (!claimed) continue

    try {
      if (item.template === 'partner_assisted_application_invitation') {
        const reference = typeof item.payload?.reference === 'string' ? item.payload.reference : ''
        const sessionVersion = typeof item.payload?.sessionVersion === 'number' ? item.payload.sessionVersion : Number.NaN
        const [currentSession] = reference && Number.isInteger(sessionVersion) && sessionVersion > 0
          ? await db.select({ id: partnerAssistedSessions.id, version: partnerAssistedSessions.version, status: partnerAssistedSessions.status }).from(partnerAssistedSessions).where(and(
              eq(partnerAssistedSessions.reference, reference),
              eq(partnerAssistedSessions.version, sessionVersion),
              eq(partnerAssistedSessions.status, 'awaiting_customer'),
            )).limit(1)
          : []
        if (!currentSession || !isCurrentPartnerAssistedInvitation({
          expectedVersion: sessionVersion,
          currentVersion: currentSession.version,
          currentStatus: currentSession.status as 'awaiting_customer' | 'customer_verified' | 'submitted' | 'expired' | 'cancelled',
        })) {
          await db.update(notifications).set({
            status: 'skipped',
            lastError: 'This invitation generation has been superseded or is no longer active.',
            updatedAt: new Date(),
          }).where(and(eq(notifications.id, item.id), eq(notifications.status, 'processing')))
          continue
        }
      }
      const recipient = await resolveRecipient(item)
      if (getServerEnv('CONTEXT') === 'cloudflare-preview') {
        const allowedRecipient = validEmail(getServerEnv('OXFORD_NOTIFICATION_ADMIN_EMAIL'))
        if (!allowedRecipient || recipient?.toLowerCase() !== allowedRecipient.toLowerCase()) {
          await db.update(notifications).set({ status: 'skipped', lastError: 'Preview delivery is restricted to the configured Oxford test recipient.', updatedAt: new Date() }).where(eq(notifications.id, item.id))
          continue
        }
      }
      if (!recipient) {
        await db.update(notifications).set({
          status: 'skipped',
          lastError: 'No eligible recipient was available for this notification.',
          updatedAt: new Date(),
        }).where(eq(notifications.id, item.id))
        continue
      }
      const content = emailContent(item.template, item.payload ?? {})
      const actionUrl = 'actionUrl' in content && typeof content.actionUrl === 'string' ? content.actionUrl : ''
      const actionLink = actionUrl ? `<p style="margin:28px 0"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#c7a45a;color:#111;padding:13px 20px;text-decoration:none;font-weight:bold">Continue your application securely</a></p>` : ''
      const htmlContent = `<div style="background:#0b0b0b;color:#f5f1e8;padding:36px;font-family:Arial,sans-serif"><div style="max-width:600px;margin:auto;border:1px solid #9e8248;padding:32px"><p style="color:#c7a45a;letter-spacing:3px;font-size:12px">OXFORD FINANCE HUB</p><h1 style="font-family:Georgia,serif;font-weight:400">${escapeHtml(content.heading)}</h1><p style="line-height:1.7;color:#d8d2c5">${escapeHtml(content.message)}</p>${actionLink}<p style="margin-top:32px;color:#c7a45a">Oxford Business Group</p><p style="font-size:12px;color:#aaa">Finance intermediary, not a bank or lender. All finance is subject to provider assessment.</p></div></div>`
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: recipient }],
          subject: content.subject,
          htmlContent,
          textContent: content.heading + '\n\n' + content.message +
            (actionUrl ? '\n\nContinue securely: ' + actionUrl : '') + '\n\nOxford Business Group',
          // Stable UUID per notification; Brevo documents a 30-minute idempotency window.
          headers: { idempotencyKey: item.id },
        }),
      })
      if (!response.ok) {
        const retryableRejection = response.status >= 400 && response.status < 500
        await db.update(notifications).set({
          status: retryableRejection ? 'failed' : 'delivery_unknown',
          lastError: retryableRejection
            ? 'Brevo rejected the request with HTTP ' + response.status + '.'
            : 'Brevo returned HTTP ' + response.status + '; provider acceptance is uncertain and requires reconciliation.',
          updatedAt: new Date(),
        }).where(eq(notifications.id, item.id))
        failed++
        continue
      }

      // Once Brevo accepts the request, later database/audit failures must not
      // turn this notification back into a retryable failure.
      try {
        await db.transaction(async (tx) => {
          const [markedSent] = await tx.update(notifications).set({ status: 'sent', lastError: null, sentAt: new Date(), updatedAt: new Date() })
            .where(and(eq(notifications.id, item.id), eq(notifications.status, 'processing')))
            .returning({ id: notifications.id })
          if (!markedSent) throw new Error('The notification processing claim was lost after provider acceptance.')
          if (item.template === 'partner_assisted_application_invitation') {
            const reference = typeof item.payload?.reference === 'string' ? item.payload.reference : ''
            if (!reference) throw new Error('The assisted invitation reference is missing after provider acceptance.')
            const [intake] = await tx.update(applicationIntakes).set({ status: 'invitation_sent', invitationSentAt: new Date(), updatedAt: new Date() })
              .where(and(eq(applicationIntakes.reference, reference), eq(applicationIntakes.status, 'pending_invitation'), isNull(applicationIntakes.claimedAt), isNull(applicationIntakes.revokedAt)))
              .returning({ id: applicationIntakes.id })
            if (!intake) throw new Error('The assisted intake could not be synchronized after provider acceptance.')
            const [assistedSession] = await tx.select({ id: partnerAssistedSessions.id, organisationId: partnerAssistedSessions.organisationId })
              .from(partnerAssistedSessions).where(eq(partnerAssistedSessions.intakeId, intake.id)).limit(1)
            if (!assistedSession) throw new Error('The assisted session could not be located after provider acceptance.')
            await tx.insert(partnerAssistedSessionEvents).values({
              organisationId: assistedSession.organisationId,
              sessionId: assistedSession.id,
              eventType: 'invitation_sent',
              actorType: 'system',
              actorUserId: null,
              details: { reference, notificationId: item.id },
            })
          }
        })
      } catch {
        await db.update(notifications).set({
          status: 'delivery_unknown',
          lastError: 'Brevo may have accepted the request, but the notification and assisted-intake delivery state could not be committed together. Reconcile with Brevo before retrying.',
          updatedAt: new Date(),
        }).where(and(eq(notifications.id, item.id), inArray(notifications.status, ['processing', 'sent']))).catch(() => undefined)
        failed++
        continue
      }

      // Audit failure is not a delivery failure and must not trigger a resend.
      try {
        await db.insert(auditEvents).values({
          actorUserId: session.user.id,
          event: 'notification.email_sent',
          resource: 'notification',
          resourceId: item.id,
          details: { template: item.template, recipientDomain: recipient.split('@')[1] ?? '' },
        })
      } catch {
        // The notification remains sent; audit repair is handled separately.
      }
      sent++
    } catch (error) {
      // A fetch/network exception can occur after provider acceptance.
      await db.update(notifications).set({
        status: 'delivery_unknown',
        lastError: error instanceof Error
          ? 'Delivery outcome unknown: ' + error.message.slice(0, 130)
          : 'Delivery outcome unknown after an interrupted provider request.',
        updatedAt: new Date(),
      }).where(eq(notifications.id, item.id))
      failed++
    }
  }

  return { processed: sent + failed, sent, failed }
})
