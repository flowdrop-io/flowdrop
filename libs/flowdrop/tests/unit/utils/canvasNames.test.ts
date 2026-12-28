/**
 * The canvas's names for a screen reader, and that none of them reach the
 * workflow: a wire or a node goes back to the store as it came.
 */
import { describe, expect, it } from 'vitest';
import { defaultMessages, mergeMessages } from '$lib/messages/index.js';
import {
  canvasTexts,
  createWireNamer,
  roleAttributes,
  withoutRole
} from '$lib/utils/canvasNames.js';
import type { WorkflowEdge } from '$lib/types/index.js';

const wire = (id: string, over: Partial<WorkflowEdge> = {}) =>
  ({ id, source: 'a', target: 'b', ...over }) as WorkflowEdge;
const labels: Record<string, string> = { a: 'Fetch', b: 'Summarize' };
const labelOf = (id: string) => labels[id] ?? id;

describe('createWireNamer', () => {
  it('names a wire by the steps it joins', () => {
    const [named] = createWireNamer().named([wire('e1')], labelOf, defaultMessages);
    expect(named.ariaLabel).toBe('Wire from Fetch to Summarize');
    expect(named.domAttributes).toEqual({ 'aria-roledescription': 'wire' });
  });

  it('gives the same array while nothing changed, and a new name after a rename', () => {
    const namer = createWireNamer();
    const wires = [wire('e1'), wire('e2', { target: 'c' })];
    const first = namer.named(wires, labelOf, defaultMessages);
    expect(namer.named([...wires], labelOf, defaultMessages)).toBe(first);
    const renamed = namer.named(
      wires,
      (id) => (id === 'c' ? 'Send' : labelOf(id)),
      defaultMessages
    );
    expect(renamed[0]).toBe(first[0]);
    expect(renamed[1].ariaLabel).toBe('Wire from Fetch to Send');
  });

  it('hands back the wire it was given, and strips a copy the canvas made', () => {
    const namer = createWireNamer();
    const plain = wire('e1');
    const [named] = namer.named([plain], labelOf, defaultMessages);
    expect(namer.unnamed([named])[0]).toBe(plain);
    expect(namer.unnamed([{ ...named, selected: true }])).toEqual([{ ...plain, selected: true }]);
  });

  it('strips its name from a wire that has attributes of its own', () => {
    const namer = createWireNamer();
    const own = wire('e1', { domAttributes: { 'aria-hidden': 'true' } });
    const [named] = namer.named([own], labelOf, defaultMessages);
    expect(namer.unnamed([{ ...named, selected: true }])).toEqual([{ ...own, selected: true }]);
  });

  it('strips the name of a wire that left the workflow, and only its own', () => {
    const namer = createWireNamer();
    const plain = wire('e1');
    const [named] = namer.named([plain], labelOf, defaultMessages);
    namer.named([], labelOf, defaultMessages);
    expect(namer.unnamed([{ ...named, selected: true }])).toEqual([{ ...plain, selected: true }]);
    expect(namer.unnamed([{ ...named, ariaLabel: 'Approved' }])[0].ariaLabel).toBe('Approved');
  });

  it('keeps a name that came with the wire', () => {
    const namer = createWireNamer();
    const own = wire('e1', { ariaLabel: 'Approved' });
    const [named] = namer.named([own], labelOf, defaultMessages);
    expect(named.ariaLabel).toBe('Approved');
    expect(namer.unnamed([{ ...named, selected: true }])[0].ariaLabel).toBe('Approved');
  });
});

it('withoutRole takes off its own attributes and leaves a host’s', () => {
  expect(withoutRole({ id: 'n', domAttributes: roleAttributes('note') })).toEqual({ id: 'n' });
  const host = { id: 'n', domAttributes: { 'data-x': 1 } };
  expect(withoutRole(host)).toBe(host);
});

it('canvasTexts says the host’s terms', () => {
  const messages = mergeMessages(defaultMessages, {
    terms: { step: { one: 'stage', many: 'stages' }, wire: { one: 'link', many: 'links' } }
  });
  const texts = JSON.stringify(canvasTexts(messages));
  expect(texts).toContain('select a stage');
  expect(texts).toContain('select a link');
});
