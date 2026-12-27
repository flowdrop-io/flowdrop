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
import { logger } from '$lib/utils/logger.js';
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
/** The saved workflow, or a refusal. */
let answer: (request: Sent) => Partial<Workflow> | Response;
let count = 0;

const save = () => globalSaveWorkflow({ instance: fd, features: { showToasts: false } });
const ids = () => fd.workflow.nodes.map((node) => node.id);
const flow = (id: string, nodeId = 'a') =>
  createTestWorkflow({ id, nodes: [createTestNode({ id: nodeId })], edges: [] });
const refuse = (status: number, error_code: string, more = {}) =>
  new Response(JSON.stringify({ success: false, error: 'no', error_code, ...more }), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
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
    if (data instanceof Response) return data;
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

describe('the workflow in the editor changes while a save runs', () => {
  it('a workflow the host puts there with updateWorkflow keeps its own id', async () => {
    during = () => fd.workflow.updateWorkflow(flow('other', 'x'));
    await save();
    expect(fd.workflow.current?.id).toBe('other');
    expect(fd.workflow.current?.revision).toBeUndefined();
    expect(fd.workflow.isDirty).toBe(true);
  });

  it('the same one loaded again does not get the revision of what it lacks', async () => {
    fd.workflow.initialize({ ...flow('wf-1'), revision: '0' });
    addNode('b');
    during = () => fd.workflow.initialize({ ...flow('wf-1'), revision: '0' });
    await save();
    expect(ids()).toEqual(['a']);
    expect(fd.workflow.current?.revision).toBe('0');
  });

  it('takes the id when the host puts the same workflow back in onBeforeSave', async () => {
    await globalSaveWorkflow({
      instance: fd,
      features: { showToasts: false },
      eventHandlers: {
        onBeforeSave: async (workflow) => fd.workflow.initialize({ ...workflow, name: 'Stamped' })
      }
    });
    expect(fd.workflow.current?.id).toBe('server-1');
  });

  it('a save asked for the new one is not answered by the old one', async () => {
    fd.workflow.initialize(flow('wf-1'));
    let second: Promise<boolean> | null = null;
    during = () => {
      fd.workflow.initialize(flow('other', 'x'));
      addNode('y');
      second = save();
    };
    await save();
    expect(await second).toBe(true);
    expect(sent.map(({ body }) => body.id)).toEqual(['wf-1', 'other']);
    expect(fd.workflow.isDirty).toBe(false);
  });

  it('a conflict of the old one asks nothing about the new one', async () => {
    fd.workflow.initialize(flow('wf-1'));
    answer = () => refuse(409, 'CONFLICT', { details: { current: '9' } });
    during = () => fd.workflow.initialize(flow('other', 'x'));
    const onSaveError = vi.fn();
    await expect(
      globalSaveWorkflow({
        instance: fd,
        features: { showToasts: false },
        eventHandlers: { onSaveError }
      })
    ).rejects.toThrow();
    expect(onSaveError.mock.calls[0][1].id).toBe('wf-1');
    await fd.saveConflict.keepMine();
    expect(sent).toHaveLength(1);
  });

  it('a conflict that waits for an answer goes with its workflow', async () => {
    fd.workflow.initialize(flow('wf-1'));
    answer = () => refuse(409, 'CONFLICT', { details: { current: '9' } });
    await expect(save()).rejects.toThrow();
    fd.workflow.initialize({ ...flow('other', 'x'), revision: '1' });
    addNode('y');
    await fd.saveConflict.keepMine();
    await fd.saveConflict.loadTheirs();
    expect(sent).toHaveLength(1);
    expect(fd.workflow.current).toMatchObject({ id: 'other', revision: '1' });
    expect(ids()).toEqual(['x', 'y']);
  });
});

describe('what the server adds on the first save', () => {
  it('stays after undo and redo, and leaves the workflow saved', async () => {
    answer = ({ body }) => ({
      ...body,
      id: 'server-1',
      metadata: { ...body.metadata, createdAt: '2030-01-01T00:00:00Z', author: 'server' }
    });
    addNode('b');
    await save();
    fd.historyBindings.undo();
    expect(fd.workflow.current?.metadata.author).toBe('server');
    fd.historyBindings.redo();
    expect(fd.workflow.current?.metadata.createdAt).toBe('2030-01-01T00:00:00Z');
    expect(fd.workflow.isDirty).toBe(false);
  });

  it('an answer without an id is logged', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    answer = () => ({ name: 'x' });
    await save();
    expect(warn.mock.calls.flat().join(' ')).toContain('no id for the new workflow');
    warn.mockRestore();
  });
});

