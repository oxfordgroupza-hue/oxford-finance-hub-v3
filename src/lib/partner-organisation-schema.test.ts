import { describe, expect, it } from 'vitest'
import { getTableName } from 'drizzle-orm'
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core'
import {
  applicationIntakes,
  partnerAssistedSessionEvents,
  partnerAssistedSessions,
  partnerBranches,
  partnerInvitationBranches,
  partnerInvitations,
  partnerMembershipBranches,
  partnerMemberships,
  partnerOrganisations,
  partnerRegistrations,
  referrals,
  settlementRecords,
} from '../../db/schema'

const dialect = new PgDialect()
const config = (table: Parameters<typeof getTableConfig>[0]) => getTableConfig(table as never)
const columnNames = (table: Parameters<typeof getTableConfig>[0]) => config(table).columns.map((column) => column.name)

function foreignKeySignatures(table: Parameters<typeof getTableConfig>[0]) {
  return config(table).foreignKeys.map((foreignKey) => {
    const reference = foreignKey.reference()
    return {
      name: foreignKey.getName(),
      localColumns: reference.columns.map((column) => column.name),
      foreignTable: getTableName(reference.foreignTable),
      foreignColumns: reference.foreignColumns.map((column) => column.name),
    }
  })
}

function checkNames(table: Parameters<typeof getTableConfig>[0]) {
  return config(table).checks.map((check) => check.name)
}

