<!--
  @component
  LockFence: makes the form controls inside it read-only while the editor is locked,
  or while `readOnly` says a person cannot edit here.

  It tells every form field below it, through the form read-only context, that the
  form is read-only. Inputs, selects, switches, code editors and the buttons that
  add, move or remove things then stop answering, while text stays selectable and
  the buttons that only open, close or refresh something keep working. Under a lock
  the workflow store refuses edits as well; under `readOnly` alone it does not (host
  code still changes the workflow), so the form is what stops the person.

  **Use it for** wrapping a config form or panel body that edits the workflow.
  **Not for** navigation inside a panel (tabs stay usable on a locked workflow).
-->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { provideFormReadOnly } from './form/readOnly.js';

  interface Props {
    /** Read-only also without a lock: the editor's `mode` is not `'edit'`. @default false */
    readOnly?: boolean;
    children: Snippet;
  }

  let { readOnly = false, children }: Props = $props();
  const fd = getInstance();
  const fenced = $derived(readOnly || fd.workflow.locked);
  provideFormReadOnly(() => fenced);
</script>

<div class="flowdrop-lock-fence" data-locked={fenced ? '' : undefined}>
  {@render children()}
</div>

<style>
  .flowdrop-lock-fence {
    display: contents;
  }
</style>
