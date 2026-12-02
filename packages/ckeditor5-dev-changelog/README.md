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

### Preparing releases without a terminal

In the CKEditor 5 development tools repository, use `pnpm run release:prepare-changelog --yes` to prepare a stable changelog with the suggested version. Pass `--next-version X.Y.Z` to choose a version or `--release-type prerelease` with `--yes` to accept a prerelease suggestion.

The script creates a `changelog_vX.Y.Z` branch before writing files. Start with a clean Git working tree and use `--no-branch` if you have already created the branch. A write with no pending entries, a cancelled run or a failed commit exits with a non-zero status.

Use `pnpm run --silent release:prepare-changelog --dry-run --json` to read the suggested version, branch and changelog without writing files. The JSON result has `version`, `branch` and `changelog` fields. The result is `null` when there are no pending entries. A suggested version in a preview may already exist on npm.

API consumers can pass `acceptSuggestedVersion: true` to accept the suggestion, or `preview: true` to get the same structured result without writing files. Branch creation is opt-in through `createBranch: true`.

## Changelog

See the [`CHANGELOG.md`](https://github.com/ckeditor/ckeditor5-dev/blob/master/packages/ckeditor5-dev-changelog/CHANGELOG.md) file.

## License

Licensed under the terms of [GNU General Public License Version 2 or later](http://www.gnu.org/licenses/gpl.html). For full details about
the license, please check the `LICENSE.md` file.
