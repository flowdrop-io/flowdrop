/**
 * Swapping a node for one of another type: which wires, settings and public
 * bindings follow to the new node.
 *
 * @module engine/core/swap
 */

import { buildHandleId, extractPortId } from '../../utils/handleIds.js';
import { rewriteInterfaceBindings } from './interface.js';
import { generateNodeId, generateUnnamedNodeId } from './nodeIds.js';
import { rewritePlaygroundReplies } from './playground.js';
import type {
  CoreEdge,
  CoreNode,
  CoreNodeType,
  CorePort,
  CorePortMapping,
  CoreWorkflow
} from './types.js';

/** Describes how a single port was remapped during a swap. */
export interface SwapPortMapping extends CorePortMapping {
  oldHandleId: string;
  newHandleId: string;
}

/** Why a port, and with it a wire, does not follow. Hosts put it into words. */
export type DropWhy =
  | { why: 'manual' | 'strategy' | 'unknown-port' }
  | { why: 'no-match'; portId: string; direction: 'input' | 'output' };

export interface CorePortOverride {
  oldPortId: string;
  newPortId: string | null; // null = force-drop
  direction: 'input' | 'output';
}

export interface CoreConfigOverride {
  key: string;
  action: 'carry' | 'reset' | 'set';
  value?: unknown;
}

export interface CoreStrategy<Context> {
  canHandle(ctx: Context): boolean;
  mapPorts?(ctx: Context): Record<string, string | null> | undefined;
  mapConfig?(
    ctx: Context
  ): Record<string, { action: 'carry' | 'reset' | 'set'; value?: unknown }> | undefined;
}

export interface CoreChecker {
  areDataTypesCompatible(source: string, target: string): boolean;
}

export interface CoreStrategyContext<N, E, T> {
  oldNode: N;
  newMetadata: T;
  edges: E[];
  allNodes: N[];
  checker: CoreChecker | null;
}

export interface CoreSwapOptions<N, E, T> {
  checker?: CoreChecker | null;
  portOverrides?: CorePortOverride[];
  configOverrides?: CoreConfigOverride[];
  strategies?: CoreStrategy<CoreStrategyContext<N, E, T>>[];
}

export interface CoreSwapPreview<E> {
  keptEdges: Array<{ edge: E; newEdge: E }>;
  droppedEdges: Array<{ edge: E } & DropWhy>;
  hasDataLoss: boolean;
  newNodeId: string;
  configCarriedOver: string[];
  configReset: string[];
  portMappings: SwapPortMapping[];
}

/** Dynamic port keys that are never carried over. */
export const DYNAMIC_PORT_KEYS: ReadonlySet<string> = new Set([
  'dynamicInputs',
  'dynamicOutputs',
  'branches'
]);

/**
 * Map config values from an old node to a new node's schema.
 *
 * - Keys present in both old config and new schema: carry over the old value
 * - Keys only in the new schema: use the schema default or newDefaults
 * - Keys only in the old config: discarded
 * - Dynamic port keys (dynamicInputs, dynamicOutputs, branches): never carried over
 */
export function mapConfig(
  oldConfig: Record<string, unknown>,
  newConfigSchema: CoreNodeType['configSchema'],
  newDefaults: Record<string, unknown> = {}
): { config: Record<string, unknown>; carriedOver: string[]; reset: string[] } {
  const properties = newConfigSchema?.properties as
    | Record<string, { default?: unknown } | undefined>
    | undefined;
  if (!properties) {
    return { config: {}, carriedOver: [], reset: [] };
  }

  const config: Record<string, unknown> = {};
  const carriedOver: string[] = [];
  const reset: string[] = [];

  for (const key of Object.keys(properties)) {
    if (DYNAMIC_PORT_KEYS.has(key)) continue;

    const schemaDefault = properties[key]?.default;
    const providedDefault = newDefaults[key];

    if (key in oldConfig) {
      config[key] = oldConfig[key];
      carriedOver.push(key);
    } else {
      config[key] = providedDefault !== undefined ? providedDefault : schemaDefault;
      reset.push(key);
    }
  }

  return { config, carriedOver, reset };
}

type PortResolution = { port: CorePort } | ({ port: null } & DropWhy);

/**
 * The port of the new node that takes over from an old port: the same id, else
 * the same name (case-insensitive), with a compatible data type either way.
 *
 * There is deliberately no "first compatible data type" fallback: it silently
 * rewired edges to the wrong port (e.g. a `text` edge landing on
 * `assistant_message`). Without a match the edge is dropped and reported.
 */
