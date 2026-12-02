/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { InternalError } from './internalerror.js';

const execFileAsync = promisify( execFile );

export async function prepareChangelogBranch( repositories: Array<{ cwd: string }>, branch?: string ): Promise<void> {
	const roots = new Set( await Promise.all( repositories.map( async ( { cwd } ) => {
		const { stdout } = await execFileAsync( 'git', [ 'rev-parse', '--show-toplevel' ], { cwd } );

		return stdout.trimEnd();
	} ) ) );

	for ( const cwd of roots ) {
		const { stdout: status } = await execFileAsync( 'git', [ 'status', '--porcelain', '--untracked-files=normal' ], { cwd } );

		if ( status ) {
			throw new InternalError( `The working tree in "${ cwd }" must be clean before preparing the changelog.` );
		}

		if ( branch ) {
			const { stdout: existingBranch } = await execFileAsync(
				'git', [ 'for-each-ref', '--format=%(refname)', `refs/heads/${ branch }` ], { cwd }
			);

			if ( existingBranch ) {
				throw new InternalError( `The branch "${ branch }" already exists in "${ cwd }".` );
			}
		}
	}

	if ( branch ) {
		for ( const cwd of roots ) {
			await execFileAsync( 'git', [ 'switch', '-c', branch ], { cwd } );
		}
	}
}
