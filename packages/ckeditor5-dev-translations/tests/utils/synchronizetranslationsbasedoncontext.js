/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import fs from 'node:fs';
import os from 'node:os';
import upath from 'upath';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import createMissingPackageTranslations from '../../lib/utils/createmissingpackagetranslations.js';
import moveTranslationsBetweenPackages from '../../lib/utils/movetranslationsbetweenpackages.js';
import synchronizeTranslationsBasedOnContext from '../../lib/utils/synchronizetranslationsbasedoncontext.js';
import { serializeTranslationFile } from '../../lib/utils/translationfile.js';

vi.mock( '../../lib/utils/createmissingpackagetranslations.js' );

describe( 'synchronizeTranslationsBasedOnContext()', () => {
	let packagePath;
	let emptyPackagePath;
	let coreRootPath;
	let rootPath;

	beforeEach( () => {
		vi.mocked( createMissingPackageTranslations ).mockReturnValue( [] );
	} );

	afterEach( () => {
		if ( rootPath ) {
			fs.rmSync( rootPath, { recursive: true, force: true } );
		}

		if ( packagePath ) {
			fs.rmSync( packagePath, { recursive: true, force: true } );
		}

		if ( emptyPackagePath ) {
			fs.rmSync( emptyPackagePath, { recursive: true, force: true } );
		}

		if ( coreRootPath ) {
			fs.rmSync( coreRootPath, { recursive: true, force: true } );
		}
	} );

	it( 'synchronizes dictionaries in context order and aligns plural forms', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = {
			Changed: 'Changed context.',
			Plural: 'Plural context.',
			ContextOnly: 'Context-only context.',
			ContextOnlyPlural: 'Context-only plural context.',
			ContextMissing: 'Context missing context.',
			MissingValue: 'Missing value context.',
			MissingPlural: 'Missing plural context.'
		};
		fs.mkdirSync( translationsPath, { recursive: true } );
		write( 'en', {
			Changed: 'Old English',
			Plural: [ '%0 item', '%0 items' ],
			ContextOnly: 'Context only',
			ContextOnlyPlural: [ '%0 context item', '%0 context items', 'Extra form' ],
			Stale: 'Stale'
		} );
		write( 'pl', {
			Changed: 'Stare tłumaczenie',
			Plural: '%0 rzecz',
			ContextOnly: 'Tylko kontekst',
			ContextOnlyPlural: [ '%0 rzecz kontekstowa' ],
			Stale: 'Nieaktualne'
		} );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts: [
				{ packagePath, contextContent: contexts },
				{
					packagePath: emptyPackagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-empty-' ) ),
					contextContent: {}
				}
			],
			sourceMessages: [
				{ id: 'Changed', string: 'New English' },
				{ id: 'Plural', string: '%0 item', plural: '%0 items' },
				{ id: 'MissingValue', string: 'Missing value' },
				{ id: 'MissingPlural', string: '%0 missing item', plural: '%0 missing items' }
			],
			skipLicenseHeader: true
		} );

		expect( createMissingPackageTranslations ).toHaveBeenCalledWith( {
			packagePath,
			contexts,
			skipLicenseHeader: true,
			dryRun: false
		} );
		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toBe( serializeTranslationFile( {
			language: 'en',
			dictionary: {
				Changed: 'New English',
				Plural: [ '%0 item', '%0 items' ],
				ContextOnly: 'Context only',
				ContextOnlyPlural: [ '%0 context item', '%0 context items' ],
				MissingValue: 'Missing value',
				MissingPlural: [ '%0 missing item', '%0 missing items' ]
			},
			contexts,
			skipLicenseHeader: true
		} ) );
		expect( fs.readFileSync( upath.join( translationsPath, 'pl.ts' ), 'utf-8' ) ).toBe( serializeTranslationFile( {
			language: 'pl',
			dictionary: {
				Changed: '',
				Plural: [ '%0 rzecz', '', '' ],
				ContextOnly: 'Tylko kontekst',
				ContextOnlyPlural: [ '%0 rzecz kontekstowa', '', '' ],
				MissingValue: '',
				MissingPlural: [ '', '', '' ]
			},
			contexts,
			skipLicenseHeader: true
		} ) );

		function write( language, dictionary ) {
			fs.writeFileSync( upath.join( translationsPath, `${ language }.ts` ), serializeTranslationFile( {
				language,
				dictionary,
				contexts: { ...contexts, Stale: 'Stale context.' },
				skipLicenseHeader: true
			} ) );
		}
	} );

	it( 'resets translations when an English plural form changes', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: [ '%0 old message', '%0 old messages' ] },
			contexts,
			skipLicenseHeader: true
		} ) );
		fs.writeFileSync( upath.join( translationsPath, 'pl.ts' ), serializeTranslationFile( {
			language: 'pl',
			dictionary: { Message: [ '%0 wiadomość', '%0 wiadomości', '%0 wiadomości' ] },
			contexts,
			skipLicenseHeader: true
		} ) );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: '%0 new message', plural: '%0 new messages' } ],
			skipLicenseHeader: true
		} );

		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toBe( serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: [ '%0 new message', '%0 new messages' ] },
			contexts,
			skipLicenseHeader: true
		} ) );
		expect( fs.readFileSync( upath.join( translationsPath, 'pl.ts' ), 'utf-8' ) ).toBe( serializeTranslationFile( {
			language: 'pl',
			dictionary: { Message: [ '', '', '' ] },
			contexts,
			skipLicenseHeader: true
		} ) );
	} );

	it( 'uses the core package plural function when synchronizing', async () => {
		coreRootPath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-core-' ) );
		packagePath = upath.join( coreRootPath, 'ckeditor5-core' );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: 'Message' },
			contexts,
			skipLicenseHeader: true
		} ) );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader: true
		} );

		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toContain( 'getPluralForm:' );
	} );

	it( 'uses the configured core package path when its basename differs', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-custom-core-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: 'Message' },
			contexts,
			skipLicenseHeader: true
		} ) );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			corePackagePath: packagePath,
			skipLicenseHeader: true
		} );

		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toContain( 'getPluralForm:' );
	} );

	it( 'passes a custom translations type import source to generated files', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: 'Message' },
			contexts,
			skipLicenseHeader: true
		} ) );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader: true,
			translationsTypeImportSource: 'custom-package'
		} );

		expect( createMissingPackageTranslations ).toHaveBeenCalledWith( expect.objectContaining( {
			packagePath,
			translationsTypeImportSource: 'custom-package'
		} ) );
		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toContain(
			'import type { Translations } from \'custom-package\';'
		);
	} );

	it( 'rejects translation files with unsupported languages', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		fs.mkdirSync( translationsPath, { recursive: true } );

		for ( const language of [ 'en', 'xx' ] ) {
			fs.writeFileSync( upath.join( translationsPath, language + '.ts' ), serializeTranslationFile( {
				language,
				dictionary: { Message: 'Message' },
				contexts,
				skipLicenseHeader: true
			} ) );
		}

		await expect( synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader: true
		} ) ).rejects.toThrow( /Unsupported translation language "xx".*xx\.ts/ );
	} );

	it.each( [
		{ hasLicenseHeader: true, skipLicenseHeader: true },
		{ hasLicenseHeader: false, skipLicenseHeader: false }
	] )( 'preserves the existing license header state when skipLicenseHeader is $skipLicenseHeader', async ( {
		hasLicenseHeader,
		skipLicenseHeader
	} ) => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		const originalFile = serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: 'Message' },
			contexts,
			skipLicenseHeader: !hasLicenseHeader
		} );

		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), originalFile );
		const writeFileSpy = vi.spyOn( fs, 'writeFileSync' );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader
		} );

		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toBe( originalFile );
		expect( writeFileSpy ).not.toHaveBeenCalled();
	} );

	it( 'returns the paths to the missing and outdated translation files', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		const missingFilePath = upath.join( translationsPath, 'de.ts' );

		vi.mocked( createMissingPackageTranslations ).mockReturnValue( [ missingFilePath ] );
		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: 'Message' },
			contexts,
			skipLicenseHeader: true
		} ) );
		fs.writeFileSync( upath.join( translationsPath, 'pl.ts' ), serializeTranslationFile( {
			language: 'pl',
			dictionary: {},
			contexts,
			skipLicenseHeader: true
		} ) );

		const result = await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader: true
		} );

		expect( result ).toEqual( {
			missingFilePaths: [ missingFilePath ],
			outdatedFilePaths: [ upath.join( translationsPath, 'pl.ts' ) ]
		} );
	} );

	it( 'does not change any file in the dry run', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		const originalFile = serializeTranslationFile( {
			language: 'en',
			dictionary: { Message: 'Old message' },
			contexts,
			skipLicenseHeader: true
		} );

		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'en.ts' ), originalFile );
		const writeFileSpy = vi.spyOn( fs, 'writeFileSync' );

		const result = await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'New message' } ],
			skipLicenseHeader: true,
			dryRun: true
		} );

		expect( createMissingPackageTranslations ).toHaveBeenCalledWith( expect.objectContaining( { dryRun: true } ) );
		expect( writeFileSpy ).not.toHaveBeenCalled();
		expect( fs.readFileSync( upath.join( translationsPath, 'en.ts' ), 'utf-8' ) ).toBe( originalFile );
		expect( result.outdatedFilePaths ).toEqual( [ upath.join( translationsPath, 'en.ts' ) ] );
	} );

	it( 'uses an empty English dictionary in the dry run when the English file is missing', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		const originalFile = serializeTranslationFile( {
			language: 'pl',
			dictionary: { Message: 'Wiadomość' },
			contexts,
			skipLicenseHeader: true
		} );

		fs.mkdirSync( translationsPath, { recursive: true } );
		fs.writeFileSync( upath.join( translationsPath, 'pl.ts' ), originalFile );

		const result = await synchronizeTranslationsBasedOnContext( {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader: true,
			dryRun: true
		} );

		expect( result.outdatedFilePaths ).toEqual( [] );
		expect( fs.readFileSync( upath.join( translationsPath, 'pl.ts' ), 'utf-8' ) ).toBe( originalFile );
	} );

	it( 'keeps a translation that changed after a dry run in the same process', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const contexts = { Message: 'Message context.' };
		const options = {
			packageContexts: [ { packagePath, contextContent: contexts } ],
			sourceMessages: [ { id: 'Message', string: 'Message' } ],
			skipLicenseHeader: true
		};
		const write = ( language, dictionary ) => {
			const content = serializeTranslationFile( { language, dictionary, contexts, skipLicenseHeader: true } );

			fs.writeFileSync( upath.join( translationsPath, `${ language }.ts` ), content );

			return content;
		};

		fs.mkdirSync( translationsPath, { recursive: true } );
		write( 'en', { Message: 'Message' } );
		write( 'pl', { Message: 'Wiadomość' } );

		await synchronizeTranslationsBasedOnContext( { ...options, dryRun: true } );
		const editedFile = write( 'pl', { Message: 'Komunikat' } );
		await synchronizeTranslationsBasedOnContext( options );

		expect( fs.readFileSync( upath.join( translationsPath, 'pl.ts' ), 'utf-8' ) ).toBe( editedFile );
	} );

	it( 'keeps a translation that moved out of a package and back in the same process', async () => {
		rootPath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-move-' ) );
		const source = upath.join( rootPath, 'ckeditor5-source' );
		const destination = upath.join( rootPath, 'ckeditor5-destination' );
		const sourceContext = {
			packagePath: source,
			contextFilePath: upath.join( source, 'lang', 'contexts.json' ),
			contextContent: { Stay: 'Keep this.', Move: 'Move this.' }
		};
		const destinationContext = {
			packagePath: destination,
			contextFilePath: upath.join( destination, 'lang', 'contexts.json' ),
			contextContent: { Existing: 'Existing.' }
		};
		const packageContexts = [ sourceContext, destinationContext ];
		const sourceFilePath = upath.join( source, 'lang', 'translations', 'pl.ts' );
		const write = ( packageContext, language, dictionary ) => {
			const translationsPath = upath.join( packageContext.packagePath, 'lang', 'translations' );

			fs.mkdirSync( translationsPath, { recursive: true } );
			fs.writeFileSync( upath.join( translationsPath, `${ language }.ts` ), serializeTranslationFile( {
				language,
				dictionary,
				contexts: packageContext.contextContent,
				skipLicenseHeader: true
			} ) );
		};

		write( sourceContext, 'en', { Stay: 'Stay', Move: 'Move' } );
		write( sourceContext, 'pl', { Stay: 'Zostań', Move: 'Przenieś' } );
		write( destinationContext, 'en', { Existing: 'Existing' } );
		write( destinationContext, 'pl', { Existing: 'Istniejące' } );
		const originalFile = fs.readFileSync( sourceFilePath, 'utf-8' );

		await moveTranslationsBetweenPackages( {
			packageContexts,
			config: [ { source, destination, messageId: 'Move' } ]
		} );
		await moveTranslationsBetweenPackages( {
			packageContexts,
			config: [ { source: destination, destination: source, messageId: 'Move' } ]
		} );

		expect( fs.readFileSync( sourceFilePath, 'utf-8' ) ).toBe( originalFile );

		await synchronizeTranslationsBasedOnContext( {
			packageContexts,
			sourceMessages: [
				{ id: 'Stay', string: 'Stay' },
				{ id: 'Move', string: 'Move' },
				{ id: 'Existing', string: 'Existing' }
			],
			skipLicenseHeader: true
		} );

		expect( fs.readFileSync( sourceFilePath, 'utf-8' ) ).toBe( originalFile );
	} );

	it( 'removes the entries of a package without contexts', async () => {
		packagePath = fs.mkdtempSync( upath.join( os.tmpdir(), 'ckeditor5-foo-' ) );
		const translationsPath = upath.join( packagePath, 'lang', 'translations' );
		const options = {
			packageContexts: [ { packagePath, contextContent: {} } ],
			sourceMessages: [],
			skipLicenseHeader: true
		};

		fs.mkdirSync( translationsPath, { recursive: true } );

		for ( const [ language, value ] of [ [ 'en', 'Removed' ], [ 'pl', 'Usunięty' ] ] ) {
			fs.writeFileSync( upath.join( translationsPath, `${ language }.ts` ), serializeTranslationFile( {
				language,
				dictionary: { Removed: value },
				contexts: { Removed: 'A removed message.' },
				skipLicenseHeader: true
			} ) );
		}

		const dryRunResult = await synchronizeTranslationsBasedOnContext( { ...options, dryRun: true } );

		expect( dryRunResult.outdatedFilePaths ).toEqual( [
			upath.join( translationsPath, 'en.ts' ),
			upath.join( translationsPath, 'pl.ts' )
		] );

		await synchronizeTranslationsBasedOnContext( options );

		expect( createMissingPackageTranslations ).not.toHaveBeenCalled();
		expect( fs.readFileSync( upath.join( translationsPath, 'pl.ts' ), 'utf-8' ) ).toBe( serializeTranslationFile( {
			language: 'pl',
			dictionary: {},
			contexts: {},
			skipLicenseHeader: true
		} ) );
	} );
} );