function findMatchingPort(
  oldPort: CorePort,
  newPorts: CorePort[],
  usedPortIds: Set<string>,
  checker: CoreChecker | null
): CorePort | null {
  const available = newPorts.filter((p) => p.type === oldPort.type && !usedPortIds.has(p.id));

  const isCompatible = (a: CorePort, b: CorePort): boolean => {
    if (!checker) return a.dataType === b.dataType;
    // Check both directions since the port role (input vs output) matters
    if (oldPort.type === 'input') {
      // Old port is input → old dataType was the target; check any source can feed into new port
      return checker.areDataTypesCompatible(a.dataType, b.dataType);
    }
    return checker.areDataTypesCompatible(b.dataType, a.dataType);
  };

  const idMatch = available.find((p) => p.id === oldPort.id && isCompatible(oldPort, p));
  if (idMatch) return idMatch;

  const oldNameLower = oldPort.name.toLowerCase();
  const nameMatch = available.find(
    (p) => p.name.toLowerCase() === oldNameLower && isCompatible(oldPort, p)
  );
  return nameMatch ?? null;
}

/**
 * What a swap would do, without doing it.
 *
 * Resolution order per port: a manual override, then the first strategy that
 * takes the swap, then the built-in matching. Config follows the same order.
 *
 * `newNodeId` and the old node's type are the caller's to say: a node may carry
 * only a type id, so its ports are not always on the node.
 */
