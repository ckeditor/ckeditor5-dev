/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { styleText } from 'node:util';
import semver from 'semver';
import { getVersionBump } from './getversionbump.js';
import { getSuggestedVersion } from './getsuggestedversion.js';
import { provideNewVersion } from './providenewversion.js';
import { logInfo } from './loginfo.js';
import { detectReleaseChannel } from './detectreleasechannel.js';
import { validateInputVersion } from './validateinputversion.js';
import { InternalError } from './internalerror.js';
import type { ChangelogReleaseType, SectionName, SectionsWithEntries } from '../types.js';

export type DetermineNextVersionOptions = {
	sections: SectionsWithEntries;
	currentVersion: string;
	packageName: string;
	nextVersion: string | undefined;
	releaseType: ChangelogReleaseType;
	acceptSuggestedVersion?: boolean;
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

	const normalizeVersion = options.strict;
	const nextVersion = normalizeVersion && requestedVersion ? semver.valid( requestedVersion )! : requestedVersion;
	const areErrorsPresent = !!sections.invalid.entries.length;
	const areWarningsPresent = Object.values( sections ).some( section =>
		section.entries.some( entry => entry.data.validations && entry.data.validations.length > 0 )
	);

	const shouldRejectInvalidEntries = options.acceptSuggestedVersion || ( options.strict && nextVersion );

	if ( shouldRejectInvalidEntries && ( areErrorsPresent || areWarningsPresent ) ) {
		throw new InternalError( 'Invalid changelog entries detected. Fix the entries before running without prompts.' );
	}

	if ( nextVersion ) {
		logInfo( `○ ${ styleText( 'cyan', `Determined the next version to be ${ nextVersion }.` ) }` );

		const isLegacyNightlyVersion = !options.strict && nextVersion.startsWith( '0.0.0-' );

		if ( isLegacyNightlyVersion ) {
			return nextVersion;
		}

		const validationResult = await validateInputVersion( {
			newVersion: nextVersion,
			suggestedVersion: nextVersion,
			version: currentVersion,
			releaseType,
			packageName
		} );

		if ( typeof validationResult === 'string' ) {
			throw new InternalError( validationResult );
		}

		return nextVersion;
	}

	logInfo( `○ ${ styleText( 'cyan', 'Determining the new version...' ) }` );

	const sectionNames = Object.keys( sections ) as Array<SectionName>;
	const populatedSections = new Set( sectionNames.filter( name => sections[ name ].entries.length ) );
	const bumpType = getVersionBump( populatedSections, currentVersion, releaseType );

	const releaseChannel = detectReleaseChannel( currentVersion, releaseType === 'prerelease-promote' );

	if ( options.acceptSuggestedVersion ) {
		const suggestedVersion = getSuggestedVersion( bumpType, currentVersion, releaseChannel, releaseType );

		if ( !suggestedVersion || !semver.gt( suggestedVersion, currentVersion ) ) {
			throw new InternalError( `Cannot suggest a newer version for "${ currentVersion }" and release type "${ releaseType }".` );
		}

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

	return normalizeVersion ? semver.valid( userProvidedVersion )! : userProvidedVersion;
}
