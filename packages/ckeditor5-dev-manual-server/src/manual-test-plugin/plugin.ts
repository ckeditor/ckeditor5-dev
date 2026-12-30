/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { posix, resolve, relative } from 'node:path';
import { collectManualPages } from './collect-pages.js';
import {
	createManualTranslationsModule,
	MANUAL_TRANSLATIONS_VIRTUAL_ID,
	RESOLVED_MANUAL_TRANSLATIONS_VIRTUAL_ID
} from './translations.js';
import { getWatchWorkaroundConfig } from './watch-workaround.js';
import {
	MANUAL_TEST_SUFFIX,
	cacheValue,
	createPackageNameFilter,
	stripLeadingSlash,
	toPosixPath,
	toPublicFilePath,
	toPublicSpecifier
} from '../utils.js';
import type { Plugin, HtmlTagDescriptor } from 'vite';
import type { ManualPageEntry } from './types.js';

interface ManualTestClientEntry {
	href: string;
	packageName: string;
	slug: string;
}

export interface ManualTestsPluginOptions {
	paths: Array<string>;
	include?: Array<string>;
	language?: string;
	pullRequestUrl?: string;
}

// The custom element that opts a page into the test chrome. The component script and its data
// are injected only when the page source contains this marker.
const MANUAL_HEADER_ELEMENT = 'ck-manual-header';
const MANUAL_TESTS_DIRECTORY = '/manual/';
const THEME_ENTRY_FILE_PATHS = [ 'theme/index-editor.css', 'theme/index-content.css' ];
const MANUAL_ENTRIES_VIRTUAL_ID = 'virtual:ckeditor5-manual-entries';
const MANUAL_THEME_ROOT = realpathSync( fileURLToPath( import.meta.resolve( '@ckeditor/ckeditor5-dev-manual-server/theme' ) ) );
const MANUAL_CATALOG_FILE_PATH = resolve( MANUAL_THEME_ROOT, 'catalog.html' );
const MANUAL_CATALOG_SCRIPT_FILE_PATH = resolve( MANUAL_THEME_ROOT, 'catalog.ts' );
const MANUAL_BOOTSTRAP_SCRIPT_FILE_PATH = resolve( MANUAL_THEME_ROOT, 'manual-bootstrap.ts' );
const MANUAL_HEADER_SCRIPT_FILE_PATH = resolve( MANUAL_THEME_ROOT, 'manual-header.ts' );

