/**
 * A store write that leaves what buses depend on alone does not walk them.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFlowDropInstance } from '$lib/stores/instanceContainer.svelte.js';
import { plugBus } from '$lib/utils/bus/edits.js';
import { readBus, readBuses } from '$lib/utils/bus/read.js';
import type { Workflow } from '$lib/types/index.js';
import { withBus } from './fixtures.js';

vi.mock('$lib/utils/bus/read.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('$lib/utils/bus/read.js')>();
  return { ...actual, readBus: vi.fn(actual.readBus) };
});

let loads = 0;

function loaded(source: Workflow) {
  const fd = createFlowDropInstance({ id: `passes-${++loads}` });
  fd.workflow.initialize(source);
  vi.mocked(readBus).mockClear();
  return fd.workflow;
}

const plugged = () => plugBus(withBus(), { busId: 'bus', nodeId: 'merge.1' });
const bus = (document: Workflow) => readBuses(document).get('bus')!;

describe('writes that cannot change a bus', () => {
  beforeEach(() => vi.mocked(readBus).mockClear());

  it('a name edit, a move and a new revision do not read one', () => {
    const store = loaded(plugged());

    store.updateName('Renamed');
    store.updateNode('read.1', { position: { x: 5, y: 5 } });
    store.updateNodes(store.nodes.map((n) => ({ ...n, position: { x: 9, y: 9 } })));
    store.acknowledgeServer({ revision: '2' });

    expect(readBus).not.toHaveBeenCalled();
  });
});

describe('config edits that take a port away', () => {
  it('a removed dynamic input loses its plug once the edit is finished', () => {
    const store = loaded(plugged());
    const { data } = store.nodes.find((n) => n.id === 'merge.1')!;
    expect(bus(store.current!).plugs).toHaveLength(1);

    store.updateNodeConfig('merge.1', {
      data: { ...data, config: { ...data.config, dynamicInputs: [] } }
    });
    store.finalizeNodeConfig();

    expect(bus(store.current!).plugs).toEqual([]);
  });

  it('a removed dynamic output loses its line once the edit is finished', () => {
    const source = withBus();
    const read = source.nodes.find((n) => n.id === 'read.1')!;
    read.data.config = { dynamicOutputs: [{ name: 'extra', label: 'extra', dataType: 'string' }] };
    const lines = { ...source.metadata.buses!.bus.lines, extra: { from: 'read.1-output-extra' } };
    source.metadata.buses = { bus: { ...source.metadata.buses!.bus, lines } };
    const store = loaded(source);
    const { data } = store.nodes.find((n) => n.id === 'read.1')!;
    expect(Object.keys(bus(store.current!).lines)).toContain('extra');

    store.updateNodeConfig('read.1', { data: { ...data, config: { dynamicOutputs: [] } } });
    store.finalizeNodeConfig();

    expect(Object.keys(bus(store.current!).lines)).not.toContain('extra');
  });

  it('a config changed in place and written back as the same workflow is seen', () => {
    const store = loaded(plugged());
    store.nodes.find((n) => n.id === 'merge.1')!.data.config!.dynamicInputs = [];

    store.updateWorkflow(store.current!);

    expect(bus(store.current!).plugs).toEqual([]);
  });
});
