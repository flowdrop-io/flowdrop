<!--
  Editor E2E Test Page

  Mounts the FlowDrop App component with controlled props for E2E testing.
  Supports query params to control the initial workflow state:
    - ?workflow=empty   -> empty canvas (no nodes)
    - ?workflow=complex  -> branching workflow with 4 nodes, 3 edges
    - (default)          -> simple workflow with 2 nodes, 1 edge
    - ?mode=readonly|locked -> editor mode (default 'edit')
    - ?lock=1            -> open the editor locked (the `lock` prop): two reasons (one with a
                           link) and the actions "Edit" (main) and "Not now". The test host
                           answers actions like a real one: every press is pushed on
                           window.__lockActions, and "edit" removes the lock
    - ?lock=noactions    -> the same lock, offering no action
    - ?editorMode=test   -> start in Test mode (the Edit | Test axis, not `mode`)
    - ?testWhenLocked=1  -> offer Test mode also with ?mode=readonly|locked
    - ?workflow=inspector -> three nodes with the real fddo inspector shapes: a Chat
                           Output-like node (loose controls, then General / Execution /
                           Ports groups, several ports), a node with no ports, and a
                           subworkflow executor with an external workflow link
    - ?dangling=1        -> adds a wire between two nodes that do not exist
    - ?workflow=bus      -> a drawn bus: line sources, taps, a merge node plugged in by one
                           cable and a result put back on the bus
    - ?workflow=swimlanes -> a set of three lanes and a group box; one card is listed on a
                           lane it does not lie on
    - ?workflow=bus-start -> the same cards with no bus yet, only the two wires out of the
                           merge node; the merge type states a config value for its first plug
    - ?workflow=config   -> the config-form shapes: a Switch-like gateway whose
                           `default_branch` carries `x-item-ref` (a row mark in the branch
                           list), a second one with `default_branch` wired to an input, one
                           whose default names no branch, a node with a two-field array
                           (headers) and an If/Else-like gateway with read-only branches
    - ?workflow=interface -> a workflow whose interface publishes three ports: an input
                           `amount` (ok), an input `items` declared `array` on a number
                           port (type mismatch tag), and an output `message`; the
                           Calculator's `result` output is left unpublished so the
                           expose flow can be driven from it
    - ?workflowInterface=0 -> a host without a workflow interface (`features.workflowInterface`)
    - ?workflow=doctor   -> three nodes the stubbed Doctor (tests/e2e/helpers/doctor-stub.ts)
                           finds a problem on each: an unknown config key, a missing
                           required key and a node whose type is not installed
    - ?workflow=tangled  -> the node layout design's example: form, classify, lookup
                           (overlapping classify), compose (wires crossing), a loop with
                           loop_back, send and a caption; for `layout node …` commands
                           (tests/e2e/editor-node-layout.spec.ts)
    - ?workflow=lanes    -> three loop cases for the return lanes: nested loops, loops
                           side by side, two loopbacks into one port
                           (tests/e2e/editor-loopback-lanes.spec.ts)
    - ?workflow=caption  -> a text input plus two captions (short, long); also
                           offers the caption node type
    - ?caption=1         -> offer the caption node type (the pane menu then has
                           "Add caption"); without it the type list has none
    - ?toolbox=0         -> pass `showToolbox={false}` (no tools on the canvas's left edge)
    - ?contextMenu=extra -> pass a `contextMenu.items` that appends a
      "Test extra entry" item; running it sets window.__contextMenuExtraRan
    - ?sessions=1        -> the endpoint config carries the `sessions` group
                           (per-session calls under /sessions/{id}, incl. the
                           runs endpoint), as a FlowDrop 2.7.0 backend sends it
    - ?playground=none   -> the workflow carries Playground settings with no
                           chat bound (a FlowDrop 2.7.0 backend), so the
                           settings surface shows the Playground tab
    - ?playground=turn   -> as `none`, plus an interface input that still has
                           the deprecated `turn: message`
    - ?playground=form   -> as `none`, plus one required interface input and no
                           message port, so Test mode runs as a form (Run button)
    - ?playground=chatform -> a chat bound to a `message` input, plus the required
                           `topic` input: Test mode folds the inputs into a row
                           above the composer
    - ?playground=chat   -> a chat bound to a `message` input and one reply port, no
                           other inputs: Test mode runs as a plain conversation
    - ?hostScheme=light|dark|auto[&hostLabel=..] -> simulate a host passing
      the colorScheme.host mount option (window.__setHostScheme(v) pushes live changes)
    - ?webmcpBridge=fake -> install a fake desktop-bridge widget (no network) and offer three
                           tools through it, so the bridge button shows in the zoom controls.
                           Connect with token `hold` (stays connecting; window.__fakeBridge.settle()
                           finishes it), `fail` (registration error) or anything else (connects)
    - ?adminLinks=1      -> the host gives admin URL templates for the Runs list
                           (`features.adminLinks`): the footer "Open in admin" and
                           a link on each row
    - ?configOpen=never  -> the host keeps every config panel closed; the ids it was asked
                           about are in window.__asked
    - ?configOpen=hidden -> node types without a config panel (configEdit.hidePanel)
    - ?settingsDefaults=light|dark|auto -> seed host settings defaults
      before mounting, mirroring mountFlowDropApp({ settings }) — used by
      the settings persistence tests

  Used by: tests/e2e/editor-*.spec.ts
-->

<script lang="ts">
  import { browser } from '$app/environment';
  import { page } from '$app/stores';
  import '$lib/styles/fonts/inter.css';
  import App from '$lib/components/App.svelte';
  import { getDefaultInstance } from '$lib/stores/instanceContainer.svelte.js';
  import { initializeSettings } from '$lib/stores/settingsStore.svelte.js';
  import type { Workflow, WorkflowNode, NodeMetadata } from '$lib/types/index.js';
  import type { EditorLock } from '$lib/types/lock.js';
  import type {
    ColorSchemeOption,
    SettingsCategory,
    ThemePreference
  } from '$lib/types/settings.js';
  import type { ContextMenuOptions } from '$lib/editor/contextMenu.js';
  import { defaultEndpointConfig, sessionsEndpoints } from '$lib/config/endpoints.js';
  import { installBridgedModelContext } from '$lib/webmcp/bridge.js';
  import { createFakeBridgeWidget } from '$lib/webmcp/fakeWidget.js';
  import {
    createChainedTriggerWorkflow,
    demoNodeTypesShowcaseWorkflow
  } from '../../../mocks/data/workflows.js';

  // --- Query param for workflow variant ---
  let workflowVariant = $derived($page.url.searchParams.get('workflow') ?? 'simple');

  // --- Query param for UI theme (?theme=default|minimal|drafter|graphite) ---
  // Absent: no theme prop, so the persisted settings theme applies (the settings e2e relies on it).
  let themeName = $derived(
    ($page.url.searchParams.get('theme') ?? undefined) as
      | 'default'
      | 'minimal'
      | 'drafter'
      | 'graphite'
      | undefined
  );

  // --- Query param for the Runs list's admin links (?adminLinks=1) ---
  let features = $derived({
    ...($page.url.searchParams.get('adminLinks')
      ? {
          adminLinks: {
            runs: '/admin/flowdrop/pipelines?workflow={workflowId}',
            run: '/admin/flowdrop/pipelines/{pipelineId}'
          }
        }
      : {}),
    ...($page.url.searchParams.get('workflowInterface') === '0' ? { workflowInterface: false } : {})
  });

  // --- Query param for editor mode (?mode=readonly|locked) ---
  let editorMode = $derived(
    (['readonly', 'locked'].includes($page.url.searchParams.get('mode') ?? '')
      ? $page.url.searchParams.get('mode')
      : 'edit') as 'edit' | 'readonly' | 'locked'
  );

  // window.__setMode('edit'|'readonly'|'locked') switches the open editor's mode, as a host does.
  if (browser) {
    (window as unknown as Record<string, unknown>).__setMode = (
      next: 'edit' | 'readonly' | 'locked'
    ) => {
      editorMode = next;
    };
  }

  // window.__rename(name) edits the workflow through the store, as a host command
  // would, and returns the name the workflow has afterwards.
  if (browser) {
    (window as unknown as Record<string, unknown>).__rename = (name: string) => {
      const { workflow } = getDefaultInstance();
      workflow.updateName(name);
      return workflow.current?.name;
    };
  }

  // --- Query param for the editor lock (?lock=1) ---
  const testLock = (): EditorLock => ({
    reasons: [
      {
        kind: 'in_use',
        message: 'Two forms use this workflow.',
        url: '/admin/flowdrop/workflows/test/usage'
      },
      { kind: 'managed', message: 'A module provides this workflow.' }
    ],
    actions: [
      { id: 'edit', label: 'Edit', primary: true },
      { id: 'later', label: 'Not now' }
    ]
  });
  function initialLock(): EditorLock | undefined {
    const value = new URLSearchParams(window.location.search).get('lock');
    if (!value) return undefined;
    return value === 'noactions' ? { ...testLock(), actions: [] } : testLock();
  }
  let lock = $state<EditorLock | null | undefined>(browser ? initialLock() : undefined);
  // window.__setLock(true|false) locks the open editor, as a host does when a
  // form starts using the workflow.
  if (browser) {
    (window as unknown as Record<string, unknown>).__setLock = (on: boolean) => {
      lock = on ? testLock() : null;
    };
  }
  function onLockAction(id: string): void {
    const w = window as unknown as { __lockActions?: string[] };
    (w.__lockActions ??= []).push(id);
    if (id === 'edit') lock = null;
  }

  // --- Test mode on a read-only or locked canvas (?testWhenLocked=1) ---
  let testWhenLocked = $derived($page.url.searchParams.get('testWhenLocked') === '1');

  // --- Query param for the Edit | Test axis (?editorMode=test) ---
  let editorTestMode = $derived(
    $page.url.searchParams.get('editorMode') === 'test' ? ('test' as const) : undefined
  );

  // --- The canvas toolbox (?toolbox=0 hides it) ---
  let showToolbox = $derived($page.url.searchParams.get('toolbox') !== '0');

  // --- Consumer context-menu entry (?contextMenu=extra) ---
  let contextMenu = $derived<ContextMenuOptions | undefined>(
    $page.url.searchParams.get('contextMenu') === 'extra'
      ? {
          items: (_ctx, defaults) => [
            ...defaults,
            {
              id: 'test-extra',
              label: 'Test extra entry',
              run: () => {
                (window as unknown as Record<string, unknown>).__contextMenuExtraRan = true;
              }
            }
          ]
        }
      : undefined
  );

  // --- Host settings defaults (settings persistence e2e) ---
  // Seeded during component init, before <App> mounts — the same ordering
  // mountFlowDropApp uses (initializeSettings before mount()).
  // ?hostScheme=light|dark|auto[&hostLabel=...] simulates an embedding page that
  // passes the `colorScheme.host` mount option; window.__setHostScheme(v)
  // pushes a live change through its `subscribe`.
  if (browser) {
    const query = new URLSearchParams(window.location.search);
    const pref = query.get('settingsDefaults');
    const hostScheme = query.get('hostScheme');
    let colorScheme: ColorSchemeOption | undefined;
    if (hostScheme === 'light' || hostScheme === 'dark' || hostScheme === 'auto') {
      const listeners = new Set<(v: 'light' | 'dark' | 'auto') => void>();
      (window as unknown as Record<string, unknown>).__setHostScheme = (
        v: 'light' | 'dark' | 'auto'
      ) => listeners.forEach((cb) => cb(v));
      colorScheme = {
        host: {
          value: hostScheme,
          label: query.get('hostLabel') ?? 'Match host',
          subscribe: (cb) => {
            listeners.add(cb);
            return () => listeners.delete(cb);
          }
        }
      };
    }
    const hasPref = pref === 'light' || pref === 'dark' || pref === 'auto';
    if (hasPref || colorScheme) {
      void initializeSettings({
        ...(hasPref && { defaults: { theme: { preference: pref as ThemePreference } } }),
        ...(colorScheme && { colorScheme })
      });
    }
  }

  // --- ?webmcpBridge=fake: the desktop bridge, with a fake widget (see fakeWidget.ts) ---
  if (browser && new URLSearchParams(window.location.search).get('webmcpBridge') === 'fake') {
    const widget = createFakeBridgeWidget();
    (window as unknown as Record<string, unknown>).__fakeBridge = widget;
    const context = installBridgedModelContext(widget);
    const tool = (name: string, description: string) => ({
      name,
      description,
      inputSchema: {
        type: 'object' as const,
        properties: {},
        additionalProperties: false as const
      },
      execute: async () => ({ content: [{ type: 'text' as const, text: '{}' }] })
    });
    void context?.registerTool(tool('flowdrop_list_nodes', 'List the nodes of the workflow'));
    void context?.registerTool(tool('flowdrop_add_node', 'Add a node'));
    void context?.registerTool(tool('flowdrop_connect', 'Connect two ports'));
  }

  // --- The `sessions` endpoint group (?sessions=1) ---
  let endpointConfig = $derived(
    $page.url.searchParams.get('sessions') === '1'
      ? {
          ...defaultEndpointConfig,
          endpoints: { ...defaultEndpointConfig.endpoints, sessions: sessionsEndpoints }
        }
      : undefined
  );

  // --- Settings categories (?settingsCategories=ui shows a one-tab modal, as a host that offers only UI settings) ---
  let settingsCategories = $derived(
    $page.url.searchParams.get('settingsCategories')?.split(',') as SettingsCategory[] | undefined
  );

  // --- Caption node type is only offered on request (?caption=1 or ?workflow=caption) ---
  let offerCaption = $derived(
    $page.url.searchParams.get('caption') === '1' || workflowVariant === 'caption'
  );

  // --- Consumer navbar actions (?navbarActions=1): a Save menu with tasks and `navigation` entries ---
  let navbarActions = $derived(
    $page.url.searchParams.get('navbarActions') === '1'
      ? [
          { label: 'Save', href: '#save', icon: 'heroicons:document-arrow-down' },
          { label: 'Save and run test', href: '#save-run', icon: 'heroicons:play' },
          { label: 'Doctor', href: '#doctor', icon: 'heroicons:heart', group: 'Checks' },
          { label: 'Pipelines', href: '#pipelines', icon: 'heroicons:queue-list', group: 'Checks' },
          {
            label: 'FlowDrop dashboard',
            href: '#dashboard',
            icon: 'heroicons:squares-2x2',
            navigation: true
          },
          {
            label: 'Back to workflows',
            href: '#workflows',
            icon: 'heroicons:arrow-left',
            navigation: true
          }
        ]
      : undefined
  );

  // --- Host content at the navbar's end (?navbarEnd=1), e.g. a user menu ---
  let showNavbarEnd = $derived($page.url.searchParams.get('navbarEnd') === '1');

  // --- White-label logo (?branding=1 name + image; =alt adds logoAlt; =name name only; =wide a logo far wider than the start column) ---
  const brandingSvg = (width: number) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40" viewBox="0 0 ${width} 40"><rect width="${width}" height="40" fill="#0a7"/></svg>`
    )}`;
  let branding = $derived.by(() => {
    const variant = $page.url.searchParams.get('branding');
    if (!variant) return undefined;
    if (variant === 'name') return { name: 'Acme Studio' };
    return {
      logo: brandingSvg(variant === 'wide' ? 1200 : 200),
      name: 'Acme Studio',
      ...(variant === 'alt' ? { logoAlt: 'Acme logo' } : {}),
      href: 'https://example.com/acme'
    };
  });

  const captionNodeType: NodeMetadata = {
    node_type_id: 'caption',
    name: 'Caption',
    description: 'Short high-contrast text that names or marks what is near it',
    category: 'tools',
    version: '1.0.0',
    type: 'caption',
    supportedTypes: ['caption'],
    icon: 'mdi:format-title',
    inputs: [],
    outputs: [],
    configSchema: { type: 'object', properties: {} },
    tags: ['caption']
  };

  // --- Node type definitions (inlined to avoid import path issues) ---
  const testNodeTypes: NodeMetadata[] = [
    {
      node_type_id: 'text_input',
      name: 'Text Input',
      description: 'Accept text input from user',
      category: 'inputs',
      version: '1.0.0',
      type: 'default',
      icon: 'mdi:text-box',
      color: '#3b82f6',
      inputs: [],
      outputs: [{ id: 'value', name: 'Value', type: 'output', dataType: 'string' }],
      configSchema: {
        type: 'object',
        properties: {
          defaultValue: { type: 'string', title: 'Default Value', default: '' },
          placeholder: {
            type: 'string',
            title: 'Placeholder',
            default: 'Enter text...'
          },
          // Discrete boolean control — regression coverage for #38 (WebKit
          // on-blur commit). See editor-config.spec.ts.
          required: { type: 'boolean', title: 'Required', default: false }
        }
      },
      tags: ['input', 'text']
    },
    {
      node_type_id: 'text_output',
      name: 'Text Output',
      description: 'Display text output',
      category: 'outputs',
      version: '1.0.0',
      type: 'default',
      icon: 'mdi:text-box-check',
      color: '#10b981',
      inputs: [
        {
          id: 'value',
          name: 'Value',
          type: 'input',
          dataType: 'string',
          required: true
        }
      ],
      outputs: [],
      configSchema: {
        type: 'object',
        properties: {}
      },
      tags: ['output', 'text']
    },
    {
      node_type_id: 'calculator',
      name: 'Calculator',
      description: 'Perform mathematical operations',
      category: 'processing',
      version: '1.0.0',
      type: 'default',
      icon: 'mdi:calculator',
      color: '#f59e0b',
      inputs: [
        {
          id: 'a',
          name: 'Number A',
          type: 'input',
          dataType: 'number',
          required: true
        },
        {
          id: 'b',
          name: 'Number B',
          type: 'input',
          dataType: 'number',
          required: true
        }
      ],
      outputs: [{ id: 'result', name: 'Result', type: 'output', dataType: 'number' }],
      configSchema: {
        type: 'object',
        properties: {
          operation: {
            type: 'string',
            title: 'Operation',
            enum: ['add', 'subtract', 'multiply', 'divide'],
            default: 'add'
          }
        },
        required: ['operation']
      },
      tags: ['math', 'processing']
    },
    {
      node_type_id: 'gateway',
      name: 'Gateway',
      description: 'Route data based on conditions',
      category: 'control',
      version: '1.0.0',
      type: 'gateway',
      icon: 'mdi:call-split',
      color: '#8b5cf6',
      inputs: [
        {
          id: 'input',
          name: 'Input',
          type: 'input',
          dataType: 'mixed',
          required: true
        }
      ],
      outputs: [],
      configSchema: {
        type: 'object',
        properties: {
          branches: {
            type: 'array',
            title: 'Branches',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', title: 'Branch ID' },
                label: { type: 'string', title: 'Label' },
                condition: { type: 'string', title: 'Condition' }
              },
              required: ['name', 'label']
            }
          }
        }
      },
      tags: ['control', 'branching']
    },
    {
      node_type_id: 'terminal',
      name: 'Terminal',
      description: 'Workflow start or end point',
      category: 'control',
      version: '1.0.0',
      type: 'terminal',
      icon: 'mdi:circle',
      color: '#6366f1',
      inputs: [],
      outputs: [{ id: 'trigger', name: 'Trigger', type: 'output', dataType: 'trigger' }],
      configSchema: {
        type: 'object',
        properties: {
          terminalType: {
            type: 'string',
            title: 'Type',
            enum: ['start', 'end'],
            default: 'start'
          }
        }
      },
      tags: ['control', 'terminal']
    }
  ];

  // --- Workflow variants ---
  const simpleWorkflow: Workflow = {
    id: 'test-workflow-simple',
    name: 'Simple Test Workflow',
    description: 'Two connected nodes for E2E testing',
    nodes: [
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 200, y: 200 },
        data: {
          label: 'Text Input',
          config: { defaultValue: 'hello', placeholder: 'Enter text...' },
          metadata: testNodeTypes[0]
        }
      },
      {
        id: 'node-output',
        type: 'universalNode',
        position: { x: 600, y: 200 },
        data: {
          label: 'Text Output',
          config: {},
          metadata: testNodeTypes[1]
        }
      }
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'node-input',
        target: 'node-output',
        sourceHandle: 'value',
        targetHandle: 'value'
      }
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  const doctorWorkflow: Workflow = {
    id: 'test-workflow-doctor',
    name: 'Doctor Test Workflow',
    description: 'One unknown config key, one missing required key, one missing plugin',
    nodes: [
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 80, y: 160 },
        data: {
          label: 'Text Input',
          config: { defaultValue: 'hello', legacy_flag: true },
          metadata: testNodeTypes[0]
        }
      },
      {
        id: 'node-output',
        type: 'universalNode',
        position: { x: 520, y: 160 },
        data: { label: 'Text Output', config: {}, metadata: testNodeTypes[1] }
      },
      {
        id: 'node-ghost',
        type: 'universalNode',
        position: { x: 520, y: 360 },
        data: {
          label: 'Ghost',
          config: { keep: 1 },
          metadata: { ...testNodeTypes[1], node_type_id: 'ghost', name: 'Ghost' }
        }
      }
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'node-input',
        target: 'node-output',
        sourceHandle: 'node-input-output-value',
        targetHandle: 'node-output-input-value'
      },
      {
        id: 'edge-2',
        source: 'node-input',
        target: 'node-ghost',
        sourceHandle: 'node-input-output-value',
        targetHandle: 'node-ghost-input-value'
      }
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  const interfaceWorkflow: Workflow = {
    id: 'test-workflow-interface',
    name: 'Interface Test Workflow',
    description: 'Published ports, a type mismatch and an unpublished output',
    nodes: [
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 80, y: 120 },
        data: { label: 'Text Input', config: {}, metadata: testNodeTypes[0] }
      },
      {
        id: 'node-calc',
        type: 'universalNode',
        position: { x: 760, y: 120 },
        data: { label: 'Calculator', config: { operation: 'add' }, metadata: testNodeTypes[2] }
      },
      {
        id: 'node-output',
        type: 'universalNode',
        position: { x: 1200, y: 160 },
        data: { label: 'Text Output', config: {}, metadata: testNodeTypes[1] }
      }
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'node-calc',
        target: 'node-output',
        sourceHandle: 'node-calc-output-result',
        targetHandle: 'node-output-input-value'
      }
    ],
    interface: {
      inputs: [
        {
          id: 'amount',
          dataType: 'number',
          bindings: [{ nodeId: 'node-calc', portId: 'a' }]
        },
        {
          id: 'items',
          dataType: 'array',
          bindings: [{ nodeId: 'node-calc', portId: 'b' }]
        }
      ],
      outputs: [
        {
          id: 'message',
          dataType: 'string',
          bindings: [{ nodeId: 'node-input', portId: 'value' }]
        }
      ]
    },
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  const emptyWorkflow: Workflow = {
    id: '',
    name: 'Untitled Workflow',
    description: '',
    nodes: [],
    edges: [],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  const complexWorkflow: Workflow = {
    id: 'test-workflow-complex',
    name: 'Complex Test Workflow',
    description: 'Branching workflow for E2E testing',
    nodes: [
      {
        id: 'node-start',
        type: 'universalNode',
        position: { x: 100, y: 200 },
        data: {
          label: 'Start',
          config: { terminalType: 'start' },
          metadata: testNodeTypes[4]
        }
      },
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 350, y: 200 },
        data: {
          label: 'Text Input',
          config: { defaultValue: '' },
          metadata: testNodeTypes[0]
        }
      },
      {
        id: 'node-calc',
        type: 'universalNode',
        position: { x: 600, y: 100 },
        data: {
          label: 'Calculator',
          config: { operation: 'add' },
          metadata: testNodeTypes[2]
        }
      },
      {
        id: 'node-output',
        type: 'universalNode',
        position: { x: 600, y: 300 },
        data: {
          label: 'Text Output',
          config: {},
          metadata: testNodeTypes[1]
        }
      }
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'node-start',
        target: 'node-input',
        sourceHandle: 'trigger',
        targetHandle: 'value'
      },
      {
        id: 'edge-2',
        source: 'node-input',
        target: 'node-calc',
        sourceHandle: 'value',
        targetHandle: 'a'
      },
      {
        id: 'edge-3',
        source: 'node-input',
        target: 'node-output',
        sourceHandle: 'value',
        targetHandle: 'value'
      }
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Workflow with a UUID id (simulates a backend-saved workflow for save/PUT regression tests)
  const uuidWorkflow: Workflow = {
    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    name: 'UUID Test Workflow',
    description: 'Workflow with a backend UUID id for save regression testing',
    nodes: [
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 200, y: 200 },
        data: {
          label: 'Text Input',
          config: { defaultValue: 'hello', placeholder: 'Enter text...' },
          metadata: testNodeTypes[0]
        }
      },
      {
        id: 'node-output',
        type: 'universalNode',
        position: { x: 600, y: 200 },
        data: {
          label: 'Text Output',
          config: {},
          metadata: testNodeTypes[1]
        }
      }
    ],
    edges: [
      {
        id: 'edge-1',
        source: 'node-input',
        target: 'node-output',
        sourceHandle: 'value',
        targetHandle: 'value'
      }
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Workflow with 2 disconnected nodes (for connection testing)
  const disconnectedWorkflow: Workflow = {
    id: 'test-workflow-disconnected',
    name: 'Disconnected Workflow',
    description: 'Two nodes with no edges for connection testing',
    nodes: [
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 200, y: 200 },
        data: {
          label: 'Text Input',
          config: { defaultValue: '' },
          metadata: testNodeTypes[0]
        }
      },
      {
        id: 'node-output',
        type: 'universalNode',
        position: { x: 600, y: 200 },
        data: {
          label: 'Text Output',
          config: {},
          metadata: testNodeTypes[1]
        }
      }
    ],
    edges: [],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Workflow with an existing short caption and a long one (clamp + tooltip)
  const captionWorkflow: Workflow = {
    id: 'test-workflow-caption',
    name: 'Caption Workflow',
    description: 'A node and two captions for in-place editing tests',
    nodes: [
      {
        id: 'node-input',
        type: 'universalNode',
        position: { x: 200, y: 300 },
        data: {
          label: 'Text Input',
          config: { defaultValue: '' },
          metadata: testNodeTypes[0]
        }
      },
      {
        id: 'caption-short',
        type: 'universalNode',
        position: { x: 200, y: 200 },
        data: { label: 'Inputs', config: {}, metadata: captionNodeType }
      },
      {
        id: 'caption-long',
        type: 'universalNode',
        position: { x: 600, y: 200 },
        data: {
          label:
            'This caption is far too long for two lines of a five hundred pixel wide label so the clamp has to cut it off with an ellipsis and keep the full text in the tooltip instead of growing taller',
          config: {},
          metadata: captionNodeType
        }
      }
    ],
    edges: [],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Notes variant (?workflow=notes): one note per type, a long one and a plain-text one,
  // for the notes look and the zoom-tier checks.
  const noteMetadata = demoNodeTypesShowcaseWorkflow.nodes.find(
    (n) => n.data.metadata.type === 'note'
  )!.data.metadata;
  const noteNode = (
    id: string,
    x: number,
    y: number,
    noteType: string,
    content: string
  ): Workflow['nodes'][number] => ({
    id,
    type: 'universalNode',
    position: { x, y },
    data: { label: 'Notes', config: { content, noteType }, metadata: noteMetadata }
  });
  const notesWorkflow: Workflow = {
    id: 'test-workflow-notes',
    name: 'Notes Workflow',
    description: 'Notes of every type, a long note and a plain note',
    nodes: [
      noteNode(
        'note-info',
        80,
        80,
        'info',
        '# Workflow notes\n\n## Why two triggers?\n\nInsert and update fire **separately**; both feed *Data Shaper*.\n\n- Insert: new entity\n- Update: existing entity\n- Delete is ignored'
      ),
      noteNode(
        'note-plain',
        440,
        80,
        'note',
        '# Workflow notes\n\nWhen content is edited or updated, a message is shown to the user.\n\nThis demo runs the workflow automatically after an entity insert or update.'
      ),
      noteNode(
        'note-warning',
        800,
        80,
        'warning',
        '## Rate limits\n\nThe API allows 100 requests per minute. Bulk runs are throttled.'
      ),
      noteNode(
        'note-success',
        80,
        460,
        'success',
        '## Verified\n\nChecked against production data on Monday.'
      ),
      noteNode(
        'note-error',
        440,
        460,
        'error',
        '## Known problem\n\nThe Loop Back path never ends when the list is empty.'
      ),
      noteNode(
        'note-long',
        800,
        340,
        'info',
        '# A long note\n\nThis note has a good deal of text so the wrapping, the grid snapping of the height and the zoom tier title can be checked together. Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\n\n## Details\n\nUt enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. `inline_code_example_with_a_very_long_identifier_name` stays inside.\n\n1. First step\n2. Second step\n3. Third step'
      )
    ],
    edges: [],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // The shapes fddo sends for Chat Output (loose controls, then General / Execution /
  // Ports groups; several ports), a node with no ports, and the subworkflow executor
  // (external workflow link). Used by the inspector tests and screenshots.
  const chatOutputNodeType: NodeMetadata = {
    node_type_id: 'chat_output',
    name: 'Chat Output',
    description: 'Output chat messages in various formats',
    category: 'outputs',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:chat-outline',
    inputs: [
      { id: 'message', name: 'Message', type: 'input', dataType: 'string', required: true },
      { id: 'format', name: 'Format', type: 'input', dataType: 'string' },
      { id: 'timestamp', name: 'Timestamp', type: 'input', dataType: 'boolean' },
      // fddo serves trigger ports locked: always shown, no Show/Hide.
      {
        id: 'trigger',
        name: 'Trigger',
        type: 'input',
        dataType: 'trigger',
        exposureLocked: true
      }
    ],
    outputs: [
      { id: 'message', name: 'message', type: 'output', dataType: 'string' },
      { id: 'format', name: 'format', type: 'output', dataType: 'string' },
      { id: 'timestamp', name: 'timestamp', type: 'output', dataType: 'boolean' },
      { id: 'loop_back', name: 'Loop back', type: 'output', dataType: 'trigger' },
      {
        id: 'trigger',
        name: 'Trigger',
        type: 'output',
        dataType: 'trigger',
        exposureLocked: true
      }
    ],
    configSchema: {
      type: 'object',
      properties: {
        format: {
          type: 'string',
          title: 'Format',
          enum: ['plain', 'markdown'],
          default: 'markdown'
        },
        show_timestamp: {
          type: 'boolean',
          title: 'Show timestamp',
          description: 'Adds the send time under each reply',
          default: false
        },
        instance_title: {
          type: 'string',
          title: 'Title',
          description: 'Overrides the node title.'
        },
        max_retries: { type: 'integer', title: 'Max retries', default: 0 }
      }
    },
    uiSchema: {
      type: 'VerticalLayout',
      elements: [
        { type: 'Control', scope: '#/properties/format' },
        { type: 'Control', scope: '#/properties/show_timestamp' },
        {
          type: 'Group',
          label: 'General',
          collapsible: true,
          defaultOpen: true,
          elements: [{ type: 'Control', scope: '#/properties/instance_title' }]
        },
        {
          type: 'Group',
          label: 'Execution',
          collapsible: true,
          defaultOpen: false,
          elements: [{ type: 'Control', scope: '#/properties/max_retries' }]
        }
      ]
    },
    tags: ['output', 'chat']
  };
  const noPortsNodeType: NodeMetadata = {
    node_type_id: 'note_settings',
    name: 'Settings Only',
    description: 'A node with settings and no ports',
    category: 'tools',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:cog',
    inputs: [],
    outputs: [],
    configSchema: {
      type: 'object',
      properties: { label_text: { type: 'string', title: 'Label text' } }
    },
    tags: []
  };
  const subworkflowNodeType: NodeMetadata = {
    node_type_id: 'workflow_executor',
    name: 'Workflow Executor',
    description: 'Runs another workflow as a step',
    category: 'tools',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:sitemap',
    inputs: [{ id: 'values', name: 'Values', type: 'input', dataType: 'array' }],
    outputs: [{ id: 'message', name: 'message', type: 'output', dataType: 'string' }],
    configSchema: {
      type: 'object',
      properties: {
        instance_title: { type: 'string', title: 'Title', description: 'Overrides the node title.' }
      }
    },
    configEdit: {
      externalEditLink: {
        url: 'https://example.com/workflows/{workflowId}',
        label: 'Edit Workflow',
        description: 'Open the referenced workflow in the editor',
        parameterMapping: { workflowId: 'workflowId' },
        openInNewTab: true
      }
    },
    tags: []
  };
  const inspectorNodeTypes = [chatOutputNodeType, noPortsNodeType, subworkflowNodeType];
  const inspectorWorkflow: Workflow = {
    id: 'test-workflow-inspector',
    name: 'Inspector Workflow',
    description: 'Nodes with the fddo inspector shapes',
    nodes: [
      {
        id: 'chat_output.2',
        type: 'universalNode',
        position: { x: 0, y: 40 },
        data: { label: 'Chat Output', config: {}, metadata: chatOutputNodeType }
      },
      {
        id: 'note_settings.1',
        type: 'universalNode',
        position: { x: 500, y: 420 },
        data: { label: 'Settings Only', config: {}, metadata: noPortsNodeType }
      },
      {
        id: 'workflow_executor.1',
        type: 'universalNode',
        position: { x: 500, y: 40 },
        data: { label: 'Run workflow: Calculator', config: {}, metadata: subworkflowNodeType }
      }
    ],
    // One wire, so the Ports tab has a port it must ask about before hiding.
    edges: [
      {
        id: 'inspector-edge-format',
        source: 'chat_output.2',
        target: 'workflow_executor.1',
        sourceHandle: 'chat_output.2-output-format',
        targetHandle: 'workflow_executor.1-input-values'
      }
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Straight wires (G8f): an entity trigger feeding Data Shaper through its trigger pin and
  // its first data row. Every handle centre is a multiple of 20 from the node top, so
  // Data Shaper at the trigger's y has both wires straight; it starts 80px lower.
  const entityTriggerNodeType: NodeMetadata = {
    node_type_id: 'entity_trigger',
    name: 'Entity Insert',
    description: 'Fires when an entity is inserted',
    category: 'inputs',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:database-plus',
    inputs: [{ id: 'trigger', name: 'Trigger', type: 'input', dataType: 'trigger' }],
    outputs: [
      { id: 'entity', name: 'entity', type: 'output', dataType: 'object' },
      { id: 'trigger', name: 'Trigger', type: 'output', dataType: 'trigger' }
    ],
    configSchema: { type: 'object', properties: {} },
    tags: []
  };
  const dataShaperNodeType: NodeMetadata = {
    node_type_id: 'data_shaper',
    name: 'Data Shaper',
    description: 'Reshapes an entity into the fields you need',
    category: 'processing',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:shape-outline',
    inputs: [
      { id: 'entity', name: 'Entity', type: 'input', dataType: 'object', required: true },
      { id: 'trigger', name: 'Trigger', type: 'input', dataType: 'trigger' }
    ],
    outputs: [
      { id: 'shaped', name: 'shaped', type: 'output', dataType: 'object' },
      { id: 'trigger', name: 'Trigger', type: 'output', dataType: 'trigger' }
    ],
    configSchema: { type: 'object', properties: {} },
    tags: []
  };
  const straightWorkflow: Workflow = {
    id: 'test-workflow-straight',
    name: 'Straight Wires Workflow',
    description: 'A source and Data Shaper, wired by trigger and by data',
    nodes: [
      {
        id: 'entity_trigger.1',
        type: 'universalNode',
        position: { x: 100, y: 120 },
        data: { label: 'Entity Insert', config: {}, metadata: entityTriggerNodeType }
      },
      {
        id: 'data_shaper.1',
        type: 'universalNode',
        position: { x: 520, y: 200 },
        data: { label: 'Data Shaper', config: {}, metadata: dataShaperNodeType }
      }
    ],
    edges: [
      {
        id: 'e-data',
        source: 'entity_trigger.1',
        target: 'data_shaper.1',
        sourceHandle: 'entity_trigger.1-output-entity',
        targetHandle: 'data_shaper.1-input-entity'
      },
      {
        id: 'e-trigger',
        source: 'entity_trigger.1',
        target: 'data_shaper.1',
        sourceHandle: 'entity_trigger.1-output-trigger',
        targetHandle: 'data_shaper.1-input-trigger'
      }
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Node layout (?workflow=tangled): the design's "tangled" graph. Cards of different heights
  // (the port count sets it), a card laid over its neighbour, two wires that cross at compose
  // and a loop whose loop_back wire runs backwards.
  const tangledType = (
    id: string,
    name: string,
    inputs: string[],
    outputs: string[]
  ): NodeMetadata => ({
    node_type_id: id,
    name,
    description: name,
    category: 'processing',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:shape-outline',
    inputs: inputs.map((p) => ({ id: p, name: p, type: 'input' as const, dataType: 'string' })),
    outputs: outputs.map((p) => ({ id: p, name: p, type: 'output' as const, dataType: 'string' })),
    configSchema: { type: 'object', properties: {} },
    tags: []
  });
  const tangledNode = (id: string, name: string, x: number, y: number, meta: NodeMetadata) => ({
    id,
    type: 'universalNode',
    position: { x, y },
    data: { label: name, config: {}, metadata: meta }
  });
  const tangledEdge = (s: string, sp: string, t: string, tp: string) => ({
    id: `${s}.${sp}>${t}.${tp}`,
    source: s,
    target: t,
    sourceHandle: `${s}-output-${sp}`,
    targetHandle: `${t}-input-${tp}`
  });
  const tangledWorkflow: Workflow = {
    id: 'test-workflow-tangled',
    name: 'Tangled Workflow',
    description: 'A graph with crossings, an overlap and a loop, for the node layout commands',
    nodes: [
      tangledNode(
        'form.1',
        'Form',
        100,
        100,
        tangledType('form', 'Form', [], ['email', 'message'])
      ),
      tangledNode(
        'classify.1',
        'Classify',
        560,
        100,
        tangledType('classify', 'Classify', ['text'], ['label', 'confidence'])
      ),
      tangledNode(
        'lookup.1',
        'Lookup',
        560,
        200,
        tangledType('lookup', 'Lookup', ['email'], ['contact'])
      ),
      tangledNode(
        'compose.1',
        'Compose',
        1020,
        160,
        tangledType('compose', 'Compose', ['contact', 'label'], ['reply'])
      ),
      tangledNode(
        'loop.1',
        'Loop',
        1480,
        180,
        tangledType('loop', 'Loop', ['items', 'loop_back'], ['item', 'done'])
      ),
      tangledNode('send.1', 'Send', 1940, 300, tangledType('send', 'Send', ['to'], ['sent'])),
      {
        id: 'caption.1',
        type: 'universalNode',
        position: { x: 1020, y: 100 },
        data: { label: 'Reply', config: {}, metadata: captionNodeType }
      }
    ],
    edges: [
      tangledEdge('form.1', 'message', 'classify.1', 'text'),
      tangledEdge('form.1', 'email', 'lookup.1', 'email'),
      tangledEdge('lookup.1', 'contact', 'compose.1', 'contact'),
      tangledEdge('classify.1', 'label', 'compose.1', 'label'),
      tangledEdge('compose.1', 'reply', 'loop.1', 'items'),
      tangledEdge('loop.1', 'item', 'send.1', 'to'),
      tangledEdge('send.1', 'sent', 'loop.1', 'loop_back')
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Return lanes (?workflow=lanes): the three cases of the loopback lane design. Nested loops
  // (inner d>b wrapped by outer e>a), two loops side by side that share a track, and two
  // loopbacks into one loop_back port that share the climb.
  const laneType = tangledType('step', 'Step', ['in', 'loop_back'], ['out']);
  const laneNode = (id: string, x: number, y: number) => tangledNode(id, id, x, y, laneType);
  const lanesWorkflow: Workflow = {
    id: 'test-workflow-lanes',
    name: 'Return Lanes Workflow',
    description: 'Nested loops, loops side by side and two loopbacks into one port',
    nodes: [
      // Nested: a > b > c > d, loopbacks d>a (outer) and c>b (inner).
      laneNode('a', 0, 0),
      laneNode('b', 460, 0),
      laneNode('c', 920, 0),
      laneNode('d', 1380, 0),
      // Side by side: e > f > g > h, loopbacks f>e and h>g.
      laneNode('e', 0, 500),
      laneNode('f', 460, 500),
      laneNode('g', 1000, 500),
      laneNode('h', 1460, 500),
      // Two loopbacks into one port: i feeds j and k, both loop back into i.
      laneNode('i', 0, 1000),
      laneNode('j', 460, 1000),
      laneNode('k', 460, 1200)
    ],
    edges: [
      tangledEdge('a', 'out', 'b', 'in'),
      tangledEdge('b', 'out', 'c', 'in'),
      tangledEdge('c', 'out', 'd', 'in'),
      tangledEdge('d', 'out', 'a', 'loop_back'),
      tangledEdge('c', 'out', 'b', 'loop_back'),
      tangledEdge('e', 'out', 'f', 'in'),
      tangledEdge('f', 'out', 'g', 'in'),
      tangledEdge('g', 'out', 'h', 'in'),
      tangledEdge('f', 'out', 'e', 'loop_back'),
      tangledEdge('h', 'out', 'g', 'loop_back'),
      tangledEdge('i', 'out', 'j', 'in'),
      tangledEdge('i', 'out', 'k', 'in'),
      tangledEdge('j', 'out', 'i', 'loop_back'),
      tangledEdge('k', 'out', 'i', 'loop_back')
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Config-form shapes (?workflow=config): an array that a scalar field points at
  // (`x-item-ref`), a two-field array, and read-only items.
  const switchSchema = {
    type: 'object',
    properties: {
      branches: {
        type: 'array',
        title: 'Branches',
        description: 'Matched in order. Each branch adds an output on the node.',
        items: {
          type: 'object',
          title: 'branch',
          properties: {
            name: { type: 'string', title: 'Name' },
            value: { type: 'string', title: 'Value' }
          }
        }
      },
      default_branch: {
        type: 'string',
        title: 'Default branch',
        description: 'Branch to use when no value matches',
        'x-item-ref': { array: 'branches', key: 'name' }
      }
    }
  } as const;
  const switchNodeType: NodeMetadata = {
    node_type_id: 'switch_gateway',
    name: 'Switch Gateway',
    description: 'Routes on the value of an input',
    category: 'logic',
    version: '1.0.0',
    type: 'gateway',
    icon: 'mdi:call-split',
    inputs: [
      { id: 'value', name: 'Value', type: 'input', dataType: 'mixed', required: true },
      { id: 'default_branch', name: 'Default branch', type: 'input', dataType: 'string' },
      { id: 'trigger', name: 'Trigger', type: 'input', dataType: 'trigger' }
    ],
    outputs: [{ id: 'trigger', name: 'Trigger', type: 'output', dataType: 'trigger' }],
    configSchema: switchSchema as unknown as NodeMetadata['configSchema'],
    tags: []
  };
  const headersNodeType: NodeMetadata = {
    node_type_id: 'http_request',
    name: 'HTTP Request',
    description: 'Calls a URL',
    category: 'tools',
    version: '1.0.0',
    type: 'default',
    icon: 'mdi:web',
    inputs: [{ id: 'url', name: 'URL', type: 'input', dataType: 'string', required: true }],
    outputs: [{ id: 'body', name: 'Body', type: 'output', dataType: 'string' }],
    configSchema: {
      type: 'object',
      properties: {
        method: { type: 'string', title: 'Method', enum: ['GET', 'POST'], default: 'GET' },
        timeout: { type: 'integer', title: 'Timeout (s)', default: 30 },
        headers: {
          type: 'array',
          title: 'Headers',
          items: {
            type: 'object',
            title: 'Header',
            properties: {
              name: { type: 'string', title: 'Name' },
              value: { type: 'string', title: 'Value' }
            }
          }
        }
      }
    },
    tags: []
  };
  const ifElseNodeType: NodeMetadata = {
    node_type_id: 'if_else',
    name: 'If/Else',
    description: 'Routes on a comparison',
    category: 'logic',
    version: '1.0.0',
    type: 'gateway',
    icon: 'mdi:source-branch',
    inputs: [{ id: 'text', name: 'Text', type: 'input', dataType: 'string', required: true }],
    outputs: [],
    configSchema: {
      type: 'object',
      properties: {
        match_text: {
          type: 'string',
          title: 'Match text',
          description: 'The text to match against'
        },
        operator: {
          type: 'string',
          title: 'Operator',
          enum: ['equals', 'contains', 'starts_with'],
          default: 'equals'
        },
        instance_title: {
          type: 'string',
          title: 'Title',
          description: 'Overrides the node title.'
        },
        case_sensitive: {
          type: 'boolean',
          title: 'Case sensitive',
          description: 'Whether string comparisons are case sensitive',
          default: false
        },
        branches: {
          type: 'array',
          title: 'Branches',
          description: 'Set by this node',
          readOnly: true,
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', title: 'Name' },
              value: { type: 'string', title: 'Value' }
            }
          }
        }
      }
    },
    uiSchema: {
      type: 'VerticalLayout',
      elements: [
        { type: 'Control', scope: '#/properties/match_text' },
        { type: 'Control', scope: '#/properties/operator' },
        { type: 'Control', scope: '#/properties/case_sensitive' },
        { type: 'Control', scope: '#/properties/branches' },
        {
          type: 'Group',
          label: 'General',
          collapsible: true,
          defaultOpen: false,
          elements: [{ type: 'Control', scope: '#/properties/instance_title' }]
        }
      ]
    },
    tags: []
  };
  const configNodeTypes = [chatOutputNodeType, switchNodeType, headersNodeType, ifElseNodeType];
  const switchBranches = [
    { name: 'Default', value: 'default' },
    { name: 'Article', value: 'article' },
    { name: 'Page', value: 'page' }
  ];
  const configMeta = {
    schemaVersion: '1.0.0',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z'
  };
  const configWorkflow: Workflow = {
    id: 'test-workflow-config',
    name: 'Config Forms Workflow',
    description: 'Nodes with item refs, a two-field array and read-only items',
    nodes: [
      {
        id: 'switch_gateway.1',
        type: 'universalNode',
        position: { x: 0, y: 0 },
        data: {
          label: 'Switch Gateway',
          config: { branches: switchBranches, default_branch: 'default' },
          metadata: switchNodeType
        }
      },
      {
        id: 'switch_gateway.2',
        type: 'universalNode',
        position: { x: 500, y: 0 },
        data: {
          label: 'Switch (wired default)',
          config: { branches: switchBranches, default_branch: 'article' },
          metadata: switchNodeType
        }
      },
      {
        id: 'switch_gateway.3',
        type: 'universalNode',
        position: { x: 1000, y: 0 },
        data: {
          label: 'Switch (dangling default)',
          config: { branches: switchBranches, default_branch: 'gone' },
          metadata: switchNodeType
        }
      },
      {
        id: 'http_request.1',
        type: 'universalNode',
        position: { x: 0, y: 500 },
        data: {
          label: 'HTTP Request',
          config: {
            method: 'POST',
            timeout: 30,
            headers: [
              { name: 'Accept', value: 'application/json' },
              { name: 'X-Trace', value: 'on' }
            ]
          },
          metadata: headersNodeType
        }
      },
      {
        id: 'if_else.1',
        type: 'universalNode',
        position: { x: 500, y: 500 },
        data: {
          label: 'If/Else',
          config: {
            match_text: 'article',
            operator: 'equals',
            branches: [
              { name: 'True', value: 'true' },
              { name: 'False', value: 'false' }
            ]
          },
          metadata: ifElseNodeType
        }
      },
      {
        id: 'chat_output.1',
        type: 'universalNode',
        position: { x: 1000, y: 500 },
        data: { label: 'Chat Output', config: {}, metadata: chatOutputNodeType }
      }
    ],
    edges: [
      {
        id: 'edge-default-branch',
        source: 'chat_output.1',
        target: 'switch_gateway.2',
        sourceHandle: 'chat_output.1-output-message',
        targetHandle: 'switch_gateway.2-input-default_branch'
      }
    ],
    metadata: configMeta
  };

  // Bus variant (?workflow=bus): a drawn bus with a line source on four cards, taps,
  // a merge node plugged in by one cable, and a result put back on the bus.
  const busNodeType = (
    id: string,
    name: string,
    icon: string,
    inputs: Array<[string, string]>,
    outputs: Array<[string, string]>,
    dynamic = false
  ): NodeMetadata => ({
    node_type_id: id,
    name,
    description: name,
    category: 'processing',
    version: '1.0.0',
    type: 'default',
    icon,
    inputs: inputs.map(([port, label]) => ({
      id: port,
      name: label,
      type: 'input',
      dataType: 'string'
    })),
    outputs: outputs.map(([port, label]) => ({
      id: port,
      name: label,
      type: 'output',
      dataType: 'string'
    })),
    configSchema: {
      type: 'object',
      properties: dynamic
        ? {
            dynamicInputs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  label: { type: 'string' },
                  dataType: { type: 'string', default: 'string' }
                }
              }
            }
          }
        : {}
    }
  });
  const busNode = (
    id: string,
    position: [number, number],
    metadata: NodeMetadata,
    config: Record<string, unknown> = {}
  ) => ({
    id,
    type: 'universalNode',
    position: { x: position[0], y: position[1] },
    data: { label: metadata.name, config, metadata }
  });
  const busEdge = (source: string, output: string, target: string, input: string) => ({
    id: `${source}-${output}-${target}-${input}`,
    source,
    target,
    sourceHandle: `${source}-output-${output}`,
    targetHandle: `${target}-input-${input}`
  });
  const busWorkflow: Workflow = {
    id: 'test-workflow-bus',
    name: 'Bus Test Workflow',
    description: 'A drawn bus: line sources, taps, a plugged merge node and a result put back',
    nodes: [
      busNode(
        'read.1',
        [0, 0],
        busNodeType(
          'read',
          'Read article',
          'mdi:file-document-outline',
          [],
          [
            ['title', 'title'],
            ['body', 'body']
          ]
        )
      ),
      busNode(
        'user.1',
        [0, 200],
        busNodeType('user', 'Load user', 'mdi:account', [], [['author', 'author']])
      ),
      busNode(
        'tags.1',
        [0, 400],
        busNodeType('tags', 'Find tags', 'mdi:tag-multiple', [], [['tags', 'tags']])
      ),
      busNode(
        'merge.1',
        [600, -20],
        busNodeType('merge', 'Merge', 'mdi:call-merge', [], [['merged', 'merged']], true),
        {
          dynamicInputs: ['title', 'body', 'author', 'tags'].map((name) => ({
            name,
            label: name,
            dataType: 'string'
          }))
        }
      ),
      busNode(
        'email.1',
        [600, 340],
        busNodeType(
          'email',
          'Send email',
          'mdi:email-outline',
          [
            ['to', 'to'],
            ['subject', 'subject']
          ],
          []
        )
      ),
      busNode(
        'sum.1',
        [1040, -20],
        busNodeType(
          'sum',
          'Summarise',
          'mdi:text-short',
          [['content', 'content']],
          [['summary', 'summary']]
        )
      ),
      busNode(
        'save.1',
        [1040, 340],
        busNodeType(
          'save',
          'Save article',
          'mdi:content-save-outline',
          [
            ['article', 'article'],
            ['summary', 'summary']
          ],
          []
        )
      )
    ],
    edges: [
      busEdge('user.1', 'author', 'email.1', 'to'),
      busEdge('read.1', 'title', 'email.1', 'subject'),
      busEdge('read.1', 'title', 'merge.1', 'title'),
      busEdge('read.1', 'body', 'merge.1', 'body'),
      busEdge('user.1', 'author', 'merge.1', 'author'),
      busEdge('tags.1', 'tags', 'merge.1', 'tags'),
      busEdge('sum.1', 'summary', 'save.1', 'summary'),
      busEdge('merge.1', 'merged', 'sum.1', 'content'),
      busEdge('merge.1', 'merged', 'save.1', 'article')
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      buses: {
        article: {
          label: 'Article fields',
          path: [
            [420, -60],
            [420, 620],
            [960, 620],
            [960, 40]
          ],
          lines: {
            title: { from: 'read.1-output-title', to: ['email.1-input-subject'] },
            body: { from: 'read.1-output-body' },
            author: { from: 'user.1-output-author', to: ['email.1-input-to'] },
            tags: { from: 'tags.1-output-tags' },
            summary: { from: 'sum.1-output-summary', to: ['save.1-input-summary'] }
          },
          plugs: [
            {
              node: 'merge.1',
              inputs: {
                title: 'merge.1-input-title',
                body: 'merge.1-input-body',
                author: 'merge.1-input-author',
                tags: 'merge.1-input-tags'
              }
            }
          ]
        }
      }
    }
  };

  // Swimlanes (?workflow=swimlanes): a set of three lanes and a group box. The invoice card
  // is listed on the Sales lane and lies on the Finance lane.
  const step = (id: string, position: [number, number], name: string) =>
    busNode(
      id,
      position,
      busNodeType(id, name, 'mdi:circle-outline', [['in', 'in']], [['out', 'out']])
    );
  const swimlanesWorkflow: Workflow = {
    id: 'test-workflow-swimlanes',
    name: 'Swimlanes Workflow',
    nodes: [
      step('take.1', [160, 80], 'Take order'),
      step('pick.1', [480, 280], 'Pick items'),
      step('pack.1', [800, 280], 'Pack parcel'),
      step('invoice.1', [800, 480], 'Send invoice'),
      step('mail.1', [160, 760], 'Write to the customer')
    ],
    edges: [
      busEdge('take.1', 'out', 'pick.1', 'in'),
      busEdge('pick.1', 'out', 'pack.1', 'in'),
      busEdge('pack.1', 'out', 'invoice.1', 'in')
    ],
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z',
      swimlanes: {
        order: {
          label: 'Order handling',
          at: [0, 0],
          length: 1100,
          lanes: [
            { id: 'sales', label: 'Sales', size: 200, nodes: ['take.1', 'invoice.1'] },
            { id: 'warehouse', label: 'Warehouse', size: 200, nodes: ['pick.1', 'pack.1'] },
            { id: 'finance', label: 'Finance and accounting', size: 200, nodes: [] }
          ]
        },
        notify: {
          label: 'Notify',
          at: [0, 700],
          length: 560,
          lanes: [{ id: 'all', label: '', size: 200, nodes: ['mail.1'] }]
        }
      }
    }
  };

  // Bus start (?workflow=bus-start): the same cards before the bus is drawn. The merge node
  // states a config value for its first plug, the tags are a list and Read has a trigger.
  const busStartWorkflow: Workflow = {
    ...busWorkflow,
    id: 'test-workflow-bus-start',
    name: 'Bus Start Workflow',
    nodes: busWorkflow.nodes.map((node) => {
      const metadata = node.data.metadata;
      if (node.id === 'merge.1') {
        return {
          ...node,
          data: {
            ...node.data,
            config: {},
            metadata: {
              ...metadata,
              configSchema: {
                type: 'object',
                properties: {
                  ...metadata.configSchema?.properties,
                  output_mode: { type: 'string', title: 'Output mode', enum: ['array', 'object'] }
                }
              },
              extensions: { bus: { config: { output_mode: 'object' } } }
            }
          }
        };
      }
      const extra =
        node.id === 'read.1'
          ? [
              ...metadata.outputs,
              { id: 'done', name: 'done', type: 'output' as const, dataType: 'trigger' }
            ]
          : node.id === 'tags.1'
            ? metadata.outputs.map((port) => ({ ...port, dataType: 'array' }))
            : null;
      return extra
        ? { ...node, data: { ...node.data, metadata: { ...metadata, outputs: extra } } }
        : node;
    }),
    edges: busWorkflow.edges.filter((edge) => edge.source === 'merge.1'),
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-01-01T00:00:00Z'
    }
  };

  // Bus wires (?workflow=bus-wires): a bus with one wire on it, into the plugged Merge, and
  // the rest still plain, one of them a trigger. `bus-wires-two` has a second bus.
  const withPort = (
    node: (typeof busWorkflow.nodes)[number],
    side: 'inputs' | 'outputs',
    id: string
  ) => {
    const port = { id, name: id, type: side === 'inputs' ? 'input' : 'output' } as const;
    const metadata = node.data.metadata;
    return {
      ...node,
      data: {
        ...node.data,
        metadata: { ...metadata, [side]: [...metadata[side], { ...port, dataType: 'trigger' }] }
      }
    };
  };
  const busWiresWorkflow: Workflow = {
    ...busWorkflow,
    id: 'test-workflow-bus-wires',
    name: 'Bus Wires Workflow',
    nodes: busWorkflow.nodes.map((node) => {
      if (node.id === 'sum.1') return withPort(node, 'outputs', 'done');
      return node.id === 'save.1' ? withPort(node, 'inputs', 'go') : node;
    }),
    edges: [...busWorkflow.edges, busEdge('sum.1', 'done', 'save.1', 'go')],
    metadata: {
      ...busWorkflow.metadata,
      buses: {
        article: {
          ...busWorkflow.metadata.buses!.article,
          lines: { title: { from: 'read.1-output-title' } },
          plugs: [{ node: 'merge.1', inputs: { title: 'merge.1-input-title' } }]
        }
      }
    }
  };

  // Following a line: the same cards without a bus (`bus-plain`), and with a second bus that
  // carries Read's title too (`bus-shared`), beside one plain wire of it.
  const { buses: _buses, ...plainMetadata } = busWorkflow.metadata;
  const busPlainWorkflow: Workflow = { ...busWorkflow, metadata: plainMetadata };
  const busSharedWorkflow: Workflow = {
    ...busWorkflow,
    edges: [
      ...busWorkflow.edges,
      busEdge('read.1', 'title', 'save.1', 'article'),
      busEdge('read.1', 'title', 'sum.1', 'content')
    ],
    metadata: {
      ...busWorkflow.metadata,
      buses: {
        ...busWorkflow.metadata.buses,
        second: {
          label: 'Titles',
          path: [
            [480, 700],
            [900, 700]
          ],
          lines: { title: { from: 'read.1-output-title', to: ['save.1-input-article'] } }
        }
      }
    }
  };

  const workflows: Record<string, Workflow> = {
    'bus-plain': busPlainWorkflow,
    // Buses as a later version might store them: not a map.
    'bus-later': {
      ...busPlainWorkflow,
      metadata: { ...plainMetadata, buses: 'from a later version' as never }
    },
    'bus-shared': busSharedWorkflow,
    'bus-wires': busWiresWorkflow,
    'bus-wires-two': {
      ...busWiresWorkflow,
      metadata: {
        ...busWiresWorkflow.metadata,
        buses: {
          ...busWiresWorkflow.metadata.buses,
          second: {
            label: 'Second',
            path: [
              [420, 700],
              [960, 700]
            ]
          }
        }
      }
    },
    bus: busWorkflow,
    swimlanes: swimlanesWorkflow,
    'bus-start': busStartWorkflow,
    straight: straightWorkflow,
    tangled: tangledWorkflow,
    lanes: lanesWorkflow,
    inspector: inspectorWorkflow,
    config: configWorkflow,
    caption: captionWorkflow,
    notes: notesWorkflow,
    simple: simpleWorkflow,
    interface: interfaceWorkflow,
    doctor: doctorWorkflow,
    empty: emptyWorkflow,
    complex: complexWorkflow,
    disconnected: disconnectedWorkflow,
    // Not saved yet: the first save gives it its id.
    unsaved: { ...uuidWorkflow, id: '' },
    uuid: uuidWorkflow
  };

  // Performance variant: ?workflow=perf builds N default nodes chained via
  // trigger ports (default 500, override with ?count=N). Used by
  // tests/e2e/editor-performance.spec.ts.
  let perfCount = $derived(
    Math.min(5000, Math.max(1, Number($page.url.searchParams.get('count')) || 500))
  );
  // ?workflow=perf&bus=1 also draws a bus in the middle of the graph, where a
  // fitted view shows it: two cards feed it a data line, a third takes one.
  function withPerfBus(workflow: Workflow): Workflow {
    const ports: Record<string, 'output' | 'input'> = {
      'step-248': 'output',
      'step-249': 'output',
      'step-250': 'input'
    };
    const source = workflow.nodes.find((node) => node.id === 'step-248');
    if (!source) return workflow;
    const { x, y } = source.position;
    return {
      ...workflow,
      nodes: workflow.nodes.map((node) => {
        const side = ports[node.id];
        if (!side) return node;
        const metadata = node.data.metadata;
        const port = { id: 'value', name: 'value', type: side, dataType: 'string' } as const;
        return {
          ...node,
          data: {
            ...node.data,
            metadata:
              side === 'input'
                ? { ...metadata, inputs: [...metadata.inputs, port] }
                : { ...metadata, outputs: [...metadata.outputs, port] }
          }
        };
      }),
      edges: [...workflow.edges, busEdge('step-248', 'value', 'step-250', 'value')],
      metadata: {
        ...workflow.metadata!,
        buses: {
          article: {
            label: 'Perf bus',
            path: [
              [x, y + 220],
              [x + 1300, y + 220]
            ],
            lines: {
              first: { from: 'step-248-output-value', to: ['step-250-input-value'] },
              second: { from: 'step-249-output-value' }
            }
          }
        }
      }
    };
  }
  // ?workflow=perf&bus=4 draws four busy buses there instead: twelve lines each,
  // and a card that takes the first of them.
  function withPerfBuses(workflow: Workflow): Workflow {
    const step = (n: number) => `step-${n}`;
    const port = (side: 'input' | 'output') =>
      ({ id: 'value', name: 'value', type: side, dataType: 'string' }) as const;
    const origin = workflow.nodes.find((node) => node.id === step(248));
    if (!origin) return workflow;
    const { x, y } = origin.position;
    const buses = [0, 1, 2, 3].map((bus) => ({
      id: `perf${bus}`,
      sources: Array.from({ length: 12 }, (_, line) => step(200 + bus * 13 + line)),
      taker: step(200 + bus * 13 + 12)
    }));
    const sources = new Set(buses.flatMap((bus) => bus.sources));
    const takers = new Set(buses.map((bus) => bus.taker));
    return {
      ...workflow,
      nodes: workflow.nodes.map((node) => {
        const { metadata } = node.data;
        const ports = sources.has(node.id)
          ? { outputs: [...metadata.outputs, port('output')] }
          : takers.has(node.id)
            ? { inputs: [...metadata.inputs, port('input')] }
            : null;
        return ports
          ? { ...node, data: { ...node.data, metadata: { ...metadata, ...ports } } }
          : node;
      }),
      edges: [
        ...workflow.edges,
        ...buses.map((bus) => busEdge(bus.sources[0], 'value', bus.taker, 'value'))
      ],
      metadata: {
        ...workflow.metadata!,
        buses: Object.fromEntries(
          buses.map((bus, i) => [
            bus.id,
            {
              label: `Perf bus ${i + 1}`,
              path: [
                [x, y + 220 + i * 60],
                [x + 1300, y + 220 + i * 60]
              ] as Array<[number, number]>,
              lines: Object.fromEntries(
                bus.sources.map((source, line) => [
                  `l${line}`,
                  {
                    from: `${source}-output-value`,
                    ...(line === 0 && { to: [`${bus.taker}-input-value`] })
                  }
                ])
              )
            }
          ])
        )
      }
    };
  }
  let perfBus = $derived($page.url.searchParams.get('bus'));
  let baseWorkflow = $derived(
    workflowVariant === 'perf'
      ? (perfBus === '4'
          ? withPerfBuses
          : perfBus === '1'
            ? withPerfBus
            : (same: Workflow) => same)(createChainedTriggerWorkflow(perfCount, 'perf-chain'))
      : (workflows[workflowVariant] ?? simpleWorkflow)
  );
  // --- Playground settings, as a FlowDrop 2.7.0 backend sends them ---
  let playgroundVariant = $derived($page.url.searchParams.get('playground'));
  // ?dangling=1: one more wire, to a node that is not there, as broken saved data has it.
  let configOpen = $derived($page.url.searchParams.get('configOpen'));
  const refuseConfig = (node: WorkflowNode): boolean => {
    ((window as unknown as { __asked?: string[] }).__asked ??= []).push(node.id);
    return false;
  };
  const withoutPanels = (workflow: Workflow): Workflow => ({
    ...workflow,
    nodes: workflow.nodes.map((n) => ({
      ...n,
      data: { ...n.data, metadata: { ...n.data.metadata, configEdit: { hidePanel: true } } }
    }))
  });
  let selectedWorkflow = $derived.by((): Workflow => {
    if ($page.url.searchParams.get('dangling') !== '1') {
      return configOpen === 'hidden' ? withoutPanels(playgroundWorkflow) : playgroundWorkflow;
    }
    const dangling = { id: 'dangling', source: 'gone.1', target: 'gone.2' };
    return { ...playgroundWorkflow, edges: [...playgroundWorkflow.edges, dangling] };
  });
  let playgroundWorkflow = $derived.by((): Workflow => {
    if (
      playgroundVariant !== 'none' &&
      playgroundVariant !== 'turn' &&
      playgroundVariant !== 'form' &&
      playgroundVariant !== 'chatform' &&
      playgroundVariant !== 'chat'
    ) {
      return baseWorkflow;
    }
    const withSettings: Workflow = {
      ...baseWorkflow,
      playground: { chat: null, source: 'none' }
    };
    if (playgroundVariant === 'turn') {
      withSettings.interface = {
        inputs: [
          {
            id: 'message',
            dataType: 'string',
            bindings: [{ nodeId: 'node-output', portId: 'value' }],
            turn: 'message'
          }
        ]
      };
    }
    if (playgroundVariant === 'form') {
      withSettings.interface = {
        inputs: [
          {
            id: 'topic',
            dataType: 'string',
            bindings: [{ nodeId: 'node-input', portId: 'value' }],
            required: true
          }
        ]
      };
    }
    if (playgroundVariant === 'chat') {
      withSettings.interface = {
        inputs: [
          { id: 'msg', dataType: 'string', bindings: [{ nodeId: 'node-input', portId: 'value' }] }
        ]
      };
      withSettings.playground = {
        chat: {
          message: 'msg',
          history: null,
          session_id: null,
          message_id: null,
          replies: [{ node_id: 'node-output', port: 'value' }],
          sub_workflow_replies: false
        },
        source: 'settings'
      };
    }
    if (playgroundVariant === 'chatform') {
      withSettings.interface = {
        inputs: [
          { id: 'msg', dataType: 'string', bindings: [{ nodeId: 'node-input', portId: 'value' }] },
          {
            id: 'topic',
            dataType: 'string',
            bindings: [{ nodeId: 'node-input', portId: 'value' }],
            required: true
          }
        ]
      };
      withSettings.playground = {
        chat: {
          message: 'msg',
          history: null,
          session_id: null,
          message_id: null,
          replies: [{ node_id: 'node-output', port: 'value' }],
          sub_workflow_replies: false
        },
        source: 'settings'
      };
    }
    return withSettings;
  });
</script>

<svelte:head>
  <title>Editor E2E Test - FlowDrop</title>
</svelte:head>

<div class="editor-test-page" data-testid="editor-test">
  <div class="editor-test-page__status" data-testid="workflow-variant">
    Variant: {workflowVariant}
  </div>
  <App
    height="100%"
    width="100%"
    showNavbar={true}
    nodes={[
      ...testNodeTypes,
      ...(offerCaption ? [captionNodeType] : []),
      ...(workflowVariant === 'inspector' ? inspectorNodeTypes : []),
      ...(workflowVariant === 'config' ? configNodeTypes : [])
    ].map((type) =>
      configOpen === 'hidden' ? { ...type, configEdit: { hidePanel: true } } : type
    )}
    workflow={selectedWorkflow}
    theme={themeName}
    mode={editorMode}
    editorMode={editorTestMode}
    {testWhenLocked}
    {lock}
    {onLockAction}
    {endpointConfig}
    {features}
    {showToolbox}
    {contextMenu}
    {branding}
    {navbarActions}
    onBeforeConfigOpen={configOpen === 'never' ? refuseConfig : undefined}
    navbarEnd={showNavbarEnd ? navbarEndContent : undefined}
    {settingsCategories}
  />
  {#snippet navbarEndContent()}
    <span data-testid="navbar-end-test">Ada Lovelace</span>
  {/snippet}
</div>

<style>
  /* Fill the demo shell's main, not the viewport, so the page never scrolls: a
     scroll in the middle of Playwright's dragTo moves the drop. */
  .editor-test-page {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .editor-test-page__status {
    position: fixed;
    bottom: 0;
    right: 0;
    pointer-events: none;
    z-index: 9999;
    padding: 4px 8px;
    font-size: 11px;
    font-family: monospace;
    background: rgba(0, 0, 0, 0.7);
    color: #fff;
    border-radius: 4px;
  }
</style>
