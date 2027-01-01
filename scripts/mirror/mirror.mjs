// The mirror Obsidian installs Mycel from: `johnnyjack123/mycel` holds the plugin as it was released and what it is built
// from, nothing else. Everything is developed here, in `mycel-dev` (the user, 2026-12-31): Obsidian's community directory
// reviews a plugin's whole repository, and its rules for code that runs in Obsidian do not fit the servers and the link's
// page.
//
//   node scripts/mirror/mirror.mjs check       the mirror of this commit, built on its own in a temporary folder: the
//                                              main.js must be the one built here, to the byte. CI runs it.
//   node scripts/mirror/mirror.mjs branch      after the same check, a commit on top of the mirror's main, pushed there as
//                                              `release/<version>` - for the directory's preview scan
//   node scripts/mirror/mirror.mjs release     tags that branch's commit with the version: the mirror's own workflow builds
//                                              it and makes the release. Only once this repository's run for the tag is
//                                              green, so the servers' images are out before the plugin.
//   node scripts/mirror/mirror.mjs main        the mirror's main moves on to it, once the release is out: Obsidian reads
//                                              there which version to fetch
//   node scripts/mirror/mirror.mjs update      for a README or an address between two releases: pushed as `update/<version>`,
//                                              refused unless it builds the main.js already released. `main` then takes it
//                                              over, once the directory's preview scan of it showed no error
//
// The mirror is put together from git's objects alone - no checkout of it is needed, and no file here is touched. It is
// pushed from a developer's machine, with their own access: no key to the other repository lies in CI.
import { execFileSync, execSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Guard } from 'fsguard'
import { TAKEN } from './taken.mjs'

const DEV = 'https://github.com/johnnyjack123/mycel-dev'
/** MYCEL_MIRROR names another to try the commands on: a bare repository in a temporary folder. */
const MIRROR = process.env.MYCEL_MIRROR || 'https://github.com/johnnyjack123/mycel.git'

/** Files of the mirror alone, laid out as they lie there. */
const OWN = 'scripts/mirror/files/'
/** What building the plugin needs; the rest of its development dependencies is for the tests, which stay here. */
const BUILDS_WITH = /^(esbuild|typescript|obsidian|tslib|@types\/node|@codemirror\/.*|@lezer\/.*)$/

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const guard = new Guard({ markerId: 'mycel-mirror', requireMarker: true, maxDeleteFiles: 50_000, maxDeleteBytes: 2 * 1024 ** 3 })
// The bundle built here, to compare with; everything else of this repository is read through git.
guard.addRoot(path.join(root, 'packages/plugin'), 'read-only', { name: 'plugin' })
const runs = path.join(tmpdir(), 'mycel-mirror')
const work = path.join(runs, String(process.pid))
// A folder of each run's own, made here and deleted at the end with what npm installs into it.
guard.addRoot(runs, ['read', 'create', 'modify', 'delete', 'rename'], { name: 'work', create: true })

const run = (command, args, options = {}) => execFileSync(command, args, { cwd: root, maxBuffer: 1024 ** 3, ...options })
const npm = (args, cwd) => execSync(`npm ${args}`, { cwd, stdio: 'inherit' })
const git = (...args) => run('git', args, { encoding: 'utf8' }).trim()
const show = (file) => run('git', ['show', `HEAD:${file}`], { encoding: 'utf8' })

/** Reads what the mirror needs of a package.json: how it is named, built and what for. */
function packages() {
  const edit = (file, change) => {
    const found = JSON.parse(show(file))
    change(found)
    return `${JSON.stringify(found, null, 2)}\n`
  }
  return {
    'package.json': edit('package.json', (it) => {
      it.scripts = { build: 'npm run build -w @mycel/plugin' }
    }),
    'packages/shared/package.json': edit('packages/shared/package.json', (it) => {
      it.exports = { '.': it.exports['.'], './crypto': it.exports['./crypto'] }
      delete it.dependencies
      delete it.devDependencies
      delete it.scripts
    }),
    'packages/plugin/package.json': edit('packages/plugin/package.json', (it) => {
      it.scripts = { build: it.scripts.build }
      for (const name of Object.keys(it.devDependencies ?? {})) if (!BUILDS_WITH.test(name)) delete it.devDependencies[name]
    })
  }
}

