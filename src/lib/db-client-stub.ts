/**
 * Browser-side guard for server-only database adapters.
 * Server functions resolve the database entry point to the Cloudflare
 * Hyperdrive adapter; browser imports are redirected here and fail closed.
 */
export const db = new Proxy(Object.create(null) as Record<string, unknown>, {
  get() {
    throw new Error('Database access is server-only and cannot run in the browser.')
  },
})
