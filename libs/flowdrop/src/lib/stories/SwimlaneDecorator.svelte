<!--
  SwimlaneDecorator: a canvas with a few cards on drawn lanes, set up like the
  editor's. The workflow lives in the story's own instance, so the lane menus and
  the keyboard edit it as they would in the editor.
-->
<script lang="ts">
  import { SvelteFlow } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/style.css';
  import SwimlaneLayer from '$lib/components/SwimlaneLayer.svelte';
  import UniversalNode from '$lib/components/UniversalNode.svelte';
  import { provideInstance } from '$lib/stores/getInstance.svelte.js';
  import type { Workflow, WorkflowNode, WorkflowSwimlanes } from '$lib/types/index.js';
  import CanvasChrome from './CanvasChrome.svelte';
  import { useColorMode } from './colorMode.svelte.js';
  import { createNodeMetadata, createStoryInstance } from './utils.js';

  interface Props {
    sets: Record<string, WorkflowSwimlanes>;
    /** Cards by name, at their top-left corners. */
    cards?: Array<[string, number, number]>;
    editable?: boolean;
  }

  const { sets, cards = [], editable = true }: Props = $props();

  const fd = createStoryInstance();
  provideInstance(fd);

  // The story's workflow starts from the props and is edited from there.
  function build(): Workflow {
    return {
      id: 'story-swimlanes',
      name: 'Lanes',
      nodes: cards.map(([name, x, y]) => ({
        id: name,
        type: 'universalNode',
        position: { x, y },
        data: { label: name, config: {}, metadata: createNodeMetadata({ name }) }
      })),
      edges: [],
      metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '', swimlanes: sets }
    };
  }

  fd.workflow.initialize(build());

  const workflow = $derived(fd.workflow.current!);
  let nodes = $state.raw<WorkflowNode[]>([]);
  // Cards follow the workflow: a moved lane takes them along.
  $effect.pre(() => {
    nodes = workflow.nodes;
  });
  const nodeTypes = { universalNode: UniversalNode };
  const color = useColorMode();
</script>

<div class="swimlane-decorator">
  <SvelteFlow
    bind:nodes
    edges={[]}
    {nodeTypes}
    initialViewport={{ x: 40, y: 40, zoom: 0.75 }}
    colorMode={color.current}
  >
    <CanvasChrome nodeCount={nodes.length} edgeCount={0} />
    <SwimlaneLayer {workflow} {editable} onshow={(shown) => (nodes = shown.nodes)} />
  </SvelteFlow>
</div>

<style>
  .swimlane-decorator {
    width: 900px;
    height: 520px;
    position: relative;
  }
</style>
