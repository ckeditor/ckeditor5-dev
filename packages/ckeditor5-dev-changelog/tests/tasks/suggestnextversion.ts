/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { suggestNextVersion, type SuggestNextVersionOptions } from '../../src/index.js';

describe( 'suggestNextVersion()', () => {
	let directory: string;
	let options: SuggestNextVersionOptions;
	let external: string;

	beforeEach( async () => {
		directory = await fs.mkdtemp( path.join( os.tmpdir(), 'changelog-suggestion-' ) );
		external = path.join( directory, 'external' );
		await fs.mkdir( external );
		await writeManifest( directory, 'test-root', '2.4.0' );
		await writeManifest( external, 'test-external', '8.0.0' );
		options = {
			cwd: directory,
			packagesDirectory: 'packages',
			externalRepositories: [ { cwd: external, packagesDirectory: 'packages' } ]
		};
	} );

	afterEach( async () => {
		await fs.rm( directory, { recursive: true, force: true } );
	} );

	it( 'returns null for sources without pending entries', async () => {
		await expect( suggestNextVersion( options ) ).resolves.toBeNull();
	} );

	it( 'suggests a stable version using both roots without Git or repository URLs', async () => {
		const fix = await writeEntry( directory, 'fix.md', 'Fix' );
		const feature = await writeEntry( external, 'pre-release/feature.md', 'Feature' );

		await expect( suggestNextVersion( { ...options, allowBreakingChanges: false } ) ).resolves.toBe( '2.5.0' );
		expect( ( await fs.readdir( directory ) ).sort() ).toEqual( [ '.changelog', 'external', 'package.json' ] );
		await expect( fs.readFile( fix, 'utf8' ) ).resolves.toContain( 'type: Fix' );
		await expect( fs.readFile( feature, 'utf8' ) ).resolves.toContain( 'type: Feature' );
	} );

	it.each( [
		[ 'Major breaking change', '3.0.0' ],
		[ 'Minor breaking change', '2.5.0' ]
	] )( 'supports %s by default and rejects it when opted out', async ( type, version ) => {
		await writeEntry( external, 'pre-release/breaking.md', type );

		await expect( suggestNextVersion( options ) ).resolves.toBe( version );
		await expect( suggestNextVersion( { ...options, allowBreakingChanges: false } ) ).rejects.toThrow( 'breaking.md' );
	} );

	it.each( [
		[ '1.1.0-alpha.1', 'Major breaking change', '2.0.0' ],
		[ '1.0.1-alpha.0', 'Feature', '1.1.0' ]
	] )( 'uses entries to suggest a stable bump from %s', async ( currentVersion, type, expectedVersion ) => {
		await writeManifest( directory, 'test-root', currentVersion );
		await writeEntry( external, 'during-prerelease.md', type );

		await expect( suggestNextVersion( options ) ).resolves.toBe( expectedVersion );
	} );

	it( 'blocks single-package breaking changes when requested', async () => {
		await writeEntry( directory, 'breaking.md', 'Breaking change' );

		await expect( suggestNextVersion( { cwd: directory, packagesDirectory: null, allowBreakingChanges: false } ) )
			.rejects.toThrow( 'breaking.md' );
	} );

	it( 'suggests a prerelease from new entries and promotes it from archived entries', async () => {
		await writeEntry( external, 'pre-release/feature.md', 'Feature' );
		await writeEntry( directory, 'fix.md', 'Fix' );

		await expect( suggestNextVersion( { ...options, releaseType: 'prerelease' } ) ).resolves.toBe( '3.0.0-alpha.0' );
		await expect( suggestNextVersion( { ...options, releaseType: 'prerelease-promote' } ) ).rejects.toThrow( 'Only an alpha or beta' );

		await writeManifest( directory, 'test-root', '2.4.1-alpha.2' );

		await expect( suggestNextVersion( { ...options, releaseType: 'prerelease-promote' } ) ).resolves.toBe( '2.4.1-beta.0' );
		await expect( suggestNextVersion( options ) ).resolves.toBe( '2.5.0' );
	} );

	it( 'reports malformed manifests and invalid entries rather than treating them as empty', async () => {
		await writeManifest( directory, 'test-root', 'invalid' );
		await expect( suggestNextVersion( options ) ).rejects.toThrow( 'Invalid current version' );

		await writeManifest( directory, 'test-root', '2.4.0' );
		await writeEntry( external, 'unrecognized.md', 'Unknown' );
		await expect( suggestNextVersion( options ) ).rejects.toThrow( 'unrecognized.md' );

		await fs.unlink( path.join( external, '.changelog/unrecognized.md' ) );
		await writeEntry( external, 'bad-reference.md', 'Fix', 'see: [invalid-reference]\n' );
		await expect( suggestNextVersion( options ) ).rejects.toThrow( 'bad-reference.md' );
	} );

	it( 'reports missing or malformed external manifests even without pending entries', async () => {
		const manifest = path.join( external, 'package.json' );

		await fs.unlink( manifest );
		await expect( suggestNextVersion( options ) ).rejects.toMatchObject( { code: 'ENOENT' } );

		await fs.writeFile( manifest, '{' );
		await expect( suggestNextVersion( options ) ).rejects.toThrow();
	} );

	it( 'reports when the required bump would exceed the semver range', async () => {
		await writeManifest( directory, 'test-root', '2.4.9007199254740991' );
		await writeEntry( directory, 'fix.md', 'Fix' );

		await expect( suggestNextVersion( options ) ).rejects.toThrow( 'Cannot suggest a newer version' );
	} );

	it( 'reports an invalid external changelog directory instead of suggesting a partial version', async () => {
		await writeEntry( directory, 'fix.md', 'Fix' );
		await fs.writeFile( path.join( external, '.changelog' ), '' );

		await expect( suggestNextVersion( options ) ).rejects.toThrow( 'to be a directory' );
	} );
} );

async function writeManifest( cwd: string, name: string, version: string ) {
	await fs.writeFile( path.join( cwd, 'package.json' ), JSON.stringify( { name, version } ) );
}

async function writeEntry( cwd: string, relativePath: string, type: string, metadata = '' ) {
	const filename = path.join( cwd, '.changelog', relativePath );

	await fs.mkdir( path.dirname( filename ), { recursive: true } );
	await fs.writeFile( filename, `---\ntype: ${ type }\n${ metadata }---\n\nPending change.\n` );

	return filename;
}