describe('a create whose answer was lost', () => {
  it('is not sent again by itself', async () => {
    answer = () => refuse(504, '');
    await expect(save()).rejects.toThrow();
    expect(sent).toHaveLength(1);
  });

  it('uses the same id the next time, and another one for another workflow', async () => {
    answer = () => refuse(504, '');
    await expect(save()).rejects.toThrow();
    addNode('b');
    await expect(save()).rejects.toThrow();
    fd.workflow.initialize(flow(''));
    await expect(save()).rejects.toThrow();
    const [first, second, other] = sent.map(({ body }) => body.id);
    expect(first).toBeTruthy();
    expect(second).toBe(first);
    expect(other).not.toBe(first);
  });

  it('becomes an update with what is there now when the server has the id', async () => {
    let stored: string | null = null;
    answer = ({ method, body }) => {
      if (method === 'PUT') return { ...body, revision: '2' };
      if (stored === body.id) return refuse(409, 'WORKFLOW_ID_CONFLICT');
      stored = body.id;
      return refuse(504, '');
    };
    await expect(save()).rejects.toThrow();
    addNode('b');
    expect(await save()).toBe(true);
    expect(sent.map(({ method }) => method)).toEqual(['POST', 'POST', 'PUT']);
    expect(sent[2].url).toContain(stored!);
    expect(sent[2].body.nodes.map((node) => node.id)).toEqual(['a', 'b']);
    expect(fd.workflow.current).toMatchObject({ id: stored, revision: '2' });
    expect(fd.workflow.isDirty).toBe(false);
  });

  it('other refusals stay refusals', async () => {
    answer = () => refuse(409, 'WORKFLOW_MANAGED');
    await expect(save()).rejects.toThrow();
    expect(sent).toHaveLength(1);
    expect(fd.workflow.current?.id).toBe('');
  });

  it('has the id from the refusal on, also when the update after it fails', async () => {
    answer = ({ method }) =>
      method === 'POST' ? refuse(409, 'WORKFLOW_ID_CONFLICT') : refuse(422, '');
    await expect(save()).rejects.toThrow();
    expect(fd.workflow.current?.id).toBe(sent[0].body.id);
    expect(fd.workflow.isDirty).toBe(false);
    // So a duplicate of it is not saved over it.
    fd.workflow.updateWorkflow({ ...fd.workflow.current!, id: '' });
    await expect(save()).rejects.toThrow();
    expect(sent.at(-2)!.method).toBe('POST');
    expect(sent.at(-2)!.body.id).not.toBe(sent[0].body.id);
  });

  it('uses the same id when an edit fills in the creation date', async () => {
    const { createdAt: _createdAt, ...metadata } = flow('').metadata;
    fd.workflow.initialize({ ...flow(''), metadata: metadata as Workflow['metadata'] });
    answer = () => refuse(504, '');
    await expect(save()).rejects.toThrow();
    addNode('b');
    fd.workflow.batchUpdate({ metadata: { createdAt: '2031-01-01T00:00:00Z' } });
    await expect(save()).rejects.toThrow();
    expect(sent[1].body.id).toBe(sent[0].body.id);
  });
});

describe('the next new workflow is another one', () => {
  const blank = (createdAt: string, nodeId: string): Workflow => {
    const workflow = flow('', nodeId);
    return { ...workflow, metadata: { ...workflow.metadata, createdAt } };
  };

  it('when the host brings it without a load, after a save and after a failed one', async () => {
    await save();
    // A duplicate: the same creation date, without the id.
    fd.workflow.updateWorkflow({ ...fd.workflow.current!, id: '' });
    answer = () => refuse(504, '');
    await expect(save()).rejects.toThrow();
    fd.workflow.updateWorkflow(blank('2031-01-01T00:00:00Z', 'x'));
    await expect(save()).rejects.toThrow();
    expect(sent.map(({ method }) => method)).toEqual(['POST', 'POST', 'POST']);
    expect(new Set(sent.map(({ body }) => body.id)).size).toBe(3);
  });

  it('when it is loaded while onBeforeSave waits', async () => {
    fd.workflow.initialize(blank('2031-01-01T00:00:00Z', 'a'));
    await globalSaveWorkflow({
      instance: fd,
      features: { showToasts: false },
      eventHandlers: {
        onBeforeSave: async () => fd.workflow.initialize(blank('2032-01-01T00:00:00Z', 'x'))
      }
    });
    expect(fd.workflow.current?.id).toBe('');
    expect(ids()).toEqual(['x']);
  });
});
