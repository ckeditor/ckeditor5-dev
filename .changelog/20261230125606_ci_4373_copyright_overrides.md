---
type: Minor breaking change
scope:
  - ckeditor5-dev-license-checker
---

The `validateLicenseFiles()` function now checks the entries of the `copyrightOverrides` option. An entry for a dependency from `package.json` must set `version` to the installed version of that dependency. The validation fails when the dependency is removed from `package.json` or when another version is installed. An entry for a library that is not in `package.json`, for example a bundled one, must set `additional: true`.

The function also looks for the dependencies of a package starting from the directory of that package. Before, it started from the parent directory, so a project that validates its root needed an override for each dependency.
