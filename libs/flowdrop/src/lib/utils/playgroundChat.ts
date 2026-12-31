/**
 * A workflow's chat binding (its Playground settings).
 *
 * Which interface input the person's message fills, which one receives recent
 * messages and the two ids, and which node output ports print as replies.
 * Stored per workflow by the Playground (`workflow.playground.chat`) and saved
 * with the workflow. A workflow without stored settings falls back to the
 * deprecated interface `turn` annotations until 3.0, and otherwise has no
 * chat until somebody sets it up.
 *
 * Pure functions over the workflow document: no store, no node graph (the
 * graph-aware checks are `playgroundChatIssues` in `workflowInterface.ts`),
 * never throw, never mutate their arguments.
 *
 * @module utils/playgroundChat
 */

import type {
  PlaygroundChatBinding,
  PlaygroundChatSource,
  PlaygroundReplyPort,
  Workflow,
  WorkflowInterface,
  WorkflowPlayground
} from '$lib/types/index.js';
import type { PlaygroundChatInputKey } from '$lib/utils/workflowInterface.js';
import { DEFAULT_HISTORY_TURN_LIMIT } from '$lib/types/index.js';
import {
  isPlaygroundChatSet,
  KNOWN_TURNS,
  normalizePlaygroundChat,
  playgroundBoundInputs,
  withPlaygroundChat,
  withoutInterfaceTurns
} from '../engine/core/playground.js';

export {
  isPlaygroundChatSet,
  normalizePlaygroundChat,
  playgroundBoundInputs,
  rewritePlaygroundReplies,
  withPlaygroundChat,
  withoutInterfaceTurns,
  withoutRepliesOnNodes
} from '../engine/core/playground.js';

/** The binding in effect for a workflow, and where it came from. */
export interface ResolvedPlaygroundChat {
  binding: PlaygroundChatBinding;
  source: PlaygroundChatSource;
}

/** A binding that binds nothing. */
export function emptyPlaygroundChat(): PlaygroundChatBinding {
  return {
    message: null,
    history: null,
    session_id: null,
    message_id: null,
    replies: [],
    sub_workflow_replies: false
  };
}

/**
 * The binding the deprecated interface `turn` annotations declare, or `null`
 * when no entry declares one. The first input per turn value wins (as on the
 * server); every output with `turn: reply` becomes a reply on the port it is
 * bound to.
 *
 * @deprecated since 2.11.0, removed in 3.0 with interface `turn`.
 */
export function interfaceTurnChat(
  workflowInterface: WorkflowInterface | undefined
): PlaygroundChatBinding | null {
  const inputs = workflowInterface?.inputs ?? [];
  const outputs = workflowInterface?.outputs ?? [];
  if (![...inputs, ...outputs].some((entry) => Boolean(entry.turn))) return null;

  const first = (turn: string) => inputs.find((entry) => entry.turn === turn);
  const history = first('history');
  const limit = history?.meta?.limit;
  const replies: PlaygroundReplyPort[] = [];
  for (const entry of outputs) {
    const target = entry.bindings[0];
    if (entry.turn === 'reply' && target) {
      replies.push({ node_id: target.nodeId, port: target.portId });
    }
  }
  return {
    message: first('message')?.id ?? null,
    history: history
      ? {
          input: history.id,
          limit:
            typeof limit === 'number' && Number.isInteger(limit) && limit > 0
              ? limit
              : DEFAULT_HISTORY_TURN_LIMIT
        }
      : null,
    session_id: first('session_id')?.id ?? null,
    message_id: first('message_id')?.id ?? null,
    replies,
    sub_workflow_replies: false
  };
}

/**
 * The binding in effect for the workflow as it is now, or `null` when the
 * workflow carries no `playground` key (a server before FlowDrop 2.7.0: the
 * caller keeps its pre-settings behaviour).
 *
 * The same rule the server applies: stored settings win, then the deprecated
 * interface `turn`, else nothing. An input name the interface no longer has
 * binds nothing. Computed from the document rather than read from
 * `playground.resolved`, which goes stale on the first edit.
 */
