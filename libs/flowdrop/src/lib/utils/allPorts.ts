/**
 * A node's ports as they stand: what its type declares and what its config
 * adds. Apart from `ProximityConnectHelper`, so that reading ports pulls in no
 * id generator.
 *
 * @module utils/allPorts
 */

import type {
  AtomUIConfig,
  DynamicPort,
  NodePort,
  WorkflowNode as WorkflowNodeType
} from '../types/index.js';
import { dynamicPortToNodePort } from '../types/index.js';

/**
 * Get ALL ports (static + dynamic + gateway branches) for a node.
 *
 * Only reads `type` and `data`, so callers can pass a full node or a lighter
 * slice (e.g. a renderer that has metadata + config but no position/measured).
 */
export function getAllPorts(
  node: Pick<WorkflowNodeType, 'type' | 'data'>,
  direction: 'input' | 'output'
): NodePort[] {
  // Static ports from metadata
  let staticPorts: NodePort[] =
    direction === 'output'
      ? (node.data?.metadata?.outputs ?? [])
      : (node.data?.metadata?.inputs ?? []);

  // Atom value-type binding: the bound output port's dataType follows a config
  // field (e.g. Constant's `valueType`), so connection validation matches the
  // type the user actually picked. Derived on read — never stored redundantly.
  if (direction === 'output') {
    const atom = node.data?.metadata?.extensions?.ui?.atom as AtomUIConfig | undefined;
    const boundType = atom?.valueTypeKey
      ? (node.data?.config?.[atom.valueTypeKey] as string | undefined)
      : undefined;
    if (boundType) {
      const portId = atom?.outputPortId ?? staticPorts[0]?.id;
      staticPorts = staticPorts.map((p) => (p.id === portId ? { ...p, dataType: boundType } : p));
    }
  }

  // Dynamic ports from config
  const dynamicKey = direction === 'output' ? 'dynamicOutputs' : 'dynamicInputs';
  const rawDynamic = (node.data?.config?.[dynamicKey] as DynamicPort[] | undefined) ?? [];
  const dynamicPorts: NodePort[] = rawDynamic.map((p) => dynamicPortToNodePort(p, direction));

  // Gateway branches (output only, dataType = 'trigger')
  if (direction === 'output') {
    const branches = node.data?.config?.branches as Array<{ name: string }> | undefined;
    const nodeType = node.data?.metadata?.type || node.type;
    if (nodeType === 'gateway' && branches?.length) {
      const branchPorts: NodePort[] = branches
        .filter((b) => !staticPorts.some((sp) => sp.id === b.name))
        .map((b) => ({
          id: b.name,
          name: b.name,
          type: 'output' as const,
          dataType: 'trigger'
        }));
      return [...staticPorts, ...dynamicPorts, ...branchPorts];
    }
  }

  return [...staticPorts, ...dynamicPorts];
}
