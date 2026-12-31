/**
 * Node Swap utilities for FlowDrop
 *
 * Provides logic for swapping a workflow node with a different node type
 * while intelligently remapping compatible port connections.
 *
 * @module utils/nodeSwap
 */

import { defaultMessages } from '../messages/defaults.js';
import type { Messages } from '../messages/types.js';
import {
  DYNAMIC_PORT_KEYS,
  previewSwap,
  swappedArrays,
  type DropWhy,
  type SwapPortMapping
} from '../engine/core/swap.js';
import type { WorkflowNode, WorkflowEdge, NodeMetadata, NodePort } from '../types/index.js';
import type { WorkflowValidationResult } from './validation.js';
import { buildHandleId, extractPortId } from './handleIds.js';
import type { PortCompatibilityChecker } from './connections.js';
import { generateNodeId } from './nodeIds.js';

export { mapConfig } from '../engine/core/swap.js';

// =========================================================================
// Types
// =========================================================================

/**
 * Describes how a single port was remapped during a swap.
 */
export type PortMapping = SwapPortMapping;

/**
 * An edge that could not be remapped and will be dropped.
 */
export interface DroppedEdge {
  edge: WorkflowEdge;
  reason: string;
}

/**
 * Preview of what a node swap will do before it is executed.
 */
export interface SwapPreview {
  /** Edges that will be preserved with their rewritten versions */
  keptEdges: Array<{ edge: WorkflowEdge; newEdge: WorkflowEdge }>;
  /** Edges that will be removed */
  droppedEdges: DroppedEdge[];
  /** True if any connected edges will be lost */
  hasDataLoss: boolean;
  /** The new node ID that will be generated */
  newNodeId: string;
  /** Config keys carried over from the old node */
  configCarriedOver: string[];
  /** Config keys reset to defaults on the new node */
  configReset: string[];
  /**
   * Old-port → new-port resolution for every declared port on the old node,
   * not just the ones a connected edge happens to touch — an interface
   * binding can point at an exposed-but-unconnected port. Used to rewrite
   * `workflow.interface` bindings through the swap (see
   * `utils/workflowInterface.ts#rewriteInterfaceBindings`). A port the
   * cascade drops has no entry here.
   */
  portMappings: PortMapping[];
}

/**
 * Result of executing a node swap.
 */
export interface SwapResult {
  updatedNodes: WorkflowNode[];
  updatedEdges: WorkflowEdge[];
}

// =========================================================================
// Phase 2 — Override and Strategy Types
// =========================================================================

/** Quality annotation for how a port was matched. */
export type MatchQuality = 'id' | 'name' | 'type' | 'manual' | 'unmapped';

/** Manual override for a single port mapping. */
export interface PortMappingOverride {
  oldPortId: string;
  newPortId: string | null; // null = force-drop
  direction: 'input' | 'output';
}

/** Manual override for a single config mapping. */
export interface ConfigMappingOverride {
  key: string;
  action: 'carry' | 'reset' | 'set';
  value?: unknown; // required when action is "set"
}

/** Options bag for advanced swap functions. */
export interface SwapOptions {
  checker?: PortCompatibilityChecker | null;
  portOverrides?: PortMappingOverride[];
  configOverrides?: ConfigMappingOverride[];
  strategies?: SwapStrategy[];
}

/** Pluggable strategy passed per-call, not registered globally. */
export interface SwapStrategy {
  readonly id: string;
  readonly name: string;
  canHandle(ctx: SwapStrategyContext): boolean;
  mapPorts?(ctx: SwapStrategyContext): Record<string, string | null> | undefined;
  mapConfig?(
    ctx: SwapStrategyContext
  ): Record<string, { action: 'carry' | 'reset' | 'set'; value?: unknown }> | undefined;
}

/** Context passed to swap strategies. */
export interface SwapStrategyContext {
  oldNode: WorkflowNode;
  newMetadata: NodeMetadata;
  edges: WorkflowEdge[];
  allNodes: WorkflowNode[];
  checker: PortCompatibilityChecker | null;
}

/** Stable, data-only event context for swap hooks. */
export interface SwapEventContext {
  oldNode: WorkflowNode;
  newMetadata: NodeMetadata;
  preview: SwapPreview;
  portOverrides: PortMappingOverride[];
  configOverrides: ConfigMappingOverride[];
}

/** Error class for swap validation failures. */
export class SwapValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SwapValidationError';
  }
}

// =========================================================================
// Interactive State Types (internal to UI, not in public API)
// =========================================================================

