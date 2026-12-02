/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { styleText } from 'node:util';
import semver, { type ReleaseType } from 'semver';
import { getSuggestedVersion, provideNewVersion } from './providenewversion.js';
import { logInfo } from './loginfo.js';
import { detectReleaseChannel } from './detectreleasechannel.js';
import { validateInputVersion } from './validateinputversion.js';
import { InternalError } from './internalerror.js';
import type { ChangelogReleaseType, SectionsWithEntries } from '../types.js';

export type DetermineNextVersionOptions = {
	sections: SectionsWithEntries;
	currentVersion: string;
	packageName: string;
	nextVersion: string | undefined;
	releaseType: ChangelogReleaseType;
	acceptSuggestedVersion?: boolean;
	preview?: boolean;
	strict?: boolean;
};

/**
 * Determines the next version for a single package or a mono-repository setup based on
 * the change sections, user input, and semantic versioning rules.
 *
 * The function handles:
 * * Automatic version bump calculation from categorized changelog sections (major, minor, patch).
 * * Version bump for prerelease channels.
 * * User prompts for version input when no explicit version is provided.
 */
export async function determineNextVersion( options: DetermineNextVersionOptions ): Promise<string> {
	const { sections, currentVersion, packageName, nextVersion: requestedVersion, releaseType } = options;

	const normalizeVersion = options.strict || options.preview;
	const nextVersion = normalizeVersion && requestedVersion ? semver.valid( requestedVersion ) || requestedVersion : requestedVersion;
	const areErrorsPresent = !!sections.invalid.entries.length;
	const areWarningsPresent = Object.values( sections ).some( section =>
		section.entries.some( entry => entry.data.validations && entry.data.validations.length > 0 )
	);

	const shouldRejectInvalidEntries = options.preview || options.acceptSuggestedVersion || ( options.strict && nextVersion );

	if ( shouldRejectInvalidEntries && ( areErrorsPresent || areWarningsPresent ) ) {
		throw new InternalError( 'Invalid changelog entries detected. Fix the entries before running without prompts.' );
	}

	if ( nextVersion ) {
		logInfo( `○ ${ styleText( 'cyan', `Determined the next version to be ${ nextVersion }.` ) }` );

		const isLegacyNightlyVersion = !options.strict && !options.preview && nextVersion.startsWith( '0.0.0-' );

		if ( isLegacyNightlyVersion ) {
			return nextVersion;
		}

		const validationResult = await validateInputVersion( {
			newVersion: nextVersion,
			suggestedVersion: nextVersion,
			version: currentVersion,
			releaseType,
			packageName,
			...( options.preview && { skipAvailabilityCheck: true } )
		} );

		if ( typeof validationResult === 'string' ) {
			throw new InternalError( validationResult );
		}

		return nextVersion;
	}

	logInfo( `○ ${ styleText( 'cyan', 'Determining the new version...' ) }` );

	let bumpType: ReleaseType = 'patch';

	if ( sections.major.entries.length || sections.breaking.entries.length ) {
		bumpType = 'major';
	} else if ( sections.minor.entries.length || sections.feature.entries.length ) {
		bumpType = 'minor';
	}

	if ( releaseType === 'prerelease' || releaseType === 'prerelease-promote' ) {
		// When already on a prerelease channel, continuing or promoting uses the plain `prerelease` bump.
		// Initiating a prerelease from a stable version uses `premajor` / `preminor` / `prepatch` based on commits.
		bumpType = semver.prerelease( currentVersion ) ? 'prerelease' : `pre${ bumpType }` as ReleaseType;
	}

	const releaseChannel = detectReleaseChannel( currentVersion, releaseType === 'prerelease-promote' );

	if ( options.acceptSuggestedVersion || options.preview ) {
		const suggestedVersion = getSuggestedVersion( bumpType, currentVersion, releaseChannel, releaseType );

		if ( !suggestedVersion || !semver.gt( suggestedVersion, currentVersion ) ) {
			throw new InternalError( `Cannot suggest a newer version for "${ currentVersion }" and release type "${ releaseType }".` );
		}

		if ( !options.preview ) {
			const result = await validateInputVersion( {
				newVersion: suggestedVersion,
				suggestedVersion,
				version: currentVersion,
				releaseType,
				packageName
			} );

			if ( result !== true ) {
				throw new InternalError( result );
			}
		}

		return suggestedVersion;
	}

	const userProvidedVersion = await provideNewVersion( {
		packageName,
		bumpType,
		releaseType,
		version: currentVersion,
		releaseChannel,
		displayValidationWarning: areErrorsPresent || areWarningsPresent
	} );

	return normalizeVersion ? semver.valid( userProvidedVersion ) || userProvidedVersion : userProvidedVersion;
}
