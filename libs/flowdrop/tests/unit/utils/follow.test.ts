/** Following a line: which outputs and edges a wire stands for. */
import { describe, it, expect } from 'vitest';
import { followedLine, litLines } from '$lib/utils/follow.js';
import { addBus, addBusLine, plugBus, takeBusLine } from '$lib/utils/bus/edits.js';
import { readBuses } from '$lib/utils/bus/read.js';
import { busScenes } from '$lib/utils/bus/scene.js';
import { buildHandleId } from '$lib/utils/handleIds.js';
import type { Workflow } from '$lib/types/index.js';
import { edge, node, workflow } from './bus/fixtures.js';

const out = (id: string, port: string) => buildHandleId(id, 'output', port);

/** `a.title` to b and c, `a.body` to c, and `d.other` to e: all plain. */
function plain(): Workflow {
  return workflow(
    [
      node('a', { outputs: ['title', 'body'] }),
      node('b', { inputs: ['in'] }),
      node('c', { inputs: ['one', 'two'] }),
      node('d', { outputs: ['other'] }),
      node('e', { inputs: ['in'] })
    ],
    [
      edge('a', 'title', 'b', 'in'),
      edge('a', 'title', 'c', 'one'),
      edge('a', 'body', 'c', 'two'),
      edge('d', 'other', 'e', 'in')
    ]
  );
}

const ids = (found: { edgeIds: ReadonlySet<string> } | null) => [...(found?.edgeIds ?? [])];

/** Two buses with a line from `a.title` each, taken by b on the first and c on the second. */
function twoBuses(): Workflow {
  let result = workflow([
    node('a', { outputs: ['title'] }),
    node('b', { inputs: ['in'] }),
    node('c', { inputs: ['in'] })
  ]);
  for (const [busId, target] of [
    ['one', 'b'],
    ['two', 'c']
  ]) {
    const y = busId === 'one' ? 200 : 400;
    result = addBus(result, {
      busId,
      label: busId,
      path: [
        [200, y],
        [500, y]
      ]
    });
    result = addBusLine(result, { busId, nodeId: 'a', portId: 'title' });
    result = takeBusLine(result, { busId, line: 'title', nodeId: target, portId: 'in' });
  }
  return result;
}

describe('followedLine', () => {
  it('lights every wire that leaves the output of an edge', () => {
    const found = followedLine(plain(), { edgeId: 'a.title>b.in' });
    expect([...found!.outputs]).toEqual([out('a', 'title')]);
    expect(ids(found)).toEqual(['a.title>b.in', 'a.title>c.one']);
  });

  it('is null for a wire that is gone', () => {
    expect(followedLine(plain(), { edgeId: 'nope' })).toBeNull();
    expect(followedLine(twoBuses(), { busId: 'one', key: 'tap:nope' })).toBeNull();
    expect(followedLine(twoBuses(), { busId: 'nope', key: 'line:title' })).toBeNull();
  });

  it('takes a wire of a bus to its output, and so to every bus that carries it', () => {
    const document = twoBuses();
    const found = followedLine(document, { busId: 'one', key: 'line:title' });
    expect([...found!.outputs]).toEqual([out('a', 'title')]);
    expect(ids(found)).toEqual(document.edges.map((e) => e.id));
    for (const bus of readBuses(document).values()) {
      expect(litLines(bus.lines, found!.outputs)).toEqual(['title']);
    }
  });

  it('takes a cable to all the outputs it stands for', () => {
    let document = workflow([
      node('a', { outputs: ['title', 'body'] }),
      node('m', { dynamic: true })
    ]);
    document = addBus(document, {
      busId: 'one',
      path: [
        [200, 200],
        [500, 200]
      ]
    });
    for (const portId of ['title', 'body']) {
      document = addBusLine(document, { busId: 'one', nodeId: 'a', portId });
    }
    document = plugBus(document, { busId: 'one', nodeId: 'm' });
    const cable = busScenes(document)[0].ends.find((end) => end.kind === 'plug')!;
    const found = followedLine(document, { busId: 'one', key: cable.key });
    expect([...found!.outputs].sort()).toEqual([out('a', 'body'), out('a', 'title')]);
    expect(found!.edgeIds.size).toBe(2);
  });
});