/** The README, saying what this repository is, its links leading where the pages are. */
function readme() {
  const NOTICE = /<!-- repository -->[\s\S]*?<!-- \/repository -->/
  const text = show('README.md').replace(/\r\n/g, '\n')
  if (!NOTICE.test(text)) throw new Error('README.md no longer has the part that says which repository it is in')
  const said = `> [!IMPORTANT]
> **This repository is a mirror.** It holds the plugin as it was released, for Obsidian to install. Mycel is developed in
> **[johnnyjack123/mycel-dev](${DEV})** - the servers, the tests and the documentation are there. Please go there for
> [bugs and ideas](${DEV}/issues) and to [contribute](${DEV}/blob/main/CONTRIBUTING.md); neither is taken here.`
  return text.replace(NOTICE, said).replace(/\]\((docs\/[^)]*)\)/g, (_, page) => `](${DEV}/${page.endsWith('/') ? 'tree' : 'blob'}/main/${page})`)
}

/** Puts files and texts into a git tree of their own, through an index of its own. */
function treeOf(entries) {
  const env = { ...process.env, GIT_INDEX_FILE: path.join(work, 'index') }
  const lines = entries.map(({ mode, id, file }) => `${mode} ${id}\t${file}`).join('\n')
  run('git', ['read-tree', '--empty'], { env })
  run('git', ['update-index', '--add', '--index-info'], { env, input: `${lines}\n` })
  return run('git', ['write-tree'], { env, encoding: 'utf8' }).trim()
}

const blob = (text) => run('git', ['hash-object', '-w', '--stdin'], { input: text, encoding: 'utf8' }).trim()

function mirrored() {
  const entries = new Map()
  for (const line of git('ls-tree', '-r', '-z', 'HEAD').split('\0').filter(Boolean)) {
    const [, mode, id, file] = /^(\d+) \w+ (\w+)\t(.*)$/.exec(line)
    if (TAKEN.some((wanted) => wanted.test(file))) entries.set(file, { mode, id, file })
    if (file.startsWith(OWN)) entries.set(file.slice(OWN.length), { mode, id, file: file.slice(OWN.length) })
  }
  const put = (file, text) => entries.set(file, { mode: '100644', id: blob(text), file })
  for (const [file, text] of Object.entries(packages())) put(file, text)
  put('README.md', readme())
  // The lock file of what is left: this repository's, with everything nobody asks for any more taken out.
  put('package-lock.json', show('package-lock.json'))
  const place = path.join(work, 'lock')
  unpack(treeOf([...entries.values()]), place)
  npm('install --package-lock-only --ignore-scripts --no-audit --no-fund', place)
  put('package-lock.json', guard.readTextSync(path.join(place, 'package-lock.json')).replace(/\r\n/g, '\n'))
  return treeOf([...entries.values()])
}

function unpack(tree, place) {
  guard.createDirSync(place)
  run('tar', ['-xf', '-'], { cwd: place, input: run('git', ['archive', tree]) })
}

/** Builds the mirror as Obsidian's directory and its own workflow do, and compares the bundle with the one built here. */
function verify(tree) {
  const place = path.join(work, 'mirror')
  unpack(tree, place)
  npm('ci --no-audit --no-fund', place)
  npm('run build', place)
  const built = guard.readSync(path.join(place, 'packages/plugin/main.js'))
  const here = path.join(root, 'packages/plugin/main.js')
  if (!guard.existsSync(here)) throw new Error('there is no main.js here to compare with: npm run build:plugin')
  if (!Buffer.from(built).equals(Buffer.from(guard.readSync(here)))) throw new Error("the mirror's main.js is not the one built here")
  console.log(`The mirror of ${git('rev-parse', '--short', 'HEAD')} builds the same main.js, ${built.length} bytes.`)
}

/** One commit on top of the mirror's main, naming the commit here it was made from. */
function commitOnMain(tree, subject) {
  git('fetch', '--no-tags', MIRROR, 'refs/heads/main')
  return git('commit-tree', tree, '-p', git('rev-parse', 'FETCH_HEAD'), '-m', subject, '-m', `Made from ${DEV}/commit/${git('rev-parse', 'HEAD')}`)
}

