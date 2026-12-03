/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { tools } from '@ckeditor/ckeditor5-dev-utils';
import { InternalError } from './internalerror.js';

export async function ensureEmptyGitIndexes( repositories: Array<{ cwd: string }> ): Promise<void> {
	for ( const { cwd } of repositories ) {
		const status = await tools.shExec( 'git status --porcelain --untracked-files=no', {
			async: true,
			cwd,
			verbosity: 'error'
		} );

		const hasStagedChanges = status.split( '\n' ).some( line => line.length && !line.startsWith( ' ' ) );

		if ( hasStagedChanges ) {
			throw new InternalError( `Unstage changes in "${ cwd }" before preparing the changelog.` );
		}
	}
}
