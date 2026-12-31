import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getServerEnv } from './server-runtime-env'
import { getRequest } from '@tanstack/react-start/server'
import { isApprovedCloudflarePreviewRequest, isApprovedCloudflareProductionRequest } from './document-storage-security'
import { OxfordAuthEmailDeliveryError, assertOxfordAuthEmailConfigured, assertOxfordAuthEmailRecipientAllowed, assertOxfordCustomerRegistrationAllowed, sendOxfordAuthEmail } from './cloudflare-auth-email'

vi.mock('./server-runtime-env', () => ({ getServerEnv: vi.fn() }))
vi.mock('@tanstack/react-start/server', () => ({ getRequest: vi.fn() }))
vi.mock('./document-storage-security', () => ({ isApprovedCloudflarePreviewRequest: vi.fn(), isApprovedCloudflareProductionRequest: vi.fn() }))

const values: Record<string, string | undefined> = {}

afterEach(() => {
  vi.unstubAllGlobals()
})

beforeEach(() => {
  for (const key of Object.keys(values)) delete values[key]
  vi.mocked(getServerEnv).mockImplementation((name: string) => values[name])
  vi.mocked(getRequest).mockReturnValue(new Request('https://oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/'))
  vi.mocked(isApprovedCloudflarePreviewRequest).mockReturnValue(true)
  vi.mocked(isApprovedCloudflareProductionRequest).mockReturnValue(false)
})

describe('Oxford authentication email delivery gate', () => {
  it('fails closed when the delivery flag is missing', () => {
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'

    expect(() => assertOxfordAuthEmailConfigured()).toThrow(
      'Oxford account email delivery is disabled for this environment.',
    )
  })

  it('fails closed when the delivery flag is not exactly true', () => {
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'false'
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'

    expect(() => assertOxfordAuthEmailConfigured()).toThrow(
      'Oxford account email delivery is disabled for this environment.',
    )
  })

  it('requires provider credentials after the delivery flag is enabled', () => {
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'true'

    expect(() => assertOxfordAuthEmailConfigured()).toThrow(
      'Oxford account email delivery is not configured for this Cloudflare environment.',
    )
  })

  it('accepts a valid explicitly enabled configuration', () => {
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'true'
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'

    expect(() => assertOxfordAuthEmailConfigured()).not.toThrow()
  })
})

describe('Oxford authentication email recipient restrictions', () => {
  it('allows only the designated Oxford mailbox in the isolated preview', () => {
    values.OXFORD_NOTIFICATION_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'

    expect(() => assertOxfordAuthEmailRecipientAllowed('oxfordbusinessgroup@outlook.com')).not.toThrow()
    expect(() => assertOxfordAuthEmailRecipientAllowed('other@example.com')).toThrow(
      'Preview email delivery is restricted to the configured Oxford test recipient.',
    )
  })

  it('fails closed when the notification and bootstrap recipients differ', () => {
    values.OXFORD_NOTIFICATION_ADMIN_EMAIL = 'admin@example.com'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'bootstrap@example.com'

    expect(() => assertOxfordAuthEmailRecipientAllowed('admin@example.com')).toThrow(
      'Preview email delivery is restricted to the configured Oxford test recipient.',
    )
  })

  it('fails closed on immutable deployment URLs in Cloudflare Preview context', () => {
    values.CONTEXT = 'cloudflare-preview'
    vi.mocked(getRequest).mockReturnValue(new Request('https://83efb790-oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/'))
    vi.mocked(isApprovedCloudflarePreviewRequest).mockReturnValue(false)

    expect(() => assertOxfordAuthEmailRecipientAllowed('other@example.com')).toThrow(
      'Preview authentication email delivery is available only on the approved branch Preview host.',
    )
  })

  it('allows Production recipients only when the request uses the canonical Finance Hub host', () => {
    values.CONTEXT = 'cloudflare-production'
    vi.mocked(getRequest).mockReturnValue(new Request('https://finance.oxfordbusinessgroup.co.za/'))
    vi.mocked(isApprovedCloudflarePreviewRequest).mockReturnValue(false)
    vi.mocked(isApprovedCloudflareProductionRequest).mockReturnValue(true)

    expect(() => assertOxfordAuthEmailRecipientAllowed('customer@example.com')).not.toThrow()
  })

  it('rejects Production authentication email requests on an unapproved host', () => {
    values.CONTEXT = 'cloudflare-production'
    vi.mocked(getRequest).mockReturnValue(new Request('https://attacker.example/'))
    vi.mocked(isApprovedCloudflarePreviewRequest).mockReturnValue(false)
    vi.mocked(isApprovedCloudflareProductionRequest).mockReturnValue(false)

    expect(() => assertOxfordAuthEmailRecipientAllowed('customer@example.com')).toThrow(
      'Production authentication email requests are available only on the canonical Oxford Finance Hub host.',
    )
  })
})


