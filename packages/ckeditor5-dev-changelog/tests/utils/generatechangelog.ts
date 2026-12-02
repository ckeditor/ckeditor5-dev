/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { workspaces } from '@ckeditor/ckeditor5-dev-utils';
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { generateChangelog } from '../../src/utils/generatechangelog.js';
import { findPackages } from '../../src/utils/findpackages.js';
import { findChangelogEntryPaths } from '../../src/utils/findchangelogentrypaths.js';
import { parseChangelogEntries } from '../../src/utils/parsechangelogentries.js';
import { groupEntriesBySection } from '../../src/utils/groupentriesbysection.js';
import { determineNextVersion } from '../../src/utils/determinenextversion.js';
import { filterVisibleSections } from '../../src/utils/filtervisiblesections.js';
import { composeReleaseSummary } from '../../src/utils/composereleasesummary.js';
import { modifyChangelog } from '../../src/utils/modifychangelog.js';
import { removeChangelogEntryFiles } from '../../src/utils/removechangelogentryfiles.js';
import { moveChangelogEntryFiles } from '../../src/utils/movechangelogentryfiles.js';
import { logInfo } from '../../src/utils/loginfo.js';
import { displayChanges } from '../../src/utils/displaychanges.js';
import { composeChangelog } from '../../src/utils/composechangelog.js';
import { prepareChangelogBranch } from '../../src/utils/preparechangelogbranch.js';
import { commitChanges } from '../../src/utils/commitchanges.js';
import { SECTIONS } from '../../src/utils/constants.js';
import { InternalError } from '../../src/utils/internalerror.js';
import { UserAbortError } from '../../src/utils/useraborterror.js';
import { promptReleaseType } from '../../src/utils/promptreleasetype.js';
import { getReleaseType } from '../../src/utils/getreleasetype.js';

vi.mock( '@ckeditor/ckeditor5-dev-utils' );
vi.mock( '../../src/utils/findpackages.js' );
vi.mock( '../../src/utils/findchangelogentrypaths.js' );
vi.mock( '../../src/utils/parsechangelogentries.js' );
vi.mock( '../../src/utils/promptreleasetype.js' );
vi.mock( '../../src/utils/getreleasetype.js' );
vi.mock( '../../src/utils/groupentriesbysection.js' );
vi.mock( '../../src/utils/determinenextversion.js' );
vi.mock( '../../src/utils/filtervisiblesections.js' );
vi.mock( '../../src/utils/composereleasesummary.js' );
vi.mock( '../../src/utils/modifychangelog.js' );
vi.mock( '../../src/utils/movechangelogentryfiles.js' );
vi.mock( '../../src/utils/removechangelogentryfiles.js' );
vi.mock( '../../src/utils/loginfo.js' );
vi.mock( '../../src/utils/displaychanges.js' );
vi.mock( '../../src/utils/composechangelog.js' );
vi.mock( '../../src/utils/commitchanges.js' );
vi.mock( '../../src/utils/preparechangelogbranch.js' );
vi.mock( 'node:util', async importOriginal => ( {
	...await importOriginal(),
	styleText: vi.fn( ( _style, text ) => text )
} ) );

