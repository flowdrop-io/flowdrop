<!--
  SwimlaneDecorator: a canvas with a few cards on drawn lanes, set up like the
  editor's.
-->
<script lang="ts">
  import { SvelteFlow } from '@xyflow/svelte';
  import '@xyflow/svelte/dist/style.css';
  import SwimlaneLayer from '$lib/components/SwimlaneLayer.svelte';
  import UniversalNode from '$lib/components/UniversalNode.svelte';
  import { provideInstance } from '$lib/stores/getInstance.svelte.js';
  import type { WorkflowNode, WorkflowSwimlanes } from '$lib/types/index.js';
  import CanvasChrome from './CanvasChrome.svelte';
  import { useColorMode } from './colorMode.svelte.js';
  import { createNodeMetadata, createStoryInstance } from './utils.js';

  interface Props {
    sets: Record<string, WorkflowSwimlanes>;
    /** Cards by name, at their top-left corners. */
    cards?: Array<[string, number, number]>;
  }

  const { sets, cards = [] }: Props = $props();

  const fd = createStoryInstance();
  provideInstance(fd);

  const nodes: WorkflowNode[] = $derived(
    cards.map(([name, x, y]) => ({
      id: name,
      type: 'universalNode',
      position: { x, y },
      data: { label: name, config: {}, metadata: createNodeMetadata({ name }) }
    }))
  );

  const workflow = $derived({
    id: 'story-swimlanes',
    name: 'Lanes',
    nodes,
    edges: [],
    metadata: { schemaVersion: '1.0.0', createdAt: '', updatedAt: '', swimlanes: sets }
  });
  const nodeTypes = { universalNode: UniversalNode };
  const color = useColorMode();
</script>

<div class="swimlane-decorator">
  <SvelteFlow
    {nodes}
    edges={[]}
    {nodeTypes}
    initialViewport={{ x: 40, y: 40, zoom: 0.75 }}
    colorMode={color.current}
  >
    <CanvasChrome nodeCount={nodes.length} edgeCount={0} />
    <SwimlaneLayer {workflow} />
  </SvelteFlow>
</div>

<style>
  .swimlane-decorator {
    width: 900px;
    height: 520px;
    position: relative;
  }
</style>
