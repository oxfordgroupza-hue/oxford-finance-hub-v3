import { getServerEnv } from './server-runtime-env'
import { getRequest } from '@tanstack/react-start/server'
import { isApprovedCloudflarePreviewRequest, isApprovedCloudflareProductionRequest } from './document-storage-security'

type AuthEmailEnvironment = {
  BREVO_API_KEY?: string
  OXFORD_NOTIFICATION_FROM_EMAIL?: string
  OXFORD_NOTIFICATION_FROM_NAME?: string
  OXFORD_EMAIL_DELIVERY_ENABLED?: string
  OXFORD_NOTIFICATION_ADMIN_EMAIL?: string
  OXFORD_INITIAL_SUPER_ADMIN_EMAIL?: string
}

function configuration() {
  const runtime: AuthEmailEnvironment = {
    BREVO_API_KEY: getServerEnv('BREVO_API_KEY'),
    OXFORD_NOTIFICATION_FROM_EMAIL: getServerEnv('OXFORD_NOTIFICATION_FROM_EMAIL'),
    OXFORD_NOTIFICATION_FROM_NAME: getServerEnv('OXFORD_NOTIFICATION_FROM_NAME'),
    OXFORD_EMAIL_DELIVERY_ENABLED: getServerEnv('OXFORD_EMAIL_DELIVERY_ENABLED'),
    OXFORD_NOTIFICATION_ADMIN_EMAIL: getServerEnv('OXFORD_NOTIFICATION_ADMIN_EMAIL'),
    OXFORD_INITIAL_SUPER_ADMIN_EMAIL: getServerEnv('OXFORD_INITIAL_SUPER_ADMIN_EMAIL'),
  }
  // Fail closed: authentication emails must obey the same explicit preview/production
  // delivery switch as every other Oxford notification. Missing means disabled.
  if (runtime.OXFORD_EMAIL_DELIVERY_ENABLED !== 'true') {
    throw new Error('Oxford account email delivery is disabled for this environment.')
  }
  const apiKey = runtime.BREVO_API_KEY?.trim()
  const sender = runtime.OXFORD_NOTIFICATION_FROM_EMAIL?.trim()
  if (!apiKey || !sender || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender)) {
    throw new Error('Oxford account email delivery is not configured for this Cloudflare environment.')
  }
  return { apiKey, sender, senderName: runtime.OXFORD_NOTIFICATION_FROM_NAME?.trim() || 'Oxford Finance Hub' }
}

export function assertOxfordAuthEmailConfigured() {
  configuration()
}

/**
 * Keep first-administrator registration restricted to the designated mailbox.
 * Ordinary customer registration remains closed until application intake is enabled.
 */
export function assertOxfordCustomerRegistrationAllowed(recipient: string) {
  const email = recipient.trim().toLowerCase()
  const bootstrapEnabled = getServerEnv('OXFORD_INITIAL_SUPER_ADMIN_BOOTSTRAP_ENABLED') === 'true'
  const bootstrapEmail = getServerEnv('OXFORD_INITIAL_SUPER_ADMIN_EMAIL')?.trim().toLowerCase()

  if (bootstrapEnabled) {
    if (!bootstrapEmail || email !== bootstrapEmail) {
      throw new Error('Initial Oxford registration is restricted to the designated administrator mailbox.')
    }
    return
  }

  if (getServerEnv('OXFORD_APPLICATIONS_ENABLED') !== 'true') {
    throw new Error('Customer registration is not currently available.')
  }
}

/** Check the Preview recipient before creating a user or recovery challenge. */
function isApprovedAuthPreviewRequest(request: Request) {
  const approvedPreviewHost = isApprovedCloudflarePreviewRequest(request.url)
  if (getServerEnv('CONTEXT') === 'cloudflare-preview' && !approvedPreviewHost) {
    throw new Error('Preview authentication email delivery is available only on the approved branch Preview host.')
  }
  return approvedPreviewHost
}

/** Check the Preview recipient before creating a user or recovery challenge. */
export function assertOxfordAuthEmailRecipientAllowed(recipient: string) {
  const request = getRequest()
  if (getServerEnv('CONTEXT') === 'cloudflare-production' && !isApprovedCloudflareProductionRequest(request.url)) {
    throw new Error('Production authentication email requests are available only on the canonical Oxford Finance Hub host.')
  }
  if (!isApprovedAuthPreviewRequest(request)) return
  const allowedRecipient = getServerEnv('OXFORD_NOTIFICATION_ADMIN_EMAIL')?.trim().toLowerCase()
  const bootstrapRecipient = getServerEnv('OXFORD_INITIAL_SUPER_ADMIN_EMAIL')?.trim().toLowerCase()
  if (!allowedRecipient || allowedRecipient !== bootstrapRecipient || recipient.trim().toLowerCase() !== allowedRecipient) {
    throw new Error('Preview email delivery is restricted to the configured Oxford test recipient.')
  }
}