describe( 'generateChangelog()', () => {
	const defaultOptions = {
		cwd: '/home/ckeditor',
		packagesDirectory: 'packages',
		isSinglePackage: false,
		transformScope: ( name: string ) => ( {
			displayName: name,
			npmUrl: `https://www.npmjs.com/package/${ name }`
		} ),
		date: '2024-03-26' as const
	};

	beforeEach( () => {
		vi.mocked( findPackages ).mockImplementation( () => Promise.resolve( new Map( [
			[ 'test-package', '1.0.0' ]
		] ) ) );
		vi.mocked( workspaces.getPackageJson ).mockImplementation( () => {
			return Promise.resolve( { version: '1.0.0', name: 'test-package' } as any ) as any;
		} );
		vi.mocked( findChangelogEntryPaths ).mockImplementation( () => Promise.resolve( [
			{
				filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ],
				gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
				linkFilter: () => true,
				isRoot: true,
				cwd: '/home/ckeditor'
			}
		] ) );
		vi.mocked( parseChangelogEntries ).mockImplementation( () => Promise.resolve( [
			{
				content: 'Test changeset',
				data: {
					type: 'Feature',
					scope: [ 'test-package' ],
					closes: [],
					see: [],
					communityCredits: [],
					validations: []
				},
				createdAt: new Date(),
				changesetPath: '/home/ckeditor/.changelog/changeset-1.md',
				gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
				linkFilter: () => true
			}
		] ) );
		vi.mocked( groupEntriesBySection ).mockReturnValue( {
			major: {
				title: SECTIONS.major.title,
				entries: []
			},
			minor: {
				title: SECTIONS.minor.title,
				entries: []
			},
			breaking: {
				title: SECTIONS.breaking.title,
				entries: []
			},
			feature: {
				title: SECTIONS.feature.title,
				entries: [
					{
						message: 'Test feature',
						data: {
							type: 'feature',
							scope: [ 'test-package' ],
							closes: [],
							see: [],
							communityCredits: [],
							mainContent: 'Test feature',
							restContent: []
						} as any,
						changesetPath: '/home/ckeditor/.changelog/changeset-1.md'
					}
				]
			},
			fix: {
				title: SECTIONS.fix.title,
				entries: []
			},
			other: {
				title: SECTIONS.other.title,
				entries: []
			},
			warning: {
				title: SECTIONS.warning.title,
				entries: []
			},
			invalid: {
				title: SECTIONS.invalid.title,
				entries: []
			}
		} );
		vi.mocked( determineNextVersion ).mockImplementation( () => Promise.resolve( '1.0.1' ) );
		vi.mocked( filterVisibleSections ).mockReturnValue( [
			{
				title: SECTIONS.feature.title,
				entries: [
					{
						message: 'Test feature',
						data: {
							type: 'Feature',
							scope: [ 'test-package' ],
							closes: [],
							see: [],
							communityCredits: [],
							mainContent: 'Test feature',
							restContent: []
						} as any,
						changesetPath: '/home/ckeditor/.changelog/changeset-1.md'
					}
				]
			}
		] );
		vi.mocked( composeReleaseSummary ).mockImplementation( () => Promise.resolve( [
			{
				title: 'Released packages',
				version: '1.0.1',
				packages: [ 'test-package' ]
			}
		] ) );
		vi.mocked( composeChangelog ).mockImplementation( () => Promise.resolve( 'Mocked changelog content' ) );
		vi.mocked( modifyChangelog ).mockImplementation( () => Promise.resolve() );
		vi.mocked( removeChangelogEntryFiles ).mockImplementation( () => Promise.resolve() );
		vi.mocked( moveChangelogEntryFiles ).mockImplementation( entryPaths => Promise.resolve( entryPaths ) );
		vi.mocked( commitChanges ).mockImplementation( () => Promise.resolve() );
		vi.mocked( getReleaseType ).mockReturnValue( 'latest' );
	} );

	it( 'uses async operations on `workspaces`', async () => {
		await generateChangelog( defaultOptions );

		expect( workspaces.getPackageJson ).toHaveBeenCalledWith(
			'/home/ckeditor',
			{ async: true }
		);
	} );

	it( 'calls promptReleaseType to determine release type', async () => {
		await generateChangelog( defaultOptions );

		expect( promptReleaseType ).toHaveBeenCalled();
	} );

	it( 'calls getReleaseTypeFromVersion when nextVersion is provided', async () => {
		await generateChangelog( {
			...defaultOptions,
			nextVersion: '1.0.1'
		} );

		expect( getReleaseType ).toHaveBeenCalledWith( '1.0.0', '1.0.1' );
		expect( promptReleaseType ).not.toHaveBeenCalled();
	} );

	it( 'calls promptReleaseType when nextVersion is not provided', async () => {
		await generateChangelog( defaultOptions );

		expect( promptReleaseType ).toHaveBeenCalled();
		expect( getReleaseType ).not.toHaveBeenCalled();
	} );

	it( 'formats the date correctly if not specified', async () => {
		const mockedDate = new Date( '2025-03-05T07:48:00Z' );
		vi.setSystemTime( mockedDate );

		const options = { ...defaultOptions };

		/* @ts-expect-error: TS2790 (testing the default date format) */
		delete options.date;

		await generateChangelog( options );

		expect( composeChangelog ).toHaveBeenCalledWith(
			expect.objectContaining( {
				date: '2025-03-05'
			} )
		);

		vi.useRealTimers();
	} );

	it( 'uses the current working directory if not specified', async () => {
		const cwdSpy = vi.spyOn( process, 'cwd' )
			.mockReturnValue( '/home/ckeditor/workspaces/ckeditor5-dev' );

		const options = { ...defaultOptions };

		/* @ts-expect-error: TS2790 (testing the default date format) */
		delete options.cwd;

		await generateChangelog( options );

		expect( composeChangelog ).toHaveBeenCalledWith(
			expect.objectContaining( {
				cwd: '/home/ckeditor/workspaces/ckeditor5-dev'
			} )
		);

		cwdSpy.mockRestore();
	} );

	it( 'generates a changelog based on the input files (a mono-repository)', async () => {
		vi.mocked( promptReleaseType ).mockResolvedValue( 'latest' );
		await generateChangelog( defaultOptions );

		expect( findPackages ).toHaveBeenCalledWith( expect.objectContaining( {
			cwd: '/home/ckeditor',
			packagesDirectory: 'packages',
			externalRepositories: []
		} ) );

		expect( vi.mocked( groupEntriesBySection ) ).toHaveBeenCalledWith( expect.objectContaining( {
			transformScope: defaultOptions.transformScope
		} ) );

		expect( composeChangelog ).toHaveBeenCalledWith(
			expect.objectContaining( {
				currentVersion: '1.0.0',
				newVersion: '1.0.1',
				sections: [
					{
						title: SECTIONS.feature.title,
						entries: [
							{
								message: 'Test feature',
								data: {
									type: 'Feature',
									scope: [ 'test-package' ],
									closes: [],
									see: [],
									communityCredits: [],
									mainContent: 'Test feature',
									restContent: []
								},
								changesetPath: '/home/ckeditor/.changelog/changeset-1.md'
							}
						]
					}
				],
				releasedPackagesInfo: [
					{
						title: 'Released packages',
						version: '1.0.1',
						packages: [ 'test-package' ]
					}
				],
				isSinglePackage: false
			} )
		);

		expect( modifyChangelog ).toHaveBeenCalledWith(
			'Mocked changelog content',
			'/home/ckeditor'
		);
		expect( removeChangelogEntryFiles ).toHaveBeenCalledWith( [
			{
				filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ],
				gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
				linkFilter: expect.any( Function ),
				isRoot: true,
				cwd: '/home/ckeditor'
			}
		] );
		expect( logInfo ).toHaveBeenCalledWith( '○ Done!' );
	} );

	it( 'processes changelog entries for a single package mode properly', async () => {
		await generateChangelog( { ...defaultOptions, isSinglePackage: true } );

		expect( vi.mocked( groupEntriesBySection ) ).toHaveBeenCalledWith( expect.objectContaining( {
			isSinglePackage: true
		} ) );

		expect( vi.mocked( composeChangelog ) ).toHaveBeenCalledWith( expect.objectContaining( {
			isSinglePackage: true
		} ) );

		expect( vi.mocked( composeChangelog ) ).toHaveBeenCalled();
		expect( vi.mocked( modifyChangelog ) ).toHaveBeenCalled();
	} );

	it( 'does not modify the file system `disableFilesystemOperations` is true', async () => {
		const result = await generateChangelog( { ...defaultOptions, disableFilesystemOperations: true } );

		expect( result ).toBe( 'Mocked changelog content' );
		expect( modifyChangelog ).toHaveBeenCalledTimes( 0 );
		expect( commitChanges ).toHaveBeenCalledTimes( 0 );
	} );

	it( 'allows defining the external repositories', async () => {
		const linkFilter = () => true;

		const externalRepositories = [ {
			cwd: '/external/repo',
			packagesDirectory: 'packages',
			shouldSkipLinks: false
		} ];

		await generateChangelog( {
			...defaultOptions,
			shouldSkipLinks: true,
			linkFilter,
			externalRepositories
		} );

		expect( findPackages ).toHaveBeenCalledWith( expect.objectContaining( {
			cwd: '/home/ckeditor',
			packagesDirectory: 'packages',
			externalRepositories
		} ) );
		expect( findChangelogEntryPaths ).toHaveBeenCalledWith( expect.objectContaining( {
			cwd: '/home/ckeditor',
			externalRepositories,
			shouldSkipLinks: true,
			linkFilter
		} ) );
	} );

	it( 'displays changes when a next version is not provided', async () => {
		const sections = {
			major: {
				title: SECTIONS.major.title,
				entries: []
			},
			minor: {
				title: SECTIONS.minor.title,
				entries: []
			},
			breaking: {
				title: SECTIONS.breaking.title,
				entries: []
			},
			feature: {
				title: SECTIONS.feature.title,
				entries: [
					{
						message: 'Test feature',
						data: {
							type: 'Feature' as const,
							scope: [ 'test-package' ],
							closes: [],
							see: [],
							communityCredits: [],
							validations: [],
							mainContent: 'Test feature',
							restContent: []
						},
						changesetPath: '/home/ckeditor/.changelog/changeset-1.md'
					}
				]
			},
			fix: {
				title: SECTIONS.fix.title,
				entries: []
			},
			other: {
				title: SECTIONS.other.title,
				entries: []
			},
			warning: {
				title: SECTIONS.warning.title,
				entries: []
			},
			invalid: {
				title: SECTIONS.invalid.title,
				entries: []
			}
		};

		vi.mocked( groupEntriesBySection ).mockReturnValue( sections );

		await generateChangelog( defaultOptions );

		expect( displayChanges ).toHaveBeenCalledWith( expect.objectContaining( {
			sections
		} ) );
	} );

	it( 'does not display changes when a next version is provided', async () => {
		const sections = {
			feature: {
				title: SECTIONS.feature.title,
				entries: [
					{
						message: 'Test feature',
						data: {
							type: 'Feature' as const,
							scope: [ 'test-package' ],
							closes: [],
							see: [],
							mainContent: 'Test feature',
							restContent: []
						},
						changesetPath: '/home/ckeditor/.changelog/changeset-1.md'
					}
				]
			}
		};

		vi.mocked( groupEntriesBySection ).mockReturnValue( sections as any );

		await generateChangelog( {
			...defaultOptions,
			nextVersion: '1.0.1'
		} );

		expect( displayChanges ).toHaveBeenCalledTimes( 0 );
	} );

	it( 'uses the provided package name when `shouldIgnoreRootPackage=true`', async () => {
		vi.mocked( determineNextVersion ).mockImplementation( () => Promise.resolve( '1.0.1' ) );

		await generateChangelog( {
			...defaultOptions,
			shouldIgnoreRootPackage: true,
			npmPackageToCheck: 'ckeditor5-dev'
		} );

		expect( determineNextVersion ).toHaveBeenCalledWith( {
			sections: expect.any( Object ),
			currentVersion: '1.0.0',
			packageName: 'ckeditor5-dev'
		} );
	} );

	it( 'commits the removed the entry files and the updated changelog file', async () => {
		await generateChangelog( defaultOptions );

		expect( commitChanges ).toHaveBeenCalledWith( '1.0.1', [
			{
				cwd: '/home/ckeditor',
				isRoot: true,
				filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ]
			}
		] );
	} );

	it( 'commits the removed the entry files found in external repositories and the updated changelog file', async () => {
		const externalRepositories = [ {
			cwd: '/home/ckeditor5/external/ckeditor5-dev',
			packagesDirectory: 'packages',
			shouldSkipLinks: false
		} ];

		vi.mocked( findChangelogEntryPaths ).mockImplementation( () => Promise.resolve( [
			{
				filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ],
				gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
				linkFilter: () => true,
				isRoot: true,
				cwd: '/home/ckeditor'
			},
			{
				filePaths: [ '/home/ckeditor5/external/ckeditor5-dev/.changelog/changeset-1.md' ],
				gitHubUrl: 'https://github.com/ckeditor/ckeditor5-dev',
				linkFilter: () => true,
				cwd: '/home/ckeditor5/external/ckeditor5-dev',
				isRoot: false
			}
		] ) );

		await generateChangelog( {
			...defaultOptions,
			externalRepositories
		} );

		expect( commitChanges ).toHaveBeenCalledWith( '1.0.1', [
			{
				cwd: '/home/ckeditor',
				isRoot: true,
				filePaths: [
					'/home/ckeditor/.changelog/changeset-1.md'
				]
			},
			{
				cwd: '/home/ckeditor5/external/ckeditor5-dev',
				isRoot: false,
				filePaths: [
					'/home/ckeditor5/external/ckeditor5-dev/.changelog/changeset-1.md'
				]
			}
		] );
	} );

	describe( 'release type handling', () => {
		it( 'calls findChangelogEntryPaths with includeSubdirectories=true when releaseType is latest', async () => {
			vi.mocked( promptReleaseType ).mockResolvedValue( 'latest' );

			await generateChangelog( defaultOptions );

			expect( findChangelogEntryPaths ).toHaveBeenCalledWith( expect.objectContaining( {
				includeSubdirectories: true
			} ) );
		} );

		it( 'calls findChangelogEntryPaths with includeSubdirectories=true when releaseType is prerelease-promote', async () => {
			vi.mocked( promptReleaseType ).mockResolvedValue( 'prerelease-promote' );

			await generateChangelog( defaultOptions );

			expect( findChangelogEntryPaths ).toHaveBeenCalledWith( expect.objectContaining( {
				includeSubdirectories: true
			} ) );
		} );

		it( 'calls findChangelogEntryPaths with includeSubdirectories=false when releaseType is not latest', async () => {
			vi.mocked( promptReleaseType ).mockResolvedValue( 'prerelease' );

			await generateChangelog( defaultOptions );

			expect( findChangelogEntryPaths ).toHaveBeenCalledWith( expect.objectContaining( {
				includeSubdirectories: false
			} ) );
		} );

		it( 'calls removeChangelogEntryFiles when releaseType is latest', async () => {
			vi.mocked( promptReleaseType ).mockResolvedValue( 'latest' );

			await generateChangelog( defaultOptions );

			expect( removeChangelogEntryFiles ).toHaveBeenCalledWith( expect.any( Array ) );
			expect( moveChangelogEntryFiles ).not.toHaveBeenCalled();
		} );

		it( 'calls moveChangelogEntryFiles when releaseType is not latest', async () => {
			vi.mocked( promptReleaseType ).mockResolvedValue( 'prerelease' );

			await generateChangelog( defaultOptions );

			expect( moveChangelogEntryFiles ).toHaveBeenCalledWith( expect.any( Array ) );
			expect( removeChangelogEntryFiles ).not.toHaveBeenCalled();
		} );

		it( 'passes correct entryPaths to file operations', async () => {
			const expectedEntryPaths = [
				{
					filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ],
					gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
					linkFilter: expect.any( Function ),
					isRoot: true,
					cwd: '/home/ckeditor'
				}
			];

			vi.mocked( promptReleaseType ).mockResolvedValue( 'latest' );

			await generateChangelog( defaultOptions );

			expect( removeChangelogEntryFiles ).toHaveBeenCalledWith( expectedEntryPaths );
		} );

		it( 'passes correct entryPaths to moveChangelogEntryFiles for non-latest release', async () => {
			const expectedEntryPaths = [
				{
					filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ],
					gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
					linkFilter: expect.any( Function ),
					isRoot: true,
					cwd: '/home/ckeditor'
				}
			];

			vi.mocked( promptReleaseType ).mockResolvedValue( 'prerelease' );

			await generateChangelog( defaultOptions );

			expect( moveChangelogEntryFiles ).toHaveBeenCalledWith( expectedEntryPaths );
		} );

		it( 'calls commitChanges with original entryPaths for latest release', async () => {
			vi.mocked( promptReleaseType ).mockResolvedValue( 'latest' );

			await generateChangelog( defaultOptions );

			expect( commitChanges ).toHaveBeenCalledWith( '1.0.1', [
				{
					cwd: '/home/ckeditor',
					isRoot: true,
					filePaths: [ '/home/ckeditor/.changelog/changeset-1.md' ]
				}
			] );
		} );

		it( 'calls commitChanges with moved entryPaths for prerelease', async () => {
			const movedEntryPaths = [
				{
					filePaths: [
						'/home/ckeditor/.changelog/alpha/changeset-1.md',
						'/home/ckeditor/.changelog/changeset-1.md'
					],
					gitHubUrl: 'https://github.com/ckeditor/ckeditor5',
					linkFilter: () => true,
					isRoot: true,
					cwd: '/home/ckeditor'
				}
			];

			vi.mocked( promptReleaseType ).mockResolvedValue( 'prerelease' );
			vi.mocked( moveChangelogEntryFiles ).mockImplementation( () => Promise.resolve( movedEntryPaths ) );

			await generateChangelog( defaultOptions );

			expect( commitChanges ).toHaveBeenCalledWith( '1.0.1', [
				{
					cwd: '/home/ckeditor',
					isRoot: true,
					filePaths: [
						'/home/ckeditor/.changelog/alpha/changeset-1.md',
						'/home/ckeditor/.changelog/changeset-1.md'
					]
				}
			] );
		} );
	} );

	it( 'fails if no changelog entries exist during a write', async () => {
		const exit = vi.spyOn( process, 'exit' ).mockReturnValue( undefined as never );
		const logError = vi.spyOn( console, 'error' ).mockImplementation( () => {} );
		vi.mocked( parseChangelogEntries ).mockResolvedValue( [] );

		await generateChangelog( { ...defaultOptions, strict: true } );

		expect( logError ).toHaveBeenCalledWith( expect.stringContaining( 'No changelog entries found' ) );
		expect( exit ).toHaveBeenCalledWith( 1 );

		expect( modifyChangelog ).not.toHaveBeenCalled();
		expect( commitChanges ).not.toHaveBeenCalled();
	} );

	describe( 'disableFilesystemOperations=true', () => {
		it( 'returns the changelog instead of writing to a file when in `disableFilesystemOperations=true` mode', async () => {
			await expect( generateChangelog( { ...defaultOptions, disableFilesystemOperations: true } ) )
				.resolves.toEqual( 'Mocked changelog content' );

			expect( modifyChangelog ).toHaveBeenCalledTimes( 0 );
			expect( commitChanges ).toHaveBeenCalledTimes( 0 );
		} );

		it( 'does not commit changes when in `disableFilesystemOperations=true` mode', async () => {
			await generateChangelog( { ...defaultOptions, disableFilesystemOperations: true } );

			expect( commitChanges ).toHaveBeenCalledTimes( 0 );
		} );

		it( 'returns empty string if no changelog entries exist in `disableFilesystemOperations=true` mode', async () => {
			vi.mocked( parseChangelogEntries ).mockResolvedValue( [] );

			await expect( generateChangelog( { ...defaultOptions, disableFilesystemOperations: true } ) )
				.resolves.toEqual( '' );
		} );
	} );

	it( 'creates the changelog branch before writing to disk when enabled', async () => {
		await generateChangelog( { ...defaultOptions, createBranch: true, releaseType: 'latest' } );

		expect( prepareChangelogBranch ).toHaveBeenCalledWith(
			[ expect.objectContaining( { cwd: defaultOptions.cwd, isRoot: true } ) ],
			'changelog_v1.0.1'
		);
		expect( prepareChangelogBranch ).toHaveBeenCalledBefore( vi.mocked( removeChangelogEntryFiles ) );
	} );

	it( 'only prepares the branch in roots that have changes to commit', async () => {
		const [ main ] = await findChangelogEntryPaths( {
			cwd: defaultOptions.cwd,
			externalRepositories: []
		} );
		const external = { ...main!, isRoot: false, cwd: '/home/external', filePaths: [ '/home/external/.changelog/fix.md' ] };
		const emptyExternal = { ...external, cwd: '/home/empty-external', filePaths: [] };

		vi.mocked( findChangelogEntryPaths ).mockResolvedValue( [ main!, external, emptyExternal ] );

		await generateChangelog( { ...defaultOptions, createBranch: true, acceptSuggestedVersion: true } );

		expect( prepareChangelogBranch ).toHaveBeenCalledWith( [ main, external ], 'changelog_v1.0.1' );
		expect( determineNextVersion ).toHaveBeenCalledWith(
			expect.objectContaining( { releaseType: 'latest', acceptSuggestedVersion: true } )
		);
	} );

	it( 'checks the working tree for a strict write that reuses the current branch', async () => {
		await generateChangelog( { ...defaultOptions, strict: true, releaseType: 'latest' } );

		expect( prepareChangelogBranch ).toHaveBeenCalledWith(
			[ expect.objectContaining( { cwd: defaultOptions.cwd, isRoot: true } ) ],
			undefined
		);
	} );

	it( 'keeps an empty run a no-op for API callers outside strict mode', async () => {
		vi.mocked( parseChangelogEntries ).mockResolvedValue( [] );

		await expect( generateChangelog( defaultOptions ) ).resolves.toBeUndefined();
		expect( modifyChangelog ).not.toHaveBeenCalled();
	} );

	describe( 'structured preview', () => {
		it( 'uses the stable suggestion and returns the version without writes or a prompt', async () => {
			await expect( generateChangelog( { ...defaultOptions, preview: true, createBranch: true } ) ).resolves.toEqual( {
				version: '1.0.1',
				branch: 'changelog_v1.0.1',
				changelog: 'Mocked changelog content'
			} );

			expect( determineNextVersion ).toHaveBeenCalledWith( expect.objectContaining( { releaseType: 'latest', preview: true } ) );
			expect( promptReleaseType ).not.toHaveBeenCalled();
			expect( prepareChangelogBranch ).not.toHaveBeenCalled();
			expect( modifyChangelog ).not.toHaveBeenCalled();
			expect( commitChanges ).not.toHaveBeenCalled();
		} );

		it( 'rejects prerelease promotion from a stable version', async () => {
			await expect( generateChangelog( { ...defaultOptions, preview: true, releaseType: 'prerelease-promote' } ) )
				.rejects.toThrow( 'Only an alpha or beta release can be promoted to another prerelease channel.' );
			expect( findChangelogEntryPaths ).not.toHaveBeenCalled();
		} );

		it( 'rejects using a promotion to continue on the current channel', async () => {
			vi.mocked( workspaces.getPackageJson ).mockImplementation( () =>
				Promise.resolve( { version: '1.0.0-alpha.0', name: 'test-package' } ) as any
			);

			await expect( generateChangelog( {
				...defaultOptions,
				preview: true,
				releaseType: 'prerelease-promote',
				nextVersion: '1.0.0-alpha.1'
			} ) ).rejects.toThrow( 'Use the prerelease release type' );
		} );

		it.each( [ undefined, '1.0.0-beta.0', '1.0.0' ] )( 'passes a promotion with target %s to version selection', async nextVersion => {
			vi.mocked( workspaces.getPackageJson ).mockImplementation( () =>
				Promise.resolve( { version: '1.0.0-alpha.0', name: 'test-package' } ) as any
			);

			await generateChangelog( {
				...defaultOptions,
				preview: true,
				releaseType: 'prerelease-promote',
				nextVersion
			} );

			expect( determineNextVersion ).toHaveBeenCalledWith(
				expect.objectContaining( { releaseType: 'prerelease-promote', nextVersion } )
			);
		} );

		it( 'does not treat an invalid explicit version as an empty result', async () => {
			vi.mocked( parseChangelogEntries ).mockResolvedValue( [] );

			await expect( generateChangelog( { ...defaultOptions, preview: true, nextVersion: 'invalid' } ) )
				.rejects.toThrow( 'Please provide a valid version.' );
		} );

		it( 'does not treat an invalid current version as an empty result', async () => {
			vi.mocked( workspaces.getPackageJson ).mockImplementation( () =>
				Promise.resolve( { version: 'invalid', name: 'test-package' } ) as any
			);
			vi.mocked( parseChangelogEntries ).mockResolvedValue( [] );

			await expect( generateChangelog( { ...defaultOptions, preview: true } ) )
				.rejects.toThrow( 'Invalid current version in package.json' );
		} );

		it( 'returns null when no entries exist', async () => {
			vi.mocked( parseChangelogEntries ).mockResolvedValue( [] );

			await expect( generateChangelog( { ...defaultOptions, preview: true } ) ).resolves.toBeNull();
			expect( determineNextVersion ).not.toHaveBeenCalled();
		} );
	} );

	describe( 'error handling', () => {
		let processMock: MockInstance<typeof process.exit>;
		let consoleMock: MockInstance<typeof console.error>;

		beforeEach( () => {
			processMock = vi.spyOn( process, 'exit' ).mockImplementation( ( () => {} ) as any );
			consoleMock = vi.spyOn( console, 'error' ).mockImplementation( () => {} );
		} );

		it( 'handles `InternalError` properly', async () => {
			// Mock `findPackages` to return a rejected promise with `InternalError`.
			vi.mocked( findPackages ).mockImplementation( () => {
				return Promise.reject( new InternalError( 'Test error.' ) );
			} );

			// `generateChangelog()` does not throw expected errors.
			await generateChangelog( defaultOptions );

			expect( consoleMock ).toHaveBeenCalledTimes( 1 );
			expect( consoleMock ).toHaveBeenCalledWith( expect.stringContaining( 'Test error.' ) );
			expect( processMock ).toHaveBeenCalledTimes( 1 );
			expect( processMock ).toHaveBeenCalledWith( 1 );
		} );

		it( 'exits with failure when a user aborts typing a new version', async () => {
			vi.mocked( determineNextVersion ).mockImplementation( () => {
				throw new TypeError( 'User force closed the prompt with SIGINT' );
			} );

			// `generateChangelog()` does not throw expected errors.
			await generateChangelog( defaultOptions );

			expect( consoleMock ).toHaveBeenCalledTimes( 1 );
			expect( processMock ).toHaveBeenCalledTimes( 1 );
			expect( processMock ).toHaveBeenCalledWith( 1 );
		} );

		it( 'exits with failure when a user aborts after detecting invalid changes', async () => {
			vi.mocked( determineNextVersion ).mockImplementation( () => {
				throw new UserAbortError( 'Aborted while detecting invalid changes.' );
			} );

			// `generateChangelog()` does not throw expected errors.
			await generateChangelog( defaultOptions );

			expect( consoleMock ).toHaveBeenCalledTimes( 1 );
			expect( processMock ).toHaveBeenCalledTimes( 1 );
			expect( processMock ).toHaveBeenCalledWith( 1 );
		} );

		it( 'rethrows other errors', async () => {
			const processMock = vi.spyOn( process, 'exit' ).mockReturnValue( null as never );
			const consoleMock = vi.spyOn( console, 'error' ).mockReturnValue( null as never );

			vi.mocked( findPackages ).mockImplementation( () => {
				throw new Error();
			} );

			await expect( generateChangelog( defaultOptions ) ).rejects.toThrow();

			expect( processMock ).not.toBeCalled();
			expect( consoleMock ).not.toBeCalled();
		} );
	} );
} );
