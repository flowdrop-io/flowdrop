/**
 * Demo workflow: drawn lanes around an order, with a bus running through them and
 * something left to try. The note on the canvas says what.
 */

import type { DynamicPort, Workflow, WorkflowEdge, WorkflowNode } from '../../lib/types/index.js';
import { buildHandleId } from '../../lib/utils/handleIds.js';
import { getNodeById } from './nodes.js';

function card(
  type: string,
  number: number,
  label: string,
  [x, y]: [number, number],
  config: Record<string, unknown> = {}
): WorkflowNode {
  const metadata = getNodeById(type);
  if (!metadata) throw new Error(`Unknown node type: ${type}`);
  return {
    id: `${type}.${number}`,
    type: 'universalNode',
    position: { x, y },
    deletable: true,
    data: { label, config: { ...metadata.config, ...config }, metadata }
  };
}

function wire([source, output]: [string, string], [target, input]: [string, string]): WorkflowEdge {
  return {
    id: `${source}-${output}-${target}-${input}`,
    source,
    target,
    sourceHandle: buildHandleId(source, 'output', output),
    targetHandle: buildHandleId(target, 'input', input)
  };
}

const json = (name: string, label: string): DynamicPort => ({
  name,
  label,
  dataType: 'json',
  required: false
});

const result = [json('result', 'Result')];

const NOTE = `# Try the lanes

Lanes are a drawing. They say who does what, and change nothing about how the workflow runs.

**Move**
- Drag *Save pick list* into *Finance*. The lane lists it now; no connection changes.
- Right-click a node and choose **Move to lane**.

**Change**
- Double-click a lane name to rename it. Drag the edge of a lane to resize it.
- Right-click a lane name: add, move or remove a lane.
- Pick **Lanes** in the toolbox and draw around *New order?* and *Now*.

**Arrange**
- **Tidy up** keeps every node in its lane. The bus moves with the lanes.

**Console**
- \`lanes\`
- \`lanes put save_to_file.1 in Finance\`
- \`lanes set "Before the order" with "Checks": if_else.1; "Clock": date_time.1\``;

export const demoSwimlanesWorkflow: Workflow = {
  id: 'demo-swimlanes',
  name: 'Demo: Swimlanes',
  description: 'An order handled by sales, the warehouse and finance, drawn as lanes',
  nodes: [
    card('notes', 1, 'Try the lanes', [-820, 0], { content: NOTE, noteType: 'info' }),
    card('if_else', 1, 'New order?', [-400, 80], {
      branches: [
        { name: 'True', value: true },
        { name: 'False', value: false }
      ]
    }),
    card('date_time', 1, 'Now', [-400, 800]),
    card('http_request', 1, 'Fetch order', [160, 60]),
    card('url_fetch', 1, 'Fetch billing data', [160, 800]),
    card('data_mapper', 1, 'Pick list', [640, 520], {
      dynamicInputs: [json('order', 'Order'), json('billing', 'Billing')],
      dynamicOutputs: result
    }),
    card('save_to_file', 1, 'Save pick list', [1100, 460]),
    card('email_template_generator', 1, 'Write invoice', [640, 800]),
    card('save_to_file', 2, 'File invoice', [1100, 800]),
    card('email_template_generator', 2, 'Write shipping mail', [640, 1260]),
    card('user_notification', 1, 'Send shipping mail', [1100, 1260]),
    card('url_fetch', 2, 'Fetch address', [160, 1260])
  ],
  edges: [
    wire(['http_request.1', 'json'], ['data_mapper.1', 'order']),
    wire(['url_fetch.1', 'response'], ['data_mapper.1', 'billing']),
    wire(['http_request.1', 'json'], ['email_template_generator.1', 'order_data']),
    wire(['data_mapper.1', 'result'], ['save_to_file.1', 'content']),
    wire(['email_template_generator.1', 'email_text'], ['save_to_file.2', 'content']),
    wire(['url_fetch.2', 'response'], ['email_template_generator.2', 'user_data']),
    wire(['email_template_generator.2', 'email_text'], ['user_notification.1', 'message'])
  ],
  metadata: {
    schemaVersion: '1.0.0',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    swimlanes: {
      order: {
        label: 'Order handling',
        at: [0, 0],
        length: 1440,
        lanes: [
          { id: 'sales', label: 'Sales', size: 400, nodes: ['http_request.1'] },
          {
            id: 'warehouse',
            label: 'Warehouse',
            size: 340,
            nodes: ['data_mapper.1', 'save_to_file.1']
          },
          {
            id: 'finance',
            label: 'Finance',
            size: 340,
            nodes: ['url_fetch.1', 'email_template_generator.1', 'save_to_file.2']
          }
        ]
      },
      notify: {
        label: 'Tell the customer',
        at: [0, 1200],
        length: 1440,
        lanes: [
          {
            id: 'all',
            label: '',
            size: 340,
            nodes: ['url_fetch.2', 'email_template_generator.2', 'user_notification.1']
          }
        ]
      }
    },
    buses: {
      data: {
        label: 'Order data',
        path: [
          [520, 80],
          [520, 1040]
        ],
        lines: {
          order: {
            from: buildHandleId('http_request.1', 'output', 'json'),
            to: [buildHandleId('email_template_generator.1', 'input', 'order_data')]
          },
          billing: { from: buildHandleId('url_fetch.1', 'output', 'response') }
        },
        plugs: [
          {
            node: 'data_mapper.1',
            inputs: {
              order: buildHandleId('data_mapper.1', 'input', 'order'),
              billing: buildHandleId('data_mapper.1', 'input', 'billing')
            }
          }
        ]
      }
    }
  }
};
