<!--
  BusDecorator: a canvas with a few cards and a drawn bus between them, set up like
  the editor's. The workflow lives in the story's own instance, so the bus menus and
  the keyboard edit it as they would in the editor.
-->
<script lang="ts">
  import { SvelteFlow } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/style.css';
  import BusLayer from '$lib/components/BusLayer.svelte';
  import UniversalNode from '$lib/components/UniversalNode.svelte';
  import { provideInstance } from '$lib/stores/getInstance.svelte.js';
  import { addBus, addBusLine, plugBus, takeBusLine } from '$lib/utils/bus/edits.js';
  import { hideBusEdges } from '$lib/utils/bus/canvas.js';
  import { updateEdgeStyles } from '$lib/utils/edgeStyling.js';
  import type { Workflow, WorkflowNode } from '$lib/types/index.js';
  import CanvasChrome from './CanvasChrome.svelte';
  import { useColorMode } from './colorMode.svelte.js';
  import { createNodeMetadata, createStoryInstance } from './utils.js';

  interface Props {
    editable?: boolean;
    /** Put nothing on the bus. */
    empty?: boolean;
  }

  const { editable = true, empty = false }: Props = $props();

  const fd = createStoryInstance();
  provideInstance(fd);

  const card = (
    id: string,
    position: [number, number],
    name: string,
    inputs: string[],
    outputs: string[],
    dynamic = false
  ): WorkflowNode => ({
    id,
    type: 'universalNode',
    position: { x: position[0], y: position[1] },
    data: {
      label: name,
      config: {},
      metadata: createNodeMetadata({
        node_type_id: id,
        name,
        inputs: inputs.map((port) => ({
          id: port,
          name: port,
          type: 'input',
          dataType: 'string',
          required: false
        })),
        outputs: outputs.map((port) => ({
          id: port,
          name: port,
          type: 'output',
          dataType: 'string'
        })),
        configSchema: {
          type: 'object',
          properties: dynamic ? { dynamicInputs: { type: 'array', items: { type: 'object' } } } : {}
        }
      })
    }
  });

  function build(): Workflow {
    let workflow: Workflow = {
      id: 'story-bus',
      name: 'Bus',
      nodes: [
        card('read.1', [0, 0], 'Read article', [], ['title', 'body']),
        card('merge.1', [620, -40], 'Merge', [], ['merged'], true),
        card('email.1', [620, 280], 'Send email', ['subject'], [])
      ],
      edges: [],
      metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '' }
    };
    workflow = addBus(workflow, {
      busId: 'article',
      label: 'Article fields',
      path: [
        [420, -60],
        [420, 420]
      ]
    });
    if (empty) return workflow;
    for (const portId of ['title', 'body']) {
      workflow = addBusLine(workflow, { busId: 'article', nodeId: 'read.1', portId });
    }
    workflow = takeBusLine(workflow, {
      busId: 'article',
      line: 'title',
      nodeId: 'email.1',
      portId: 'subject'
    });
    return plugBus(workflow, { busId: 'article', nodeId: 'merge.1' });
  }

  // The story's workflow starts from the props and is edited from there.
  fd.workflow.initialize(build());

  const workflow = $derived(fd.workflow.current!);
  const nodeTypes = { universalNode: UniversalNode };
  let nodes = $state.raw<WorkflowNode[]>([]);
  // Styled at draw, as the editor does: the store's wires carry no style.
  const edges = $derived(hideBusEdges(updateEdgeStyles(workflow.edges, workflow.nodes), workflow));
  // Cards follow the workflow: a plugged node gains its inputs.
  $effect.pre(() => {
    nodes = workflow.nodes;
  });

  const color = useColorMode();
</script>

<div class="bus-decorator">
  <SvelteFlow
    bind:nodes
    {edges}
    {nodeTypes}
    fitView
    fitViewOptions={{ maxZoom: 0.9, padding: 0.15 }}
    colorMode={color.current}
  >
    <CanvasChrome nodeCount={nodes.length} edgeCount={edges.length} />
    <BusLayer {workflow} {editable} connectable={editable} />
  </SvelteFlow>
</div>

<style>
  .bus-decorator {
    width: 900px;
    height: 520px;
    position: relative;
  }
</style>
