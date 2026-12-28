/**
 * Which node types are offered, and how a type is marked. The host decides both
 * (`NodeMetadata.palette`, `can` and `marker`); every place that lists types to add
 * or swap to reads the answer here, so people and agents see the same list.
 */
import type {
  ConfigEditOptions,
  NodeMetadata,
  NodeTypeMarker,
  WorkflowNode
} from '../types/index.js';

/** Whether a type is offered when adding a node or swapping to another type. */
export function isOffered(type: Pick<NodeMetadata, 'palette' | 'can'>): boolean {
  return type.palette?.hidden !== true && type.can?.add !== false;
}

/** The types to list when adding or swapping, in the order they came. */
export function offeredTypes(types: NodeMetadata[] | undefined): NodeMetadata[] {
  return (types ?? []).filter(isOffered);
}

/** The type as the host lists it now; what a workflow saved with its node may be older. */
export function currentType(
  saved: NodeMetadata | undefined,
  types: NodeMetadata[] | undefined
): NodeMetadata | undefined {
  return types?.find((type) => type.node_type_id === saved?.node_type_id) ?? saved;
}

/** Whether another node of this node's type may be added. Hidden is not forbidden. */
export function mayAdd(
  saved: NodeMetadata | undefined,
  types: NodeMetadata[] | undefined
): boolean {
  return currentType(saved, types)?.can?.add !== false;
}

/** Whether a node has no config panel (`configEdit.hidePanel`, on the node itself or its type). */
export function hidesPanel(
  node: Pick<WorkflowNode, 'data'>,
  types: NodeMetadata[] | undefined
): boolean {
  const own = node.data.extensions?.configEdit as ConfigEditOptions | undefined;
  const hidden = own?.hidePanel ?? currentType(node.data.metadata, types)?.configEdit?.hidePanel;
  return hidden === true;
}

/** A type's marker with its tone settled, or undefined when it has none to show. */
export function markerOf(
  type: Pick<NodeMetadata, 'marker'> | undefined
): (NodeTypeMarker & { tone: NonNullable<NodeTypeMarker['tone']> }) | undefined {
  const marker = type?.marker;
  // Host data: a marker without text would be an empty pill.
  if (!marker || typeof marker.label !== 'string' || marker.label.trim() === '') return undefined;
  const tone = marker.tone === 'info' || marker.tone === 'warning' ? marker.tone : 'neutral';
  return { ...marker, tone };
}

/** A row's accessible name with the marker's word at its end: "Add Echo, Deprecated". */
export function withMarker(name: string, type: Pick<NodeMetadata, 'marker'>): string {
  const marker = markerOf(type);
  return marker ? `${name}, ${marker.label}` : name;
}

/** A row's tooltip: the description, then what the marker has to say. */
export function typeTooltip(
  type: Pick<NodeMetadata, 'marker'>,
  description?: string
): string | undefined {
  return [description, markerOf(type)?.message].filter(Boolean).join('\n') || undefined;
}
