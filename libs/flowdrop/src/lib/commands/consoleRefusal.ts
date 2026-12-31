/**
 * The editor Console's verbs, for what reads command lines without being the
 * Console. Apart from `console.ts`, which needs the stores and the network.
 *
 * @module commands/consoleRefusal
 */

/** Each verb, with the WebMCP tool that does the same for an agent, if any. */
export const CONSOLE_VERB_TOOLS = {
  session: null,
  mode: 'set_editor_mode (get_editor_mode reads it)',
  runs: null,
  save: 'save',
  export: null
} as const;

export type ConsoleVerbName = keyof typeof CONSOLE_VERB_TOOLS;

/**
 * The refusal for a Console line given to something that is not the Console
 * (the editing DSL, `runCommand`): it names the WebMCP tool where one exists.
 * `null` when the line is not a Console line.
 */
export function consoleRefusal(input: string): string | null {
  const first = input.trim().match(/^(\S+)/)?.[1];
  const verb = first?.toLowerCase();
  if (!verb || !Object.hasOwn(CONSOLE_VERB_TOOLS, verb)) return null;
  const tool = CONSOLE_VERB_TOOLS[verb as ConsoleVerbName];
  const hint = tool ? ` An agent can use the ${tool} tool.` : '';
  return `\`${verb}\` runs only in the editor Console; it is not one of the editing commands.${hint}`;
}
