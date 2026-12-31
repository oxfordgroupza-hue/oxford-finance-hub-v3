export type BrevoTransactionalEvent = {
  messageId?: unknown
  email?: unknown
  event?: unknown
  date?: unknown
  reason?: unknown
}

export type CorrelatedPartnerInvitationEvent = {
  event: string
  date: string | null
  reason: string | null
  email: string | null
}

export function correlatePartnerInvitationEvents(
  providerEvents: BrevoTransactionalEvent[] | undefined,
  expectedMessageId: string,
  expectedEmail: string,
) {
  const events = Array.isArray(providerEvents)
    ? providerEvents.filter((event) => event.messageId === expectedMessageId)
    : []
  const recipientMismatch = events.some((event) =>
    typeof event.email !== 'string' || event.email.trim().toLowerCase() !== expectedEmail.trim().toLowerCase())

  return {
    status: recipientMismatch ? 'correlation_mismatch' as const : events.length ? 'events_found' as const : 'no_events_found' as const,
    events: events.map((event): CorrelatedPartnerInvitationEvent => ({
      event: typeof event.event === 'string' ? event.event.slice(0, 40) : 'unknown',
      date: typeof event.date === 'string' ? event.date.slice(0, 40) : null,
      reason: typeof event.reason === 'string' ? event.reason.slice(0, 240) : null,
      email: typeof event.email === 'string' ? event.email : null,
    })),
  }
}
