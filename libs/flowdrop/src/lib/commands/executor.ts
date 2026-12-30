/**
 * Command Executor
 *
 * Executes parsed Command objects against a CommandContext,
 * dispatching mutations to the workflow store.
 *
 * @module commands/executor
 */

import type {
  Command,
  CommandContext,
  CommandResult,
  AddNodeResultData,
  GetConfigKeyResultData,
  GetConfigAllResultData,
  SetConfigResultData,
  InfoResultData,
  ListNodesResultData,
  ListEdgesResultData,
  ListTypesResultData,
  SearchTypesResultData,
  DescribeTypeResultData,
  TypeSummary,
  ConfigKeyDescription,
  PortDescription,
  HelpResultData,
  SwapNodeResultData,
  LayoutResultData
} from './types.js';
import {
  inspect as inspectLayout,
  beautify as beautifyLayout,
  formatBeautify,
  arrangeGraph,
  tidyGraph,
  formatSweep,
  applyProposalToNodes,
  applySweepToNodes,
  DEFAULT_LAYOUT_GAP_X,
  DEFAULT_LAYOUT_OPTIONS,
  BUS_CLEARANCE,
  LAYOUT_GRID,
  MAX_SWEEP_CARDS
} from '../layout/index.js';
import {
  arrangeLaneWorkflow,
  laneSizesChanged,
  formatLaneTidy,
  hasLanes,
  laneSetsOf,
  leavesRoom,
  tidyLaneWorkflow
} from './laneLayout.js';
import {
  andThen,
  clearOfLanes,
  executeLanesList,
  executeLanesRemove,
  executeLanesRename,
  executeMoveToLane,
  executeSetLanes,
  laneChanges,
  laneForNewCard,
  laneSizes,
  settleCards,
  tidyTarget,
  writeLaneChange
} from './laneCommands.js';
import { previewDrop, putInLane } from '../utils/swimlanes/cards.js';
import type { LayoutCard, LayoutMetrics, LayoutOptions, SweepResult } from '../layout/index.js';
import type { ConfigProperty, ConfigSchema, Branch, DynamicPort } from '../types/index.js';
import type {
  NodeMetadata,
  NodePort,
  Workflow,
  WorkflowNode,
  WorkflowEdge,
  WorkflowInterfaceEntry
} from '../types/index.js';
import { isDocumentChange } from '../chat/commandClassifier.js';
import { generateNodeId } from '../utils/nodeIds.js';
import { typeAdmitsNull } from '../utils/schemaType.js';
import { extractConfigDefaults } from '../utils/nodeIds.js';
import { computeAutoPosition } from './positioner.js';
import { buildHandleId, extractPortId } from '../utils/handleIds.js';
import { applyConnectionData } from '../utils/edgeStyling.js';
import { computeSwapPreview, executeSwap } from '../utils/nodeSwap.js';
import { offeredTypes } from '../utils/nodeOffer.js';
import { computeAutoLayout } from '../adapters/agentspec/autoLayout.js';
import { interfaceTagReserve } from '../utils/interfaceTags.js';
import { edgeBus, readBuses, storedBuses } from '../utils/bus/read.js';
import { storedSwimlanes } from '../utils/swimlanes/read.js';
import { isLaneTarget } from './validate.js';
import { normalizePlaygroundChat, withPlaygroundChat } from '../utils/playgroundChat.js';

import {
  toShortId,
  toShortTypeId,
  resolveNode,
  listCapped,
  nodeNotFoundMessage,
  typeNotFoundMessage,
  portNotFoundMessage,
  configKeys,
  parseConfigValue
} from './helpers.js';

export { toShortId, toShortTypeId, resolveNode };

import {
  executeInterfaceAdd,
  executeInterfaceBind,
  executeInterfaceExpose,
  executeInterfaceList,
  executeInterfaceMove,
  executeInterfacePull,
  executeInterfaceRemove,
  executeInterfaceRename,
  executeInterfaceSet
} from './interfaceCommands.js';
import {
  busOfOutput,
  executeBusCreate,
  executeBusDelete,
  executeBusList,
  executeBusPlug,
  executeBusPut,
  executeBusRename,
  executeBusTakeOff
} from './busCommands.js';
import { layoutGraphOf, redrawBuses } from './busPaths.js';
import { executePortsExposure, executePortsList, executePortsMove } from './portCommands.js';
import {
  executeDuplicateNode,
  executePlaygroundChat,
  executePlaygroundGet,
  executeWorkflowGet,
  executeWorkflowSet
} from './workflowCommands.js';

// ============================================================================
// Describing types (shared by list_types, search_types, describe_type, get_config)
// ============================================================================

function typeSummary(m: NodeMetadata): TypeSummary {
  const row: TypeSummary = {
    typeId: toShortTypeId(m.node_type_id),
    name: m.name,
    category: m.category
  };
  if (m.description) row.description = m.description;
  if (m.tags && m.tags.length > 0) row.tags = m.tags;
  if (m.marker) row.marker = m.marker;
  return row;
}

function describePort(p: NodePort): PortDescription {
  const out: PortDescription = { portId: p.id, name: p.name, dataType: p.dataType };
  if (p.required) out.required = true;
  if (p.description) out.description = p.description;
  return out;
}

/**
 * The allowed values of a config key, as a plain list plus titles.
 *
 * `enum` wins when present. Otherwise a `oneOf` (or `anyOf`) whose every entry
 * is `{ const, title? }` counts as the allowed values: the form already renders
 * that shape as a select, so the agent tools must treat it the same way. A
 * `oneOf` holding anything else (sub-schemas) says nothing about allowed values
 * and is ignored.
 */
function allowedValuesOf(
  property: ConfigProperty
): { values: unknown[]; labels?: Record<string, string> } | undefined {
  if (property.enum && property.enum.length > 0) return { values: property.enum };

  for (const alternatives of [property.oneOf, property.anyOf]) {
    if (!Array.isArray(alternatives) || alternatives.length === 0) continue;
    const isConst = (e: unknown): e is { const: unknown; title?: unknown } =>
      typeof e === 'object' && e !== null && 'const' in e;
    if (!alternatives.every(isConst)) continue;

    const labels: Record<string, string> = {};
    for (const entry of alternatives) {
      if (typeof entry.title === 'string' && entry.title) labels[String(entry.const)] = entry.title;
    }
    return {
      values: alternatives.map((e) => e.const),
      ...(Object.keys(labels).length > 0 ? { labels } : {})
    };
  }
  return undefined;
}

function describeConfigKey(
  key: string,
  property: ConfigProperty | undefined,
  required: boolean
): ConfigKeyDescription {
  const out: ConfigKeyDescription = { key };
  if (property) {
    // Host schemas may declare `type` as a JSON Schema array; keep it as sent.
    const type = property.type as unknown as string | string[] | undefined;
    if (type !== undefined) out.type = type;
    if (property.title) out.title = property.title;
    if (property.description) out.description = property.description;
    const allowed = allowedValuesOf(property);
    if (allowed) {
      out.enum = allowed.values;
      if (allowed.labels) out.enumTitles = allowed.labels;
    }
    if (property.default !== undefined) out.default = property.default;
  }
  if (required) out.required = true;
  return out;
}

function describeConfigSchema(schema: ConfigSchema | undefined): ConfigKeyDescription[] {
  if (!schema?.properties) return [];
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties).map(([key, property]) =>
    describeConfigKey(key, property, required.has(key))
  );
}

function describeType(m: NodeMetadata): DescribeTypeResultData {
  const out: DescribeTypeResultData = {
    ...typeSummary(m),
    inputs: (m.inputs ?? []).map(describePort),
    outputs: (m.outputs ?? []).map(describePort),
    config: describeConfigSchema(m.configSchema)
  };
  if (m.confirmation) out.confirmation = m.confirmation;
  if (m.palette) out.palette = m.palette;
  if (m.can) out.can = m.can;
  if (m.agent) out.agent = m.agent;
  return out;
}

// ============================================================================
// Command Handlers
// ============================================================================

/** The host said no (`can.add: false`); the server would refuse it too. */
function typeForbidden(type: NodeMetadata): CommandResult {
  return {
    ok: false,
    error: `Not allowed: the user may not add nodes of type ${toShortTypeId(type.node_type_id)}.`,
    code: 'FORBIDDEN'
  };
}

