// A note made while a device has no network took its id from its path alone, and so the id another device gave its own note
// made there meanwhile. Back online the two were one note: with the other shared by then, the private text went to the people it
// is shared with; and as Obsidian makes every note as "Untitled", two notes with nothing in common but that moment became one,
// under one of their names (1.2.3). Such a note is a file alone until the device knows what the others have.
//
// Run: tsx --tsconfig scripts/tsconfig.json scripts/audit22/made-offline.mts [1-13]
import { check, delay, Device, end, eventually, files, holds, move, offline, round, says } from './scene.js'

const PRIVATE = 'nobody is to read this\n'

for (const wins of ['windows', 'mac'] as const) {
  await round(`private on Windows, shared on the Mac meanwhile; ${wins} writes the index last`, { 'Old.md': 'old\n' }, async ({ mac, windows, pia }) => {
    // Which of two writes at once the index keeps is told by these.
    mac.index!.doc.clientID = 1_000_000_000
    windows.index!.doc.clientID = wins === 'windows' ? 4_000_000_000 : 5
    const back = offline(windows)
    await windows.vault.userCreate('Plan.md', PRIVATE)
    await mac.vault.userCreate('Plan.md', 'the plan\n')
    await delay(1_500)
    await mac.sharing!.share(mac.index!.docIdForPath('Plan.md') as string, pia.accountId, 'write', false)
    check(await eventually(() => says(pia, 'the plan'), 15_000), 'Pia has the note', files(pia))
    back()
    check(await eventually(() => says(windows, 'the plan') && says(mac, 'nobody is to read'), 20_000), "both notes are on both of the owner's devices", [holds(mac), holds(windows)])
    await delay(3_000)
    check(!says(pia, 'nobody is to read'), 'EXPECTED: the private note of Windows is not with Pia', holds(pia))
    check(mac.vault.text('Plan.md') === 'the plan\n' && windows.vault.text('Plan.md') === 'the plan\n', 'EXPECTED: the shared one keeps its name', [holds(mac), holds(windows)])
    check(mac.index!.isShared(mac.index!.docIdForPath('Plan.md') as string), 'EXPECTED: and counts as shared', mac.index!.entry(mac.index!.docIdForPath('Plan.md') as string))
  })
}

await round('each device makes a new note, "Untitled" first, and names it', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const back = offline(windows)
  await windows.vault.userCreate('Untitled.md', '')
  await delay(600)
  await move(windows, 'Untitled.md', 'Shopping.md')
  await windows.vault.userWrite('Shopping.md', 'milk\n')
  await mac.vault.userCreate('Untitled.md', '')
  await delay(600)
  await move(mac, 'Untitled.md', 'Work.md')
  await mac.vault.userWrite('Work.md', 'call the office\n')
  await delay(1_500)
  back()
  const both = (): boolean => [mac, windows].every((device) => device.vault.text('Shopping.md') === 'milk\n' && device.vault.text('Work.md') === 'call the office\n')
  await eventually(both, 15_000)
  await delay(2_000)
  check(both() && files(mac).length === 3, 'EXPECTED: two notes, each under its name with its own text', [holds(mac), holds(windows)])
})

const TEMPLATE = '# 2027-01-01\n\n## Today\n\n'
await round('the same daily note on both', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const back = offline(windows)
  await windows.vault.userCreate('2027-01-01.md', `${TEMPLATE}on Windows\n`)
  await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
  await delay(1_500)
  back()
  const same = (): boolean => {
    const text = mac.vault.text('2027-01-01.md') ?? ''
    return text === windows.vault.text('2027-01-01.md') && ['on Windows\n', 'on the Mac\n'].every((line) => text.split(line).length === 2)
  }
  await eventually(same, 15_000)
  await delay(3_000)
  check(same(), 'EXPECTED: one note on both, each line in it once', [holds(mac), holds(windows)])
  check(files(mac).length === 2 && files(windows).length === 2, 'and no copy beside it', [files(mac), files(windows)])
  check((mac.vault.text('2027-01-01.md') ?? '').split('## Today').length === 2, 'EXPECTED: what both have stands there once', mac.vault.text('2027-01-01.md'))
})

await round('the same daily note, open in an editor on Windows', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const back = offline(windows)
  await windows.vault.userCreate('2027-01-01.md', TEMPLATE)
  await delay(600)
  const view = windows.open('2027-01-01.md')
  await delay(1_000)
  view.type('on Windows\n')
  await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
  await delay(2_500)
  back()
  await delay(300)
  view.type(' too', view.text().indexOf('on Windows\n') + 'on Windows'.length)
  const same = (): boolean => {
    const text = mac.vault.text('2027-01-01.md') ?? ''
    return text === view.text() && ['on Windows too\n', 'on the Mac\n'].every((line) => text.split(line).length === 2)
  }
  await eventually(same, 20_000)
  await delay(3_000)
  check(same(), 'EXPECTED: one note on both, what was typed meanwhile in it, each line once', [holds(mac), holds(windows), view.text()])
})

