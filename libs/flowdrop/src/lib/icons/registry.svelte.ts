/**
 * The library's icons: registers the bundled data and holds the two host options.
 *
 * The package declares no side effects for its scripts, so a bundler drops a module of
 * which nothing is used. Every user of an icon therefore has to use a binding of this
 * module (Icon.svelte does), which keeps the registration below with it.
 */

import { addCollection, iconLoaded } from '@iconify/svelte';
import { bundledIcons } from './bundledIcons.js';
import type { IconCollection } from './types.js';

for (const collection of bundledIcons) addCollection(collection);

let fetching = $state(true);
let revision = $state(0);
let registrations = 0;

/**
 * Add icons, so that node types and other settings can name them without a request to the
 * Iconify API. Takes one collection in Iconify's JSON format, or several.
 *
 * Applies to the whole page, not to one editor, and may be called before or after mounting.
 */
export function registerIcons(collections: IconCollection | IconCollection[]): void {
  for (const collection of Array.isArray(collections) ? collections : [collections]) {
    addCollection(collection);
  }
  // Not `revision += 1`: a host may call this from an effect, which must not read it.
  revision = ++registrations;
}

/**
 * Say whether icons that are neither bundled nor registered are fetched from the Iconify API.
 * On by default. Switched off, such an icon stays empty and nothing is requested.
 *
 * Applies to the whole page, not to one editor. It covers the icons FlowDrop shows, not a
 * host's own use of Iconify.
 */
export function setIconFetching(enabled: boolean): void {
  fetching = enabled;
}

/**
 * Whether an icon may be handed to Iconify, which fetches what it does not have. Deciding it
 * here, and not inside Iconify, leaves no name marked as missing: it loads once allowed.
 */
export function canShowIcon(icon: string): boolean {
  return fetching || iconLoaded(icon);
}

/** Changes when icons are registered, so that shown icons look again. */
export function iconRevision(): number {
  return revision;
}
