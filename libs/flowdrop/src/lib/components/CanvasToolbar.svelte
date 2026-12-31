<!--
  @component
  The floating toolbar in the top-left corner of the canvas: the Edit | Test switch, the Runs list, the Run button and the run pill.

  Each group draws only when its prop is given. The switch needs `onEditorModeChange`;
  the Runs list needs `showRuns` (the host turns it on in Test mode); the pill shows while the instance has a run.
  With no switch and no run, the toolbar is not drawn at all.

  **Use it for** switching between building and testing, and for seeing the run at a glance.
  **Not for** the Console toggle (that is `ConsoleStrip`, along the bottom edge) or the zoom buttons (`CanvasZoomControls`).
-->

<script lang="ts">
  import { getMessages } from '../messages/context.js';
  import type { EditorMode } from '../stores/editorModeStore.svelte.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import Toolbar from './primitives/Toolbar.svelte';
  import Segmented from './primitives/Segmented.svelte';
  import Icon from '../icons/Icon.svelte';
  import Button from './primitives/Button.svelte';
  import RunBar from './RunBar.svelte';
  import RunsMenu from './RunsMenu.svelte';
  import { expandAdminUrl } from '../utils/runsList.js';

  interface Props {
    /** Current editor mode. */
    editorMode?: EditorMode;
    /** Switch the mode. The Edit | Test switch is shown only when this is set. */
    onEditorModeChange?: (mode: EditorMode) => void;
    /** Why Edit cannot be chosen; set, the switch shows Edit disabled with this reason. */
    editDisabledReason?: string;
    /** Take the person to the waiting run in Test mode (the pill's Open). */
    onOpenTest?: () => void;
    /** Take a failed run to the Assistant (the pill's "Ask the Assistant"). */
    onAskAssistant?: (runId: string) => void;
    /** Start the workflow. The Run button is drawn in Edit mode only, and only when this is set. */
    onRun?: () => void;
    /** A run is being started (saving, or waiting for the server): the button spins and blocks. */
    runBusy?: boolean;
    /** Show the run pill while a run exists. @default true */
    showRun?: boolean;
    /** Show the Runs list (Test mode's past runs). The host decides when. @default false */
    showRuns?: boolean;
    /** Host URL templates for the Runs list's admin links. */
    adminLinks?: { runs?: string; run?: string };
  }

  let {
    editorMode = 'edit',
    onEditorModeChange,
    editDisabledReason,
    onOpenTest,
    onAskAssistant,
    onRun,
    runBusy = false,
    showRun = true,
    showRuns = false,
    adminLinks
  }: Props = $props();

  const fd = getInstance();
  const getMsgs = getMessages();
  const nav = $derived(getMsgs().navigation.editorMode);

  const options = $derived([
    {
      value: 'edit',
      label: nav.edit,
      icon: 'mdi:pencil',
      title: editDisabledReason ?? nav.editTitle,
      disabled: !!editDisabledReason
    },
    {
      value: 'test',
      label: nav.test,
      icon: 'mdi:flask-outline',
      title: editDisabledReason ? nav.test : nav.testTitle
    }
  ]);

  // Drawn when it has controls; a pill-only host gets the toolbar while a run exists.
  const runMsgs = $derived(getMsgs().runButton);
  const runOffered = $derived(!!onRun && editorMode === 'edit' && !fd.runs.isLive);
  const runLink = $derived(
    expandAdminUrl(adminLinks?.run, {
      workflowId: fd.workflow.current?.id,
      pipelineId: fd.runs.activeRun?.runId ?? undefined
    })
  );
  let root: HTMLDivElement | undefined = $state();
  let width = $state(0);
  let height = $state(0);

  /** How far the toolbar reaches from the canvas's top-left corner, in px. */
  export function reach(): { right: number; bottom: number } | null {
    if (!root || !width) return null;
    return { right: root.offsetLeft + width, bottom: root.offsetTop + height };
  }

  const drawn = $derived(!!onEditorModeChange || !!onRun || (showRun && !!fd.runs.activeRun));
</script>

{#if drawn}
  <div
    class="flowdrop-canvas-toolbar"
    bind:this={root}
    bind:offsetWidth={width}
    bind:offsetHeight={height}
  >
    <Toolbar ariaLabel={nav.toolbarLabel}>
      {#if onEditorModeChange}
        <Segmented
          size="md"
          float
          ariaLabel={nav.label}
          {options}
          value={editorMode}
          onchange={(v) => onEditorModeChange(v as EditorMode)}
        />
      {/if}
      {#if showRuns}
        <RunsMenu {adminLinks} />
      {/if}
      {#if runOffered}
        <Button
          variant="secondary"
          size="md"
          data-testid="canvas-run"
          title={runMsgs.title}
          loading={runBusy}
          onclick={() => onRun?.()}
        >
          {#snippet leadingIcon()}
            <Icon icon="mdi:play" aria-hidden="true" />
          {/snippet}
          {runMsgs.label}
        </Button>
      {/if}
      {#if showRun}
        <RunBar
          mode={editorMode}
          {onAskAssistant}
          onOpen={onOpenTest}
          runLink={runLink ?? undefined}
        />
      {/if}
    </Toolbar>
  </div>
{/if}

<style>
  .flowdrop-canvas-toolbar {
    position: absolute;
    top: var(--fd-canvas-inset);
    /* Clear of an overlaying drawer (inset, set by App) */
    left: calc(var(--fd-canvas-inset) + var(--fd-canvas-toolbar-inset, 0px));
    z-index: 5;
    max-width: calc(100% - 2 * var(--fd-canvas-inset));
  }

  /* Narrow: the sidebar overlays the canvas, so start to the right of it. */
  @media (max-width: 768px) {
    .flowdrop-canvas-toolbar {
      left: calc(
        var(--fd-canvas-inset) +
          max(var(--fd-canvas-left-offset, 0px), var(--fd-canvas-toolbar-inset, 0px))
      );
    }
  }
</style>
