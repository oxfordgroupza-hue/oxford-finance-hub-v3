import { describe, expect, it } from 'vitest'
import {
  applicantStoragePrefix,
  draftDocumentFinalizationPath,
  isOwnedDraftDocumentStoragePath,
  applicationDocumentStoragePath,
  documentStorageCategory,
  BUSINESS_DOCUMENT_FOLDERS,
  INDIVIDUAL_DOCUMENT_FOLDERS,
  sanitizeStorageFolderName,
} from './application-document-storage'

describe('application document storage layout', () => {
  it('creates separate Individual and Business applicant folders with references', () => {
    expect(applicantStoragePrefix({ applicantType: 'individual', applicantName: 'Ada Lovelace', applicationReference: 'OBG-261111-ABC123' }))
      .toBe('Individual/Ada Lovelace - OBG-261111-ABC123')
    expect(applicantStoragePrefix({ applicantType: 'business', applicantName: 'Oxford Trading (Pty) Ltd', applicationReference: 'OBG-261111-XYZ789' }))
      .toBe('Business/Oxford Trading (Pty) Ltd - OBG-261111-XYZ789')
  })

  it('maps uploaded checklist items into the required folders', () => {
    expect(documentStorageCategory('id')).toBe('identity')
    expect(documentStorageCategory('directors-id')).toBe('identity')
    expect(documentStorageCategory('address')).toBe('proof-of-address')
    expect(documentStorageCategory('bank')).toBe('income-bank-statements')
    expect(documentStorageCategory('cipc')).toBe('business-documents')
    expect(documentStorageCategory('quote')).toBe('quotations')
    expect(documentStorageCategory('motivation')).toBe('additional-documents')
    expect(documentStorageCategory('unexpected')).toBe('additional-documents')
  })

  it('includes the requested folder set for each applicant type', () => {
    expect(INDIVIDUAL_DOCUMENT_FOLDERS).toContain('application-pdf')
    expect(INDIVIDUAL_DOCUMENT_FOLDERS).not.toContain('business-documents')
    expect(BUSINESS_DOCUMENT_FOLDERS).toContain('business-documents')
  })

  it('removes path traversal and unsafe filename characters', () => {
    expect(sanitizeStorageFolderName('../../Ada/../Lovelace')).toBe('Ada Lovelace')
    expect(applicationDocumentStoragePath({
      applicantType: 'individual', applicantName: 'Ada Lovelace', applicationReference: 'OBG-123',
      documentType: 'id', fileName: '../../identity scan.pdf',
    })).toBe('Individual/Ada Lovelace - OBG-123/identity/identity-scan.pdf')
  })
})


describe('draft document storage finalisation', () => {
  const customerId = '11111111-1111-4111-8111-111111111111'
  const draftId = '22222222-2222-4222-8222-222222222222'
  const checksum = 'a'.repeat(64)

  it('accepts only paths inside the exact customer and draft namespace', () => {
    expect(isOwnedDraftDocumentStoragePath(`drafts/${customerId}/${draftId}/id-${checksum.slice(0, 24)}.pdf`, customerId, draftId)).toBe(true)
    expect(isOwnedDraftDocumentStoragePath(`drafts/33333333-3333-4333-8333-333333333333/${draftId}/id.pdf`, customerId, draftId)).toBe(false)
    expect(isOwnedDraftDocumentStoragePath(`drafts/${customerId}/44444444-4444-4444-8444-444444444444/id.pdf`, customerId, draftId)).toBe(false)
    expect(isOwnedDraftDocumentStoragePath(`drafts/${customerId}/${draftId}/../other/id.pdf`, customerId, draftId)).toBe(false)
    expect(isOwnedDraftDocumentStoragePath(`drafts/${customerId}/${draftId}/`, customerId, draftId)).toBe(false)
  })

  it('builds a deterministic private individual folder using the application reference', () => {
    expect(draftDocumentFinalizationPath({
      applicantType: 'individual', applicantName: 'Jane Doe', applicationReference: 'OXFH123456',
      documentType: 'id', mimeType: 'application/pdf', checksum,
    })).toBe(`Individual/Jane Doe - OXFH123456/identity/id-${checksum.slice(0, 24)}.pdf`)
  })

  it('builds a business folder and keeps the document category', () => {
    expect(draftDocumentFinalizationPath({
      applicantType: 'business', applicantName: 'Example Trading (Pty) Ltd', applicationReference: 'OXFH654321',
      documentType: 'cipc', mimeType: 'image/png', checksum,
    })).toBe(`Business/Example Trading (Pty) Ltd - OXFH654321/business-documents/cipc-${checksum.slice(0, 24)}.png`)
  })

  it('rejects unapproved MIME types and malformed checksums', () => {
    expect(() => draftDocumentFinalizationPath({ applicantType: 'individual', applicantName: 'Jane Doe', applicationReference: 'OXFH123456', documentType: 'id', mimeType: 'text/plain', checksum })).toThrow()
    expect(() => draftDocumentFinalizationPath({ applicantType: 'individual', applicantName: 'Jane Doe', applicationReference: 'OXFH123456', documentType: 'id', mimeType: 'application/pdf', checksum: 'bad' })).toThrow()
  })
})
