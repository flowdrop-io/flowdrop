<!--
  @component
  The node palette: every node type the editor knows, grouped by category in accordions, with a search field.
  Drag a node onto the canvas to add it. In Test mode the same list opens as a popover.

  Nodes that do not fit the workflow's format are left out. The list keeps the order the backend sent. The look
  (cards, flat or rows) follows the theme's `display.sidebarList`.

  **Use it for** finding and adding nodes.
  **Not for** changing a node that is already on the canvas (that is the config panel).
-->

<script lang="ts">
  import type { NodeMetadata, NodeCategory, WorkflowFormat } from '../types/index.js';
  import LoadingSpinner from './LoadingSpinner.svelte';
  import Input from './Input.svelte';
  import Icon from '../icons/Icon.svelte';
  import { getNodeIcon, getCategoryIcon } from '../utils/icons.js';
  import { getCategoryColorToken } from '../utils/colors.js';
  import { getInstance } from '../stores/getInstance.svelte.js';
  import { getUiSettings } from '../stores/settingsStore.svelte.js';
  import { extractConfigDefaults } from '../utils/nodeIds.js';
  import { searchNodeTypes } from '../utils/nodeSearch.js';
  import { offeredTypes, typeTooltip, withMarker } from '../utils/nodeOffer.js';
  import NodeTypeMarker from './NodeTypeMarker.svelte';
  import { m } from '$lib/messages/index.js';

  interface Props {
    nodes: NodeMetadata[];
    /** Whether node types are still being fetched. Default: false */
    loading?: boolean;
    selectedCategory?: NodeCategory;
    activeFormat?: WorkflowFormat;
    /** Whether category <details> accordions start open (card mode). Default: false */
    categoriesDefaultOpen?: boolean;
    /**
     * Render as a popover body: always expanded, as wide as its container,
     * whatever the persisted sidebar width or collapsed state say. Test mode
     * shows the library this way (N).
     */
    popover?: boolean;
    /**
     * Sidebar list style from the theme's `display.sidebarList`. `rows` draws
     * flat 32px category rows (no card, no border) with a filled search field.
     */
    listStyle?: 'cards' | 'flat' | 'rows';
    /** Called when a palette item is clicked or activated with Enter or Space. */
    onadd?: (nodeType: NodeMetadata) => void;
  }

  let props: Props = $props();
  const fd = getInstance();
  let searchInput = $state('');
  // initial default, user selects interactively
  // svelte-ignore state_referenced_locally
  let selectedCategory = $state(props.selectedCategory || 'all');

  /**
   * Check if a node is compatible with the active workflow format.
   * Nodes without formats are universal (compatible with all formats).
   */
  function isNodeCompatibleWithFormat(node: NodeMetadata): boolean {
    if (!props.activeFormat) return true;
    if (!node.formats || node.formats.length === 0) return true;
    return node.formats.includes(props.activeFormat);
  }

  /** Effective collapsed state — driven by persisted UI setting */
  let isCollapsed = $derived(!props.popover && getUiSettings().sidebarCollapsed);

  /** What the host offers of its types (some are hidden, or not for this user) */
  let offered = $derived(offeredTypes(props.nodes));

  /** Nodes filtered by format compatibility */
  let formatCompatibleNodes = $derived(offered.filter(isNodeCompatibleWithFormat));

  let filteredNodes = $derived(getFilteredNodes());
  let categories = $derived(getCategories());

  /** Group already-filtered results by category in a single pass */
  let filteredNodesByCategory = $derived.by(() => {
    const map = new Map<string, NodeMetadata[]>();
    for (const node of filteredNodes) {
      let list = map.get(node.category);
      if (!list) {
        list = [];
        map.set(node.category, list);
      }
      list.push(node);
    }
    return map;
  });

  /**
   * Get all unique categories from node types, preserving API order
   * Categories appear in the order their first node appears in the API response
   */
  function getCategories(): NodeCategory[] {
    if (formatCompatibleNodes.length === 0) return [];
    // Use a Set to track uniqueness while preserving insertion order
    const seen = new Set<NodeCategory>();
    const orderedCategories: NodeCategory[] = [];
    for (const node of formatCompatibleNodes) {
      if (!seen.has(node.category)) {
        seen.add(node.category);
        orderedCategories.push(node.category);
      }
    }
    return orderedCategories;
  }

  /**
   * Filter node types based on search query and selected category
   * Without a query the API order is preserved; a query ranks matches
   */
  function getFilteredNodes(): NodeMetadata[] {
    // Start with format-compatible nodes
    let filtered = formatCompatibleNodes;

    // Filter by category
    if (selectedCategory !== 'all') {
      filtered = filtered.filter((node) => node.category === selectedCategory);
    }

    // Search ranks exact matches first; blank query keeps API order
    filtered = searchNodeTypes(filtered, searchInput);

    // Return filtered results preserving API order
    return filtered;
  }

  /**
   * Add a node from the keyboard. Enter acts on keydown, Space on keyup (like a
   * button); a held key adds once.
   */
  function handleItemKey(event: KeyboardEvent, nodeType: NodeMetadata): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.key === 'Enter' && event.type === 'keydown') props.onadd?.(nodeType);
    if (event.key === ' ' && event.type === 'keyup') props.onadd?.(nodeType);
  }

  /**
   * Handle node type drag start - creates a new node instance
   */
  function handleNodeDragStart(event: DragEvent, nodeType: NodeMetadata): void {
    if (!event.dataTransfer) return;

    // Create a new node instance from the node type
    const newNodeData = {
      type: 'node',
      nodeType: nodeType.node_type_id,
      nodeData: {
        label: nodeType.name,
        config: extractConfigDefaults(nodeType.configSchema),
        metadata: nodeType
      }
    };

    const jsonData = JSON.stringify(newNodeData);

    // Set the data that SvelteFlow will receive
    event.dataTransfer.setData('application/json', jsonData);
    event.dataTransfer.setData('text/plain', nodeType.name);
    event.dataTransfer.effectAllowed = 'copy';

    // Set drag image
    if (event.target) {
      const rect = (event.target as HTMLElement).getBoundingClientRect();
      event.dataTransfer.setDragImage(event.target as HTMLElement, rect.width / 2, rect.height / 2);
    }
  }

  /**
   * Get category display name from the categories store.
   * Falls back to auto-capitalizing the category machine name.
   */
  function getCategoryDisplayName(category: NodeCategory): string {
    return fd.categories.getLabel(category);
  }
