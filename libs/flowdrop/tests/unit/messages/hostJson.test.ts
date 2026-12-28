/** `messages` as a backend may send it: JSON has no functions, and PHP writes `[]` for an empty object. */
import { afterEach, beforeEach, expect, it, vi, type MockInstance } from 'vitest';
import { countTerms, defaultMessages, mergeMessages } from '$lib/messages/index.js';
import type { MessagesOverride } from '$lib/messages/index.js';

const merge = (json: unknown) => mergeMessages(defaultMessages, json as MessagesOverride);
let warn: MockInstance;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

it.each([[[]], [null], [{}], [{ swap: [], terms: [] }], [{ swap: null, terms: { step: [] } }]])(
  '%j changes nothing, without a word',
  (json) => {
    expect(merge(json)).toBe(defaultMessages);
    expect(warn).not.toHaveBeenCalled();
  }
);

it('a string does for a text with parameters', () => {
  const messages = merge({ deleteQuestion: 'Weg damit?', swap: { lost: 'Etwas geht verloren' } });
  expect(messages.deleteQuestion({ what: '2 steps' })).toBe('Weg damit?');
  expect(messages.swap.lost({ n: 2 })).toBe('Etwas geht verloren');
  expect(warn).not.toHaveBeenCalled();
});

it('leaves out what has the wrong shape, says which once, and keeps the rest', () => {
  const json = {
    terms: { step: 'Schritt', wire: { one: 'Draht', many: 'Drähte' } },
    swap: 'Tauschen',
    common: { save: { text: 'Sichern' }, cancel: 'Abbrechen' }
  };
  const messages = merge(json);
  merge(json);
  expect(countTerms(messages, { step: 2, wire: 2 })).toBe('2 steps and 2 Drähte');
  expect(messages.swap.title).toBe(defaultMessages.swap.title);
  expect(messages.common.save).toBe(defaultMessages.common.save);
  expect(messages.common.cancel).toBe('Abbrechen');
  const said = warn.mock.calls.map(([text]) => String(text));
  expect(said).toHaveLength(3);
  for (const path of ['messages.terms.step', 'messages.swap', 'messages.common.save'])
    expect(said.join('\n')).toContain(`${path} should be`);
});

it('a list can be replaced and emptied, and nothing else goes there', () => {
  const [suggestions, now] = [
    (json: unknown) => merge({ chat: { suggestions: json } }).chat.suggestions,
    defaultMessages.chat.suggestions
  ];
  expect(suggestions([])).toEqual([]);
  expect(suggestions(now.slice(0, 1))).toEqual(now.slice(0, 1));
  expect(suggestions('Hilfe')).toBe(now);
});

it('an override read back can still be called', () => {
  // The type says function only; svelte-check fails here if it also allows a string.
  const override: MessagesOverride = { deleteQuestion: ({ what }) => `Weg mit ${what}?` };
  expect(override.deleteQuestion?.({ what: '2 steps' })).toBe('Weg mit 2 steps?');
});
