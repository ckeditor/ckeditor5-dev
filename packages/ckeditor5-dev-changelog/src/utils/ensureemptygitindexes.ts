/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { tools } from '@ckeditor/ckeditor5-dev-utils';
import { InternalError } from './internalerror.js';

export async function ensureEmptyGitIndexes( repositories: Array<{ cwd: string }> ): Promise<void> {
	for ( const { cwd } of repositories ) {
		const stagedFiles = await tools.shExec( 'git diff --cached --name-only --no-relative --', {
			async: true,
			cwd,
			verbosity: 'silent'
		} ).catch( error => {
			throw new InternalError( `Could not read the Git index in "${ cwd }". Check that it is a Git working tree.`, { cause: error } );
		} );

		if ( stagedFiles ) {
			throw new InternalError( `Unstage changes in "${ cwd }" before preparing the changelog.` );
		}
	}
}
