#!/usr/bin/env node

/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { parseArgs } from 'node:util';
import { generateChangelogForMonoRepository } from '@ckeditor/ckeditor5-dev-changelog';
import { CKEDITOR5_DEV_ROOT, PACKAGES_DIRECTORY } from './utils/constants.js';

const { values: options } = parseArgs( {
	options: {
		date: {
			type: 'string',
			default: undefined
		},
		'dry-run': { type: 'boolean' },
		json: { type: 'boolean' },
		'next-version': { type: 'string' },
		'release-type': { type: 'string' },
		yes: { type: 'boolean' },
		'no-branch': { type: 'boolean' }
	}
} );

if ( options.json && !options[ 'dry-run' ] ) {
	throw new Error( 'Use --json with --dry-run.' );
}

if ( options[ 'release-type' ] !== undefined && ![ 'latest', 'prerelease', 'prerelease-promote' ].includes( options[ 'release-type' ] ) ) {
	throw new Error( 'Use latest, prerelease or prerelease-promote with --release-type.' );
}

if ( options[ 'next-version' ] === '' ) {
	throw new Error( 'Provide a version with --next-version.' );
}

const changelogOptions = {
	cwd: CKEDITOR5_DEV_ROOT,
	packagesDirectory: PACKAGES_DIRECTORY,
	disableFilesystemOperations: options[ 'dry-run' ],
	nextVersion: options[ 'next-version' ],
	releaseType: options[ 'release-type' ],
	acceptSuggestedVersion: options.yes,
	createBranch: !options[ 'no-branch' ],
	strict: true,
	shouldIgnoreRootPackage: true,
	npmPackageToCheck: '@ckeditor/ckeditor5-dev-release-tools',
	transformScope: name => {
		const prefix = 'ckeditor5-dev-';
		const isCkeditorDev = name.startsWith( prefix );

		return {
			displayName: isCkeditorDev ? name.slice( prefix.length ) : name,
			npmUrl: 'https://www.npmjs.com/package/@ckeditor/' + name
		};
	}
};

if ( options.date ) {
	changelogOptions.date = options.date;
}

if ( options.json ) {
	// Keep stdout available for the JSON document.
	const writeResult = console.log.bind( console );

	console.log = console.error;
	writeResult( JSON.stringify( await generateChangelogForMonoRepository( { ...changelogOptions, preview: true } ) ) );
} else {
	const changelog = await generateChangelogForMonoRepository( changelogOptions );

	if ( changelog ) {
		console.log( changelog );
	}
}
