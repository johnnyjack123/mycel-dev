// What stays unknown longer than it looks: a file this device never agreed on with anyone is no note of its until the whole
// index is here and the server says it still is. A connection gone quietly looks open; half an index names a note and not who
// has it; and as the network returns, a note of that name from another device is in the index before the file here was looked
// at - deleted or renamed then, the other device's note went or became this one. Found by the agent that read 1.2.3, most of
// it as old as the plugin.
//
// Run: tsx --tsconfig scripts/tsconfig.json scripts/audit22/still-unknown.mts [1-15]
import { check, delay, Device, duo, end, eventually, files, goneQuiet, holds, move, offline, round, says, trash } from './scene.js'

const PRIVATE = 'nobody is to read this\n'
const TEMPLATE = '# 2027-01-01\n\n## Today\n\n'

/** Every file call takes its time, as on a phone. */
function slowFiles(device: Device, ms: number): void {
  const vault = device.vault as unknown as Record<string, unknown>
  const calls: [Record<string, unknown>, string[]][] = [[vault, ['read', 'modify', 'create']], [vault.adapter as Record<string, unknown>, ['exists', 'read', 'write', 'remove']]]
  for (const [holder, names] of calls) {
    for (const name of names) {
      const original = (holder[name] as (...args: unknown[]) => unknown).bind(holder)
      holder[name] = async (...args: unknown[]) => {
        await delay(ms * (0.5 + Math.random()))
        return original(...args)
      }
    }
  }
}

/** A network gone without a word, both ways: what the server sends does not arrive either. */
function dead(device: Device): void {
  goneQuiet(device)
  ;(device.socket as unknown as { ws: { onmessage: unknown } }).ws.onmessage = null
}

const plan = (device: Device): string => device.index!.docIdForPath('Plan.md') as string

await round('private, made while a dead connection still looks open, shared on the Mac before', { 'Old.md': 'old\n' }, async ({ mac, windows, pia }) => {
  dead(windows)
  await mac.vault.userCreate('Plan.md', 'the plan\n')
  await delay(1_000)
  await mac.sharing!.share(plan(mac), pia.accountId, 'write', false)
  check(await eventually(() => says(pia, 'the plan'), 8_000), 'Pia has the note', files(pia))
  check(windows.socket!.connected, 'Windows believes it is connected')
  await windows.vault.userCreate('Plan.md', PRIVATE)
  check(await eventually(() => says(windows, 'the plan') && says(mac, 'nobody is to read'), 25_000), 'EXPECTED: both notes on both devices', [holds(mac), holds(windows)])
  await delay(2_000)
  check(!says(pia, 'nobody is to read'), 'EXPECTED: the private one is not with Pia', holds(pia))
})

await duo('the same daily note, made while a dead connection still looks open', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  dead(windows)
  await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
  await delay(1_500)
  await windows.vault.userCreate('2027-01-01.md', `${TEMPLATE}on Windows\n`)
  const same = (): boolean => {
    const text = mac.vault.text('2027-01-01.md') ?? ''
    return text === windows.vault.text('2027-01-01.md') && ['on Windows\n', 'on the Mac\n', '## Today'].every((line) => text.split(line).length === 2)
  }
  await eventually(same, 20_000)
  await delay(1_500)
  check(same(), 'EXPECTED: one note, each line once', [holds(mac), holds(windows)])
})

await round('made without a network, moved into a shared folder there and written in', { 'Team/Hub.md': 'hub\n', 'Old.md': 'old\n' }, async ({ mac, windows, pia, share }) => {
  for (const device of [mac, windows]) device.moveInAnswer = null
  await share('Team', pia)
  const back = offline(windows)
  await windows.vault.userCreate('Salary.md', PRIVATE)
  await delay(800)
  await move(windows, 'Salary.md', 'Team/Salary.md')
  await delay(300)
  await windows.vault.userWrite('Team/Salary.md', `${PRIVATE}nor this\n`)
  await delay(800)
  back()
  check(await eventually(() => windows.askedMoveIn.length > 0, 10_000), 'EXPECTED: it is asked about', windows.askedMoveIn)
  await delay(3_000)
  check(!says(pia, 'nobody is to read'), 'EXPECTED: unanswered, it is not with Pia', holds(pia))
  check(says(windows, 'nobody is to read'), 'and still there', holds(windows))
})

