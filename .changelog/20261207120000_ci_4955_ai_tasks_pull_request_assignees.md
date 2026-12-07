---
type: Feature
scope:
  - ckeditor5-dev-agents
---

Targets can now set the `assignees` option. A published run assigns these GitHub users to every report pull request it opens. If assigning fails, or GitHub skips a user without access to the repository, the run reports it as a problem and keeps the pull request.
