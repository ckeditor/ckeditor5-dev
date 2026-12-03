/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import semver, { type ReleaseType } from 'semver';
import type { ReleaseChannel } from '../types.js';

export function getSuggestedVersion( bumpType: ReleaseType, version: string, releaseChannel: ReleaseChannel ): string | null {
	if ( bumpType === 'prerelease' ) {
		return releaseChannel === 'latest' ?
			semver.inc( version, 'premajor', 'alpha' ) :
			semver.inc( version, bumpType, releaseChannel );
	}

	return semver.inc( version, bumpType );
}
