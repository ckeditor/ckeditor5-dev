/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer, resolveConfig, type HtmlTagDescriptor, type ViteDevServer } from 'vite';
import { manualTestsPlugin, type ManualTestsPluginOptions } from '../../src/manual-test-plugin/plugin.js';
import { stripLeadingSlash, toPublicFilePath } from '../../src/utils.js';
import { createFile, createTemporaryDirectory, removeDirectory } from '../_utils/files.js';
import { createTestServer, getCode } from '../_utils/vite.js';

type ServerHook = ( server: TestServer ) => void;
type ConfigHook = ( config: { root?: string }, environment: { command: 'build' | 'serve' } ) => {
	input: Array<string>;
};
type ConfigResolvedHook = ( config: {
	root: string;
	base?: string;
} ) => void;
type TransformResult = string | undefined | { html: string; tags: Array<HtmlTagDescriptor> };
type TransformIndexHtmlHook = {
	handler( html: string, context: { filename: string } ): TransformResult;
};
type TransformHook = {
	order: string;
	handler( code: string, id: string ): { code: string; map: null } | undefined;
};
type LoadHook = ( id: string ) => string | null;
type ResolveIdHook = ( id: string ) => string | null;
type TestServer = {
	middlewares: {
		use: ReturnType<typeof vi.fn>;
	};
	environments: {
		client: Record<string, never>;
	};
};

const HEADER_PAGE = '<!DOCTYPE html><html><head><title>Foo</title></head>' +
	'<body><ck-manual-header><p>Steps</p></ck-manual-header></body></html>';
const MANUAL_TRANSLATIONS_VIRTUAL_ID = 'virtual:ckeditor5-manual-translations';

