/**
 * Command Classifier for LLM Chat Interface
 *
 * Determines whether a DSL command is read-only or mutating,
 * so the UI knows which commands can auto-execute and which
 * need user approval.
 *
 * @module chat/commandClassifier
 */

import type { Command } from '../commands/types.js';

/** Commands that only read workflow state without modifying it */
const READ_ONLY_COMMANDS: ReadonlySet<string> = new Set<Command['type']>([
  'list_nodes',
  'list_edges',
  'list_types',
  'describe_type',
  'search_types',
  'info',
  'get_config',
  'inspect_node_layout',
  'lanes_list',
  'bus_list',
  'interface_list',
  'ports_list',
  'workflow_get',
  'playground_get',
  'help'
]);

/**
 * Determine whether a DSL command type is mutating (modifies workflow state).
 *
 * The read-only set is the listing and inspecting commands: the node, edge
 * and type lists, `describe_type`, `search_types`, `info`, `get_config`,
 * `inspect_node_layout`, `lanes_list`, `bus_list`, `interface_list`, `ports_list`, `workflow_get`,
 * `playground_get` and `help`. All other commands, including the view
 * commands, are considered mutating and return true.
 *
 * @param commandType - The command type string (e.g., "add_node", "list_nodes")
 * @returns true if the command modifies workflow state, false if read-only
 */
export function isMutatingCommand(commandType: string): boolean {
  return !READ_ONLY_COMMANDS.has(commandType);
}

/**
 * Commands that rewrite the position of *existing* nodes.
 *
 * Viewport commands (`canvas fitview`, zoom, pan) are deliberately absent —
 * they only move the camera and leave the stored arrangement intact.
 */
// `set_lanes` arranges the nodes it lists. `move_to_lane` places only what it names,
// as `move_node` does, so it is not here.
const LAYOUT_COMMANDS = new Set([
  'auto_layout',
  'beautify_layout',
  'beautify_node',
  'lanes_tidy',
  'set_lanes'
]);

/**
 * Determine whether a DSL command type re-arranges existing node positions.
 *
 * Used by the AI panel to honour the `chatAllowLayoutChanges` behaviour setting:
 * when layout changes are disallowed, these commands are skipped instead of
 * executed so a hand-crafted layout survives an assistant batch (issue #36).
 *
 * @param commandType - The command type string (e.g., "beautify_layout")
 * @returns true if the command repositions existing nodes
 */
export function isLayoutCommand(commandType: string): boolean {
  return LAYOUT_COMMANDS.has(commandType);
}

/**
 * Commands that drive the editor's *view* — selection, the config panel, the
 * canvas viewport — and touch nothing in the workflow document.
 *
 * They are still mutating in {@link isMutatingCommand}'s sense (the chat panel
 * keeps them click-to-apply), but a consumer that gates on "can this alter the
 * user's document" can let them through: there is nothing to undo.
 */
export const VIEW_COMMAND_TYPES = [
  'select_node',
  'config_open',
  'canvas_fit_view',
  'canvas_zoom_in',
  'canvas_zoom_out',
  'canvas_zoom_to',
  'canvas_pan_to',
  'canvas_reset_view'
] as const satisfies readonly Command['type'][];

const VIEW_COMMANDS: ReadonlySet<string> = new Set(VIEW_COMMAND_TYPES);

/**
 * Determine whether a DSL command type only changes what the editor shows —
 * selection, an open panel, the viewport — and leaves the workflow itself as it was.
 *
 * @param commandType - The command type string (e.g., "canvas_zoom_in")
 * @returns true if the command changes the view and not the document
 */
export function isViewCommand(commandType: string): boolean {
  return VIEW_COMMANDS.has(commandType);
}

/** Commands whose `dryRun` flag really is a preview: they report and change nothing. */
const DRY_RUN_COMMANDS: ReadonlySet<string> = new Set([
  'beautify_layout',
  'beautify_node',
  'lanes_tidy'
]);

/**
 * Whether running a command would change the user's workflow document: it is
 * mutating and is not a view command. The lock check, the approval gate and
 * the layout opt-out all ask this one question.
 *
 * `dryRun` is honoured only where the command is a preview
 * (`beautify_layout`, `beautify_node`, `lanes_tidy`). On any other command the flag is
 * ignored, so a `delete_node` with `dryRun: true` is still a change and a
 * locked or read-only editor refuses it.
 *
 * @param command - The command, or any object with a `type` (and optional `dryRun`)
 */
export function isDocumentChange(command: { type: string; dryRun?: boolean }): boolean {
  if (command.dryRun === true && DRY_RUN_COMMANDS.has(command.type)) return false;
  return isMutatingCommand(command.type) && !isViewCommand(command.type);
}