</script>

<!-- Components Sidebar -->
<aside
  class="flowdrop-sidebar flowdrop-sidebar--container"
  class:flowdrop-sidebar--collapsed={isCollapsed}
  class:flowdrop-sidebar--compact={getUiSettings().compactMode}
  class:flowdrop-sidebar--popover={props.popover}
  class:flowdrop-sidebar--rows={props.listStyle === 'rows'}
  style:width={isCollapsed && !props.popover ? '0' : '100%'}
  aria-label={m().layout.componentsSidebar}
>
  <!-- Search Section — visibility controlled by --fd-sidebar-search-display -->
  <div class="flowdrop-sidebar__search">
    <Input
      type="text"
      placeholder={m().layout.searchComponents}
      aria-label={m().layout.searchComponents}
      value={searchInput}
      oninput={(e) => (searchInput = e.currentTarget.value)}
      data-fd-library-search
    >
      {#snippet leading()}
        <Icon icon="mdi:magnify" />
      {/snippet}
      {#snippet trailing()}
        {#if props.listStyle === 'rows' && !props.popover && !searchInput}
          <kbd class="flowdrop-sidebar__kbd" aria-hidden="true">/</kbd>
        {/if}
      {/snippet}
    </Input>
  </div>

  <!-- Node Types List -->
  <div class="flowdrop-sidebar__content">
    {#if props.nodes && offered.length === 0}
      <!-- No node types available -->
      <div class="flowdrop-hero">
        <div class="flowdrop-hero__content">
          {#if props.loading}
            <div class="flowdrop-mb--4">
              <LoadingSpinner size="md" text="Loading from server..." />
            </div>
          {:else}
            <div class="flowdrop-hero__icon">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="1em"
                height="1em"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path
                  d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"
                />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
            </div>
            <h3 class="flowdrop-hero__title">No node types available</h3>
            <p class="flowdrop-hero__description">Node type definitions will appear here</p>
          {/if}
        </div>
      </div>
    {:else if searchInput.trim()}
      <!-- Search Results -->
      <div class="flowdrop-p--4">
        <div class="flowdrop-divider flowdrop-sidebar__results-head">
          <h3 class="flowdrop-divider__text">Search Results</h3>
        </div>
        {#if filteredNodes.length === 0}
          <div class="flowdrop-hero">
            <div class="flowdrop-hero__content">
              <div class="flowdrop-hero__icon">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="1em"
                  height="1em"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </div>
              <h3 class="flowdrop-hero__title">No components found</h3>
              <p class="flowdrop-hero__description">Try adjusting your search</p>
              {#if props.loading}
                <div class="flowdrop-mb--4">
                  <LoadingSpinner size="sm" text="Loading components..." />
                </div>
              {/if}
            </div>
          </div>
        {:else}
          <div class="flowdrop-node-list">
            {#each filteredNodes as nodeType (nodeType.node_type_id)}
              <div
                class="flowdrop-card flowdrop-card--compact flowdrop-node-item"
                draggable="true"
                ondragstart={(e) => handleNodeDragStart(e, nodeType)}
                onclick={() => props.onadd?.(nodeType)}
                onkeydown={(e) => handleItemKey(e, nodeType)}
                onkeyup={(e) => handleItemKey(e, nodeType)}
                role="button"
                tabindex="0"
                aria-label={withMarker(m().layout.addNode({ name: nodeType.name }), nodeType)}
                title={typeTooltip(nodeType, nodeType.description)}
              >
                <div class="flowdrop-card__body flowdrop-p--1 flowdrop-py--1">
                  <div class="flowdrop-flex flowdrop-gap--2 flowdrop-items--center">
                    <!-- Node Type Icon with Squircle Background -->
                    <span
                      class="flowdrop-node-icon"
                      style="--_icon-color: {getCategoryColorToken(
                        fd.categories,
                        nodeType.category
                      )}"
                    >
                      <Icon
                        replaceable
                        icon={getNodeIcon(fd.categories, nodeType.icon, nodeType.category)}
                      />
                    </span>

                    <!-- Node Type Info - Icon and Title only -->
                    <h4
                      class="flowdrop-text--sm flowdrop-font--medium flowdrop-truncate flowdrop-flex--1"
                    >
                      {nodeType.name}
                    </h4>
                    <NodeTypeMarker type={nodeType} />
                  </div>
                  <p
                    class="flowdrop-text--xs flowdrop-text--gray flowdrop-truncate flowdrop-mt--1 flowdrop-ml--0"
                  >
                    {nodeType.description}
                  </p>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {:else}
      <!-- Show categories with details when no search is active -->
      <div class="flowdrop-p--4">
        <!-- Category-specific details -->
        <div class="flowdrop-category-list">
          {#each categories as category (category)}
            {@const categoryNodes = filteredNodesByCategory.get(category) ?? []}
            {#if categoryNodes.length > 0}
              <!-- Flat style: label + dot+name rows (shown/hidden via CSS token) -->
              <div class="fd-sidebar-flat-section">
                <div class="fd-sidebar-flat-category">
                  {getCategoryDisplayName(category).toUpperCase()}
                </div>
                <div class="fd-sidebar-flat-list">
                  {#each categoryNodes as nodeType (nodeType.node_type_id)}
                    <div
                      class="fd-sidebar-flat-item"
                      role="button"
                      tabindex="0"
                      aria-label={withMarker(m().layout.addNode({ name: nodeType.name }), nodeType)}
                      draggable="true"
                      ondragstart={(e) => handleNodeDragStart(e, nodeType)}
                      onclick={() => props.onadd?.(nodeType)}
                      onkeydown={(e) => handleItemKey(e, nodeType)}
                      onkeyup={(e) => handleItemKey(e, nodeType)}
                      title={typeTooltip(nodeType)}
                    >
                      <span
                        class="fd-sidebar-flat-dot"
                        style="background: {getCategoryColorToken(
                          fd.categories,
                          nodeType.category
                        )}"
                      ></span>
                      <span class="fd-sidebar-flat-name">{nodeType.name}</span>
                      <NodeTypeMarker type={nodeType} />
                    </div>
                  {/each}
                </div>
              </div>
              <!-- Card style: <details> accordion (shown/hidden via CSS token) -->
              <details
                class="flowdrop-details fd-sidebar-card-section"
                open={props.categoriesDefaultOpen || undefined}
              >
                <summary class="flowdrop-details__summary">
                  <div class="flowdrop-flex flowdrop-gap--2 flowdrop-items--center">
                    <span class="flowdrop-sidebar__chevron" aria-hidden="true">
                      <Icon icon="heroicons:chevron-right" />
                    </span>
                    <span
                      class="flowdrop-node-icon"
                      style="--_icon-color: {getCategoryColorToken(fd.categories, category)}"
                    >
                      <Icon replaceable icon={getCategoryIcon(fd.categories, category)} />
                    </span>
                    <span class="flowdrop-sidebar__category-name"
                      >{getCategoryDisplayName(category)}</span
                    >
                  </div>
                  <div class="flowdrop-badge flowdrop-badge--secondary">
                    {categoryNodes.length}
                  </div>
                </summary>
                <div class="flowdrop-details__content">
                  <div class="flowdrop-node-list">
                    {#each categoryNodes as nodeType (nodeType.node_type_id)}
                      <div
                        class="flowdrop-card flowdrop-card--compact flowdrop-node-item"
                        role="button"
                        tabindex="0"
                        aria-label={withMarker(
                          m().layout.addNode({ name: nodeType.name }),
                          nodeType
                        )}
                        draggable="true"
                        ondragstart={(e) => handleNodeDragStart(e, nodeType)}
                        onclick={() => props.onadd?.(nodeType)}
                        onkeydown={(e) => handleItemKey(e, nodeType)}
                        onkeyup={(e) => handleItemKey(e, nodeType)}
                        title={typeTooltip(nodeType, nodeType.description)}
                      >
                        <div class="flowdrop-card__body flowdrop-p--1 flowdrop-py--1">
                          <div class="flowdrop-flex flowdrop-gap--2 flowdrop-items--center">
                            <!-- Node Type Icon with Squircle Background -->
                            <span
                              class="flowdrop-node-icon"
                              style="--_icon-color: {getCategoryColorToken(
                                fd.categories,
                                nodeType.category
                              )}"
                            >
                              <Icon
                                replaceable
                                icon={getNodeIcon(fd.categories, nodeType.icon, nodeType.category)}
                              />
                            </span>

                            <!-- Node Type Info - Icon and Title only -->
                            <h4
                              class="flowdrop-text--sm flowdrop-font--medium flowdrop-truncate flowdrop-flex--1"
                            >
                              {nodeType.name}
                            </h4>
                            <NodeTypeMarker type={nodeType} />
                          </div>
                          <p
                            class="flowdrop-text--xs flowdrop-text--gray flowdrop-truncate flowdrop-mt--1 flowdrop-ml--0"
                          >
                            {nodeType.description}
                          </p>
                        </div>
                      </div>
                    {/each}
                  </div>
                </div>
              </details>
            {/if}
          {/each}
        </div>
      </div>
    {/if}
  </div>

  <!-- "N of M", only while a search filters -->
  {#if searchInput.trim() && offered.length}
    <div class="flowdrop-sidebar__footer">
      <span class="flowdrop-text--xs flowdrop-text--gray"
        >{filteredNodes.length} of {formatCompatibleNodes.length}</span
      >
    </div>
  {/if}
</aside>

<style>
  /* Components Sidebar - Always Visible */
  .flowdrop-sidebar {
    height: calc(100vh - var(--fd-navbar-height)); /* Account for navbar height */
    background-color: var(--fd-panel-bg);
    backdrop-filter: var(--fd-panel-backdrop-filter);
    border-right: 1px solid var(--fd-border);
    display: flex;
    flex-direction: column;
    box-shadow: var(--fd-shadow-md);
    flex-shrink: 0;
    transition: width 0.2s ease;
  }

  .flowdrop-sidebar--container {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  /* Popover body (Test mode's node library): the popover owns the frame. */
  .flowdrop-sidebar--popover {
    border-right: none;
    box-shadow: none;
    background-color: transparent;
    transition: none;
  }

  /* Collapsed state — fully hidden */
  .flowdrop-sidebar--collapsed {
    overflow: hidden;
    border-right: none;
    box-shadow: none;
  }

  /* Compact mode styles */
  .flowdrop-sidebar--compact .flowdrop-sidebar__search {
    padding: 0.5rem 0.75rem;
  }

  .flowdrop-sidebar--compact .flowdrop-sidebar__footer {
    padding: 0.375rem 0.5rem;
    height: 32px;
  }

  .flowdrop-sidebar--compact .flowdrop-node-icon {
    width: 1.5rem;
    height: 1.5rem;
    font-size: var(--fd-text-xs);
  }

  .flowdrop-sidebar--compact .flowdrop-node-list {
    gap: 0.25rem;
  }

  .flowdrop-sidebar--compact .flowdrop-category-list {
    gap: 0.25rem;
  }

  .flowdrop-sidebar__search {
    padding: 0.75rem 1rem;
    background-color: transparent;
    border-bottom: 1px solid var(--fd-border);
    display: var(--fd-sidebar-search-display, block);
  }

  .flowdrop-sidebar__content {
    flex: 1;
    overflow-y: scroll; /* Changed from auto to scroll to always show scrollbar */
    scrollbar-width: thin;
    scrollbar-color: var(--fd-scrollbar-thumb) var(--fd-scrollbar-track);
    padding-bottom: 1rem;
    min-height: 0; /* Allow flex item to shrink below content size */
  }

  .flowdrop-sidebar__content::-webkit-scrollbar {
    width: 8px;
    display: block; /* Ensure scrollbar is always visible */
  }

  .flowdrop-sidebar__content::-webkit-scrollbar-track {
    background: var(--fd-scrollbar-track);
  }

  .flowdrop-sidebar__content::-webkit-scrollbar-thumb {
    background: var(--fd-scrollbar-thumb);
    border-radius: var(--fd-scrollbar-radius);
    min-height: 20px; /* Ensure thumb has minimum height for visibility */
  }

  .flowdrop-sidebar__content::-webkit-scrollbar-thumb:hover {
    background: var(--fd-scrollbar-thumb-hover);
  }

  .flowdrop-sidebar__footer {
    background-color: var(--fd-backdrop);
    backdrop-filter: var(--fd-backdrop-blur);
    border-top: 1px solid var(--fd-border);
    padding: 0.5rem 0.75rem;
    flex-shrink: 0; /* Prevent footer from shrinking */
    position: relative;
    z-index: 10; /* Ensure footer stays on top */
    height: 40px;
    display: flex;
    align-items: center;
  }

  .flowdrop-node-list {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .flowdrop-node-item {
    cursor: grab;
    transition: all var(--fd-transition-fast);
    border-radius: var(--fd-radius-md);
    border: 1px solid transparent;
    background-color: var(--fd-card);
  }

  .flowdrop-node-item:hover {
    border-color: var(--fd-border);
    background-color: var(--fd-muted);
    box-shadow: var(--fd-shadow-sm);
    transform: translateY(-1px);
  }

  .flowdrop-node-item:active {
    cursor: grabbing;
    transform: translateY(0);
    box-shadow: none;
  }

  /* Squircle icon wrapper - Apple-style rounded square background */
  .flowdrop-node-icon {
    width: 2rem;
    height: 2rem;
    border-radius: 0.5rem;
    background: color-mix(in srgb, var(--_icon-color) var(--fd-node-icon-bg-opacity), transparent);
    color: var(--fd-node-icon);
    font-size: var(--fd-text-sm);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all var(--fd-transition-normal);
  }

  .flowdrop-node-item:hover .flowdrop-node-icon,
  .flowdrop-details__summary:hover .flowdrop-node-icon {
    background: color-mix(
      in srgb,
      var(--_icon-color) var(--fd-node-icon-bg-opacity-hover),
      transparent
    );
    transform: scale(1.05);
  }

  .flowdrop-category-list {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  .flowdrop-items--center {
    align-items: center;
  }

  .flowdrop-truncate {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .flowdrop-card__body h4 {
    margin: 0;
    line-height: 1;
    color: var(--fd-foreground);
  }

  .flowdrop-p--4 {
    padding: 1rem;
  }

  .flowdrop-py--1 {
    padding-top: 0.25rem;
    padding-bottom: 0.25rem;
  }

  .flowdrop-ml--0 {
    margin-left: 0;
  }

  /* Search field renders through the shared Input primitive (base.css). */

  /* Utility classes */
  .flowdrop-flex--1 {
    flex: 1;
  }

  /* Display-control token wiring for skin variants */
  .fd-sidebar-flat-section {
    display: var(--fd-sidebar-flat-display, none);
  }

  .fd-sidebar-card-section {
    display: var(--fd-sidebar-card-display, block);
  }

  /* Flat sidebar node style (minimal skin) */
  .fd-sidebar-flat-category {
    font-size: var(--fd-text-xs);
    font-weight: 600;
    color: var(--fd-sidebar-category-color, var(--fd-muted-foreground));
    letter-spacing: 0.08em;
    padding: 1.25rem 0.75rem 0.375rem 0.75rem;
    text-transform: uppercase;
  }

  .fd-sidebar-flat-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-bottom: 0.25rem;
  }

  .fd-sidebar-flat-item {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.5rem 0.75rem;
    border-radius: var(--fd-radius-sm);
    cursor: grab;
    transition: background-color var(--fd-transition-fast);
  }

  .fd-sidebar-flat-item:hover {
    background-color: var(--fd-muted);
  }

  .fd-sidebar-flat-item:active {
    cursor: grabbing;
  }

  .fd-sidebar-flat-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    display: inline-block;
  }

  .fd-sidebar-flat-name {
    font-size: var(--fd-text-sm);
    color: var(--fd-sidebar-flat-item-color, var(--fd-foreground));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /*
   * Rows list style (Graphite): quiet flat rows. No card, no border, no shadow,
   * no totals; separation by space and tone. Nodes of an open category are
   * indented under it without a box.
   */
  .flowdrop-sidebar--rows {
    box-shadow: none;
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__search {
    padding: var(--fd-space-sm) var(--fd-space-sm) var(--fd-space-3xs);
    border-bottom: none;
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__search :global(.flowdrop-input) {
    height: var(--fd-control-lg);
    padding-block: 0;
    border-color: transparent;
    border-radius: var(--fd-radius-md);
    background-color: var(--fd-subtle);
    box-shadow: none;
    font-size: var(--fd-text-body);
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__search :global(.flowdrop-input:hover:not(:focus)) {
    border-color: transparent;
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__search :global(.flowdrop-input:focus) {
    border-color: var(--fd-ring);
  }

  .flowdrop-sidebar__kbd {
    padding: 0 var(--fd-space-3xs);
    border: 1px solid var(--fd-border-strong);
    border-radius: var(--fd-radius-sm);
    color: var(--fd-muted-foreground);
    font-family: var(--fd-font-mono);
    font-size: var(--fd-text-2xs);
    line-height: 1rem;
  }

  .flowdrop-sidebar--rows .flowdrop-p--4 {
    padding: var(--fd-space-3xs) var(--fd-space-sm) var(--fd-space-sm);
  }

  .flowdrop-sidebar--rows .flowdrop-category-list,
  .flowdrop-sidebar--rows .flowdrop-node-list {
    gap: 1px;
  }

  .flowdrop-sidebar--rows .fd-sidebar-card-section,
  .flowdrop-sidebar--rows .fd-sidebar-card-section:hover,
  .flowdrop-sidebar--rows .fd-sidebar-card-section[open] {
    border: none;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    overflow: visible;
  }

  .flowdrop-sidebar--rows .flowdrop-details__summary {
    height: var(--fd-control-lg);
    padding: 0 var(--fd-space-xs);
    border-radius: var(--fd-radius-md);
    background: transparent;
    font-size: var(--fd-text-body);
  }

  .flowdrop-sidebar--rows .flowdrop-details__summary:hover,
  .flowdrop-sidebar--rows .flowdrop-node-item:hover {
    background: var(--fd-subtle);
  }

  .flowdrop-sidebar--rows .flowdrop-details__summary .flowdrop-flex {
    gap: 10px;
  }

  /* Category glyph: a bare 16px monochrome glyph in a 20px column. No tile, no tint. */
  .flowdrop-sidebar--rows .flowdrop-node-icon,
  .flowdrop-sidebar--rows .flowdrop-details__summary:hover .flowdrop-node-icon {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 0;
    background: transparent;
    color: var(--fd-muted-foreground);
  }

  .flowdrop-sidebar--rows .flowdrop-node-icon :global(svg) {
    width: 1rem;
    height: 1rem;
  }

  .flowdrop-sidebar--rows .flowdrop-details__summary:hover .flowdrop-node-icon,
  .flowdrop-sidebar--rows .flowdrop-node-item:hover .flowdrop-node-icon {
    transform: none;
  }

  /* Count: always shown, quiet muted text, no chip */
  .flowdrop-sidebar--rows .flowdrop-details__summary .flowdrop-badge {
    padding: 0;
    background: transparent;
    color: var(--fd-muted-foreground);
    font-size: var(--fd-text-meta);
    font-variant-numeric: tabular-nums;
  }

  /* Chevron: decorative, left of the category glyph, turns when the group opens */
  .flowdrop-sidebar__chevron {
    display: none;
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__chevron {
    display: flex;
    flex-shrink: 0;
    width: var(--fd-sidebar-chevron-size);
    height: var(--fd-sidebar-chevron-size);
    margin-right: calc(var(--fd-space-3xs) * -1);
    color: var(--fd-muted-foreground);
    transition: transform var(--fd-transition-fast);
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__chevron :global(svg) {
    width: 100%;
    height: 100%;
  }

  .flowdrop-sidebar--rows details[open] > .flowdrop-details__summary .flowdrop-sidebar__chevron {
    transform: rotate(90deg);
  }

  @media (prefers-reduced-motion: reduce) {
    .flowdrop-sidebar--rows .flowdrop-sidebar__chevron {
      transition: none;
    }
  }

  /* The open signal is a heavier label, not a tint */
  .flowdrop-sidebar--rows
    details[open]
    > .flowdrop-details__summary
    .flowdrop-sidebar__category-name {
    font-weight: 600;
  }

  /* Children sit indented on a one-pixel guide line */
  .flowdrop-sidebar--rows .flowdrop-details__content {
    margin: var(--fd-space-3xs) 0 var(--fd-space-sm) var(--fd-sidebar-child-indent);
    padding: 0 0 0 var(--fd-space-2xs);
    border-left: 1px solid var(--fd-border);
    background: transparent;
  }

  .flowdrop-sidebar--rows .flowdrop-node-item,
  .flowdrop-sidebar--rows .flowdrop-node-item:hover,
  .flowdrop-sidebar--rows .flowdrop-node-item:active {
    padding: 0;
    border: none;
    border-radius: var(--fd-radius-md);
    background: transparent;
    box-shadow: none;
    transform: none;
  }

  .flowdrop-sidebar--rows .flowdrop-node-item:hover {
    background: var(--fd-subtle);
  }

  .flowdrop-sidebar--rows .flowdrop-node-item :global(.flowdrop-card__body) {
    display: flex;
    align-items: center;
    min-height: var(--fd-control-md);
    padding: 0 var(--fd-space-xs);
  }

  .flowdrop-sidebar--rows .flowdrop-node-item h4 {
    font-size: var(--fd-sidebar-child-text);
    font-weight: 400;
    line-height: var(--fd-leading-tight);
  }

  /* The description lives in the tooltip, not on the row. */
  .flowdrop-sidebar--rows .flowdrop-node-item :global(p) {
    display: none;
  }

  /*
   * Nodes of an open category: a bare 16px glyph in the category tint, centred
   * in the 20px column the category tile uses, so the names line up with the
   * category label (tile 20px + 10px gap in). No tile, no box.
   */
  .flowdrop-sidebar--rows
    .flowdrop-details__content
    .flowdrop-node-item
    :global(.flowdrop-card__body > .flowdrop-flex) {
    gap: 10px;
  }

  .flowdrop-sidebar--rows .flowdrop-details__content .flowdrop-node-icon,
  .flowdrop-sidebar--rows .flowdrop-details__content .flowdrop-node-item:hover .flowdrop-node-icon {
    width: 1.25rem;
    height: 1.25rem;
    background: transparent;
    color: var(--fd-muted-foreground);
  }

  .flowdrop-sidebar--rows .flowdrop-details__content .flowdrop-node-icon :global(svg) {
    width: 1rem;
    height: 1rem;
  }

  .flowdrop-sidebar--rows .flowdrop-node-item {
    cursor: grab;
  }

  .flowdrop-sidebar--rows .flowdrop-node-item:active {
    cursor: grabbing;
  }

  .flowdrop-sidebar--rows .flowdrop-node-item h4 {
    color: var(--fd-foreground);
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__results-head {
    display: none;
  }

  .flowdrop-sidebar--rows .flowdrop-sidebar__footer {
    height: auto;
    padding: var(--fd-space-xs) var(--fd-space-md);
    border-top: none;
    background: transparent;
  }
</style>
