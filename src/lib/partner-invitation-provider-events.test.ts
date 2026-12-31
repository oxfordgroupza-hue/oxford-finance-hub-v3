import { describe, expect, it } from 'vitest'
import { correlatePartnerInvitationEvents } from './partner-invitation-provider-events'

describe('partner invitation provider event correlation', () => {
  const messageId = '<message-123@relay.example>'
  const recipient = 'invitee@example.com'

  it('returns only events for the exact provider message ID and accepts case-insensitive recipient matches', () => {
    const result = correlatePartnerInvitationEvents([
      { messageId, email: 'INVITEE@example.com', event: 'delivered', date: '2026-12-31T12:00:00Z' },
      { messageId: '<another-message@relay.example>', email: recipient, event: 'delivered' },
    ], messageId, recipient)

    expect(result.status).toBe('events_found')
    expect(result.events).toEqual([{
      event: 'delivered',
      date: '2026-12-31T12:00:00Z',
      reason: null,
      email: 'INVITEE@example.com',
    }])
  })

  it('flags a recipient mismatch even when the message ID matches', () => {
    const result = correlatePartnerInvitationEvents([
      { messageId, email: 'different@example.com', event: 'request' },
    ], messageId, recipient)

    expect(result.status).toBe('correlation_mismatch')
  })

  it('does not treat an empty event response as proof that no message was sent', () => {
    const result = correlatePartnerInvitationEvents([], messageId, recipient)

    expect(result).toEqual({ status: 'no_events_found', events: [] })
  })

  it('bounds provider event fields before returning them to the office UI', () => {
    const result = correlatePartnerInvitationEvents([{
      messageId,
      email: recipient,
      event: 'x'.repeat(100),
      date: 'd'.repeat(100),
      reason: 'r'.repeat(500),
    }], messageId, recipient)

    expect(result.events[0]?.event).toHaveLength(40)
    expect(result.events[0]?.date).toHaveLength(40)
    expect(result.events[0]?.reason).toHaveLength(240)
  })
})
