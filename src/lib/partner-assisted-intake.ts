export const partnerAssistedSessionStatuses = [
  'awaiting_customer',
  'customer_verified',
  'submitted',
  'expired',
  'cancelled',
] as const

export type PartnerAssistedSessionStatus = (typeof partnerAssistedSessionStatuses)[number]
export type PartnerAssistedSessionActor = 'partner' | 'customer' | 'office' | 'system'
export type PartnerAssistedSessionAction = 'customer_verify' | 'customer_submit' | 'cancel' | 'expire'

export function isCurrentPartnerAssistedInvitation(input: {
  expectedVersion: number
  currentVersion: number | null
  currentStatus: PartnerAssistedSessionStatus | null
}): boolean {
  return Number.isInteger(input.expectedVersion) && input.expectedVersion > 0 &&
    input.currentVersion === input.expectedVersion && input.currentStatus === 'awaiting_customer'
}

export interface PartnerAssistedSessionTransitionInput {
  status: PartnerAssistedSessionStatus
  action: PartnerAssistedSessionAction
  actorType: PartnerAssistedSessionActor
  actorUserId: string | null
  agentUserId: string
  customerUserId: string | null
  customerEmailMatches?: boolean
  actorCanManageBranch?: boolean
  reason?: string
  expiresAt: Date
  now: Date
}

export type PartnerAssistedSessionTransitionDenial =
  | 'session_terminal'
  | 'session_not_expirable'
  | 'session_expired'
  | 'customer_verification_required'
  | 'customer_identity_mismatch'
  | 'invited_email_mismatch'
  | 'actor_not_authorised'
  | 'cancellation_reason_required'
  | 'not_expired_yet'

export type PartnerAssistedSessionTransition =
  | { allowed: true; nextStatus: PartnerAssistedSessionStatus }
  | { allowed: false; reason: PartnerAssistedSessionTransitionDenial }

/**
 * The partner agent can prepare and attribute an intake, but only the customer
 * can verify the invited identity and submit the application with their own
 * declarations and consents.
 */
export function resolvePartnerAssistedSessionTransition(
  input: PartnerAssistedSessionTransitionInput,
): PartnerAssistedSessionTransition {
  if (input.status === 'submitted' || input.status === 'expired' || input.status === 'cancelled') {
    return { allowed: false, reason: 'session_terminal' }
  }

  if (input.status === 'awaiting_customer' && input.now >= input.expiresAt &&
      input.action !== 'expire') {
    return { allowed: false, reason: 'session_expired' }
  }

  if (input.action === 'customer_verify') {
    if (input.status !== 'awaiting_customer') {
      return { allowed: false, reason: 'customer_verification_required' }
    }
    if (input.actorType !== 'customer' || !input.actorUserId) {
      return { allowed: false, reason: 'actor_not_authorised' }
    }
    if (input.customerEmailMatches !== true) {
      return { allowed: false, reason: 'invited_email_mismatch' }
    }
    return { allowed: true, nextStatus: 'customer_verified' }
  }

  if (input.action === 'customer_submit') {
    if (input.status !== 'customer_verified') {
      return { allowed: false, reason: 'customer_verification_required' }
    }
    if (input.actorType !== 'customer' || !input.actorUserId ||
        input.actorUserId !== input.customerUserId) {
      return { allowed: false, reason: 'customer_identity_mismatch' }
    }
    return { allowed: true, nextStatus: 'submitted' }
  }

  if (input.action === 'cancel') {
    const partnerMayCancel = input.status === 'awaiting_customer' &&
      input.actorType === 'partner' &&
      (input.actorUserId === input.agentUserId || input.actorCanManageBranch === true)
    const officeMayCancel = input.actorType === 'office'
    if (!partnerMayCancel && !officeMayCancel) {
      return { allowed: false, reason: 'actor_not_authorised' }
    }
    if ((input.status !== 'awaiting_customer' && input.status !== 'customer_verified') ||
        (input.reason ?? '').trim().length < 10) {
      return { allowed: false, reason: 'cancellation_reason_required' }
    }
    return { allowed: true, nextStatus: 'cancelled' }
  }

  if (input.action === 'expire') {
    if (input.actorType !== 'system') {
      return { allowed: false, reason: 'actor_not_authorised' }
    }
    if (input.status !== 'awaiting_customer') {
      return { allowed: false, reason: 'session_not_expirable' }
    }
    if (input.now < input.expiresAt) {
      return { allowed: false, reason: 'not_expired_yet' }
    }
    return { allowed: true, nextStatus: 'expired' }
  }

  return { allowed: false, reason: 'actor_not_authorised' }
}
