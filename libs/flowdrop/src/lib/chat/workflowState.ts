/**
 * The workflow as the assistant is told about it.
 *
 * @module chat/workflowState
 */

import type { Workflow } from '../types/index.js';
import { describeBuses } from '../commands/busCommands.js';
import { describeLanes } from '../commands/laneCommands.js';
import { edgeBus, readBuses } from '../utils/bus/read.js';

export function assistantWorkflowState(workflow: Workflow) {
  const onBus = readBuses(workflow);
  const buses = describeBuses(workflow);
  const lanes = describeLanes(workflow);
  return {
    nodes: workflow.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      data: n.data,
      position: n.position
    })),
    edges: workflow.edges.map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle,
      target: e.target,
      targetHandle: e.targetHandle,
      ...edgeBus(e, onBus)
    })),
    // What the drawn buses carry; where they run is the editor's business.
    ...(buses.length > 0 && { buses }),
    // Which steps belong together; no sizes or places.
    ...(lanes && { lanes })
  };
}
