/**
 * Demo workflow: a drawn bus, with something left to try for each thing a bus
 * can do. The note on the canvas says what.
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

const NOTE = `# Try the bus

**Look**
- Point at a wire on the bus: its line lights up. Click to keep it lit, Esc to let go.
- The button beside the zoom controls switches between the bus and plain wires.

**Change**
- **Put on bus:** right-click the plain wire from *Fetch customer* to *Write email*.
- **Drop an output:** drag *Date/Time* of *Now* onto the bus.
- **Take a line:** drag an input of *Save raw order* onto the bus.
- **Plug in:** drag the grip of *Second report* to the bus. It gets one input per line.
- **Not allowed:** the wires from *New order?* are triggers, and only data goes on a bus.

**Arrange**
- **Tidy up** keeps the bus where it is. **Auto layout** draws it anew.

**Console**
- \`bus\`
- \`bus put url_fetch.1:response on Order data\`
- \`bus create "Dates" with date_time.1:datetime\``;

export const demoBusWorkflow: Workflow = {
  id: 'demo-bus',
  name: 'Demo: Bus',
  description: 'A bus that carries order data to several nodes, with things to try on it',
  nodes: [
    card('notes', 1, 'Try the bus', [-780, 0], { content: NOTE, noteType: 'info' }),
    card('if_else', 1, 'New order?', [-400, 300], {
      branches: [
        { name: 'True', value: true },
        { name: 'False', value: false }
      ]
    }),
    card('url_fetch', 1, 'Fetch customer', [0, 0]),
    card('http_request', 1, 'Fetch order', [0, 460]),
    card('date_time', 1, 'Now', [0, 860]),
    card('data_mapper', 1, 'Build report', [640, 0], {
      dynamicInputs: [json('customer', 'Customer'), json('order', 'Order')],
      dynamicOutputs: result
    }),
    card('email_template_generator', 1, 'Write email', [640, 340]),
    card('save_to_file', 1, 'Save raw order', [640, 700]),
    card('data_mapper', 2, 'Second report', [640, 1100], {
      dynamicInputs: [],
      dynamicOutputs: result
    }),
    card('save_to_file', 2, 'Save report', [1120, 0]),
    card('user_notification', 1, 'Notify', [1120, 340])
  ],
  edges: [
    wire(['if_else.1', 'True'], ['url_fetch.1', 'trigger']),
    wire(['if_else.1', 'True'], ['http_request.1', 'trigger']),
    wire(['url_fetch.1', 'response'], ['data_mapper.1', 'customer']),
    wire(['http_request.1', 'json'], ['data_mapper.1', 'order']),
    wire(['http_request.1', 'json'], ['email_template_generator.1', 'order_data']),
    // Not on the bus yet, to be put on the bus.
    wire(['url_fetch.1', 'response'], ['email_template_generator.1', 'user_data']),
    wire(['data_mapper.1', 'result'], ['save_to_file.2', 'content']),
    wire(['email_template_generator.1', 'email_text'], ['user_notification.1', 'message'])
  ],
  metadata: {
    schemaVersion: '1.0.0',
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    buses: {
      order: {
        label: 'Order data',
        path: [
          [460, -40],
          [460, 1240]
        ],
        lines: {
          customer: { from: buildHandleId('url_fetch.1', 'output', 'response') },
          order: {
            from: buildHandleId('http_request.1', 'output', 'json'),
            to: [buildHandleId('email_template_generator.1', 'input', 'order_data')]
          }
        },
        plugs: [
          {
            node: 'data_mapper.1',
            inputs: {
              customer: buildHandleId('data_mapper.1', 'input', 'customer'),
              order: buildHandleId('data_mapper.1', 'input', 'order')
            }
          }
        ]
      }
    }
  }
};
