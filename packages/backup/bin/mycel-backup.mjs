#!/usr/bin/env node
// `mycel-backup [run | invite | status | check | invites | revoke | vaults | disconnect | server-…]`.
// Runs the TypeScript entry through tsx, the same way the image starts it.
import { spawnSync } from 'node:child_process' // fsguard: allow(starts this program's own TypeScript entry, nothing else)
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const entry = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.ts')
// Resolved from here, not from the working directory `docker exec` happens to use.
const tsx = import.meta.resolve('tsx')
// `docker exec` runs as root, past the image's entrypoint. An invitation
// written as root could not be read by the running backup server, which runs
// as PUID:PGID - so the command runs as that user too.
const asRoot = typeof process.getuid === 'function' && process.getuid() === 0
const user = asRoot ? { uid: Number(process.env.PUID ?? 1000), gid: Number(process.env.PGID ?? 1000), env: { ...process.env, HOME: '/tmp' } } : {}
// Without a command the entry runs the backup server, as the image starts it. Here that made a second one beside the one
// running, over the same data, and the two took the sync server's relay from each other (1.2.1): "run" says it on purpose.
const args = process.argv.length > 2 ? process.argv.slice(2) : ['help']
const result = spawnSync(process.execPath, ['--import', tsx, entry, ...args], { stdio: 'inherit', ...user })
process.exit(result.status ?? 1)
