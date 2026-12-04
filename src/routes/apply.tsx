import { createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { getServerEnv } from '@/lib/server-runtime-env'
import { getRequest } from '@tanstack/react-start/server'
import { isApplicationProcessingEnabled } from '@/lib/document-storage-security'
import { PageHero } from '@/components/site/PageHero'
import { PreviewNotice } from '@/components/site/PreviewNotice'
import { SiteLayout } from '@/components/site/SiteLayout'
import { ApplicationWizard } from '@/components/application/ApplicationWizard'
import type { ApplicantType, FinanceCategoryId } from '@/lib/finance-config'

interface ApplySearch {
  type?: ApplicantType
  category?: FinanceCategoryId
  /** Partner referral code from a referral link — prefilled and locked in the wizard. */
  ref?: string
  draft?: string
  application?: string
}

const types = ['individual', 'business'] as const
const categories = ['vehicle', 'equipment', 'commercial-asset', 'other'] as const

function validateSearch(search: Record<string, unknown>): ApplySearch {
  const type = types.find((t) => t === search.type)
  const category = categories.find((c) => c === search.category)
  const rawRef = typeof search.ref === 'string' ? search.ref.trim().toUpperCase() : undefined
  const ref = rawRef && /^[A-Z0-9-]{3,40}$/.test(rawRef) ? rawRef : undefined
  const rawDraft = typeof search.draft === 'string' ? search.draft : undefined
  const draft = rawDraft && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawDraft) ? rawDraft : undefined
  const rawApplication = typeof search.application === 'string' ? search.application : undefined
  const application = rawApplication && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawApplication) ? rawApplication : undefined
  return { type, category, ref, draft, application }
}

const getApplyAccess = createServerFn({ method: 'GET' }).handler(async () => {
  const context = getServerEnv('CONTEXT')
  const applicationsEnabled = isApplicationProcessingEnabled({
    requestUrl: getRequest().url,
    context,
    applicationsEnabled: getServerEnv('OXFORD_APPLICATIONS_ENABLED'),
    piiEncryptionConfigured: Boolean(getServerEnv('OXFORD_PII_ENCRYPTION_KEY')),
  })
  return { applicationsEnabled, previewMode: context === 'cloudflare-preview' }
})

export const Route = createFileRoute('/apply')({
  validateSearch,
  loader: () => getApplyAccess(),
  head: () => ({ meta: [{ title: 'Apply for finance | Oxford Finance Hub' }, { name: 'robots', content: 'noindex,follow' }] }),
  component: ApplyPage,
})

function ApplyPage() {
  const { draft, application, type, category, ref } = Route.useSearch()
  const { applicationsEnabled, previewMode } = Route.useLoaderData()
  const intro = applicationsEnabled
    ? previewMode
      ? 'A guided test application for individuals and businesses. Use synthetic information and dummy documents only in this isolated preview.'
      : 'Complete a secure finance application for an individual or business. Sign in to save your progress and submit your request.'
    : 'Online applications are temporarily unavailable. Please contact Oxford Finance Hub for assistance.'

  return (
    <SiteLayout>
      <PageHero
        eyebrow="Finance application"
        title={<>Apply for <span className="text-gold-gradient italic">finance</span></>}
        intro={intro}
        image="hero.png"
      />
      <div className="mx-auto max-w-content px-4 py-14 sm:px-6">
        {applicationsEnabled ? (
          <>
            {previewMode ? (
              <PreviewNotice className="mb-10">
                Preview testing only. Use synthetic test information. Do not enter real identity, banking, personal or financial information. Submissions are stored only in the isolated preview environment. Document uploads remain governed by the Preview security settings.
              </PreviewNotice>
            ) : null}
            {application ? (
              <ApplicationWizard initialApplicationId={application} />
            ) : draft ? (
              <ApplicationWizard initialDraftId={draft} />
            ) : (
              <ApplicationWizard initialType={type} initialCategory={category} referralFromLink={ref} />
            )}
          </>
        ) : (
          <>
            <PreviewNotice className="mb-10">
              Online applications and document uploads are temporarily unavailable. Please contact Oxford Finance Hub for assistance. Do not email identity documents, bank statements or other sensitive financial information.
            </PreviewNotice>
            <div className="rounded-sm border border-border bg-card p-8 sm:p-10" role="status" aria-live="polite">
              <p className="eyebrow">Applications temporarily paused</p>
              <h2 className="mt-3 text-2xl font-medium">Online applications are not currently available.</h2>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-muted-foreground">
                Please contact Oxford Finance Hub for assistance. No application or document can be submitted through this page while the service is unavailable.
              </p>
            </div>
          </>
        )}
      </div>
    </SiteLayout>
  )
}
