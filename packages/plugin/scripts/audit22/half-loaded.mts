// A device that opens hundreds of notes at once - a phone new to a vault - waits for the server's answer about each only so
// long. What had arrived of a note's log by then was taken for the note: the file was made of half of it, and where a file was
// there with nothing agreed on yet - Obsidian ended while the notes were written -, the whole text was merged into the half,
// and once the rest arrived the note said everything twice, on every device. Found in the log of a phone, 1.2.0.
//
// Run: tsx --tsconfig scripts/tsconfig.json scripts/audit22/half-loaded.mts [1-8]
import { check, delay, type Device, end, eventually, files, holds, round } from './scene.js'

const { VaultSocket } = await import('../../src/sync/VaultSocket.js')

/** The harness waits four seconds for the server's state of a note (`syncTimeoutMs`). */
const LATE_MS = 6_000
const LINES = ['# The note', 'one', 'two', 'three', 'four', 'five', 'six']
const whole = (path: string): string => `${[path, ...LINES].join('\n')}\n`

/** A note written line by line, each of them a frame of its own in the server's log. */
async function writeInSteps(mac: Device, path: string): Promise<void> {
  let text = `${path}\n`
  await mac.vault.userCreate(path, text)
  for (const line of LINES) {
    await delay(350)
    text += `${line}\n`
    await mac.vault.userWrite(path, text)
  }
  await delay(600)
}

/** The third frame of every note takes longer to get through than a device waits. For devices not started yet, too. */
function halfWay(): () => void {
  const prototype = VaultSocket.prototype as unknown as { applyFrame: (registration: { room: string }, seq: number, ...rest: unknown[]) => Promise<void> }
  const original = prototype.applyFrame
  prototype.applyFrame = async function (registration, seq, ...rest) {
    if (registration.room.startsWith('doc:') && seq === 3) await delay(LATE_MS)
    return original.call(this, registration, seq, ...rest)
  }
  return () => {
    prototype.applyFrame = original
  }
}

/** Every text a file had here while it was looked at. */
function seen(device: Device, path: string): { texts: string[]; stop: () => void } {
  const texts: string[] = []
  const look = (): void => {
    const text = device.vault.text(path)
    if (text !== undefined && texts[texts.length - 1] !== text) texts.push(text)
  }
  const timer = setInterval(look, 20)
  return { texts, stop: () => clearInterval(timer) }
}

const open = (device: Device): string[] => (device.sync?.reviews?.pending() ?? []).map(({ path }) => path)

await round('a note made elsewhere, half of it here when the wait is over', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await windows.shutdown()
  await writeInSteps(mac, 'New.md')
  const quick = halfWay()
  const had = seen(windows, 'New.md')
  check(await windows.boot(), 'Windows starts')
  check(await eventually(() => windows.vault.text('New.md') === whole('New.md'), 20_000), 'the note is on Windows, whole', windows.vault.text('New.md'))
  had.stop()
  quick()
  check(had.texts.every((text) => text === whole('New.md')), 'EXPECTED: no half of it was ever written into the file', had.texts)
})

await round('its file there already, nothing agreed on, half of the note here when the wait is over', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await windows.shutdown()
  await writeInSteps(mac, 'New.md')
  // Obsidian ended between the file written and what was agreed on.
  windows.vault.offlineWrite('New.md', whole('New.md'))
  const quick = halfWay()
  check(await windows.boot(), 'Windows starts')
  await delay(LATE_MS + 4_000)
  quick()
  check(windows.vault.text('New.md') === whole('New.md'), 'EXPECTED: Windows has the note once', windows.vault.text('New.md'))
  check(mac.vault.text('New.md') === whole('New.md'), 'EXPECTED: and so has the Mac', mac.vault.text('New.md'))
  check(open(mac).length + open(windows).length === 0, 'EXPECTED: nothing to compare', [open(mac), open(windows)])
})

await round('opened in an editor, half of it here when the wait is over', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await windows.shutdown()
  await writeInSteps(mac, 'New.md')
  windows.vault.offlineWrite('New.md', whole('New.md'))
  const quick = halfWay()
  windows.open('New.md')
  check(await windows.boot(), 'Windows starts')
  await delay(LATE_MS + 4_000)
  quick()
  check(windows.vault.text('New.md') === whole('New.md'), 'EXPECTED: Windows has the note once', windows.vault.text('New.md'))
  check(mac.vault.text('New.md') === whole('New.md'), 'EXPECTED: and so has the Mac', mac.vault.text('New.md'))
})

await round('ended while the file was written, and a plugin stamped it before Mycel looked', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await writeInSteps(mac, 'Stamped.md')
  check(await eventually(() => windows.vault.text('Stamped.md') === whole('Stamped.md'), 10_000), 'the note is on Windows', windows.vault.text('Stamped.md'))
  await windows.shutdown()
  const docId = mac.index!.docIdForPath('Stamped.md') as string
  // As a pull leaves it that was ended before it was through: the file there, and what it was made of, but not that the two agree.
  await forgetAgreed(windows, docId)
  const stamped = whole('Stamped.md').replace('# The note', '# The note, stamped')
  windows.vault.offlineWrite('Stamped.md', stamped)
  check(await windows.boot(), 'Windows starts')
  check(await eventually(() => mac.vault.text('Stamped.md') === stamped, 10_000), 'EXPECTED: the stamp is an edit, nothing kept twice', mac.vault.text('Stamped.md'))
  check(windows.vault.text('Stamped.md') === stamped, 'EXPECTED: on Windows too', windows.vault.text('Stamped.md'))
  check(open(mac).length + open(windows).length === 0, 'EXPECTED: nothing to compare', [open(mac), open(windows)])
})