for (const what of ['deleted', 'renamed'] as const) {
  await duo(`${what} just as the network is back, another device's note of that name in the index by then`, { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
    const back = offline(windows)
    for (let n = 0; n < 40; n += 1) await windows.vault.userCreate(`m${n}.md`, `m${n}\n`)
    await windows.vault.userCreate('Untitled.md', 'milk and bread\n')
    await mac.vault.userCreate('Untitled.md', 'call the office\n')
    await delay(1_500)
    slowFiles(windows, 15)
    back()
    await eventually(() => windows.index!.docIdForPath('Untitled.md') !== undefined, 15_000)
    await delay(20)
    if (what === 'deleted') await trash(windows, 'Untitled.md')
    else await move(windows, 'Untitled.md', 'Shopping.md')
    const right = (): boolean =>
      [mac, windows].every((device) => device.vault.text('Untitled.md') === 'call the office\n' && device.vault.text('Shopping.md') === (what === 'renamed' ? 'milk and bread\n' : undefined))
    await eventually(right, 12_000)
    await delay(1_500)
    check(right(), `EXPECTED: the Mac's note is as it was${what === 'renamed' ? ', and the other under its own name' : ''}`, [mac, windows].map((device) => [device.vault.text('Untitled.md'), device.vault.text('Shopping.md')]))
    check(await eventually(() => files(mac).length === files(windows).length && files(mac).length >= 42, 15_000), 'and the others are on both', [files(mac).length, files(windows).length])
  })
}

await round('typed into a new note, empty on the disk still, as the network returns', { 'Old.md': 'old\n' }, async ({ mac, windows, pia }) => {
  const back = offline(windows)
  await mac.vault.userCreate('Plan.md', 'the plan\n')
  await delay(1_000)
  await mac.sharing!.share(plan(mac), pia.accountId, 'write', false)
  check(await eventually(() => says(pia, 'the plan'), 8_000), 'Pia has the note', files(pia))
  await windows.vault.userCreate('Plan.md', '')
  const view = windows.open('Plan.md', 2_000)
  await delay(300)
  view.type(PRIVATE)
  await delay(500)
  back()
  await eventually(() => says(windows, 'the plan') && says(mac, 'nobody is to read'), 15_000)
  await delay(2_000)
  check(says(windows, 'nobody is to read') && says(mac, 'nobody is to read'), 'EXPECTED: what was typed is on both of the devices', [holds(mac), holds(windows), view.text()])
  check(!says(pia, 'nobody is to read'), 'EXPECTED: and not with Pia', holds(pia))
})

await round('written in while half of the index is here, which does not say yet that the note of that name is shared', { 'Old.md': 'old\n' }, async ({ mac, windows, pia }) => {
  const back = offline(windows)
  await windows.vault.userCreate('Plan.md', PRIVATE)
  await mac.vault.userCreate('Plan.md', 'the plan\n')
  await delay(500)
  for (let n = 0; n < 150; n += 1) {
    await mac.vault.userCreate(`m${n}.md`, `m${n}\n`)
    await delay(20)
  }
  await eventually(() => mac.socket!.allSettled(), 20_000)
  await mac.sharing!.share(plan(mac), pia.accountId, 'write', false)
  check(await eventually(() => says(pia, 'the plan'), 15_000), 'Pia has the note', files(pia))
  back()
  while (!windows.index!.docIdForPath('Plan.md')) await new Promise((resolve) => setImmediate(resolve))
  await windows.vault.userWrite('Plan.md', `${PRIVATE}nor this\n`)
  await eventually(() => says(windows, 'the plan') && says(mac, 'nobody is to read'), 20_000)
  await delay(2_000)
  check(!says(pia, 'nobody is to read'), 'EXPECTED: the private note is not with Pia', holds(pia))
  check(says(mac, 'nobody is to read') && says(windows, 'nobody is to read'), 'it is on both devices')
})

