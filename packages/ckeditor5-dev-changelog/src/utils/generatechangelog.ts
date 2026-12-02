/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { styleText } from 'node:util';
import { format } from 'date-fns';
import semver from 'semver';
import { workspaces } from '@ckeditor/ckeditor5-dev-utils';
import { groupEntriesBySection } from './groupentriesbysection.js';
import { displayChanges } from './displaychanges.js';
import { modifyChangelog } from './modifychangelog.js';
import { determineNextVersion } from './determinenextversion.js';
import { findPackages } from './findpackages.js';
import { composeReleaseSummary } from './composereleasesummary.js';
import { findChangelogEntryPaths } from './findchangelogentrypaths.js';
import { parseChangelogEntries } from './parsechangelogentries.js';
import { filterVisibleSections } from './filtervisiblesections.js';
import { logInfo } from './loginfo.js';
import { composeChangelog } from './composechangelog.js';
import { removeChangelogEntryFiles } from './removechangelogentryfiles.js';
import { moveChangelogEntryFiles } from './movechangelogentryfiles.js';
import { commitChanges } from './commitchanges.js';
import { InternalError } from './internalerror.js';
import { promptReleaseType } from './promptreleasetype.js';
import { getReleaseType } from './getreleasetype.js';
import { prepareChangelogBranch } from './preparechangelogbranch.js';
import type { ConfigBase, GenerateChangelogEntryPoint, MonoRepoConfigBase } from '../types.js';
import { UserAbortError } from './useraborterror.js';

type GenerateChangelogConfig = ConfigBase & MonoRepoConfigBase & { isSinglePackage: boolean };

/**
 * Orchestrates the full changelog generation workflow.
 *
 * This function:
 * * Reads the current package version and metadata.
 * * Locates all changelog entry files from the main and external repositories.
 * * Parses, validates, and groups entries by their section.
 * * Optionally displays the changes for manual inspection.
 * * Prompts for the next version if not provided via `options.nextVersion`.
 * * Computes the released package information based on version changes.
 * * Assembles a new changelog based on the visible entries.
 * * Optionally writes the new changelog to disk and removes the processed entry files.
 * * Commits the changes (changelog and removed files) to the Git repository.
 *
 * If `disableFilesystemOperations` is enabled, file operations (writing/committing) will be skipped,
 * and the assembled changelog object will be returned instead.
 */
