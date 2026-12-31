/**
 * The command reference and the `help` command.
 *
 * @module commands/help
 */

import type { Command, CommandContext, CommandResult, HelpResultData } from './types.js';

export interface CommandHelpRow {
  name: string;
  syntax: string;
  description: string;
}

export const COMMAND_HELP: Array<CommandHelpRow> = [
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

/** The rows as `help` writes them. */
export function helpLines(rows: readonly CommandHelpRow[]): string {
  return rows.map((c) => `  ${c.syntax} — ${c.description}`).join('\n');
}

export function executeHelp(
  command: Extract<Command, { type: 'help' }>,
  context: Pick<CommandContext, 'workflowInterface'>,
  all: readonly CommandHelpRow[] = COMMAND_HELP
): CommandResult {
  let commands: HelpResultData['commands'];
  const rows =
    context.workflowInterface === false ? all.filter((h) => h.name !== 'interface') : [...all];

  if (command.command) {
    commands = rows.filter((h) => h.name === command.command);
    if (commands.length === 0) {
      commands = rows; // Unknown command name — show all
    }
  } else {
    commands = rows;
  }

  const resultData: HelpResultData = { commands };

  const message = helpLines(commands);

  return {
    ok: true,
    message: command.command
      ? `Help for '${command.command}':\n${message}`
      : `Available commands:\n${message}`,
    data: resultData
  };
}