await duo('the connection gone for a moment while a start takes in what was made before', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  await windows.shutdown()
  for (let n = 0; n < 80; n += 1) await windows.vault.userCreate(`n${n}.md`, `n${n}\n`)
  slowFiles(windows, 15)
  const starting = windows.boot()
  await eventually(() => windows.store?.ready === true, 15_000)
  await delay(300)
  const back = offline(windows)
  await delay(200)
  back()
  check(await starting, 'Windows starts')
  check(await eventually(() => files(mac).length === 81, 25_000), 'EXPECTED: all of them are on the Mac', `${files(mac).length} of 81`)
})

await duo('renamed elsewhere while this device is making its file', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  slowFiles(windows, 15)
  for (let n = 0; n < 25; n += 1) {
    await mac.vault.userCreate(`Untitled ${n}.md`, `text ${n}.\n`)
    await delay(100 + Math.random() * 400)
    await move(mac, `Untitled ${n}.md`, `Named ${n}.md`)
    await delay(150)
  }
  const right = (): boolean => [mac, windows].every((device) => files(device).length === 26 && !files(device).some((path) => path.startsWith('Untitled')))
  await eventually(right, 10_000)
  await delay(1_500)
  check(right(), 'EXPECTED: no note is back under its first name', [files(mac), files(windows)].map((paths) => paths.filter((path) => !path.startsWith('Named'))))
})

await duo('Obsidian opened without a network, a new note named there and another deleted', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  await windows.shutdown()
  const starting = windows.boot()
  while (!windows.socket) await new Promise((resolve) => setImmediate(resolve))
  const back = offline(windows)
  await delay(500)
  check(!windows.store?.ready, 'it waits for the index')
  await windows.vault.userCreate('Untitled.md', 'milk and bread\n')
  await windows.vault.userCreate('Draft.md', 'not for long\n')
  await delay(300)
  await move(windows, 'Untitled.md', 'Shopping.md')
  await trash(windows, 'Draft.md')
  await mac.vault.userCreate('Untitled.md', 'call the office\n')
  await mac.vault.userCreate('Draft.md', 'to be finished\n')
  await delay(1_500)
  back()
  await starting
  const right = (): boolean =>
    [mac, windows].every(
      (device) =>
        device.vault.text('Untitled.md') === 'call the office\n' && device.vault.text('Draft.md') === 'to be finished\n' && device.vault.text('Shopping.md') === 'milk and bread\n'
    )
  await eventually(right, 20_000)
  await delay(1_500)
  check(right(), "EXPECTED: the Mac's two notes as they were, and the one made here beside them", [holds(mac), holds(windows)])
})

for (const what of ['deleted', 'renamed'] as const) {
  await duo(`${what} before a start got to it, made while Obsidian was closed, with another device's note of that name there`, { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
    await windows.shutdown()
    for (let n = 0; n < 100; n += 1) await windows.vault.userCreate(`m${n}.md`, `m${n}\n`)
    await windows.vault.userCreate('Untitled.md', 'milk and bread\n')
    await mac.vault.userCreate('Untitled.md', 'call the office\n')
    await delay(1_500)
    slowFiles(windows, 15)
    const starting = windows.boot()
    await eventually(() => windows.store?.ready === true, 15_000)
    await delay(50)
    if (what === 'deleted') await trash(windows, 'Untitled.md')
    else await move(windows, 'Untitled.md', 'Shopping.md')
    await starting
    const right = (): boolean =>
      [mac, windows].every((device) => device.vault.text('Untitled.md') === 'call the office\n' && device.vault.text('Shopping.md') === (what === 'renamed' ? 'milk and bread\n' : undefined))
    await eventually(right, 12_000)
    await delay(1_000)
    check(right(), `EXPECTED: the Mac's note is as it was${what === 'renamed' ? ', and the other under its own name' : ''}`, [mac, windows].map((device) => [device.vault.text('Untitled.md'), device.vault.text('Shopping.md')]))
  })
}

