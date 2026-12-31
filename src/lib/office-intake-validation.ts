import { isApprovedCloudflareRuntimeRequest } from './document-storage-security'

export function getApprovedOfficeIntakeOrigin(input: {
  context: string | undefined
  requestUrl: string
  applicationsEnabled: string | undefined
}): string {
  if (input.applicationsEnabled !== 'true' || !isApprovedCloudflareRuntimeRequest(input.requestUrl, input.context)) {
    throw new Error('Office applicant intake is available only on the approved Cloudflare environment when application processing is explicitly enabled.')
  }
  return new URL(input.requestUrl).origin
}
