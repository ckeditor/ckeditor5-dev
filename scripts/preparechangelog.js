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
		'next-version': { type: 'string' },
		'release-type': { type: 'string' },
		yes: { type: 'boolean' },
		'no-breaking-changes': { type: 'boolean' }
	}
} );

if ( options[ 'release-type' ] !== undefined && ![ 'latest', 'prerelease', 'prerelease-promote' ].includes( options[ 'release-type' ] ) ) {
	throw new Error( 'Use latest, prerelease or prerelease-promote with --release-type.' );
}

if ( options[ 'next-version' ] === '' ) {
	throw new Error( 'Provide a version with --next-version.' );
}

if ( options.yes && options[ 'next-version' ] !== undefined ) {
	throw new Error( 'Use either --yes or --next-version.' );
}

const changelogOptions = {
	cwd: CKEDITOR5_DEV_ROOT,
	packagesDirectory: PACKAGES_DIRECTORY,
	disableFilesystemOperations: options[ 'dry-run' ],
	nextVersion: options[ 'next-version' ],
	releaseType: options[ 'release-type' ],
	acceptSuggestedVersion: options.yes,
	allowBreakingChanges: !options[ 'no-breaking-changes' ],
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

const changelog = await generateChangelogForMonoRepository( changelogOptions );

if ( changelog ) {
	console.log( changelog );
}