/** What a release says of itself: written for whoever installs it, short enough to be read (the user, 2027-01-01). */
function releaseNotes() {
  const file = `docs/releases/${version}.md`
  if (!git('ls-tree', '--name-only', 'HEAD', file)) throw new Error(`${file} is missing: what is new since the release before, in a few lines`)
  return show(file).replace(/\r\n/g, '\n').trim()
}

function prepared() {
  const changed = git('status', '--porcelain')
  if (changed !== '') throw new Error(`commit first, the mirror is made from the commit, not from the files:\n${changed}`)
  const tree = mirrored()
  verify(tree)
  return tree
}

const version = JSON.parse(show('packages/plugin/manifest.json')).version
const branch = `release/${version}`
const between = `update/${version}`
const remote = (ref) => git('ls-remote', MIRROR, ref).split('\t')[0]

const commands = {
  check: () => void prepared(),

  branch() {
    if (JSON.parse(show('manifest.json')).version !== version) throw new Error("the root's manifest.json does not name this version: it is no release")
    if (remote(`refs/tags/${version}`)) throw new Error(`${version} is released already`)
    releaseNotes()
    const commit = commitOnMain(prepared(), `release: ${version}`)
    run('git', ['push', '--force', MIRROR, `${commit}:refs/heads/${branch}`], { stdio: 'inherit' })
    console.log(`Now the directory's preview scan of ${branch}.`)
  },

  release() {
    const commit = remote(`refs/heads/${branch}`)
    if (!commit) throw new Error(`the mirror has no ${branch}: run "branch" first`)
    git('fetch', '--no-tags', MIRROR, `refs/heads/${branch}`)
    const from = /\/commit\/([0-9a-f]{40})$/m.exec(git('log', '-1', '--format=%B', commit))?.[1]
    if (!from || from !== git('rev-parse', `${version}^{commit}`)) throw new Error(`${branch} was not made from the commit tagged ${version} here`)
    const settings = run(process.execPath, ['scripts/settings.mjs', 'notes', version], { encoding: 'utf8' }).trim()
    const notes = [releaseNotes(), settings, `[Every change in detail](${DEV}/blob/${version}/docs/CHANGELOG.md)`].filter(Boolean).join('\n\n')
    // The tag carries the release's notes; it lies in the mirror alone, beside the tag of the same name here.
    const tag = run('git', ['mktag'], {
      input: `object ${commit}\ntype commit\ntag ${version}\ntagger ${git('var', 'GIT_COMMITTER_IDENT')}\n\n${notes}\n`,
      encoding: 'utf8'
    }).trim()
    run('git', ['push', MIRROR, `${tag}:refs/tags/${version}`], { stdio: 'inherit' })
  },

  main() {
    if (!remote(`refs/tags/${version}`)) throw new Error(`${version} is not released`)
    const commit = remote(`refs/heads/${between}`) || remote(`refs/tags/${version}^{}`)
    git('fetch', '--no-tags', MIRROR, commit)
    run('git', ['push', MIRROR, `${commit}:refs/heads/main`], { stdio: 'inherit' })
  },

  update() {
    const tree = prepared()
    const place = path.join(work, 'released')
    guard.createDirSync(place)
    run('gh', ['release', 'download', version, '--repo', 'johnnyjack123/mycel', '--pattern', 'main.js'], { cwd: place, stdio: 'inherit' })
    const released = Buffer.from(guard.readSync(path.join(place, 'main.js')))
    if (!released.equals(Buffer.from(guard.readSync(path.join(work, 'mirror/packages/plugin/main.js'))))) {
      throw new Error(`the plugin changed since ${version}: that needs a release`)
    }
    const commit = commitOnMain(tree, `docs: bring the mirror up to date (${version})`)
    run('git', ['push', '--force', MIRROR, `${commit}:refs/heads/${between}`], { stdio: 'inherit' })
    console.log(`Now the directory's preview scan of ${between}, then "main".`)
  }
}

const command = commands[process.argv[2]]
if (!command) {
  console.error('mirror.mjs check | branch | release | main | update')
  process.exit(2)
}
guard.createDirSync(work, { marker: true })
try {
  command()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
} finally {
  guard.deleteTreeSync(work, { permanent: true })
}
