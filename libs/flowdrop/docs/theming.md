# FlowDrop Theming Guide

FlowDrop uses a semantic-first design token system that makes it easy to customize the look and feel of your workflow editor.

## Quick Start

Override the semantic tokens to customize FlowDrop:

```css
:root {
  /* Change the primary color */
  --fd-primary: #8b5cf6;
  --fd-primary-hover: #7c3aed;

  /* Adjust border radius */
  --fd-radius-md: 0.5rem;
}
```

## Token Architecture

FlowDrop's token system has three tiers:

```
┌─────────────────────────────────────────────────┐
│  Tier 1: Internal Palette (--_*)                │
│  Raw color values - not documented for users    │
├─────────────────────────────────────────────────┤
│  Tier 2: Semantic Tokens (--fd-*)               │
│  The public API - what you customize            │
├─────────────────────────────────────────────────┤
│  Tier 3: Component Tokens                       │
│  Use semantic tokens in components              │
└─────────────────────────────────────────────────┘
```

**Key principle**: Override `--fd-*` tokens. Components automatically use these tokens, so your theme cascades everywhere.

## Semantic Tokens Reference

### Surfaces (Backgrounds)

| Token                   | Description                           | Default   |
| ----------------------- | ------------------------------------- | --------- |
| `--fd-background`       | Main background color                 | `#ffffff` |
| `--fd-foreground`       | Main text color                       | Zinc 900  |
| `--fd-muted`            | Muted background (cards, inputs)      | Zinc 100  |
| `--fd-muted-foreground` | Muted text                            | Zinc 500  |
| `--fd-subtle`           | Subtle background (borders, dividers) | Zinc 200  |
| `--fd-card`             | Card background                       | `#ffffff` |
| `--fd-card-foreground`  | Card text color                       | Zinc 900  |

### Borders

| Token                | Description          | Default  |
| -------------------- | -------------------- | -------- |
| `--fd-border`        | Default border color | Zinc 200 |
| `--fd-border-muted`  | Muted border         | Zinc 100 |
| `--fd-border-strong` | Strong border        | Zinc 300 |
| `--fd-ring`          | Focus ring color     | Blue 500 |

### Primary (Interactive/Brand)

| Token                     | Description              | Default   |
| ------------------------- | ------------------------ | --------- |
| `--fd-primary`            | Primary action color     | Blue 500  |
| `--fd-primary-hover`      | Primary hover state      | Blue 700  |
| `--fd-primary-foreground` | Text on primary          | `#ffffff` |
| `--fd-primary-muted`      | Light primary background | Blue 50   |

### Secondary

| Token                       | Description          | Default  |
| --------------------------- | -------------------- | -------- |
| `--fd-secondary`            | Secondary background | Zinc 100 |
| `--fd-secondary-hover`      | Secondary hover      | Zinc 200 |
| `--fd-secondary-foreground` | Secondary text       | Zinc 900 |

### Accent

| Token                    | Description             | Default    |
| ------------------------ | ----------------------- | ---------- |
| `--fd-accent`            | Accent color            | Violet 500 |
| `--fd-accent-hover`      | Accent hover            | Violet 700 |
| `--fd-accent-foreground` | Text on accent          | `#ffffff`  |
| `--fd-accent-muted`      | Light accent background | Violet 50  |

### Status Colors

| Token                     | Description        | Default   |
| ------------------------- | ------------------ | --------- |
| `--fd-success`            | Success state      | Green 500 |
| `--fd-success-hover`      | Success hover      | Green 700 |
| `--fd-success-foreground` | Text on success    | `#ffffff` |
| `--fd-success-muted`      | Success background | Green 50  |
| `--fd-warning`            | Warning state      | Amber 500 |
| `--fd-warning-hover`      | Warning hover      | Amber 700 |
| `--fd-warning-foreground` | Text on warning    | Zinc 900  |
| `--fd-warning-muted`      | Warning background | Amber 50  |
| `--fd-error`              | Error state        | Red 500   |
| `--fd-error-hover`        | Error hover        | Red 700   |
| `--fd-error-foreground`   | Text on error      | `#ffffff` |
| `--fd-error-muted`        | Error background   | Red 50    |
| `--fd-info`               | Info state         | Blue 500  |
| `--fd-info-hover`         | Info hover         | Blue 700  |
| `--fd-info-foreground`    | Text on info       | `#ffffff` |
| `--fd-info-muted`         | Info background    | Blue 50   |

### Spacing

> **Values may move in minor releases; names stay stable until 3.0.** The scales below were collapsed in 2.12.0
> (4px spacing grid, six type sizes, `--fd-radius-md` 4px). If you override a token, your value still wins.