describe( 'manualTestsPlugin()', () => {
	let server: ViteDevServer | undefined;
	let workspaceRoot: string;

	beforeEach( async () => {
		workspaceRoot = await createTemporaryDirectory( 'ckeditor5-manual-test-plugin-' );
		vi.spyOn( process, 'cwd' ).mockReturnValue( workspaceRoot );
	} );

	afterEach( async () => {
		await server?.close();
		server = undefined;

		await removeDirectory( workspaceRoot );
	} );

	it( 'configures safe shared chunks for builds without the CSS ordering plugin', async () => {
		const config = await resolveConfig( {
			configFile: false,
			root: workspaceRoot,
			plugins: [ manualTestsPlugin( { paths: [ 'packages/*' ] } ) ],
			build: {
				minify: false,
				rolldownOptions: {
					preserveEntrySignatures: 'strict',
					output: { strictExecutionOrder: false }
				}
			}
		}, 'build' );

		expect( config.build.rolldownOptions ).toMatchObject( {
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
		} );
		expect( config.build.minify ).to.be.false;
	} );

	it( 'preserves the configured chunking and execution options in development', async () => {
		const rolldownOptions = {
			preserveEntrySignatures: 'strict' as const,
			output: { strictExecutionOrder: false, codeSplitting: true }
		};
		const config = await resolveConfig( {
			configFile: false,
			root: workspaceRoot,
			plugins: [ manualTestsPlugin( { paths: [ 'packages/*' ] } ) ],
			build: { rolldownOptions }
		}, 'serve' );

		expect( config.build.rolldownOptions ).toMatchObject( rolldownOptions );
	} );

	it( 'excludes dependency and repository directories from the dev server watcher and keeps the configured excludes', async () => {
		const config = await resolveConfig( {
			configFile: false,
			root: workspaceRoot,
			plugins: [ manualTestsPlugin( { paths: [ 'packages/*' ] } ) ],
			server: { watch: { exclude: [ '**/build/**' ] } }
		}, 'serve' );

		expect( config.server.watch!.exclude ).to.have.members( [ '**/build/**', '**/node_modules/**', '**/.git/**' ] );
	} );

	it( 'does not enable a disabled dev server watcher', async () => {
		const config = await resolveConfig( {
			configFile: false,
			root: workspaceRoot,
			plugins: [ manualTestsPlugin( { paths: [ 'packages/*' ] } ) ],
			server: { watch: null }
		}, 'serve' );

		expect( config.server.watch ).to.equal( null );
	} );

	it( 'generates the translations module again after the configuration is resolved', async () => {
		const plugin = manualTestsPlugin( { paths: [ 'packages/*' ], language: 'pl' } );
		const load = plugin.load as ( id: string ) => string | null;

		( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: './' } );

		expect( load( `\0${ MANUAL_TRANSLATIONS_VIRTUAL_ID }` ) ).not.to.contain( 'ckeditor5-foo' );

		await createFile( workspaceRoot, 'packages/ckeditor5-foo/lang/translations/pl.ts' );

		expect( load( `\0${ MANUAL_TRANSLATIONS_VIRTUAL_ID }` ) ).not.to.contain( 'ckeditor5-foo' );

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: './' } );

		expect( load( `\0${ MANUAL_TRANSLATIONS_VIRTUAL_ID }` ) ).to.contain( '/packages/ckeditor5-foo/lang/translations/pl.ts' );
	} );

	it( 'uses provided package root globs for page entries', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-bar/manual/bar.manual.html' )
		] );

		server = await createManualTestServer( {
			paths: [ 'packages/ckeditor5-foo' ]
		} );
		const input = server.config.input as Array<string>;

		expect( input ).to.include( join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ) );
		expect( input ).not.to.include( join( workspaceRoot, 'packages/ckeditor5-bar/manual/bar.manual.html' ) );
	} );

	it( 'exposes entries collected from provided package root globs', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-bar/manual/bar.manual.html' )
		] );

		server = await createManualTestServer( {
			paths: [ 'packages/ckeditor5-foo' ]
		} );
		const resolvedId = await server.pluginContainer.resolveId( 'virtual:ckeditor5-manual-entries' );
		const source = getCode( await server.pluginContainer.load( resolvedId!.id ) );

		expect( source ).to.contain( '/packages/ckeditor5-foo/manual/foo.manual.html' );
		expect( source ).not.to.contain( '/packages/ckeditor5-bar/manual/bar.manual.html' );
	} );

	it( 'ignores plain .html fixtures next to manual tests', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/fixture.html' )
		] );

		server = await createManualTestServer( {
			paths: [ 'packages/*' ]
		} );
		const input = server.config.input as Array<string>;

		expect( input ).to.include( join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ) );
		expect( input ).not.to.include( join( workspaceRoot, 'packages/ckeditor5-foo/manual/fixture.html' ) );
	} );

	it( 'filters inputs and catalog entries using included full package names', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-bar/manual/bar.manual.html' )
		] );

		server = await createManualTestServer( {
			paths: [ 'packages/*' ],
			include: [ 'ckeditor5-bar' ]
		} );
		const input = server.config.input as Array<string>;
		const resolvedId = await server.pluginContainer.resolveId( 'virtual:ckeditor5-manual-entries' );
		const source = getCode( await server.pluginContainer.load( resolvedId!.id ) );

		expect( input ).to.include( join( workspaceRoot, 'packages/ckeditor5-bar/manual/bar.manual.html' ) );
		expect( input ).not.to.include( join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ) );
		expect( source ).to.contain( '/packages/ckeditor5-bar/manual/bar.manual.html' );
		expect( source ).not.to.contain( '/packages/ckeditor5-foo/manual/foo.manual.html' );
	} );

	it( 'filters manual tests using included short package names', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-bar/manual/bar.manual.html' )
		] );

		server = await createManualTestServer( {
			paths: [ 'packages/*' ],
			include: [ 'foo' ]
		} );
		const resolvedId = await server.pluginContainer.resolveId( 'virtual:ckeditor5-manual-entries' );
		const source = getCode( await server.pluginContainer.load( resolvedId!.id ) );

		expect( source ).to.contain( '/packages/ckeditor5-foo/manual/foo.manual.html' );
		expect( source ).not.to.contain( '/packages/ckeditor5-bar/manual/bar.manual.html' );
	} );

	it( 'exposes entry links relative to the catalog when using relative Vite base', async () => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' );

		const source = loadEntries( { paths: [ 'packages/*' ] }, './' );

		expect( source ).to.contain( './packages/ckeditor5-foo/manual/foo.manual.html' );
	} );

	it( 'exposes entry links prefixed with the configured Vite base', async () => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' );

		const source = loadEntries( { paths: [ 'packages/*' ] }, '/manual/' );

		expect( source ).to.contain( '/manual/packages/ckeditor5-foo/manual/foo.manual.html' );
	} );

	it( 'injects the bootstrap, header script and data when the page opts in via <ck-manual-header>', async () => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html', HEADER_PAGE );

		const plugin = manualTestsPlugin( { paths: [ 'packages/*' ] } );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: './' } );

		const result = transformIndexHtml.handler( HEADER_PAGE, {
			filename: join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' )
		} ) as { html: string; tags: Array<HtmlTagDescriptor> };

		const meta = result.tags.find( tag => tag.tag == 'meta' )!;
		const scripts = result.tags.filter( tag => tag.tag == 'script' );

		expect( result.html ).to.equal( HEADER_PAGE );
		expect( result.tags ).to.deep.include( {
			tag: 'link',
			attrs: { rel: 'icon', href: 'data:image/png;base64,iVBORw0KGgo=' },
			injectTo: 'head-prepend'
		} );
		expect( meta.attrs ).to.deep.include( { 'name': 'ck-manual-header', 'data-package-name': 'ckeditor5-foo' } );
		expect( meta.attrs![ 'data-catalog-href' ] ).to.equal( '../../../index.html' );
		expect( meta.injectTo ).to.equal( 'head' );
		expect( scripts.map( script => String( script.attrs!.src ) ).join() ).to.contain( 'manual-bootstrap.ts' );
		expect( scripts.map( script => String( script.attrs!.src ) ).join() ).to.contain( 'manual-header.ts' );

		for ( const script of scripts ) {
			expect( script.attrs!.type ).to.equal( 'module' );
		}

		const bootstrapScript = scripts.find( script => String( script.attrs!.src ).includes( 'manual-bootstrap.ts' ) )!;
		const headerScript = scripts.find( script => String( script.attrs!.src ).includes( 'manual-header.ts' ) )!;

		expect( bootstrapScript.injectTo ).to.equal( 'head-prepend' );
		expect( headerScript.injectTo ).to.equal( 'head' );
	} );

	it( 'uses the configured base as the catalog href for a non-relative base', async () => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html', HEADER_PAGE );

		const plugin = manualTestsPlugin( { paths: [ 'packages/*' ] } );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: '/manual/' } );

		const result = transformIndexHtml.handler( HEADER_PAGE, {
			filename: join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' )
		} ) as { html: string; tags: Array<HtmlTagDescriptor> };
		const meta = result.tags.find( tag => tag.tag == 'meta' )!;

		expect( meta.attrs![ 'data-catalog-href' ] ).to.equal( '/manual/' );
	} );

	it.each( [
		{ pullRequestUrl: 'https://github.com/ckeditor/ckeditor5/pull/1234', expected: 'https://github.com/ckeditor/ckeditor5/pull/1234' },
		{ pullRequestUrl: '', expected: false },
		{ pullRequestUrl: undefined, expected: false }
	] )( 'passes the pull request URL to the header (pullRequestUrl: $pullRequestUrl)', async ( { pullRequestUrl, expected } ) => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html', HEADER_PAGE );

		const plugin = manualTestsPlugin( { paths: [ 'packages/*' ], pullRequestUrl } );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: './' } );

		const result = transformIndexHtml.handler( HEADER_PAGE, {
			filename: join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' )
		} ) as { html: string; tags: Array<HtmlTagDescriptor> };
		const meta = result.tags.find( tag => tag.tag == 'meta' )!;

		expect( meta.attrs![ 'data-pull-request-url' ] ).to.equal( expected );
	} );

	it( 'injects the favicon and bootstrap for manual pages without <ck-manual-header>', async () => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html', '<p>No chrome</p>' );

		const plugin = manualTestsPlugin( { paths: [ 'packages/*' ] } );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: './' } );

		const result = transformIndexHtml.handler( '<p>No chrome</p>', {
			filename: join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' )
		} ) as { html: string; tags: Array<HtmlTagDescriptor> };

		expect( result.html ).to.equal( '<p>No chrome</p>' );
		expect( result.tags ).to.have.lengthOf( 2 );
		expect( result.tags[ 0 ] ).to.deep.equal( {
			tag: 'link',
			attrs: { rel: 'icon', href: 'data:image/png;base64,iVBORw0KGgo=' },
			injectTo: 'head-prepend'
		} );
		expect( result.tags[ 1 ]!.tag ).to.equal( 'script' );
		expect( String( result.tags[ 1 ]!.attrs!.src ) ).to.contain( 'manual-bootstrap.ts' );
		expect( result.tags[ 1 ]!.attrs!.type ).to.equal( 'module' );
		expect( result.tags[ 1 ]!.injectTo ).to.equal( 'head-prepend' );
	} );

	it( 'appends the package theme entry imports to manual test entry scripts', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-content.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );
		const result = transform.handler( 'console.log( 1 );\n', scriptFilePath );

		expect( transform.order ).to.equal( 'pre' );
		expect( result!.code ).to.equal(
			'console.log( 1 );\n\nimport \'../theme/index-editor.css\';\nimport \'../theme/index-content.css\';\n'
		);
		expect( result!.map ).to.equal( null );
	} );

	it( 'injects the translations module only into discovered manual test entry scripts', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/_utils/helper.js', 'console.log( 2 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' )
		] );

		const transform = createConfiguredTransformHook( {
			paths: [ 'packages/*' ],
			language: 'pl'
		} );
		const entryFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );
		const helperFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/_utils/helper.js' );

		expect( transform.handler( 'console.log( 1 );\n', entryFilePath )!.code )
			.to.contain( `import '${ MANUAL_TRANSLATIONS_VIRTUAL_ID }';` );
		expect( transform.handler( 'console.log( 2 );\n', helperFilePath ) ).to.equal( undefined );
	} );

	it( 'generates the translations module for the selected language and configured package roots', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/lang/translations/pl.ts',
				'export default { pl: { dictionary: { Cancel: \'Anuluj\' } } };\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-bar/lang/translations/pl.ts',
				'export default { pl: { dictionary: { Cancel: \'Annulla\' } } };\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/lang/translations/en.ts',
				'export default { en: { dictionary: { Cancel: \'Cancel\' } } };\n' )
		] );

		server = await createManualTestServer( {
			paths: [ 'packages/ckeditor5-foo' ],
			language: 'pl'
		} );
		const resolvedId = await server.pluginContainer.resolveId( MANUAL_TRANSLATIONS_VIRTUAL_ID );
		const source = getCode( await server.pluginContainer.load( resolvedId!.id ) );

		expect( source ).to.contain( 'lang/translations/pl.ts' );
		expect( source ).to.contain( 'packages/ckeditor5-foo' );
		expect( source ).not.to.contain( 'packages/ckeditor5-bar' );
		expect( source ).not.to.contain( 'lang/translations/en.ts' );
	} );

	it( 'expands the selected translation files through Vite', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/lang/translations/pl.ts',
				'export default { pl: { dictionary: { Cancel: \'Anuluj\' } } };\n' ),
			createFile( workspaceRoot, 'stubs/core.ts', 'export class Context {}\nexport class Editor {}\n' ),
			createFile( workspaceRoot, 'stubs/utils.ts', 'export function add() {}\n' )
		] );

		server = await createTestServer( {
			root: workspaceRoot,
			appType: 'mpa',
			resolve: {
				alias: {
					'@ckeditor/ckeditor5-core': join( workspaceRoot, 'stubs/core.ts' ),
					'@ckeditor/ckeditor5-utils': join( workspaceRoot, 'stubs/utils.ts' )
				}
			},
			plugins: [
				manualTestsPlugin( {
					paths: [ 'packages/ckeditor5-foo' ],
					language: 'pl'
				} )
			]
		} );
		const resolvedId = await server.pluginContainer.resolveId( MANUAL_TRANSLATIONS_VIRTUAL_ID );
		const transformed = await server.transformRequest( resolvedId!.id );

		expect( transformed!.code ).to.contain( '/packages/ckeditor5-foo/lang/translations/pl.ts' );
		expect( transformed!.code ).not.to.contain( 'import.meta.glob' );
	} );

	it( 'appends only the theme entry stylesheets that exist in the package', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );
		const result = transform.handler( 'console.log( 1 );\n', scriptFilePath );

		expect( result!.code ).to.contain( 'import \'../theme/index-editor.css\';' );
		expect( result!.code ).to.not.contain( 'index-content.css' );
	} );

	it( 'appends the theme entry imports to nested and TypeScript manual test entry scripts', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/nested/bar.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/nested/bar.ts', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-content.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/nested/bar.ts' );
		const result = transform.handler( 'console.log( 1 );\n', scriptFilePath );

		expect( result!.code ).to.contain( 'import \'../../theme/index-editor.css\';' );
		expect( result!.code ).to.contain( 'import \'../../theme/index-content.css\';' );
	} );

	it( 'ignores the query string when matching transformed manual test scripts', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );
		const result = transform.handler( 'console.log( 1 );\n', `${ scriptFilePath }?v=123` );

		expect( result!.code ).to.contain( 'import \'../theme/index-editor.css\';' );
	} );

	it( 'does not transform non-script modules', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css', '.ck {}' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const styleFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' );

		expect( transform.handler( '.ck {}', styleFilePath ) ).to.equal( undefined );
	} );

	it( 'transforms every manual test entry script of the same package', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/bar.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/bar.js', 'console.log( 2 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const fooFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );
		const barFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/bar.js' );
		const fooResult = transform.handler( 'console.log( 1 );\n', fooFilePath );
		const barResult = transform.handler( 'console.log( 2 );\n', barFilePath );

		expect( fooResult!.code ).to.contain( 'import \'../theme/index-editor.css\';' );
		expect( barResult!.code ).to.contain( 'import \'../theme/index-editor.css\';' );
	} );

	it( 'does not transform helper modules without a sibling manual page', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/_utils/helper.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/_utils/helper.js' );

		expect( transform.handler( 'console.log( 1 );\n', scriptFilePath ) ).to.equal( undefined );
	} );

	it( 'does not transform entry scripts of packages without a theme entry stylesheet', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );

		expect( transform.handler( 'console.log( 1 );\n', scriptFilePath ) ).to.equal( undefined );
	} );

	it( 'does not transform manual test scripts excluded from the run', async () => {
		await Promise.all( [
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );\n' ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/theme/index-editor.css' )
		] );

		const transform = createConfiguredTransformHook( { paths: [ 'packages/*' ], include: [ 'bar' ] } );
		const scriptFilePath = join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js' );

		expect( transform.handler( 'console.log( 1 );\n', scriptFilePath ) ).to.equal( undefined );
	} );

	function createConfiguredTransformHook( options: ManualTestsPluginOptions ): TransformHook {
		const plugin = manualTestsPlugin( options );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base: './' } );

		return plugin.transform as unknown as TransformHook;
	}

	it( 'uses the Vite root instead of the current working directory for page entries', async () => {
		const currentWorkingDirectory = await createTemporaryDirectory( 'ckeditor5-manual-test-plugin-cwd-' );

		try {
			vi.spyOn( process, 'cwd' ).mockReturnValue( currentWorkingDirectory );

			await Promise.all( [
				createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ),
				createFile( currentWorkingDirectory, 'packages/ckeditor5-bar/manual/bar.manual.html' )
			] );

			server = await createManualTestServer( { paths: [ 'packages/*' ] } );
			const input = server.config.input as Array<string>;
			const resolvedId = await server.pluginContainer.resolveId( 'virtual:ckeditor5-manual-entries' );
			const source = getCode( await server.pluginContainer.load( resolvedId!.id ) );

			expect( input ).to.include( join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ) );
			expect( input ).not.to.include( join( currentWorkingDirectory, 'packages/ckeditor5-bar/manual/bar.manual.html' ) );
			expect( source ).to.contain( '/packages/ckeditor5-foo/manual/foo.manual.html' );
			expect( source ).not.to.contain( '/packages/ckeditor5-bar/manual/bar.manual.html' );
		} finally {
			await removeDirectory( currentWorkingDirectory );
		}
	} );

	it( 'uses current working directory for initial inputs', async () => {
		await createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' );

		const plugin = manualTestsPlugin( { paths: [ 'packages/*' ] } );
		const config = ( plugin.config as ConfigHook )( {}, { command: 'serve' } );

		expect( config.input ).to.include( join( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.manual.html' ) );
	} );

	it( 'does not resolve unknown virtual module requests', async () => {
		server = await createManualTestServer( { paths: [] } );

		expect( await server.pluginContainer.resolveId( 'virtual:other' ) ).to.be.null;
	} );

	it( 'does not load unknown virtual module requests', () => {
		const plugin = manualTestsPlugin( { paths: [] } );

		expect( ( plugin.load as LoadHook )( '\0virtual:other' ) ).to.be.null;
	} );

	it( 'registers the manual catalog middleware for dev server', () => {
		const plugin = manualTestsPlugin( { paths: [] } );
		const devServer = createMiddlewareServer();

		( plugin.configureServer as unknown as ServerHook )( devServer );

		expect( devServer.middlewares.use ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'registers the catalog HTML as the build index page', () => {
		const plugin = manualTestsPlugin( { paths: [] } );
		const config = ( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		const catalogInputFilePath = join( workspaceRoot, 'index.html' );

		expect( config.input ).to.include( catalogInputFilePath );

		( plugin.configResolved as ConfigResolvedHook )( {
			root: workspaceRoot
		} );

		expect( ( plugin.resolveId as ResolveIdHook )( 'index.html' ) ).to.equal( catalogInputFilePath );
		expect( ( plugin.load as LoadHook )( catalogInputFilePath ) )
			.to.contain( '<script type="module" src="./catalog.ts"></script>' );
	} );

	it( 'rewrites root and index requests to the manual test catalog', () => {
		const plugin = manualTestsPlugin( { paths: [] } );
		const server = createMiddlewareServer();

		( plugin.configureServer as unknown as ServerHook )( server );

		const middleware = server.middlewares.use.mock.calls[ 0 ]![ 0 ] as (
			request: { url?: string },
			response: unknown,
			next: () => void
		) => void;
		const rootRequest = { url: '/?q=1' };
		const indexRequest = { url: '/index.html?filter=all' };
		const otherRequest = { url: '/manual.html' };
		const missingUrlRequest = {};
		const invalidUrlRequest = { url: 'http://%' };
		const next = vi.fn();

		middleware( rootRequest, {}, next );
		middleware( indexRequest, {}, next );
		middleware( otherRequest, {}, next );
		middleware( missingUrlRequest, {}, next );
		middleware( invalidUrlRequest, {}, next );

		expect( rootRequest.url ).to.equal( '/index.html?q=1' );
		expect( indexRequest.url ).to.equal( '/index.html?filter=all' );
		expect( otherRequest.url ).to.equal( '/manual.html' );
		expect( missingUrlRequest ).to.have.property( 'url' ).that.equals( '/index.html' );
		expect( invalidUrlRequest.url ).to.equal( 'http://%' );
		expect( next ).toHaveBeenCalledTimes( 5 );
	} );

	it( 'rewrites the catalog script to a public file path', async () => {
		const catalogFilePath = resolve( import.meta.dirname, '../../theme/catalog.html' );
		const catalogScriptFilePath = resolve( import.meta.dirname, '../../theme/catalog.ts' ).replace( /\\/g, '/' );
		server = await createManualTestServer( { paths: [] } );

		const html = await server.transformIndexHtml(
			toPublicFilePath( catalogFilePath, workspaceRoot ),
			'<script type="module" src="./catalog.ts"></script>'
		);

		expect( html ).to.contain( '<script type="module" src="/@vite/client"></script>' );
		expect( html ).to.contain( `<script type="module" src="/@fs/${ stripLeadingSlash( catalogScriptFilePath ) }"></script>` );
	} );

	it( 'rewrites the catalog script when the context filename uses Windows separators', () => {
		const plugin = manualTestsPlugin( { paths: [] } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;
		const catalogFilePath = resolve( import.meta.dirname, '../../theme/catalog.html' );
		const catalogScriptFilePath = resolve( import.meta.dirname, '../../theme/catalog.ts' ).replace( /\\/g, '/' );

		expect( transformIndexHtml.handler(
			'<script type="module" src="./catalog.ts"></script>',
			{ filename: catalogFilePath.replace( /\//g, '\\' ) }
		) ).to.equal( `<script type="module" src="/@fs/${ catalogScriptFilePath }"></script>` );
	} );

	it( 'rewrites the catalog script for the synthetic build index page', () => {
		const plugin = manualTestsPlugin( { paths: [] } );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;
		const catalogScriptFilePath = resolve( import.meta.dirname, '../../theme/catalog.ts' ).replace( /\\/g, '/' );

		( plugin.configResolved as ConfigResolvedHook )( {
			root: workspaceRoot
		} );

		expect( transformIndexHtml.handler(
			'<script type="module" src="./catalog.ts"></script>',
			{ filename: join( workspaceRoot, 'index.html' ) }
		) ).to.equal( `<script type="module" src="/@fs/${ catalogScriptFilePath }"></script>` );
	} );

	it( 'passes through HTML files that are not manual pages', () => {
		const plugin = manualTestsPlugin( { paths: [] } );
		const transformIndexHtml = plugin.transformIndexHtml as TransformIndexHtmlHook;

		expect( transformIndexHtml.handler( '<p>Sample</p>', {
			filename: join( workspaceRoot, 'packages/ckeditor5-foo/manual/missing.manual.html' )
		} ) ).to.be.undefined;
	} );

	it( 'regenerates the complete bundled HTML after a manual page changes', async () => {
		const relativePath = 'packages/ckeditor5-foo/manual/foo.manual.html';
		const oldHtml = '<!DOCTYPE html><head><title>OLD</title>' +
			'<script type="module" src="./foo.js"></script></head><body><h2>OLD</h2></body>';
		const newHtml = oldHtml.replaceAll( 'OLD', 'NEW' );

		await Promise.all( [
			createFile( workspaceRoot, relativePath, oldHtml ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );' )
		] );

		server = await createServer( {
			root: workspaceRoot,
			appType: 'mpa',
			configFile: false,
			logLevel: 'silent',
			experimental: {
				bundledDev: true
			},
			server: {
				port: 0
			},
			plugins: [
				manualTestsPlugin( { paths: [ 'packages/*' ] } )
			]
		} );

		await server.listen();

		const pageUrl = new URL( relativePath, server.resolvedUrls!.local[ 0 ]! );

		await vi.waitFor( async () => {
			expect( await fetchHtml( pageUrl ) ).to.contain( '<title>OLD</title>' );
		}, { timeout: 5000 } );

		const filePath = await createFile( workspaceRoot, relativePath, newHtml );

		server.watcher.emit( 'change', filePath );

		await vi.waitFor( async () => {
			const freshHtml = await fetchHtml( pageUrl );

			expect( freshHtml ).to.contain( '<title>NEW</title>' );
			expect( freshHtml ).to.contain( '<h2>NEW</h2>' );
		}, { timeout: 5000 } );
	} );

	it( 'regenerates bundled HTML after only the manual page body changes', async () => {
		const relativePath = 'packages/ckeditor5-foo/manual/foo.manual.html';
		const oldHtml = '<!DOCTYPE html><head><title>OLD</title>' +
			'<script type="module" src="./foo.js"></script></head><body><h2>OLD</h2></body>';
		const newHtml = oldHtml.replace( '<h2>OLD</h2>', '<h2>NEW</h2>' );

		await Promise.all( [
			createFile( workspaceRoot, relativePath, oldHtml ),
			createFile( workspaceRoot, 'packages/ckeditor5-foo/manual/foo.js', 'console.log( 1 );' )
		] );

		server = await createServer( {
			root: workspaceRoot,
			appType: 'mpa',
			configFile: false,
			logLevel: 'silent',
			experimental: {
				bundledDev: true
			},
			server: {
				port: 0
			},
			plugins: [
				manualTestsPlugin( { paths: [ 'packages/*' ] } )
			]
		} );

		await server.listen();

		const pageUrl = new URL( relativePath, server.resolvedUrls!.local[ 0 ]! );

		await vi.waitFor( async () => {
			expect( await fetchHtml( pageUrl ) ).to.contain( '<h2>OLD</h2>' );
		}, { timeout: 5000 } );

		const filePath = await createFile( workspaceRoot, relativePath, newHtml );

		server.watcher.emit( 'change', filePath );

		await vi.waitFor( async () => {
			const freshHtml = await fetchHtml( pageUrl );

			expect( freshHtml ).to.contain( '<title>OLD</title>' );
			expect( freshHtml ).to.contain( '<h2>NEW</h2>' );
		}, { timeout: 5000 } );
	} );

	function loadEntries( options: ManualTestsPluginOptions, base: string ): string {
		const plugin = manualTestsPlugin( options );
		( plugin.config as ConfigHook )( {}, { command: 'serve' } );

		( plugin.configResolved as ConfigResolvedHook )( { root: workspaceRoot, base } );

		return ( plugin.load as LoadHook )( '\0virtual:ckeditor5-manual-entries' )!;
	}

	async function createManualTestServer( options: ManualTestsPluginOptions ): Promise<ViteDevServer> {
		return createTestServer( {
			root: workspaceRoot,
			appType: 'mpa',
			plugins: [
				manualTestsPlugin( options )
			]
		} );
	}
} );

function createMiddlewareServer(): TestServer {
	return {
		middlewares: {
			use: vi.fn()
		},
		environments: {
			client: {}
		}
	};
}

async function fetchHtml( url: URL ): Promise<string> {
	return ( await fetch( url ) ).text();
}
