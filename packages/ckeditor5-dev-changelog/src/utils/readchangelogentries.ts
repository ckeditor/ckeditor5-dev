/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { findChangelogEntryPaths } from './findchangelogentrypaths.js';
import { parseChangelogEntries } from './parsechangelogentries.js';
import { InternalError } from './internalerror.js';
import type { ChangelogReleaseType, ChangesetPathsWithGithubUrl, ParsedFile } from '../types.js';

type ChangelogEntryOptions = Omit<Parameters<typeof findChangelogEntryPaths>[ 0 ], 'includeSubdirectories'> & {
	releaseType: ChangelogReleaseType;
	isSinglePackage: boolean;
	allowBreakingChanges?: boolean;
};

const BREAKING_CHANGE_TYPES = new Set( [ 'Breaking change', 'Major breaking change', 'Minor breaking change' ] );

export async function readChangelogEntries(
	options: ChangelogEntryOptions
): Promise<{ paths: Array<ChangesetPathsWithGithubUrl>; entries: Array<ParsedFile> }> {
	const { releaseType, isSinglePackage, allowBreakingChanges, ...pathOptions } = options;
	const paths = await findChangelogEntryPaths( {
		...pathOptions,
		includeSubdirectories: releaseType === 'latest' || releaseType === 'prerelease-promote'
	} );
	const entries = await parseChangelogEntries( paths, isSinglePackage );

	if ( allowBreakingChanges === false ) {
		const breakingEntries = entries.filter( entry => BREAKING_CHANGE_TYPES.has( entry.data.type ) );

		if ( breakingEntries.length ) {
			const files = breakingEntries.map( entry => `- ${ entry.changesetPath }` );

			throw new InternalError( [ 'Breaking changes are not allowed in this release.', ...files ].join( '\n' ) );
		}
	}

	return { paths, entries };
}