| Token            | Value     | Pixels |
| ---------------- | --------- | ------ |
| `--fd-space-0`   | `0`       | 0px    |
| `--fd-space-3xs` | `0.25rem` | 4px    |
| `--fd-space-2xs` | `0.25rem` | 4px    |
| `--fd-space-xs`  | `0.5rem`  | 8px    |
| `--fd-space-sm`  | `0.5rem`  | 8px    |
| `--fd-space-md`  | `0.75rem` | 12px   |
| `--fd-space-lg`  | `0.75rem` | 12px   |
| `--fd-space-xl`  | `1rem`    | 16px   |
| `--fd-space-2xl` | `1.25rem` | 20px   |
| `--fd-space-3xl` | `1.5rem`  | 24px   |
| `--fd-space-4xl` | `2rem`    | 32px   |
| `--fd-space-5xl` | `2.5rem`  | 40px   |
| `--fd-space-6xl` | `3rem`    | 48px   |
| `--fd-space-7xl` | `4rem`    | 64px   |

### Border Radius

| Token              | Value     | Pixels     |
| ------------------ | --------- | ---------- |
| `--fd-radius-sm`   | `0.25rem` | 4px        |
| `--fd-radius-md`   | `0.25rem` | 4px        |
| `--fd-radius-lg`   | `0.5rem`  | 8px        |
| `--fd-radius-xl`   | `0.75rem` | 12px       |
| `--fd-radius-2xl`  | `1rem`    | 16px       |
| `--fd-radius-full` | `9999px`  | Pill shape |

### Shadows

| Token            | Description                      |
| ---------------- | -------------------------------- |
| `--fd-shadow-sm` | Small shadow (inputs, buttons)   |
| `--fd-shadow-md` | Medium shadow (cards, dropdowns) |
| `--fd-shadow-lg` | Large shadow (modals, popovers)  |
| `--fd-shadow-xl` | Extra large shadow               |

### Typography

Six visible sizes: 11 meta, 12 small, 13 body, 15 title, 20 heading, 24 display. Aliased names (`sm`=`xsm`, `base`=`md`, `lg`=`xl`) are kept for compatibility.

| Token            | Value       | Pixels |
| ---------------- | ----------- | ------ |
| `--fd-text-2xs`  | `0.6875rem` | 11px   |
| `--fd-text-xs`   | `0.75rem`   | 12px   |
| `--fd-text-xsm`  | `0.8125rem` | 13px   |
| `--fd-text-sm`   | `0.8125rem` | 13px   |
| `--fd-text-md`   | `0.9375rem` | 15px   |
| `--fd-text-base` | `0.9375rem` | 15px   |
| `--fd-text-lg`   | `1.25rem`   | 20px   |
| `--fd-text-xl`   | `1.25rem`   | 20px   |
| `--fd-text-2xl`  | `1.5rem`    | 24px   |

### Transitions

| Token                    | Value        |
| ------------------------ | ------------ |
| `--fd-transition-fast`   | `150ms ease` |
| `--fd-transition-normal` | `200ms ease` |
| `--fd-transition-slow`   | `300ms ease` |

### Layout

| Token                 | Description         | Default |
| --------------------- | ------------------- | ------- |
| `--fd-sidebar-width`  | Sidebar panel width | `320px` |
| `--fd-navbar-height`  | Navbar height       | `48px`  |
| `--fd-toolbar-height` | Toolbar height      | `40px`  |

### Node Layout (10px Grid)

Node dimensions and port handle positions use a **10px grid** so nodes align with the editor snap grid (default 20px) and edges connect at predictable positions. Override these tokens to customize node size while keeping alignment:

| Token                           | Description                                | Default |
| ------------------------------- | ------------------------------------------ | ------- |
| `--fd-node-grid-step`           | Alignment unit (px)                        | `10`    |
| `--fd-node-default-width`       | Default node width                         | `290px` |
| `--fd-node-header-height`       | Header block height (list nodes)           | `60px`  |
| `--fd-node-header-title-height` | Header title line height (multiples of 10) | `40px`  |
| `--fd-node-header-desc-line`    | Description line height (multiples of 10)  | `20px`  |
| `--fd-node-header-gap`          | Gap between title and description          | `10px`  |
| `--fd-node-port-row-height`     | Per-port row height (list nodes)           | `20px`  |
| `--fd-node-terminal-size`       | Terminal node width/height                 | `80px`  |
| `--fd-node-square-size`         | Square node width/height                   | `80px`  |
| `--fd-node-simple-height`       | Simple node height                         | `80px`  |
| `--fd-node-tool-min-height`     | Tool node minimum height                   | `80px`  |

