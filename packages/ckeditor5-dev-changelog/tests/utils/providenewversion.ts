/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import inquirer from 'inquirer';
import { provideNewVersion } from '../../src/utils/providenewversion.js';
import { validateInputVersion } from '../../src/utils/validateinputversion.js';
import { UserAbortError } from '../../src/utils/useraborterror.js';

vi.mock( 'inquirer' );
vi.mock( 'node:util', () => ( {
	styleText: vi.fn( ( _style, text ) => text )
} ) );
vi.mock( '../../src/utils/validateinputversion.js' );
vi.mock( '../../src/utils/loginfo.js', () => ( {
	logInfo: vi.fn()
} ) );

describe( 'provideNewVersion()', () => {
	const defaultOptions = {
		packageName: 'test-package',
		version: '1.0.0',
		bumpType: 'patch' as const,
		releaseChannel: 'latest' as const,
		displayValidationWarning: false,
		releaseType: 'latest' as const
	};

	beforeEach( () => {
		vi.mocked( validateInputVersion ).mockResolvedValue( true );
		vi.mocked( inquirer.prompt ).mockResolvedValue( { version: '1.0.1' } as any );
	} );

	describe( 'basic functionality', () => {
		it( 'should prompt user for new version and return the picked version', async () => {
			const result = await provideNewVersion( defaultOptions );

			expect( inquirer.prompt ).toHaveBeenCalledWith( expect.arrayContaining( [
				expect.objectContaining( {
					type: 'list',
					name: 'version',
					default: '1.0.1',
					message: 'Select the new version. Current version: 1.0.0. Suggested version: 1.0.1.'
				} )
			] ) );
			expect( result ).toBe( '1.0.1' );
		} );

		it( 'should not prompt the user to type when a version is picked from the list', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( typeof promptCall[ 1 ].when ).toBe( 'function' );
			expect( promptCall[ 1 ].when( { version: '1.0.0' } ) ).toEqual( false );
		} );

		it( 'should prompt the user to type when "custom" is picked from the list', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( typeof promptCall[ 1 ].when ).toBe( 'function' );
			expect( promptCall[ 1 ].when( { version: 'custom' } ) ).toEqual( true );
		} );

		it( 'should prompt user for new version and return the custom typed version', async () => {
			vi.mocked( inquirer.prompt ).mockResolvedValue( { customVersion: '1.2.3' } as any );

			const result = await provideNewVersion( defaultOptions );

			expect( inquirer.prompt ).toHaveBeenCalledWith( expect.arrayContaining( [
				expect.objectContaining( {
					type: 'list',
					name: 'version',
					default: '1.0.1',
					message: 'Select the new version. Current version: 1.0.0. Suggested version: 1.0.1.'
				} )
			] ) );
			expect( result ).toBe( '1.2.3' );
		} );

		it( 'should use suggested version as default', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.1' );
		} );
	} );

	describe( 'version suggestion logic', () => {
		it( 'should suggest patch version for patch bump type', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'patch',
				releaseType: 'latest',
				releaseChannel: 'latest',
				version: '1.0.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.1' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0', value: '2.0.0' },
				{ name: '1.1.0', value: '1.1.0' },
				{ name: '1.0.1', value: '1.0.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest minor version for minor bump type', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'minor',
				releaseType: 'latest',
				releaseChannel: 'latest',
				version: '1.0.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.1.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0', value: '2.0.0' },
				{ name: '1.1.0', value: '1.1.0' },
				{ name: '1.0.1', value: '1.0.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest major version for major bump type', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'major',
				releaseType: 'latest',
				releaseChannel: 'latest',
				version: '1.0.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '2.0.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0', value: '2.0.0' },
				{ name: '1.1.0', value: '1.1.0' },
				{ name: '1.0.1', value: '1.0.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest premajor alpha for premajor bump type on latest channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'premajor',
				releaseType: 'prerelease',
				releaseChannel: 'latest',
				version: '1.0.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '2.0.0-alpha.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0-alpha.0', value: '2.0.0-alpha.0' },
				{ name: '1.1.0-alpha.0', value: '1.1.0-alpha.0' },
				{ name: '1.0.1-alpha.0', value: '1.0.1-alpha.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest preminor alpha for preminor bump type on latest channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'preminor',
				releaseType: 'prerelease',
				releaseChannel: 'latest',
				version: '1.0.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.1.0-alpha.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0-alpha.0', value: '2.0.0-alpha.0' },
				{ name: '1.1.0-alpha.0', value: '1.1.0-alpha.0' },
				{ name: '1.0.1-alpha.0', value: '1.0.1-alpha.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest prepatch alpha for prepatch bump type on latest channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'prepatch',
				releaseType: 'prerelease',
				releaseChannel: 'latest',
				version: '1.0.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.1-alpha.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0-alpha.0', value: '2.0.0-alpha.0' },
				{ name: '1.1.0-alpha.0', value: '1.1.0-alpha.0' },
				{ name: '1.0.1-alpha.0', value: '1.0.1-alpha.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest stable version when bumping patch from alpha to latest', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'patch',
				releaseType: 'latest',
				releaseChannel: 'alpha',
				version: '1.0.0-alpha.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.0.0', value: '1.0.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest stable version when bumping minor from alpha to latest', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'minor',
				releaseType: 'latest',
				releaseChannel: 'alpha',
				version: '1.0.1-alpha.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.1.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.1.0', value: '1.1.0' },
				{ name: '1.0.1', value: '1.0.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest stable version when bumping major from alpha to latest', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'major',
				releaseType: 'latest',
				releaseChannel: 'alpha',
				version: '1.1.0-alpha.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '2.0.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '2.0.0', value: '2.0.0' },
				{ name: '1.1.0', value: '1.1.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest next version when continuing alpha channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'prerelease',
				releaseType: 'prerelease',
				releaseChannel: 'alpha',
				version: '1.0.0-alpha.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.0-alpha.1' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.0.0-alpha.1', value: '1.0.0-alpha.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest next version when continuing beta channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'prerelease',
				releaseType: 'prerelease',
				releaseChannel: 'beta',
				version: '1.0.0-beta.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.0-beta.1' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.0.0-beta.1', value: '1.0.0-beta.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest next version when continuing rc channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'prerelease',
				releaseType: 'prerelease',
				releaseChannel: 'rc',
				version: '1.0.0-rc.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.0-rc.1' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.0.0-rc.1', value: '1.0.0-rc.1' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest promotion to beta and rc channels from alpha channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'prerelease',
				releaseType: 'prerelease-promote',
				releaseChannel: 'beta',
				version: '1.0.0-alpha.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.0-beta.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.0.0-beta.0', value: '1.0.0-beta.0' },
				{ name: '1.0.0-rc.0', value: '1.0.0-rc.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );

		it( 'should suggest promotion to rc channel from beta channel', async () => {
			await provideNewVersion( {
				...defaultOptions,
				bumpType: 'prerelease',
				releaseType: 'prerelease-promote',
				releaseChannel: 'rc',
				version: '1.0.0-beta.0'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( '1.0.0-rc.0' );
			expect( promptCall[ 0 ].choices ).toEqual( [
				{ name: '1.0.0-rc.0', value: '1.0.0-rc.0' },
				{ name: 'Custom...', value: 'custom' }
			] );
		} );
	} );

	describe( 'validation integration', () => {
		it( 'should create prompt with a validate function', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( typeof promptCall[ 1 ].validate ).toBe( 'function' );
		} );

		it( 'should pass correct parameters to validateInputVersion through prompt', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			const validateFunction = promptCall[ 1 ].validate;

			// Call the validate function directly to test the parameters
			await validateFunction( '1.0.1' );

			expect( validateInputVersion ).toHaveBeenCalledWith( {
				newVersion: '1.0.1',
				version: '1.0.0',
				releaseType: 'latest',
				packageName: 'test-package',
				suggestedVersion: '1.0.1'
			} );
		} );
	} );

	describe( 'displayValidationWarning behavior', () => {
		it( 'should not show warning when displayValidationWarning is false', async () => {
			const { logInfo } = await import( '../../src/utils/loginfo.js' );

			await provideNewVersion( defaultOptions );

			expect( logInfo ).not.toHaveBeenCalled();
		} );

		it( 'should show warning and ask for confirmation when displayValidationWarning is true', async () => {
			const { logInfo } = await import( '../../src/utils/loginfo.js' );
			vi.mocked( inquirer.prompt )
				.mockResolvedValueOnce( { continue: true } as any ) // confirmation
				.mockResolvedValueOnce( { version: '1.0.1' } as any ); // version input

			await provideNewVersion( {
				...defaultOptions,
				displayValidationWarning: true
			} );

			expect( logInfo ).toHaveBeenCalledWith( '' );
			expect( logInfo ).toHaveBeenCalledWith( expect.stringContaining( 'WARNING: Invalid changes detected!' ) );
			expect( inquirer.prompt ).toHaveBeenCalledTimes( 2 );
		} );

		it( 'should throw UserAbortError when user cancels confirmation', async () => {
			vi.mocked( inquirer.prompt ).mockResolvedValue( { continue: false } as any );

			await expect( provideNewVersion( {
				...defaultOptions,
				displayValidationWarning: true
			} ) ).rejects.toThrow( UserAbortError );
		} );
	} );

	describe( 'indent level handling', () => {
		it( 'should apply indent level to prompt prefix', async () => {
			await provideNewVersion( {
				...defaultOptions,
				indentLevel: 2
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].prefix ).toBe( '      ?' );
			expect( promptCall[ 1 ].prefix ).toBe( '      ?' );
		} );

		it( 'should apply indent level to confirmation prompt prefix', async () => {
			vi.mocked( inquirer.prompt )
				.mockResolvedValueOnce( { continue: true } as any )
				.mockResolvedValueOnce( { version: '1.0.1' } as any );

			await provideNewVersion( {
				...defaultOptions,
				displayValidationWarning: true,
				indentLevel: 1
			} );

			// Check that inquirer.prompt was called twice (confirmation + version input)
			expect( inquirer.prompt ).toHaveBeenCalledTimes( 2 );

			// Check the first call (confirmation) has the correct prefix
			const confirmationCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( confirmationCall.prefix ).toBe( '   ?' );
		} );
	} );

	describe( 'message formatting', () => {
		it( 'should include current version in prompt message', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].message ).toContain( 'Current version: 1.0.0.' );
		} );

		it( 'should include suggested version in prompt message', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].message ).toContain( 'Suggested version: 1.0.1.' );
		} );
	} );

	describe( 'edge cases', () => {
		it( 'should handle empty string input', async () => {
			vi.mocked( inquirer.prompt ).mockResolvedValue( { version: '' } as any );

			const result = await provideNewVersion( defaultOptions );

			expect( result ).toBe( '' );
		} );

		it( 'should fall back to current version when getSuggestedVersion returns null', async () => {
			await provideNewVersion( {
				...defaultOptions,
				version: 'invalid-version',
				bumpType: 'patch'
			} );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 0 ].default ).toBe( 'invalid-version' );
		} );

		it( 'should call trim on the value provided to inquirer', async () => {
			await provideNewVersion( defaultOptions );

			const promptCall = vi.mocked( inquirer.prompt ).mock.calls[ 0 ]?.[ 0 ] as any;
			expect( promptCall[ 1 ].filter( ' abc ' ) ).toBe( 'abc' );
		} );
	} );
} );
