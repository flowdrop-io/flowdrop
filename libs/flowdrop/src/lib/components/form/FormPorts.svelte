<!--
  @component
  The ports list of a node's inspector: one row per port with a drag grip, the lane dot, the name, the lane name,
  an interface menu and an eye button that shows or hides the port. Rows reorder by drag or Alt+Up and Alt+Down.
  A gateway's branches are listed too, read-only.

  Order is only cosmetic. Hiding a port removes it from the canvas, so it cannot be wired or overridden at run time.
  The stored value is the full ordered list after the first edit, and is cleared again when it returns to the default.

  A port that can't be hidden (locked by the node type, wired, or on the workflow interface) keeps its "on" eye
  with a badge; activating it shows the reason instead of changing anything.

  **Use it for** the Ports tab of the inspector (schema `format: "ports"`).
  **Not for** adding or removing ports (the node type decides which exist).
-->

<script lang="ts">
  import type {
    Branch,
    DynamicPort,
    NodePort,
    PortsConfig,
    WorkflowNode
  } from '../../types/index.js';
  import { dynamicPortToNodePort } from '../../types/index.js';
  import { getInstance } from '../../stores/getInstance.svelte.js';
  import { isPortExposed, orderPortsFor } from '$lib/utils/portUtils.js';
  import { buildHandleId } from '$lib/utils/handleIds.js';
  import {
    countPortWires,
    hideBlock,
    isExposureLocked,
    movePort,
    setPortExposed
  } from '$lib/utils/portExposure.js';
  import {
    entryAtPort,
    exposableCandidate,
    exposePortAsEntry,
    inputHasIncomingEdge,
    removeInterfaceEntry,
    renameInterfaceEntry,
    seedInterfaceId,
    validateInterfaceId,
    type InterfaceDirection
  } from '$lib/utils/interfaceTags.js';
  import { m, getMessages } from '$lib/messages/index.js';
  import {
    getDataTypeColorToken,
    getDataTypeDisplayText,
    getPortColorToken
  } from '$lib/utils/colors.js';
  import IconButton from '../primitives/IconButton.svelte';
  import Menu, { type MenuEntry } from '../primitives/Menu.svelte';
  import InterfaceTag from '../InterfaceTag.svelte';
  import InterfaceNameInput from '../InterfaceNameInput.svelte';
  import Icon from '../../icons/Icon.svelte';
  import { tick } from 'svelte';

  interface Props {
    /** Field identifier */
    id: string;
    /** The stored ports config (a per-direction ordered list of `{ id, exposed? }`); empty means the node type's default. */
    value: unknown;
    /** ARIA description ID */
    ariaDescribedBy?: string;
    /** Whether the field is disabled (read-only) */
    disabled?: boolean;
    /** Callback when the order or exposure changes */
    onChange: (value: unknown) => void;
    /** The node being configured, source of the port list + metadata defaults. */
    node?: WorkflowNode;
  }

  let { id, value, ariaDescribedBy, disabled = false, onChange, node }: Props = $props();

  const fd = getInstance();
  const checker = fd.portCompatibility;

  const portsConfig = $derived((value as PortsConfig | undefined) ?? {});

  /** Handle ids bound to a `workflow.interface` entry — see workflowStore. */
  const boundHandles = $derived(fd.workflow.interfaceBoundHandles);

  // ---- Workflow interface: the same actions as the canvas tag menu ----
  // A name being typed for one row (a new entry, or a rename).
  let nameEdit = $state<{
    direction: Direction;
    portId: string;
    mode: 'expose' | 'rename';
    value: string;
    entryId?: string;
  } | null>(null);

  const entryDirection = (direction: Direction): InterfaceDirection =>
    direction === 'inputs' ? 'input' : 'output';

  function interfaceMenu(direction: Direction, port: NodePort): MenuEntry[] {
    const workflow = fd.workflow.current;
    if (!workflow || !node || disabled || !fd.workflowInterface) return [];
    const dir = entryDirection(direction);
    const entry = entryAtPort(workflow, node.id, dir, port.id);
    if (entry) {
      return [
        {
          label: m().contextMenu.renameInterfaceEntry,
          icon: 'mdi:pencil-outline',
          testId: 'port-interface-rename',
          onselect: () =>
            (nameEdit = {
              direction,
              portId: port.id,
              mode: 'rename',
              value: entry.id,
              entryId: entry.id
            })
        },
        {
          label: m().contextMenu.removeInterfaceEntry,
          icon: 'mdi:link-off',
          testId: 'port-interface-remove',
          danger: true,
          onselect: () => {
            const result = removeInterfaceEntry(workflow, dir, entry.id);
            if (result) fd.workflow.editInterface(result.interface, result.edit);
          }
        }
      ];
    }
    if (!exposableCandidate(workflow, node.id, dir, port.id)) return [];
    return [
      {
        label: dir === 'input' ? m().contextMenu.exposeInput : m().contextMenu.exposeOutput,
        icon: 'mdi:tag-arrow-right-outline',
        testId: 'port-interface-expose',
        disabled: dir === 'input' && inputHasIncomingEdge(workflow, node.id, port.id),
        onselect: () => {
          const wf = workflow.interface;
          const taken = (dir === 'input' ? wf?.inputs : wf?.outputs) ?? [];
          nameEdit = {
            direction,
            portId: port.id,
            mode: 'expose',
            value: seedInterfaceId(
              port.id,
              dir,
              taken.map((e) => e.id)
            )
          };
        }
      }
    ];
  }

  const nameError = $derived.by((): string | null => {
    if (!nameEdit) return null;
    const dir = entryDirection(nameEdit.direction);
    const reason = validateInterfaceId(
      nameEdit.value,
      dir,
      fd.workflow.current?.interface,
      nameEdit.entryId
    );
    if (reason === 'empty') return m().workflowInterface.tagIdEmpty;
    if (reason === 'format') return m().workflowInterface.tagIdFormat;
    if (reason === 'reserved') {
      return m().workflowInterface.tagIdReserved({ id: nameEdit.value.trim() });
    }
    if (reason === 'duplicate') {
      return m().workflowInterface.tagIdDuplicate({ id: nameEdit.value.trim(), direction: dir });
    }
    return null;
  });

  function submitName(): void {
    const edit = nameEdit;
    const workflow = fd.workflow.current;
    if (!edit || !workflow || !node || nameError) return;
    const dir = entryDirection(edit.direction);
    nameEdit = null;
    const result =
      edit.mode === 'expose'
        ? exposePortAsEntry(
            workflow,
            { nodeId: node.id, direction: dir, portId: edit.portId },
            edit.value
          )
        : renameInterfaceEntry(workflow, dir, edit.entryId ?? '', edit.value);
    if (result) fd.workflow.editInterface(result.interface, result.edit);
  }

  // Mirror the canvas: static metadata ports plus user-defined dynamic ports.
  const inputPorts = $derived<NodePort[]>([
    ...(node?.data.metadata?.inputs ?? []),
    ...((node?.data.config?.dynamicInputs as DynamicPort[]) ?? []).map((p) =>
      dynamicPortToNodePort(p, 'input')
    )
  ]);
  const outputPorts = $derived<NodePort[]>([
    ...(node?.data.metadata?.outputs ?? []),
    ...((node?.data.config?.dynamicOutputs as DynamicPort[]) ?? []).map((p) =>
      dynamicPortToNodePort(p, 'output')
    )
  ]);

  type Direction = 'inputs' | 'outputs';

  /**
   * A gateway's branches are output ports authored in Config (`config.branches`).
   * They are listed after the other outputs but are not part of the ordered /
   * hideable list: the canvas always draws them in authored order.
   */
  const branchPorts = $derived<NodePort[]>(
    Array.isArray(node?.data.config?.branches)
      ? (node.data.config.branches as Branch[])
          // Unique names only: the id keys the rows (two unnamed branches share '').
          .filter(
            (b, i, all) =>
              typeof b?.name === 'string' && all.findIndex((o) => o?.name === b.name) === i
          )
          .map((b) => ({
            id: b.name,
            name: b.label || b.name,
            type: 'output' as const,
            dataType: 'branch',
            required: false
          }))
      : []
  );

  function portsFor(direction: Direction): NodePort[] {
    return direction === 'inputs' ? inputPorts : outputPorts;
  }

  /** Ports in the order the widget renders them (default order, then override). */
  function orderedPorts(direction: Direction): NodePort[] {
    return orderPortsFor(portsFor(direction), portsConfig[direction]);
  }

  /** Edges on each of this node's ports, counted once per edge change. */
  const wires = $derived(
    node && fd.workflow.current
      ? countPortWires(node, fd.workflow.current)
      : new Map<string, number>()
  );

  /** The row whose refusal reason is open. Tied to a node, so it can't outlive it. */
  let reasonOpen = $state<{ nodeId: string; direction: Direction; portId: string } | null>(null);

  const isReasonOpen = (direction: Direction, portId: string): boolean =>
    reasonOpen !== null &&
    reasonOpen.nodeId === node?.id &&
    reasonOpen.direction === direction &&
    reasonOpen.portId === portId;

  function toggleReason(direction: Direction, portId: string): void {
    if (!node) return;
    reasonOpen = isReasonOpen(direction, portId) ? null : { nodeId: node.id, direction, portId };
  }

  function setExposed(direction: Direction, portId: string, exposed: boolean): void {
    onChange(setPortExposed(portsConfig, direction, portsFor(direction), portId, exposed));
  }

  /** Move the port at `from` to position `to` (the rows in between shift). */
  function moveTo(direction: Direction, from: number, to: number): void {
    const port = orderedPorts(direction)[from];
    const moved = port && movePort(portsConfig, direction, portsFor(direction), port.id, to);
    if (moved) onChange(moved.ports);
  }

  function move(direction: Direction, index: number, delta: -1 | 1): void {
    moveTo(direction, index, index + delta);
  }

  let root: HTMLDivElement | undefined = $state();
  /** Live text for a keyboard reorder, which would otherwise change nothing a screen reader hears. */
  let announcement = $state('');
  // Taken at setup: `m()` reads the context, which an event handler cannot.
  const messages = getMessages();

  /** A keyed row can lose focus when its node is moved; put it back. */
  async function refocusRow(direction: Direction, portId: string): Promise<void> {
    await tick();
    root
      ?.querySelector<HTMLElement>(`[data-port-row="${direction}:${CSS.escape(portId)}"]`)
      ?.focus();
  }

  function onRowKeydown(event: KeyboardEvent, direction: Direction, index: number, id: string) {
    if (disabled || !event.altKey) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -1 : 1;
    const ordered = orderedPorts(direction);
    const to = index + delta;
    if (to >= 0 && to < ordered.length) {
      announcement = messages().form.array.movedTo({
        name: ordered[index].name,
        n: to + 1,
        total: ordered.length
      });
    }
    move(direction, index, delta);
    void refocusRow(direction, id);
  }

  // Drag to reorder (HTML5 drag and drop, within one direction).
  let dragging: { direction: Direction; index: number } | null = $state(null);
  let dropTarget: { direction: Direction; index: number } | null = $state(null);

  function onDragStart(event: DragEvent, direction: Direction, index: number): void {
    if (disabled) return;
    dragging = { direction, index };
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  function onDragOver(event: DragEvent, direction: Direction, index: number): void {
    if (!dragging || dragging.direction !== direction) return;
    event.preventDefault();
    dropTarget = { direction, index };
  }

  function onDrop(event: DragEvent, direction: Direction, index: number): void {
    if (!dragging || dragging.direction !== direction) return;
    event.preventDefault();
    moveTo(direction, dragging.index, index);
    dragging = null;
    dropTarget = null;
  }

  function onDragEnd(): void {
    dragging = null;
    dropTarget = null;
  }
</script>

<div class="fd-ports" {id} aria-describedby={ariaDescribedBy} bind:this={root}>
  <p class="fd-ports__sr" role="status" aria-live="polite">{announcement}</p>
  {#each [{ key: 'inputs', label: 'Inputs' }, { key: 'outputs', label: 'Outputs' }] as group (group.key)}
    {@const direction = group.key as Direction}
    {@const ordered = orderedPorts(direction)}
    {@const branches = direction === 'outputs' ? branchPorts : []}
    {#if ordered.length > 0 || branches.length > 0}
      <div class="fd-ports__group">
        <span class="fd-ports__group-label" id={`${id}-${direction}-label`}>{group.label}</span>
        <ul class="fd-ports__list" aria-labelledby={`${id}-${direction}-label`}>
          {#each ordered as port, i (port.id)}
            {@const exposed = isPortExposed(port, portsConfig[direction])}
            {@const boundEntry = node
              ? boundHandles.get(
                  buildHandleId(node.id, direction === 'inputs' ? 'input' : 'output', port.id)
                )
              : undefined}
            {@const ifaceItems = interfaceMenu(direction, port)}
            {@const laneName = checker.getDataTypeConfig(port.dataType)?.name ?? port.dataType}
            {@const workflow = fd.workflow.current}
            {@const block =
              node && workflow && (exposed || isExposureLocked(node, direction, port))
                ? hideBlock(node, workflow, direction, port, wires)
                : null}
            {@const reasonId = `${id}-${direction}-${port.id}-reason`}
            {@const reasonShown = block !== null && isReasonOpen(direction, port.id)}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
            <li
              class="fd-ports__item"
              class:fd-ports__item--hidden={!exposed}
              class:fd-ports__item--naming={nameEdit?.direction === direction &&
                nameEdit.portId === port.id}
              class:fd-ports__item--dragging={dragging?.direction === direction &&
                dragging.index === i}
              class:fd-ports__item--drop={dropTarget?.direction === direction &&
                dropTarget.index === i &&
                dragging?.index !== i}
              data-port-row={`${direction}:${port.id}`}
              tabindex="0"
              draggable={!disabled}
              aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
              ondragstart={(e) => onDragStart(e, direction, i)}
              ondragover={(e) => onDragOver(e, direction, i)}
              ondrop={(e) => onDrop(e, direction, i)}
              ondragend={onDragEnd}
              onkeydown={(e) => onRowKeydown(e, direction, i, port.id)}
            >
              <span class="fd-ports__handle" aria-hidden="true">
                <Icon icon="heroicons:ellipsis-vertical" />
              </span>
              <span
                class="fd-ports__dot"
                aria-hidden="true"
                style="--fd-ports-dot: {getPortColorToken(checker, port)}"
              ></span>
              <span class="fd-ports__label">
                <span class="fd-ports__name" title={port.name}>{port.name}</span>
                {#if nameEdit && nameEdit.direction === direction && nameEdit.portId === port.id}
                  <InterfaceTag
                    id={nameEdit.value}
                    color={getDataTypeColorToken(checker, port.dataType)}
                    ghost
                  >
                    <InterfaceNameInput
                      value={nameEdit.value}
                      error={nameError}
                      onchange={(value) => nameEdit && (nameEdit = { ...nameEdit, value })}
                      onsubmit={submitName}
                      oncancel={() => (nameEdit = null)}
                    />
                  </InterfaceTag>
                {:else if boundEntry && fd.workflowInterface}
                  <InterfaceTag
                    id={boundEntry.id}
                    typeText={boundEntry.dataType !== port.dataType
                      ? `${getDataTypeDisplayText(checker, boundEntry.dataType)} ≠ ${laneName}`
                      : undefined}
                    color={getDataTypeColorToken(checker, boundEntry.dataType)}
                    mismatch={boundEntry.dataType !== port.dataType}
                    data-testid="port-interface-tag"
                  />
                {/if}
              </span>
              <span class="fd-ports__type" title={port.dataType}>{laneName}</span>
              <span class="fd-ports__iface" class:fd-ports__cell--empty={ifaceItems.length === 0}>
                {#if ifaceItems.length > 0}
                  <Menu
                    size="sm"
                    align="end"
                    label={m().workflowInterface.portActions({ port: port.name })}
                    testId={`port-interface-menu-${direction}-${port.id}`}
                    items={ifaceItems}
                  />
                {/if}
              </span>
              <!-- A port whose exposure can't change (locked by the node type,
                   wired, or on the workflow interface) shows why instead of toggling. -->
              {#if block}
                <IconButton
                  size="sm"
                  class="fd-ports__eye fd-ports__eye-blocked"
                  aria-expanded={reasonShown}
                  aria-describedby={reasonShown ? reasonId : undefined}
                  ariaLabel={block.kind === 'locked'
                    ? messages().form.ports.locked({ port: port.name })
                    : block.kind === 'wired'
                      ? messages().form.ports.wired({ port: port.name })
                      : messages().form.ports.published({ port: port.name })}
                  data-testid={`port-${block.kind}-${direction}-${port.id}`}
                  onclick={() => toggleReason(direction, port.id)}
                  onkeydown={(e) => {
                    if (e.key !== 'Escape' || !reasonShown) return;
                    e.stopPropagation();
                    reasonOpen = null;
                  }}
                >
                  <Icon icon="heroicons:eye" />
                  <Icon
                    class="fd-ports__badge"
                    icon={block.kind === 'locked'
                      ? 'heroicons:lock-closed-solid'
                      : block.kind === 'wired'
                        ? 'heroicons:link-solid'
                        : fd.workflowInterface
                          ? 'heroicons:tag-solid'
                          : 'heroicons:lock-closed-solid'}
                  />
                </IconButton>
                {#if reasonShown}
                  <span class="fd-ports__reason" id={reasonId}>
                    {block.kind === 'locked'
                      ? messages().form.ports.lockedHint
                      : block.kind === 'wired'
                        ? messages().form.ports.wiredHint({ n: block.count })
                        : fd.workflowInterface
                          ? messages().form.ports.publishedHint
                          : messages().form.ports.publishedHintNoInterface}
                  </span>
                {/if}
              {:else}
                <IconButton
                  size="sm"
                  class="fd-ports__eye"
                  id={`${id}-${direction}-${port.id}`}
                  ariaLabel={exposed
                    ? messages().form.ports.hide({ port: port.name })
                    : messages().form.ports.show({ port: port.name })}
                  title={exposed ? messages().form.ports.shown : messages().form.ports.hidden}
                  {disabled}
                  onclick={() => setExposed(direction, port.id, !exposed)}
                >
                  <Icon icon={exposed ? 'heroicons:eye' : 'heroicons:eye-slash'} />
                </IconButton>
              {/if}
            </li>
          {/each}
          {#each branches as branch (branch.id)}
            <li class="fd-ports__item fd-ports__item--fixed" data-port-row={`outputs:${branch.id}`}>
              <span class="fd-ports__handle fd-ports__cell--empty" aria-hidden="true"></span>
              <span
                class="fd-ports__dot"
                aria-hidden="true"
                style="--fd-ports-dot: {getPortColorToken(checker, {
                  ...branch,
                  dataType: 'trigger'
                })}"
              ></span>
              <span class="fd-ports__name" title={branch.name}>{branch.name}</span>
              <span class="fd-ports__type">branch</span>
              <span class="fd-ports__iface fd-ports__cell--empty" aria-hidden="true"></span>
              <span class="fd-ports__eye-slot" aria-hidden="true"></span>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  {/each}
</div>

<style>
  .fd-ports__sr {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .fd-ports {
    display: flex;
    flex-direction: column;
    gap: var(--fd-space-xl);
  }

  .fd-ports__group {
    display: flex;
    flex-direction: column;
    gap: var(--fd-space-3xs);
  }

  .fd-ports__group-label {
    font-size: var(--fd-text-xs);
    font-weight: 400;
    color: var(--fd-muted-foreground);
  }

  .fd-ports__list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  /* Flat row on a fixed grid: grip · dot · name · type · interface menu · eye.
     Every cell is always present, so columns line up whatever a row offers. */
  .fd-ports__item {
    display: grid;
    grid-template-columns:
      var(--fd-space-md) var(--fd-space-xs) minmax(0, 1fr) 4rem var(--fd-control-sm)
      var(--fd-control-sm);
    align-items: center;
    column-gap: var(--fd-space-xs);
    min-height: var(--fd-control-md);
    /* The grip column hangs in the panel gutter: dots line up with the labels. */
    margin: 0 calc(-1 * var(--fd-space-3xs)) 0 calc(-1 * var(--fd-space-2xl));
    padding-left: var(--fd-space-3xs);
    border-radius: var(--fd-radius-md);
    font-size: var(--fd-text-sm);
    color: var(--fd-foreground);
  }

  .fd-ports__item:hover,
  .fd-ports__item:focus-within {
    background-color: var(--fd-subtle);
  }

  /* An empty cell keeps its column. */
  .fd-ports__cell--empty {
    visibility: hidden;
  }

  .fd-ports__eye-slot {
    width: var(--fd-control-sm);
  }

  /* A blocked port: the "on" eye with a badge; a button that explains, not toggles. */
  .fd-ports__item :global(.fd-ports__eye-blocked) {
    position: relative;
  }

  .fd-ports__item :global(.fd-ports__eye-blocked:focus-visible) {
    outline: 2px solid var(--fd-primary);
    outline-offset: 1px;
  }

  .fd-ports__item :global(.fd-ports__eye-blocked svg) {
    width: 1rem;
    height: 1rem;
  }

  /* The badge sits on the eye's lower right, inside the cell (the eye column
     is the panel's last, so anything past it is clipped). */
  .fd-ports__item :global(.fd-ports__eye-blocked .fd-ports__badge) {
    position: absolute;
    right: 0.15rem;
    bottom: 0.2rem;
    width: 0.65rem;
    height: 0.65rem;
    padding: 1px;
    box-sizing: content-box;
    color: var(--fd-foreground);
    background: var(--fd-background);
    border-radius: var(--fd-radius-full);
  }

  /* Why a port can't be hidden, on its own line under the row. */
  .fd-ports__reason {
    grid-column: 1 / -1;
    grid-row: 2;
    min-width: 0;
    padding: 0 var(--fd-space-xs) var(--fd-space-xs) 0;
    text-align: right;
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
  }

  /* Room for the hint or error under the tag being typed. */
  .fd-ports__item--naming {
    margin-bottom: var(--fd-space-xl);
  }

  .fd-ports__item--dragging {
    opacity: 0.5;
  }

  .fd-ports__item--drop {
    outline: 2px solid var(--fd-primary);
    outline-offset: -2px;
  }

  /* A hidden port keeps its layout: name struck through and muted, dot faded,
     the eye shows the off state in the accent colour. */
  .fd-ports__item--hidden .fd-ports__name {
    color: var(--fd-muted-foreground);
    text-decoration: line-through;
  }

  .fd-ports__item--hidden .fd-ports__type {
    opacity: 0.6;
  }

  .fd-ports__item--hidden .fd-ports__dot {
    opacity: 0.35;
  }

  .fd-ports__item--hidden :global(.fd-ports__eye) {
    color: var(--fd-primary);
  }

  .fd-ports__handle {
    display: inline-flex;
    color: var(--fd-muted-foreground);
    cursor: grab;
    opacity: 0;
    transition: opacity var(--fd-transition-fast);
  }

  .fd-ports__item:hover .fd-ports__handle,
  .fd-ports__item:focus-within .fd-ports__handle {
    opacity: 1;
  }

  .fd-ports__dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: var(--fd-radius-full);
    background-color: var(--fd-ports-dot);
  }

  .fd-ports__label {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    min-width: 0;
  }

  /* min-width:0 so a long port name ellipsizes instead of widening the row. */
  .fd-ports__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .fd-ports__type {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--fd-font-mono);
    font-size: var(--fd-text-xs);
    color: var(--fd-muted-foreground);
  }

  .fd-ports__item :global(.fd-ports__eye) {
    color: var(--fd-muted-foreground);
  }

  /* The interface actions show on hover / focus, keeping their cell. */
  .fd-ports__iface {
    opacity: 0;
    transition: opacity var(--fd-transition-fast);
  }

  .fd-ports__item:hover .fd-ports__iface,
  .fd-ports__item:focus-within .fd-ports__iface {
    opacity: 1;
  }
</style>
