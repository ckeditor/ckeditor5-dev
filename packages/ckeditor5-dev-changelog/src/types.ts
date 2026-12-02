/**
 * @license Copyright (c) 2003-2026, CKSource Holding sp. z o.o. All rights reserved.
 * For licensing, see LICENSE.md.
 */

import type { SECTIONS } from './utils/constants.js';

export type ConfigBase = RepositoryConfig & {

	/**
	 * The next version number to use. If not provided, will be calculated based on changes.
	 * Must be a valid version in terms of the semantic versioning specification.
	 */
	nextVersion?: string;

	/**
	 * Selects the release type without a prompt. An explicit next version determines the release type by default.
	 */
	releaseType?: ChangelogReleaseType;

	/**
	 * Uses the suggested version without a prompt. Defaults to a stable release.
	 */
	acceptSuggestedVersion?: boolean;

	/**
	 * Creates the changelog branch in each participating Git root before writing files. Disabled by default.
	 */
	createBranch?: boolean;

	/**
	 * Requires clean working trees for writes, rejects empty writes and checks entries when a version is provided.
	 */
	strict?: boolean;

	/**
	 * Array of external repository configurations to include in the changelog.
	 */
	externalRepositories?: Array<RepositoryConfig>;

	/**
	 * The date to use for the changelog entry. Defaults to current date in YYYY-MM-DD format.
	 */
	date?: string;
};

export type MonoRepoConfigBase = {

	/**
	 * Function to transform package scopes in the changelog entries.
	 */
	transformScope?: TransformScope;

	/**
	 * Whether to include the root package name in the bumped packages versions section in the changelog.
	 */
	shouldIgnoreRootPackage?: unknown;

	/**
	 * The package that will be used when determining if the next version is available on npm.
	 */
	npmPackageToCheck?: unknown;
} & NpmPackageRequiredWhenSkipRootPackage;

export type RepositoryConfig = {

	/**
	 * The current working directory of the repository.
	 */
	cwd: string;

	/**
	 * The directory containing the packages. Defaults to 'packages'.
	 */
	packagesDirectory: null | string;

	/**
	 * Function that decides whether to filter out a link in the changelog entry.
	 * If `shouldSkipLinks` flag is set, the `shouldSkipLinks` flag takes precedence over the `linkFilter` function.
	 * No links are skipped by default.
	 */
	linkFilter?: LinkFilter;

	/**
	 * Whether to skip links in the changelog entries. Defaults to false.
	 */
	shouldSkipLinks?: boolean;
};

export type ChangelogPreview = {
	version: string;
	branch: string;
	changelog: string;
};

type ChangelogResult<T, P> = P extends true ?
	ChangelogPreview | null :
	T extends true ? string : void; // eslint-disable-line @typescript-eslint/no-invalid-void-type

export type GenerateChangelogEntryPoint<K extends object> = <
	T extends boolean | undefined = undefined,
	P extends boolean | undefined = undefined
>(
	config: K & {

		/**
		 * Controls whether changeset files will be deleted after generating changelog.
		 */
		disableFilesystemOperations?: T;

		/**
		 * Returns a structured preview or null when there are no entries. Implies a non-interactive dry run.
		 */
		preview?: P;
	}
) => Promise<ChangelogResult<T, P>>;

export type SectionName = keyof typeof SECTIONS;

export type Entry = {
	message: string;
	data: {
		type: string;
		scope: Array<string>;
		mainContent: string | undefined;
		restContent: Array<string>;
		communityCredits: Array<string>;
		validations: Array<string>;
		see: Array<LinkObject>;
		closes: Array<LinkObject>;
	};
	changesetPath: string;
};

export type ParsedFile<T = FileMetadata> = {
	content: string;
	data: T;
	changesetPath: string;
	createdAt: Date;
	gitHubUrl: string;
	linkFilter: LinkFilter;
};

export type Section = {
	entries: Array<Entry>;
	title: string;
	titleInLogs?: string;
	excludeInChangelog?: boolean;
};

export type SectionsWithEntries = Record<SectionName, Section>;

export type ReleaseInfo = {
	title: string;
	version: string;
	packages: Array<string>;
};

export type TransformScope = ( name: string ) => {
	displayName: string;
	npmUrl: string;
};

export type ChangesetPathsWithGithubUrl = {
	filePaths: Array<string>;
	gitHubUrl: string;
	linkFilter: LinkFilter;
	cwd: string;
	isRoot: boolean;
};

type NpmPackageRequiredWhenSkipRootPackage = {
	shouldIgnoreRootPackage?: true;
	npmPackageToCheck: string;
} | {
	shouldIgnoreRootPackage?: false;
	npmPackageToCheck?: never;
};

export type LinkObject = { displayName: string; link: string };

export type LinkFilter = ( resourceUrl: string ) => boolean;

export type FileMetadata = {
	type: string;
	scope: Array<string>;
	closes: Array<string>;
	see: Array<string>;
	communityCredits: Array<string>;
	validations: Array<string>;
};

export type ChangelogReleaseType =
	'latest' | // e.g. 1.0.0 -> 2.0.0 or 2.0.0-beta.1 -> 2.0.0.
	'prerelease' | // e.g. 1.0.0 -> 2.0.0-alpha.0 or 2.0.0-alpha.0 -> 2.0.0-alpha.1.
	'prerelease-promote'; // e.g. 2.0.0-alpha.1 -> 2.0.0-beta.0.

export type ReleaseChannel = 'alpha' | 'beta' | 'rc' | 'latest';
