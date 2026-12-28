<p align="center">
  <img src="https://raw.githubusercontent.com/flowdrop-io/flowdrop/main/libs/flowdrop/static/logo.svg" alt="FlowDrop" width="120" />
</p>

<h1 align="center">FlowDrop™</h1>

<p align="center">
  <img src="https://img.shields.io/github/actions/workflow/status/flowdrop-io/flowdrop/docker-publish.yml?style=flat-square&label=Build" alt="GitHub build status" />
  <a href="https://www.npmjs.com/package/@flowdrop/flowdrop"><img src="https://img.shields.io/npm/v/@flowdrop/flowdrop?style=flat-square" alt="npm" /></a>
  <img src="https://img.shields.io/npm/unpacked-size/%40flowdrop%2Fflowdrop?style=flat-square" alt="NPM Unpacked Size" />
  <img src="https://img.shields.io/npm/types/@flowdrop/flowdrop?style=flat-square" alt="npm type definitions" />
  <a href="http://npmjs.com/package/@flowdrop/flowdrop"><img alt="NPM Downloads" src="https://img.shields.io/npm/d18m/%40flowdrop%2Fflowdrop"></a>

</p>

<p align="center">
  <strong>Build beautiful workflow editors in minutes, not months.</strong>
</p>

<p align="center">
  An awesome workflow editor built with Svelte 5 and @xyflow/svelte.<br/>
  You own the backend. You own the data. You own the orchestration.
</p>

<p align="center">
  <a href="https://flowdrop.mintlify.app/docs/quickstart">Quickstart</a> •
  <a href="#features">Features</a> •
  <a href="#integration">Integration</a> •
  <a href="https://flowdrop.mintlify.app">Docs</a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/flowdrop-io/flowdrop/main/libs/flowdrop/static/FlowDrop-Screenshot.jpg" alt="FlowDrop Screenshot" width="800" />
</p>
<p align="center">
  <em>Build AI-powered workflows with drag-and-drop simplicity. Connect nodes, configure inputs/outputs, and visualize your entire pipeline.</em>
</p>

## Why FlowDrop?

Most workflow tools are SaaS platforms that lock you in. Your data lives on their servers. Your execution logic runs in their cloud. You pay per workflow, per user, per run.

**FlowDrop is different.**

FlowDrop is a pure visual editor. You implement the backend. You control the orchestration. Your workflows run on your infrastructure, with your security policies, at your scale.

No vendor lock-in. No data leaving your walls. No surprise bills.

```bash
npm install @flowdrop/flowdrop
```

