export function resolveTrustedDocumentSignedUrl(input: { signedUrl: string; projectUrl: string; bucket: string }): string {
  const project = new URL(input.projectUrl)
  if (project.protocol !== 'https:' || project.username || project.password) throw new Error('Untrusted document storage project URL.')
  const raw = input.signedUrl.trim()
  if (!raw) throw new Error('Empty signed URL.')
  let candidate: URL
  if (/^https?:\/\//i.test(raw)) candidate = new URL(raw)
  else {
    const path = raw.startsWith('/storage/v1/')
      ? raw
      : `/storage/v1${raw.startsWith('/') ? '' : '/'}${raw}`
    candidate = new URL(path, project.origin)
  }
  if (candidate.protocol !== 'https:' || candidate.origin !== project.origin || candidate.username || candidate.password) {
    throw new Error('Untrusted signed URL origin.')
  }
  const expectedPrefix = `/storage/v1/object/sign/${encodeURIComponent(input.bucket)}/`
  if (!candidate.pathname.startsWith(expectedPrefix) || !candidate.searchParams.get('token')) {
    throw new Error('Invalid signed object URL.')
  }
  return candidate.toString()
}
