#!/usr/bin/env node
import process from 'node:process'
/**
 * The previous standalone seed implementation bypassed the Cloudflare database
 * boundary and could not prove which database it was about to modify.
 *
 * Seeding is intentionally disabled until a separately reviewed Preview-only
 * runner exists with explicit target verification, dry-run support and tests.
 * Do not replace this guard with ambient DATABASE_URL credentials.
 */
process.stderr.write(
  [
    "Access-control seeding is disabled.",
    "The former standalone command bypassed the Cloudflare database boundary.",
    "No database connection was opened and no data was changed.",
    "Use the reviewed migration/baseline process once it is implemented.",
  ].join("\n") + "\n",
);
process.exitCode = 1;
