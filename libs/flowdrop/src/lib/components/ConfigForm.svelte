<!--
  @component
  The form for one node's configuration. It draws the fields from the node type's `configSchema` (or a fetched schema),
  adds the settings every node has (port order and exposure), splits them into the inspector's Config, Ports and Execution tabs,
  and reports edits through `onChange`.

  It can also run on its own with a direct `schema` and `values`. It shows an external edit link, or fetches its schema, when the node type asks for it.

  **Use it for** editing a node, inside `NodeInspector`.
  **Not for** a plain schema with no node (use `SchemaForm`).
-->

<script lang="ts">
  import { getNodeWords } from '$lib/utils/nodeWords.js';
  import { editorTypeWord, firstNonNullType } from '$lib/utils/schemaType.js';
  import { setContext } from 'svelte';
  import { m } from '$lib/messages/index.js';
  import Icon from '../icons/Icon.svelte';
  import type {
    ConfigSchema,
    WorkflowNode,
    WorkflowEdge,
    ConfigEditOptions,
    ExternalEditLink,
    AuthProvider
  } from '$lib/types/index.js';
  import type { UISchemaElement } from '$lib/types/uischema.js';
  // Import the light, registry-based field factory and light fields directly
  // (not via the form barrel, which aggregates the heavy CodeMirror editors).
  import FormField from '$lib/components/form/FormFieldLight.svelte';
  import { buildItemRef, isFieldWired, parseItemRef } from '$lib/utils/itemRef.js';
  import FormUISchemaRenderer from '$lib/components/form/FormUISchemaRenderer.svelte';
  import type { FieldSchema } from '$lib/components/form/types.js';
  import {
    getEffectiveConfigEditOptions,
    fetchDynamicSchema,
    resolveExternalEditUrl,
    resolveDynamicSchemaKey,
    invalidateSchemaCache,
    type DynamicSchemaResult
  } from '$lib/services/dynamicSchemaService.js';
  import { globalSaveWorkflow } from '$lib/services/globalSave.js';
  import { provideInstance } from '$lib/stores/getInstance.svelte.js';
  import { getAvailableVariables } from '$lib/services/variableService.js';
  import { logger } from '../utils/logger.js';
  import {
    mergeValues,
    cascadeClearAutocompleteDependents,
    toEdit,
    buildConfig
  } from '$lib/utils/formMerge.js';
  import { createNullMemory } from '$lib/utils/nullMemory.svelte.js';
  import { applyFetchedSchema } from '$lib/utils/schemaMerge.js';
  import {
    PORTS_CONFIG_KEY,
    hasConfigurablePorts,
    withPortsControl,
    withPortsField
  } from '$lib/utils/nodeFormSchema.js';
  import {
    FORM_SECTION_ORDER,
    nonEmptySections,
    splitInspectorSections,
    type SectionElements
  } from '$lib/utils/inspectorSections.js';
  import { getInspectorContext, type ExternalLinkInfo } from '$lib/utils/inspectorContext.js';
  import ExternalLinkRow from './ExternalLinkRow.svelte';

  interface Props {
    /** Optional workflow node (if provided, schema and values are derived from it) */
    node?: WorkflowNode;
    /** Direct config schema (used when node is not provided) */
    schema?: ConfigSchema;
    /**
     * Optional UI Schema that controls field layout and grouping.
     * When provided, fields render according to the UISchema tree structure.
     * When absent, falls back to node.data.metadata.uiSchema, then flat rendering.
     * @see https://jsonforms.io/docs/uischema
     */
    uiSchema?: UISchemaElement;
    /** Direct config values (used when node is not provided) */
    values?: Record<string, unknown>;
    /** Optional workflow ID for context in external links */
    workflowId?: string;
    /** Whether to also save the workflow when saving config */
    saveWorkflowWhenSavingConfig?: boolean;
    /**
     * All workflow nodes (used for deriving template variables from connected nodes).
     * When provided along with workflowEdges, enables autocomplete for template fields.
     */
    workflowNodes?: WorkflowNode[];
    /**
     * All workflow edges (used for finding connections to derive template variables).
     * When provided along with workflowNodes, enables autocomplete for template fields.
     */
    workflowEdges?: WorkflowEdge[];
    /** Auth provider for API requests (used for template variable API mode) */
    authProvider?: AuthProvider;
    /**
     * How edits are committed to the parent via `onChange`:
     * - `'blur'` (default): committed on focus-out. Discrete controls
     *   (checkbox/enum) additionally commit immediately, because WebKit doesn't
     *   focus them on click so no focus-out fires (see handleFieldChange).
     * - `'live'`: committed on every change, with the edited `fieldKey` in the
     *   `onChange` meta, plus a final `{ commit: true }` on focus-out. Lets the
     *   parent coalesce a field-editing session into one undo step without
     *   depending on focus events at all.
     */
    commitMode?: 'blur' | 'live';
    /**
     * Callback when field values change.
     * @param config - The current merged config values.
     * @param meta - `fieldKey` names the changed field (live mode); `commit`
     *   marks the end-of-session flush fired on focus-out (live mode).
     */
    onChange?: (
      config: Record<string, unknown>,
      meta?: { fieldKey?: string; commit?: boolean }
    ) => void;
    /**
     * Called instead of opening the node's external edit link, when set, with
     * copies of the node and the link, after committing field edits still
     * pending (as a blur would). The host opens its own form; ConfigForm awaits
     * the call (a second click while one is pending is ignored) and logs a
     * rejection. Writing the config the
     * handler resolves with is the caller's job: ConfigForm passes it on as is.
     */
    onExternalEdit?: (node: WorkflowNode, link: ExternalEditLink) => unknown;
    /** Callback when form is saved */
    onSave?: (config: Record<string, unknown>) => void;
    /** Callback when form is cancelled */
    onCancel?: () => void;
  }

  let {
    node,
    schema,
    uiSchema,
    values,
    workflowId,
    saveWorkflowWhenSavingConfig = false,
    workflowNodes = [],
    workflowEdges = [],
    authProvider,
    commitMode = 'blur',
    onChange,
    onExternalEdit,
    onSave,
    onCancel
  }: Props = $props();

  // Resolve the active instance for endpoint configuration (dynamic schema fetch).
  // ConfigForm is a standalone-capable container (exported from /editor and able
  // to render bare, e.g. with a direct `schema`/`values`). Self-provide so its
  // leaf <FormField>s resolve and SSR doesn't throw. provideInstance() reuses an
  // ancestor's context instance when nested in <App>/<WorkflowEditor>, returns
  // the shared page-default in the browser, and creates a fresh per-render
  // instance on the server (no cross-request leakage); no destroy here for the
  // same reasons as SchemaForm (shared/default in the browser, no SSR teardown).
  const fd = provideInstance();
  const words = getNodeWords(fd);

  // Set context for child components (e.g., FormAutocomplete)
  // Use getter functions to ensure child components always get the current prop value,
  // even if the prop changes after initial mount
  setContext<() => AuthProvider | undefined>('flowdrop:getAuthProvider', () => authProvider);

  /**
   * State for dynamic schema loading
   */
  let dynamicSchemaLoading = $state(false);
  let dynamicSchemaError = $state<string | null>(null);
  let fetchedDynamicSchema = $state<ConfigSchema | null>(null);
  // A uiSchema the endpoint returned alongside the schema (server-hydrated
  // forms). Held next to fetchedDynamicSchema and cleared in lockstep with it.
  let fetchedDynamicUiSchema = $state<UISchemaElement | null>(null);

  /**
   * Get the admin edit configuration for the node
   */
  const configEditOptions = $derived.by<ConfigEditOptions | undefined>(() => {
    if (!node) return undefined;
    return getEffectiveConfigEditOptions(node);
  });

  /**
   * Determine if we should show the external edit link
   */
  const showExternalEditLink = $derived.by(() => {
    if (!configEditOptions?.externalEditLink) return false;
    // Show if no dynamic schema, or if both exist but preferDynamicSchema is false
    if (!configEditOptions.dynamicSchema) return true;
    return !configEditOptions.preferDynamicSchema;
  });

  /**
   * Determine if we should use/fetch dynamic schema
   */
  const useDynamicSchema = $derived.by(() => {
    if (!configEditOptions?.dynamicSchema) return false;
    // Use if no external link, or if both exist and preferDynamicSchema is true
    if (!configEditOptions.externalEditLink) return true;
    return configEditOptions.preferDynamicSchema === true;
  });

  /** Last layered schema with the inputs it was built from (see `typeConfigSchema`). */
  let mergedSchemaMemo: {
    staticSchema: unknown;
    fetched: ConfigSchema;
    strategy: unknown;
    target: string;
    result: ConfigSchema | undefined;
  } | null = null;

  /**
   * The node type's own configuration schema: direct prop, node metadata, or a
   * dynamically fetched one layered on top.
   * Priority: fetchedDynamicSchema > direct schema prop > node metadata configSchema
   */
  const typeConfigSchema = $derived.by<ConfigSchema | undefined>(() => {
    const staticSchema = schema ?? (node?.data.metadata?.configSchema as ConfigSchema | undefined);
    // A fetched dynamic schema is layered onto the static one per the endpoint's
    // mergeStrategy/target (default 'replace' → fetched wins wholesale). With no
    // static schema, the fetched schema is the form.
    if (fetchedDynamicSchema) {
      const endpoint = configEditOptions?.dynamicSchema;
      if (!endpoint) return fetchedDynamicSchema;
      // applyFetchedSchema returns a new object on every call, and this derived
      // re-runs whenever the node object is replaced (every live commit). Reuse the
      // last result while its inputs are the same references, so the schema's
      // identity only moves when the schema does.
      const target = endpoint.target == null ? '' : JSON.stringify(endpoint.target);
      const hit = mergedSchemaMemo;
      if (
        hit &&
        hit.staticSchema === staticSchema &&
        hit.fetched === fetchedDynamicSchema &&
        hit.strategy === endpoint.mergeStrategy &&
        hit.target === target
      ) {
        return hit.result;
      }
      const result = applyFetchedSchema(staticSchema, fetchedDynamicSchema, endpoint);
      mergedSchemaMemo = {
        staticSchema,
        fetched: fetchedDynamicSchema,
        strategy: endpoint.mergeStrategy,
        target,
        result
      };
      return result;
    }
    return staticSchema;
  });

  /**
   * The schema the form actually renders: the node type's, plus the node-level
   * fields the editor contributes for every node (the reserved `ports` widget).
   *
   * The injection is what keeps a node type that declares no `configSchema` from
   * falling through to the empty state and losing its node-level settings with
   * it (#34) — it now has a schema of exactly those settings. Purely a display
   * concern: nothing is written to the node until the user edits a field.
   */
  const configSchema = $derived(withPortsField(typeConfigSchema, node));

  /** Whether the ports field above was contributed by us rather than authored. */
  const portsFieldInjected = $derived(
    configSchema !== typeConfigSchema && configSchema?.properties?.[PORTS_CONFIG_KEY] !== undefined
  );

  /**
   * Get the UI schema for the active configSchema.
   * Priority: direct uiSchema prop > fetched dynamic uiSchema > node metadata.
   *
   * When the dynamic fetch returned a uiSchema, it wins over the node's static
   * metadata uiSchema: the static one references only the static schema's
   * properties, so it can't lay out a server-provided (hydrated) schema — its
   * controls would point at fields that aren't rendered while the fetched
   * fields would have no controls at all. The endpoint is expected to return a
   * uiSchema describing the schema it served.
   */
  const configUISchema = $derived.by<UISchemaElement | undefined>(() => {
    const authored = uiSchema
      ? uiSchema
      : fetchedDynamicSchema && fetchedDynamicUiSchema
        ? fetchedDynamicUiSchema
        : (node?.data.metadata?.uiSchema as UISchemaElement | undefined);
    // An authored tree lists only the author's own controls, so the injected
    // ports field needs a control of its own or it would never render.
    return withPortsControl(authored, portsFieldInjected);
  });

  /**
   * Whether this node sources its schema dynamically: dynamic schema is
   * configured and used, and it actually contributes to the form — either there
   * is no static schema to fall back on, it is explicitly preferred, or it is
   * configured to merge/target (in which case it layers onto the static schema
   * rather than replacing it, so we fetch even when a static schema exists).
   */
  const wantsDynamicSchema = $derived.by(() => {
    if (!node || !useDynamicSchema) return false;
    const endpoint = configEditOptions?.dynamicSchema;
    const layersOntoStatic = endpoint?.mergeStrategy === 'merge' || endpoint?.target != null;
    const staticSchema = schema ?? node.data.metadata?.configSchema;
    return !staticSchema || configEditOptions?.preferDynamicSchema === true || layersOntoStatic;
  });

  /**
   * Resolved fetch key for the dynamic schema endpoint. Read from the committed
   * `node.data.config` (not the in-flight `edits`/`configValues`), so it moves
   * at the commit boundary: a field edit reaches it only once `handleFormBlur`
   * fires `onChange` and the parent writes the value back onto the node. It
   * therefore recomputes when a committed config value the endpoint's
   * parameterMapping references changes (e.g. a trigger node's event_type),
   * driving the auto-refetch effect below. Relies on `node` being a deep
   * reactive proxy whose `.data.config` is mutated in place; a replaced node or
   * a plain snapshot would not re-run this derived.
   */
  const dynamicSchemaKey = $derived.by<string | null>(() => {
    if (!node || !configEditOptions?.dynamicSchema || !wantsDynamicSchema) return null;
    return resolveDynamicSchemaKey(configEditOptions.dynamicSchema, node, workflowId);
  });

  /**
   * Key of the schema currently loaded or in flight. Guards the effect from
   * re-fetching a schema whose inputs have not changed.
   */
  let loadedSchemaKey = $state<string | null>(null);

  /**
   * Get the current configuration from node or direct prop
   */
  const initialConfig = $derived(values ?? node?.data.config ?? {});

  /**
   * User edits to config — only keys the user has touched since the current
   * schema was loaded. configValues is derived from props + edits, so children
   * mount with the correct values already in place (no parent→child race
   * during the initial flush). Never assign to configValues directly.
   */
  let edits = $state<Record<string, unknown>>({});

  const configValues = $derived(mergeValues(configSchema, initialConfig, edits));

  /**
   * The keys whose default is written into the config when they are absent:
   * the required ones, which must be present for the save to be accepted
   * (R6.b). An optional key nobody set stays absent; its default applies when
   * the node runs, and the field shows it as placeholder.
   *
   * The rule is the same whether the key was never set or was cleared, and
   * before or after the form is remounted: at a commit, an absent required key
   * takes its default (and one with no default stays absent).
   */
  const requiredKeys = $derived<readonly string[]>(configSchema?.required ?? []);

  setContext<() => Record<string, unknown>>('flowdrop:getFormValues', () => configValues);

  /**
   * What each field held before its null toggle set it to `null`. The form owns
   * this record; a field only reports the toggle going on (`null`) or off
   * (`undefined`).
   */
  const nullMemory = createNullMemory();

  function resetEdits(): void {
    edits = {};
    nullMemory.clear();
  }

  // Drop edits when the schema reference changes — covers dynamic-schema load
  // (configSchema flips from undefined → loaded) and "different node opened"
  // (node prop change → metadata.configSchema reference change) — or when a
  // different node is shown (two nodes of one type share the schema object).
  // Identity comparison only — value churn in `initialConfig` preserves in-flight edits.
  // The node TYPE's own schema is compared, not the rendered one: the rendered schema
  // is re-derived (a new object) whenever the node object is replaced, which every
  // committed edit does, and that must not discard the edits or the null memory.
  // capturing the initial derived reference is intentional; later changes are picked up by the effect below
  // svelte-ignore state_referenced_locally
  let prevSchemaRef = typeConfigSchema;
  // svelte-ignore state_referenced_locally
  let prevNodeId = node?.id;
  $effect.pre(() => {
    const id = node?.id;
    if (typeConfigSchema !== prevSchemaRef || id !== prevNodeId) {
      prevSchemaRef = typeConfigSchema;
      prevNodeId = id;
      resetEdits();
    }
  });

  // A remembered "value before null" belongs to the toggle that wrote the
  // `null`. Once the config holds something else for that key (undo, the
  // console, WebMCP, the Assistant), the record is stale: drop it.
  $effect.pre(() => {
    nullMemory.sync(initialConfig, edits);
  });

  /**
   * Flag to track if workflow save is in progress
   */
  let isSavingWorkflow = $state(false);

  /**
   * Fetch dynamic schema when needed
   */
  async function loadDynamicSchema(): Promise<void> {
    if (!node || !configEditOptions?.dynamicSchema) return;

    dynamicSchemaLoading = true;
    dynamicSchemaError = null;

    try {
      const result: DynamicSchemaResult = await fetchDynamicSchema(
        fd.api.config,
        configEditOptions.dynamicSchema,
        node,
        workflowId,
        // A ConfigForm mounted without the prop still sends the instance's auth;
        // fetchDynamicSchema sends it only to the site or under the API base.
        authProvider ?? fd.api.authProvider
      );

      if (result.success && result.schema) {
        fetchedDynamicSchema = result.schema;
        fetchedDynamicUiSchema = result.uiSchema ?? null;
      } else {
        dynamicSchemaError =
          result.error ?? configEditOptions.errorMessage ?? 'Failed to load configuration schema';
      }
    } catch (err) {
      dynamicSchemaError =
        err instanceof Error
          ? err.message
          : (configEditOptions.errorMessage ?? 'Failed to load configuration schema');
    } finally {
      dynamicSchemaLoading = false;
    }
  }

  /**
   * Refresh the dynamic schema (invalidate cache and reload)
   */
  async function refreshDynamicSchema(): Promise<void> {
    if (!node || !configEditOptions?.dynamicSchema) return;

    // Invalidate the cache first
    invalidateSchemaCache(node, configEditOptions.dynamicSchema, workflowId);
    fetchedDynamicSchema = null;
    fetchedDynamicUiSchema = null;

    // Reload the schema
    await loadDynamicSchema();
  }

  // Inside the node inspector the form is split across its tabs and the external
  // link becomes a row in the inspector's meta area; standalone it renders whole.
  const inspector = getInspectorContext();

  /** The form's tabs: Config / Ports / Execution. */
  const sections = $derived.by<SectionElements>(() => {
    const out = configUISchema
      ? splitInspectorSections(configUISchema)
      : splitInspectorSections({
          type: 'VerticalLayout',
          elements: Object.keys(configSchema?.properties ?? {}).map((key) => ({
            type: 'Control' as const,
            scope: `#/properties/${key}`
          }))
        });
    // A node with no ports has nothing to put on the Ports tab.
    if (node && !hasConfigurablePorts(node, configSchema)) out.ports = [];
    return out;
  });

  /** The resolved external edit URL ('' when refused, '#' without a node). */
  const externalEditUrl = $derived(getExternalEditUrl());

  /**
   * Whether the external edit link can do anything: the host handles the click
   * itself, or the URL resolves (a refused URL resolves to ''). Every external
   * edit affordance reads this, so none shows up only to do nothing.
   */
  const externalEditUsable = $derived(
    !!configEditOptions?.externalEditLink && (!!onExternalEdit || externalEditUrl !== '')
  );

  /**
   * The row naming the workflow a node runs ("Runs Calculator ↗"). The name is
   * the link's `targetName` when the backend sends one; fddo does not (it sends
   * only the editor URL, "Edit Workflow" and a filler description), so the
   * node's own "Run workflow: <name>" label is the fallback, and a node with
   * neither shows the link's label as a plain link.
   */
  const externalInfo = $derived.by<ExternalLinkInfo | null>(() => {
    const link = configEditOptions?.externalEditLink;
    if (!showExternalEditLink || !link || !node || !externalEditUsable) return null;
    const target =
      link.targetName ?? /^run workflow:\s*(.+)$/i.exec(node.data.label ?? '')?.[1]?.trim();
    return {
      ...(target
        ? { prefix: 'Runs', name: target }
        : { name: link.label ?? 'Configure externally' }),
      title: link.description,
      href: externalEditUrl,
      newTab: link.openInNewTab !== false,
      ...(onExternalEdit ? { onActivate: handleExternalEditClick } : {})
    };
  });

  $effect(() => {
    inspector?.report(nonEmptySections(sections), externalInfo);
  });

  /**
   * Get the resolved external edit URL
   */
  function getExternalEditUrl(): string {
    if (!node || !configEditOptions?.externalEditLink) return '#';
    return resolveExternalEditUrl(configEditOptions.externalEditLink, node, workflowId);
  }

  /**
   * Handle opening external edit link
   */
  const externalEditPending = new Set<string>();

  /** A plain copy of reactive state. Typed as `T`: `Snapshot<WorkflowNode>` is too deep for tsc. */
  const copyOf = <T,>(value: T): T => $state.snapshot(value) as T;

  function handleExternalEditClick(): void {
    if (!node || !configEditOptions?.externalEditLink) return;

    if (onExternalEdit) {
      const link = configEditOptions.externalEditLink;
      const nodeId = node.id;
      // One host form per node at a time.
      if (externalEditPending.has(nodeId)) return;
      externalEditPending.add(nodeId);
      // Commit what is still in the edit buffer first: the host then sees it,
      // and a stale buffered value cannot shadow, and later overwrite, the
      // config the host writes back. A click on a link does not always blur the
      // field (Safari does not focus links).
      if (Object.keys(edits).length > 0) handleFormBlur();
      void (async () => {
        try {
          // Copies: the host must not write into the live workflow behind the editor's back.
          await onExternalEdit(copyOf(node), copyOf(link));
        } catch (error) {
          logger.warn('onExternalEdit failed:', error);
        } finally {
          externalEditPending.delete(nodeId);
        }
      })();
      return;
    }

    const url = getExternalEditUrl();
    if (!url) return;
    const openInNewTab = configEditOptions.externalEditLink.openInNewTab !== false;

    if (openInNewTab) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      window.location.href = url;
    }
  }

  /**
   * Load — and reload — the dynamic schema when its resolved key changes.
   *
   * Covers both the initial fetch (loadedSchemaKey starts null) and refetching
   * after a config value the endpoint depends on changes (e.g. picking a
   * different trigger event_type). A load already in flight is left to finish;
   * the effect re-runs when it settles and picks up any newer key then.
   *
   * The `dynamicSchemaLoading` read is load-bearing in both directions: it
   * guards against re-entering while a fetch is in flight, AND — because it is
   * a tracked read — flipping back to false on settle is what re-runs this
   * effect to pick up a newer key. Don't hoist or drop it; the settle-and-
   * refetch depends on it.
   *
   * loadedSchemaKey is set BEFORE the fetch (not after success) on purpose: a
   * failed load consumes the key so a persistent error can't loop the effect
   * into a refetch storm. Recovery from an error is manual, via
   * refreshDynamicSchema().
   */
  $effect(() => {
    const key = dynamicSchemaKey;
    if (key === null || key === loadedSchemaKey || dynamicSchemaLoading) {
      return;
    }
    loadedSchemaKey = key;
    loadDynamicSchema();
  });

  /**
   * Check if a field is required based on schema
   */
  function isFieldRequired(key: string): boolean {
    if (!configSchema?.required) return false;
    return configSchema.required.includes(key);
  }

  /**
   * Handle field value changes from FormField components.
   *
   * When a field changes, also clear any sibling autocomplete that declared
   * this field in its `autocomplete.params` map — its previous value was
   * computed against the old dependency value and is now stale. The cascade
   * runs only on user-driven edits via this codepath; undo/redo and external
   * config replacement flow through `initialConfig` and don't trigger it (#33).
   */
  function handleFieldChange(key: string, reported: unknown): void {
    const previous = configValues[key];
    // The null toggle going on (`null`) or off (`undefined`), as its field reports it.
    const nullToggled =
      reported === null ? previous !== null : reported === undefined && previous === null;
    const { value, exact } = nullMemory.interpret(key, reported, previous);
    edits[key] = toEdit(configSchema?.properties?.[key], value, exact);
    if (previous === value) return;
    const dependents = cascadeClearAutocompleteDependents(configSchema, key);
    for (const [depKey, depValue] of Object.entries(dependents)) {
      edits[depKey] = depValue;
    }

    if (commitMode === 'live') {
      // Commit every change, tagging the field so the parent can coalesce a
      // whole field-editing session into one undo step. Nothing depends on a
      // focus event, so WebKit not focusing checkboxes/selects on click (#38)
      // is a non-issue. Keep the edits buffer until the session ends (blur) so
      // fast typing never briefly reverts on the parent's value round-trip.
      if (nullToggled) {
        // The toggle is its own undo step: a different session key closes the
        // field's typing session, and the flush right after closes the toggle's.
        // The closing flush clears the buffer, as a blur does: the toggle is done,
        // so a later edit elsewhere (after a host undo, say) must not resend it.
        commitEdits({ fieldKey: `${key}#null` }, false);
        commitEdits({ commit: true });
      } else {
        commitEdits({ fieldKey: key }, false);
      }
      return;
    }

    // Blur mode: text/number fields commit on focus-out (one store write per
    // field, not per keystroke). Discrete controls (checkbox/toggle, enum)
    // commit immediately — WebKit doesn't focus them on click, so no focus-out
    // ever fires and the edit would otherwise be lost on save (#38).
    // The null toggle is a button too, so it commits at once as well: turning
    // null on or off on a text or number field would
    // otherwise wait for a focus-out that WebKit never fires.
    const prop = configSchema?.properties?.[key];
    if (
      nullToggled ||
      (prop &&
        (editorTypeWord(prop.type) === 'boolean' ||
          (Array.isArray(prop.enum) && prop.enum.length > 0) ||
          (Array.isArray(prop.oneOf) && prop.oneOf.length > 0)))
    ) {
      commitEdits();
    }
  }

  /**
   * Emit the current merged config to the parent.
   *
   * @param meta - Passed through to `onChange` (live mode: `fieldKey` /
   *   `commit`).
   * @param clearBuffer - Discharge the local `edits` buffer after emitting, so
   *   subsequent prop changes (parent absorbing the commit, undo/redo,
   *   collaboration) flow through `initialConfig` cleanly instead of being
   *   shadowed by a stale local edit. Done at every commit boundary in blur
   *   mode, but only at session end (blur) in live mode.
   */
  function commitEdits(meta?: { fieldKey?: string; commit?: boolean }, clearBuffer = true): void {
    if (!onChange) return;
    // Spread `initialConfig` first so config keys the active schema doesn't own
    // (e.g. after a dynamic schema narrows the field set) pass through untouched
    // instead of being silently dropped; `configValues` then wins for every
    // field the schema actually renders.
    onChange(buildConfig(configSchema, initialConfig, configValues, edits, requiredKeys), meta);
    if (clearBuffer) edits = {};
  }

  /**
   * Focus-out handler (bubbles from child fields).
   *
   * Blur mode: the primary commit. Live mode: edits are already committed per
   * change, so this just signals end-of-session (`commit: true`) so the parent
   * can finalize the coalesced undo step, and discharges the edits buffer.
   */
  function handleFormBlur(): void {
    commitEdits(commitMode === 'live' ? { commit: true } : undefined);
  }

  /**
   * Handle form submission
   * Collects config values and optionally saves the workflow.
   */
  async function handleSave(): Promise<void> {
    // The saved config is built from the same state `onChange` reports. Every
    // field reports each change as it happens, so nothing is read back from the
    // DOM (an autocomplete's search box holds search text, not the value).
    // Start from `initialConfig` so keys the active schema doesn't own survive
    // the save (see handleFormBlur).
    const updatedConfig: Record<string, unknown> = buildConfig(
      configSchema,
      initialConfig,
      configValues,
      edits,
      requiredKeys
    );

    // Preserve hidden field values from original config if not collected from form
    if (initialConfig && configSchema?.properties) {
      Object.entries(configSchema.properties).forEach(
        ([key, property]: [string, Record<string, unknown>]) => {
          if (property.format === 'hidden' && !(key in updatedConfig) && key in initialConfig) {
            updatedConfig[key] = initialConfig[key];
          }
        }
      );
    }

    if (onSave) {
      onSave(updatedConfig);
    }

    // Save workflow if the option is enabled
    if (saveWorkflowWhenSavingConfig) {
      isSavingWorkflow = true;
      try {
        await globalSaveWorkflow();
      } catch (error) {
        logger.error('Failed to save workflow after config save:', error);
      } finally {
        isSavingWorkflow = false;
      }
    }
  }

  /**
   * Convert ConfigProperty to FieldSchema for FormField component.
   * Processes template fields to inject computed variable schema.
   *
   * For template fields, the `variables` config controls which input ports
   * provide variables for autocomplete.
   */
  function toFieldSchema(property: Record<string, unknown>): FieldSchema {
    const fieldSchema = property as FieldSchema;

    // Process template fields to compute variable schema
    if (
      fieldSchema.format === 'template' &&
      node &&
      workflowNodes.length > 0 &&
      workflowEdges.length > 0
    ) {
      // Get the variables config (may be undefined or partially defined)
      const variablesConfig = fieldSchema.variables;

      // Compute the variable schema with optional port filtering and port name prefixing
      const computedSchema = getAvailableVariables(node, workflowNodes, workflowEdges, {
        targetPortIds: variablesConfig?.ports,
        includePortName: variablesConfig?.includePortName,
        // Lets a variable drill into the fields its port's LANE declares —
        // `error.message` rather than only `error`.
        portCompatibility: fd.portCompatibility
      });

      // Merge computed schema with any pre-defined schema
      const mergedSchema = variablesConfig?.schema
        ? {
            variables: {
              ...computedSchema.variables,
              ...variablesConfig.schema.variables
            }
          }
        : computedSchema;

      return {
        ...fieldSchema,
        variables: {
          ...variablesConfig,
          schema: mergedSchema
        }
      } as FieldSchema;
    }

    return fieldSchema;
  }
