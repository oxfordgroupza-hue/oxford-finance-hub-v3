import { describe, expect, it } from 'vitest'
import {
  isCurrentPartnerAssistedInvitation,
  resolvePartnerAssistedSessionTransition,
  type PartnerAssistedSessionTransitionInput,
} from './partner-assisted-intake'

const now = new Date('2026-12-31T10:00:00.000Z')
const expiresAt = new Date('2027-01-03T10:00:00.000Z')

const base = (
  overrides: Partial<PartnerAssistedSessionTransitionInput> = {},
): PartnerAssistedSessionTransitionInput => ({
  status: 'awaiting_customer',
  action: 'customer_verify',
  actorType: 'customer',
  actorUserId: 'customer-user',
  agentUserId: 'partner-agent',
  customerUserId: null,
  customerEmailMatches: true,
  expiresAt,
  now,
  ...overrides,
})

describe('partner-assisted invitation generation', () => {
  it('accepts only the current active invitation generation', () => {
    expect(isCurrentPartnerAssistedInvitation({ expectedVersion: 2, currentVersion: 2, currentStatus: 'awaiting_customer' })).toBe(true)
    expect(isCurrentPartnerAssistedInvitation({ expectedVersion: 1, currentVersion: 2, currentStatus: 'awaiting_customer' })).toBe(false)
    expect(isCurrentPartnerAssistedInvitation({ expectedVersion: 2, currentVersion: 2, currentStatus: 'expired' })).toBe(false)
    expect(isCurrentPartnerAssistedInvitation({ expectedVersion: 0, currentVersion: 0, currentStatus: 'awaiting_customer' })).toBe(false)
    expect(isCurrentPartnerAssistedInvitation({ expectedVersion: 2, currentVersion: null, currentStatus: null })).toBe(false)
  })
})

describe('partner-assisted session lifecycle', () => {
  it('allows only the invited customer identity to verify the session', () => {
    expect(resolvePartnerAssistedSessionTransition(base())).toEqual({
      allowed: true,
      nextStatus: 'customer_verified',
    })
    expect(resolvePartnerAssistedSessionTransition(base({
      actorType: 'partner',
      actorUserId: 'partner-agent',
    }))).toMatchObject({ allowed: false, reason: 'actor_not_authorised' })
    expect(resolvePartnerAssistedSessionTransition(base({
      customerEmailMatches: false,
    }))).toMatchObject({ allowed: false, reason: 'invited_email_mismatch' })
  })

  it('requires customer verification before submission', () => {
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'customer_submit',
      status: 'awaiting_customer',
    }))).toMatchObject({ allowed: false, reason: 'customer_verification_required' })
  })

  it('allows only the verified customer to submit their own application', () => {
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'customer_submit',
      status: 'customer_verified',
      customerUserId: 'customer-user',
    }))).toEqual({ allowed: true, nextStatus: 'submitted' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'customer_submit',
      status: 'customer_verified',
      actorType: 'partner',
      actorUserId: 'partner-agent',
      customerUserId: 'customer-user',
    }))).toMatchObject({ allowed: false, reason: 'customer_identity_mismatch' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'customer_submit',
      status: 'customer_verified',
      actorUserId: 'different-customer',
      customerUserId: 'customer-user',
    }))).toMatchObject({ allowed: false, reason: 'customer_identity_mismatch' })
  })

  it('allows the originating agent or delegated branch manager to cancel with a reason', () => {
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'cancel',
      actorType: 'partner',
      actorUserId: 'partner-agent',
      reason: 'Customer asked us to stop.',
    }))).toEqual({ allowed: true, nextStatus: 'cancelled' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'cancel',
      actorType: 'partner',
      actorUserId: 'other-agent',
      actorCanManageBranch: true,
      reason: 'Customer asked us to stop.',
    }))).toEqual({ allowed: true, nextStatus: 'cancelled' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'cancel',
      actorType: 'partner',
      actorUserId: 'other-agent',
      reason: 'Customer asked us to stop.',
    }))).toMatchObject({ allowed: false, reason: 'actor_not_authorised' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'cancel',
      status: 'customer_verified',
      actorType: 'partner',
      actorUserId: 'partner-agent',
      customerUserId: 'customer-user',
      reason: 'Customer asked us to stop.',
    }))).toMatchObject({ allowed: false, reason: 'actor_not_authorised' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'cancel',
      actorType: 'partner',
      actorUserId: 'partner-agent',
      reason: 'no',
    }))).toMatchObject({ allowed: false, reason: 'cancellation_reason_required' })
  })

  it('allows expiry only to a system actor after the deadline', () => {
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'expire',
      actorType: 'system',
      now: expiresAt,
    }))).toEqual({ allowed: true, nextStatus: 'expired' })
    expect(resolvePartnerAssistedSessionTransition(base({
      action: 'expire',
      actorType: 'system',
    }))).toMatchObject({ allowed: false, reason: 'not_expired_yet' })
    expect(resolvePartnerAssistedSessionTransition(base({
      status: 'customer_verified',
      action: 'expire',
      actorType: 'system',
      now: new Date(expiresAt.getTime() + 1000),
    }))).toMatchObject({ allowed: false, reason: 'session_not_expirable' })
  })

  it('blocks every transition after submission, expiry or cancellation', () => {
    for (const status of ['submitted', 'expired', 'cancelled'] as const) {
      expect(resolvePartnerAssistedSessionTransition(base({
        status,
        action: 'customer_submit',
      }))).toMatchObject({ allowed: false, reason: 'session_terminal' })
    }
  })

  it('blocks an unverified invitation after expiry but preserves an already verified customer session', () => {
    expect(resolvePartnerAssistedSessionTransition(base({
      now: expiresAt,
      action: 'customer_verify',
    }))).toMatchObject({ allowed: false, reason: 'session_expired' })
    expect(resolvePartnerAssistedSessionTransition(base({
      status: 'customer_verified',
      action: 'customer_submit',
      actorUserId: 'customer-user',
      customerUserId: 'customer-user',
      now: new Date(expiresAt.getTime() + 30 * 24 * 60 * 60 * 1000),
    }))).toEqual({ allowed: true, nextStatus: 'submitted' })
  })
})
