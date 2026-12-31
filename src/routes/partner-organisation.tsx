import { useState } from 'react'
import { createFileRoute, Link, redirect, useRouter } from '@tanstack/react-router'
import { toast } from 'sonner'
import { SiteLayout } from '@/components/site/SiteLayout'
import { getAuthorizationSnapshot } from '@/lib/auth'
import {
  getMyPartnerOrganisationWorkspaceData,
  invitePartnerOrganisationMember,
} from '@/lib/partner-organisation-actions'
import { managePartnerOrganisationMember } from '@/lib/partner-organisation-member-actions'
import {
  cancelPartnerOrganisationAssistedIntake,
  createPartnerOrganisationAssistedIntake,
  resendPartnerOrganisationAssistedIntake,
} from '@/lib/partner-organisation-intake-actions'

export const Route = createFileRoute('/partner-organisation')({
  beforeLoad: async () => {
    const session = await getAuthorizationSnapshot()
    if (!session.authenticated || !session.provisioned || session.blocked ||
        session.user.status !== 'active') {
      throw redirect({ to: '/login' })
    }
    if (session.user.accountType !== 'customer' && session.user.accountType !== 'partner') {
      throw redirect({ to: '/dashboard' })
    }
  },
  loader: async () => {
    try {
      return {
        available: true as const,
        workspace: await getMyPartnerOrganisationWorkspaceData(),
        message: '',
      }
    } catch (error) {
      return {
        available: false as const,
        workspace: null,
        message: error instanceof Error
          ? error.message
          : 'Partner organisation workspace data could not be loaded.',
      }
    }
  },
  head: () => ({
    meta: [
      { title: 'Partner organisations | Oxford Finance Hub' },
      { name: 'robots', content: 'noindex,nofollow' },
    ],
  }),
  component: PartnerOrganisationWorkspace,
})

