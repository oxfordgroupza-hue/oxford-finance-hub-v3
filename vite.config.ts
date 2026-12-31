// Cloudflare is the only supported application runtime for OFH V3.
// Keep this root entry point aligned with the explicit Cloudflare configuration
// so ordinary Vite commands cannot silently select a different deployment adapter.
export { default } from './vite.cloudflare.config'
