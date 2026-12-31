/**
 * The chat-turn values of an interface entry and the history default.
 *
 * @module engine/core/turns
 */

/** @deprecated since 2.11.0, removed in 3.0, with interface `turn`. */
export const INPUT_TURNS = ['message', 'history', 'session_id', 'message_id'] as const;

/** @deprecated since 2.11.0, removed in 3.0, with interface `turn`. */
export const OUTPUT_TURNS = ['reply'] as const;

export const DEFAULT_HISTORY_TURN_LIMIT = 10;