await round('private on Windows, Obsidian closed before the network is back', { 'Old.md': 'old\n' }, async ({ mac, windows, pia }) => {
  offline(windows)
  await windows.vault.userCreate('Plan.md', PRIVATE)
  await delay(1_500)
  await windows.shutdown()
  await mac.vault.userCreate('Plan.md', 'the plan\n')
  await delay(1_500)
  await mac.sharing!.share(mac.index!.docIdForPath('Plan.md') as string, pia.accountId, 'write', false)
  check(await eventually(() => says(pia, 'the plan'), 15_000), 'Pia has the note', files(pia))
  check(await windows.boot(), 'Windows starts again')
  check(await eventually(() => says(windows, 'the plan') && says(mac, 'nobody is to read'), 20_000), "both notes are on both of the owner's devices", [holds(mac), holds(windows)])
  await delay(3_000)
  check(!says(pia, 'nobody is to read'), 'EXPECTED: the private note of Windows is not with Pia', holds(pia))
  check(files(mac).length === 3 && holds(mac) === holds(windows), 'EXPECTED: two notes, the same on both', [holds(mac), holds(windows)])
})

await round('the same daily note, both devices without a network', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const back = [offline(mac), offline(windows)]
  await windows.vault.userCreate('2027-01-01.md', `${TEMPLATE}on Windows\n`)
  await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
  await delay(1_500)
  for (const connect of back) connect()
  // Back in the same moment, neither sees the other's yet and both begin the note: the template may stand there twice.
  const same = (): boolean => {
    const text = mac.vault.text('2027-01-01.md') ?? ''
    return text === windows.vault.text('2027-01-01.md') && ['on Windows\n', 'on the Mac\n'].every((line) => text.split(line).length === 2)
  }
  await eventually(same, 20_000)
  await delay(3_000)
  check(same(), 'EXPECTED: one note on both, what each wrote in it once', [holds(mac), holds(windows)])
  check(files(mac).length === 2 && files(windows).length === 2, 'and no copy beside it', [files(mac), files(windows)])
  check(mac.index!.duplicatePaths().length === 0, 'and one entry for it', mac.index!.duplicatePaths())
})

await round('the same daily note, Obsidian closed before the network is back', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  offline(windows)
  await windows.vault.userCreate('2027-01-01.md', `${TEMPLATE}on Windows\n`)
  await delay(1_500)
  await windows.shutdown()
  await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
  await delay(1_500)
  check(await windows.boot(), 'Windows starts again')
  const same = (): boolean => {
    const text = mac.vault.text('2027-01-01.md') ?? ''
    return text === windows.vault.text('2027-01-01.md') && ['on Windows\n', 'on the Mac\n', '## Today'].every((line) => text.split(line).length === 2)
  }
  await eventually(same, 20_000)
  await delay(3_000)
  check(same(), 'EXPECTED: one note on both, each line in it once', [holds(mac), holds(windows)])
  check(files(mac).length === 2 && files(windows).length === 2, 'and no copy beside it', [files(mac), files(windows)])
})

await round('the same daily note, and a third device that has neither yet', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const back = offline(windows)
  await windows.vault.userCreate('2027-01-01.md', `${TEMPLATE}on Windows\n`)
  await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
  await delay(1_500)
  const phone = new Device(mac.username, false)
  phone.vault.androidFaults?.(null)
  try {
    check(await phone.boot(), 'the phone starts')
    check(await eventually(() => files(phone).length === 2, 15_000), 'it has what the Mac has', holds(phone))
    const awayAgain = offline(phone)
    await delay(500)
    back()
    awayAgain()
    const devices = [mac, windows, phone]
    const same = (): boolean => {
      const text = mac.vault.text('2027-01-01.md') ?? ''
      return devices.every((device) => device.vault.text('2027-01-01.md') === text) && ['on Windows\n', 'on the Mac\n', '## Today'].every((line) => text.split(line).length === 2)
    }
    await eventually(same, 20_000)
    await delay(3_000)
    check(same(), 'EXPECTED: one note on all three, each line in it once', devices.map(holds))
    check(devices.every((device) => files(device).length === 2), 'and no copy beside it', devices.map(files))
    check(devices.every((device) => device.index!.docIdForPath('2027-01-01.md') === mac.index!.docIdForPath('2027-01-01.md')), 'and the same one')
  } finally {
    await phone.shutdown().catch(() => undefined)
  }
})

