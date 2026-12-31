const CATEGORY_BY_DOCUMENT_TYPE: Record<string, string> = {
  id: 'identity',
  'directors-id': 'identity',
  licence: 'identity',
  address: 'proof-of-address',
  payslips: 'income-bank-statements',
  bank: 'income-bank-statements',
  income: 'income-bank-statements',
  cipc: 'business-documents',
  afs: 'business-documents',
  resolution: 'business-documents',
  quote: 'quotations',
  contracts: 'additional-documents',
  motivation: 'additional-documents',
}

export function documentStorageCategory(documentType: string): string {
  return CATEGORY_BY_DOCUMENT_TYPE[documentType] ?? 'additional-documents'
}

/**
 * Build an opaque, server-generated object key.
 * Application UUIDs are internal identifiers; applicant names, references,
 * emails, ID numbers and browser-supplied filenames never enter the key.
 * objectId must be freshly generated for each upload attempt so a stale worker
 * can only clean up its own object.
 */
export function applicationDocumentStoragePath(input: {
  applicationId: string
  objectId: string
  documentType: string
  extension: 'pdf' | 'jpg' | 'png'
}): string {
  if (!/^[0-9a-f-]{36}$/i.test(input.applicationId)) throw new Error('A valid application ID is required for document storage.')
  if (!/^[0-9a-f-]{36}$/i.test(input.objectId)) throw new Error('A valid opaque object ID is required for document storage.')
  return `applications/${input.applicationId}/${documentStorageCategory(input.documentType)}/${input.objectId}.${input.extension}`
}


/** Opaque path for a generated pack; never includes applicant identity or reference data. */
export function applicationPackStoragePath(input: { applicationId: string; objectId: string }): string {
  if (!/^[0-9a-f-]{36}$/i.test(input.applicationId)) throw new Error('A valid application ID is required for document storage.')
  if (!/^[0-9a-f-]{36}$/i.test(input.objectId)) throw new Error('A valid opaque object ID is required for document storage.')
  return `applications/${input.applicationId}/application-packs/${input.objectId}.pdf`
}
