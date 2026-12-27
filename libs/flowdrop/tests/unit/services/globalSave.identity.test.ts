/**
 * What the real store holds after a save: the id the server gave a new workflow,
 * its revision, and the edits made meanwhile.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Workflow } from '$lib/types/index.js';
import { globalSaveWorkflow } from '$lib/services/globalSave.js';
import {
  createFlowDropInstance,
  type FlowDropInstance
} from '$lib/stores/instanceContainer.svelte.js';
import { defaultEndpointConfig } from '$lib/config/endpoints.js';
import { createTestNode, createTestWorkflow } from '../../utils/index.js';

interface Sent {
  method: string;
  url: string;
  body: Workflow;
}

let fd: FlowDropInstance;
let sent: Sent[];
/** Runs while the request is on its way. */
let during: (() => void) | null;
let answer: (request: Sent) => Partial<Workflow>;
let count = 0;

const save = () => globalSaveWorkflow({ instance: fd, features: { showToasts: false } });
const ids = () => fd.workflow.nodes.map((node) => node.id);
const flow = (id: string, nodeId = 'a') =>
  createTestWorkflow({ id, nodes: [createTestNode({ id: nodeId })], edges: [] });
const addNode = (id: string) => fd.workflow.addNode(createTestNode({ id }));

beforeEach(() => {
  sent = [];
  during = null;
  let revision = 0;
  answer = ({ method, body }) => ({
    ...body,
    id: method === 'POST' ? 'server-1' : body.id,
    revision: String(++revision)
  });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    // No impact check on this backend.
    if (String(url).includes('impact')) return new Response('{}', { status: 404 });
    const request = { method: init.method!, url: String(url), body: JSON.parse(String(init.body)) };
    sent.push(request);
    during?.();
    during = null;
    const data = answer(request);
    return new Response(JSON.stringify({ success: true, data }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  });
  fd = createFlowDropInstance({ id: `identity-${++count}` });
  fd.api.configure({ ...defaultEndpointConfig, baseUrl: '/api' });
  fd.workflow.initialize(flow(''));
});
afterEach(() => {
  fd.destroy();
  vi.unstubAllGlobals();
});

describe('the first save of a new workflow', () => {
  it('gives the store the id of the server, so the second save updates', async () => {
    await save();
    expect(fd.workflow.current?.id).toBe('server-1');
    expect(fd.workflow.isDirty).toBe(false);

    addNode('b');
    await save();
    expect(sent.map(({ method }) => method)).toEqual(['POST', 'PUT']);
    expect(sent[1].url).toContain('server-1');
  });

  it('also when the server keeps the id it was sent', async () => {
    answer = ({ body }) => body;
    await save();
    expect(fd.workflow.current?.id).toBe(sent[0].body.id);
    await save();
    expect(sent.map(({ method }) => method)).toEqual(['POST', 'PUT']);
  });

  it('keeps the edits made while it ran, and leaves them unsaved', async () => {
    during = () => {
      addNode('b');
      fd.workflow.updateName('Renamed');
    };
    await save();
    expect(ids()).toEqual(['a', 'b']);
    expect(fd.workflow.current?.name).toBe('Renamed');
    expect(fd.workflow.current?.id).toBe('server-1');
    expect(fd.workflow.isDirty).toBe(true);
  });

  it('takes what the server adds to the metadata, but not over an edit', async () => {
    answer = ({ body }) => ({
      ...body,
      id: 'server-1',
      metadata: { ...body.metadata, author: 'server', tags: ['server'] }
    });
    during = () => fd.workflow.batchUpdate({ metadata: { tags: ['mine'] } });
    await save();
    expect(fd.workflow.current?.metadata).toMatchObject({ author: 'server', tags: ['mine'] });
  });

  it('is no step to undo, and undo keeps the id', async () => {
    addNode('b');
    await save();
    expect(fd.historyBindings.undo()).toBe(true);
    expect(ids()).toEqual(['a']);
    expect(fd.workflow.current?.id).toBe('server-1');
    expect(fd.workflow.isDirty).toBe(true);

    expect(fd.historyBindings.redo()).toBe(true);
    expect(fd.workflow.isDirty).toBe(false);

    await save();
    expect(sent.map(({ method }) => method)).toEqual(['POST', 'PUT']);
  });
});

describe('another workflow loaded while a save runs', () => {
  for (const [name, id] of [
    ['first save', ''],
    ['later save', 'wf-1']
  ]) {
    it(`is left as it is by a ${name}`, async () => {
      fd.workflow.initialize(flow(id));
      addNode('b');
      during = () => {
        fd.workflow.initialize({ ...flow('other', 'x'), revision: 'other-7' });
        addNode('y');
      };
      await save();
      expect(fd.workflow.current?.id).toBe('other');
      expect(fd.workflow.current?.revision).toBe('other-7');
      expect(ids()).toEqual(['x', 'y']);
      expect(fd.workflow.isDirty).toBe(true);
    });
  }
});

it('a save is the save of this workflow when the server writes its id as a number', async () => {
  fd.workflow.initialize(flow('42'));
  answer = ({ body }) => ({ ...body, id: 42 as never, revision: '9' });
  during = () => fd.workflow.initialize(flow('42'));
  await save();
  expect(fd.workflow.current).toMatchObject({ id: '42', revision: '9' });
});

describe('undo after a save', () => {
  it('keeps the revision of the save, so the next one does not clash with it', async () => {
    fd.workflow.initialize({ ...flow('wf-1'), revision: '0' });
    addNode('b');
    await save();
    fd.historyBindings.undo();
    expect(ids()).toEqual(['a']);
    await save();
    expect(sent.map(({ body }) => body.revision)).toEqual(['0', '1']);
  });
});
