import { describe, expect, it } from 'vitest'
import { getApprovedOfficeIntakeOrigin } from './office-intake-validation'

const previewUrl = 'https://work-v3-cloudflare-native-auth-oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/invitation'
const productionUrl = 'https://finance.oxfordbusinessgroup.co.za/invitation'

describe('Office applicant invitation origin', () => {
  it('accepts only the approved Cloudflare Preview host when enabled', () => {
    expect(getApprovedOfficeIntakeOrigin({ context: 'cloudflare-preview', requestUrl: previewUrl, applicationsEnabled: 'true' }))
      .toBe('https://work-v3-cloudflare-native-auth-oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev')
  })

  it('accepts the canonical production host only in production context when enabled', () => {
    expect(getApprovedOfficeIntakeOrigin({ context: 'cloudflare-production', requestUrl: productionUrl, applicationsEnabled: 'true' }))
      .toBe('https://finance.oxfordbusinessgroup.co.za')
  })

  it('rejects Netlify, unrelated, stale, disabled, HTTP and mismatched contexts', () => {
    for (const input of [
      { context: 'deploy-preview', requestUrl: 'https://deploy-preview-2--oxford-finance-hub-v3.netlify.app/', applicationsEnabled: 'true' },
      { context: 'cloudflare-preview', requestUrl: 'https://attacker.example/', applicationsEnabled: 'true' },
      { context: 'cloudflare-preview', requestUrl: 'https://oxford-finance-hub-v3-preview.oxfordbusinessgroup.workers.dev/', applicationsEnabled: 'true' },
      { context: 'cloudflare-preview', requestUrl: previewUrl, applicationsEnabled: 'false' },
      { context: 'cloudflare-production', requestUrl: previewUrl, applicationsEnabled: 'true' },
      { context: 'cloudflare-preview', requestUrl: previewUrl.replace('https:', 'http:'), applicationsEnabled: 'true' },
    ]) expect(() => getApprovedOfficeIntakeOrigin(input)).toThrow()
  })
})