/** Editable port mapping for the interactive mapping editor. */
export interface EditablePortMapping {
  oldPort: NodePort;
  edge: WorkflowEdge;
  direction: 'input' | 'output';
  selectedNewPortId: string | null;
  matchQuality: MatchQuality;
  autoSuggestedPortId: string | null;
  isOverridden: boolean;
}

/** Editable config mapping for the interactive mapping editor. */
export interface EditableConfigMapping {
  key: string;
  title: string;
  oldValue: unknown;
  newDefault: unknown;
  carryOver: boolean;
  autoCarryOver: boolean;
  /** false for nested objects/arrays — shown read-only and carried over as is */
  isFlat: boolean;
}

/** Full interactive swap state for the mapping editor. */
export interface InteractiveSwapState {
  oldNode: WorkflowNode;
  newMetadata: NodeMetadata;
  newNodeId: string;
  portMappings: EditablePortMapping[];
  configMappings: EditableConfigMapping[];
  availableNewInputs: NodePort[];
  availableNewOutputs: NodePort[];
  /** What the automatic matching maps, ports without a connection included. */
  autoPortMappings: PortMapping[];
  /**
   * Edges of the old node that get no row: their port is not one its type
   * states (a dynamic port). The swap removes them.
   */
  lostEdges: WorkflowEdge[];
}

/**
 * Dynamic port keys of a node config that hold a value and so are dropped by a
 * swap. Empty arrays, empty objects, null and undefined do not count.
 */
export function droppedDynamicPortKeys(config: Record<string, unknown> | undefined): string[] {
  if (!config) return [];
  return [...DYNAMIC_PORT_KEYS].filter((key) => {
    const value = config[key];
    if (value === null || value === undefined) return false;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === 'object') return Object.keys(value).length > 0;
    return true;
  });
}

// =========================================================================
// Semver comparison
// =========================================================================

/**
 * Compare two semver-like version strings.
 * Returns positive if a > b, negative if a < b, 0 if equal.
 *
 * Handles pre-release tags: "2.0.0-beta" < "2.0.0"
 */
export function compareSemver(a: string, b: string): number {
  // Split off pre-release tag
  const [aCore, aPre] = a.split('-', 2);
  const [bCore, bPre] = b.split('-', 2);

  const aParts = aCore.split('.').map(Number);
  const bParts = bCore.split('.').map(Number);

  const maxLen = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLen; i++) {
    const av = aParts[i] ?? 0;
    const bv = bParts[i] ?? 0;
    if (av !== bv) return av - bv;
  }

  // Core versions are equal — pre-release < release
  if (aPre && !bPre) return -1;
  if (!aPre && bPre) return 1;

  // Both have pre-release or neither — compare lexicographically
  if (aPre && bPre) return aPre.localeCompare(bPre);

  return 0;
}

// =========================================================================
// Swap execution
// =========================================================================

/**
 * Resolve the port metadata for an edge endpoint on a given node.
 */
function resolvePort(
  node: WorkflowNode,
  handleId: string | undefined,
  direction: 'input' | 'output'
): NodePort | null {
  if (!handleId) return null;
  const portId = extractPortId(handleId);
  if (!portId) return null;

  const ports = direction === 'input' ? node.data.metadata.inputs : node.data.metadata.outputs;

  return ports.find((p) => p.id === portId) ?? null;
}

// =========================================================================
// Swap preview computation
// =========================================================================

/**
 * Compute a preview of what will happen when swapping oldNode with newMetadata.
 *
 * This does NOT mutate anything — it returns a preview that can be displayed
 * to the user for confirmation before executing the swap.
 *
 * Thin wrapper over {@link computeSwapPreviewWithOptions} — with no strategies
 * or overrides the cascade reduces to the built-in exact matching, so both
 * entry points share one implementation.
 */
export function computeSwapPreview(
  oldNode: WorkflowNode,
  newMetadata: NodeMetadata,
  edges: WorkflowEdge[],
  allNodes: WorkflowNode[],
  checker: PortCompatibilityChecker | null = null
): SwapPreview {
  return computeSwapPreviewWithOptions(oldNode, newMetadata, edges, allNodes, { checker });
}

/**
 * Execute a node swap using a previously computed preview.
 *
 * Returns new nodes and edges arrays ready for `workflowActions.batchUpdate()`.
 */
