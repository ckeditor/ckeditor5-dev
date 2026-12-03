/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureEmptyGitIndexes } from '../../src/utils/ensureemptygitindexes.js';

describe( 'ensureEmptyGitIndexes()', () => {
	let directory: string;
	let main: string;
	let external: string;

	beforeEach( async () => {
		directory = await fs.mkdtemp( path.join( os.tmpdir(), 'changelog-branches-' ) );
		main = await createRepository( 'main' );
		external = await createRepository( 'external' );
	} );

	afterEach( async () => {
		await fs.rm( directory, { recursive: true, force: true } );
	} );

	it( 'checks both Git roots and leaves their branches as they were', async () => {
		const nested = path.join( main, 'nested' );

		await fs.mkdir( nested );
		await ensureEmptyGitIndexes( [ { cwd: main }, { cwd: nested }, { cwd: external } ] );

		expect( git( main, 'branch', '--show-current' ) ).toBe( 'base' );
		expect( git( external, 'branch', '--show-current' ) ).toBe( 'base' );
	} );

	it( 'fails when a source directory belongs to no Git working tree', async () => {
		await expect( ensureEmptyGitIndexes( [ { cwd: directory } ] ) ).rejects.toThrow( 'Could not read the Git index' );
	} );

	it( 'rejects staged files from anywhere in the Git root', async () => {
		await ensureEmptyGitIndexes( [ { cwd: main } ] );
		expect( git( main, 'branch', '--show-current' ) ).toBe( 'base' );

		await fs.writeFile( path.join( main, 'unrelated.txt' ), 'Unrelated changes.' );
		const nested = path.join( main, 'nested' );

		await fs.mkdir( nested );
		await ensureEmptyGitIndexes( [ { cwd: nested } ] );
		git( main, 'add', 'unrelated.txt' );

		await expect( ensureEmptyGitIndexes( [ { cwd: nested } ] ) ).rejects.toThrow( 'Unstage changes' );
		expect( git( main, 'diff', '--cached', '--name-only' ) ).toBe( 'unrelated.txt' );
	} );

	async function createRepository( name: string ) {
		const cwd = path.join( directory, name );

		await fs.mkdir( cwd );
		git( cwd, 'init', '--initial-branch=base' );
		git( cwd,
			'-c', 'user.name=Changelog Test',
			'-c', 'user.email=changelog-test@example.com',
			'commit', '--allow-empty', '-m', 'Initial commit'
		);

		return cwd;
	}
} );

function git( cwd: string, ...args: Array<string> ): string {
	return execFileSync( 'git', args, { cwd, encoding: 'utf8', stdio: [ 'ignore', 'pipe', 'pipe' ] } ).trim();
}
