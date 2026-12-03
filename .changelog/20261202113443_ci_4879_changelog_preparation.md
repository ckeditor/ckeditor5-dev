---
type: Feature
scope:
  - ckeditor5-dev-changelog
---

Use `suggestNextVersion()` to calculate a release version from pending changelog entries without Git, prompts or npm. The generator can also reject breaking changes on request. The release script accepts an explicit or suggested version without a terminal.

Calls to `generateChangelogForMonoRepository()` and `generateChangelogForSingleRepository()` now reject writes with no pending entries or with files already staged in Git. An explicit `nextVersion` fails if pending entries are invalid or have validation warnings, and unreadable `.changelog` directories fail the run. Synthetic `0.0.0-*` versions skip version validation only in dry runs. Cancelled runs and failed commits now exit with code 1. Previously, a cancelled run returned 0.
