/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

/* eslint-disable @stylistic/max-len */

import { vi, describe, it, beforeEach, expect, type MockInstance } from 'vitest';
import { validateLicenseFiles } from '../src/validate-license-files.js';
import { glob, readFile, writeFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import upath from 'upath';

vi.mock( 'node:fs/promises' );
vi.mock( 'node:module' );

describe( 'validateLicenseFiles', () => {
	let options: Parameters<typeof validateLicenseFiles>[0];
	let consoleInfoMock: MockInstance<typeof console.error>;
	let consoleErrorMock: MockInstance<typeof process.exit>;
	let fileContentMap: Record<string, string>;

	beforeEach( () => {
		options = {
			rootDir: 'root/dir',
			projectName: 'TestProject™'
		};

		consoleInfoMock = vi.spyOn( console, 'info' ).mockImplementation( () => {} );
		consoleErrorMock = vi.spyOn( console, 'error' ).mockImplementation( () => {} );

		vi.mocked( findPackageJSON ).mockImplementation( ( dependencyName, parentPath ) => {
			// The real `findPackageJSON()` throws when it gets a relative path.
			if ( !upath.isAbsolute( parentPath as string ) ) {
				throw new TypeError( 'Invalid URL' );
			}

			return `root/dir/node_modules/${ dependencyName }/package.json`;
		} );
		vi.mocked( readFile ).mockImplementation( async path => {
			// The keys of `fileContentMap` are relative, but the `package.json` file of a package is read by its absolute path.
			const key = upath.relative( process.cwd(), path as string );

			if ( key in fileContentMap ) {
				return fileContentMap[ key ]!;
			}

			throw new Error( `ENOENT: no such file or directory, open '${ key }'` );
		} );
		vi.mocked( writeFile ).mockImplementation( async () => {} );
		vi.mocked( glob ).mockImplementation( async function* ( path ): AsyncGenerator<string> {
			const pathPattern = new RegExp( ( path as string ).replace( '*', '[^/]+' ) );
			const matchingFilePaths = Object.keys( fileContentMap )
				.reduce<Array<string>>( ( output, filePath ) => {
					const match = filePath.match( pathPattern );

					if ( !match ) {
						return output;
					}

					const matchedPath = match[ 0 ];

					if ( !output.includes( matchedPath ) ) {
						output.push( matchedPath );
					}

					return output;
				}, [] );

			for ( const matchingFilePath of matchingFilePaths ) {
				yield matchingFilePath;
			}
		} );

		fileContentMap = {
			'root/dir/node_modules/helperUtilTool/package.json': JSON.stringify( { license: 'MIT', version: '12.34.56' } ),
			'root/dir/node_modules/helperUtilTool/LICENSE.md': 'Copyright (C) 1970-2070 the Best Dev',
			'root/dir/node_modules/helperManagerFactory/package.json': JSON.stringify( { license: 'BSD-3-Clause', version: '7.8.9' } ),
			'root/dir/node_modules/helperManagerFactory/license': 'Copyright (c) 2019 Joe Shmo.',

			'root/dir/package.json': JSON.stringify( { name: 'project-root-package' } ),
			'root/dir/LICENSE.md': getLicense( 'short' ),

			'root/dir/packages/package-a/package.json': JSON.stringify( { name: 'package-a' } ),
			'root/dir/packages/package-a/LICENSE.md': getLicense( 'short' ),

			'root/dir/packages/package-b/package.json': JSON.stringify( { name: 'package-b' } ),
			'root/dir/packages/package-b/LICENSE.md': getLicense( 'short' )

		};
	} );

	describe( 'valid licenses', () => {
		describe( 'validation mode', () => {
			it( 'license in private repo', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license in public repo', async () => {
				options.isPublic = true;
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'long' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with a dependency', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				// Node.js starts the lookup in the directory of the given file. For a directory path it would start in the parent directory.
				expect( findPackageJSON ).toHaveBeenCalledTimes( 1 );
				expect( findPackageJSON ).toHaveBeenCalledWith( 'helperUtilTool', upath.resolve( 'root/dir/package.json' ) );
			} );

			it( 'license with an additional dependency from an override', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.',
					'* hidden-helper - Copyright (c) 2025 the Sneaky Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with an overridden dependency', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.34.56'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (c) the Actual Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with an overridden dependency which has `ckeditor` in its name', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'third-party-ckeditor-plugin',
						copyright: 'Copyright (c) the Plugin Dev.',
						version: '1.2.3'
					} ]
				} ];
				fileContentMap[ 'root/dir/node_modules/third-party-ckeditor-plugin/package.json' ] = JSON.stringify( { version: '1.2.3' } );
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						// The tool does not list the packages of CKEditor, so it does not look for their licenses.
						'@ckeditor/ckeditor5-utils': '^1.0.0',
						'third-party-ckeditor-plugin': '^1.2.3'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* third-party-ckeditor-plugin - Copyright (c) the Plugin Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with an overridden dependency which is missing in the source package', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.34.56'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (c) the Actual Dev.'
				] );
				delete fileContentMap[ 'root/dir/node_modules/helperUtilTool/LICENSE.md' ];

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with a dependency with multiple copyright messages', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Elder Dev, Copyright (C) 1985-1990 the Part Time Dev, and Copyright (C) 2070 the Intern Dev.'
				] );
				fileContentMap[ 'root/dir/node_modules/helperUtilTool/LICENSE.md' ] = [
					'Copyright (C) 1970-2070 the Elder Dev.',
					'Copyright (C) 1985-1990 the Part Time Dev.',
					'Copyright (C) 2070 the Intern Dev.'
				].join( '\n' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'licenses in the packages directory', async () => {
				options.shouldProcessPackages = true;

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'licenses in the packages directory with dependencies', async () => {
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'licenses in the root package and packages directory with dependencies', async () => {
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'main package with aggregated licenses in the root package', async () => {
				options.mainPackageName = 'project-root-package';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'main package with aggregated licenses in the packages directory', async () => {
				options.mainPackageName = 'package-a';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );
			} );
		} );

		describe( 'fixing mode', () => {
			beforeEach( () => {
				options.fix = true;
			} );

			it( 'license in private repo', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license in public repo', async () => {
				options.isPublic = true;
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'long' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with a dependency', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with an additional dependency from an override', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.',
					'* hidden-helper - Copyright (c) 2025 the Sneaky Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with an overridden dependency', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.34.56'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (c) the Actual Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with an overridden dependency which is missing in the source package', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.34.56'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (c) the Actual Dev.'
				] );
				delete fileContentMap[ 'root/dir/node_modules/helperUtilTool/LICENSE.md' ];

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'license with a dependency with multiple copyright messages', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Elder Dev, Copyright (C) 1985-1990 the Part Time Dev, and Copyright (C) 2070 the Intern Dev.'
				] );
				fileContentMap[ 'root/dir/node_modules/helperUtilTool/LICENSE.md' ] = [
					'Copyright (C) 1970-2070 the Elder Dev.',
					'Copyright (C) 1985-1990 the Part Time Dev.',
					'Copyright (C) 2070 the Intern Dev.'
				].join( '\n' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'licenses in the packages directory', async () => {
				options.shouldProcessPackages = true;

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'licenses in the packages directory with dependencies', async () => {
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'licenses in the root package and packages directory with dependencies', async () => {
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'main package with aggregated licenses in the root package', async () => {
				options.mainPackageName = 'project-root-package';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );

			it( 'main package with aggregated licenses in the packages directory', async () => {
				options.mainPackageName = 'package-a';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				fileContentMap[ 'root/dir/packages/package-b/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 3 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );
		} );
	} );

	describe( 'invalid licenses', () => {
		describe( 'validation mode', () => {
			it( 'no files for processing were specified', async () => {
				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 0 );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 1 );
				expect( consoleErrorMock ).toHaveBeenCalledWith( [
					'No packages to parse detected. Make sure that you provided proper paths,',
					'as well as set at least one of: `shouldProcessRoot` or `shouldProcessPackages`.'
				].join( '\n' ) );
			} );

			it( 'license file is missing', async () => {
				options.shouldProcessRoot = true;
				delete fileContentMap[ 'root/dir/LICENSE.md' ];

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1, '\nFollowing license files are missing. Please create them:' );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/LICENSE.md' );
			} );

			it( 'dependency could not be resolved due to an unexpected resolution error', async () => {
				vi.mocked( findPackageJSON ).mockImplementation( () => {
					throw new Error( 'Resolution failed catastrophically.' );
				} );

				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include dependencies where finding copyright message failed. Please add an override:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool',
					''
				].join( '\n' ) );
			} );

			it( 'dependency is missing license and no override is provided', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				delete fileContentMap[ 'root/dir/node_modules/helperUtilTool/LICENSE.md' ];

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include dependencies where finding copyright message failed. Please add an override:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool',
					''
				].join( '\n' ) );
			} );

			it( 'dependency\'s license is missing copyright line and no override is provided', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/node_modules/helperUtilTool/LICENSE.md' ] = [
					'foo',
					'blah blah',
					'',
					'no actual copyright to be found in this file',
					'',
					'more blah blah',
					''
				].join( '\n' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include dependencies where finding copyright message failed. Please add an override:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool',
					''
				].join( '\n' ) );
			} );

			it( 'override of a dependency which is not in `package.json`', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'removed-helper',
						copyright: 'Copyright (c) 2025 the Former Dev.',
						version: '1.0.0'
					} ]
				} ];

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - removed-helper: it is not in `dependencies`. Remove the override or set `additional: true` to keep it.',
					''
				].join( '\n' ) );
			} );

			it( 'override for another version of the dependency than the installed one', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.0.0'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool: the override is for version 12.0.0, but 12.34.56 is installed. Check the license and update the override.',
					''
				].join( '\n' ) );
			} );

			it( 'override without the version of the dependency', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					// The types require `version`, but a JavaScript caller can skip it.
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.'
					} as any ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool: the override has no `version`. Check the license of version 12.34.56 and set `version` to it.',
					''
				].join( '\n' ) );
			} );

			it( 'override of a dependency which is not installed', async () => {
				vi.mocked( findPackageJSON ).mockImplementation( () => {
					throw new Error( 'Cannot find package.' );
				} );

				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.34.56'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool: the dependency is not installed, so the override cannot be checked.',
					''
				].join( '\n' ) );
			} );

			it( 'additional library which is a dependency in `package.json`', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						additional: true
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool: it is in `dependencies`. Remove `additional: true` and set `version`.',
					''
				].join( '\n' ) );
			} );

			it( 'overrides which are not valid in multiple packages', async () => {
				options.shouldProcessPackages = true;
				options.copyrightOverrides = [ {
					packageName: 'package-a',
					dependencies: [ {
						license: 'MIT',
						name: 'removed-helper',
						copyright: 'Copyright (c) 2025 the Former Dev.',
						version: '1.0.0'
					} ]
				}, {
					packageName: 'package-b',
					dependencies: [ {
						license: 'MIT',
						name: 'removed-tool',
						copyright: 'Copyright (c) 2025 the Former Dev.',
						version: '2.0.0'
					}, {
						license: 'BSD-3-Clause',
						name: 'helperManagerFactory',
						copyright: 'Copyright (c) 2019 Joe Shmo.',
						version: '7.0.0'
					} ]
				} ];
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'package-a:',
					' - removed-helper: it is not in `dependencies`. Remove the override or set `additional: true` to keep it.',
					'',
					'package-b:',
					' - removed-tool: it is not in `dependencies`. Remove the override or set `additional: true` to keep it.',
					' - helperManagerFactory: the override is for version 7.0.0, but 7.8.9 is installed. Check the license and update the override.',
					''
				].join( '\n' ) );

				// The installed version is looked up from the `package.json` file of the package that has the override.
				expect( findPackageJSON ).toHaveBeenCalledTimes( 1 );
				expect( findPackageJSON ).toHaveBeenCalledWith( 'helperManagerFactory', upath.resolve( 'root/dir/packages/package-b/package.json' ) );
			} );

			it( 'license file is empty', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = '';

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1, [
					'\nFailed to detect license section in following files.',
					'Please add an `Sources of Intellectual Property Included in ...` section to them:'
				].join( ' ' ) );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/LICENSE.md' );
			} );

			it( 'license file in private repo has the public repo author disclaimer', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'long' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/LICENSE.md' );
			} );

			it( 'license file in public repo has the private repo author disclaimer', async () => {
				options.isPublic = true;
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/LICENSE.md' );
			} );

			it( 'license file is missing copyright information', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/LICENSE.md' );
			} );

			it( 'license is missing additional dependency added via overrides', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/LICENSE.md' );
			} );

			it( 'invalid license in one of the packages directory', async () => {
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, ' - root/dir/packages/package-b/LICENSE.md' );
			} );

			it( 'multiple invalid licenses in repository with root main package and packages directory', async () => {
				options.mainPackageName = 'project-root-package';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					' - root/dir/LICENSE.md',
					' - root/dir/packages/package-a/LICENSE.md',
					' - root/dir/packages/package-b/LICENSE.md'
				].join( '\n' ) );
			} );

			it( 'should print diff in verbose mode', async () => {
				options.verbose = true;
				options.mainPackageName = 'project-root-package';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'',
					'Index: root/dir/LICENSE.md',
					'===================================================================',
					'--- root/dir/LICENSE.md',
					'+++ root/dir/LICENSE.md',
					'@@ -7,8 +7,17 @@',
					' ---------------------------------------------------------',
					' ',
					' Where not otherwise indicated, all TestProject™ content is authored by CKSource engineers and consists of CKSource-owned intellectual property.',
					' ',
					'+The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'+',
					'+* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'+',
					'+The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'+',
					'+* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.',
					'+* hidden-helper - Copyright (c) 2025 the Sneaky Dev.',
					'+',
					' Trademarks',
					' ----------',
					' ',
					' **TestProject** is a trademark of [CKSource](http://cksource.com) Holding sp. z o.o.',
					'',
					'Index: root/dir/packages/package-a/LICENSE.md',
					'===================================================================',
					'--- root/dir/packages/package-a/LICENSE.md',
					'+++ root/dir/packages/package-a/LICENSE.md',
					'@@ -7,8 +7,12 @@',
					' ---------------------------------------------------------',
					' ',
					' Where not otherwise indicated, all TestProject™ content is authored by CKSource engineers and consists of CKSource-owned intellectual property.',
					' ',
					'+The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'+',
					'+* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.',
					'+',
					' Trademarks',
					' ----------',
					' ',
					' **TestProject** is a trademark of [CKSource](http://cksource.com) Holding sp. z o.o.',
					'',
					'Index: root/dir/packages/package-b/LICENSE.md',
					'===================================================================',
					'--- root/dir/packages/package-b/LICENSE.md',
					'+++ root/dir/packages/package-b/LICENSE.md',
					'@@ -7,8 +7,12 @@',
					' ---------------------------------------------------------',
					' ',
					' Where not otherwise indicated, all TestProject™ content is authored by CKSource engineers and consists of CKSource-owned intellectual property.',
					' ',
					'+The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'+',
					'+* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'+',
					' Trademarks',
					' ----------',
					' ',
					' **TestProject** is a trademark of [CKSource](http://cksource.com) Holding sp. z o.o.',
					''
				].join( '\n' ) );
			} );
		} );

		describe( 'fixing mode', () => {
			beforeEach( () => {
				options.fix = true;
			} );

			it( 'license file in private repo has the public repo author disclaimer', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'long' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 5 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nUpdated the following license files:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 4, ' - root/dir/LICENSE.md' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 5, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				const expectedLicense = getLicense( 'short' );

				expect( writeFile ).toHaveBeenCalledTimes( 1 );
				expect( writeFile ).toHaveBeenNthCalledWith( 1, 'root/dir/LICENSE.md', expectedLicense, 'utf-8' );
			} );

			it( 'license file in public repo has the private repo author disclaimer', async () => {
				options.isPublic = true;
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short' );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 5 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nUpdated the following license files:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 4, ' - root/dir/LICENSE.md' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 5, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				const expectedLicense = getLicense( 'long' );

				expect( writeFile ).toHaveBeenCalledTimes( 1 );
				expect( writeFile ).toHaveBeenNthCalledWith( 1, 'root/dir/LICENSE.md', expectedLicense, 'utf-8' );
			} );

			it( 'license file is missing copyright information', async () => {
				options.shouldProcessRoot = true;
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 5 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nUpdated the following license files:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 4, ' - root/dir/LICENSE.md' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 5, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				const expectedLicense = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				expect( writeFile ).toHaveBeenCalledTimes( 1 );
				expect( writeFile ).toHaveBeenNthCalledWith( 1, 'root/dir/LICENSE.md', expectedLicense, 'utf-8' );
			} );

			it( 'license is missing additional dependency added via overrides', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 5 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nUpdated the following license files:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 4, ' - root/dir/LICENSE.md' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 5, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				const expectedLicense = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.',
					'* hidden-helper - Copyright (c) 2025 the Sneaky Dev.'
				] );

				expect( writeFile ).toHaveBeenCalledTimes( 1 );
				expect( writeFile ).toHaveBeenNthCalledWith( 1, 'root/dir/LICENSE.md', expectedLicense, 'utf-8' );
			} );

			it( 'invalid license in one of the packages directory', async () => {
				options.shouldProcessPackages = true;

				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/LICENSE.md' ] = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 5 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nUpdated the following license files:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 4, ' - root/dir/packages/package-b/LICENSE.md' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 5, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				const expectedLicense = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				expect( writeFile ).toHaveBeenCalledTimes( 1 );
				expect( writeFile ).toHaveBeenNthCalledWith( 1, 'root/dir/packages/package-b/LICENSE.md', expectedLicense, 'utf-8' );
			} );

			it( 'multiple invalid licenses in repository with root main package and packages directory', async () => {
				options.mainPackageName = 'project-root-package';
				options.shouldProcessRoot = true;
				options.shouldProcessPackages = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'hidden-helper',
						copyright: 'Copyright (c) 2025 the Sneaky Dev.',
						additional: true
					} ]
				} ];

				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-a/package.json' ] = JSON.stringify( {
					name: 'package-a',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );
				fileContentMap[ 'root/dir/packages/package-b/package.json' ] = JSON.stringify( {
					name: 'package-b',
					dependencies: {
						helperManagerFactory: '^7.8.9'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 0 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 5 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, [
					' - project-root-package',
					' - package-a',
					' - package-b'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 3, '\nUpdated the following license files:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 4, [
					' - root/dir/LICENSE.md',
					' - root/dir/packages/package-a/LICENSE.md',
					' - root/dir/packages/package-b/LICENSE.md'
				].join( '\n' ) );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 5, '\nValidation complete.' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 0 );

				const expectedLicense1 = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.',
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.',
					'* hidden-helper - Copyright (c) 2025 the Sneaky Dev.'
				] );
				const expectedLicense2 = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [MIT license](https://opensource.org/licenses/MIT):',
					'',
					'* helperUtilTool - Copyright (C) 1970-2070 the Best Dev.'
				] );
				const expectedLicense3 = getLicense( 'short', [
					'',
					'The following libraries are included in TestProject™ under the [BSD-3-Clause license](https://opensource.org/licenses/BSD-3-Clause):',
					'',
					'* helperManagerFactory - Copyright (c) 2019 Joe Shmo.'
				] );

				expect( writeFile ).toHaveBeenCalledTimes( 3 );
				expect( writeFile ).toHaveBeenNthCalledWith( 1, 'root/dir/LICENSE.md', expectedLicense1, 'utf-8' );
				expect( writeFile ).toHaveBeenNthCalledWith( 2, 'root/dir/packages/package-a/LICENSE.md', expectedLicense2, 'utf-8' );
				expect( writeFile ).toHaveBeenNthCalledWith( 3, 'root/dir/packages/package-b/LICENSE.md', expectedLicense3, 'utf-8' );
			} );

			it( 'override for another version of the dependency than the installed one', async () => {
				options.shouldProcessRoot = true;
				options.copyrightOverrides = [ {
					packageName: 'project-root-package',
					dependencies: [ {
						license: 'MIT',
						name: 'helperUtilTool',
						copyright: 'Copyright (c) the Actual Dev.',
						version: '12.0.0'
					} ]
				} ];
				fileContentMap[ 'root/dir/package.json' ] = JSON.stringify( {
					name: 'project-root-package',
					dependencies: {
						helperUtilTool: '^12.34.56'
					}
				} );

				const exitCode = await validateLicenseFiles( options );

				expect( exitCode ).toEqual( 1 );

				expect( consoleInfoMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 1, 'Validating licenses in following packages:' );
				expect( consoleInfoMock ).toHaveBeenNthCalledWith( 2, ' - project-root-package' );
				expect( consoleErrorMock ).toHaveBeenCalledTimes( 2 );
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 1,
					'\n❌ Following packages include copyright overrides that are not valid. Please update them:\n'
				);
				expect( consoleErrorMock ).toHaveBeenNthCalledWith( 2, [
					'project-root-package:',
					' - helperUtilTool: the override is for version 12.0.0, but 12.34.56 is installed. Check the license and update the override.',
					''
				].join( '\n' ) );

				expect( writeFile ).toHaveBeenCalledTimes( 0 );
			} );
		} );
	} );
} );

function getLicense( type: 'short' | 'long', licenseLines?: Array<string> ) {
	const shortAuthorDisclaimer = [
		'Where not otherwise indicated, all TestProject™ content is authored',
		'by CKSource engineers and consists of CKSource-owned intellectual property.'
	].join( ' ' );

	const longAuthorDisclaimer = [
		'Where not otherwise indicated, all TestProject™ content is authored',
		'by CKSource engineers and consists of CKSource-owned intellectual property.',
		'In some specific instances, TestProject™ will incorporate work done by',
		'developers outside of CKSource with their express permission.'
	].join( ' ' );

	return [
		'Software License Agreement',
		'==========================',
		'',
		'Copyright (c) 2003-2026, [CKSource](http://cksource.com) Holding sp. z o.o. All rights reserved.',
		'',
		'Sources of Intellectual Property Included in TestProject™',
		'---------------------------------------------------------',
		'',
		type === 'short' ? shortAuthorDisclaimer : longAuthorDisclaimer,
		...licenseLines || [],
		'',
		'Trademarks',
		'----------',
		'',
		'**TestProject** is a trademark of [CKSource](http://cksource.com) Holding sp. z o.o.',
		''
	].filter( item => typeof item === 'string' ).join( '\n' );
}