export function previewSwap<N extends CoreNode, E extends CoreEdge, T extends CoreNodeType>(args: {
  oldNode: N;
  oldType: Partial<CoreNodeType> | undefined;
  newType: T;
  newNodeId: string;
  edges: E[];
  allNodes: N[];
  options?: CoreSwapOptions<N, E, T>;
}): CoreSwapPreview<E> {
  const { oldNode, oldType, newType, newNodeId, edges, allNodes, options = {} } = args;
  const checker = options.checker ?? null;
  const oldNodeId = oldNode.id;
  const oldConfig = oldNode.data.config ?? {};
  const oldPortsOf = (direction: 'input' | 'output') =>
    (direction === 'input' ? oldType?.inputs : oldType?.outputs) ?? [];
  const newPortsOf = (direction: 'input' | 'output') =>
    (direction === 'input' ? newType.inputs : newType.outputs) ?? [];

  const connectedEdges = edges.filter((e) => e.source === oldNodeId || e.target === oldNodeId);

  let strategyPortMap: Record<string, string | null> | undefined;
  let strategyConfigMap:
    | Record<string, { action: 'carry' | 'reset' | 'set'; value?: unknown }>
    | undefined;

  if (options.strategies?.length) {
    const ctx = { oldNode, newMetadata: newType, edges, allNodes, checker };
    for (const strategy of options.strategies) {
      if (strategy.canHandle(ctx)) {
        strategyPortMap = strategy.mapPorts?.(ctx);
        strategyConfigMap = strategy.mapConfig?.(ctx);
        break; // first match wins
      }
    }
  }

  const portOverrideLookup = new Map<string, string | null>();
  for (const override of options.portOverrides ?? []) {
    portOverrideLookup.set(`${override.direction}:${override.oldPortId}`, override.newPortId);
  }

  // Ports on the new node claimed by a different old port
  const usedInputPortIds = new Set<string>();
  const usedOutputPortIds = new Set<string>();

  // Memoized old-port → new-port resolutions so every edge anchored on the
  // same old port maps to the same new port (multi-connection ports, fan-outs).
  const portResolutions = new Map<string, PortResolution>();

  const resolveNewPort = (
    oldPort: CorePort,
    direction: 'input' | 'output',
    usedPorts: Set<string>
  ): PortResolution => {
    const newPorts = newPortsOf(direction);

    const overrideKey = `${direction}:${oldPort.id}`;
    if (portOverrideLookup.has(overrideKey)) {
      const overrideNewPortId = portOverrideLookup.get(overrideKey);
      if (overrideNewPortId === null) return { port: null, why: 'manual' };
      const overridePort = newPorts.find((p) => p.id === overrideNewPortId);
      if (overridePort) return { port: overridePort };
    }

    if (strategyPortMap && oldPort.id in strategyPortMap) {
      const strategyNewPortId = strategyPortMap[oldPort.id];
      if (strategyNewPortId === null) return { port: null, why: 'strategy' };
      const strategyPort = newPorts.find((p) => p.id === strategyNewPortId);
      if (strategyPort && !usedPorts.has(strategyPort.id)) return { port: strategyPort };
    }

    const match = findMatchingPort(oldPort, newPorts, usedPorts, checker);
    if (!match) return { port: null, why: 'no-match', portId: oldPort.id, direction };
    return { port: match };
  };

  const resolveOnce = (oldPort: CorePort, direction: 'input' | 'output'): PortResolution => {
    const matchKey = `${direction}:${oldPort.id}`;
    let resolved = portResolutions.get(matchKey);
    if (!resolved) {
      const usedPorts = direction === 'input' ? usedInputPortIds : usedOutputPortIds;
      resolved = resolveNewPort(oldPort, direction, usedPorts);
      portResolutions.set(matchKey, resolved);
      if (resolved.port) usedPorts.add(resolved.port.id);
    }
    return resolved;
  };

  const keptEdges: CoreSwapPreview<E>['keptEdges'] = [];
  const droppedEdges: CoreSwapPreview<E>['droppedEdges'] = [];

  for (const edge of connectedEdges) {
    const isSource = edge.source === oldNodeId;
    const direction: 'input' | 'output' = isSource ? 'output' : 'input';
    const handleId = isSource ? edge.sourceHandle : edge.targetHandle;
    const portId = handleId ? extractPortId(handleId) : null;

    const oldPort = portId ? oldPortsOf(direction).find((p) => p.id === portId) : undefined;
    if (!oldPort) {
      droppedEdges.push({ edge, why: 'unknown-port' });
      continue;
    }

    const resolved = resolveOnce(oldPort, direction);
    if (!resolved.port) {
      const { port: _port, ...why } = resolved;
      droppedEdges.push({ edge, ...why });
      continue;
    }

    const newHandleId = buildHandleId(newNodeId, direction, resolved.port.id);
    const newEdge: E = { ...edge };
    if (isSource) {
      newEdge.source = newNodeId;
      newEdge.sourceHandle = newHandleId;
    } else {
      newEdge.target = newNodeId;
      newEdge.targetHandle = newHandleId;
    }
    keptEdges.push({ edge, newEdge });
  }

  // Every declared port, not only the wired ones: an interface binding or a
  // bus line may name a port that has no edge.
  const portMappings: SwapPortMapping[] = [];
  for (const direction of ['input', 'output'] as const) {
    for (const oldPort of oldPortsOf(direction)) {
      const resolved = resolveOnce(oldPort, direction);
      if (resolved.port) {
        portMappings.push({
          oldHandleId: buildHandleId(oldNodeId, direction, oldPort.id),
          newHandleId: buildHandleId(newNodeId, direction, resolved.port.id),
          oldPortId: oldPort.id,
          newPortId: resolved.port.id,
          direction
        });
      }
    }
  }

  const { carriedOver, reset } = mapConfig(oldConfig, newType.configSchema, newType.config);
  const move = (key: string, from: string[], to: string[]) => {
    if (!to.includes(key)) to.push(key);
    const at = from.indexOf(key);
    if (at >= 0) from.splice(at, 1);
  };

  for (const [key, mapping] of Object.entries(strategyConfigMap ?? {})) {
    if (mapping.action === 'carry' && key in oldConfig) move(key, reset, carriedOver);
    else if (mapping.action === 'reset') move(key, carriedOver, reset);
  }

  // Manual config overrides have the last word
  for (const override of options.configOverrides ?? []) {
    if (override.action === 'carry' && override.key in oldConfig) {
      move(override.key, reset, carriedOver);
    } else if (override.action === 'reset') {
      move(override.key, carriedOver, reset);
    } else if (override.action === 'set') {
      move(override.key, reset, carriedOver);
    }
  }

  return {
    keptEdges,
    droppedEdges,
    hasDataLoss: droppedEdges.length > 0,
    newNodeId,
    configCarriedOver: carriedOver,
    configReset: reset,
    portMappings
  };
}

