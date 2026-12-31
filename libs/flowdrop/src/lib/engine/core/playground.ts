/**
 * What the graph edits need of a workflow's Playground chat settings: reading
 * the stored binding, and keeping its replies on nodes that exist.
 *
 * @module engine/core/playground
 */

import type { CoreChat, CoreInterface, CorePlayground, CorePortMapping } from './types.js';
import { DEFAULT_HISTORY_TURN_LIMIT, INPUT_TURNS, OUTPUT_TURNS } from './turns.js';

export const KNOWN_TURNS: ReadonlySet<string> = new Set([...INPUT_TURNS, ...OUTPUT_TURNS]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A binding in its full shape, every key present. Malformed parts are dropped
 * rather than trusted (the server refuses them on save); a history limit that
 * is not a positive integer falls back to the default.
 */
export function normalizePlaygroundChat(chat: unknown): CoreChat {
  const source = isRecord(chat) ? chat : {};
  const name = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null;
  const history = isRecord(source.history) ? source.history : null;
  const historyInput = history ? name(history.input) : null;
  const limit = history?.limit;
  const replies: CoreChat['replies'] = [];
  for (const reply of Array.isArray(source.replies) ? source.replies : []) {
    const nodeId = isRecord(reply) ? name(reply.node_id) : null;
    const port = isRecord(reply) ? name(reply.port) : null;
    if (nodeId !== null && port !== null) replies.push({ node_id: nodeId, port });
  }
  return {
    message: name(source.message),
    history:
      historyInput === null
        ? null
        : {
            input: historyInput,
            limit:
              typeof limit === 'number' && Number.isInteger(limit) && limit >= 1
                ? limit
                : DEFAULT_HISTORY_TURN_LIMIT
          },
    session_id: name(source.session_id),
    message_id: name(source.message_id),
    replies,
    sub_workflow_replies: source.sub_workflow_replies === true
  };
}

/** The interface inputs a binding fills (so a form must not ask for them). */
export function playgroundBoundInputs(binding: CoreChat): Set<string> {
  const ids = [
    binding.message,
    binding.history?.input ?? null,
    binding.session_id,
    binding.message_id
  ];
  return new Set(ids.filter((id): id is string => id !== null));
}

/** Whether a binding states anything at all (else it is the same as none). */
export function isPlaygroundChatSet(binding: CoreChat): boolean {
  return (
    playgroundBoundInputs(binding).size > 0 ||
    binding.replies.length > 0 ||
    binding.sub_workflow_replies
  );
}

/**
 * The `playground` value after replacing its stored binding. `null` (or a
 * binding that binds nothing) clears it: the workflow then has no stored
 * settings. Server-computed `resolved`/`source` are dropped, since they no
 * longer describe the workflow.
 */
export function withPlaygroundChat<P extends CorePlayground>(
  playground: P | undefined,
  chat: CoreChat | null
): P {
  const next = chat && isPlaygroundChatSet(chat) ? normalizePlaygroundChat(chat) : null;
  const rest = { ...(playground ?? { chat: null }), chat: next } as P;
  delete rest.resolved;
  delete rest.source;
  return rest;
}

/**
 * The `playground` value after a node swap: replies on `oldNodeId` move to
 * `newNodeId`, each on the output port its mapping names. A reply whose port
 * has no mapping is left as it was, so it shows as a reply on a missing node
 * rather than vanishing (as interface bindings do). The same object when no
 * reply is on the old node.
 */
export function rewritePlaygroundReplies<P extends CorePlayground>(
  playground: P | undefined,
  oldNodeId: string,
  newNodeId: string,
  portMappings: ReadonlyArray<CorePortMapping>
): P | undefined {
  if (!playground?.chat) return playground;
  const chat = normalizePlaygroundChat(playground.chat);
  if (!chat.replies.some((reply) => reply.node_id === oldNodeId)) return playground;
  const replies = chat.replies.map((reply) => {
    if (reply.node_id !== oldNodeId) return reply;
    const mapping = portMappings.find(
      (candidate) => candidate.direction === 'output' && candidate.oldPortId === reply.port
    );
    return mapping ? { node_id: newNodeId, port: mapping.newPortId } : reply;
  });
  return withPlaygroundChat(playground, { ...chat, replies });
}

/**
 * The workflow once the nodes `removed` names are gone: Playground replies on
 * them are dropped, so the stored binding never prints a reply from a node the
 * workflow no longer has (the server refuses such a save). The inputs stay:
 * they name interface entries, not nodes. When that leaves settings that bind
 * nothing, the interface's deprecated `turn` marks go too, or they would take
 * over as the chat. The same object when no reply is on a removed node, or
 * nothing is stored.
 */
export function withoutRepliesOnNodes<
  W extends { playground?: CorePlayground; interface?: CoreInterface }
>(workflow: W, removed: ReadonlySet<string>): W {
  if (!workflow.playground?.chat || removed.size === 0) return workflow;
  const chat = normalizePlaygroundChat(workflow.playground.chat);
  if (!chat.replies.some((reply) => removed.has(reply.node_id))) return workflow;
  const playground = withPlaygroundChat(workflow.playground, {
    ...chat,
    replies: chat.replies.filter((reply) => !removed.has(reply.node_id))
  });
  const next: W = { ...workflow, playground };
  if (playground.chat === null && workflow.interface !== undefined) {
    next.interface = withoutInterfaceTurns(workflow.interface);
  }
  return next;
}

/**
 * The interface with every deprecated `turn` mark this library knows removed
 * (and a history entry's `meta.limit`, which only `turn: history` gave a
 * meaning), for the step that moves the marks into Playground settings. Other
 * `meta` keys stay; an entry left with an empty `meta` loses the key. A turn
 * value from a newer server is not part of the move, so it stays and
 * round-trips verbatim.
 */
export function withoutInterfaceTurns<I extends CoreInterface>(
  workflowInterface: I | undefined
): I | undefined {
  if (workflowInterface === undefined) return undefined;
  const strip = <E extends NonNullable<I['inputs']>[number]>(entry: E): E => {
    if (entry.turn === undefined || !KNOWN_TURNS.has(entry.turn)) return entry;
    const next: E = { ...entry };
    delete next.turn;
    if (entry.turn === 'history' && next.meta && 'limit' in next.meta) {
      const meta = { ...next.meta };
      delete meta.limit;
      if (Object.keys(meta).length > 0) next.meta = meta;
      else delete next.meta;
    }
    return next;
  };
  return {
    ...workflowInterface,
    ...(workflowInterface.inputs && { inputs: workflowInterface.inputs.map(strip) }),
    ...(workflowInterface.outputs && { outputs: workflowInterface.outputs.map(strip) })
  };
}
