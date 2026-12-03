/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import semver from 'semver';
import { InternalError } from './internalerror.js';
import type { ChangelogReleaseType } from '../types.js';

export function validateReleaseOptions( currentVersion: string, releaseType?: ChangelogReleaseType, nextVersion?: string ): void {
	if ( !semver.valid( currentVersion ) ) {
		throw new InternalError( 'Invalid current version in package.json.' );
	}

	if ( nextVersion !== undefined && !semver.valid( nextVersion ) ) {
		throw new InternalError( 'Please provide a valid version.' );
	}

	if ( releaseType === 'prerelease-promote' ) {
		const [ currentChannel ] = semver.prerelease( currentVersion ) || [];
		const [ nextChannel ] = nextVersion ? semver.prerelease( nextVersion ) || [] : [];

		if ( currentChannel !== 'alpha' && currentChannel !== 'beta' ) {
			throw new InternalError( 'Only an alpha or beta release can be promoted to another prerelease channel.' );
		}

		if ( currentChannel === nextChannel ) {
			throw new InternalError( 'Use the prerelease release type to continue on the current channel.' );
		}
	}
}