/** The nodes and edges a previewed swap leaves. */
export function swappedArrays<N extends CoreNode, E extends CoreEdge>(args: {
  oldNode: N;
  newType: CoreNodeType;
  /** What the new node keeps of its type; the whole type unless the old node was slim. */
  metadata?: Partial<CoreNodeType>;
  preview: {
    newNodeId: string;
    keptEdges: Array<{ edge: E; newEdge: E }>;
    droppedEdges: Array<{ edge: E }>;
    configReset: string[];
  };
  nodes: N[];
  edges: E[];
}): { nodes: N[]; edges: E[] } {
  const { oldNode, newType, metadata = newType, preview } = args;

  const { config } = mapConfig(oldNode.data.config ?? {}, newType.configSchema, newType.config);

  // A key the preview resets (for example "Use default" in the swap panel)
  // takes the new node type's default: its provided config first, then the
  // schema default. With neither, the key is left out, as for a fresh node.
  const properties = newType.configSchema?.properties as
    | Record<string, { default?: unknown } | undefined>
    | undefined;
  for (const key of preview.configReset) {
    if (!(key in config)) continue;
    const providedDefault = newType.config?.[key];
    const resolved = providedDefault !== undefined ? providedDefault : properties?.[key]?.default;
    if (resolved === undefined) {
      delete config[key];
    } else {
      config[key] = resolved;
    }
  }

  const newNode = {
    id: preview.newNodeId,
    type: 'universalNode',
    position: { ...oldNode.position },
    deletable: oldNode.deletable,
    data: {
      label: newType.name,
      config,
      metadata,
      extensions: { ...oldNode.data.extensions, swap: { previousNodeId: oldNode.id } }
    }
  } as CoreNode as N;

  const dropped = new Set(preview.droppedEdges.map((d) => d.edge.id));
  const kept = new Map(preview.keptEdges.map(({ edge, newEdge }) => [edge.id, newEdge]));

  return {
    // In the old node's place, so the order stays.
    nodes: args.nodes.map((node) => (node.id === oldNode.id ? newNode : node)),
    edges: args.edges
      .filter((edge) => !dropped.has(edge.id))
      .map((edge) => kept.get(edge.id) ?? edge)
  };
}

/** A node carrying no ports: a stored one, with only its type id. */
function isSlim(node: CoreNode): boolean {
  const metadata = node.data.metadata;
  return !Array.isArray(metadata?.inputs) && !Array.isArray(metadata?.outputs);
}

/**
 * A swap with the built-in matching. A full node is read by its own ports: its
 * wires were made against those, and the listed type may be a newer version. A
 * slim one has none, so its type is looked up.
 *
 * `stored` is for a workflow as it is saved: a slim node stays slim, and the new
 * id is not one the workflow still names. An editor needs the whole type on the
 * node, and what it tells people before the commands run counts on plain ids.
 */
export function planSwap<W extends CoreWorkflow, T extends CoreNodeType>(
  workflow: W,
  node: W['nodes'][number],
  newType: T,
  nodeTypes: readonly CoreNodeType[],
  { stored = false }: { stored?: boolean } = {}
): {
  nodes: W['nodes'];
  edges: W['edges'];
  preview: CoreSwapPreview<W['edges'][number]>;
} {
  const metadata = node.data.metadata;
  const slim = isSlim(node);
  const listed = slim
    ? nodeTypes.find((type) => type.node_type_id === metadata?.node_type_id)
    : undefined;
  const preview = previewSwap({
    oldNode: node,
    oldType: listed ?? metadata,
    newType,
    newNodeId: stored
      ? generateUnnamedNodeId(newType.node_type_id, workflow)
      : generateNodeId(newType.node_type_id, workflow.nodes),
    edges: workflow.edges,
    allNodes: workflow.nodes
  });
  const arrays = swappedArrays({
    oldNode: node,
    newType,
    metadata:
      slim && stored
        ? {
            node_type_id: newType.node_type_id,
            ...(newType.version !== undefined && { version: newType.version })
          }
        : newType,
    preview,
    nodes: workflow.nodes,
    edges: workflow.edges
  });
  return { ...arrays, preview };
}

/**
 * The workflow once a node has been swapped, given the arrays of the swap: the
 * interface bindings and Playground replies of the old node move along. Without
 * both ids only the arrays are replaced.
 */
export function followSwap<W extends CoreWorkflow>(
  previous: W,
  swap: {
    nodes: W['nodes'];
    edges: W['edges'];
    oldNodeId?: string;
    newNodeId?: string;
    portMappings?: ReadonlyArray<CorePortMapping>;
  }
): W {
  const { nodes, edges, oldNodeId, newNodeId, portMappings = [] } = swap;
  const next: W = { ...previous, nodes, edges };
  if (!oldNodeId || !newNodeId) return next;
  if (previous.interface !== undefined) {
    next.interface = rewriteInterfaceBindings(
      previous.interface,
      oldNodeId,
      newNodeId,
      portMappings
    );
  }
  if (previous.playground !== undefined) {
    next.playground = rewritePlaygroundReplies(
      previous.playground,
      oldNodeId,
      newNodeId,
      portMappings
    );
  }
  return next;
}
