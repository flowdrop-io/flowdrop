/**
 * A collection of icons in Iconify's JSON format, as `@iconify-json/*` packages ship it.
 * Declared here so that hosts need no Iconify type package.
 */
export interface IconCollection {
  prefix: string;
  /** The Iconify provider the icons belong to; their names then start with `@provider:`. */
  provider?: string;
  icons: Record<string, IconData>;
  /** Other names for icons of this collection. */
  aliases?: Record<string, IconAlias>;
  /** Size of the icons that give none. */
  left?: number;
  top?: number;
  width?: number;
  height?: number;
}

/** One icon: the inside of an `<svg>` and, when it differs from the collection, its size. */
export interface IconData extends IconTransform {
  body: string;
}

export interface IconAlias extends IconTransform {
  parent: string;
}

export interface IconTransform {
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
}
