/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { prepareChangelogBranch } from '../../src/utils/preparechangelogbranch.js';

describe( 'prepareChangelogBranch()', () => {
	const branch = 'changelog_v1.0.1';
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

	it( 'creates the branch once per Git root even when multiple scopes share it', async () => {
		const nested = path.join( main, 'nested' );

		await fs.mkdir( nested );
		await prepareChangelogBranch( [ { cwd: main }, { cwd: nested }, { cwd: external } ], branch );

		expect( git( main, 'branch', '--show-current' ) ).toBe( branch );
		expect( git( external, 'branch', '--show-current' ) ).toBe( branch );
	} );

	it( 'checks all participating Git roots before switching either root', async () => {
		git( external, 'branch', branch );

		await expect( prepareChangelogBranch( [ { cwd: main }, { cwd: external } ], branch ) ).rejects.toThrow( 'already exists' );

		expect( git( main, 'branch', '--show-current' ) ).toBe( 'base' );
		expect( git( main, 'branch', '--list', branch ) ).toBe( '' );
	} );

	it( 'can reuse the current branch but still rejects a dirty Git root', async () => {
		await prepareChangelogBranch( [ { cwd: main } ] );
		expect( git( main, 'branch', '--show-current' ) ).toBe( 'base' );

		await fs.writeFile( path.join( main, 'unrelated.txt' ), 'Unrelated changes.' );
		git( main, 'add', 'unrelated.txt' );

		await expect( prepareChangelogBranch( [ { cwd: main } ] ) ).rejects.toThrow( 'must be clean' );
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
