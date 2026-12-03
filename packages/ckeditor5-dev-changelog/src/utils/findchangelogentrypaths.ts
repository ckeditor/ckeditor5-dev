/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { workspaces } from '@ckeditor/ckeditor5-dev-utils';
import fs from 'node:fs';
import { glob, type FSOption } from 'glob';
import upath from 'upath';
import { CHANGESET_DIRECTORY } from './constants.js';
import { AsyncArray } from './asyncarray.js';
import type { ChangesetPathsWithGithubUrl, LinkFilter, RepositoryConfig } from '../types.js';

type FindChangelogEntryPathsOptions = {
	cwd: string;
	externalRepositories: Array<RepositoryConfig>;
	linkFilter?: LinkFilter;
	shouldSkipLinks?: boolean;
	includeSubdirectories?: boolean;
	failOnReadError?: boolean;
	resolveRepositoryUrls?: boolean;
};

/**
 * Gathers changelog entry file paths (Markdown files) from the main repository and any configured external repositories.
 */
export async function findChangelogEntryPaths( options: FindChangelogEntryPathsOptions ): Promise<Array<ChangesetPathsWithGithubUrl>> {
	const { cwd, externalRepositories, includeSubdirectories = true, failOnReadError = false, resolveRepositoryUrls = true } = options;
	const globPattern = includeSubdirectories ? '**/*.md' : '*.md';

	return AsyncArray
		.from( Promise.resolve( externalRepositories ) )
		.map( async repo => {
			const changesetGlob = await findEntries( globPattern, repo.cwd, failOnReadError );

			return {
				filePaths: changesetGlob.map( p => upath.normalize( p ) ),
				gitHubUrl: resolveRepositoryUrls ? await workspaces.getRepositoryUrl( repo.cwd, { async: true } ) : '',
				linkFilter: getLinkFilter( repo ),
				cwd: repo.cwd,
				isRoot: false
			};
		} )
		.then( async externalResults => {
			const mainChangesetGlob = await findEntries( globPattern, cwd, failOnReadError );

			const mainEntry = {
				filePaths: mainChangesetGlob.map( p => upath.normalize( p ) ),
				gitHubUrl: resolveRepositoryUrls ? await workspaces.getRepositoryUrl( cwd, { async: true } ) : '',
				linkFilter: getLinkFilter( options ),
				cwd,
				isRoot: true
			};

			return [ mainEntry, ...externalResults ];
		} );
}

async function findEntries( pattern: string, cwd: string, failOnReadError: boolean ): Promise<Array<string>> {
	const globOptions = { cwd: upath.join( cwd, CHANGESET_DIRECTORY ), absolute: true };

	if ( !failOnReadError ) {
		return glob( pattern, globOptions );
	}

	const directory = await fs.promises.stat( globOptions.cwd ).catch( ( error: NodeJS.ErrnoException ) => {
		if ( error.code !== 'ENOENT' ) {
			throw error;
		}
	} );

	if ( !directory ) {
		return [];
	}

	if ( !directory.isDirectory() ) {
		throw new Error( `Expected "${ globOptions.cwd }" to be a directory.` );
	}

	// Glob normally treats unreadable directories as empty. Keep the error so a release cannot use a partial list.
	let readError: NodeJS.ErrnoException | undefined;
	const fileSystem: FSOption = {
		readdir( path, options, callback ) {
			fs.readdir( path, options, ( error, entries ) => {
				if ( error ) {
					readError ??= error;
				}

				callback( error, entries );
			} );
		}
	};

	const paths = await glob( pattern, { ...globOptions, fs: fileSystem } );

	if ( readError ) {
		throw readError;
	}

	return paths;
}

type GetLinkFilterOptions = Pick<FindChangelogEntryPathsOptions, 'shouldSkipLinks' | 'linkFilter'>;

function getLinkFilter( options: GetLinkFilterOptions ): LinkFilter {
	if ( typeof options.shouldSkipLinks === 'boolean' ) {
		return () => !options.shouldSkipLinks;
	}

	return options.linkFilter || ( () => true );
}
