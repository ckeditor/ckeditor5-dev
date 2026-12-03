/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import semver, { type ReleaseType } from 'semver';
import type { ChangelogReleaseType, SectionName } from '../types.js';

export function getVersionBump(
	sections: ReadonlySet<SectionName>, currentVersion: string, releaseType: ChangelogReleaseType
): ReleaseType {
	let bumpType: ReleaseType = 'patch';

	if ( sections.has( 'major' ) || sections.has( 'breaking' ) ) {
		bumpType = 'major';
	} else if ( sections.has( 'minor' ) || sections.has( 'feature' ) ) {
		bumpType = 'minor';
	}

	if ( releaseType === 'prerelease' || releaseType === 'prerelease-promote' ) {
		// When already on a prerelease channel, continuing or promoting uses the plain `prerelease` bump.
		// Initiating a prerelease from a stable version uses `premajor` / `preminor` / `prepatch` based on commits.
		bumpType = semver.prerelease( currentVersion ) ? 'prerelease' : `pre${ bumpType }` as ReleaseType;
	}

	return bumpType;
}
