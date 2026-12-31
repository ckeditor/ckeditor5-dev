/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { glob, readFile, writeFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { createPatch } from 'diff';
import upath from 'upath';

type CopyrightOverride = {
	packageName: string;
	dependencies: Array<DependencyOverride | AdditionalDependency>;
};

type DependencyCopyright = {
	license: string;
	name: string;
	copyright: string;
};

// Replaces the license and copyright of a dependency from `package.json`. `version` is the installed version that they were checked for.
type DependencyOverride = DependencyCopyright & {
	version: string;
	additional?: false;
};

// Adds a library that is not a dependency in `package.json`, for example a bundled one.
type AdditionalDependency = DependencyCopyright & {
	additional: true;
};

type DependencyMap = {
	packageName: string;
	packagePath: string;
	dependencies: Array<{
		name: string;
		license?: string;
		copyright?: string;
	}>;
	invalidOverrides: Array<string>;
};

type ProcessingResult =
	{ licensePath: string } |
	{ licensePath: string; updated: true } |
	{ licensePath: string; licenseMissing: true } |
	{ licensePath: string; sectionMissing: true } |
	{ licensePath: string; updateNeeded: true; patch: string };

type UpdateNeeded = Extract<ProcessingResult, { updateNeeded: true }>;

const conjunctionFormatter = new Intl.ListFormat( 'en', { style: 'long', type: 'conjunction' } );

/**
 * @param options
 * @param options.fix Whether to fix license files instead of printing errors.
 * @param options.verbose Whether to print diff instead of just path to file on failed validation.
 * @param options.shouldProcessRoot Whether validation should process the root.
 * @param options.shouldProcessPackages Whether validation should process `packages/*`.
 * @param options.isPublic Whether license should use disclaimer meant for open source repositories.
 * @param options.rootDir Base directory.
 * @param options.projectName Project name referred to in the licenses.
 * @param options.mainPackageName Designated package that contains collected licenses from all other packages.
 * @param options.copyrightOverrides Copyright data for the libraries where the tool cannot find it. An entry for a dependency from
 * `package.json` must set `version` to the installed version that the data was checked for. An entry for a library that is not
 * in `package.json` must set `additional: true`.
 *
 * @returns Exit code of the script that indicates whether it passed or errored.
 */
export async function validateLicenseFiles( {
	fix = false,
	verbose = false,
	shouldProcessRoot = false,
	shouldProcessPackages = false,
	isPublic = false,
	rootDir,
	projectName,
	mainPackageName,
	copyrightOverrides = []
}: {
	fix?: boolean;
	verbose?: boolean;
	shouldProcessRoot?: boolean;
	shouldProcessPackages?: boolean;
	isPublic?: boolean;
	rootDir: string;
	projectName: string;
	mainPackageName?: string;
	copyrightOverrides?: Array<CopyrightOverride>;
} ): Promise<number> {
	const packagePaths: Array<string> = [];

	if ( shouldProcessRoot ) {
		packagePaths.push( rootDir );
	}

	if ( shouldProcessPackages ) {
		packagePaths.push( ...await fromAsync( glob( upath.join( rootDir, 'packages', '*' ) ) ) );
	}

	if ( !packagePaths.length ) {
		console.error( [
			'No packages to parse detected. Make sure that you provided proper paths,',
			'as well as set at least one of: `shouldProcessRoot` or `shouldProcessPackages`.'
		].join( '\n' ) );

		return 1;
	}

	const dependencyMaps = await Promise.all( packagePaths.map(
		async packagePath => getPackageDependencyMap( packagePath, copyrightOverrides )
	) );

	console.info( 'Validating licenses in following packages:' );
	console.info( dependencyMaps.map( ( { packageName } ) => ` - ${ packageName }` ).join( '\n' ) );

	const invalidOverrideLists = getInvalidOverrideLists( dependencyMaps );

	if ( invalidOverrideLists.length ) {
		console.error( '\n❌ Following packages include copyright overrides that are not valid. Please update them:\n' );
		console.error( invalidOverrideLists.join( '\n' ) );

		return 1;
	}

	const missingCopyrightLists = getMissingCopyrightLists( dependencyMaps );

	if ( missingCopyrightLists.length ) {
		console.error( '\n❌ Following packages include dependencies where finding copyright message failed. Please add an override:\n' );
		console.error( missingCopyrightLists.join( '\n' ) );

		return 1;
	}

	if ( mainPackageName ) {
		copyDependenciesToTheMainPackage( dependencyMaps, mainPackageName );
	}

	const processingResults = await Promise.all( dependencyMaps.map(
		dependencyMap => processDependencyMap( { dependencyMap, projectName, isPublic, fix } )
	) );

	const updatedLicenses = processingResults.filter( processingResult => 'updated' in processingResult );
	const licensesMissing = processingResults.filter( processingResult => 'licenseMissing' in processingResult );
	const sectionsMissing = processingResults.filter( processingResult => 'sectionMissing' in processingResult );
	const updatesNeeded = processingResults.filter(
		( processingResult ): processingResult is UpdateNeeded => 'updateNeeded' in processingResult
	);

	if ( updatedLicenses.length ) {
		console.info( '\nUpdated the following license files:' );
		console.info( makeLicenseFileList( updatedLicenses ) );
	}

	if ( !licensesMissing.length && !sectionsMissing.length && !updatesNeeded.length ) {
		console.info( '\nValidation complete.' );

		return 0;
	}

	if ( licensesMissing.length ) {
		console.error( '\nFollowing license files are missing. Please create them:' );
		console.error( makeLicenseFileList( licensesMissing ) );
	}

	if ( sectionsMissing.length ) {
		console.error( [
			'\nFailed to detect license section in following files.',
			'Please add an `Sources of Intellectual Property Included in ...` section to them:'
		].join( ' ' ) );
		console.error( makeLicenseFileList( sectionsMissing ) );
	}

	if ( updatesNeeded.length ) {
		console.error( '\nFollowing license files are not up to date. Please run this script with `--fix` option and review the changes.' );

		if ( !verbose ) {
			console.error( makeLicenseFileList( updatesNeeded ) );
		} else {
			console.error( '\n' + updatesNeeded.map( ( { patch } ) => patch ).join( '\n' ) );
		}
	}

	return 1;
}

async function getPackageDependencyMap( packagePath: string, copyrightOverrides: Array<CopyrightOverride> ): Promise<DependencyMap> {
	const pkgJsonPath = upath.join( packagePath, 'package.json' );
	const pkgJsonContent = JSON.parse( await readFile( pkgJsonPath, 'utf-8' ) );
	const dependencyNames = Object.keys( pkgJsonContent.dependencies || {} )
		.filter( dependency => !dependency.match( /(ckeditor)|(cksource)/i ) );

	const packageName = pkgJsonContent.name;

	const dependencyMap: DependencyMap = {
		packageName,
		packagePath,
		dependencies: [],
		invalidOverrides: []
	};

	const copyrightOverridesPackage = copyrightOverrides
		.find( ( { packageName: overridePackageName } ) => packageName === overridePackageName );

	if ( copyrightOverridesPackage ) {
		dependencyMap.dependencies.push( ...copyrightOverridesPackage.dependencies );
		dependencyMap.invalidOverrides = await getInvalidOverrides( copyrightOverridesPackage.dependencies, dependencyNames, pkgJsonPath );
	}

	for ( const dependencyName of dependencyNames ) {
		// If override already exists, skip parsing the dependency.
		if ( dependencyMap.dependencies.some( ( { name } ) => name === dependencyName ) ) {
			continue;
		}

		const dependencyData: DependencyMap['dependencies'][number] = { name: dependencyName };
		dependencyMap.dependencies.push( dependencyData );

		try {
			const dependencyPkgJsonPath = findPackageJSON( dependencyName, pkgJsonPath )!;
			const dependencyPkgJsonContent = JSON.parse( await readFile( dependencyPkgJsonPath, 'utf-8' ) );

			dependencyData.license = dependencyPkgJsonContent.license;
			dependencyData.copyright = await getCopyright( dependencyPkgJsonPath );
		} catch {
			// For packages such as `empathic` there is no export under that namespace, only `empathic/*`.
			// This causes `findPackageJSON()` to error. We silently fail and later ask the integrator to add an override.
		}
	}

	return dependencyMap;
}

async function getInvalidOverrides(
	overrides: CopyrightOverride['dependencies'],
	dependencyNames: Array<string>,
	pkgJsonPath: string
): Promise<Array<string>> {
	const invalidOverrides: Array<string> = [];

	for ( const override of overrides ) {
		const isDependency = dependencyNames.includes( override.name );

		if ( override.additional ) {
			if ( isDependency ) {
				invalidOverrides.push( `${ override.name }: it is in \`dependencies\`. Remove \`additional: true\` and set \`version\`.` );
			}

			continue;
		}

		const { name, version } = override;

		if ( !isDependency ) {
			invalidOverrides.push(
				`${ name }: it is not in \`dependencies\`. Remove the override or set \`additional: true\` to keep it.`
			);

			continue;
		}

		const installedVersion = await getInstalledVersion( name, pkgJsonPath );

		if ( !installedVersion ) {
			invalidOverrides.push( `${ name }: the dependency is not installed, so the override cannot be checked.` );
		} else if ( !version ) {
			invalidOverrides.push(
				`${ name }: the override has no \`version\`. Check the license of version ${ installedVersion } and set \`version\` to it.`
			);
		} else if ( version !== installedVersion ) {
			invalidOverrides.push(
				`${ name }: the override is for version ${ version }, but ${ installedVersion } is installed. ` +
				'Check the license and update the override.'
			);
		}
	}

	return invalidOverrides;
}

async function getInstalledVersion( dependencyName: string, pkgJsonPath: string ): Promise<string | undefined> {
	try {
		const dependencyPkgJsonPath = findPackageJSON( dependencyName, pkgJsonPath )!;
		const dependencyPkgJsonContent = JSON.parse( await readFile( dependencyPkgJsonPath, 'utf-8' ) );

		return dependencyPkgJsonContent.version;
	} catch {
		// `findPackageJSON()` throws when the dependency is not installed.
	}
}

function getInvalidOverrideLists( dependencyMaps: Array<DependencyMap> ): Array<string> {
	return dependencyMaps
		.filter( ( { invalidOverrides } ) => invalidOverrides.length )
		.map( ( { packageName, invalidOverrides } ) => [
			`${ packageName }:`,
			...invalidOverrides.map( invalidOverride => ` - ${ invalidOverride }` ),
			''
		].join( '\n' ) );
}

function getMissingCopyrightLists( dependencyMaps: Array<DependencyMap> ): Array<string> {
	return dependencyMaps
		.map( ( { packageName, dependencies } ) => {
			const missingCopyrights = dependencies
				.filter( ( { license, copyright } ) => !license || !copyright )
				.map( ( { name } ) => ` - ${ name }` );

			if ( missingCopyrights.length ) {
				return [
					`${ packageName }:`,
					...missingCopyrights,
					''
				].join( '\n' );
			}
		} )
		.filter( ( item ): item is string => typeof item === 'string' );
}

function copyDependenciesToTheMainPackage( dependencyMaps: Array<DependencyMap>, mainPackageName: string ) {
	const mainPackage = dependencyMaps.find( ( { packageName } ) => packageName === mainPackageName )!;

	mainPackage.dependencies = dependencyMaps.reduce<DependencyMap['dependencies']>( ( output, item ) => {
		item.dependencies.forEach( dependency => {
			const itemAlreadyPresent = output.some( ( { name } ) => name === dependency.name );

			if ( !itemAlreadyPresent ) {
				output.push( dependency );
			}
		} );

		return output;
	}, [] );
}

async function processDependencyMap( {
	dependencyMap,
	projectName,
	isPublic,
	fix
}: {
	dependencyMap: DependencyMap;
	projectName: string;
	isPublic: boolean;
	fix: boolean;
} ): Promise<ProcessingResult> {
	const licenseSectionPattern = /(?<=\n)Sources of Intellectual Property Included in .*?\n[\S\s]*?(?=(\nTrademarks\n)|$)/;
	const header = `Sources of Intellectual Property Included in ${ projectName }`;
	const licensePath = upath.join( dependencyMap.packagePath, 'LICENSE.md' );
	let currentLicense;

	try {
		currentLicense = await readFile( licensePath, 'utf-8' );
	} catch {
		return { licensePath, licenseMissing: true };
	}

	if ( !currentLicense.match( licenseSectionPattern ) ) {
		return { licensePath, sectionMissing: true };
	}

	const newLicense = currentLicense.replace( licenseSectionPattern, [
		header,
		'-'.repeat( header.length ),
		'',
		getAuthorDisclaimer( projectName, isPublic ),
		'',
		...getLicenseList( projectName, dependencyMap.dependencies )
	].filter( item => typeof item === 'string' ).join( '\n' ) );

	if ( currentLicense === newLicense ) {
		return { licensePath };
	}

	if ( fix ) {
		await writeFile( licensePath, newLicense, 'utf-8' );

		return { licensePath, updated: true };
	}

	const patch = createPatch( licensePath, currentLicense, newLicense );

	return { licensePath, updateNeeded: true, patch };
}

function getAuthorDisclaimer( projectName: string, isPublic: boolean ): string {
	const authorDisclaimer = [
		`Where not otherwise indicated, all ${ projectName } content is authored`,
		'by CKSource engineers and consists of CKSource-owned intellectual property.'
	];

	if ( isPublic ) {
		authorDisclaimer.push(
			`In some specific instances, ${ projectName } will incorporate work done by`,
			'developers outside of CKSource with their express permission.'
		);
	}

	return authorDisclaimer.join( ' ' );
}

function getLicenseTypeHeader( projectName: string, licenseType: string ): string {
	return [
		'The following libraries are included in',
		projectName,
		`under the [${ licenseType } license](https://opensource.org/licenses/${ licenseType }):`
	].join( ' ' );
}

function getLicenseList( projectName: string, dependencies: DependencyMap['dependencies'] ): Array<string> {
	const licenseTypes = removeDuplicates( dependencies.flatMap( dependency => dependency.license ) );

	return licenseTypes.sort().flatMap( licenseType => [
		getLicenseTypeHeader( projectName, licenseType! ),
		'',
		...dependencies
			.filter( ( { license } ) => license === licenseType )
			.sort( ( a, b ) => a.name.localeCompare( b.name ) )
			.map( ( { name, copyright } ) => `* ${ name } - ${ copyright }` ),
		''
	] );
}

async function getCopyright( dependencyPkgJsonPath: string ): Promise<string | undefined> {
	const dependencyPath = upath.dirname( dependencyPkgJsonPath );
	const dependencyRootFilePaths = await fromAsync( glob( upath.join( dependencyPath, '*' ) ) );
	const dependencyLicensePath = dependencyRootFilePaths.find( path => upath.basename( path ).match( /license/i ) );

	if ( !dependencyLicensePath ) {
		return;
	}

	const dependencyLicenseContent = await readFile( dependencyLicensePath, 'utf-8' );
	const matches = dependencyLicenseContent.match( /(?<=^|\n[ \t]*?)Copyright.+/g );

	if ( !matches ) {
		return;
	}

	return conjunctionFormatter.format(
		matches.map( match => match.replace( /\.$/, '' ) ) // Strip preexisting trailing dot.
	) + '.'; // Add the trailing dot back.
}

function removeDuplicates<T>( array: Array<T> ): Array<T> {
	return Array.from( new Set( array ) );
}

function makeLicenseFileList( array: Array<ProcessingResult> ): string {
	return array.map( ( { licensePath } ) => ` - ${ licensePath }` ).join( '\n' );
}

// TODO: Replace with `Array.fromAsync()` once we upgrade to TS 5.5
async function fromAsync<T>( iterable: AsyncIterable<T> ): Promise<Array<T>> {
	const result: Array<T> = [];

	for await ( const item of iterable ) {
		result.push( item );
	}

	return result;
}