export function executeSwap(
  oldNode: WorkflowNode,
  newMetadata: NodeMetadata,
  preview: SwapPreview,
  allNodes: WorkflowNode[],
  allEdges: WorkflowEdge[]
): SwapResult {
  const { nodes, edges } = swappedArrays({
    oldNode,
    newType: newMetadata,
    preview,
    nodes: allNodes,
    edges: allEdges
  });
  return { updatedNodes: nodes, updatedEdges: edges };
}

// =========================================================================
// Version upgrade detection
// =========================================================================

/**
 * Check if a newer version of the same node type is available.
 *
 * Compares the node's embedded metadata.version against the same-ID entry
 * in the available nodes list (API returns only the latest version).
 *
 * @returns The newer NodeMetadata if an upgrade is available, null otherwise
 */
export function getVersionUpgrade(
  currentMetadata: NodeMetadata,
  allNodeTypes: NodeMetadata[]
): NodeMetadata | null {
  const available = allNodeTypes.find((n) => n.node_type_id === currentMetadata.node_type_id);
  if (!available) return null;

  // Backends may omit the version (FlowDrop for Drupal sends none); without
  // both there is nothing to compare, so no upgrade is offered.
  const availableVersion: unknown = available.version;
  const currentVersion: unknown = currentMetadata.version;
  if (typeof availableVersion !== 'string' || typeof currentVersion !== 'string') return null;
  if (availableVersion === '' || currentVersion === '') return null;

  if (compareSemver(availableVersion, currentVersion) > 0) {
    return available;
  }

  return null;
}

// =========================================================================
// Phase 2 — Advanced Swap Functions
// =========================================================================

/**
 * Determine the MatchQuality for how a port was matched.
 */
function classifyMatch(oldPort: NodePort, matchedPort: NodePort | null): MatchQuality {
  if (!matchedPort) return 'unmapped';
  if (matchedPort.id === oldPort.id) return 'id';
  if (matchedPort.name.toLowerCase() === oldPort.name.toLowerCase()) return 'name';
  return 'type';
}

/** A preview's reason for a dropped wire, as the swap panel words it. */
function droppedReason(dropped: DropWhy, newMetadata: NodeMetadata): string {
  switch (dropped.why) {
    case 'manual':
      return 'Manually dropped';
    case 'strategy':
      return 'Dropped by strategy';
    case 'unknown-port':
      return 'Port not found on original node';
    case 'no-match':
      return `No matching ${dropped.direction} port for "${dropped.portId}" on "${newMetadata.name}"`;
  }
}

/**
 * Compute a swap preview with full options support (strategies, overrides).
 *
 * Resolution order:
 * 1. Check strategies — first canHandle() match wins for mapPorts()/mapConfig()
 * 2. Fall through to built-in exact matching (ID, then name) for ports not covered by strategy
 * 3. Apply portOverrides on top (highest priority — user's manual overrides)
 * 4. Same cascade for config
 */
export function computeSwapPreviewWithOptions(
  oldNode: WorkflowNode,
  newMetadata: NodeMetadata,
  edges: WorkflowEdge[],
  allNodes: WorkflowNode[],
  options: SwapOptions
): SwapPreview {
  const preview = previewSwap<WorkflowNode, WorkflowEdge, NodeMetadata>({
    oldNode,
    oldType: oldNode.data.metadata,
    newType: newMetadata,
    newNodeId: generateNodeId(newMetadata.node_type_id, allNodes),
    edges,
    allNodes,
    options
  });
  return {
    ...preview,
    droppedEdges: preview.droppedEdges.map((dropped) => ({
      edge: dropped.edge,
      reason: droppedReason(dropped, newMetadata)
    }))
  };
}

/**
 * Compute interactive state for the mapping editor UI.
 *
 * Returns EditablePortMapping and EditableConfigMapping entries
 * with match quality annotations and isFlat flags.
 */
