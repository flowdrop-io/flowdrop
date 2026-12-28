/**
 * The names of the things on the canvas: one term renames every English text
 * that uses it, and a text the host wrote itself stays as written.
 */
import { describe, expect, it } from 'vitest';
import { countTerms, defaultMessages, defaultTerms, mergeMessages } from '$lib/messages/index.js';
import type { MessagesOverride } from '$lib/messages/index.js';

const stage: MessagesOverride = { terms: { step: { one: 'stage', many: 'stages' } } };

describe('terms', () => {
  it('a renamed step changes the texts that name it, in the singular, the plural and with a capital', () => {
    const m = mergeMessages(defaultMessages, stage);
    expect(m.swimlanes.stepsStay).toBe('The stages stay');
    expect(m.swimlanes.lane({ name: 'Review', count: 1 })).toBe('Review, 1 stage');
    expect(m.swimlanes.lane({ name: 'Review', count: 2 })).toBe('Review, 2 stages');
    expect(m.compare.stepOnly({ label: 'A' })).toBe('Stage "A"');
    expect(m.bus.removeWire).toBe('Remove wire');
    expect(m.terms.note).toEqual(defaultTerms.note);
  });

  it('a text the host replaced wins over the term', () => {
    const m = mergeMessages(defaultMessages, {
      ...stage,
      swimlanes: { stepsStay: 'Nothing is deleted' }
    });
    expect(m.swimlanes.stepsStay).toBe('Nothing is deleted');
    expect(m.swimlanes.saidRemoved).toBe('Lanes removed. The stages stay.');
  });

  it('half a term keeps the other half, and no term at all changes nothing', () => {
    const m = mergeMessages(defaultMessages, { terms: { wire: { one: 'link' } } });
    expect(m.terms.wire).toEqual({ one: 'link', many: 'wires' });
    expect(mergeMessages(defaultMessages, { terms: {} })).toBe(defaultMessages);
    expect(mergeMessages(defaultMessages, { terms: defaultTerms })).toBe(defaultMessages);
  });

  it('gives the same tree for the same terms, so nothing renders again', () => {
    const again: MessagesOverride = { terms: { step: { one: 'stage', many: 'stages' } } };
    expect(mergeMessages(defaultMessages, again)).toBe(mergeMessages(defaultMessages, stage));
  });

  it('leaves the texts of another base alone', () => {
    const german = mergeMessages(defaultMessages, {
      swimlanes: { stepsStay: 'Die Schritte bleiben' }
    });
    expect(mergeMessages(german, stage).swimlanes.stepsStay).toBe('Die Schritte bleiben');
  });

  it('accepts an override typed and written for 2.22', () => {
    const override = {
      canvasStatus: { nodeCount: ({ n }: { n: number }) => `${n} Knoten` },
      contextMenu: { swap: 'Knoten tauschen' },
      chat: { suggestions: ['Eins', 'Zwei', 'Drei'] }
    } as const satisfies MessagesOverride;
    const m = mergeMessages(defaultMessages, override);
    expect(m.canvasStatus.nodeCount({ n: 2 })).toBe('2 Knoten');
    expect(m.contextMenu.swap).toBe('Knoten tauschen');
  });
});

describe('countTerms', () => {
  it.each([
    [{ step: 1 }, '1 step'],
    [{ step: 2, note: 1 }, '2 steps and 1 note'],
    [{ note: 2, step: 0 }, '2 notes'],
    [
      { wire: 1, item: 1, caption: 2, note: 1, step: 3 },
      '3 steps, 1 note, 2 captions, 1 item and 1 wire'
    ],
    [{}, '0 steps']
  ])('%o is "%s"', (counts, text) => expect(countTerms(defaultMessages, counts)).toBe(text));

  it('uses the host’s terms, and its own way to count and list', () => {
    expect(countTerms(mergeMessages(defaultMessages, stage), { step: 2 })).toBe('2 stages');
    const german = mergeMessages(defaultMessages, {
      terms: {
        step: { one: 'Schritt', many: 'Schritte' },
        note: { one: 'Notiz', many: 'Notizen' }
      },
      counted: { list: ({ parts }: { parts: string[] }) => parts.join(' und ') }
    });
    expect(countTerms(german, { step: 2, note: 1 })).toBe('2 Schritte und 1 Notiz');
  });

  it('falls back to English for a host’s own tree from before there were terms', () => {
    const { terms: _t, counted: _c, ...old } = defaultMessages;
    expect(countTerms(old, { step: 2, wire: 1 })).toBe('2 steps and 1 wire');
  });
});

describe('the English texts', () => {
  // "Step" in another sense, "wire" as a verb, and parameters of that name.
  const other = new Set([
    'bus.penDrawing',
    'bus.dataOnlyBody',
    'swimlanes.penSizing',
    'chat.tools.failedSummary',
    'workflowInterface.composerStep',
    'settingsPanel.undoHistoryLimitHelp'
  ]);

  it('have the right article for a renamed term', () => {
    const { canvas } = mergeMessages(defaultMessages, {
      terms: { step: { one: 'action', many: 'actions' } }
    });
    expect(canvas.selectHelp).toContain('select an action');
    expect(defaultMessages.canvas.selectHelp).toContain('select a step');
  });

  it('do not say node, edge or connection', () => {
    const allowed = new Set([
      // Not shown anywhere.
      'navigation.nodeConfigDescription',
      'interrupt.bubble.nodeIdTooltip',
      // The console keeps the words of its commands, and says so.
      'layout.consoleWords',
      // The border of the sidebar, and a console command.
      'settingsPanel.sidebarCollapsedHelp',
      'settingsPanel.assistantLayoutHelp',
      // The desktop bridge: a connection to a server, not a wire.
      'webmcp.bridge'
    ]);
    const found: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value))
          walk(child, path ? `${path}.${key}` : key);
        return;
      }
      // Of a function only its texts, without what is filled in.
      const text =
        typeof value === 'function'
          ? [...String(value).matchAll(/`(?:[^`\\]|\\.)*`|"[^"]*"|'[^']*'/g)].join(' ')
          : String(value);
      if (/\b(nodes?|edges?|connections?)\b/i.test(text.replace(/\$\{[^}]*\}/g, '')))
        found.push(path);
    };
    walk(defaultMessages, '');
    expect(found.filter((path) => ![...allowed].some((a) => path.startsWith(a))).join()).toBe('');
  });

  it('never spell out a step or a wire: a renamed term would not reach that text', () => {
    const found: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value))
          walk(child, path ? `${path}.${key}` : key);
        return;
      }
      const text = String(value).replace(/\$\{[^}]*\}|kind = step/g, '');
      if (/\b(steps?|wires?)\b/i.test(text)) found.push(path);
    };
    const { terms: _t, ...texts } = mergeMessages(defaultMessages, {
      terms: { step: { one: 'stage', many: 'stages' }, wire: { one: 'link', many: 'links' } }
    });
    walk(texts, '');
    expect(found.filter((path) => !other.has(path))).toEqual([]);
  });
});