// What was taken in is the note, and no file of its own any more: a delete or a rename of it is the note's.
for (const what of ['deleted', 'renamed'] as const) {
  await duo(`written without a network and left open, ${what} once the other device's was taken in under it`, { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
    const back = offline(windows)
    await windows.vault.userCreate('day.md', `${TEMPLATE}on Windows\n`)
    windows.open('day.md', 2_000)
    await mac.vault.userCreate('day.md', TEMPLATE)
    await delay(1_500)
    back()
    check(await eventually(() => holds(mac) === holds(windows) && (mac.vault.text('day.md') ?? '').includes('on Windows'), 15_000), 'one note on both', [holds(mac), holds(windows)])
    await delay(3_000)
    check(windows.store!.noteState(windows.vault.file('day.md') as never) === 'synced', 'EXPECTED: and said to be synced', windows.store!.noteState(windows.vault.file('day.md') as never))
    check((await windows.sync!.notYetSent(200)) === null, 'EXPECTED: with nothing left to send', await windows.sync!.notYetSent(200))
    if (what === 'deleted') await trash(windows, 'day.md')
    else await move(windows, 'day.md', 'Journal.md')
    const wanted = what === 'deleted' ? 'Old.md' : 'Journal.md,Old.md'
    await eventually(() => [mac, windows].every((device) => files(device).join() === wanted), 8_000)
    await delay(2_000)
    check([mac, windows].every((device) => files(device).join() === wanted), `EXPECTED: ${what} on both`, [holds(mac), holds(windows)])
  })
}

const MANY = Object.fromEntries(Array.from({ length: 100 }, (_, n) => [`n${n}.md`, `n${n}\n`]))
await duo('a device joining a vault it has too loses its connection half way; one file deleted meanwhile, one renamed, one written in', MANY, async ({ mac }) => {
  const phone = new Device(mac.username, false, MANY)
  phone.vault.androidFaults(null)
  slowFiles(phone, 40)
  try {
    const starting = phone.boot()
    await eventually(() => phone.store?.ready === true, 15_000)
    const state = (): { docAt(path: string): string | undefined } => (phone.store as unknown as { state: { docAt(path: string): string | undefined } }).state
    const left = (): string[] => Object.keys(MANY).filter((path) => state().docAt(path) === undefined)
    await eventually(() => left().length <= 80, 15_000)
    const back = offline(phone)
    await delay(3_000)
    check(left().length > 10, 'it has met only some of them', left().length)
    const [gone, named, written] = left().slice(-3)
    await trash(phone, gone)
    await move(phone, named, 'Renamed.md')
    await phone.vault.userWrite(written, 'rewritten\n')
    await delay(500)
    back()
    await starting
    const right = (): boolean => [mac, phone].every((device) => files(device).length === 99 && !files(device).includes(gone) && !files(device).includes(named) && (device.vault.text(written) ?? '').includes('rewritten\n'))
    await eventually(right, 15_000)
    await delay(1_500)
    check(right(), 'EXPECTED: the one deleted is gone, the one renamed is one note, and what was written is there, on both', [mac, phone].map((device) => [files(device).length, device.vault.text(gone), device.vault.text(named), device.vault.text('Renamed.md'), device.vault.text(written)]))
  } finally {
    await phone.shutdown().catch(() => undefined)
  }
})

await end()