export function computeInteractiveState(
  oldNode: WorkflowNode,
  newMetadata: NodeMetadata,
  edges: WorkflowEdge[],
  allNodes: WorkflowNode[],
  options: SwapOptions = {}
): InteractiveSwapState {
  const oldNodeId = oldNode.id;
  const newNodeId = generateNodeId(newMetadata.node_type_id, allNodes);

  const connectedEdges = edges.filter((e) => e.source === oldNodeId || e.target === oldNodeId);

  // Compute the base preview to get auto-matched ports
  const preview = computeSwapPreviewWithOptions(oldNode, newMetadata, edges, allNodes, options);

  // Build a map from edge id → new port id for kept edges
  const keptEdgePortMap = new Map<string, string>();
  for (const { edge, newEdge } of preview.keptEdges) {
    const isSource = edge.source === oldNodeId;
    const handle = isSource ? newEdge.sourceHandle : newEdge.targetHandle;
    const portId = extractPortId(handle ?? undefined);
    if (portId) keptEdgePortMap.set(edge.id, portId);
  }

  // Build port mappings
  const portMappings: EditablePortMapping[] = [];
  for (const edge of connectedEdges) {
    const isSource = edge.source === oldNodeId;
    const direction: 'input' | 'output' = isSource ? 'output' : 'input';
    const handleId = isSource ? edge.sourceHandle : edge.targetHandle;

    const oldPort = resolvePort(oldNode, handleId, direction);
    if (!oldPort) continue;

    const matchedPortId = keptEdgePortMap.get(edge.id) ?? null;
    const newPorts = direction === 'input' ? newMetadata.inputs : newMetadata.outputs;
    const matchedPort = matchedPortId
      ? (newPorts.find((p) => p.id === matchedPortId) ?? null)
      : null;

    const matchQuality = classifyMatch(oldPort, matchedPort);

    portMappings.push({
      oldPort,
      edge,
      direction,
      selectedNewPortId: matchedPortId,
      matchQuality,
      autoSuggestedPortId: matchedPortId,
      isOverridden: false
    });
  }

  // Build config mappings
  const configMappings: EditableConfigMapping[] = [];
  const newSchema = newMetadata.configSchema;
  if (newSchema?.properties) {
    for (const [key, prop] of Object.entries(newSchema.properties)) {
      if (DYNAMIC_PORT_KEYS.has(key)) continue;

      const oldValue = oldNode.data.config[key];
      const schemaDefault = prop?.default;
      const providedDefault = newMetadata.config?.[key];
      const newDefault = providedDefault !== undefined ? providedDefault : schemaDefault;

      const hasOldValue = key in oldNode.data.config;
      const isFlat = !hasOldValue || isPrimitive(oldValue);

      configMappings.push({
        key,
        title: prop?.title ?? key,
        oldValue,
        newDefault,
        carryOver: hasOldValue && isFlat,
        autoCarryOver: hasOldValue && isFlat,
        isFlat
      });
    }
  }

  return {
    oldNode,
    newMetadata,
    newNodeId,
    portMappings,
    configMappings,
    availableNewInputs: [...newMetadata.inputs],
    availableNewOutputs: [...newMetadata.outputs],
    autoPortMappings: preview.portMappings,
    lostEdges: connectedEdges.filter((edge) => !portMappings.some((m) => m.edge === edge))
  };
}

/** Check if a value is a primitive (string, number, boolean, null, undefined). */
function isPrimitive(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const t = typeof value;
  return t === 'string' || t === 'number' || t === 'boolean';
}

/**
 * Convert user-edited InteractiveSwapState back into a SwapPreview
 * for executeSwap(). Pure function, no side effects.
 */