await round('ended in the middle of writing the file', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await writeInSteps(mac, 'Torn.md')
  check(await eventually(() => windows.vault.text('Torn.md') === whole('Torn.md'), 10_000), 'the note is on Windows', windows.vault.text('Torn.md'))
  await windows.shutdown()
  await forgetAgreed(windows, mac.index!.docIdForPath('Torn.md') as string)
  windows.vault.offlineWrite('Torn.md', whole('Torn.md').slice(0, 25))
  check(await windows.boot(), 'Windows starts')
  check(await eventually(() => windows.vault.text('Torn.md') === whole('Torn.md'), 10_000), 'EXPECTED: the file is whole again', windows.vault.text('Torn.md'))
  await delay(2_000)
  check(mac.vault.text('Torn.md') === whole('Torn.md'), 'EXPECTED: nothing of the note went on the Mac', mac.vault.text('Torn.md'))
})

await round('ended between the file made and anything written into it', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await writeInSteps(mac, 'Torn.md')
  check(await eventually(() => windows.vault.text('Torn.md') === whole('Torn.md'), 10_000), 'the note is on Windows', windows.vault.text('Torn.md'))
  await windows.shutdown()
  await forgetAgreed(windows, mac.index!.docIdForPath('Torn.md') as string)
  windows.vault.offlineWrite('Torn.md', '')
  check(await windows.boot(), 'Windows starts')
  check(await eventually(() => windows.vault.text('Torn.md') === whole('Torn.md'), 10_000), 'EXPECTED: the file is written, not held as read empty', windows.vault.text('Torn.md'))
  await mac.vault.userWrite('Torn.md', `${whole('Torn.md')}and more\n`)
  check(await eventually(() => windows.vault.text('Torn.md') === `${whole('Torn.md')}and more\n`, 10_000), 'EXPECTED: and takes what comes', windows.vault.text('Torn.md'))
})

await round('read before, its file made only now', { 'b.md': 'b\n' }, async ({ mac, windows }) => {
  await writeInSteps(mac, 'Early.md')
  const changed = Date.now()
  check(await eventually(() => windows.vault.text('Early.md') === whole('Early.md'), 10_000), 'the note is on Windows', windows.vault.text('Early.md'))
  await windows.shutdown()
  // Stopped after it had read the note and before it made the file.
  const docId = mac.index!.docIdForPath('Early.md') as string
  await forgetAgreed(windows, docId)
  await windows.pluginAdapter.remove(`.obsidian/plugins/mycel/base/${docId}.md`)
  windows.vault.offlineDelete('Early.md')
  await delay(3_000)
  check(await windows.boot(), 'Windows starts')
  check(await eventually(() => windows.vault.text('Early.md') === whole('Early.md'), 10_000), 'the file is there again', windows.vault.text('Early.md'))
  const { mtime } = windows.vault.file('Early.md').stat
  // A file written without a time has the fake vault's own clock, which is nowhere near.
  check(mtime <= changed && mtime > changed - 2_000, 'EXPECTED: with the time the note was changed, not the time the file was made', [mtime, changed])
})

/** What file and note agreed on is no longer known, only what the file was made of. */
async function forgetAgreed(device: Device, docId: string): Promise<void> {
  const state = '.obsidian/plugins/mycel/state.json'
  const adapter = device.pluginAdapter
  const entries = JSON.parse(await adapter.read(state)) as Record<string, unknown>
  check(entries[docId] !== undefined, 'the state names the note')
  delete entries[docId]
  await adapter.write(state, JSON.stringify(entries))
}

await round('ended in the middle of writing the file of a shared note, which an editor shows at the next start', { 'b.md': 'b\n' }, async ({ mac, windows, pia }) => {
  await writeInSteps(mac, 'Torn.md')
  check(await eventually(() => windows.vault.text('Torn.md') === whole('Torn.md'), 10_000), 'the note is on Windows', windows.vault.text('Torn.md'))
  const docId = mac.index!.docIdForPath('Torn.md') as string
  await mac.sharing!.share(docId, pia.accountId, 'write', false)
  check(await eventually(() => windows.index!.isShared(docId), 10_000), 'and known there as shared')
  await windows.shutdown()
  await forgetAgreed(windows, docId)
  windows.vault.offlineWrite('Torn.md', whole('Torn.md').slice(0, 25))
  windows.open('Torn.md')
  check(await windows.boot(), 'Windows starts')
  await eventually(() => windows.vault.text('Torn.md') === whole('Torn.md'), 10_000)
  await delay(2_000)
  check([mac, windows].every((device) => files(device).join() === 'Torn.md,b.md' && device.vault.text('Torn.md') === whole('Torn.md')), 'EXPECTED: one whole note on both, and no copy of its beginning', [mac, windows].map(holds))
})

await end()
