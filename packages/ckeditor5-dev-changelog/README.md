CKEditor 5 Changelog
====================

[![npm version](https://badge.fury.io/js/%40ckeditor%2Fckeditor5-dev-changelog.svg)](https://www.npmjs.com/package/@ckeditor/ckeditor5-dev-changelog)
[![CircleCI](https://circleci.com/gh/ckeditor/ckeditor5-dev.svg?style=shield)](https://app.circleci.com/pipelines/github/ckeditor/ckeditor5-dev?branch=master-v54)

A development tool for handling the changelog preparation in CKEditor 5.

## Installation

Install the package to use it.

```
npm i --save-dev @ckeditor/ckeditor5-dev-changelog
```

## API

This package provides a command-line interface (CLI) and a JavaScript API for generating changelogs.

### Binary scripts

The `ckeditor5-dev-changelog-create-entry` script allows you to create a new changelog entry. By default, it will be created in the
`.changelog/` directory.

### JavaScript API

The JavaScript/TypeScript API can be used as follows:

```ts
import { generateChangelogForMonoRepository, generateChangelogForSingleRepository } from '@ckeditor/ckeditor5-dev-changelog';

await generateChangelogForMonoRepository( { /* options */ } );
await generateChangelogForSingleRepository( { /* options */ } );
```

Review the types to see the available options.

### Suggesting a release version

Use `suggestNextVersion()` to calculate the next version from the root manifest and pending changelog entries. The default release type is stable. Set `packagesDirectory` to `null` for a single package.

```ts
import { suggestNextVersion } from '@ckeditor/ckeditor5-dev-changelog';

const version = await suggestNextVersion( {
	cwd: process.cwd(),
	packagesDirectory: 'packages',
	externalRepositories: [],
	allowBreakingChanges: false
} );
```

The function returns `null` when there are no entries and throws for invalid input. It reads local files without Git, a terminal or an npm registry request. Check the registry separately before publishing.

### Preparing releases without a terminal

In the CKEditor 5 development tools repository, select a branch and run `pnpm run release:prepare-changelog --next-version X.Y.Z`. Use `--yes` to accept the suggestion for a stable release or combine it with `--release-type prerelease` for a prerelease. Use `--dry-run` to inspect the changelog without writing files. Choose either `--next-version` or `--yes`. Unstage any staged files before writing a changelog.

Both APIs accept `allowBreakingChanges: false`. Use `--no-breaking-changes` with the CLI. This also applies when you supply an explicit version. A write with no pending entries, a cancelled run or a failed commit exits with a non-zero status.

## Changelog

See the [`CHANGELOG.md`](https://github.com/ckeditor/ckeditor5-dev/blob/master/packages/ckeditor5-dev-changelog/CHANGELOG.md) file.

## License

Licensed under the terms of [GNU General Public License Version 2 or later](http://www.gnu.org/licenses/gpl.html). For full details about
the license, please check the `LICENSE.md` file.
