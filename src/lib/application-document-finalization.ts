export interface VerifiedPrivateStorageObject {
  size: number
  contentType: string
}

export function parseStorageObjectInfo(value: unknown): VerifiedPrivateStorageObject | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const metadata = record.metadata && typeof record.metadata === 'object' ? record.metadata as Record<string, unknown> : {}
  const size = Number(record.size ?? metadata.size)
  const contentType = String(record.mimetype ?? record.contentType ?? record.content_type ?? metadata.mimetype ?? metadata.contentType ?? metadata.content_type ?? '').split(';')[0].trim()
  if (!Number.isSafeInteger(size) || size < 1 || !contentType) return null
  return { size, contentType }
}

export interface DraftDocumentFinalizationInput {
  sourcePath: string
  destinationPath: string
  expectedSize: number
  expectedMimeType: string
}

export interface DraftDocumentFinalizationDependencies {
  head(path: string): Promise<VerifiedPrivateStorageObject | null>
  copy(sourcePath: string, destinationPath: string): Promise<void>
  updateDatabasePath(sourcePath: string, destinationPath: string): Promise<void>
  deleteSource(sourcePath: string): Promise<void>
}

function assertVerifiedObject(
  object: VerifiedPrivateStorageObject | null,
  expectedSize: number,
  expectedMimeType: string,
) {
  if (!object || object.size !== expectedSize || object.contentType !== expectedMimeType) {
    throw new Error('Private document storage verification failed.')
  }
}

/**
 * Copy, verify, commit the database path, and only then delete the draft object.
 * If a previous attempt stopped after copy or database update, the same operation
 * can be safely retried without overwriting the destination or losing the source.
 */
export async function finalizeDraftDocumentStorage(
  input: DraftDocumentFinalizationInput,
  dependencies: DraftDocumentFinalizationDependencies,
): Promise<{ finalized: true; cleanupPending: boolean }> {
  if (!Number.isSafeInteger(input.expectedSize) || input.expectedSize < 1) {
    throw new Error('A valid document size is required for finalisation.')
  }
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(input.expectedMimeType)) {
    throw new Error('The document MIME type is not approved for finalisation.')
  }

  let destination = await dependencies.head(input.destinationPath)
  if (!destination && input.sourcePath !== input.destinationPath) {
    const source = await dependencies.head(input.sourcePath)
    assertVerifiedObject(source, input.expectedSize, input.expectedMimeType)
    await dependencies.copy(input.sourcePath, input.destinationPath)
    destination = await dependencies.head(input.destinationPath)
  }
  assertVerifiedObject(destination, input.expectedSize, input.expectedMimeType)

  await dependencies.updateDatabasePath(input.sourcePath, input.destinationPath)

  if (input.sourcePath === input.destinationPath) {
    return { finalized: true, cleanupPending: false }
  }
  try {
    await dependencies.deleteSource(input.sourcePath)
    return { finalized: true, cleanupPending: false }
  } catch {
    return { finalized: true, cleanupPending: true }
  }
}
