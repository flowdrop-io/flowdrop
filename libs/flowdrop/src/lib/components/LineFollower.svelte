<!--
  @component
  Shows the followed line (`stores/lineFollow`) on the plain wires: the canvas is
  marked, and each wire of the line, so no wire is drawn again. Also lets go of a
  kept line on Esc or a click on the empty canvas, and holds following back while
  something is dragged or connected.

  A bus draws its own part (`BusLayer`); the styles of the plain wires are the
  editor's. Render it inside `<SvelteFlow>`, before `BusLayer`.

  **Use it for** the editor's canvas.
  **Not for** deciding which wires a line has (`utils/follow`).
-->

<script lang="ts">
  import { useStore } from '@xyflow/svelte';
  import { untrack } from 'svelte';
  import { FOLLOW_FADE_WAIT_MS, type LineFollow } from '../stores/lineFollow.svelte.js';

  interface Props {
    follow: LineFollow;
    /** Whether Esc is someone else's now. */
    escTaken?: () => boolean;
  }

  const { follow, escTaken }: Props = $props();

  const flow = useStore();

  /** Screen px a press must travel to be a drag. */
  const DRAG_FROM = 4;
  let press: { x: number; y: number } | null = null;
  let dragging = false;

  $effect(() => {
    follow.busy = dragging || !!flow.clickConnectStartHandle || flow.connection.inProgress;
  });

  function drag(on: boolean): void {
    dragging = on;
    follow.busy = on || !!flow.clickConnectStartHandle || flow.connection.inProgress;
  }

  function onpointerdown(event: PointerEvent): void {
    const target = event.target as Element;
    // A drag from the empty canvas or a wire moves the view, not a thing.
    const view =
      !target.closest ||
      target.classList.contains('svelte-flow__pane') ||
      target.closest('.svelte-flow__edge, .fd-bus__wire-hit');
    press = view ? null : { x: event.clientX, y: event.clientY };
  }

  function onpointermove(event: PointerEvent): void {
    if (!press || dragging || !event.buttons) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_FROM) drag(true);
  }

  function release(): void {
    press = null;
    if (dragging) drag(false);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || escTaken?.()) return;
    if ((event.target as Element).closest?.('[role="menu"]')) return;
    follow.escape();
  }

  $effect(() => {
    void follow.selected;
    untrack(() => follow.reselected());
  });

  $effect(() => {
    const canvas = flow.domNode;
    if (!canvas) return;
    const onclick = (event: MouseEvent) => {
      if ((event.target as Element).classList.contains('svelte-flow__pane')) follow.keep(null);
    };
    canvas.addEventListener('click', onclick);
    return () => canvas.removeEventListener('click', onclick);
  });

  // The canvas is marked as long as a line is followed, so the fade does not
  // start again when another line takes over.
  const following = $derived(!!follow.current);

  $effect(() => {
    const canvas = flow.domNode;
    if (!canvas || !following) return;
    const wait = setTimeout(() => (canvas.dataset.fdFollow = ''), FOLLOW_FADE_WAIT_MS);
    return () => {
      clearTimeout(wait);
      delete canvas.dataset.fdFollow;
    };
  });

  $effect(() => {
    const canvas = flow.domNode;
    const current = follow.current;
    // The wires may be drawn anew.
    void flow.edges;
    if (!canvas || !current) return;
    const lit = [...current.edgeIds].flatMap(
      (id) => canvas.querySelector(`.svelte-flow__edge[data-id="${CSS.escape(id)}"]`) ?? []
    );
    lit.forEach((edge) => edge.setAttribute('data-fd-lit', ''));
    return () => lit.forEach((edge) => edge.removeAttribute('data-fd-lit'));
  });
</script>

<svelte:window
  onpointerdowncapture={onpointerdown}
  onpointermovecapture={onpointermove}
  onpointerupcapture={release}
  onpointercancelcapture={release}
  onblur={release}
  onkeydowncapture={onkeydown}
/>