> **Note:** FlowDrop supports **multiple editor instances per page** — each mount gets its own isolated state container. See [Architecture Notes](#architecture-notes) for details.

You get a production-ready workflow UI. You keep full control of everything else.

## Quickstart

```svelte
<script lang="ts">
  import { App } from '@flowdrop/flowdrop';
  import '@flowdrop/flowdrop/styles/base.css';
</script>

<App />
```

**5 lines. One fully-functional workflow editor.**

## Features

|                           |                                                                           |
| ------------------------- | ------------------------------------------------------------------------- |
| **Visual Editor Only**    | Pure UI component. No hidden backend, no external dependencies            |
| **You Own Everything**    | Your data, your servers, your orchestration logic, your security policies |
| **Backend Agnostic**      | Connect to any API: Drupal, Laravel, Express, FastAPI, or your own        |
| **8 Built-in Node Types** | From simple icons to complex gateway logic                                |
| **Framework Flexible**    | Use as Svelte component or mount into React, Vue, Angular, or vanilla JS  |
| **Deploy Anywhere**       | Runtime config means build once, deploy everywhere                        |

## Architecture Notes

- **Multiple instances per page.** Each mount gets its own `FlowDropInstance` state container (workflow, undo/redo history, playground sessions, registries, API context, drafts), so editors on the same page are fully isolated. In 2.0 there are no module-level store APIs — resolve state with `getInstance()` inside the component tree or the mount handle's `.instance` outside it. The first mount without an `instanceId` becomes the page-default instance; pass `instanceId` to additional mounts to scope their draft/panel storage keys. Theme and settings remain page-global by design.
- **Svelte 5 required.** FlowDrop uses Svelte 5 runes (`$state`, `$derived`, `$effect`) throughout. Svelte 4 is not supported.
- **Modern browsers only.** The library targets ES2020+ and does not include polyfills for older browsers.

## Node Types

FlowDrop ships with 8 beautifully designed node types:

| Type       | Purpose                                 |
| ---------- | --------------------------------------- |
| `default`  | Full-featured nodes with inputs/outputs |
| `simple`   | Compact, space-efficient layout         |
| `square`   | Icon-only minimal design                |
| `tool`     | AI agent tool nodes                     |
| `gateway`  | Conditional branching logic             |
| `terminal` | Start/end workflow points               |
| `note`     | Markdown documentation blocks           |
| `idea`     | Conceptual BPMN-like flow nodes         |

<p align="center">
  <img src="https://raw.githubusercontent.com/flowdrop-io/flowdrop/main/libs/flowdrop/static/Node-Types.jpg" alt="FlowDrop Node Types" width="800" />
</p>
<p align="center">
  <em>From simple triggers to complex branching logic, each node type is designed for specific workflow patterns.</em>
</p>

## Drawn bus

A bus is a path drawn on the canvas that carries many wires, to keep a busy workflow readable. Pick **Bus**
in the toolbox on the left edge, draw it, then drop ports on it or plug it into a node with dynamic inputs.
The workflow still holds ordinary port-to-port edges. The whole drawing, with the list of wires a bus draws, is
saved in `metadata.buses`, which a backend must keep. Without it the same workflow shows plain wires.

| Where                                       | What                                                            |
| ------------------------------------------- | --------------------------------------------------------------- |
| Mount option and `<App>` prop `showToolbox` | `false` hides the toolbox (default `true`)                      |
| `NodeMetadata.extensions.bus.config`        | Config values set on a node when a bus is first plugged into it |

## Swimlanes

Lanes are rows drawn on the canvas that hold nodes, to show who or what a part of a workflow belongs to. Pick
**Lanes** in the toolbox and drag around the nodes. They are a drawing: they assign, order and approve nothing,
and the workflow still holds the same nodes and edges. All of it is saved in `metadata.swimlanes`, which a
backend must keep.

| Where                                       | What                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| Mount option and `<App>` prop `showToolbox` | `false` hides the toolbox (default `true`)                                    |
| `metadata.swimlanes`                        | Sets by id: `label`, `at`, `length`, `lanes` (`id`, `label`, `size`, `nodes`) |
| Agent tools                                 | `set_lanes`, `move_to_lane`, `add_node` with `lane`, `inspect` "lanes"        |
| Console                                     | `lanes`, `lanes set`, `put`, `take`, `rename`, `remove`, `tidy`               |

## Themes

FlowDrop includes a theme system with built-in light/dark support:

```svelte
<script lang="ts">
  import { App } from '@flowdrop/flowdrop';
  import '@flowdrop/flowdrop/styles';
</script>

<!-- Built-in themes: 'default' or 'minimal' -->
<App theme="minimal" />
```

Themes bundle a visual skin (CSS token palette) with behavioral UI defaults. You can also pass a custom theme object with your own skin tokens for full control over the light and dark palettes.

```javascript
// Via the mount API
const app = await mountFlowDropApp(container, {
  theme: 'minimal'
  // or a custom theme object:
  // theme: { name: 'minimal', skin: { tokens: { primary: '#e11d48' } } }
});
```

## Customising messages

Every user-facing string flows through a typed `Messages` tree. Pass a callback to override any subset:

```svelte
<App messages={() => ({ form: { schema: { save: 'Apply' } } })} />
```

`mountFlowDropApp` and the other mount functions take the same tree as `messages`.

The editor calls a node that can run a **step**, and an edge a **wire**; notes and captions keep their names, and a type with
`executable: false` is an **item**. Rename them in one place:

```js
await mountFlowDropApp(container, {
  messages: { terms: { step: { one: 'stage', many: 'stages' } } }
});
```

The data, the API, the console and the tools of agents say `node` and `edge` as before.

Wire the callback to your i18n library (paraglide-js, sveltekit-i18n, etc.). When it reads the locale from Svelte state (`$state`, a store read with `fromStore`), a change shows at once. A plain variable is not tracked, so a host without Svelte mounts the editor again for another language. See the [i18n & Custom Messages guide](https://flowdrop.mintlify.app/guides/i18n) for the full shape and a paraglide-js worked example.

## Sub-Module Exports

FlowDrop provides tree-shakeable sub-module exports so you can import only what you need:

| Export Path                        | Contents                                                                                                               |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `@flowdrop/flowdrop`               | Slim front door: `App`, mount functions, `createFlowDropInstance`, `getInstance`, auth providers, core bootstrap types |
| `@flowdrop/flowdrop/core`          | Types and utilities only (no heavy dependencies)                                                                       |
| `@flowdrop/flowdrop/editor`        | WorkflowEditor, stores, services                                                                                       |
| `@flowdrop/flowdrop/form`          | SchemaForm, form fields, registry                                                                                      |
| `@flowdrop/flowdrop/form/code`     | Code editor field (CodeMirror)                                                                                         |
| `@flowdrop/flowdrop/form/markdown` | Markdown editor field                                                                                                  |
| `@flowdrop/flowdrop/display`       | MarkdownDisplay component                                                                                              |
| `@flowdrop/flowdrop/ui`            | Design-system components: primitives, surfaces, Input, Textarea (experimental in 2.x)                                  |
| `@flowdrop/flowdrop/playground`    | Playground components and services                                                                                     |
| `@flowdrop/flowdrop/settings`      | SettingsPanel, stores, services                                                                                        |
| `@flowdrop/flowdrop/styles`        | Base CSS stylesheet                                                                                                    |
| `@flowdrop/flowdrop/schema`        | Workflow JSON schema                                                                                                   |
| `@flowdrop/flowdrop/openapi`       | OpenAPI spec (YAML) for the FlowDrop backend API                                                                       |
| `@flowdrop/flowdrop/webmcp`        | WebMCP editor tools for browser agents: `attachWebMCP`, `createToolRuntime`, approval gate (experimental in 2.x)       |

Entries marked **experimental** may change in a minor release while their API settles; every change is listed in the CHANGELOG. Pin a minor version (`~2.16.0`) if you depend on one. All other entries follow semantic versioning.

### OpenAPI spec

The full OpenAPI spec for the FlowDrop backend API ships with the package, version-matched to your installed release. It defines the node-config / form-element schema (`ConfigProperty`), playground messages, and every endpoint. Resolve it from `@flowdrop/flowdrop/openapi`, or read it directly at `node_modules/@flowdrop/flowdrop/dist/openapi/v1/openapi.yaml`. Point your AI assistant at that file when authoring node config schemas. The latest spec is also browsable at [api.flowdrop.io](https://api.flowdrop.io).

## Integration

### Svelte (Native)

```svelte
<script>
  import { WorkflowEditor, NodeSidebar } from '@flowdrop/flowdrop/editor';
</script>

<div class="flex h-screen">
  <NodeSidebar {nodes} />
  <WorkflowEditor />
</div>
```

### Vanilla JS / React / Vue / Angular

```javascript
import { mountFlowDropApp, createEndpointConfig } from '@flowdrop/flowdrop';

const app = await mountFlowDropApp(document.getElementById('editor'), {
  workflow: myWorkflow,
  endpointConfig: createEndpointConfig('/api/flowdrop'),
  eventHandlers: {
    onDirtyStateChange: (isDirty) => console.log('Unsaved changes:', isDirty),
    onAfterSave: (workflow) => console.log('Saved!', workflow)
  }
});

// Full control over the editor
app.save();
app.getWorkflow();
app.destroy();
```

### Enterprise Integration

```javascript
import { mountFlowDropApp, CallbackAuthProvider } from '@flowdrop/flowdrop';

const app = await mountFlowDropApp(container, {
  // Dynamic token refresh
  authProvider: new CallbackAuthProvider({
    getToken: () => authService.getAccessToken(),
    onUnauthorized: () => authService.refreshToken()
  }),

  // Lifecycle hooks
  eventHandlers: {
    onBeforeUnmount: (workflow, isDirty) => {
      if (isDirty) saveDraft(workflow);
    }
  },

  // Auto-save, toasts, and more
  features: {
    autoSaveDraft: true,
    autoSaveDraftInterval: 30000
  }
});
```

## API Configuration

Connect to any backend in seconds:

```typescript
import { createEndpointConfig } from '@flowdrop/flowdrop';

const config = createEndpointConfig('https://api.example.com', {
  endpoints: {
    nodes: { list: '/nodes', get: '/nodes/{id}' },
    workflows: {
      list: '/workflows',
      get: '/workflows/{id}',
      create: '/workflows',
      update: '/workflows/{id}',
      execute: '/workflows/{id}/execute'
    }
  }
});
```

## Customization

The recommended way to customize FlowDrop's appearance is through the [theme system](#themes). For fine-grained control, you can also override individual CSS custom properties:

```css
:root {
  --fd-background: #0a0a0a;
  --fd-primary: #6366f1;
  --fd-border: #27272a;
  --fd-foreground: #fafafa;
}
```

## Deploy

### Docker (Recommended)

```bash
cd ../../apps/example-client-docker
cp env.example .env
docker-compose up -d
```

### Node.js

```bash
npm run build
FLOWDROP_API_BASE_URL=http://your-backend/api node build
```

Runtime configuration means you build once and deploy to staging, production, or anywhere else with just environment variables.

## Specification

The editor implements the [FlowDrop Workflow Specification](https://flowdrop.io/spec/), version 1.0: the rules a FlowDrop workflow obeys, stated independently of any one implementation. The specification has 386 numbered rules (217 core, 167 extended, 2 optional) covering how a workflow is written, stored, validated and executed, with rulings for the hard cases and conformance fixtures you can run against your own backend. Rules are also published as [machine-readable JSON](https://flowdrop.io/spec/rules.json), and the source is on [GitHub](https://github.com/flowdrop-io/flowdrop-spec).

## Documentation

| Resource                                                                                     | Description              |
| -------------------------------------------------------------------------------------------- | ------------------------ |
| [QUICK_START.md](https://flowdrop.mintlify.app/docs/quickstart)                              | Get running in 5 minutes |
| [API Documentation](https://flowdrop.io/docs/api/)                                           | REST API specification   |
| [Workflow Specification](https://flowdrop.io/spec/)                                          | Rules for workflows      |
| [CHANGELOG.md](https://github.com/flowdrop-io/flowdrop/blob/main/libs/flowdrop/CHANGELOG.md) | Version history          |

## Development

```bash
pnpm install         # Install dependencies
pnpm dev             # Start dev server
pnpm build           # Build library
pnpm test            # Run all tests
pnpm storybook       # Launch Storybook
```

## Contributing

FlowDrop is stabilizing. Contributions will open soon. Star the repo to stay updated.

<p align="center">
  <strong>FlowDrop</strong> - The visual workflow editor you own completely
</p>

<p align="center">
  Built with ❤️ Svelte 5 and @xyflow/svelte
</p>