describe('partner organisation schema', () => {
  it('defines the eight additive organisation, branch, membership, invitation and assisted-session tables', () => {
    expect(getTableName(partnerOrganisations)).toBe('partner_organisations')
    expect(getTableName(partnerBranches)).toBe('partner_branches')
    expect(getTableName(partnerMemberships)).toBe('partner_memberships')
    expect(getTableName(partnerMembershipBranches)).toBe('partner_membership_branches')
    expect(getTableName(partnerInvitations)).toBe('partner_invitations')
    expect(getTableName(partnerInvitationBranches)).toBe('partner_invitation_branches')
    expect(getTableName(partnerAssistedSessions)).toBe('partner_assisted_sessions')
    expect(getTableName(partnerAssistedSessionEvents)).toBe('partner_assisted_session_events')
  })

  it('constrains organisation lifecycle transitions and registration identifiers', () => {
    expect(checkNames(partnerBranches)).toEqual(expect.arrayContaining([
      'partner_branches_status_check',
      'partner_branches_version_check',
      'partner_branches_suspension_state_check',
      'partner_branches_closed_state_check',
    ]))
    expect(checkNames(partnerOrganisations)).toEqual(expect.arrayContaining([
      'partner_organisations_type_check',
      'partner_organisations_status_check',
      'partner_organisations_version_check',
      'partner_organisations_legal_name_check',
      'partner_organisations_approved_state_check',
      'partner_organisations_suspended_state_check',
      'partner_organisations_declined_state_check',
      'partner_organisations_closed_state_check',
    ]))
    const registrationIndex = config(partnerOrganisations).indexes.find(
      (index) => index.config.name === 'partner_organisations_registration_number_ci_uq',
    )
    expect(registrationIndex?.config.unique).toBe(true)
    expect(registrationIndex?.config.where).toBeDefined()
  })

  it('supports multiple branches and multiple organisations without a global branch or membership role shortcut', () => {
    expect(columnNames(partnerBranches)).toEqual(expect.arrayContaining([
      'organisation_id',
      'branch_code',
      'display_name',
      'status',
    ]))
    expect(columnNames(partnerMemberships)).toEqual(expect.arrayContaining([
      'organisation_id',
      'user_id',
      'role',
      'status',
      'version',
    ]))
  })

  it('makes branch codes unique case-insensitively within each organisation', () => {
    const indexes = config(partnerBranches).indexes
    const branchCodeIndex = indexes.find((index) => index.config.name === 'partner_branches_organisation_code_ci_uq')
    expect(branchCodeIndex?.config.unique).toBe(true)
    expect(dialect.sqlToQuery(branchCodeIndex!.config.columns[1] as never).sql).toContain('lower(btrim')
  })

  it('uses composite foreign keys to keep membership branch grants inside one organisation', () => {
    const signatures = foreignKeySignatures(partnerMembershipBranches)
    expect(signatures).toEqual(expect.arrayContaining([
      expect.objectContaining({
        localColumns: ['organisation_id', 'membership_id'],
        foreignTable: 'partner_memberships',
        foreignColumns: ['organisation_id', 'id'],
      }),
      expect.objectContaining({
        localColumns: ['organisation_id', 'branch_id'],
        foreignTable: 'partner_branches',
        foreignColumns: ['organisation_id', 'id'],
      }),
    ]))
  })

  it('uses composite foreign keys to keep invitation branch scope inside one organisation', () => {
    const signatures = foreignKeySignatures(partnerInvitationBranches)
    expect(signatures).toEqual(expect.arrayContaining([
      expect.objectContaining({
        localColumns: ['organisation_id', 'invitation_id'],
        foreignTable: 'partner_invitations',
        foreignColumns: ['organisation_id', 'id'],
      }),
      expect.objectContaining({
        localColumns: ['organisation_id', 'branch_id'],
        foreignTable: 'partner_branches',
        foreignColumns: ['organisation_id', 'id'],
      }),
    ]))
  })

  it('binds the invitation to one exact membership user and that same user’s auth challenge', () => {
    const signatures = foreignKeySignatures(partnerInvitations)
    expect(signatures).toEqual(expect.arrayContaining([
      expect.objectContaining({
        localColumns: ['organisation_id', 'membership_id', 'invited_user_id'],
        foreignTable: 'partner_memberships',
        foreignColumns: ['organisation_id', 'id', 'user_id'],
      }),
      expect.objectContaining({
        localColumns: ['invited_user_id', 'auth_challenge_id'],
        foreignTable: 'auth_challenges',
        foreignColumns: ['user_id', 'id'],
      }),
    ]))
    expect(columnNames(partnerInvitations)).toEqual(expect.arrayContaining(['invited_user_id', 'auth_challenge_id', 'provider_message_id']))
    expect(columnNames(partnerInvitations)).not.toContain('token')
    expect(columnNames(partnerInvitations)).not.toContain('bearer_token')
  })

  it('retains legacy partner registration and referral ownership fields', () => {
    expect(columnNames(partnerRegistrations)).toEqual(expect.arrayContaining([
      'id',
      'user_id',
      'organisation_id',
      'business_name',
      'status',
      'referral_code',
    ]))
    expect(columnNames(referrals)).toEqual(expect.arrayContaining([
      'partner_user_id',
      'organisation_id',
      'branch_id',
      'agent_user_id',
      'code',
    ]))
  })

  it('prevents duplicate open partner-assisted intakes for the same organisation and email fingerprint', () => {
    const index = config(applicationIntakes).indexes.find(
      (candidate) => candidate.config.name === 'application_intakes_partner_open_email_uq',
    )
    expect(index?.config.unique).toBe(true)
    const organisationIntakeIndex = config(applicationIntakes).indexes.find(
      (candidate) => candidate.config.name === 'application_intakes_partner_organisation_id_uq',
    )
    expect(organisationIntakeIndex?.config.unique).toBe(true)
    expect(dialect.sqlToQuery(index!.config.where as never).sql).toContain('claimed_at')
    expect(dialect.sqlToQuery(index!.config.where as never).sql).toContain('revoked_at')
  })

  it('keeps assisted intake legacy registration linkage and adds nullable organisation attribution', () => {
    expect(columnNames(applicationIntakes)).toEqual(expect.arrayContaining([
      'partner_registration_id',
      'partner_organisation_id',
      'partner_branch_id',
      'partner_agent_user_id',
      'creator_user_id',
    ]))
    const columns = config(applicationIntakes).columns
    expect(columns.find((column) => column.name === 'partner_organisation_id')?.notNull).toBe(false)
    expect(columns.find((column) => column.name === 'partner_branch_id')?.notNull).toBe(false)
  })

  it('keeps settlement partner attribution snapshots separate from mutable organisation labels', () => {
    expect(columnNames(settlementRecords)).toEqual(expect.arrayContaining([
      'partner_registration_id',
      'partner_user_id',
      'partner_organisation_id',
      'partner_branch_id',
      'partner_agent_user_id',
      'partner_organisation_name_snapshot',
      'partner_branch_code_snapshot',
      'partner_agent_name_snapshot',
      'partner_business_name_snapshot',
    ]))
    expect(checkNames(settlementRecords)).toEqual(expect.arrayContaining([
      'settlement_records_partner_branch_consistency_check',
      'settlement_records_partner_organisation_snapshot_check',
      'settlement_records_partner_branch_snapshot_check',
    ]))
  })

  it('allows a revoked membership to be replaced while preventing duplicate current memberships', () => {
    const indexes = config(partnerMemberships).indexes
    const membershipIndex = indexes.find((index) => index.config.name === 'partner_memberships_organisation_user_uq')
    expect(membershipIndex?.config.unique).toBe(true)
    expect(dialect.sqlToQuery(membershipIndex!.config.where as never).sql).toContain("<> 'revoked'")
  })

  it('requires a revocation actor, timestamp and reason for every closed branch grant', () => {
    expect(checkNames(partnerMembershipBranches)).toContain('partner_membership_branches_revocation_check')
    expect(columnNames(partnerMembershipBranches)).toContain('revocation_reason')
  })

  it('keeps one active branch assignment per membership/branch while retaining revoked rows', () => {
    const indexes = config(partnerMembershipBranches).indexes
    const activeIndex = indexes.find((index) => index.config.name === 'partner_membership_branches_active_uq')
    expect(activeIndex?.config.unique).toBe(true)
    expect(activeIndex?.config.where).toBeDefined()
    expect(dialect.sqlToQuery(activeIndex!.config.where as never).sql).toContain('revoked_at')
  })

  it('requires verified customer identity and customer submission evidence on assisted sessions', () => {
    expect(checkNames(partnerAssistedSessions)).toEqual(expect.arrayContaining([
      'partner_assisted_sessions_status_check',
      'partner_assisted_sessions_verification_method_check',
      'partner_assisted_sessions_customer_identity_check',
      'partner_assisted_sessions_application_check',
      'partner_assisted_sessions_submission_check',
      'partner_assisted_sessions_expiry_check',
      'partner_assisted_sessions_cancellation_check',
      'partner_assisted_sessions_version_check',
    ]))
    expect(columnNames(partnerAssistedSessions)).toEqual(expect.arrayContaining([
      'organisation_id',
      'branch_id',
      'membership_id',
      'agent_user_id',
      'intake_id',
      'customer_user_id',
      'customer_id',
      'application_id',
      'customer_verified_at',
      'customer_confirmed_at',
      'submitted_at',
      'expires_at',
      'version',
    ]))
    const indexes = config(partnerAssistedSessions).indexes
    expect(indexes.find((index) => index.config.name === 'partner_assisted_sessions_intake_uq')?.config.unique).toBe(true)
    expect(indexes.find((index) => index.config.name === 'partner_assisted_sessions_application_uq')?.config.unique).toBe(true)
  })

  it('records assisted-session events with a constrained actor and event type', () => {
    expect(checkNames(partnerAssistedSessionEvents)).toEqual(expect.arrayContaining([
      'partner_assisted_session_events_type_check',
      'partner_assisted_session_events_actor_check',
    ]))
    const eventTypeCheck = config(partnerAssistedSessionEvents).checks.find((check) => check.name === 'partner_assisted_session_events_type_check')
    expect(dialect.sqlToQuery(eventTypeCheck!.value as never).sql).toContain('invitation_sent')
    const actorUserForeignKey = config(partnerAssistedSessionEvents).foreignKeys.find((foreignKey) =>
      foreignKey.reference().columns.some((column) => column.name === 'actor_user_id'),
    )
    expect(actorUserForeignKey?.onDelete).toBe('restrict')
    const immutableActorFields = [
      [partnerOrganisations, 'approved_by'], [partnerOrganisations, 'suspended_by'], [partnerOrganisations, 'declined_by'], [partnerOrganisations, 'closed_by'],
      [partnerBranches, 'suspended_by'], [partnerBranches, 'closed_by'],
      [partnerMemberships, 'invited_by'], [partnerMemberships, 'activated_by'], [partnerMemberships, 'suspended_by'], [partnerMemberships, 'revoked_by'],
      [partnerMembershipBranches, 'revoked_by'], [partnerInvitations, 'revoked_by'], [partnerAssistedSessions, 'cancelled_by'],
    ] as const
    for (const [table, field] of immutableActorFields) {
      const foreignKey = config(table).foreignKeys.find((candidate) =>
        candidate.reference().columns.some((column) => column.name === field),
      )
      expect(foreignKey?.onDelete).toBe('restrict')
    }
    expect(columnNames(partnerAssistedSessionEvents)).toEqual(expect.arrayContaining([
      'session_id',
      'organisation_id',
      'actor_type',
      'actor_user_id',
      'details',
      'ip_address',
      'user_agent',
      'occurred_at',
    ]))
  })

  it('records membership roles and invitation states as constrained values', () => {
    expect(checkNames(partnerMemberships)).toEqual(expect.arrayContaining([
      'partner_memberships_role_check',
      'partner_memberships_status_check',
      'partner_memberships_invited_actor_check',
      'partner_memberships_active_timestamp_check',
      'partner_memberships_suspension_timestamp_check',
      'partner_memberships_revocation_timestamp_check',
    ]))
    expect(checkNames(partnerInvitations)).toEqual(expect.arrayContaining([
      'partner_invitations_role_check',
      'partner_invitations_status_check',
      'partner_invitations_delivery_status_check',
      'partner_invitations_acceptance_check',
      'partner_invitations_sent_timestamp_check',
      'partner_invitations_delivery_timestamp_check',
      'partner_invitations_revocation_timestamp_check',
    ]))
  })
})