await round('another note renamed to its name meanwhile', { 'Idea.md': 'the idea\nmore of it\n' }, async ({ mac, windows }) => {
  const back = offline(windows)
  await windows.vault.userCreate('Plan.md', 'written on Windows\n')
  await move(mac, 'Idea.md', 'Plan.md')
  await delay(1_500)
  back()
  const both = (): boolean => holds(mac) === holds(windows) && says(mac, 'written on Windows') && mac.vault.text('Plan.md') === 'the idea\nmore of it\n'
  check(await eventually(both, 15_000), 'EXPECTED: the one renamed has the name, the other one beside it', [holds(mac), holds(windows)])
  await windows.shutdown()
  check(await windows.boot(), 'Windows starts again')
  await delay(4_000)
  check(files(mac).length === 2 && both(), 'EXPECTED: and the old name does not come back', [holds(mac), holds(windows)])
})

await round('a third device types into the daily note as the second one comes back', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const phone = new Device(mac.username, false)
  phone.vault.androidFaults?.(null)
  try {
    check(await phone.boot(), 'the phone starts')
    const back = [offline(windows), offline(mac)] as const
    await windows.vault.userCreate('2027-01-01.md', `${TEMPLATE}on Windows\n`)
    await mac.vault.userCreate('2027-01-01.md', `${TEMPLATE}on the Mac\n`)
    await delay(1_000)
    back[0]()
    check(await eventually(() => says(phone, 'on Windows'), 10_000), 'the phone has the note of Windows', holds(phone))
    const view = phone.open('2027-01-01.md', 2_000)
    await delay(800)
    let typed = 0
    const timer = setInterval(() => view.type(`w${typed++}.`), 60)
    await delay(1_000)
    back[1]()
    await delay(3_000)
    clearInterval(timer)
    const devices = [mac, windows, phone]
    const same = (): boolean => {
      const text = mac.vault.text('2027-01-01.md') ?? ''
      const words = Array.from({ length: typed }, (_, i) => `w${i}.`)
      return devices.every((device) => device.vault.text('2027-01-01.md') === text) && [...words, 'on Windows\n', 'on the Mac\n', '## Today'].every((part) => text.split(part).length === 2)
    }
    await eventually(same, 15_000)
    check(same(), 'EXPECTED: one note everywhere, every word in it once', devices.map(holds))
    check(devices.every((device) => files(device).length === 2), 'and no copy beside it', devices.map(files))
  } finally {
    await phone.shutdown().catch(() => undefined)
  }
})

await round('made, renamed and written in without a network, another one deleted again', { 'Old.md': 'old\n' }, async ({ mac, windows }) => {
  const back = offline(windows)
  await windows.vault.userCreate('Untitled.md', '')
  await windows.vault.userCreate('Passing.md', 'not for long\n')
  await delay(300)
  await move(windows, 'Untitled.md', 'Kept.md')
  await windows.vault.userWrite('Kept.md', 'kept\n')
  await windows.vault.delete(windows.vault.file('Passing.md'))
  await delay(1_500)
  check(files(mac).length === 1 && windows.store!.noteState(windows.vault.file('Kept.md') as never) === 'unsent', 'it is a file, and said not to be sent', [files(mac), windows.store!.noteState(windows.vault.file('Kept.md') as never)])
  check((await windows.sync!.notYetSent(100)) !== null, 'disconnected now, it would say so')
  back()
  check(await eventually(() => mac.vault.text('Kept.md') === 'kept\n', 10_000), 'EXPECTED: it is on the Mac once the network is back', holds(mac))
  await delay(1_500)
  check(files(mac).join() === 'Kept.md,Old.md' && files(windows).join() === 'Kept.md,Old.md', 'EXPECTED: under its name alone, and the deleted one nowhere', [files(mac), files(windows)])
})

await round('made in a folder another device shares meanwhile', { 'Plans/Hub.md': 'hub\n' }, async ({ mac, windows, pia }) => {
  // Nobody answers what it is asked about a note found in the folder.
  for (const device of [mac, windows]) device.moveInAnswer = null
  const back = offline(windows)
  await windows.vault.userCreate('Plans/Secret.md', PRIVATE)
  await mac.folders!.share('Plans', pia.accountId, 'write', false)
  check(await eventually(() => says(pia, 'hub'), 15_000), 'Pia has the folder', files(pia))
  back()
  await delay(6_000)
  check(!says(pia, 'nobody is to read'), 'EXPECTED: the private note is not with Pia, unasked', holds(pia))
  check(says(windows, 'nobody is to read'), 'and still there', holds(windows))
})

await end()
