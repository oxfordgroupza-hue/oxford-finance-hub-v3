import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { SiteLayout } from '@/components/site/SiteLayout'
import {
  acceptPartnerOrganisationInvitation,
  getPartnerInvitationPreview,
} from '@/lib/partner-organisation-actions'

type InvitationPreview = {
  organisationName: string
  invitedEmail: string
  role: string
  expiresAt: string
  requiresPassword: boolean
}

export const Route = createFileRoute('/partner-invitation')({
  validateSearch: (search: Record<string, unknown>) => ({
    token: typeof search.token === 'string' ? search.token : '',
  }),
  loaderDeps: ({ search }) => ({ token: search.token }),
  loader: async ({ deps }) => {
    if (!deps.token) {
      return {
        preview: null as InvitationPreview | null,
        error: 'This invitation link is incomplete. Please use the full link sent by Oxford Business Group.',
      }
    }
    try {
      return {
        preview: await getPartnerInvitationPreview({ data: { token: deps.token } }),
        error: '',
      }
    } catch (cause) {
      return {
        preview: null as InvitationPreview | null,
        error: cause instanceof Error ? cause.message : 'This invitation could not be verified.',
      }
    }
  },
  head: () => ({
    meta: [
      { title: 'Partner organisation invitation | Oxford Finance Hub' },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: PartnerInvitationPage,
})

function PartnerInvitationPage() {
  const { token } = Route.useSearch()
  const { preview, error: previewError } = Route.useLoaderData()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [complete, setComplete] = useState(false)

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!token || !preview || busy || complete) return
    if (preview.requiresPassword) {
      if (password.length < 12) {
        setSubmitError('Your password must contain at least 12 characters.')
        return
      }
      if (password !== confirmation) {
        setSubmitError('The passwords do not match.')
        return
      }
    }

    setBusy(true)
    setSubmitError('')
    try {
      await acceptPartnerOrganisationInvitation({
        data: preview.requiresPassword ? { token, password } : { token },
      })
      setComplete(true)
      window.location.assign(preview.requiresPassword
        ? '/login?partnerInvitationAccepted=1'
        : '/partner-organisation')
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : 'The partner invitation could not be accepted.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <SiteLayout>
      <section className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
        <div className="rounded-xl border border-white/10 bg-[#111111] p-7 shadow-2xl sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c7a45a]">Oxford Finance Hub · Partner access</p>
          <h1 className="mt-3 font-serif text-3xl text-white sm:text-4xl">Join a partner organisation</h1>

          {preview ? (
            <>
              <div className="mt-6 rounded-lg border border-white/10 bg-white/[0.03] p-4 text-sm text-white/75">
                <p><span className="text-white/45">Organisation</span><br /><strong className="mt-1 inline-block text-white">{preview.organisationName}</strong></p>
                <p className="mt-3"><span className="text-white/45">Invited account</span><br /><strong className="mt-1 inline-block text-white">{preview.invitedEmail}</strong></p>
                <p className="mt-3"><span className="text-white/45">Role</span><br /><strong className="mt-1 inline-block text-white">{preview.role.replaceAll('_', ' ')}</strong></p>
                <p className="mt-3 text-xs text-white/45">Invitation expires {new Date(preview.expiresAt).toLocaleString()} and can be used once.</p>
              </div>

              {preview.requiresPassword ? (
                <p className="mt-5 text-sm leading-6 text-white/70">
                  This invitation will activate a new Oxford account for you. Create your own password below. Your customer account and partner organisation membership remain separate.
                </p>
              ) : (
                <div className="mt-5 space-y-3 text-sm leading-6 text-white/70">
                  <p>This invitation is linked to an existing Oxford account. Sign in with <strong className="text-white">{preview.invitedEmail}</strong> in another tab, then return here and accept the invitation.</p>
                  <a href="/login" target="_blank" rel="noreferrer" className="inline-flex rounded-lg border border-[#c7a45a]/60 px-4 py-2 font-semibold text-[#e5cc91] transition hover:bg-[#c7a45a]/10">
                    Sign in to your Oxford account
                  </a>
                </div>
              )}

              <form onSubmit={(event) => void submit(event)} className="mt-7 grid gap-4">
                {preview.requiresPassword && (
                  <>
                    <label className="grid gap-2 text-sm text-white/70">Create password
                      <input type="password" autoComplete="new-password" minLength={12} maxLength={1024} required value={password} onChange={(event) => setPassword(event.target.value)} className="rounded-lg border border-white/15 bg-black/30 px-3 py-3 text-white outline-none focus:border-[#c7a45a]" />
                    </label>
                    <label className="grid gap-2 text-sm text-white/70">Confirm password
                      <input type="password" autoComplete="new-password" minLength={12} maxLength={1024} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className="rounded-lg border border-white/15 bg-black/30 px-3 py-3 text-white outline-none focus:border-[#c7a45a]" />
                    </label>
                  </>
                )}
                {submitError && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-100">{submitError}</p>}
                <button type="submit" disabled={busy || complete} className="w-full rounded-lg bg-[#c7a45a] px-5 py-3 font-semibold text-black transition hover:bg-[#d9bd7e] disabled:cursor-not-allowed disabled:opacity-60">
                  {busy ? 'Accepting invitation…' : 'Accept partner invitation'}
                </button>
              </form>
            </>
          ) : (
            <p role="alert" className="mt-6 rounded-lg border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-100">
              {previewError || 'This invitation is invalid or has expired. Contact Oxford Business Group for a replacement.'}
            </p>
          )}

          {complete && <p role="status" className="mt-5 text-sm text-[#e5cc91]">Your invitation has been accepted.</p>}
          <p className="mt-6 text-center text-sm text-white/50"><Link to="/login" className="text-[#e5cc91] hover:underline">Return to sign in</Link></p>
        </div>
      </section>
    </SiteLayout>
  )
}