export function manualTestsPlugin( options: ManualTestsPluginOptions ): Plugin {
	let workspaceRoot = process.cwd();
	let base = '/';
	const includePackageNames = ( options.include || [] ).filter( Boolean );
	const manualPagesCache = cacheValue( () => filterManualPages(
		collectManualPages( options.paths, workspaceRoot ),
		includePackageNames
	) );
	const getManualPages = manualPagesCache.get;
	const getManualPageEntryForFile = ( filePath: string ): ManualPageEntry | undefined => {
		return getManualPages().get( toPublicSpecifier( relative( workspaceRoot, filePath ) ) );
	};
	const getManualPageEntryForScriptSpecifier = ( scriptSpecifier: string ): ManualPageEntry | undefined => {
		const htmlSpecifier = scriptSpecifier.replace( /\.(?:js|ts)$/, MANUAL_TEST_SUFFIX );

		return htmlSpecifier == scriptSpecifier ? undefined : getManualPages().get( htmlSpecifier );
	};
	const packageThemeEntryCache = new Map<string, Array<string>>();
	const getPackageThemeEntries = ( packageRootSpecifier: string ): Array<string> => {
		if ( !packageThemeEntryCache.has( packageRootSpecifier ) ) {
			const themeEntries = THEME_ENTRY_FILE_PATHS.filter( themeEntryFilePath =>
				existsSync( resolve( workspaceRoot, stripLeadingSlash( packageRootSpecifier ), themeEntryFilePath ) )
			);

			packageThemeEntryCache.set( packageRootSpecifier, themeEntries );
		}

		return packageThemeEntryCache.get( packageRootSpecifier )!;
	};
	const getManualCatalogBuildInputFilePath = () => resolve( workspaceRoot, 'index.html' );
	const getManualCatalogPublicPath = () => toPublicFilePath( getManualCatalogBuildInputFilePath(), workspaceRoot );
	const getManualCatalogScriptPublicPath = () => toPublicFilePath( MANUAL_CATALOG_SCRIPT_FILE_PATH, workspaceRoot );
	const getManualBootstrapScriptPublicPath = () => toPublicFilePath( MANUAL_BOOTSTRAP_SCRIPT_FILE_PATH, workspaceRoot );
	const getManualHeaderScriptPublicPath = () => toPublicFilePath( MANUAL_HEADER_SCRIPT_FILE_PATH, workspaceRoot );
	const getManualBuildInputs = () => [
		getManualCatalogBuildInputFilePath(),
		...[ ...getManualPages().values() ].map( entry => resolve( workspaceRoot, stripLeadingSlash( entry.htmlFilePath ) ) )
	];
	const resolvedVirtualModuleId = `\0${ MANUAL_ENTRIES_VIRTUAL_ID }`;
	const getClientEntries = (): Array<ManualTestClientEntry> => [ ...getManualPages().values() ].map( entry => ( {
		href: toBasePublicPath( entry.htmlFilePath, base ),
		packageName: entry.packageName,
		slug: entry.slug
	} ) );
	const getManualEntriesJson = () => JSON.stringify( getClientEntries(), null, 2 );
	const translationsModuleCache = cacheValue( () => createManualTranslationsModule( options.paths, options.language!, workspaceRoot ) );

	return {
		name: 'ckeditor5-manual-tests',

		config( config = {}, { command } ) {
			workspaceRoot = resolve( config.root || process.cwd() );

			return {
				...getWatchWorkaroundConfig( config ),
				input: getManualBuildInputs(),
				// Shared chunks speed up crawling built pages, but slow down bundled development.
				build: command == 'build' ? {
					rolldownOptions: {
						// Keep non-recursive grouping safe independently of other plugins and Vite defaults.
						preserveEntrySignatures: false,
						output: {
							strictExecutionOrder: true,
							codeSplitting: {
								groups: [ {
									name: 'manual-shared',
									minShareCount: 100,
									includeDependenciesRecursively: false
								} ]
							}
						}
					}
				} : undefined
			};
		},

		configResolved( config ) {
			workspaceRoot = config.root;
			base = config.base || '/';

			manualPagesCache.invalidate();
			translationsModuleCache.invalidate();
			packageThemeEntryCache.clear();
		},

		configureServer( server ) {
			server.middlewares.use( ( request: { url?: string }, _response: unknown, next: () => void ) => {
				rewriteCatalogRequest( request, getManualCatalogPublicPath() );

				next();
			} );
		},

		resolveId( source ) {
			if ( source == MANUAL_ENTRIES_VIRTUAL_ID ) {
				return resolvedVirtualModuleId;
			}

			if ( source == MANUAL_TRANSLATIONS_VIRTUAL_ID && options.language ) {
				return RESOLVED_MANUAL_TRANSLATIONS_VIRTUAL_ID;
			}

			if ( isManualCatalogBuildInputSpecifier( source, getManualCatalogBuildInputFilePath(), workspaceRoot ) ) {
				return getManualCatalogBuildInputFilePath();
			}

			return null;
		},

		load( id ) {
			if ( id == resolvedVirtualModuleId ) {
				return `export const manualTestEntries = ${ getManualEntriesJson() };`;
			}

			if ( id == RESOLVED_MANUAL_TRANSLATIONS_VIRTUAL_ID && options.language ) {
				return translationsModuleCache.get();
			}

			if ( toPosixPath( id ) == toPosixPath( getManualCatalogBuildInputFilePath() ) ) {
				return readFileSync( MANUAL_CATALOG_FILE_PATH, 'utf8' );
			}

			return null;
		},

		transform: {
			order: 'pre',

			// Loads the package theme entry stylesheets (`theme/index-editor.css` and
			// `theme/index-content.css`) in manual tests.
			// Package stylesheets are imported by the package entry module (`src/index.ts`), not by
			// individual source modules, and manual tests import source modules directly - without
			// this they would render without the package's own styles. Stylesheets of other packages
			// still arrive transitively through their package entry imports. Only the entry script of
			// a discovered manual page is transformed; helper modules receive the styles through the
			// entry that imports them. The import is appended after the module code: import
			// declarations evaluate in source order, so the package styles load after the dependency
			// styles pulled by the module's own imports, matching the cascade of the built bundles
			// (where the package entry imports its stylesheet last). Appending also keeps the
			// original line numbers, so no source map is needed.
			handler( code, id ) {
				const scriptSpecifier = toPublicSpecifier( relative( workspaceRoot, id.split( '?' )[ 0 ]! ) );
				const entry = getManualPageEntryForScriptSpecifier( scriptSpecifier );

				if ( !entry ) {
					return;
				}

				const packageRootSpecifier = entry.htmlFilePath.slice( 0, entry.htmlFilePath.indexOf( MANUAL_TESTS_DIRECTORY ) );
				const themeEntries = getPackageThemeEntries( packageRootSpecifier );
				const imports = themeEntries.map( themeEntryFilePath => {
					const themeEntrySpecifier = posix.relative(
						posix.dirname( scriptSpecifier ),
						`${ packageRootSpecifier }/${ themeEntryFilePath }`
					);

					return `import '${ themeEntrySpecifier }';`;
				} );

				if ( options.language ) {
					imports.push( `import '${ MANUAL_TRANSLATIONS_VIRTUAL_ID }';` );
				}

				if ( !imports.length ) {
					return;
				}

				return {
					code: `${ code }\n${ imports.join( '\n' ) }\n`,
					map: null
				};
			}
		},

		transformIndexHtml: {
			order: 'pre',

			handler( html, context ) {
				if ( isManualCatalogHtmlFile( context.filename, getManualCatalogBuildInputFilePath() ) ) {
					return html.replace( './catalog.ts', getManualCatalogScriptPublicPath() );
				}

				const entry = getManualPageEntryForFile( context.filename );

				// Only discovered `.manual.html` entries are touched; plain `.html` fixtures get nothing.
				if ( !entry ) {
					return undefined;
				}

				// Every manual test gets the invisible environment bootstrap (license key, inspector,
				// refresh prompt). It is prepended to `<head>` so it executes before the test's own
				// module script: the bootstrap must set the global license key and install the
				// `window.editor` inspector setter first. The header chrome is opt-in via
				// `<ck-manual-header>` in the source.
				const tags: Array<HtmlTagDescriptor> = [
					// This intentionally contains only the PNG signature, with the image/png MIME type.
					// It serves as an empty favicon placeholder, suppressing Chrome's automatic /favicon.ico
					// request and the resulting 404 errors and crawler retries.
					{
						tag: 'link',
						attrs: { rel: 'icon', href: 'data:image/png;base64,iVBORw0KGgo=' },
						injectTo: 'head-prepend'
					},
					createModuleScriptTag( getManualBootstrapScriptPublicPath(), 'head-prepend' )
				];

				if ( html.includes( `<${ MANUAL_HEADER_ELEMENT }` ) ) {
					tags.push( ...createManualHeaderTags(
						entry,
						getManualHeaderScriptPublicPath(),
						toBaseCatalogPath( base, entry.htmlFilePath ),
						options.pullRequestUrl
					) );
				}

				return { html, tags };
			}
		}
	};
}