describe('Oxford partner invitation email', () => {
  it('sends a partner-specific single-use invitation message using the approved Preview origin', async () => {
    values.CONTEXT = 'cloudflare-preview'
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'true'
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'
    values.OXFORD_NOTIFICATION_FROM_NAME = 'Oxford Business Group'
    values.OXFORD_NOTIFICATION_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'

    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ messageId: '<test-message@relay.example>' }), { status: 201, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    const delivery = await sendOxfordAuthEmail({
      to: 'oxfordbusinessgroup@outlook.com',
      name: '<Test Invitee>',
      url: 'https://oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/partner-invitation?token=opaque-token',
      purpose: 'partner_invitation',
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const request = fetchMock.mock.calls[0]
    expect(request[0]).toBe('https://api.brevo.com/v3/smtp/email')
    const body = JSON.parse(String(request[1]?.body))
    expect(body.subject).toBe('Oxford Finance Hub | Partner organisation invitation')
    expect(body.htmlContent).toContain('Accept your partner organisation invitation')
    expect(body.htmlContent).toContain('sign in with that account before accepting')
    expect(delivery).toEqual({ messageId: '<test-message@relay.example>' })
    expect(body.htmlContent).toContain('expires after 72 hours')
    expect(body.htmlContent).toContain('&lt;Test Invitee&gt;')
    expect(body.htmlContent).toContain('partner-invitation?token=opaque-token')
  })

  it('does not send an invitation to a non-allowlisted Preview recipient', async () => {
    values.CONTEXT = 'cloudflare-preview'
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'true'
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'
    values.OXFORD_NOTIFICATION_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(sendOxfordAuthEmail({
      to: 'other@example.com',
      name: 'Other Person',
      url: 'https://oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/partner-invitation?token=opaque-token',
      purpose: 'partner_invitation',
    })).rejects.toThrow('Preview email delivery is restricted to the configured Oxford test recipient.')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a partner invitation link that leaves the approved Preview host', async () => {
    values.CONTEXT = 'cloudflare-preview'
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'true'
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'
    values.OXFORD_NOTIFICATION_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(sendOxfordAuthEmail({
      to: 'oxfordbusinessgroup@outlook.com',
      name: 'Oxford Admin',
      url: 'https://attacker.example/partner-invitation?token=opaque-token',
      purpose: 'partner_invitation',
    })).rejects.toThrow('Preview account links must remain on the same approved isolated Preview host.')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Oxford authentication email delivery outcome', () => {
  const validEmail = {
    to: 'oxfordbusinessgroup@outlook.com',
    name: 'Oxford Admin',
    url: 'https://oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/partner-invitation?token=opaque-token',
    purpose: 'partner_invitation' as const,
  }

  beforeEach(() => {
    values.CONTEXT = 'cloudflare-preview'
    values.OXFORD_EMAIL_DELIVERY_ENABLED = 'true'
    values.BREVO_API_KEY = 'test-key'
    values.OXFORD_NOTIFICATION_FROM_EMAIL = 'sender@example.com'
    values.OXFORD_NOTIFICATION_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
  })

  it('classifies a network failure as uncertain delivery', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('connection reset')))
    await expect(sendOxfordAuthEmail(validEmail)).rejects.toMatchObject<Partial<OxfordAuthEmailDeliveryError>>({
      name: 'OxfordAuthEmailDeliveryError',
      deliveryStatus: 'unknown',
    })
  })

  it('classifies explicit client rejection as failed delivery', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })))
    await expect(sendOxfordAuthEmail(validEmail)).rejects.toMatchObject<Partial<OxfordAuthEmailDeliveryError>>({
      name: 'OxfordAuthEmailDeliveryError',
      deliveryStatus: 'failed',
    })
  })

  it('classifies provider server errors as uncertain delivery', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    await expect(sendOxfordAuthEmail(validEmail)).rejects.toMatchObject<Partial<OxfordAuthEmailDeliveryError>>({
      name: 'OxfordAuthEmailDeliveryError',
      deliveryStatus: 'unknown',
    })
  })
})
describe('Oxford customer registration gate', () => {
  it('restricts initial registration to the designated administrator mailbox', () => {
    values.OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED = 'true'
    values.OXFORD_INITIAL_SUPER_ADMIN_EMAIL = 'oxfordbusinessgroup@outlook.com'
    expect(() => assertOxfordCustomerRegistrationAllowed('oxfordbusinessgroup@outlook.com')).not.toThrow()
    expect(() => assertOxfordCustomerRegistrationAllowed('other@example.com')).toThrow(
      'Initial Oxford registration is restricted to the designated administrator mailbox.',
    )
  })

  it('keeps customer registration closed while application intake is disabled', () => {
    values.OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED = 'false'
    values.OXFORD_APPLICATIONS_ENABLED = 'false'
    expect(() => assertOxfordCustomerRegistrationAllowed('customer@example.com')).toThrow(
      'Customer registration is not currently available.',
    )
  })

  it('allows ordinary customer registration only after the application flag is enabled', () => {
    values.OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED = 'false'
    values.OXFORD_APPLICATIONS_ENABLED = 'true'
    expect(() => assertOxfordCustomerRegistrationAllowed('customer@example.com')).not.toThrow()
  })
})
