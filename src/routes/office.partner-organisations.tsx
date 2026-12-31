import { useState } from 'react'
import { createFileRoute, redirect, useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'
import { SiteLayout } from '@/components/site/SiteLayout'
import { getAuthorizationSnapshot } from '@/lib/auth'
import type { PermissionKey } from '@/lib/access-control'
import {
  createPartnerBranch,
  createPartnerOrganisation,
  decidePartnerOrganisation,
  getPartnerOrganisationDirectory,
  invitePartnerOrganisationAdmin,
  inspectPartnerInvitationDelivery,
} from '@/lib/partner-organisation-actions'

type OrganisationType = 'company' | 'sole_proprietor' | 'partnership' | 'trust' | 'non_profit' | 'other'
type Decision = 'approve' | 'decline' | 'suspend' | 'reinstate' | 'close'

export const Route = createFileRoute('/office/partner-organisations')({
  beforeLoad: async () => {
    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.accountType !== 'office' ||
        (!session.isSuperAdmin && !session.permissions.includes('partners.view'))) {
      throw redirect({ to: '/login' })
    }
  },
  loader: async () => {
    try {
      return { available: true as const, directory: await getPartnerOrganisationDirectory(), message: '' }
    } catch (error) {
      return {
        available: false as const,
        directory: null,
        message: error instanceof Error ? error.message : 'The partner organisation directory is unavailable.',
      }
    }
  },
  head: () => ({
    meta: [
      { title: 'Partner organisation management | Oxford Finance Hub' },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: OfficePartnerOrganisationsPage,
})

function OfficePartnerOrganisationsPage() {
  const router = useRouter()
  const data = Route.useLoaderData()
  const can = (permission: PermissionKey) => Boolean(data.available && data.directory &&
    (data.directory.isSuperAdmin || data.directory.permissions.includes(permission)))
  const [legalName, setLegalName] = useState('')
  const [tradingName, setTradingName] = useState('')
  const [organisationType, setOrganisationType] = useState<OrganisationType>('company')
  const [registrationNumber, setRegistrationNumber] = useState('')
  const [creating, setCreating] = useState(false)
  const [branchOrganisationId, setBranchOrganisationId] = useState('')
  const [branchCode, setBranchCode] = useState('')
  const [branchName, setBranchName] = useState('')
  const [branchCity, setBranchCity] = useState('')
  const [branchProvince, setBranchProvince] = useState('')
  const [branchBusy, setBranchBusy] = useState(false)
  const [inviteOrganisationId, setInviteOrganisationId] = useState('')
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteBusy, setInviteBusy] = useState(false)
  const [busyOrganisationId, setBusyOrganisationId] = useState<string | null>(null)
  const [decisionReasons, setDecisionReasons] = useState<Record<string, string>>({})
  const [reconciliationBusyId, setReconciliationBusyId] = useState<string | null>(null)
  const [reconciliationResults, setReconciliationResults] = useState<Record<string, Awaited<ReturnType<typeof inspectPartnerInvitationDelivery>>>>({})

  const refresh = async () => {
    await router.invalidate()
  }

  const inspectDelivery = async (invitationId: string) => {
    if (reconciliationBusyId) return
    setReconciliationBusyId(invitationId)
    try {
      const result = await inspectPartnerInvitationDelivery({ data: { invitationId } })
      setReconciliationResults((current) => ({ ...current, [invitationId]: result }))
      toast.success('Provider records retrieved. Invitation state was not changed.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Provider records could not be retrieved.')
    } finally {
      setReconciliationBusyId(null)
    }
  }

  const createOrganisation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (creating || !legalName.trim()) return
    setCreating(true)
    try {
      await createPartnerOrganisation({
        data: {
          legalName: legalName.trim(),
          tradingName: tradingName.trim(),
          organisationType,
          registrationNumber: registrationNumber.trim(),
        },
      })
      toast.success('Partner organisation created and queued for review.')
      setLegalName('')
      setTradingName('')
      setRegistrationNumber('')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The partner organisation could not be created.')
    } finally {
      setCreating(false)
    }
  }

  const createBranch = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!branchOrganisationId || !branchCode.trim() || !branchName.trim() || branchBusy) return
    setBranchBusy(true)
    try {
      await createPartnerBranch({
        data: {
          organisationId: branchOrganisationId,
          branchCode: branchCode.trim(),
          displayName: branchName.trim(),
          city: branchCity.trim(),
          province: branchProvince.trim(),
        },
      })
      toast.success('Branch created.')
      setBranchCode('')
      setBranchName('')
      setBranchCity('')
      setBranchProvince('')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The branch could not be created.')
    } finally {
      setBranchBusy(false)
    }
  }

  const decide = async (organisation: {
    id: string
    version: number
    status: string
  }, decision: Decision) => {
    if (busyOrganisationId) return
    const reason = decisionReasons[organisation.id] ?? ''
    if (['decline', 'suspend', 'close'].includes(decision) && reason.trim().length < 10) {
      toast.error('Enter a reason of at least 10 characters for this decision.')
      return
    }
    setBusyOrganisationId(organisation.id)
    try {
      await decidePartnerOrganisation({
        data: {
          organisationId: organisation.id,
          expectedVersion: organisation.version,
          decision,
          reason,
        },
      })
      toast.success(`Organisation ${decision === 'reinstate' ? 'reinstated' : decision + 'd'}.`)
      setDecisionReasons((current) => ({ ...current, [organisation.id]: '' }))
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The organisation status could not be changed.')
      await refresh()
    } finally {
      setBusyOrganisationId(null)
    }
  }

  const inviteAdmin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!inviteOrganisationId || !inviteName.trim() || !inviteEmail.trim() || inviteBusy) return
    setInviteBusy(true)
    try {
      await invitePartnerOrganisationAdmin({
        data: {
          organisationId: inviteOrganisationId,
          fullName: inviteName.trim(),
          email: inviteEmail.trim(),
        },
      })
      toast.success('Partner administrator invitation sent.')
      setInviteName('')
      setInviteEmail('')
      await refresh()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The partner administrator invitation could not be sent.')
    } finally {
      setInviteBusy(false)
    }
  }

  return (
    <SiteLayout>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6">
        <header>
          <p className="eyebrow">Oxford Finance Hub · Office administration</p>
          <h1 className="mt-3 text-4xl font-medium md:text-5xl">Partner organisations</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
            Manage legal/trading partner entities, their branches and appointed partner administrators. Approval, suspension and first-administrator appointment remain under Oxford Office control.
          </p>
        </header>

        {!data.available || !data.directory ? (
          <section className="rounded-sm border border-border bg-card p-6">
            <h2 className="text-xl">Partner organisation management is not available</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">{data.message}</p>
            <p className="mt-3 text-xs text-muted-foreground">
              This screen will become operational only after the additive partner schema migration is reviewed and applied to this isolated environment.
            </p>
          </section>
        ) : (
          <>
            {can('partners.create') && (
            <section className="rounded-sm border border-border bg-card p-6">
              <h2 className="text-xl">Create partner organisation</h2>
              <p className="mt-1 text-sm text-muted-foreground">New organisations start in pending review. Do not merge existing registrations based only on similar names or contact details.</p>
              <form onSubmit={(event) => void createOrganisation(event)} className="mt-5 grid gap-4 md:grid-cols-2">
                <label className="grid gap-2 text-sm">Legal name
                  <input required minLength={2} maxLength={200} value={legalName} onChange={(event) => setLegalName(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <label className="grid gap-2 text-sm">Trading name (optional)
                  <input maxLength={200} value={tradingName} onChange={(event) => setTradingName(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <label className="grid gap-2 text-sm">Organisation type
                  <select value={organisationType} onChange={(event) => setOrganisationType(event.target.value as OrganisationType)} className="rounded-sm border border-border bg-background px-3 py-2">
                    <option value="company">Company</option>
                    <option value="sole_proprietor">Sole proprietor</option>
                    <option value="partnership">Partnership</option>
                    <option value="trust">Trust</option>
                    <option value="non_profit">Non-profit</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className="grid gap-2 text-sm">Registration number (optional)
                  <input maxLength={80} value={registrationNumber} onChange={(event) => setRegistrationNumber(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <div className="md:col-span-2">
                  <button type="submit" disabled={creating || !legalName.trim()} className="rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">
                    {creating ? 'Creating…' : 'Create organisation'}
                  </button>
                </div>
              </form>
            </section>
            )}

            {can('partners.approve') && (
            <section className="rounded-sm border border-border bg-card p-6">
              <h2 className="text-xl">Invite partner organisation administrator</h2>
              <p className="mt-1 text-sm text-muted-foreground">The invitation is single-use, expires after 72 hours and is linked to the exact invited Oxford account, organisation and role.</p>
              <form onSubmit={(event) => void inviteAdmin(event)} className="mt-5 grid gap-4 md:grid-cols-3">
                <label className="grid gap-2 text-sm md:col-span-1">Approved organisation
                  <select required value={inviteOrganisationId} onChange={(event) => setInviteOrganisationId(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2">
                    <option value="">Select organisation</option>
                    {data.directory.organisations.filter((organisation) => organisation.status === 'approved').map((organisation) => (
                      <option key={organisation.id} value={organisation.id}>{organisation.tradingName || organisation.legalName}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-2 text-sm">Invitee full name
                  <input required minLength={2} maxLength={120} value={inviteName} onChange={(event) => setInviteName(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <label className="grid gap-2 text-sm">Invitee email
                  <input required type="email" maxLength={254} value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <div className="md:col-span-3">
                  <button type="submit" disabled={inviteBusy || !inviteOrganisationId || !inviteName.trim() || !inviteEmail.trim()} className="rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">
                    {inviteBusy ? 'Sending invitation…' : 'Send administrator invitation'}
                  </button>
                </div>
              </form>
            </section>
            )}

            {can('partners.approve') && (
              <section className="rounded-sm border border-amber-500/30 bg-card p-6">
                <h2 className="text-xl">Invitation delivery reconciliation</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                  These invitations have an uncertain provider outcome. Check the exact Brevo message record before deciding what to do. An empty event search is not proof that an email was not sent; never resend an invitation while its outcome remains uncertain.
                </p>
                {data.directory.unknownInvitationDeliveries.length ? (
                  <div className="mt-5 space-y-3">
                    {data.directory.unknownInvitationDeliveries.map((invitation) => {
                      const result = reconciliationResults[invitation.id]
                      const busy = reconciliationBusyId === invitation.id
                      return (
                        <article key={invitation.id} className="rounded-sm border border-border p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-medium">{invitation.invitedName || invitation.email}</p>
                              <p className="mt-1 text-sm text-muted-foreground">{invitation.email}</p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                {invitation.organisationTradingName || invitation.organisationLegalName} · {invitation.role.replaceAll('_', ' ')} · Created {new Date(invitation.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <span className="rounded-full border border-amber-500/40 px-3 py-1 text-xs text-amber-200">Delivery unknown</span>
                          </div>
                          {invitation.providerMessageId ? (
                            <p className="mt-3 break-all text-xs text-muted-foreground">Brevo message ID: {invitation.providerMessageId}</p>
                          ) : (
                            <p className="mt-3 text-xs text-amber-200">No provider message ID was saved. A manual provider-log review using the recipient and creation time is required.</p>
                          )}
                          {invitation.providerMessageId && (
                            <button type="button" disabled={Boolean(reconciliationBusyId)} onClick={() => void inspectDelivery(invitation.id)} className="mt-3 rounded-sm border border-gold/60 px-4 py-2 text-xs font-semibold text-gold disabled:opacity-50">
                              {busy ? 'Checking provider records…' : 'Check Brevo events'}
                            </button>
                          )}
                          {result && (
                            <div className="mt-4 border-t border-border pt-3">
                              {result.status === 'events_found' && <p className="text-sm font-medium text-foreground">Matching provider events found. Review the event history below; the invitation has not been changed.</p>}
                              {result.status === 'no_events_found' && <p className="text-sm text-amber-200">No events matched this message ID. This does not prove that no email was sent. Keep the invitation pending and check the provider logs manually.</p>}
                              {result.status === 'correlation_mismatch' && <p className="text-sm text-red-300">The provider event recipient does not match the invited account. Do not reconcile or resend until investigated.</p>}
                              {result.status === 'manual_review_required' && <p className="text-sm text-amber-200">No provider message ID is available. Search the provider logs manually using the recipient and creation time before taking action.</p>}
                              {result.events.length > 0 && (
                                <ul className="mt-3 space-y-2">
                                  {result.events.map((event, index) => (
                                    <li key={`${event.event}-${event.date ?? index}`} className="rounded-sm bg-background p-3 text-xs">
                                      <p className="font-semibold">{event.event} · {event.date || 'Date unavailable'}</p>
                                      {event.email && <p className="mt-1 text-muted-foreground">Recipient: {event.email}</p>}
                                      {event.reason && <p className="mt-1 text-muted-foreground">Provider note: {event.reason}</p>}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">No invitations currently require delivery reconciliation.</p>
                )}
              </section>
            )}

            {can('partners.edit') && (
            <section className="rounded-sm border border-border bg-card p-6">
              <h2 className="text-xl">Add branch</h2>
              <p className="mt-1 text-sm text-muted-foreground">Branch codes are unique within their organisation. Only active branches can be assigned to partner members.</p>
              <form onSubmit={(event) => void createBranch(event)} className="mt-5 grid gap-4 md:grid-cols-3">
                <label className="grid gap-2 text-sm">Approved organisation
                  <select required value={branchOrganisationId} onChange={(event) => setBranchOrganisationId(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2">
                    <option value="">Select organisation</option>
                    {data.directory.organisations.filter((organisation) => organisation.status === 'approved').map((organisation) => (
                      <option key={organisation.id} value={organisation.id}>{organisation.tradingName || organisation.legalName}</option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-2 text-sm">Branch code
                  <input required minLength={1} maxLength={40} value={branchCode} onChange={(event) => setBranchCode(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <label className="grid gap-2 text-sm">Branch name
                  <input required minLength={2} maxLength={120} value={branchName} onChange={(event) => setBranchName(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <label className="grid gap-2 text-sm">City
                  <input maxLength={100} value={branchCity} onChange={(event) => setBranchCity(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <label className="grid gap-2 text-sm">Province
                  <input maxLength={100} value={branchProvince} onChange={(event) => setBranchProvince(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                </label>
                <div className="self-end">
                  <button type="submit" disabled={branchBusy || !branchOrganisationId || !branchCode.trim() || !branchName.trim()} className="rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">
                    {branchBusy ? 'Creating…' : 'Create branch'}
                  </button>
                </div>
              </form>
            </section>
            )}

            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl">Organisation directory</h2>
                <span className="text-xs text-muted-foreground">{data.directory.organisations.length} organisation records</span>
              </div>
              {data.directory.organisations.map((organisation) => {
                const branches = data.directory.branches.filter((branch) => branch.organisationId === organisation.id)
                const members = data.directory.memberships.filter((membership) => membership.organisationId === organisation.id)
                const busy = busyOrganisationId === organisation.id
                const reason = decisionReasons[organisation.id] ?? ''
                return (
                  <article key={organisation.id} className="rounded-sm border border-border bg-card p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs uppercase tracking-[0.18em] text-gold">{organisation.organisationType.replaceAll('_', ' ')}</p>
                        <h3 className="mt-2 text-2xl">{organisation.tradingName || organisation.legalName}</h3>
                        {organisation.tradingName && <p className="mt-1 text-sm text-muted-foreground">{organisation.legalName}</p>}
                        {organisation.registrationNumber && <p className="mt-1 text-xs text-muted-foreground">Registration: {organisation.registrationNumber}</p>}
                      </div>
                      <span className="rounded-full border border-border px-3 py-1 text-xs capitalize text-muted-foreground">{organisation.status.replaceAll('_', ' ')}</span>
                    </div>
                    <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                      <span>Version {organisation.version}</span>
                      <span>{branches.length} branches</span>
                      <span>{members.filter((member) => member.status === 'active').length} active members</span>
                    </div>

                    <div className="mt-5 flex flex-wrap gap-2">
                      {can('partners.approve') && organisation.status === 'pending_review' && (
                        <>
                          <button type="button" disabled={busy} onClick={() => void decide(organisation, 'approve')} className="rounded-sm bg-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-50">Approve</button>
                          <button type="button" disabled={busy || reason.trim().length < 10} onClick={() => void decide(organisation, 'decline')} className="rounded-sm border border-border px-4 py-2 text-xs disabled:opacity-50">Decline</button>
                        </>
                      )}
                      {can('partners.edit') && organisation.status === 'approved' && (
                        <button type="button" disabled={busy || reason.trim().length < 10} onClick={() => void decide(organisation, 'suspend')} className="rounded-sm border border-border px-4 py-2 text-xs disabled:opacity-50">Suspend</button>
                      )}
                      {can('partners.edit') && organisation.status === 'suspended' && (
                        <>
                          <button type="button" disabled={busy} onClick={() => void decide(organisation, 'reinstate')} className="rounded-sm bg-gold px-4 py-2 text-xs font-semibold text-black disabled:opacity-50">Reinstate</button>
                          <button type="button" disabled={busy || reason.trim().length < 10} onClick={() => void decide(organisation, 'close')} className="rounded-sm border border-border px-4 py-2 text-xs disabled:opacity-50">Close</button>
                        </>
                      )}
                      {busy && <span className="self-center text-xs text-muted-foreground">Updating…</span>}
                    </div>

                    {(can('partners.approve') && organisation.status === 'pending_review' ||
                      can('partners.edit') && ['approved', 'suspended'].includes(organisation.status)) && (
                      <label className="mt-4 grid max-w-2xl gap-2 text-xs text-muted-foreground">
                        Decision reason (required for decline, suspend and close)
                        <textarea rows={2} maxLength={1000} value={reason} onChange={(event) => setDecisionReasons((current) => ({ ...current, [organisation.id]: event.target.value }))} className="rounded-sm border border-border bg-background px-3 py-2 text-sm text-foreground" />
                      </label>
                    )}

                    <div className="mt-5 border-t border-border pt-4">
                      <h4 className="text-sm font-semibold">Branches</h4>
                      {branches.length ? (
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {branches.map((branch) => (
                            <div key={branch.id} className="rounded-sm border border-border p-3">
                              <p className="text-sm font-medium">{branch.displayName}</p>
                              <p className="mt-1 text-xs text-muted-foreground">{branch.branchCode}{branch.city ? ` · ${branch.city}` : ''}{branch.province ? ` · ${branch.province}` : ''} · {branch.status}</p>
                            </div>
                          ))}
                        </div>
                      ) : <p className="mt-2 text-xs text-muted-foreground">No branches have been created.</p>}
                    </div>

                    <div className="mt-5 border-t border-border pt-4">
                      <h4 className="text-sm font-semibold">Partner members</h4>
                      {members.length ? (
                        <div className="mt-2 divide-y divide-border">
                          {members.map((member) => (
                            <div key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                              <div><p>{member.displayName || member.email}</p><p className="text-xs text-muted-foreground">{member.email}</p></div>
                              <span className="text-xs capitalize text-muted-foreground">{member.role.replaceAll('_', ' ')} · {member.status}</span>
                            </div>
                          ))}
                        </div>
                      ) : <p className="mt-2 text-xs text-muted-foreground">No members have been invited.</p>}
                    </div>
                  </article>
                )
              })}
              {data.directory.organisations.length === 0 && <p className="rounded-sm border border-border bg-card p-6 text-sm text-muted-foreground">No partner organisation records exist yet.</p>}
            </section>
          </>
        )}
      </div>
    </SiteLayout>
  )
}
