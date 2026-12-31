/**
 * The workflow as core reads it: plain data, with only the members a rule
 * needs. Everything else is carried through untouched. The editor's `Workflow`
 * fits these shapes, and core functions give back the type they were given.
 *
 * @module engine/core/types
 */

export interface CorePort {
  id: string;
  name: string;
  type: string;
  dataType: string;
}

export interface CoreNodeType {
  node_type_id: string;
  name: string;
  version?: string;
  inputs?: CorePort[];
  outputs?: CorePort[];
  configSchema?: { properties?: object };
  config?: Record<string, unknown>;
  can?: { add?: boolean };
}

export interface CoreNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  deletable?: boolean;
  data: {
    label?: string;
    config?: Record<string, unknown>;
    /** A copy of the node type, or in a stored ("slim") node only its id and version. */
    metadata?: Partial<CoreNodeType>;
    extensions?: object;
  };
}

export interface CoreEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface CoreInterfaceEntry {
  id: string;
  bindings: { nodeId: string; portId: string }[];
  turn?: string;
  meta?: Record<string, unknown>;
}

export interface CoreInterface {
  inputs?: CoreInterfaceEntry[];
  outputs?: CoreInterfaceEntry[];
}

export interface CoreChat {
  message: string | null;
  history: { input: string; limit: number } | null;
  session_id: string | null;
  message_id: string | null;
  replies: { node_id: string; port: string }[];
  sub_workflow_replies: boolean;
}

export interface CorePlayground {
  chat: CoreChat | null;
  resolved?: unknown;
  source?: unknown;
}

export interface CoreWorkflow {
  nodes: CoreNode[];
  edges: CoreEdge[];
  interface?: CoreInterface;
  playground?: CorePlayground;
  metadata?: object;
}

/** How one port of a swapped node maps onto the new node. */
export interface CorePortMapping {
  oldPortId: string;
  newPortId: string;
  direction: 'input' | 'output';
}