export function buildSwapPreviewFromState(
  state: InteractiveSwapState,
  allEdges: WorkflowEdge[]
): SwapPreview {
  const keptEdges: SwapPreview['keptEdges'] = [];
  const droppedEdges: SwapPreview['droppedEdges'] = [];

  for (const mapping of state.portMappings) {
    if (!mapping.selectedNewPortId) {
      droppedEdges.push({
        edge: mapping.edge,
        reason:
          mapping.matchQuality === 'unmapped'
            ? `No compatible ${mapping.direction} port found on "${state.newMetadata.name}"`
            : 'Manually dropped'
      });
      continue;
    }

    const isSource = mapping.edge.source === state.oldNode.id;
    const newHandleId = buildHandleId(
      state.newNodeId,
      mapping.direction,
      mapping.selectedNewPortId
    );
    const newEdge: WorkflowEdge = { ...mapping.edge };

    if (isSource) {
      newEdge.source = state.newNodeId;
      newEdge.sourceHandle = newHandleId;
    } else {
      newEdge.target = state.newNodeId;
      newEdge.targetHandle = newHandleId;
    }

    keptEdges.push({ edge: mapping.edge, newEdge });
  }

  const reviewed = new Set(state.portMappings.map((mapping) => mapping.edge.id));
  for (const edge of allEdges) {
    const connected = edge.source === state.oldNode.id || edge.target === state.oldNode.id;
    if (connected && !reviewed.has(edge.id)) {
      droppedEdges.push({ edge, reason: 'Port not found on original node' });
    }
  }

  // Build config lists from interactive state
  const configCarriedOver: string[] = [];
  const configReset: string[] = [];

  for (const cm of state.configMappings) {
    // Complex values (objects, arrays) are always carried over as they are;
    // the panel offers no default for them.
    if (cm.carryOver || !cm.isFlat) {
      configCarriedOver.push(cm.key);
    } else {
      configReset.push(cm.key);
    }
  }

  // Port mappings for what follows a port and not an edge (interface bindings,
  // bus lines): the person's choice for the ports they saw, and the automatic
  // one for the rest, where it does not take a port they gave to another.
  const portMappings: PortMapping[] = [];
  for (const mapping of state.portMappings) {
    if (!mapping.selectedNewPortId) continue;
    portMappings.push({
      oldHandleId: buildHandleId(state.oldNode.id, mapping.direction, mapping.oldPort.id),
      newHandleId: buildHandleId(state.newNodeId, mapping.direction, mapping.selectedNewPortId),
      oldPortId: mapping.oldPort.id,
      newPortId: mapping.selectedNewPortId,
      direction: mapping.direction
    });
  }
  const seen = new Set(state.portMappings.map((m) => `${m.direction}:${m.oldPort.id}`));
  const claimed = new Set(portMappings.map((m) => `${m.direction}:${m.newPortId}`));
  for (const mapping of state.autoPortMappings) {
    if (seen.has(`${mapping.direction}:${mapping.oldPortId}`)) continue;
    if (claimed.has(`${mapping.direction}:${mapping.newPortId}`)) continue;
    portMappings.push(mapping);
  }

  return {
    keptEdges,
    droppedEdges,
    hasDataLoss: droppedEdges.length > 0,
    newNodeId: state.newNodeId,
    configCarriedOver,
    configReset,
    portMappings
  };
}

/**
 * Headless one-shot swap with full validation.
 *
 * Guardrails:
 * - Validates oldNode.id exists in allNodes
 * - Validates format compatibility if newMetadata.formats is set
 * - Computes preview → executes → validates → returns result
 * - Throws SwapValidationError on invalid input
 */
export function performSwap(
  oldNode: WorkflowNode,
  newMetadata: NodeMetadata,
  allNodes: WorkflowNode[],
  allEdges: WorkflowEdge[],
  options?: SwapOptions
): SwapResult {
  // Validate oldNode exists
  const exists = allNodes.some((n) => n.id === oldNode.id);
  if (!exists) {
    throw new SwapValidationError(`Node "${oldNode.id}" not found in the workflow`);
  }

  // Compute preview
  const preview = options
    ? computeSwapPreviewWithOptions(oldNode, newMetadata, allEdges, allNodes, options)
    : computeSwapPreview(oldNode, newMetadata, allEdges, allNodes, null);

  // Execute
  const result = executeSwap(oldNode, newMetadata, preview, allNodes, allEdges);

  // Post-swap validation
  const validation = validateSwapResult(result);
  if (!validation.valid) {
    throw new SwapValidationError(`Post-swap validation failed: ${validation.error}`);
  }

  return result;
}

/**
 * Validate a swap result for structural integrity.
 *
 * Checks:
 * - No dangling edge references (every edge source/target exists in nodes)
 * - No duplicate node IDs
 * - No duplicate edge IDs
 */
export function validateSwapResult(
  result: SwapResult,
  messages: Messages = defaultMessages
): WorkflowValidationResult {
  // Also for `results.map(validateSwapResult)`, which hands over an index.
  const texts = messages?.swap ?? defaultMessages.swap;
  const nodeIds = new Set<string>();
  for (const node of result.updatedNodes) {
    if (nodeIds.has(node.id)) {
      return { valid: false, error: texts.duplicateStep({ id: node.id }) };
    }
    nodeIds.add(node.id);
  }

  const edgeIds = new Set<string>();
  for (const edge of result.updatedEdges) {
    if (edgeIds.has(edge.id)) {
      return { valid: false, error: texts.duplicateWire({ id: edge.id }) };
    }
    edgeIds.add(edge.id);

    if (!nodeIds.has(edge.source)) {
      return {
        valid: false,
        error: texts.wireWithoutStart({ id: edge.id, at: edge.source })
      };
    }
    if (!nodeIds.has(edge.target)) {
      return {
        valid: false,
        error: texts.wireWithoutEnd({ id: edge.id, at: edge.target })
      };
    }
  }

  return { valid: true };
}