**Node icon** (squircle background behind the node type icon):

| Token                             | Description                                           | Default                     |
| --------------------------------- | ----------------------------------------------------- | --------------------------- |
| `--fd-node-icon-bg-opacity`       | Opacity of the icon background (color-mix percentage) | `15%` (light); `50%` (dark) |
| `--fd-node-icon-bg-opacity-hover` | Opacity on hover                                      | `22%` (light); `50%` (dark) |

**Handle (port) size** (all in pixels): The outer size is the connection/hit area; the visual circle is centered inside it.

| Token                     | Description                           | Default |
| ------------------------- | ------------------------------------- | ------- |
| `--fd-handle-size`        | Port connection area (width × height) | `20px`  |
| `--fd-handle-visual-size` | Visible circle diameter               | `12px`  |

Handle positions are **center-based**: `top`/`left` values (in px) define the handle center (edge connection point), with `transform: translate(-50%, -50%)` so edges connect on the grid.

### Node Colors (Workflow Editor)

| Token               | Color            | Lanes that wear it           |
| ------------------- | ---------------- | ---------------------------- |
| `--fd-node-emerald` | `#10b981`        | `string`, `string[]`         |
| `--fd-node-blue`    | `#2563eb`        | `number`, `number[]`         |
| `--fd-node-purple`  | `#9333ea`        | `boolean`, `boolean[]`       |
| `--fd-node-orange`  | `#f97316`        | `json`, `json[]`, `messages` |
| `--fd-node-violet`  | `#7c3aed`        | `array` (the untyped one)    |
| `--fd-node-teal`    | `#14b8a6`        | `file`, `file[]`             |
| `--fd-node-pink`    | `#ec4899`        | `image`, `image[]`           |
| `--fd-node-fuchsia` | `#d946ef`        | `video`                      |
| `--fd-node-indigo`  | `#6366f1`        | `audio`                      |
| `--fd-node-cyan`    | `#06b6d4`        | `url`, `email`               |
| `--fd-node-lime`    | `#84cc16`        | `date`, `datetime`, `time`   |
| `--fd-node-slate`   | `#64748b`        | `mixed` (the sink), `any`    |
| `--fd-node-amber`   | `#f59e0b`        | `tool` — **reserved**        |
| `--fd-node-red`     | `#ef4444`        | `error` — **reserved**       |
| `--fd-node-ink`     | `var(--_gray-9)` | `trigger`                    |

Three of these carry rules worth knowing before you re-theme:

- **`red` is reserved for `error`, and `amber` for `tool`.** Point a data lane at
  either and you undo the one distinction the palette exists to carry — a failed
  run reading differently from a payload, a capability from a value.
- **`amber` and `ink` must track their wires.** A `tool` handle matches
  `--fd-edge-tool` and a `trigger` handle matches `--fd-edge-trigger`; change one
  side and an edge changes colour halfway along its length.
- **`ink` is not a hue and not a fixed black.** It resolves to `--_gray-9` in
  light and `--_gray-3` in dark, exactly like `--fd-edge-trigger`. A literal
  `#18181c` here disappears against the dark canvas.

A **typed** array inherits its element's hue — `string[]` is emerald, `file[]` is
teal — which is why only the untyped `array` needs a token of its own. Apply the
same rule to a complex lane you add: wear the hue of the shape you are made of
(`messages` is orange because a message list is an array of objects), and fall
back to the sink's slate when that shape is genuinely unclear.

In **dark mode** (`data-theme="dark"`), every `--fd-node-*` colour above is overridden to a lighter variant so handles and port badges stay readable on dark node surfaces. You can override any of them again in your theme — but if you redeclare them in a stylesheet that loads **after** this one, redeclare the dark block too. A bare `:root` override loading later wins in both themes at equal specificity and silently flattens dark mode back to the light values.

## Theming Examples

### Purple Theme

```css
:root {
  --fd-primary: #8b5cf6;
  --fd-primary-hover: #7c3aed;
  --fd-primary-muted: #f5f3ff;
  --fd-accent: #8b5cf6;
  --fd-ring: #8b5cf6;
}
```

### Rounded Theme

```css
:root {
  --fd-radius-sm: 0.5rem;
  --fd-radius-md: 0.75rem;
  --fd-radius-lg: 1rem;
  --fd-radius-xl: 1.5rem;
}
```

### Compact Spacing

