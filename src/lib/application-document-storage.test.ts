import { describe, expect, it } from 'vitest'
import { applicationDocumentStoragePath, applicationPackStoragePath, documentStorageCategory } from './application-document-storage'

describe('opaque application document storage keys', () => {
  it('uses only an internal application ID, category and random object ID', () => {
    expect(applicationDocumentStoragePath({
      applicationId: '123e4567-e89b-12d3-a456-426614174000',
      objectId: '123e4567-e89b-12d3-a456-426614174001',
      documentType: 'id',
      extension: 'pdf',
    })).toBe('applications/123e4567-e89b-12d3-a456-426614174000/identity/123e4567-e89b-12d3-a456-426614174001.pdf')
  })

  it('does not accept applicant names, application references or submitted filenames as path inputs', () => {
    const input = {
      applicationId: '123e4567-e89b-12d3-a456-426614174000',
      objectId: '123e4567-e89b-12d3-a456-426614174001',
      documentType: 'quote',
      extension: 'png' as const,
    }
    const path = applicationDocumentStoragePath(input)
    for (const sensitiveValue of ['Ada Lovelace', 'Oxford Trading', 'OBG-261111-ABC123', 'ada@example.com', '9001015009087', 'passport-scan.png']) {
      expect(path).not.toContain(sensitiveValue)
    }
  })

  it('maps supported document types to stable storage categories', () => {
    expect(documentStorageCategory('id')).toBe('identity')
    expect(documentStorageCategory('directors-id')).toBe('identity')
    expect(documentStorageCategory('address')).toBe('proof-of-address')
    expect(documentStorageCategory('bank')).toBe('income-bank-statements')
    expect(documentStorageCategory('cipc')).toBe('business-documents')
    expect(documentStorageCategory('quote')).toBe('quotations')
    expect(documentStorageCategory('motivation')).toBe('additional-documents')
    expect(documentStorageCategory('unexpected')).toBe('additional-documents')
  })

  it('rejects malformed internal identifiers', () => {
    expect(() => applicationDocumentStoragePath({
      applicationId: 'not-an-id', objectId: '123e4567-e89b-12d3-a456-426614174001',
      documentType: 'id', extension: 'pdf',
    })).toThrow()
    expect(() => applicationDocumentStoragePath({
      applicationId: '123e4567-e89b-12d3-a456-426614174000', objectId: '../customer-name',
      documentType: 'id', extension: 'pdf',
    })).toThrow()
  })
})


describe('opaque generated application pack storage keys', () => {
  it('uses only internal UUIDs and a dedicated pack folder', () => {
    expect(applicationPackStoragePath({
      applicationId: '123e4567-e89b-12d3-a456-426614174000',
      objectId: '123e4567-e89b-12d3-a456-426614174002',
    })).toBe('applications/123e4567-e89b-12d3-a456-426614174000/application-packs/123e4567-e89b-12d3-a456-426614174002.pdf')
  })

  it('rejects malformed identifiers', () => {
    expect(() => applicationPackStoragePath({ applicationId: 'not-an-id', objectId: '123e4567-e89b-12d3-a456-426614174002' })).toThrow()
    expect(() => applicationPackStoragePath({ applicationId: '123e4567-e89b-12d3-a456-426614174000', objectId: '../customer-name' })).toThrow()
  })
})
