---
type: Feature
scope:
  - ckeditor5-dev-changelog
---

Use `suggestNextVersion()` to calculate a release version from pending changelog entries without Git, prompts or npm. The generator can also reject breaking changes on request. The release script accepts an explicit or suggested version without a terminal and returns exit code 1 when a run is cancelled or a commit fails. Previously, a cancelled run returned 0.
