/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import type { ReleaseType } from 'semver';
import type { ChangelogReleaseType, SectionName } from '../types.js';

export function getVersionBump(
	sections: ReadonlySet<SectionName>, releaseType: ChangelogReleaseType
): ReleaseType {
	if ( releaseType === 'prerelease' || releaseType === 'prerelease-promote' ) {
		return 'prerelease';
	}

	if ( sections.has( 'major' ) || sections.has( 'breaking' ) ) {
		return 'major';
	}

	if ( sections.has( 'minor' ) || sections.has( 'feature' ) ) {
		return 'minor';
	}

	return 'patch';
}
