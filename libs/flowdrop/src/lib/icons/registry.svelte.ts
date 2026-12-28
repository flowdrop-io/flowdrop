/**
 * Where an icon's drawing comes from, and the two host options.
 *
 * The library's own drawings stay in this module. They are not put into Iconify's store,
 * which a host on the same page may share: so neither side can overwrite the other,
 * whichever loads first.
 */

import { addCollection, getIcon } from '@iconify/svelte';
import type { IconCollection, IconData } from './types.js';

const library = new Map<string, IconData>();

let fetching = $state(true);
let revision = $state(0);
let registrations = 0;

/** The library's own icons: ControlIcon.svelte brings a few, Icon.svelte all of them. */
export function addLibraryIcons(collections: IconCollection[]): void {
  for (const { prefix, icons, width, height } of collections) {
    for (const [name, icon] of Object.entries(icons)) {
      library.set(`${prefix}:${name}`, { width, height, ...icon });
    }
  }
  // The full set may arrive later than a control that is on the page already.
  revision = ++registrations;
}

/**
 * Add icons, so that node types and other settings can name them without a request to the
 * Iconify API. Takes one collection in Iconify's JSON format, or several.
 *
 * An icon with the name of one the library has replaces it for node types, categories and
 * message tags. FlowDrop's own controls keep their drawing: a check mark stays a check mark.
 * Give an icon a prefix of your own to use it anywhere.
 *
 * A collection with a mistake in it is left out as a whole, and the browser's console says so.
 *
 * Applies to the whole page, not to one editor, and may be called before or after mounting.
 */
export function registerIcons(collections: IconCollection | IconCollection[]): void {
  for (const collection of Array.isArray(collections) ? collections : [collections]) {
    // What it answers does not tell: it says yes to a set it then leaves out for one bad icon.
    const added = collection ? addCollection(collection) : false;
    const start = collection?.provider ? `@${collection.provider}:` : '';
    const refused = Object.keys(collection?.icons ?? {}).filter(
      (name) => !getIcon(`${start}${collection.prefix}:${name}`)
    );
    if (!added || refused.length > 0) {
      // eslint-disable-next-line no-console -- a mistake of the host, which the logger would keep quiet
      console.warn(
        `[FlowDrop] registerIcons: ${refused.length} icons of the collection "${collection?.prefix ?? ''}" were not added. ` +
          'It needs a prefix, and every icon a body: one without leaves out the whole collection.'
      );
    }
  }
  // Not `revision += 1`: a host may call this from an effect, which must not read it.
  revision = ++registrations;
}

/**
 * Say whether icons that are neither the library's nor registered are fetched from the
 * Iconify API. On by default. Switched off, a placeholder stands in for such an icon and
 * nothing is requested.
 *
 * Applies to the whole page, not to one editor. It covers the icons FlowDrop shows, not a
 * host's own use of Iconify.
 */
export function setIconFetching(enabled: boolean): void {
  fetching = enabled;
}

export function iconFetching(): boolean {
  return fetching;
}

/**
 * The drawing for a name, or undefined when it is not on the page yet.
 *
 * @param replaceable - the name is the host's to give, so a registered icon goes before the
 *   library's. Otherwise the library's own goes first.
 */
export function findIcon(name: string, replaceable = false): IconData | undefined {
  // Read so that registering draws the icons on the page again.
  void revision;
  const registered = () => getIcon(name) ?? undefined;
  return replaceable ? (registered() ?? library.get(name)) : (library.get(name) ?? registered());
}
