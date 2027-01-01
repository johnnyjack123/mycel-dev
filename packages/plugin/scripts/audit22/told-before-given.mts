// A note is marked as shared, and this account's other devices can learn that, before anyone else reads it (1.2.1) - read once more by
// a fresh agent before its release, which found five cases it did not hold in: a folder's note lost its mark when giving it to one more
// person failed, or when that person was taken out again; a sync stopped meanwhile counted as the devices having heard; a note moved into
// a folder that is shared already was given away first; and nothing could be shared while many files went up (1.2.2).
//
// Run: tsx --tsconfig scripts/tsconfig.json scripts/audit22/told-before-given.mts [1-7]
import { check, delay, type Device, end, eventually, files, holds, move, noNetwork, round, says, slowed } from './scene.js'

const PRIVATE = 'nobody is to read this\n'
const SHARED_FOLDER = { 'Old.md': 'old\n', 'Team/B.md': 'b\n' }
const index = ({ room }: { room: string }): boolean => room.startsWith('idx:')
const tried = (share: Promise<unknown>): Promise<string> => share.then(() => 'shared', (error: Error) => error.message)
type Join = { joinFolderNote: (...args: unknown[]) => Promise<unknown> }

/** Windows starts with a private note of its own at the place of one others have: it must not reach them. */
async function keepsItsOwn(windows: Device, pia: Device): Promise<void> {
  check(await windows.boot(), 'Windows starts again')
  await delay(6_000)
  check(!says(pia, 'nobody is to read'), 'EXPECTED: the private note of Windows is not with Pia', holds(pia))
  check(says(windows, 'nobody is to read'), 'and Windows still has it', holds(windows))
}

await round("a folder's note, given to one more person in vain", SHARED_FOLDER, async ({ mac, windows, pia, quin }) => {
  await windows.shutdown()
  windows.vault.offlineWrite('Team/A.md', PRIVATE)
  await mac.vault.userCreate('Team/A.md', 'the team\n')
  await delay(1_500)
  await mac.folders!.share('Team', pia.accountId, 'write', false)
  check(await eventually(() => says(pia, 'the team'), 15_000), 'Pia has the folder', files(pia))
  const docId = mac.index!.docIdForPath('Team/A.md') as string
  const back = noNetwork(mac)
  const said = await tried(mac.sharing!.share(docId, quin.accountId, 'read', false))
  check(said !== 'shared', 'without a network it is not given to Quin', said)
  back()
  await delay(4_000)
  check(mac.index!.isShared(docId), 'EXPECTED: it counts as shared still: Pia has it by the folder', mac.index!.entry(docId))
  await keepsItsOwn(windows, pia)
})

await round("a folder's note, given to one more person and taken back", { 'Team/A.md': 'a\n' }, async ({ mac, pia, quin, share }) => {
  await share('Team', pia)
  const docId = mac.index!.docIdForPath('Team/A.md') as string
  await mac.sharing!.share(docId, quin.accountId, 'read', false)
  check(await eventually(() => files(quin).length === 1, 15_000), 'Quin has it', files(quin))
  await mac.sharing!.revoke(docId, quin.accountId)
  await delay(2_000)
  check(mac.index!.isShared(docId), 'EXPECTED: it counts as shared still: Pia has it by the folder', mac.index!.entry(docId))
})

await round('the sync stopped while giving a note waits', { 'Plan.md': 'the plan\n' }, async ({ mac, pia, quin }) => {
  const docId = mac.index!.docIdForPath('Plan.md') as string
  slowed(mac.socket, 'preparePush', 60_000, index)
  const sharing = tried(mac.sharing!.share(docId, pia.accountId, 'write', true))
  await delay(1_000)
  await mac.shutdown()
  const said = await sharing
  check(said.includes('nothing was shared'), 'EXPECTED: it is not given, and says why', said)
  await delay(2_000)
  check(files(pia).length === 0, 'and Pia has nothing', files(pia))
  check(await mac.boot(), 'the Mac starts again')
  await delay(2_000)
  const again = await tried(mac.sharing!.share(docId, quin.accountId, 'read', false))
  check(again === 'shared' && (await eventually(() => files(quin).length === 1, 15_000)), 'EXPECTED: it can be given after that', again)
})

await round('a note moved into a folder that is shared already, the word of it slow to get out', SHARED_FOLDER, async ({ mac, windows, pia, share }) => {
  await share('Team', pia)
  await windows.shutdown()
  windows.vault.offlineWrite('Team/Plan.md', PRIVATE)
  await mac.vault.userCreate('Plan.md', 'the plan\n')
  await delay(1_500)
  mac.moveInAnswer = 'share'
  windows.moveInAnswer = null
  const api = mac.api as unknown as Join
  const join = api.joinFolderNote
  let quick: () => void = () => undefined
  api.joinFolderNote = async (...args) => {
    // What follows from the answer does not get out for a while: Windows knows then what it was told before.
    quick = slowed(mac.socket, 'preparePush', 4_000, index)
    return join.apply(api, args)
  }
  await move(mac, 'Plan.md', 'Team/Plan.md')
  check(await eventually(() => says(pia, 'the plan'), 20_000), 'Pia has the note', files(pia))
  await keepsItsOwn(windows, pia)
  quick()
  check(files(windows).some((path) => !path.startsWith('Team/') && windows.vault.text(path) === PRIVATE), 'outside the folder, where it stays its own', files(windows))
})

for (const taken of [false, true]) {
  await round(`a note moved into a shared folder, the server's answer ${taken ? 'lost on its way' : 'no'}`, SHARED_FOLDER, async ({ mac, pia, share }) => {
    await share('Team', pia)
    await mac.vault.userCreate('Plan.md', 'the plan\n')
    await delay(1_500)
    const docId = mac.index!.docIdForPath('Plan.md') as string
    mac.moveInAnswer = 'share'
    const api = mac.api as unknown as Join
    const join = api.joinFolderNote
    let marked: boolean | null = null
    api.joinFolderNote = async (...args) => {
      marked = mac.index!.isShared(docId)
      if (taken) await join.apply(api, args)
      throw new Error('no answer')
    }
    await move(mac, 'Plan.md', 'Team/Plan.md')
    check(await eventually(() => marked !== null, 15_000) && marked === true, 'it was marked as shared before it was to go in')
    await delay(2_000)
    check(mac.index!.isShared(docId) === taken, taken ? 'EXPECTED: the mark stays: the server has it in the folder' : 'EXPECTED: the mark goes again: nobody has it', mac.index!.entry(docId))
    api.joinFolderNote = join
  })
}

await round('a note given while the vault index has something new all the time', { 'Plan.md': 'the plan\n' }, async ({ mac, pia }) => {
  const docId = mac.index!.docIdForPath('Plan.md') as string
  const quick = slowed(mac.socket, 'preparePush', 200, index)
  // As while many files go up, each of which the index names once it is there.
  const { doc } = mac.index!
  let n = 0
  const busy = setInterval(() => doc.transact(() => doc.getMap('busy').set('n', (n += 1)), 'local'), 3)
  await delay(1_000)
  const from = Date.now()
  const said = await tried(mac.sharing!.share(docId, pia.accountId, 'write', false))
  clearInterval(busy)
  quick()
  check(said === 'shared', `EXPECTED: shared, after ${Date.now() - from} ms`, said)
  check(await eventually(() => says(pia, 'the plan'), 15_000), 'Pia has the note', files(pia))
})

await end()