/**
 * Injection contract for the `<ck-manual-header>` component, added to `<head>` only when the
 * page source contains the element:
 * - a `<meta>` carrying the package name, the base-aware catalog href and the optional pull request URL
 *   the component reads;
 * - the module `<script>` that defines the custom element (folded into the page bundle under
 *   `bundledDev`, which is fine — it still executes).
 */
function createManualHeaderTags(
	entry: ManualPageEntry,
	headerScriptPublicPath: string,
	catalogHref: string,
	pullRequestUrl?: string
): Array<HtmlTagDescriptor> {
	return [
		{
			tag: 'meta',
			attrs: {
				'name': MANUAL_HEADER_ELEMENT,
				'data-package-name': entry.packageName,
				'data-catalog-href': catalogHref,
				// Vite skips an attribute set to `false`, but writes `undefined` as text.
				'data-pull-request-url': pullRequestUrl || false
			},
			injectTo: 'head'
		},
		createModuleScriptTag( headerScriptPublicPath )
	];
}

function createModuleScriptTag( src: string, injectTo: 'head' | 'head-prepend' = 'head' ): HtmlTagDescriptor {
	return {
		tag: 'script',
		attrs: {
			type: 'module',
			src
		},
		injectTo
	};
}

function filterManualPages(
	manualPages: Map<string, ManualPageEntry>,
	includePackageNames: Array<string>
): Map<string, ManualPageEntry> {
	const isIncluded = createPackageNameFilter( includePackageNames );

	return new Map( [ ...manualPages ].filter( ( [ , entry ] ) => isIncluded( entry.packageName ) ) );
}

function isManualCatalogHtmlFile( filePath: string, catalogBuildInputFilePath: string ): boolean {
	const normalizedFilePath = toPosixPath( filePath );

	return normalizedFilePath == toPosixPath( MANUAL_CATALOG_FILE_PATH ) ||
		normalizedFilePath == toPosixPath( catalogBuildInputFilePath );
}

function isManualCatalogBuildInputSpecifier( source: string, catalogBuildInputFilePath: string, workspaceRoot: string ): boolean {
	return toPosixPath( resolve( workspaceRoot, source ) ) == toPosixPath( catalogBuildInputFilePath );
}

function toBasePublicPath( publicPath: string, base: string ): string {
	if ( base == '' || base == './' ) {
		return `.${ publicPath }`;
	}

	return `${ base.replace( /\/$/, '' ) }${ publicPath }`;
}

function toBaseCatalogPath( base: string, entryHtmlFilePath: string ): string {
	if ( base == '' || base == './' ) {
		return posix.relative( posix.dirname( stripLeadingSlash( entryHtmlFilePath ) ), 'index.html' );
	}

	return base;
}

function rewriteCatalogRequest( request: { url?: string }, manualCatalogPublicPath: string ): void {
	const url = parseRequestUrl( request.url );

	if ( !url ) {
		return;
	}

	if ( url.pathname == '/' || url.pathname == '/index.html' ) {
		request.url = `${ manualCatalogPublicPath }${ url.search }`;
	}
}

function parseRequestUrl( requestUrl: string | undefined ): URL | null {
	return URL.parse( requestUrl || '', 'http://localhost' );
}
