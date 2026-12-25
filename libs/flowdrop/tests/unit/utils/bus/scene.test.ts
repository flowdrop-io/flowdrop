import { describe, expect, it } from 'vitest';
import { buildHandleId } from '$lib/utils/handleIds.js';
import { takeBusLine, plugBus } from '$lib/utils/bus/edits.js';
import {
  busGeometry,
  busScenes,
  feedWires,
  labelSpot,
  showsLineName,
  type BusCard
} from '$lib/utils/bus/scene.js';
import { withBus } from './fixtures.js';

const wired = () =>
  plugBus(
    takeBusLine(withBus(), { busId: 'bus', line: 'title', nodeId: 'email.1', portId: 'to' }),
    {
      busId: 'bus',
      nodeId: 'merge.1'
    }
  );

const size = () => ({ width: 100, height: 80 });
/** A card at (x, 0) with every port the scene asks for. */
const card =
  (moved: Record<string, number> = {}) =>
  (nodeId: string): BusCard => {
    const x = moved[nodeId] ?? 0;
    const at = (side: 'input' | 'output', port: string) => ({
      id: buildHandleId(nodeId, side, port),
      at: [x, 40] as [number, number]
    });
    return {
      x,
      y: 0,
      ...size(),
      inputs: [at('input', 'to')],
      outputs: ['title', 'body', 'author'].map((port) => at('output', port))
    };
  };

describe('busScenes', () => {
  const [scene] = busScenes(wired());

  it('has a wire for every line source and tap, and one cable for a plugged node', () => {
    expect(scene.ends.map((end) => [end.kind, end.nodeId])).toEqual([
      ['line', 'read.1'],
      ['line', 'read.1'],
      ['line', 'user.1'],
      ['tap', 'email.1'],
      ['plug', 'merge.1']
    ]);
  });

  it('names the edge of a tap', () => {
    const tap = scene.ends.find((end) => end.kind === 'tap')!;
    expect(wired().edges.some((edge) => edge.targetHandle === tap.for)).toBe(true);
    expect(tap.edgeId).toBeTruthy();
    expect(tap.key).toBe(`tap:${tap.edgeId}`);
  });

  it('gives each wire the edges that make it hot', () => {
    const [title, body] = scene.ends;
    // title goes to email.to and into the cable; body only into the cable.
    expect(title.edges.map((e) => e.target).sort()).toEqual(['email.1', 'merge.1']);
    expect(body.edges).toEqual([{ source: 'read.1', target: 'merge.1' }]);
    const cable = scene.ends.at(-1)!;
    expect(cable.edges).toHaveLength(3);
    expect(cable.count).toBe(3);
  });

  it('names a line at a port only when the port is called something else', () => {
    const tap = scene.ends.find((end) => end.kind === 'tap')!;
    expect(showsLineName(tap)).toBe(true);
    expect(showsLineName({ ...tap, for: buildHandleId('email.1', 'input', 'title') })).toBe(false);
    expect(showsLineName(scene.ends[0])).toBe(false);
  });
});

describe('busGeometry', () => {
  const workflow = wired();
  const [scene] = busScenes(workflow);
  const geometry = (moved?: Record<string, number>, nodes = workflow.nodes) =>
    JSON.stringify(busGeometry(scene, nodes, card(moved), size));

  it('does not change when a card without a wire to the bus moves on the canvas', () => {
    expect(geometry({ 'sum.1': 500 })).toBe(geometry());
  });

  it('follows a card with a wire to the bus', () => {
    expect(geometry({ 'user.1': 500 })).not.toBe(geometry());
  });

  it('takes a card without a wire at its stored position, as something to go round', () => {
    const nodes = workflow.nodes.map((node) =>
      node.id === 'sum.1' ? { ...node, position: { x: 700, y: 0 } } : node
    );
    expect(geometry(undefined, nodes)).not.toBe(geometry());
  });

  it('puts a cable on the left edge of its node and leaves unmeasured ports out', () => {
    const { ends } = busGeometry(scene, workflow.nodes, card(), size);
    expect(ends.find((end) => end.cable)).toMatchObject({ port: [0, 20], direction: 'input' });
    expect(busGeometry(scene, workflow.nodes, () => undefined, size).ends).toEqual([]);
  });
});

describe('the wires a cable splits into', () => {
  const [scene] = busScenes(wired());
  const cable = scene.ends.at(-1)!;

  it('go to every input the cable feeds, and to no other', () => {
    expect(cable.feeds.map((handle) => handle.replace('merge.1-input-', '')).sort()).toEqual([
      'author',
      'body',
      'title'
    ]);
    expect(scene.ends.slice(0, -1).every((end) => end.feeds.length === 0)).toBe(true);

    const inputs = [...cable.feeds, buildHandleId('merge.1', 'input', 'by_hand')].map((id, i) => ({
      id,
      at: [0, 50 + i * 10] as [number, number]
    }));
    const { feeds } = busGeometry(scene, wired().nodes, (id) => ({ ...card()(id), inputs }), size);
    expect(feeds).toEqual({
      [cable.key]: [
        [0, 50],
        [0, 60],
        [0, 70]
      ]
    });
  });

  it('run down the front of the card, each into its input', () => {
    expect(feedWires([100, 20], [[100, 60]])).toEqual([
      [
        [84, 20],
        [84, 60],
        [100, 60]
      ]
    ]);
  });
});

describe('labelSpot', () => {
  it('takes the middle of the longest piece, a level one preferred', () => {
    expect(
      labelSpot([
        [0, 0],
        [0, 500],
        [200, 500]
      ])
    ).toEqual([100, 500]);
    expect(
      labelSpot([
        [0, 0],
        [0, 700],
        [200, 700]
      ])
    ).toEqual([0, 350]);
  });
});
