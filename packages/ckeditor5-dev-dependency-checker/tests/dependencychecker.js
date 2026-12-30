/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe( 'Dependency checker CLI', () => {
	const cli = path.join( import.meta.dirname, '../bin/dependencychecker.js' );
	let cwd, packages;

	beforeEach( () => {
		cwd = fs.mkdtempSync( path.join( os.tmpdir(), 'dependency-checker-' ) );
		packages = path.join( cwd, 'packages' );
		fs.mkdirSync( packages );
		fs.mkdirSync( path.join( packages, 'ckeditor5-example' ) );
		fs.writeFileSync( path.join( packages, 'ckeditor5-example/package.json' ), '{"name":"example-package"}' );
	} );

	afterEach( () => {
		fs.rmSync( cwd, { recursive: true, force: true } );
	} );

	it( 'should discover directories and linked packages while skipping files and broken links', () => {
		const linked = path.join( cwd, 'linked' );

		fs.mkdirSync( linked );
		fs.writeFileSync( path.join( linked, 'package.json' ), '{"name":"linked-package"}' );
		fs.symlinkSync( linked, path.join( packages, 'linked' ), 'junction' );
		fs.symlinkSync( path.join( cwd, 'missing' ), path.join( packages, 'broken' ), 'junction' );
		fs.writeFileSync( path.join( packages, 'README.md' ), '' );

		const output = execFileSync( process.execPath, [ cli ], { cwd, encoding: 'utf8' } );

		expect( output ).to.contain( 'example-package' );
		expect( output ).to.contain( 'linked-package' );
		expect( output ).not.to.contain( 'Missing package.json' );
	} );

	it( 'should check only the specified package when given a path', () => {
		fs.mkdirSync( path.join( packages, 'ckeditor5-other' ) );

		const output = execFileSync( process.execPath, [ cli, 'packages/ckeditor5-example' ], { cwd, encoding: 'utf8' } );

		expect( output ).to.contain( 'example-package' );
		expect( output ).not.to.contain( 'ckeditor5-other' );
	} );
} );
