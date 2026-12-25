import { addBus, addBusLine } from '$lib/utils/bus/edits.js';
import { edgeBus, isCableEdge, readBuses } from '$lib/utils/bus/read.js';
import { buildHandleId } from '$lib/utils/handleIds.js';
import type {
  NodePort,
  NodeExtensions,
  Workflow,
  WorkflowBus,
  WorkflowEdge,
  WorkflowNode
} from '$lib/types/index.js';

export function port(
  id: string,
  type: 'input' | 'output',
  dataType = 'string',
  name = id
): NodePort {
  return { id, name, type, dataType };
}

export function node(
  id: string,
  options: {
    inputs?: string[];
    outputs?: (string | [string, string])[];
    dynamic?: boolean;
    extensions?: NodeExtensions;
    config?: Record<string, unknown>;
  } = {}
): WorkflowNode {
  return {
    id,
    type: 'universalNode',
    position: { x: 0, y: 0 },
    data: {
      label: id,
      config: options.config ?? {},
      metadata: {
        node_type_id: id,
        name: id,
        description: '',
        category: 'data',
        version: '1.0.0',
        inputs: (options.inputs ?? []).map((input) => port(input, 'input')),
        outputs: (options.outputs ?? []).map((output) =>
          typeof output === 'string' ? port(output, 'output') : port(output[0], 'output', output[1])
        ),
        ...(options.dynamic && {
          configSchema: { type: 'object', properties: { dynamicInputs: { type: 'array' } } }
        }),
        ...(options.extensions && { extensions: options.extensions })
      }
    }
  };
}

export function edge(
  source: string,
  out: string,
  target: string,
  input: string,
  data?: WorkflowEdge['data']
): WorkflowEdge {
  return {
    id: `${source}.${out}>${target}.${input}`,
    source,
    target,
    sourceHandle: buildHandleId(source, 'output', out),
    targetHandle: buildHandleId(target, 'input', input),
    ...(data && { data })
  };
}

/** The line of a bus an edge is drawn on, `line (cable)` in a cable, or null for a plain wire. */
export function drawnOn(document: Workflow, wire: WorkflowEdge): string | null {
  const buses = readBuses(document);
  const on = edgeBus(wire, buses);
  if (!on) return null;
  return isCableEdge(wire, buses.get(on.bus)!, document.nodes) ? `${on.line} (cable)` : on.line;
}

export function workflow(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[] = [],
  buses?: unknown
): Workflow {
  return {
    id: 'w',
    name: 'w',
    nodes,
    edges,
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
      ...(buses !== undefined && { buses: buses as Record<string, WorkflowBus> })
    }
  };
}

/** The sketch's nodes: ids with dots, one port name containing handle separators. */
export function sketch(): Workflow {
  return workflow([
    node('read.1', { outputs: ['title', 'body', 'a-input-b-output-c', ['go', 'trigger']] }),
    node('user.1', { outputs: ['author', ['lookup', 'tool']] }),
    node('merge.1', {
      outputs: ['merged'],
      dynamic: true,
      extensions: { bus: { config: { output_mode: 'object' } } }
    }),
    node('email.1', { inputs: ['to', 'subject', 'loop_back'], outputs: ['sent'] }),
    node('sum.1', { inputs: ['content'], outputs: ['summary'] })
  ]);
}

/** {@link sketch} with a bus carrying title, body and author. */
export function withBus(): Workflow {
  let result = addBus(sketch(), {
    busId: 'bus',
    label: 'Article fields',
    path: [
      [290, 30],
      [290, 450],
      [880, 450]
    ]
  });
  for (const [nodeId, portId] of [
    ['read.1', 'title'],
    ['read.1', 'body'],
    ['user.1', 'author']
  ]) {
    result = addBusLine(result, { busId: 'bus', nodeId, portId });
  }
  return result;
}