export function resolvePlaygroundChat(
  workflow: Pick<Workflow, 'interface' | 'playground'> | null | undefined
): ResolvedPlaygroundChat | null {
  const playground = workflow?.playground;
  if (playground === undefined) return null;

  const stored = playground.chat ? normalizePlaygroundChat(playground.chat) : null;
  const fromTurn = stored ? null : interfaceTurnChat(workflow?.interface);
  const binding = stored ?? fromTurn;
  if (binding === null) return { binding: emptyPlaygroundChat(), source: 'none' };

  const inputIds = new Set((workflow?.interface?.inputs ?? []).map((entry) => entry.id));
  const known = (id: string | null) => (id !== null && inputIds.has(id) ? id : null);
  const historyInput = binding.history ? known(binding.history.input) : null;
  return {
    binding: {
      ...binding,
      message: known(binding.message),
      history: binding.history && historyInput !== null ? binding.history : null,
      session_id: known(binding.session_id),
      message_id: known(binding.message_id)
    },
    source: stored ? 'settings' : 'interface_turn'
  };
}

/**
 * Whether a binding is half set: a message input is bound but no reply is,
 * so the person can type but nothing ever answers.
 */
export function isPlaygroundChatHalfSet(binding: PlaygroundChatBinding): boolean {
  return binding.message !== null && binding.replies.length === 0;
}

/** The binding in effect for the settings panel and the commands, and where it came from. */
export interface PlaygroundBindingInEffect {
  /** The stored binding, every key present; `null` = not set up. */
  stored: PlaygroundChatBinding | null;
  /** What the deprecated interface `turn` marks declare, when nothing is stored. */
  turnChat: PlaygroundChatBinding | null;
  /** Known `turn` marks left on the interface beside stored settings (ignored). */
  leftoverTurns: boolean;
  /** What the controls show: stored, else the marks, else an empty binding. */
  chat: PlaygroundChatBinding;
  source: 'settings' | 'interface_turn' | 'none';
}

/** The binding the settings panel shows (and the commands edit): stored, else the `turn` marks, else none. */
export function playgroundBindingInEffect(
  workflow: Pick<Workflow, 'interface' | 'playground'>
): PlaygroundBindingInEffect {
  const stored = workflow.playground?.chat
    ? normalizePlaygroundChat(workflow.playground.chat)
    : null;
  const turnChat = stored === null ? interfaceTurnChat(workflow.interface) : null;
  return {
    stored,
    turnChat,
    leftoverTurns: stored !== null && hasKnownInterfaceTurns(workflow.interface),
    chat: stored ?? turnChat ?? emptyPlaygroundChat(),
    source: stored ? 'settings' : turnChat ? 'interface_turn' : 'none'
  };
}

/** One edit of the chat binding (what the settings panel and the commands both make). */
export type PlaygroundChatChange =
  | {
      kind: 'input';
      key: PlaygroundChatInputKey;
      /** The interface input to bind; `null` unbinds. */
      id: string | null;
      /** History only: how many past messages (default: the current limit, else the default). */
      limit?: number;
    }
  | { kind: 'limit'; limit: number }
  | { kind: 'reply'; mode: 'add' | 'remove'; reply: PlaygroundReplyPort }
  | { kind: 'sub_replies'; on: boolean }
  | { kind: 'off' }
  /** Store the binding the deprecated `turn` marks declare and clear the marks. */
  | { kind: 'move_turns' };

/** A chat edit applied to a workflow. */
export interface PlaygroundChatEditResult {
  /** The next `playground` value. */
  playground: WorkflowPlayground;
  /** The binding after the edit (every key present). */
  chat: PlaygroundChatBinding;
  /**
   * The interface with its deprecated `turn` marks removed. Present only when
   * the edit moved them: any edit while marks are on the interface moves them
   * too, or clearing the binding would fall back to them.
   */
  interface?: WorkflowInterface;
}

/**
 * The one place a chat edit is made: the settings panel and the `playground
 * chat` command both call it. `null` when the edit changes nothing (nothing to
 * move, no history input to set a limit on, or the binding stays as it was),
 * so callers make no write and no undo step.
 */
