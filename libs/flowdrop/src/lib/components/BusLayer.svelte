<!--
  @component
  Draws the buses of a workflow (`metadata.buses`): each path as a wide band
  with its name, a short wire for every line source and tap, and one thick
  cable for a plugged-in node. The canvas hides the edges drawn this way (see
  `utils/bus/canvas.ts`). View only.

  Paths and wires go in the viewport layer behind the nodes, the points where
  a wire meets the bus in the layer in front, so all of it pans and zooms with
  the canvas. Render it inside `<SvelteFlow>`.

  **Use it for** the canvas of a workflow with buses.
  **Not for** an ordinary wire; that is `FlowDropEdge`.
-->

<script lang="ts">
  import type { Workflow } from '../types/index.js';
  import { busScenes } from '../utils/bus/scene.js';
  import BusDrawing from './BusDrawing.svelte';

  interface Props {
    workflow: Workflow;
  }

  const { workflow }: Props = $props();

  const scenes = $derived(busScenes(workflow));
</script>

{#each scenes as scene (scene.id)}
  <BusDrawing {scene} nodes={workflow.nodes} />
{/each}
