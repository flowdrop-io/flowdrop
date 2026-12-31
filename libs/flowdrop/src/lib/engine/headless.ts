/**
 * Command lines run on a workflow without an editor: plain JSON in, plain JSON
 * out, the input never changed. A preview: it runs `delete`, `swap` and `help`.
 *
 * Built into one self-contained file by `pnpm run build:headless`.
 *
 * @module engine/headless
 */

import { consoleRefusal, CONSOLE_VERB_TOOLS } from '../commands/consoleRefusal.js';
import { executeDeleteNode, executeSwapNode, type EditContext } from '../commands/editCommands.js';
import { COMMAND_HELP, executeHelp, helpLines, type CommandHelpRow } from '../commands/help.js';
import { parseCommand } from '../commands/parser.js';
import {
  buildTypeMap,
  type Command,
  type CommandErrorCode,
  type CommandResult
} from '../commands/types.js';
import type { NodeMetadata, Workflow } from '../types/index.js';
import { apply } from './core/apply.js';
import { followSwap } from './core/swap.js';
import { settle } from './drawing/settle.js';

export type { CommandHelpRow };

export interface RunInput {
  workflow: Workflow;
  /** Every node type, with those the user may not add (`can.add: false`). */
  nodeTypes: NodeMetadata[];
  settings?: { workflowInterface?: boolean };
  commands: string[];
}

export type RunErrorCode = CommandErrorCode | 'EDITOR_REQUIRED' | 'NOT_IN_PREVIEW';

export interface RunFailure {
  ok: false;
  /** Which command failed, counted from 0. */
  position: number;
  code: RunErrorCode;
  values: Record<string, string>;
  message: string;
}

export type RunOutput = { ok: true; workflow: Workflow; results: CommandResult[] } | RunFailure;

/** First words of the lines that need an open editor; the one list of them. */
const EDITOR_ONLY = new Set([
  'undo',
  'redo',
  'config',
  'select',
  'canvas',
  ...Object.keys(CONSOLE_VERB_TOOLS)
]);

/** The command reference, without what needs an open editor. */
export function commandHelp(): CommandHelpRow[] {
  return COMMAND_HELP.filter((row) => !EDITOR_ONLY.has(row.name)).map((row) => ({ ...row }));
}

/** {@link commandHelp} as `help` writes it. */
export function commandHelpText(): string {
  return `Available commands:\n${helpLines(commandHelp())}`;
}

/** What the failing command was about. */
function valuesOf(command: Command, code: CommandErrorCode): Record<string, string> {
  if (command.type === 'delete_node') return { node: command.nodeId };
  if (command.type !== 'swap_node') return {};
  return code === 'NODE_NOT_FOUND' ? { node: command.nodeId } : { type: command.newTypeId };
}

function run({ workflow: start, nodeTypes, settings, commands }: RunInput): RunOutput {
  let workflow = start;

  const context: EditContext = {
    getWorkflow: () => workflow,
    stored: true,
    nodeTypes,
    typeMap: buildTypeMap(nodeTypes),
    dispatch: {
      removeNode(id) {
        const result = apply(workflow, { type: 'delete', id }, { nodeTypes });
        if (result.ok) workflow = settle(workflow, result.workflow);
      },
      swapNode(swap) {
        const { oldNodeId, newNodeId, portMappings = [] } = swap;
        workflow = settle(
          workflow,
          followSwap(workflow, swap),
          oldNodeId && newNodeId
            ? { from: oldNodeId, to: newNodeId, ports: portMappings }
            : undefined
        );
      },
      // Only for a host without `swapNode`.
      batchUpdate() {}
    }
  };

  const results: CommandResult[] = [];
  for (const [position, line] of commands.entries()) {
    const verb = line.trim().split(/\s+/)[0].toLowerCase();
    const failure = (
      code: RunErrorCode,
      message: string,
      values: Record<string, string>
    ): RunFailure => ({ ok: false, position, code, values, message });

    const consoleLine = consoleRefusal(line);
    if (consoleLine) return failure('EDITOR_REQUIRED', consoleLine, { command: verb });

    const parsed = parseCommand(line);
    if (!parsed.ok) return failure('PARSE_ERROR', parsed.error, { line });
    const { command } = parsed;

    if (EDITOR_ONLY.has(verb)) {
      return failure(
        'EDITOR_REQUIRED',
        `\`${verb}\` needs an open editor, so it cannot run here.`,
        { command: verb }
      );
    }

    let result: CommandResult;
    switch (command.type) {
      case 'delete_node':
        result = executeDeleteNode(command, context);
        break;
      case 'swap_node':
        result = executeSwapNode(command, context);
        break;
      case 'help':
        result = executeHelp(command, settings ?? {}, commandHelp());
        break;
      default:
        return failure(
          'NOT_IN_PREVIEW',
          `\`${verb}\` is not in this preview, which runs delete, swap and help.`,
          { command: verb }
        );
    }
    if (!result.ok) return failure(result.code, result.error, valuesOf(command, result.code));
    results.push(result);
  }

  return { ok: true, workflow, results };
}

/**
 * Run command lines one after the other. All of them succeed, or the first that
 * fails is reported and no workflow comes back.
 */
export function runCommands(input: RunInput): RunOutput {
  // Through JSON, so what comes back shares nothing with what came in.
  return JSON.parse(JSON.stringify(run(input))) as RunOutput;
}
