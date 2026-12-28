/**
 * Built-in Node Components Registration
 * Registers all default FlowDrop node components with the registry.
 *
 * This module is automatically loaded when the library initializes,
 * ensuring all built-in node types are available without user action.
 */

import {
  type NodeComponentRegistration,
  type NodeComponentProps
} from './nodeComponentRegistry.js';
import type { Component } from 'svelte';
import { FLOWDROP_SOURCE } from './builtinNodeTypes.js';
import WorkflowNode from '../components/nodes/WorkflowNode.svelte';
import SimpleNode from '../components/nodes/SimpleNode.svelte';
import SquareNode from '../components/nodes/SquareNode.svelte';
import AtomNode from '../components/nodes/AtomNode.svelte';
import ToolNode from '../components/nodes/ToolNode.svelte';
import GatewayNode from '../components/nodes/GatewayNode.svelte';
import NotesNode from '../components/nodes/NotesNode.svelte';
import CaptionNode from '../components/nodes/CaptionNode.svelte';
import TerminalNode from '../components/nodes/TerminalNode.svelte';
import IdeaNode from '../components/nodes/IdeaNode.svelte';

// Pure type metadata + resolution helpers are re-exported for backward
// compatibility — they now live in a component-free module so that
// type-only consumers (e.g. utils/nodeTypes.ts, reachable from `core`) do
// not statically pull in the node components below.
export {
  FLOWDROP_SOURCE,
  BUILTIN_TYPE_ALIASES,
  BUILTIN_NODE_TYPES,
  resolveBuiltinAlias,
  isBuiltinType,
  getBuiltinTypes
} from './builtinNodeTypes.js';
export type { BuiltinNodeType } from './builtinNodeTypes.js';

/**
 * Built-in FlowDrop node component registrations, built at call time.
 *
 * The node components import the instance store, which imports this module, so
 * the graph has a cycle. A list built while this module loads can capture a
 * component before its module has run: Vite's dev prebundle (esbuild) did that
 * to `WorkflowNode`, and every `default` node rendered as an empty 0x0 card
 * (#67). Built when an instance is created, every component is there.
 */
export function createBuiltinNodeComponents(): NodeComponentRegistration[] {
  return [
    {
      type: 'workflowNode',
      displayName: 'Default (Standard)',
      description: 'Full card with its inputs and outputs',
      component: WorkflowNode,
      icon: 'mdi:vector-square',
      category: 'visual',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'md'
    },
    {
      type: 'simple',
      displayName: 'Simple (Compact Layout)',
      description: 'Compact card with header, icon and description',
      component: SimpleNode,
      icon: 'mdi:card-outline',
      category: 'visual',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'md'
    },
    {
      type: 'square',
      displayName: 'Square (Minimal Icon)',
      description: 'Small square with only an icon',
      component: SquareNode,
      icon: 'mdi:square',
      category: 'visual',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'sm'
    },
    {
      type: 'atom',
      displayName: 'Atom (Minimal Value/Transform)',
      description: 'Label only, for constants and inline transforms',
      component: AtomNode,
      icon: 'mdi:circle-small',
      category: 'visual',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'sm'
    },
    {
      type: 'tool',
      displayName: 'Tool (Agent Tool)',
      description: 'Tool for an agent, with its tool details',
      component: ToolNode as Component<NodeComponentProps>,
      icon: 'mdi:tools',
      category: 'functional',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-left',
      statusSize: 'sm'
    },
    {
      type: 'gateway',
      displayName: 'Gateway (Branching)',
      description: 'Branches the flow over several outputs',
      component: GatewayNode,
      icon: 'mdi:source-branch',
      category: 'functional',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'md'
    },
    {
      type: 'note',
      displayName: 'Note (Sticky Note)',
      description: 'Documentation note with markdown support',
      component: NotesNode,
      icon: 'mdi:note-text',
      category: 'layout',
      source: FLOWDROP_SOURCE,
      statusPosition: 'bottom-right',
      statusSize: 'sm'
    },
    {
      type: 'caption',
      displayName: 'Caption',
      description: 'Short high-contrast text that names or marks what is near it',
      component: CaptionNode,
      icon: 'mdi:format-title',
      category: 'layout',
      source: FLOWDROP_SOURCE,
      statusPosition: 'bottom-right',
      statusSize: 'sm',
      editsInPlace: true
    },
    {
      type: 'terminal',
      displayName: 'Terminal (Start/End/Exit)',
      description: 'Circle for the start, end or exit of a workflow',
      component: TerminalNode,
      icon: 'mdi:circle-double',
      category: 'functional',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'sm'
    },
    {
      type: 'idea',
      displayName: 'Idea (Conceptual Flow)',
      description: 'Idea for conceptual, BPMN-like diagrams',
      component: IdeaNode,
      icon: 'mdi:lightbulb-outline',
      category: 'layout',
      source: FLOWDROP_SOURCE,
      statusPosition: 'top-right',
      statusSize: 'sm'
    }
  ];
}

/**
 * Built-in FlowDrop node component registrations.
 *
 * @deprecated Built while this module loads, so under a bundler that orders the
 * import cycle differently (Vite dev) an entry can lack its component. Use
 * {@link createBuiltinNodeComponents}.
 */
export const BUILTIN_NODE_COMPONENTS: NodeComponentRegistration[] = createBuiltinNodeComponents();
