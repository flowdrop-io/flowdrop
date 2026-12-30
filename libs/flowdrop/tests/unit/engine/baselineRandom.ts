/**
 * Seeded random sequences of valid edits. Only used when the baseline is
 * recorded: the test replays the steps stored in the case files.
 */

import { openBaseline, type BaselineCase, type Given, type Step } from './baselineRunner.js';
import type { Workflow } from '$lib/types/index.js';

const STEPS = 30;
const MAX_NODES = 6;

/** mulberry32: small, seeded, the same everywhere. */
function prng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A candidate step for the workflow as it is, or null when this kind has none. */
type Kind = (workflow: Workflow) => Step | null;

function generators(random: () => number, given: Given): [weight: number, kind: Kind][] {
  const int = (below: number) => Math.floor(random() * below);
  const pick = <T>(list: readonly T[]): T | undefined => list[int(list.length)];
  const word = () => pick(['alpha', 'beta', 'gamma', 'delta', 'omega']) as string;
  const types = given.nodeTypes.map((type) => type.node_type_id);

  const nodeId = (workflow: Workflow) => pick(workflow.nodes)?.id;
  const portsOf = (workflow: Workflow, side: 'inputs' | 'outputs') =>
    workflow.nodes.flatMap((node) => {
      const own = node.data.metadata[side].map((port) => `${node.id}:${port.id}`);
      const dynamic = (side === 'inputs' ? node.data.config.dynamicInputs : undefined) as
        | { name: string }[]
        | undefined;
      return [...own, ...(dynamic ?? []).map((port) => `${node.id}:${port.name}`)];
    });
  const portOf = (handle: string) => handle.slice(handle.lastIndexOf('-') + 1);
  const wire = (workflow: Workflow) => {
    const edge = pick(workflow.edges);
    return (
      edge && {
        from: `${edge.source}:${portOf(edge.sourceHandle ?? '')}`,
        to: `${edge.target}:${portOf(edge.targetHandle ?? '')}`
      }
    );
  };
  const bus = (workflow: Workflow) => pick(Object.keys(workflow.metadata?.buses ?? {}));
  const lanes = (workflow: Workflow) =>
    Object.values(workflow.metadata?.swimlanes ?? {}).flatMap((set) => set.lanes);
  const entry = (workflow: Workflow) => {
    const side = pick(['input', 'output'] as const) as 'input' | 'output';
    const found = pick(workflow.interface?.[`${side}s`] ?? []);
    return found && { side, id: found.id };
  };
  const line = (build: (value: string) => string, value: string | undefined) =>
    value === undefined ? null : build(value);

  return [
    [8, (w) => (w.nodes.length < MAX_NODES ? `add ${pick(types)}` : null)],
    [3, (w) => line((id) => `delete ${id}`, nodeId(w))],
    [
      12,
      (w) => {
        const from = pick(portsOf(w, 'outputs'));
        const to = pick(portsOf(w, 'inputs'));
        return from && to && from.split(':')[0] !== to.split(':')[0]
          ? `connect ${from} to ${to}`
          : null;
      }
    ],
    [
      2,
      (w) => {
        const found = wire(w);
        return found ? `disconnect ${found.from} from ${found.to}` : null;
      }
    ],
    [2, (w) => line((id) => `rename ${id} ${word()}`, nodeId(w))],
    [4, (w) => line((id) => `move ${id} to ${int(60) * 20},${int(30) * 20}`, nodeId(w))],
    [1, (w) => (w.nodes.length < MAX_NODES ? line((id) => `duplicate ${id}`, nodeId(w)) : null)],
    [
      3,
      (w) => {
        const node = pick(
          w.nodes.filter((n) => 'model' in (n.data.metadata.configSchema?.properties ?? {}))
        );
        return node ? `set ${node.id}:model "${word()}"` : null;
      }
    ],
    [
      3,
      (w) => {
        const node = pick(w.nodes.filter((n) => n.data.metadata.node_type_id === 'merge'));
        const names = ['title', 'body', 'alpha'].filter(() => random() < 0.5);
        return node
          ? `set ${node.id}:dynamicInputs ${JSON.stringify(
              names.map((name) => ({ name, label: name, dataType: 'string' }))
            )}`
          : null;
      }
    ],
    [2, (w) => line((id) => `swap ${id} with ${pick(types)}`, nodeId(w))],
    [
      4,
      (w) => {
        if (lanes(w).length > 0 || w.nodes.length < 2) return null;
        const [first, second] = w.nodes;
        return `lanes set "Team" with "A": ${first.id}; "B": ${second.id}`;
      }
    ],
    [
      3,
      (w) =>
        lanes(w).length > 0
          ? line((id) => `lanes put ${id} in ${pick(['A', 'B'])}`, nodeId(w))
          : null
    ],
    [1, (w) => (lanes(w).length > 0 ? line((id) => `lanes take ${id} out`, nodeId(w)) : null)],
    [1, (w) => line((label) => `lanes rename ${label} to ${word()}`, pick(lanes(w))?.label)],
    [1, (w) => line((label) => `lanes remove ${label}`, pick(lanes(w))?.label)],
    [
      5,
      (w) => {
        const from = pick(portsOf(w, 'outputs'));
        return from ? `bus create "${word()}" with ${from}` : null;
      }
    ],
    [
      5,
      (w) => {
        const id = bus(w);
        const found = wire(w);
        return id && found ? `bus put ${found.from}>${found.to} on ${id}` : null;
      }
    ],
    [
      2,
      (w) => {
        const found = wire(w);
        return bus(w) && found ? `bus take ${found.from}>${found.to} off` : null;
      }
    ],
    [
      4,
      (w) => {
        const id = bus(w);
        const node = pick(w.nodes.filter((n) => n.data.metadata.node_type_id === 'merge'));
        return id && node ? `bus plug ${id} into ${node.id}` : null;
      }
    ],
    [1, (w) => line((id) => `bus rename ${id} to ${word()}`, bus(w))],
    [1, (w) => line((id) => `bus delete ${id}`, bus(w))],
    [2, () => `interface add ${pick(['input', 'output'])} ${word()} string`],
    [
      4,
      (w) => {
        const side = pick(['inputs', 'outputs'] as const) as 'inputs' | 'outputs';
        return line((port) => `interface expose ${port}`, pick(portsOf(w, side)));
      }
    ],
    [
      2,
      (w) => {
        const found = entry(w);
        const port = found && pick(portsOf(w, `${found.side}s`));
        return found && port ? `interface bind ${found.side} ${found.id} to ${port}` : null;
      }
    ],
    [
      1,
      (w) => {
        const found = entry(w);
        return found ? `interface rename ${found.side} ${found.id} to ${word()}_${int(100)}` : null;
      }
    ],
    [
      1,
      (w) => {
        const found = entry(w);
        return found ? `interface remove ${found.side} ${found.id}` : null;
      }
    ],
    [5, () => 'undo'],
    [4, () => 'redo']
  ];
}

/** The case of one seed: {@link STEPS} steps that the store accepts. */
export function randomCase(seed: number, given: Given): BaselineCase {
  const random = prng(seed);
  const store = openBaseline(given);
  const kinds = generators(random, given);
  const total = kinds.reduce((sum, [weight]) => sum + weight, 0);
  const steps: Step[] = [];

  for (let attempt = 0; steps.length < STEPS; attempt++) {
    if (attempt > 2000) throw new Error(`Seed ${seed} found only ${steps.length} steps`);
    let at = random() * total;
    const [, kind] = kinds.find(([weight]) => (at -= weight) < 0) ?? kinds[0];
    const before = store.snapshot();
    const step = kind(before);
    if (step === null) continue;
    if (store.run(step).ok) steps.push(step);
    else if (JSON.stringify(store.snapshot()) !== JSON.stringify(before)) {
      throw new Error(`Seed ${seed}: a refused step changed the workflow: ${JSON.stringify(step)}`);
    }
  }

  return { title: `random sequence, seed ${seed}`, given, steps };
}
