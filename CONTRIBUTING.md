# Contributing to Mycel

This is where Mycel is developed: the plugin, the servers, the page a link opens, the tests and the documentation.
[johnnyjack123/mycel](https://github.com/johnnyjack123/mycel) is a mirror that Obsidian installs the plugin from; issues
and pull requests belong here.

## Bugs and ideas

Open an [issue](https://github.com/johnnyjack123/mycel-dev/issues). For a bug, say what you did, what happened and on which
device, and add *Copy the log* from the plugin's settings - it never contains the text of a note. Was something lost or
doubled, keep the copies in the plugin's `backups/` folder until it is understood.

## Changes

- Larger ones: open an issue first, so nobody builds something that does not fit.
- Branch off `main` and open the pull request against it.
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) says how to build and test. [`CLAUDE.md`](CLAUDE.md) holds the architecture
  and the invariants: each comes from a bug that lost data or a risk of exposing notes, and a change has to keep them.
- A fix comes with a test that fails without it. CI runs every suite on each push.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), in English.

What you contribute is published under Mycel's licence, the
[GNU Affero General Public License v3.0 or later](LICENSE.md).
