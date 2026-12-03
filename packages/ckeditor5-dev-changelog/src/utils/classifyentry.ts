/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { validateEntry } from './validateentry.js';
import type { ParsedFile, SectionName } from '../types.js';

export function classifyEntry(
	entry: ParsedFile, packageNames: Array<string>, isSinglePackage: boolean
): { validatedEntry: ParsedFile; section: SectionName } {
	const { validatedEntry, isValid } = validateEntry( entry, packageNames, isSinglePackage );

	return { validatedEntry, section: getSection( { entry: validatedEntry, isSinglePackage, isValid } ) };
}

function getSection( options: { entry: ParsedFile; isSinglePackage: boolean; isValid: boolean } ): SectionName {
	const { entry, isSinglePackage, isValid } = options;

	if ( !isValid ) {
		return 'invalid';
	}

	// If someone tries to use minor/major breaking change in a single package, we simply cast it to a generic breaking change.
	if ( isSinglePackage ) {
		const breakingChangeTypes = [ 'Minor breaking change', 'Major breaking change', 'Breaking change' ];

		if ( breakingChangeTypes.includes( entry.data.type ) ) {
			return 'breaking';
		}
	} else {
		if ( entry.data.type === 'Minor breaking change' ) {
			return 'minor';
		}

		if ( entry.data.type === 'Major breaking change' ) {
			return 'major';
		}
	}

	return entry.data.type.toLowerCase() as SectionName;
}
