import type { Component } from 'svelte';

/**
 * Navbar action button configuration.
 *
 * Rendered by `<Navbar>` and the mount functions that wrap it. An action with an
 * `onclick` is a `<button>`: after the handler it follows `href` unless the
 * handler called `preventDefault()` (for the button, `''` and `'#'` go nowhere). An
 * action without an `onclick` is a plain link: the browser follows `href`.
 */
export interface NavbarAction {
  label: string;
  href: string;
  icon?: string;
  variant?: 'primary' | 'secondary' | 'outline';
  onclick?: (event: Event) => void;
  /**
   * What the action means to the editor. `'save'` makes it the Save: Ctrl/Cmd+S
   * runs it, it carries the unsaved-changes mark, and it is the main button when
   * the others are folded into a menu. Its place in the array stays yours. When no
   * action says so, the first one that is not a `navigation` action is the Save.
   * With `mode` `'readonly'` or `'locked'`, an action with this role does not
   * run its `onclick`: the person is told that saving is not permitted. Without
   * the role the editor cannot tell that an action saves, so it runs it.
   */
  role?: 'save';
  /**
   * The action is shown but cannot be used right now (Save on a locked
   * workflow): it is dimmed, announced as disabled, and ignores clicks and
   * the Save shortcut.
   */
  disabled?: boolean;
  /**
   * If true, `href` opens in a new tab with `noopener noreferrer` (a link
   * gets `target="_blank"`; a button action uses `window.open`).
   */
  external?: boolean;
  /**
   * Optional group label. Items sharing the same `group` cluster together
   * under a header inside the flyout dropdown. Ungrouped items render first.
   * Group order follows first occurrence in the array. Ignored when the
   * navbar is in split mode (the inline row of buttons).
   */
  group?: string;
  /**
   * The action goes somewhere else in the app (a dashboard, the workflow list)
   * instead of doing something to this workflow. Navigation actions are listed in
   * the menu of the wordmark, not in the Save menu. Ignored in split mode, and
   * when `branding.href` already makes the wordmark a link.
   */
  navigation?: boolean;
}

/**
 * White-label branding for the navbar's start slot.
 *
 * When set, it replaces the built-in FlowDrop wordmark. Only the logo and its
 * name are brandable; the rest of the chrome is not.
 */
export interface NavbarBranding {
  /**
   * Product name shown in the chrome in place of "FlowDrop": the page `<title>`
   * (`{name} - {tagline}`), the default wordmark's accessible name and title, and
   * the default for `logoAlt`. Precedence: `logoAlt` > `name` > the
   * `navigation.appName` message.
   */
  name?: string;
  /**
   * The logo. A string is an image URL, rendered as an `<img>` scaled to fit the
   * 48 px navbar (max height 24 px, width auto, clamped to the start column).
   * A Svelte component is rendered in place and must size itself to the same box.
   */
  logo?: string | Component;
  /**
   * Accessible name for the logo (the `<img>` alt text, or the label of a
   * component logo). Defaults to `name`, then the `navigation.appName` message.
   */
  logoAlt?: string;
  /** Wraps the logo in a link to this URL. The built-in wordmark is not linked. */
  href?: string;
}
