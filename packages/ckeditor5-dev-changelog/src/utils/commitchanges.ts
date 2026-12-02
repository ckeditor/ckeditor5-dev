/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { styleText } from 'node:util';
import upath from 'upath';
import { tools } from '@ckeditor/ckeditor5-dev-utils';
import { logInfo } from './loginfo.js';
import { InternalError } from './internalerror.js';
import { CHANGELOG_FILE } from './constants.js';
import type { ChangesetPathsWithGithubUrl } from '../types.js';

type RepositoryData = Pick<ChangesetPathsWithGithubUrl, 'cwd' | 'isRoot' | 'filePaths'>;

export async function commitChanges( version: string, repositories: Array<RepositoryData> ): Promise<void> {
	const message = `Changelog for v${ version }. [skip ci]`;

	logInfo( `○ ${ styleText( 'cyan', 'Committing changes...' ) }` );

	for ( const { cwd, isRoot, filePaths } of repositories ) {
		// Copy to avoid modifying the original array.
		const files = filePaths.slice( 0 );

		if ( isRoot ) {
			files.unshift( upath.join( cwd, CHANGELOG_FILE ) );
		}

		logInfo( `◌ Processing "${ cwd }".`, { indent: 1 } );

		await tools.commit( { cwd, message, files } )
			.catch( error => {
				throw new InternalError( `Could not commit changelog changes in "${ cwd }". ${ error.message }` );
			} );
	}
}
