/** A small workflow for the engine tests, with full or slim (stored) nodes. */

import type { NodeMetadata, Workflow, WorkflowNode } from '$lib/types/index.js';

const port = (type: 'input' | 'output', id: string) => ({
  id,
  name: id,
  type,
  dataType: 'string'
});

export function nodeType(
  id: string,
  inputs: string[],
  outputs: string[],
  extra: Partial<NodeMetadata> = {}
): NodeMetadata {
  return {
    node_type_id: id,
    name: id[0].toUpperCase() + id.slice(1),
    description: '',
    category: 'ai',
    version: '1.0.0',
    inputs: inputs.map((entry) => port('input', entry)),
    outputs: outputs.map((entry) => port('output', entry)),
    ...extra
  };
}

export const NODE_TYPES: NodeMetadata[] = [
  nodeType('reader', [], ['title']),
  nodeType('text', ['prompt'], ['answer'], {
    configSchema: { type: 'object', properties: { model: { type: 'string', default: 'small' } } }
  }),
  nodeType('writer', ['prompt'], ['answer', 'log'], {
    version: '2.0.0',
    configSchema: { type: 'object', properties: { model: { type: 'string', default: 'large' } } }
  }),
  nodeType('locked', ['prompt'], ['answer'], { can: { add: false } }),
  nodeType('sink', ['subject'], [])
];

export function node(id: string, x: number, slim = false): WorkflowNode {
  const type = NODE_TYPES.find((entry) => entry.node_type_id === id.split('.')[0])!;
  const metadata = slim
    ? ({ node_type_id: type.node_type_id, version: type.version } as NodeMetadata)
    : type;
  return {
    id,
    type: 'universalNode',
    position: { x, y: 0 },
    data: { label: type.name, config: {}, metadata }
  };
}

const wire = (id: string, from: string, out: string, to: string, into: string) => ({
  id,
  source: from,
  sourceHandle: `${from}-output-${out}`,
  target: to,
  targetHandle: `${to}-input-${into}`
});

/**
 * reader.1 → text.1 → sink.1, with text.1 in a lane, both outputs on a bus,
 * text.1's answer on the interface and as a chat reply.
 */
export function workflow(slim = false): Workflow {
  return {
    id: 'engine',
    name: 'Engine',
    nodes: [node('reader.1', 0, slim), node('text.1', 400, slim), node('sink.1', 800, slim)],
    edges: [
      wire('e1', 'reader.1', 'title', 'text.1', 'prompt'),
      wire('e2', 'text.1', 'answer', 'sink.1', 'subject')
    ],
    interface: {
      outputs: [
        { id: 'answer', dataType: 'string', bindings: [{ nodeId: 'text.1', portId: 'answer' }] }
      ]
    },
    playground: {
      chat: {
        message: null,
        history: null,
        session_id: null,
        message_id: null,
        replies: [{ node_id: 'text.1', port: 'answer' }],
        sub_workflow_replies: false
      }
    },
    metadata: {
      schemaVersion: '1.0.0',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      swimlanes: {
        team: {
          at: [0, 0],
          length: 1200,
          lanes: [{ id: 'work', label: 'Work', size: 400, nodes: ['text.1'] }]
        }
      },
      buses: {
        fields: {
          path: [
            [200, 200],
            [700, 200]
          ],
          lines: { answer: { from: 'text.1-output-answer', to: ['sink.1-input-subject'] } }
        }
      }
    }
  };
}

export function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}
