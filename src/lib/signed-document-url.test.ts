import { describe, expect, it } from 'vitest'
import { resolveTrustedDocumentSignedUrl } from './signed-document-url'

const projectUrl = 'https://example-project.supabase.co'
const bucket = 'oxford-customer-documents'

describe('trusted signed document URLs', () => {
  it('resolves relative signed paths to the configured project origin', () => {
    expect(resolveTrustedDocumentSignedUrl({ projectUrl, bucket, signedUrl: '/object/sign/oxford-customer-documents/applications/a/b.pdf?token=secret' }))
      .toBe('https://example-project.supabase.co/storage/v1/object/sign/oxford-customer-documents/applications/a/b.pdf?token=secret')
  })
  it('accepts absolute HTTPS URLs only on the configured project origin', () => {
    expect(resolveTrustedDocumentSignedUrl({ projectUrl, bucket, signedUrl: 'https://example-project.supabase.co/storage/v1/object/sign/oxford-customer-documents/a.pdf?token=secret' }))
      .toContain('https://example-project.supabase.co/')
  })
  it.each([
    'https://attacker.example/storage/v1/object/sign/oxford-customer-documents/a.pdf?token=x',
    'http://example-project.supabase.co/storage/v1/object/sign/oxford-customer-documents/a.pdf?token=x',
    'https://user:pass@example-project.supabase.co/storage/v1/object/sign/oxford-customer-documents/a.pdf?token=x',
    '/object/sign/another-bucket/a.pdf?token=x',
    '/object/sign/oxford-customer-documents/a.pdf',
  ])('rejects untrusted or malformed URL: %s', (signedUrl) => {
    expect(() => resolveTrustedDocumentSignedUrl({ projectUrl, bucket, signedUrl })).toThrow()
  })
})