```css
:root {
  --fd-space-3xs: 0.125rem;
  --fd-space-xs: 0.25rem;
  --fd-space-md: 0.5rem;
  --fd-space-xl: 0.75rem;
}
```

### Custom Gray Scale

```css
:root {
  /* Override internal palette for a warmer gray */
  --_gray-1: #fafaf9;
  --_gray-2: #f5f5f4;
  --_gray-3: #e7e5e4;
  --_gray-4: #d6d3d1;
  --_gray-5: #a8a29e;
  --_gray-6: #78716c;
  --_gray-7: #57534e;
  --_gray-8: #292524;
  --_gray-9: #1c1917;
}
```

## Dark Mode

The token system supports dark mode. Semantic color tokens (surfaces, primary, accent, status, node port type colors, edges, etc.) have dark-mode equivalents for accessibility. Choose the scheme with the `theme` setting (`light`, `dark`, `auto` or `host`). The resolved scheme is
`data-theme` on each editor's own scope element (and on its portalled overlays); that attribute is the
source of truth and what switches the dark palette.

```html
<div class="flowdrop-root" data-theme="dark">...</div>
```

`[data-theme='dark']` also matches an ancestor, so a `data-theme="dark"` set by the host on `<html>` darkens
the palette for everything below it.

> **Deprecated: the `<html data-theme>` mirror.** Through 2.11.0 the library wrote the resolved scheme to
> `<html data-theme>`, and host pages keyed their own styles on `html[data-theme]`. The editor still mirrors
> its resolved scheme there (last resolved wins with several editors; the attribute is restored or removed
> when the last editor unmounts), but this is a compatibility behaviour and is removed in 3.0. Read the scheme
> from the editor's scope element, or from `resolvedTheme()` (core export), instead.

## Layout Switches and Skin Fonts

A skin changes the **look** (colours, radii, shadows, optionally a font). Which variant of a piece of chrome is shown is **structure**, and lives in the theme's `config.display`:

```ts
<App
  theme={{
    name: 'minimal',
    config: { display: { nodeIcon: 'dot', sidebarList: 'flat', sidebarSearch: false } }
  }}
/>
```

| `config.display` field | Values (default first)    | Replaces the deprecated token(s)                            |
| ---------------------- | ------------------------- | ----------------------------------------------------------- |
| `nodeIcon`             | `'squircle'` \| `'dot'`   | `--fd-node-icon-display`, `--fd-node-circle-display`        |
| `sidebarList`          | `'cards'` \| `'flat'`     | `--fd-sidebar-card-display`, `--fd-sidebar-flat-display`    |
| `sidebarSearch`        | `true` \| `false`         | `--fd-sidebar-search-display`                               |
| `sidebarHeader`        | `true` \| `false`         | `--fd-sidebar-header-display`                               |
| `navbarActions`        | `'dropdown'` \| `'split'` | `--fd-navbar-split-display`, `--fd-navbar-dropdown-display` |

Resolution order for each switch: the theme config, then the deprecated token (set in a skin's `tokens`, or in your own CSS), then the built-in default. A field the config leaves unset is left alone, so CSS written for 2.x keeps working.

**Deprecated, removed in 3.0:** the six `*-display` tokens above (and `navbar-*-display`) as a way to switch structure. Move them to `config.display`. The built-in `minimal` theme already has.

### Skin font

A skin can name a font family:

```ts
const skin: FlowDropSkin = { font: "'Inter Variable', system-ui, sans-serif", tokens: {} };
```

The editor then uses it: `--fd-font-sans` is set and `font-family` applied on the editor's scope element, so the whole editor subtree and its portalled overlays pick it up. A skin without `font` changes nothing: the editor inherits the host page's font. On a page that sets no font at all, it has `--fd-font-sans` (Inter if the page loads it, else the system's sans-serif) and not the browser's serif. The page's font is read when the editor mounts, when a stylesheet loads and when a dialog opens. A page that wants the browser's default font itself, or that changes its font by script, sets `font` in the skin. The skin only names the family; load the `@font-face` yourself (the host page or, in Drupal, the library). List a fallback (`system-ui`) in the value so the editor stays readable if the face is missing. Setting only `tokens['font-sans']` still just styles UI mounted outside the editor. To give the editor a font without a skin, set `font-family` on the element around it.

## Best Practices

1. **Use semantic tokens** - Override `--fd-primary` instead of `--fd-node-blue`
2. **Keep it minimal** - A few token overrides can transform the entire look
3. **Test in context** - Colors look different on light vs dark backgrounds
4. **Consider accessibility** - Ensure sufficient contrast ratios
5. **Use the cascade** - Semantic tokens update all components automatically
