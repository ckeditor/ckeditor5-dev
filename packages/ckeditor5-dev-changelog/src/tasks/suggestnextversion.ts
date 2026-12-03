/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import semver from 'semver';
import { workspaces } from '@ckeditor/ckeditor5-dev-utils';
import { classifyEntry } from '../utils/classifyentry.js';
import { detectReleaseChannel } from '../utils/detectreleasechannel.js';
import { findPackages } from '../utils/findpackages.js';
import { getSuggestedVersion } from '../utils/getsuggestedversion.js';
import { getVersionBump } from '../utils/getversionbump.js';
import { InternalError } from '../utils/internalerror.js';
import { readChangelogEntries } from '../utils/readchangelogentries.js';
import type { ChangelogReleaseType, RepositoryConfig, SectionName } from '../types.js';

type RepositoryPaths = Pick<RepositoryConfig, 'cwd' | 'packagesDirectory'>;

export type SuggestNextVersionOptions = RepositoryPaths & {
	externalRepositories?: Array<RepositoryPaths>;
	shouldIgnoreRootPackage?: boolean;
	allowBreakingChanges?: boolean;
	releaseType?: ChangelogReleaseType;
};

/**
 * Suggests the next version from the manifest and pending changelog entries.
 * Returns null for a valid setup with no entries, and throws for invalid input.
 */
export async function suggestNextVersion( options: SuggestNextVersionOptions ): Promise<string | null> {
	const {
		cwd,
		packagesDirectory,
		externalRepositories = [],
		releaseType = 'latest',
		shouldIgnoreRootPackage,
		allowBreakingChanges
	} = options;
	const { version: currentVersion } = await workspaces.getPackageJson( cwd, { async: true } );

	if ( !semver.valid( currentVersion ) ) {
		throw new InternalError( `Invalid current version in package.json for "${ cwd }".` );
	}

	const isPromotion = releaseType === 'prerelease-promote';

	if ( isPromotion ) {
		const [ currentChannel ] = semver.prerelease( currentVersion ) || [];

		if ( currentChannel !== 'alpha' && currentChannel !== 'beta' ) {
			throw new InternalError( 'Only an alpha or beta release can be promoted to another prerelease channel.' );
		}
	}

	await Promise.all( externalRepositories.map( repository => workspaces.getPackageJson( repository.cwd, { async: true } ) ) );

	const isSinglePackage = packagesDirectory === null;
	const { entries } = await readChangelogEntries( {
		cwd,
		externalRepositories,
		isSinglePackage,
		releaseType,
		allowBreakingChanges,
		failOnReadError: true,
		resolveRepositoryUrls: false
	} );

	if ( !entries.length ) {
		return null;
	}

	const packages = await findPackages( { cwd, packagesDirectory, externalRepositories, shouldIgnoreRootPackage } );
	const packageNames = [ ...packages.keys() ];
	const sections = new Set<SectionName>();

	for ( const entry of entries ) {
		const { validatedEntry, section } = classifyEntry( entry, packageNames, isSinglePackage );

		if ( section === 'invalid' || validatedEntry.data.validations.length ) {
			const diagnostics = validatedEntry.data.validations.join( ' ' );

			throw new InternalError( `Invalid changelog entry "${ entry.changesetPath }". ${ diagnostics }` );
		}

		sections.add( section );
	}

	const bumpType = getVersionBump( sections, currentVersion, releaseType );
	const channel = detectReleaseChannel( currentVersion, isPromotion );
	const version = semver.valid( getSuggestedVersion( bumpType, currentVersion, channel, releaseType ) );

	if ( !version ) {
		throw new InternalError( `Cannot suggest a newer version for "${ currentVersion }" and release type "${ releaseType }".` );
	}

	return version;
}