export function editPlaygroundChat(
  workflow: Pick<Workflow, 'interface' | 'playground'>,
  edit: PlaygroundChatChange
): PlaygroundChatEditResult | null {
  const { stored, turnChat, leftoverTurns, chat: base } = playgroundBindingInEffect(workflow);

  let next: PlaygroundChatBinding;
  switch (edit.kind) {
    case 'move_turns':
      if (turnChat === null || !isPlaygroundChatSet(turnChat) || workflow.interface === undefined) {
        return null;
      }
      return {
        playground: withPlaygroundChat(workflow.playground, turnChat),
        chat: turnChat,
        interface: withoutInterfaceTurns(workflow.interface)
      };
    case 'off':
      next = emptyPlaygroundChat();
      break;
    case 'input':
      next =
        edit.key === 'history'
          ? {
              ...base,
              history:
                edit.id === null
                  ? null
                  : {
                      input: edit.id,
                      limit: edit.limit ?? base.history?.limit ?? DEFAULT_HISTORY_TURN_LIMIT
                    }
            }
          : { ...base, [edit.key]: edit.id };
      break;
    case 'limit':
      if (base.history === null) return null;
      next = { ...base, history: { ...base.history, limit: edit.limit } };
      break;
    case 'reply': {
      const others = base.replies.filter(
        (r) => !(r.node_id === edit.reply.node_id && r.port === edit.reply.port)
      );
      next = {
        ...base,
        replies: edit.mode === 'add' ? [...others, edit.reply] : others
      };
      break;
    }
    case 'sub_replies':
      next = { ...base, sub_workflow_replies: edit.on };
      break;
  }

  const movesTurns = (turnChat !== null || leftoverTurns) && workflow.interface !== undefined;
  const playground = withPlaygroundChat(workflow.playground, next);
  if (!movesTurns && JSON.stringify(playground.chat) === JSON.stringify(stored)) return null;
  return {
    playground,
    chat: next,
    ...(movesTurns ? { interface: withoutInterfaceTurns(workflow.interface) } : {})
  };
}

/**
 * The `playground` value a save sends: only the stored binding (`chat`), or
 * `undefined` when the workflow carries no Playground settings at all (a
 * server before FlowDrop 2.7.0, which must not receive the key).
 */
export function playgroundForSave(
  playground: WorkflowPlayground | undefined
): { chat: PlaygroundChatBinding | null } | undefined {
  if (playground === undefined) return undefined;
  return { chat: playground.chat ? normalizePlaygroundChat(playground.chat) : null };
}

/**
 * An interface edit that changes which input ids exist: one renamed (`id` →
 * `to`) or removed. Reported by `WorkflowInterfaceEditor` only when no other
 * input still carries `id`.
 */
export type InterfaceInputEdit =
  | { kind: 'rename'; id: string; to: string }
  | { kind: 'remove'; id: string };

/**
 * The `playground` value that follows an interface edit: a renamed input is
 * renamed in the stored binding, a removed one is unbound (so the binding
 * never names an input the interface no longer has, which the server refuses
 * on save). The same object when the binding does not name the input, or
 * nothing is stored.
 */
export function followInterfaceInputEdit(
  playground: WorkflowPlayground | undefined,
  edit: InterfaceInputEdit
): WorkflowPlayground | undefined {
  if (!playground?.chat) return playground;
  const chat = normalizePlaygroundChat(playground.chat);
  if (!playgroundBoundInputs(chat).has(edit.id)) return playground;
  const to = edit.kind === 'rename' && edit.to !== '' ? edit.to : null;
  const swap = (id: string | null) => (id === edit.id ? to : id);
  return withPlaygroundChat(playground, {
    ...chat,
    message: swap(chat.message),
    history:
      chat.history && chat.history.input === edit.id
        ? to === null
          ? null
          : { ...chat.history, input: to }
        : chat.history,
    session_id: swap(chat.session_id),
    message_id: swap(chat.message_id)
  });
}

/**
 * Whether the interface still carries a deprecated `turn` mark this library
 * knows (one `withoutInterfaceTurns` removes).
 */
export function hasKnownInterfaceTurns(workflowInterface: WorkflowInterface | undefined): boolean {
  const entries = [...(workflowInterface?.inputs ?? []), ...(workflowInterface?.outputs ?? [])];
  return entries.some((entry) => entry.turn !== undefined && KNOWN_TURNS.has(entry.turn));
}