function executeAddNode(
  command: Extract<Command, { type: 'add_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const metadata = context.typeMap.get(command.nodeTypeId);
  if (!metadata) {
    return {
      ok: false,
      error: typeNotFoundMessage(command.nodeTypeId, context),
      code: 'NODE_TYPE_NOT_FOUND'
    };
  }
  if (metadata.can?.add === false) return typeForbidden(metadata);

  const lanes = hasLanes(workflow);
  // The lane is looked up first, so a wrong name adds nothing.
  const lane = command.lane === undefined ? undefined : laneForNewCard(workflow, command.lane);
  if (lane && !lane.ok) return lane.result;

  let position = command.position ?? computeAutoPosition(workflow.nodes);
  const nodeId = generateNodeId(metadata.node_type_id, workflow.nodes);
  const config = extractConfigDefaults(metadata.configSchema);

  const node: WorkflowNode = {
    id: nodeId,
    type: 'universalNode',
    position,
    deletable: true,
    data: {
      label: metadata.name,
      config,
      metadata
    }
  };

  const shortId = toShortId(nodeId);
  let said = `Added ${metadata.name} as ${shortId}`;
  let placed = '';
  if (!lanes) {
    context.dispatch.addNode(node);
  } else {
    if (!command.position && !lane) node.position = clearOfLanes(workflow, node, context);
    const added = { ...workflow, nodes: [...workflow.nodes, node] };
    const sizeOf = laneSizes(added, context);
    // A position in the lane asked for is kept: the card lands as if dropped there.
    const drop = command.position && {
      moves: [{ id: nodeId, at: command.position }],
      leadId: nodeId,
      sizeOf
    };
    const under = drop && previewDrop(added, drop)?.to;
    const inside =
      !!lane && under?.setId === lane.value.setId && under.laneId === lane.value.laneId;
    const next =
      lane && !inside
        ? putInLane(added, {
            nodeIds: [nodeId],
            setId: lane.value.setId,
            laneId: lane.value.laneId,
            sizeOf
          })
        : settleCards(added, [nodeId], context);
    position = next.nodes.find((entry) => entry.id === nodeId)!.position;
    if (lane && command.position) placed = placedElsewhere(command.position, position, inside);
    const changes = laneChanges(workflow, next);
    said = andThen(andThen(said, changes || 'It is in no lane.'), placed);
    // Lanes that did not change leave one new node, added as any other.
    if (next.metadata === added.metadata) context.dispatch.addNode({ ...node, position });
    else writeLaneChange(context, workflow, next);
  }

  const resultData: AddNodeResultData = {
    nodeId: shortId,
    type: command.nodeTypeId,
    label: metadata.name,
    position
  };

  return { ok: true, message: said, data: resultData };
}

/** Why a new card is not where it was asked to be, or nothing when it is. */
function placedElsewhere(
  asked: { x: number; y: number },
  got: { x: number; y: number },
  inside: boolean
): string {
  if (asked.x === got.x && asked.y === got.y) return '';
  const [from, to] = [`(${asked.x}, ${asked.y})`, `(${got.x}, ${got.y})`];
  return inside
    ? `There was no room at ${from}, so it was placed at ${to}.`
    : `The position ${from} is outside that lane, so it was placed in it at ${to}.`;
}

function executeDeleteNode(
  command: Extract<Command, { type: 'delete_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  context.dispatch.removeNode(node.id);

  return {
    ok: true,
    message: `Deleted node ${toShortId(node.id)}`
  };
}

function executeRenameNode(
  command: Extract<Command, { type: 'rename_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  context.dispatch.updateNode(node.id, {
    data: { ...node.data, label: command.label }
  });

  return {
    ok: true,
    message: `Renamed ${toShortId(node.id)} to "${command.label}"`
  };
}

/**
 * Validate a parsed config value against a ConfigProperty schema.
 * Returns an array of validation warnings (empty if valid or no schema).
 */
function validateConfigValue(
  key: string,
  value: unknown,
  property: ConfigProperty | undefined
): SetConfigResultData['warnings'] {
  if (!property) return [];

  const warnings: NonNullable<SetConfigResultData['warnings']> = [];

  // Enum validation (a oneOf of consts counts as an enum)
  const allowed = allowedValuesOf(property)?.values;
  if (allowed) {
    if (!allowed.includes(value)) {
      warnings.push({
        type: 'enum',
        message: `Value ${JSON.stringify(value)} is not in allowed values: ${allowed.map((v) => JSON.stringify(v)).join(', ')}`,
        allowedValues: allowed
      });
    }
  }

  // Type validation. `type` is a type word or a non-empty array of them (e.g.
  // ['string', 'boolean']). No usable type word (absent, or an empty array,
  // which the OpenAPI schema forbids) puts no constraint on the value, as in
  // the config form, where such a field takes any JSON value (R6.d).
  const declaredTypes = (
    Array.isArray(property.type) ? property.type : property.type ? [property.type] : []
  ).filter((t: unknown) => typeof t === 'string') as string[];
  if (declaredTypes.length > 0) {
    const actualType = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

    // `null` is a value like any other (R6.i): it fails `type` unless the type
    // lists `null`. A JSON object is typeof 'object', so it matches 'object'.
    // `integer` needs a whole number; any number matches `number`.
    const matches =
      value === null
        ? typeAdmitsNull(property.type)
        : declaredTypes.some(
            (t) =>
              t === actualType ||
              (t === 'integer' && typeof value === 'number' && Number.isInteger(value))
          );
    if (!matches) {
      warnings.push({
        type: 'type_mismatch',
        message: `Expected type ${declaredTypes.map((t) => `'${t}'`).join(' or ')} but got ${
          actualType === 'number' && declaredTypes.includes('integer')
            ? 'a non-integer number'
            : `'${actualType}'`
        }`,
        expectedType: declaredTypes.join('|'),
        actualType
      });
    }
  }

  return warnings;
}

function executeSetConfig(
  command: Extract<Command, { type: 'set_config' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const parsedValue = parseConfigValue(command.value);

  // Validate against configSchema if present
  const metadata = node.data.metadata;
  const configSchema = metadata?.configSchema;
  const property = configSchema?.properties?.[command.key];
  const warnings = validateConfigValue(command.key, parsedValue, property) ?? [];

  // A key the schema does not declare is stored anyway — hosts keep config
  // open — but the caller is told, with the keys that do exist, so an agent
  // that misspelt one finds out now rather than at run time. Silent when the
  // node has no schema at all: there is nothing to compare against.
  const declaredKeys = Object.keys(configSchema?.properties ?? {});
  if (!property && declaredKeys.length > 0) {
    warnings.push({
      type: 'unknown_key',
      message: `Key '${command.key}' is not in the config schema of ${toShortId(node.id)}. Declared keys: ${listCapped(declaredKeys)}`,
      knownKeys: declaredKeys
    });
  }

  // In strict mode, validation warnings become errors
  if (command.strict && warnings && warnings.length > 0) {
    const messages = warnings.map((w) => w.message).join('; ');
    return {
      ok: false,
      error: `Config validation failed for ${toShortId(node.id)}:${command.key}: ${messages}`,
      code: 'CONFIG_VALIDATION_ERROR'
    };
  }

  const updatedConfig = { ...node.data.config, [command.key]: parsedValue };

  context.dispatch.updateNode(node.id, {
    data: { ...node.data, config: updatedConfig }
  });

  const resultData: SetConfigResultData = {
    nodeId: toShortId(node.id),
    key: command.key,
    value: parsedValue,
    ...(warnings && warnings.length > 0 ? { warnings } : {})
  };

  const warningMsg =
    warnings && warnings.length > 0
      ? ` (warning: ${warnings.map((w) => w.message).join('; ')})`
      : '';

  return {
    ok: true,
    message: `Set ${toShortId(node.id)}:${command.key} = ${JSON.stringify(parsedValue)}${warningMsg}`,
    data: resultData
  };
}

function executeGetConfig(
  command: Extract<Command, { type: 'get_config' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const config = (node.data.config as Record<string, unknown> | undefined) ?? {};
  const schema = node.data.metadata?.configSchema;
  const shortId = toShortId(node.id);

  // No key: every value, and the schema that explains them.
  if (command.key === undefined) {
    const resultData: GetConfigAllResultData = {
      nodeId: shortId,
      values: config,
      schema: describeConfigSchema(schema)
    };
    const keys = Object.keys(config);
    return {
      ok: true,
      message:
        keys.length === 0
          ? `${shortId} has no config values set`
          : `${shortId} config: ${keys.map((k) => `${k} = ${JSON.stringify(config[k])}`).join(', ')}`,
      data: resultData
    };
  }

  const property = schema?.properties?.[command.key];
  if (!(command.key in config) && !property) {
    return {
      ok: false,
      error: `Config key not found: ${command.key} on ${shortId}. Keys: ${listCapped(configKeys(node))}.`,
      code: 'CONFIG_KEY_NOT_FOUND'
    };
  }

  const required = new Set(schema?.required ?? []).has(command.key);
  const resultData: GetConfigKeyResultData = {
    nodeId: shortId,
    key: command.key,
    value: config[command.key],
    ...(property ? { schema: describeConfigKey(command.key, property, required) } : {})
  };

  return {
    ok: true,
    message: `${shortId}:${command.key} = ${JSON.stringify(config[command.key])}`,
    data: resultData
  };
}

function executeInfo(
  command: Extract<Command, { type: 'info' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const metadata = node.data.metadata;
  const shortId = toShortId(node.id);

  const inputs = (metadata?.inputs ?? []).map((p) => ({
    portId: p.id,
    name: p.name,
    dataType: p.dataType
  }));

  const staticOutputs = (metadata?.outputs ?? []).map((p) => ({
    portId: p.id,
    name: p.name,
    dataType: p.dataType
  }));

  // Gateway nodes expose dynamic branch ports from config.branches
  const branchOutputs: typeof staticOutputs =
    metadata?.type === 'gateway'
      ? ((node.data.config?.branches as Branch[] | undefined) ?? []).map((b) => ({
          portId: b.name,
          name: b.name,
          dataType: 'trigger'
        }))
      : [];

  const outputs = [...staticOutputs, ...branchOutputs];

  // Build connected edges info
  const connectedEdges: InfoResultData['connectedEdges'] = [];
  for (const edge of workflow.edges) {
    if (edge.source === node.id) {
      connectedEdges.push({
        edgeId: edge.id,
        direction: 'outgoing',
        remoteNodeId: toShortId(edge.target),
        remotePort: extractPortId(edge.targetHandle) ?? '',
        localPort: extractPortId(edge.sourceHandle) ?? ''
      });
    } else if (edge.target === node.id) {
      connectedEdges.push({
        edgeId: edge.id,
        direction: 'incoming',
        remoteNodeId: toShortId(edge.source),
        remotePort: extractPortId(edge.sourceHandle) ?? '',
        localPort: extractPortId(edge.targetHandle) ?? ''
      });
    }
  }

  const resultData: InfoResultData = {
    nodeId: shortId,
    label: node.data.label ?? metadata?.name ?? '',
    type: metadata?.node_type_id ? toShortTypeId(metadata.node_type_id) : '',
    position: node.position,
    config: (node.data.config as Record<string, unknown>) ?? {},
    inputs,
    outputs,
    connectedEdges
  };

  return {
    ok: true,
    message: `Info for ${shortId}`,
    data: resultData
  };
}

// ============================================================================
// Connection Operations
// ============================================================================

/**
 * Find a port in a node's metadata by port ID, checking both inputs and outputs.
 * Returns the port and its direction.
 */
function findPort(
  node: WorkflowNode,
  portId: string,
  preferDirection?: 'output' | 'input'
): {
  port: { id: string; name: string; dataType: string };
  direction: 'input' | 'output';
} | null {
  const metadata = node.data?.metadata;
  const config = node.data?.config;
  if (!metadata && !config) return null;

  // Resolve an output port from static metadata or config-driven ports. The
  // latter are not in metadata.outputs: gateway branches live in config.branches
  // and user-defined handles live in config.dynamicOutputs (both keyed by name).
  const resolveOutput = (): { id: string; name: string; dataType: string } | null => {
    const meta = metadata?.outputs?.find((p) => p.id === portId);
    if (meta) return meta;
    const branch = (config?.branches as Branch[] | undefined)?.find((b) => b.name === portId);
    if (branch) return { id: portId, name: branch.label ?? portId, dataType: 'trigger' };
    const dynamic = (config?.dynamicOutputs as DynamicPort[] | undefined)?.find(
      (p) => p.name === portId
    );
    if (dynamic) return { id: portId, name: dynamic.label ?? portId, dataType: dynamic.dataType };
    return null;
  };

  // Resolve an input port from static metadata or config.dynamicInputs.
  const resolveInput = (): { id: string; name: string; dataType: string } | null => {
    const meta = metadata?.inputs?.find((p) => p.id === portId);
    if (meta) return meta;
    const dynamic = (config?.dynamicInputs as DynamicPort[] | undefined)?.find(
      (p) => p.name === portId
    );
    if (dynamic) return { id: portId, name: dynamic.label ?? portId, dataType: dynamic.dataType };
    return null;
  };

  const outputPort = resolveOutput();
  const inputPort = resolveInput();

  if (preferDirection === 'input') {
    if (inputPort) return { port: inputPort, direction: 'input' };
    if (outputPort) return { port: outputPort, direction: 'output' };
  } else {
    // Default and explicit 'output' both prefer the output port first.
    if (outputPort) return { port: outputPort, direction: 'output' };
    if (inputPort) return { port: inputPort, direction: 'input' };
  }

  return null;
}

function executeConnect(
  command: Extract<Command, { type: 'connect' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  // Resolve both nodes
  const sourceNode = resolveNode(command.sourceNodeId, workflow.nodes);
  if (!sourceNode) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.sourceNodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const targetNode = resolveNode(command.targetNodeId, workflow.nodes);
  if (!targetNode) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.targetNodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  // Look up ports in metadata to determine direction.
  // Since connections always flow output → input, prefer the output port on the
  // source node and the input port on the target node when the same port name
  // exists in both directions on a node.
  const sourcePortInfo = findPort(sourceNode, command.sourcePort, 'output');
  if (!sourcePortInfo) {
    return {
      ok: false,
      error: portNotFoundMessage(sourceNode, command.sourcePort, 'output'),
      code: 'PORT_NOT_FOUND'
    };
  }

  const targetPortInfo = findPort(targetNode, command.targetPort, 'input');
  if (!targetPortInfo) {
    return {
      ok: false,
      error: portNotFoundMessage(targetNode, command.targetPort, 'input'),
      code: 'PORT_NOT_FOUND'
    };
  }

  // Validate directions: source port must be output, target port must be input
  if (sourcePortInfo.direction !== 'output' || targetPortInfo.direction !== 'input') {
    // Check if they're reversed
    if (sourcePortInfo.direction === 'input' && targetPortInfo.direction === 'output') {
      return {
        ok: false,
        error: `Connection direction reversed: '${command.sourcePort}' is an input on ${toShortId(sourceNode.id)} and '${command.targetPort}' is an output on ${toShortId(targetNode.id)}. Swap source and target.`,
        code: 'INVALID_CONNECTION'
      };
    }
    // One of them is the wrong direction
    if (sourcePortInfo.direction !== 'output') {
      return {
        ok: false,
        error: `Port '${command.sourcePort}' on ${toShortId(sourceNode.id)} is an input, not an output (per node metadata)`,
        code: 'INVALID_CONNECTION'
      };
    }
    return {
      ok: false,
      error: `Port '${command.targetPort}' on ${toShortId(targetNode.id)} is an output, not an input (per node metadata)`,
      code: 'INVALID_CONNECTION'
    };
  }

  // Build handle IDs
  const sourceHandle = buildHandleId(sourceNode.id, 'output', command.sourcePort);
  const targetHandle = buildHandleId(targetNode.id, 'input', command.targetPort);

  // Generate edge ID
  const edgeId = `${sourceNode.id}-${sourceHandle}-${targetNode.id}-${targetHandle}`;

  // Idempotency guard: re-applying the same connection (e.g. a second
  // AI-assistant Apply that re-emits an existing edge) must not append a
  // duplicate. Two edges sharing an id crash the canvas with Svelte's
  // `each_key_duplicate`. Treat an existing identical connection as a no-op.
  const alreadyConnected = workflow.edges.some(
    (e) =>
      e.id === edgeId ||
      (e.source === sourceNode.id &&
        e.target === targetNode.id &&
        e.sourceHandle === sourceHandle &&
        e.targetHandle === targetHandle)
  );
  if (alreadyConnected) {
    return {
      ok: true,
      message: `Already connected ${toShortId(sourceNode.id)}:${command.sourcePort} → ${toShortId(targetNode.id)}:${command.targetPort}`
    };
  }

  // Build edge
  const edge: WorkflowEdge = {
    id: edgeId,
    source: sourceNode.id,
    target: targetNode.id,
    sourceHandle,
    targetHandle
  };

  // What the wire carries; the canvas styles it when it draws
  applyConnectionData(edge, sourceNode, targetNode);

  // Dispatch
  context.dispatch.addEdge(edge);

  // The new wire stays off the bus: say that it could go on, never put it there unasked.
  const bus = busOfOutput(workflow, sourceHandle);
  const wire = `${toShortId(sourceNode.id)}:${command.sourcePort}>${toShortId(targetNode.id)}:${command.targetPort}`;
  return {
    ok: true,
    message:
      `Connected ${toShortId(sourceNode.id)}:${command.sourcePort} → ${toShortId(targetNode.id)}:${command.targetPort}` +
      (bus
        ? `. This output is on bus '${bus.name}'; to put the new wire on it too: bus put ${wire} on ${bus.id}`
        : '')
  };
}

function executeDisconnectPorts(
  command: Extract<Command, { type: 'disconnect_ports' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  // Resolve both nodes
  const sourceNode = resolveNode(command.sourceNodeId, workflow.nodes);
  if (!sourceNode) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.sourceNodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const targetNode = resolveNode(command.targetNodeId, workflow.nodes);
  if (!targetNode) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.targetNodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  // Find the matching edge by checking source/target node IDs and port IDs
  const edge = workflow.edges.find((e) => {
    if (e.source !== sourceNode.id || e.target !== targetNode.id) return false;
    const sourcePort = extractPortId(e.sourceHandle);
    const targetPort = extractPortId(e.targetHandle);
    return sourcePort === command.sourcePort && targetPort === command.targetPort;
  });

  if (!edge) {
    const outgoing = workflow.edges
      .filter((e) => e.source === sourceNode.id)
      .map(
        (e) =>
          `${toShortId(e.source)}:${extractPortId(e.sourceHandle) ?? '?'} → ${toShortId(e.target)}:${extractPortId(e.targetHandle) ?? '?'}`
      );
    return {
      ok: false,
      error:
        `No edge found from ${toShortId(sourceNode.id)}:${command.sourcePort} to ${toShortId(targetNode.id)}:${command.targetPort}. ` +
        `Edges leaving ${toShortId(sourceNode.id)}: ${listCapped(outgoing)}.`,
      code: 'EDGE_NOT_FOUND'
    };
  }

  context.dispatch.removeEdge(edge.id);

  return {
    ok: true,
    message: `Disconnected ${toShortId(sourceNode.id)}:${command.sourcePort} from ${toShortId(targetNode.id)}:${command.targetPort}`
  };
}

function executeDisconnectNode(
  command: Extract<Command, { type: 'disconnect_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  // Find all edges connected to this node
  const connectedEdges = workflow.edges.filter((e) => e.source === node.id || e.target === node.id);

  for (const edge of connectedEdges) {
    context.dispatch.removeEdge(edge.id);
  }

  return {
    ok: true,
    message: `Disconnected ${connectedEdges.length} edge(s) from ${toShortId(node.id)}`
  };
}

// ============================================================================
// List & Help Operations
// ============================================================================

function executeListNodes(context: CommandContext): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const nodes = workflow.nodes.map((n) => ({
    nodeId: toShortId(n.id),
    label: n.data.label ?? n.data.metadata?.name ?? '',
    type: n.data.metadata?.node_type_id ? toShortTypeId(n.data.metadata.node_type_id) : ''
  }));

  const resultData: ListNodesResultData = { nodes };

  return {
    ok: true,
    message:
      nodes.length === 0
        ? 'No nodes in workflow'
        : `${nodes.length} node(s): ${nodes.map((n) => n.nodeId).join(', ')}`,
    data: resultData
  };
}

function executeListEdges(context: CommandContext): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const buses = readBuses(workflow);
  const edges = workflow.edges.map((e) => ({
    edgeId: e.id,
    sourceNodeId: toShortId(e.source),
    sourcePort: extractPortId(e.sourceHandle) ?? '',
    targetNodeId: toShortId(e.target),
    targetPort: extractPortId(e.targetHandle) ?? '',
    ...edgeBus(e, buses)
  }));

  const resultData: ListEdgesResultData = { edges };

  return {
    ok: true,
    message: edges.length === 0 ? 'No edges in workflow' : `${edges.length} edge(s)`,
    data: resultData
  };
}

function executeListTypes(context: CommandContext): CommandResult {
  const types = offeredTypes(context.nodeTypes).map(typeSummary);

  const resultData: ListTypesResultData = { types };

  return {
    ok: true,
    message: `${types.length} type(s) available`,
    data: resultData
  };
}

function executeSearchTypes(
  command: Extract<Command, { type: 'search_types' }>,
  context: CommandContext
): CommandResult {
  const query = command.query.trim().toLowerCase();
  if (!query) {
    return {
      ok: false,
      error: 'search_types needs text to look for. For the whole catalog call list_types.',
      code: 'EMPTY_QUERY'
    };
  }
  const matches = offeredTypes(context.nodeTypes).filter((m) => {
    const fields = [
      toShortTypeId(m.node_type_id),
      m.node_type_id,
      m.name,
      m.description ?? '',
      ...(m.tags ?? [])
    ];
    return fields.some((f) => f.toLowerCase().includes(query));
  });
  const types = matches.map(typeSummary);

  const resultData: SearchTypesResultData = { query: command.query, types };

  return {
    ok: true,
    message:
      types.length === 0
        ? `No node type matches "${command.query}" — try list_types for the full catalog`
        : `${types.length} type(s) match "${command.query}": ${listCapped(types.map((t) => t.typeId))}`,
    data: resultData
  };
}

function executeDescribeType(
  command: Extract<Command, { type: 'describe_type' }>,
  context: CommandContext
): CommandResult {
  const metadata = context.typeMap.get(command.nodeTypeId);
  if (!metadata) {
    return {
      ok: false,
      error: typeNotFoundMessage(command.nodeTypeId, context),
      code: 'NODE_TYPE_NOT_FOUND'
    };
  }

  const resultData = describeType(metadata);

  return {
    ok: true,
    message: `${resultData.typeId}: ${resultData.inputs.length} input(s), ${resultData.outputs.length} output(s), ${resultData.config.length} config key(s)`,
    data: resultData
  };
}

/** All command help entries */
export const COMMAND_HELP: Array<{
  name: string;
  syntax: string;
  description: string;
}> = [
  {
    name: 'add',
    syntax: 'add <type> [at <x>,<y>]',
    description: 'Add a new node of the specified type'
  },
  {
    name: 'delete',
    syntax: 'delete <nodeId>',
    description: 'Delete a node and its connections'
  },
  {
    name: 'rename',
    syntax: 'rename <nodeId> <label>',
    description: "Rename a node's display label"
  },
  {
    name: 'set',
    syntax: 'set <nodeId>:<key> <value>',
    description: 'Set a config value on a node'
  },
  {
    name: 'get',
    syntax: 'get <nodeId>[:<key>]',
    description: 'Get a config value from a node, or every value plus the schema'
  },
  {
    name: 'connect',
    syntax: 'connect <nid>:<port> to <nid>:<port>',
    description: 'Connect two node ports'
  },
  {
    name: 'disconnect',
    syntax: 'disconnect <nid>:<port> from <nid>:<port>',
    description: 'Disconnect two node ports'
  },
  {
    name: 'disconnect',
    syntax: 'disconnect <nodeId>',
    description: 'Disconnect all edges from a node'
  },
  {
    name: 'list',
    syntax: 'list nodes|edges|types',
    description: 'List workflow nodes, edges, or available types'
  },
  {
    name: 'describe',
    syntax: 'describe <type>',
    description: 'Show the ports, config schema and defaults of a node type'
  },
  {
    name: 'search',
    syntax: 'search <text>',
    description: 'Find node types by id, name, description or tag'
  },
  {
    name: 'info',
    syntax: 'info <nodeId>',
    description: 'Show detailed info about a node'
  },
  {
    name: 'config',
    syntax: 'config <nodeId>',
    description: 'Open the config panel for a node'
  },
  {
    name: 'select',
    syntax: 'select <nodeId>',
    description: 'Select a node on the canvas'
  },
  {
    name: 'swap',
    syntax: 'swap <nodeId> with <type>',
    description: "Replace a node's type, preserving connections"
  },
  {
    name: 'move',
    syntax: 'move <nodeId> to <x>,<y>',
    description: 'Move a node to a position'
  },
  {
    name: 'layout',
    syntax: 'layout auto [--direction horizontal|vertical]',
    description: 'Auto-arrange all nodes, then tidy up'
  },
  {
    name: 'layout',
    syntax: 'layout node inspect <nodeId> [--gap-x <px>] [--gap-y <px>]',
    description:
      "Report one node's wires (straight or off by how many px), crossings, overlaps and spacing; changes nothing. --gap-x / --gap-y (multiples of the grid) override the layout gap settings for this call"
  },
  {
    name: 'layout',
    syntax:
      'layout node beautify <nodeId> [column|ports|align|clear|all] [--dry-run] [--gap-x <px>] [--gap-y <px>]',
    description:
      'Tidy one node: column (x), ports (port order), align (straighten wires), clear (free space). Default all. Prints what changed and the score; --dry-run only previews. --gap-x / --gap-y (multiples of the grid) override the layout gap settings for this call. One undo step'
  },
  {
    name: 'layout',
    syntax: 'layout beautify [only <nodeId> ...] [--dry-run] [--gap-x <px>] [--gap-y <px>]',
    description:
      'Tidy the whole graph: every node into its column, overlaps and tight spacing cleared, ports reordered and wires straightened to cut crossings, back at the original top-left. Prints one line per step and the score before and after; --dry-run only previews. --gap-x / --gap-y (multiples of the grid) override the layout gap settings for this call. One undo step'
  },
  { name: 'undo', syntax: 'undo', description: 'Undo the last action' },
  { name: 'redo', syntax: 'redo', description: 'Redo the last undone action' },
  {
    name: 'help',
    syntax: 'help [<command>]',
    description: 'Show help for all or a specific command'
  },
  {
    name: 'clear',
    syntax: 'clear [--all]',
    description:
      'Remove all nodes and edges; the interface stays, unbound. --all also removes the interface, the Playground chat settings, the lanes and the buses'
  },
  {
    name: 'duplicate',
    syntax: 'duplicate <nodeId>',
    description:
      'Copy a node with its config, offset by two grid cells; wires and interface bindings are not copied'
  },
  {
    name: 'lanes',
    syntax: 'lanes [list]',
    description: 'List the drawn lanes with their nodes, and the nodes in no lane'
  },
  {
    name: 'lanes',
    syntax: 'lanes set "<set>" with "<lane>": <nodeId>, <nodeId>; "<lane>": <nodeId>',
    description:
      'Make or change one set of lanes, described as a whole; the editor places the nodes. Lanes not listed are removed, nodes not listed leave its lanes. Lanes are a drawing: they do not assign, order or approve anything'
  },
  {
    name: 'lanes',
    syntax: 'lanes put <nodeId>[, <nodeId>...] in <lane>',
    description: 'Move nodes to a lane, given by name, id or Set / Lane'
  },
  {
    name: 'lanes',
    syntax: 'lanes take <nodeId>[, <nodeId>...] out',
    description: 'Take nodes out of the lanes'
  },
  {
    name: 'lanes',
    syntax: 'lanes rename <lane or set> to <name>',
    description: 'Rename a lane or a set'
  },
  {
    name: 'lanes',
    syntax: 'lanes remove <lane or set>',
    description: 'Remove a lane or a set; the nodes stay'
  },
  {
    name: 'lanes',
    syntax: 'lanes tidy <lane or set> [--dry-run]',
    description: 'Tidy up the nodes of a lane or a set, which shrinks to fit them'
  },
  {
    name: 'bus',
    syntax: 'bus [list]',
    description: 'List the drawn buses with the outputs on them and the inputs that take them'
  },
  {
    name: 'bus',
    syntax: 'bus create ["<name>"] with <wire>[, <wire>...]',
    description:
      'Draw a bus with these wires on it; the editor finds its path. A wire is <nodeId>:<port> (an output with all its wires) or <nodeId>:<port>><nodeId>:<port> (one wire)'
  },
  {
    name: 'bus',
    syntax: 'bus put <wire>[, <wire>...] on <bus>',
    description: 'Put wires on a bus, given by id or name. The connections stay the same'
  },
  {
    name: 'bus',
    syntax: 'bus take <wire>[, <wire>...] off',
    description: 'Make plain wires of them again'
  },
  {
    name: 'bus',
    syntax: 'bus plug <bus> into <nodeId>',
    description: 'Give a node with dynamic inputs one input for each output on the bus'
  },
  { name: 'bus', syntax: 'bus rename <bus> to <name>', description: 'Rename a bus' },
  {
    name: 'bus',
    syntax: 'bus delete <bus>',
    description: 'Remove a bus; its wires stay as plain wires'
  },
  {
    name: 'interface',
    syntax: 'interface [list]',
    description: 'List the interface inputs and outputs with type, binding and status'
  },
  {
    name: 'interface',
    syntax: 'interface expose [input|output] <nodeId>:<port> [as <id>]',
    description:
      'Publish a port on the interface (id defaults to the port id; the side is the port side, say it only when the node has the port on both)'
  },
  {
    name: 'interface',
    syntax: 'interface add <input|output> <id> [<dataType>]',
    description: 'Add a custom entry, unbound. An id is one word, no spaces'
  },
  {
    name: 'interface',
    syntax: 'interface remove <input|output> <id>',
    description: 'Remove an entry'
  },
  {
    name: 'interface',
    syntax: 'interface rename <input|output> <id> to <newId>',
    description:
      'Rename an entry (the new id is one word, no spaces); the Playground chat binding follows a renamed input'
  },
  {
    name: 'interface',
    syntax: 'interface bind <input|output> <id> to <nodeId>:<port>',
    description:
      'Bind an entry to a port (an empty data type takes the port type; a lane mismatch is a warning)'
  },
  {
    name: 'interface',
    syntax: 'interface unbind <input|output> <id>',
    description: 'Unbind an entry'
  },
  {
    name: 'interface',
    syntax:
      'interface set <input|output> <id>:<name|description|dataType|required|default|examples> <value>',
    description:
      'Set one entry field, values parsed like set. A value is required; none or "" clears an optional field. required and examples are inputs only'
  },
  {
    name: 'interface',
    syntax: 'interface pull <input|output> <id>',
    description: 'Copy name, type, description, required and default from the bound port'
  },
  {
    name: 'interface',
    syntax: 'interface move <input|output> <id> to <position>',
    description: 'Reorder an entry; positions count from 1'
  },
  {
    name: 'ports',
    syntax: 'ports <nodeId>',
    description: 'List a node ports: side, type, shown or hidden, and why one cannot be hidden'
  },
  {
    name: 'ports',
    syntax: 'ports hide|show <nodeId>',
    description: 'Hide the unconnected ports of a node, or show all its hidden ones'
  },
  {
    name: 'ports',
    syntax: 'ports hide|show [input|output] <nodeId>:<port>',
    description:
      'Hide or show one port; a port with wires, an interface entry or a locked exposure cannot be hidden'
  },
  {
    name: 'ports',
    syntax: 'ports move [input|output] <nodeId>:<port> to <position>',
    description: 'Reorder a port within its side; positions count from 1'
  },
  {
    name: 'workflow',
    syntax: 'workflow',
    description: 'Show the workflow name, description, format and custom settings'
  },
  {
    name: 'workflow',
    syntax: 'workflow name <text>',
    description: 'Set the workflow name (must not be empty)'
  },
  {
    name: 'workflow',
    syntax: 'workflow description <text>|none',
    description:
      'Set the workflow description; none or "" clears it. Without text it shows the workflow instead, it never clears'
  },
  {
    name: 'workflow',
    syntax: 'workflow format <id>',
    description: 'Set the workflow format (warns about nodes that do not support it)'
  },
  {
    name: 'playground',
    syntax: 'playground',
    description: 'Show the Playground chat binding: message, history, ids, replies'
  },
  {
    name: 'playground',
    syntax: 'playground chat message|session_id|message_id <input>|none',
    description: 'Bind an interface input to a chat field, or unbind it'
  },
  {
    name: 'playground',
    syntax: 'playground chat history <input>|none [limit <n>]',
    description: 'Bind the input that receives recent messages, with an optional limit'
  },
  {
    name: 'playground',
    syntax: 'playground chat limit <n>',
    description: 'Set how many recent messages the history input gets'
  },
  {
    name: 'playground',
    syntax: 'playground chat reply add|remove <nodeId>:<port>',
    description: 'Print a node output port as a chat reply, or stop'
  },
  {
    name: 'playground',
    syntax: 'playground chat sub_replies on|off',
    description: 'Let sub-workflows print their own replies'
  },
  {
    name: 'playground',
    syntax: 'playground chat off',
    description: 'Switch the chat off: unbind every input and reply'
  },
  {
    name: 'playground',
    syntax: 'playground chat move_turns',
    description: 'Move deprecated interface turn marks into the Playground settings'
  },
  {
    name: 'canvas',
    syntax: 'canvas fitview',
    description: 'Fit all nodes into the viewport'
  },
  {
    name: 'canvas',
    syntax: 'canvas zoom in',
    description: 'Zoom in on the canvas'
  },
  {
    name: 'canvas',
    syntax: 'canvas zoom out',
    description: 'Zoom out on the canvas'
  },
  {
    name: 'canvas',
    syntax: 'canvas zoom <level>',
    description: 'Set zoom to a specific level (e.g. 1.5)'
  },
  {
    name: 'canvas',
    syntax: 'canvas pan <x>,<y>',
    description: 'Pan the canvas to center on a position'
  },
  {
    name: 'canvas',
    syntax: 'canvas reset',
    description: 'Reset viewport to default position and zoom'
  }
];

function executeHelp(
  command: Extract<Command, { type: 'help' }>,
  context: CommandContext
): CommandResult {
  let commands: HelpResultData['commands'];
  const rows =
    context.workflowInterface === false
      ? COMMAND_HELP.filter((h) => h.name !== 'interface')
      : COMMAND_HELP;

  if (command.command) {
    commands = rows.filter((h) => h.name === command.command);
    if (commands.length === 0) {
      commands = rows; // Unknown command name — show all
    }
  } else {
    commands = rows;
  }

  const resultData: HelpResultData = { commands };

  const message = commands.map((c) => `  ${c.syntax} — ${c.description}`).join('\n');

  return {
    ok: true,
    message: command.command
      ? `Help for '${command.command}':\n${message}`
      : `Available commands:\n${message}`,
    data: resultData
  };
}

// ============================================================================
// Undo, Redo, Clear, Config, Select
// ============================================================================

function executeUndo(context: CommandContext): CommandResult {
  const success = context.dispatch.undo();
  if (!success) {
    return {
      ok: false,
      error: 'Nothing to undo',
      code: 'UNDO_UNAVAILABLE'
    };
  }
  return { ok: true, message: 'Undone' };
}

function executeRedo(context: CommandContext): CommandResult {
  const success = context.dispatch.redo();
  if (!success) {
    return {
      ok: false,
      error: 'Nothing to redo',
      code: 'REDO_UNAVAILABLE'
    };
  }
  return { ok: true, message: 'Redone' };
}

/**
 * Empty the canvas. The interface is the workflow's contract and outlives its
 * body, so plain `clear` keeps every entry and only unbinds it (the store drops
 * the Playground replies on the removed nodes). `clear --all` removes the
 * interface, the Playground chat settings, the drawn lanes and the buses too.
 * Either is one undo step.
 */
function executeClear(
  command: Extract<Command, { type: 'clear' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const nodeCount = workflow.nodes.length;
  const edgeCount = workflow.edges.length;
  const cleared = `Cleared ${nodeCount} node(s) and ${edgeCount} edge(s)`;
  const inputs = workflow.interface?.inputs ?? [];
  const outputs = workflow.interface?.outputs ?? [];

  if (command.all) {
    const hadInterface = inputs.length + outputs.length > 0;
    const hadChat = Boolean(workflow.playground?.chat);
    // Without nodes they would stay behind as empty drawings.
    const hadLanes = Object.keys(storedSwimlanes(workflow)).length > 0;
    const hadBuses = Object.keys(storedBuses(workflow)).length > 0;
    const drawings = {
      ...(hadLanes && { swimlanes: undefined }),
      ...(hadBuses && { buses: undefined })
    };
    context.dispatch.batchUpdate({
      nodes: [],
      edges: [],
      // An empty contract, not `undefined`: a save omits an absent interface,
      // and the server would keep the stored one.
      ...(hadInterface && { interface: { inputs: [], outputs: [] } }),
      ...(hadChat && { playground: withPlaygroundChat(workflow.playground, null) }),
      ...((hadLanes || hadBuses) && { metadata: drawings })
    });
    const also = [
      hadInterface && 'the interface',
      hadChat && 'the Playground chat settings',
      hadLanes && 'the lanes',
      hadBuses && 'the buses'
    ].filter(Boolean);
    const last = also.pop();
    const extra = also.length ? `${also.join(', ')} and ${last}` : last;
    return { ok: true, message: extra ? `${cleared}, and removed ${extra}` : cleared };
  }

  const unbind = (entry: WorkflowInterfaceEntry): WorkflowInterfaceEntry =>
    entry.bindings.length === 0 ? entry : { ...entry, bindings: [] };
  const bound = [...inputs, ...outputs].some((entry) => entry.bindings.length > 0);
  // The store drops the Playground replies on the removed nodes.
  const hadReplies = normalizePlaygroundChat(workflow.playground?.chat).replies.length > 0;
  context.dispatch.batchUpdate({
    nodes: [],
    edges: [],
    ...(bound && {
      interface: {
        ...workflow.interface,
        ...(workflow.interface?.inputs && { inputs: workflow.interface.inputs.map(unbind) }),
        ...(workflow.interface?.outputs && { outputs: workflow.interface.outputs.map(unbind) })
      }
    })
  });

  const notes: string[] = [];
  const kept = inputs.length + outputs.length > 0;
  if (kept) {
    notes.push(
      `Kept the interface (${inputs.length} input(s), ${outputs.length} output(s))` +
        (bound ? ', now unbound' : '')
    );
  }
  if (hadReplies) notes.push('Dropped the Playground replies');
  if (kept) notes.push('`clear --all` removes the interface too');
  return { ok: true, message: [cleared, ...notes].join('. ') };
}

function executeConfigOpen(
  command: Extract<Command, { type: 'config_open' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  if (context.dispatch.emitUIAction) {
    if (context.dispatch.emitUIAction({ type: 'open_config', nodeId: node.id }) === false) {
      return {
        ok: false,
        error: `This page keeps the config panel of ${toShortId(node.id)} closed. Read and change its settings with get_config and set_config.`,
        code: 'FORBIDDEN'
      };
    }
    return {
      ok: true,
      message: `Opened config for ${toShortId(node.id)}`
    };
  }

  return {
    ok: true,
    message: `Config open requested for ${toShortId(node.id)} (no UI handler)`,
    uiActionPending: true
  };
}

function executeSelectNode(
  command: Extract<Command, { type: 'select_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  if (context.dispatch.emitUIAction) {
    if (context.dispatch.emitUIAction({ type: 'select_node', nodeId: node.id }) === false) {
      // Not an error: it would undo the edits of a batch for a step that edits nothing.
      return {
        ok: true,
        message: `The panel of ${toShortId(node.id)} stays closed on this page.`
      };
    }
    return {
      ok: true,
      message: `Selected ${toShortId(node.id)}`
    };
  }

  return {
    ok: true,
    message: `Select requested for ${toShortId(node.id)} (no UI handler)`,
    uiActionPending: true
  };
}

function executeSwapNode(
  command: Extract<Command, { type: 'swap_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const newMetadata = context.typeMap.get(command.newTypeId);
  if (!newMetadata) {
    return {
      ok: false,
      error: typeNotFoundMessage(command.newTypeId, context),
      code: 'NODE_TYPE_NOT_FOUND'
    };
  }
  // The same type again (a newer version of it) adds nothing new.
  if (
    newMetadata.can?.add === false &&
    newMetadata.node_type_id !== node.data.metadata?.node_type_id
  ) {
    return typeForbidden(newMetadata);
  }

  const preview = computeSwapPreview(node, newMetadata, workflow.edges, workflow.nodes);

  const swapResult = executeSwap(node, newMetadata, preview, workflow.nodes, workflow.edges);

  if (context.dispatch.swapNode) {
    context.dispatch.swapNode({
      nodes: swapResult.updatedNodes,
      edges: swapResult.updatedEdges,
      oldNodeId: node.id,
      newNodeId: preview.newNodeId,
      portMappings: preview.portMappings
    });
  } else {
    context.dispatch.batchUpdate({
      nodes: swapResult.updatedNodes,
      edges: swapResult.updatedEdges
    });
  }

  // Name each dropped edge so the user can see exactly what was lost
  const droppedEdgeDetails = preview.droppedEdges.map(({ edge }) => {
    const sourcePort = extractPortId(edge.sourceHandle ?? undefined) ?? '?';
    const targetPort = extractPortId(edge.targetHandle ?? undefined) ?? '?';
    return `${toShortId(edge.source)}:${sourcePort} → ${toShortId(edge.target)}:${targetPort}`;
  });

  const resultData: SwapNodeResultData = {
    oldNodeId: toShortId(node.id),
    newNodeId: toShortId(preview.newNodeId),
    newType: command.newTypeId,
    keptEdges: preview.keptEdges.length,
    droppedEdges: preview.droppedEdges.length,
    droppedEdgeDetails,
    hasDataLoss: preview.hasDataLoss,
    configCarriedOver: preview.configCarriedOver,
    configReset: preview.configReset
  };

  const after = context.getWorkflow() ?? workflow;

  // Cap the inline list — a badly mismatched swap can drop dozens of edges,
  // and the full list is always available in resultData.droppedEdgeDetails
  const MAX_NAMED_DROPPED_EDGES = 5;
  const namedDropped = droppedEdgeDetails.slice(0, MAX_NAMED_DROPPED_EDGES);
  const unnamedCount = droppedEdgeDetails.length - namedDropped.length;
  const droppedMsg =
    preview.droppedEdges.length > 0
      ? ` (${preview.droppedEdges.length} edge(s) dropped: ${namedDropped.join(', ')}${
          unnamedCount > 0 ? `, … and ${unnamedCount} more` : ''
        })`
      : '';

  return {
    ok: true,
    message: andThen(
      `Swapped ${toShortId(node.id)} → ${toShortId(preview.newNodeId)} (${command.newTypeId})${droppedMsg}`,
      hasLanes(workflow) ? laneChanges(workflow, after) : ''
    ),
    data: resultData
  };
}

function executeMoveNode(
  command: Extract<Command, { type: 'move_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const to = `Moved ${toShortId(node.id)} to`;
  if (!hasLanes(workflow)) {
    context.dispatch.updateNode(node.id, { position: command.position });
    return { ok: true, message: `${to} (${command.position.x}, ${command.position.y})` };
  }

  // With lanes a moved card settles like a dropped one.
  const moved = {
    ...workflow,
    nodes: workflow.nodes.map((entry) =>
      entry.id === node.id ? { ...entry, position: command.position } : entry
    )
  };
  const next = settleCards(moved, [node.id], context);
  const { x, y } = next.nodes.find((entry) => entry.id === node.id)!.position;
  writeLaneChange(context, workflow, next);
  return {
    ok: true,
    message: andThen(`${to} (${x}, ${y})`, laneChanges(workflow, next))
  };
}

/**
 * Node width to assume when a node has not been measured. The layout default
 * (220) is narrower than a real node (280, `--fd-node-default-width`), which
 * would eat the gap interface tags were given room in; so when there are
 * tags, assume the real width. Without tags the layout is unchanged.
 */
function tagWidthFallback(reserve: Map<string, unknown> | undefined): {
  defaultNodeWidth?: number;
} {
  return reserve && reserve.size > 0 ? { defaultNodeWidth: 280 } : {};
}

function executeAutoLayout(
  command: Extract<Command, { type: 'auto_layout' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  if (workflow.nodes.length === 0) {
    return { ok: true, message: 'No nodes to layout' };
  }

  const isVertical = command.direction === 'vertical';
  if (hasLanes(workflow)) return executeLaneAutoLayout(command, workflow, context);
  const arranged = isVertical ? null : arrangedNodes(workflow, context);
  if (arranged) return applyAutoLayout(workflow, arranged, command, context);

  // Filter out loopback edges (loop_back port) — they go backwards and
  // would reverse the layout direction if included.
  const layoutEdges = workflow.edges.filter(
    (e) => !(e.targetHandle ?? '').includes('-input-loop_back')
  );

  // Determine start node via in-degree: a node with no incoming edges
  // (from non-loopback edges) is a root. Fall back to leftmost position.
  const inDegree = new Map<string, number>();
  for (const n of workflow.nodes) inDegree.set(n.id, 0);
  for (const e of layoutEdges) {
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }
  // Prefer a root that also has an outgoing edge: a node with no edges at all
  // (a note, a caption) is in-degree 0 too, and starting the layering there
  // reaches nothing, which flattens the whole workflow into one column.
  const outDegree = new Map<string, number>();
  for (const e of layoutEdges) {
    outDegree.set(e.source, (outDegree.get(e.source) ?? 0) + 1);
  }
  const startNode =
    workflow.nodes.find((n) => (inDegree.get(n.id) ?? 0) === 0 && (outDegree.get(n.id) ?? 0) > 0)
      ?.id ??
    workflow.nodes.find((n) => (inDegree.get(n.id) ?? 0) === 0)?.id ??
    workflow.nodes.reduce((leftmost, n) => (n.position.x < leftmost.position.x ? n : leftmost)).id;

  const flow = {
    component_type: 'flow' as const,
    name: 'layout',
    start_node: startNode,
    nodes: workflow.nodes.map((n) => ({
      component_type: 'start_node' as const,
      name: n.id
    })),
    control_flow_connections: layoutEdges.map((e) => ({
      name: e.id,
      from_node: e.source,
      to_node: e.target
    }))
  };

  // Collect measured node dimensions when available
  const nodeDimensions = new Map<string, { width: number; height: number }>();
  for (const n of workflow.nodes) {
    const w = n.measured?.width ?? (n as { width?: number }).width;
    const h = n.measured?.height ?? (n as { height?: number }).height;
    if (w != null && h != null) {
      nodeDimensions.set(n.id, { width: w, height: h });
    }
  }

  const tagReserve =
    isVertical || context.workflowInterface === false ? undefined : interfaceTagReserve(workflow);
  const buses = readBuses(workflow).size;
  const positions = computeAutoLayout(
    flow,
    {
      ...tagWidthFallback(tagReserve),
      ...(buses && { horizontalGap: DEFAULT_LAYOUT_GAP_X + 40 * Math.min(buses, 5) })
    },
    nodeDimensions.size > 0 ? nodeDimensions : undefined,
    // Interface tags sit beside the ports: keep the columns far enough apart for them.
    tagReserve,
    // Everything that only feeds others starts on the left, not just the first such node.
    workflow.nodes
      .map((n) => n.id)
      .filter((id) => id !== startNode && inDegree.get(id) === 0 && (outDegree.get(id) ?? 0) > 0)
  );

  // Apply positions — swap x/y for vertical layout
  const layered = workflow.nodes.map((n) => {
    const pos = positions.get(n.id);
    if (!pos) return n;
    return {
      ...n,
      position: isVertical ? { x: pos.y, y: pos.x } : pos
    };
  });

  return applyAutoLayout(workflow, layered, command, context);
}

/** `layout auto` with drawn lanes: one `batchUpdate` for cards, lanes and buses. */
function executeLaneAutoLayout(
  command: Extract<Command, { type: 'auto_layout' }>,
  workflow: Workflow,
  context: CommandContext
): CommandResult {
  if (command.direction === 'vertical') {
    return {
      ok: false,
      error: 'auto layout cannot go top to bottom in a workflow with lanes: lanes are rows',
      code: 'INVALID_ARGUMENT'
    };
  }
  const layout = layoutOptionsFor({}, context);
  if (!layout.ok) return layout.result;
  const { gapX } = layout.options;
  const buses = readBuses(workflow).size;
  const busGap = buses ? DEFAULT_LAYOUT_GAP_X + 40 * Math.min(buses, 5) : 0;
  const { next } = arrangeLaneWorkflow(workflow, context, {
    ...layout.options,
    gapX: Math.max(gapX, busGap)
  });
  const done = thenTidy(redrawBuses(next, context), context);
  writeLaneChange(context, workflow, done);
  const also = laneSizesChanged(workflow, done) ? ', lanes changed size' : '';
  return {
    ok: true,
    message: `Auto-layout applied to ${workflow.nodes.length} nodes (horizontal)${also}`
  };
}

/** Write the new places, and the buses drawn anew for them, as one undo step. */
function applyAutoLayout(
  workflow: Workflow,
  nodes: WorkflowNode[],
  command: Extract<Command, { type: 'auto_layout' }>,
  context: CommandContext
): CommandResult {
  const drawn = redrawBuses({ ...workflow, nodes }, context);
  // A Tidy up reads left to right, so it has no part in a top to bottom layout.
  const done = command.direction === 'vertical' ? drawn : thenTidy(drawn, context);
  writeLaneChange(context, workflow, done);
  return {
    ok: true,
    message: `Auto-layout applied to ${nodes.length} nodes (${command.direction ?? 'horizontal'})`
  };
}

/**
 * Auto layout ends with a Tidy up: the drawing that Tidy would write, or the one given when it
 * changes nothing or there are too many cards for it.
 */
function thenTidy(placed: Workflow, context: CommandContext): Workflow {
  const layout = layoutOptionsFor({}, context);
  if (!layout.ok) return placed;
  const graph = layoutGraphOf(placed, context);
  if (graph.cards.filter((card) => card.kind === 'card').length > MAX_SWEEP_CARDS) return placed;
  if (hasLanes(placed)) return tidyLaneWorkflow(placed, context, layout.options).next;
  const result = tidyGraph(graph, layout.options);
  return result.accepted ? { ...placed, nodes: sweptNodes(placed.nodes, result) } : placed;
}

/**
 * The nodes placed anew by the layout model, or null when it does not see the whole workflow: an
 * edge that names no port is not in it, and its cards would count as loose.
 */
function arrangedNodes(workflow: Workflow, context: CommandContext): WorkflowNode[] | null {
  const layout = layoutOptionsFor({}, context);
  const { bus: _bus, ...graph } = layoutGraphOf(workflow, context);
  if (!layout.ok || graph.wires.length < workflow.edges.length) return null;
  const { gapX } = layout.options;
  // Between the columns a bus needs room for itself and its wires, a second one a lane more.
  const buses = readBuses(workflow).size;
  const busGap = buses ? DEFAULT_LAYOUT_GAP_X + 40 * Math.min(buses, 5) : 0;
  const result = arrangeGraph(
    graph,
    { ...layout.options, gapX: Math.max(gapX, busGap) },
    { x: 100, y: 100 }
  );
  const at = new Map(result.graph.cards.map(({ id, x, y }) => [id, { x, y }]));
  return sweptNodes(workflow.nodes, result).map((n) => ({
    ...n,
    position: at.get(n.id) ?? n.position
  }));
}

function executeBeautifyLayout(
  command: Extract<Command, { type: 'beautify_layout' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) {
    return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  }

  if (workflow.nodes.length === 0) {
    return { ok: true, message: 'No nodes to beautify' };
  }

  return executeSweepLayout(command, workflow, context);
}

// ============================================================================
// Node Layout Commands
// ============================================================================

/** Node ids in layout output the way other commands show them: short, not namespaced. */
function shortenLayoutIds(lines: string[], nodes: WorkflowNode[]): string {
  const renames = nodes
    .filter((n) => toShortId(n.id) !== n.id)
    .sort((a, b) => b.id.length - a.id.length);
  if (renames.length === 0) return lines.join('\n');
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `(?<![\\w.-])(${renames.map((n) => escape(n.id)).join('|')})(?![\\w-])`,
    'g'
  );
  return lines.join('\n').replace(pattern, (id) => toShortId(id));
}

/**
 * The layout options of one `layout node` call: its `--gap-x` / `--gap-y`, else the editor setting,
 * else the library default. A gap that is not a multiple of the layout grid (20 px: the layout
 * always snaps to it, whatever the editor's own grid is) is refused, so cards stay on it.
 * Loopbacks are always scored as return lanes, as the editor draws them.
 */
function layoutOptionsFor(
  command: { gapX?: number; gapY?: number },
  context: CommandContext
): { ok: true; options: LayoutOptions } | { ok: false; result: CommandResult } {
  const grid = LAYOUT_GRID;
  for (const [flag, value] of [
    ['--gap-x', command.gapX],
    ['--gap-y', command.gapY]
  ] as const) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0 || value % grid !== 0)) {
      return {
        ok: false,
        result: {
          ok: false,
          error: `${flag} ${value} is not valid: a gap must be a non-negative multiple of the ${grid} px layout grid (0, ${grid}, ${grid * 2}, ...)`,
          code: 'INVALID_ARGUMENT'
        }
      };
    }
  }
  return {
    ok: true,
    options: {
      ...DEFAULT_LAYOUT_OPTIONS,
      gapX: command.gapX ?? context.layoutGaps?.gapX ?? DEFAULT_LAYOUT_OPTIONS.gapX,
      gapY: command.gapY ?? context.layoutGaps?.gapY ?? DEFAULT_LAYOUT_OPTIONS.gapY,
      loopbacks: 'lane'
    }
  };
}

function executeInspectNodeLayout(
  command: Extract<Command, { type: 'inspect_node_layout' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }
  const layout = layoutOptionsFor(command, context);
  if (!layout.ok) return layout.result;
  const lines = inspectLayout(layoutGraphOf(workflow, context), node.id, layout.options);
  return { ok: true, message: shortenLayoutIds(lines, workflow.nodes) };
}

function executeBeautifyNode(
  command: Extract<Command, { type: 'beautify_node' }>,
  context: CommandContext
): CommandResult {
  const workflow = context.getWorkflow();
  if (!workflow) return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
  const node = resolveNode(command.nodeId, workflow.nodes);
  if (!node) {
    return {
      ok: false,
      error: nodeNotFoundMessage(command.nodeId, workflow.nodes),
      code: 'NODE_NOT_FOUND'
    };
  }

  const layout = layoutOptionsFor(command, context);
  if (!layout.ok) return layout.result;
  const dryRun = command.dryRun === true;
  // One card tidied on its own keeps off the bus the way it keeps off a note.
  const graph = layoutGraphOf(workflow, context);
  const busPieces = (graph.bus ?? []).map((box, i): LayoutCard => {
    return {
      ...{ ...box, id: `bus:${i}`, kind: 'note', inputs: [], outputs: [] },
      clearance: BUS_CLEARANCE
    };
  });
  const result = beautifyLayout(
    { ...graph, cards: [...graph.cards, ...busPieces] },
    node.id,
    command.strategy ?? 'all',
    layout.options,
    // With lanes a card stays in its lane, and a loose one off the sets.
    hasLanes(workflow) ? leavesRoom(workflow, graph, node.id) : undefined
  );
  const message = shortenLayoutIds(formatBeautify(result, dryRun), workflow.nodes);
  const data = layoutResultData(result.accepted, result.before, result.after);
  if (dryRun || !result.accepted) return { ok: true, message, data };

  // One batchUpdate is one undo step: position and port order land together.
  const updates = new Map(
    applyProposalToNodes(workflow.nodes, result.steps).map((u) => [u.nodeId, u])
  );
  const nodes = workflow.nodes.map((n) => {
    const update = updates.get(n.id);
    if (!update) return n;
    return {
      ...n,
      ...(update.position ? { position: update.position } : {}),
      ...(update.config ? { data: { ...n.data, config: update.config } } : {})
    };
  });
  context.dispatch.batchUpdate({ nodes });
  return { ok: true, message, data };
}

/** The score before and after as counts, for a UI to describe. */
function layoutResultData(
  changed: boolean,
  before: LayoutMetrics,
  after: LayoutMetrics
): LayoutResultData {
  const counts = (m: LayoutMetrics) => ({
    straight: m.straight,
    backward: m.backward,
    crossings: m.crossings.length,
    overlaps: m.overlaps,
    spacing: m.spacing,
    passes: m.passes.length
  });
  return { changed, before: counts(before), after: counts(after) };
}

/** What is wrong with the lanes a Tidy is for, or null. */
function laneTargetProblem(
  { lanes, nodeIds }: Extract<Command, { type: 'beautify_layout' }>,
  workflow: Workflow
): string | null {
  if (!isLaneTarget(lanes)) return 'lanes must be a { setId, laneId? } object.';
  if (nodeIds) return 'Give nodeIds or lanes, not both.';
  const set = laneSetsOf(workflow).find((entry) => entry.id === lanes.setId);
  if (!set) return `There is no set of lanes "${lanes.setId}".`;
  if (lanes.laneId !== undefined && !set.lanes.some((lane) => lane.id === lanes.laneId)) {
    return `The set "${set.id}" has no lane "${lanes.laneId}".`;
  }
  return null;
}

/** `layout beautify`: the graph sweep, one `batchUpdate` (one undo step) for every change. */
function executeSweepLayout(
  command: Extract<Command, { type: 'beautify_layout' }>,
  workflow: Workflow,
  context: CommandContext
): CommandResult {
  const layout = layoutOptionsFor(command, context);
  if (!layout.ok) return layout.result;
  const dryRun = command.dryRun === true;
  const graph = layoutGraphOf(workflow, context);
  let only: Set<string> | undefined;
  // An empty selection is not the whole workflow.
  if (command.nodeIds?.length === 0) {
    return { ok: false, error: 'No nodes to tidy.', code: 'INVALID_ARGUMENT' };
  }
  const wrong = command.lanes !== undefined && laneTargetProblem(command, workflow);
  if (wrong) return { ok: false, error: wrong, code: 'INVALID_ARGUMENT' };
  if (command.nodeIds) {
    only = new Set();
    for (const id of command.nodeIds) {
      const node = resolveNode(id, workflow.nodes);
      if (!node) {
        return {
          ok: false,
          error: nodeNotFoundMessage(id, workflow.nodes),
          code: 'NODE_NOT_FOUND'
        };
      }
      only.add(node.id);
    }
  }
  // "Tidy this lane" counts the cards of that lane or set.
  const lane = command.lanes;
  const named = lane
    ? new Set(
        laneSetsOf(workflow)
          .filter((set) => set.id === lane.setId)
          .flatMap((set) => set.lanes.filter((l) => !lane.laneId || l.id === lane.laneId))
          .flatMap((l) => l.cards)
      )
    : only;
  const cardCount = graph.cards.filter(
    (c) => c.kind === 'card' && (!named || named.has(c.id))
  ).length;
  if (cardCount > MAX_SWEEP_CARDS) {
    return {
      ok: false,
      error: `graph too large to tidy (${cardCount} nodes, limit ${MAX_SWEEP_CARDS}); tidy single nodes with layout node beautify instead`,
      code: 'TOO_LARGE'
    };
  }
  if (hasLanes(workflow)) {
    const found = tidyLaneWorkflow(workflow, context, layout.options, {
      only,
      lanes: command.lanes
    });
    const data = {
      ...layoutResultData(found.changed, found.before, found.after),
      ...(found.resized && { lanesResized: true })
    };
    const lines = formatLaneTidy(workflow, found, dryRun);
    const message = shortenLayoutIds(lines, workflow.nodes);
    if (!dryRun && found.changed) writeLaneChange(context, workflow, found.next);
    return { ok: true, message, data };
  }
  const result = tidyGraph(graph, layout.options, only);
  const message = shortenLayoutIds(formatSweep(result, dryRun), workflow.nodes);
  const data = layoutResultData(result.accepted, result.before, result.after);
  if (dryRun || !result.accepted) return { ok: true, message, data };

  context.dispatch.batchUpdate({ nodes: sweptNodes(workflow.nodes, result) });
  return { ok: true, message, data };
}

/** The nodes where a sweep put them, with the port order it chose. */
function sweptNodes(
  nodes: WorkflowNode[],
  result: Pick<SweepResult, 'graph' | 'steps'>
): WorkflowNode[] {
  const updates = new Map(applySweepToNodes(nodes, result).map((u) => [u.nodeId, u]));
  return nodes.map((n) => {
    const update = updates.get(n.id);
    if (!update) return n;
    return {
      ...n,
      ...(update.position ? { position: update.position } : {}),
      ...(update.config ? { data: { ...n.data, config: update.config } } : {})
    };
  });
}

// ============================================================================
// Canvas Viewport Commands
// ============================================================================

function emitCanvasAction(
  context: CommandContext,
  action: Parameters<NonNullable<typeof context.dispatch.emitUIAction>>[0],
  successMessage: string
): CommandResult {
  if (context.dispatch.emitUIAction) {
    context.dispatch.emitUIAction(action);
    return { ok: true, message: successMessage };
  }
  return {
    ok: true,
    message: `${successMessage} (no UI handler)`,
    uiActionPending: true
  };
}

function executeCanvasFitView(context: CommandContext): CommandResult {
  return emitCanvasAction(context, { type: 'canvas_fit_view' }, 'Fit view applied');
}

function executeCanvasZoomIn(context: CommandContext): CommandResult {
  return emitCanvasAction(context, { type: 'canvas_zoom_in' }, 'Zoomed in');
}

function executeCanvasZoomOut(context: CommandContext): CommandResult {
  return emitCanvasAction(context, { type: 'canvas_zoom_out' }, 'Zoomed out');
}

function executeCanvasZoomTo(
  command: Extract<Command, { type: 'canvas_zoom_to' }>,
  context: CommandContext
): CommandResult {
  return emitCanvasAction(
    context,
    { type: 'canvas_zoom_to', level: command.level },
    `Zoom set to ${command.level}`
  );
}

function executeCanvasPanTo(
  command: Extract<Command, { type: 'canvas_pan_to' }>,
  context: CommandContext
): CommandResult {
  return emitCanvasAction(
    context,
    { type: 'canvas_pan_to', position: command.position },
    `Panned to (${command.position.x}, ${command.position.y})`
  );
}

function executeCanvasResetView(context: CommandContext): CommandResult {
  return emitCanvasAction(context, { type: 'canvas_reset_view' }, 'Viewport reset');
}

// ============================================================================
// Public API
// ============================================================================

/**
 * Execute a parsed command against a workflow context.
 */
export function executeCommand(command: Command, context: CommandContext): CommandResult {
  if (context.workflowInterface === false && command.type.startsWith('interface_')) {
    return {
      ok: false,
      code: 'UNKNOWN_COMMAND',
      error:
        'This editor has no workflow interface, so `interface` commands are not available. Nothing was changed.'
    };
  }
  // A locked editor refuses every change; say so instead of failing silently.
  if (context.isLocked?.() && isDocumentChange(command)) {
    return {
      ok: false,
      code: 'LOCKED',
      error: 'The editor is locked (read-only), so this change was not made.'
    };
  }
  switch (command.type) {
    case 'add_node':
      return executeAddNode(command, context);
    case 'delete_node':
      return executeDeleteNode(command, context);
    case 'rename_node':
      return executeRenameNode(command, context);
    case 'set_config':
      return executeSetConfig(command, context);
    case 'get_config':
      return executeGetConfig(command, context);
    case 'info':
      return executeInfo(command, context);
    case 'connect':
      return executeConnect(command, context);
    case 'disconnect_ports':
      return executeDisconnectPorts(command, context);
    case 'disconnect_node':
      return executeDisconnectNode(command, context);
    case 'list_nodes':
      return executeListNodes(context);
    case 'list_edges':
      return executeListEdges(context);
    case 'list_types':
      return executeListTypes(context);
    case 'describe_type':
      return executeDescribeType(command, context);
    case 'search_types':
      return executeSearchTypes(command, context);
    case 'help':
      return executeHelp(command, context);
    case 'undo':
      return executeUndo(context);
    case 'redo':
      return executeRedo(context);
    case 'clear':
      return executeClear(command, context);
    case 'config_open':
      return executeConfigOpen(command, context);
    case 'select_node':
      return executeSelectNode(command, context);
    case 'swap_node':
      return executeSwapNode(command, context);
    case 'move_node':
      return executeMoveNode(command, context);
    case 'auto_layout':
      return executeAutoLayout(command, context);
    case 'beautify_layout':
      return executeBeautifyLayout(command, context);
    case 'inspect_node_layout':
      return executeInspectNodeLayout(command, context);
    case 'beautify_node':
      return executeBeautifyNode(command, context);
    case 'canvas_fit_view':
      return executeCanvasFitView(context);
    case 'canvas_zoom_in':
      return executeCanvasZoomIn(context);
    case 'canvas_zoom_out':
      return executeCanvasZoomOut(context);
    case 'canvas_zoom_to':
      return executeCanvasZoomTo(command, context);
    case 'canvas_pan_to':
      return executeCanvasPanTo(command, context);
    case 'canvas_reset_view':
      return executeCanvasResetView(context);
    case 'lanes_list':
      return executeLanesList(context);
    case 'move_to_lane':
      return executeMoveToLane(command, context);
    case 'set_lanes': {
      const layout = layoutOptionsFor({}, context);
      return layout.ok ? executeSetLanes(command, context, layout.options) : layout.result;
    }
    case 'lanes_rename':
      return executeLanesRename(command, context);
    case 'lanes_remove':
      return executeLanesRemove(command, context);
    case 'lanes_tidy': {
      const workflow = context.getWorkflow();
      if (!workflow) return { ok: false, error: 'No workflow loaded', code: 'NO_WORKFLOW' };
      const target = tidyTarget(command, workflow);
      if (!target.ok) return target.result;
      return executeBeautifyLayout(
        {
          type: 'beautify_layout',
          lanes: target.value,
          ...(command.dryRun && { dryRun: true })
        },
        context
      );
    }
    case 'bus_list':
      return executeBusList(context);
    case 'bus_create':
      return executeBusCreate(command, context);
    case 'bus_put':
      return executeBusPut(command, context);
    case 'bus_take_off':
      return executeBusTakeOff(command, context);
    case 'bus_plug':
      return executeBusPlug(command, context);
    case 'bus_rename':
      return executeBusRename(command, context);
    case 'bus_delete':
      return executeBusDelete(command, context);
    case 'interface_list':
      return executeInterfaceList(context);
    case 'interface_expose':
      return executeInterfaceExpose(command, context);
    case 'interface_add':
      return executeInterfaceAdd(command, context);
    case 'interface_remove':
      return executeInterfaceRemove(command, context);
    case 'interface_rename':
      return executeInterfaceRename(command, context);
    case 'interface_bind':
      return executeInterfaceBind(command, context);
    case 'interface_set':
      return executeInterfaceSet(command, context);
    case 'interface_pull':
      return executeInterfacePull(command, context);
    case 'interface_move':
      return executeInterfaceMove(command, context);
    case 'ports_list':
      return executePortsList(command, context);
    case 'ports_exposure':
      return executePortsExposure(command, context);
    case 'ports_move':
      return executePortsMove(command, context);
    case 'duplicate_node':
      return executeDuplicateNode(command, context);
    case 'workflow_get':
      return executeWorkflowGet(context);
    case 'workflow_set':
      return executeWorkflowSet(command, context);
    case 'playground_get':
      return executePlaygroundGet(context);
    case 'playground_chat':
      return executePlaygroundChat(command, context);
    default: {
      const _exhaustive: never = command;
      return {
        ok: false,
        error: `Command not yet implemented: ${(_exhaustive as Command).type}`,
        code: 'UNKNOWN_COMMAND'
      };
    }
  }
}