function PartnerOrganisationWorkspace() {
  const router = useRouter()
  const data = Route.useLoaderData()
  const [inviteOrganisationId, setInviteOrganisationId] = useState('')
  const [inviteName, setInviteName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'branch_manager' | 'sales_agent' | 'finance_coordinator' | 'read_only'>('sales_agent')
  const [inviteBranchIds, setInviteBranchIds] = useState<string[]>([])
  const [inviteBusy, setInviteBusy] = useState(false)
  const [memberBusyId, setMemberBusyId] = useState<string | null>(null)
  const [memberReasons, setMemberReasons] = useState<Record<string, string>>({})
  const [memberBranchSelection, setMemberBranchSelection] = useState<Record<string, string[]>>({})
  const [assistedOrganisationId, setAssistedOrganisationId] = useState('')
  const [assistedBranchId, setAssistedBranchId] = useState('')
  const [assistedName, setAssistedName] = useState('')
  const [assistedEmail, setAssistedEmail] = useState('')
  const [assistedPhone, setAssistedPhone] = useState('')
  const [assistedApplicantType, setAssistedApplicantType] = useState<'individual' | 'business'>('individual')
  const [assistedCategory, setAssistedCategory] = useState<'vehicle' | 'equipment' | 'commercial-asset' | 'other'>('vehicle')
  const [assistedAssetTypeId, setAssistedAssetTypeId] = useState('')
  const [assistedBusy, setAssistedBusy] = useState(false)
  const [assistedResendBusyId, setAssistedResendBusyId] = useState<string | null>(null)
  const [assistedCancelReasons, setAssistedCancelReasons] = useState<Record<string, string>>({})
  const [assistedCancelBusyId, setAssistedCancelBusyId] = useState<string | null>(null)
  const organisations = data.available ? data.workspace.organisations : []
  const selectedOrganisation = organisations.find((organisation) => organisation.organisationId === inviteOrganisationId) ??
    organisations.find((organisation) => organisation.capabilities.includes('members.invite')) ??
    organisations[0] ?? null
  const assistedOrganisation = organisations.find((organisation) => organisation.organisationId === assistedOrganisationId) ??
    organisations.find((organisation) => organisation.capabilities.includes('assisted_intakes.create')) ??
    null
  const assistedAssets = data.available
    ? data.workspace.assetOptions.filter((asset) => asset.category === assistedCategory)
    : []
  const allowedInviteRoles = selectedOrganisation?.role === 'organisation_admin'
    ? ['branch_manager', 'sales_agent', 'finance_coordinator', 'read_only'] as const
    : ['sales_agent', 'read_only'] as const
  const effectiveInviteRole = allowedInviteRoles.includes(inviteRole as never) ? inviteRole : allowedInviteRoles[0]

  const createAssistedIntake = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!assistedOrganisation || !assistedOrganisation.capabilities.includes('assisted_intakes.create') ||
        !assistedBranchId || !assistedAssetTypeId || !assistedName.trim() || !assistedEmail.trim() || assistedBusy) {
      toast.error('Complete the customer, branch and asset details before sending the invitation.')
      return
    }
    setAssistedBusy(true)
    try {
      const result = await createPartnerOrganisationAssistedIntake({
        data: {
          organisationId: assistedOrganisation.organisationId,
          branchId: assistedBranchId,
          applicantEmail: assistedEmail.trim(),
          applicantName: assistedName.trim(),
          phone: assistedPhone.trim(),
          applicantType: assistedApplicantType,
          category: assistedCategory,
          assetTypeId: assistedAssetTypeId,
        },
      })
      toast.success(`Customer invitation queued. Reference: ${result.session.reference}`)
      setAssistedName('')
      setAssistedEmail('')
      setAssistedPhone('')
      setAssistedAssetTypeId('')
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The assisted application could not be created.')
    } finally {
      setAssistedBusy(false)
    }
  }

  const resendAssistedIntake = async (
    organisation: (typeof organisations)[number],
    assisted: (typeof organisations)[number]['assistedIntakes'][number],
  ) => {
    if (assistedResendBusyId) return
    setAssistedResendBusyId(assisted.id)
    try {
      const result = await resendPartnerOrganisationAssistedIntake({
        data: {
          organisationId: organisation.organisationId,
          sessionId: assisted.id,
          expectedVersion: assisted.version,
        },
      })
      toast.success(`Customer invitation reissued. Reference: ${result.session.reference}`)
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The customer invitation could not be reissued.')
      await router.invalidate()
    } finally {
      setAssistedResendBusyId(null)
    }
  }

  const cancelAssistedIntake = async (
    organisation: (typeof organisations)[number],
    assisted: (typeof organisations)[number]['assistedIntakes'][number],
  ) => {
    const reason = assistedCancelReasons[assisted.id] ?? ''
    if (assistedCancelBusyId || reason.trim().length < 10) {
      toast.error('Enter a cancellation reason of at least 10 characters.')
      return
    }
    setAssistedCancelBusyId(assisted.id)
    try {
      await cancelPartnerOrganisationAssistedIntake({
        data: {
          organisationId: organisation.organisationId,
          sessionId: assisted.id,
          expectedVersion: assisted.version,
          reason: reason.trim(),
        },
      })
      toast.success('Assisted application cancelled.')
      setAssistedCancelReasons((current) => ({ ...current, [assisted.id]: '' }))
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The assisted application could not be cancelled.')
      await router.invalidate()
    } finally {
      setAssistedCancelBusyId(null)
    }
  }

  const manageMember = async (
    organisation: (typeof organisations)[number],
    member: (typeof organisations)[number]['members'][number],
    action: 'suspend' | 'reinstate' | 'revoke' | 'change_branches',
  ) => {
    const reason = memberReasons[member.id] ?? ''
    const branchIds = memberBranchSelection[member.id] ?? member.branchIds
    if (memberBusyId || reason.trim().length < 10) {
      toast.error('Enter a reason of at least 10 characters before changing membership access.')
      return
    }
    if (action === 'change_branches' && branchIds.length === 0) {
      toast.error('Choose at least one active branch.')
      return
    }

    setMemberBusyId(member.id)
    try {
      await managePartnerOrganisationMember({
        data: {
          organisationId: organisation.organisationId,
          membershipId: member.id,
          expectedVersion: member.version,
          action,
          reason: reason.trim(),
          ...(action === 'change_branches' ? { branchIds } : {}),
        },
      })
      toast.success(action === 'change_branches'
        ? 'Branch access updated.'
        : action === 'suspend'
          ? 'Partner membership suspended.'
          : action === 'reinstate'
            ? 'Partner membership reinstated.'
            : 'Partner membership revoked.')
      setMemberReasons((current) => ({ ...current, [member.id]: '' }))
      setMemberBranchSelection((current) => {
        const next = { ...current }
        delete next[member.id]
        return next
      })
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The partner membership could not be updated.')
      await router.invalidate()
    } finally {
      setMemberBusyId(null)
    }
  }

  const inviteMember = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selectedOrganisation || !inviteName.trim() || !inviteEmail.trim() ||
        inviteBranchIds.length === 0 || inviteBusy ||
        !selectedOrganisation.capabilities.includes('members.invite')) return

    setInviteBusy(true)
    try {
      await invitePartnerOrganisationMember({
        data: {
          organisationId: selectedOrganisation.organisationId,
          fullName: inviteName.trim(),
          email: inviteEmail.trim(),
          role: effectiveInviteRole,
          branchIds: inviteBranchIds,
        },
      })
      toast.success('Partner member invitation sent.')
      setInviteName('')
      setInviteEmail('')
      setInviteBranchIds([])
      await router.invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'The partner member could not be invited.')
    } finally {
      setInviteBusy(false)
    }
  }

  return (
    <SiteLayout>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6">
        <header>
          <p className="eyebrow">Oxford Finance Hub · Partner access</p>
          <h1 className="mt-3 text-4xl font-medium md:text-5xl">Partner organisation workspace</h1>
          <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
            Access is granted through your individual organisation membership. Your Oxford customer account remains separate from your partner role.
          </p>
        </header>

        {!data.available ? (
          <section className="rounded-sm border border-border bg-card p-6">
            <h2 className="text-xl">Partner organisation access</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">{data.message}</p>
            <p className="mt-4 text-sm text-muted-foreground">
              You can still use your Oxford customer account and view your own customer services.
            </p>
            <Link to="/dashboard" className="mt-5 inline-flex text-sm font-semibold text-gold underline underline-offset-4">
              Return to my Oxford dashboard
            </Link>
          </section>
        ) : (
          <section className="space-y-5">
            {assistedOrganisation?.capabilities.includes('assisted_intakes.create') && (
              <section className="rounded-sm border border-border bg-card p-6">
                <h2 className="text-xl">Start an application with a customer</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
                  Prepare the starter details together. Oxford sends the secure invitation to the customer. The customer must sign in with the invited email, verify their identity, review the application and personally complete every declaration and consent.
                </p>
                <form onSubmit={(event) => void createAssistedIntake(event)} className="mt-5 grid gap-4 md:grid-cols-2">
                  <label className="grid gap-2 text-sm">Partner organisation
                    <select
                      value={assistedOrganisation.organisationId}
                      onChange={(event) => {
                        setAssistedOrganisationId(event.target.value)
                        setAssistedBranchId('')
                      }}
                      className="rounded-sm border border-border bg-background px-3 py-2"
                    >
                      {organisations.filter((organisation) => organisation.capabilities.includes('assisted_intakes.create')).map((organisation) => (
                        <option key={organisation.organisationId} value={organisation.organisationId}>
                          {organisation.tradingName || organisation.legalName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm">Branch
                    <select
                      required
                      value={assistedBranchId}
                      onChange={(event) => setAssistedBranchId(event.target.value)}
                      className="rounded-sm border border-border bg-background px-3 py-2"
                    >
                      <option value="">Choose an authorised branch</option>
                      {assistedOrganisation.branches.map((branch) => (
                        <option key={branch.id} value={branch.id}>{branch.displayName} ({branch.branchCode})</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm">Customer full name
                    <input required minLength={2} maxLength={160} value={assistedName} onChange={(event) => setAssistedName(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                  </label>
                  <label className="grid gap-2 text-sm">Customer email
                    <input required type="email" maxLength={254} value={assistedEmail} onChange={(event) => setAssistedEmail(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                  </label>
                  <label className="grid gap-2 text-sm">Customer phone (optional)
                    <input maxLength={40} value={assistedPhone} onChange={(event) => setAssistedPhone(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                  </label>
                  <label className="grid gap-2 text-sm">Applicant type
                    <select value={assistedApplicantType} onChange={(event) => setAssistedApplicantType(event.target.value as 'individual' | 'business')} className="rounded-sm border border-border bg-background px-3 py-2">
                      <option value="individual">Individual</option>
                      <option value="business">Business</option>
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm">Finance category
                    <select value={assistedCategory} onChange={(event) => {
                      setAssistedCategory(event.target.value as typeof assistedCategory)
                      setAssistedAssetTypeId('')
                    }} className="rounded-sm border border-border bg-background px-3 py-2">
                      <option value="vehicle">Vehicle</option>
                      <option value="equipment">Equipment</option>
                      <option value="commercial-asset">Commercial asset</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm">Asset / equipment
                    <select required value={assistedAssetTypeId} onChange={(event) => setAssistedAssetTypeId(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2">
                      <option value="">Choose an active catalogue item</option>
                      {assistedAssets.map((asset) => (
                        <option key={asset.id} value={asset.id}>{asset.industryName} · {asset.categoryName} · {asset.name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="md:col-span-2">
                    <button type="submit" disabled={assistedBusy || !assistedBranchId || !assistedAssetTypeId || !assistedName.trim() || !assistedEmail.trim()} className="rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">
                      {assistedBusy ? 'Preparing secure invitation…' : 'Prepare application and invite customer'}
                    </button>
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      Only starter details are collected here. Identity, financial information, supporting documents and all required consents are completed by the customer through their own verified Oxford account.
                    </p>
                  </div>
                </form>

                <div className="mt-7 border-t border-border pt-5">
                  <h3 className="text-sm font-semibold">Recent assisted applications</h3>
                  {assistedOrganisation.assistedIntakes.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">No assisted applications have been started in your authorised scope.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-border">
                      {assistedOrganisation.assistedIntakes.map((assisted) => {
                        const isExpired = assisted.status === 'expired'
                        const statusLabel = isExpired ? 'invitation expired' : assisted.status.replaceAll('_', ' ')
                        const canCancel = assistedOrganisation.capabilities.includes('assisted_intakes.create') &&
                          !isExpired && assisted.status === 'awaiting_customer'
                        const canResend = assistedOrganisation.capabilities.includes('assisted_intakes.create') &&
                          (assisted.status === 'awaiting_customer' || isExpired)
                        const cancelReason = assistedCancelReasons[assisted.id] ?? ''
                        return (
                          <div key={assisted.id} className="py-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <p className="text-sm font-semibold">{assisted.reference}</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {assisted.branchName} ({assisted.branchCode}) · {assisted.assetName || assisted.category} · {assisted.applicantType}
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Started {new Date(assisted.createdAt).toLocaleString()}
                                  {assisted.customerVerifiedAt ? ` · Customer verified ${new Date(assisted.customerVerifiedAt).toLocaleString()}` : ''}
                                  {assisted.submittedAt ? ` · Submitted ${new Date(assisted.submittedAt).toLocaleString()}` : ''}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-full border border-border px-2 py-1 text-xs capitalize text-muted-foreground">{statusLabel}</span>
                                {canResend && (
                                  <button
                                    type="button"
                                    disabled={assistedResendBusyId === assisted.id}
                                    onClick={() => void resendAssistedIntake(assistedOrganisation, assisted)}
                                    className="rounded-sm border border-gold/50 px-3 py-1.5 text-xs text-gold disabled:opacity-50"
                                  >{assistedResendBusyId === assisted.id ? 'Reissuing…' : 'Resend invitation'}</button>
                                )}
                              </div>
                            </div>
                            {canCancel && (
                              <div className="mt-3 flex flex-wrap items-end gap-2">
                                <label className="min-w-56 flex-1 text-xs text-muted-foreground">
                                  Cancellation reason
                                  <input
                                    value={cancelReason}
                                    maxLength={1000}
                                    onChange={(event) => setAssistedCancelReasons((current) => ({ ...current, [assisted.id]: event.target.value }))}
                                    className="mt-1 w-full rounded-sm border border-border bg-background px-3 py-2 text-sm text-foreground"
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={assistedCancelBusyId === assisted.id || cancelReason.trim().length < 10}
                                  onClick={() => void cancelAssistedIntake(assistedOrganisation, assisted)}
                                  className="rounded-sm border border-red-500/40 px-3 py-2 text-xs text-red-500 disabled:opacity-50"
                                >{assistedCancelBusyId === assisted.id ? 'Cancelling…' : 'Cancel intake'}</button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {selectedOrganisation?.capabilities.includes('members.invite') && (
              <section className="rounded-sm border border-border bg-card p-6">
                <h2 className="text-xl">Invite partner team member</h2>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Invitations are limited to roles and branches you are authorised to manage. A new invitee creates their own Oxford sign-in and accepts the invitation themselves.
                </p>
                <form onSubmit={(event) => void inviteMember(event)} className="mt-5 grid gap-4 md:grid-cols-2">
                  <label className="grid gap-2 text-sm">Organisation
                    <select value={inviteOrganisationId || selectedOrganisation.organisationId} onChange={(event) => {
                      setInviteOrganisationId(event.target.value)
                      setInviteBranchIds([])
                    }} className="rounded-sm border border-border bg-background px-3 py-2">
                      {organisations.filter((organisation) => organisation.capabilities.includes('members.invite')).map((organisation) => (
                        <option key={organisation.organisationId} value={organisation.organisationId}>
                          {organisation.tradingName || organisation.legalName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm">Invite role
                    <select value={effectiveInviteRole} onChange={(event) => setInviteRole(event.target.value as typeof inviteRole)} className="rounded-sm border border-border bg-background px-3 py-2">
                      {allowedInviteRoles.map((role) => <option key={role} value={role}>{role.replaceAll('_', ' ')}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-2 text-sm">Full name
                    <input required minLength={2} maxLength={120} value={inviteName} onChange={(event) => setInviteName(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                  </label>
                  <label className="grid gap-2 text-sm">Email address
                    <input required type="email" maxLength={254} value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} className="rounded-sm border border-border bg-background px-3 py-2" />
                  </label>
                  <div className="md:col-span-2">
                    <p className="text-sm font-medium">Branch access</p>
                    <p className="mt-1 text-xs text-muted-foreground">Choose at least one active branch. Branch managers can only select branches assigned to them.</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {selectedOrganisation.branches.map((branch) => (
                        <label key={branch.id} className="flex items-center gap-3 rounded-sm border border-border p-3 text-sm">
                          <input type="checkbox" checked={inviteBranchIds.includes(branch.id)} onChange={(event) => setInviteBranchIds((current) => event.target.checked
                            ? [...current, branch.id]
                            : current.filter((id) => id !== branch.id))} />
                          <span><strong>{branch.displayName}</strong><span className="mt-1 block text-xs text-muted-foreground">{branch.branchCode}{branch.city ? ` · ${branch.city}` : ''}</span></span>
                        </label>
                      ))}
                    </div>
                    {selectedOrganisation.branches.length === 0 && (
                      <p className="mt-3 text-sm text-muted-foreground">No active branches are available for assignment. Ask the Oxford office to add or reactivate a branch first.</p>
                    )}
                  </div>
                  <div className="md:col-span-2">
                    <button type="submit" disabled={inviteBusy || inviteBranchIds.length === 0 || !inviteName.trim() || !inviteEmail.trim()} className="rounded-sm bg-gold px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50">
                      {inviteBusy ? 'Sending invitation…' : 'Send member invitation'}
                    </button>
                  </div>
                </form>
              </section>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl">Your active memberships</h2>
              <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                {data.workspace.organisations.length} organisation{data.workspace.organisations.length === 1 ? '' : 's'}
              </span>
            </div>

            {data.workspace.organisations.map((organisation) => (
              <article key={organisation.membershipId} className="rounded-sm border border-border bg-card p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-gold">{organisation.organisationType.replaceAll('_', ' ')}</p>
                    <h3 className="mt-2 text-2xl">{organisation.tradingName || organisation.legalName}</h3>
                    {organisation.tradingName && <p className="mt-1 text-sm text-muted-foreground">{organisation.legalName}</p>}
                  </div>
                  <span className="rounded-full border border-border px-3 py-1 text-xs capitalize text-muted-foreground">
                    {organisation.role.replaceAll('_', ' ')}
                  </span>
                </div>

                <div className="mt-6 flex flex-wrap gap-3 text-sm text-muted-foreground">
                  <span>{organisation.branches.length} permitted active branch{organisation.branches.length === 1 ? '' : 'es'}</span>
                  <span>Membership version {organisation.membershipVersion}</span>
                </div>

                <div className="mt-5 border-t border-border pt-4">
                  <h4 className="text-sm font-semibold">Your branch access</h4>
                  {organisation.branches.length ? (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {organisation.branches.map((branch) => (
                        <div key={branch.id} className="rounded-sm border border-border p-4">
                          <p className="font-medium">{branch.displayName}</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {branch.branchCode}{branch.city ? ` · ${branch.city}` : ''}{branch.province ? ` · ${branch.province}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">
                      No active branches are assigned to this membership yet. Contact the Oxford office to review branch access.
                    </p>
                  )}
                </div>

                {organisation.capabilities.includes('members.view') && (
                  <div className="mt-5 border-t border-border pt-4">
                    <h4 className="text-sm font-semibold">Partner team members</h4>
                    {organisation.members.length ? (
                      <div className="mt-3 divide-y divide-border">
                        {organisation.members.map((member) => {
                          const canManage = (
                            organisation.capabilities.includes('members.manage') ||
                            organisation.capabilities.includes('members.manage_branch')
                          ) && member.userId !== data.workspace.userId && member.role !== 'organisation_admin'
                          const selectedBranchIds = memberBranchSelection[member.id] ?? member.branchIds
                          const memberReason = memberReasons[member.id] ?? ''
                          const memberBusy = memberBusyId === member.id

                          return (
                            <div key={member.id} className="py-4">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <p className="text-sm font-medium">{member.displayName || member.email}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">{member.email}</p>
                                  <p className="mt-1 text-xs capitalize text-muted-foreground">{member.role.replaceAll('_', ' ')}</p>
                                </div>
                                <div className="text-right">
                                  <span className="rounded-full border border-border px-2 py-1 text-xs capitalize text-muted-foreground">{member.status}</span>
                                  <p className="mt-2 max-w-xs text-xs text-muted-foreground">
                                    {member.branchIds.map((branchId) => organisation.branches.find((branch) => branch.id === branchId)?.branchCode).filter(Boolean).join(', ') || 'No active branch scope'}
                                  </p>
                                </div>
                              </div>

                              {canManage && (
                                <div className="mt-4 grid gap-3 rounded-sm border border-border bg-background/40 p-4">
                                  <label className="grid gap-2 text-xs text-muted-foreground">
                                    Reason for membership change (minimum 10 characters)
                                    <textarea
                                      rows={2}
                                      maxLength={1000}
                                      value={memberReason}
                                      onChange={(event) => setMemberReasons((current) => ({ ...current, [member.id]: event.target.value }))}
                                      className="rounded-sm border border-border bg-background px-3 py-2 text-sm text-foreground"
                                    />
                                  </label>

                                  {member.status === 'active' && (
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={memberBusy || memberReason.trim().length < 10}
                                        onClick={() => void manageMember(organisation, member, 'suspend')}
                                        className="rounded-sm border border-border px-3 py-2 text-xs disabled:opacity-50"
                                      >Suspend access</button>
                                      <button
                                        type="button"
                                        disabled={memberBusy || memberReason.trim().length < 10}
                                        onClick={() => void manageMember(organisation, member, 'revoke')}
                                        className="rounded-sm border border-red-500/40 px-3 py-2 text-xs text-red-500 disabled:opacity-50"
                                      >Revoke membership</button>
                                    </div>
                                  )}

                                  {member.status === 'suspended' && (
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={memberBusy || memberReason.trim().length < 10}
                                        onClick={() => void manageMember(organisation, member, 'reinstate')}
                                        className="rounded-sm bg-gold px-3 py-2 text-xs font-semibold text-black disabled:opacity-50"
                                      >Reinstate access</button>
                                      <button
                                        type="button"
                                        disabled={memberBusy || memberReason.trim().length < 10}
                                        onClick={() => void manageMember(organisation, member, 'revoke')}
                                        className="rounded-sm border border-red-500/40 px-3 py-2 text-xs text-red-500 disabled:opacity-50"
                                      >Revoke membership</button>
                                    </div>
                                  )}

                                  {member.status === 'invited' && (
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={memberBusy || memberReason.trim().length < 10}
                                        onClick={() => void manageMember(organisation, member, 'revoke')}
                                        className="rounded-sm border border-red-500/40 px-3 py-2 text-xs text-red-500 disabled:opacity-50"
                                      >Cancel invitation</button>
                                    </div>
                                  )}

                                  {member.status === 'active' && (
                                    <div className="border-t border-border pt-3">
                                      <p className="text-xs font-semibold">Change branch access</p>
                                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                        {organisation.branches.map((branch) => (
                                          <label key={branch.id} className="flex items-center gap-2 rounded-sm border border-border p-2 text-xs">
                                            <input
                                              type="checkbox"
                                              checked={selectedBranchIds.includes(branch.id)}
                                              onChange={(event) => setMemberBranchSelection((current) => ({
                                                ...current,
                                                [member.id]: event.target.checked
                                                  ? [...selectedBranchIds, branch.id]
                                                  : selectedBranchIds.filter((id) => id !== branch.id),
                                              }))}
                                            />
                                            <span>{branch.displayName} <span className="text-muted-foreground">({branch.branchCode})</span></span>
                                          </label>
                                        ))}
                                      </div>
                                      <button
                                        type="button"
                                        disabled={memberBusy || memberReason.trim().length < 10 || selectedBranchIds.length === 0}
                                        onClick={() => void manageMember(organisation, member, 'change_branches')}
                                        className="mt-3 rounded-sm border border-gold/50 px-3 py-2 text-xs font-semibold text-gold disabled:opacity-50"
                                      >Save branch access</button>
                                    </div>
                                  )}

                                  {memberBusy && <p role="status" className="text-xs text-muted-foreground">Updating membership…</p>}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">No current partner members are recorded for your permitted scope.</p>
                    )}
                  </div>
                )}

                <div className="mt-5 border-t border-border pt-4">
                  <h4 className="text-sm font-semibold">Available workspace areas</h4>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Your role controls organisation, branch, member, referral, assisted-intake and payout access. Private customer documents and lender-decision permissions are not part of partner access.
                  </p>
                </div>
              </article>
            ))}
          </section>
        )}

        <p className="text-xs leading-5 text-muted-foreground">
          Oxford Business Group is a finance intermediary, not a bank or lender. Finance decisions are made by finance providers. Your access is checked against current organisation, membership and branch status on each protected request.
        </p>
      </div>
    </SiteLayout>
  )
}