export class OxfordAuthEmailDeliveryError extends Error {
  constructor(message: string, readonly deliveryStatus: 'failed' | 'unknown') {
    super(message)
    this.name = 'OxfordAuthEmailDeliveryError'
  }
}
function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character)
}

export async function sendOxfordAuthEmail(input: {
  to: string
  name: string
  url: string
  purpose: 'verification' | 'recovery' | 'staff_invitation' | 'partner_invitation'
}) {
  const config = configuration()
  const request = getRequest()
  const target = new URL(input.url)
  if (isApprovedAuthPreviewRequest(request)) {
    assertOxfordAuthEmailRecipientAllowed(input.to)
    if (!isApprovedCloudflarePreviewRequest(target.toString()) || target.origin !== new URL(request.url).origin) {
      throw new Error('Preview account links must remain on the same approved isolated Preview host.')
    }
  } else if (getServerEnv('CONTEXT') === 'cloudflare-production') {
    if (!isApprovedCloudflareProductionRequest(request.url) || !isApprovedCloudflareProductionRequest(target.toString()) || target.origin !== new URL(request.url).origin) {
      throw new Error('Production account links must remain on the canonical Oxford Finance Hub host.')
    }
  }
  if (target.protocol !== 'https:' || target.username || target.password) {
    throw new Error('The Oxford account link is not a secure HTTPS URL.')
  }
  const recovery = input.purpose === 'recovery'
  const staffInvitation = input.purpose === 'staff_invitation'
  const partnerInvitation = input.purpose === 'partner_invitation'
  const subject = recovery
    ? 'Oxford Finance Hub | Password recovery'
    : staffInvitation
      ? 'Oxford Finance Hub | Staff account invitation'
      : partnerInvitation
        ? 'Oxford Finance Hub | Partner organisation invitation'
        : 'Verify your Oxford Finance Hub email'
  const heading = recovery
    ? 'Reset your Oxford Finance Hub password'
    : staffInvitation
      ? 'Activate your Oxford staff account'
      : partnerInvitation
        ? 'Accept your partner organisation invitation'
        : 'Verify your email address'
  const action = recovery
    ? 'Set a new password'
    : staffInvitation
      ? 'Activate staff account'
      : partnerInvitation
        ? 'Accept partner invitation'
        : 'Verify email address'
  const message = recovery
    ? 'A password recovery request was received for your Oxford Finance Hub account. If you made this request, use the secure link below. If you did not request it, you can ignore this email.'
    : staffInvitation
      ? 'Oxford Business Group has invited you to join its Finance Hub office team. Use the secure link below to create your password and activate your account. This invitation expires after 72 hours and can only be used once.'
      : partnerInvitation
        ? 'Oxford Business Group has invited you to join a partner organisation on Oxford Finance Hub. If you already have an Oxford account, sign in with that account before accepting. If this is your first Oxford account, you will be asked to create a password. This invitation expires after 72 hours and can only be used once.'
        : 'Please verify this email address to activate your Oxford Finance Hub customer account.'
  const htmlContent = `<!doctype html><html><body style="margin:0;background:#101010;color:#f4f1e9;font-family:Arial,sans-serif"><div style="max-width:600px;margin:32px auto;padding:32px;background:#181818;border:1px solid #8c713d"><p style="color:#d7b96f;letter-spacing:2px;font-size:12px">OXFORD FINANCE HUB</p><h1 style="font-size:25px">${heading}</h1><p>Hello ${escapeHtml(input.name)},</p><p style="line-height:1.6;color:#d0cec8">${message}</p><p style="margin:30px 0"><a href="${escapeHtml(target.toString())}" style="background:#c7a45a;color:#111;padding:14px 22px;text-decoration:none;font-weight:bold">${action}</a></p><p style="font-size:12px;color:#aaa">This link is single-use and expires shortly. If the button does not work, copy this address into your browser:<br>${escapeHtml(target.toString())}</p><p style="font-size:12px;color:#888">Oxford Business Group</p></div></body></html>`
  let response: Response
  try {
    response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.apiKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: config.sender, name: config.senderName },
        to: [{ email: input.to, name: input.name }],
        subject,
        htmlContent,
      }),
    })
  } catch {
    throw new OxfordAuthEmailDeliveryError('Oxford account email delivery could not be confirmed by the provider.', 'unknown')
  }
  if (!response.ok) {
    throw new OxfordAuthEmailDeliveryError(
      `Oxford account email could not be sent (provider status ${response.status}).`,
      response.status >= 500 ? 'unknown' : 'failed',
    )
  }
  const payload = await response.json().catch(() => null) as { messageId?: unknown } | null
  return { messageId: typeof payload?.messageId === 'string' ? payload.messageId : null }
}
