import { describe, expect, it, vi } from 'vitest'
import { finalizeDraftDocumentStorage, type DraftDocumentFinalizationDependencies } from './application-document-finalization'

const input = {
  sourcePath: 'drafts/customer-1/draft-1/id-a1.pdf',
  destinationPath: 'Individual/Jane Doe - OXFH123456/identity/id-a1.pdf',
  expectedSize: 1024,
  expectedMimeType: 'application/pdf',
}
const verified = { size: 1024, contentType: 'application/pdf' }

function dependencies(overrides: Partial<DraftDocumentFinalizationDependencies> = {}) {
  return {
    head: vi.fn(async (path: string) => path === input.sourcePath ? verified : null),
    copy: vi.fn(async () => undefined),
    updateDatabasePath: vi.fn(async () => undefined),
    deleteSource: vi.fn(async () => undefined),
    ...overrides,
  }
}

describe('idempotent draft document finalisation', () => {
  it('copies and verifies the destination before committing the path and deleting the source', async () => {
    const events: string[] = []
    let destinationExists = false
    const deps = dependencies({
      head: vi.fn(async (path: string) => { events.push(`head:${path}`); return path === input.sourcePath ? verified : destinationExists ? verified : null }),
      copy: vi.fn(async () => { events.push('copy'); destinationExists = true }),
      updateDatabasePath: vi.fn(async () => { events.push('database') }),
      deleteSource: vi.fn(async () => { events.push('delete') }),
    })
    const result = await finalizeDraftDocumentStorage(input, deps)
    expect(result).toEqual({ finalized: true, cleanupPending: false })
    expect(events.indexOf('copy')).toBeLessThan(events.indexOf('database'))
    expect(events.indexOf('database')).toBeLessThan(events.indexOf('delete'))
  })

  it('reuses an already-copied destination after a previous interrupted attempt', async () => {
    const deps = dependencies({ head: vi.fn(async () => verified) })
    await finalizeDraftDocumentStorage(input, deps)
    expect(deps.copy).not.toHaveBeenCalled()
    expect(deps.updateDatabasePath).toHaveBeenCalledOnce()
    expect(deps.deleteSource).toHaveBeenCalledOnce()
  })

  it('recovers after copy succeeds but the database update fails', async () => {
    let destinationExists = false
    const deps = dependencies({
      head: vi.fn(async (path: string) => path === input.sourcePath ? verified : destinationExists ? verified : null),
      copy: vi.fn(async () => { destinationExists = true }),
      updateDatabasePath: vi.fn().mockRejectedValueOnce(new Error('database unavailable')),
    })
    await expect(finalizeDraftDocumentStorage(input, deps)).rejects.toThrow('database unavailable')
    expect(deps.deleteSource).not.toHaveBeenCalled()
    await expect(finalizeDraftDocumentStorage(input, deps)).resolves.toEqual({ finalized: true, cleanupPending: false })
    expect(deps.deleteSource).toHaveBeenCalledOnce()
  })

  it('records cleanup as pending when source deletion fails and retries cleanup later', async () => {
    const deps = dependencies({ head: vi.fn(async () => verified), deleteSource: vi.fn().mockRejectedValueOnce(new Error('temporary storage failure')) })
    await expect(finalizeDraftDocumentStorage(input, deps)).resolves.toEqual({ finalized: true, cleanupPending: true })
    await expect(finalizeDraftDocumentStorage(input, deps)).resolves.toEqual({ finalized: true, cleanupPending: false })
    expect(deps.deleteSource).toHaveBeenCalledTimes(2)
  })

  it('refuses to update metadata when the source is missing and no destination exists', async () => {
    const deps = dependencies({ head: vi.fn(async () => null) })
    await expect(finalizeDraftDocumentStorage(input, deps)).rejects.toThrow()
    expect(deps.updateDatabasePath).not.toHaveBeenCalled()
    expect(deps.deleteSource).not.toHaveBeenCalled()
  })

  it('refuses to update metadata when the destination size or MIME type is wrong', async () => {
    const deps = dependencies({ head: vi.fn(async (path: string) => path === input.sourcePath ? verified : { size: 99, contentType: 'application/pdf' }) })
    await expect(finalizeDraftDocumentStorage(input, deps)).rejects.toThrow()
    expect(deps.updateDatabasePath).not.toHaveBeenCalled()
    expect(deps.deleteSource).not.toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'
import { parseStorageObjectInfo } from './application-document-finalization'

describe('Supabase Storage object info parsing', () => {
  it('parses top-level size and mimetype fields', () => {
    expect(parseStorageObjectInfo({ size: 1234, mimetype: 'application/pdf' })).toEqual({ size: 1234, contentType: 'application/pdf' })
  })

  it('accepts metadata-wrapped fields and normalises content type parameters', () => {
    expect(parseStorageObjectInfo({ metadata: { size: '2048', mimetype: 'image/jpeg; charset=binary' } })).toEqual({ size: 2048, contentType: 'image/jpeg' })
  })

  it('rejects missing or invalid size and content type', () => {
    expect(parseStorageObjectInfo(null)).toBeNull()
    expect(parseStorageObjectInfo({ size: 0, mimetype: 'application/pdf' })).toBeNull()
    expect(parseStorageObjectInfo({ size: 10 })).toBeNull()
    expect(parseStorageObjectInfo({ size: 'not-a-number', mimetype: 'image/png' })).toBeNull()
  })
})