</script>

<!-- External workflow link: a row, shown here only when no inspector hosts it -->
{#if externalInfo && !inspector}
  <div class="flowdrop-scope config-form__external">
    <ExternalLinkRow {...externalInfo} />
  </div>
{/if}

<!-- Dynamic Schema Loading State -->
{#if dynamicSchemaLoading}
  <div class="flowdrop-scope config-form__loading">
    <div class="config-form__loading-spinner"></div>
    <p class="config-form__loading-text">
      {configEditOptions?.loadingMessage ?? 'Loading configuration options...'}
    </p>
  </div>
{:else if dynamicSchemaError}
  <div class="flowdrop-scope config-form__error">
    <div class="config-form__error-header">
      <Icon icon="heroicons:exclamation-triangle" />
      <span>Configuration Error</span>
    </div>
    <div class="config-form__error-content">
      <p class="config-form__error-message">{dynamicSchemaError}</p>
      <div class="config-form__error-actions">
        <button
          type="button"
          class="config-form__button config-form__button--secondary"
          onclick={refreshDynamicSchema}
        >
          <Icon icon="heroicons:arrow-path" />
          <span>Retry</span>
        </button>
        {#if configEditOptions?.externalEditLink && externalEditUsable}
          <button
            type="button"
            class="config-form__button config-form__button--external"
            onclick={handleExternalEditClick}
          >
            <Icon
              icon={configEditOptions.externalEditLink.icon ??
                'heroicons:arrow-top-right-on-square'}
              replaceable={Boolean(configEditOptions.externalEditLink.icon)}
            />
            <span>{configEditOptions.externalEditLink.label ?? 'Use External Editor'}</span>
          </button>
        {/if}
      </div>
    </div>
  </div>
{:else if configSchema}
  <form
    class="flowdrop-scope config-form"
    onfocusout={handleFormBlur}
    onsubmit={(e) => {
      e.preventDefault();
    }}
  >
    <!-- Dynamic Schema Refresh Button -->
    {#if fetchedDynamicSchema && configEditOptions?.showRefreshButton !== false}
      <div class="config-form__schema-actions">
        <button
          type="button"
          class="config-form__schema-refresh"
          onclick={refreshDynamicSchema}
          title="Refresh configuration schema"
        >
          <Icon icon="heroicons:arrow-path" />
          <span>Refresh Schema</span>
        </button>
        {#if configEditOptions?.externalEditLink && externalEditUsable}
          <button
            type="button"
            class="config-form__schema-external"
            onclick={handleExternalEditClick}
            title={configEditOptions.externalEditLink.description ?? 'Open external editor'}
          >
            <Icon
              icon={configEditOptions.externalEditLink.icon ??
                'heroicons:arrow-top-right-on-square'}
              replaceable={Boolean(configEditOptions.externalEditLink.icon)}
            />
            <span>{configEditOptions.externalEditLink.label ?? 'External Editor'}</span>
          </button>
        {/if}
      </div>
    {/if}

    {#if configSchema.properties}
      <div class="config-form__fields">
        {#if inspector}
          {#each FORM_SECTION_ORDER as key (key)}
            {#if sections[key].length > 0}
              <div
                class="config-form__section"
                data-section={key}
                role="tabpanel"
                id={`node-inspector-panel-${key}`}
                aria-labelledby={`node-inspector-tab-${key}`}
                style:display={inspector.section === key ? 'flex' : 'none'}
              >
                <FormUISchemaRenderer
                  element={{ type: 'VerticalLayout', elements: sections[key] }}
                  schema={configSchema}
                  values={configValues}
                  requiredFields={configSchema.required ?? []}
                  onFieldChange={handleFieldChange}
                  {toFieldSchema}
                  {node}
                  nodes={workflowNodes}
                  edges={workflowEdges}
                  {workflowId}
                  {authProvider}
                />
              </div>
            {/if}
          {/each}
        {:else if configUISchema}
          <FormUISchemaRenderer
            element={configUISchema}
            schema={configSchema}
            values={configValues}
            requiredFields={configSchema.required ?? []}
            onFieldChange={handleFieldChange}
            {toFieldSchema}
            {node}
            nodes={workflowNodes}
            edges={workflowEdges}
            {workflowId}
            {authProvider}
          />
        {:else}
          {#each Object.entries(configSchema.properties) as [key, field], index (key)}
            {@const fieldSchema = toFieldSchema(field as Record<string, unknown>)}
            {@const required = isFieldRequired(key)}
            {@const itemRef =
              firstNonNullType(fieldSchema.type) === 'array'
                ? buildItemRef(
                    configSchema.properties,
                    key,
                    configValues,
                    (f) => isFieldWired(node?.id, workflowEdges, f),
                    handleFieldChange
                  )
                : undefined}

            {#if !parseItemRef(field)}
              <FormField
                fieldKey={key}
                {itemRef}
                schema={fieldSchema}
                value={configValues[key]}
                {required}
                animationIndex={index}
                {node}
                nodes={workflowNodes}
                edges={workflowEdges}
                {workflowId}
                {authProvider}
                onChange={(val) => handleFieldChange(key, val)}
              />
            {/if}
          {/each}
        {/if}
      </div>
    {:else}
      <!-- If no properties, show the raw schema for debugging -->
      <div class="config-form__debug">
        <div class="config-form__debug-header">
          <Icon icon="heroicons:bug-ant" class="config-form__debug-icon" />
          <span>Debug - Config Schema</span>
        </div>
        <pre class="config-form__debug-content">{JSON.stringify(configSchema, null, 2)}</pre>
      </div>
    {/if}

    <!-- Footer Actions - Only shown when onSave is provided and onChange is not -->
    <!-- With onChange (on-blur sync), changes are saved automatically, so no Save button needed -->
    {#if onSave && !onChange}
      <div class="config-form__footer">
        <button
          type="button"
          class="config-form__button config-form__button--secondary"
          onclick={onCancel}
          disabled={isSavingWorkflow}
        >
          <Icon icon="heroicons:x-mark" class="config-form__button-icon" />
          <span>Cancel</span>
        </button>
        <button
          type="submit"
          class="config-form__button config-form__button--primary"
          onclick={handleSave}
          disabled={isSavingWorkflow}
        >
          {#if isSavingWorkflow}
            <span class="config-form__button-spinner"></span>
            <span>Saving...</span>
          {:else}
            <Icon icon="heroicons:check" class="config-form__button-icon" />
            <span>Save Changes</span>
          {/if}
        </button>
      </div>
    {/if}
  </form>
{:else if !dynamicSchemaLoading && (!showExternalEditLink || !externalEditUsable)}
  <div class="flowdrop-scope config-form__empty">
    <div class="config-form__empty-icon">
      <Icon icon="heroicons:cog-6-tooth" />
    </div>
    <p class="config-form__empty-text">
      {m().details.noConfig({ kind: node ? words.termFor(node) : undefined })}
    </p>
    {#if configEditOptions?.externalEditLink && externalEditUsable}
      <button
        type="button"
        class="config-form__button config-form__button--external config-form__empty-button"
        onclick={handleExternalEditClick}
      >
        <Icon
          icon={configEditOptions.externalEditLink.icon ?? 'heroicons:arrow-top-right-on-square'}
          replaceable={Boolean(configEditOptions.externalEditLink.icon)}
        />
        <span>{configEditOptions.externalEditLink.label ?? 'Configure Externally'}</span>
      </button>
    {/if}
  </div>
{/if}

<style>
  /* ============================================
	   CONFIG FORM - Container Styles
	   Individual field styles are in form/ components
	   ============================================ */

  .config-form {
    display: flex;
    flex-direction: column;
    gap: var(--fd-space-3xl);
  }

  .config-form__fields {
    display: flex;
    flex-direction: column;
    gap: var(--fd-space-xl);
  }

  .config-form__section {
    flex-direction: column;
    gap: var(--fd-space-xl);
  }

  /* ============================================
	   FOOTER ACTIONS
	   Only shown when onSave is provided (legacy mode without onChange)
	   ============================================ */

  .config-form__footer {
    display: flex;
    gap: var(--fd-space-md);
    justify-content: flex-end;
    padding-top: var(--fd-space-xl);
    border-top: 1px solid var(--fd-border-muted);
    margin-top: var(--fd-space-xs);
  }

  /* Button Spinner */
  .config-form__button-spinner {
    width: 1rem;
    height: 1rem;
    border: 2px solid color-mix(in srgb, var(--fd-primary-foreground) 30%, transparent);
    border-top-color: var(--fd-primary-foreground);
    border-radius: 50%;
    animation: config-form-spin 0.6s linear infinite;
  }

  /* ============================================
	   SHARED BUTTON STYLES
	   Used by error actions, external config buttons, and footer
	   ============================================ */

  .config-form__button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--fd-space-xs);
    padding: 0.625rem var(--fd-space-xl);
    border-radius: var(--fd-control-radius);
    font-size: var(--fd-text-sm);
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    transition: all var(--fd-transition-normal);
    border: 1px solid transparent;
    min-height: 2.5rem;
  }

  .config-form__button :global(svg) {
    width: 1rem;
    height: 1rem;
    flex-shrink: 0;
  }

  .config-form__button--secondary {
    background-color: var(--fd-background);
    border-color: var(--fd-border);
    color: var(--fd-foreground);
    box-shadow: var(--fd-shadow-sm);
  }

  .config-form__button--secondary:hover {
    background-color: var(--fd-muted);
    border-color: var(--fd-border-strong);
    color: var(--fd-foreground);
  }

  .config-form__button--primary {
    background: var(--fd-primary);
    color: var(--fd-primary-foreground);
    box-shadow:
      0 1px 3px color-mix(in srgb, var(--fd-primary) 30%, transparent),
      inset 0 1px 0 color-mix(in srgb, var(--fd-primary-foreground) 10%, transparent);
  }

  .config-form__button--primary:hover {
    background: var(--fd-primary-hover);
    box-shadow:
      0 4px 12px color-mix(in srgb, var(--fd-primary) 35%, transparent),
      inset 0 1px 0 color-mix(in srgb, var(--fd-primary-foreground) 10%, transparent);
    transform: translateY(-1px);
  }

  .config-form__button--primary:active {
    transform: translateY(0);
  }

  /* ============================================
	   DEBUG SECTION
	   ============================================ */

  .config-form__debug {
    background-color: var(--fd-warning-muted);
    border: 1px solid var(--fd-warning);
    border-radius: var(--fd-control-radius);
    overflow: hidden;
  }

  .config-form__debug-header {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-md) var(--fd-space-xl);
    background-color: var(--fd-warning-muted);
    border-bottom: 1px solid var(--fd-warning);
    font-size: var(--fd-text-sm);
    font-weight: 600;
    color: var(--fd-warning-hover);
  }

  .config-form__debug-header :global(svg) {
    width: 1rem;
    height: 1rem;
  }

  .config-form__debug-content {
    margin: 0;
    padding: var(--fd-space-xl);
    font-size: var(--fd-text-xs);
    font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
    color: var(--fd-foreground);
    overflow-x: auto;
    background-color: var(--fd-background);
    line-height: 1.5;
  }

  /* ============================================
	   EMPTY STATE
	   ============================================ */

  .config-form__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--fd-space-6xl) var(--fd-space-3xl);
    text-align: center;
  }

  .config-form__empty-icon {
    width: 3rem;
    height: 3rem;
    margin-bottom: var(--fd-space-xl);
    color: var(--fd-border);
  }

  .config-form__empty-icon :global(svg) {
    width: 100%;
    height: 100%;
  }

  .config-form__empty-text {
    margin: 0;
    font-size: var(--fd-text-sm);
    color: var(--fd-muted-foreground);
    font-style: italic;
    line-height: 1.5;
  }

  .config-form__empty-button {
    margin-top: var(--fd-space-xl);
  }

  /* ============================================
	   EXTERNAL WORKFLOW ROW (standalone form only; the inspector hosts it
	   in its meta area otherwise)
	   ============================================ */

  .config-form__external {
    margin-bottom: var(--fd-space-xl);
  }

  /* ============================================
	   LOADING STATE
	   ============================================ */

  .config-form__loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: var(--fd-space-6xl) var(--fd-space-3xl);
    gap: var(--fd-space-xl);
  }

  .config-form__loading-spinner {
    width: 2.5rem;
    height: 2.5rem;
    border: 3px solid var(--fd-primary-muted);
    border-top-color: var(--fd-primary);
    border-radius: 50%;
    animation: config-form-spin 0.8s linear infinite;
  }

  @keyframes config-form-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .config-form__loading-text {
    margin: 0;
    font-size: var(--fd-text-sm);
    color: var(--fd-muted-foreground);
  }

  /* ============================================
	   ERROR STATE
	   ============================================ */

  .config-form__error {
    background-color: var(--fd-error-muted);
    border: 1px solid var(--fd-error);
    border-radius: var(--fd-control-radius);
    overflow: hidden;
  }

  .config-form__error-header {
    display: flex;
    align-items: center;
    gap: var(--fd-space-xs);
    padding: var(--fd-space-md) var(--fd-space-xl);
    background-color: var(--fd-error-muted);
    border-bottom: 1px solid var(--fd-error);
    font-size: var(--fd-text-sm);
    font-weight: 600;
    color: var(--fd-error-hover);
  }

  .config-form__error-header :global(svg) {
    width: 1rem;
    height: 1rem;
    color: var(--fd-error);
  }

  .config-form__error-content {
    padding: var(--fd-space-xl);
    display: flex;
    flex-direction: column;
    gap: var(--fd-space-md);
  }

  .config-form__error-message {
    margin: 0;
    font-size: var(--fd-text-sm);
    color: var(--fd-error);
    line-height: 1.5;
  }

  .config-form__error-actions {
    display: flex;
    gap: var(--fd-space-xs);
    flex-wrap: wrap;
  }

  /* ============================================
	   SCHEMA ACTIONS (Refresh, External Editor)
	   ============================================ */

  .config-form__schema-actions {
    display: flex;
    gap: var(--fd-space-md);
    margin-bottom: var(--fd-space-xl);
  }

  .config-form__schema-refresh,
  .config-form__schema-external {
    display: inline-flex;
    align-items: center;
    gap: var(--fd-space-3xs);
    padding: 0;
    border: 0;
    background: none;
    font-size: var(--fd-text-xs);
    font-weight: 500;
    font-family: inherit;
    color: var(--fd-muted-foreground);
    cursor: pointer;
    transition: color var(--fd-transition-fast);
  }

  .config-form__schema-external {
    color: var(--fd-primary);
  }

  .config-form__schema-refresh:hover {
    color: var(--fd-foreground);
  }

  .config-form__schema-external:hover {
    color: var(--fd-primary-hover);
  }

  .config-form__schema-refresh :global(svg),
  .config-form__schema-external :global(svg) {
    width: 0.875rem;
    height: 0.875rem;
  }

  /* ============================================
	   EXTERNAL BUTTON STYLE
	   ============================================ */

  .config-form__button--external {
    background: var(--fd-primary);
    color: var(--fd-primary-foreground);
    box-shadow:
      0 1px 3px color-mix(in srgb, var(--fd-primary) 30%, transparent),
      inset 0 1px 0 color-mix(in srgb, var(--fd-primary-foreground) 10%, transparent);
  }

  .config-form__button--external:hover {
    background: var(--fd-primary-hover);
    box-shadow:
      0 4px 12px color-mix(in srgb, var(--fd-primary) 35%, transparent),
      inset 0 1px 0 color-mix(in srgb, var(--fd-primary-foreground) 10%, transparent);
    transform: translateY(-1px);
  }

  .config-form__button--external:active {
    transform: translateY(0);
  }
</style>