const main: GenerateChangelogEntryPoint<GenerateChangelogConfig> = async options => {
	const {
		nextVersion,
		releaseType: requestedReleaseType,
		acceptSuggestedVersion,
		createBranch,
		strict,
		preview,
		packagesDirectory,
		isSinglePackage,
		transformScope,
		npmPackageToCheck,
		linkFilter,
		shouldSkipLinks,
		cwd = process.cwd(),
		externalRepositories = [],
		date = format( new Date(), 'yyyy-MM-dd' ),
		shouldIgnoreRootPackage = false,
		disableFilesystemOperations = false
	} = options;

	const { version: currentVersion, name: rootPackageName } = await workspaces.getPackageJson( cwd, { async: true } );

	if ( strict || preview ) {
		if ( !semver.valid( currentVersion ) ) {
			throw new InternalError( `Invalid current version in package.json for "${ cwd }".` );
		}

		if ( nextVersion !== undefined && !semver.valid( nextVersion ) ) {
			throw new InternalError( 'Please provide a valid version.' );
		}
	}

	const packagesMetadata = await findPackages( {
		cwd,
		packagesDirectory,
		shouldIgnoreRootPackage,
		externalRepositories
	} );

	if ( requestedReleaseType === 'prerelease-promote' ) {
		const [ currentChannel ] = semver.prerelease( currentVersion ) || [];
		const [ nextChannel ] = nextVersion ? semver.prerelease( nextVersion ) || [] : [];

		if ( currentChannel !== 'alpha' && currentChannel !== 'beta' ) {
			throw new InternalError( 'Only an alpha or beta release can be promoted to another prerelease channel.' );
		}

		if ( nextVersion && currentChannel === nextChannel ) {
			throw new InternalError( 'Use the prerelease release type to continue on the current channel.' );
		}
	}

	const defaultReleaseType = acceptSuggestedVersion || preview ? 'latest' : undefined;
	const releaseType = requestedReleaseType || ( nextVersion ?
		getReleaseType( currentVersion, nextVersion ) :
		defaultReleaseType || await promptReleaseType( currentVersion )
	);

	const entryPaths = await findChangelogEntryPaths( {
		cwd,
		externalRepositories,
		linkFilter,
		shouldSkipLinks,
		includeSubdirectories: releaseType === 'latest' || releaseType === 'prerelease-promote',
		...( ( strict || preview ) && { failOnReadError: true } )
	} );

	const parsedChangesetFiles = await parseChangelogEntries( entryPaths, isSinglePackage );
	const sectionsWithEntries = groupEntriesBySection( {
		packagesMetadata,
		transformScope,
		isSinglePackage,
		files: parsedChangesetFiles
	} );

	// Exit when no changelog entries exist.
	if ( !parsedChangesetFiles.length ) {
		if ( preview ) {
			return null as any;
		}

		const message = 'No changelog entries found, so there is nothing to prepare a changelog from.';

		if ( strict && !disableFilesystemOperations ) {
			throw new InternalError( message );
		}

		logInfo( '' );
		logInfo( styleText( 'bold', `ℹ️  ${ message }` ) );

		return disableFilesystemOperations ? '' as any : undefined;
	}

	// Log changes in the console only when `nextVersion` is not provided.
	if ( !nextVersion || strict || preview ) {
		displayChanges( {
			isSinglePackage,
			transformScope,
			sections: sectionsWithEntries
		} );
	}

	// Display a prompt to provide a new version in the console.
	const newVersion = await determineNextVersion( {
		currentVersion,
		nextVersion,
		releaseType,
		...( acceptSuggestedVersion && { acceptSuggestedVersion } ),
		...( preview && { preview } ),
		...( strict && { strict } ),
		sections: sectionsWithEntries,
		packageName: shouldIgnoreRootPackage ? npmPackageToCheck! : rootPackageName
	} );

	const releasedPackagesInfo = await composeReleaseSummary( {
		currentVersion,
		newVersion,
		packagesMetadata,
		sections: sectionsWithEntries
	} );

	const newChangelog = await composeChangelog( {
		currentVersion,
		cwd,
		date,
		newVersion,
		isSinglePackage,
		releasedPackagesInfo,
		sections: filterVisibleSections( sectionsWithEntries )
	} );

	const branch = `changelog_v${ newVersion }`;

	if ( preview ) {
		return { version: newVersion, branch, changelog: newChangelog } as any;
	}

	if ( disableFilesystemOperations ) {
		return newChangelog as any;
	}

	if ( createBranch || strict ) {
		await prepareChangelogBranch(
			entryPaths.filter( entry => entry.isRoot || entry.filePaths.length ),
			createBranch ? branch : undefined
		);
	}

	let pathsToCommit = entryPaths;

	// Handle changelog entry files based on release type.
	if ( releaseType === 'latest' ) {
		await removeChangelogEntryFiles( entryPaths );
	} else {
		pathsToCommit = await moveChangelogEntryFiles( entryPaths );
	}

	await modifyChangelog( newChangelog, cwd );
	await commitChanges(
		newVersion,
		pathsToCommit.map( ( { cwd, isRoot, filePaths } ) => ( { cwd, isRoot, filePaths } ) )
	);

	logInfo( '○ ' + styleText( 'green', 'Done!' ) );
};

/**
 * Entry point for generating a changelog with error handling.
 *
 * This wrapper ensures that:
 * * Interruptions from the user (e.g., Ctrl+C or intentional aborts) exit with code 1.
 * * Expected and unexpected internal errors are logged to the console and exit with code 1.
 * * Other unexpected errors are re-thrown for higher-level handling.
 */
export const generateChangelog: GenerateChangelogEntryPoint<GenerateChangelogConfig> = async options => {
	return main( options )
		.catch( error => {
			if ( options.preview || !( error instanceof InternalError || isExpectedError( error ) ) ) {
				throw error;
			} else {
				console.error( styleText( 'red', 'Error: ' + error.message ) );
				process.exit( 1 );
			}
		} );
};

function isError( error: unknown ): error is Error {
	return typeof error === 'object' && error !== null && 'message' in error;
}

function isExpectedError( error: unknown ): boolean {
	if ( isError( error ) && error.message.includes( 'User force closed the prompt with SIGINT' ) ) {
		return true;
	}

	if ( error instanceof UserAbortError ) {
		return true;
	}

	return false;
}
